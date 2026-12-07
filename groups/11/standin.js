// 11  Distance Names.  ONE number -> how many rungs of a ruler are lit.
export function make({ THREE, anchor, hue }) {
  const color = new THREE.Color(`hsl(${hue}, 90%, 62%)`);
  const shape = new THREE.BoxGeometry(5, 0.14, 0.14);
  const rungs = [];
  for (let i = 0; i < 12; i++) {
    // FADING = OPACITY. A rung that is "off" is see-through, not painted a darker colour:
    // a darker colour would show as a dark stick against a lit floor.
    const material = new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false });
    const rung = new THREE.Mesh(shape, material);
    rung.position.y = 1 + i;       // one rung per foot
    anchor.add(rung);
    rungs.push(rung);
  }

  return {
    update(value) {
      rungs.forEach((rung, i) => {
        const on = Math.min(1, Math.max(0, value * 12 - i));        // <-- the number climbs the ruler
        rung.material.opacity = 0.07 + 0.93 * on;
      });
    },
    dispose() { shape.dispose(); rungs.forEach(rung => rung.material.dispose()); }   // optional: tidy up if switched off
  };
}
