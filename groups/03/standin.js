// 03  It Sees You, It Names You.  ONE number -> the height of a column of light.
export function make({ THREE, anchor, hue }) {
  const color = new THREE.Color(`hsl(${hue}, 90%, 62%)`);
  const column = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.28, 1, 24),
    new THREE.MeshBasicMaterial({ color, transparent: true })
  );
  anchor.add(column);

  return {
    update(value) {
      const tall = 0.4 + value * 13;   // <-- the number becomes a height, in feet
      column.scale.y = tall;
      column.position.y = tall / 2;    // keep its foot on the floor
      column.material.opacity = 0.14 + 0.86 * value;   // asleep at 0: faint, never a darker colour
    }
  };
}
