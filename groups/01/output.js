export function make({ THREE, anchor, hue }) {
  // Pour — [name] and [name].
  //
  // v 0 = nobody in front of the sensor. The station is asleep: one faint
  //       line on the floor, no pool.
  // v 1 = a visitor is standing at the station and the pool is all the way
  //       out, reaching toward them rather than spreading as a circle.
  //
  // The tray in our proposal never got built. The HC-SR04 reads the visitor
  // instead: 198.6 cm with nobody there is 0, 10.8 cm is 1. The piece did not
  // have to change for that, because it only ever sees a number from 0 to 1.
  //
  // The pool reaches away from the lip, toward whoever is standing there,
  // instead of blooming equally in every direction. Three numbers set that
  // shape, all in feet, all measured at v = 1:
  const MAX_SIDE  = 4.0;    // half-width, across the station
  const MAX_AHEAD = 3.5;    // half-depth, along the direction it pours
  const LEAN      = 2.0;    // how far the middle of the pool sits forward
  //
  // So at v = 1 it reaches LEAN + MAX_AHEAD = 5.5 ft forward, MAX_AHEAD -
  // LEAN = 1.5 ft back behind the lip, and MAX_SIDE = 4 ft to each side.
  // Every one of those is inside the 6 ft the marks allow.

  const OUT_RATE = 9;       // how fast the light follows the visitor out
  const BACK_RATE = 0.65;   // slower coming back: about five seconds to empty

  // lightness and saturation in percent, as the kit's notes require
  const tint = (l, s) => new THREE.Color(`hsl(${Math.round(hue)}, ${s}%, ${l}%)`);

  // the pool, painted once into a canvas: bright middle, a brighter ring near
  // the rim for the leading edge, soft to nothing at the outside
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0.00, 'rgba(255,255,255,1.00)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.40)');
  g.addColorStop(0.80, 'rgba(255,255,255,0.26)');
  g.addColorStop(0.88, 'rgba(255,255,255,0.46)');   // the leading edge
  g.addColorStop(1.00, 'rgba(255,255,255,0.00)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  const poolMat = new THREE.MeshBasicMaterial({
    map: tex, color: tint(60, 85), transparent: true,
    depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), poolMat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.02;                // just off the floor
  anchor.add(pool);

  // the lip: the faint trace that says the station is still holding something
  const lipMat = new THREE.MeshBasicMaterial({
    color: tint(72, 90), transparent: true,
    depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const lip = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.07), lipMat);
  lip.rotation.x = -Math.PI / 2;
  lip.position.set(0, 0.03, 0);
  anchor.add(lip);

  let spread = 0;          // 0..1, how much is out on the floor

  return {
    update(v, dt) {
      const step = dt === undefined ? 0.016 : Math.min(dt, 0.1);

      // out follows the hand, back is its own slower thing
      const rate = v > spread ? OUT_RATE : BACK_RATE;
      spread += (v - spread) * (1 - Math.exp(-step * rate));

      // THIS is where the number changes the piece. The pool grows, and at
      // the same time its middle slides forward, so the near edge stays at
      // the lip and the far edge is the one that travels.
      pool.scale.set(spread * MAX_SIDE * 2, spread * MAX_AHEAD * 2, 1);
      pool.position.z = -spread * LEAN;   // -z is the way the station faces
      pool.visible = spread > 0.01;
      // the same light over more floor, so it pales as it reaches
      poolMat.opacity = Math.min(1, 0.9 / (0.3 + spread * 2.8));

      lipMat.opacity = Math.max(0, 1 - spread * 1.8);
      lip.visible = lipMat.opacity > 0.01;
    },

    dispose() {
      anchor.remove(pool);
      anchor.remove(lip);
      pool.geometry.dispose();
      lip.geometry.dispose();
      poolMat.dispose();
      lipMat.dispose();
      tex.dispose();
    },
  };
}
