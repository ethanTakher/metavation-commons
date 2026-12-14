// The dark model. The building is drawn from world/plan.json in feet (1 world unit = 1 foot),
// plan x on world X, plan y on world -Z, height on Y.
//
// There are no three.js lights and no shadow maps on the building. Each group's place is a
// light whose shadow is baked ONCE, in plan, into one channel of three small textures:
// solid walls block it, glass lets some through, doors are gaps. The shader then adds eleven
// cheap lights per pixel and multiplies each by its baked shadow. That is what lets colour
// fall through a doorway and stop at a wall on a school laptop.
import * as THREE from 'three';

export const WALL_H = 12;
export const NL = 11;
const GLASS_T = 0.6;   // how much light one pane of glass passes
const PX = 3;          // shadow texture pixels per foot

const segDist = (ax, az, bx, bz, px, pz) => {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  let t = l2 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
};

function Geo() {
  const p = [], n = [], a = [];
  return {
    quad(v0, v1, v2, v3, N, alb = [0, 0, 0]) {
      for (const v of [v0, v1, v2, v0, v2, v3]) { p.push(v[0], v[1], v[2]); n.push(N[0], N[1], N[2]); a.push(alb[0], alb[1], alb[2]); }
    },
    tri(v0, v1, v2, N, alb) {
      for (const v of [v0, v1, v2]) { p.push(v[0], v[1], v[2]); n.push(N[0], N[1], N[2]); a.push(alb[0], alb[1], alb[2]); }
    },
    // a wall: a box along a-b, thickness t, from y0 to y1, no bottom
    prism(ax, az, bx, bz, t, y0, y1, alb) {
      const len = Math.hypot(bx - ax, bz - az) || 1e-6, ux = (bx - ax) / len, uz = (bz - az) / len;
      const nx = -uz, nz = ux, h = t / 2;
      const Ap = [ax + nx * h, az + nz * h], Am = [ax - nx * h, az - nz * h];
      const Bp = [bx + nx * h, bz + nz * h], Bm = [bx - nx * h, bz - nz * h];
      const P = (q, y) => [q[0], y, q[1]];
      this.quad(P(Ap, y0), P(Bp, y0), P(Bp, y1), P(Ap, y1), [nx, 0, nz], alb);
      this.quad(P(Bm, y0), P(Am, y0), P(Am, y1), P(Bm, y1), [-nx, 0, -nz], alb);
      this.quad(P(Am, y0), P(Ap, y0), P(Ap, y1), P(Am, y1), [-ux, 0, -uz], alb);
      this.quad(P(Bp, y0), P(Bm, y0), P(Bm, y1), P(Bp, y1), [ux, 0, uz], alb);
      this.quad(P(Ap, y1), P(Bp, y1), P(Bm, y1), P(Am, y1), [0, 1, 0], alb);
    },
    build() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
      g.setAttribute('aAlb', new THREE.Float32BufferAttribute(a, 3));
      return g;
    }
  };
}

const VERT = /* glsl */`
attribute vec3 aAlb;
varying vec3 vP; varying vec3 vN; varying vec3 vA;
void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; vN = normal; vA = aAlb;
  gl_Position = projectionMatrix * viewMatrix * w; }`;

