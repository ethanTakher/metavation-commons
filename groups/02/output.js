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
    count: 64,
    separation: 1.8,
    alignment: 1.6,
    cohesion: 1.2,
    neighborhood: 3.2,
    speed: 6
  };
  const maxForce = 8;
  const separationRadius = 0.85;
  const up = new THREE.Vector3(0, 1, 0);
  const boids = [];
  let currentBlend = 0;
  let seed = 1;
  const geometry = new THREE.ConeGeometry(0.12, 0.38, 5);
  const material = new THREE.MeshBasicMaterial({
    color: new THREE.Color(`hsl(${hue}, 90%, 60%)`),
    transparent: true,
    opacity: 0.06
  });

  function random() {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  function addBoid() {
    const index = boids.length;
    const angle = index * 2.399963;
    const radius = 1.2 + Math.sqrt(index / 80) * 2.6;
    const mesh = new THREE.Mesh(geometry, material);
    const position = new THREE.Vector3(
      Math.cos(angle) * radius,
      2 + random() * 5,
      Math.sin(angle) * radius
    );
    const velocity = new THREE.Vector3(
      -Math.sin(angle) + (random() - 0.5) * 0.3,
      (random() - 0.5) * 0.25,
      Math.cos(angle) + (random() - 0.5) * 0.3
    );
    velocity.normalize().multiplyScalar(2.5 + random());
    mesh.position.copy(position);
    anchor.add(mesh);
    boids.push({ mesh, position, velocity, nextVelocity: new THREE.Vector3() });
  }

  function setPopulation(count) {
    while (boids.length < count) addBoid();
    while (boids.length > count) {
      const boid = boids.pop();
      anchor.remove(boid.mesh);
    }
  }

  let controlPanel = null;
  let styleElement = null;
  const controlInputs = [];

  function addControl(parent, key, label, min, max, step, format = value => value) {
    const wrapper = document.createElement("div");
    wrapper.className = "boid-control";
    const heading = document.createElement("label");
    const id = `boid-control-${key}`;
    heading.htmlFor = id;
    const name = document.createElement("span");
    name.textContent = label;
    const output = document.createElement("output");
    const input = document.createElement("input");
    input.id = id;
    input.type = "range";
    input.min = min;
    input.max = max;
    input.step = step;
    input.value = settings[key];
    input.setAttribute("aria-label", label);
    output.value = format(settings[key]);
    heading.append(name, output);
    wrapper.append(heading, input);
    parent.appendChild(wrapper);

    const onInput = () => {
      const value = Number(input.value);
      output.value = format(value);
      if (key === "count") setPopulation(value);
      else settings[key] = value;
    };
    input.addEventListener("input", onInput);
    controlInputs.push({ input, onInput });
  }

  if (typeof document !== "undefined") {
    const panel = document.getElementById("panel");
    if (panel) {
      styleElement = document.createElement("style");
      styleElement.textContent = `
        #boid-controls { display:grid; grid-template-columns:repeat(auto-fit,minmax(170px,1fr)); gap:6px 16px; margin:6px 0 10px; }
        #boid-controls .boid-control { min-width:0; }
        #boid-controls label { display:flex; justify-content:space-between; gap:8px; margin-bottom:2px; color:var(--dim,#aaa); font-size:12px; }
        #boid-controls output { color:var(--acc,#fff); font-variant-numeric:tabular-nums; }
        #boid-controls input { width:100%; margin:0; }
      `;
      document.head.appendChild(styleElement);
      controlPanel = document.createElement("section");
      controlPanel.id = "boid-controls";
      controlPanel.setAttribute("aria-label", "Flock controls");
      addControl(controlPanel, "count", "Boids", 24, 80, 1, value => String(value));
      addControl(controlPanel, "separation", "Separation", 0, 3, 0.1, value => `${value.toFixed(1)}x`);
      addControl(controlPanel, "alignment", "Alignment", 0, 3, 0.1, value => `${value.toFixed(1)}x`);
      addControl(controlPanel, "cohesion", "Cohesion", 0, 3, 0.1, value => `${value.toFixed(1)}x`);
      addControl(controlPanel, "neighborhood", "Neighbor range", 2, 6, 0.1, value => `${value.toFixed(1)} ft`);
      addControl(controlPanel, "speed", "Top speed", 2, 10, 0.5, value => `${value.toFixed(1)} ft/s`);
      const mainSlider = panel.querySelector(".row");
      panel.insertBefore(controlPanel, mainSlider || null);
    }
  }

  setPopulation(settings.count);

  return {
    update(value, dt) {
      const frameTime = Math.min(Math.max(dt, 0), 0.05);
      const targetBlend = THREE.MathUtils.clamp(value, 0, 1);
      currentBlend += (targetBlend - currentBlend) * (1 - Math.exp(-16 * frameTime));
      const activity = 0.08 + 0.92 * currentBlend;
      const maxSpeed = settings.speed * activity;
      const neighborhoodSquared = settings.neighborhood * settings.neighborhood;
      const separationSquared = separationRadius * separationRadius;
      const steering = new THREE.Vector3();
      const direction = new THREE.Vector3();
      material.opacity = THREE.MathUtils.lerp(0.06, 0.78, currentBlend);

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

        const acceleration = new THREE.Vector3();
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

        acceleration.clampLength(0, maxForce);
        boid.nextVelocity.copy(boid.velocity)
          .addScaledVector(acceleration, frameTime * activity)
          .clampLength(0, maxSpeed);
      }

      for (const boid of boids) {
        boid.velocity.copy(boid.nextVelocity);
        boid.position.addScaledVector(boid.velocity, frameTime * activity);
        for (const axis of ["x", "y", "z"]) {
          const min = axis === "y" ? 0.6 : -5;
          const max = axis === "y" ? 8 : 5;
          if (boid.position[axis] < min || boid.position[axis] > max) {
            boid.position[axis] = THREE.MathUtils.clamp(boid.position[axis], min, max);
            boid.velocity[axis] *= -1;
          }
        }

        boid.mesh.position.copy(boid.position);
        if (boid.velocity.lengthSq() > 0.0001) {
          direction.copy(boid.velocity).normalize();
          boid.mesh.quaternion.setFromUnitVectors(up, direction);
        }
      }
    },

    dispose() {
      anchor.remove(...boids.map((boid) => boid.mesh));
      for (const { input, onInput } of controlInputs) input.removeEventListener("input", onInput);
      if (controlPanel) controlPanel.remove();
      if (styleElement) styleElement.remove();
      geometry.dispose();
      material.dispose();
    }
  };
}
