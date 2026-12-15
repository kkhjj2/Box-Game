/* Builds textured-building meshes for one 400 m grid cell at a time.
 *
 * Messages in:  {type:'init', url, grid}      parse buildings.json once, group by cell
 *               {type:'mesh', g}              build the mesh for cell g
 * Messages out: {type:'ready', cells}         list of non-empty cell ids
 *               {type:'mesh', g, buf, count, origin, scale, tex, bl}
 *   bl: per building [lng, lat, firstVertex, vertexCount], used to lift buildings onto 3D terrain
 *
 * Vertex layout (11 floats): x, y, z (metres from the cell origin, y pointing south),
 * u, v, nx, ny, code, id, floorHeight, floors.
 *   walls: u = window bays along the wall (negative = too short for windows), v = height in metres
 *   roofs: u, v = position in the cell's satellite roof texture (0..1)
 *   code  = style + 16 * hasShops + 32 * isRoof
 */
'use strict';
importScripts('vendor/earcut.min.js');

const R = 6371008.8, CIRC = 2 * Math.PI * R;
const TEX_Z = 17;           // satellite zoom used for roof textures (~0.9 m per pixel here)
const BAY = 3.2;            // metres of facade per window
const LOW = new Set(['industrial', 'warehouse', 'shed', 'garage', 'garages', 'hangar', 'greenhouse', 'barn',
  'farm_auxiliary', 'roof', 'shelter', 'service', 'hut', 'carport', 'kiosk', 'grandstand', 'cabin']);
let grid = null;
const cells = new Map();    // g -> [{id, rings:[Float64Array merc xy...], h, f, style, shops}]

const mx = lon => (lon + 180) / 360;
const my = lat => (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))) / 360;

function hash(n) {
  n = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); n ^= n >>> 13; n = Math.imul(n, 0xc2b2ae35); n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
}

function styleFor(id, p) {
  if (p.c === 'mosque') return 9;
  const fh = p.f ? (p.h - 0.5) / p.f : 3;
  if (LOW.has(p.c) || fh > 3.6) return 8;                 // halls, workshops, sheds
  return Math.floor(hash(id) * 8);                         // eight plaster colours
}

function init(fc, g0) {
  grid = g0;
  for (const f of fc.features) {
    const p = f.properties, geom = f.geometry;
    const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
    const rings = [];
    for (const poly of polys) {
      poly.forEach((ring, k) => {
        const a = new Float64Array(ring.length * 2);
        ring.forEach((c, i) => { a[i * 2] = mx(c[0]); a[i * 2 + 1] = my(c[1]); });
        rings.push({ a, hole: k > 0, poly: rings.length - k });
      });
    }
    const b = { id: f.id, rings, h: p.h, f: Math.max(1, p.f || 1), style: styleFor(f.id, p), shops: p.p ? 1 : 0 };
    if (!cells.has(p.g)) cells.set(p.g, []);
    cells.get(p.g).push(b);
  }
}

function cellBounds(g) {
  const ix = Math.floor(g / 1000), iy = g % 1000;
  const w = grid.x0 + ix * grid.dlon, s = grid.y0 + iy * grid.dlat;
  return { w, s, e: w + grid.dlon, n: s + grid.dlat };
}

