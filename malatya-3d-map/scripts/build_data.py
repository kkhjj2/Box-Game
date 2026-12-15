"""Turn the raw Overture extracts into the small JSON files the web map loads.

    python3 build_data.py <raw_dir> <out_dir>

Outputs:
  buildings.json  every building in the city-centre box, with height, floors,
                  neighbourhood, places inside it and data source
  mahalle.json    neighbourhood (mahalle) boundaries
  search.json     search index: neighbourhoods, streets, places, named buildings
  meta.json       counts and the data release used
"""
import collections, hashlib, json, math, os, re, sys
import numpy as np
import pyarrow.parquet as pq
import shapely
from shapely.geometry import mapping
from shapely.strtree import STRtree

RAW, OUT = sys.argv[1], sys.argv[2]
RELEASE = "2026-11-18.0"
# City centre: Malatya's contiguous urban area (Battalgazi + Yeşilyurt centres)
REG = (38.20, 38.28, 38.42, 38.445)  # west, south, east, north
LAT0 = 38.36
# 400 m grid used by the textured-building renderer to load the city in pieces
CELL_M = 400
GRID = {"x0": REG[0], "y0": REG[1], "dlon": round(CELL_M / (111320 * math.cos(math.radians(38.36))), 7),
        "dlat": round(CELL_M / 110950, 7)}
MX, MY = 111320 * math.cos(math.radians(LAT0)), 110950  # metres per degree


def to_m(g):
    return shapely.transform(g, lambda c: np.column_stack([c[:, 0] * MX, c[:, 1] * MY]))


def inside(x, y):
    return REG[0] <= x <= REG[2] and REG[1] <= y <= REG[3]


def rnd(geom, nd=6):
    def r(c):
        if isinstance(c, (list, tuple)) and c and isinstance(c[0], (int, float)):
            return [round(c[0], nd), round(c[1], nd)]
        return [r(x) for x in c]
    m = mapping(geom)
    return {"type": m["type"], "coordinates": r(m["coordinates"])}


def jitter(key):
    return int(hashlib.md5(key.encode()).hexdigest()[:4], 16) / 0xFFFF  # 0..1, stable


# ---------------------------------------------------------------- neighbourhoods
areas = pq.read_table(os.path.join(RAW, "division_area.parquet")).to_pylist()
groups = collections.defaultdict(list)
for a in areas:
    if a["subtype"] not in ("neighborhood", "macrohood", "microhood") or a["region"] != "TR-44":
        continue
    name = (a["names"] or {}).get("primary")
    if not name:
        continue
    g = shapely.from_wkb(a["geometry"])
    if not g.intersects(shapely.box(*REG)):
        continue
    key = re.sub(r"\s+Mahallesi$", "", name).strip().lower()
    groups[key].append((name, g))
mahalle = []
for key, items in groups.items():
    # duplicates come as "X" and "X Mahallesi": keep the one called "... Mahallesi", else the biggest
    items.sort(key=lambda t: (not t[0].endswith("Mahallesi"), -t[1].area))
    name, g = items[0]
    if not name.endswith("Mahallesi"):
        name += " Mahallesi"
    mahalle.append((name, g.simplify(0.00003, preserve_topology=True)))
mahalle.sort(key=lambda t: t[0])
mtree = STRtree([g for _, g in mahalle])
print("mahalle:", len(mahalle))


def mahalle_of(pt):
    hits = mtree.query(pt, predicate="within")
    if len(hits) == 0:
        return None
    # smallest containing polygon is the most specific one
    return int(min(hits, key=lambda i: mahalle[i][1].area))


# ---------------------------------------------------------------- buildings
rows = pq.read_table(os.path.join(RAW, "buildings_raw.parquet")).to_pylist()
B = []
for r in rows:
    if r["is_underground"]:
        continue
    bb = r["bbox"]
    if not inside((bb["xmin"] + bb["xmax"]) / 2, (bb["ymin"] + bb["ymax"]) / 2):
        continue
    g = shapely.from_wkb(r["geometry"])
    if g.is_empty or g.geom_type not in ("Polygon", "MultiPolygon"):
        continue
    B.append((r, g))
print("buildings in region:", len(B))

geoms = [g for _, g in B]
gm = to_m(np.array(geoms, dtype=object))
areas_m2 = shapely.area(gm)
cent = shapely.centroid(gm)
cent_ll = shapely.centroid(np.array(geoms, dtype=object))
tree = STRtree(cent)
pairs = tree.query(cent, predicate="dwithin", distance=100)
cover = np.bincount(pairs[0], weights=areas_m2[pairs[1]], minlength=len(B)) / (math.pi * 100 ** 2)

hull_m2 = shapely.area(shapely.convex_hull(gm))
solidity = areas_m2 / np.maximum(hull_m2, 1)

