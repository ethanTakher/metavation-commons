// Brophy Hall (of fame)
// Portraits are saved by board/camera.html in same-origin localStorage on this device.
const PORTRAIT_STORE_KEY = 'brophy-hall-faces-v1';

export function make({ THREE, anchor, hue }) {
  const hueAngle = Math.round(Number.isFinite(hue) ? hue : 188);
  const geometries = new Map();
  const materials = [];
  const meshes = [];
  const textures = [];
  const sections = [];
  const portraitMaterials = [];
  const portraitObjects = [];
  const portraitTextures = [];
  let portraitSignature = null;
  let storageListener = null;
  let portraitChannel = null;
  let portraitPoll = null;

  function boxGeometry(width, height, depth) {
    const key = [width, height, depth].join(",");
    if (!geometries.has(key)) geometries.set(key, new THREE.BoxGeometry(width, height, depth));
    return geometries.get(key);
  }

  // A circular, shallow hemispherical cap gives each portrait a sculpted 3D surface.
  function makeDomeGeometry(radius, depth, radialSegments = 16, tubularSegments = 48) {
    const positions = [0, 0, depth];
    const uvs = [0.5, 0.5];
    const indices = [];
    for (let ring = 1; ring <= radialSegments; ring++) {
      const r = ring / radialSegments;
      for (let segment = 0; segment < tubularSegments; segment++) {
        const angle = (segment / tubularSegments) * Math.PI * 2;
        const x = Math.cos(angle) * r;
        const y = Math.sin(angle) * r;
        positions.push(x * radius, y * radius, depth * Math.sqrt(Math.max(0, 1 - r * r)));
        uvs.push(0.5 + x * 0.5, 0.5 + y * 0.5);
      }
    }
    for (let segment = 0; segment < tubularSegments; segment++) {
      const next = (segment + 1) % tubularSegments;
      indices.push(0, 1 + segment, 1 + next);
    }
    for (let ring = 1; ring < radialSegments; ring++) {
      const innerStart = 1 + (ring - 1) * tubularSegments;
      const outerStart = 1 + ring * tubularSegments;
      for (let segment = 0; segment < tubularSegments; segment++) {
        const next = (segment + 1) % tubularSegments;
        const a = innerStart + segment, b = innerStart + next;
        const c = outerStart + segment, d = outerStart + next;
        indices.push(a, c, b, b, c, d);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();

    // Shade the curved texture directly with vertex colors. MeshBasicMaterial
    // does not respond to scene lights, so this makes the dome read as 3D
    // even in the Commons renderer.
    const normalAttribute = geometry.getAttribute("normal");
    const colors = new Float32Array(normalAttribute.count * 3);
    const lightX = -0.35, lightY = 0.42, lightZ = 0.84;
    for (let i = 0; i < normalAttribute.count; i++) {
      const diffuse = Math.max(0,
        normalAttribute.getX(i) * lightX +
        normalAttribute.getY(i) * lightY +
        normalAttribute.getZ(i) * lightZ
      );
      const shade = 0.56 + 0.44 * diffuse;
      colors[i * 3] = shade;
      colors[i * 3 + 1] = shade;
      colors[i * 3 + 2] = shade;
    }
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    return geometry;
  }
  // A noticeably curved, flattened hemisphere rather than a nearly flat disc.
  const portraitGeometry = makeDomeGeometry(0.61, 0.38, 32, 64);
  geometries.set("portrait-dome", portraitGeometry);
  const domeRingGeometry = new THREE.TorusGeometry(0.645, 0.025, 8, 48);
  geometries.set("portrait-ring", domeRingGeometry);
  const backingGeometry = new THREE.CircleGeometry(0.66, 48);
  geometries.set("portrait-backing", backingGeometry);
  const nameDotGeometry = new THREE.BoxGeometry(0.018, 0.011, 0.011);
  geometries.set("name-dot", nameDotGeometry);

  function makeMaterial(hsl) {
    const material = new THREE.MeshBasicMaterial({
      color: new THREE.Color(hsl),
      transparent: true,
      opacity: 0.005,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    materials.push(material);
    return material;
  }

  function addBox(width, height, depth, x, y, z, material) {
    const mesh = new THREE.Mesh(boxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    anchor.add(mesh);
    meshes.push(mesh);
    return mesh;
  }

  function smoothstep(edge0, edge1, x) {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  }

  // A compact 5x7 bitmap alphabet keeps names readable without importing a font.
  const GLYPHS = {
    A:["01110","10001","10001","11111","10001","10001","10001"],
    B:["11110","10001","10001","11110","10001","10001","11110"],
    C:["01111","10000","10000","10000","10000","10000","01111"],
    D:["11110","10001","10001","10001","10001","10001","11110"],
    E:["11111","10000","10000","11110","10000","10000","11111"],
    F:["11111","10000","10000","11110","10000","10000","10000"],
    G:["01111","10000","10000","10111","10001","10001","01111"],
    H:["10001","10001","10001","11111","10001","10001","10001"],
    I:["11111","00100","00100","00100","00100","00100","11111"],
    J:["00111","00010","00010","00010","10010","10010","01100"],
    K:["10001","10010","10100","11000","10100","10010","10001"],
    L:["10000","10000","10000","10000","10000","10000","11111"],
    M:["10001","11011","10101","10101","10001","10001","10001"],
    N:["10001","11001","10101","10011","10001","10001","10001"],
    O:["01110","10001","10001","10001","10001","10001","01110"],
    P:["11110","10001","10001","11110","10000","10000","10000"],
    Q:["01110","10001","10001","10001","10101","10010","01101"],
    R:["11110","10001","10001","11110","10100","10010","10001"],
    S:["01111","10000","10000","01110","00001","00001","11110"],
    T:["11111","00100","00100","00100","00100","00100","00100"],
    U:["10001","10001","10001","10001","10001","10001","01110"],
    V:["10001","10001","10001","10001","10001","01010","00100"],
    W:["10001","10001","10001","10101","10101","10101","01010"],
    X:["10001","10001","01010","00100","01010","10001","10001"],
    Y:["10001","10001","01010","00100","00100","00100","00100"],
    Z:["11111","00001","00010","00100","01000","10000","11111"],
    0:["01110","10001","10011","10101","11001","10001","01110"],
    1:["00100","01100","00100","00100","00100","00100","01110"],
    2:["01110","10001","00001","00010","00100","01000","11111"],
    3:["11110","00001","00001","01110","00001","00001","11110"],
    4:["00010","00110","01010","10010","11111","00010","00010"],
    5:["11111","10000","10000","11110","00001","00001","11110"],
    6:["01110","10000","10000","11110","10001","10001","01110"],
    7:["11111","00001","00010","00100","01000","01000","01000"],
    8:["01110","10001","10001","01110","10001","10001","01110"],
    9:["01110","10001","10001","01111","00001","00001","01110"],
    "-":["00000","00000","00000","11111","00000","00000","00000"],
    " ":["00000","00000","00000","00000","00000","00000","00000"]
  };

  function addName(name, side, y, z, material) {
    const cleaned = String(name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toUpperCase().replace(/[^A-Z0-9 -]/g, "").slice(0, 12);
    if (!cleaned) return;
    const cell = 0.011;
    const step = cell * 1.2;
    const totalWidth = cleaned.length * 6 * step - step;
    const dots = [];
    for (let c = 0; c < cleaned.length; c++) {
      const glyph = GLYPHS[cleaned[c]] || GLYPHS[" "];
      for (let row = 0; row < 7; row++) {
        for (let col = 0; col < 5; col++) {
          if (glyph[row][col] !== "1") continue;
          const localZ = -totalWidth / 2 + c * 6 * step + col * step;
          const localY = (3 - row) * step;
          dots.push([side * 4.405, y + localY, z + localZ]);
        }
      }
    }
    if (dots.length) {
      const letters = new THREE.InstancedMesh(nameDotGeometry, material, dots.length);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < dots.length; i++) {
        dummy.position.set(dots[i][0], dots[i][1], dots[i][2]);
        dummy.updateMatrix();
        letters.setMatrixAt(i, dummy.matrix);
      }
      letters.instanceMatrix.needsUpdate = true;
      anchor.add(letters);
      portraitObjects.push(letters);
    }
  }

  function addPortrait(portrait, side, z, imageMaterial) {
    if (!portrait || typeof portrait.image !== "string" || !portrait.image.startsWith("data:image/")) return;
    const texture = new THREE.TextureLoader().load(portrait.image);
    if (THREE.SRGBColorSpace) texture.colorSpace = THREE.SRGBColorSpace;
    portraitTextures.push(texture);
    imageMaterial.map = texture;
    imageMaterial.needsUpdate = true;
    portraitMaterials.push(imageMaterial);

    const rotation = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    const portraitGroup = new THREE.Group();
    portraitGroup.position.set(side * 4.405, 3.48, z);
    portraitGroup.rotation.y = rotation;
    anchor.add(portraitGroup);
    portraitObjects.push(portraitGroup);

    // The flat circular backing sits behind the front-facing sculpted dome.
    const backingMaterial = makeMaterial("hsl(" + hueAngle + ", 42%, 24%)");
    portraitMaterials.push(backingMaterial);
    const backing = new THREE.Mesh(backingGeometry, backingMaterial);
    backing.position.set(0, 0, -0.065);
    portraitGroup.add(backing);

    const image = new THREE.Mesh(portraitGeometry, imageMaterial);
    portraitGroup.add(image);

    const ringMaterial = makeMaterial("hsl(" + hueAngle + ", 78%, 78%)");
    portraitMaterials.push(ringMaterial);
    const ring = new THREE.Mesh(domeRingGeometry, ringMaterial);
    portraitGroup.add(ring);

    const labelMaterial = makeMaterial("hsl(" + hueAngle + ", 78%, 88%)");
    portraitMaterials.push(labelMaterial);
    addName(portrait.name, side, 2.54, z, labelMaterial);
  }

  // Six depth slices; each side gets one of the 12 most-recent scans.
  const sectionCount = 6;
  for (let i = 0; i < sectionCount; i++) {
    const z = -4.45 + i * 1.78;
    const floorMat = makeMaterial("hsl(" + hueAngle + ", 82%, 66%)");
    const structureMat = makeMaterial("hsl(" + hueAngle + ", 72%, 72%)");
    const panelMat = makeMaterial("hsl(" + hueAngle + ", 48%, 34%)");
    const frameMat = makeMaterial("hsl(" + hueAngle + ", 88%, 72%)");
    const detailMat = makeMaterial("hsl(" + hueAngle + ", 92%, 82%)");
    sections.push({ materials: [floorMat, structureMat, panelMat, frameMat, detailMat], index: i });

    addBox(8.2, 0.045, 1.62, 0, 0.055, z, floorMat);
    addBox(0.075, 0.035, 1.55, -3.82, 0.095, z, detailMat);
    addBox(0.075, 0.035, 1.55, 3.82, 0.095, z, detailMat);

    addBox(0.18, 6.18, 0.18, -5.18, 3.09, z, structureMat);
    addBox(0.18, 6.18, 0.18, 5.18, 3.09, z, structureMat);
    addBox(10.36, 0.18, 0.18, 0, 6.18, z, structureMat);

  }

  const thresholdMat = makeMaterial("hsl(" + hueAngle + ", 90%, 78%)");
  addBox(8.3, 0.055, 0.10, 0, 0.07, -5.28, thresholdMat);

  // A permanent, clickable scanner kiosk sits just inside the Hall of Fame entrance.
  // Its front faces the entrance (local -Z); flip the screen texture so its lettering reads correctly.
  const kioskGroup = new THREE.Group();
  kioskGroup.position.set(-3.55, 0, -5.34);
  kioskGroup.rotation.y = Math.PI;
  anchor.add(kioskGroup);
  meshes.push(kioskGroup);

  function kioskBox(width, height, depth, x, y, z, material) {
    const mesh = new THREE.Mesh(boxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    kioskGroup.add(mesh);
    return mesh;
  }

  const kioskFrameMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(`hsl(${hueAngle}, 35%, 22%)`) });
  const kioskBaseMaterial = new THREE.MeshBasicMaterial({ color: 0x111b22 });
  materials.push(kioskFrameMaterial, kioskBaseMaterial);
  kioskBox(1.12, 0.16, 0.72, 0, 0.08, 0, kioskBaseMaterial);
  kioskBox(0.20, 1.04, 0.20, 0, 0.66, 0, kioskFrameMaterial);
  kioskBox(1.48, 1.28, 0.18, 0, 1.72, 0, kioskFrameMaterial);

  const screenCanvas = document.createElement('canvas');
  screenCanvas.width = 768;
  screenCanvas.height = 640;
  const screenContext = screenCanvas.getContext('2d');
  screenContext.fillStyle = '#071820';
  screenContext.fillRect(0, 0, 768, 640);
  screenContext.strokeStyle = '#54d6dd';
  screenContext.lineWidth = 9;
  screenContext.strokeRect(12, 12, 744, 616);
  screenContext.textAlign = 'center';
  screenContext.fillStyle = '#d9fbff';
  screenContext.font = '600 30px Arial, sans-serif';
  screenContext.fillText('BROPHY HALL OF FAME', 384, 92);
  screenContext.fillStyle = '#78aeb4';
  screenContext.font = '24px Arial, sans-serif';
  screenContext.fillText('GROUP 11 FACE SCANNER', 384, 145);
  screenContext.fillStyle = '#12aeb9';
  screenContext.fillRect(76, 238, 616, 178);
  screenContext.strokeStyle = '#a8faff';
  screenContext.lineWidth = 5;
  screenContext.strokeRect(76, 238, 616, 178);
  screenContext.fillStyle = '#ffffff';
  screenContext.font = 'bold 46px Arial, sans-serif';
  screenContext.fillText('START FACE SCAN', 384, 315);
  screenContext.font = '24px Arial, sans-serif';
  screenContext.fillText('CLICK TO OPEN CAMERA', 384, 365);
  screenContext.fillStyle = '#83b7bd';
  screenContext.font = '20px Arial, sans-serif';
  screenContext.fillText('Camera access stays on this device', 384, 520);

  const screenTexture = new THREE.CanvasTexture(screenCanvas);
  if (THREE.SRGBColorSpace) screenTexture.colorSpace = THREE.SRGBColorSpace;
  screenTexture.wrapS = THREE.RepeatWrapping;
  screenTexture.repeat.x = -1;
  screenTexture.offset.x = 1;
  textures.push(screenTexture);
  const screenMaterial = new THREE.MeshBasicMaterial({ map: screenTexture, side: THREE.DoubleSide });
  materials.push(screenMaterial);
  const screenGeometry = new THREE.PlaneGeometry(1.30, 1.08);
  geometries.set('scanner-kiosk-screen', screenGeometry);
  const screen = new THREE.Mesh(screenGeometry, screenMaterial);
  screen.position.set(0, 1.72, 0.096);
  screen.userData.commonsAction = 'start-face-scan';
  kioskGroup.add(screen);

  function clearPortraits() {
    for (const object of portraitObjects) anchor.remove(object);
    portraitObjects.length = 0;
    for (const material of portraitMaterials) {
      material.dispose();
      const index = materials.indexOf(material);
      if (index >= 0) materials.splice(index, 1);
    }
    portraitMaterials.length = 0;
    for (const texture of portraitTextures) texture.dispose();
    portraitTextures.length = 0;
  }

  function syncPortraits() {
    let records = [];
    try {
      const parsed = typeof localStorage === 'undefined' ? [] :
        JSON.parse(localStorage.getItem(PORTRAIT_STORE_KEY) || '[]');
      if (Array.isArray(parsed)) records = parsed.filter(p =>
        p && typeof p.name === 'string' &&
        typeof p.image === 'string' && p.image.startsWith('data:image/')
      ).slice(0, 12);
    } catch (error) { records = []; }

    const signature = records.map(p =>
      [p.name, p.created || '', p.image.length, p.image.slice(0, 48), p.image.slice(-48)].join(':')
    ).join('|');
    if (signature === portraitSignature) return;
    portraitSignature = signature;
    clearPortraits();

    records.forEach((portrait, index) => {
      const sectionIndex = Math.floor(index / 2);
      const side = index % 2 === 0 ? -1 : 1;
      const z = -4.45 + sectionIndex * 1.78;
      const imageMaterial = new THREE.MeshBasicMaterial({
        color: 0xffffff, vertexColors: true, transparent: true,
        opacity: 0.005, depthWrite: false, side: THREE.DoubleSide
      });
      materials.push(imageMaterial);
      addPortrait(portrait, side, z, imageMaterial);
    });
  }

  syncPortraits();
  if (typeof window !== 'undefined' && window.addEventListener) {
    storageListener = event => {
      if (event.key === PORTRAIT_STORE_KEY || event.key === null) syncPortraits();
    };
    window.addEventListener('storage', storageListener);
  }
  if (typeof BroadcastChannel === 'function') {
    portraitChannel = new BroadcastChannel(PORTRAIT_STORE_KEY);
    portraitChannel.addEventListener('message', syncPortraits);
  }
  // Poll as a fallback for browsers that do not deliver cross-tab notifications reliably.
  portraitPoll = setInterval(syncPortraits, 1500);

  return {
    update(value) {
      const progress = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
      for (const section of sections) {
        const start = 0.02 + section.index * 0.16;
        const end = Math.min(1, start + 0.18);
        const reveal = smoothstep(start, end, progress);
        const opacity = 0.005 + 0.995 * reveal;
        for (const material of section.materials) {
          material.opacity = opacity;
          material.depthWrite = reveal >= 0.999;
        }
      }

      // The actual face photographs and their tiny labels appear only at 1.0.
      const portraitsReveal = smoothstep(0.995, 1, progress);
      for (const material of portraitMaterials) {
        material.opacity = 0.005 + 0.995 * portraitsReveal;
        material.depthWrite = portraitsReveal >= 0.999;
      }
      thresholdMat.opacity = 0.005 + 0.45 * smoothstep(0, 0.18, progress);
    },

    dispose() {
      if (storageListener && typeof window !== 'undefined') window.removeEventListener('storage', storageListener);
      if (portraitChannel) { portraitChannel.removeEventListener('message', syncPortraits); portraitChannel.close(); }
      if (portraitPoll !== null) clearInterval(portraitPoll);
      clearPortraits();
      for (const mesh of meshes) anchor.remove(mesh);
      for (const material of materials) material.dispose();
      for (const texture of textures) texture.dispose();
      for (const geometry of geometries.values()) geometry.dispose();
      geometries.clear();
    }
  };
}