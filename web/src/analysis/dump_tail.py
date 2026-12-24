"""WEB-263: the desktop's own marker and tail on made-up traces — fixtures/tail.json, read by check.mjs.

Twelve seeded traces at 10 Hz with dropouts. For each, a run of the playhead: ticks as in playback, seeks both ways, stops.
Per tick, what the desktop puts on its map: `timeline.trace_point_at` (the marker), and through `MapView._place_tail` itself
(on a stand-in that has a Session's trace and the real `_PlayheadTail`) the tail's path and the steps it is drawn in.

Run from the repo root, jailed:
  QT_QPA_PLATFORM=offscreen PACER_APP_SUPPORT_JAIL=1 .pixi/envs/default/bin/python web/src/analysis/dump_tail.py [out.json]
"""

import json
import os
import sys
from types import SimpleNamespace

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(HERE))))
assert os.environ.get("PACER_APP_SUPPORT_JAIL"), "run it jailed: PACER_APP_SUPPORT_JAIL=1"

import numpy as np  # noqa: E402
import pyqtgraph as pg  # noqa: E402
from PySide6.QtWidgets import QApplication  # noqa: E402

from studio.map_view import MapView, _PlayheadTail  # noqa: E402
from studio.timeline import trace_point_at  # noqa: E402

N = 90


def trace(rng):
    step = np.where(rng.random(N) < 0.06, 0.36 + 2 * rng.random(N), 0.1 + rng.normal(0, 0.001, N))
    t = np.round(5 + np.cumsum(step), 4)
    return t, np.round(50 * np.cos(t / 7) + rng.normal(0, 0.05, N), 3), np.round(30 * np.sin(t / 5), 3)


def moments(rng, t):
    """Playback at 30 Hz, broken off by a seek (back, on by less than the tail, on by more) or a stop."""
    now, out = float(t[0]) - 0.5, []
    while len(out) < 45:
        r = rng.random()
        now += -3 * rng.random() if r < 0.08 else 4 * rng.random() if r < 0.2 else 0 if r < 0.25 else 0.0333 * rng.integers(1, 9)
        out.append(round(now, 4))
    return out


def main(out_path):
    QApplication.instance() or QApplication([])
    plot, runs = pg.PlotWidget(), []
    for seed in range(12):
        rng = np.random.default_rng([263, seed])
        t, x, y = trace(rng)
        view = SimpleNamespace(session=SimpleNamespace(tt=t, tx=x, ty=y), _tail=_PlayheadTail(plot), _tail_from=None, _tail_last=None)
        ticks = []
        for q in moments(rng, t):
            view._tail.clear()
            MapView._place_tail(view, q)
            px, py = view._tail.xy
            ticks.append([q, list(trace_point_at(t, x, y, q)), np.column_stack((px, py)).tolist(),
                          [np.column_stack(s).tolist() for s in view._tail.steps()]])
        runs.append({"t": t.tolist(), "x": x.tolist(), "y": y.tolist(), "ticks": ticks})
    def short(v):
        return round(v, 7) if isinstance(v, float) else [short(w) for w in v] if isinstance(v, list) else v
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump([{k: short(v) for k, v in r.items()} for r in runs], f, separators=(",", ":"))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "tail.json"))
