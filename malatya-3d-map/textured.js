/* Textured buildings for Malatya 3D.
 *
 * A MapLibre custom WebGL2 layer that draws the buildings near the camera with
 * procedural facades (a row of windows per floor, shop fronts on the ground floor of
 * buildings with businesses, lit windows at night) and roofs cut out of satellite imagery.
 * Meshes are built in tex-worker.js, one 400 m grid cell at a time. The app hides the
 * plain extrusions for the cells drawn here (onCells callback) and keeps them elsewhere.
 * With 3D terrain on, each building is lifted to the ground height under it.
 */
(function () {
  'use strict';

  const VS = `#version 300 es
  precision highp float;
  uniform mat4 u_matrix;
  in vec3 a_pos; in vec2 a_uv; in vec2 a_n; in vec4 a_info; in float a_ground;
  out vec2 v_uv; out vec2 v_n; out vec4 v_info; out float v_h;
  void main() {
    v_uv = a_uv; v_n = a_n; v_info = a_info; v_h = a_pos.z;
    gl_Position = u_matrix * vec4(a_pos.xy, a_pos.z + a_ground, 1.0);
  }`;

  const FS = `#version 300 es
  precision highp float;
  uniform sampler2D u_roof; uniform float u_hasRoof;
  uniform float u_sel; uniform float u_hover; uniform float u_dark;
  in vec2 v_uv; in vec2 v_n; in vec4 v_info; in float v_h;
  out vec4 frag;
  float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
  vec3 plaster(float s) {
    if (s < 0.5) return vec3(0.91, 0.86, 0.77);   // cream
    if (s < 1.5) return vec3(0.85, 0.78, 0.66);   // sand
    if (s < 2.5) return vec3(0.90, 0.83, 0.60);   // pale yellow
    if (s < 3.5) return vec3(0.88, 0.71, 0.60);   // peach
    if (s < 4.5) return vec3(0.81, 0.81, 0.79);   // light grey
    if (s < 5.5) return vec3(0.94, 0.93, 0.90);   // white
    if (s < 6.5) return vec3(0.73, 0.77, 0.80);   // blue grey
    if (s < 7.5) return vec3(0.92, 0.72, 0.52);   // apricot
    if (s < 8.5) return vec3(0.70, 0.71, 0.70);   // metal / concrete halls
    return vec3(0.93, 0.91, 0.86);                // stone (mosques)
  }
  float box(vec2 p, vec2 a, vec2 b, vec2 aa) {
    vec2 s = smoothstep(a - aa, a + aa, p) * (1.0 - smoothstep(b - aa, b + aa, p));
    return s.x * s.y;
  }
  void main() {
    float code = v_info.x, id = v_info.y, fh = v_info.z, floors = v_info.w;
    bool roof = code >= 32.0;
    float style = mod(code, 16.0);
    bool shops = mod(code, 32.0) >= 16.0;
    vec3 col;
    float glow = 0.0;
    if (roof) {
      float r = hash(vec3(id, 1.0, 2.0));
      col = r < 0.55 ? vec3(0.66, 0.36, 0.27) : vec3(0.60, 0.59, 0.56);
      if (style > 8.5) col = vec3(0.55, 0.58, 0.60);
      if (u_hasRoof > 0.5) col = texture(u_roof, v_uv).rgb * 1.06;
    } else {
      col = plaster(style);
      float y = v_h / fh, fl = floor(y), fy = fract(y);
      float bays = v_uv.x, fx = fract(bays), bay = floor(bays);
      vec2 aa = max(fwidth(vec2(bays, y)), vec2(1e-4)) * 0.75;
      float detail = 1.0 - smoothstep(0.18, 0.45, max(aa.x, aa.y));
      float win = 0.0;
      if (bays >= 0.0 && fl < floors && style < 8.5) {
        if (style > 7.5) win = box(vec2(fx, fy), vec2(-0.1, 0.58), vec2(1.1, 0.82), aa);          // strip windows
        else if (shops && fl < 0.5) win = box(vec2(fx, fy), vec2(0.06, 0.06), vec2(0.94, 0.84), aa); // shop front
        else win = box(vec2(fx, fy), vec2(0.27, 0.30), vec2(0.73, 0.82), aa);
      }
      vec3 glass = mix(vec3(0.15, 0.19, 0.24), vec3(0.42, 0.50, 0.58), fy);
      float lit = step(0.64, hash(vec3(id, fl, bay))) * u_dark;
      glass = mix(glass, vec3(1.0, 0.80, 0.48), lit);
      float slab = (1.0 - smoothstep(0.0, 0.05 + aa.y, fy)) * 0.10 * detail;
      vec3 near = mix(col, glass, win) * (1.0 - slab);
      vec3 far = mix(col, glass, 0.22);
      col = mix(far, near, detail);
      glow = win * lit * detail;
      col *= mix(0.78, 1.0, clamp(v_h / 2.5, 0.0, 1.0));                         // darker at street level
      float sun = max(dot(normalize(v_n), normalize(vec2(-0.55, 0.65))), 0.0);   // light from the south-west
      col *= 0.64 + 0.42 * sun;
    }
    if (u_dark > 0.5) col = mix(col * 0.42, col, glow);
    if (abs(id - u_sel) < 0.5) col = mix(col, vec3(0.11, 0.49, 0.84), 0.6);
    else if (abs(id - u_hover) < 0.5) col = mix(col, vec3(1.0, 0.83, 0.23), 0.45);
    frag = vec4(col, 1.0);
  }`;

  function mul(a, b) {               // 4x4 column-major, float64
    const o = new Float64Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
    return o;
  }

  function create(opts) {
    const { map, workerUrl, grid, imagery, onCells } = opts;
    const cells = new Map();      // g -> {buf, count, origin, scale, tex, vbo, roof, roofState, used}
    let worker = null, ready = false, nonEmpty = new Set();
    let wanted = [], active = false, gl = null, prog = null, loc = null;
    let sel = -1, hover = -1, dark = 0;
    let lastShown = '';
    let terrainOn = false;
    // a cell can be drawn once its mesh is in, and (with terrain) once its buildings know their ground height
    const drawable = c => c && (!terrainOn || c.zbo);
    const pending = new Set();
    const isMobile = () => Math.min(innerWidth, innerHeight) < 700;

    function supported(g) { return typeof WebGL2RenderingContext !== 'undefined' && g instanceof WebGL2RenderingContext; }

    function compile() {
      const sh = (type, src) => {
        const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        return s;
      };
      prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      loc = {};
      for (const n of ['a_pos', 'a_uv', 'a_n', 'a_info', 'a_ground']) loc[n] = gl.getAttribLocation(prog, n);
      for (const n of ['u_matrix', 'u_roof', 'u_hasRoof', 'u_sel', 'u_hover', 'u_dark']) loc[n] = gl.getUniformLocation(prog, n);
    }

    // ---- which cells to draw: inside the view, nearest first, within a zoom-dependent radius
    function computeWanted() {
      if (!active || !ready) return [];
      const z = map.getZoom();
      if (z < 15) return [];
      const radius = (isMobile() ? 0.6 : 1) * (z >= 17 ? 1300 : z >= 16 ? 2000 : 2600);
      const maxCells = isMobile() ? 36 : 90;
      const b = map.getBounds(), c = map.getCenter();
      const kx = 111320 * Math.cos(c.lat * Math.PI / 180), ky = 110950;
      const ix0 = Math.floor((b.getWest() - grid.x0) / grid.dlon), ix1 = Math.floor((b.getEast() - grid.x0) / grid.dlon);
      const iy0 = Math.floor((b.getSouth() - grid.y0) / grid.dlat), iy1 = Math.floor((b.getNorth() - grid.y0) / grid.dlat);
      const out = [];
      for (let ix = Math.max(0, ix0); ix <= Math.min(999, ix1); ix++) {
        for (let iy = Math.max(0, iy0); iy <= Math.min(999, iy1); iy++) {
          const g = ix * 1000 + iy;
          if (!nonEmpty.has(g)) continue;
          const cx = grid.x0 + (ix + 0.5) * grid.dlon, cy = grid.y0 + (iy + 0.5) * grid.dlat;
          const d = Math.hypot((cx - c.lng) * kx, (cy - c.lat) * ky);
          if (d <= radius) out.push([d, g]);
        }
      }
      out.sort((a, b) => a[0] - b[0]);
      return out.slice(0, maxCells).map(x => x[1]);
    }

    function update() {
      wanted = computeWanted();
      for (const g of wanted) {
        if (!cells.has(g) && !pending.has(g)) { pending.add(g); worker.postMessage({ type: 'mesh', g }); }
      }
      // roof imagery for the nearest cells only (it is the heavy part)
      const roofN = isMobile() ? 6 : 16;
      wanted.forEach((g, i) => { const c = cells.get(g); if (c && i < roofN && !c.roofState) loadRoof(c); });
      evict();
      publish();
      map.triggerRepaint();
    }

    // tell the app which cells are drawn here, so it can hide their plain extrusions
    function publish() {
      const shown = wanted.filter(g => drawable(cells.get(g))).sort((a, b) => a - b);
      const key = shown.join(',');
      if (key !== lastShown) { lastShown = key; onCells(shown); }
    }

    function evict() {
      const keep = new Set(wanted);
      const all = [...cells.values()].filter(c => !keep.has(c.g)).sort((a, b) => a.used - b.used);
      const maxKept = isMobile() ? 60 : 160;
      while (cells.size > maxKept && all.length) {
        const c = all.shift();
        if (gl && c.vbo) gl.deleteBuffer(c.vbo);
        if (gl && c.zbo) gl.deleteBuffer(c.zbo);
        if (gl && c.roof) gl.deleteTexture(c.roof);
        cells.delete(c.g);
      }
      // free roof textures of cells that scrolled away
      let roofs = [...cells.values()].filter(c => c.roof && !keep.has(c.g));
      for (const c of roofs.slice(0, Math.max(0, roofs.length - 8))) { gl.deleteTexture(c.roof); c.roof = null; c.roofState = null; }
    }

    let roofLoads = 0;
    const roofQueue = [];
    function loadRoof(c) {
      c.roofState = 'loading';
      roofQueue.push(c);
      pumpRoofs();
    }
    function pumpRoofs() {
      while (roofLoads < 3 && roofQueue.length) {
        const c = roofQueue.shift();
        if (!cells.has(c.g)) continue;
        roofLoads++;
        fetchRoof(c).finally(() => { roofLoads--; pumpRoofs(); });
      }
    }
    async function fetchRoof(c) {
      const t = c.tex, w = t.x1 - t.x0 + 1, h = t.y1 - t.y0 + 1;
      const canvas = document.createElement('canvas');
      canvas.width = w * 256; canvas.height = h * 256;
      const ctx = canvas.getContext('2d');
      const jobs = [];
      let ok = 0;
      for (let x = t.x0; x <= t.x1; x++) for (let y = t.y0; y <= t.y1; y++) {
        jobs.push(new Promise(res => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => { ctx.drawImage(img, (x - t.x0) * 256, (y - t.y0) * 256); ok++; res(); };
          img.onerror = () => res();
          img.src = imagery.replace('{z}', t.z).replace('{x}', x).replace('{y}', y);
        }));
      }
      await Promise.all(jobs);
      if (!ok || !gl || !cells.has(c.g)) { c.roofState = 'failed'; return; }
      try {
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        c.roof = tex; c.roofState = 'ok';
        map.triggerRepaint();
      } catch (e) {
        c.roofState = 'failed';   // e.g. imagery served without CORS headers: keep the plain roofs
      }
    }

    function onWorker(e) {
      const m = e.data;
      if (m.type === 'ready') { nonEmpty = new Set(m.cells); ready = true; update(); return; }
      if (m.type === 'error') { console.warn('textured buildings:', m.message); pending.delete(m.g); return; }
      if (m.type === 'mesh') {
        pending.delete(m.g);
        const c = { g: m.g, count: m.count, origin: m.origin, scale: m.scale, tex: m.tex, vbo: null, roof: null, roofState: null, used: performance.now(), buf: m.buf, bl: m.bl, zbo: null, zOk: false };
        if (terrainOn) groundCell(c);
        cells.set(m.g, c);
        if (wanted.includes(m.g)) {
          const i = wanted.indexOf(m.g);
          if (i < (isMobile() ? 6 : 16)) loadRoof(c);
        }
        clearTimeout(publishTimer); publishTimer = setTimeout(() => { publish(); map.triggerRepaint(); }, 120);
        map.triggerRepaint();
      }
    }
    let publishTimer;

    // Ground height under each building, read straight from the map's loaded elevation tiles.
    // MapLibre answers 0 where no elevation tile is loaded yet; nothing in Malatya is at sea level,
    // so anything under 1 m means "not loaded yet".
    function elevation(lng, lat) {
      const t = map.terrain;
      if (!t || !t.getElevationForLngLatZoom) return map.queryTerrainElevation([lng, lat]);
      return t.getElevationForLngLatZoom(new maplibregl.LngLat(lng, lat), 14);
    }
    function groundCell(c) {
      if (!gl || !terrainOn || !c.count) return false;
      const z = new Float32Array(c.count);
      let missing = false;
      for (let i = 0; i < c.bl.length; i += 4) {
        let e = elevation(c.bl[i], c.bl[i + 1]);
        if (e == null || e < 1) { missing = true; e = 0; }
        z.fill(e, c.bl[i + 2], c.bl[i + 2] + c.bl[i + 3]);
      }
      // wait until every building has a height: drawing at 0 m would put it under the terrain.
      // Until then the cell keeps its plain extrusions (it is not published), and the next idle retries.
      if (missing) return false;
      if (!c.zbo) c.zbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, c.zbo);
      gl.bufferData(gl.ARRAY_BUFFER, z, gl.STATIC_DRAW);
      c.zOk = true;
      return true;
    }
    // force: redo cells that already have heights too (sharper elevation tiles have arrived)
    function groundAll(force) {
      if (!terrainOn) return;
      let changed = false;
      for (const g of wanted) { const c = cells.get(g); if (c && (force === true || !c.zOk) && groundCell(c)) changed = true; }
      if (changed) { publish(); map.triggerRepaint(); }
    }
    map.on('idle', groundAll);
    let demTimer;
    map.on('sourcedata', e => {
      if (!terrainOn || !e.tile || !map.getTerrain() || e.sourceId !== map.getTerrain().source) return;
      clearTimeout(demTimer); demTimer = setTimeout(() => groundAll(true), 300);
    });

    const layer = {
      id: 'buildings-tex', type: 'custom', renderingMode: '3d',
      onAdd(m, g) {
        if (!supported(g)) { console.warn('textured buildings need WebGL2'); return; }
        if (gl !== g) { gl = g; compile(); }
      },
      render(g, args) {
        if (!active || !prog || !wanted.length) return;
        const P = args.defaultProjectionData && args.defaultProjectionData.mainMatrix ? args.defaultProjectionData.mainMatrix : args.modelViewProjectionMatrix;
        gl.useProgram(prog);
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
        gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
        gl.uniform1f(loc.u_sel, sel); gl.uniform1f(loc.u_hover, hover); gl.uniform1f(loc.u_dark, dark);
        gl.uniform1i(loc.u_roof, 0);
        gl.activeTexture(gl.TEXTURE0);
        const now = performance.now();
        for (const gid of wanted) {
          const c = cells.get(gid);
          if (!c || !c.count) continue;
          c.used = now;
          if (!c.vbo) {
            c.vbo = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, c.vbo);
            gl.bufferData(gl.ARRAY_BUFFER, c.buf, gl.STATIC_DRAW);
            c.buf = null;
          }
          const s = c.scale;
          const model = new Float64Array([s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, c.origin[0], c.origin[1], 0, 1]);
          gl.uniformMatrix4fv(loc.u_matrix, false, new Float32Array(mul(P, model)));
          gl.bindBuffer(gl.ARRAY_BUFFER, c.vbo);
          const st = 44;
          gl.enableVertexAttribArray(loc.a_pos); gl.vertexAttribPointer(loc.a_pos, 3, gl.FLOAT, false, st, 0);
          gl.enableVertexAttribArray(loc.a_uv); gl.vertexAttribPointer(loc.a_uv, 2, gl.FLOAT, false, st, 12);
          gl.enableVertexAttribArray(loc.a_n); gl.vertexAttribPointer(loc.a_n, 2, gl.FLOAT, false, st, 20);
          gl.enableVertexAttribArray(loc.a_info); gl.vertexAttribPointer(loc.a_info, 4, gl.FLOAT, false, st, 28);
          if (terrainOn) {
            if (!c.zbo) continue;
            gl.bindBuffer(gl.ARRAY_BUFFER, c.zbo);
            gl.enableVertexAttribArray(loc.a_ground); gl.vertexAttribPointer(loc.a_ground, 1, gl.FLOAT, false, 4, 0);
          } else {
            gl.disableVertexAttribArray(loc.a_ground); gl.vertexAttrib1f(loc.a_ground, 0);
          }
          gl.bindTexture(gl.TEXTURE_2D, c.roof);
          gl.uniform1f(loc.u_hasRoof, c.roof ? 1 : 0);
          gl.drawArrays(gl.TRIANGLES, 0, c.count);
        }
        for (const n of ['a_pos', 'a_uv', 'a_n', 'a_info', 'a_ground']) gl.disableVertexAttribArray(loc[n]);
      },
    };

    let moveTimer;
    map.on('moveend', update);
    map.on('move', () => { clearTimeout(moveTimer); moveTimer = setTimeout(update, 250); });

    return {
      layer,
      start(url) {
        if (worker || typeof Worker === 'undefined') return;
        worker = new Worker(workerUrl);
        worker.onmessage = onWorker;
        worker.postMessage({ type: 'init', url: new URL(url, location.href).href, grid });
      },
      setActive(on) {
        on = !!on && !!prog;
        if (on === active) return;
        active = on;
        update();
        if (!active) { lastShown = ''; onCells([]); }
      },
      setHighlight(s, h) { sel = s == null ? -1 : s; hover = h == null ? -1 : h; map.triggerRepaint(); },
      setDark(d) { dark = d ? 1 : 0; map.triggerRepaint(); },
      setTerrain(on) {
        on = !!on;
        if (on === terrainOn) return;
        terrainOn = on;
        for (const c of cells.values()) { if (c.zbo && gl) gl.deleteBuffer(c.zbo); c.zbo = null; c.zOk = false; }
        lastShown = ''; publish();
        groundAll(); map.triggerRepaint();
      },
      republish() { lastShown = ''; publish(); },
      get shown() { return lastShown ? lastShown.split(',').map(Number) : []; },
      get supported() { return !!prog; },
    };
  }

  window.TexturedBuildings = { create };
})();