# land use (orchards, farmland, industry...) at each building's centroid
lu_rows = [r for r in pq.read_table(os.path.join(RAW, "land_use.parquet")).to_pylist() if r["class"]]
lu_geoms = [shapely.from_wkb(r["geometry"]) for r in lu_rows]
lu_tree = STRtree(lu_geoms)
pairs = lu_tree.query(cent_ll, predicate="within")
land_use = [None] * len(B)
best = {}
for b, l in zip(*pairs):
    if b not in best or lu_geoms[l].area < lu_geoms[best[b]].area:
        best[b] = l
for b, l in best.items():
    land_use[b] = lu_rows[l]["class"]

LOW = {"industrial", "warehouse", "shed", "garage", "garages", "hangar", "greenhouse", "barn",
       "farm_auxiliary", "roof", "shelter", "service", "hut", "carport", "kiosk", "grandstand", "cabin"}
LU_LOW = {"orchard", "farmland", "vineyard", "farmyard", "meadow", "garden", "grass", "allotments",
          "greenhouse_horticulture", "plant_nursery"}
LU_IND = {"industrial", "works", "quarry", "brownfield"}
LU_INST = {"school", "university", "hospital", "kindergarten", "education", "military", "institutional"}


def estimate(i, cls, mname, key):
    """Return (floors, metres per floor) for a building with no recorded height.

    Calibrated on the few hundred Malatya buildings that do have floor counts:
    apartment-sized blocks (300-1500 m2) are 5-7 floors almost everywhere that
    is built up, small footprints rise with density, and orchard/farm/industrial
    land stays low."""
    area, cov, lu = areas_m2[i], cover[i], land_use[i]
    if cls in LOW:
        return (1 if area < 400 else 2), 4.0
    if cls == "mosque":
        return 1, 13.5
    if lu in LU_IND or (mname and "Sanayi" in mname):
        return (1 if area < 250 else 2), 4.5
    if area < 25:
        return 1, 3.0
    if area < 60:
        return (1 if cov < 0.15 else 2), 3.0
    per = 3.0
    if lu in LU_LOW:
        f = 1 if area < 120 else 2
    elif area < 150:
        f = 1.5 if cov < 0.05 else 2 if cov < 0.15 else 3 if cov < 0.25 else 4
    elif area < 300:
        f = 2 if cov < 0.05 else 3 if cov < 0.10 else 4 if cov < 0.20 else 5
    elif area < 1500:
        f = 3 if cov < 0.05 else 5 if cov < 0.10 else 6
    elif solidity[i] > 0.85:  # big compact halls: factories, malls, sports halls
        f, per = (2 if cov < 0.15 else 3), 4.0
    else:  # big irregular footprints are usually perimeter apartment blocks
        f = 3 if cov < 0.10 else 6
    if lu in LU_INST:
        f = min(f, 4)
    j = jitter(key)
    f = round(f) + (-1 if j < 0.25 else 1 if j > 0.8 else 0)
    return max(1, min(f, 12)), per


