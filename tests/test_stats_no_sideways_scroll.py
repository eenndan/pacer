"""The Stats page never scrolls sideways, and every word on it stands inside its pane.

On 0.36.0 a one-lap session opened at 1280x800 laid the Stats page out 104 px wider than its pane:
the body was 600 px in a 496 px viewport, so the page scrolled sideways and every long row was cut
at the right edge — DATA TRUST's Video sync sentence, its GPS quality and cross-check rows, the
grip key under the friction circle. The cause was one tile row. A session too short for a
statistic says so in the tile's caption ("best rolling · needs 2 clean laps in a row", 208 px;
"race pace · needs 3 clean laps in a row", 203), a caption is one line, and the tile reflow chose
its column count from the pane's width alone (width // TILE_MIN_PX = 3): three such tiles abreast
need 576 px against the 472 px column, and the page's minimum became that row's. Now a tile grid
takes fewer columns when its own tiles do not fit (`StatsView._fit_tile_cols`).

Pinned on the real window, jailed, one window for the file: a synthetic of the demo (14 laps, its
circuit and planted habit), a one-lap synthetic of the same circuit and the bundled zero-lap
hero6.mp4, each opened in turn, the Stats tab shown, and the window resized in place through its
minimum, 1280x800, 1440x900, a tall narrow 1100x1300 and 2560x1400, with the lap column dragged
to its narrowest at two of them. At every state: the page's horizontal scroll range is 0 — read
right after the resize too, before any event-loop round, since the frame a resize paints showed a
7 px bar until the page finished its layout within the resize (`StatsView._finish_layout`) — every
shown label lies inside the viewport's width, and every label that does not wrap is as wide as its
words.

Run: QT_QPA_PLATFORM=offscreen python tests/test_stats_no_sideways_scroll.py
"""
import datetime as dt
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")

from PySide6.QtCore import QPoint  # noqa: E402
from PySide6.QtGui import QFontMetricsF, QTextDocument  # noqa: E402
from PySide6.QtWidgets import QLabel  # noqa: E402
from test_debrief_landing import _fresh_app_support, _open, _settle  # noqa: E402

HERO6 = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                     "3rdparty", "gpmf-parser", "samples", "hero6.mp4")
# (width, height) or "min" (the window's own minimum); a trailing "narrow" drags the lap column
# to its narrowest (the splitter clamps the drag at the column's floor).
STATES = ("min", (1280, 800), (1440, 900), (1100, 1300), (2560, 1400),
          ((1280, 800), "narrow"), ((2560, 1400), "narrow"))


def _plain(text: str) -> str:
    if "<" in text and ">" in text:
        doc = QTextDocument()
        doc.setHtml(text)
        return doc.toPlainText()
    return text


def _cut_words(stats) -> list:
    """Every shown label on the Stats page whose words are not all inside the pane."""
    scroll = stats._scroll
    viewport = scroll.viewport()
    out = []
    for label in scroll.widget().findChildren(QLabel):
        if not label.isVisible():
            continue
        text = _plain(label.text()).strip()
        if not text:
            continue
        left = label.mapTo(viewport, QPoint(0, 0)).x()
        if left < 0 or left + label.width() > viewport.width():
            out.append(("outside the pane", text[:60], left, left + label.width(),
                        viewport.width()))
        if not label.wordWrap() and (label.pixmap() is None or label.pixmap().isNull()):
            fm = QFontMetricsF(label.font())
            need = max(fm.horizontalAdvance(line) for line in text.split("\n"))
            if need > label.contentsRect().width() + 0.5:
                out.append(("wider than its label", text[:60], round(need, 1),
                            label.contentsRect().width()))
    return out


def _sessions(folder: str) -> list[tuple[str, str]]:
    from studio.dev import make_demo as md
    from studio.dev import synth_gopro as sg
    keep = (sg.RECORDING_NUMBER, sg.START_UTC)
    try:
        sg.RECORDING_NUMBER, sg.START_UTC = 9611, dt.datetime(2026, 6, 3, 9, 0, tzinfo=dt.UTC)
        demo = sg.generate(os.path.join(folder, "demo"), md.DEMO_SEED, md.DEMO_LAPS, chapters=1,
                           origin=md.DEMO_ORIGIN, habit=md.DEMO_HABIT).paths[0]
        sg.RECORDING_NUMBER, sg.START_UTC = 9612, dt.datetime(2026, 6, 3, 11, 0, tzinfo=dt.UTC)
        one = sg.generate(os.path.join(folder, "one"), md.DEMO_SEED, 1, chapters=1,
                          origin=md.DEMO_ORIGIN).paths[0]
    finally:
        sg.RECORDING_NUMBER, sg.START_UTC = keep
    return [("demo", demo), ("one lap", one), ("zero laps", HERO6)]


