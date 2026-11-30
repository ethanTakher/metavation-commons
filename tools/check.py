# The single final check. Run from anywhere:  ~/.venvs/playwright/bin/python tools/check.py [port]
# Starts its own server on the repo root (port 8760-8769), stops it by PID at the end.
import sys, json, math, os, subprocess, time
from playwright.sync_api import sync_playwright
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(REPO); os.makedirs("shots", exist_ok=True)
PORT = sys.argv[1] if len(sys.argv) > 1 else "8763"
assert 8760 <= int(PORT) <= 8769
server = subprocess.Popen([sys.executable, "-m", "http.server", PORT], cwd=REPO, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1.0)
BASE = f"http://localhost:{PORT}/index.html"
ARGS = ["--use-gl=angle", "--use-angle=metal", "--ignore-gpu-blocklist"]
STATE = "({f:__commons.frames,g:__commons.groups,i:__commons.info,q:__commons.quality,e:__commons.errors,v:Object.assign({},__commons.values)})"
ok_all = True
def say(name, cond, extra=""):
    global ok_all; ok_all = ok_all and bool(cond)
    print(("PASS " if cond else "FAIL ") + name + (" :: " + str(extra) if extra != "" else ""))
def n_ok(s): return sum(1 for v in s["g"].values() if v == "ok")

def page(b, w, h, q="", route=None):
    pg = b.new_page(viewport={"width": w, "height": h})
    errs, reqs = [], []
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
    pg.on("request", lambda r: reqs.append(r.url))
    if route: route(pg)
    pg.goto(BASE + q)
    return pg, errs, reqs
def shot(b, name, q, wait=5.0, w=1280, h=800):
    pg, errs, _ = page(b, w, h, q); pg.wait_for_timeout(int(wait * 1000)); pg.screenshot(path=f"shots/{name}")
    s = pg.evaluate(STATE); pg.close(); say(f"{name}: clean", len(errs) == 0 and n_ok(s) == 11, errs or ""); return s

