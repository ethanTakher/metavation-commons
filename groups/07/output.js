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
// THE ROOM IS DARK. Three things follow from  that:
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

  const color = new THREE.Color(`hsl(${hue}, 90%, 60%)`);

  const earShape = new THREE.Shape();
  earShape.moveTo(0, 0);
  earShape.bezierCurveTo(-0.15, 0.75, -0.05, 1.55, 0.25, 2.2);
  earShape.bezierCurveTo(0.6, 3, 1.1, 3.65, 1.75, 3.75);
  earShape.bezierCurveTo(2.55, 3.85, 3, 3.1, 2.8, 2.35);
  earShape.bezierCurveTo(2.7, 1.9, 2.25, 1.65, 2.15, 1.15);
  earShape.bezierCurveTo(2.05, 0.55, 1.25, 0.05, 0, 0);

  const earMaterial = new THREE.MeshStandardMaterial({ color, roughness: 0.72, transparent: true });
  const ear = new THREE.Mesh(new THREE.ExtrudeGeometry(earShape, {
    depth: 0.25,
    bevelEnabled: true,
    bevelSegments: 3,
    bevelSize: 0.08,
    bevelThickness: 0.08
  }), earMaterial);
  ear.position.set(-1.4, 0.4, 0);
  anchor.add(ear);

  const innerShape = new THREE.Shape();
  innerShape.moveTo(0.55, 0.55);
  innerShape.bezierCurveTo(0.45, 1.05, 0.75, 1.3, 1.25, 1.55);
  innerShape.bezierCurveTo(1.55, 1.7, 1.78, 1.98, 1.72, 2.35);
  innerShape.bezierCurveTo(2.18, 2.1, 2.32, 1.7, 2.08, 1.25);
  innerShape.bezierCurveTo(1.9, 0.85, 1.75, 0.45, 1.25, 0.35);
  innerShape.bezierCurveTo(0.95, 0.3, 0.7, 0.4, 0.55, 0.55);
  const innerEarMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(`hsl(${hue}, 70%, 32%)`),
    side: THREE.DoubleSide,
    transparent: true
  });
  const innerEar = new THREE.Mesh(new THREE.ShapeGeometry(innerShape), innerEarMaterial);
  innerEar.position.set(-1.4, 0.4, 0.34);
  anchor.add(innerEar);

  const glowMaterial = new THREE.MeshBasicMaterial({
    color: 0x168cff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const glow = new THREE.Mesh(new THREE.CircleGeometry(1, 48), glowMaterial);
  glow.position.set(0, 2.3, -0.12);
  anchor.add(glow);

  const helicopter = new THREE.Group();
  helicopter.visible = false;
  anchor.add(helicopter);

  const bodyMaterial = new THREE.MeshBasicMaterial({ color: 0x45698f });
  const trimMaterial = new THREE.MeshBasicMaterial({ color: 0xcbd6e0 });
  const windowMaterial = new THREE.MeshBasicMaterial({
    color: 0x65d9ff,
    side: THREE.DoubleSide
  });
  const rotorMaterial = new THREE.MeshStandardMaterial({ color: 0xc5cbd0, roughness: 0.5 });

  function extrudedPolygon(points, depth, material) {
    const shape = new THREE.Shape();
    shape.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
    shape.closePath();
    return new THREE.Mesh(new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: false,
      curveSegments: 1
    }), material);
  }

  function addStrut(start, end, radius, material) {
    const from = new THREE.Vector3(...start);
    const to = new THREE.Vector3(...end);
    const direction = new THREE.Vector3().subVectors(to, from);
    const strut = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, direction.length(), 6),
      material
    );
    strut.position.copy(from).add(to).multiplyScalar(0.5);
    strut.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
    helicopter.add(strut);
    return strut;
  }

  const fuselage = extrudedPolygon([
    [-0.95, 0.27], [-0.82, 0.65], [-0.42, 0.82], [0.18, 0.82],
    [0.58, 0.69], [0.98, 0.42], [0.84, 0.18], [0.35, 0.1], [-0.57, 0.12]
  ], 0.52, bodyMaterial);
  fuselage.position.z = -0.26;
  helicopter.add(fuselage);

  const cabinWindow = extrudedPolygon([
    [0.18, 0.71], [0.52, 0.62], [0.82, 0.42], [0.42, 0.4]
  ], 0.015, windowMaterial);
  cabinWindow.position.z = 0.266;
  helicopter.add(cabinWindow);

  const sideWindow = extrudedPolygon([
    [-0.37, 0.68], [0.08, 0.7], [0.3, 0.42], [-0.36, 0.42]
  ], 0.015, windowMaterial);
  sideWindow.position.z = 0.266;
  helicopter.add(sideWindow);

  const tailBoom = extrudedPolygon([
    [-0.78, 0.47], [-1.83, 0.55], [-1.83, 0.67], [-0.78, 0.62]
  ], 0.2, trimMaterial);
  tailBoom.position.z = -0.1;
  helicopter.add(tailBoom);

  const tailFin = extrudedPolygon([
    [-1.87, 0.53], [-1.72, 0.53], [-1.56, 1.0], [-1.72, 1.0]
  ], 0.22, bodyMaterial);
  tailFin.position.z = -0.11;
  helicopter.add(tailFin);

  const tailRotor = new THREE.Group();
  tailRotor.position.set(-1.78, 0.73, 0.15);
  helicopter.add(tailRotor);
  const tailBlade = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.52, 0.06), rotorMaterial);
  tailRotor.add(tailBlade);
  const tailBladeCross = tailBlade.clone();
  tailBladeCross.rotation.z = Math.PI / 2;
  tailRotor.add(tailBladeCross);
  const tailHub = new THREE.Mesh(
    new THREE.SphereGeometry(0.07, 6, 4),
    trimMaterial
  );
  tailRotor.add(tailHub);

  addStrut([-0.42, 0.3, 0], [-0.55, -0.15, 0], 0.035, trimMaterial);
  addStrut([0.48, 0.3, 0], [0.6, -0.15, 0], 0.035, trimMaterial);
  addStrut([-0.78, -0.15, 0], [0.82, -0.15, 0], 0.045, rotorMaterial);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.34, 6), rotorMaterial);
  mast.position.set(-0.12, 0.98, 0);
  helicopter.add(mast);
  const mainRotor = new THREE.Group();
  mainRotor.position.set(-0.12, 1.17, 0);
  helicopter.add(mainRotor);
  const rotorBlade = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.045, 0.16), rotorMaterial);
  mainRotor.add(rotorBlade);
  const crossBlade = rotorBlade.clone();
  crossBlade.rotation.y = Math.PI / 2;
  mainRotor.add(crossBlade);
  const rotorHub = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 4), trimMaterial);
  mainRotor.add(rotorHub);

  const blueBeaconMaterial = new THREE.MeshBasicMaterial({
    color: 0x168cff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const redBeaconMaterial = new THREE.MeshBasicMaterial({
    color: 0xff2448,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const blueBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), blueBeaconMaterial);
  blueBeacon.position.set(-0.34, 0.82, 0.36);
  helicopter.add(blueBeacon);
  const redBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), redBeaconMaterial);
  redBeacon.position.set(0.12, 0.84, 0.36);
  helicopter.add(redBeacon);

  const insidePosition = new THREE.Vector3(0, 1.25, -0.45);
  const returnStart = new THREE.Vector3();
  const orbitRadius = 1.8;
  const orbitCenterY = 2.75;
  const orbitCenterZ = 2.55;
  const horizontalOrbitRadius = 4.5;
  const horizontalOrbitDepthRadius = 4.5;
  const horizontalOrbitCenterZ = 0;
  let helicopterState = 'inside';
  let orbitMode = 'horizontal';
  let launchProgress = 0;
  let returnProgress = 0;
  let belowThresholdTime = 0;
  let orbitAngle = 0;
  let returnRotationY = 0;
  let returnRotationZ = 0;

  return {
    update(value, dt, time) {

      const frameTime = Math.max(0, dt);
      const atThreshold = value >= 0.8 - 1e-6;
      const blueStrength = Math.max(0, Math.min(1, (value - 0.3) / 0.5));

      earMaterial.opacity = 0.04 + 0.96 * value;
      innerEarMaterial.opacity = 0.04 + 0.96 * value;
      glowMaterial.opacity = value >= 0.3 ? 0.35 + blueStrength * 0.65 : 0;
      glow.scale.set(1.1 + blueStrength * 0.55, 1.4 + blueStrength * 0.55, 1);

      if (helicopterState === 'inside' && atThreshold) {
        helicopterState = 'launching';
        orbitMode = Math.random() < 0.1 ? 'vertical' : 'horizontal';
        launchProgress = 0;
        helicopter.visible = true;
      }

      if (helicopterState === 'launching' || helicopterState === 'orbiting') {
        belowThresholdTime = atThreshold ? 0 : belowThresholdTime + frameTime;
      }

      if (helicopterState === 'launching') {
        launchProgress = Math.min(1, launchProgress + frameTime / 1.5);
        helicopter.position.set(
          insidePosition.x,
          insidePosition.y + 3.3 * launchProgress,
          insidePosition.z + 3 * launchProgress
        );
        if (launchProgress >= 1) {
          helicopterState = 'orbiting';
          orbitAngle = 0;
        }
      } else if (helicopterState === 'orbiting') {
        orbitAngle += frameTime * 1.2;
        if (orbitMode === 'vertical') {
          helicopter.position.set(
            orbitRadius * Math.sin(orbitAngle),
            orbitCenterY + orbitRadius * Math.cos(orbitAngle),
            orbitCenterZ + 0.2 * Math.sin(orbitAngle * 2)
          );
          helicopter.rotation.y = 0;
          helicopter.rotation.z = -orbitAngle;
        } else {
          helicopter.position.set(
            horizontalOrbitRadius * Math.sin(orbitAngle),
            insidePosition.y + 3.3,
            horizontalOrbitCenterZ + horizontalOrbitDepthRadius * Math.cos(orbitAngle)
          );
          helicopter.rotation.y = Math.atan2(
            horizontalOrbitDepthRadius * Math.sin(orbitAngle),
            horizontalOrbitRadius * Math.cos(orbitAngle)
          );
          helicopter.rotation.z = 0;
        }

        if (belowThresholdTime >= 4) {
          helicopterState = 'returning';
          returnProgress = 0;
          returnStart.copy(helicopter.position);
          returnRotationY = Math.atan2(
            Math.sin(helicopter.rotation.y),
            Math.cos(helicopter.rotation.y)
          );
          returnRotationZ = Math.atan2(
            Math.sin(helicopter.rotation.z),
            Math.cos(helicopter.rotation.z)
          );
          belowThresholdTime = 0;
        }
      } else if (helicopterState === 'returning') {
        returnProgress = Math.min(1, returnProgress + frameTime / 1.5);
        const easedProgress = returnProgress * returnProgress * (3 - 2 * returnProgress);
        helicopter.position.lerpVectors(returnStart, insidePosition, easedProgress);
        helicopter.position.y += 0.35 * Math.sin(Math.PI * returnProgress);
        helicopter.rotation.y = returnRotationY * (1 - easedProgress);
        helicopter.rotation.z = returnRotationZ * (1 - easedProgress);

        if (returnProgress >= 1) {
          helicopterState = 'inside';
          helicopter.visible = false;
          helicopter.position.copy(insidePosition);
        }
      }

      if (helicopter.visible) {
        mainRotor.rotation.y = time * 18;
        tailRotor.rotation.z = time * 24;

        const bluePulse = 0.5 + 0.5 * Math.sin(time * 18);
        const redPulse = 1 - bluePulse;
        blueBeaconMaterial.opacity = bluePulse;
        redBeaconMaterial.opacity = redPulse;
      }
    },

    dispose() {}
  };
}

// group.json sits next to this file:
//   "place"   one station name from world/stations.json (two groups cannot share one)
//   "facing"  degrees your piece is turned: 0 faces north, 90 east, 180 south, 270 west
//   "hue"     0 to 360
