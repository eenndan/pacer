"""WEB-154: the desktop's own answers to a start/finish line being moved — fixtures/timing_line.json, read by check.mjs.

The real `CentralView._on_lines`, `undo_timing_lines`, `revert_timing_to_fitted`, `_retime` and `_save_sidecar` run on a
stand-in that has no widgets, over dump_tiles.py's sessions (known, unknown, damaged, cut, ...). One script of edits per
session: a move too small to count, a line across another part of the lap, sector lines under it, one no lap crosses, one at
the start of the trace, a short one, undos, reverts. After every step, as the desktop has it: the lines, the two trust flags,
whether undo and revert are offered, what the sidecar holds, the sentence said, every lap, why there is none, the lap table's
Time and Δbest cells (text, star, muted, hover), the rotation cross-check, and the HTML report whole (a checksum a line).

Runs in UTC, jailed:
  QT_QPA_PLATFORM=offscreen PACER_APP_SUPPORT_JAIL=1 .pixi/envs/default/bin/python web/src/analysis/dump_timing_line.py [out.json]
"""

import json
import math
import os
import re
import sys
import tempfile
import zlib
from types import MethodType, SimpleNamespace

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_report_html as rh  # noqa: E402  (puts the repo root on sys.path, asserts the jail)

from studio import data_quality, sidecar  # noqa: E402
from studio.central_view import CentralView, undo_summary  # noqa: E402
from studio.session import Seg  # noqa: E402

dt, dr, ds = rh.dt, rh.dr, rh.ds
GENERATOR = re.compile(r'<meta name="generator" content="[^"]*"/>')


def view_on(session, path):
    """What the five methods read of the window: nothing is drawn, the session and the sidecar are real."""
    v = SimpleNamespace(session=session, _sidecar_path=path, map=None, timingEdited=SimpleNamespace(emit=lambda: None),
                        video=SimpleNamespace(set_compare_enabled=lambda on: None), _comparing=lambda: False,
                        table=SimpleNamespace(selected_lap_ids=lambda: [], select=lambda ids: None),
                        rebuild_derived_views=lambda reselect=True: None, refresh_timing_trust=lambda: None)
    v.map = SimpleNamespace(reload_timing_lines=lambda: None, retract_notice=lambda text: setattr(v, "plate", text))
    v.plate = None
    for name in ("_on_lines", "_retime", "_rebuild_keeping_pick", "_lap_windows", "_save_sidecar", "undo_timing_lines",
                 "revert_timing_to_fitted"):
        setattr(v, name, MethodType(getattr(CentralView, name), v))
    return v


def lap_table(session):
    """{lap n: [Time, Δbest, "*" on a starred Lap cell, "m" where the Time is muted and slanted, its hover, the Lap cell muted]}"""
    from studio.lap_table import LAP_ROLE, LapTable
    t = LapTable(session)
    t.refresh()
    tb = t.table
    heads = [tb.horizontalHeaderItem(c).text() for c in range(tb.columnCount())]
    time, delta = heads.index("Time"), next(i for i, h in enumerate(heads) if h.startswith("Δ"))
    out = {}
    for r in range(tb.rowCount()):
        lap, when, gap = tb.item(r, 0), tb.item(r, time), tb.item(r, delta)
        assert when.font().italic() == gap.font().italic()
        out[str(lap.data(LAP_ROLE) + 1)] = [when.text(), gap.text(), "*" if "★" in lap.text() else "",
                                            "m" if gap.font().italic() else "", gap.toolTip(), lap.font().italic()]
    t.deleteLater()
    return out


def seg4(s):
    return [s.x1, s.y1, s.x2, s.y2]


def local(session, line):
    import pacer
    out = []
    for lat, lon in line:
        v = session.cs.local(pacer.GPSSample(lat=lat, lon=lon, altitude=0))
        out += [float(v[0]), float(v[1])]
    return out


