"""WEB-150: the desktop's lap times file, Corners table and corner walk — fixtures/parity.json, read by check.mjs.

Three things the web did not have, each driven through the real desktop code over dump_report_html.py's sessions
(its loads, its edited recordings, its sector lines and its seeded stand-ins; `rh.page` is swapped for `case` below,
so both oracles see the same laps):

  csv      `export_data.write_laps_csv`'s file, whole, written into a temp directory and read back as bytes;
  corners  `lap_table.CornerTable` refreshed on every valid lap, in km/h and in mph: per cell its text, whether it is bold,
           muted (italic) and its hover, its colour as better / worse / best; the caption, the baseline line, the headers' hovers;
  walk     `CentralView.step_corner_pass` on a stand-in that holds the session and records what is played or said: from the
           playhead at places of every valid lap, and from every pass of the CORNERS BY LAP grid and of Quickest passes.

Runs in UTC, jailed:
  QT_QPA_PLATFORM=offscreen PACER_APP_SUPPORT_JAIL=1 .pixi/envs/default/bin/python web/src/analysis/dump_parity.py [out.json]
"""

import json
import os
import sys
import tempfile
from types import MethodType, SimpleNamespace

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_report_html as rh  # noqa: E402  (puts the repo root on sys.path, asserts the jail)

from studio import export_data, theme  # noqa: E402
from studio.central_view import PASS_FROM_QUICKEST, CentralView  # noqa: E402
from studio.lap_table import CornerTable, QuickestPassTable  # noqa: E402
from studio.stats import sector_key  # noqa: E402

FRACTIONS = (0.0, 0.13, 0.37, 0.52, 0.81, 0.99)


def laps_csv(session):
    with tempfile.TemporaryDirectory(prefix="pacer-web-parity-") as out:
        path = os.path.join(out, "laps.csv")
        export_data.write_laps_csv(path, session)
        with open(path, "rb") as f:
            return f.read().decode("utf-8")


def corner_tables(session):
    """{unit: {"caption", "tips", "laps": {n: [self line or null, rows]}}}; a cell is its text, or [text, mark, hover]
    with the mark in letters: m muted, b best, + ahead's colour, - behind's (both bold)."""
    out = {}
    view = CornerTable(session)
    hues = {theme.delta_colour(-1.0): "+", theme.delta_colour(1.0): "-", theme.best_sector_colour(): "b"}
    hues = {k.lower(): v for k, v in hues.items()}
    for unit in ("kmh", "mph"):
        view.set_speed_unit(unit)
        laps = {}
        for lap in session.valid_lap_ids():
            view.set_lap(lap)
            rows = []
            for r in range(view.table.rowCount()):
                cells = []
                for c in range(view.table.columnCount()):
                    item = view.table.item(r, c)
                    mark = "m" if item.font().italic() else hues.get(item.foreground().color().name().lower(), "")
                    assert c == 0 or mark == "m" or item.font().bold() == bool(mark), (lap, r, c)
                    tip = item.toolTip() if c else ""
                    cells.append([item.text(), mark, tip] if mark or tip else item.text())
                rows.append(cells)
            laps[lap + 1] = [view.baseline_note.text() if not view.baseline_note.isHidden() else None, rows]
        out[unit] = {"caption": view.unit_note.text(), "laps": laps,
                     "tips": [view.table.horizontalHeaderItem(c).toolTip() for c in range(view.table.columnCount())]}
    view.deleteLater()
    return out


def walks(session):
    """[start, step, answer] rows: the start [lap n, s after the lap's start] or [lap n, key, quick 0/1], the answer
    [lap n, key] or the sentence said."""
    quick = QuickestPassTable(session)
    quick.refresh()
    passes = quick.passes()
    said, played = [], []
    stand = SimpleNamespace(session=session, statusNotice=SimpleNamespace(emit=said.append), _playback=SimpleNamespace(applied_t=0.0))
    stand.subject = None
    stand._live_subject = lambda: stand.subject
    for name in ("_corner_label", "_uncounted_why", "lap_pass_refusal", "step_corner_pass"):
        setattr(stand, name, MethodType(getattr(CentralView, name), stand))
    stand.play_lap_pass = lambda lap, cid: played.append([lap + 1, cid]) or True

    def named(row):
        if not 0 <= row < len(passes) or passes[row].lap_id is None:
            return False
        played.append([passes[row].lap_id + 1, passes[row].cid])
        return True
    rows = [p.cid for p in passes]
    stand.corners_page = SimpleNamespace(quickest=SimpleNamespace(row_of=lambda cid: rows.index(cid) if cid in rows else -1, play_named=named))

    def press(start, step):
        said.clear()
        played.clear()
        stand.step_corner_pass(step)
        assert len(said) + len(played) == 1, (start, step, said, played)
        out.append([start, step, played[0] if played else said[0]])
    out = []
    order = [c.cid for c in session.corners.corner_list()]
    for lap in session.valid_lap_ids():
        for f in FRACTIONS:
            at = 0.01 + f * session.lap_time(lap)   # a picked lap is shown 10 ms in
            stand.subject, stand._playback.applied_t = None, session.lap_window(lap)[0] + at
            for step in (-1, 1):
                press([lap + 1, at], step)
        for cid in order:
            stand.subject = (lap, cid, "lap")
            for step in (-1, 1):
                press([lap + 1, cid, 0], step)
    sectors = [sector_key(c) for c in range(session.effective_sector_count() + 1)] if session.effective_sector_count() else []
    for p in passes:
        if p.lap_id is not None and p.cid in order + sectors:
            stand.subject = (p.lap_id, p.cid, PASS_FROM_QUICKEST)
            for step in (-1, 1):
                press([p.lap_id + 1, p.cid, 1], step)
    quick.deleteLater()
    return out


def case(session, _names, _tokens, synthetic=False):
    if not list(session.valid_lap_ids()):
        return None
    out = {"csv": laps_csv(session)}
    if not isinstance(session, rh.dt._Proxy):   # a stand-in patches only what the file reads
        out |= {"corners": corner_tables(session), "walk": walks(session)}
    return out


def main(out_path):
    rh.page = case
    rh.COACH = []   # its rankings reach none of the three
    with tempfile.TemporaryDirectory(prefix="pacer-web-parity-") as tmp:
        rh.main(os.path.join(tmp, "all.json"))
        with open(os.path.join(tmp, "all.json"), encoding="utf-8") as f:
            got = json.load(f)
    wants = {**{k: v["want"] for k, v in got["sessions"].items()}, **{k: v["want"] for k, v in got["recordings"].items()},
             **{f'seeded "{c["name"]}"': c["want"] for c in got["seeded"]}, **{f'sectors "{c["name"]}"': c["want"] for c in got["sectors"]}}
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump({"generator": "web/src/analysis/dump_parity.py", "sessions": wants}, f, separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): {len(wants)} files, "
          f"{sum(len(w.get('walk', [])) for w in wants.values() if w)} steps of the walk")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "parity.json"))
