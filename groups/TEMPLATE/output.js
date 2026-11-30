// ─────────────────────────────────────────────────────────────────────────────
// YOUR OUTPUT in the Meta-vation Commons.           Copy this folder, rename it
// to your group number (03, 07, ...), and change what is below.
//
// The deal:  ONE number from your microcontroller drives ONE thing you can see.
//
// The world calls make() once. It hands you:
//   THREE   the three.js library
//   anchor  an empty group standing at your station in the building. Add your
//           things to it. y = 0 is the floor. Units are FEET.
//           Stay inside 12 x 12 feet on the floor and 14 feet tall;
//           anything outside that space is simply not drawn.
//   hue     your group's one colour, 0 to 360 (set it in group.json)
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
// If your file has a mistake, only your piece switches off and a small grey
// marker stands in its place. Everyone else keeps running. Fix the file, then
// click your marker or your row in the list: it loads again, no page reload.
// That works for this file only. After a change to group.json, reload the page.
// Do not add three.js lights: the world throws your light for you, and it switches off any light a piece adds.
// ─────────────────────────────────────────────────────────────────────────────

export function make({ THREE, anchor, hue }) {

  // 1. Your colour: your hue, 90% saturation, 60% lightness.
  const color = new THREE.Color(`hsl(${hue}, 90%, 60%)`);

  // 2. Your one object. A box 2 feet wide, 1 foot tall, 2 feet deep.
  const material = new THREE.MeshBasicMaterial({ color, transparent: true });
  const box = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 2), material);
  anchor.add(box);

  return {
    update(value, dt, time) {

      // ▼▼▼ THIS IS THE LINE. This is where your number meets the room. ▼▼▼
      const tall = 0.5 + value * 12;
      // ▲▲▲ value 0 gives half a foot. value 1 gives twelve and a half. ▲▲▲

      box.scale.y = tall;            // stretch the box to that height
      box.position.y = tall / 2;     // and lift it so its foot stays on the floor
      material.opacity = 0.25 + 0.75 * value;   // asleep at 0: faint, not dark

      // Other things one number can be:
      //   box.rotation.y += value * 4 * dt;                 a spin
      //   box.scale.setScalar(0.5 + value * 4);             a size
      //   material.color.set(`hsl(${hue}, ${Math.round(value * 100)}%, 55%)`);   a colour's depth
      //   box.position.y = 1 + value * 10;                  a rise
    },

    // Optional. Called if your piece is switched off, so you can stop timers or sounds.
    dispose() {}
  };
}

// group.json sits next to this file:
//   "place"   one station name from world/stations.json (two groups cannot share one)
//   "facing"  degrees your piece is turned: 0 faces north, 90 east, 180 south, 270 west
//   "hue"     0 to 360
