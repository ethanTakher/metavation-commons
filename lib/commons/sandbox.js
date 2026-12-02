// sandbox.html?g=NN : one group's output alone at its station, in the world's own room and light.
// It imports the world's building (building.js) and signal (values.js). The light, the arrival ring, the footprint
// the footprint clip, the glow rule and the lamp below follow main.js, so a piece looks here the way it will in the room.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildBuilding, NL } from './building.js';
import { simSignal } from './values.js';

const Q = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
const ROOT = new URL('../../', import.meta.url);
const getJSON = async p => { const r = await fetch(new URL(p, ROOT), { cache: 'no-store' }); if (!r.ok) throw new Error(p + ' ' + r.status); return r.json(); };
const clamp01 = v => Math.max(0, Math.min(1, v));
const LIGHT_Y = 5, GAIN = parseFloat(Q.get('gain')) || 1.8, RING_SPEED = 4.5, RING_REACH = 35;
const WARM = new THREE.Color().setRGB(1.0, 0.74, 0.47, THREE.SRGBColorSpace);
const bearing = f => (f === null || f === undefined || !Number.isFinite(+f) ? 90 : +f) - 90;

const SB = window.__sandbox = { state: 'loading', frames: 0, value: 0, error: null, tries: 0 };   // for tools/check_live.py

// the folder: 1..11 is a group; a name like TEMPLATE is any folder under groups/
const gRaw = (Q.get('g') || '').trim();
const dir = /^\d+$/.test(gRaw) ? String(parseInt(gRaw, 10)).padStart(2, '0') : gRaw;
const gNum = /^\d+$/.test(gRaw) ? parseInt(gRaw, 10) : 0;
if (!gRaw || !/^[A-Za-z0-9_-]+$/.test(gRaw)) {
  $('title').textContent = 'No group number in the address';
  $('fix').textContent = 'Add your group number, like sandbox.html?g=3';
  $('fix').hidden = false; throw new Error('no group');
}

let LOCAL = null;
let G = null, mod = null, inst = null, off = true, level = 0, ringR = -1, armed = true, hist = [], cost = 0, costN = 0, planes = null;

