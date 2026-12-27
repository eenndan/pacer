"""What read.mts read of make_faults.py's drivers, with the corner each one's fault is at by the app's own number: what src/app/lead_check.ts holds.

python3 web/scripts/faults/pack.py DIR DIR/read.jsonl > web/scripts/faults/last.json"""

import json
import os
import re
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import make_faults as mf


def corner_of(c, apex_s, corners, centroid):
    """The app's own number of the corner whose apex lies at `apex_s` of the circuit; None: none within 25 m."""
    at = {}
    for k in corners:
        la, lo = mf.sg.to_latlon(np.array([k["apex"][0]]), np.array([k["apex"][1]]), tuple(centroid))
        gap = (float(mf.sg.true_s(c, *mf.sg.to_local(la, lo))[0]) - apex_s) % c.length
        at[k["n"]] = min(gap, c.length - gap)
    n = min(at, key=at.get) if at else None
    return n if n is not None and at[n] < 25 else None


def case(d, r):
    t = json.load(open(f"{d}/{r['id']}/truth.json"))
    tips = {k["n"]: k["tip"] for k in r["corners"]}
    # The first three it ranks, and every other that lost enough to matter; of a driver with neither, the first, so that it is known there were some.
    ranked = [x for x in r["rows"] if x[4]][:3]
    top = [x for x in r["rows"] if x in ranked or float(re.search(r"[\d.]+", x[1])[0]) >= 0.1] or r["rows"][:1]
    slow = re.match(r"Slow exit costing the most: .*?than its best\.", r["exit"])
    return dict(
        id=r["id"],
        fault=t["fault"],
        size=t["size"],
        corner=corner_of(mf.Kart(t["track"]).c, t["apex_s"], r["corners"], r["centroid"]) if t["corner"] else None,
        rows=top,
        crn={str(x[0]): [round(tips[x[0]][0], 4), tips[x[0]][1] and [round(v, 4) for v in tips[x[0]][1]]] for x in top},
        habits={str(x[0]): [round(v, 3) for v in r["habits"][str(x[0])]] for x in top if str(x[0]) in r["habits"]},
        exit=slow[0] if slow else "",
        trend=r["trend"],
    )


if __name__ == "__main__":
    d, read = sys.argv[1:3]
    rows = sorted((json.loads(x) for x in open(read)), key=lambda r: r["id"])
    print("[\n" + ",\n".join(json.dumps(case(d, r), ensure_ascii=False, separators=(",", ":")) for r in rows) + "\n]")