DRAIN_ROUNDS, DRAIN_CAP = 4, 100


def _drained(win) -> None:
    """Let the relayout a resize sets off finish, counted in EVENT-LOOP ROUNDS, not wall time.

    A resize is not laid out in one round. The page re-sizes its friction circle in its own
    resizeEvent, AFTER the scroll area has already sized the body at the old minimum, so the
    body's new minimum lands one round later and the scroll area applies it one round after that.
    Measured jailed and offscreen, one lap from 1440x900 to 1100x1300: a 7 px sideways range
    (body 503 in a 496 viewport) right after the resize and after one round, 0 from the second
    round on, and 0 after a 300 ms spin in every one of the 21 states. `_settle(0.3)` alone is a
    wall-clock wait: on a loaded CI runner (four tests at once) one round can take the whole
    0.3 s, the second never runs, and the test reads the transient — the CI red
    `('one lap at 1100x1300', 'scrolls sideways', 7, 496, 503)`. So after the time-based settle,
    DRAIN_ROUNDS more rounds always run, and further rounds while the page still has a sideways
    range, up to DRAIN_CAP. The cap only bounds a failing run: a page that really is wider than
    its pane stays so after any number of rounds, and the assertion below still reads it."""
    hbar = win.view.stats_view._scroll.horizontalScrollBar()
    for done in range(DRAIN_CAP):
        if done >= DRAIN_ROUNDS and not hbar.maximum():
            return
        _settle(0.01)


def _apply(win, state, first: list) -> str:
    """Put the window in `state`; `first` collects the sideways range read IMMEDIATELY after each
    resize and drag, before any event-loop round (the frame the resize itself paints)."""
    size, narrow = (state, False) if not (isinstance(state, tuple) and state[-1] == "narrow") \
        else (state[0], True)
    if size == "min":
        hint = win.minimumSizeHint().expandedTo(win.minimumSize())
        size = (hint.width(), hint.height())
    hbar = win.view.stats_view._scroll.horizontalScrollBar()
    win.resize(*size)
    first.append(hbar.maximum())
    _settle(0.3)
    _drained(win)
    if narrow:
        split = win.view._main_splitter
        split.setSizes([0, sum(split.sizes())])
        first.append(hbar.maximum())
        _settle(0.3)
        _drained(win)
    return f"{size[0]}x{size[1]}{' narrowest column' if narrow else ''}"


def test_the_stats_page_never_scrolls_sideways():
    from studio import sidecar
    from studio.app import StudioWindow
    saved = sidecar.save
    sidecar.save = lambda *a, **k: None
    failures, seen = [], []
    try:
        with tempfile.TemporaryDirectory(prefix="stats_sideways_") as folder, \
                _fresh_app_support():
            sessions = _sessions(folder)
            win = StudioWindow([])
            win.resize(1280, 800)
            win.show()
            try:
                for name, path in sessions:
                    win.resize(1280, 800)
                    _open(win, path)
                    if win.view._maximized_panel is not None:     # a first open's debrief
                        win._escape_out()
                        _settle(0.3)
                    win.view.select_lap_tab(2)
                    _settle(0.3)
                    stats = win.view.stats_view
                    for state in STATES:
                        first = []
                        where = f"{name} at {_apply(win, state, first)}"
                        if any(first):
                            failures.append((where, "a sideways range right after the resize",
                                             first))
                        scroll = stats._scroll
                        hrange = scroll.horizontalScrollBar().maximum()
                        seen.append((where, hrange, scroll.viewport().width(),
                                     scroll.widget().width()))
                        if hrange:
                            failures.append((where, "scrolls sideways", hrange,
                                             scroll.viewport().width(), scroll.widget().width()))
                        failures += [(where, *cut) for cut in _cut_words(stats)]
            finally:
                win.close()
                win.deleteLater()
                _settle(0.2)
    finally:
        sidecar.save = saved
    assert not failures, "\n".join(map(str, failures[:20])) + f"\n({len(failures)} in all)"
    assert len(seen) == 3 * len(STATES), seen
    print(f"ok: {len(seen)} states (3 sessions x {len(STATES)} window sizes) with no sideways "
          f"range and every Stats label inside its pane; viewports "
          f"{sorted({vp for _w, _h, vp, _b in seen})}")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} STATS SIDEWAYS TESTS PASSED")
