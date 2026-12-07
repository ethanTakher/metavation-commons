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
- The live relay from the school network (the bench and the world were tested from a home network only, against the real relay).
- A real board on a cable. Web Serial itself (Connect, reading lines, the 2-second retry when the cable is pulled) has never run against hardware; only the line parser and range mapping were tested, with sample lines. The test is in `BOARD-TEST.md`.
- Chrome on a school laptop for the bench page, and Safari/Firefox for the "no Web Serial" notice (tested in Chromium with `navigator.serial` removed).
- The bench page's reconnect after the relay drops mid-session (the code is the relay's own snippet pattern, not exercised here).
- `sandbox.html` on a real phone (tested in emulated 390 x 844 only).
- Any headset.

## Built 2026-12-02, on branch `live-path`

- `sandbox.html?g=NN`, `bench.html?g=NN`, `BENCH.md` (student steps), `tools/check_live.py` (the check; needs group 3's key from the relay's key file to run the relay part).
- Open: the bench needs each group's relay key typed in once per laptop (the relay refuses a reading without it). Decide how keys reach students.
- Open: a syntax error in `output.js` has no line number in the sandbox (the browser does not give one to a page); the panel sends the student to the Console.

## Built 2026-12-07

- The collector (`collector/collect.py`, spec in `specs/`): each group's merged `output.js` goes into the room every ten minutes, after a check in a headless browser. `status.html` shows what each station holds and why a file was kept out. The room freezes Wed 12-16 6:00 PM.
- A camera in place of a board: the bench page takes lines from a page that holds it in a frame. Examples in `camera/`.
- `index.html` carries a content security policy, so a piece can talk to this site and the relay and to nothing else.
- Still not tested: a real board on a cable (`BOARD-TEST.md`), a real camera and a real face on a school laptop, and the face model's two addresses from the school network.

## Not started

- The room is empty. Machine and bench positions come from the scan of the building, and that walk has not been done.
- What each input and output means. That question is open on purpose.
