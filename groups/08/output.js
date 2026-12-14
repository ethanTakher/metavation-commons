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

  const material = new THREE.MeshStandardMaterial({
    color: new THREE.Color(`hsl(${hue}, 35%, 55%)`),
    roughness: 0.9,
  });
  const geometry = new THREE.BoxGeometry(4, 8, 0.35);
  const leftPanel = new THREE.Mesh(geometry, material);
  const rightPanel = new THREE.Mesh(geometry, material);
  const mirrorCanvas = document.createElement("canvas");
  mirrorCanvas.width = 512;
  mirrorCanvas.height = 512;
  const mirrorContext = mirrorCanvas.getContext("2d");

  const mirrorGradient = mirrorContext.createLinearGradient(0, 0, 512, 512);
  mirrorGradient.addColorStop(0, "#d8eef1");
  mirrorGradient.addColorStop(0.25, "#7e9ba1");
  mirrorGradient.addColorStop(0.48, "#edf7f7");
  mirrorGradient.addColorStop(0.72, "#79969c");
  mirrorGradient.addColorStop(1, "#c4dde0");
  mirrorContext.fillStyle = mirrorGradient;
  mirrorContext.fillRect(0, 0, 512, 512);

  const lightBand = mirrorContext.createLinearGradient(60, 0, 220, 512);
  lightBand.addColorStop(0, "rgba(255,255,255,0)");
  lightBand.addColorStop(0.5, "rgba(255,255,255,0.55)");
  lightBand.addColorStop(1, "rgba(255,255,255,0)");
  mirrorContext.fillStyle = lightBand;
  mirrorContext.fillRect(60, 0, 160, 512);

  const reflection = mirrorContext.createRadialGradient(256, 250, 25, 256, 250, 180);
  reflection.addColorStop(0, "rgba(34, 48, 50, 0.72)");
  reflection.addColorStop(0.38, "rgba(48, 67, 69, 0.42)");
  reflection.addColorStop(1, "rgba(48, 67, 69, 0)");
  mirrorContext.fillStyle = reflection;
  mirrorContext.fillRect(0, 0, 512, 512);

  mirrorContext.fillStyle = "rgba(40, 54, 56, 0.72)";
  mirrorContext.beginPath();
  mirrorContext.arc(256, 155, 48, 0, Math.PI * 2);
  mirrorContext.fill();
  mirrorContext.beginPath();
  mirrorContext.moveTo(184, 430);
  mirrorContext.bezierCurveTo(186, 310, 205, 235, 256, 212);
  mirrorContext.bezierCurveTo(307, 235, 326, 310, 328, 430);
  mirrorContext.closePath();
  mirrorContext.fill();

  const mirrorTexture = new THREE.CanvasTexture(mirrorCanvas);
  const mirrorFrameMaterial = new THREE.MeshStandardMaterial({
    color: 0xb7c3c2,
    metalness: 0.75,
    roughness: 0.22,
  });
  const mirror = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 3.2),
    new THREE.MeshStandardMaterial({
      map: mirrorTexture,
      metalness: 0.45,
      roughness: 0.16,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const mirrorFrame = new THREE.Mesh(
    new THREE.BoxGeometry(3.55, 3.55, 0.12),
    mirrorFrameMaterial
  );
  const seam = new THREE.Mesh(
    new THREE.BoxGeometry(0.025, 8, 0.02),
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(`hsl(${hue}, 25%, 38%)`),
      roughness: 0.9,
    })
  );
  const sweep = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.6, 0.015),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    })
  );
  leftPanel.position.set(-2, 4, 0);
  rightPanel.position.set(2, 4, 0);
  mirror.position.set(0, 4, -0.12);
  mirrorFrame.position.set(0, 4, -0.19);
  seam.position.set(0, 4, 0.185);
  sweep.position.set(0, 8.3, 0.21);
  sweep.visible = false;
  anchor.add(leftPanel, rightPanel, mirrorFrame, mirror, seam, sweep);

  let previousValue = null;
  let sweepElapsed = null;

  return {
    update(value, dt) {
      const opening = value * 2;
      leftPanel.position.x = -2 - opening;
      rightPanel.position.x = 2 + opening;

      if (value > 0) {
        seam.visible = false;
        sweep.visible = false;
        sweepElapsed = null;
      } else if (previousValue !== null && previousValue > 0) {
        seam.visible = true;
        sweepElapsed = 0;
      }

      if (sweepElapsed !== null) {
        sweepElapsed += dt;
        const progress = Math.min(sweepElapsed / 0.8, 1);
        const eased = progress * progress * (3 - 2 * progress);
        sweep.position.y = 8.3 - eased * 8;
        sweep.visible = progress < 1;

        if (progress === 1) {
          seam.visible = false;
          sweepElapsed = null;
        }
      }

      previousValue = value;
    },

    dispose() {
      mirrorTexture.dispose();
    }
  };
}
