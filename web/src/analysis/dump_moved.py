"""WEB-165: what the desktop prints and plays once the start/finish line was moved — fixtures/moved.json, read by check.mjs.

dump_timing_line.py holds the laps, the table and the report of a moved line; dump_parity.py the lap times file, the Corners
table and the corner walk of a line nobody moved. This one is both at once: over the same sessions (dump_tiles.py's), the real
`CentralView._on_lines` moves the line, and dump_parity.py's own `case` then says the file, the tables and the walk, with
`Session.lap_at_time` for the lap a playhead beside each line is in, which is all that playing on into the next lap goes by.

Runs in UTC, jailed:
  QT_QPA_PLATFORM=offscreen PACER_APP_SUPPORT_JAIL=1 .pixi/envs/default/bin/python web/src/analysis/dump_moved.py [out.json]
"""

import json
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_timing_line as tl  # noqa: E402  (puts the repo root on sys.path, asserts the jail)
import dump_parity as dp  # noqa: E402

BESIDE_S = 0.01


def playhead(session):
    """[s, the lap it is in or null] beside both ends of every valid lap and in its middle."""
    out = []
    for lap in session.valid_lap_ids():
        a, b = session.lap_window(lap)
        for t in (a - BESIDE_S, a + BESIDE_S, (a + b) / 2, b - BESIDE_S, b + BESIDE_S):
            at = session.lap_at_time(float(t))
            out.append([float(t), None if at is None else at + 1])
    return out


def moved(session, path):
    view = tl.view_on(session, path)
    if session.valid_lap_ids():
        lines = [("across another part of the lap", session._sector_seg_at(0.37), 0), ("across, with two sector lines", session._sector_seg_at(0.62), 2)]
    else:
        lines = [("a line where there was no lap", tl.at_sample(session, len(session.tx) // 2, 15), 0)]
    out = []
    for what, line, sectors in lines:
        view._on_lines(line, [])
        if sectors and session.valid_lap_ids():
            view._on_lines(line, session.suggest_sectors(sectors))
        out.append({"what": what, "line": tl.seg4(session.start_line), "confirmed": bool(session.timing_user_confirmed),
                    "sectors": [tl.seg4(x) for x in session.sector_lines], "want": dp.case(session, None, None), "playhead": playhead(session)})
    return out


def main(out_path):
    from studio.dev._jail import divert_app_support
    divert_app_support("pacer-web-moved-")
    from PySide6.QtWidgets import QApplication
    _app = QApplication.instance() or QApplication([])  # noqa: F841  (the tables are widgets)
    with tempfile.TemporaryDirectory(prefix="pacer-web-moved-") as tmp:
        def one(name, s):
            s._build_gmeter(None, None, None)   # the GPS-derived meter, as the gate's web sessions have
            s.driving.invalidate()
            s.stats.invalidate()
            return moved(s, os.path.join(tmp, f"{name}.pacer.json"))
        sessions = tl.dt.load_sessions(tmp, one)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump({"generator": "web/src/analysis/dump_moved.py", "sessions": sessions}, f, separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): " + ", ".join(
        f"{k} {sum(1 for x in v if x['want'])} of {len(v)} lines with laps" for k, v in sessions.items()))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "moved.json"))
