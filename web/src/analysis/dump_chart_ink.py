"""WEB-168: where time is won and lost on the chart and the map — fixtures/chart_ink.json, read by check.mjs.

Everything is the REAL desktop code, on the synthetic sessions dump_oracle.py cuts:
  brakes   per valid lap, `DrivingChannels.lap_brake_map_markers` (x, y in local metres, peak decel in g),
           `lap_brake_plot_positions` (metres on the best lap's odometer) and `theme.brake_glyph_size`
  styles   per (is the best lap, its place in the pair), the glyph `CentralView._driving_lap_colour` and
           `map_view._brake_style` give it: the chart's symbol, and the map's symbol, fill and edge
  gain     per pair on a real `PlotsView` — every valid lap against the best, and laps against each other —
           `_gain_pair` and `_gain_sign` as runs [sign, from, to] of the 400-point grid, and the legend's rows
  ideal    the Δ chart with "Ideal lap" on, per valid lap alone: whether the button is live, its reason, which
           baseline the chart took, the axis's words, and every 19th point of the curve it draws for the ideal
           (or of the lap's own Δ to it)
`symbols` are pyqtgraph's own paths, `rate`/`gate` the shading's constants, `colours` per palette the two
fills, the ideal line's hue and the map's violet.
No wall clock is read. `real_of` is the same read off a loaded Session (dump_oracle.py --real).

Run from the repo root, jailed:
  QT_QPA_PLATFORM=offscreen PACER_APP_SUPPORT_JAIL=1 .pixi/envs/default/bin/python \
      web/src/analysis/dump_chart_ink.py [OUT.json]
"""
import json
import os
import sys
import tempfile
from types import SimpleNamespace

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_oracle as do  # noqa: E402  (jailed; puts the repository on the path)

from studio import chart_stats, ingest, load, theme  # noqa: E402
from studio.dev import synth_gopro as sg  # noqa: E402
from studio.session import Session  # noqa: E402

STEP = 19   # 0, 19 … 399: both ends of the grid


def runs(sign):
    """[sign, first, last] per run of a non-zero sign."""
    out = []
    for i, v in enumerate(sign):
        if not v:
            continue
        if out and out[-1][0] == int(v) and out[-1][2] == i - 1:
            out[-1][2] = i
        else:
            out.append([int(v), i, i])
    return out


def brakes(s):
    out = []
    for lap in s.valid_lap_ids():
        marks = s.driving.lap_brake_map_markers(lap)
        plot = s.driving.lap_brake_plot_positions(lap, "distance")
        assert [d for _x, _y, d in marks] == [d for _x, d in plot]
        out.append([lap + 1, [[float(x), float(y), float(d), float(px), theme.brake_glyph_size(d)]
                              for (x, y, d), (px, _d) in zip(marks, plot, strict=True)]])
    return out


def styles():
    from studio.central_view import CentralView
    from studio.map_view import _brake_style
    out = []
    for best in (True, False):
        for k in (0, 1):
            f = SimpleNamespace(session=SimpleNamespace(best_lap_id=lambda best=best: 7 if best else 8))
            colour = CentralView._driving_lap_colour(f, 7, k)
            symbol, fill, edge = _brake_style(colour, k)
            out.append([best, k, theme.series_symbol(colour), symbol, fill.name(), edge.name()])
    return out


def gain(pv, s):
    best, valid = s.best_lap_id(), s.valid_lap_ids()
    pairs = [[a] for a in valid if a != best] + [[a, best] for a in valid[:2] if a != best]
    others = [a for a in valid if a != best]
    pairs += [[a, b] for a, b in zip(others, others[1:], strict=False)] + [[best, others[0]]]
    out = []
    for laps in pairs:
        pv.set_laps(laps)
        pair = pv.gain_pair(laps if len(laps) == 2 else [*laps, best])
        sign = pv._gain_sign
        rows = [label.text for sample, label in pv._speed_legend.items if sample.item in pv._gain_samples]
        out.append([pair[0] + 1, pair[1] + 1, runs(sign) if sign is not None else [], rows])
    return out


