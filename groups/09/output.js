// ─────────────────────────────────────────────────────────────────────────────
// LIGHTS OUT — group 9, north-west room.
//
// One number from two ESP32 boards measuring the distance between them, in cm.
// The number is dealt out across a ceiling of lamps: near, the room above you is
// out and only the bare cords hang there; as the number rises the lamps come on,
// one after another, travelling outward from the middle.
//
// v2: wider ceiling (36 lamps over 10.4 ft) and a soft halo on each bulb so the
// piece reads from across the building, not just up close.
// v3: it cannot throw and it cannot freeze. A number that is missing, a word, or
// a raw NaN counts as 0, so the piece sleeps. It keeps its own clock, so a bad
// time value cannot stop the flicker. If the room hands it nothing at all, it
// returns a quiet piece instead of an error.
// ─────────────────────────────────────────────────────────────────────────────

export function make({ THREE, anchor, hue } = {}) {

  // A throw in this file takes the station off the wall, so check everything we
  // were handed before we use it. No THREE, no parent to draw into, no geometry
  // class: hand back a piece that does nothing, and stays on the wall.
  if (!THREE || typeof THREE.Mesh !== "function" || !anchor
      || typeof anchor.add !== "function"
      || typeof THREE.SphereGeometry !== "function"
      || typeof THREE.CylinderGeometry !== "function") {
    return { update() {}, dispose() {} };
  }

  const SIDE = 6;        // lamps per side: 36 in all
  const SPAN = 10.4;     // feet across; with halos, stays inside the 12 x 12 footprint
  const CEILING = 11;    // feet, where the cords are tied off

  const hueNum = Number(hue);
  const HUE = Number.isFinite(hueNum) ? hueNum : 40; // the room's colour if we get none
  const LIT = new THREE.Color(`hsl(${HUE}, 90%, 64%)`);

  const bulbGeo = new THREE.SphereGeometry(0.3, 14, 10);
  const haloGeo = new THREE.SphereGeometry(0.75, 12, 8);
  const cordGeo = new THREE.CylinderGeometry(0.022, 0.022, 1, 6);

  const lamps = [];
  const half = SPAN / 2;
  const maxReach = Math.SQRT2; // a corner lamp

  for (let iz = 0; iz < SIDE; iz++) {
    for (let ix = 0; ix < SIDE; ix++) {
      const x = (ix / (SIDE - 1) - 0.5) * SPAN;
      const z = (iz / (SIDE - 1) - 0.5) * SPAN;
      const reach = Math.hypot(x, z) / half;     // 0 at the middle, ~1.41 in a corner
      const drop = 4.4 + reach * 2.2;            // outer lamps hang lower

      const bulb = new THREE.Mesh(bulbGeo, new THREE.MeshBasicMaterial({
        color: LIT.clone(), transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false
      }));
      bulb.position.set(x, CEILING - drop, z);

      const halo = new THREE.Mesh(haloGeo, new THREE.MeshBasicMaterial({
        color: LIT.clone(), transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false
      }));
      halo.position.copy(bulb.position);

      const cord = new THREE.Mesh(cordGeo, new THREE.MeshBasicMaterial({
        color: LIT.clone(), transparent: true, opacity: 0.07, depthWrite: false
      }));
      cord.scale.y = drop;
      cord.position.set(x, CEILING - drop / 2, z);

      anchor.add(cord);
      anchor.add(bulb);
      anchor.add(halo);

      // `at` is where in the 0-to-1 sweep this lamp lights; `phase` makes the
      // sweep a wave across the grid rather than a ring.
      lamps.push({ bulb, halo, cord, at: reach / maxReach, phase: x * 0.5 + z * 0.22 });
    }
  }

  let shown = 0; // the value eased, so lamps fade rather than snap
  let clock = 0; // our own seconds, so a missing or broken time cannot stop us

  return {
    update(value, dt, time) {

      // One number, 0 to 1. A string of digits is fine. Anything else — nothing,
      // a word, NaN, an object — is 0, which is asleep. That is the safe state.
      const raw = typeof value === "number" ? value : Number(value);
      const target = Number.isFinite(raw) ? Math.min(1, Math.max(0, raw)) : 0;

      const frame = Number(dt);
      const step = Number.isFinite(frame) ? Math.min(0.6, Math.max(0, frame)) : 1 / 60;
      clock += step;
      const time2 = clock;

      shown += (target - shown) * Math.min(1, step * 3.5);

      for (let i = 0; i < lamps.length; i++) {
        const lamp = lamps[i];
        const here = 0.06 + lamp.at * 0.74 + 0.03 * Math.sin(time2 * 0.9 + lamp.phase);
        const lit = Math.max(0, Math.min(1, (shown - here) / 0.14)); // all on by 1
        const breath = 0.88 + 0.12 * Math.sin(time2 * 1.6 + lamp.phase);
        // A lamp that is only partly on flickers, like a bad bulb catching; once
        // it is fully on it holds steady. Fully off stays off.
        const flicker = lit < 1
          ? 0.45 + 0.55 * Math.abs(Math.sin(time2 * 31 + lamp.phase * 7) * Math.sin(time2 * 17.3 + lamp.phase * 3))
          : 1;

        lamp.bulb.material.opacity = lit * breath * flicker;
        lamp.bulb.scale.setScalar(0.55 + 0.45 * lit);
        lamp.halo.material.opacity = 0.22 * lit * breath * flicker;
        lamp.halo.scale.setScalar(0.4 + 0.6 * lit);
        lamp.cord.material.opacity = 0.06 + 0.10 * lit;
      }
    },

    dispose() {
      bulbGeo.dispose();
      haloGeo.dispose();
      cordGeo.dispose();
      for (let i = 0; i < lamps.length; i++) {
        lamps[i].bulb.material.dispose();
        lamps[i].halo.material.dispose();
        lamps[i].cord.material.dispose();
      }
    }
  };
}
