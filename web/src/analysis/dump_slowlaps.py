"""WEB-90: the slow-lap notes oracle — fixtures/slowlaps.json, read by check.mjs (its last block).

`sessions`: the REAL `Session.slow_lap_notes` (story.slow_lap_notes over Session._story's inputs:
the clean laps' times, `corner_matrix`, the first timed lap, every crossing that is no lap of the
Laps table) on every synthetic session (dump_oracle.CASES and its cut case, loaded the way
dump_stats_more.py loads them), held at the Laps table's surface as `LapTable._read_slow_notes` holds
them (no ⚠ lap). Per note: [lap n, `story.culprit_cue`, `story.row_text`, its `text`], and the rule.

`seeded`: the branches those tidy sessions miss, through the REAL `story.slow_lap_notes` over
`stats.corner_matrix` on seeded inputs, written beside the answers for the web: every category
(over the lap, one corner, two, partial, spread with and without corners not matched on track), the
"also" list past ALSO_NAMED, the first lap, a lap after a ⊘ lap and after a too-brief crossing, the
atypical-IQR sentence, a blank row, the 0.50 s margin floor, and no grid (no notes).

`real_of(s)` is the sessions' answer on a loaded recording, for `dump_oracle.py --real` only.

Run from the repo root, jailed:
  QT_QPA_PLATFORM=offscreen PACER_APP_SUPPORT_JAIL=1 .pixi/envs/default/bin/python \
      web/src/analysis/dump_slowlaps.py [out.json]
"""

import json
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_oracle as do  # noqa: E402  (puts the repo root on sys.path, asserts the jail)
import numpy as np  # noqa: E402

from studio import data_quality, ingest, load, stats, story  # noqa: E402
from studio.dev import synth_gopro as sg  # noqa: E402
from studio.session import Session  # noqa: E402


def shown_notes(notes, warned=()):
    """The Laps table's notes (`LapTable._read_slow_notes` holds a ⚠ lap out), as the web carries them."""
    notes = [n for n in notes if n.lap_id not in set(warned)]
    if not notes:
        return None
    return {"rule": notes[0].rule,
            "notes": [[n.lap_id + 1, story.culprit_cue(n), story.row_text(n), n.text] for n in notes]}


def session_case(s):
    return shown_notes(s.slow_lap_notes(), data_quality.lap_warnings(s))


def real_of(s):
    """For `dump_oracle.py --real` only: the notes on the recording you name."""
    return {"sessions": {"real": session_case(s)}, "seeded": []}