def state(session, view, names, tokens, step):
    laps = []
    for i in range(max(0, int(session.lap_count()) - 1)):
        a, b = session.lap_window(i)
        laps.append([i + 1, float(a), float(b), i in set(session.valid_lap_ids())])
    kept = sidecar.load(view._sidecar_path) if os.path.exists(view._sidecar_path) else None
    best = session.best_lap_id()
    page = rh.page(session, names, tokens)
    rot = session.rotation_cross()
    return {**step, "line": seg4(session.start_line), "sectors": [seg4(x) for x in session.sector_lines],
            "confirmed": bool(session.timing_user_confirmed), "verified": bool(session.timing_verified),
            "undo": len(session._timing_history()), "revert": bool(session.can_revert_timing()),
            "kept": kept and [local(session, kept["start"]), [local(session, x) for x in kept["sectors"]], bool(kept["confirmed"])],
            "laps": laps, "best": None if best is None else best + 1,
            "none": None if session.valid_lap_ids() else data_quality.no_laps_body_for(session),
            "table": lap_table(session), "rotation": rot and [rot.n, rot.loop_n, rot.loop_ratio_gyro, rot.loop_ratio_path, rot.corner_corr, bool(rot.ok), rot.gps_lag_s],
            "page": page and [zlib.crc32(x.encode()) for x in GENERATOR.sub("", page).split("\n")]}


def shifted(seg, dx, dy):
    return Seg(seg.x1 + dx, seg.y1 + dy, seg.x2 + dx, seg.y2 + dy)


def at_sample(session, i, half):
    xs, ys = session.tx, session.ty
    a = math.atan2(float(ys[i + 3]) - float(ys[i]), float(xs[i + 3]) - float(xs[i])) + math.pi / 2
    dx, dy = half * math.cos(a), half * math.sin(a)
    return Seg(float(xs[i]) - dx, float(ys[i]) - dy, float(xs[i]) + dx, float(ys[i]) + dy)


def script(session, names, tokens, path):
    view = view_on(session, path)
    home = session.start_line
    out = [state(session, view, names, tokens, {"do": "open"})]

    def edit(start, sectors, label):
        view._on_lines(start, sectors)
        out.append(state(session, view, names, tokens, {"do": "edit", "what": label, "say": None}))

    def undo():
        view.plate = None
        got = view.undo_timing_lines()
        assert (view.plate or None) == (undo_summary(got).capitalize() + "." if got else None)
        out.append(state(session, view, names, tokens, {"do": "undo", "ok": bool(got), "say": view.plate}))

    def revert():
        out.append(state(session, view, names, tokens, {"do": "revert", "ok": bool(view.revert_timing_to_fitted())}))

    if session.valid_lap_ids():
        across, short = session._sector_seg_at(0.37), ds.turned(session._sector_seg_at(0.81), 0, 4)
    else:
        across, short = at_sample(session, len(session.tx) // 2, 15), at_sample(session, len(session.tx) // 3, 4)
    edit(Seg(home.x1 + 0.03, home.y1, home.x2, home.y2), [], "a move of 3 cm")
    edit(across, [], "across another part of the lap")
    two = session.suggest_sectors(2)
    edit(across, two, "two sector lines")
    undo()
    edit(shifted(home, 5000, 0), [], "off the track")
    edit(shifted(home, 5000, 40), [], "off the track, again")
    undo()
    edit(at_sample(session, 4, 3), [], "at the start of the trace")
    undo()
    edit(shifted(home, 0.6, 0), [], "0.6 m off")
    edit(short, two, "short, with two sector lines")
    revert()
    undo()
    revert()
    revert()
    for _ in range(len(session._timing_history()) + 1):
        undo()
    return out


def main(out_path):
    from studio.dev._jail import divert_app_support
    divert_app_support("pacer-web-timing-line-")
    from PySide6.QtWidgets import QApplication
    _app = QApplication.instance() or QApplication([])  # noqa: F841  (the lap table is a widget)
    tokens = rh.tokens_of()
    with tempfile.TemporaryDirectory(prefix="pacer-web-timing-line-") as tmp:
        def one(name, s):
            s._build_gmeter(None, None, None)   # the GPS-derived meter, as the gate's web sessions have
            s.driving.invalidate()
            s.stats.invalidate()
            return script(s, dr.loaded_names(s), tokens, os.path.join(tmp, f"{name}.pacer.json"))
        sessions = dt.load_sessions(tmp, one)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump({"generator": "web/src/analysis/dump_timing_line.py", "sessions": sessions}, f, separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): " + ", ".join(
        f"{k} {len(v)} steps ({sum(1 for x in v if x['best'] is None)} with no lap)" for k, v in sessions.items()))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "timing_line.json"))
