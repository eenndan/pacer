"""A timing-line drag that ends without its release is not an edit (wave 47).

WHY. Measured offscreen on v0.49.0, real `MapView`, real Qt mouse events (QTest into the canvas
viewport): pyqtgraph commits a handle only at the release, and these end a drag without one
reaching the handle — Esc, the window deactivated (another window activated), the map hidden. The
handle stayed `moving` where the pointer left it: the map drew a start line the laps were not timed
on. Worse, pyqtgraph's scene still held it as its drag item, so the NEXT drag anywhere was routed
to it: dragging the start line's OTHER end moved the abandoned end to under the pointer, left the
end the user grabbed where it was, and committed that — laps re-timed on a line nobody released.
"Add sector" in that state committed the abandoned position too (it reads the handles). A modal
opening mid-drag deactivates the window, and offscreen Qt then still delivered the release, which
committed; a popup (a menu, a combobox list) deactivates it too. A second button pressed mid-drag
(pyqtgraph's own cancel) committed as well.

Now each of those puts the handle back on the session's line at once: nothing is emitted, so
nothing is re-timed, pushed on the undo stack or written, and the next drag moves the handle under
the pointer and commits only its own change. A normal press-move-release commits exactly as before.
The second-button cancel swallows its whole gesture (it used to become a right-drag zoom), and the
roads in from elsewhere are pinned: an undo's rebuild mid-drag, Clear sectors, WindowBlocked alone.

THE COMMIT. `MapView.timing_lines_changed` is the only way a line edit leaves the map; the app's
`CentralView._on_lines` is its one listener (undo snapshot, re-segmentation, sidecar). `_App` below
stands in for it with the same three effects on a bare session, so "no emission" is "no edit".

Not covered here: a real mouse and a real ⌘Tab (offscreen has neither; the app-switch path is the
WindowDeactivate the probe measured, and the filter also listens for ApplicationDeactivate).

Run: python tests/test_a_lost_line_drag_goes_back.py   (~4 s)
"""
import math
import os
import sys
import time
from types import SimpleNamespace

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
from PySide6.QtCore import QEvent, QObject, QPoint, Qt  # noqa: E402
from PySide6.QtTest import QTest  # noqa: E402
from PySide6.QtWidgets import QApplication, QDialog, QMenu, QWidget  # noqa: E402

_APP = QApplication.instance() or QApplication([])

from _synthetic import bare_session  # noqa: E402

from studio.map_view import MapView  # noqa: E402
from studio.session import Seg  # noqa: E402

DRAG_PX = 40
# pyqtgraph's scene drops a move closer than 1/mouseRateLimit (10 ms) to the last one.
MOVE_GAP_S = 0.012


def _line(seg: Seg):
    return SimpleNamespace(first=SimpleNamespace(x=seg.x1, y=seg.y1),
                           second=SimpleNamespace(x=seg.x2, y=seg.y2))


def _laps(start: Seg, sectors):
    return SimpleNamespace(sectors=SimpleNamespace(start_line=_line(start),
                                                   sector_lines=[_line(s) for s in sectors]))


def _session():
    """A bare Session: a wide loop, the start line at its left end, one sector line at its right.
    Timing reads provisional, so the handles are shown (the map is asking for a drag)."""
    n = 240
    t = np.arange(n) * 0.1
    xs = np.cos(np.linspace(0, 2 * math.pi, n)) * 200.0
    ys = np.sin(np.linspace(0, 2 * math.pi, n)) * 60.0
    s = bare_session(best=0, valid=[0])
    s._best_cache = 0
    s.tx, s.ty, s.tt, s.tv = xs, ys, t, np.linspace(20.0, 60.0, n)
    s.laps = _laps(Seg(-210.0, 0.0, -190.0, 0.0), [Seg(190.0, 0.0, 210.0, 0.0)])
    s.lap_trace_segments = lambda lid: [SimpleNamespace(xs=xs, ys=ys, measured=True)]
    s.lap_trace_xy = lambda lid: (xs, ys)
    s.lap_channels = lambda lid: {"t_telemetry_s": t, "x_m": xs, "y_m": ys,
                                  "speed_kmh": s.tv, "dist_m": np.linspace(0.0, 500.0, n)}
    s.delta = lambda ids, x_mode="distance": (0, {}, {})
    return s


