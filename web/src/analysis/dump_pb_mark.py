"""WEB-113.17: the lap card's "NEW PB" oracle — fixtures/pb_mark.json, read by check.mjs.

Seeded libraries of one track (rows with a GPS clock, some run the other way round, some a second
camera of the same heat, some with the best's own time, some a few hundredths away), and per library
one session among them: what the REAL `LibraryController._decide_card` (over `library.pb_moment_for`,
`pb_standing_for`, `previous_pb`) and `share_card.pb_mark` print for it, "" for no mark. Starts are
midday UTC, so their local day is the same wherever this and the check run.

Run from the repo root, jailed:
  QT_QPA_PLATFORM=offscreen PACER_APP_SUPPORT_JAIL=1 .pixi/envs/default/bin/python \
      web/src/analysis/dump_pb_mark.py [out.json]
"""

import datetime as dt
import json
import os
import random
import sys
from types import SimpleNamespace

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_oracle  # noqa: E402,F401  (puts the repo root on sys.path, asserts the jail)

from studio import library, share_card  # noqa: E402
from studio.library_controller import LibraryController  # noqa: E402

TRACK = "Seeded"
DAY0 = dt.datetime(2026, 1, 3, 12, tzinfo=dt.UTC)


class Judge(LibraryController):
    def __init__(self):
        self.win = SimpleNamespace(session=SimpleNamespace(timing_verified=True, timing_quality=SimpleNamespace(degraded=False)))

    def _best_not_counted(self, entry):
        return False


def row(k, best, start, way):
    ms = int(start.timestamp() * 1000)
    return {"fingerprint": f"GX{k:04d}", "track": TRACK, "best": best, "start_ms": ms, "rotation": way,
            "date": start.date().isoformat(), "verified": True, "degraded": False, "dropout": False}


def main(out_path):
    from studio.dev._jail import divert_app_support
    divert_app_support("pacer-web-pb-mark-")
    rng, judge, cases, marks = random.Random(113), Judge(), [], 0
    for _ in range(1000):
        n, base = rng.randint(1, 6), 44 + rng.random()
        rows = []
        for k in range(n):
            start = DAY0 + dt.timedelta(days=rng.randint(0, 300))
            if rows and rng.random() < 0.25:   # another camera of a heat, or one just past the minute
                start = dt.datetime.fromtimestamp(rows[-1]["start_ms"] / 1000, dt.UTC) + dt.timedelta(seconds=rng.choice((-50, 7, 50, 59, 61, 100)))
            best = rng.choice((base + rng.random(), base - rng.random() / 4, base + rng.randint(-9, 9) / 100, base + 0.5,
                               round(base, 3) + 0.0696 + rng.random() * 8e-4))
            rows.append(row(k, best, start, rng.choice((1, 1, 1, 1, 0, -1))))
        me = max(rows, key=lambda e: e["start_ms"]) if rng.random() < 0.85 else rng.choice(rows)
        standing, prior = judge._decide_card(library.Verdict.REOPEN, me, {"entries": rows})
        want = share_card.pb_mark(standing, me["best"], prior)
        marks += bool(want)
        cases.append({"rows": [[e["fingerprint"], e["best"], e["start_ms"], e["rotation"]] for e in rows], "me": rows.index(me), "want": want})
    assert marks > 100 and len(cases) - marks > 100, marks
    with open(out_path, "w") as f:
        json.dump({"generator": "web/src/analysis/dump_pb_mark.py", "cases": cases}, f, separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): {len(cases)} libraries, {marks} marks, e.g. {[c['want'] for c in cases if c['want']][:3]}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "pb_mark.json"))
