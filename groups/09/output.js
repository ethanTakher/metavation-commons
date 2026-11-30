// 09  The Doorman (blue).  ONE number -> how wide two sliding doors stand apart.
export function make({ THREE, anchor, hue }) {
  const color = new THREE.Color(`hsl(${hue}, 90%, 62%)`);
  const material = new THREE.MeshBasicMaterial({ color, transparent: true });
  const shape = new THREE.BoxGeometry(0.12, 10, 2.6);
  const left = new THREE.Mesh(shape, material);
  const right = new THREE.Mesh(shape, material);
  left.position.y = right.position.y = 5;
  anchor.add(left, right);

  return {
    update(value) {
      const gap = value * 5.2;          // <-- the number becomes an opening, in feet
      left.position.z = -1.3 - gap / 2;
      right.position.z = 1.3 + gap / 2;
      material.opacity = 0.14 + 0.86 * value;   // asleep at 0: faint, never a darker colour
    }
  };
}
