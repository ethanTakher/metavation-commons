// 02  Motions.  ONE number -> how fast a standing ring spins.
export function make({ THREE, anchor, hue }) {
  const color = new THREE.Color(`hsl(${hue}, 90%, 60%)`);
  // not quite a full circle, so you can see it turn
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(4, 0.09, 8, 96, Math.PI * 1.7),
    new THREE.MeshBasicMaterial({ color, transparent: true })
  );
  ring.position.y = 5.5;
  anchor.add(ring);

  return {
    update(value, dt) {
      ring.rotation.y += value * 5 * dt;        // <-- the number becomes speed
      ring.rotation.z += value * 1.3 * dt;
      ring.material.opacity = 0.14 + 0.86 * value;   // asleep at 0: faint, never a darker colour
    }
  };
}
