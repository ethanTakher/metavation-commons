// 01  Don't Leave.  ONE number -> how far a ring of light reaches across the floor.
export function make({ THREE, anchor, hue }) {
  const color = new THREE.Color(`hsl(${hue}, 90%, 60%)`);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1, 0.035, 8, 120),
    new THREE.MeshBasicMaterial({ color, transparent: true })
  );
  ring.rotation.x = Math.PI / 2;   // lay it flat
  ring.position.y = 0.2;           // just above the floor
  anchor.add(ring);

  return {
    update(value) {
      const reach = 0.5 + value * 5.4;   // <-- the number becomes a radius, in feet
      ring.scale.set(reach, reach, 1);
      ring.material.opacity = 0.14 + 0.86 * value;   // asleep at 0: faint, never a darker colour
    }
  };
}
