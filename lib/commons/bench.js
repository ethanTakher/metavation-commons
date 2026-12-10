// bench.html?g=NN : board -> browser -> relay.
// A camera page can stand in for the board: it puts this page in a frame and hands it the lines a board would print.
import { parseLine, mapRange, shouldSend, openRelay, RELAY_URLS } from './bench-core.js';

const Q = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
const g = parseInt(Q.get('g'), 10);
const nn = String(g).padStart(2, '0');
const B = window.__bench = { g, sent: [], seen: {}, relay: 'starting', last: null };   // B is for tools/check_live.py
const embedded = window.parent !== window;       // true when a camera page holds this page in a frame
B.embedded = embedded;

const store = {
  get() { try { return JSON.parse(localStorage.getItem('commons.bench.' + nn)) || {}; } catch (e) { return {}; } },
  put(o) { try { localStorage.setItem('commons.bench.' + nn, JSON.stringify(o)); } catch (e) {} },
};
const saved = store.get();
const S = { mode: embedded ? 'page' : 'board', name: embedded ? '' : (saved.name || ''), lo: embedded ? 0 : (saved.lo ?? 0), hi: embedded ? 1 : (saved.hi ?? 100), flip: embedded ? false : !!saved.flip, key: saved.key || '',
  raw: null, rawAt: 0, slider: 0, relay: 'wait', keyBad: false, lastAt: null, lastV: null, boardOn: false };
const keep = () => store.put({ name: S.name, lo: S.lo, hi: S.hi, flip: S.flip, key: S.key });

// a key in the address (?key=...) is saved, then taken out of the address bar
if (Q.get('key')) {
  S.key = Q.get('key'); keep(); Q.delete('key');
  try { history.replaceState(null, '', location.pathname + (Q.toString() ? '?' + Q : '')); } catch (e) {}
}

if (!(g >= 1 && g <= 20)) {
  $('msg').textContent = 'Add your group number to the address, like bench.html?g=3';
  throw new Error('no group number');
}
$('gnum').textContent = g;
const hasSerial = !!navigator.serial;
if (!hasSerial && !embedded) { $('noserial').hidden = false; S.mode = 'slider'; }
if (embedded) { document.body.classList.add('embedded'); $('msg').after($('keysec')); }   // in a frame the key box goes to the top, where it is seen

// the group's own file: its input name, its title, its hue
fetch(`./groups/${nn}/group.json`).then(r => r.json()).then(j => {
  if (j.piece && !/^Group \d+$/i.test(j.piece)) $('piece').textContent = j.piece;
  if (j.hue !== undefined) document.documentElement.style.setProperty('--hue', Math.round(+j.hue) || 0);
  if (embedded) S.name = j.input || '';
  else if (!S.name && j.input) S.name = j.input;
  S.defaultName = j.input || '';
  fillNames(); render();
}).catch(() => { $('msg').textContent = 'Could not read groups/' + nn + '/group.json. Pick the reading name yourself once the board is sending.'; fillNames(); });

// ---- one bench tab per group per laptop ----
let mayPublish = !(navigator.locks && navigator.locks.request), otherTab = false;
if (!mayPublish) navigator.locks.request('bench' + nn, { ifAvailable: true }, lock => {
  if (!lock) { otherTab = true; return; }
  mayPublish = true; return new Promise(() => {});          // held until this tab closes
});

// ---- the relay ----
// ?relay= is for testing against a local relay only: a typed key must never go to another host
const okRelay = u => {
  if (!u) return false;
  if (RELAY_URLS.includes(u)) return true;
  try { const a = new URL(u); return a.protocol === 'ws:' && (a.hostname === 'localhost' || a.hostname === '127.0.0.1'); } catch (e) { return false; }   // the host as the browser reads it
};
const urls = okRelay(Q.get('relay')) ? [Q.get('relay')] : RELAY_URLS;
const relay = openRelay(urls, {
  onStatus(state, detail) {
    if (state === 'open') { S.relay = 'open'; S.keyBad = false; }
    else if (state === 'closed') S.relay = 'wait';
    else if (state === 'refused' && detail === 'key') S.keyBad = true;
    else if (state === 'connecting') S.relay = 'wait';
    B.relay = state + ' ' + (detail || '');
    render();
  },
});

