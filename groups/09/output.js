// ─────────────────────────────────────────────────────────────────────────────
// LIGHTS OUT — group 9, north-west room.
//
// One number from two ESP32 boards measuring the distance between them, in cm.
// The number is dealt out across a ceiling of lamps: near, the room above you is
// out and only the bare cords hang there; as the number rises the lamps come on,
// one after another, travelling outward from the middle.
// ─────────────────────────────────────────────────────────────────────────────

export function make({ THREE, anchor, hue }) {

  const SIDE = 5;            // lamps per side: 25 in all
  const SPAN = 9;            // feet across, inside the 12 x 12 footprint
  const CEILING = 11;        // feet, where the cords are tied off
  const LIT = new THREE.Color(`hsl(${hue}, 90%, 62%)`);

  const bulbGeo = new THREE.SphereGeometry(0.26, 14, 10);
  const cordGeo = new THREE.CylinderGeometry(0.022, 0.022, 1, 6);

  const lamps = [];
  const half = SPAN / 2;

  for (let iz = 0; iz < SIDE; iz++) {
    for (let ix = 0; ix < SIDE; ix++) {
      const x = (ix / (SIDE - 1) - 0.5) * SPAN;
      const z = (iz / (SIDE - 1) - 0.5) * SPAN;
      const reach = Math.hypot(x, z) / half;      // 0 at the middle, ~1.4 in a corner
      const drop = 4.6 + reach * 2.2;             // outer lamps hang lower

      const bulb = new THREE.Mesh(bulbGeo, new THREE.MeshBasicMaterial({
        color: LIT.clone(), transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false
      }));
      bulb.position.set(x, CEILING - drop, z);

      const cord = new THREE.Mesh(cordGeo, new THREE.MeshBasicMaterial({
        color: LIT.clone(), transparent: true, opacity: 0.07, depthWrite: false
      }));
      cord.scale.y = drop;
      cord.position.set(x, CEILING - drop / 2, z);

      anchor.add(bulb);
      anchor.add(cord);

      // `at` is where in the 0-to-1 sweep this lamp lights; `phase` makes the
      // sweep a wave across the grid rather than a ring.
      lamps.push({ bulb, cord, at: reach / 1.42, phase: x * 0.5 + z * 0.22 });
    }
  }

  let shown = 0;   // the value eased, so lamps fade rather than snap

  return {
    update(value, dt, time) {

      const target = (typeof value === "number" && value === value)
        ? Math.min(1, Math.max(0, value))
        : 0;
      const step = Math.min(0.6, Math.max(0, dt || 0));
      shown += (target - shown) * Math.min(1, step * 3.5);

      for (let i = 0; i < lamps.length; i++) {
        const lamp = lamps[i];
        const here = 0.08 + lamp.at * 0.74 + 0.03 * Math.sin(time * 0.9 + lamp.phase);
        const lit = Math.max(0, Math.min(1, (shown - here) / 0.16));
        const breath = 0.88 + 0.12 * Math.sin(time * 1.6 + lamp.phase);

        lamp.bulb.material.opacity = lit * breath;
        lamp.bulb.scale.setScalar(0.55 + 0.45 * lit);
        lamp.cord.material.opacity = 0.06 + 0.10 * lit;
      }
    },

    dispose() {
      bulbGeo.dispose();
      cordGeo.dispose();
      for (let i = 0; i < lamps.length; i++) {
        lamps[i].bulb.material.dispose();
        lamps[i].cord.material.dispose();
      }
    }
  };
}
