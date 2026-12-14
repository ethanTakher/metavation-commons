// Room scans: the real benches and machines, from phone scans of the Innovation Commons, drawn dark like the walls
// and lit by the same eleven pools of light. world/scans/scans.json lists one mesh per zone; each zone's "on" is its
// switch. The meshes are already in room feet (x east, y up, z = minus plan y), without colour or texture.
//   ?scans=0          no scans at all
//   ?scans=5,test     exactly these zones, on or not (to look at a zone before it is switched on)
// A scan that fails to load is left out and named in __commons.info.scans; the room carries on without it.
import * as THREE from 'three';

// a GLB holding one mesh with POSITION and indices (what the placement step writes)
function parseGLB(buf) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546C67) throw new Error('not a GLB');
  let off = 12, json = null, bin = null;
  while (off < buf.byteLength) {
    const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true);
    if (type === 0x4E4F534A) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, off + 8, len)));
    else if (type === 0x004E4942) bin = buf.slice(off + 8, off + 8 + len);
    off += 8 + len;
  }
  const prim = json.meshes[0].primitives[0];
  const view = i => { const a = json.accessors[i], v = json.bufferViews[a.bufferView]; return { a, o: (v.byteOffset || 0) + (a.byteOffset || 0) }; };
  const p = view(prim.attributes.POSITION), ix = view(prim.indices);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bin, p.o, p.a.count * 3), 3));
  g.setIndex(new THREE.BufferAttribute(ix.a.componentType === 5125 ? new Uint32Array(bin, ix.o, ix.a.count) : new Uint16Array(bin, ix.o, ix.a.count), 1));
  g.computeVertexNormals();
  g.setAttribute('aAlb', new THREE.BufferAttribute(new Float32Array(p.a.count * 3), 3));   // the building shader reads it; unused for walls
  g.computeBoundingSphere();
  return g;
}

// group: added to the scene by the caller before the room starts, so a scan arriving later is the room's, not a stray
export function loadScans(group, material, root, Q, info) {
  const pick = Q.get('scans');
  const only = pick === null ? null : pick === '0' ? [] : pick.split(',').map(s => s.trim()).filter(Boolean);
  info.scans = {};
  return fetch(new URL('world/scans/scans.json', root), { cache: 'no-cache' })
    .then(r => r.ok ? r.json() : { zones: [] })
    .then(man => Promise.all((man.zones || []).map(async z => {
      const want = only ? only.includes(String(z.zone)) : !!z.on;
      if (!want) { info.scans[z.zone] = 'off'; return; }
      info.scans[z.zone] = 'loading';
      try {
        const r = await fetch(new URL('world/scans/' + z.file, root));
        if (!r.ok) throw new Error(z.file + ' ' + r.status);
        const mesh = new THREE.Mesh(parseGLB(await r.arrayBuffer()), material);
        mesh.name = 'scan ' + z.zone;
        group.add(mesh);
        info.scans[z.zone] = 'on';
      } catch (e) {
        info.scans[z.zone] = 'failed: ' + (e && e.message || e);
        console.warn('scan', z.zone, 'left out:', e);
      }
    })))
    .catch(e => { info.scans._ = 'failed: ' + (e && e.message || e); console.warn('scans left out:', e); });
}
