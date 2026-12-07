# Meta-vation Commons: the shared kit and the contract

Every world build uses this kit unchanged. Do not edit files in `lib/three/` or `world/plan.json`. The contract below is fixed because other builders (the relay, the bench page, the student template) code against it.

## What the thing is

A shared three.js world of the Innovation Commons (the "IC", a school makerspace), drawn from the real floor plan. Eleven student groups each own ONE output in it. Each output is driven by ONE number, 0 to 1, that comes live from that group's microcontroller. The room is dark until the inputs light it. Any laptop, projector or phone can open the page and see the same live room.

## Files in the kit

- `lib/three/three.module.js` and `lib/three/addons/...` : three.js r170, vendored. Import with an import map: `{"imports":{"three":"./lib/three/three.module.js","three/addons/":"./lib/three/addons/"}}`. No outside hosts of any kind (no CDN, no web fonts, no analytics): the school network is unknown.
- `world/plan.public.json` : what the page actually loads. Walls, columns, bounds and room outlines only: no room names, door labels or notes, because the page is public and it is a school's floor plan. Made from `plan.json` by `tools/make_public_plan.py`; run that again if `plan.json` changes. Do not publish `plan.json` itself.
- `world/stations.json` : the eleven places a group can claim, at least 16 feet apart, each with a number and a plain compass name ("centre", "east floor"). A group claims a station, not a raw zone. Two groups cannot share one: the later claim is moved to the first free station.
- `world/plan.json` : the source drawing. Walls, doors, rooms and named zones of the IC, in feet. Origin at the outside corner at the bottom left of the sheet. The sheet is drawn with east up: +x runs toward true south and +y toward true east. In three.js put plan x on world X, plan y on world -Z (so north is away from the default camera), height on Y. Use feet as world units or scale uniformly; say which.
- `groups/groups.json` : the eleven groups (number, piece title, input label, sensor). No student names, ever.
- `groups/NN/output.js` is written by the collector (`collector/collect.py`) from each group's own repo: see `README.md`. `groups/NN/standin.js` is the placeholder a station shows until its group has merged a file that runs. `groups/status.json` is the collector's record, shown by `status.html`.

Writing your piece, connecting your board or your camera, and how a merged file reaches the room: see `BENCH.md` (`sandbox.html?g=NN` and `bench.html?g=NN`).

## The output contract (fixed)

Each group has `groups/NN/output.js` (NN = 01..11) and `groups/NN/group.json`:

```json
{ "g": 3, "piece": "It Sees You, It Names You", "place": "<a station name from world/stations.json>", "facing": 0, "input": "cm", "hue": 205 }
```

```js
// groups/03/output.js
export function make({ THREE, anchor, hue }) {
  // add things under `anchor` (a THREE.Group already placed at this group's spot; y=0 is the floor)
  return {
    update(value, dt, time) {
      // value: 0..1, this group's live number. dt: seconds since last frame. time: seconds since start.
    },
    dispose() { /* optional: called once if the group is switched off */ }
  };
}
```

Rules the world enforces:
- Everything a group adds lives under its `anchor`. A group stays inside a footprint of 12 by 12 feet and 14 feet high around its anchor.
- If `make` throws, or `update` throws, that group is switched off, a small marker shows at its place, and every other group keeps running. Wrap both calls.
- Dynamic import each group file separately (`import('./groups/03/output.js')`), so a syntax error in one file cannot stop the page.
- `hue` is the group's one hue, 0..360. The three arguments above must always work alone. One optional fourth is offered: `color(lightness = 60, saturation = 90)`, both in percent, returns a `THREE.Color` in the group's hue.
- `facing` in `group.json` is optional: a true compass bearing in degrees, 0 faces north, 90 east, clockwise. Left out, a piece faces east. The world turns the anchor; the piece does nothing.
- `dispose()` on the returned object is optional. The world calls it once when the group is switched off.
- A switched-off group can be tried again without reloading the page: click its grey marker in the room or its row in the list. The world re-imports the file (with a cache-busting query) and runs `make` again. `window.__commons.retry(g)` does the same. This covers `output.js` only: a change to `group.json` needs a page reload, and an error in it is reported with the prefix `group.json:`. A retry starts from a clean anchor (no leftover scale, position or `userData`).
- A piece is switched off if its `update` throws, if it averages more than about 8 ms a frame, or if it stalls on load. A not-a-number `anchor.userData.light` is ignored. three.js lights added by a piece are hidden: the world throws the light.
- A file that has not arrived after 8 seconds is switched off the same way. The room never waits for a file: the loop starts first and each group joins when its file arrives. Until then `window.__commons.groups[g]` reads `'loading'`; after that `'ok'` or `'off'`.

