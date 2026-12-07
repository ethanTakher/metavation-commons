// 06  Sound Up.  ONE number -> how tall the wave in a line of points gets.
export function make({ THREE, anchor, hue }) {
  const color = new THREE.Color(`hsl(${hue}, 90%, 62%)`);
  const COUNT = 160, WIDTH = 11;
  const spots = new Float32Array(COUNT * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(spots, 3));
  const line = new THREE.Points(geometry, new THREE.PointsMaterial({ color, size: 0.28, transparent: true }));
  line.frustumCulled = false;
  anchor.add(line);

  return {
    update(value, dt, time) {
      for (let i = 0; i < COUNT; i++) {
        const along = i / (COUNT - 1) - 0.5;                 // -0.5 .. 0.5 across the line
        const hush = Math.cos(along * Math.PI);              // quiet at both ends
        const wave = Math.sin(along * 22 + time * 4) * 0.7 + Math.sin(along * 51 - time * 7) * 0.3;
        spots[i * 3] = along * WIDTH;
        spots[i * 3 + 1] = 6.5 + wave * hush * value * 5.5;  // <-- the number becomes loudness
      }
      geometry.attributes.position.needsUpdate = true;
      line.material.opacity = 0.14 + 0.86 * value;   // asleep at 0: faint, never a darker colour
    }
  };
}
