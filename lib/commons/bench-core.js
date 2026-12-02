// The bench page's plain functions: read a serial line, map a reading to 0..1, decide when to publish, talk to the relay.
// No page code in here, so tools/check_live.py can test the first three with sample lines.

export const RELAY_URLS = [
  'wss://relay.aaand.space/room/ic',
  'wss://metavation-relay.metavation-relay.workers.dev/room/ic',
];

// "cm 23.6" -> { name: 'cm', value: 23.6 }.  Anything else -> null.
// A colon or equals sign between the two is allowed ("cm: 23.6"). One name and one number per line, nothing else on it.
const LINE = /^\s*([A-Za-z_][A-Za-z0-9_]{0,31})\s*[:=]?\s+(-?(?:\d+\.?\d*|\.\d+))\s*$|^\s*([A-Za-z_][A-Za-z0-9_]{0,31})\s*[:=]\s*(-?(?:\d+\.?\d*|\.\d+))\s*$/;
export function parseLine(line) {
  const m = LINE.exec(String(line));
  if (!m) return null;
  const name = m[1] || m[3], value = parseFloat(m[2] !== undefined ? m[2] : m[4]);
  return Number.isFinite(value) ? { name, value } : null;
}

// raw reading -> 0..1. lo is the reading that means 0, hi the reading that means 1 (hi may be smaller than lo).
// flip turns the answer upside down (1 - x). Always clamped. Equal ends, or a reading that is not a number, give 0.
export function mapRange(raw, lo, hi, flip = false) {
  raw = +raw; lo = +lo; hi = +hi;
  if (!Number.isFinite(raw) || !Number.isFinite(lo) || !Number.isFinite(hi) || lo === hi) return flip ? 1 : 0;
  const t = Math.min(1, Math.max(0, (raw - lo) / (hi - lo)));
  return flip ? 1 - t : t;
}

// Send a value now? At most one send every 66 ms (15 a second). A value that moved goes at once (after that gap);
// one that has not moved is sent again after 900 ms, because the world treats a reading older than 5 s as offline.
export const MIN_GAP_MS = 66, REPEAT_MS = 900, MOVED = 0.002;
export function shouldSend({ now, lastAt, lastV, v }) {
  if (lastAt === null || lastAt === undefined) return true;
  const gap = now - lastAt;
  if (gap < MIN_GAP_MS) return false;
  return Math.abs(v - lastV) >= MOVED || gap >= REPEAT_MS;
}

// One WebSocket to the relay, with a second door. Reconnects by itself, forever.
// onStatus(state, detail): state is 'connecting' | 'open' | 'closed' | 'refused'. detail is the address, or the relay's error word.
// onMessage(object): every packet from the relay.
// send(object): sends if open, returns true when it did.
export function openRelay(urls, { onStatus = () => {}, onMessage = () => {}, role = 'bench', openTimeoutMs = 4000, WS = WebSocket } = {}) {
  let ws = null, which = 0, closed = false, wait = 500, heard = 0, opened = false, timer = null;
  const say = (s, d) => { try { onStatus(s, d); } catch (e) {} };
  function connect() {
    if (closed) return;
    const url = urls[which % urls.length];
    opened = false; say('connecting', url);
    try { ws = new WS(url + (url.includes('?') ? '&' : '?') + 'role=' + role); } catch (e) { return later(); }
    const mine = ws;
    const giveUp = setTimeout(() => { if (mine === ws && !opened) { try { mine.close(); } catch (e) {} } }, openTimeoutMs);
    mine.onopen = () => { opened = true; wait = 500; heard = Date.now(); say('open', url); };
    mine.onmessage = e => {
      heard = Date.now();
      let m; try { m = JSON.parse(e.data); } catch (err) { return; }
      if (m && m.error) say('refused', m.error);
      try { onMessage(m); } catch (err) {}
    };
    mine.onerror = () => {};
    mine.onclose = () => {
      clearTimeout(giveUp);
      if (mine !== ws) return;
      if (!opened) which++;            // never got in: try the other door next
      say('closed', url); later();
    };
  }
  function later() { if (closed) return; clearTimeout(timer); timer = setTimeout(connect, wait); wait = Math.min(wait * 2, 4000); }
  // the relay speaks at least every 2 s; 6 s of silence on an open socket means it is dead
  const watch = setInterval(() => { if (ws && ws.readyState === 1 && Date.now() - heard > 6000) { try { ws.close(); } catch (e) {} } }, 2000);
  connect();
  return {
    send(obj) { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(obj)); return true; } return false; },
    close() { closed = true; clearInterval(watch); clearTimeout(timer); try { ws && ws.close(); } catch (e) {} },
  };
}
