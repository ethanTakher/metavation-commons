// =====================================================================
// NEURAL BLOOM  —  output.js   (Stages 1-5: brain, slider, expressions, movement, transitions)
// Meta-vation Commons sandbox.  Required export: make({ THREE, anchor, hue })
// =====================================================================

export function make({ THREE, anchor, hue }) {

  // ------------------------------------------------------------------
  // TUNING KNOBS  (safe to change; reload output.js to see the result)
  // ------------------------------------------------------------------
  const BRAIN_SCALE = 4.0;   // make the whole brain bigger / smaller
  const BRAIN_Y     = 3.6;   // lift the brain off the floor (raise/lower to taste)
  const DOT_SCALE   = 14;    // dot size (raise if dots look tiny, lower if blobby)
  const LINE_GLOW   = 0.55;  // brightness of the connecting lines at full activity
  const BASE_YAW    = 0.9;   // starting angle (radians) so you see a 3/4 view
  const BASE_TILT   = 0.2;   // tilt toward the viewer so the fissure is visible
  const TEST_EXPRESSION = 'neutral'; // starting expression. Keys: 1 neutral, 2 smiling, 3 sad, 4 angry
  const SEED        = 7;     // change for a different pattern of folds

  // Everything that changes with an expression lives in this one table.
  // color  = glow colour (r, g, b, 0 to 1)       white  = how white-hot the dot centres are
  // bright = dot brightness multiplier           line   = connection brightness multiplier
  // speed  = animation speed                     jitter = vibration of dots/lines (angry)
  // wave   = ripple across the surface           breath = swell in and out
  // sway   = how far it turns side to side       cloud  = hazy drifting dim patches (sad)
  // flicker= random flicker (angry)              pulse  = how fast signals travel along pathways
  // arcGain= brightness of the long pathways     size   = dot size multiplier
  // tilt   = head tilt (positive = droops down)
  const STATES = {
    neutral: { color: [1.00, 1.00, 1.00], white: 1.00, bright: 1.00, line: 1.00, speed: 0.80, jitter: 0,
               wave: 0.010, breath: 0.012, sway: 0.50, cloud: 0, flicker: 0, pulse: 0.18, arcGain: 1.0, size: 1.00, tilt: 0 },
    smiling: { color: [0.12, 1.00, 0.35], white: 0.35, bright: 1.15, line: 1.25, speed: 1.00, jitter: 0,
               wave: 0.012, breath: 0.022, sway: 0.60, cloud: 0, flicker: 0, pulse: 0.34, arcGain: 1.6, size: 1.10, tilt: -0.05 },
    sad:     { color: [0.02, 0.06, 0.55], white: 0.12, bright: 0.60, line: 0.45, speed: 0.30, jitter: 0,
               wave: 0.006, breath: 0.008, sway: 0.25, cloud: 1.0, flicker: 0, pulse: 0.07, arcGain: 0.5, size: 1.00, tilt: 0.14 },
    angry:   { color: [1.00, 0.03, 0.02], white: 0.12, bright: 1.70, line: 1.40, speed: 2.00, jitter: 0.011,
               wave: 0.022, breath: 0.016, sway: 0.18, cloud: 0, flicker: 1.0, pulse: 0.55, arcGain: 1.4, size: 1.15, tilt: 0 },
  };

  // ------------------------------------------------------------------
  // SMALL MATH HELPERS
  // ------------------------------------------------------------------
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rand = mulberry32(SEED);
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const lerp = (a, b, t) => a + (b - a) * t;

  function hash3(x, y, z) {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177) ^ Math.imul(SEED, 97);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967295;
  }
  function noise3(x, y, z) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const u = fade(x - xi), v = fade(y - yi), w = fade(z - zi);
    const a = lerp(lerp(hash3(xi, yi, zi),     hash3(xi + 1, yi, zi),     u),
                   lerp(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), u), v);
    const b = lerp(lerp(hash3(xi, yi, zi + 1),     hash3(xi + 1, yi, zi + 1),     u),
                   lerp(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), u), v);
    return lerp(a, b, w);
  }

  // Wrinkle map: returns 0..1, where 1 = bottom of a sulcus (a groove).
  // Grooves follow the "zero line" of a warped noise field, which makes
  // meandering, brain-like folds.
  function grooveMask(x, y, z, f) {
    const wx = noise3(x * 1.6 + 11, y * 1.6, z * 1.6) - 0.5;
    const wy = noise3(x * 1.6, y * 1.6 + 23, z * 1.6) - 0.5;
    const wz = noise3(x * 1.6, y * 1.6, z * 1.6 + 37) - 0.5;
    const qx = (x + wx * 0.5) * f, qy = (y + wy * 0.5) * f, qz = (z + wz * 0.5) * f;
    const n = (noise3(qx, qy, qz) - 0.5) * 2 +
              0.45 * (noise3(qx * 2.1 + 5, qy * 2.1, qz * 2.1) - 0.5) * 2;
    return 1 - sstep(0.03, 0.22, Math.abs(n));
  }

  // ------------------------------------------------------------------
  // BRAIN GEOMETRY  (coordinates: x = left/right, y = up, z = front)
  // ------------------------------------------------------------------
  const AX = 0.66, AY = 0.60, AZ = 1.00;   // cerebrum half-sizes
  const CY = 0.10;                         // cerebrum centre height
  const GAP = 0.03;                        // half-width of the fissure between hemispheres

  // Everything is stored in flat arrays first, then packed into GPU buffers.
  const P = { x: [], y: [], z: [], nx: [], ny: [], nz: [], grp: [], side: [], fold: [], size: [], phase: [] };

  function addPoint(x, y, z, nx, ny, nz, grp, side, fold) {
    const l = Math.hypot(nx, ny, nz) || 1;
    P.x.push(x); P.y.push(y); P.z.push(z);
    P.nx.push(nx / l); P.ny.push(ny / l); P.nz.push(nz / l);
    P.grp.push(grp); P.side.push(side); P.fold.push(fold);
    P.size.push(rand() < 0.07 ? 2.4 + rand() * 1.4 : 0.8 + rand() * 0.9); // a few big "hub" neurons
    P.phase.push(rand());
  }

  function fib(i, n) {  // evenly spread directions on a sphere, slightly jittered
    const y = 1 - 2 * (i + 0.5) / n;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const th = i * 2.399963229728653;
    let dx = Math.cos(th) * r + (rand() - 0.5) * 0.03;
    let dy = y + (rand() - 0.5) * 0.03;
    let dz = Math.sin(th) * r + (rand() - 0.5) * 0.03;
    const l = Math.hypot(dx, dy, dz);
    return [dx / l, dy / l, dz / l];
  }

  function insideCerebrum(x, y, z) {
    const yy = y - CY;
    const ay = yy < 0 ? 0.50 : 0.62;
    return (x / 0.64) ** 2 + (yy / ay) ** 2 + (z / 0.96) ** 2 < 0.92;
  }

  // ---- 1) Two hemispheres (the cerebrum) ----------------------------
  const N_CER = 7600;
  for (let i = 0; i < N_CER; i++) {
    const [dx, dy, dz] = fib(i, N_CER);
    const side = dx < 0 ? 0 : 1;           // 0 = left hemisphere, 1 = right
    const sgn = dx < 0 ? -1 : 1;
    const dxs = Math.abs(dx);

    // basic rounded shape, flattened underneath
    let x = AX * dxs;
    let y = AY * (dy < 0 ? dy * 0.80 : dy);
    let z = AZ * (dz > 0 ? 0.97 : 0.90) * dz;

    // taper the front and back, make the frontal lobe a little taller
    x *= 1 - 0.14 * Math.max(0, dz) - 0.06 * Math.max(0, -dz);
    y *= (1 + 0.06 * Math.max(0, dz)) * (1 - 0.12 * Math.max(0, -dz));

    // temporal lobe: a bulge hanging low on the side
    const w = Math.max(0, -dy) * sstep(0.25, 0.8, dxs) * Math.exp(-(((z - 0.05) / 0.42) ** 2));
    y -= 0.26 * w;
    x += 0.05 * w;

    const px = sgn * (GAP + x), py = CY + y, pz = z;
    const ayE = AY * (dy < 0 ? 0.80 : 1);
    let nx = dx / AX, ny = dy / ayE, nz = dz / AZ;
    const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;

    // big named grooves
    const lat = sstep(0.55, 0.85, dxs);
    const yLine = 0.02 - 0.30 * pz;                           // Sylvian fissure (front-low to back-high)
    const zMask = sstep(-0.7, -0.35, pz) * (1 - sstep(0.5, 0.8, pz));
    const sylv = 0.11 * Math.exp(-(((py - yLine) / 0.06) ** 2)) * lat * zMask;

    const zLine = -0.05 + 0.35 * (x / 0.7);                   // central sulcus (over the top)
    const central = 0.07 * Math.exp(-(((pz - zLine) / 0.04) ** 2)) * sstep(0.1, 0.45, ny + 0.0) * sstep(0.0, 0.3, dy);

    // small wrinkles everywhere
    const g = grooveMask(px, py, pz, 3.4);                    // small wrinkles
    const g2 = grooveMask(px + 3.1, py, pz - 2.7, 1.8);       // larger, deeper folds
    const disp = -0.10 * g - 0.045 * g2 - sylv - central;

    // leave gaps in the deepest grooves so the folds read clearly
    if (g > 0.5 && rand() < 0.9) continue;
    if (g2 > 0.6 && rand() < 0.6) continue;
    if ((sylv > 0.055 || central > 0.045) && rand() < 0.9) continue;

    addPoint(px + nx * disp, py + ny * disp, pz + nz * disp, nx, ny, nz, 0, side, 1 - Math.max(g, g2 * 0.8) * 0.9);
  }

  // ---- 2) Cerebellum (small ridged lobe, back and underneath) -------
  const N_CB = 1900;
  for (let i = 0; i < N_CB; i++) {
    const [dx, dy, dz] = fib(i, N_CB);
    const x0 = 0.40 * dx, y0 = -0.30 + 0.17 * dy, z0 = -0.64 + 0.27 * dz;
    if (insideCerebrum(x0, y0, z0)) continue;
    let nx = dx / 0.4, ny = dy / 0.17, nz = dz / 0.27;
    const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
    const s = Math.sin(y0 * 46 + noise3(x0 * 3, y0 * 3, z0 * 3) * 4);   // horizontal "folia"
    const gr = sstep(0.55, 1.0, s);
    if (gr > 0.7 && rand() < 0.6) continue;
    const disp = -0.022 * gr;
    addPoint(x0 + nx * disp, y0 + ny * disp, z0 + nz * disp, nx, ny, nz, 1, 2, 1 - gr * 0.6);
  }

  // ---- 3) Brain stem -------------------------------------------------
  {
    const ax = 0, ay = -0.944, az = -0.330;            // direction the stem points
    const ux = 1, uy = 0, uz = 0;                      // sideways
    const vx = 0, vy = az, vz = -ay;                   // other sideways (axis x u)
    const S = [0, -0.15, -0.10], L = 0.46;
    const RINGS = 22;
    for (let k = 0; k <= RINGS; k++) {
      const t = k / RINGS;
      const r = (0.125 - 0.04 * t + 0.045 * Math.exp(-(((t - 0.2) / 0.1) ** 2))) * (1 - 0.8 * sstep(0.7, 1.0, t)); // pons bulge, tapers to a point
      const cx = S[0] + ax * L * t, cy = S[1] + ay * L * t, cz = S[2] + az * L * t;
      const nth = Math.max(5, Math.round(2 * Math.PI * r / 0.036));
      for (let m = 0; m < nth; m++) {
        const th = (m + rand() * 0.6) / nth * Math.PI * 2;
        const ox = Math.cos(th) * ux + Math.sin(th) * vx;
        const oy = Math.cos(th) * uy + Math.sin(th) * vy;
        const oz = Math.cos(th) * uz + Math.sin(th) * vz;
        const px = cx + ox * r, py = cy + oy * r, pz = cz + oz * r;
        if (insideCerebrum(px, py, pz)) continue;
        addPoint(px, py, pz, ox, oy, oz, 2, 3, 0.9 - 0.5 * t);
      }
    }
  }

  const N = P.x.length;

  // ---- 4) Connecting lines between neighbouring dots ------------------
  const MAXD = 0.085, MAXD2 = MAXD * MAXD, K = 3;
  const grid = new Map();
  const cellKey = (ix, iy, iz) => (ix + 64) * 16384 + (iy + 64) * 128 + (iz + 64);
  for (let i = 0; i < N; i++) {
    const key = cellKey(Math.floor(P.x[i] / MAXD), Math.floor(P.y[i] / MAXD), Math.floor(P.z[i] / MAXD));
    let list = grid.get(key);
    if (!list) { list = []; grid.set(key, list); }
    list.push(i);
  }
  const edgeSet = new Set();
  const edges = [];
  for (let i = 0; i < N; i++) {
    const cx = Math.floor(P.x[i] / MAXD), cy = Math.floor(P.y[i] / MAXD), cz = Math.floor(P.z[i] / MAXD);
    const cand = [];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      const list = grid.get(cellKey(cx + a, cy + b, cz + c));
      if (!list) continue;
      for (const j of list) {
        if (j === i) continue;
        if (P.side[i] < 2 && P.side[j] < 2 && P.side[i] !== P.side[j]) continue; // never cross the fissure
        const dx = P.x[i] - P.x[j], dy = P.y[i] - P.y[j], dz = P.z[i] - P.z[j];
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < MAXD2) cand.push([d2, j]);
      }
    }
    cand.sort((p, q) => p[0] - q[0]);
    for (let k = 0; k < K && k < cand.length; k++) {
      const j = cand[k][1];
      const lo = Math.min(i, j), hi = Math.max(i, j);
      const key = lo * N + hi;
      if (!edgeSet.has(key)) { edgeSet.add(key); edges.push(lo, hi); }
    }
  }

  // ---- 5) Long neural pathways (curved fibres through the inside) -----
  const cerIdx = [];
  for (let i = 0; i < N; i++) if (P.grp[i] === 0) cerIdx.push(i);
  const ARCS = 110, SEG = 22;
  const arcs = []; // each: { i, j, c:[x,y,z], id }
  for (let a = 0; a < ARCS; a++) {
    const i = cerIdx[(rand() * cerIdx.length) | 0];
    const cross = rand() < 0.55;
    let best = -1, bestScore = 1e9;
    for (let c = 0; c < 40; c++) {
      const j = cerIdx[(rand() * cerIdx.length) | 0];
      let score;
      if (cross) {
        if (P.side[j] === P.side[i]) continue;
        const dx = -P.x[i] - P.x[j], dy = P.y[i] - P.y[j], dz = P.z[i] - P.z[j];
        score = dx * dx + dy * dy + dz * dz;
      } else {
        if (P.side[j] !== P.side[i]) continue;
        const d = Math.hypot(P.x[i] - P.x[j], P.y[i] - P.y[j], P.z[i] - P.z[j]);
        if (d < 0.5 || d > 1.3) continue;
        score = Math.abs(d - 0.85);
      }
      if (score < bestScore) { bestScore = score; best = j; }
    }
    if (best < 0) continue;
    const j = best;
    const mx = (P.x[i] + P.x[j]) / 2, my = (P.y[i] + P.y[j]) / 2, mz = (P.z[i] + P.z[j]) / 2;
    const tx = cross ? 0 : (P.side[i] === 0 ? -0.33 : 0.33);
    const ty = 0.10;
    const tz = cross ? mz * 0.5 : 0;
    arcs.push({ i, j, c: [mx + (tx - mx) * 0.8, my + (ty - my) * 0.8, mz + (tz - mz) * 0.8], id: rand() });
  }

  // ------------------------------------------------------------------
  // PACK EVERYTHING INTO GPU BUFFERS
  // ------------------------------------------------------------------
  // dots
  const dPos = new Float32Array(N * 3), dNor = new Float32Array(N * 3);
  const dPhase = new Float32Array(N), dSize = new Float32Array(N), dFold = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    dPos[i * 3] = P.x[i]; dPos[i * 3 + 1] = P.y[i]; dPos[i * 3 + 2] = P.z[i];
    dNor[i * 3] = P.nx[i]; dNor[i * 3 + 1] = P.ny[i]; dNor[i * 3 + 2] = P.nz[i];
    dPhase[i] = P.phase[i]; dSize[i] = P.size[i]; dFold[i] = P.fold[i];
  }
  const dotGeo = new THREE.BufferGeometry();
  dotGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  dotGeo.setAttribute('aNormal', new THREE.BufferAttribute(dNor, 3));
  dotGeo.setAttribute('aPhase', new THREE.BufferAttribute(dPhase, 1));
  dotGeo.setAttribute('aSize', new THREE.BufferAttribute(dSize, 1));
  dotGeo.setAttribute('aFold', new THREE.BufferAttribute(dFold, 1));

  // lines (neighbour links + long pathways share one buffer)
  const L = { pos: [], nor: [], phase: [], arc: [], t: [], kind: [], fold: [] };
  function lineVert(x, y, z, nx, ny, nz, phase, arcId, t, kind, fold) {
    L.pos.push(x, y, z); L.nor.push(nx, ny, nz);
    L.phase.push(phase); L.arc.push(arcId); L.t.push(t); L.kind.push(kind); L.fold.push(fold);
  }
  for (let e = 0; e < edges.length; e += 2) {
    const a = edges[e], b = edges[e + 1];
    const id = (P.phase[a] * 13.7) % 1;
    lineVert(P.x[a], P.y[a], P.z[a], P.nx[a], P.ny[a], P.nz[a], P.phase[a], id, 0, 0, P.fold[a]);
    lineVert(P.x[b], P.y[b], P.z[b], P.nx[b], P.ny[b], P.nz[b], P.phase[b], id, 1, 0, P.fold[b]);
  }
  for (const A of arcs) {
    const pi = [P.x[A.i], P.y[A.i], P.z[A.i]], pj = [P.x[A.j], P.y[A.j], P.z[A.j]];
    const bez = (t) => {
      const u = 1 - t;
      return [u * u * pi[0] + 2 * u * t * A.c[0] + t * t * pj[0],
              u * u * pi[1] + 2 * u * t * A.c[1] + t * t * pj[1],
              u * u * pi[2] + 2 * u * t * A.c[2] + t * t * pj[2]];
    };
    for (let s = 0; s < SEG; s++) {
      const t0 = s / SEG, t1 = (s + 1) / SEG;
      const p0 = bez(t0), p1 = bez(t1);
      lineVert(p0[0], p0[1], p0[2], 0, 0, 0, lerp(P.phase[A.i], P.phase[A.j], t0), A.id, t0, 1, 1);
      lineVert(p1[0], p1[1], p1[2], 0, 0, 0, lerp(P.phase[A.i], P.phase[A.j], t1), A.id, t1, 1, 1);
    }
  }
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(L.pos), 3));
  lineGeo.setAttribute('aNormal', new THREE.BufferAttribute(new Float32Array(L.nor), 3));
  lineGeo.setAttribute('aPhase', new THREE.BufferAttribute(new Float32Array(L.phase), 1));
  lineGeo.setAttribute('aArc', new THREE.BufferAttribute(new Float32Array(L.arc), 1));
  lineGeo.setAttribute('aT', new THREE.BufferAttribute(new Float32Array(L.t), 1));
  lineGeo.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(L.kind), 1));
  lineGeo.setAttribute('aFold', new THREE.BufferAttribute(new Float32Array(L.fold), 1));

  // ------------------------------------------------------------------
  // SHADERS  (dots and lines share the same movement code so they stay attached)
  // ------------------------------------------------------------------
  const COMMON = `
    uniform float uClock;
    uniform float uMove;
    uniform float uJitter;
    uniform float uBreath;
    uniform float uWave;
    uniform float uCloud;
    uniform float uFlicker;
    vec3 animate(vec3 p, float ph) {
      vec3 dir = normalize(p + vec3(0.0001));
      float wave = sin(uClock * 1.6 + p.y * 5.0 + p.z * 3.0 + ph * 6.2831);
      p += dir * wave * uWave * uMove;
      p *= 1.0 + uBreath * sin(uClock * 0.9);
      p += uJitter * uMove * vec3(sin(ph * 17.0 + uClock * 37.0),
                                  sin(ph * 29.0 + uClock * 41.0 + 1.3),
                                  sin(ph * 13.0 + uClock * 33.0 + 2.1));
      return p;
    }
    float cloudAmt(vec3 p) {
      return 0.5 + 0.5 * sin(uClock * 0.6 + p.x * 3.0 + p.y * 2.0 + p.z * 4.0);
    }
  `;

  const dotVert = COMMON + `
    attribute float aPhase;
    attribute float aSize;
    attribute float aFold;
    attribute vec3 aNormal;
    uniform float uPx;
    uniform float uDot;
    uniform float uSizeMul;
    uniform float uBright;
    varying float vAlpha;
    void main() {
      vec3 p = animate(position, aPhase);
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      float dist = max(0.3, -mv.z);
      float cloud = cloudAmt(position);
      gl_PointSize = max(1.0, aSize * uSizeMul * (1.0 + 0.6 * uCloud * cloud) * uDot * uPx / dist);
      vec3 nv = normalize(mat3(modelViewMatrix) * aNormal);
      float facing = dot(nv, normalize(-mv.xyz));
      float depthCue = 0.30 + 0.70 * smoothstep(-0.5, 0.6, facing);
      float tw = 0.75 + 0.25 * sin(uClock * (1.2 + fract(aPhase * 7.0) * 1.6) + aPhase * 6.2831);
      float flick = 1.0 - uFlicker * 0.55 * (0.5 + 0.5 * sin(uClock * 19.0 + aPhase * 53.0));
      vAlpha = uBright * depthCue * tw * flick * (1.0 - 0.55 * uCloud * cloud) * (0.30 + 0.70 * aFold);
    }
  `;
  const dotFrag = `
    uniform vec3 uColor;
    uniform float uWhite;
    varying float vAlpha;
    void main() {
      float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
      if (d > 1.0) discard;
      float core = pow(1.0 - d, 2.0);
      vec3 col = mix(uColor, vec3(1.0), core * 0.55 * uWhite);
      float a = (core * 0.9 + 0.25 * (1.0 - d)) * vAlpha;
      gl_FragColor = vec4(col, a);
    }
  `;

  const lineVert_ = COMMON + `
    attribute float aPhase;
    attribute float aArc;
    attribute float aT;
    attribute float aKind;
    attribute float aFold;
    attribute vec3 aNormal;
    uniform float uLineBright;
    uniform float uPulse;
    uniform float uArcGain;
    varying float vAlpha;
    void main() {
      vec3 p = animate(position, aPhase);
      // extra buzzing of the connections themselves (strong when angry)
      p += uJitter * uMove * 0.8 * vec3(sin(aArc * 91.0 + uClock * 53.0 + aT * 4.0),
                                        sin(aArc * 57.0 + uClock * 47.0 + aT * 5.0 + 1.0),
                                        sin(aArc * 73.0 + uClock * 59.0 + aT * 3.0 + 2.0));
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      vec3 nv = normalize(mat3(modelViewMatrix) * aNormal);
      float facing = dot(nv, normalize(-mv.xyz));
      float depthCue = 0.30 + 0.70 * smoothstep(-0.5, 0.6, facing);
      float shimmer = 0.8 + 0.2 * sin(uClock * 1.3 + aPhase * 6.2831);
      float flick = 1.0 - uFlicker * 0.4 * (0.5 + 0.5 * sin(uClock * 17.0 + aPhase * 41.0));
      float cloud = 1.0 - 0.55 * uCloud * cloudAmt(position);
      float meshA = uLineBright * depthCue * (0.40 + 0.60 * aFold) * shimmer * flick * cloud;
      // a bright pulse travelling along each long pathway
      float head = fract(uPulse + aArc);
      float pulse = exp(-pow(aT - head, 2.0) * 220.0);
      float arcA = uLineBright * 0.5 * uArcGain * (0.35 + 2.2 * pulse * (0.3 + 0.7 * uMove)) * cloud;
      vAlpha = mix(meshA, arcA, step(0.5, aKind));
    }
  `;
  const lineFrag = `
    uniform vec3 uColor;
    uniform float uWhite;
    varying float vAlpha;
    void main() {
      gl_FragColor = vec4(mix(uColor, vec3(1.0), 0.15 * uWhite), vAlpha);
    }
  `;

  const dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);
  const colorU = { value: new THREE.Vector3(1, 1, 1) };
  const shared = {
    uClock:   { value: 0 },
    uMove:    { value: 0 },
    uJitter:  { value: 0 },
    uBreath:  { value: 0 },
    uWave:    { value: 0.01 },
    uCloud:   { value: 0 },
    uFlicker: { value: 0 },
    uWhite:   { value: 1 },
    uPulse:   { value: 0 },
    uArcGain: { value: 1 },
    uColor:   colorU,
  };
  const dotMat = new THREE.ShaderMaterial({
    uniforms: { ...shared,
      uPx: { value: dpr }, uDot: { value: DOT_SCALE },
      uSizeMul: { value: 1 }, uBright: { value: 0 } },
    vertexShader: dotVert, fragmentShader: dotFrag,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const lineMat = new THREE.ShaderMaterial({
    uniforms: { ...shared, uLineBright: { value: 0 } },
    vertexShader: lineVert_, fragmentShader: lineFrag,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });

  const lines = new THREE.LineSegments(lineGeo, lineMat);
  const dots = new THREE.Points(dotGeo, dotMat);
  lines.frustumCulled = false; dots.frustumCulled = false;
  lines.renderOrder = 1; dots.renderOrder = 2;

  const brain = new THREE.Group();
  brain.add(lines);
  brain.add(dots);
  brain.scale.set(BRAIN_SCALE, BRAIN_SCALE, BRAIN_SCALE);
  brain.position.y = BRAIN_Y;
  brain.rotation.y = BASE_YAW;
  brain.rotation.x = BASE_TILT;
  anchor.add(brain);

  console.log('[Neural Bloom] dots:', N, ' links:', edges.length / 2, ' pathways:', arcs.length);

  // ------------------------------------------------------------------
  // EXPRESSIONS  (Stages 3-5): pick one, everything eases toward it
  // ------------------------------------------------------------------
  const NUM_KEYS = ['white', 'bright', 'line', 'speed', 'jitter', 'wave', 'breath',
                    'sway', 'cloud', 'flicker', 'pulse', 'arcGain', 'size', 'tilt'];
  const ALIASES = { smile: 'smiling', happy: 'smiling', mad: 'angry', neutral: 'neutral' };

  let expression = STATES[TEST_EXPRESSION] ? TEST_EXPRESSION : 'neutral';
  const cur = { color: STATES[expression].color.slice() };   // the values currently shown
  for (const k of NUM_KEYS) cur[k] = STATES[expression][k];

  function setExpression(name) {
    const raw = String(name).toLowerCase();
    const key = ALIASES[raw] || raw;
    if (!STATES[key] || key === expression) return;
    expression = key;
    console.log('[Neural Bloom] expression ->', key);
  }

  // Preview keys: 1 neutral, 2 smiling, 3 sad, 4 angry
  const KEYMAP = { '1': 'neutral', '2': 'smiling', '3': 'sad', '4': 'angry' };
  function onKey(e) {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = e.target && e.target.tagName;
    if (tag === 'TEXTAREA' || (tag === 'INPUT' && e.target.type !== 'range')) return;
    if (KEYMAP[e.key]) setExpression(KEYMAP[e.key]);
  }
  if (typeof window !== 'undefined') window.addEventListener('keydown', onKey);

  // ------------------------------------------------------------------
  // PER-FRAME STATE
  // ------------------------------------------------------------------
  let activity = 0;        // smoothed slider value
  let clock = 0;           // our own animation clock (slows to a stop when asleep)
  let pulseClock = 0;      // drives the signals travelling along the pathways

  return {
    update(value, dt, time) {
      dt = Math.min(Math.max(Number(dt) || 0.016, 0.001), 0.1);
      const v = clamp01(Number(value) || 0);

      // ease toward the slider so changes feel smooth, not jumpy
      activity += (v - activity) * (1 - Math.exp(-dt * 5));

      // STAGE 5: ease every expression setting toward the chosen expression
      const S = STATES[expression];
      const k = 1 - Math.exp(-dt * 2.0);
      for (const key of NUM_KEYS) cur[key] += (S[key] - cur[key]) * k;
      for (let c = 0; c < 3; c++) cur.color[c] += (S.color[c] - cur.color[c]) * k;
      colorU.value.set(cur.color[0], cur.color[1], cur.color[2]);

      // STAGE 2: slider -> visibility, brightness, movement
      const move = sstep(0.15, 1.0, activity);                  // 0 asleep, small at 0.5, full at 1
      const dotBright = (0.03 + 0.97 * Math.pow(activity, 1.15)) * cur.bright;
      const lineBright = (0.015 + Math.pow(activity, 1.1)) * LINE_GLOW * cur.line;
      clock += dt * (0.05 + 1.35 * move) * cur.speed;
      pulseClock += dt * cur.pulse * (0.2 + 0.8 * move);

      shared.uClock.value = clock;
      shared.uMove.value = move;
      shared.uBreath.value = cur.breath * move;
      shared.uJitter.value = cur.jitter;                         // shader scales this by `move`
      shared.uWave.value = cur.wave;
      shared.uCloud.value = cur.cloud;
      shared.uFlicker.value = cur.flicker;
      shared.uWhite.value = cur.white;
      shared.uPulse.value = pulseClock;
      shared.uArcGain.value = cur.arcGain;
      dotMat.uniforms.uBright.value = dotBright;
      dotMat.uniforms.uSizeMul.value = (0.6 + 0.4 * activity) * cur.size;
      lineMat.uniforms.uLineBright.value = lineBright;

      // gentle sway so you can see the 3D shape (still when asleep)
      brain.rotation.y = BASE_YAW + Math.sin(clock * 0.35) * cur.sway;
      brain.rotation.x = BASE_TILT + cur.tilt;
      brain.rotation.z = Math.sin(clock * 13) * cur.jitter * move * 1.2;   // angry shiver
      brain.position.y = BRAIN_Y + Math.sin(clock * 0.8) * 0.02 * move;
    },

    setExpression,                                  // Stage 6 will call this from the sensor

    dispose() {
      if (typeof window !== 'undefined') window.removeEventListener('keydown', onKey);
      anchor.remove(brain);
      dotGeo.dispose(); lineGeo.dispose(); dotMat.dispose(); lineMat.dispose();
    },
  };
}