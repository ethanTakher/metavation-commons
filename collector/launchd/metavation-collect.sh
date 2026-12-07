#!/bin/bash
# The Meta-vation Commons collector: each Computer Coding group's merged output.js goes into the public room.
#
# Run by launchd (com.jared.metavation-collect) every 10 minutes, and by hand with the same command:
#   metavation-collect.sh               collect now
#   metavation-collect.sh --dry-run     check and print, change nothing
#   metavation-collect.sh --hold 5      put group 5 back on its stand-in and leave it there
#   metavation-collect.sh --release 5   let group 5's own file back in
#   metavation-collect.sh --ignore-freeze   collect even after the freeze (Wed 12-16 6:00 PM)
#
# This wrapper only does three things: holds a lock so two runs never overlap, brings the collector's own
# checkout of the room repo level with origin/main, and starts collector/collect.py from that checkout.
# The collector's code, spec and freeze time live in the room repo (flyinthelyceum/metavation-commons).
#
# It sends no text. A good run writes ~/services/metavation-collector/heartbeat, which job-health.py reads
# for the 06:25 brief and the status board's Jobs lane. A failed run exits non-zero and leaves the
# heartbeat alone. Per-group refusals are not failures: they go to the room's status.html.
set -uo pipefail

# launchd hands a job a minimal PATH (no /opt/homebrew/bin): state it.
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
# A git transfer that stalls gives up after a minute instead of holding the lock for ever.
export GIT_HTTP_LOW_SPEED_LIMIT=1000 GIT_HTTP_LOW_SPEED_TIME=60 GIT_TERMINAL_PROMPT=0

WORK="$HOME/services/metavation-collector"
ROOM="$WORK/room"
LOG="$WORK/collect.log"
MAP="$HOME/projects/canvas-integration/courses/computer-coding-studio/fall-2026/ops/commons-groups.json"
PY="$HOME/.venvs/playwright/bin/python"
mkdir -p "$WORK"

# One run at a time. The lock is taken here, then this script starts itself again inside it.
if [ -z "${MVC_LOCKED:-}" ]; then
  MVC_LOCKED=1 /usr/bin/lockf -k -s -t 0 "$WORK/lock" /bin/bash "$0" "$@"
  rc=$?
  if [ $rc -eq 75 ]; then
    [ -t 1 ] && echo "another run holds the lock; try again in a minute"
    exit 0                                  # another run is busy: that is not a failure
  fi
  exit $rc
fi

say() { echo "$(date '+%Y-%m-%d %H:%M:%S') $*"; }

body() {
  if [ ! -d "$ROOM/.git" ]; then
    git clone -q https://github.com/flyinthelyceum/metavation-commons.git "$ROOM" || { say "COLLECTOR FAILED: could not clone the room repo"; return 2; }
  fi
  git -C "$ROOM" fetch -q origin main \
    && git -C "$ROOM" checkout -q -B main origin/main \
    && git -C "$ROOM" reset -q --hard origin/main \
    && git -C "$ROOM" clean -fdq \
    || { say "COLLECTOR FAILED: could not bring the room checkout level with origin/main"; return 2; }
  [ -f "$MAP" ] || { say "COLLECTOR FAILED: the group map is missing: $MAP"; return 2; }
  "$PY" "$ROOM/collector/collect.py" --map "$MAP" --work "$WORK" "$@"
}

# keep the log from growing without end
if [ -f "$LOG" ] && [ "$(stat -f %z "$LOG")" -gt 2000000 ]; then tail -n 4000 "$LOG" > "$LOG.tmp" && mv "$LOG.tmp" "$LOG"; fi

if [ -t 1 ]; then
  body "$@" 2>&1 | tee -a "$LOG"
  exit "${PIPESTATUS[0]}"
else
  body "$@" >> "$LOG" 2>&1
fi
