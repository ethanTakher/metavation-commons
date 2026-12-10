// ─────────────────────────────────────────────────────────────────────────────
// YOUR PIECE in the Meta-vation Commons. Change what is below.
//
// The deal:  ONE number from your microcontroller drives ONE thing you can see.
//
// The world calls make() once. It hands you:
//   THREE   the three.js library
//   anchor  an empty group standing at your station in the building. Add your
//           things to it. y = 0 is the floor. Units are FEET.
//           Stay inside 12 x 12 feet on the floor and 14 feet tall;
//           anything outside that space is simply not drawn.
//   hue     your group's one colour, 0 to 360
//   color   (optional helper) color(60) gives your hue at 60% lightness;
//           color(60, 40) gives it at 40% saturation too.
//
// Then, every frame, the world calls update() with:
//   value   YOUR NUMBER, always between 0 and 1
//   dt      seconds since the last frame (multiply speeds by this)
//   time    seconds since the page opened
//
// THE ROOM IS DARK. Three things follow from that:
//
// 1. You do not add a light. The world already throws a warm white light from
//    your station onto the floor and walls, as bright as your number. A sharp
//    rise sends one ring of light across the floor so the room notices.
//    (Only if you want to: anchor.userData.light = 0..1 sets that brightness
//    yourself, anchor.userData.lightY = feet sets how high the light hangs.)
//
// 2. At value 0 your piece should be ASLEEP: still there, but dark and quiet.
//
// 3. FADING MEANS OPACITY, NEVER A DARKER COLOUR. A dark colour is not "off":
//    it shows up as a black shape against a lit floor. To fade something, make
//    it see-through:   material.transparent = true;  material.opacity = value;
//    or make it add light instead of covering what is behind it:
//                      material.blending = THREE.AdditiveBlending;
//
// Any material works. MeshBasicMaterial glows on its own; if you use a lit one
// (MeshStandardMaterial) the world makes it glow in its own colour for you.
// Make colours with an hsl() string, as below, or with the color() helper.
//
// If your file has a mistake, the sandbox shows a red panel and your piece
// switches off. Fix the file and save: the sandbox loads it again. If it does
// not, press Try again.
// ─────────────────────────────────────────────────────────────────────────────

export function make({ THREE, anchor, hue }) {

  const rings = [];
  for (let i = 0; i < 4; i += 1) {
    const material = new THREE.MeshBasicMaterial({
      color: new THREE.Color(`hsl(${hue}, 90%, 60%)`),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.035, 8, 96), material);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.04;
    anchor.add(ring);
    rings.push({ ring, material, index: i });
  }

  return {
    update(value, dt, time) {
      const level = Math.max(0, Math.min(1, value));

      for (const { ring, material, index } of rings) {
        const pulse = Math.sin(time * 1.4 - index * 0.7);
        const radius = 0.75 + index * 1.2 + level * (0.2 + index * 0.25) + pulse * 0.18;
        ring.scale.set(radius, radius, 1);
        material.opacity = level * (0.2 + 0.6 * level) * (1 - index * 0.12) * (0.85 + pulse * 0.15);
      }
    },

    dispose() {}
  };
}
