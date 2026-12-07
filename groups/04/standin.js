// 04  Press-sure!  ONE number -> how far a square of light is pressed down toward the floor.
export function make({ THREE, anchor, hue }) {
  const color = new THREE.Color(`hsl(${hue}, 90%, 60%)`);
  // a torus with only four sides is a square frame
  const frame = new THREE.Mesh(
    new THREE.TorusGeometry(4.4, 0.08, 6, 4),
    new THREE.MeshBasicMaterial({ color, transparent: true })
  );
  frame.rotation.x = Math.PI / 2;   // lay it flat
  frame.rotation.z = Math.PI / 4;   // square it to the walls
  anchor.add(frame);

  return {
    update(value) {
      frame.position.y = 12.5 - value * 12;       // <-- the number pushes the frame down
      frame.material.opacity = 0.14 + 0.86 * value;   // asleep at 0: faint, never a darker colour
      anchor.userData.lightY = Math.max(1.5, frame.position.y); // optional: the world's light rides down with it
    }
  };
}
