// ─────────────────────────────────────────────────────────────────────────────
// LIGHTS OUT — group 9, north-west room.
//
// One number from two ESP32 boards measuring the distance between them, in cm.
// The number is dealt out across a ceiling of lamps: near, the room above you is
// out and only the bare cords hang there; as the number rises the lamps come on,
// one after another, travelling outward from the middle.
//
// v2: wider ceiling (36 lamps over 10.4 ft) and a soft halo on each bulb so the
// piece reads from across the building, not just up close.
// v3: it cannot throw and it cannot freeze. A number that is missing, a word, or
// a raw NaN counts as 0, so the piece sleeps. It keeps its own clock, so a bad
// time value cannot stop the flicker. If the room hands it nothing at all, it
// returns a quiet piece instead of an error.
// v4: a coarse face comes when the number rises and goes when it falls.
// v5: the face is out whenever the number is above 0.1, not for a moment.
// v6: he does not turn and he does not walk a ring. He stands in the back of the
// room facing you, rushes in with a shake when the number first goes over 0.1,
// and grows with the number. Under 0.1 he is gone, and at rest the number sits
// near 0, so the room sleeps.
// v7: he may also bring a song, if a link is put in SONG_URL below. No link, a
// dead link, a browser that blocks sound: the piece runs exactly the same.
// ─────────────────────────────────────────────────────────────────────────────

