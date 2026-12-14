// Meta-vation Commons: the world, the loader and the loop.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildBuilding, NL, WALL_H } from './building.js';
import { makeValues } from './values.js';
import { loadScans } from './scans.js';

const Q = new URLSearchParams(location.search);
const C = window.__commons = { frames: 0, values: {}, groups: {}, errors: [], info: {}, quality: {} };
const ROOT = new URL('../../', import.meta.url);
const EYE = 5.5, LIGHT_Y = 5;
const GAIN = parseFloat(Q.get('gain')) || 1.8;
// The light a place throws is one warm white, an incandescent bulb at about 2700 K. The hue belongs to the object.
// ?light=hue brings back hue-coloured pools.
const HUE_LIGHT = Q.get('light') === 'hue';
const WARM = new THREE.Color().setRGB(1.0, 0.74, 0.47, THREE.SRGBColorSpace);
const RING_SPEED = 4.5, RING_REACH = 35;     // feet per second (walking pace), feet

// 'no-cache' asks the server each time whether the file changed, so a piece the collector just published is seen on the next reload
const getJSON = async p => { const r = await fetch(new URL(p, ROOT), { cache: 'no-cache' }); if (!r.ok) throw new Error(p + ' ' + r.status); return r.json(); };
const nn = g => String(g).padStart(2, '0');
const clamp01 = v => Math.max(0, Math.min(1, v));
// The plan is drawn with east up, so a true bearing of 90 (east) is no turn at all. No facing given means east.
const bearing = G => (G.facing === null || G.facing === undefined || !Number.isFinite(+G.facing) ? 90 : +G.facing) - 90;