async function boot() {
  const [plan, roster, stationDoc] = await Promise.all([getJSON('world/plan.public.json'), getJSON('groups/groups.json'), getJSON('world/stations.json')]);
  const stations = stationDoc.stations;
  const meta = roster.groups.find(m => m.g === gNum) || {};
  G = { piece: meta.piece, hue: ((gNum || 1) * 137.5) % 360, place: null, facing: 90 };
  try { Object.assign(G, await getJSON(`groups/${dir}/group.json`)); }
  catch (e) { showError({ message: `group.json: ${e.message}. Check the folder name in the address.` }); }
  G.hue = (((+G.hue || 0) % 360) + 360) % 360;
  const st = stations.find(s => s.name === G.place || s.station === G.place) || stations.find(s => s.station === gNum) || stations[0];
  G.x = st.x; G.z = -st.y;
  const title = !G.piece || /^(Group \d+|Your piece title)$/i.test(G.piece) ? (gNum ? `Untitled (${gNum})` : dir) : G.piece;
  $('title').textContent = title; document.title = `Sandbox ${gNum || dir} - Meta-vation Commons`;
  $('gnum').textContent = gNum || dir;
  document.documentElement.style.setProperty('--hue', Math.round(G.hue));

  // ---- renderer: the same as the world's (tone mapping, float buffer, bloom, reflection) ----
  let canFloat = false;
  try { const p = document.createElement('canvas').getContext('webgl2'); canFloat = !!(p && (p.getExtension('EXT_color_buffer_float') || p.getExtension('EXT_color_buffer_half_float'))); } catch (e) {}
  const lite = Q.get('lite') === '1' || !canFloat;
  const renderer = new THREE.WebGLRenderer({ antialias: lite, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, lite ? 1.5 : 2));
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.localClippingEnabled = true;
  $('view').prepend(renderer.domElement);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x020203);
  const camera = new THREE.PerspectiveCamera(32, 1, 2, 3000);
  scene.add(new THREE.AmbientLight(0xffffff, 0.25));
  const world = buildBuilding(plan, stations.slice(0, NL).map(s => ({ x: s.x, z: -s.y })));
  scene.add(world.group);
  const anchor = new THREE.Group(); anchor.position.set(G.x, 0, G.z); anchor.rotation.y = -bearing(G.facing) * Math.PI / 180; scene.add(anchor);
  const P = (nx, ny, nz, c) => new THREE.Plane(new THREE.Vector3(nx, ny, nz), c);
  planes = [P(1, 0, 0, 6 - G.x), P(-1, 0, 0, 6 + G.x), P(0, 0, 1, 6 - G.z), P(0, 0, -1, 6 + G.z), P(0, -1, 0, 14), P(0, 1, 0, 0)];
  world.uniforms.uLBase.value[0].set(WARM.r, WARM.g, WARM.b);
  const lamp = new THREE.PointLight(WARM, 0, 40, 2); lamp.position.set(G.x, LIGHT_Y, G.z); scene.add(lamp);   // as the world adds one per group
  // crop marks, so you can see the 12 by 12 foot space your piece must stay inside
  { const s = 6, t = 1.1, pts = []; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pts.push(a * s, 0.05, b * s, a * (s - t), 0.05, b * s, a * s, 0.05, b * s, a * s, 0.05, b * (s - t));
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const m = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x626262 })); m.position.set(G.x, 0, G.z); scene.add(m); }

  let composer = null, bloom = null, reflRT = null;
  const twin = new THREE.PerspectiveCamera(); twin.matrixAutoUpdate = false; twin.matrixWorldAutoUpdate = false;
  const MIRROR = new THREE.Matrix4().makeScale(1, -1, 1);
  if (!lite) {
    composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
    bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.26, 0.55, 0.0);
    composer.addPass(new RenderPass(scene, camera)); composer.addPass(bloom); composer.addPass(new OutputPass());
    reflRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
    world.uniforms.uRefl.value = reflRT.texture; world.uniforms.uReflK.value = 1;
  } else {
    world.glass.material.defines.SCREEN = 1;
    Object.assign(world.glass.material, { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneMinusDstColorFactor, blendDst: THREE.OneFactor });
  }
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.12; controls.maxPolarAngle = Math.PI / 2 - 0.02; controls.minDistance = 8; controls.maxDistance = 120;
  const tgt = new THREE.Vector3(G.x, 5, G.z);
  function resize() {
    const W = innerWidth, H = $('view').clientHeight || innerHeight;
    renderer.setSize(W, H); if (composer) composer.setSize(W, H);
    if (reflRT) { const pr = renderer.getPixelRatio(); reflRT.setSize(Math.max(2, Math.round(W * pr / 2)), Math.max(2, Math.round(H * pr / 2))); world.uniforms.uRes.value.set(Math.floor(W * pr), Math.floor(H * pr)); }
    camera.aspect = W / H; camera.updateProjectionMatrix();
  }
  resize(); addEventListener('resize', resize);
  if (window.ResizeObserver) new ResizeObserver(resize).observe($('view'));   // the panel grows when a file is open: the room shrinks to fit
  const dist = Math.max(46, 46 / Math.min(1, camera.aspect) * 0.9);
  camera.position.copy(tgt).addScaledVector(new THREE.Vector3(-0.35, 0.5, 0.78).normalize(), dist); controls.target.copy(tgt); controls.update();
  document.body.classList.add('ready');

  // ---- the value: the slider, or the world's own simulated signal ----
  let slider = 0, breathe = false, smooth = 0, simT = 0;
  $('slider').oninput = e => { slider = +e.target.value; if (breathe) setBreathe(false); };
  function setBreathe(on) { breathe = on; $('breathe').classList.toggle('on', on); $('breathe').setAttribute('aria-pressed', on); }
  $('breathe').onclick = () => setBreathe(!breathe);
  SB.set = v => { setBreathe(false); slider = v; $('slider').value = v; };

  // ---- the piece: import, make, update. Anything that throws is shown, and the room carries on ----
  async function load() {
    const my = ++SB.tries; SB.state = 'loading'; hideError();
    if (inst && typeof inst.dispose === 'function') { try { inst.dispose(); } catch (e) {} }
    inst = null; off = true; try { anchor.clear(); } catch (e) {}
    anchor.userData = {}; anchor.scale.set(1, 1, 1); anchor.position.set(G.x, 0, G.z); anchor.rotation.set(0, -bearing(G.facing) * Math.PI / 180, 0);
    level = 0; hist = []; ringR = -1; cost = 0; costN = 0;
    const stamp = Date.now(), url = new URL(`groups/${dir}/output.js`, ROOT).href;
    let source = '', target = url + `?retry=${stamp}`;
    if (LOCAL) {                                         // the student's own file, read from his laptop now
      try { const f = await readLocal(); source = f.text; LOCAL.mod = f.lastModified; }
      catch (e) { if (my === SB.tries) fail(new Error('Could not read your file. Pick it again with Open your file.'), '', 'make'); return; }
      if (my !== SB.tries) return;
      LOCAL.text = source; LOCAL.loadedAt = new Date(); showSource();
      if (LOCAL.url) URL.revokeObjectURL(LOCAL.url);
      LOCAL.url = target = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
      const at = source.split('\n').findIndex(l => /^[ \t]*import\b(?!\s*[(.])/.test(l));
      if (at >= 0) { const e = new Error('A piece gets THREE from the arguments of make and must not import anything. Delete the import line.'); e.line = at + 1; return fail(e, source, 'import'); }
    } else {
      try { source = await (await fetch(url + `?src=${stamp}`, { cache: 'no-store' })).text(); } catch (e) {}
    }
    try {
      mod = await Promise.race([import(target), new Promise((_, no) => setTimeout(() => no(new Error('output.js did not arrive within 8 seconds')), 8000))]);
      if (my !== SB.tries) return;                       // a newer Try again has started: it makes the piece
      const color = (lightness = 60, saturation = 90) => new THREE.Color(`hsl(${Math.round(G.hue)}, ${saturation}%, ${lightness}%)`);
      if (typeof mod.make !== 'function') throw new Error('output.js must export a function named make.  Write: export function make({ THREE, anchor, hue }) { ... }');
      const made = mod.make({ THREE, anchor, hue: G.hue, color });
      if (!made || typeof made.update !== 'function') throw new Error('make() must return an object with an update function:  return { update(value, dt, time) { ... } }');
      inst = made; off = false; SB.state = 'ok'; SB.error = null;
    } catch (e) { fail(e, source, 'make'); }
  }
  function fail(e, source, where) {
    off = true; SB.state = 'off';
    if (inst && typeof inst.dispose === 'function') { try { inst.dispose(); } catch (x) {} }
    inst = null; try { anchor.clear(); } catch (x) {}
    showError(e, source, where);
  }
  // ---- your own file: picked, dropped, or the repo's copy ----
  const hasPicker = typeof window.showOpenFilePicker === 'function';
  const pad = n => String(n).padStart(2, '0');
  const hms = d => `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  async function readLocal() {
    const file = LOCAL.handle ? await LOCAL.handle.getFile() : LOCAL.file;
    return { text: await file.text(), lastModified: file.lastModified, size: file.size };
  }
  function showSource() {
    $('src').textContent = LOCAL && LOCAL.lost ? 'The page lost access to your file. Press Open your file.' : LOCAL ? `Your file: ${LOCAL.name}, loaded ${hms(LOCAL.loadedAt || new Date())}` : `Running the repo's copy of groups/${dir}/output.js`;
    $('back').hidden = !LOCAL;
  }
  function useLocal(handle, file) {
    if (LOCAL && LOCAL.url) URL.revokeObjectURL(LOCAL.url);
    LOCAL = { handle, file, name: file.name, mod: file.lastModified, size: file.size, url: null, loadedAt: null };
    SB.local = true; load();
  }
  $('open').onclick = async () => {
    if (!hasPicker) return $('pick').click();
    try {
      const [h] = await window.showOpenFilePicker({ types: [{ description: 'JavaScript', accept: { 'text/javascript': ['.js'] } }], multiple: false });
      useLocal(h, await h.getFile());
    } catch (e) { if (!e || e.name !== 'AbortError') showError(new Error('Could not open the file: ' + (e && e.message || e)), '', 'make'); }
  };
  $('pick').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) useLocal(null, f); };
  $('back').onclick = () => { if (LOCAL && LOCAL.url) URL.revokeObjectURL(LOCAL.url); LOCAL = null; SB.local = false; showSource(); load(); };
  addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('dragging'); });
  addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('dragging'); });
  addEventListener('drop', e => {
    e.preventDefault(); document.body.classList.remove('dragging');
    const it = e.dataTransfer && e.dataTransfer.items && e.dataTransfer.items[0];
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    const hp = it && it.getAsFileSystemHandle ? it.getAsFileSystemHandle() : null;   // Chrome: a handle, so saves are noticed
    if (!f) return;
    Promise.resolve(hp).catch(() => null).then(h => useLocal(h && h.kind === 'file' ? h : null, f));
  });
  if (!hasPicker) $('nopick').hidden = false;
  // saving in an editor changes lastModified: reload, no click (about once a second, only while the tab is showing)
  let polling = false;
  setInterval(async () => {
    if (!LOCAL || !LOCAL.handle || LOCAL.lost || polling || document.visibilityState !== 'visible') return;
    polling = true;
    try { const f = await LOCAL.handle.getFile(); if (LOCAL && (f.lastModified !== LOCAL.mod || f.size !== LOCAL.size)) { LOCAL.mod = f.lastModified; LOCAL.size = f.size; load(); } }
    catch (e) { if (e && e.name === 'NotAllowedError' && LOCAL) { LOCAL.lost = true; showSource(); } /* anything else, mid-save or moved: the next tick tries again */ }
    polling = false;
  }, 1000);
  showSource();
  $('retry').onclick = load; SB.retry = load; SB.pieces = () => anchor.children.length;
  SB.source = async () => { if (LOCAL) return LOCAL.text || ''; try { return await (await fetch(new URL(`groups/${dir}/output.js`, ROOT).href + `?src=${Date.now()}`, { cache: 'no-store' })).text(); } catch (e) { return ''; } };
  load();

  const clock = new THREE.Clock(); let time = 0, uiT = 0;
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.1); time += dt;
    const target = breathe ? simSignal(gNum || 1, time + 40) : slider;
    smooth += (target - smooth) * (1 - Math.exp(-dt / 0.18));
    const v = SB.value = clamp01(smooth);
    if (breathe) { $('slider').value = v.toFixed(3); }
    if (!off && inst) {
      const t0 = performance.now();
      try { inst.update(v, dt, time); } catch (e) { SB.source().then(s => fail(e, s, 'update')); off = true; }
      cost = cost * 0.97 + (performance.now() - t0) * 0.03; costN++;
      if (!off && costN > 90 && cost > 8) { off = true; SB.source().then(s => fail(new Error(`update() is too slow: about ${cost.toFixed(0)} ms every frame. Do less work in update().`), s, 'update')); }
      anchor.traverse(o => {
        if (o.isLight) o.visible = false;
        for (const m of (Array.isArray(o.material) ? o.material : o.material ? [o.material] : [])) {
          if (m.clippingPlanes !== planes) { m.clippingPlanes = planes; m.needsUpdate = true; }
          if (m.emissive && m.color && (m.userData.lifted || m.emissive.r + m.emissive.g + m.emissive.b === 0)) {
            m.userData.lifted = true; m.emissive.copy(m.color).multiplyScalar(0.45);
            if (m.map && !m.emissiveMap) { m.emissiveMap = m.map; m.needsUpdate = true; }
          }
        }
      });
    }
    // the light this place throws on the room, and the ring a sharp rise sends out (same rules as the world)
    const on = !off, ud = anchor.userData;
    const want = on ? clamp01(Number.isFinite(ud.light) ? ud.light : v) : 0;
    level += (want - level) * (1 - Math.exp(-dt / 0.12)); if (!Number.isFinite(level)) level = 0;
    const I = on ? 0.015 + 0.985 * Math.pow(level, 1.7) : 0;
    const y = Number.isFinite(ud.lightY) ? ud.lightY : LIGHT_Y;
    world.uniforms.uLPos.value[0].set(G.x, y, G.z); lamp.intensity = 60 * I; lamp.position.y = y;
    world.uniforms.uLCol.value[0].set(WARM.r, WARM.g, WARM.b).multiplyScalar(GAIN * I);
    hist.push(time, want); while (hist.length > 2 && hist[0] < time - 0.5) hist.splice(0, 2);
    const rise = want - hist[1];
    if (on && time > 0.5 && armed && ringR < 0 && rise > 0.25) { ringR = 0; armed = false; }
    if (rise < 0.08) armed = true;
    if (ringR >= 0) { ringR += RING_SPEED * dt; if (ringR > RING_REACH || !on) ringR = -1; }
    world.uniforms.uRing.value[0].set(ringR, ringR < 0 ? 0 : 0.85 * Math.pow(1 - ringR / RING_REACH, 1.5));
    controls.update();
    if (lite) renderer.render(scene, camera);
    else {
      camera.updateMatrixWorld();
      twin.projectionMatrix.copy(camera.projectionMatrix); twin.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
      twin.matrixWorld.multiplyMatrices(MIRROR, camera.matrixWorld); twin.matrixWorldInverse.copy(twin.matrixWorld).invert();
      world.floor.visible = false; renderer.setRenderTarget(reflRT); renderer.render(scene, twin); renderer.setRenderTarget(null); world.floor.visible = true;
      composer.render(dt);
    }
    SB.frames++;
    if ((uiT += dt) > 0.1) { uiT = 0; $('read').textContent = v.toFixed(2); }
  });
}

