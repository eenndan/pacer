"""WEB-93: the HTML report WITH its four figures — fixtures/report_doc.json, read by check.mjs.

export_controller.export_report draws the track map and the Speed · Δ chart on throwaway copies
(StudioWindow._grab_report_map / _grab_report_chart, app.py), the lap card (_build_share_card) and
the lap strip (report_lapstrip_png), and hands all four to export_data.write_report_html. This runs
the REAL two grab methods on a stand-in window (the attributes they read: the session, the unit, a
live MapView / PlotsView, the brake-glyph colour rule, the PNG grab), records each copy's drawn
state just before it is discarded (app._discard_report_copy: which laps, line mode, colour-bar ends,
Δ baseline, view ranges, legend rows), renders the card (no PB: the web keeps no Library, WEB-92.2)
and the strip, and writes the page into a tempfile.mkdtemp() directory of its own, read back with
each image's base64 replaced by its decoded size (the pixels are the desktop's widgets, WEB-91.2).

Run from the repo root, jailed (UTC, km/h, the dark tokens, as dump_report_html.py):
  QT_QPA_PLATFORM=offscreen PACER_APP_SUPPORT_JAIL=1 .pixi/envs/default/bin/python \
      web/src/analysis/dump_report_doc.py [out.json]
"""

import base64
import json
import os
import re
import shutil
import sys
import tempfile
import time
from types import MethodType, SimpleNamespace

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_oracle  # noqa: E402, F401  (repo root on sys.path, the jail asserted)
import dump_report as dr  # noqa: E402
import dump_tiles as dt  # noqa: E402

os.environ["TZ"] = "UTC"
time.tzset()
UNIT = "kmh"
STATE: dict = {}


def _r(v, d=3):
    return round(float(v), d)


def _f(v):
    """A curve's float, to a nanometre / nanosecond (compared within 1e-6)."""
    return round(float(v), 9)


def png_size(png: bytes):
    from PySide6.QtGui import QImage
    im = QImage.fromData(png)
    return [im.width(), im.height()]


def finish_of(at):
    """The start/finish mark a copy drew: its place and direction, and map_render's own geometry for it."""
    from studio import map_render
    if at is None:
        return None
    backing, squares, arrow, reach = map_render.finish_mark_geometry(at[2], at[3])
    return {"at": [_f(v) for v in at], "backing": [[_f(v) for v in p] for p in backing],
            "squares": [[[_f(v) for v in p] for p in q] for q in squares], "arrow": [[_f(v) for v in p] for p in arrow], "reach": _f(reach)}


def record_copy(widget):
    """What a discarded report copy drew: the map's lap and colour bar, the chart's laps, baseline,
    ranges and legend rows."""
    from studio import app
    from studio import plots_view as pv
    from studio.map_view import MapView
    if isinstance(widget, MapView):
        lo, hi = getattr(widget._legend, "_full", ("", ""))
        STATE["map"] = {"lap": widget._current_lap if hasattr(widget, "_current_lap") else None,
                        "mode": widget._rainbow_mode, "lo": lo, "hi": hi,
                        "legend_shown": bool(widget._legend.isVisibleTo(widget)),
                        "box": [_r(v) for v in widget._content_bbox()],
                        "key": [lab for kind, lab in widget._map_key._ROWS if kind not in app._report_key_drops(widget._map_key)],
                        "finish": finish_of(widget._finish_mark.at),
                        "brakes": sum(len(v) for v in STATE.pop("map_brakes", []))}
    elif isinstance(widget, pv.PlotsView):
        sp = widget.p_speed.viewRange()
        out = {"ids": [int(i) for i in widget.selected_lap_ids()], "kind": widget.delta_baseline_kind(),
               "delta_shown": bool(widget.p_delta.isVisible()),
               "speed_x": [_r(v) for v in sp[0]], "speed_y": [_r(v) for v in sp[1]],
               "axes": [widget.p_speed.getAxis("left").labelText, widget.p_delta.getAxis("left").labelText,
                        (widget.p_delta if widget.p_delta.isVisible() else widget.p_speed).getAxis("bottom").labelText],
               "corners": [[lab, _r(x)] for lab, x in widget._corner_positions],
               "brakes": [[[_r(x) for x, _d in e[0]], int(e[2])] for e in widget._brake_data],
               "coasts": [[[_r(a), _r(b)] for a, b in spans] for spans, _c in widget._coast_data],
               "gain": None if widget._gain_sign is None else [int(v) for v in widget._gain_sign],
               "gain_pair": None if widget._gain_pair is None else [int(v) for v in widget._gain_pair],
               "speed_legend": [lab.text for _s, lab in (widget._speed_legend.items if widget._speed_legend else [])]}
        if widget.p_delta.isVisible():
            dp = widget.p_delta.viewRange()
            out["delta_x"], out["delta_y"] = [_r(v) for v in dp[0]], [_r(v) for v in dp[1]]
            leg = getattr(widget, "_delta_legend", None)
            out["delta_legend"] = [lab.text for _s, lab in (leg.items if leg is not None else [])]
        STATE["chart"] = out


