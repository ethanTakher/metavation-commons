# Spec: the collector and the camera route

Written 2026-12-07. Two assignments went live this morning (It Senses, due Mon 12-14; Final, due Thu 12-17). Both say "what is merged on your repo's main branch goes into the room", and It Senses tells the two camera groups to ask in person how a camera reaches the room. Neither thing existed. This builds both.

## Words

- **Room**: this repo's `index.html`, the public page.
- **Group repo**: one of eleven private repos, `flyinthelyceum/commons-NN-<name>`. A group's piece is the single file `output.js` at the top of its `main` branch.
- **Stand-in**: the short placeholder piece written in October that has stood at each station so far. Kept as `groups/NN/standin.js`.
- **Relay**: the small server at `wss://relay.aaand.space/room/ic` that carries each group's number, 0 to 1, to every open copy of the room. It refuses a number sent without that group's key.
- **Bench page**: `bench.html?g=NN`, which reads a board over a USB cable and sends the number to the relay.

## A. The collector

**What.** `collector/collect.py` reads every group repo's `main`, checks the group's `output.js`, and writes the ones that pass to `groups/NN/output.js` here. The room page already loads that path, so the room needs no new loading code.

**Where it runs.** The teacher's Mac mini, started by launchd every 10 minutes. Not a GitHub Action, because an Action in this public repo would need a stored token that can read eleven private repos, its own headless browser, and a way to say it died. The mini already has the GitHub login, Chrome, and a job-health check that the morning brief and the status board read.

**Rules.**

1. A group whose `output.js` is still the starter file has merged nothing. Its station keeps the stand-in.
2. A group whose `output.js` differs from the starter has merged work. It is checked, and if it passes it replaces what is at the station.
3. A file that fails the check is not published. The station keeps what it had: the group's last file that passed, or the stand-in if none ever did. (The first brief for this build said "falls back to the stand-in". Keeping a group's own last good file is closer to the truth of its work and is the same thing when it has none.) The reason is written to `groups/status.json` and shown on `status.html`.
4. The check, in order:
   - Size and text: under 200 KB, UTF-8.
   - No `import` (README rule 2).
   - No student names. Names inside comments are blanked in the published copy (the room is a public page; the group repos are private). A full name anywhere else stops the file.
   - It runs in the real room page, in a headless browser, alone at its station with the other ten as they are now. The number is swept 0, 0.5, 1, 0. The file passes if the room never switches it off, no other group is switched off, the page stays responsive, the page's own furniture is still there, and the page asked no other host for anything. Each look runs in its own process, killed after 90 seconds, so a file that hangs the page cannot hang the collector.
