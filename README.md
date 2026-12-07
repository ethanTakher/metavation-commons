# Meta-vation Commons

A shared room on the web, drawn from the floor plan of the Innovation Commons, a school makerspace. Eleven groups in a coding class each own one station in it. Each station is driven by one number, 0 to 1, that comes live from that group's sensor in the real room.

- **The room:** https://flyinthelyceum.github.io/metavation-commons/
- **The room with live numbers:** https://flyinthelyceum.github.io/metavation-commons/?source=relay&url=wss://relay.aaand.space/room/ic
- **What is in the room right now, and why a file was kept out:** https://flyinthelyceum.github.io/metavation-commons/status.html

## How a group's work gets into the room

Each group has its own private repo. Its piece is one file, `output.js`, at the top of the `main` branch.

Every ten minutes a script called the collector reads all eleven `main` branches.

1. A group whose `output.js` is still the starter file has merged nothing yet. Its station shows a stand-in, a short placeholder piece.
2. A group whose `output.js` has changed gets it checked. The collector runs the file in a copy of the real room, alone at its station, with the number at 0, 0.5, 1 and 0 again.
3. A file that runs goes into the room. Reload the room and it is there.
4. A file that does not run stays out. The station keeps the last file that ran. The reason is on the status page within ten minutes.

A file is kept out when the room switches it off (it threw an error, or `update` took more than about 8 thousandths of a second a frame), when it has an `import` line, when it freezes the page, when it reaches for another website, when it changes the page around the room, or when a student's name is in the code itself. Names in comments are blanked in the public copy, because the group repos are private and this page is not.

**The room freezes Wednesday, Dec. 16 at 6:00 PM.** The collector takes what each `main` held at that minute and then stops. A merge at 6:01 is not in the room on Thursday.

## The pages

| Page | What it is for |
|---|---|
| `index.html` | The room. `?source=relay&url=wss://relay.aaand.space/room/ic` shows live numbers. `?show=1` is the projector view. |
| `sandbox.html?g=NN` | One piece alone at its station, with a slider. Runs a file straight from a student's laptop. |
| `bench.html?g=NN` | Reads a board on a USB cable and sends the number to the room. |
| `camera/mouth.html`, `camera/scan.html` | Two worked examples of a camera standing in for a board. |
| `status.html` | The collector's record. |

Student steps for the sandbox, the bench and a camera are in [BENCH.md](BENCH.md). The contract a piece is written against is in [KIT.md](KIT.md).

## For the teacher

The collector runs on the teacher's Mac mini (launchd job `com.jared.metavation-collect`). Its code is `collector/collect.py` here and its spec is in `specs/`.

```
~/labnode-scripts/cron/metavation-collect.sh                  collect now
~/labnode-scripts/cron/metavation-collect.sh --dry-run        check and print, change nothing
~/labnode-scripts/cron/metavation-collect.sh --hold 5         put group 5 back on its stand-in and leave it there
~/labnode-scripts/cron/metavation-collect.sh --release 5      let group 5's own file back in
~/labnode-scripts/cron/metavation-collect.sh --ignore-freeze  collect after the freeze
```

Copies of the launchd job and its wrapper are in `collector/launchd/` for the record; the ones that run live on the mini. The log is `~/services/metavation-collector/collect.log`. A run that fails as a whole exits non-zero and shows in the morning brief and on the status board's Jobs lane. A file that is kept out is not a failed run.

The freeze time is `freeze_at` in `collector/config.json`.

Proving a real board on the bench page takes five minutes with a board in hand: [BOARD-TEST.md](BOARD-TEST.md).

## What is in this repo

- `index.html`, `lib/commons/`, `world/`: the room.
- `groups/NN/output.js`: the file each station runs. The collector writes these. `groups/NN/standin.js` is the stand-in. `groups/NN/group.json` holds the title, the station, the hue and the reading name the bench page looks for first.
- `groups/status.json`: the collector's record.
- `lib/three/`: three.js r170, carried here so the room asks no other site for anything.
- `tools/`: the checks. `tools/check.py` for the room, `tools/check_live.py` for the sandbox, the bench and the relay.

No student names are in this repo or on these pages.
