"""A Stats table that misses its pane by a sliver fits it; one hiding whole columns still scrolls.

On 0.36.0, the demo opened at 1280x800 with the Stats tab docked showed BRAKING 4 px wider than
its 468 px viewport and STRAIGHTS 11 px wider: each grew a scrollbar a few px long and cut its last
column ("Bound m (est)", "Exit Δ") through its label — easy to miss, and a defect rather than the
scrolling design. At 1440x900 STRAIGHTS still hid 4 px. The slack was there: a header section is
sized in the header widget's 13 px font but painted in the stylesheet's 11 px semibold, so every
column whose header is its widest thing carried 12-18 px of left padding nobody designed. Now a
table whose overflow is narrower than its narrowest column, and covered by that spare padding,
takes the overflow out of those columns evenly (`ReportTable._take_in_sliver`).

Pinned on the real window, jailed, one window for the file: a synthetic of the demo (14 laps, its
circuit and planted habit), the Stats tab shown, at both tuned sizes. BRAKING and STRAIGHTS have
no sideways range and their last column ends inside the viewport, with no column narrower than its
painted header label plus the stylesheet's padding or than its cells' size hint. CORNERS, PER LAP
and CORNERS BY LAP, which hide whole columns there, keep their fitted widths and their bar.

Run: QT_QPA_PLATFORM=offscreen python tests/test_stats_tables_no_sliver.py
"""
import datetime as dt
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")

from PySide6.QtGui import QFont, QFontMetrics  # noqa: E402
from test_debrief_landing import _fresh_app_support, _open, _settle  # noqa: E402

TUNED = ((1280, 800), (1440, 900))


def _demo(folder: str) -> str:
    from studio.dev import make_demo as md
    from studio.dev import synth_gopro as sg
    keep = (sg.RECORDING_NUMBER, sg.START_UTC)
    try:
        sg.RECORDING_NUMBER, sg.START_UTC = 9621, dt.datetime(2026, 6, 4, 9, 0, tzinfo=dt.UTC)
        return sg.generate(os.path.join(folder, "demo"), md.DEMO_SEED, md.DEMO_LAPS, chapters=1,
                           origin=md.DEMO_ORIGIN, habit=md.DEMO_HABIT).paths[0]
    finally:
        sg.RECORDING_NUMBER, sg.START_UTC = keep


def _tables(stats) -> dict:
    """The page's report tables that are on screen, by name, found by their header labels."""
    from studio.stats_braking import BRAKE_COLUMNS
    from studio.stats_common import ReportTable
    from studio.stats_corners import CORNER_COLUMNS
    from studio.stats_panel import LAP_COLUMNS
    from studio.stats_straights import STRAIGHT_COLUMNS
    names = {tuple(BRAKE_COLUMNS): "BRAKING", tuple(STRAIGHT_COLUMNS): "STRAIGHTS",
             tuple(CORNER_COLUMNS): "CORNERS", tuple(LAP_COLUMNS): "PER LAP"}
    out = {}
    for t in stats.findChildren(ReportTable):
        if not t.isVisible():
            continue
        labels = tuple(t.horizontalHeaderItem(c).text() for c in range(t.columnCount()))
        if labels in names:
            out[names[labels]] = t
        elif labels[:2] == ("Lap", "Lap time") and labels[2:3] == ("C1",):
            out["CORNERS BY LAP"] = t
    return out


def _widths(t) -> list[int]:
    return [t.columnWidth(c) for c in range(t.columnCount())]


def _label_floor(t, c: int) -> int:
    """The header label as the stylesheet paints it (11 px semibold) plus its SPACE_S each side."""
    from studio import theme
    hdr = t.horizontalHeader()
    font = QFont(hdr.font())
    font.setPixelSize(theme.TABLE_HEADER)
    font.setWeight(theme.W_SEMIBOLD)
    return (QFontMetrics(font).horizontalAdvance(t.horizontalHeaderItem(c).text())
            + 2 * theme.SPACE_S)


def test_a_sliver_fits_and_whole_columns_still_scroll():
    from studio import sidecar
    from studio.app import StudioWindow
    saved = sidecar.save
    sidecar.save = lambda *a, **k: None
    failures, seen = [], []
    try:
        with tempfile.TemporaryDirectory(prefix="stats_sliver_") as folder, _fresh_app_support():
            demo = _demo(folder)
            win = StudioWindow([])
            win.resize(*TUNED[0])
            win.show()
            try:
                _open(win, demo)
                if win.view._maximized_panel is not None:     # a first open's debrief
                    win._escape_out()
                    _settle(0.3)
                win.view.select_lap_tab(2)
                _settle(0.3)
                stats = win.view.stats_view
                for size in TUNED:
                    win.resize(*size)
                    _settle(0.4)
                    where = f"{size[0]}x{size[1]}"
                    tables = _tables(stats)
                    missing = {"BRAKING", "STRAIGHTS", "CORNERS", "PER LAP",
                               "CORNERS BY LAP"} - set(tables)
                    assert not missing, (where, missing)
                    for name, t in tables.items():
                        vp = t.viewport().width()
                        hrange = t.horizontalScrollBar().maximum()
                        last = t.columnCount() - 1
                        right = (t.horizontalHeader().sectionViewportPosition(last)
                                 + t.columnWidth(last))
                        seen.append((where, name, vp, sum(_widths(t)), hrange))
                        if name in ("BRAKING", "STRAIGHTS"):
                            if hrange or right > vp:
                                failures.append((where, name, "hides a sliver", hrange,
                                                 f"last column ends at {right} of {vp} px"))
                            for c in range(t.columnCount()):
                                floor = max(t.sizeHintForColumn(c), _label_floor(t, c))
                                if t.columnWidth(c) < floor:
                                    failures.append((where, name, "column under its text",
                                                     t.horizontalHeaderItem(c).text(),
                                                     t.columnWidth(c), floor))
                        else:
                            # hides whole columns here: its fitted widths and its bar stay
                            fitted = getattr(t, "_natural", _widths(t))
                            if _widths(t) != fitted or not hrange:
                                failures.append((where, name, "whole-column table changed",
                                                 _widths(t), fitted, hrange))
            finally:
                win.close()
                win.deleteLater()
                _settle(0.2)
    finally:
        sidecar.save = saved
    assert not failures, "\n".join(map(str, failures)) + f"\nseen: {seen}"
    assert len(seen) == 5 * len(TUNED), seen
    print("ok: (size, table, viewport, columns, sideways range)\n  "
          + "\n  ".join(map(str, seen)))


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} STATS SLIVER TESTS PASSED")