// ---- the board (Web Serial) ----
let port = null, reading = false;
async function connectBoard() {
  try {
    if (!port) port = await navigator.serial.requestPort();
    await readPort();
  } catch (e) {
    if (!(e && e.name === 'InvalidStateError')) port = null;   // not "already open": Connect asks for a port again
    if (e && e.name === 'NotFoundError') return;          // the person closed the box
    $('msg').textContent = 'Could not open the board: ' + (e && e.message ? e.message : e) + ' Close the Arduino Serial Monitor if it is open, then press Connect.';
  }
}
async function readPort() {
  if (reading) return;
  await port.open({ baudRate: 115200 });
  // Boards with their own USB (Nano 33 IoT, ESP32-C3, Leonardo) send nothing until the laptop raises DTR.
  // Boards with a USB chip (Nano clones) do not care. Asking is harmless; a browser that refuses is ignored.
  try { await port.setSignals({ dataTerminalReady: true, requestToSend: true }); } catch (e) { /* not supported: carry on */ }
  reading = true; S.boardOn = true; $('msg').textContent = ''; render();
  let buf = '', fresh = true;   // the first chunk can start mid-line: drop up to the first newline
  try {
    const dec = new TextDecoder();
    const rd = port.readable.getReader();
    for (;;) {
      const { value, done } = await rd.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      if (fresh) { const n = buf.indexOf('\n'); if (n < 0) { buf = ''; continue; } buf = buf.slice(n + 1); fresh = false; }
      while ((i = buf.indexOf('\n')) >= 0) { feed(buf.slice(0, i)); buf = buf.slice(i + 1); }
      if (buf.length > 512) buf = '';
    }
    rd.releaseLock();
  } catch (e) { /* unplugged */ }
  try { await port.close(); } catch (e) {}
  reading = false; S.boardOn = false; render();
  $('msg').textContent = 'The board stopped. Trying to open it again.';
  setTimeout(function again() { if (!S.boardOn) readPort().catch(() => setTimeout(again, 2000)); }, 1500);
}
function feed(line) {
  const p = parseLine(line); if (!p) return;
  B.seen[p.name] = p.value;
  if (!S.name) { S.name = p.name; keep(); }
  if (!(p.name in seenNames)) { seenNames[p.name] = 1; fillNames(); }
  if (p.name === S.name) { S.raw = p.value; S.rawAt = Date.now(); }
}
// the page's own entry point for the line parser, so a test can play lines in without a board
B.feed = feed;
const seenNames = {};

// ---- a camera page in place of the board ----
// The page that holds this one in a frame sends a line of text, the same line a board prints: "mouth 0.31".
//   frame.contentWindow.postMessage('mouth 0.31', 'https://flyinthelyceum.github.io');
// Only that page may do it, and only from this site or from the laptop itself (localhost). The key never leaves this page.
const pageOK = o => o === location.origin || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
if (embedded) addEventListener('message', e => {
  if (e.source !== window.parent || !pageOK(e.origin) || typeof e.data !== 'string' || e.data.length > 200) return;
  S.pageAt = Date.now();
  feed(e.data);
});

// ---- the value ----
const rawFresh = () => S.raw !== null && Date.now() - S.rawAt < 3000;
function currentValue() {
  if (S.mode === 'slider') return S.slider;
  return rawFresh() ? mapRange(S.raw, S.lo, S.hi, S.flip) : null;
}
setInterval(() => {
  const v = currentValue();
  if (v === null || !S.key || !g || !mayPublish) return;
  const now = Date.now();
  if (!shouldSend({ now, lastAt: S.lastAt, lastV: S.lastV, v })) return;
  if (relay.send({ g, v, key: S.key })) { S.lastAt = now; S.lastV = v; B.sent.push(now); if (B.sent.length > 600) B.sent.shift(); B.last = v; }
}, 67);

