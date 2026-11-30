# To do

Paused 2026-11-30. The look is settled: a dark room, one warm white light per group, colour on the object only. These refine it; none of them changes it.

## Next refinements, in order

1. **Fade the floor titles underfoot in walk mode.** The title you are standing on fills the lower screen. Fade each title by its distance from the eye.
2. **Let the floor titles turn with the camera while orbiting.** Today they face the establishing view only. Snap to the camera's quarter turn with a short fade, so they read from any side.
3. **Bring the lite path's floor up to match the composer path.** With `?lite=1` (and on any device with no float buffer) the floor reads about half as bright in the dark, so the two paths look like different rooms.

## Known rough spots

- **Wall tops at pixel ratio 1.** On an ordinary laptop screen they are about a pixel wide and still stair-step along the diagonals. Four-sample multisampling cannot smooth that; supersampling can, at a cost in frame rate on school laptops.
- **Phones now shade about 1.8 times the pixels** (full density instead of a 1.5 cap). The quality ladder only steps down below 24 frames a second, so a mid-range phone can sit near 30. Decide whether the ladder should step down sooner on touch devices.
- **Titles for groups 10 and 11 in portrait.** Eleven's is partly behind a wall stub in its narrow glass room; ten's sits under its own piece.
- **Walk mode on a laptop.** The legend panel covers the lower-left of the view.
- **Retry does not re-read `group.json`.** A change to that file needs a page reload (the template says so).

## Not yet tested

- A real iPhone and Safari on it. The WebKit pass in `tools/check.py` is the desktop build.
- The live relay from the school network.
- A real board on a cable.
- Any headset.

## Not started

- The room is empty. Machine and bench positions come from the scan of the building, and that walk has not been done.
- The live path: bench page (board to browser to relay), `sandbox.html?g=NN`, the relay source in a class setting. A reading older than five seconds counts as offline, so the bench page must republish an unchanged reading every second or two.
- What each input and output means. That question is open on purpose.
