"""Download Overture Maps data for Malatya (buildings, places, divisions, streets).

Reads only the Parquet row groups whose bounding boxes overlap the search box,
so it moves a few hundred MB instead of the whole ~280 GB release.

    python3 fetch_overture.py <out_dir> [release]

Behind an HTTPS proxy, set HTTPS_PROXY; it is passed to the S3 client.
"""
import json, os, sys
from concurrent.futures import ThreadPoolExecutor
import pyarrow as pa, pyarrow.compute as pc, pyarrow.fs as pafs, pyarrow.parquet as pq

OUT = sys.argv[1] if len(sys.argv) > 1 else "raw"
RELEASE = sys.argv[2] if len(sys.argv) > 2 else "2026-11-18.0"
BB = (38.15, 38.25, 38.50, 38.47)  # xmin, ymin, xmax, ymax: generous box around Malatya

proxy = os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy")
s3 = pafs.S3FileSystem(anonymous=True, region="us-west-2", **({"proxy_options": proxy} if proxy else {}))
REL = f"overturemaps-us-west-2/release/{RELEASE}/"

def row_groups(path):
    md = pq.ParquetFile(path, filesystem=s3).metadata
    idx = {md.schema.column(i).path: i for i in range(md.num_columns)}
    hits = []
    for r in range(md.num_row_groups):
        st = lambda c: md.row_group(r).column(idx[c]).statistics
        if (st("bbox.xmin").min > BB[2] or st("bbox.xmax").max < BB[0]
                or st("bbox.ymin").min > BB[3] or st("bbox.ymax").max < BB[1]):
            continue
        hits.append(r)
    return path, hits

def fetch(theme, name, cols=None):
    files = [i.path for i in s3.get_file_info(pafs.FileSelector(REL + theme)) if i.path.endswith(".parquet")]
    with ThreadPoolExecutor(16) as ex:
        found = [(p, h) for p, h in ex.map(row_groups, files) if h]
    tabs = []
    for p, h in found:
        t = pq.ParquetFile(p, filesystem=s3).read_row_groups(h, columns=cols)
        bb = t.column("bbox")
        f = lambda k: pc.struct_field(bb, k)
        m = pc.and_(pc.and_(pc.greater_equal(f("xmax"), BB[0]), pc.less_equal(f("xmin"), BB[2])),
                    pc.and_(pc.greater_equal(f("ymax"), BB[1]), pc.less_equal(f("ymin"), BB[3])))
        tabs.append(t.filter(m))
    t = pa.concat_tables(tabs)
    pq.write_table(t, os.path.join(OUT, f"{name}.parquet"))
    print(f"{name}: {t.num_rows} rows from {len(found)} files", flush=True)

os.makedirs(OUT, exist_ok=True)
fetch("theme=buildings/type=building/", "buildings_raw",
      ["id", "names", "sources", "height", "num_floors", "num_floors_underground", "subtype", "class",
       "roof_shape", "roof_color", "facade_color", "facade_material", "roof_material", "is_underground",
       "has_parts", "min_height", "geometry", "bbox"])
fetch("theme=places/type=place/", "places")
fetch("theme=divisions/type=division_area/", "division_area")
fetch("theme=transportation/type=segment/", "segments", ["id", "subtype", "class", "names", "geometry", "bbox"])
fetch("theme=base/type=land_use/", "land_use", ["id", "subtype", "class", "names", "geometry", "bbox"])