def ideal(pv, s):
    from PySide6.QtGui import QColor
    out = []
    pv._on_ideal_toggled(True)
    for lap in s.valid_lap_ids():
        pv.set_laps([lap])
        dashed = [c for p, c in pv._curves if p is pv.p_delta and c.name() == "ideal lap"]
        kind = pv.delta_baseline_kind()
        curve = pv._delta_curves[0][2] if kind == "ideal" else dashed[0].yData if dashed else None
        if dashed:
            assert QColor(dashed[0].opts["pen"].color()).name() == QColor(theme.best_sector_colour()).name()
        tip = pv.ideal_btn.toolTip()
        out.append({"lap": lap + 1, "live": pv.ideal_btn.isEnabled(), "why": "" if pv.ideal_btn.isEnabled() else tip[tip.index("Unavailable"):],
                    "kind": kind, "axis": pv.p_delta.getAxis("left").labelText,
                    "y": None if curve is None else [float(v) for v in curve[::STEP] if len(curve) == 400]})
    pv._on_ideal_toggled(False)
    return out


def session_case(s):
    from studio.plots_view import PlotsView
    pv = PlotsView(s)
    try:
        return {"best": s.best_lap_id() + 1, "brakes": brakes(s), "gain": gain(pv, s), "ideal": ideal(pv, s)}
    finally:
        pv.deleteLater()


def real_of(s):
    """For `dump_oracle.py --real` only: the same on the recording you name."""
    return {"sessions": {"real": session_case(s)}, **constants()}


def constants():
    from pyqtgraph.graphicsItems.ScatterPlotItem import Symbols
    from PySide6.QtGui import QColor

    from studio import map_render, plots_view
    sym = {}
    for k in theme.SERIES_SYMBOL:
        path = Symbols[k]
        pts = [[path.elementAt(i).x, path.elementAt(i).y] for i in range(path.elementCount())]
        sym[k] = pts[:-1] if pts[0] == pts[-1] else pts
    was, colours = theme.active_palette(), {}
    try:
        for name in (theme.PALETTE_STANDARD, theme.PALETTE_COLORBLIND):
            theme.set_palette(name)
            colours[name] = [QColor(c).name() for c in (theme.ahead_colour(), theme.behind_colour(), theme.best_sector_colour(),
                                                        theme.MAP_BRAKE_COLOR)]
    finally:
        theme.set_palette(was)
    decels = [0.0, 0.1, 0.16, 0.2371, 0.3, 0.45, 0.9]
    return {"styles": styles(), "symbols": sym, "shapes": theme.SERIES_SYMBOL, "colours": colours, "gate": chart_stats.GAIN_GATE_KMH, "rate": map_render.RATE_FLAT_EPS_SS,
            "alpha": plots_view.GAIN_FILL_ALPHA, "tips": [plots_view.gain_tip(None), plots_view.gain_tip("mph")],
            "ideal": [plots_view.IDEAL_IS_BASELINE_TIP, plots_view.IDEAL_IS_ONE_LAP_TIP, plots_view.NO_IDEAL_TIP],
            "sizes": [[d, theme.brake_glyph_size(d)] for d in decels]}


def main(out_path):
    from studio.dev._jail import divert_app_support
    divert_app_support("pacer-web-ink-")
    from PySide6.QtWidgets import QApplication
    _app = QApplication.instance() or QApplication([])  # noqa: F841  (PlotsView is a widget)
    sessions = {}
    with tempfile.TemporaryDirectory() as tmp:
        for name, args in do.CASES:
            rec = sg.generate(os.path.join(tmp, name), **args)
            ingest.read_recording = load.read_recording = (lambda p: do.damage(do.READ(p))) if name == "damaged" else do.READ
            sessions[name] = session_case(Session.load(list(rec.paths)))
        ingest.read_recording = load.read_recording = do.READ
    with open(out_path, "w") as f:
        json.dump({"generator": "web/src/analysis/dump_chart_ink.py", "sessions": sessions, **constants()}, f,
                  separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): " + ", ".join(
        f"{k} {sum(len(m) for _n, m in v['brakes'])} brake points, {sum(len(g[2]) for g in v['gain'])} shaded runs" for k, v in sessions.items()))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "chart_ink.json"))