def seeded():
    out = []

    def add(name, times, cells=None, resolved=None, first=0, left_out=None, best=None):
        ids = sorted(times)
        cm, cids = None, []
        if cells is not None:
            cids = list(range(1, len(cells[0]) + 1))
            res = resolved or [[True] * len(cids) for _ in ids]
            cm = stats.corner_matrix(ids, cids, cells, res)
        best = min(ids, key=lambda i: times[i]) if best is None else best
        notes = story.slow_lap_notes(times, cm, best, first_lap_id=first, left_out=left_out or {})
        out.append({"name": name, "times": [[i, times[i]] for i in ids], "first": first,
                    "leftOut": sorted([k, v] for k, v in (left_out or {}).items()),
                    "matrix": None if cm is None else
                    {"ids": list(cm.lap_ids), "cids": cids, "cells": cm.cells, "resolved": cm.resolved},
                    "want": shown_notes(notes)})

    def grid(n, k, base=6.0):
        """n laps × k corners, a small deterministic wobble (every corner's ▼ step at the 0.30 s floor)."""
        return [[base + c + 0.01 * ((r * 7 + c * 3) % 5) for c in range(k)] for r in range(n)]

    # 12 laps of ~45 s: median 45.20, IQR small, the 0.50 s floor is the margin.
    base = [45.30, 45.12, 45.05, 45.40, 45.20, 45.18, 45.10, 45.08, 45.35, 45.22, 45.25, 45.15]

    def laps(**slow):
        t = dict(enumerate(base))
        for k, v in slow.items():
            t[int(k[1:])] = v
        return t
    # one corner (> half the excess), with two "also" corners and "+1 more"
    g = grid(12, 6)
    g[3][2] += 1.40
    g[3][0] += 0.35
    g[3][4] += 0.31
    g[3][5] += 0.33
    add("one corner, also +1 more", laps(L3=47.40), g)
    # over the lap: the corner lost more than the excess; one more ▼ as "also"
    g = grid(12, 4)
    g[6][1] += 1.50
    g[6][3] += 0.40
    add("over the lap", laps(L6=45.90), g)
    # two corners together, one "also"; the session's first lap is slow too, partial
    g = grid(12, 5)
    g[5][0] += 0.60
    g[5][3] += 0.55
    g[5][1] += 0.32
    g[0][2] += 0.40
    g[0][4] += 0.35
    add("two corners, twice; the first lap", laps(L5=46.90, L0=46.60), g)
    # spread (no ▼) with corners not matched on track, and plain spread after a too-brief crossing
    g = grid(12, 4)
    res = [[not (r == 8 and c in (1, 3)) for c in range(4)] for r in range(12)]
    add("spread, not matched; after a too-brief crossing", laps(L8=46.10, L10=46.00), g, resolved=res,
        left_out={9: story.AFTER_TOO_BRIEF})
    # after a ⊘ lap (left out): one corner; and the first lap tag wins over a left-out lap before it
    g = grid(12, 3)
    g[7][1] += 0.90
    g[2][0] += 0.80
    t = laps(L7=46.30, L2=46.20)
    add("after a left-out lap; first lap after a sliver", t, g, first=2,
        left_out={1: story.AFTER_TOO_BRIEF, 6: story.AFTER_LEFT_OUT})
    # atypical: the middle half spans over 1.00 s; a blank row (a lap whose cells did not fit)
    wide = {i: 44.0 + 0.4 * i for i in range(10)}
    wide[9], wide[4] = 52.0, 50.0  # lap 5 slow too, its row blank: no note
    g = grid(10, 3)
    g[4] = [1.0, 2.0]              # wrong length: corner_matrix blanks the row
    g[9][0] += 2.50
    add("atypical laps, a blank row", wide, g)
    # near the 0.50 s floor: 0.505 over is not slow here (the median moves with it), 0.52 over is
    g = grid(12, 2)
    g[4][0] += 0.45
    g[9][1] += 0.45
    add("near the margin", laps(L4=45.205 + 0.5, L9=45.2 + 0.52), g)
    # no grid: no notes
    add("no grid", laps(L3=47.0))
    return out


def main(out_path):
    from studio.dev._jail import divert_app_support
    divert_app_support("pacer-web-slowlaps-")
    sessions = {}
    with tempfile.TemporaryDirectory() as tmp:
        for name, args in [*do.CASES, do.CUT_CASE]:
            rec = sg.generate(os.path.join(tmp, name), **args)
            paths = list(rec.paths)
            if name == "damaged":
                ingest.read_recording = load.read_recording = lambda p: do.damage(do.READ(p))
            elif name == "cut":
                ingest.read_recording = load.read_recording = do.READ
                first = Session.load(paths)
                k = min(first.valid_lap_ids(), key=first.lap_time)
                c = max(first.corners.corner_list(), key=lambda c: c.turn_deg)
                t, d, _e = first._lap_time_dist_elapsed(k)
                span = [first.media_clock.to_media(float(np.interp(x, d, t))) for x in (c.enter, c.exit)]
                ingest.read_recording = load.read_recording = do.cut(tuple(span))
            else:
                ingest.read_recording = load.read_recording = do.READ
            sessions[name] = session_case(Session.load(paths))
        ingest.read_recording = load.read_recording = do.READ
    cases = seeded()
    with open(out_path, "w") as f:
        json.dump({"generator": "web/src/analysis/dump_slowlaps.py", "sessions": sessions, "seeded": cases}, f,
                  separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): "
          + ", ".join(f"{k} {len(v['notes']) if v else 0} notes" for k, v in sessions.items())
          + "; seeded " + ", ".join(f"{c['name']}: {len(c['want']['notes']) if c['want'] else 0}" for c in cases))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "slowlaps.json"))