def ideal_curve(s):
    """Session.ideal_lap_elapsed and delta_to_ideal (every valid lap, every 7th sample)."""
    y = s.ideal_lap_elapsed()
    d = s.delta_to_ideal(list(s.valid_lap_ids()))
    if y is None or d is None:
        return None
    sb = s.ideal_segment_bests()
    return {"edges": [_f(v) for v in sb.s_edges], "spans": [[_f(a), _f(b)] for a, b in sb.donor_span],
            "bests": [_f(v) for v in sb.bests], "donors": sb.donors, "elapsed": [_f(v) for v in y],
            "laps": {int(i): {"x": [_f(v) for v in x[::7]], "dy": [_f(v) for v in dy[::7]]} for i, (x, dy) in d.items()}}


def seeded_curves(s):
    """CornerModel.ideal_elapsed over composites no synthetic session has: a segment nobody donates
    (a point: the curve steps), a donor span with no length, one lap donating everything."""
    from dataclasses import replace
    sb = s.ideal_segment_bests()
    n = len(sb.bests)
    cases = {
        "a segment nobody donates": replace(sb, donors=[None if j == 3 else d for j, d in enumerate(sb.donors)],
                                            bests=[0.0 if j == 3 else b for j, b in enumerate(sb.bests)]),
        "a donor span with no length": replace(sb, donor_span=[(v[0], v[0]) if j == 2 else v for j, v in enumerate(sb.donor_span)]),
        "every donor the first lap": replace(sb, donors=[sb.lap_ids[0]] * n),
        "a segment with no width": replace(sb, s_edges=[sb.s_edges[4] if j == 5 else e for j, e in enumerate(sb.s_edges)]),
    }
    out = []
    real = s.corners.segment_bests
    for name, c in cases.items():
        s.corners.segment_bests = lambda c=c: c
        try:
            y = s.corners.ideal_elapsed(s._DELTA_S_GRID)
        finally:
            s.corners.segment_bests = real
        out.append({"name": name, "edges": [_f(v) for v in c.s_edges], "bests": [_f(v) for v in c.bests], "donors": c.donors,
                    "spans": [[_f(a), _f(b)] for a, b in c.donor_span], "elapsed": [_f(v) for v in y]})
    return out


def seeded_charts(s):
    """The chart's other subjects (app._grab_report_chart), which no synthetic session reaches: no
    stitched ideal → the two fastest laps against the best; one lap → no Δ chart at all; and a
    coasting span on the lap (its legend row, which the caption's lap list picks up)."""
    rows = s.lap_rows()
    best = s.best_lap_id()
    out = []
    real_coast = s.driving.lap_coasting_plot_spans
    for name, keep, coast in (("one donor: the two fastest laps", rows, []), ("one lap", [r for r in rows if r["idx"] == best], []),
                              ("a coasting span", None, [(100.0, 150.0)])):
        if keep is not None:
            s.ideal_donor_lap_id = lambda: best
            s.lap_rows = lambda keep=keep: keep
        if coast:
            s.driving.lap_coasting_plot_spans = lambda _lid, _mode, coast=coast: coast
        try:
            f = figures(s)
        finally:
            if keep is not None:
                del s.ideal_donor_lap_id, s.lap_rows
            s.driving.lap_coasting_plot_spans = real_coast
        t, p, w, c = f["images"][1]
        out.append({"name": name, "state": f["state"]["chart"], "title": t, "width": w, "caption": c, "size": png_size(p)})
    return out


