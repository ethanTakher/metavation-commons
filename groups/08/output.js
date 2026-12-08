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
  const appleCanvas = document.createElement("canvas");
  appleCanvas.width = 256;
  appleCanvas.height = 256;
  const appleContext = appleCanvas.getContext("2d");
  const leaf = appleContext.createLinearGradient(116, 35, 175, 70);
  leaf.addColorStop(0, "#8bc34a");
  leaf.addColorStop(1, "#287a3b");
  appleContext.fillStyle = leaf;
  appleContext.beginPath();
  appleContext.moveTo(128, 69);
  appleContext.bezierCurveTo(132, 34, 168, 27, 185, 35);
  appleContext.bezierCurveTo(179, 62, 157, 76, 128, 69);
  appleContext.fill();

  const appleGradient = appleContext.createLinearGradient(38, 90, 218, 185);
  appleGradient.addColorStop(0, "#ff6658");
  appleGradient.addColorStop(0.5, "#dc2333");
  appleGradient.addColorStop(1, "#a6112c");
  appleContext.fillStyle = appleGradient;
  appleContext.beginPath();
  appleContext.moveTo(128, 78);
  appleContext.bezierCurveTo(102, 52, 59, 47, 38, 82);
  appleContext.bezierCurveTo(9, 128, 40, 196, 81, 222);
  appleContext.bezierCurveTo(101, 235, 118, 222, 128, 215);
  appleContext.bezierCurveTo(138, 222, 155, 235, 175, 222);
  appleContext.bezierCurveTo(216, 196, 247, 128, 218, 82);
  appleContext.bezierCurveTo(197, 47, 154, 52, 128, 78);
  appleContext.closePath();
  appleContext.fill();

  appleContext.strokeStyle = "rgba(255, 220, 190, 0.65)";
  appleContext.lineWidth = 9;
  appleContext.lineCap = "round";
  appleContext.beginPath();
  appleContext.moveTo(62, 105);
  appleContext.bezierCurveTo(53, 124, 54, 140, 62, 153);
  appleContext.stroke();

  appleContext.strokeStyle = "#70421f";
  appleContext.lineWidth = 10;
  appleContext.beginPath();
  appleContext.moveTo(129, 77);
  appleContext.lineTo(132, 49);
  appleContext.stroke();

  const appleTexture = new THREE.CanvasTexture(appleCanvas);
  const apple = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 3.2),
    new THREE.MeshStandardMaterial({
      map: appleTexture,
      transparent: true,
      depthWrite: false,
      roughness: 0.8,
      side: THREE.DoubleSide,
    })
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
  apple.position.set(0, 4, -0.19);
  seam.position.set(0, 4, 0.185);
  sweep.position.set(0, 8.3, 0.21);
  sweep.visible = false;
  anchor.add(leftPanel, rightPanel, apple, seam, sweep);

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
      appleTexture.dispose();
    }
  };
}