const FRAG = /* glsl */`
precision highp float;
uniform vec3 uLPos[${NL}]; uniform vec3 uLCol[${NL}]; uniform vec3 uLBase[${NL}]; uniform vec2 uRing[${NL}];
uniform sampler2D uM0; uniform sampler2D uM1; uniform sampler2D uM2;
uniform vec4 uRect; uniform float uTop;
uniform sampler2D uRefl; uniform vec2 uRes; uniform float uReflK;
varying vec3 vP; varying vec3 vN; varying vec3 vA;
void main(){
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vP);
  // read the baked shadows a step in front of the surface, so a wall's lit face is lit
  vec2 uv = (vP.xz + N.xz * 1.3 - uRect.xy) * uRect.zw;
  vec4 a = texture2D(uM0, uv), b = texture2D(uM1, uv), c = texture2D(uM2, uv);
#ifdef GLASS
  vec2 uv2 = (vP.xz - N.xz * 1.3 - uRect.xy) * uRect.zw;
  a = max(a, texture2D(uM0, uv2)); b = max(b, texture2D(uM1, uv2)); c = max(c, texture2D(uM2, uv2));
#endif
  float m[12];
  m[0]=a.r; m[1]=a.g; m[2]=a.b; m[3]=a.a; m[4]=b.r; m[5]=b.g; m[6]=b.b; m[7]=b.a; m[8]=c.r; m[9]=c.g; m[10]=c.b; m[11]=c.a;
  vec3 sum = vec3(0.0), glow = vec3(0.0), spec = vec3(0.0), ring = vec3(0.0);
  for (int i = 0; i < ${NL}; i++) {
    vec3 L = uLPos[i] - vP; float d2 = dot(L, L); float d = sqrt(d2); vec3 Ld = L / d;
    float att = 1.0 / (1.0 + d / 20.0 + d2 / 40.0); att *= 1.0 - smoothstep(60.0, 110.0, d);   // a bulb: bright close, gone quickly
    float k = m[i] * att;
    float ndl = dot(N, Ld);
    // lights are not simply added: each surface answers mostly to its strongest light (a cube-root of summed cubes),
    // so eleven lights make eleven pools, not one wash
    vec3 e = uLCol[i] * k * max((ndl + WRAP) / (1.0 + WRAP), 0.0); sum += e * e * e;
    vec3 g = uLCol[i] * k * (0.35 + 0.65 * abs(ndl)); glow += g * g * g;
#ifdef FLOOR
    spec += uLCol[i] * k * pow(max(dot(N, normalize(Ld + V)), 0.0), 90.0);
    // the arrival ring: one thin band of this place's light, walking outward, stopped by the same baked walls
    float rr = (length(L.xz) - uRing[i].x) / 1.25;
    ring += uLBase[i] * (uRing[i].y * m[i] * exp(-rr * rr));
#endif
  }
  sum = pow(sum, vec3(1.0 / 3.0)); glow = pow(glow, vec3(1.0 / 3.0));
  float top = step(0.5, N.y);
  vec3 col;
#ifdef FLOOR
  float grid = 0.0;
  if (vA.z > 0.5) {
    vec2 g = abs(fract(vP.xz / 10.0 - 0.5) - 0.5) * 10.0; vec2 fw = fwidth(vP.xz);
    grid = (1.0 - smoothstep(0.0, 1.3, min(g.x / fw.x, g.y / fw.y))) * 0.014;
  }
  float ao = mix(0.42, 1.0, texture2D(uM2, (vP.xz - uRect.xy) * uRect.zw).a);
  col = (vec3(vA.y + grid) + vA.x * (sum + ring * top) + vA.x * spec * 0.7) * ao;
  if (top > 0.5 && uReflK > 0.0) {
    // a polished floor: the room was drawn once more, upside down, and shows faintly here
    vec2 q = gl_FragCoord.xy / uRes; vec2 o = 2.5 / uRes;
    vec3 r = texture2D(uRefl, q).rgb * 0.36 + (texture2D(uRefl, q + vec2(o.x, 0.0)).rgb + texture2D(uRefl, q - vec2(o.x, 0.0)).rgb
      + texture2D(uRefl, q + vec2(0.0, o.y)).rgb + texture2D(uRefl, q - vec2(0.0, o.y)).rgb) * 0.16;
    float fr = mix(0.07, 0.6, pow(1.0 - max(V.y, 0.0), 3.0));
    col += r * fr * uReflK * vA.x * 1.7 * ao;
  }
#endif
#ifdef WALL
  vec3 side = vec3(mix(0.004, 0.034, clamp(vP.y / 12.0, 0.0, 1.0))) * (0.75 + 0.25 * N.x) + 0.8 * sum * mix(0.62, 1.0, smoothstep(0.0, 3.5, vP.y));
#ifdef SCAN
  vec3 cut = vec3(uTop) * 0.4 + 0.22 * glow;      // a scanned machine's top stays dark at any height; only real wall tops read as cut
#else
  vec3 cut = vec3(uTop) * (vP.y > 6.0 ? 1.0 : 0.4) + 0.22 * glow;
#endif
  col = mix(side, cut, top);
#endif
#ifdef GLASS
  float fres = pow(1.0 - abs(dot(N, V)), 3.0);
  vec3 face = vec3(0.006 + 0.05 * fres) + glow * 0.26;
  vec3 edge = vec3(0.07) + glow * 1.5;      // acrylic lights up along its cut edge
  col = mix(face, edge, top);
#endif
#ifdef SCREEN
  // Glass drawn straight to the screen (see main.js). At the foot of this tone curve a display value is 2.5 times the
  // light behind it (the curve is 6.25 x squared there, and the display takes about its square root), so the glass goes
  // out as 2.5 times its light and the screen blend takes it down as the ground gets brighter, as the curve does.
  gl_FragColor = vec4(min(col * 2.5, vec3(1.0)), 1.0);
#else
  gl_FragColor = vec4(col, 1.0);
  // no-ops inside the post chain; they do the tone mapping and sRGB when the world is drawn straight to a screen or a headset
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
#endif
}`;