def figures(s):
    """The four PNGs and the two grabs' titles / widths / captions, as export_report gathers them."""
    from studio import app, share_card, theme
    from studio import plots_view as pv
    from studio.central_view import CentralView
    from studio.export_controller import ExportController, report_lapstrip_png
    from studio.map_view import MapView
    real_discard = app._discard_report_copy

    real_brakes = MapView.set_brake_markers

    def brakes(self, data):
        STATE["map_brakes"] = [pos for pos, _colour in data]
        real_brakes(self, data)
    MapView.set_brake_markers = brakes

    def discard(w):
        record_copy(w)
        real_discard(w)
    app._discard_report_copy = discard
    try:
        w = SimpleNamespace(session=s, _speed_unit=UNIT)
        w.view = SimpleNamespace(map=MapView(s), plots=pv.PlotsView(s),
                                 _driving_lap_colour=MethodType(CentralView._driving_lap_colour, SimpleNamespace(session=s)))
        w.exports = SimpleNamespace(grab_png=ExportController.grab_png)
        w._grab_report_map_png = MethodType(app.StudioWindow._grab_report_map_png, w)
        STATE.clear()
        m_png, m_w, m_cap = app.StudioWindow._grab_report_map(w)
        c_png, c_title, c_w, c_cap = app.StudioWindow._grab_report_chart(w)
        state = dict(STATE)
        for v in (w.view.map, w.view.plots):
            real_discard(v)
    finally:
        app._discard_report_copy = real_discard
        MapView.set_brake_markers = real_brakes
    data = share_card.card_data(s, unit=UNIT)
    card = None
    if not data.blocked:
        mp = share_card.lap_map_png(s, data.best_lap_id, unit=UNIT, focus=data.top_opp.cids if data.top_opp else (),
                                    plate_h_max=share_card.map_room(data)[1])
        card = share_card.card_to_png(share_card.render_card(data, mp, palette=theme.active_palette()))
    strip = report_lapstrip_png(s, UNIT, False)
    return {"images": [("Track map", m_png, m_w, m_cap), (c_title, c_png, c_w, c_cap)], "card": card, "strip": strip,
            "state": state}


IMG = re.compile(r'src="data:image/png;base64,([A-Za-z0-9+/=]+)"')


def page(s, names, f):
    from studio import chapters, export_data
    from studio.export_controller import report_tokens
    out = tempfile.mkdtemp(prefix="pacer-web-report-doc-")
    try:
        path = os.path.join(out, "session_report.html")
        export_data.write_report_html(path, s, source_label=chapters.recording_label(list(names)), images=f["images"],
                                      unit=UNIT, lapstrip=f["strip"], card=f["card"], tokens=report_tokens())
        with open(path, encoding="utf-8") as fh:
            doc = fh.read()
    finally:
        shutil.rmtree(out, ignore_errors=True)
    sizes = []

    def sub(m):
        wh = png_size(base64.b64decode(m.group(1)))
        sizes.append(wh)
        return f'src="data:image/png;base64,&lt;{wh[0]}x{wh[1]}&gt;"'
    return IMG.sub(sub, doc), sizes, len(doc.encode("utf-8"))


def main(out_path):
    from studio.dev._jail import divert_app_support
    divert_app_support("pacer-web-report-doc-")
    from PySide6.QtWidgets import QApplication
    _app = QApplication.instance() or QApplication([])  # noqa: F841

    def one(name, s):
        s._build_gmeter(None, None, None)
        s.driving.invalidate()
        s.stats.invalidate()
        if not list(s.valid_lap_ids()):
            return None
        names = dr.loaded_names(s)
        f = figures(s)
        doc, sizes, nbytes = page(s, names, f)
        return {"chapters": names, "want": doc, "sizes": sizes, "bytes": nbytes, "state": f["state"],
                "ideal": ideal_curve(s), "seededCurves": seeded_curves(s), "seededCharts": seeded_charts(s),
                "figures": [{"title": t, "width": w, "caption": c, "size": png_size(p)} for t, p, w, c in f["images"]]}

    with tempfile.TemporaryDirectory() as tmp:
        sessions = dt.load_sessions(tmp, one)
    with open(out_path, "w") as fh:
        json.dump({"generator": "web/src/analysis/dump_report_doc.py", "unit": UNIT, "sessions": sessions}, fh, indent=1,
                  ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes)")
    for k, v in sessions.items():
        if v:
            print(k, v["bytes"], v["sizes"], json.dumps(v["state"])[:600], [f["title"] for f in v["figures"]])


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "report_doc.json"))
