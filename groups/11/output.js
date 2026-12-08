// Brophy Hall (of fame)
// One input: face-scan progress from 0 to 1.
// The Commons camera/bench pipeline supplies the value; this file only draws
// the piece. As the scan advances, the gallery appears from the entrance back.

export function make({ THREE, anchor, hue }) {
  const hueAngle = Math.round(Number.isFinite(hue) ? hue : 188);

  // All fading is opacity. At zero the gallery leaves only a trace; at one
  // every section is fully visible. The room supplies its own station light.
  const geometries = new Map();
  const materials = [];
  const meshes = [];
  const sections = [];

  function boxGeometry(width, height, depth) {
    const key = [width, height, depth].join(",");
    if (!geometries.has(key)) {
      geometries.set(key, new THREE.BoxGeometry(width, height, depth));
    }
    return geometries.get(key);
  }

  const headGeometry = new THREE.SphereGeometry(1, 18, 14);
  geometries.set("portrait-sphere", headGeometry);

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

  function addPortraitShape(scaleX, scaleY, scaleZ, x, y, z, material) {
    const mesh = new THREE.Mesh(headGeometry, material);
    mesh.scale.set(scaleX, scaleY, scaleZ);
    mesh.position.set(x, y, z);
    anchor.add(mesh);
    meshes.push(mesh);
    return mesh;
  }

  function smoothstep(edge0, edge1, x) {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  }

  // Six portals create a long perspective corridor without exceeding the
  // Commons station's 12 x 12 foot floor boundary or 14 foot height limit.
  const sectionCount = 6;
  for (let i = 0; i < sectionCount; i++) {
    const z = -4.45 + i * 1.78;

    // Each depth slice owns its materials so it can appear independently.
    const floorMat = makeMaterial("hsl(" + hueAngle + ", 82%, 66%)");
    const structureMat = makeMaterial("hsl(" + hueAngle + ", 72%, 72%)");
    const panelMat = makeMaterial("hsl(" + hueAngle + ", 48%, 48%)");
    const frameMat = makeMaterial("hsl(" + hueAngle + ", 88%, 72%)");
    const portraitMat = makeMaterial("hsl(" + (hueAngle + 14) + ", 24%, 88%)");
    const detailMat = makeMaterial("hsl(" + hueAngle + ", 92%, 82%)");

    const sectionMaterials = [
      floorMat, structureMat, panelMat, frameMat, portraitMat, detailMat
    ];
    sections.push({ materials: sectionMaterials, index: i });

    // A floor tile and two thin guide strips make the depth progression clear.
    addBox(8.2, 0.045, 1.62, 0, 0.055, z, floorMat);
    addBox(0.075, 0.035, 1.55, -3.82, 0.095, z, detailMat);
    addBox(0.075, 0.035, 1.55, 3.82, 0.095, z, detailMat);

    // Portal: two columns and a lintel. The repeating portals make the
    // distance into the hall legible as more of the scan is completed.
    addBox(0.18, 6.18, 0.18, -5.18, 3.09, z, structureMat);
    addBox(0.18, 6.18, 0.18, 5.18, 3.09, z, structureMat);
    addBox(10.36, 0.18, 0.18, 0, 6.18, z, structureMat);

    // A portrait panel on each wall. The simple busts are placeholders for
    // portraits in this scalar-only Commons piece; no face image is passed in.
    for (const side of [-1, 1]) {
      const wallX = side * 4.62;
      const frontX = side * 4.47;
      const portraitX = side * 4.27;

      addBox(0.12, 2.55, 1.22, wallX, 3.20, z, panelMat);

      // Frame edges.
      addBox(0.13, 2.68, 0.075, frontX, 3.20, z - 0.625, frameMat);
      addBox(0.13, 2.68, 0.075, frontX, 3.20, z + 0.625, frameMat);
      addBox(0.13, 0.075, 1.32, frontX, 4.53, z, frameMat);
      addBox(0.13, 0.075, 1.32, frontX, 1.87, z, frameMat);

      // Stylized head, neck, and shoulders.
      addPortraitShape(0.19, 0.32, 0.245, portraitX, 3.72, z, portraitMat);
      addBox(0.13, 0.23, 0.17, portraitX, 3.20, z, portraitMat);
      addPortraitShape(0.19, 0.38, 0.43, portraitX, 2.63, z, portraitMat);

      // A small nameplate and facial highlight give the display some detail.
      addBox(0.13, 0.075, 0.68, frontX - side * 0.13, 2.05, z, detailMat);
      addBox(0.12, 0.085, 0.14, portraitX - side * 0.19, 3.76, z, detailMat);
    }
  }

  // A faint threshold at the entrance remains as the only trace at zero.
  const thresholdMat = makeMaterial("hsl(" + hueAngle + ", 90%, 78%)");
  addBox(8.3, 0.055, 0.10, 0, 0.07, -5.28, thresholdMat);

  return {
    update(value) {
      const progress = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));

      // Each deeper slice starts later. The small overlap gives the reveal a
      // continuous wave instead of making the portraits pop on abruptly.
      for (const section of sections) {
        const start = 0.02 + section.index * 0.16;
        const end = Math.min(1, start + 0.18);
        const reveal = smoothstep(start, end, progress);
        const opacity = 0.005 + 0.995 * reveal;

        for (const material of section.materials) {
          material.opacity = opacity;
          // Once fully revealed, restore depth writes so opaque geometry occludes
          // correctly. While fading, disable them to avoid harsh cutout layers.
          material.depthWrite = reveal >= 0.999;
        }
      }

      // Keep the entrance threshold almost imperceptible until the scan starts.
      thresholdMat.opacity = 0.005 + 0.45 * smoothstep(0, 0.18, progress);
    },

    dispose() {
      for (const mesh of meshes) anchor.remove(mesh);
      for (const material of materials) material.dispose();
      for (const geometry of geometries.values()) geometry.dispose();
      geometries.clear();
    }
  };
}
