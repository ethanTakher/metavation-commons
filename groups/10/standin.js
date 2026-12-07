// 10  Group 10.  ONE number -> how far a stack of slats twists into a spiral.
export function make({ THREE, anchor, hue }) {
  const color = new THREE.Color(`hsl(${hue}, 90%, 58%)`);
  const material = new THREE.MeshBasicMaterial({ color, transparent: true });
  const shape = new THREE.BoxGeometry(7, 0.1, 0.5);
  const slats = [];
  for (let i = 0; i < 16; i++) {
    const slat = new THREE.Mesh(shape, material);
    slat.position.y = 0.8 + i * 0.72;
    anchor.add(slat);
    slats.push(slat);
  }

  return {
    update(value) {
      // at 0 the slats line up like a ladder; at 1 they fan into a full turn
      slats.forEach((slat, i) => { slat.rotation.y = i * value * 0.42; });   // <-- the number becomes twist
      material.opacity = 0.05 + 0.95 * value;   // asleep at 0: faint, never a darker colour
    }
  };
}
