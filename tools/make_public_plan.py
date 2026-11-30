# Writes world/plan.public.json from world/plan.json: walls, columns, bounds and room outlines only.
# No room names, door labels, zone names or source notes reach the page. Run from the repo root after plan.json changes.
import json
p = json.load(open('world/plan.json'))
pub = {"units": "feet", "bounds": p["bounds"], "mainRect": p["mainRect"],
       "walls": [{k: w[k] for k in ("x1", "y1", "x2", "y2", "thickness") if k in w} | ({"glazed": True} if w.get("glazed") else {}) for w in p["walls"]],
       "columns": [{k: c[k] for k in ("x", "y", "size")} for c in p.get("columns", [])],
       "rooms": [r["polygon"] for r in p["rooms"]]}
open('world/plan.public.json', 'w').write(json.dumps(pub, separators=(',', ':')))
print('wrote world/plan.public.json')
