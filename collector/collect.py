#!/usr/bin/env python3
"""The collector: merged work on each group's main goes into the room.

For every group in the teacher's group map this reads `output.js` at the top of the group repo's `main`
branch, checks it, and writes the ones that pass to groups/NN/output.js in this repo, which is the file the
room page loads. A file that fails is not published: the station keeps what it had and the reason goes to
groups/status.json, which status.html shows. Spec: specs/2026-12-07-collector-and-camera.md.

Run by launchd on the teacher's Mac mini every 10 minutes through a small wrapper that first brings this
checkout level with origin/main. By hand, the same wrapper:

    metavation-collect.sh               collect now
    metavation-collect.sh --dry-run     check and print, change nothing
    metavation-collect.sh --hold 5      put group 5 back on its stand-in and leave it there
    metavation-collect.sh --release 5   let group 5's own file back in
    metavation-collect.sh --ignore-freeze   collect even after the freeze

Exit 0: the run did its work (including "nothing new" and "frozen"). Anything else: something is wrong
with the collector itself, and the heartbeat file is not touched, so job-health reports it.

Needs: git with access to the group repos, gh (for the freeze), and the Python package playwright with its
Chromium. No secret is read or written here.
"""
import argparse
import datetime as dt
import functools
import http.server
import json
import os
import re
import signal
import subprocess
import sys
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from jslex import find_import      # noqa: E402
from names import Names            # noqa: E402

VALIDATOR = 2          # raise this when the check changes, so files refused by an older check are looked at again
RUN_LIMIT_S = 540      # the whole run must end inside this; launchd starts the next one at 600 and the wrapper's lock keeps them apart
FREEZE_SETTLE_S = 120  # the freeze run waits this long after the freeze, so GitHub's push record is complete


