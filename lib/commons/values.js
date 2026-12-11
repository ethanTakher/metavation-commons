// The value source. One object, three sources, chosen by the URL:
//   ?source=sim                 (default) every group gets its own slow, wandering signal
//   ?source=relay&url=wss://... live numbers from the relay; a group silent for 5 s falls asleep
//   ?source=host                reserved (stub: behaves like sim for now)
// values.get(g) -> 0..1 smoothed.  values.age(g) -> ms since the last real update (Infinity if never).

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x, seed) => {             // smooth 1-D noise, never repeats in a show's length
  const i = Math.floor(x), f = x - i, u = f * f * f * (f * (f * 6 - 15) + 10);
  return hash(i + seed * 57.13) * (1 - u) + hash(i + 1 + seed * 57.13) * u;
};
const ramp = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// Someone walks up to a piece, stays a while, moves about in front of it, and leaves.
export function simSignal(g, t) {
  const tempo = 0.7 + 0.6 * hash(g * 3.1);
  // most of the time nobody is there; an arrival is quick, so it reads as an event
  const here = ramp(0.565, 0.625, 0.7 * noise(t * 0.045 * tempo, g) + 0.3 * noise(t * 0.11 * tempo, g + 20));
  const move = noise(t * 0.31 * tempo, g + 40);
  const tremor = noise(t * 1.7, g + 60) - 0.5;
  return clamp(0.04 + here * (0.22 + 0.74 * move) + 0.05 * tremor * (0.3 + here));
}

export function makeValues(ids, params) {
  const source = params.get('source') || 'sim';
  const t0 = parseFloat(params.get('t0') || '0') || 0;
  const smooth = {}, real = {}, last = {}, pins = {}, drives = {};
  // ?pin=3:1,5:0.4 or ?pin=all:0 holds values still (for looking, and for the check). values.pin(g, v) does it live.
  for (const part of (params.get('pin') || '').split(',')) {
    const [k, v] = part.split(':'); if (v === undefined || isNaN(+v)) continue;
    if (k === 'all') ids.forEach(g => { pins[g] = clamp(+v); }); else pins[+k] = clamp(+v);
  }
  ids.forEach(g => { smooth[g] = 0; });
  let status = source === 'relay' ? 'relay: connecting' : source === 'host' ? 'host (stub): simulated' : 'simulated';

  if (source === 'relay' && params.get('url')) {
    const connect = () => {
      let ws, heard = performance.now(), dead = false;
      try { ws = new WebSocket(params.get('url')); } catch (e) { status = 'relay: bad url'; return; }
      const again = () => { if (dead) return; dead = true; clearInterval(watch); status = 'relay: reconnecting'; setTimeout(connect, 1500); };
      const watch = setInterval(() => {
        if (ws.readyState === 1 && performance.now() - heard > 6000) { ws.onclose = null; try { ws.close(); } catch (e) {} again(); }
      }, 2000);
      ws.onopen = () => { status = 'live'; heard = performance.now(); };
      ws.onmessage = e => {
        heard = performance.now();
        try {
          const m = JSON.parse(e.data), now = performance.now();
          for (const k in (m.values || {})) {
            real[+k] = clamp(+m.values[k] || 0);
            last[+k] = now - ((m.age && +m.age[k]) || 0);
          }
        } catch (err) { /* a bad packet is skipped */ }
      };
      ws.onerror = () => { try { ws.close(); } catch (e) {} };
      ws.onclose = again;
    };
    connect();
  } else if (source === 'relay') status = 'relay: no url, simulated';

  const age = g => (last[g] === undefined ? Infinity : performance.now() - last[g]);
  return {
    source,
    get status() { return status; },
    get: g => smooth[g] ?? 0,
    age,
    pin(g, v) { if (v === null || v === undefined) delete pins[g]; else pins[g] = clamp(+v); },
    drive(g, v) { drives[g] = clamp(+v); smooth[g] = drives[g]; },
    release(g) { delete drives[g]; },
    tick(dt, time) {
      const k = 1 - Math.exp(-dt / 0.18);
      for (const g of ids) {
        const sim = simSignal(g, time + t0);
        const target = drives[g] !== undefined ? drives[g] : pins[g] !== undefined ? pins[g] : source === 'relay' ? (age(g) < 5000 ? real[g] : 0.35 * sim) : sim;
        smooth[g] += (target - smooth[g]) * k;
      }
    }
  };
}