function bakeShadows(segs, lightXZ, rect) {
  const cw = Math.ceil(rect.w * PX), ch = Math.ceil(rect.h * PX);
  const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const data = [0, 1, 2].map(() => new Uint8Array(cw * ch * 4).fill(255));
  const X = x => (x - rect.x) * PX, Z = z => (z - rect.z) * PX;
  const tmp = new Float32Array(cw * ch), tmp2 = new Float32Array(cw * ch);
  lightXZ.forEach((l, i) => {
    if (i >= NL) return;
    ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cw, ch);
    ctx.globalCompositeOperation = 'multiply';
    const g = Math.round(255 * GLASS_T);
    for (const s of segs) {
      const k = 600;
      ctx.fillStyle = s.glass ? `rgb(${g},${g},${g})` : '#000';
      ctx.beginPath();
      ctx.moveTo(X(s.ax), Z(s.az)); ctx.lineTo(X(s.bx), Z(s.bz));
      ctx.lineTo(X(s.bx + (s.bx - l.x) * k), Z(s.bz + (s.bz - l.z) * k));
      ctx.lineTo(X(s.ax + (s.ax - l.x) * k), Z(s.az + (s.az - l.z) * k));
      ctx.closePath(); ctx.fill();
    }
    store(i, 2);
  });
  // the twelfth channel: where a wall meets the floor it is a little darker, as in any real room
  ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cw, ch);
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  for (const s of segs) {
    if (s.glass) continue;
    ctx.lineWidth = ((s.t || 1) + 3.4) * PX;
    ctx.beginPath(); ctx.moveTo(X(s.ax), Z(s.az)); ctx.lineTo(X(s.bx), Z(s.bz)); ctx.stroke();
  }
  store(11, 5);
  function store(i, passes) {
    const px = ctx.getImageData(0, 0, cw, ch).data;
    for (let j = 0; j < cw * ch; j++) tmp[j] = px[j * 4];
    // small box blurs: a soft edge to every shadow
    for (let pass = 0; pass < passes; pass++) {
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
        const j = y * cw + x; tmp2[j] = (tmp[j - (x > 0)] + tmp[j] + tmp[j + (x < cw - 1)]) / 3;
      }
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
        const j = y * cw + x; tmp[j] = (tmp2[j - (y > 0 ? cw : 0)] + tmp2[j] + tmp2[j + (y < ch - 1 ? cw : 0)]) / 3;
      }
    }
    const d = data[i >> 2], c = i & 3;
    for (let j = 0; j < cw * ch; j++) d[j * 4 + c] = tmp[j];
  }
  return data.map(d => {
    const t = new THREE.DataTexture(d, cw, ch, THREE.RGBAFormat);
    t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
  });
}