What a piece should know about the room:
- **The world throws the light.** Each station throws one warm white light (an incandescent bulb, about 2700 K) onto the floor and walls, as bright as the group's number. The hue stays on the group's own object. A piece adds no light of its own. To set the level itself a piece writes `anchor.userData.light` (0 to 1) each frame; `anchor.userData.lightY` (feet) sets how high the light hangs. `?light=hue` on the page URL colours the pools by hue instead.
- **A sharp rise is an arrival.** When a level rises by more than 0.25 inside half a second, the world sends one ring of that station's light across the floor at walking pace, fading within 35 feet and stopped by walls. One ring per arrival.
- **Value 0 is asleep: present but dark.** A piece at 0 should still be findable, faint and still. Each station also carries four crop marks and the group's number and title flat on the floor.
- **Fading means opacity or additive blending, never a darker colour.** A dark colour is a black shape against a lit floor.
- **Any material works.** `MeshBasicMaterial` glows on its own. A lit material (`MeshStandardMaterial` and friends) with a black emissive is given an emissive of its own colour by the world, so it is never a black ball.
- **Make colour with a CSS string**, `new THREE.Color(\`hsl(${hue}, 90%, 60%)\`)`, or with the `color()` helper. Not `setHSL`, which wants the hue as 0 to 1 and goes wrong quietly.
- Pieces titled "Group N" have no title yet and are shown as "Untitled (N)". No room names and no student names are lettered or listed anywhere on the page.

## The value source (fixed interface, three sources)

The world reads values through one object so the source can change without touching anything else:

```js
// values.get(g) -> number 0..1 (smoothed), values.age(g) -> ms since last real update (Infinity if never)
```

Sources, chosen by URL: `?source=sim` (default for now: each group gets its own slow, organic, non-repeating signal, different per group, so the room breathes with no hardware), `?source=relay&url=wss://...` (a WebSocket that sends `{"values":{"1":0.4,...},"age":{"1":120,...},"n":12}` about 15 times a second; reconnect on drop), and `?source=host` (reserved; leave a stub). For looking and for the check, `?pin=3:1,5:0.4` or `?pin=all:0` holds values still, and `window.__commons.pin(g, v)` does it live (`null` releases). When a relay value for a group is older than 5 seconds, fall back to that group's simulated signal at reduced strength, so a group that is offline looks asleep, not dead.

## What a visitor can do

Orbit, zoom and pan with mouse and touch. A "walk" mode at eye height (5.5 ft) if it is cheap. A quiet legend that names each group's piece and shows its live value; no student names. It must work on a phone held in portrait.

## Performance floor

It runs on a mid-range school laptop and on a phone: 60 frames a second on this Mac in headless Chromium is not the bar; keep draw calls and lights modest (eleven groups each adding a light is already eleven lights; prefer emissive materials and bloom over many shadow-casting lights; no shadow maps unless you measure them).

## Page switches

`?show=1` projector mode (larger legend, idle rows readable, slow drift on, no hint text). `?lite=1` draws straight to the screen with no composer, bloom or reflection; a device with no float colour buffer gets this automatically. `?light=hue` hue-coloured pools. `?gain=1.8` the light ceiling. `?ladder=0` pins quality. `?still=1` stops the overview drift. `?focus=N`, `?view=walk`, `?fixture=broken`.

On a slow machine the world steps down a ladder and reports it in `window.__commons.quality` (`rung` 0 full, 1 one pixel per pixel, 2 no bloom, 3 no reflection).