class _App:
    """CentralView._on_lines' three effects: an undo snapshot, a re-segmentation (a NEW laps
    object), a store write."""

    def __init__(self, mv, s):
        self.s, self.undo, self.writes = s, [], []
        mv.timing_lines_changed.connect(self._on_lines)

    def _on_lines(self, start, sectors):
        self.undo.append((self.s.start_line, self.s.sector_lines))
        self.s.laps = _laps(start, sectors)
        self.writes.append((start, list(sectors)))


def _map():
    s = _session()
    mv = MapView(s)
    mv.resize(900, 300)
    mv.show()
    _APP.processEvents()
    _APP.processEvents()
    assert mv._start.h1.isVisible() and mv._sectors[0].h1.isVisible(), "handles must be shown"
    return mv, s, _App(mv, s)


def _close(mv):
    mv.hide()
    mv.deleteLater()
    _APP.processEvents()


# The handle kinds: every draggable timing handle the map has (no whole-line move exists).
KINDS = {"start end 1": lambda mv: mv._start.h1, "start end 2": lambda mv: mv._start.h2,
         "sector end 1": lambda mv: mv._sectors[0].h1, "sector end 2": lambda mv: mv._sectors[0].h2}


def _at(mv, h) -> QPoint:
    return mv.widget.mapFromScene(mv.plot.getViewBox().mapViewToScene(h.pos()))