features, place_slots = [], collections.defaultdict(list)
for i, (r, g) in enumerate(B):
    src = r["sources"][0] if r["sources"] else {}
    is_osm = src.get("dataset") == "OpenStreetMap"
    cls = r["class"]
    key = r["id"]
    cx, cy = cent_ll[i].x, cent_ll[i].y
    gx, gy = int((cx - GRID["x0"]) // GRID["dlon"]), int((cy - GRID["y0"]) // GRID["dlat"])
    p = {"s": 0 if is_osm else 1, "a": int(round(areas_m2[i])), "g": gx * 1000 + gy}
    if r["height"]:
        h = float(r["height"])
        f = r["num_floors"] or max(1, round(h / 3))
    elif r["num_floors"]:
        f = int(r["num_floors"])
        h = f * 3.0 + 0.5
    else:
        m0 = mahalle_of(cent_ll[i])
        f, per = estimate(i, cls, mahalle[m0][0] if m0 is not None else None, key)
        h = f * per + 0.5
        p["e"] = 1
    p["h"], p["f"] = round(h, 1), int(f)
    if cls:
        p["c"] = cls
    name = (r["names"] or {}).get("primary")
    if name:
        p["n"] = name
    m = mahalle_of(cent_ll[i])
    if m is not None:
        p["m"] = m
    if is_osm and src.get("record_id"):
        p["o"] = src["record_id"].split("@")[0]
        if src.get("update_time"):
            p["y"] = int(src["update_time"][:4])
    features.append({"type": "Feature", "id": i, "properties": p, "geometry": rnd(g)})

# ---------------------------------------------------------------- places -> buildings
places = pq.read_table(os.path.join(RAW, "places.parquet")).to_pylist()
btree = STRtree(geoms)
kept_places = []
seen = []
for pl in places:
    name = (pl["names"] or {}).get("primary")
    if not name or (pl["confidence"] or 0) < 0.45:
        continue
    pt = shapely.from_wkb(pl["geometry"])
    if not inside(pt.x, pt.y):
        continue
    cat = pl["basic_category"] or ((pl["taxonomy"] or {}).get("primary")) or ""
    norm = name.strip().lower()
    if any(n == norm and abs(x - pt.x) * MX < 60 and abs(y - pt.y) * MY < 60 for n, x, y in seen):
        continue
    seen.append((norm, pt.x, pt.y))
    kept_places.append((name.strip(), cat, pt))
    hit = btree.query(pt, predicate="within")
    if len(hit) == 0:
        near = btree.query(pt, predicate="dwithin", distance=10 / MX)
        if len(near):
            hit = [min(near, key=lambda k: geoms[k].distance(pt))]
    if len(hit):
        place_slots[int(hit[0])].append([name.strip(), cat])
for k, lst in place_slots.items():
    features[k]["properties"]["p"] = lst[:8]
print("places kept:", len(kept_places), "attached to buildings:", sum(len(v) for v in place_slots.values()))

# ---------------------------------------------------------------- streets
segs = pq.read_table(os.path.join(RAW, "segments.parquet")).to_pylist()
by_name = collections.defaultdict(list)
for s in segs:
    name = (s["names"] or {}).get("primary")
    if not name or s["subtype"] != "road":
        continue
    g = shapely.from_wkb(s["geometry"])
    c = g.interpolate(0.5, normalized=True)
    if inside(c.x, c.y):
        by_name[name.strip()].append(g)
streets = []
for name, gs in by_name.items():
    # split same-named streets that are far apart (e.g. "1. Sokak" in different neighbourhoods)
    parent = list(range(len(gs)))
    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a
    bufs = [g.buffer(150 / MX) for g in gs]
    for a in range(len(gs)):
        for b in range(a + 1, len(gs)):
            if bufs[a].intersects(gs[b]):
                parent[find(a)] = find(b)
    clusters = collections.defaultdict(list)
    for a in range(len(gs)):
        clusters[find(a)].append(gs[a])
    for cl in clusters.values():
        u = shapely.union_all(cl)
        longest = max(cl, key=lambda g: g.length)
        c = longest.interpolate(0.5, normalized=True)
        streets.append((name, c, u.bounds))
print("street entries:", len(streets))

# ---------------------------------------------------------------- search index
def mname(pt):
    m = mahalle_of(pt)
    return m if m is not None else -1

search = []
for idx, (name, g) in enumerate(mahalle):
    c = g.representative_point()
    search.append(["m", name, round(c.x, 5), round(c.y, 5), [round(v, 5) for v in g.bounds]])
for name, c, b in streets:
    search.append(["s", name, round(c.x, 5), round(c.y, 5), [round(v, 5) for v in b], mname(c)])
for name, cat, pt in kept_places:
    search.append(["p", name, round(pt.x, 5), round(pt.y, 5), cat, mname(pt)])
for f in features:
    n = f["properties"].get("n")
    if n:
        c = cent_ll[f["id"]]
        search.append(["b", n, round(c.x, 5), round(c.y, 5), f["id"], f["properties"].get("m", -1)])

# ---------------------------------------------------------------- write
os.makedirs(OUT, exist_ok=True)
def dump(name, obj):
    with open(os.path.join(OUT, name), "w", encoding="utf-8") as fh:
        json.dump(obj, fh, ensure_ascii=False, separators=(",", ":"))
    print(f"{name}: {os.path.getsize(os.path.join(OUT, name)) / 1e6:.2f} MB")

dump("buildings.json", {"type": "FeatureCollection", "features": features})
dump("mahalle.json", {"type": "FeatureCollection", "features": [
    {"type": "Feature", "id": i, "properties": {"name": n}, "geometry": rnd(g, 5)} for i, (n, g) in enumerate(mahalle)]})
dump("search.json", search)
import hashlib
def short_hash(name):
    with open(os.path.join(OUT, name), "rb") as fh:
        return hashlib.sha1(fh.read()).hexdigest()[:10]
src = collections.Counter(f["properties"]["s"] for f in features)
est = sum(1 for f in features if f["properties"].get("e"))
dump("meta.json", {
    "release": RELEASE, "bbox": REG, "grid": GRID, "buildings": len(features),
    "buildings_bytes": os.path.getsize(os.path.join(OUT, "buildings.json")),
    # content versions: the app asks for data/<name>.json?v=<hash>, so a new deploy never meets a stale copy
    "files": {n: short_hash(n + ".json") for n in ("buildings", "mahalle", "search")},
    "osm": src[0], "microsoft": src[1], "estimated_height": est,
    "mahalle": [n for n, _ in mahalle],
})