def log(*a):
    print(dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S"), *a, flush=True)


class Infra(Exception):
    """The collector itself is broken (not a student's file)."""


def run(cmd, cwd=None, check=True, timeout=120, binary=False):
    p = subprocess.run(cmd, cwd=cwd, capture_output=True, timeout=timeout)
    if check and p.returncode != 0:
        raise subprocess.CalledProcessError(p.returncode, cmd, p.stdout, p.stderr)
    return p.stdout if binary else p.stdout.decode("utf-8", "replace").strip()


def nn(g):
    return f"{int(g):02d}"


def iso(t):
    return t.astimezone().isoformat(timespec="seconds")


# ───────────────────────── the group repos ─────────────────────────

def repo_url(repo):
    """"owner/name" means GitHub. A full address or a path on this machine is used as it is (the tests use paths)."""
    return repo if ("://" in repo or repo.startswith("/")) else f"https://github.com/{repo}.git"


def fetch_repo(work, g, repo):
    """Bring a bare copy of the group repo's main up to date. Returns its path."""
    path = os.path.join(work, "repos", nn(g) + ".git")
    url = repo_url(repo)
    if not os.path.isdir(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        run(["git", "init", "-q", "--bare", path])
        run(["git", "remote", "add", "origin", url], cwd=path)
    else:
        run(["git", "remote", "set-url", "origin", url], cwd=path)
    run(["git", "fetch", "-q", "--prune", "origin", "+refs/heads/main:refs/heads/main"], cwd=path, timeout=90)
    return path


def sha_at_freeze(repo, path, freeze):
    """The commit main pointed at when the freeze struck, or None if main had nothing then.

    GitHub keeps its own record of every push and merge with the time it happened on GitHub's clock, so a
    commit pushed late with an early date written in it does not count. If that record cannot be read this
    raises, the group is left for the next run, and the room is not marked frozen until every group has been
    read. (A repo given as a path on this machine has no such record; the tests use the dates in its commits.)"""
    if "://" in repo or repo.startswith("/"):
        sha = run(["git", "rev-list", "-1", "--first-parent", "--before=" + freeze.isoformat(), "refs/heads/main"], cwd=path)
        return sha or None
    out = run(["gh", "api", "--paginate", f"repos/{repo}/activity?ref=refs/heads/main&per_page=100",
               "-q", ".[] | [.timestamp, .after] | @tsv"], timeout=120)
    for line in out.splitlines():                                   # newest first
        stamp, after = line.split("\t")
        if dt.datetime.fromisoformat(stamp.replace("Z", "+00:00")) <= freeze:
            if subprocess.run(["git", "cat-file", "-e", after + "^{commit}"], cwd=path, capture_output=True).returncode != 0:
                run(["git", "fetch", "-q", "origin", after], cwd=path, timeout=90)     # a later force-push took it off main
            return after
    return None


def starter_blobs(work, starter_repo, piece_file):
    """Every version of the starter file the template repo has ever held. A group whose file is one of these has merged nothing."""
    path = os.path.join(work, "repos", "starter.git")
    url = repo_url(starter_repo)
    if not os.path.isdir(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        run(["git", "init", "-q", "--bare", path])
        run(["git", "remote", "add", "origin", url], cwd=path)
    run(["git", "fetch", "-q", "origin", "+refs/heads/main:refs/heads/main"], cwd=path, timeout=90)
    blobs = set()
    for c in run(["git", "rev-list", "refs/heads/main"], cwd=path).split():
        b = run(["git", "rev-parse", "-q", "--verify", f"{c}:{piece_file}"], cwd=path, check=False)
        if b:
            blobs.add(b)
    if not blobs:
        raise Infra("the starter repo has no " + piece_file)
    return blobs


# ───────────────────────── the check, in a real browser ─────────────────────────

CSP = ("default-src 'self'; script-src 'self' 'unsafe-inline' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
       "media-src 'self' data: blob:; font-src 'self' data:; worker-src 'self' blob:; connect-src 'self' data: blob:; "
       "form-action 'none'; base-uri 'none'")


class RoomServer:
    """Serves the room from this checkout on 127.0.0.1, with some files swapped for candidates held in memory."""

    def __init__(self, root):
        self.root = root
        self.overrides = {}
        outer = self

        class H(http.server.SimpleHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def end_headers(self):
                self.send_header("Content-Security-Policy", CSP)
                self.send_header("Cache-Control", "no-store")
                super().end_headers()

            def do_GET(self):
                path = self.path.split("?", 1)[0]
                if path in outer.overrides:
                    body = outer.overrides[path]
                    self.send_response(200)
                    self.send_header("Content-Type", "text/javascript" if path.endswith(".js") else "application/json")
                    self.send_header("Content-Length", str(len(body)))
                    self.end_headers()
                    self.wfile.write(body)
                    return
                super().do_GET()

        self.httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(H, directory=root))
        self.base = f"http://127.0.0.1:{self.httpd.server_address[1]}"
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()

    def close(self):
        self.httpd.shutdown()


GL_ARGS = [["--use-gl=angle", "--use-angle=metal", "--ignore-gpu-blocklist"],
           ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]]
LOOK_LIMIT_S = 75      # one look at the room; a page that hangs is killed at this point

# The room's own page holds one frame: group 11's scanner (#scan-frame in #scan-dialog), empty until a visitor
# opens it and then only ever the room's board/camera.html. That one frame is furniture; any other frame is not.
STATE_JS = """() => {
  const ownFrame = () => {
    const f = document.getElementById('scan-frame'), src = f && f.getAttribute('src');
    return f && f.tagName === 'IFRAME' && f.parentElement && f.parentElement.id === 'scan-dialog'
      && (!src || new URL(src, location.href).href.startsWith(new URL('board/camera.html', location.href).href)) ? f : null;
  };
  return {
  frames: __commons.frames, groups: Object.assign({}, __commons.groups), errors: __commons.errors.slice(0, 40),
  rows: document.querySelectorAll('#rows .row').length,
  furniture: !!(document.querySelector('canvas') && document.getElementById('legend') && document.getElementById('title') && document.getElementById('nav'))
    && [...document.querySelectorAll('iframe, frame, object, embed')].every(e => e === ownFrame()),
  tris: (__commons.info && (__commons.info.sceneTriangles || __commons.info.triangles)) || 0,
  strays: __commons.strays || 0
}; }"""

# Runs in the check page before anything else. WebRTC can reach other machines past every other gate, so it is
# taken away. A piece has no business in the browser's storage (the bench page keeps a group's key there on
# the public site), so a touch is reported, with the group whose file is on the call stack ("localStorage g11").
# config.json "may_use" lets one named group touch one named thing (Brophy Hall reads its saved portraits);
# a touch from any other group, or from code no group file is on the stack for, is still refused.
INIT_JS = """(() => {
  const who = () => { try { const m = /\\/groups\\/(\\d\\d)\\/output\\.js/.exec(new Error().stack || ''); return m ? ' g' + (+m[1]) : ''; } catch (e) { return ''; } };
  const saw = what => { try { console.debug('COLLECTOR-SAW ' + what + who()); } catch (e) {} };
  for (const k of ['RTCPeerConnection', 'webkitRTCPeerConnection']) {
    try { Object.defineProperty(window, k, { value: function () { saw('network (WebRTC)'); throw new Error('WebRTC is not part of the room'); }, configurable: true }); } catch (e) {}
  }
  for (const name of ['localStorage', 'sessionStorage', 'indexedDB', 'caches']) {
    try { const real = window[name]; Object.defineProperty(window, name, { get() { saw(name); return real; }, configurable: true }); } catch (e) {}
  }
  try {
    const d = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie');
    Object.defineProperty(document, 'cookie', { get() { saw('cookies'); return d.get.call(document); }, set(v) { saw('cookies'); d.set.call(document, v); } });
  } catch (e) {}
})();"""


def look_child(base_url, g, gl):
    """Runs in its own process (see look). Opens the room, drives group g's number 0, 0.5, 1, 0 (or, with g = 0,
    every group's number 0 then 1), and prints one line of JSON saying what happened."""
    from playwright.sync_api import sync_playwright, TimeoutError as PWTimeout
    res = {"alive": False, "groups": {}, "errors": [], "outside": [], "pageerrors": [], "problem": None, "gl": None}
    with sync_playwright() as p:
        for k in ([gl] if gl in (0, 1) else [0, 1]):
            # the browser's own sandbox stays on (Playwright turns it off unless asked); the page cannot tell it is driven
            browser = p.chromium.launch(chromium_sandbox=True, args=GL_ARGS[k] + [
                "--force-webrtc-ip-handling-policy=disable_non_proxied_udp", "--disable-blink-features=AutomationControlled"])
            try:
                ctx = browser.new_context(viewport={"width": 800, "height": 500}, service_workers="block")
                ctx.add_init_script(INIT_JS)

                def gate(route):
                    url = route.request.url
                    if url.startswith(base_url + "/"):
                        route.continue_()
                    else:
                        res["outside"].append(url[:200])
                        route.abort()
                ctx.route("**/*", gate)

                def ws_gate(ws):
                    res["outside"].append(ws.url[:200])
                    ws.close()
                ctx.route_web_socket("**/*", ws_gate)
                page = ctx.new_page()
                navs = []
                page.on("pageerror", lambda e: res["pageerrors"].append(str(e)[:300]))

                def heard(msg):
                    # the browser itself refuses a request the page's policy forbids, before the gate above sees it
                    m = re.search(r"Content Security Policy", msg.text) and re.search(r"'((?:https?|wss?|data|blob)[^']*)'", msg.text)
                    if m:
                        res["outside"].append(m.group(1)[:200])
                    elif msg.text.startswith("COLLECTOR-SAW "):
                        what = re.sub(r" g(\d+)$", r" (group \1)", msg.text[14:60])
                        res["outside"].append("the browser's " + what)
                page.on("console", heard)
                page.on("dialog", lambda d: (res["outside"].append("a dialog box"), d.dismiss()))
                page.on("framenavigated", lambda f: navs.append(f.url) if f is page.main_frame else None)
                ctx.on("page", lambda pg: res["outside"].append("a new window") if pg is not page else None)
                q = "?pin=all:0&still=1&ladder=0&lite=1" + (f"&focus={g}" if g else "")
                try:
                    page.goto(base_url + "/index.html" + q, wait_until="load", timeout=20000)
                    page.wait_for_function("() => window.__commons && __commons.frames > 5", timeout=20000)
                except PWTimeout:
                    res["problem"] = "the room did not start"       # with g, the caller has already seen the room start without the file
                    continue
                res["gl"] = k
                try:
                    page.wait_for_function("() => Object.keys(__commons.groups).length >= 11 && Object.values(__commons.groups).every(s => s !== 'loading')", timeout=15000)
                    steps = [([g], v, 45) for v in (0, 0.5, 1, 0)] if g else [(None, 0, 30), (None, 1, 100)]
                    for which, v, frames in steps:
                        f0 = page.evaluate("() => __commons.frames")
                        page.evaluate("([which, v]) => { for (const g of (which || Object.keys(__commons.groups))) __commons.pin(+g, v); }", [which, v])
                        page.wait_for_function("f0 => __commons.frames > f0", arg=f0 + frames, timeout=25000)
                    s = page.evaluate(STATE_JS)
                    res.update(alive=True, groups=s["groups"], errors=s["errors"], problem=None, tris=s["tris"], strays=s["strays"])
                    if len(navs) > 1 or page.url.split("?")[0] != base_url + "/index.html":
                        res["problem"] = "the page was reloaded or sent to another address"
                    elif not s["furniture"] or s["rows"] != 11:
                        res["problem"] = "the page's own title, list or buttons were changed or removed"
                except PWTimeout:
                    res["problem"] = "the page stopped responding (a loop that never ends, or far too much work in one frame)"
                except Exception as e:                              # noqa: BLE001
                    res["problem"] = "the page broke: " + str(e).split("\n")[0][:200]
                break
            finally:
                try:
                    browser.close()
                except Exception:                                   # noqa: BLE001
                    pass
    print("LOOK " + json.dumps(res), flush=True)


_gl = "auto"
_child = None


def kill_child():
    """Stop the look that is running now, browser and all."""
    if _child is not None:
        try:
            os.killpg(_child.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        _child.wait()


def look(server, g=0):
    """One look at the room as the server now serves it, in a child process that is killed if the page hangs.
    Returns {"alive", "groups": {g: 'ok'|'off'|'loading'}, "errors", "outside", "pageerrors", "problem"}.
    "problem" is what a visitor would have seen go wrong; None means the page behaved."""
    global _gl
    global _child
    proc = _child = subprocess.Popen([sys.executable, os.path.abspath(__file__), "--look-child", server.base, str(g), str(_gl)],
                                     stdout=subprocess.PIPE, stderr=subprocess.PIPE, start_new_session=True)
    try:
        out, err = proc.communicate(timeout=LOOK_LIMIT_S)
    except subprocess.TimeoutExpired:
        kill_child()
        return {"alive": False, "groups": {}, "errors": [], "outside": [], "pageerrors": [], "hung": True,
                "problem": "the page stopped responding (a loop that never ends, or far too much work in one frame)"}
    finally:
        _child = None
    for line in out.decode("utf-8", "replace").splitlines():
        if line.startswith("LOOK "):
            res = json.loads(line[5:])
            res["groups"] = {int(k): v for k, v in res["groups"].items()}
            res["outside"] = [u for u in res["outside"] if u not in MAY_USE]
            if res.get("gl") in (0, 1):
                _gl = res["gl"]
            return res
    raise Infra("the check browser did not run: " + (out + b" " + err).decode("utf-8", "replace").strip()[-500:])


MAX_TRIANGLES = 500000     # what one piece may add to the picture; the whole room with eleven stand-ins is about 10,000


def shaky(got):
    """True when a look failed in a way a slow moment on this machine could also cause. Such a look is taken again."""
    return bool(got.get("hung") or (got["problem"] and re.search(r"did not start|stopped responding|page broke", got["problem"])))


def verdict(g, base, got):
    """Why this group's candidate may not go in, or None if it may. base is the room without it, got is the room with it."""
    outside = [u for u in got["outside"] if u not in base["outside"]]       # what the room already did without this file is not this file's doing
    if outside:
        where = re.sub(r"^(\w+://[^/]+).*", r"\1", outside[0])
        return f"The file reached for something outside the room ({where}). A piece uses only what make() hands it."
    if got["problem"]:
        return "With this file in the room, " + got["problem"] + "."
    mine = [e["message"] for e in got["errors"] if int(e.get("g", 0)) == g]
    if got["groups"].get(g) != "ok":
        return "The room switched the piece off: " + (mine[0] if mine else "it never finished loading")
    hurt = [h for h, s in got["groups"].items() if h != g and s != "ok" and base["groups"].get(h) == "ok"]
    if hurt:
        return f"With this file in the room, group {hurt[0]}'s piece stopped. A piece touches only its own anchor."
    if got.get("strays", 0) > base.get("strays", 0):
        return "The file added things to the room outside its own anchor. Everything a piece makes goes under anchor."
    if got.get("tris", 0) - base.get("tris", 0) > MAX_TRIANGLES:
        return f"The piece draws about {round(got['tris'] - base.get('tris', 0), -3):,} triangles. The limit is {MAX_TRIANGLES:,}: a school laptop cannot draw that many."
    thrown = [e for e in got["pageerrors"] if e not in base["pageerrors"]]
    if thrown:
        return "The file threw an error outside make() and update(): " + thrown[0]
    return None


def room_ok(base, whole, new):
    """Did the whole room behave with the new files in it? new: the groups whose files are new."""
    strays = [u for u in whole["outside"] if u not in base["outside"]]
    bad = [g for g in new if whole["groups"].get(g) != "ok"]
    lost = [h for h, st in base["groups"].items() if st == "ok" and whole["groups"].get(h) != "ok" and h not in new]
    return bool(whole["alive"] and not whole["problem"] and not strays and not bad and not lost
                and whole.get("strays", 0) <= base.get("strays", 0))


# ───────────────────────── one run ─────────────────────────

def main():
    if len(sys.argv) == 5 and sys.argv[1] == "--look-child":
        look_child(sys.argv[2], int(sys.argv[3]), int(sys.argv[4]) if sys.argv[4].isdigit() else "auto")
        return 0
    ap = argparse.ArgumentParser(description="Collect each group's merged output.js into the room.")
    ap.add_argument("--map", required=True, help="the teacher's group map (number, repo, members); private, not in this repo")
    ap.add_argument("--work", required=True, help="a folder for bare copies of the group repos and the heartbeat file")
    ap.add_argument("--room", default=os.path.dirname(HERE), help="the checkout of this repo to publish from (default: the one this file is in)")
    ap.add_argument("--dry-run", action="store_true", help="check and print; write, commit and push nothing")
    ap.add_argument("--no-push", action="store_true", help="commit in the checkout but do not push (for tests)")
    ap.add_argument("--hold", type=int, action="append", default=[], metavar="N", help="put group N back on its stand-in and leave it there")
    ap.add_argument("--release", type=int, action="append", default=[], metavar="N", help="undo --hold N")
    ap.add_argument("--ignore-freeze", action="store_true", help="collect the tops of main even after the freeze")
    ap.add_argument("--recheck", action="store_true", help="look again at files already refused")
    ap.add_argument("--now", help="pretend it is this time (ISO, for testing the freeze)")
    a = ap.parse_args()

    def too_long(*_):
        kill_child()
        raise Infra(f"the run passed {RUN_LIMIT_S} seconds")
    signal.signal(signal.SIGALRM, too_long)
    signal.alarm(RUN_LIMIT_S)
    started = time.time()

    room, work = os.path.abspath(a.room), os.path.abspath(a.work)
    os.makedirs(work, exist_ok=True)
    cfg = json.load(open(os.path.join(room, "collector", "config.json")))
    piece_file = cfg["piece_file"]
    global MAY_USE
    MAY_USE = {f"the browser's {what} (group {int(g)})" for g, things in cfg.get("may_use", {}).items() for what in things}
    freeze = dt.datetime.fromisoformat(cfg["freeze_at"])
    now = dt.datetime.fromisoformat(a.now).astimezone() if a.now else dt.datetime.now().astimezone()
    groups = sorted(json.load(open(a.map))["groups"], key=lambda x: x["number"])
    numbers = [G["number"] for G in groups]
    names = Names([m for G in groups for m in G.get("members", [])])
    global NAMES
    NAMES = names
    left = lambda: RUN_LIMIT_S - (time.time() - started)            # seconds this run still has

    status_path = os.path.join(room, "groups", "status.json")
    try:
        status = json.load(open(status_path))
    except FileNotFoundError:
        status = {"groups": []}
    before = json.dumps(status, sort_keys=True)
    rows = {r["g"]: r for r in status.get("groups", [])}

    if run(["git", "status", "--porcelain"], cwd=room):
        raise Infra("the room checkout has changes that are not committed; refusing to publish from it")

    # Which commit of each main counts? Before the freeze: the top. From the freeze on: what main held when it struck.
    at_freeze = now >= freeze + dt.timedelta(seconds=FREEZE_SETTLE_S) and not a.ignore_freeze
    levers = bool(a.hold or a.release)
    if freeze <= now and not at_freeze and not a.ignore_freeze and not levers:
        log("the freeze has struck; the freeze run starts two minutes after it")
        return 0
    if at_freeze and status.get("frozen") and not levers:
        log(f"frozen at {status.get('frozen_at')}: nothing collected")
        return 0
    freezing = at_freeze and not status.get("frozen")
    if freezing:
        log("FREEZE RUN: collecting what each main held at", cfg["freeze_at"])

    notes, touched = [], set()
    for g in a.hold + a.release:
        if g not in numbers:
            raise Infra(f"no group {g} in the map")
    for g in a.hold:
        rows.setdefault(g, {"g": g})["held"] = True
    for g in a.release:
        r = rows.setdefault(g, {"g": g})
        r.pop("held", None)
        r.pop("blob", None)                 # so its file is read and checked afresh below
        notes.append(f"group {g} released")

    starters = starter_blobs(work, cfg["starter_repo"], piece_file)

    # 1. read every group's main
    cands, unread, deferred = {}, [], []
    for G in groups:
        g, repo = G["number"], G["repo"]
        r = rows.setdefault(g, {"g": g})
        r.setdefault("showing", "standin")
        if r.get("held"):
            continue
        try:
            path = fetch_repo(work, g, repo)
            if at_freeze:
                sha = sha_at_freeze(repo, path, freeze)
                if not sha:
                    r["note"] = "main had no commit when the room froze"
                    continue
            else:
                if not a.now and not a.ignore_freeze and dt.datetime.now().astimezone() >= freeze:
                    continue                # the freeze struck while this run was reading: the freeze run decides this one
                sha = run(["git", "rev-parse", "refs/heads/main"], cwd=path)
            blob = run(["git", "rev-parse", "-q", "--verify", f"{sha}:{piece_file}"], cwd=path, check=False)
            when = run(["git", "show", "-s", "--format=%cI", sha], cwd=path)
            kind = run(["git", "cat-file", "-t", blob], cwd=path) if blob else ""
            size = int(run(["git", "cat-file", "-s", blob], cwd=path)) if kind == "blob" else 0
        except Exception as e:                                       # noqa: BLE001  one group's repo never stops the others
            err = getattr(e, "stderr", None) or str(e).encode()
            log(f"  group {g}: could not read {repo}: {err.decode('utf-8', 'replace').strip()[:200]}")
            unread.append(g)
            continue
        if kind != "blob":
            if (r.get("problem") or {}).get("commit") != sha[:7]:
                refuse(r, sha, "", now, f"There is no file named {piece_file} at the top level of main." if not blob else f"{piece_file} on main is a folder, not a file.")
                log(f"  group {g}: REFUSED {sha[:7]}: {r['problem']['why']}")
            continue
        if blob in starters:
            r["note"] = "nothing merged yet: main holds the starter file" if r["showing"] == "standin" else "main holds the starter file again; the room keeps the last piece that ran"
            r.pop("problem", None)
            continue
        r.pop("note", None)
        if blob == r.get("blob") and r["showing"] == "piece":
            r.pop("problem", None)          # what is published is what main holds
            continue
        prob = r.get("problem") or {}
        if blob == prob.get("blob") and prob.get("validator") == VALIDATOR and not a.recheck:
            continue                        # already refused; nothing new to look at
        if size > cfg["max_bytes"]:
            refuse(r, sha, blob, now, f"{piece_file} is {size // 1000} KB. The limit is {cfg['max_bytes'] // 1000} KB.")
            log(f"  group {g}: REFUSED {sha[:7]}: {r['problem']['why']}")
            continue
        cands[g] = {"sha": sha, "blob": blob, "when": when, "raw": run(["git", "cat-file", "blob", blob], cwd=path, binary=True)}

    # 2. the checks that need no browser
    ready = {}
    for g, c in cands.items():
        r, why = rows[g], None
        src = None
        if len(c["raw"]) > cfg["max_bytes"]:
            why = f"{piece_file} is {len(c['raw']) // 1000} KB. The limit is {cfg['max_bytes'] // 1000} KB."
        else:
            try:
                src = c["raw"].decode("utf-8")
            except UnicodeDecodeError:
                why = f"{piece_file} is not plain text."
        if src is not None:
            line = find_import(src)
            text, blanked, name_line = names.clean(src)
            if "\x00" in src:
                why = f"{piece_file} is not plain text."
            elif not src.strip():
                why = f"{piece_file} is empty."
            elif line:
                why = f"Line {line} has an import. A piece gets THREE from make() and imports nothing (README rule 2)."
            elif not re.search(r"export\s+(?:async\s+)?function\s+make\b|export\s+(?:const|let|var)\s+make\b|export\s*\{[^}]*\bmake\b", text):
                why = "The file does not export a function named make. Its first line of code stays: export function make({ THREE, anchor, hue }) (README rule 1)."
            elif name_line:
                why = f"Line {name_line} has a student's name or login in the code itself. The room is a public page: take it out."
            else:
                c["text"], c["blanked"] = text, blanked
                ready[g] = c
        if why:
            refuse(r, c["sha"], c["blob"], now, why)
            log(f"  group {g}: REFUSED {c['sha'][:7]}: {why}")

    # 3. the check in a real browser: each candidate alone, in the room as it is now. Then write, then the whole room.
    accepted = {}
    if ready or a.hold:
        server = RoomServer(room)
        try:
            base = look(server)
            if not base["alive"]:
                base = look(server)
            if not base["alive"]:
                raise Infra("the room as published does not start in the check browser: " + str(base["problem"]))
            if base["outside"]:
                log("  WARNING: a piece already in the room reaches outside it:", base["outside"][:3])
            for g, c in ready.items():
                if left() < 3 * LOOK_LIMIT_S + 60:          # room for this look, one more try at it, and the whole room after
                    log(f"  group {g}: out of time this run; it will be looked at on the next one")
                    deferred.append(g)
                    continue
                gj = json.load(open(os.path.join(room, "groups", nn(g), "group.json")))
                gj["v"] = c["sha"][:7]
                server.overrides = {f"/groups/{nn(g)}/output.js": c["text"].encode(), f"/groups/{nn(g)}/group.json": json.dumps(gj).encode()}
                got = look(server, g)
                if shaky(got):                              # a slow moment on this machine looks the same as a bad file: look twice
                    got = look(server, g)
                why = verdict(g, base, got)
                if why:
                    refuse(rows[g], c["sha"], c["blob"], now, why)
                    log(f"  group {g}: REFUSED {c['sha'][:7]}: {rows[g]['problem']['why']}")
                else:
                    accepted[g] = c
                    log(f"  group {g}: ok {c['sha'][:7]}" + (f" ({c['blanked']} name(s) blanked in comments)" if c["blanked"] else ""))
            server.overrides = {}

            if not a.dry_run and (accepted or a.hold):
                def put(g, c):
                    d = os.path.join(room, "groups", nn(g))
                    write(os.path.join(d, "output.js"), c["text"].encode())
                    set_v(d, c["sha"][:7])

                def unput(g):
                    run(["git", "checkout", "-q", "--", f"groups/{nn(g)}"], cwd=room)

                for g in a.hold:
                    d = os.path.join(room, "groups", nn(g))
                    write(os.path.join(d, "output.js"), open(os.path.join(d, "standin.js"), "rb").read())
                    set_v(d, "standin")
                for g, c in accepted.items():
                    put(g, c)
                # The whole room once more with everything new in it.
                whole = look(server)
                if not room_ok(base, whole, list(accepted)):
                    whole = look(server)
                if not room_ok(base, whole, list(accepted)):
                    # Each file ran alone, yet together something broke. Take them all back out and let them in one
                    # at a time; the one that breaks the room is refused, the rest go in.
                    log("  the whole room failed with the new files together; letting them in one at a time")
                    for g in accepted:
                        unput(g)
                    if a.hold and not room_ok(base, look(server), []):
                        run(["git", "checkout", "-q", "--", "groups"], cwd=room)
                        raise Infra("the room failed with only stand-ins put back; nothing published")
                    kept = {}
                    for g, c in accepted.items():
                        if left() < 2 * LOOK_LIMIT_S + 30:
                            log(f"  group {g}: out of time this run; it will be looked at on the next one")
                            deferred.append(g)
                            continue
                        put(g, c)
                        whole = look(server)
                        if not room_ok(base, whole, list(kept) + [g]):
                            whole = look(server)
                        if room_ok(base, whole, list(kept) + [g]):
                            kept[g] = c
                        else:
                            unput(g)
                            said = next((e["message"] for e in whole["errors"] if int(e.get("g", 0)) == g), "")
                            refuse(rows[g], c["sha"], c["blob"], now, "The piece ran alone, but the room did not hold up with it beside the other pieces"
                                   + (": " + said if said else ". It may be too much work for one frame, or it touches things outside its own anchor."))
                            log(f"  group {g}: REFUSED {c['sha'][:7]}: {rows[g]['problem']['why']}")
                    accepted = kept
        finally:
            server.close()

    for g in a.hold:
        r = rows[g]
        for k in ("commit", "committed", "blob", "published", "problem"):
            r.pop(k, None)
        r.update(showing="standin", note="held on the stand-in by the teacher")
        notes.append(f"group {g} held on its stand-in")
        touched.update({f"groups/{nn(g)}/output.js", f"groups/{nn(g)}/group.json"})
    for g, c in accepted.items():
        r = rows[g]
        r.update(showing="piece", commit=c["sha"][:7], committed=c["when"], blob=c["blob"], published=iso(now))
        r.pop("problem", None)
        notes.append(f"group {g} from {c['sha'][:7]}")
        touched.update({f"groups/{nn(g)}/output.js", f"groups/{nn(g)}/group.json"})

    # 4. the record
    if freezing and not unread and not deferred:
        status["frozen"] = True
        status["frozen_at"] = cfg["freeze_at"]
        notes.append("the room is frozen")
    status["about"] = "Written by collector/collect.py. What each station in the room is showing, and why a merged file was not let in. status.html shows this file."
    status["freeze_at"] = cfg["freeze_at"]
    for g in numbers:
        rows[g]["piece"] = json.load(open(os.path.join(room, "groups", nn(g), "group.json"))).get("piece", "")
    status["groups"] = [rows[g] for g in numbers]
    if json.dumps(status, sort_keys=True) != before:
        status["changed_at"] = iso(now)
        touched.add("groups/status.json")
        if not a.dry_run:
            write(status_path, (json.dumps(status, indent=1) + "\n").encode())

    if a.dry_run:
        log("dry run:", "; ".join(notes) or "nothing new", "| would change:", sorted(touched) or "nothing")
        for r in status["groups"]:
            if r.get("problem"):
                log(f"  group {r['g']}: {r['problem']['commit']} is refused: {r['problem']['why']}")
        return 0

    # 5. publish
    if touched and run(["git", "status", "--porcelain"], cwd=room):
        run(["git", "add", "--"] + sorted(touched), cwd=room)
        msg = "collect: " + ("; ".join(notes) if notes else "status")
        run(["git", "commit", "-q", "-m", msg], cwd=room)
        tag = status.get("frozen") and freezing
        if tag:
            run(["git", "tag", "-f", cfg["freeze_tag"]], cwd=room)
        if not a.no_push:
            run(["git", "push", "-q", "--atomic", "origin", "HEAD:main"] + (["refs/tags/" + cfg["freeze_tag"]] if tag else []), cwd=room, timeout=120)
        log("published:", msg)
    else:
        log("nothing new" + (f" ({len(cands)} looked at)" if cands else ""))

    if unread:
        raise Infra(f"could not read the repos of groups {unread}; the others were collected")
    return 0


NAMES = None
MAY_USE = set()     # touches config.json allows, e.g. "the browser's localStorage (group 11)"


def refuse(row, sha, blob, now, why):
    """Record why a file stays out. The words can include text a student's code threw, and the record is public:
    names are blanked, odd characters dropped, and it is kept short."""
    why = re.sub(r"[^\x20-\x7e\u00a0-\ufffd]", " ", str(why))
    if NAMES is not None:
        why = NAMES.elsewhere.sub("[name]", NAMES.in_comment.sub("[name]", why))
    if len(why) > 260:
        why = why[:257] + "..."
    row["problem"] = {"commit": sha[:7], "blob": blob, "when": iso(now), "why": why, "validator": VALIDATOR}


def write(path, data):
    tmp = path + ".tmp"
    with open(tmp, "wb") as f:
        f.write(data)
    os.replace(tmp, path)


def set_v(d, v):
    p = os.path.join(d, "group.json")
    j = json.load(open(p))
    j["v"] = v
    write(p, (json.dumps(j) + "\n").encode())


if __name__ == "__main__":
    try:
        code = main()
    except Infra as e:
        log("COLLECTOR FAILED:", e)
        sys.exit(2)
    except subprocess.CalledProcessError as e:
        log("COLLECTOR FAILED:", " ".join(map(str, e.cmd))[:200], "->", (e.stderr or b"").decode("utf-8", "replace").strip()[:300])
        sys.exit(2)
    except Exception as e:                                           # noqa: BLE001
        log("COLLECTOR FAILED:", type(e).__name__, str(e)[:300])
        sys.exit(2)
    if code == 0 and "--work" in sys.argv and "--dry-run" not in sys.argv:
        with open(os.path.join(sys.argv[sys.argv.index("--work") + 1], "heartbeat"), "w") as f:
            f.write(dt.datetime.now().astimezone().isoformat(timespec="seconds") + "\n")
    sys.exit(code)
