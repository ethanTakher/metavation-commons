# The live-path check. Run from anywhere:  ~/.venvs/playwright/bin/python tools/check_live.py [port]
# Starts its own server (port 8760-8769). Tests: the line parser and range mapping, the sandbox (a real group, a broken
# temporary copy, try again), and bench.html (no board) -> the real relay -> index.html?source=relay.
# The relay test needs group 3's key from the relay's key file. Set METAVATION_KEYS to that file's path; without it that part is skipped.
import sys, json, os, subprocess, time, shutil
from playwright.sync_api import sync_playwright
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(REPO); os.makedirs("shots", exist_ok=True)
PORT = sys.argv[1] if len(sys.argv) > 1 else "8764"
assert 8760 <= int(PORT) <= 8769
server = subprocess.Popen([sys.executable, "-m", "http.server", PORT], cwd=REPO, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1.0)
BASE = f"http://localhost:{PORT}/"
ARGS = ["--use-gl=angle", "--use-angle=metal", "--ignore-gpu-blocklist"]
RELAY = "wss://relay.aaand.space/room/ic"
ok_all = True
def say(name, cond, extra=""):
    global ok_all; ok_all = ok_all and bool(cond)
    print(("PASS " if cond else "FAIL ") + name + (" :: " + str(extra) if extra != "" else ""))
def page(b, w, h, q, key=None, **ctx):
    c = b.new_context(viewport={"width": w, "height": h}, **ctx)
    if key: c.add_init_script(f"try{{if(!localStorage.getItem('commons.bench.03'))localStorage.setItem('commons.bench.03', JSON.stringify({{key:{json.dumps(key)},lo:0,hi:100,name:'cm'}}))}}catch(e){{}}")
    pg = c.new_page(); errs, reqs = [], []
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
    pg.on("request", lambda r: reqs.append(r.url))
    pg.goto(BASE + q); return pg, errs, reqs
def local_only(reqs): return [u for u in reqs if not (u.startswith(BASE) or u.startswith("data:") or u.startswith("blob:"))]
TMP = os.path.join(REPO, "groups", "ZZ-test")
TEMPLATE = open("groups/TEMPLATE/output.js").read()
def tmp(src, name="output.js"):
    os.makedirs(TMP, exist_ok=True); open(os.path.join(TMP, name), "w").write(src)