def _press_move(mv, h, dy=None, check=True) -> QPoint:
    """A real press on the handle and two real moves away from it, button held (by default toward
    the canvas's middle, so a handle never leaves it)."""
    vp = mv.widget.viewport()
    p = _at(mv, h)
    if dy is None:
        dy = -DRAG_PX if p.y() > vp.height() / 2 else DRAG_PX
    QTest.mousePress(vp, Qt.LeftButton, Qt.NoModifier, p)
    for k in (1, 2):
        time.sleep(MOVE_GAP_S)
        QTest.mouseMove(vp, p + QPoint(0, dy * k // 2))
        _APP.processEvents()
    assert h.moving or not check, f"the drag never started (pressed at {p}, canvas {vp.size()})"
    return p + QPoint(0, dy)


def _drag(mv, h, dy=None, check=True):
    end = _press_move(mv, h, dy, check)
    QTest.mouseRelease(mv.widget.viewport(), Qt.LeftButton, Qt.NoModifier, end)
    _APP.processEvents()


def _lines(mv):
    return (mv._start.seg(), [tl.seg() for tl in mv._sectors])


def _drawn(mv):
    """What the map DRAWS for each line: the segment item's own data."""
    out = []
    for tl in [mv._start, *mv._sectors]:
        xs, ys = tl.line.getData()
        out.append(Seg(float(xs[0]), float(ys[0]), float(xs[1]), float(ys[1])))
    return out


def _assert_on_the_session_line(mv, s, app, before, n_undo, n_writes, how):
    laps, start, sectors = before
    assert s.laps is laps, f"{how}: the session was re-segmented"
    assert (s.start_line, s.sector_lines) == (start, sectors), f"{how}: the session's lines moved"
    assert _lines(mv) == (start, sectors), (
        f"{how}: the handles stayed off the session's line: map {_lines(mv)} vs {start, sectors}")
    assert _drawn(mv) == [start, *sectors], f"{how}: the drawn segment is off the session's line"
    assert len(app.undo) == n_undo and len(app.writes) == n_writes, (
        f"{how}: the lost drag was committed: {app.writes[n_writes:]}")
    assert not getattr(mv, "_drag_filter_on", False), f"{how}: the drag's app filter stayed on"


# ------------------------------------------------------------------ the ways a drag ends unreleased
def _esc(mv, end):
    QTest.keyClick(mv.widget, Qt.Key_Escape)


def _deactivate(mv, end):
    other = QWidget()
    other.show()
    other.activateWindow()
    _APP.processEvents()
    assert QApplication.activeWindow() is other
    other.close()
    other.deleteLater()
    mv.activateWindow()                      # back to the map, as the user comes back
    _APP.processEvents()


def _modal(mv, end):
    d = QDialog(mv)
    d.setModal(True)
    d.show()
    _APP.processEvents()
    QTest.mouseRelease(mv.widget.viewport(), Qt.LeftButton, Qt.NoModifier, end)
    _APP.processEvents()
    d.close()
    d.deleteLater()


def _hide(mv, end):
    mv.hide()
    _APP.processEvents()
    mv.show()


def _second_button(mv, end):
    vp = mv.widget.viewport()
    QTest.mousePress(vp, Qt.RightButton, Qt.NoModifier, end)
    QTest.mouseRelease(vp, Qt.RightButton, Qt.NoModifier, end)
    _APP.processEvents()
    QTest.mouseRelease(vp, Qt.LeftButton, Qt.NoModifier, end)


def _popup(mv, end):
    """A menu popped up over the map (a combobox's list is the same kind of window)."""
    menu = QMenu(mv)
    menu.addAction("x")
    menu.popup(mv.widget.viewport().mapToGlobal(end))
    _APP.processEvents()
    menu.close()
    menu.deleteLater()
    mv.activateWindow()
    _APP.processEvents()


def _nothing(mv, end):
    """No event at all: the release just never comes. Only the NEXT press can tell."""


LOST = {"Esc": _esc, "window deactivated": _deactivate, "a modal opened": _modal,
        "map hidden": _hide, "a second button": _second_button, "a popup opened": _popup}


def _other(kind):
    """A handle of the OTHER kind's line end, so the next drag is never the abandoned handle."""
    return {"start end 1": "start end 2", "start end 2": "sector end 1",
            "sector end 1": "sector end 2", "sector end 2": "start end 1"}[kind]


def _expect_only(before_lines, kind, moved_to):
    start, sectors = before_lines
    end = 1 if kind.endswith("1") else 2
    target = start if kind.startswith("start") else sectors[0]
    new = Seg(*((moved_to.x(), moved_to.y(), target.x2, target.y2) if end == 1
                else (target.x1, target.y1, moved_to.x(), moved_to.y())))
    return (new, sectors) if kind.startswith("start") else (start, [new])


def _next_drag_commits_only_its_own(mv, s, app, kind, how):
    """The next edit, a normal drag of ANOTHER handle: exactly one commit — that handle where the
    pointer took it, every other end exactly on the session's line."""
    other = _other(kind)
    h = KINDS[other](mv)
    before = (s.start_line, s.sector_lines)
    n = len(app.writes)
    grabbed = h.pos().y()
    up = _at(mv, h).y() > mv.widget.viewport().height() / 2    # toward the middle: stays on canvas
    _drag(mv, h, dy=-DRAG_PX if up else DRAG_PX, check=False)   # the commit says where it went
    assert len(app.writes) == n + 1, f"{how}: the next drag committed {len(app.writes) - n} times"
    got = app.writes[-1]
    want = _expect_only(before, other, h.pos())
    assert got == want, (
        f"after '{how}' on {kind}, the next drag of {other} committed {got}, expected only its own "
        f"change {want}")
    moved = h.pos().y() - grabbed          # view y grows UP
    assert (moved if up else -moved) > 1.0, f"{how}: the handle under the pointer did not move"


def test_every_lost_drag_puts_the_handle_back_and_the_next_drag_commits_only_its_own():
    """For each handle kind × each way a drag ends unreleased: back on the session's line, no
    commit, no undo entry, no write — then a normal drag of another handle commits only itself."""
    mv, s, app = _map()
    try:
        for kind, handle in KINDS.items():
            for how, lose in {**LOST, "no event (the next press)": _nothing}.items():
                before = (s.laps, s.start_line, s.sector_lines)
                n_undo, n_writes = len(app.undo), len(app.writes)
                end = _press_move(mv, handle(mv))
                assert _lines(mv) != (s.start_line, s.sector_lines), "the drag moved nothing"
                lose(mv, end)
                _APP.processEvents()
                if lose is _nothing:   # the next drag's own press is what ends it
                    QTest.mousePress(mv.widget.viewport(), Qt.LeftButton, Qt.NoModifier,
                                     _at(mv, KINDS[_other(kind)](mv)))
                    _APP.processEvents()
                    _assert_on_the_session_line(mv, s, app, before, n_undo, n_writes,
                                                f"{kind}, {how}")
                    QTest.mouseRelease(mv.widget.viewport(), Qt.LeftButton, Qt.NoModifier,
                                       _at(mv, KINDS[_other(kind)](mv)))
                    _APP.processEvents()
                    assert len(app.writes) == n_writes, "a click on a handle committed"
                else:
                    _assert_on_the_session_line(mv, s, app, before, n_undo, n_writes,
                                                f"{kind}, {how}")
                _next_drag_commits_only_its_own(mv, s, app, kind, how)
                assert not handle(mv).moving
    finally:
        _close(mv)
    print("test_every_lost_drag_puts_the_handle_back_and_the_next_drag_commits_only_its_own OK")


def test_the_drag_after_an_app_switch_commits_only_its_own_change():
    """The study's defect alone, no other assertion in front of it: a start-line drag the window
    lost to another window, then a normal drag of the line's OTHER end. On v0.49.0 that drag moved
    the abandoned end to under the pointer and committed it, the grabbed end never moving."""
    mv, s, app = _map()
    try:
        end = _press_move(mv, mv._start.h1)
        _deactivate(mv, end)
        _next_drag_commits_only_its_own(mv, s, app, "start end 1", "window deactivated")
    finally:
        _close(mv)
    print("test_the_drag_after_an_app_switch_commits_only_its_own_change OK")


def test_add_sector_after_a_lost_drag_commits_the_sessions_start_line():
    """The study's own sequence: a start-line drag whose release never comes, then Add sector —
    the commit carries the session's start line, not the abandoned position."""
    mv, s, app = _map()
    try:
        start = s.start_line
        _press_move(mv, mv._start.h1)
        mv._add_sector()
        _APP.processEvents()
        assert app.writes and app.writes[-1][0] == start, (
            f"Add sector committed the abandoned start line {app.writes[-1][0]} (session {start})")
        assert len(app.writes[-1][1]) == 2 and mv._start.seg() == start
    finally:
        mv._notice_timer.stop()
        mv._pin_timer.stop()
        _close(mv)
    print("test_add_sector_after_a_lost_drag_commits_the_sessions_start_line OK")


def test_a_normal_release_commits_exactly_as_before():
    """Pin: press-move-release on each handle kind commits once — the handle where the pointer took
    it, every other end untouched — with one undo entry and one write. Esc after the release, and
    the moves of a drag Esc ended, change nothing; a release after Esc commits nothing."""
    mv, s, app = _map()
    try:
        for kind, handle in KINDS.items():
            before = (s.start_line, s.sector_lines)
            n = len(app.writes)
            _drag(mv, handle(mv))
            assert len(app.writes) == n + 1 and len(app.undo) == n + 1, kind
            assert app.writes[-1] == _expect_only(before, kind, handle(mv).pos()), kind
            assert app.undo[-1] == before, kind
            assert not getattr(mv, "_drag_filter_on", False)
        n = len(app.writes)
        QTest.keyClick(mv.widget, Qt.Key_Escape)              # no drag: Esc touches no line
        assert len(app.writes) == n and _lines(mv) == (s.start_line, s.sector_lines)
        h = mv._start.h1
        end = _press_move(mv, h)
        QTest.keyClick(mv.widget, Qt.Key_Escape)
        vp = mv.widget.viewport()
        for k in (1, 2):                                     # the button still held, moving on
            time.sleep(MOVE_GAP_S)
            QTest.mouseMove(vp, end + QPoint(k * 10, 0))
            _APP.processEvents()
        QTest.mouseRelease(vp, Qt.LeftButton, Qt.NoModifier, end + QPoint(20, 0))
        _APP.processEvents()
        assert len(app.writes) == n and _lines(mv) == (s.start_line, s.sector_lines), (
            "the moves or the release after Esc moved or committed the line")
    finally:
        _close(mv)
    print("test_a_normal_release_commits_exactly_as_before OK")


def test_esc_during_a_drag_is_the_drags_own():
    """Esc during a drag ends the drag and goes no further (the window would otherwise also back
    out of fullscreen or a maximized panel on the same key); with no drag it travels as before."""
    mv, s, app = _map()

    class Spy(QObject):
        keys = []

        def eventFilter(self, o, e):
            if e.type() == QEvent.Type.KeyPress:
                self.keys.append(e.key())
            return False
    spy = Spy()
    mv.installEventFilter(spy)
    try:
        QTest.keyClick(mv.widget, Qt.Key_Escape)
        assert spy.keys == [Qt.Key_Escape], f"Esc with no drag no longer reaches the map: {spy.keys}"
        _press_move(mv, mv._sectors[0].h2)
        QTest.keyClick(mv.widget, Qt.Key_Escape)
        assert spy.keys == [Qt.Key_Escape], "Esc that ended a drag travelled on to the window"
        assert _lines(mv) == (s.start_line, s.sector_lines) and not app.writes
    finally:
        mv.removeEventFilter(spy)
        QTest.mouseRelease(mv.widget.viewport(), Qt.LeftButton, Qt.NoModifier, QPoint(1, 1))
        _close(mv)
    print("test_esc_during_a_drag_is_the_drags_own OK")


def test_a_second_button_then_a_move_neither_zooms_nor_pans_the_map():
    """The cancel by a second button swallows that whole gesture until every button is up: with
    both held, a 45 px move used to become pyqtgraph's right-drag ZOOM (x +-214 m -> -794..248 m),
    the cancel having cleared the scene's drag so the right press read as a fresh one."""
    mv, s, app = _map()
    try:
        vb = mv.plot.getViewBox()
        before = [list(r) for r in vb.viewRange()]
        h = mv._sectors[0].h1
        end = _press_move(mv, h)
        vp = mv.widget.viewport()
        QTest.mousePress(vp, Qt.RightButton, Qt.NoModifier, end)
        for k in (1, 2, 3):
            time.sleep(MOVE_GAP_S)
            QTest.mouseMove(vp, end + QPoint(15 * k, -15 * k))
            _APP.processEvents()
        QTest.mouseRelease(vp, Qt.RightButton, Qt.NoModifier, end + QPoint(45, -45))
        QTest.mouseRelease(vp, Qt.LeftButton, Qt.NoModifier, end + QPoint(45, -45))
        _APP.processEvents()
        after = [list(r) for r in vb.viewRange()]
        assert after == before, f"the cancelled gesture moved the view: {before} -> {after}"
        assert not app.writes and _lines(mv) == (s.start_line, s.sector_lines)
        _drag(mv, mv._start.h2)                    # ...and the gesture after it is a drag again
        assert len(app.writes) == 1, "the gesture after the swallowed one did not commit"
    finally:
        _close(mv)
    print("test_a_second_button_then_a_move_neither_zooms_nor_pans_the_map OK")


def test_an_undo_mid_drag_leaves_the_handles_on_the_sessions_line():
    """reload_timing_lines (Edit > Undo / a revert) while a handle is held: the handles are rebuilt
    on the session's line and the held drag, moved on and released, commits nothing — and no
    pyqtgraph traceback is printed for a handle removed under the pointer."""
    import io
    mv, s, app = _map()
    err, hook = io.StringIO(), sys.excepthook
    seen = []
    sys.excepthook = lambda *a: seen.append(a)
    old_err, sys.stderr = sys.stderr, err
    try:
        end = _press_move(mv, mv._start.h1)
        mv.reload_timing_lines()
        vp = mv.widget.viewport()
        for k in (1, 2):
            time.sleep(MOVE_GAP_S)
            QTest.mouseMove(vp, end + QPoint(0, 10 * k))
            _APP.processEvents()
        QTest.mouseRelease(vp, Qt.LeftButton, Qt.NoModifier, end + QPoint(0, 20))
        _APP.processEvents()
    finally:
        sys.stderr, sys.excepthook = old_err, hook
    try:
        assert not seen and "Traceback" not in err.getvalue(), (
            f"a traceback was printed: {seen or err.getvalue()[-600:]}")
        assert not app.writes, f"the drag held through the rebuild committed: {app.writes}"
        assert _lines(mv) == (s.start_line, s.sector_lines) and not mv._drag_filter_on
    finally:
        _close(mv)
    print("test_an_undo_mid_drag_leaves_the_handles_on_the_sessions_line OK")


def test_clear_sectors_after_a_lost_drag_commits_the_sessions_start_line():
    """Clear sectors in a lost start-line drag: the commit carries the session's start line."""
    mv, s, app = _map()
    try:
        start = s.start_line
        _press_move(mv, mv._start.h1)
        mv._reset_sectors()
        _APP.processEvents()
        assert app.writes == [(start, [])], (
            f"Clear sectors committed {app.writes}, expected the session's start line {start}")
    finally:
        mv._notice_timer.stop()
        _close(mv)
    print("test_clear_sectors_after_a_lost_drag_commits_the_sessions_start_line OK")


def test_a_window_blocked_alone_puts_the_handle_back():
    """WindowBlocked on its own (a modal over an INACTIVE window sends no WindowDeactivate)."""
    mv, s, app = _map()
    try:
        _press_move(mv, mv._sectors[0].h2)
        QApplication.sendEvent(mv.widget.viewport(), QEvent(QEvent.Type.WindowBlocked))
        _APP.processEvents()
        assert _lines(mv) == (s.start_line, s.sector_lines), "WindowBlocked left the drag on"
        assert not app.writes and not mv._drag_filter_on
    finally:
        QTest.mouseRelease(mv.widget.viewport(), Qt.LeftButton, Qt.NoModifier, QPoint(1, 1))
        _close(mv)
    print("test_a_window_blocked_alone_puts_the_handle_back OK")


def _run_all():
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} LOST LINE DRAG TESTS PASSED")


if __name__ == "__main__":
    _run_all()