// ---- the screen ----
function fillNames() {
  const sel = $('name'), names = new Set([S.defaultName, S.name, ...Object.keys(seenNames)].filter(Boolean));
  sel.innerHTML = '';
  for (const n of names) { const o = document.createElement('option'); o.value = n; o.textContent = n + (n in seenNames ? '' : '  (not seen yet)'); sel.appendChild(o); }
  sel.value = S.name;
}
function pill(el, text, kind) { el.textContent = text; el.className = 'pill ' + kind; }
function render() {
  $('m-board').classList.toggle('on', S.mode === 'board'); $('m-slider').classList.toggle('on', S.mode === 'slider'); $('m-page').classList.toggle('on', S.mode === 'page');
  $('m-board').hidden = embedded; $('m-page').hidden = !embedded;       // a page in a frame cannot open a cable; a page on its own has no camera page
  $('connectrow').hidden = S.mode !== 'board'; $('pagerow').hidden = S.mode !== 'page'; $('boardui').hidden = S.mode === 'slider';
  $('sliderui').hidden = S.mode !== 'slider'; $('rangeui').hidden = S.mode === 'slider'; $('boardwrap').hidden = S.mode === 'slider';
  $('boardword').textContent = S.mode === 'page' ? 'Camera page' : 'Board';
  $('m-board').disabled = !hasSerial;
  $('flip').classList.toggle('on', S.flip); $('flip').setAttribute('aria-pressed', S.flip);
  $('rname').textContent = S.mode === 'slider' ? 'slider' : S.name;
  if (S.keyBad) pill($('relay'), 'refused your key', 'bad');
  else if (S.relay === 'open') pill($('relay'), 'connected', 'good');
  else pill($('relay'), 'offline, trying again', 'bad');
  if (S.mode === 'page') pill($('board'), rawFresh() ? 'sending readings' : S.pageAt ? 'no reading' : 'nothing heard yet', rawFresh() ? 'good' : 'wait');
  else if (S.boardOn) pill($('board'), rawFresh() ? 'sending readings' : 'connected, no reading', rawFresh() ? 'good' : 'wait');
  else pill($('board'), 'not connected', 'wait');
}
function tick() {
  const v = currentValue();
  $('raw').textContent = S.mode === 'slider' ? '-' : rawFresh() ? String(Math.abs(S.raw) < 1 ? Math.round(S.raw * 1000) / 1000 : Math.round(S.raw * 100) / 100) : '-';   // a small number keeps a third decimal place
  $('val').textContent = v === null ? '-' : v.toFixed(2);
  $('bar').style.width = v === null ? '0' : (v * 100).toFixed(1) + '%';
  const msgBits = [];
  if (otherTab) msgBits.push('Another tab on this laptop already has this group. Nothing is sent from this one. Close it, or use the other tab.');
  if (!S.key) msgBits.push('Enter your group key below, or nothing is sent.');
  else if (S.keyBad) msgBits.push('The relay refused the key. Check it with your teacher.');
  else if (S.mode === 'board' && S.boardOn && !rawFresh()) msgBits.push(`No "${S.name}" reading for 3 seconds. Check the name below and the cable. Nothing is sent until it comes back.`);
  else if (S.mode === 'page' && !rawFresh()) msgBits.push(`No "${S.name}" reading for 3 seconds. Check the name below, and that your camera page is sending. Nothing is sent until it comes back.`);
  if (msgBits.length) $('msg').textContent = msgBits.join(' '); else if (/^(Another tab|Enter|The relay|No ")/.test($('msg').textContent)) $('msg').textContent = '';
  $('sent').textContent = S.lastAt ? `last sent ${((Date.now() - S.lastAt) / 1000).toFixed(1)} s ago` : 'nothing sent yet';
  render();
}
setInterval(tick, 100);

$('connect').onclick = connectBoard;
$('m-board').onclick = () => { S.mode = 'board'; render(); };
$('m-slider').onclick = () => { S.mode = 'slider'; render(); };
$('m-page').onclick = () => { S.mode = 'page'; render(); };
$('slider').oninput = e => { S.slider = +e.target.value; };
$('name').onchange = e => { S.name = e.target.value; S.raw = null; keep(); };
$('lo').value = S.lo; $('hi').value = S.hi; $('key').value = S.key;
$('lo').oninput = e => { if (e.target.value !== '') { S.lo = +e.target.value; keep(); } };
$('hi').oninput = e => { if (e.target.value !== '') { S.hi = +e.target.value; keep(); } };
$('cap0').onclick = () => { if (S.raw === null) return nope(); S.lo = S.raw; $('lo').value = S.raw; keep(); };
$('cap1').onclick = () => { if (S.raw === null) return nope(); S.hi = S.raw; $('hi').value = S.raw; keep(); };
const nope = () => { $('msg').textContent = S.mode === 'page' ? 'No reading yet. Your camera page has to send one first.' : 'No reading yet. Connect the board first.'; };
$('flip').onclick = () => { S.flip = !S.flip; keep(); render(); };
$('key').oninput = e => { S.key = e.target.value.trim(); S.keyBad = false; keep(); };
fillNames(); render(); tick();
