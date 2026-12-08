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
  const count = 24;
  const baseCohesionRadius = 3.2;
  const maxSpeed = 1.3;
  const maxForce = 2.4;
  const up = new THREE.Vector3(0, 1, 0);
  const boids = [];
  let currentBlend = 0;
  const geometry = new THREE.ConeGeometry(0.14, 0.42, 5);
  const material = new THREE.MeshBasicMaterial({
    color: new THREE.Color(`hsl(${hue}, 90%, 60%)`),
    transparent: true,
    opacity: 0.75
  });

  for (let i = 0; i < count; i++) {
    const angle = i * 2.399963;
    const radius = 1.2 + (i % 6) * 0.42;
    const mesh = new THREE.Mesh(geometry, material);
    const position = new THREE.Vector3(
      Math.cos(angle) * radius,
      1.5 + (i % 5) * 0.65,
      Math.sin(angle) * radius
    );
    const velocity = new THREE.Vector3(
      Math.cos(angle + 1) * 0.8,
      (i % 3 - 1) * 0.12,
      Math.sin(angle + 1) * 0.8
    );
    mesh.position.copy(position);
    anchor.add(mesh);
    boids.push({ mesh, position, velocity });
  }

  return {
    update(value, dt) {
      const frameTime = Math.min(Math.max(dt, 0), 0.05);
      const targetBlend = THREE.MathUtils.clamp(value, 0, 1);
      currentBlend += (targetBlend - currentBlend) * (1 - Math.exp(-8 * frameTime));
      const blend = currentBlend;
      const cohesionRadius = THREE.MathUtils.lerp(baseCohesionRadius, 20, blend);
      const separationWeight = THREE.MathUtils.lerp(1.5, 0.35, blend);
      const alignmentWeight = THREE.MathUtils.lerp(1, 3, blend);
      const cohesionWeight = THREE.MathUtils.lerp(1, 5.2, blend);
      const nextVelocities = [];

      for (let i = 0; i < boids.length; i++) {
        const boid = boids[i];
        const separation = new THREE.Vector3();
        const alignment = new THREE.Vector3();
        const cohesion = new THREE.Vector3();
        let neighbors = 0;
        let closeNeighbors = 0;

        for (let j = 0; j < boids.length; j++) {
          if (i === j) continue;

          const other = boids[j];
          const offset = new THREE.Vector3().subVectors(boid.position, other.position);
          const distance = offset.length();
          if (distance === 0) continue;

          if (distance < 1.1) {
            separation.add(offset.normalize().divideScalar(distance));
            closeNeighbors++;
          }

          if (distance < cohesionRadius) {
            alignment.add(other.velocity);
            cohesion.add(other.position);
            neighbors++;
          }
        }

        const acceleration = new THREE.Vector3();
        if (closeNeighbors > 0) {
          separation.divideScalar(closeNeighbors).normalize().multiplyScalar(maxSpeed)
            .sub(boid.velocity).clampLength(0, maxForce);
          acceleration.addScaledVector(separation, separationWeight);
        }
        if (neighbors > 0) {
          alignment.divideScalar(neighbors).normalize().multiplyScalar(maxSpeed)
            .sub(boid.velocity).clampLength(0, maxForce);
          cohesion.divideScalar(neighbors).sub(boid.position).normalize()
            .multiplyScalar(maxSpeed).sub(boid.velocity).clampLength(0, maxForce);
          acceleration.addScaledVector(alignment, alignmentWeight);
          acceleration.addScaledVector(cohesion, cohesionWeight);
        }

        acceleration.clampLength(0, maxForce);
        nextVelocities.push(boid.velocity.clone()
          .addScaledVector(acceleration, frameTime)
          .clampLength(0, maxSpeed));
      }

      for (let i = 0; i < boids.length; i++) {
        const boid = boids[i];
        boid.velocity.copy(nextVelocities[i]);
        boid.position.addScaledVector(boid.velocity, frameTime);

        for (const axis of ["x", "y", "z"]) {
          const min = axis === "y" ? 0.6 : -5;
          const max = axis === "y" ? 8 : 5;
          if (boid.position[axis] < min || boid.position[axis] > max) {
            boid.position[axis] = THREE.MathUtils.clamp(boid.position[axis], min, max);
            boid.velocity[axis] *= -1;
          }
        }

        boid.mesh.position.copy(boid.position);
        boid.mesh.quaternion.setFromUnitVectors(up, boid.velocity.clone().normalize());
      }
    },

    dispose() {
      anchor.remove(...boids.map((boid) => boid.mesh));
      geometry.dispose();
      material.dispose();
    }
  };
}
