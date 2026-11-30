// 08  Untitled (8).  ONE number -> how deep the colour of a standing stone goes.
export function make({ THREE, anchor, hue }) {
  // Additive: the stone only ever ADDS light to what is behind it.
  // At 0 it is nearly gone (asleep), never a dark shape on a lit floor.
  const material = new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, depthWrite: false });
  const stone = new THREE.Mesh(new THREE.BoxGeometry(2.6, 10.5, 2.6), material);
  stone.position.y = 5.25;
  anchor.add(stone);

  return {
    update(value) {
      // from a pale ghost (0) to the full, saturated hue (1)
      const depth = Math.round(value * 100);                            // <-- the number becomes colour
      material.color.set(`hsl(${hue}, ${depth}%, ${Math.round(9 + value * 46)}%)`);
    }
  };
}
