"""SCRATCH (DO NOT MERGE): print one line per test process from PACER_CI_TIMING_DIR, then totals."""
import glob
import json
import os
import sys

recs = [json.load(open(p)) for p in sorted(glob.glob(os.path.join(sys.argv[1], "*.json")))]
cats = ["import", "qapp_theme", "synth_fetch", "synth_generate", "window", "load", "qtwait",
        "pump", "sleep", "subprocess"]
tot = {c: 0.0 for c in cats + ["rest", "wall"]}
ex = {"fetch_hit": 0, "fetch_miss": 0, "encode": 0, "generate_now": 0}
cnt = {"window": 0, "load": 0}
bg: dict = {}
top = [r for r in recs if not r.get("root")]
kids = [r for r in recs if r.get("root")]
for r in top:
    name = " ".join(os.path.basename(a) for a in r["argv"][:3])
    s = r["self"]
    rest = r["wall"] - sum(s.values())
    for c in cats:
        tot[c] += s.get(c, 0.0)
    tot["rest"] += rest
    tot["wall"] += r["wall"]
    for k in ex:
        ex[k] += r["extra"].get(k, 0)
    for k in cnt:
        cnt[k] += r["count"].get(k, 0)
    for k, v in (r.get("bg") or {}).items():
        bg[k] = bg.get(k, 0.0) + v
    for k, v in (r.get("bg_n") or {}).items():
        bg["n_" + k] = bg.get("n_" + k, 0) + v
    print("CITIMING " + json.dumps({"p": name, "wall": r["wall"], "cpu": r["cpu"],
                                    "rest": round(rest, 2), "self": s, "n": r["count"],
                                    "mark": r["mark"], "x": r["extra"], "bg": r.get("bg"),
                                    "bgn": r.get("bg_n")}, separators=(",", ":")))
print(f"CITIMING-SUMMARY processes={len(top)} children={len(kids)} "
      f"children_wall={sum(r['wall'] for r in kids):.1f}")
for c, v in tot.items():
    print(f"CITIMING-SUMMARY {c:15s} {v:8.1f} s  {100 * v / max(tot['wall'], 1e-9):5.1f} %")
print(f"CITIMING-SUMMARY counts {cnt} cache {ex}")
print(f"CITIMING-SUMMARY off-main-thread {({k: round(v, 1) for k, v in bg.items()})}")
