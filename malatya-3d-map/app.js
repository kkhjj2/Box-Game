/* Malatya 3D — interactive city map */
(() => {
  'use strict';

  // ------------------------------------------------------------------ config
  const STYLES = { light: 'https://tiles.openfreemap.org/styles/liberty', dark: 'https://tiles.openfreemap.org/styles/dark' };
  const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
  const SAT_TILES = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?blankTile=false';
  const DEM_TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
  // backup street map if OpenFreeMap is down: OpenStreetMap's own tiles, brightness inverted for dark mode
  const FALLBACK_TILES = ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'];
  const FALLBACK_DARK_PAINT = { 'raster-brightness-min': 0.9, 'raster-brightness-max': 0.08, 'raster-saturation': -0.55, 'raster-contrast': 0.1 };
  const HOME = { center: [38.3115, 38.3528], zoom: 15.4, pitch: 60, bearing: -20 };
  const BOUNDS = [[38.08, 38.20], [38.54, 38.52]];
  const FONT = ['Noto Sans Bold'];
  // Map colours per theme. Height ramps run light-to-dark on a light map and dark-to-light on a dark one,
  // so tall buildings always stand out from the ground.
  const PALETTE = {
    light: {
      plain: '#e6dfd5', plain2d: '#d3c7b7', plainSat: '#f4f0ea', sel: '#1c7ed6', hover: '#ffd43b',
      ramp: [3, '#fde9cf', 9, '#f9c27f', 15, '#f08a24', 22, '#c9531c', 32, '#8e2f19', 50, '#4f1a10'],
      mLine: '#b4561a', mText: '#8a3d0c', mHalo: '#ffffff', hl: '#e8590c', measure: '#c9650c', measurePt: '#ffffff',
      bg: '#efe9e1', hsShadow: '#5a4632', hsHi: '#fffaf0', light: 0.4, theme: '#f08a24',
      sky: { 'sky-color': '#a9cbeb', 'horizon-color': '#f1e7da', 'fog-color': '#f1e7da', 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.7 },
    },
    dark: {
      plain: '#5b554d', plain2d: '#4a443d', plainSat: '#e9e3da', sel: '#4dabf7', hover: '#ffd43b',
      ramp: [3, '#4a3420', 9, '#7a4a1e', 15, '#c0641c', 22, '#f08a24', 32, '#f9b25e', 50, '#ffe2b8'],
      mLine: '#f4a259', mText: '#f8c99a', mHalo: '#1a1714', hl: '#ff922b', measure: '#f4a259', measurePt: '#221f1b',
      bg: '#1d1b19', hsShadow: '#000000', hsHi: '#6b6157', light: 0.32, theme: '#221f1b',
      sky: { 'sky-color': '#0f1722', 'horizon-color': '#2a2520', 'fog-color': '#1c1a17', 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.7 },
    },
  };
  const P = () => PALETTE[state.theme] || PALETTE.light;
  const HEIGHT = ['interpolate', ['linear'], ['zoom'], 12, 0, 13.6, ['get', 'h']];

  // ------------------------------------------------------------------ text
  const I18N = {
    en: {
      subtitle: 'City centre map', searchPh: 'Search neighbourhood, street, place…', searchPhShort: 'Search Malatya', clear: 'Clear', close: 'Close',
      zoomIn: 'Zoom in', zoomOut: 'Zoom out', compass: 'Reset north', toggle3d: 'Switch 2D / 3D', home: 'Back to city centre',
      locate: 'My location', measure: 'Measure', layers: 'Layers', fullscreen: 'Full screen',
      basemap: 'Base map', map: 'Map', satellite: 'Satellite', labels: 'Roads and labels on satellite', show: 'Show',
      buildings: 'Buildings', mahalle: 'Neighbourhood boundaries', terrain: 'Terrain (elevation)', colorBy: 'Building colour',
      plain: 'Plain', byHeight: 'Height', bySource: 'Data source',
      dataNote: 'Buildings from Overture Maps (OpenStreetMap and Microsoft AI-traced footprints). Most heights are estimated.',
      measureDist: 'Distance', measureArea: 'Area', measureHint: 'Click the map to add points. Double-click to finish.',
      loading: 'Loading buildings', loadFail: 'Could not load the buildings. Check your connection and reload.',
      count: '{n} buildings', building: 'Building', floors: 'Floors', height: 'Height', footprint: 'Footprint',
      gross: 'Floor area', type: 'Type', source: 'Data source', lastEdit: 'Last mapped', coords: 'Coordinates',
      inside: 'Places in this building', est: 'est.', neighbourhood: 'Neighbourhood',
      estNote: 'Floors and height are estimated from the footprint size and how built-up the area around it is. This building has no recorded height.',
      dataNote2: 'Height comes from the map data.', osm: 'OpenStreetMap', ms: 'Microsoft (AI-traced from imagery)',
      openOsm: 'OpenStreetMap', gmaps: 'Google Maps', copy: 'Copy coordinates', copied: 'Coordinates copied', zoomTo: 'Zoom to',
      noResults: 'No results', tm: 'Neighbourhood', ts: 'Street', tp: 'Place', tb: 'Building', tc: 'Coordinates',
      legendHeight: 'Building height', legendSource: 'Footprint source', outside: 'Your location is outside Malatya city centre.',
      locErr: 'Your location is not available.', storey: '{n}-storey building', approx: 'about', malatya: 'Malatya',
      switchTo: 'Satellite', switchToMap: 'Map', themeDark: 'Dark mode', themeLight: 'Light mode',
      textures: 'Building textures (windows and roofs)', texturesOff: 'Shown in 3D with plain building colours.',
      texturesZoom: 'Shown when zoomed in close.', texturesNoGl: 'Your browser does not support WebGL2, which textures need.',
    },
    tr: {
      subtitle: 'Şehir merkezi haritası', searchPh: 'Mahalle, cadde, sokak, yer ara…', searchPhShort: 'Malatya\'da ara', clear: 'Temizle', close: 'Kapat',
      zoomIn: 'Yakınlaş', zoomOut: 'Uzaklaş', compass: 'Kuzeye döndür', toggle3d: '2B / 3B geçiş', home: 'Şehir merkezine dön',
      locate: 'Konumum', measure: 'Ölçüm', layers: 'Katmanlar', fullscreen: 'Tam ekran',
      basemap: 'Altlık harita', map: 'Harita', satellite: 'Uydu', labels: 'Uyduda yollar ve etiketler', show: 'Göster',
      buildings: 'Binalar', mahalle: 'Mahalle sınırları', terrain: 'Arazi (yükselti)', colorBy: 'Bina rengi',
      plain: 'Düz', byHeight: 'Yükseklik', bySource: 'Veri kaynağı',
      dataNote: 'Binalar Overture Maps verisidir (OpenStreetMap ve Microsoft yapay zekâ çizimleri). Yüksekliklerin çoğu tahminidir.',
      measureDist: 'Mesafe', measureArea: 'Alan', measureHint: 'Nokta eklemek için haritaya tıklayın. Bitirmek için çift tıklayın.',
      loading: 'Binalar yükleniyor', loadFail: 'Binalar yüklenemedi. Bağlantınızı kontrol edip sayfayı yenileyin.',
      count: '{n} bina', building: 'Bina', floors: 'Kat', height: 'Yükseklik', footprint: 'Taban alanı',
      gross: 'İnşaat alanı', type: 'Tür', source: 'Veri kaynağı', lastEdit: 'Son düzenleme', coords: 'Koordinat',
      inside: 'Bu binadaki yerler', est: 'tahmini', neighbourhood: 'Mahalle',
      estNote: 'Kat sayısı ve yükseklik, taban alanından ve çevredeki yapılaşma yoğunluğundan tahmin edildi. Bu bina için kayıtlı yükseklik yok.',
      dataNote2: 'Yükseklik harita verisinden alındı.', osm: 'OpenStreetMap', ms: 'Microsoft (uydu görüntüsünden yapay zekâ ile çizildi)',
      openOsm: 'OpenStreetMap', gmaps: 'Google Haritalar', copy: 'Koordinatı kopyala', copied: 'Koordinat kopyalandı', zoomTo: 'Yakınlaş',
      noResults: 'Sonuç bulunamadı', tm: 'Mahalle', ts: 'Cadde / Sokak', tp: 'Yer', tb: 'Bina', tc: 'Koordinat',
      legendHeight: 'Bina yüksekliği', legendSource: 'Taban izi kaynağı', outside: 'Konumunuz Malatya şehir merkezinin dışında.',
      locErr: 'Konumunuza ulaşılamadı.', storey: '{n} katlı bina', approx: 'yaklaşık', malatya: 'Malatya',
      switchTo: 'Uydu', switchToMap: 'Harita', themeDark: 'Karanlık mod', themeLight: 'Aydınlık mod',
      textures: 'Bina dokuları (pencere ve çatı)', texturesOff: '3B modda ve düz bina renginde görünür.',
      texturesZoom: 'Yakınlaştırınca görünür.', texturesNoGl: 'Tarayıcınız dokular için gereken WebGL2\'yi desteklemiyor.',
    },
  };
  const CLASSES = {
    apartments: ['Apartment building', 'Apartman'], barn: ['Barn', 'Ahır'], cabin: ['Cabin', 'Kulübe'], church: ['Church', 'Kilise'],
    commercial: ['Commercial building', 'Ticari bina'], detached: ['Detached house', 'Müstakil ev'], farm: ['Farmhouse', 'Çiftlik evi'],
    farm_auxiliary: ['Farm building', 'Çiftlik yapısı'], grandstand: ['Grandstand', 'Tribün'], greenhouse: ['Greenhouse', 'Sera'],
    hospital: ['Hospital', 'Hastane'], hotel: ['Hotel', 'Otel'], house: ['House', 'Müstakil ev'], hut: ['Hut', 'Kulübe'],
    industrial: ['Industrial building', 'Sanayi yapısı'], kindergarten: ['Kindergarten', 'Anaokulu'], library: ['Library', 'Kütüphane'],
    mosque: ['Mosque', 'Cami'], office: ['Office building', 'Ofis binası'], outbuilding: ['Outbuilding', 'Müştemilat'],
    public: ['Public building', 'Kamu binası'], residential: ['Residential building', 'Konut'], retail: ['Shop building', 'Mağaza binası'],
    roof: ['Canopy', 'Sundurma'], school: ['School', 'Okul'], semidetached_house: ['Semi-detached house', 'İkiz ev'],
    service: ['Service building', 'Hizmet binası'], shed: ['Shed', 'Baraka'], shelter: ['Shelter', 'Barınak'], terrace: ['Terraced houses', 'Sıra evler'],
    train_station: ['Train station', 'Tren garı'], university: ['University building', 'Üniversite binası'], warehouse: ['Warehouse', 'Depo'],
  };
  const CATS = {
    restaurant: ['Restaurant', 'Restoran'], hardware_home_and_garden_store: ['Hardware store', 'Hırdavat'], real_estate_service: ['Real estate', 'Emlak'],
    food_and_beverage_store: ['Food shop', 'Gıda'], fashion_and_apparel_store: ['Clothing store', 'Giyim'], historic_site: ['Historic site', 'Tarihi yer'],
    automotive_service: ['Car service', 'Oto servis'], cafe: ['Café', 'Kafe'], casual_eatery: ['Eatery', 'Lokanta'], event_or_party_service: ['Events', 'Organizasyon'],
    electronics_store: ['Electronics', 'Elektronik'], elementary_school: ['Primary school', 'İlkokul'], personal_or_beauty_service: ['Beauty salon', 'Güzellik salonu'],
    home_service: ['Home services', 'Ev hizmetleri'], professional_service: ['Professional services', 'Profesyonel hizmet'], atm: ['ATM', 'ATM'],
    government_office: ['Government office', 'Kamu kurumu'], wellness_service: ['Wellness', 'Sağlıklı yaşam'], arts_and_entertainment: ['Arts & entertainment', 'Sanat ve eğlence'],
    bank_or_credit_union: ['Bank', 'Banka'], shopping: ['Shopping', 'Alışveriş'], park: ['Park', 'Park'], building_or_construction_service: ['Construction', 'İnşaat'],
    place_of_learning: ['Education', 'Eğitim'], muslim_place_of_worship: ['Mosque', 'Cami'], lodging: ['Lodging', 'Konaklama'], auto_dealer: ['Car dealer', 'Oto galeri'],
    gym: ['Gym', 'Spor salonu'], hotel: ['Hotel', 'Otel'], social_or_community_service: ['Community service', 'Sosyal hizmet'], coffee_shop: ['Coffee shop', 'Kahveci'],
    travel_service: ['Travel agency', 'Seyahat acentesi'], diagnostics_imaging_or_lab_service: ['Medical lab', 'Tıbbi laboratuvar'], gas_station: ['Fuel station', 'Akaryakıt istasyonu'],
    fueling_station: ['Fuel station', 'Akaryakıt istasyonu'], financial_service: ['Finance', 'Finans'], education: ['Education', 'Eğitim'],
    corporate_or_business_office: ['Office', 'Ofis'], campus_building: ['Campus building', 'Kampüs binası'], shopping_mall: ['Shopping mall', 'AVM'],
    manufacturer: ['Manufacturer', 'Üretici'], hospital: ['Hospital', 'Hastane'], high_school: ['High school', 'Lise'], pharmacy_and_drug_store: ['Pharmacy', 'Eczane'],
    flowers_and_gifts_store: ['Florist & gifts', 'Çiçekçi ve hediyelik'], rental_service: ['Rental', 'Kiralama'], dental_clinic: ['Dentist', 'Diş kliniği'],
    books_music_and_video_store: ['Bookshop', 'Kitapçı'], fast_food_restaurant: ['Fast food', 'Fast food'], preschool: ['Preschool', 'Anaokulu'],
    specialty_school: ['Course centre', 'Kurs merkezi'], printing_service: ['Print shop', 'Matbaa'], convenience_store: ['Corner shop', 'Market'],
    community_and_government: ['Public service', 'Kamu hizmeti'], military_site: ['Military site', 'Askeri alan'], department_store: ['Department store', 'Büyük mağaza'],
    college_university: ['University', 'Üniversite'], middle_school: ['Middle school', 'Ortaokul'], animal_or_pet_service: ['Pet services', 'Evcil hayvan hizmeti'],
    bar: ['Bar', 'Bar'], public_plaza: ['Square', 'Meydan'], vehicle_parts_store: ['Car parts', 'Oto yedek parça'], art_gallery: ['Art gallery', 'Sanat galerisi'],
    sporting_goods_store: ['Sports shop', 'Spor mağazası'], attorney_or_law_firm: ['Law firm', 'Hukuk bürosu'], museum: ['Museum', 'Müze'], garden: ['Garden', 'Bahçe'],
    taxi_or_ride_share_service: ['Taxi', 'Taksi'], sport_or_fitness_facility: ['Sports facility', 'Spor tesisi'], parking: ['Parking', 'Otopark'],
    community_center: ['Community centre', 'Kültür merkezi'], farm: ['Farm', 'Çiftlik'], stadium_arena: ['Stadium', 'Stadyum'], police_station: ['Police station', 'Karakol'],
    health_care: ['Health care', 'Sağlık'], superstore: ['Supermarket', 'Süpermarket'], bridge: ['Bridge', 'Köprü'], public_transit_facility_or_service: ['Public transport', 'Toplu taşıma'],
    farmers_market: ['Market', 'Pazar yeri'], mountain: ['Mountain', 'Dağ'], religious_organization: ['Religious organisation', 'Dini kuruluş'],
  };

  // ------------------------------------------------------------------ helpers
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const store = {
    get(k, d) { try { const v = localStorage.getItem('mlt3d.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('mlt3d.' + k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
  };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const lc = () => (state.lang === 'tr' ? 'tr-TR' : 'en-GB');
  const fmt = (n, d = 0) => new Intl.NumberFormat(lc(), { maximumFractionDigits: d, minimumFractionDigits: d }).format(n);
  const t = (k, vars) => {
    let s = (I18N[state.lang] && I18N[state.lang][k]) ?? I18N.en[k] ?? k;
    if (vars) for (const v in vars) s = s.replace('{' + v + '}', vars[v]);
    return s;
  };
  const pick = (dict, key) => { const e = dict[key]; return e ? e[state.lang === 'tr' ? 1 : 0] : null; };
  const pretty = k => k ? k.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()) : '';
  const catLabel = k => pick(CATS, k) || pretty(k);
  const norm = s => String(s).toLocaleLowerCase('tr').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i');
  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg; el.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
  }
  function tileUrl(tpl, lon, lat, z) {
    const n = 2 ** z, r = lat * Math.PI / 180;
    const x = Math.floor((lon + 180) / 360 * n);
    const y = Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n);
    return tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y);
  }
  function haversine(a, b) {
    const R = 6371008.8, r = Math.PI / 180;
    const dLat = (b[1] - a[1]) * r, dLon = (b[0] - a[0]) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function ringArea(pts) {
    if (pts.length < 3) return 0;
    const lat0 = pts.reduce((s, p) => s + p[1], 0) / pts.length * Math.PI / 180;
    const kx = 111320 * Math.cos(lat0), ky = 110574;
    let a = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      a += (p[0] * kx) * (q[1] * ky) - (q[0] * kx) * (p[1] * ky);
    }
    return Math.abs(a) / 2;
  }
  function centroid(geom) {
    const ring = geom.type === 'Polygon' ? geom.coordinates[0] : geom.coordinates[0][0];
    let a = 0, cx = 0, cy = 0;
    for (let i = 0; i < ring.length - 1; i++) {
      const [x0, y0] = ring[i], [x1, y1] = ring[i + 1];
      const f = x0 * y1 - x1 * y0;
      a += f; cx += (x0 + x1) * f; cy += (y0 + y1) * f;
    }
    if (Math.abs(a) < 1e-14) return ring[0];
    return [cx / (3 * a), cy / (3 * a)];
  }
  const fmtLen = m => (m < 1000 ? `${fmt(m)} m` : `${fmt(m / 1000, m < 10000 ? 2 : 1)} km`);
  const fmtArea = a => (a < 10000 ? `${fmt(a)} m²` : a < 1e6 ? `${fmt(a / 10000, 2)} ha` : `${fmt(a / 1e6, 2)} km²`);
  const fmtLL = ([lon, lat]) => `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
  // data files are requested with their content hash, so browsers never mix a new app with old data
  const dataUrl = name => {
    const v = state.meta && state.meta.files && state.meta.files[name];
    return `data/${name}.json` + (v ? `?v=${v}` : '');
  };

  // ------------------------------------------------------------------ state
  const state = {
    lang: store.get('lang', (navigator.language || '').toLowerCase().startsWith('tr') ? 'tr' : 'en'),
    theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
    buildingsUrl: null,
    mahallePts: null,
    base: store.get('base', 'map'),
    labels: store.get('labels', true),
    buildings: true,
    mahalle: store.get('mahalle', false),
    terrain: store.get('terrain', false),
    textures: store.get('textures', true),
    color: store.get('color', 'plain'),
    is3d: true,
    vector: true,
    meta: null,
    hover: null,
    selected: null,
    selectedFeature: null,
    measure: null,
    baseLayers: [],
    search: [],
    mahalleHl: null,
  };
  let map, tex = null;

  // ------------------------------------------------------------------ language
  function applyLang() {
    document.documentElement.lang = state.lang;
    $$('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    $$('[data-i18n-ph]').forEach(el => { el.placeholder = t(innerWidth < 560 ? el.dataset.i18nPh + 'Short' : el.dataset.i18nPh); });
    $$('[data-i18n-title]').forEach(el => { el.title = t(el.dataset.i18nTitle); el.setAttribute('aria-label', el.title); });
    $('#lang').textContent = state.lang === 'tr' ? 'EN' : 'TR';
    $('#lang').setAttribute('aria-label', state.lang === 'tr' ? 'Switch to English' : 'Türkçeye geç');
    if (state.meta) $('#count').textContent = t('count', { n: fmt(state.meta.buildings) });
    updateBaseToggle();
    updateThemeChrome();
    renderLegend();
    if (state.selectedFeature) renderInfo(state.selectedFeature);
    if (state.measure) updateMeasure();
    if (!$('#results').hidden) runSearch();
  }

  // ------------------------------------------------------------------ style
  const styleCache = {};
  async function loadBaseStyle(theme) {
    try {
      if (!styleCache[theme]) {
        const r = await fetch(STYLES[theme]);
        if (!r.ok) throw new Error('style ' + r.status);
        const s = await r.json();
        s.layers = s.layers.filter(l => l['source-layer'] !== 'building');
        delete s.projection; delete s.terrain; delete s.sky; delete s.light;
        styleCache[theme] = s;
      }
      state.vector = true;
      return JSON.parse(JSON.stringify(styleCache[theme]));
    } catch (e) {
      console.warn('Vector base map unavailable, using raster fallback', e);
      state.vector = false;
      return {
        version: 8, glyphs: GLYPHS,
        sources: { osm: { type: 'raster', tiles: FALLBACK_TILES, tileSize: 256, maxzoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>' } },
        layers: [
          { id: 'background', type: 'background', paint: { 'background-color': PALETTE[theme].bg } },
          { id: 'osm', type: 'raster', source: 'osm', paint: theme === 'dark' ? FALLBACK_DARK_PAINT : {} },
        ],
      };
    }
  }

  function prepareStyle(style) {
    style.sources.satellite = {
      type: 'raster', tiles: [SAT_TILES], tileSize: 256, maxzoom: 19,
      attribution: 'Imagery © <a href="https://www.esri.com/">Esri</a>, Maxar, Earthstar Geographics',
    };
    let i = style.layers.findIndex(l => l.type !== 'background');
    if (i < 0) i = style.layers.length;
    style.layers.splice(i, 0, { id: 'satellite', type: 'raster', source: 'satellite', layout: { visibility: 'none' } });
    return style;
  }

  const OWN = new Set(['satellite', 'hillshade', 'buildings-3d', 'buildings-pick', 'buildings-tex', 'mahalle-line', 'mahalle-hl', 'mahalle-label', 'measure-fill', 'measure-line', 'measure-pts']);

  function captureBaseLayers() {
    state.baseLayers = map.getStyle().layers.filter(l => !OWN.has(l.id)).map(l => {
      const o = { id: l.id, type: l.type, sl: l['source-layer'] || '', vis: (l.layout && l.layout.visibility) || 'visible', paint: {} };
      const props = l.type === 'symbol' ? ['text-color', 'text-halo-color', 'text-halo-width'] : l.type === 'line' ? ['line-opacity'] : [];
      for (const p of props) o.paint[p] = map.getPaintProperty(l.id, p);
      return o;
    });
  }

  function firstSymbolId() {
    const l = map.getStyle().layers.find(x => x.type === 'symbol' && !OWN.has(x.id));
    return l ? l.id : undefined;
  }

  function setVis(id, on) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
  }
  function setSrc(id, data) {
    const src = map.getSource(id);
    if (src) src.setData(data);
  }
  function setPaint(id, p, v) {
    try { map.setPaintProperty(id, p, v); } catch (e) { /* layer without this property */ }
  }

  // ------------------------------------------------------------------ building colours
  function buildingColor() {
    const sat = state.base === 'satellite';
    let base;
    const pal = P();
    if (state.color === 'height') {
      base = ['interpolate', ['linear'], ['get', 'h'], ...pal.ramp];
    } else if (state.color === 'source') {
      base = ['match', ['get', 's'], 0, '#7fa7d6', '#f4a259'];
    } else {
      base = sat ? pal.plainSat : state.is3d ? pal.plain : pal.plain2d;
    }
    return ['case',
      ['boolean', ['feature-state', 'selected'], false], pal.sel,
      ['boolean', ['feature-state', 'hover'], false], pal.hover,
      base];
  }

  function applyBuildingStyle() {
    if (!map.getLayer('buildings-3d')) return;
    setPaint('buildings-3d', 'fill-extrusion-color', buildingColor());
    setPaint('buildings-3d', 'fill-extrusion-opacity', state.base === 'satellite' ? 0.86 : 0.94);
    setVis('buildings-3d', state.buildings);
    setVis('buildings-pick', state.buildings);
    renderLegend();
    applyTextured();
  }

  // Textured buildings replace the plain blocks near the camera in 3D with plain colours.
  function applyTextured() {
    const can = state.buildings && state.is3d && state.color === 'plain';
    const row = $('#row-textures');
    const why = !tex ? '' : !tex.supported ? t('texturesNoGl') : !can ? t('texturesOff') : t('texturesZoom');
    row.classList.toggle('disabled', !can || !tex || !tex.supported);
    $('#tex-why').textContent = why;
    if (tex) { tex.setTerrain(state.terrain); tex.setActive(can && state.textures); }
  }
  function hideCells(ids) {
    if (!map.getLayer('buildings-3d')) return;
    map.setFilter('buildings-3d', ids.length ? ['!', ['in', ['get', 'g'], ['literal', ids]]] : null);
  }

  function rampCss() {
    const r = P().ramp, lo = r[0], hi = r[r.length - 2];
    const stops = [];
    for (let i = 0; i < r.length; i += 2) stops.push(`${r[i + 1]} ${Math.round((r[i] - lo) / (hi - lo) * 100)}%`);
    return stops.join(',');
  }
  function renderLegend() {
    const el = $('#legend');
    if (!state.buildings || state.color === 'plain') { el.hidden = true; return; }
    if (state.color === 'height') {
      el.innerHTML = `<b>${esc(t('legendHeight'))}</b>
        <div class="ramp" style="background:linear-gradient(90deg,${rampCss()})"></div>
        <div class="ticks"><span>3 m</span><span>15 m</span><span>30 m</span><span>50 m+</span></div>`;
    } else {
      el.innerHTML = `<b>${esc(t('legendSource'))}</b>
        <div class="sw"><i style="background:#7fa7d6"></i>${esc(t('osm'))}</div>
        <div class="sw"><i style="background:#f4a259"></i>${esc(t('ms'))}</div>`;
    }
    el.hidden = false;
  }

  // ------------------------------------------------------------------ base map switching
  function applyBase() {
    const sat = state.base === 'satellite';
    setVis('satellite', sat);
    for (const l of state.baseLayers) {
      let show;
      if (!sat) show = l.vis !== 'none';
      else if (l.type === 'symbol') show = state.labels && l.vis !== 'none';
      else if (l.type === 'line') show = state.labels && l.vis !== 'none' && (l.sl === 'transportation' || l.sl === 'boundary' || l.sl === 'transportation_name');
      else show = false;
      setVis(l.id, show);
      if (l.type === 'symbol') {
        setPaint(l.id, 'text-color', sat ? '#ffffff' : l.paint['text-color']);
        setPaint(l.id, 'text-halo-color', sat ? 'rgba(20,16,12,0.85)' : l.paint['text-halo-color']);
        setPaint(l.id, 'text-halo-width', sat ? 1.4 : l.paint['text-halo-width']);
      } else if (l.type === 'line') {
        setPaint(l.id, 'line-opacity', sat ? 0.55 : l.paint['line-opacity']);
      }
    }
    setVis('hillshade', state.terrain && !sat);
    const pal = P();
    setPaint('mahalle-line', 'line-color', sat ? '#ffd8a8' : pal.mLine);
    setPaint('mahalle-label', 'text-color', sat ? '#ffffff' : pal.mText);
    setPaint('mahalle-label', 'text-halo-color', sat ? 'rgba(20,16,12,0.85)' : pal.mHalo);
    applyBuildingStyle();
    $$('.basecard').forEach(b => b.classList.toggle('on', b.dataset.base === state.base));
    $('#row-labels').classList.toggle('disabled', !sat || !state.vector);
    updateBaseToggle();
  }

  function updateBaseToggle() {
    const sat = state.base === 'satellite';
    const el = $('#basetoggle');
    el.querySelector('.bt-label').textContent = sat ? t('switchToMap') : t('switchTo');
    el.querySelector('.thumb').style.backgroundImage = `url("${sat ? thumbMap() : THUMB_SAT}")`;
  }
  const THUMB_SAT = tileUrl(SAT_TILES, HOME.center[0], HOME.center[1], 15);
  const thumbMap = () => `thumbs/map-${state.theme}.svg`;

  function setBase(b) {
    state.base = b; store.set('base', b); applyBase();
  }

  // ------------------------------------------------------------------ layers
  function addOwnLayers() {
    const before = firstSymbolId();
    map.addSource('dem', { type: 'raster-dem', tiles: [DEM_TILES], encoding: 'terrarium', tileSize: 256, maxzoom: 14, attribution: 'Terrain: Mapzen / AWS Open Data' });
    map.addSource('dem-hs', { type: 'raster-dem', tiles: [DEM_TILES], encoding: 'terrarium', tileSize: 256, maxzoom: 14 });
    map.addLayer({ id: 'hillshade', type: 'hillshade', source: 'dem-hs', layout: { visibility: 'none' },
      paint: { 'hillshade-exaggeration': 0.35, 'hillshade-shadow-color': P().hsShadow, 'hillshade-highlight-color': P().hsHi } }, firstNonBackground());

    map.addSource('buildings', {
      type: 'geojson', data: { type: 'FeatureCollection', features: [] }, maxzoom: 16, tolerance: 0.3,
      attribution: 'Buildings: <a href="https://overturemaps.org/">Overture Maps</a> (© OpenStreetMap contributors, Microsoft)',
    });
    map.addLayer({
      id: 'buildings-3d', type: 'fill-extrusion', source: 'buildings', minzoom: 10,
      paint: {
        'fill-extrusion-color': buildingColor(),
        'fill-extrusion-height': HEIGHT,
        'fill-extrusion-base': 0,
        'fill-extrusion-opacity': 0.94,
        'fill-extrusion-vertical-gradient': true,
      },
    }, before);
    // invisible copy used for clicks and hover, so textured buildings stay clickable
    map.addLayer({ id: 'buildings-pick', type: 'fill-extrusion', source: 'buildings', minzoom: 10,
      paint: { 'fill-extrusion-height': HEIGHT, 'fill-extrusion-opacity': 0 } }, before);
    if (tex) map.addLayer(tex.layer, before);

    map.addSource('mahalle', { type: 'geojson', data: dataUrl('mahalle') });
    map.addSource('mahalle-pts', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'mahalle-line', type: 'line', source: 'mahalle', layout: { visibility: 'none', 'line-join': 'round' },
      paint: { 'line-color': '#b4561a', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1, 16, 2.6], 'line-dasharray': [3, 2], 'line-opacity': 0.9 } }, before);
    map.addLayer({ id: 'mahalle-hl', type: 'line', source: 'mahalle', layout: { 'line-join': 'round' },
      paint: { 'line-color': P().hl, 'line-width': 4, 'line-opacity': ['case', ['boolean', ['feature-state', 'hl'], false], 1, 0] } }, before);
    map.addLayer({ id: 'mahalle-label', type: 'symbol', source: 'mahalle-pts', minzoom: 12.5, layout: {
      visibility: 'none', 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': ['interpolate', ['linear'], ['zoom'], 13, 11, 17, 14],
      'text-max-width': 8, 'text-letter-spacing': 0.03, 'text-padding': 6 },
    paint: { 'text-color': '#8a3d0c', 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 } });

    map.addSource('measure', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'measure-fill', type: 'fill', source: 'measure', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#f08a24', 'fill-opacity': 0.18 } });
    map.addLayer({ id: 'measure-line', type: 'line', source: 'measure', filter: ['==', ['geometry-type'], 'LineString'],
      layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': P().measure, 'line-width': 3, 'line-dasharray': [2, 1.2] } });
    map.addLayer({ id: 'measure-pts', type: 'circle', source: 'measure', filter: ['==', ['geometry-type'], 'Point'],
      paint: { 'circle-radius': 5, 'circle-color': P().measurePt, 'circle-stroke-color': P().measure, 'circle-stroke-width': 2.5 } });
  }
  function firstNonBackground() {
    const l = map.getStyle().layers.find(x => x.type !== 'background' && x.id !== 'satellite');
    return l ? l.id : undefined;
  }

  function applyMahalle() {
    setVis('mahalle-line', state.mahalle);
    setVis('mahalle-label', state.mahalle);
  }

  function applyTerrain() {
    try {
      map.setTerrain(state.terrain ? { source: 'dem', exaggeration: 1.3 } : null);
    } catch (e) { console.warn(e); }
    setVis('hillshade', state.terrain && state.base !== 'satellite');
    applyTextured();
  }

  // ------------------------------------------------------------------ buildings data
  async function loadBuildings() {
    const total = (state.meta && state.meta.buildings_bytes) || 0;
    const res = await fetch(dataUrl('buildings'));
    if (!res.ok) throw new Error('buildings ' + res.status);
    let blob;
    if (res.body && res.body.getReader) {
      const reader = res.body.getReader();
      const chunks = []; let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value); got += value.length;
        progress(total ? got / total : 0, got);
      }
      blob = new Blob(chunks, { type: 'application/json' });
    } else {
      blob = await res.blob();
    }
    progress(1, blob.size);
    return URL.createObjectURL(blob);
  }
  function progress(f, bytes) {
    const pct = Math.min(100, Math.round(f * 100));
    $('#lbar').style.width = pct + '%';
    $('#ltext').textContent = f ? `${pct}% · ${fmt(bytes / 1e6, 1)} MB` : `${fmt(bytes / 1e6, 1)} MB`;
  }
  function collapseAttribution() {
    // MapLibre opens the compact attribution once sources report credits; start it folded
    const a = document.querySelector('.maplibregl-ctrl-attrib.maplibregl-compact');
    if (a) { a.classList.remove('maplibregl-compact-show'); a.removeAttribute('open'); }
  }
  function hideLoader() {
    collapseAttribution();
    setTimeout(collapseAttribution, 1500);
    const l = $('#loader');
    l.classList.add('done');
    setTimeout(() => { l.hidden = true; }, 450);
  }

  // ------------------------------------------------------------------ hover + select
  function setHover(id) {
    if (state.hover === id) return;
    if (state.hover !== null) map.setFeatureState({ source: 'buildings', id: state.hover }, { hover: false });
    state.hover = id;
    if (id !== null) map.setFeatureState({ source: 'buildings', id }, { hover: true });
    if (tex) tex.setHighlight(state.selected, state.hover);
  }
  function select(f) {
    if (state.selected !== null) map.setFeatureState({ source: 'buildings', id: state.selected }, { selected: false });
    state.selected = f ? f.id : null;
    if (tex) tex.setHighlight(state.selected, state.hover);
    state.selectedFeature = f ? { id: f.id, properties: { ...f.properties }, geometry: f.geometry } : null;
    if (f) {
      map.setFeatureState({ source: 'buildings', id: f.id }, { selected: true });
      renderInfo(state.selectedFeature);
      $('#info').hidden = false;
      closeLayers();
    } else {
      $('#info').hidden = true;
    }
  }

  function renderInfo(f) {
    const p = f.properties;
    const c = centroid(f.geometry);
    state.selectedCenter = c;
    const mName = p.m != null && state.meta ? state.meta.mahalle[p.m] : null;
    const cls = p.c ? (pick(CLASSES, p.c) || pretty(p.c)) : null;
    const title = p.n || cls || t('storey', { n: p.f });
    const est = p.e ? ` <span class="est">${esc(t('est'))}</span>` : '';
    const rows = [];
    if (p.n && cls) rows.push([t('type'), cls]);
    rows.push([t('gross'), `≈ ${fmt(p.a * p.f)} m²`]);
    rows.push([t('source'), p.s === 0 ? t('osm') : t('ms')]);
    if (p.y) rows.push([t('lastEdit'), String(p.y)]);
    rows.push([t('coords'), fmtLL(c)]);
    let places = [];
    try { places = typeof p.p === 'string' ? JSON.parse(p.p) : (p.p || []); } catch (e) { places = []; }
    const osmType = p.o ? { w: 'way', r: 'relation', n: 'node' }[p.o[0]] : null;
    const osmUrl = osmType ? `https://www.openstreetmap.org/${osmType}/${p.o.slice(1)}` : `https://www.openstreetmap.org/#map=19/${c[1].toFixed(6)}/${c[0].toFixed(6)}`;
    const gUrl = `https://www.google.com/maps/search/?api=1&query=${c[1].toFixed(6)},${c[0].toFixed(6)}`;
    $('#info-body').innerHTML = `
      <p class="kicker">${esc(mName || t('malatya'))}</p>
      <h2>${esc(title)}</h2>
      <div class="figs">
        <div class="fig"><b>${fmt(p.f)}</b><small>${esc(t('floors'))}${est}</small></div>
        <div class="fig"><b>${fmt(p.h, p.h % 1 ? 1 : 0)} m</b><small>${esc(t('height'))}${est}</small></div>
        <div class="fig"><b>${fmt(p.a)}</b><small>${esc(t('footprint'))} m²</small></div>
      </div>
      <dl>${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
      ${places.length ? `<h3>${esc(t('inside'))}</h3><ul class="places">${places.map(([n, cat]) => `<li>${esc(n)}${cat ? `<small>${esc(catLabel(cat))}</small>` : ''}</li>`).join('')}</ul>` : ''}
      <p class="note">${esc(p.e ? t('estNote') : t('dataNote2'))}</p>
      <div class="acts">
        <button type="button" class="btn primary" id="i-zoom">${esc(t('zoomTo'))}</button>
        <button type="button" class="btn" id="i-copy">${esc(t('copy'))}</button>
        <a class="btn" href="${esc(osmUrl)}" target="_blank" rel="noopener">${esc(t('openOsm'))}</a>
        <a class="btn" href="${esc(gUrl)}" target="_blank" rel="noopener">${esc(t('gmaps'))}</a>
      </div>`;
    $('#i-zoom').onclick = () => map.flyTo({ center: c, zoom: Math.max(map.getZoom(), 18), pitch: state.is3d ? 60 : 0, duration: 1200 });
    $('#i-copy').onclick = async () => {
      try { await navigator.clipboard.writeText(fmtLL(c)); toast(t('copied')); } catch (e) { toast(fmtLL(c)); }
    };
  }

  function selectAt(lngLat, wantId) {
    const pt = map.project(lngLat);
    const fs = map.queryRenderedFeatures([[pt.x - 3, pt.y - 3], [pt.x + 3, pt.y + 3]], { layers: ['buildings-pick'] });
    const f = (wantId != null && fs.find(x => x.id === wantId)) || fs[0];
    if (f) select(f);
    return !!f;
  }

  // ------------------------------------------------------------------ search
  function buildIndex(raw) {
    const STOP = /^(mahallesi|mah|caddesi|cad|cd|sokak|sokagi|sk|sok|bulvari|blv|bulv)$/;
    let mi = 0;
    state.search = raw.map(r => {
      const e = { t: r[0], name: r[1], lon: r[2], lat: r[3] };
      if (r[0] === 'm') { e.bbox = r[4]; e.mid = mi++; }
      if (r[0] === 's') { e.bbox = r[4]; e.m = r[5]; }
      if (r[0] === 'p') { e.cat = r[4]; e.m = r[5]; }
      if (r[0] === 'b') { e.bid = r[4]; e.m = r[5]; }
      e.n = norm(e.name);
      e.words = e.n.split(/[\s.,\-/()'"]+/).filter(w => w && !STOP.test(w));
      return e;
    });
    const pts = state.search.filter(e => e.t === 'm').map(e => ({
      type: 'Feature', properties: { name: e.name.replace(/\s+Mahallesi$/, '') }, geometry: { type: 'Point', coordinates: [e.lon, e.lat] },
    }));
    state.mahallePts = { type: 'FeatureCollection', features: pts };
    setSrc('mahalle-pts', state.mahallePts);
  }

  const BOOST = { m: 60, s: 40, b: 30, p: 0 };
  function scoreEntry(e, qn, toks) {
    let s;
    if (e.n === qn) s = 1000;
    else if (e.n.startsWith(qn)) s = 800;
    else {
      s = 0;
      for (const tok of toks) {
        const i = e.words.findIndex(w => w.startsWith(tok));
        if (i === 0) s += 300;
        else if (i > 0) s += 160;
        else if (tok.length > 2 && e.n.includes(tok)) s += 40;
        else return 0;
      }
    }
    return s + BOOST[e.t] - e.n.length * 0.4;
  }

  let results = [], active = -1;
  function runSearch() {
    const q = $('#q').value.trim();
    $('#qclear').hidden = !q;
    if (!q) { closeResults(); return; }
    results = [];
    const m = q.match(/^\s*(-?\d{1,3}[.,]\d+)\s*[,;\s]\s*(-?\d{1,3}[.,]\d+)\s*$/);
    if (m) {
      const lat = parseFloat(m[1].replace(',', '.')), lon = parseFloat(m[2].replace(',', '.'));
      if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) results.push({ t: 'c', name: `${lat.toFixed(6)}, ${lon.toFixed(6)}`, lon, lat });
    }
    const qn = norm(q);
    const toks = qn.split(/[\s.,\-/()'"]+/).filter(Boolean);
    if (toks.length) {
      const scored = [];
      for (const e of state.search) {
        const s = scoreEntry(e, qn, toks);
        if (s > 0) scored.push([s, e]);
      }
      scored.sort((a, b) => b[0] - a[0]);
      const seen = new Set();
      for (const [, e] of scored) {
        const key = e.t + '|' + e.n + '|' + (e.m ?? '');
        if (seen.has(key)) continue;
        seen.add(key); results.push(e);
        if (results.length >= 12) break;
      }
    }
    renderResults(toks);
  }

  function highlight(name, toks) {
    const n = norm(name);
    if (n.length !== name.length) return esc(name);
    const marks = new Array(name.length).fill(false);
    for (const tok of toks) {
      const re = new RegExp('(^|[\\s.,\\-/(])' + tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
      let mm;
      while ((mm = re.exec(n))) { const st = mm.index + mm[1].length; for (let i = st; i < st + tok.length; i++) marks[i] = true; }
    }
    let out = '', open = false;
    for (let i = 0; i < name.length; i++) {
      if (marks[i] && !open) { out += '<mark>'; open = true; }
      if (!marks[i] && open) { out += '</mark>'; open = false; }
      out += esc(name[i]);
    }
    return out + (open ? '</mark>' : '');
  }

  function renderResults(toks) {
    const ul = $('#results');
    active = results.length ? 0 : -1;
    const label = { m: 'tm', s: 'ts', p: 'tp', b: 'tb', c: 'tc' };
    const icon = { m: 'M', s: 'S', p: 'Y', b: 'B', c: '⌖' };
    if (!results.length) {
      ul.innerHTML = `<li class="empty">${esc(t('noResults'))}</li>`;
    } else {
      ul.innerHTML = results.map((e, i) => {
        const mn = e.m != null && e.m >= 0 && state.meta ? state.meta.mahalle[e.m] : '';
        const sub = [e.t === 'p' && e.cat ? catLabel(e.cat) : t(label[e.t]), mn].filter(Boolean).join(' · ');
        const ic = state.lang === 'tr' ? icon[e.t] : ({ m: 'N', s: 'S', p: 'P', b: 'B', c: '⌖' })[e.t];
        return `<li role="option" id="r${i}" data-i="${i}" aria-selected="${i === active}"><span class="ri ${e.t}">${ic}</span>
          <span class="rt"><b>${highlight(e.name, toks)}</b><small>${esc(sub)}</small></span></li>`;
      }).join('');
    }
    ul.hidden = false;
    $('#q').setAttribute('aria-expanded', 'true');
  }
  function closeResults() {
    $('#results').hidden = true;
    $('#q').setAttribute('aria-expanded', 'false');
  }
  function setActive(i) {
    if (!results.length) return;
    active = (i + results.length) % results.length;
    $$('#results li').forEach((li, k) => li.setAttribute('aria-selected', String(k === active)));
    const li = $('#r' + active); if (li) li.scrollIntoView({ block: 'nearest' });
  }

  const pinEl = document.createElement('div');
  pinEl.innerHTML = '<svg viewBox="0 0 24 32" width="28" height="37"><path d="M12 1C5.9 1 1 5.9 1 12c0 8.3 11 19 11 19s11-10.7 11-19C23 5.9 18.1 1 12 1z" fill="#f08a24" stroke="#fff" stroke-width="2"/><circle cx="12" cy="12" r="4.2" fill="#fff"/></svg>';
  let pin = null;
  function dropPin(ll) {
    if (!pin) pin = new maplibregl.Marker({ element: pinEl, anchor: 'bottom' });
    pin.setLngLat(ll).addTo(map);
  }

  function choose(e) {
    if (!e) return;
    closeResults();
    $('#q').value = e.name; $('#qclear').hidden = false; $('#q').blur();
    if (state.mahalleHl !== null) { map.setFeatureState({ source: 'mahalle', id: state.mahalleHl }, { hl: false }); state.mahalleHl = null; }
    if (pin) pin.remove();
    const pitch = state.is3d ? 55 : 0;
    if (e.t === 'm') {
      map.fitBounds([[e.bbox[0], e.bbox[1]], [e.bbox[2], e.bbox[3]]], { padding: 80, pitch, maxZoom: 17, duration: 1400 });
      state.mahalleHl = e.mid;
      map.setFeatureState({ source: 'mahalle', id: e.mid }, { hl: true });
    } else if (e.t === 's') {
      map.fitBounds([[e.bbox[0], e.bbox[1]], [e.bbox[2], e.bbox[3]]], { padding: 80, pitch, maxZoom: 17.5, duration: 1400 });
      dropPin([e.lon, e.lat]);
    } else {
      const ll = [e.lon, e.lat];
      map.flyTo({ center: ll, zoom: 18, pitch, duration: 1600 });
      if (e.t !== 'b') dropPin(ll);
      map.once('idle', () => {
        const ok = selectAt(ll, e.t === 'b' ? e.bid : null);
        if (ok && e.t === 'b' && pin) pin.remove();
      });
    }
  }

  // ------------------------------------------------------------------ measuring
  function openMeasure() {
    closeLayers(); select(null);
    state.measure = { mode: state.measure ? state.measure.mode : 'distance', pts: [], done: false, cursor: null };
    $('#measure').hidden = false;
    $('#t-measure').classList.add('active');
    map.getCanvas().classList.add('measuring');
    map.doubleClickZoom.disable();
    $$('#m-mode button').forEach(b => b.classList.toggle('on', b.dataset.mode === state.measure.mode));
    updateMeasure();
  }
  function closeMeasure() {
    state.measure = null;
    $('#measure').hidden = true;
    $('#t-measure').classList.remove('active');
    map.getCanvas().classList.remove('measuring');
    map.doubleClickZoom.enable();
    setSrc('measure', { type: 'FeatureCollection', features: [] });
  }
  function updateMeasure() {
    const m = state.measure;
    if (!m) return;
    const pts = m.pts.slice();
    if (!m.done && m.cursor && pts.length) pts.push(m.cursor);
    const feats = m.pts.map(p => ({ type: 'Feature', geometry: { type: 'Point', coordinates: p } }));
    let out;
    if (m.mode === 'area') {
      if (pts.length >= 3) feats.unshift({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [[...pts, pts[0]]] } });
      if (pts.length >= 2) feats.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: pts.length >= 3 ? [...pts, pts[0]] : pts } });
      out = fmtArea(ringArea(pts));
    } else {
      if (pts.length >= 2) feats.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: pts } });
      let d = 0;
      for (let i = 1; i < pts.length; i++) d += haversine(pts[i - 1], pts[i]);
      out = fmtLen(d);
    }
    $('#m-out').textContent = out;
    setSrc('measure', { type: 'FeatureCollection', features: feats });
  }

  // ------------------------------------------------------------------ panels
  function openLayers() { $('#layers').hidden = false; $('#t-layers').classList.add('active'); $('#t-layers').setAttribute('aria-expanded', 'true'); }
  function closeLayers() { $('#layers').hidden = true; $('#t-layers').classList.remove('active'); $('#t-layers').setAttribute('aria-expanded', 'false'); }

  function set3d(on, animate = true) {
    state.is3d = on;
    const b = $('#t-3d');
    b.textContent = on ? '3D' : '2D';
    b.classList.toggle('on', on);
    // 2D shows flat footprints, like a plan; 3D extrudes them to their heights
    const flatten = () => {
      if (state.is3d) return;
      map.setMaxPitch(0);
      setPaint('buildings-3d', 'fill-extrusion-height', 0); setPaint('buildings-pick', 'fill-extrusion-height', 0);
      setPaint('buildings-3d', 'fill-extrusion-color', buildingColor());
    };
    applyTextured();
    if (on) {
      map.setMaxPitch(85);
      setPaint('buildings-3d', 'fill-extrusion-height', HEIGHT); setPaint('buildings-pick', 'fill-extrusion-height', HEIGHT);
      setPaint('buildings-3d', 'fill-extrusion-color', buildingColor());
      if (animate) map.easeTo({ pitch: 60, bearing: map.getBearing() || HOME.bearing, duration: 900 });
    } else if (animate) {
      map.easeTo({ pitch: 0, duration: 700 });
      map.once('moveend', flatten);
    } else flatten();
  }

  // ------------------------------------------------------------------ theme
  function updateThemeChrome() {
    const dark = state.theme === 'dark';
    const b = $('#t-theme');
    b.title = t(dark ? 'themeLight' : 'themeDark');
    b.setAttribute('aria-label', b.title);
    b.setAttribute('aria-pressed', String(dark));
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = P().theme;
    $('.thumb-map').style.backgroundImage = `url("${thumbMap()}")`;
    updateBaseToggle();
  }

  let themeSeq = 0;
  async function setTheme(theme, remember = true) {
    if (remember) store.set('theme', theme);
    if (theme === state.theme) return;
    state.theme = theme;
    document.documentElement.dataset.theme = theme;
    updateThemeChrome();
    renderLegend();
    if (!map) return;
    const seq = ++themeSeq;
    const style = await loadBaseStyle(theme);
    if (seq !== themeSeq) return; // switched again while the style was loading
    map.once('style.load', setupStyle);
    map.setStyle(prepareStyle(style), { diff: false });
  }

  // Everything this app adds on top of a base style. Runs on first load and after every theme switch,
  // because a new base style replaces all sources and layers.
  function setupStyle() {
    if (map.getSource('buildings')) return; // already set up for this style
    state.hover = null;
    captureBaseLayers();
    addOwnLayers();
    try { map.setSky(P().sky); } catch (e) { /* older style spec */ }
    try { map.setLight({ anchor: 'viewport', intensity: P().light, color: '#ffffff', position: [1.3, 200, 35] }); } catch (e) { /* ignore */ }
    if (state.buildingsUrl) setSrc('buildings', state.buildingsUrl);
    if (state.mahallePts) setSrc('mahalle-pts', state.mahallePts);
    applyBase(); applyMahalle(); applyTerrain();
    set3d(state.is3d, false);
    if (state.selected !== null) map.setFeatureState({ source: 'buildings', id: state.selected }, { selected: true });
    if (state.mahalleHl !== null) map.setFeatureState({ source: 'mahalle', id: state.mahalleHl }, { hl: true });
    if (state.measure) updateMeasure();
    if (tex) { tex.setDark(state.theme === 'dark'); tex.republish(); }
  }

  function goHome() {
    map.flyTo({ center: HOME.center, zoom: HOME.zoom, pitch: state.is3d ? HOME.pitch : 0, bearing: state.is3d ? HOME.bearing : 0, duration: 1600 });
  }

  // ------------------------------------------------------------------ wiring
  function bindUI() {
    $('#lang').onclick = () => { state.lang = state.lang === 'tr' ? 'en' : 'tr'; store.set('lang', state.lang); applyLang(); };
    $('#t-theme').onclick = () => setTheme(state.theme === 'dark' ? 'light' : 'dark');
    try {
      matchMedia('(prefers-color-scheme: dark)').addEventListener('change', e => {
        if (store.get('theme', null) === null) setTheme(e.matches ? 'dark' : 'light', false);
      });
    } catch (e) { /* old browsers */ }
    $('#t-zin').onclick = () => map.zoomIn();
    $('#t-zout').onclick = () => map.zoomOut();
    $('#t-north').onclick = () => map.easeTo({ bearing: 0, duration: 600 });
    $('#t-3d').onclick = () => set3d(!state.is3d);
    $('#t-home').onclick = goHome;
    $('#brand').onclick = e => { e.preventDefault(); goHome(); };
    $('#t-layers').onclick = () => ($('#layers').hidden ? (closeMeasureIfOpen(), openLayers()) : closeLayers());
    $('#layers-close').onclick = closeLayers;
    $('#t-measure').onclick = () => (state.measure ? closeMeasure() : openMeasure());
    $('#measure-close').onclick = closeMeasure;
    $('#m-clear').onclick = () => { if (state.measure) { state.measure.pts = []; state.measure.done = false; updateMeasure(); } };
    $$('#m-mode button').forEach(b => { b.onclick = () => { state.measure.mode = b.dataset.mode; state.measure.pts = []; state.measure.done = false; $$('#m-mode button').forEach(x => x.classList.toggle('on', x === b)); updateMeasure(); }; });
    $('#info-close').onclick = () => select(null);

    const full = $('#t-full');
    if (!document.fullscreenEnabled) full.hidden = true;
    full.onclick = async () => {
      try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); } catch (e) { /* refused */ }
    };

    let me = null;
    $('#t-loc').onclick = () => {
      if (!navigator.geolocation) { toast(t('locErr')); return; }
      navigator.geolocation.getCurrentPosition(pos => {
        const ll = [pos.coords.longitude, pos.coords.latitude];
        if (ll[0] < BOUNDS[0][0] || ll[0] > BOUNDS[1][0] || ll[1] < BOUNDS[0][1] || ll[1] > BOUNDS[1][1]) { toast(t('outside')); return; }
        if (!me) { const el = document.createElement('div'); el.className = 'me'; me = new maplibregl.Marker({ element: el }); }
        me.setLngLat(ll).addTo(map);
        map.flyTo({ center: ll, zoom: 17.5, duration: 1400 });
      }, () => toast(t('locErr')), { enableHighAccuracy: true, timeout: 10000 });
    };

    $$('.basecard').forEach(b => { b.onclick = () => setBase(b.dataset.base); });
    $('#basetoggle').onclick = () => setBase(state.base === 'satellite' ? 'map' : 'satellite');
    $('.thumb-sat').style.backgroundImage = `url("${THUMB_SAT}")`;
    const lbl = $('#o-labels'); lbl.checked = state.labels;
    lbl.onchange = () => { state.labels = lbl.checked; store.set('labels', state.labels); applyBase(); };
    const ob = $('#o-buildings'); ob.checked = state.buildings;
    ob.onchange = () => { state.buildings = ob.checked; applyBuildingStyle(); if (!ob.checked) select(null); };
    const ox = $('#o-textures'); ox.checked = state.textures;
    ox.onchange = () => { state.textures = ox.checked; store.set('textures', state.textures); applyTextured(); };
    const om = $('#o-mahalle'); om.checked = state.mahalle;
    om.onchange = () => { state.mahalle = om.checked; store.set('mahalle', state.mahalle); applyMahalle(); };
    const ot = $('#o-terrain'); ot.checked = state.terrain;
    ot.onchange = () => { state.terrain = ot.checked; store.set('terrain', state.terrain); applyTerrain(); };
    $$('#o-color button').forEach(b => {
      b.classList.toggle('on', b.dataset.color === state.color);
      b.setAttribute('aria-checked', String(b.dataset.color === state.color));
      b.onclick = () => {
        state.color = b.dataset.color; store.set('color', state.color);
        $$('#o-color button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); });
        applyBuildingStyle();
      };
    });

    // search
    const q = $('#q');
    let timer;
    q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(runSearch, 60); });
    q.addEventListener('focus', () => { if (q.value.trim()) runSearch(); });
    q.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1); }
      else if (e.key === 'Escape') { closeResults(); q.blur(); }
    });
    $('#search').addEventListener('submit', e => { e.preventDefault(); if (results[active]) choose(results[active]); });
    $('#results').addEventListener('mousedown', e => {
      const li = e.target.closest('li[data-i]');
      if (li) { e.preventDefault(); choose(results[+li.dataset.i]); }
    });
    q.addEventListener('blur', () => setTimeout(closeResults, 150));
    $('#qclear').onclick = () => {
      q.value = ''; $('#qclear').hidden = true; closeResults(); if (pin) pin.remove();
      if (state.mahalleHl !== null) { map.setFeatureState({ source: 'mahalle', id: state.mahalleHl }, { hl: false }); state.mahalleHl = null; }
      q.focus();
    };

    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        if (state.measure) closeMeasure();
        else if (!$('#layers').hidden) closeLayers();
        else if (state.selected !== null) select(null);
      } else if (e.key === '/' && document.activeElement !== q) { e.preventDefault(); q.focus(); }
    });
  }
  function closeMeasureIfOpen() { if (state.measure) closeMeasure(); }

  function bindMap() {
    map.on('rotate', () => { $('#needle').style.transform = `rotate(${-map.getBearing()}deg)`; });
    map.on('mousemove', e => {
      $('#coords').textContent = fmtLL([e.lngLat.lng, e.lngLat.lat]);
      if (state.measure && !state.measure.done && state.measure.pts.length) {
        state.measure.cursor = [e.lngLat.lng, e.lngLat.lat]; updateMeasure();
      }
    });
    map.on('mousemove', 'buildings-pick', e => {
      if (state.measure) return;
      const f = e.features && e.features[0];
      if (!f) return;
      setHover(f.id);
      map.getCanvas().style.cursor = 'pointer';
    });
    map.on('mouseleave', 'buildings-pick', () => { setHover(null); map.getCanvas().style.cursor = ''; });
    map.on('click', e => {
      if (state.measure) {
        const m = state.measure;
        if (m.done) { m.pts = []; m.done = false; }
        m.pts.push([e.lngLat.lng, e.lngLat.lat]);
        updateMeasure();
        return;
      }
      const fs = map.queryRenderedFeatures(e.point, { layers: ['buildings-pick'] });
      select(fs[0] || null);
    });
    map.on('dblclick', e => {
      if (!state.measure) return;
      e.preventDefault();
      const m = state.measure;
      // the two clicks of a double-click each added a point: drop the duplicate
      const n = m.pts.length;
      if (n >= 2) {
        const a = map.project(m.pts[n - 1]), b = map.project(m.pts[n - 2]);
        if (Math.hypot(a.x - b.x, a.y - b.y) < 8) m.pts.pop();
      }
      m.done = true; m.cursor = null;
      updateMeasure();
    });
    map.on('pitchend', () => {
      if (map.getPitch() > 5 && !state.is3d) set3d(true, false);
    });
  }

  // ------------------------------------------------------------------ start
  async function start() {
    applyLang();
    const theme0 = state.theme;
    let [meta, style] = await Promise.all([
      fetch('data/meta.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null),
      loadBaseStyle(theme0),
    ]);
    if (state.theme !== theme0) style = await loadBaseStyle(state.theme); // theme switched while loading
    state.meta = meta;
    if (meta) $('#count').textContent = t('count', { n: fmt(meta.buildings) });

    map = new maplibregl.Map({
      container: 'map',
      style: prepareStyle(style),
      center: HOME.center, zoom: HOME.zoom, pitch: HOME.pitch, bearing: HOME.bearing,
      maxBounds: BOUNDS, minZoom: 10.5, maxZoom: 20, maxPitch: 85,
      hash: true,
      attributionControl: false,
      canvasContextAttributes: { antialias: true },
    });
    window.__map = map;
    if (meta && meta.grid && window.TexturedBuildings) {
      tex = TexturedBuildings.create({ map, workerUrl: 'tex-worker.js', grid: meta.grid, imagery: SAT_TILES, onCells: ids => hideCells(ids) });
    }
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 110, unit: 'metric' }), 'bottom-right');
    map.on('error', e => { if (e && e.error) console.debug('map:', e.error.message || e.error); });

    bindUI();

    map.once('load', async () => {
      state.is3d = map.getPitch() > 5;
      setupStyle();
      $('#needle').style.transform = `rotate(${-map.getBearing()}deg)`;
      bindMap();

      fetch(dataUrl('search')).then(r => r.json()).then(buildIndex).catch(e => console.warn('search index', e));

      try {
        const url = await loadBuildings();
        state.buildingsUrl = url;
        if (tex) tex.start(url);
        let finished = false;
        const done = () => { if (!finished) { finished = true; hideLoader(); } };
        map.on('sourcedata', function onData(e) {
          if (e.sourceId === 'buildings' && e.isSourceLoaded && e.sourceDataType !== 'metadata' && map.isSourceLoaded('buildings')) {
            map.off('sourcedata', onData); done();
          }
        });
        setTimeout(done, 15000);
        setSrc('buildings', url);
      } catch (e) {
        console.error(e);
        $('#ltext').textContent = t('loadFail');
        $('#lbar').style.background = '#c92a2a';
      }
    });
  }

  start();
})();
