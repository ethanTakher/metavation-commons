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
  const settings = {
    count: 400,
    separation: 2.1,
    alignment: 1.7,
    cohesion: 1.0,
    neighborhood: 5.3,
    speed: 10,
    wander: 2.0,
    sharedFlight: 0.6,
    edgeAvoidance: 1.5,
    palette: 4
  };
  const maxForce = 8;
  const separationRadius = 0.85;
  const up = new THREE.Vector3(0, 1, 0);
  const flightDirection = new THREE.Vector3();
  const blobCenter = new THREE.Vector3(0, 4, 0);
  const anchorWorldQuaternion = new THREE.Quaternion();
  anchor.getWorldQuaternion(anchorWorldQuaternion);
  const anchorInverseQuaternion = anchorWorldQuaternion.invert();
  const boids = [];
  let currentBlend = 0;
  let elapsed = 0;
  let seed = 1;
  const baseHue = ((hue % 360) + 360) % 360 / 360;

  function createFeatherGeometry() {
    const segments = 28;
    const positions = [];
    const uvs = [];
    const indices = [];

    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const y = (t - 0.5) * 0.54;
      const centerX = Math.sin(t * Math.PI) * 0.018;
      const width = Math.pow(Math.sin(t * Math.PI), 0.72) * 0.17;
      const ridge = Math.sin(t * Math.PI) * 0.022;
      positions.push(
        centerX - width, y, 0,
        centerX, y, ridge,
        centerX + width, y, 0
      );
      uvs.push(0, t, 0.5, t, 1, t);
    }

    for (let i = 0; i < segments; i++) {
      const row = i * 3;
      const next = row + 3;
      indices.push(
        row, row + 1, next,
        row + 1, next + 1, next,
        row + 1, row + 2, next + 1,
        row + 2, next + 2, next + 1
      );
    }

    const feather = new THREE.BufferGeometry();
    feather.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    feather.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    feather.setIndex(indices);
    feather.computeVertexNormals();
    return feather;
  }

  const geometry = createFeatherGeometry();

  function random() {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  function hueForSpeed(speedRatio) {
    switch (settings.palette) {
      case 0:
        return 0.015 + baseHue * 0.08 + speedRatio * 0.18;
      case 1:
        return 0.48 + baseHue * 0.12 + speedRatio * 0.25;
      case 2:
        return (baseHue + speedRatio * 0.5) % 1;
      case 3:
        return (baseHue + 0.25 + speedRatio * 0.45) % 1;
      case 4:
        return (baseHue + speedRatio * 0.8) % 1;
      case 5:
        return (0.78 + speedRatio * 0.32) % 1;
      case 6:
        return 0.22 + speedRatio * 0.24;
      case 7:
        return 0.48 + speedRatio * 0.24;
      case 8:
        return 0.82 + speedRatio * 0.26;
      default:
        return 0.3 + speedRatio * 0.4;
    }
  }

  function setBoidColor(boid) {
    const rawRatio = THREE.MathUtils.clamp(boid.colorSpeed / settings.speed, 0, 1);
    const speedRatio = Math.pow(rawRatio, 0.6);
    boid.material.color.setHSL(hueForSpeed(speedRatio), 0.98, 0.48 + speedRatio * 0.14);
  }

  function addBoid() {
    const angle = random() * Math.PI * 2;
    const radius = Math.sqrt(random()) * 4.2;
    const position = new THREE.Vector3(
      Math.cos(angle) * radius,
      2 + random() * 5,
      Math.sin(angle) * radius
    );
    const velocity = new THREE.Vector3(
      random() - 0.5,
      (random() - 0.5) * 0.5,
      random() - 0.5
    );
    velocity.normalize().multiplyScalar(2.5 + random());
    const colorSpeed = velocity.length();
    const material = new THREE.MeshBasicMaterial({
      color: new THREE.Color(`hsl(${hue}, 90%, 60%)`),
      transparent: true,
      opacity: 0.06,
      side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(geometry, material);
    const targetQuaternion = new THREE.Quaternion().setFromUnitVectors(up, velocity.clone().normalize());
    mesh.position.copy(position);
    mesh.quaternion.copy(targetQuaternion);
    anchor.add(mesh);
    const boid = {
      mesh,
      material,
      targetQuaternion,
      position,
      velocity,
      wanderPhase: random() * Math.PI * 2,
      colorSpeed,
      acceleration: new THREE.Vector3(),
      nextVelocity: new THREE.Vector3(),
      cameraPosition: new THREE.Vector3(),
      meshWorldPosition: new THREE.Vector3(),
      viewDirection: new THREE.Vector3(),
      forwardDirection: new THREE.Vector3(),
      faceNormal: new THREE.Vector3(),
      faceRight: new THREE.Vector3(),
      faceMatrix: new THREE.Matrix4(),
      faceQuaternion: new THREE.Quaternion(),
      savedQuaternion: new THREE.Quaternion()
    };
    boid.faceQuaternion.copy(mesh.quaternion);
    mesh.onBeforeRender = (_renderer, _scene, camera) => {
      mesh.getWorldPosition(boid.meshWorldPosition);
      camera.getWorldPosition(boid.cameraPosition);
      boid.viewDirection.subVectors(boid.cameraPosition, boid.meshWorldPosition)
        .applyQuaternion(anchorInverseQuaternion)
        .normalize();
      boid.forwardDirection.copy(boid.velocity).normalize();
      boid.faceNormal.copy(boid.viewDirection)
        .addScaledVector(boid.forwardDirection, -boid.viewDirection.dot(boid.forwardDirection));
      if (boid.faceNormal.lengthSq() < 0.0001) {
        boid.faceNormal.set(0, 0, 1);
        if (Math.abs(boid.forwardDirection.z) > 0.9) boid.faceNormal.set(1, 0, 0);
        boid.faceNormal.addScaledVector(boid.forwardDirection, -boid.faceNormal.dot(boid.forwardDirection));
      }
      boid.faceNormal.normalize();
      boid.faceRight.crossVectors(boid.forwardDirection, boid.faceNormal).normalize();
      boid.faceNormal.crossVectors(boid.faceRight, boid.forwardDirection).normalize();
      boid.faceMatrix.makeBasis(boid.faceRight, boid.forwardDirection, boid.faceNormal);

      boid.savedQuaternion.copy(mesh.quaternion);
      boid.faceQuaternion.setFromRotationMatrix(boid.faceMatrix);
      mesh.quaternion.copy(boid.faceQuaternion);
      mesh.updateMatrix();
      mesh.updateMatrixWorld(true);
    };
    mesh.onAfterRender = () => {
      mesh.quaternion.copy(boid.savedQuaternion);
      mesh.updateMatrix();
      mesh.updateMatrixWorld(true);
    };
    boids.push(boid);
    setBoidColor(boid);
  }

  function setPopulation(count) {
    while (boids.length < count) addBoid();
    while (boids.length > count) {
      const boid = boids.pop();
      anchor.remove(boid.mesh);
      boid.material.dispose();
    }
  }

  setPopulation(settings.count);

  return {
    update(value, dt) {
      const frameTime = Math.min(Math.max(dt, 0), 0.05);
      elapsed += frameTime;
      const targetBlend = THREE.MathUtils.clamp(value, 0, 1);
      currentBlend += (targetBlend - currentBlend) * (1 - Math.exp(-16 * frameTime));
      const blobAmount = currentBlend;
      const activity = 1 - 0.92 * blobAmount;
      const maxSpeed = settings.speed * activity;
      const neighborhoodSquared = settings.neighborhood * settings.neighborhood;
      const separationSquared = separationRadius * separationRadius;
      const steering = new THREE.Vector3();
      const direction = new THREE.Vector3();
      const edgeMargin = 1.4;
      const opacity = 0.78;
      flightDirection.set(
        Math.cos(elapsed * 0.17),
        Math.sin(elapsed * 0.11) * 0.25,
        Math.sin(elapsed * 0.13)
      ).normalize();

      for (let i = 0; i < boids.length; i++) {
        const boid = boids[i];
        let separateX = 0, separateY = 0, separateZ = 0;
        let alignX = 0, alignY = 0, alignZ = 0;
        let centerX = 0, centerY = 0, centerZ = 0;
        let neighborCount = 0, closeCount = 0;

        for (let j = 0; j < boids.length; j++) {
          if (i === j) continue;

          const other = boids[j];
          const dx = boid.position.x - other.position.x;
          const dy = boid.position.y - other.position.y;
          const dz = boid.position.z - other.position.z;
          const distanceSquared = dx * dx + dy * dy + dz * dz;
          if (distanceSquared === 0) continue;

          if (distanceSquared < separationSquared) {
            const inverseDistanceSquared = 1 / distanceSquared;
            separateX += dx * inverseDistanceSquared;
            separateY += dy * inverseDistanceSquared;
            separateZ += dz * inverseDistanceSquared;
            closeCount++;
          }

          if (distanceSquared < neighborhoodSquared) {
            alignX += other.velocity.x;
            alignY += other.velocity.y;
            alignZ += other.velocity.z;
            centerX += other.position.x;
            centerY += other.position.y;
            centerZ += other.position.z;
            neighborCount++;
          }
        }

        const acceleration = boid.acceleration.set(0, 0, 0);
        if (closeCount > 0) {
          steering.set(separateX, separateY, separateZ).normalize().multiplyScalar(maxSpeed)
            .sub(boid.velocity).clampLength(0, maxForce);
          acceleration.addScaledVector(steering, settings.separation);
        }
        if (neighborCount > 0) {
          steering.set(alignX, alignY, alignZ).normalize().multiplyScalar(maxSpeed)
            .sub(boid.velocity).clampLength(0, maxForce);
          acceleration.addScaledVector(steering, settings.alignment);
          steering.set(
            centerX / neighborCount - boid.position.x,
            centerY / neighborCount - boid.position.y,
            centerZ / neighborCount - boid.position.z
          ).normalize().multiplyScalar(maxSpeed).sub(boid.velocity).clampLength(0, maxForce);
          acceleration.addScaledVector(steering, settings.cohesion);
        }

        const phase = boid.wanderPhase;
        const roaming = 1 - blobAmount;
        acceleration.x += Math.sin(elapsed * 0.73 + phase) * settings.wander * roaming;
        acceleration.y += Math.sin(elapsed * 0.51 + phase * 1.9) * settings.wander * 0.35 * roaming;
        acceleration.z += Math.cos(elapsed * 0.67 + phase * 0.73) * settings.wander * roaming;

        steering.copy(flightDirection).multiplyScalar(maxSpeed)
          .sub(boid.velocity).clampLength(0, maxForce);
        acceleration.addScaledVector(steering, settings.sharedFlight * roaming);

        if (blobAmount > 0) {
          steering.subVectors(blobCenter, boid.position).normalize()
            .multiplyScalar(maxSpeed).sub(boid.velocity).clampLength(0, maxForce);
          acceleration.addScaledVector(steering, blobAmount * 5);
        }

        const edgeX = boid.position.x < -5 + edgeMargin
          ? (-5 + edgeMargin - boid.position.x) / edgeMargin
          : boid.position.x > 5 - edgeMargin
            ? (5 - edgeMargin - boid.position.x) / edgeMargin
            : 0;
        const edgeY = boid.position.y < 0.6 + edgeMargin
          ? (0.6 + edgeMargin - boid.position.y) / edgeMargin
          : boid.position.y > 8 - edgeMargin
            ? (8 - edgeMargin - boid.position.y) / edgeMargin
            : 0;
        const edgeZ = boid.position.z < -5 + edgeMargin
          ? (-5 + edgeMargin - boid.position.z) / edgeMargin
          : boid.position.z > 5 - edgeMargin
            ? (5 - edgeMargin - boid.position.z) / edgeMargin
            : 0;
        if (settings.edgeAvoidance > 0 && edgeX * edgeX + edgeY * edgeY + edgeZ * edgeZ > 0) {
          steering.set(edgeX, edgeY, edgeZ).normalize().multiplyScalar(maxSpeed)
            .sub(boid.velocity).clampLength(0, maxForce);
          acceleration.addScaledVector(steering, settings.edgeAvoidance);
        }

        acceleration.clampLength(0, maxForce);
        boid.nextVelocity.copy(boid.velocity)
          .addScaledVector(acceleration, frameTime)
          .clampLength(0, maxSpeed);
      }

      for (const boid of boids) {
        boid.velocity.copy(boid.nextVelocity);
        boid.position.addScaledVector(boid.velocity, frameTime);
        boid.colorSpeed += (boid.velocity.length() - boid.colorSpeed) * (1 - Math.exp(-12 * frameTime));
        setBoidColor(boid);
        boid.material.opacity = opacity;
        const horizontalDistance = Math.hypot(boid.position.x, boid.position.z);
        if (horizontalDistance > 5.8) {
          const normalX = boid.position.x / horizontalDistance;
          const normalZ = boid.position.z / horizontalDistance;
          boid.position.x = normalX * 5.8;
          boid.position.z = normalZ * 5.8;
          const outwardSpeed = boid.velocity.x * normalX + boid.velocity.z * normalZ;
          if (outwardSpeed > 0) {
            boid.velocity.x -= outwardSpeed * 1.5 * normalX;
            boid.velocity.z -= outwardSpeed * 1.5 * normalZ;
          }
        }
        if (boid.position.y < 0.2 || boid.position.y > 13.8) {
          boid.position.y = THREE.MathUtils.clamp(boid.position.y, 0.2, 13.8);
          if ((boid.position.y === 0.2 && boid.velocity.y < 0) || (boid.position.y === 13.8 && boid.velocity.y > 0)) {
            boid.velocity.y *= -0.5;
          }
        }

        boid.mesh.position.copy(boid.position);
        if (boid.velocity.lengthSq() > 0.0001) {
          direction.copy(boid.velocity).normalize();
          boid.targetQuaternion.setFromUnitVectors(up, direction);
          boid.mesh.quaternion.slerp(boid.targetQuaternion, 1 - Math.exp(-14 * frameTime));
        }
      }
    },

    dispose() {
      anchor.remove(...boids.map((boid) => boid.mesh));
      for (const boid of boids) boid.material.dispose();
      geometry.dispose();
    }
  };
}