export function make({ THREE, anchor, hue } = {}) {

  // A throw in this file takes the station off the wall, so check everything we
  // were handed before we use it. No THREE, no parent to draw into, no geometry
  // class: hand back a piece that does nothing, and stays on the wall.
  if (!THREE || typeof THREE.Mesh !== "function" || !anchor
      || typeof anchor.add !== "function"
      || typeof THREE.SphereGeometry !== "function"
      || typeof THREE.CylinderGeometry !== "function") {
    return { update() {}, dispose() {} };
  }

  const SIDE = 6;        // lamps per side: 36 in all
  const SPAN = 10.4;     // feet across; with halos, stays inside the 12 x 12 footprint
  const CEILING = 11;    // feet, where the cords are tied off

  const hueNum = Number(hue);
  const HUE = Number.isFinite(hueNum) ? hueNum : 40; // the room's colour if we get none
  const LIT = new THREE.Color(`hsl(${HUE}, 90%, 64%)`);

  const bulbGeo = new THREE.SphereGeometry(0.3, 14, 10);
  const haloGeo = new THREE.SphereGeometry(0.75, 12, 8);
  const cordGeo = new THREE.CylinderGeometry(0.022, 0.022, 1, 6);

  // ── the face ────────────────────────────────────────────────────────────
  // One small, coarse picture, carried inside this file as text. No network and
  // no import line, so the sandbox still takes the file.
  const FACE_PNG = "data:image/png;base64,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";

  let face = null;
  if (typeof THREE.PlaneGeometry === "function" && typeof THREE.TextureLoader === "function") {
    try {
      const picture = new THREE.TextureLoader().load(FACE_PNG);
      if (typeof THREE.NearestFilter === "number") {   // coarse on purpose
        picture.magFilter = THREE.NearestFilter;
        picture.minFilter = THREE.NearestFilter;
      }
      face = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 6.2), new THREE.MeshBasicMaterial({
        map: picture, transparent: true, opacity: 0, depthWrite: false,
        side: THREE.DoubleSide
      }));
      face.position.set(0, 5.8, -4.6); // back of the room, upright, facing the visitor
      anchor.add(face);
    } catch (e) {
      face = null; // no picture beats an error
    }
  }

  // ── the song (hopeful, never needed) ────────────────────────────────────
  // Paste a direct link to an MP3 you have the right to use between the quotes.
  // Empty means silence. A dead link, a browser that blocks sound, or no audio
  // at all: nothing happens, and the piece carries on the same.
  const SONG_URL = "";
  let song = null;

  function startSong() {
    if (!SONG_URL || song) return;
    try {
      if (typeof Audio !== "function") return;
      song = new Audio(SONG_URL);
      song.volume = 0.85;
      const playing = song.play();
      if (playing && typeof playing.catch === "function") playing.catch(() => {});
    } catch (e) {
      song = null; // no song is better than an error
    }
  }

  function stopSong() {
    if (!song) return;
    try {
      song.pause();
      song.currentTime = 0;
    } catch (e) { /* nothing to do */ }
    song = null;
  }

  const lamps = [];
  const half = SPAN / 2;
  const maxReach = Math.SQRT2; // a corner lamp

  for (let iz = 0; iz < SIDE; iz++) {
    for (let ix = 0; ix < SIDE; ix++) {
      const x = (ix / (SIDE - 1) - 0.5) * SPAN;
      const z = (iz / (SIDE - 1) - 0.5) * SPAN;
      const reach = Math.hypot(x, z) / half;     // 0 at the middle, ~1.41 in a corner
      const drop = 4.4 + reach * 2.2;            // outer lamps hang lower

      const bulb = new THREE.Mesh(bulbGeo, new THREE.MeshBasicMaterial({
        color: LIT.clone(), transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false
      }));
      bulb.position.set(x, CEILING - drop, z);

      const halo = new THREE.Mesh(haloGeo, new THREE.MeshBasicMaterial({
        color: LIT.clone(), transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false
      }));
      halo.position.copy(bulb.position);

      const cord = new THREE.Mesh(cordGeo, new THREE.MeshBasicMaterial({
        color: LIT.clone(), transparent: true, opacity: 0.07, depthWrite: false
      }));
      cord.scale.y = drop;
      cord.position.set(x, CEILING - drop / 2, z);

      anchor.add(cord);
      anchor.add(bulb);
      anchor.add(halo);

      // `at` is where in the 0-to-1 sweep this lamp lights; `phase` makes the
      // sweep a wave across the grid rather than a ring.
      lamps.push({ bulb, halo, cord, at: reach / maxReach, phase: x * 0.5 + z * 0.22 });
    }
  }

  let shown = 0;    // the value eased, so lamps fade rather than snap
  let clock = 0;    // our own seconds, so a missing or broken time cannot stop us
  let presence = 0;  // 0 is gone, 1 is fully here
  let jump = 0;      // seconds of the rush left: he comes at you, then stays
  const HERE = 0.1;  // above this number the face is out, under it he is gone
  const LUNGE = 0.5; // seconds his run takes

  return {
    update(value, dt, time) {

      // One number, 0 to 1. A string of digits is fine. Anything else — nothing,
      // a word, NaN, an object — is 0, which is asleep. That is the safe state.
      const raw = typeof value === "number" ? value : Number(value);
      const target = Number.isFinite(raw) ? Math.min(1, Math.max(0, raw)) : 0;

      const frame = Number(dt);
      const step = Number.isFinite(frame) ? Math.min(0.6, Math.max(0, frame)) : 1 / 60;
      clock += step;
      const time2 = clock;

      shown += (target - shown) * Math.min(1, step * 3.5);

      // The face is out whenever the number is above 0.1, and gone whenever it is
      // under. He never turns: he faces the room. He comes in fast from the back
      // wall with a shake, like something running at you, then he holds there.
      // The higher the number, the bigger he is.
      const want = target > HERE ? 1 : 0;
      if (want === 1 && presence === 0) { jump = LUNGE; startSong(); } // the rush, and maybe the song
      presence += (want - presence) * Math.min(1, step * 22); // quick in, quick out
      if (want === 0 && presence < 0.01) { presence = 0; stopSong(); }
      if (jump > 0) jump = Math.max(0, jump - step);

      if (face) {
        const rush = jump / LUNGE;             // 1 on the first frame of the run, 0 after
        const run = 1 - rush;                  // how far in he has come
        const big = 0.5 + 1.3 * target;        // his size follows the number
        face.position.set(
          0.35 * Math.sin(clock * 33) * rush, // he shakes as he comes
          5.8 + 0.3 * Math.sin(clock * 41) * rush,
          -4.6 + 3.4 * run                    // out of the back wall, toward you
        );
        face.material.opacity = presence;
        face.scale.setScalar(big * (0.42 + 0.58 * run) * (1 + 0.3 * rush));
      }

      for (let i = 0; i < lamps.length; i++) {
        const lamp = lamps[i];
        const here = 0.06 + lamp.at * 0.74 + 0.03 * Math.sin(time2 * 0.9 + lamp.phase);
        const lit = Math.max(0, Math.min(1, (shown - here) / 0.14)); // all on by 1
        const breath = 0.88 + 0.12 * Math.sin(time2 * 1.6 + lamp.phase);
        // A lamp that is only partly on flickers, like a bad bulb catching; once
        // it is fully on it holds steady. Fully off stays off.
        const flicker = lit < 1
          ? 0.45 + 0.55 * Math.abs(Math.sin(time2 * 31 + lamp.phase * 7) * Math.sin(time2 * 17.3 + lamp.phase * 3))
          : 1;

        lamp.bulb.material.opacity = lit * breath * flicker;
        lamp.bulb.scale.setScalar(0.55 + 0.45 * lit);
        lamp.halo.material.opacity = 0.22 * lit * breath * flicker;
        lamp.halo.scale.setScalar(0.4 + 0.6 * lit);
        lamp.cord.material.opacity = 0.06 + 0.10 * lit;
      }
    },

    dispose() {
      bulbGeo.dispose();
      haloGeo.dispose();
      cordGeo.dispose();
      if (face) {
        face.geometry.dispose();
        face.material.dispose();
        if (face.material.map && typeof face.material.map.dispose === "function") face.material.map.dispose();
      }
      for (let i = 0; i < lamps.length; i++) {
        lamps[i].bulb.material.dispose();
        lamps[i].halo.material.dispose();
        lamps[i].cord.material.dispose();
      }
    }
  };
}
