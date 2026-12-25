"""SRV-35: what studio/dev/lap_crossing.py answers on made-up drives, for steady_check.ts:

    python web/src/analysis/dump_steady.py     writes web/src/analysis/fixtures/steady.json

The drives are tests/test_lap_crossing.py's: a receiver that drifts, a good one, one with a pass missed and a false one. Fixes in mm and mm/s, 0.1 s apart."""
import json
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve()
sys.path[:0] = [str(HERE.parents[3]), str(HERE.parents[3] / "tests")]

import test_lap_crossing as made  # noqa: E402

from studio.dev import lap_crossing  # noqa: E402

# np.interp sorts a period's points by a sort that leaves equal ones in any order, and which of two fixes nearest one point of the road comes last is
# worth up to 3 ms of a crossing. Here, as in steady.ts, they stay in the order they were driven.
_argsort = np.argsort
np.argsort = lambda a, *_, **__: _argsort(a, kind="stable")

out = []
for name, seed, laps, how in (("drifts", 11, 8, {"gps_drift": (4.0, 30.0), "line_wander_m": 0.7}), ("good", 13, 6, {"line_wander_m": 0.7}),
                              ("missed", 14, 9, {"gps_drift": (4.0, 30.0)})):
    t, xy, v, line, true = made.drive(seed, laps=laps, **how)
    xy, v, t0 = np.round(xy, 3), np.round(v, 3), round(float(t[0]), 3)
    t = t0 + 0.1 * np.arange(len(t))
    c = made.today(t, xy, line)
    if name == "missed":
        c = np.sort(np.r_[np.delete(c, 5), 0.5 * (c[7] + c[8])])
    fit = lap_crossing.fit(t, xy, v, c, line)
    mm = [np.diff(np.round(1000 * k).astype(int), prepend=0).tolist() for k in (*xy.T, v)]
    out.append({"name": name, "t0": t0, "dx": mm[0], "dy": mm[1], "dv": mm[2], "line": [*map(float, line[0]), *map(float, line[1])], "crossings": c.tolist(),
                "true": [x for x in true.tolist() if fit.times[0] - 3 < x < fit.times[-1] + 3], "times": fit.times.tolist(), "sigma": fit.sigma.tolist(), "stint": fit.stint.tolist()})
(HERE.parent / "fixtures/steady.json").write_text(json.dumps(out, separators=(",", ":")) + "\n")