try:
  with sync_playwright() as p:
    b = p.chromium.launch(args=ARGS)
    # ---- plain functions ----
    pg, errs, _ = page(b, 600, 400, "bench.html?g=3")
    r = pg.evaluate("""async () => { const m = await import('./lib/commons/bench-core.js');
      const lines = ['cm 23.6','cm: 23.6','vol=12','motion 1\\r','  cm   -3 ','cm','23.6','cm 23.6 x','hello world','','cm .5','cm 1e3','Distance: 12.5cm'];
      const parsed = lines.map(l => m.parseLine(l));
      const map = [[50,0,100,false],[-5,0,100,false],[500,0,100,false],[10,100,0,false],[10,0,100,true],[7,7,7,false],[NaN,0,1,false],[30,100,10,false]].map(a => m.mapRange(...a));
      const s = [ m.shouldSend({now:1000,lastAt:null,lastV:0,v:0}), m.shouldSend({now:1030,lastAt:1000,lastV:0,v:0.5}), m.shouldSend({now:1070,lastAt:1000,lastV:0,v:0.5}),
        m.shouldSend({now:1500,lastAt:1000,lastV:0.5,v:0.5}), m.shouldSend({now:1950,lastAt:1000,lastV:0.5,v:0.5}) ];
      return {parsed, map, s}; }""")
    P = r["parsed"]
    say("parser: good lines", P[0] == {"name":"cm","value":23.6} and P[1] == {"name":"cm","value":23.6} and P[2] == {"name":"vol","value":12} and P[3] == {"name":"motion","value":1} and P[4] == {"name":"cm","value":-3} and P[10] == {"name":"cm","value":0.5}, P[:5])
    say("parser: junk lines ignored", all(P[i] is None for i in (5,6,7,8,9,11,12)), [P[i] for i in (5,6,7,8,9,11,12)])
    say("range map", r["map"] == [0.5, 0, 1, 0.9, 0.9, 0, 0, 0.7777777777777778] or all(abs(a-c) < 1e-9 for a, c in zip(r["map"], [0.5, 0, 1, 0.9, 0.9, 0, 0, 7/9])), r["map"])
    say("publish rule: first yes, <66ms no, moved yes, still@500ms no, still@950ms yes", r["s"] == [True, False, True, False, True], r["s"])
    # relay door fallback: first address is dead, second is real
    r = pg.evaluate("""() => new Promise(res => { import('./lib/commons/bench-core.js').then(m => { const log = [];
      const c = m.openRelay(['wss://127.0.0.1:9/dead', %s], { onStatus: (s, d) => { log.push(s + ' ' + d); if (s === 'open') { c.close(); res(log); } } });
      setTimeout(() => { c.close(); res(log.concat('TIMEOUT')); }, 15000); }); })""" % json.dumps(RELAY))
    say("relay: dead first address, falls back to the second", r[-1] == "open " + RELAY, r)
    pg.context.close()

    # ---- sandbox: a real group ----
    pg, errs, reqs = page(b, 1280, 800, "sandbox.html?g=3"); pg.wait_for_timeout(4000)
    s = pg.evaluate("({s:__sandbox.state,f:__sandbox.frames,e:__sandbox.error})"); pg.wait_for_timeout(500); s2 = pg.evaluate("__sandbox.frames")
    say("sandbox g=3: loads, frames advance, no errors", s["s"] == "ok" and s2 > s["f"] and not errs, [s, s2, errs])
    pg.evaluate("__sandbox.set(1)"); pg.wait_for_timeout(3000)
    say("sandbox: slider drives the value", pg.evaluate("__sandbox.value") > 0.95 and pg.inner_text("#read") == "1.00", pg.inner_text("#read"))
    pg.screenshot(path="shots/sandbox-03.png")
    pg.evaluate("__sandbox.set(0)"); pg.click("#breathe"); pg.wait_for_timeout(3000); v1 = pg.evaluate("__sandbox.value"); pg.wait_for_timeout(2500); v2 = pg.evaluate("__sandbox.value")
    say("sandbox: breathe moves the value", v1 != v2 and pg.get_attribute("#breathe", "aria-pressed") == "true", [round(v1, 3), round(v2, 3)])
    say("sandbox: no outside requests", local_only(reqs) == [], local_only(reqs))
    pg.context.close()
    # phone, held upright
    pg, errs, _ = page(b, 390, 844, "sandbox.html?g=3", is_mobile=True, has_touch=True, device_scale_factor=2); pg.wait_for_timeout(3500)
    pg.evaluate("__sandbox.set(0.8)"); pg.wait_for_timeout(1200)
    box = pg.evaluate("(()=>{const p=document.getElementById('panel').getBoundingClientRect(); return [p.bottom<=innerHeight+1, document.documentElement.scrollWidth<=innerWidth, p.height]})()")
    say("sandbox phone 390x844: panel on screen, no sideways scroll, no errors", box[0] and box[1] and not errs, [box, errs])
    pg.screenshot(path="shots/sandbox-phone-390.png"); pg.context.close()

    # ---- sandbox: errors and try again (a temporary copy, never a real group folder) ----
    tmp(json.dumps({"g": 0, "piece": "Test piece", "place": "centre", "input": "cm", "hue": 120, "facing": 90}), "group.json")
    bad_make = TEMPLATE.replace("const color = new THREE.Color", "undefinedFunction();\n  const color = new THREE.Color")
    tmp(bad_make)
    line_make = bad_make.split("\n").index("  undefinedFunction();") + 1
    pg, errs, _ = page(b, 1280, 800, "sandbox.html?g=ZZ-test"); pg.wait_for_timeout(2500)
    shown = pg.is_visible("#err"); msg = pg.inner_text("#err-msg"); where = pg.inner_text("#err-where"); code = pg.inner_text("#err-code")
    say("error panel: make() throws -> message and line shown", shown and "undefinedFunction" in msg and f"line {line_make}" in where and "undefinedFunction();" in code, [msg, where])
    pg.screenshot(path="shots/sandbox-error.png")
    tmp(TEMPLATE); pg.click("#retry"); pg.wait_for_timeout(1800)
    s = pg.evaluate("({s:__sandbox.state,t:__sandbox.tries,f:__sandbox.frames})")
    say("try again: fixed file loads without a page reload", s["s"] == "ok" and s["t"] == 2 and not pg.is_visible("#err"), s)
    bad_up = TEMPLATE.replace("const tall =", "null.x;\n      const tall =")
    tmp(bad_up); pg.evaluate("__sandbox.retry()"); pg.wait_for_timeout(1800)
    line_up = bad_up.split("\n").index("      null.x;") + 1
    say("error panel: update() throws -> shown with line", pg.is_visible("#err") and f"line {line_up}" in pg.inner_text("#err-where") and "In update()" in pg.inner_text("#err-where"), [pg.inner_text("#err-msg"), pg.inner_text("#err-where")])
    tmp(TEMPLATE.replace("export function make({ THREE, anchor, hue }) {", "export function make({ THREE, anchor, hue } {")); pg.click("#retry"); pg.wait_for_timeout(1500)
    say("error panel: syntax error -> shown, says to look at the console", pg.is_visible("#err") and "F12" in pg.inner_text("#err-where"), [pg.inner_text("#err-msg"), pg.inner_text("#err-where")])
    tmp("export const x = 1;"); pg.click("#retry"); pg.wait_for_timeout(1000)
    say("error panel: no make() -> plain sentence", pg.is_visible("#err") and "make" in pg.inner_text("#err-msg"), pg.inner_text("#err-msg"))
    tmp(TEMPLATE); pg.evaluate("__sandbox.retry(); __sandbox.retry()"); pg.wait_for_timeout(1800)
    say("double Try again leaves one piece", pg.evaluate("__sandbox.pieces()") == 1 and pg.evaluate("__sandbox.state") == "ok", pg.evaluate("__sandbox.pieces()"))
    tmp(bad_make); pg.click("#retry") if pg.is_visible("#retry") else pg.evaluate("__sandbox.retry()"); pg.wait_for_timeout(1200)
    tmp(TEMPLATE); pg.click("#retry"); pg.wait_for_timeout(1500)
    say("try again recovers after the syntax and no-make errors too", pg.evaluate("__sandbox.state") == "ok" and not pg.is_visible("#err"))
    pg.context.close()
    pg, errs, _ = page(b, 390, 844, "sandbox.html?g=ZZ-test", is_mobile=True); tmp(bad_make); pg.reload(); pg.wait_for_timeout(2500)
    r = pg.evaluate("(()=>{const e=document.getElementById('err').getBoundingClientRect();return [e.left>=0,e.right<=innerWidth,document.documentElement.scrollWidth<=innerWidth]})()")
    say("error panel fits a 390 wide phone", all(r), r); pg.screenshot(path="shots/sandbox-error-phone.png"); pg.context.close()

    # ---- sandbox: Open your file (a stubbed picker with a fake handle, the fallback input, and a drop) ----
    FAKE = """window.__fake = {text: '', mod: 1000};
      window.showOpenFilePicker = async () => [{kind: 'file', name: 'output.js', getFile: async () => { if (window.__lose) throw new DOMException('gone', 'NotAllowedError'); return new File([window.__fake.text], 'output.js', {lastModified: window.__fake.mod}); }}];"""
    three = TEMPLATE.replace("anchor.add(box);", "anchor.add(box); for (const k of [1, 2]) { const c = box.clone(); c.position.x = 3 * k; anchor.add(c); }")   # three meshes: not the repo's piece
    c = b.new_context(viewport={"width": 1280, "height": 800}); c.add_init_script(FAKE); pg = c.new_page(); oerrs = []
    pg.on("console", lambda m: oerrs.append(m.text) if m.type == "error" else None); pg.on("pageerror", lambda e: oerrs.append(str(e)))
    pg.goto(BASE + "sandbox.html?g=3"); pg.wait_for_timeout(3000)
    repo_n = pg.evaluate("__sandbox.pieces()"); say("open file: button, starter link and privacy line are on the page", pg.is_visible("#open") and pg.get_attribute("#starter", "download") == "output.js" and pg.get_attribute("#starter", "href") == "groups/TEMPLATE/output.js" and "Nothing is uploaded" in pg.inner_text("#panel") and "repo's copy" in pg.inner_text("#src"), pg.inner_text("#src"))
    pg.evaluate("__fake.text = %s" % json.dumps(three)); pg.click("#open"); pg.wait_for_timeout(2500)
    say("open file: a good file runs in place of the repo's", pg.evaluate("__sandbox.state") == "ok" and pg.evaluate("__sandbox.pieces()") == 3 and repo_n != 3 and not pg.is_visible("#err"), [repo_n, pg.evaluate("__sandbox.pieces()")])
    import re as _re
    say("open file: says which file and when", _re.match(r"Your file: output\.js, loaded \d\d:\d\d:\d\d$", pg.inner_text("#src")) is not None and pg.is_visible("#back"), pg.inner_text("#src"))
    pg.screenshot(path="shots/sandbox-03.png")
    t0 = pg.evaluate("__sandbox.tries"); pg.evaluate("__fake.text = %s; __fake.mod += 5000" % json.dumps(bad_make)); pg.wait_for_timeout(2800)
    say("open file: saving a broken file reloads by itself, right line from the student's text", pg.is_visible("#err") and f"line {line_make}" in pg.inner_text("#err-where") and "output.js" in pg.inner_text("#err-where") and "undefinedFunction();" in pg.inner_text("#err-code") and pg.evaluate("__sandbox.tries") > t0, [pg.inner_text("#err-msg"), pg.inner_text("#err-where")])
    pg.evaluate("__fake.text = %s; __fake.mod += 5000" % json.dumps(three)); pg.wait_for_timeout(2800)
    say("open file: saving the fix recovers with no click", not pg.is_visible("#err") and pg.evaluate("__sandbox.state") == "ok" and pg.evaluate("__sandbox.pieces()") == 3)
    pg.evaluate("__fake.text = %s; __fake.mod += 5000" % json.dumps("import * as T from 'three';\n" + TEMPLATE)); pg.wait_for_timeout(2800)
    say("open file: an import line gets the one-sentence message", pg.is_visible("#err") and "must not import anything" in pg.inner_text("#err-msg") and "Line 1" in pg.inner_text("#err-where"), [pg.inner_text("#err-msg"), pg.inner_text("#err-where")])
    pg.evaluate("__fake.text = %s" % json.dumps(three)); pg.click("#retry"); pg.wait_for_timeout(1500)
    say("open file: Try again re-reads the file", not pg.is_visible("#err") and pg.evaluate("__sandbox.pieces()") == 3)
    pg.evaluate("window.__lose = true"); pg.wait_for_timeout(2500)
    say("open file: lost permission (NotAllowedError) says so instead of claiming the file is loaded", pg.inner_text("#src") == "The page lost access to your file. Press Open your file.", pg.inner_text("#src"))
    pg.click("#back"); pg.wait_for_timeout(2000)
    say("open file: Back to the repo's copy restores the repo file", pg.evaluate("__sandbox.pieces()") == repo_n and "repo's copy" in pg.inner_text("#src") and not pg.is_visible("#back") and pg.evaluate("__sandbox.state") == "ok", pg.inner_text("#src"))
    pg.evaluate("__fake.text = 'x'; __fake.mod += 9000"); pg.wait_for_timeout(2500)
    say("open file: after Back, the old handle is no longer watched", pg.evaluate("__sandbox.state") == "ok" and pg.evaluate("__sandbox.pieces()") == repo_n)
    say("open file: no outside requests, no console errors", not oerrs, oerrs); c.close()
    # no picker: ordinary file input, and a drop
    c = b.new_context(viewport={"width": 1280, "height": 800}); c.add_init_script("delete window.showOpenFilePicker;"); pg = c.new_page(); pg.goto(BASE + "sandbox.html?g=3"); pg.wait_for_timeout(2500)
    say("no picker: says re-pick in one sentence", pg.is_visible("#nopick"), pg.inner_text("#nopick"))
    pg.set_input_files("#pick", files=[{"name": "output.js", "mimeType": "text/javascript", "buffer": three.encode()}]); pg.wait_for_timeout(2000)
    say("no picker: the input loads the file", pg.evaluate("__sandbox.pieces()") == 3 and "Your file: output.js" in pg.inner_text("#src"))
    pg.click("#back"); pg.wait_for_timeout(1500)
    pg.evaluate("""(t) => { const dt = new DataTransfer(); dt.items.add(new File([t], 'output.js', {type: 'text/javascript'}));
      document.dispatchEvent(new DragEvent('dragover', {dataTransfer: dt, bubbles: true})); window.dispatchEvent(new DragEvent('drop', {dataTransfer: dt, bubbles: true, cancelable: true})); }""", three); pg.wait_for_timeout(2000)
    say("drop: a dropped .js file runs", pg.evaluate("__sandbox.pieces()") == 3 and "Your file: output.js" in pg.inner_text("#src"), pg.inner_text("#src")); c.close()
    c = b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, device_scale_factor=2); c.add_init_script(FAKE); pg = c.new_page(); pg.goto(BASE + "sandbox.html?g=3"); pg.wait_for_timeout(2500)
    pg.evaluate("__fake.text = %s" % json.dumps(three)); pg.tap("#open"); pg.wait_for_timeout(2000)
    r = pg.evaluate("(()=>{const p=document.getElementById('panel').getBoundingClientRect();return [p.bottom<=innerHeight+1,document.documentElement.scrollWidth<=innerWidth,p.height/innerHeight]})()")
    say("open file: phone 390x844 panel fits", r[0] and r[1] and r[2] < 0.4, r); pg.wait_for_timeout(1500); pg.screenshot(path="shots/sandbox-open-phone-390.png"); c.close()

    # ---- bench -> relay -> world ----
    kp = os.environ.get("METAVATION_KEYS", "")
    if not kp or not os.path.exists(kp): print("SKIP relay end-to-end: set METAVATION_KEYS to the path of the relay's key file")
    else:
      key = json.load(open(kp))["3"]
      bp, berrs, breqs = page(b, 1280, 800, "bench.html?g=3", key=key); bp.wait_for_timeout(2500)
      say("bench g=3: name from group.json, relay connected", bp.inner_text("#relay") == "connected" and bp.input_value("#name") == "cm" and bp.inner_text("#piece") != "", [bp.inner_text("#relay"), bp.input_value("#name"), bp.inner_text("#piece")])
      bp.click("#m-slider")
      wp, werrs, _ = page(b, 1280, 800, f"index.html?source=relay&url={RELAY}&focus=3&still=1"); wp.wait_for_timeout(3000)
      for want in (0.0, 0.37, 0.9, 0.12):
          bp.evaluate(f"(()=>{{const s=document.getElementById('slider');s.value={want};s.dispatchEvent(new Event('input'))}})()"); wp.wait_for_timeout(2500)
          got = wp.evaluate("__commons.values[3]"); shown = bp.inner_text("#val")
          say(f"relay end to end: bench slider {want} -> world value[3]", abs(got - want) < 0.02 and shown == f"{want:.2f}", f"bench shows {shown}, world reads {got:.4f}")
      st = wp.evaluate("__commons.source + ' / ' + (document.getElementById('source').textContent)")
      bp.evaluate("(()=>{const s=document.getElementById('slider');s.value=0.9;s.dispatchEvent(new Event('input'))})()"); wp.wait_for_timeout(2500)
      bp.screenshot(path="shots/bench-03.png"); wp.screenshot(path="shots/world-relay-03.png")
      say("world source line reads live", "live" in st, st)
      # publish rate: still for 6 s, then moving for 5 s
      bp.evaluate("__bench.sent.length = 0"); bp.wait_for_timeout(6000); still = bp.evaluate("__bench.sent.slice()")
      gaps = [b2 - a for a, b2 in zip(still, still[1:])]
      say("unchanged value is republished: 6 s still", len(still) >= 6 and max(gaps) <= 1100, [len(still), max(gaps) if gaps else None])
      bp.evaluate("__bench.sent.length = 0")
      bp.evaluate("(()=>{let i=0;window.__t=setInterval(()=>{const s=document.getElementById('slider');s.value=(Math.sin(i++/3)+1)/2;s.dispatchEvent(new Event('input'))},10)})()"); bp.wait_for_timeout(5000)
      bp.evaluate("clearInterval(window.__t)"); mv = bp.evaluate("__bench.sent.slice()")
      sec = {}; [sec.__setitem__(int(t // 1000), sec.get(int(t // 1000), 0) + 1) for t in mv]
      say("moving value is capped at 15 a second", max(sec.values()) <= 16 and len(mv) > 40, [len(mv), max(sec.values())])
      # a board, simulated by playing lines into the page's own line reader
      bp.click("#m-board"); bp.evaluate("document.getElementById('lo').value=0;document.getElementById('hi').value=200;document.getElementById('lo').dispatchEvent(new Event('input'));document.getElementById('hi').dispatchEvent(new Event('input'))")
      bp.evaluate("(()=>{for (const l of ['cm 20','junk line','motion 1','cm 50']) __bench.feed(l); window.__f=setInterval(()=>__bench.feed('cm 50'),200)})()")
      names = bp.evaluate("[...document.querySelectorAll('#name option')].map(o=>o.value)")
      bp.wait_for_timeout(2500)
      say("board lines (played in, no real board): name list, value 50 of 0..200 -> 0.25", set(names) >= {"cm", "motion"} and bp.inner_text("#val") == "0.25", [names, bp.inner_text("#val")])
      wp.wait_for_timeout(1500); got = wp.evaluate("__commons.values[3]")
      say("board value reaches the world", abs(got - 0.25) < 0.02, round(got, 4))
      bp.click("#flip"); bp.wait_for_timeout(1200); say("flip: 0.25 -> 0.75", bp.inner_text("#val") == "0.75", bp.inner_text("#val"))
      bp.evaluate("clearInterval(window.__f)"); bp.reload(); bp.wait_for_timeout(1000)
      say("range and flip remembered per group", bp.input_value("#hi") == "200" and bp.get_attribute("#flip", "aria-pressed") == "true", [bp.input_value("#lo"), bp.input_value("#hi")])
      say("bench/world: no outside requests, no console errors", local_only(breqs) == [] and not berrs and not werrs, [local_only(breqs), berrs, werrs])
      bp.context.close(); wp.context.close()
      # a wrong key is refused, said plainly
      wk, werr, _ = page(b, 1280, 800, "bench.html?g=3", key="wrong"); wk.wait_for_timeout(500)
      wk.click("#m-slider"); wk.wait_for_timeout(2500)
      say("wrong key: bench says the relay refused it", "refused" in wk.inner_text("#relay"), wk.inner_text("#relay")); wk.context.close()
    # a foreign ?relay= host is refused; a second tab for the same group does not publish
    c = b.new_context(viewport={"width": 1280, "height": 800}); pg = c.new_page(); socks = []
    pg.on("websocket", lambda w: socks.append(w.url)); pg.goto(BASE + "bench.html?g=3&relay=wss://evil.example/room/ic"); pg.wait_for_timeout(2500)
    say("foreign ?relay= host refused: only the built-in relay is dialled", socks and all("relay.aaand.space" in u or "workers.dev" in u for u in socks) and not any("evil" in u for u in socks), socks)
    pg.goto(BASE + "bench.html?g=3&relay=ws://localhost:9/x"); pg.wait_for_timeout(1500)
    say("local ?relay= still accepted", "ws://localhost:9" in pg.evaluate("__bench.relay"), pg.evaluate("__bench.relay"))
    pg.close()
    p2 = c.new_page(); p2.goto(BASE + "bench.html?g=3"); p2.wait_for_timeout(1000)
    p3 = c.new_page(); p3.goto(BASE + "bench.html?g=3"); p3.wait_for_timeout(1500)
    say("second tab for the same group says so", "Another tab" in p3.inner_text("#msg") and "Another tab" not in p2.inner_text("#msg"), p3.inner_text("#msg")); c.close()
    # no Web Serial: says so, slider still offered
    c = b.new_context(viewport={"width": 1280, "height": 800}); c.add_init_script("Object.defineProperty(navigator,'serial',{value:undefined,configurable:true}); delete Navigator.prototype.serial;")
    pg = c.new_page(); pg.goto(BASE + "bench.html?g=3"); pg.wait_for_timeout(800)
    say("no Web Serial: one-sentence notice, slider shown, Board button off", pg.is_visible("#noserial") and pg.is_visible("#slider") and pg.is_disabled("#m-board"), pg.inner_text("#noserial")); c.close()
    b.close()
finally:
  shutil.rmtree(TMP, ignore_errors=True); server.terminate()
print("ALL PASS" if ok_all else "SOME FAILED"); sys.exit(0 if ok_all else 1)