// ---- lettering on the floor: one small atlas, one draw call (after build A) ----
class Lettering {
  constructor() {
    this.c = document.createElement('canvas'); this.c.width = 1024; this.c.height = 1024;
    this.ctx = this.c.getContext('2d'); this.px = 40; this.row = 52; this.cx = 4; this.cy = 0;
    this.ctx.font = `500 ${this.px}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
    try { this.ctx.letterSpacing = '3px'; } catch (e) { /* older browsers: no tracking */ }
    this.ctx.fillStyle = '#fff'; this.ctx.textBaseline = 'middle';
    this.pos = []; this.uv = []; this.idx = []; this.n = 0; this.w = []; this.geo = null;
  }
  width(text, size) { return (this.ctx.measureText(text).width + 6) * size / this.px; }
  // draws the text into the atlas once and returns its index; place() says where on the floor it lies
  add(text) {
    const w = Math.ceil(this.ctx.measureText(text).width + 6);
    if (this.cx + w + 4 > this.c.width) { this.cx = 4; this.cy += this.row; }
    if (this.cy + this.row > this.c.height) return -1;
    this.ctx.fillText(text, this.cx + 3, this.cy + this.row / 2 + 2);
    const u0 = this.cx / this.c.width, u1 = (this.cx + w) / this.c.width;
    const v1 = 1 - this.cy / this.c.height, v0 = 1 - (this.cy + this.row) / this.c.height;
    this.pos.push(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
    this.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    const k = this.n * 4; this.idx.push(k, k + 1, k + 2, k, k + 2, k + 3); this.w.push(w);
    this.cx += w + 6;
    return this.n++;
  }
  // x, z: world feet at the text's left end, on its centre line. size: em height in feet.
  // rx, rz: the reading direction on the floor (1, 0 reads from the plan's bottom edge, which is the west side of the building). Flat on the floor either way.
  place(i, x, z, size, rx = 1, rz = 0) {
    if (i < 0 || !this.geo) return;
    const s = size / this.px, W = this.w[i] * s, h = this.row * s / 2, ux = rz, uz = -rx;   // u: the top of the letters
    this.geo.attributes.position.array.set([x - ux * h, 0.08, z - uz * h, x + rx * W - ux * h, 0.08, z + rz * W - uz * h,
      x + rx * W + ux * h, 0.08, z + rz * W + uz * h, x + ux * h, 0.08, z + uz * h], i * 12);
    this.geo.attributes.position.needsUpdate = true;
  }
  build(renderer) {
    const geo = this.geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geo.setIndex(this.idx);
    const tex = new THREE.CanvasTexture(this.c); tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    // additive and dim: annotation, never a dark mark on a lit floor
    return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, color: 0x626262, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  }
}

async function boot() {
  const [plan, roster, stationDoc] = await Promise.all([getJSON('world/plan.public.json'), getJSON('groups/groups.json'), getJSON('world/stations.json')]);
  const stations = stationDoc.stations;
  const groups = await Promise.all(roster.groups.slice(0, NL).map(async (meta, i) => {
    const G = { g: meta.g, piece: meta.piece, i, hue: (meta.g * 137.5) % 360, place: null, facing: 90, state: 'loading', inst: null, level: 0, err: null,
      token: 0, hist: [], armed: true, ringR: -1, marker: null };
    try { Object.assign(G, await getJSON(`groups/${nn(meta.g)}/group.json`), { g: meta.g }); } catch (e) { G.err = new Error('group.json: ' + (e && e.message ? e.message : e)); }
    G.hue = (((+G.hue || 0) % 360) + 360) % 360;
    G.title = !G.piece || /^Group \d+$/i.test(G.piece) ? `Untitled (${G.g})` : G.piece;
    return G;
  }));
  // a claim is a station. Two groups cannot stand on one: the later one takes the first free station.
  const taken = new Set();
  for (const G of groups) {
    let st = stations.find(s => (s.name === G.place || s.station === G.place) && !taken.has(s.station));
    if (!st) st = stations.find(s => s.station === G.g && !taken.has(s.station)) || stations.find(s => !taken.has(s.station)) || stations[G.i];
    taken.add(st.station); G.x = st.x; G.z = -st.y;
    G.color = new THREE.Color(`hsl(${Math.round(G.hue)}, 60%, 55%)`);
    G.lightColor = HUE_LIGHT ? G.color : WARM;
  }

  // ---- renderer, scene, post ----
  // the glow and the reflection need a float buffer; a device without one gets the lite path instead of a black page
  let canFloat = false;
  try {
    const probe = document.createElement('canvas').getContext('webgl2');
    canFloat = !!(probe && (probe.getExtension('EXT_color_buffer_float') || probe.getExtension('EXT_color_buffer_half_float')));
    const lose = probe && probe.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
  } catch (e) { canFloat = false; }
  if (Q.get('float') === '0') canFloat = false;                 // to rehearse that fallback
  const lite = Q.get('lite') === '1' || !canFloat;              // lite: drawn straight to the screen. No composer, no bloom, no reflection.
  const show = Q.get('show') === '1';                           // projector mode
  if (show) document.body.classList.add('show');
  const renderer = new THREE.WebGLRenderer({ antialias: lite, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, lite ? 1.5 : 2));
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.info.autoReset = false;
  renderer.localClippingEnabled = true;     // lets the world hold each group to its footprint
  document.body.prepend(renderer.domElement);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x020203);
  const camera = new THREE.PerspectiveCamera(28, 1, 2, 3000);
  scene.add(new THREE.AmbientLight(0xffffff, 0.25));            // the building ignores three.js lights; this is for a student's lit material

  const world = buildBuilding(plan, groups.map(G => ({ x: G.x, z: G.z })));
  scene.add(world.group);
  const scans = new THREE.Group(); scene.add(scans);            // the room scans (scans.js): dark, lit like the walls, filled in as they arrive
  loadScans(scans, world.mat({ WALL: 1, SCAN: 1, WRAP: '0.08' }), ROOT, Q, C.info);
  const markers = new THREE.Group(); scene.add(markers);
  const notes = new THREE.Group(); scene.add(notes);            // crop marks and lettering
  for (const G of groups) {
    G.anchor = new THREE.Group(); G.anchor.position.set(G.x, 0, G.z);
    G.anchor.rotation.y = -bearing(G) * Math.PI / 180;    // facing: a true compass bearing, 0 = north, clockwise
    scene.add(G.anchor);
    // the footprint rule, enforced: 12 by 12 feet on the floor, 14 feet high. Anything past it is not drawn.
    const P = (nx, ny, nz, c) => new THREE.Plane(new THREE.Vector3(nx, ny, nz), c);
    G.planes = [P(1, 0, 0, 6 - G.x), P(-1, 0, 0, 6 + G.x), P(0, 0, 1, 6 - G.z), P(0, 0, -1, 6 + G.z), P(0, -1, 0, 14), P(0, 1, 0, 0)];
    G.lamp = new THREE.PointLight(G.lightColor, 0, 40, 2); G.lamp.position.set(G.x, LIGHT_Y, G.z); scene.add(G.lamp);
    world.uniforms.uLBase.value[G.i].set(G.lightColor.r, G.lightColor.g, G.lightColor.b);
  }

  // ---- place marks: four crop marks at each footprint, number and title flat on the floor (after build A) ----
  {
    const text = new Lettering(), seg = [], T = 1.1;
    const wallNear = (x0, z0, x1, z1) => world.walls.some(w => [0, 0.25, 0.5, 0.75, 1].some(t => {
      const px = x0 + (x1 - x0) * t, pz = z0 + (z1 - z0) * t, dx = w.bx - w.ax, dz = w.bz - w.az, l2 = dx * dx + dz * dz || 1e-6;
      const u = Math.max(0, Math.min(1, ((px - w.ax) * dx + (pz - w.az) * dz) / l2));
      return Math.hypot(px - w.ax - u * dx, pz - w.az - u * dz) < 1.2;
    }));
    for (const G of groups) {
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const cx = G.x + sx * 6, cz = G.z + sz * 6;
        seg.push(cx, 0.07, cz, cx - sx * T, 0.07, cz, cx, 0.07, cz, cx, 0.07, cz - sz * T);
      }
      const label = `${nn(G.g)}  ${G.title}`;
      G.label = text.add(label); G.labelW = text.width(label, 1.5);
    }
    // how much of this stretch of floor (0 to 5 points along it) has a solid wall between it and a camera at azimuth az, el radians up?
    const cross = (ax, az, bx, bz, cx, cz, dx, dz) => {
      const o = (px, pz, qx, qz, rx, rz) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
      return o(ax, az, bx, bz, cx, cz) * o(ax, az, bx, bz, dx, dz) < 0 && o(cx, cz, dx, dz, ax, az) * o(cx, cz, dx, dz, bx, bz) < 0;
    };
    const hidden = (x0, z0, x1, z1, az, el) => {
      const reach = WALL_H / Math.tan(el), vx = Math.sin(az) * reach, vz = Math.cos(az) * reach;
      return [0, 0.25, 0.5, 0.75, 1].filter(t => {
        const px = x0 + (x1 - x0) * t, pz = z0 + (z1 - z0) * t;
        return world.walls.some(w => !w.glass && cross(px, pz, px + vx, pz + vz, w.ax, w.az, w.bx, w.bz));
      }).length;
    };
    // the titles read upright from the establishing view: q is that view's quarter turn about the room (0 = seen from the plan's bottom edge)
    notes.userData.lay = (q, az, el) => {
      const rx = Math.round(Math.cos(q * Math.PI / 2)), rz = -Math.round(Math.sin(q * Math.PI / 2)), ux = rz, uz = -rx;
      const laid = [];
      for (const G of groups) {
        // just outside the footprint on the near side, else the far side, else inside the near edge; set from the left
        // corner, else centred, else from the right. Of the places on clear floor, the one least behind a wall wins,
        // and a place that would run into a title already laid counts as behind a wall.
        const w = G.labelW, spots = [];
        for (const d of [7.5, -7.5, 4.9]) for (const a of [-6, -w / 2, 6 - w]) spots.push([G.x + rx * a - ux * d, G.z + rz * a - uz * d]);
        let spot = spots[6], best = 99;
        for (const p of spots) {
          const ex = p[0] + rx * w, ez = p[1] + rz * w;
          if (wallNear(p[0], p[1], ex, ez)) continue;
          const crowd = laid.some(l => Math.abs((p[0] - l[0]) * ux + (p[1] - l[1]) * uz) < 2.4 &&
            (p[0] - l[0]) * rx + (p[1] - l[1]) * rz < l[2] + 2 && (l[0] - p[0]) * rx + (l[1] - p[1]) * rz < w + 2);
          const h = hidden(p[0], p[1], ex, ez, az, el) + (crowd ? 6 : 0);
          if (h < best) { best = h; spot = p; }
        }
        text.place(G.label, spot[0], spot[1], 1.5, rx, rz); laid.push([spot[0], spot[1], w]);
      }
      C.info.lettering = q;
    };
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(seg, 3));
    notes.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x505050, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
    const lettering = text.build(renderer); lettering.frustumCulled = false; notes.add(lettering); notes.userData.lettering = lettering.material;
  }

  // ---- post chain and the quality ladder ----
  const quality = C.quality = { rung: lite ? 3 : 0, float: canFloat, composer: !lite, bloom: !lite && Q.get('bloom') !== '0',
    reflection: !lite && Q.get('reflect') !== '0', pixelRatio: renderer.getPixelRatio(), ladder: !lite && Q.get('ladder') !== '0' };
  let composer = null, bloom = null, reflRT = null;
  const twin = new THREE.PerspectiveCamera(); twin.matrixAutoUpdate = false; twin.matrixWorldAutoUpdate = false;
  const MIRROR = new THREE.Matrix4().makeScale(1, -1, 1);
  if (!lite) {
    const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    composer = new EffectComposer(renderer, target);
    const rp = new RenderPass(scene, camera); const rpRender = rp.render.bind(rp);
    rp.render = (...a) => { rpRender(...a); C.info.sceneCalls = renderer.info.render.calls; C.info.sceneTriangles = renderer.info.render.triangles; };
    bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.26, 0.55, 0.0); bloom.enabled = quality.bloom;
    composer.addPass(rp); composer.addPass(bloom); composer.addPass(new OutputPass());
    // the floor's reflection: the same scene, seen by the camera's twin under the floor, at half size
    reflRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
    world.uniforms.uRefl.value = reflRT.texture;
  }
  world.uniforms.uReflK.value = quality.reflection ? 1 : 0;
  // In the post chain the glass is added in linear light and the sum is tone mapped afterwards. Drawn straight to the
  // screen it lands on display values, so it is put there as a display value too (building.js, SCREEN) with a screen
  // blend: source times one-minus-destination, plus destination. All of the glass over black, less of it the brighter
  // the ground already is, which is what tone mapping the sum does.
  if (lite) {
    world.glass.material.defines.SCREEN = 1;
    Object.assign(world.glass.material, { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneMinusDstColorFactor, blendDst: THREE.OneFactor });
  }
  function sizeTargets() {
    if (lite) return;
    const pr = renderer.getPixelRatio();
    reflRT.setSize(Math.max(2, Math.round(innerWidth * pr / 2)), Math.max(2, Math.round(innerHeight * pr / 2)));
    world.uniforms.uRes.value.set(Math.floor(innerWidth * pr), Math.floor(innerHeight * pr));
  }
  let tookBloom = false, tookRefl = false;
  // a slow machine gets a plainer picture instead of a slower one: 1 fewer pixels, 2 no bloom, 3 no reflection
  function stepDown() {
    if (quality.rung === 0) {
      quality.rung = 1;
      if (renderer.getPixelRatio() > 1) { renderer.setPixelRatio(1); composer.setPixelRatio(1); sizeTargets(); quality.pixelRatio = 1; return; }
    }
    if (quality.rung === 1) { quality.rung = 2; if (quality.bloom) { bloom.enabled = false; quality.bloom = false; tookBloom = true; return; } }
    if (quality.rung === 2) { quality.rung = 3; tookRefl = quality.reflection; quality.reflection = false; world.uniforms.uReflK.value = 0; }
  }
  let climbs = 0;
  function stepUp() {                        // only the two picture rungs come back; pixel ratio stays where it fell
    if (climbs >= 2 || lite) return;
    if (quality.rung === 3) { quality.rung = 2; climbs++; if (tookRefl) { quality.reflection = true; world.uniforms.uReflK.value = 1; tookRefl = false; } return; }
    if (quality.rung === 2) { quality.rung = 1; climbs++; if (tookBloom && bloom) { bloom.enabled = true; quality.bloom = true; tookBloom = false; } }
  }

  // ---- camera ----
  const controls = new OrbitControls(camera, renderer.domElement);
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.08, maxPolarAngle: Math.PI * 0.49, minDistance: 12, maxDistance: 700, screenSpacePanning: false, zoomToCursor: true });
  const centre = world.box.getCenter(new THREE.Vector3()); centre.y = 0;
  let W = 1, H = 1, mode = 'overview', fly = null, est = null, swayT = 0;
  const sway = show || Q.get('still') !== '1';      // the overview drifts a few degrees, like someone walking round a plinth
  const walk = { yaw: 0, pitch: 0, pos: new THREE.Vector3(), keys: {}, fwd: 0 };
  let hallWalkStartedAt = null;
  let hallWalkInside = false;
  const legend = document.getElementById('legend'), stepBtn = document.getElementById('step');

  function insets() {            // room the title and legend take, so the model sits in what is left
    const portrait = W < 700, lg = legend.getBoundingClientRect();
    return portrait ? { x: 0, y: lg.height + 16, top: 64, portrait } : { x: lg.width + 30, y: 0, top: 0, portrait };
  }
  let turn = null;
  function establishing() {
    const ins = insets();
    const az = ins.portrait ? -Math.PI / 2 + 0.16 : -0.22, el = ins.portrait ? 1.0 : 0.9;   // el: radians above the floor
    const q = Math.round(az / (Math.PI / 2)) || 0;
    if (q !== turn) notes.userData.lay(turn = q, az, el);       // a phone turned on its side: the floor titles turn with the view
    const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    const fx = (W - ins.x) / W * 0.95, fy = (H - ins.y - ins.top) / H * 0.93;
    const b = world.box, v = new THREE.Vector3(), cam = camera.clone();
    cam.clearViewOffset(); cam.fov = 28; cam.aspect = W / H; cam.updateProjectionMatrix();
    let d = 60;
    for (; d < 1500; d *= 1.02) {
      cam.position.copy(centre).addScaledVector(dir, d); cam.lookAt(centre); cam.updateMatrixWorld();
      let ok = true;
      for (let i = 0; i < 8 && ok; i++) {
        v.set(i & 1 ? b.max.x + 3 : b.min.x - 3, i & 2 ? 12 : -1, i & 4 ? b.max.z + 3 : b.min.z - 3).project(cam);
        ok = Math.abs(v.x) <= fx && Math.abs(v.y) <= fy;
      }
      if (ok) break;
    }
    est = { pos: centre.clone().addScaledVector(dir, d), tgt: centre.clone() }; swayT = 0;
    return est;
  }
  function applyOffset() {
    const ins = insets();
    if (mode === 'walk') camera.clearViewOffset();
    else camera.setViewOffset(W, H, -ins.x / 2, (ins.y - ins.top) / 2, W, H);
    // on a phone the walk button sits on the legend's top edge, never over it
    stepBtn.style.bottom = ins.portrait ? (ins.y + 4) + 'px' : '';
  }
  function setMode(m, opts = {}) {
    if (m !== 'walk' && hallWalkInside) {
      values.release(11);
      hallWalkInside = false;
      hallWalkStartedAt = null;
    }
    mode = m; fly = null;
    document.body.dataset.mode = m;
    controls.enabled = m !== 'walk';
    camera.fov = m === 'walk' ? 68 : 28; camera.near = m === 'walk' ? 0.3 : 2;
    if (notes.userData.lettering) notes.userData.lettering.color.setHex(m === 'walk' ? 0x2e2e2e : 0x626262);   // underfoot it is close: quieter
    applyOffset(); camera.updateProjectionMatrix();
    if (m === 'overview') { const e = establishing(); go(e.pos, e.tgt, opts.instant); }
    if (m === 'walk') { walk.pos.set(centre.x + 10, EYE, centre.z + 26); walk.yaw = 0.42; walk.pitch = 0.03; }
  }
  function go(pos, tgt, instant) {
    if (instant) { camera.position.copy(pos); controls.target.copy(tgt); controls.update(); return; }
    fly = { p0: camera.position.clone(), t0: controls.target.clone(), p1: pos, t1: tgt, k: 0 };
  }
  function focus(G, instant) {
    if (mode === 'walk') setMode('close'); else { mode = 'close'; document.body.dataset.mode = 'close'; }
    const tgt = new THREE.Vector3(G.x, 4, G.z);
    go(tgt.clone().addScaledVector(new THREE.Vector3(-0.35, 0.55, 0.76).normalize(), 96), tgt, instant);
  }
  function resize() {
    W = innerWidth; H = innerHeight; C.info.resizes = (C.info.resizes || 0) + 1;
    fitTitles();                              // before the legend is measured
    renderer.setSize(W, H); if (composer) composer.setSize(W, H); sizeTargets();
    camera.aspect = W / H; applyOffset(); camera.updateProjectionMatrix();
    const e = establishing(); if (mode === 'overview') go(e.pos, e.tgt, true);
  }
  // a window being dragged fires resize many times a second: the canvas stretches at once, the buffers are made again
  // once, when the size has been still for 150 ms
  let resizeT = 0;
  function resized() {
    renderer.domElement.style.width = innerWidth + 'px'; renderer.domElement.style.height = innerHeight + 'px';
    clearTimeout(resizeT); resizeT = setTimeout(resize, 150);
  }

  // walk: drag to look, WASD or arrows to move, or hold the button on a phone. A tap on a grey marker retries that group.
  const scanModal = document.getElementById('scan-modal');
  const scanFrame = document.getElementById('scan-frame');
  function openFaceScanner() {
    if (!scanModal || !scanFrame) return;
    scanModal.classList.add('open');
    scanModal.setAttribute('aria-hidden', 'false');
    if (scanFrame.dataset.loaded !== 'true') {
      scanFrame.src = new URL('board/camera.html?v=g11-vendored', ROOT).href;
      scanFrame.dataset.loaded = 'true';
    }
  }
  function closeFaceScanner() {
    if (!scanModal || !scanFrame) return;
    scanModal.classList.remove('open');
    scanModal.setAttribute('aria-hidden', 'true');
    // Keep the scanner page and MediaPipe model loaded. Ask it to stop the camera
    // and animation loop without forcing a navigation during WASM teardown.
    scanFrame.contentWindow?.postMessage({ type: 'commons:scanner-close' }, location.origin);
  }
  document.getElementById('scan-close').addEventListener('click', closeFaceScanner);
  scanModal.addEventListener('click', e => {
    if (e.target && e.target.dataset && e.target.dataset.scanClose === 'true') closeFaceScanner();
  });
  addEventListener('keydown', e => {
    if (e.key === 'Escape' && scanModal.classList.contains('open')) closeFaceScanner();
  });

  const el = renderer.domElement; let drag = null, down = null;
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  // each finger is its own pointer: the one that went down on the room looks, the one on the button walks
  el.addEventListener('pointerdown', e => { down = { id: e.pointerId, x: e.clientX, y: e.clientY }; if (mode === 'walk' && !drag) drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; });
  const lift = e => {
    if (drag && e.pointerId === drag.id) drag = null;
    if (!down || e.pointerId !== down.id) return;
    if (e.type === 'pointerup' && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6) {
      ndc.set(e.clientX / W * 2 - 1, -(e.clientY / H) * 2 + 1); ray.setFromCamera(ndc, camera);
      // Group 11's kiosk screen is the only in-world action: only group 11's own objects are looked at.
      const scanTargets = [];
      for (const G of groups) {
        if (G.g !== 11 || G.state !== 'ok') continue;
        G.anchor.traverse(object => {
          if (object.userData && object.userData.commonsAction === 'start-face-scan') scanTargets.push(object);
        });
      }
      const scanHit = scanTargets.length ? ray.intersectObjects(scanTargets, false)[0] : null;
      if (scanHit) {
        openFaceScanner();
      } else if (markers.children.length) {
        const hit = ray.intersectObjects(markers.children, true)[0];
        if (hit) { const G = groups.find(G => G.marker && (hit.object === G.marker || hit.object.parent === G.marker)); if (G) retry(G); }
      }
    }
    down = null;
  };
  addEventListener('pointerup', lift); addEventListener('pointercancel', lift);
  addEventListener('pointermove', e => {
    if (mode !== 'walk' || !drag || e.pointerId !== drag.id) return;
    walk.yaw -= (e.clientX - drag.x) * 0.0045; walk.pitch = Math.max(-1.2, Math.min(1.2, walk.pitch - (e.clientY - drag.y) * 0.0045));
    drag.x = e.clientX; drag.y = e.clientY;
  });
  addEventListener('keydown', e => { walk.keys[e.code] = true; });
  addEventListener('keyup', e => { walk.keys[e.code] = false; });
  let stepId = null;
  stepBtn.addEventListener('pointerdown', e => { walk.fwd = 1; stepId = e.pointerId; e.preventDefault(); });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) stepBtn.addEventListener(ev, e => { if (e.pointerId === stepId) { walk.fwd = 0; stepId = null; } });
  stepBtn.addEventListener('contextmenu', e => e.preventDefault());       // a long press is a walk, not a menu
  controls.addEventListener('start', () => { fly = null; if (mode === 'overview') { mode = 'free'; document.body.dataset.mode = 'free'; } });
  document.getElementById('b-over').onclick = () => setMode('overview');
  document.getElementById('b-walk').onclick = () => setMode('walk');

  // ---- legend ----
  const rowsEl = document.getElementById('rows');
  for (const G of groups) {
    const row = document.createElement('div'); row.className = 'row loading';
    row.style.setProperty('--hue', G.hue);
    row.innerHTML = `<span class="n">${nn(G.g)}</span><span class="t"></span><span class="v">0.00</span><span class="bar"><i></i></span>`;
    row.querySelector('.t').textContent = G.title;
    row.onclick = () => (G.state === 'off' ? retry(G) : focus(G));
    rowsEl.appendChild(row);
    G.row = row; G.tEl = row.querySelector('.t'); G.vEl = row.querySelector('.v'); G.bEl = row.querySelector('i');
  }
  // a title is never cut: one too long for its row is set smaller to fit, and past 86% it takes a second line instead
  function fitTitles() {
    for (const { tEl: t } of groups) {
      t.classList.remove('two'); t.style.fontSize = '';
      if (t.scrollWidth <= t.clientWidth) continue;
      const k = t.clientWidth / t.scrollWidth;
      if (k >= 0.86) t.style.fontSize = Math.floor(k * 100) + '%';
      if (k < 0.86 || t.scrollWidth > t.clientWidth) { t.style.fontSize = ''; t.classList.add('two'); }
    }
  }
  const srcEl = document.getElementById('source');

  // ---- the loader: one group can fail, or never arrive, without touching the others ----
  const broken = Q.get('fixture') === 'broken';
  function switchOff(G, err) {
    if (G.state === 'off') return;
    const inst = G.inst;
    G.state = 'off'; C.groups[G.g] = 'off'; G.inst = null; G.ringR = -1;
    C.errors.push({ g: G.g, message: String((err && err.message) || err) });
    console.warn(`group ${G.g} switched off:`, err);
    try { if (inst && typeof inst.dispose === 'function') inst.dispose(); } catch (e) {}
    try { G.anchor.clear(); } catch (e) {}
    const s = 1.5, pts = [-s, 0.1, -s, s, 0.1, s, -s, 0.1, s, s, 0.1, -s, 0, 0.1, 0, 0, 6, 0, -0.5, 6, 0, 0.5, 6, 0, 0, 6, -0.5, 0, 6, 0.5];
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    G.marker = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xd8d8d8 }));
    G.marker.position.set(G.x, 0, G.z);
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 7, 8), new THREE.MeshBasicMaterial({ visible: false }));   // something big enough to tap
    hit.position.y = 3.5; G.marker.add(hit); markers.add(G.marker);
    G.row.classList.remove('loading'); G.row.classList.add('off'); G.vEl.textContent = 'retry'; G.row.title = 'switched off: click to try its file again';
  }
  async function attach(G, bust) {
    const token = ++G.token;
    G.state = 'loading'; C.groups[G.g] = 'loading';
    if (G.err && !bust) return switchOff(G, G.err);
    const timer = setTimeout(() => { if (G.token === token && G.state === 'loading') switchOff(G, new Error('output.js did not arrive within 8 seconds')); }, 8000);
    try {
      // group.json's "v" names the commit the piece came from: a new piece has a new address, so the browser cannot show an old copy
      const tag = [G.v ? 'v=' + encodeURIComponent(G.v) : '', bust ? 'retry=' + Date.now() : ''].filter(Boolean).join('&');
      const mod = await import(new URL(`groups/${nn(G.g)}/output.js`, ROOT).href + (tag ? '?' + tag : ''));
      if (G.token !== token || G.state !== 'loading') return;                    // it arrived after we gave up on it
      // the three arguments of the contract, plus one optional helper: color(lightness, saturation), both in percent
      const color = (lightness = 60, saturation = 90) => new THREE.Color(`hsl(${Math.round(G.hue)}, ${saturation}%, ${lightness}%)`);
      let inst = mod.make({ THREE, anchor: G.anchor, hue: G.hue, color });
      if (!inst || typeof inst.update !== 'function') throw new Error('make() must return { update }');
      if (broken && G.g === 11) {            // the proof: group 11 throws two seconds in
        const real = inst;
        inst = { update(v, dt, t) { if (t > 2) throw new Error('fixture=broken: thrown on purpose'); real.update(v, dt, t); }, dispose: () => real.dispose && real.dispose() };
      }
      G.inst = inst; G.state = 'ok'; C.groups[G.g] = 'ok'; G.row.classList.remove('loading');
    } catch (e) { if (G.token === token) switchOff(G, e); } finally { clearTimeout(timer); }
  }
  function retry(G) {                        // a switched-off group gets another go without reloading the page
    if (G.state !== 'off') return;
    if (G.marker) { markers.remove(G.marker); G.marker = null; }
    try { G.anchor.clear(); } catch (e) {}
    G.anchor.userData = {}; G.anchor.scale.set(1, 1, 1); G.anchor.position.set(G.x, 0, G.z);
    G.anchor.rotation.set(0, -bearing(G) * Math.PI / 180, 0); G.anchor.visible = true;
    G.level = 0; G.hist = []; G.cost = 0; G.costN = 0;
    G.err = null; G.row.classList.remove('off'); G.row.classList.add('loading'); G.row.title = ''; G.vEl.textContent = '...';
    attach(G, true);
  }
  C.retry = g => { const G = groups.find(G => G.g === +g); if (G) retry(G); };

  const values = makeValues(groups.map(G => G.g), Q);
  C.source = values.source; C.pin = values.pin;

  // ---- go: the loop starts first, each group joins when its file arrives ----
  resize(); addEventListener('resize', resized);
  setMode('overview', { instant: true });
  if (Q.get('focus')) { const G = groups.find(G => G.g === +Q.get('focus')); if (G) focus(G, true); }
  if (Q.get('view') === 'walk') setMode('walk');
  document.body.classList.add('ready');

  const clock = new THREE.Clock(); let time = 0, uiT = 0, slowT = 0, slowN = 0, fastN = 0;
  const euler = new THREE.Euler(0, 0, 0, 'YXZ'), mv = new THREE.Vector3();
  function isInsideHallFloor(G, worldPosition) {
    if (!G || G.state !== 'ok') return false;
    G.anchor.updateMatrixWorld(true);
    const local = G.anchor.worldToLocal(worldPosition.clone());
    if (Math.abs(local.x) > 4.1) return false;
    // The six floor panels form one walkable Hall footprint; include their narrow seams.
    return local.z >= -5.26 && local.z <= 5.26;
  }


  const sceneKids = scene.children.length;      // everything the room itself put in the scene; a piece adds under its own anchor only
  C.strays = 0;
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.1); time += dt;
    while (scene.children.length > sceneKids) { scene.remove(scene.children[scene.children.length - 1]); C.strays++; }   // a piece put something outside its anchor: out it goes
    values.tick(dt, time);
    for (const G of groups) {
      const v = values.get(G.g); C.values[G.g] = v;
      if (G.state === 'ok' && G.inst) {
        const t0 = performance.now();
        try { G.inst.update(v, dt, time); } catch (e) { switchOff(G, e); }
        G.cost = (G.cost || 0) * 0.97 + (performance.now() - t0) * 0.03; G.costN = (G.costN || 0) + 1;
        if (G.state === 'ok' && G.costN > 90 && G.cost > 8) switchOff(G, new Error(`update() is too slow: about ${G.cost.toFixed(0)} ms every frame. Do less work in update().`));
      }
      // the light this place throws on the building: the group's number, unless the piece says otherwise
      const ud = G.anchor.userData, on = G.state === 'ok';
      const want = on ? clamp01(Number.isFinite(ud.light) ? ud.light : v) : 0;
      G.level += (want - G.level) * (1 - Math.exp(-dt / 0.12));
      if (!Number.isFinite(G.level)) G.level = 0;
      const I = on ? 0.015 + 0.985 * Math.pow(G.level, 1.7) : 0;
      const y = Number.isFinite(ud.lightY) ? ud.lightY : LIGHT_Y;
      world.uniforms.uLPos.value[G.i].set(G.x, y, G.z);
      world.uniforms.uLCol.value[G.i].set(G.lightColor.r, G.lightColor.g, G.lightColor.b).multiplyScalar(GAIN * I);
      G.lamp.intensity = 60 * I; G.lamp.position.y = y;
      // an arrival: the level rose by more than a quarter inside half a second. One ring, once, then wait for calm.
      G.hist.push(time, want); while (G.hist.length > 2 && G.hist[0] < time - 0.5) G.hist.splice(0, 2);
      const rise = want - G.hist[1];
      if (on && time > 2.5 && G.armed && G.ringR < 0 && rise > 0.25) { G.ringR = 0; G.armed = false; }
      if (rise < 0.08) G.armed = true;
      if (G.ringR >= 0) { G.ringR += RING_SPEED * dt; if (G.ringR > RING_REACH || !on) G.ringR = -1; }
      world.uniforms.uRing.value[G.i].set(G.ringR, G.ringR < 0 ? 0 : 0.85 * Math.pow(1 - G.ringR / RING_REACH, 1.5));
    }
    if (mode === 'walk') {
      const k = walk.keys, f = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0) + walk.fwd;
      const s = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0);
      walk.yaw += ((k.ArrowLeft ? 1 : 0) - (k.ArrowRight ? 1 : 0)) * dt * 1.4;
      mv.set(s, 0, -f).applyAxisAngle(THREE.Object3D.DEFAULT_UP, walk.yaw).multiplyScalar(9 * dt);
      walk.pos.add(mv); walk.pos.clamp(world.box.min, world.box.max); walk.pos.y = EYE;
      camera.position.copy(walk.pos); euler.set(walk.pitch, walk.yaw, 0); camera.quaternion.setFromEuler(euler);
      const hallGroup = groups.find(group => group.g === 11);
      const onHallFloor = isInsideHallFloor(hallGroup, walk.pos);
      if (onHallFloor) {
        if (hallWalkStartedAt === null) hallWalkStartedAt = time;
        hallWalkInside = true;
        values.drive(11, clamp01((time - hallWalkStartedAt) / 1.0));
      } else if (hallWalkInside) {
        values.release(11);
        hallWalkInside = false;
        hallWalkStartedAt = null;
      }
      C.info.eye = [walk.pos.x, walk.pos.z, walk.yaw];
    } else {
      if (fly) {
        fly.k = Math.min(1, fly.k + dt / 1.4); const e = fly.k * fly.k * (3 - 2 * fly.k);
        camera.position.lerpVectors(fly.p0, fly.p1, e); controls.target.lerpVectors(fly.t0, fly.t1, e);
        if (fly.k >= 1) fly = null;
      }
      if (mode === 'overview' && !fly && sway && est) {
        swayT += dt;
        mv.copy(est.pos).sub(est.tgt).applyAxisAngle(THREE.Object3D.DEFAULT_UP, Math.sin(swayT * 0.07) * 0.085);
        camera.position.copy(est.tgt).add(mv);
      }
      controls.update();
    }
    renderer.info.reset();
    if (lite) {
      renderer.render(scene, camera);
      C.info.sceneCalls = renderer.info.render.calls; C.info.sceneTriangles = renderer.info.render.triangles;
    } else {
      if (quality.reflection) {
        camera.updateMatrixWorld();
        twin.projectionMatrix.copy(camera.projectionMatrix); twin.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
        twin.matrixWorld.multiplyMatrices(MIRROR, camera.matrixWorld); twin.matrixWorldInverse.copy(twin.matrixWorld).invert();
        world.floor.visible = false; notes.visible = false;
        renderer.setRenderTarget(reflRT); renderer.render(scene, twin); renderer.setRenderTarget(null);
        world.floor.visible = true; notes.visible = true;
      }
      composer.render(dt);
    }
    C.info.calls = renderer.info.render.calls; C.info.triangles = renderer.info.render.triangles;
    C.frames++;
    if (quality.ladder && time > 3 && (slowT += dt) && ++slowN >= 120) {
      const avg = slowT / slowN;
      if (avg > 1 / 24) { stepDown(); fastN = 0; }
      else if (avg < 1 / 45 && quality.rung >= 2 && ++fastN >= 10) { stepUp(); fastN = 0; }
      else if (avg >= 1 / 45) fastN = 0;
      slowT = 0; slowN = 0;
    }
    if ((uiT += dt) > 0.1) {
      uiT = 0;
      for (const G of groups) {
        if (G.state !== 'ok') continue;
        const v = C.values[G.g]; G.vEl.textContent = v.toFixed(2); G.bEl.style.width = (v * 100).toFixed(1) + '%';
        G.row.style.setProperty('--lit', v.toFixed(2));
        G.row.classList.toggle('asleep', values.source === 'relay' && values.age(G.g) > 5000);   // no fresh reading from this group's board
        G.anchor.traverse(o => {
          if (o.isLight) o.visible = false;
          for (const m of (Array.isArray(o.material) ? o.material : o.material ? [o.material] : [])) {
            if (m.clippingPlanes !== G.planes) { m.clippingPlanes = G.planes; m.needsUpdate = true; }   // the footprint
            // a lit material with no glow of its own would be a black shape in a dark room: let it glow in its own colour
            if (m.emissive && m.color && (m.userData.lifted || m.emissive.r + m.emissive.g + m.emissive.b === 0)) {
              m.userData.lifted = true; m.emissive.copy(m.color).multiplyScalar(0.45);
              if (m.map && !m.emissiveMap) { m.emissiveMap = m.map; m.needsUpdate = true; }
            }
          }
        });
      }
      srcEl.textContent = values.status;
    }
  });
  for (const G of groups) attach(G, false);
}

boot().catch(e => {
  C.errors.push({ g: 0, message: String(e && e.message || e) });
  document.getElementById('source').textContent = 'could not start: ' + (e && e.message || e);
  console.error(e);
});
