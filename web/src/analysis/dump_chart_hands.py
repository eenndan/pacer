"""WEB-169: the desktop's readout under the charts and its several laps — fixtures/chart_hands.json, read by check.mjs.

The real `plots_view.PlotsView`, offscreen, over dump_report_html.py's sessions (as dump_lap_table.py): laps selected, the
x-range set, the playhead placed, a datum dropped and the two readout lines read off their labels:

  window  per lap, x-range, playhead and statistic: the window line without its key hint;
  datum   per lap, datum and playhead: the playhead's x and the datum line;
  time    both again with the x-axis on time (WEB-193), and there: every corner's place on the best lap's clock, a datum's
          place before and after the axis was changed under it;
  names   the legend's name of every lap, and which is the best's;
  caps    `LapTable._capped_selection` and `cap_notice` on selections of its own;
  series  the colours and dashes, in their order; the fixed words.

The best lap alone is read against itself here (the web's chart has no Δ to the ideal: `_delta_series` gives the other curve).
Runs in UTC, jailed:
  QT_QPA_PLATFORM=offscreen PACER_APP_SUPPORT_JAIL=1 .pixi/envs/default/bin/python web/src/analysis/dump_chart_hands.py [out.json]
"""

import ast
import json
import os
import sys
import tempfile
from types import SimpleNamespace

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_report_html as rh  # noqa: E402  (puts the repo root on sys.path, asserts the jail)

from studio import central_view as cv  # noqa: E402
from studio import chart_stats as cs  # noqa: E402
from studio import lap_table as lt  # noqa: E402
from studio import plots_view as pv  # noqa: E402

RANGES = [None, (0.2, 0.45), (0.61, 0.64), (-0.1, 0.3), (0.5, 0.501)]
PAIRS = [(0.1, 0.3), (0.62, 0.4), (0.5, 0.505), (0.31, 0.33), (0.02, 0.95)]
SEP = "   ·   "
AXES = []


def read(s):
    v = pv.PlotsView(s)
    v._fit = lambda _label, *seg: SEP.join(seg)
    v._delta_series = lambda _ids, _base, delta, _mode: (delta, False)
    AXES[:] = [v.x_mode_combo.itemText(k) for k in range(v.x_mode_combo.count())]
    ids, best = list(s.valid_lap_ids()), s.best_lap_id()
    out = {"names": [], "window": [], "datum": [], "no": None, "time": {"window": [], "datum": [], "flip": [], "corners": s.corner_plot_positions("time")}}
    try:
        for lap in ids:
            out["names"].append([lap + 1, lap == best, v._curve_label(lap, lap == best)])
        # the best, the slowest and one between: every road (a warp, no warp, the baseline itself)
        by = sorted(ids, key=s.lap_time)
        three = list(dict.fromkeys([best, by[-1], by[len(by) // 2]]))
        for lap, mode in [(lap, mode) for mode in (0, 1) for lap in three]:
            to = out["time"] if mode else out
            v.x_mode_combo.setCurrentIndex(mode)
            v.set_laps([lap])
            v._no_delta_baseline = False
            t0, t1 = s.lap_window(lap)
            times = s._lap_columns(lap)[0]

            def when(f, times=times):  # a sample of the lap: where the web's marker stands
                return float(times[1 + int(f * (len(times) - 3))])
            total = v._x_span()[1]
            for k, r in enumerate(RANGES):
                if r is not None:
                    v.p_speed.setXRange(r[0] * total, r[1] * total, padding=0)
                else:
                    v._reset_x_range()
                    v.p_speed.setXRange(0, total, padding=0)
                t = when(0.13 + 0.2 * k)
                v._place(t)
                for stat in cs.WINDOW_STATS:
                    v._window_stat = stat
                    v._recompute_window()
                    v._update_readouts()
                    lo, hi = v._visible_x_range()
                    to["window"].append([lap + 1, None if r is None else [lo, hi], t - t0, stat, v.window_label.text().split(SEP)[0]])
            v._reset_x_range()
            for a, b in PAIRS:
                v.clear_datum()
                v._place(when(a))
                v.toggle_datum()
                xa, born = v.datum_x(), v.datum_label.text()
                v._place(when(b))
                to["datum"].append([lap + 1, when(a) - t0, when(b) - t0, xa, float(v.cur_speed.value()), born, v.datum_label.text()])
                v.clear_datum()
            if mode:
                v.x_mode_combo.setCurrentIndex(0)
                v._place(when(0.4))
                v.toggle_datum()
                v.x_mode_combo.setCurrentIndex(1)
                out["time"]["flip"].append([lap + 1, when(0.4) - t0, v.datum_x()])
                v.clear_datum()
        v._place(-5.0)
        v.toggle_datum()
        out["no"] = v.datum_label.text()
    finally:
        v.deleteLater()
    return out


def caps():
    out = []
    for times, ids in (([45.0, 44.0, 46.0], [0, 1, 2]), ([45.0, 44.0, 46.0, 43.0, 45.5, 44.5, 47.0], range(7)), ([45.0, 45.0, 45.0, 45.0, 45.0, 45.0, 45.0, 44.0], range(8)),
                       ([50.0 - k for k in range(12)], [0, 2, 3, 4, 5, 7, 8, 9, 11]), ([45.0] * 6, range(6))):
        ids = list(ids)
        kept = lt.LapTable._capped_selection(SimpleNamespace(session=SimpleNamespace(lap_time=lambda i, times=times: times[i])), ids)
        out.append([times, [i + 1 for i in ids], [i + 1 for i in kept], lt.cap_notice(kept, len(ids))])
    return out


def axis_tip():
    """The axis choice's hover: a literal in the panel that mounts it (central_view.py)."""
    with open(cv.__file__, encoding="utf-8") as f:
        calls = [n for n in ast.walk(ast.parse(f.read())) if isinstance(n, ast.Call) and ast.unparse(n.func) == "self.plots.x_mode_combo.setToolTip"]
    assert len(calls) == 1
    return ast.literal_eval(calls[0].args[0])


def main(out_path):
    rh.page = lambda session, _n, _t, synthetic=False: None if isinstance(session, rh.dt._Proxy) or not session.valid_lap_ids() else read(session)
    rh.COACH = []
    with tempfile.TemporaryDirectory(prefix="pacer-web-chart-hands-") as tmp:
        rh.main(os.path.join(tmp, "all.json"))
        with open(os.path.join(tmp, "all.json"), encoding="utf-8") as f:
            got = json.load(f)
    wants = {**{k: v["want"] for k, v in got["sessions"].items()}, **{k: v["want"] for k, v in got["recordings"].items()}}
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump({"generator": "web/src/analysis/dump_chart_hands.py", "caps": caps(), "max": lt.MAX_COMPARE_LAPS, "series": pv.PALETTE, "axes": [AXES, axis_tip(), pv.GAIN_TIME_MODE_NOTE],
                   "dash": [d or [] for d in pv.SERIES_DASH],
                   "stats": [[k, cs.STAT_SHORT[k]] for k in cs.WINDOW_STATS], "statTip": pv.STAT_COMBO_TIP, "tips": [["km/h", 1, pv.readout_tip("km/h")], ["mph", 0.621371, pv.readout_tip("mph")]],
                   "sessions": {k: v for k, v in wants.items() if v}}, f, separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): {len(wants)} sessions")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "chart_hands.json"))