// ---- the error panel ----
function hideError() { $('err').hidden = true; $('err').classList.remove('show'); }
function showError(e, source = '', where = '') {
  const msg = String((e && e.message) || e);
  const st = String((e && e.stack) || '');
  const fr = st.split('\n').find(l => /output\.js|blob:/.test(l)), m = fr && /:(\d+):(\d+)\)?\s*$/.exec(fr);
  const line = e && e.line ? e.line : m ? +m[1] : null;
  const fname = LOCAL ? LOCAL.name : 'output.js';
  SB.error = { message: msg, line, where };
  $('err-msg').textContent = msg;
  const lines = source ? source.split('\n') : [];
  let h = '';
  if (line && lines.length >= line) {
    for (let i = Math.max(1, line - 2); i <= Math.min(lines.length, line + 1); i++) {
      const row = document.createElement('div'); row.className = 'ln' + (i === line ? ' hit' : '');
      row.textContent = String(i).padStart(3, ' ') + '  ' + lines[i - 1];
      h += row.outerHTML;
    }
    $('err-where').textContent = where === 'import' ? `Line ${line} of ${fname}.` : `${where === 'update' ? 'In update()' : 'In make()'}, ${fname} line ${line}.`;
  } else if (e && e.name === 'SyntaxError') {
    $('err-where').textContent = 'The file has a typing mistake the browser could not run, so it cannot say which line. Look for a missing bracket, quote or comma near what you changed last. Press F12 (on a Mac: Option+Command+J) to open the Console: it names the line.';
  } else $('err-where').textContent = where ? `While running ${where}().` : '';
  $('err-code').innerHTML = h;
  $('err').hidden = false; $('err').classList.add('show');
}
boot().catch(e => { SB.state = 'dead'; showError(e); console.error(e); });
