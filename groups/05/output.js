// 05  AAAAAH.  ONE number -> how far a wire sphere swells.
export function make({ THREE, anchor, hue }) {
  const color = new THREE.Color(`hsl(${hue}, 95%, 60%)`);
  const ball = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1, 2),
    new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true })
  );
  ball.position.y = 6.5;
  anchor.add(ball);

  return {
    update(value, dt) {
      ball.scale.setScalar(0.7 + value * 4.8);   // <-- the number becomes size
      ball.rotation.y += 0.15 * dt;
      ball.material.opacity = 0.14 + 0.86 * value;   // asleep at 0: faint, never a darker colour
    }
  };
}