function buildMesh(g) {
  const list = cells.get(g) || [];
  const cb = cellBounds(g);
  // origin: north-west corner of the cell in mercator units; scale: mercator units per metre
  const ox = mx(cb.w), oy = my(cb.n);
  const lat = (cb.s + cb.n) / 2;
  const scale = 1 / (CIRC * Math.cos(lat * Math.PI / 180));
  // roof texture: the satellite tiles that cover this cell (and its buildings' overhang)
  const n = 2 ** TEX_Z, pad = 30 * scale;
  const tx0 = Math.floor((ox - pad) * n), tx1 = Math.floor((mx(cb.e) + pad) * n);
  const ty0 = Math.floor((oy - pad) * n), ty1 = Math.floor((my(cb.s) + pad) * n);
  const tex = { z: TEX_Z, x0: tx0, y0: ty0, x1: tx1, y1: ty1 };
  const tw = (tx1 - tx0 + 1) / n, th = (ty1 - ty0 + 1) / n;

  let cap = 0;
  for (const b of list) for (const r of b.rings) cap += (r.a.length / 2) * 6 + r.a.length * 3;
  let out = new Float32Array(Math.max(cap, 64) * 11), k = 0;
  const push = (x, y, z, u, v, nx, ny, code, id, fh, fl) => {
    if (k + 11 > out.length) { const o = new Float32Array(out.length * 2); o.set(out); out = o; }
    out[k++] = x; out[k++] = y; out[k++] = z; out[k++] = u; out[k++] = v;
    out[k++] = nx; out[k++] = ny; out[k++] = code; out[k++] = id; out[k++] = fh; out[k++] = fl;
  };

  const bl = new Float64Array(list.length * 4);
  list.forEach((b, bi) => {
    const first = k / 11;
    const h = b.h, fh = Math.max(2.4, (h - 0.5) / b.f);
    const code = b.style + 16 * b.shops;
    // walls
    for (const r of b.rings) {
      const a = r.a, m = a.length / 2;
      let area = 0;
      for (let i = 0; i < m - 1; i++) area += a[i * 2] * a[i * 2 + 3] - a[i * 2 + 2] * a[i * 2 + 1];
      const sgn = (area >= 0 ? 1 : -1) * (r.hole ? -1 : 1);
      for (let i = 0; i < m - 1; i++) {
        const x0 = (a[i * 2] - ox) / scale, y0 = (a[i * 2 + 1] - oy) / scale;
        const x1 = (a[i * 2 + 2] - ox) / scale, y1 = (a[i * 2 + 3] - oy) / scale;
        const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
        if (len < 0.05) continue;
        const nx = sgn * dy / len, ny = -sgn * dx / len;
        const bays = Math.round(len / BAY);
        const u1 = bays >= 1 ? bays : -1;   // walls under ~1.6 m get no windows
        const u0 = bays >= 1 ? 0 : -1;
        push(x0, y0, 0, u0, 0, nx, ny, code, b.id, fh, b.f);
        push(x1, y1, 0, u1, 0, nx, ny, code, b.id, fh, b.f);
        push(x1, y1, h, u1, h, nx, ny, code, b.id, fh, b.f);
        push(x0, y0, 0, u0, 0, nx, ny, code, b.id, fh, b.f);
        push(x1, y1, h, u1, h, nx, ny, code, b.id, fh, b.f);
        push(x0, y0, h, u0, h, nx, ny, code, b.id, fh, b.f);
      }
    }
    // roofs: one earcut call per polygon (outer ring + its holes)
    const polys = new Map();
    for (const r of b.rings) { if (!polys.has(r.poly)) polys.set(r.poly, []); polys.get(r.poly).push(r); }
    for (const rs of polys.values()) {
      const flat = [], holes = [];
      for (const r of rs) {
        if (r.hole) holes.push(flat.length / 2);
        for (let i = 0; i < r.a.length / 2 - 1; i++) flat.push(r.a[i * 2], r.a[i * 2 + 1]);
      }
      const tri = earcut(flat, holes.length ? holes : null);
      for (const t of tri) {
        const X = flat[t * 2], Y = flat[t * 2 + 1];
        push((X - ox) / scale, (Y - oy) / scale, h, (X - tx0 / n) / tw, (Y - ty0 / n) / th, 0, 0, code + 32, b.id, fh, b.f);
      }
    }
    // a point on the building for the terrain lookup: the mean of its outer ring
    const a = b.rings[0].a, m = a.length / 2 - 1;
    let sx = 0, sy = 0;
    for (let i = 0; i < m; i++) { sx += a[i * 2]; sy += a[i * 2 + 1]; }
    sx /= m; sy /= m;
    bl[bi * 4] = sx * 360 - 180;
    bl[bi * 4 + 1] = (360 / Math.PI) * Math.atan(Math.exp((180 - sy * 360) * Math.PI / 180)) - 90;
    bl[bi * 4 + 2] = first;
    bl[bi * 4 + 3] = k / 11 - first;
  });
  const buf = out.slice(0, k);
  return { type: 'mesh', g, buf, count: k / 11, origin: [ox, oy], scale, tex, bl };
}

self.onmessage = async e => {
  const m = e.data;
  try {
    if (m.type === 'init') {
      const fc = await (await fetch(m.url)).json();
      init(fc, m.grid);
      self.postMessage({ type: 'ready', cells: [...cells.keys()] });
    } else if (m.type === 'mesh') {
      const r = buildMesh(m.g);
      self.postMessage(r, [r.buf.buffer, r.bl.buffer]);
    }
  } catch (err) {
    self.postMessage({ type: 'error', message: String(err && err.message || err), g: m.g });
  }
};