export function buildBuilding(plan, lightXZ) {
  const walls = plan.walls.map(w => ({
    ax: w.x1, az: -w.y1, bx: w.x2, bz: -w.y2, t: w.thickness || 0.4, glass: !!w.glazed
  }));
  // close the corners: where a wall end meets another wall, run it on by half that wall's thickness
  const ext = walls.map(w => {
    const len = Math.hypot(w.bx - w.ax, w.bz - w.az) || 1e-6, ux = (w.bx - w.ax) / len, uz = (w.bz - w.az) / len;
    const reach = (px, pz) => {
      let e = 0;
      for (const o of walls) if (o !== w && segDist(o.ax, o.az, o.bx, o.bz, px, pz) < 0.8) e = Math.max(e, Math.min(o.t, 2) / 2);
      return e;
    };
    const ea = reach(w.ax, w.az), eb = reach(w.bx, w.bz);
    return { ...w, ax: w.ax - ux * ea, az: w.az - uz * ea, bx: w.bx + ux * eb, bz: w.bz + uz * eb };
  });

  const wallGeo = Geo(), glassGeo = Geo(), floorGeo = Geo();
  const segs = [];
  for (const w of ext) {
    if (w.glass) {
      wallGeo.prism(w.ax, w.az, w.bx, w.bz, w.t, 0, 0.5);                      // kerb
      glassGeo.prism(w.ax, w.az, w.bx, w.bz, Math.min(w.t, 0.3), 0.5, WALL_H); // pane
    } else wallGeo.prism(w.ax, w.az, w.bx, w.bz, w.t, 0, WALL_H);
    segs.push(w);
  }
  for (const c of plan.columns || []) {
    const h = c.size / 2, x = c.x, z = -c.y;
    wallGeo.prism(x - h, z, x + h, z, c.size, 0, WALL_H);
    segs.push({ ax: x - h, az: z - h, bx: x + h, bz: z + h }, { ax: x - h, az: z + h, bx: x + h, bz: z - h });
  }

  // floors: the plinth (outdoors), the open floor, then each room a shade apart
  const b = plan.bounds, M = 7, mr = plan.mainRect, UP = [0, 1, 0];
  const x0 = b.minX - M, x1 = b.maxX + M, z0 = -b.maxY - M, z1 = -b.minY + M;
  const PL = [0.14, 0.004, 0], PS = [0.30, 0.013, 0], OPEN = [0.50, 0.009, 1], ROOM = [0.66, 0.019, 0];
  floorGeo.quad([x0, -0.06, z1], [x1, -0.06, z1], [x1, -0.06, z0], [x0, -0.06, z0], UP, PL);
  const D = -6;
  floorGeo.quad([x0, D, z1], [x1, D, z1], [x1, -0.06, z1], [x0, -0.06, z1], [0, 0, 1], PS);
  floorGeo.quad([x1, D, z0], [x0, D, z0], [x0, -0.06, z0], [x1, -0.06, z0], [0, 0, -1], PS);
  floorGeo.quad([x0, D, z0], [x0, D, z1], [x0, -0.06, z1], [x0, -0.06, z0], [-1, 0, 0], PS);
  floorGeo.quad([x1, D, z1], [x1, D, z0], [x1, -0.06, z0], [x1, -0.06, z1], [1, 0, 0], PS);
  floorGeo.quad([mr.minX, 0, -mr.minY], [mr.maxX, 0, -mr.minY], [mr.maxX, 0, -mr.maxY], [mr.minX, 0, -mr.maxY], UP, OPEN);
  for (const r of plan.rooms || []) {
    const pts = (r.polygon || r).map(q => new THREE.Vector2(q[0], -q[1]));
    for (const t of THREE.ShapeUtils.triangulateShape(pts, [])) {
      floorGeo.tri(...t.map(i => [pts[i].x, 0.05, pts[i].y]), UP, ROOM);
    }
  }

  const rect = { x: x0, z: z0, w: x1 - x0, h: z1 - z0 };
  const tex = bakeShadows(segs, lightXZ, rect);
  const uniforms = {
    uLPos: { value: Array.from({ length: NL }, () => new THREE.Vector3(0, -999, 0)) },
    uLCol: { value: Array.from({ length: NL }, () => new THREE.Vector3()) },
    uLBase: { value: Array.from({ length: NL }, () => new THREE.Vector3()) },
    uRing: { value: Array.from({ length: NL }, () => new THREE.Vector2(-1, 0)) },
    uM0: { value: tex[0] }, uM1: { value: tex[1] }, uM2: { value: tex[2] },
    uRect: { value: new THREE.Vector4(rect.x, rect.z, 1 / rect.w, 1 / rect.h) },
    uTop: { value: 0.15 },
    uRefl: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uReflK: { value: 0 }
  };
  const mat = (defs, extra = {}) => new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG, defines: defs, side: THREE.DoubleSide, ...extra
  });
  const group = new THREE.Group();
  const floor = new THREE.Mesh(floorGeo.build(), mat({ FLOOR: 1, WRAP: '0.22' }));
  const wall = new THREE.Mesh(wallGeo.build(), mat({ WALL: 1, WRAP: '0.08' }));
  const glass = new THREE.Mesh(glassGeo.build(), mat({ GLASS: 1, WRAP: '0.5' },
    { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  glass.renderOrder = 5;
  for (const m of [floor, wall, glass]) m.frustumCulled = false;
  group.add(floor, wall, glass);
  const box = new THREE.Box3(new THREE.Vector3(b.minX, 0, -b.maxY), new THREE.Vector3(b.maxX, WALL_H, -b.minY));
  return { group, uniforms, box, floor, glass, walls, mat };
}