5. Before anything is pushed the whole room is loaded once more with every new file in it. If that fails, nothing is pushed and the run exits non-zero.
6. Each `group.json` carries `"v"`, the short id of the commit the piece came from. The room adds it to the file's address, so a new piece shows on the next reload. Without it a browser can keep showing its old copy for ten minutes.
7. **Freeze**: Wed 2026-12-16 18:00 Phoenix time, in `collector/config.json`. The first run two minutes or more after that time collects what each `main` held at 18:00:00 (from GitHub's own push record, so a late push with an early date does not count), tags this repo `freeze-2026-12-16`, and marks the room frozen. Every later run does nothing.
8. On demand: `~/labnode-scripts/cron/metavation-collect.sh` (same thing launchd runs). Teacher levers: `--hold N` puts group N back on its stand-in and leaves it there, `--release N` undoes that, `--ignore-freeze` collects after the freeze, `--dry-run` checks and prints and pushes nothing.

**Failure modes.**

| What goes wrong | What happens |
|---|---|
| A student file throws, loops forever, is too slow, has `import`, or reaches for another site | Not published. Station keeps its last good file. Reason on `status.html`. |
| A file passes the check but breaks later in the room | The room's own guard switches that one station off (grey marker). `--hold N` puts the stand-in back. |
| Two new files each run alone but break the room together | They are taken back out and let in one at a time. The one that breaks the room is refused; the rest go in. |
| One group repo cannot be read (network, or `output.js` is a folder) | That group is skipped or refused. The others go ahead. A repo that cannot be fetched makes the run exit non-zero after the others are published. |
| The headless browser will not start, or the room fails with no new file in it | Nothing is published. Exit non-zero. Not counted against any group. |
| The push fails | Exit non-zero. The next run tries again. |
| GitHub is slow to publish the site | The files are on `main` but the page lags. On 2026-12-07 a GitHub Actions outage held the first deployment in a queue for about ten minutes. Nothing to do but wait; `status.html` is served by the same site, so it lags with the room and never claims more than the room shows. |
| The job stops running | It touches a heartbeat file on every good run. `job-health.py` reads that file for the morning brief and the status board. `status.html` shows when the room last changed. No text message is sent: collector failures are not on the list of things allowed to text. |
| The mini is off at the freeze | The first run after it comes back still collects the 18:00:00 state. |
| Two runs at once | A lock file. The second exits quietly. |

**Trust.** Student code runs in a headless browser on the mini during the check, with the browser's own sandbox on. The check page is served with a content security policy, every request to anything but the check's own server is refused, and WebRTC is switched off, so a file cannot reach other services on the mini. A policy of the same kind goes on `index.html`, so a piece in the public room can talk to this site and the relay and to nothing else by the ordinary routes.

**Known limits, after an independent review on 2026-12-07.**

- The check stops accidents and plain attempts. A file written to behave during the check and misbehave afterwards (on a timer, or by noticing the check) can get in. What stands behind the check: the room's own guard (a throw, a slow `update`, anything added outside the anchor), the security policy, `--hold N`, and the fact that every commit in a private group repo carries a login. Reading the eleven frozen files once on Wednesday evening closes most of this; they are short.
- A piece in the public room runs on the same site as the bench page, and the bench page keeps a group's key in that browser's storage. A hostile piece could read a key stored in a visitor's browser and send numbers as that group. A key sets one station's number and nothing more, and the relay's README says how to change the keys. Giving the bench page its own address would close this; it is not done.
- The security policy cannot stop a piece from sending the page to another address or opening a dialog box after the check, and in a visitor's browser it cannot stop WebRTC.
- The `import` check reads the file without parsing it and can be fooled by odd punctuation. What gets through can only import from this site.
- The name filter knows the class's first names, last names and logins. A nickname alone, or a name built from pieces in code, gets through.
- The freeze run starts two minutes after 6:00 PM and reads GitHub's own record of pushes. If that record cannot be read the room is not marked frozen and the next run tries again.

## B. The camera route

**What.** The bench page gains a third source beside the board and the slider: another web page. A camera page embeds the bench page in a frame and hands it lines exactly like the ones a board prints:

```js
bench.contentWindow.postMessage('mouth 0.31', 'https://flyinthelyceum.github.io');
```

Everything after that is the board path unchanged: the same Reading box, the same range buttons, the same key, the same relay, the same three-second silence rule. The key never leaves the bench page.

**Who may hand it lines.** Only the page that embeds it, and only when that page is on this site, on `localhost` or on `127.0.0.1`.

**Examples.** `camera/mouth.html` (how open the mouth is: the gap between the lips over the height of the face) and `camera/scan.html` (how far along a three-second face scan is). Each is one HTML file with no build step. The face model is MediaPipe Face Landmarker, loaded from a CDN address written in the file. Each camera group gets its example as `board/camera.html` in its own repo by pull request, and runs it with `python3 -m http.server` from the repo folder.

**Failure modes.** No face in view: the example sends 0, so the station rests. No camera permission, a wrong address, or the model will not load: the page says which, sends nothing, and after three seconds the bench page stops sending, like a board with its cable pulled. The CDN blocked at school: unproven until tried on the school network; the fallback is the bench page's slider.

## C. A real board

No board is plugged into the mini. `BOARD-TEST.md` is the five-minute test for a person with a board in hand.

## Done when

- A commit on a scratch group repo goes through the collector and shows in the room in a headless browser, at desktop and phone width.
- A deliberately broken file is refused, the station keeps what it had, and `status.html` says why.
- A camera example fed a fake video moves a station through the real relay.
- `tools/check.py` and `tools/check_live.py` still pass.
- A reviewer with fresh context has tried to break it.

## 2026-12-14: check 2 (VALIDATOR 2)
- PR #2 (group 11's scanner) put one iframe, `#scan-frame` inside `#scan-dialog`, into the room page itself. Check 1 counted any frame as a piece tampering with the furniture, so from that merge every candidate from every group was refused ("the page's own title, list or buttons were changed or removed"; group 9's 9393bed at 10:39 was the first). Check 2 accepts exactly that frame, empty or pointing at the room's own `board/camera.html`; any other frame is still refused.
- Storage touches are now reported with the group whose `output.js` is on the call stack. `config.json` `may_use` lets group 11 touch `localStorage` (it reads the portraits `board/camera.html` saved; faces ruled fine 2026-12-04). Any other group's touch, or a touch with no group file on the stack, is still refused. Known limit, as for every piece: group 11's file can read a bench key saved in the same browser.
- Proof: a scratch clone with local test repos; all eleven current files pass; group 9's 9393bed passes; a group 3 fixture reading localStorage and one adding an iframe are refused.
