export function make({ THREE, anchor, hue }) {
  if (!THREE || !anchor || typeof anchor.add !== 'function') {
    throw new TypeError('make requires the sandbox THREE namespace and an Object3D anchor.');
  }

  const hueDegrees = Number.isFinite(Number(hue))
    ? ((Number(hue) % 360) + 360) % 360
    : 190;
  const piece = new THREE.Group();
  piece.name = 'Snake-Portal';

  const accent = new THREE.Color(`hsl(${hueDegrees}, 72%, 58%)`);
  const deepAccent = accent.clone().multiplyScalar(0.28);
  const serpentColor = new THREE.Color('#3f9f55');
  const snakePatternColor = new THREE.Color('#79c66b');

  const transparent = (color, opacity = 1) => new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false
  });

  const portal = new THREE.Group();
  portal.position.y = 2.35;
  piece.add(portal);

  const field = new THREE.Mesh(
    new THREE.CircleGeometry(1.55, 96),
    transparent(deepAccent, 0.94)
  );
  field.position.z = -0.16;
  field.scale.setScalar(1.08);
  portal.add(field);

  const rippleMaterials = [];
  const ripples = [];
  for (const [index, radius] of [0.72, 1.12, 1.48].entries()) {
    const rippleMaterial = transparent(accent, 0.28);
    rippleMaterials.push(rippleMaterial);
    const ripple = new THREE.Mesh(
      new THREE.TorusGeometry(radius, index === 2 ? 0.025 : 0.018, 8, 128),
      rippleMaterial
    );
    ripple.position.z = -0.12 + index * 0.03;
    portal.add(ripple);
    ripples.push(ripple);
  }

  const rimMaterial = transparent(accent, 0.9);
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(1.58, 0.06, 12, 128),
    rimMaterial
  );
  rim.position.z = 0.12;
  portal.add(rim);

  const serpent = new THREE.Group();
  serpent.position.z = 0.15;
  portal.add(serpent);

  const coilPoints = [];
  for (let index = 0; index <= 96; index += 1) {
    const progress = index / 96;
    const angle = 1.25 + progress * Math.PI * 3.15;
    const radius = 1.42 - progress * 0.18;
    coilPoints.push(new THREE.Vector3(
      Math.cos(angle) * radius,
      Math.sin(angle) * radius,
      0.08 * Math.sin(progress * Math.PI * 4)
    ));
  }

  const coilCurve = new THREE.CatmullRomCurve3(coilPoints, false, 'centripetal');
  const bodyRadiusAt = (progress) =>
    0.045 + 0.17 * THREE.MathUtils.smoothstep(progress, 0, 0.18);
  const coilGeometry = createTube(THREE, coilCurve, 160, 12, bodyRadiusAt);
  const bodyMaterial = transparent(serpentColor, 0.92);
  const body = new THREE.Mesh(coilGeometry, bodyMaterial);
  serpent.add(body);

  const bandGeometry = new THREE.TorusGeometry(1, 0.075, 6, 12);
  const bandMaterial = transparent(deepAccent.clone().lerp(accent, 0.48), 0.9);
  const scaleGeometry = new THREE.SphereGeometry(1, 10, 8);
  const scaleMaterial = transparent(serpentColor.clone().lerp(accent, 0.24), 0.96);
  for (let index = 0; index < 36; index += 1) {
    const progress = 0.12 + (index / 35) * 0.84;
    const center = coilCurve.getPointAt(progress);
    const tangent = coilCurve.getTangentAt(progress);
    const band = new THREE.Mesh(bandGeometry, bandMaterial);
    band.position.copy(center);
    band.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tangent);
    band.scale.setScalar(bodyRadiusAt(progress));
    serpent.add(band);

    const scale = new THREE.Mesh(scaleGeometry, scaleMaterial);
    scale.position.set(center.x, center.y, center.z + bodyRadiusAt(progress) * 0.96);
    scale.rotation.z = Math.atan2(tangent.y, tangent.x);
    scale.scale.set(0.105, 0.072, 0.035);
    serpent.add(scale);
  }

  const headMaterial = transparent(serpentColor.clone().lerp(new THREE.Color('#d2c68a'), 0.38), 0.96);
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.25, 20, 14),
    headMaterial
  );
  head.scale.set(1.45, 0.82, 0.92);
  head.position.copy(coilPoints[0]);
  head.position.y += 0.04;
  serpent.add(head);

  const snoutMaterial = transparent(snakePatternColor, 0.96);
  const snout = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 16, 10),
    snoutMaterial
  );
  snout.scale.set(1.15, 0.72, 0.72);
  snout.position.set(head.position.x - 0.16, head.position.y - 0.01, 0.19);
  serpent.add(snout);

  const eyeMaterial = transparent('#d9c95c', 1);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 12, 8),
      eyeMaterial
    );
    eye.position.set(
      head.position.x - 0.08,
      head.position.y + side * 0.075,
      0.23
    );
    serpent.add(eye);

    const pupil = new THREE.Mesh(
      new THREE.SphereGeometry(0.018, 8, 6),
      transparent('#172016', 1)
    );
    pupil.position.set(eye.position.x - 0.025, eye.position.y, 0.275);
    pupil.scale.y = 1.8;
    serpent.add(pupil);
  }

  anchor.add(piece);

  const allFadingMaterials = [
    field.material,
    ...rippleMaterials,
    rimMaterial,
    bodyMaterial,
    bandMaterial,
    scaleMaterial,
    headMaterial,
    snoutMaterial,
    eyeMaterial
  ];

  let portalSpinAngle = 0;
  let serpentSpinAngle = 0;

  return {
    update(value, dt, time) {
      const amount = THREE.MathUtils.clamp(Number(value) || 0, 0, 1);
      const spinSpeed = 0.12 + Math.pow(amount, 1.7) * 4.5;
      const delta = THREE.MathUtils.clamp(Number(dt) || 0, 0, 0.1);
      portalSpinAngle += spinSpeed * delta;
      serpentSpinAngle -= (0.08 + amount * 0.75) * delta;
      const breathing = 1 + Math.sin(time * (0.8 + amount * 1.8)) * 0.018 * amount;

      piece.visible = true;
      piece.scale.setScalar(breathing);
      piece.rotation.y = Math.sin(time * 0.18) * 0.08 * amount;
      portal.rotation.z = portalSpinAngle;
      serpent.rotation.z =
        serpentSpinAngle +
        Math.sin(time * (0.28 + amount * 0.7)) * 0.035 * amount;
      head.rotation.z = Math.sin(time * 1.1) * 0.08 * amount;
      rim.scale.setScalar(1 + amount * 0.025);

      for (const [index, ripple] of ripples.entries()) {
        ripple.rotation.z =
          index * amount * 0.22 +
          time * (0.08 + index * 0.025) * amount;
        ripple.scale.setScalar(0.94 + amount * 0.06 +
          Math.sin(time * (0.7 + index * 0.18) + index) * 0.012 * amount);
      }

      for (const material of allFadingMaterials) {
        material.opacity = 0.045 + amount * 0.955;
      }

      anchor.userData.light = amount * 0.8;
      anchor.userData.lightY = 3.2 + amount * 0.8;
    },

    dispose() {
      piece.removeFromParent();
      coilGeometry.dispose();
      bandGeometry.dispose();
      scaleGeometry.dispose();
      bandMaterial.dispose();
      scaleMaterial.dispose();
      snoutMaterial.dispose();
    }
  };
}

function createTube(THREE, curve, tubularSegments, radialSegments, radiusAt) {
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let segment = 0; segment <= tubularSegments; segment += 1) {
    const progress = segment / tubularSegments;
    const center = curve.getPointAt(progress);
    const radius = radiusAt(progress);

    for (let side = 0; side <= radialSegments; side += 1) {
      const angle = (side / radialSegments) * Math.PI * 2;
      const vertex = center.clone()
        .addScaledVector(frames.normals[segment], radius * Math.cos(angle))
        .addScaledVector(frames.binormals[segment], radius * Math.sin(angle));
      positions.push(vertex.x, vertex.y, vertex.z);
      uvs.push(progress, side / radialSegments);
    }
  }

  for (let segment = 0; segment < tubularSegments; segment += 1) {
    for (let side = 0; side < radialSegments; side += 1) {
      const first = segment * (radialSegments + 1) + side;
      const next = first + radialSegments + 1;
      indices.push(first, first + 1, next, next, first + 1, next + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
