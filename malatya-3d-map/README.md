# Malatya 3D — interactive city map

A web map of Malatya's city centre in the spirit of harita.istanbul: every building in 3D,
a satellite view, neighbourhood (mahalle) boundaries, search, building details and measuring tools.
It is a static site: plain HTML, CSS and JavaScript with a self-hosted copy of MapLibre GL JS.

## What it covers

- **Area:** Malatya's contiguous urban area, from old Battalgazi in the north to Yeşilyurt in the south
  (longitude 38.20–38.42, latitude 38.28–38.445). The rest of the province is not included.
- **69,458 buildings**: 55,807 from OpenStreetMap and 13,651 footprints that Microsoft traced from
  imagery with AI, merged by Overture Maps (release 2026-11-18.0).
- **126 neighbourhoods**, 437 named streets, about 6,200 places (shops, mosques, schools…).

## Features

- 3D buildings that rise as you zoom in; 2D mode shows flat footprints.
- Base maps: street map (OpenFreeMap) or satellite (Esri World Imagery), with optional roads and
  labels on top of the satellite view.
- Colour buildings by height or by data source; neighbourhood boundaries; 3D terrain.
- Click a building for its neighbourhood, floors, height, footprint, approximate floor area,
  the places inside it, the data source, and links to OpenStreetMap and Google Maps.
- Search neighbourhoods, streets, places, named buildings or coordinates; Turkish characters are
  optional ("inonu cad" finds İnönü Caddesi).
- Distance and area measuring, my location, full screen, Turkish/English interface.
- Building textures: near the camera (zoom 15 and up, 3D, plain building colours) buildings get
  a facade with a row of windows per floor, shop fronts on the ground floor of buildings with
  businesses, lit windows in dark mode, and roofs cut from the satellite imagery. These facades are
  generated, not photographs: Malatya has no photo-textured 3D city model that this map can use.
  With 3D terrain on, each building sits on the ground height under it.
  Drawn by a custom WebGL2 layer (`textured.js`); meshes are built in a worker (`tex-worker.js`),
  one 400 m grid cell at a time.
- Dark mode: follows the device's light/dark setting until you pick one with the moon/sun button;
  the street map switches to OpenFreeMap's dark style.
- The view is kept in the address bar (`#zoom/lat/lon/bearing/pitch`), so links open the same view.

## About building heights

Fewer than 0.5% of these buildings have a recorded height or floor count. For the rest, floors are
**estimated** and marked "est." in the app. The estimate uses the footprint area, how built-up the
surrounding 100 m are, the footprint's shape, and land use from Overture (orchards, farmland and
industrial land stay low-rise). It was checked against the 315 buildings in the area with recorded
floor counts. Treat individual heights as approximate.

Some footprints may be out of date, in particular buildings demolished after the February 2023
earthquakes. Switch to the satellite view to compare.

## Files

```
index.html, style.css, app.js   the app
textured.js, tex-worker.js      textured buildings (WebGL2 layer + mesh worker)
vendor/                         MapLibre GL JS 5.24.1 (BSD-3-Clause), earcut 2.2.4 (ISC)
data/buildings.json             buildings (GeoJSON, ~20 MB, ~3 MB compressed)
data/mahalle.json               neighbourhood boundaries
data/search.json                search index
data/meta.json                  counts and data release
scripts/fetch_overture.py       downloads the Overture extracts
scripts/build_data.py           turns them into the data/ files
vercel.json                     caching headers for Vercel
```

## Run locally

Any static file server works:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Rebuild the data

Requires Python 3 with `pyarrow`, `shapely` and `numpy`.

```bash
python3 scripts/fetch_overture.py raw 2026-11-18.0
```

```bash
python3 scripts/build_data.py raw data
```

The fetch script reads only the Parquet row groups that overlap Malatya, a few hundred MB rather
than the whole release.

## Data and credits

- Buildings, places, streets, land use and boundaries: [Overture Maps Foundation](https://overturemaps.org/),
  including data © OpenStreetMap contributors (ODbL) and Microsoft building footprints (ODbL).
- Street map: [OpenFreeMap](https://openfreemap.org/), © OpenMapTiles, © OpenStreetMap contributors.
  Backup street map: OpenStreetMap's standard tiles.
- Satellite imagery: Esri World Imagery (Esri, Maxar, Earthstar Geographics). Check Esri's terms
  before any commercial use.
- Terrain: Mapzen terrain tiles on AWS Open Data.
