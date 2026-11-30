// 07  The Doorman.  ONE number -> how far a door of light swings open.
export function make({ THREE, anchor, hue }) {
  const color = new THREE.Color(`hsl(${hue}, 90%, 58%)`);
  const leaf = new THREE.Mesh(
    new THREE.BoxGeometry(4.5, 9.5, 0.12),
    new THREE.MeshBasicMaterial({ color, transparent: true })
  );
  leaf.position.set(2.25, 4.75, 0);   // the leaf hangs off one edge...
  const hinge = new THREE.Group();    // ...and the hinge is what turns
  hinge.position.x = -2.25;
  hinge.add(leaf);
  anchor.add(hinge);

  return {
    update(value) {
      hinge.rotation.y = value * Math.PI * 0.6;   // <-- the number becomes an angle
      leaf.material.opacity = 0.14 + 0.86 * value;   // asleep at 0: faint, never a darker colour
    }
  };
}
