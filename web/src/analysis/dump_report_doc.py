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


def png_size(png: bytes):
    from PySide6.QtGui import QImage
    im = QImage.fromData(png)
    return [im.width(), im.height()]


def record_copy(widget):
    """What a discarded report copy drew: the map's lap and colour bar, the chart's laps, baseline,
    ranges and legend rows."""
    from studio import plots_view as pv
    from studio.map_view import MapView
    if isinstance(widget, MapView):
        lo, hi = getattr(widget._legend, "_full", ("", ""))
        STATE["map"] = {"lap": widget._current_lap if hasattr(widget, "_current_lap") else None,
                        "mode": widget._rainbow_mode, "lo": lo, "hi": hi,
                        "legend_shown": bool(widget._legend.isVisibleTo(widget))}
    elif isinstance(widget, pv.PlotsView):
        sp = widget.p_speed.viewRange()
        out = {"ids": [int(i) for i in widget.selected_lap_ids()], "kind": widget.delta_baseline_kind(),
               "delta_shown": bool(widget.p_delta.isVisible()),
               "speed_x": [_r(v) for v in sp[0]], "speed_y": [_r(v) for v in sp[1]],
               "speed_legend": [lab.text for _s, lab in (widget._speed_legend.items if widget._speed_legend else [])]}
        if widget.p_delta.isVisible():
            dp = widget.p_delta.viewRange()
            out["delta_x"], out["delta_y"] = [_r(v) for v in dp[0]], [_r(v) for v in dp[1]]
            leg = getattr(widget, "_delta_legend", None)
            out["delta_legend"] = [lab.text for _s, lab in (leg.items if leg is not None else [])]
        STATE["chart"] = out


def figures(s):
    """The four PNGs and the two grabs' titles / widths / captions, as export_report gathers them."""
    from studio import app, share_card, theme
    from studio import plots_view as pv
    from studio.central_view import CentralView
    from studio.export_controller import ExportController, report_lapstrip_png
    from studio.map_view import MapView
    real_discard = app._discard_report_copy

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