try:
  # stations at least 16 ft apart; no names in what the page loads
  st = json.load(open("world/stations.json"))["stations"]
  gap = min(math.hypot(a["x"] - b["x"], a["y"] - b["y"]) for i, a in enumerate(st) for b in st[i + 1:])
  say("eleven stations, at least 16 ft apart", len(st) == 11 and gap >= 16, round(gap, 1))
  say("public plan carries no names", "name" not in open("world/plan.public.json").read())
  with sync_playwright() as p:
    b = p.chromium.launch(args=ARGS)
    for (w, h) in [(1280, 800), (390, 844)]:
        pg, errs, reqs = page(b, w, h)
        pg.wait_for_timeout(4000)
        s1 = pg.evaluate(STATE); pg.wait_for_timeout(1000); s2 = pg.evaluate(STATE)
        tag = f"{w}x{h}"
        say(f"{tag} frames advancing", s2["f"] > s1["f"], f'{s1["f"]} -> {s2["f"]}')
        say(f"{tag} eleven ok", n_ok(s2) == 11 and len(s2["g"]) == 11, s2["g"] if n_ok(s2) != 11 else "")
        say(f"{tag} zero console/page errors", len(errs) == 0, errs or "")
        say(f"{tag} __commons.errors empty", len(s2["e"]) == 0, s2["e"] or "")
        say(f"{tag} page never asks for plan.json or room names", not any(u.endswith("world/plan.json") for u in reqs))
        print(f"     {tag} renderer.info: scene {s2['i']['sceneCalls']} calls / {s2['i']['sceneTriangles']} tris; whole frame {s2['i']['calls']} calls / {s2['i']['triangles']} tris; quality {s2['q']}")
        pg.screenshot(path="shots/overview-1280.png" if w == 1280 else "shots/phone-390.png")
        if w == 390:
            pg.click("#b-walk"); pg.wait_for_timeout(1500); pg.screenshot(path="shots/phone-390-walk.png")
            box = pg.evaluate("(()=>{const a=document.getElementById('step').getBoundingClientRect(),l=document.getElementById('legend').getBoundingClientRect();return [a.bottom,l.top,l.height/innerHeight]})()")
            say("phone: walk button sits above the legend", box[0] <= box[1] + 0.5, box)
            print(f"     phone legend takes {round(box[2] * 100)}% of the height")
        pg.close()
    # broken fixture
    pg, errs, _ = page(b, 1280, 800, "?fixture=broken")
    pg.wait_for_timeout(4500)
    s1 = pg.evaluate(STATE); pg.wait_for_timeout(1500); s2 = pg.evaluate(STATE)
    changing = sum(1 for k in s1["v"] if k != "11" and abs(s1["v"][k] - s2["v"][k]) > 1e-6)
    say("broken: group 11 off", s2["g"]["11"] == "off", s2["e"])
    say("broken: ten others ok", n_ok(s2) == 10)
    say("broken: >=10 values still changing", changing >= 10, changing)
    say("broken: frames advancing", s2["f"] > s1["f"], f'{s1["f"]} -> {s2["f"]}')
    say("broken: no page errors", len(errs) == 0, errs or "")
    pg.screenshot(path="shots/broken-1280.png"); pg.close()
    # a file that will not parse takes out only its own group; fixed, a click on its row brings it back with no reload
    hits = {"n": 0}
    def bad(pg):
        def h(r):
            hits["n"] += 1
            if hits["n"] == 1: r.fulfill(status=200, content_type="text/javascript", body="export function make( {{{ oops")
            else: r.continue_()
        pg.route("**/groups/05/output.js*", h)
    pg, errs, _ = page(b, 1280, 800, "", bad)
    pg.wait_for_timeout(3500); s = pg.evaluate(STATE)
    say("syntax error in 05: only 05 off", s["g"]["5"] == "off" and n_ok(s) == 10, s["e"])
    pg.click("#rows .row:nth-child(5)"); pg.wait_for_timeout(1500); s = pg.evaluate(STATE)
    say("retry: 05 back on with no reload", s["g"]["5"] == "ok" and n_ok(s) == 11, s["g"]["5"])
    pg.close()
    # a file that never arrives must not blank the room
    def stall(pg): pg.route("**/groups/07/output.js*", lambda r: None)
    pg, errs, _ = page(b, 1280, 800, "", stall)
    pg.wait_for_timeout(4000); s1 = pg.evaluate(STATE); pg.wait_for_timeout(800); s2 = pg.evaluate(STATE)
    ready = pg.evaluate("document.body.classList.contains('ready')")
    say("stalled 07: room is up, ten ok, loop running", ready and n_ok(s2) == 10 and s2["f"] > s1["f"] and s2["g"]["7"] in ("loading", "off"), s2["g"]["7"])
    pg.screenshot(path="shots/stalled-1280.png")
    pg.wait_for_timeout(5000); s3 = pg.evaluate(STATE)
    say("stalled 07: given up on after 8 s, marked off", s3["g"]["7"] == "off", s3["g"]["7"])
    pg.close()
    # no float buffers -> the lite path, not a black page
    pg, errs, _ = page(b, 1280, 800, "?float=0"); pg.wait_for_timeout(3500); s = pg.evaluate(STATE)
    say("no float buffer: falls back to lite, eleven ok, clean", len(errs) == 0 and n_ok(s) == 11 and s["q"]["composer"] is False, s["q"]); pg.close()
    # the ladder walks down on a slow machine (headless is one) and says where it is
    pg, errs, _ = page(b, 1280, 800, ""); pg.wait_for_timeout(3500); q0 = pg.evaluate("__commons.quality.rung")
    pg.evaluate("new Promise(r => { const t0 = performance.now(); (function f(){ (__commons.quality.rung >= 3 || performance.now() - t0 > 60000) ? r() : setTimeout(f, 500); })(); })")
    q = pg.evaluate("__commons.quality"); say("quality ladder reports its rung", "rung" in q and len(errs) == 0, f"start {q0} -> {q}")
    pg.screenshot(path="shots/ladder-bottom-1280.png"); pg.close()
    # dead relay: asleep, not dead
    pg, errs, _ = page(b, 1280, 800, "?source=relay&url=ws://localhost:8769/none")
    pg.wait_for_timeout(4000); s1 = pg.evaluate(STATE); pg.wait_for_timeout(1000); s2 = pg.evaluate(STATE)
    asleep = pg.evaluate("document.querySelectorAll('.row.asleep').length")
    say("dead relay: runs, eleven ok, values low and moving, rows marked asleep", s2["f"] > s1["f"] and n_ok(s2) == 11 and max(s2["v"].values()) < 0.4 and s1["v"] != s2["v"] and asleep == 11, asleep)
    pg.close()
    # a chatbot-default lit material must show up
    def lit(pg): pg.route("**/groups/02/output.js*", lambda r: r.fulfill(status=200, content_type="text/javascript",
        body="export function make({THREE,anchor}){const m=new THREE.Mesh(new THREE.SphereGeometry(2.5,32,16),new THREE.MeshStandardMaterial({color:0x3399ff}));m.position.y=3;anchor.add(m);return{update(){}}}"))
    pg, errs, _ = page(b, 1280, 800, "?focus=2&pin=all:0&ladder=0", lit); pg.wait_for_timeout(5000); pg.screenshot(path="shots/litmaterial-1280.png")
    say("lit material: page runs clean", len(errs) == 0, errs or ""); pg.close()
    # the states
    shot(b, "allzero-1280.png", "?pin=all:0&ladder=0&still=1")
    shot(b, "onelit-1280.png", "?pin=all:0,2:1&ladder=0&still=1")
    shot(b, "threelevels-1280.png", "?pin=all:0,5:0.33,6:0.66,1:1&ladder=0&still=1")
    shot(b, "allfull-1280.png", "?pin=all:1&ladder=0&still=1")
    shot(b, "allfull-hue-1280.png", "?pin=all:1&ladder=0&still=1&light=hue")
    shot(b, "allfull-close-1280.png", "?pin=all:1&ladder=0&focus=6")
    shot(b, "walk-1280.png", "?view=walk&ladder=0")
    shot(b, "show-1280.png", "?show=1&ladder=0")
    s = shot(b, "lite-1280.png", "?lite=1"); print("     lite:", s["i"], s["q"])
    shot(b, "lite-allfull-1280.png", "?lite=1&pin=all:1")
    shot(b, "close-1280.png", "?focus=5&ladder=0")
    # one arrival ring, three frames
    pg, errs, _ = page(b, 1280, 800, "?pin=all:0&ladder=0&still=1"); pg.wait_for_timeout(4000)
    pg.evaluate("__commons.pin(2, 1)")
    for i, wait in enumerate([1800, 2200, 2600]):
        pg.wait_for_timeout(wait); pg.screenshot(path=f"shots/ring-{i + 1}.png")
    say("ring: clean", len(errs) == 0, errs or ""); pg.close()
    b.close()
finally:
    server.terminate(); server.wait(timeout=5); print(f"server pid {server.pid} stopped")
print("ALL PASS" if ok_all else "SOME FAILED")
