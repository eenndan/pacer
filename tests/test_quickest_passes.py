"""Corners ▸ Quickest passes: the quickest pass through each corner, the laps level with it, and the
click that plays it.

The request: "show fastest time per corner and on which lap it happened … quickly jump to that
moment in footage". On the demo the quickest pass is a tie at six corners of seven
(refused-2026-09 §32), so the view names the quickest lap and how many are level with it, and a
second click on the same row plays the next level lap. These tests pin:

  * `stats.quickest_passes` (Qt-free, synthetic grids): ties, a lone quickest, the estimated-clock
    step, laps not counted, too few laps — and that its time IS Stats ▸ CORNERS Best;
  * the view on the real window over the demo (PACER_NO_MEDIA): the two-button switch, the
    remembered view, the tab title, the rows, a row's activation reaching the play path with the
    right lap / corner / clip, again → the next level lap, wrapping, the edge states, ★ withheld on
    provisional timing, ⌘K's per-corner rows;
  * the player's one-shot clip end: it pauses there, and any seek / play / pause drops it.
Each row's strip of every counted pass, the strip's layout cache, this pass against the typical
pass and the corner readout of that compare are part two, tests/test_quickest_strips_and_compares.py
(a registration of its own since cool/ci-under-45s-each: CI bin-packs registrations).
"""
import os
import sys
import tempfile
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from _qtwait import settle as _qtwait_settle  # noqa: E402
from _shared_window import SharedWindow, corners_extra, corners_prepare, corners_reset  # noqa: E402

os.environ["PACER_NO_MEDIA"] = "1"
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from PySide6.QtCore import Qt, QTimer  # noqa: E402
from PySide6.QtMultimedia import QMediaPlayer  # noqa: E402
from PySide6.QtTest import QTest  # noqa: E402
from PySide6.QtWidgets import QApplication, QMessageBox  # noqa: E402

_APP = QApplication.instance() or QApplication([])

from studio import prefs, stats, theme  # noqa: E402
from studio.library import PB_PRECISION_S  # noqa: E402

theme.apply_theme(_APP)


def _luck_free(fn):
    """Run `fn` with no luck term (`stats.quickest_luck_s` → 0): the demo as it read before
    cool/quickest-is-partly-luck, with C5's lone ★ and C3's typical compare. For the tests whose
    subject is how a ★ is drawn or how a typical compare runs, not whether one is earned — the gate
    itself is `test_the_quickest_of_n_must_clear_…`, and the demo's real state
    `test_the_demo_has_no_star_and_two_typical_offers_once_luck_is_allowed_for`."""
    import functools

    @functools.wraps(fn)
    def run():
        keep = stats.quickest_luck_s
        stats.quickest_luck_s = lambda key, n, gap: 0.0
        _LUCK_FREE[0] = True   # `_window` hands out the shared window built without the luck term
        try:
            fn()
        finally:
            stats.quickest_luck_s = keep
            _LUCK_FREE[0] = False
    return run


# Whether the test running is a `_luck_free` one. The shared windows are keyed by it: a window
# built under one luck term is only ever handed to a test run under the same one (each discarded
# the shared window before and after: two builds a test, 2026-12-13).
_LUCK_FREE = [False]

# ------------------------------------------------------------------ the Qt-free function


def _grid(cols, resolved=None, ids=None):
    """A CornerMatrix from per-lap rows of corner times (`cols[lap][corner]`)."""
    ids = list(range(len(cols))) if ids is None else ids
    res = resolved or [[True] * len(cols[0]) for _ in cols]
    return stats.corner_matrix(ids, list(range(1, len(cols[0]) + 1)), cols, res)


def test_a_tie_names_the_quickest_and_lists_the_level_laps_quickest_first():
    rows = [[3.050, 2.0], [3.000, 2.5], [3.069, 2.6], [3.071, 2.7], [3.020, 2.8], [3.2, 2.9],
            [3.070, 3.0]]
    qp = stats.quickest_passes(_grid(rows))
    c1, c2 = qp.passes
    assert (c1.time_s, c1.lap_id) == (3.000, 1)
    # 3.020 (+0.020), 3.050 (+0.050), 3.069 (+0.069) are level; 3.070 (EXACTLY the step) and
    # 3.071 are not — the millisecond boundary the session moments use (see the boundary test)
    assert c1.level_laps == (4, 0, 2), c1
    assert c1.next_gap_s == 0.02 and not c1.alone
    assert c1.play_order() == (1, 4, 0, 2)
    # C2: lap 0 is 0.5 s clear — a lone quickest
    assert c2.lap_id == 0 and c2.level_laps == () and c2.alone and c2.next_gap_s == 0.5
    assert qp.level_s == PB_PRECISION_S and qp.not_counted == ()


def test_the_estimated_clock_widens_the_level_step_to_the_lap_races():
    rows = [[3.00], [3.10], [3.149], [3.151], [3.4]]
    plain = stats.quickest_passes(_grid(rows)).passes[0]
    est = stats.quickest_passes(_grid(rows), clock_estimated=True)
    assert plain.level_laps == () and plain.alone
    assert est.level_s == 0.15 and est.passes[0].level_laps == (1, 2), est


def test_laps_not_counted_are_never_named_and_are_reported():
    rows = [[2.0, 3.0], [2.1, 3.1], [2.2, 3.2], [2.3, 3.3], [2.4, 3.4]]
    res = [[False, True], [True, True], [True, True], [True, True], [True, True]]
    # lap 0's C1 is the raw minimum but not matched on track: lap 1 is the quickest counted pass
    qp = stats.quickest_passes(_grid(rows, res, ids=[0, 1, 2, 3, 5]), lap_ids=[0, 1, 2, 3, 4, 5])
    assert qp.passes[0].lap_id == 1 and qp.passes[0].n_counted == 4
    assert qp.passes[1].lap_id == 0
    # lap 0 (an unmatched corner) and lap 4 (not a grid row: ⊘ / ⚠) are not counted
    assert qp.not_counted == (0, 4), qp.not_counted


def test_a_corner_with_no_counted_pass_names_nothing():
    rows = [[2.0, 3.0]] * 5
    res = [[False, True]] * 5
    qp = stats.quickest_passes(_grid(rows, res))
    assert qp.passes[0].lap_id is None and qp.passes[0].play_order() == ()
    assert not qp.passes[0].alone


def test_too_few_laps_is_no_answer():
    assert _grid([[2.0]] * (stats.MATRIX_MIN_LAPS - 1)) is None
    assert stats.quickest_passes(None) is None


def test_the_quickest_is_stats_corners_best_for_every_corner():
    """One quantity, one source: the view's time is the CORNERS table's Best, every corner."""
    s = _demo_session()
    best = {r.cid: r.best_s for r in s.corner_report()}
    qp = s.quickest_passes()
    assert len(qp.passes) == len(best) == 7
    for p in qp.passes:
        assert p.time_s == best[p.cid], (p, best[p.cid])

# ------------------------------------------------------------------ the demo, real window

_DEMO: dict = {}


def _demo_path() -> str:
    if "path" not in _DEMO:
        from studio.dev import make_demo as md
        _DEMO["dir"] = tempfile.TemporaryDirectory(prefix="quickest_demo_")
        _DEMO["path"] = os.path.join(_DEMO["dir"].name, "GX019000.MP4")
        _DEMO["truth"] = md.make(_DEMO["path"], render=False)
    return _DEMO["path"]


def _demo_session():
    if "session" not in _DEMO:
        from studio.session import Session
        _DEMO["session"] = Session.load([_demo_path()])
    return _DEMO["session"]


def _settle(seconds=0.1):
    # What a fixed wait this long would have run, and no longer (tests/_qtwait.py): a deferred
    # pass or debounce due inside it still fires; nothing due after it is waited for.
    _qtwait_settle(seconds)


# A deferred layout pass is an owned single-shot QTimer of a few ms (the grid restores, the legend
# placement, the debrief hero's settle, a table's re-stretch: 0-120 ms); status lines and toasts
# run for seconds and are not layout. The app never uses the static QTimer.singleShot (§3.9), so
# every deferred pass is a child of the window.
_LAYOUT_TIMER_MS = 500


def _settle_until(win, done, what, timeout=60.0):
    """Process events until `done()` holds AND no deferred layout pass is still queued — the
    condition `_window`'s old fixed 0.2 s + 0.1 s sleeps stood for, which a fast machine overpaid
    and a slow runner could outrun. Fails loudly, naming what it waited for."""
    deadline = time.monotonic() + timeout
    while True:
        _APP.processEvents()
        if done() and not any(t.isActive() and t.isSingleShot() and t.interval() < _LAYOUT_TIMER_MS
                              for t in win.findChildren(QTimer)):
            _APP.processEvents()   # what the last pass posted
            return
        assert time.monotonic() < deadline, f"waited {timeout:.0f} s for {what}"
        time.sleep(0.005)


def _new_window(path=None):
    from studio.app import StudioWindow
    for k in ("critical", "warning", "information"):
        setattr(QMessageBox, k, staticmethod(lambda *a, **_kw: QMessageBox.Ok))
    win = StudioWindow([path or _demo_path()])
    deadline = time.time() + 60
    while win.view is None and time.time() < deadline:
        _settle(0.02)
    assert win.view is not None, "the demo did not load"
    win.resize(1440, 900)
    win.show()
    # The view's first show maximizes the debrief landing (CentralView.showEvent) — only then does
    # Esc have a landing to leave — and its deferred layout passes are queued behind it.
    _settle_until(win, lambda: not getattr(win.view, "_debrief_pending", False),
                  "the view's first show (the debrief landing maximized)")
    QTest.keyClick(win, Qt.Key_Escape)   # leave the debrief landing
    _settle_until(win, lambda: not win.view.is_debrief() and win.view._maximized_panel is None,
                  "Esc to leave the debrief landing for the grid")
    return win


def _close_now(win):
    win.close()
    win.deleteLater()
    _APP.processEvents()


# ONE window on the demo for the tests that only read it or change what Esc, a lap pick and a tab
# put back (tests/_shared_window.py); a test about a new window, another recording or a reload
# gets its own. `_window()` hands the shared one back put back; `_close` returns it.
_SHARED = SharedWindow(lambda *_luck_free: _new_window(), _close_now, lambda s: _settle(s),
                       prepare=corners_prepare, reset=corners_reset, extra=corners_extra, pool=2)


def _window(path=None, fresh=False):
    if path is not None or fresh:
        return _new_window(path)
    return _SHARED.acquire(*(("luck-free",) if _LUCK_FREE[0] else ()))


def _close(win):
    if _SHARED.owns(win):
        _SHARED.release(win)
    else:
        _close_now(win)


def _record_plays(view):
    """Replace the player's clip call with a recorder: (start, end) per play. The pane still TAKES
    the pass (`set_clip`, what play_clip ends with), so the pass is the player's subject as it is
    after a real play — the inert player just never moves."""
    plays = []

    def record(start, end):
        plays.append((start, end))
        view.video.pane.set_clip(start, end)
    view.video.play_clip = record
    return plays


def test_the_switch_the_rows_and_the_tab_title():
    prefs.set_corners_view("lap")
    win = _window()
    try:
        view = win.view
        page = view.corners_page
        view.select_lap_tab(1)
        _settle()
        assert page.bar.isVisible() and page.view() == "lap"
        assert view.tab_bar.tabText(1).startswith("Corners · L")
        # the left chip names a VIEW too: "Lap 13 corners", the lap the tab title names
        assert page.lap_btn.text() == view.tab_bar.tabText(1).replace("Corners · L", "Lap ") + \
            " corners"
        page.quickest_btn.click()
        _settle()
        assert page.view() == "quickest" and prefs.corners_view() == "quickest"
        assert view.tab_bar.tabText(1) == "Corners · quickest"
        assert page.stack.currentWidget() is page.quickest
        assert page.level_label.text() == "Level = within 0.07 s"
        t = page.quickest.table
        got = [[t.item(r, c).text() for c in range(4)] for r in range(t.rowCount())]
        assert got == [
            ["C1", "3.00", "7", "5 more laps"],
            ["C2", "2.62", "7", "11 more laps"],    # lap 11 read 50 ms quick by a hole before #715
            ["C3", "2.32", "13", "5 more laps"],
            ["C4", "3.02", "8", "7 more laps"],
            ["C5", "3.52", "10", "none · next +0.071"],   # clear of 0.07, not of its luck
            ["C6", "2.80", "13", "10 more laps"],
            ["C7", "3.42", "2", "5 more laps"],
        ], got
        # nothing overflows: no row below the fold (the overlaid bar would show) and no column cut
        assert t.verticalScrollBar().maximum() == 0 and not page.quickest.rows_bar.isVisible()
        assert not t.horizontalScrollBar().isVisible()
        assert "laps 9, 8, 12, 10, 13" in t.item(0, 3).toolTip()
        assert "fastest" not in " ".join(t.item(r, c).toolTip().lower() + t.item(r, c).text()
                                         for r in range(7) for c in range(4))
        page.lap_btn.click()
        _settle()
        assert prefs.corners_view() == "lap" and page.stack.currentWidget() is page.lap_view
    finally:
        _close(win)


def test_the_view_is_remembered_across_a_new_window():
    prefs.set_corners_view("quickest")
    win = _window(fresh=True)
    try:
        page = win.view.corners_page
        assert page.view() == "quickest" and page.quickest_btn.isChecked()
        assert page.quickest.table.rowCount() == 7
        assert win.view.tab_bar.tabText(1) == "Corners · quickest"
    finally:
        _close(win)
        prefs.set_corners_view("lap")


def test_a_row_plays_its_pass_then_the_next_level_lap_and_wraps():
    prefs.set_corners_view("quickest")
    win = _window()
    try:
        view = win.view
        q = view.corners_page.quickest
        plays = _record_plays(view)
        s = win.session
        view.select_lap_tab(1)
        _settle()
        # a click on C3's row: lap 13 (id 12), its clip, the map ring, the lap selected
        q.table.cellClicked.emit(2, 1)
        _settle()
        assert plays[-1] == s.corners.pass_clip(12, 3), plays
        start, end = plays[-1]
        entry = s.corners.corner_entry_media_time(12, 3)
        leave = s.corners.corner_edge_media_time(12, 3, "exit")
        assert abs((entry - start) - 2.0) < 1e-9 and abs((end - leave) - 1.0) < 1e-9
        assert view.table.selected_lap_ids() == [12]
        assert view.map.pinned_corner() == "C3"
        assert win.statusBar().currentMessage().startswith(
            "Playing lap 13 (2.32) through C3 — 5 more laps are level here: click C3 again")
        # again → the next level lap (7, id 6), named in the row and on the status bar
        q.table.cellClicked.emit(2, 3)
        _settle()
        assert plays[-1] == s.corners.pass_clip(6, 3)
        # the lap playing shows its OWN pass, not the quickest's 2.32 beside it (review fix 2)
        assert q.table.item(2, 3).text() == "playing lap 7 (2.35) · 2 of 6"
        assert q.table.item(2, 2).text() == "13", "the Lap cell stays the quickest's lap"
        assert win.statusBar().currentMessage().startswith(
            "Playing lap 7 (2.35) through C3, level pass 2 of 6"), win.statusBar().currentMessage()
        # Return on the keyboard plays too, and the order wraps after the sixth
        q.table.setFocus()
        for _ in range(4):
            QTest.keyClick(q.table, Qt.Key_Return)
        assert "click C3 again to start over" in win.statusBar().currentMessage()
        QTest.keyClick(q.table, Qt.Key_Return)
        assert plays[-1] == s.corners.pass_clip(12, 3) and len(plays) == 7
        # ↓ moves to C4 and Return plays ITS quickest (lap 8), not the next of C3's
        QTest.keyClick(q.table, Qt.Key_Down)
        QTest.keyClick(q.table, Qt.Key_Return)
        assert plays[-1] == s.corners.pass_clip(7, 4)
        # C2's previous corner ends inside the 2 s lead-in: the clip starts at C1's exit
        q.activate(1)
        c1_exit = s.corners.corner_edge_media_time(6, 1, "exit")      # C2 quickest: lap 7
        assert plays[-1][0] == c1_exit, (plays[-1], c1_exit)
        # the ▶ button is the same path
        q.table.cellWidget(4, 4).click()
        assert plays[-1] == s.corners.pass_clip(9, 5)
    finally:
        _close(win)
        prefs.set_corners_view("lap")


def test_the_level_boundary_is_the_session_moments_own():
    """Exactly at the step is NOT level, 1 ms inside is, 1 ms outside is not — on both steps, and
    it is the same function `story` names its ties by (one rule, review fix 9)."""
    from studio import story
    assert story._level is stats.is_level
    for step, est in ((PB_PRECISION_S, False), (0.15, True)):
        ms = round(step * 1000)
        rows = [[3.000], [3.000 + (ms - 1) / 1000], [3.000 + ms / 1000], [3.000 + (ms + 1) / 1000],
                [3.5]]
        qp = stats.quickest_passes(_grid(rows), clock_estimated=est).passes[0]
        assert qp.level_laps == (1,), (step, qp)
        assert qp.level_times == (3.000 + (ms - 1) / 1000,)
        for gap, want in (((ms - 1) / 1000, True), (ms / 1000, False), ((ms + 1) / 1000, False)):
            assert stats.is_level(gap, step) is want, (step, gap)


def test_a_row_leaves_compare_first():
    prefs.set_corners_view("quickest")
    win = _window()
    try:
        view = win.view
        plays = _record_plays(view)
        view.video.compare_btn.click()
        _settle()
        assert view._comparing()
        # C3's quickest is lap 13, one of the compared pair. Measured: a one-lap pick of either
        # lap still leaves compare through `_pick_leaves_compare` (only the pair's own two laps, or
        # a cross pair's lap A, keep it), so the row's own exit is what makes the click say ONE
        # thing: the pass it plays, never a "compare ended — showing lap 13" line flashed first.
        pair = (view.compare.lap_a, view.compare.lap_b)
        assert 12 in pair, pair
        said = []
        view.statusNotice.connect(said.append)
        view.corners_page.quickest.activate(2)
        _settle()
        assert not view._comparing() and plays == [win.session.corners.pass_clip(12, 3)]
        assert len(said) == 1 and said[0].startswith("Playing lap 13 (2.32) through C3"), said
    finally:
        _close(win)
        prefs.set_corners_view("lap")


def test_a_row_ends_a_lap_race():
    prefs.set_corners_view("quickest")
    win = _window()
    try:
        view = win.view
        plays = _record_plays(view)
        assert view.start_lap_race(), "the demo could not start a Lap race"
        _settle()
        assert view.is_racing()
        view.corners_page.quickest.activate(4)
        _settle()
        assert not view.is_racing() and plays == [win.session.corners.pass_clip(9, 5)]
    finally:
        _close(win)
        prefs.set_corners_view("lap")


def test_the_cell_says_playing_only_while_the_clip_runs():
    """Review fix 5: "playing lap 7 (2.35) · 2 of 6" while the clip runs; "lap 7 (2.35) · 2 of 6"
    once it has ended (the auto-pause) or been left; the count again once another lap is picked."""
    prefs.set_corners_view("quickest")
    win = _window()
    try:
        view = win.view
        q = view.corners_page.quickest
        plays = _record_plays(view)
        q.activate(2)
        q.activate(2)
        assert len(plays) == 2
        assert q.table.item(2, 3).text() == "playing lap 7 (2.35) · 2 of 6"
        view.video.clipEnded.emit()          # the player paused at the clip end / was left
        _settle()
        assert q.table.item(2, 3).text() == "lap 7 (2.35) · 2 of 6"
        view.table.laps_selected.emit([3])   # the driver picks lap 4 in the Laps table
        _settle()
        assert q.table.item(2, 3).text() == "5 more laps"
        q.activate(2)                        # ...and C3 starts from its quickest again
        assert plays[-1] == win.session.corners.pass_clip(12, 3)
    finally:
        _close(win)
        prefs.set_corners_view("lap")


def test_the_real_pane_reports_the_clip_ending_once():
    pane = _pane()
    ended = []
    pane.clipEnded.connect(lambda: ended.append(True))
    pane.seek(10.0)
    pane.play()
    pane.set_clip_end(15.0)
    pane._on_position(15_000)
    assert ended == [True]
    pane.seek(3.0)                       # no clip left to end
    assert ended == [True]
    pane.set_clip_end(20.0)
    pane.seek(4.0)                       # a scrub ends this one
    assert ended == [True, True]


def test_showing_the_quickest_view_hands_it_the_keys():
    """Review fix 8: the switch, key 2 onto the remembered view, and the command all leave the
    table focused with a current row, so the arrow keys and Return work at once."""
    prefs.set_corners_view("lap")
    win = _window()
    try:
        view = win.view
        page = view.corners_page
        plays = _record_plays(view)
        view.select_lap_tab(1)
        _settle()
        page.quickest_btn.click()
        _settle()
        t = page.quickest.table
        assert t.hasFocus() and t.currentRow() == 0, (t.hasFocus(), t.currentRow())
        assert plays == [], "showing the view plays nothing"
        QTest.keyClick(t, Qt.Key_Down)
        QTest.keyClick(t, Qt.Key_Return)
        assert plays == [win.session.corners.pass_clip(6, 2)], plays
        # key 2 onto the remembered Quickest view, from another tab
        view.select_lap_tab(0)
        view.table.table.setFocus()
        _settle()
        QTest.keyClick(win, Qt.Key_2)
        _settle()
        assert view.tab_bar.currentIndex() == 1 and t.hasFocus()
    finally:
        _close(win)
        prefs.set_corners_view("lap")


def test_the_coaching_jump_shows_the_lap_view():
    prefs.set_corners_view("quickest")
    win = _window()
    try:
        page = win.view.corners_page
        assert page.view() == "quickest"
        win._jump_to_opportunity(3, 0.0)
        _settle()
        assert win.view.tab_bar.currentIndex() == 1
        assert page.view() == "lap" and page.stack.currentWidget() is page.lap_view
        assert prefs.corners_view() == "quickest", "a jump navigates; it does not choose the view"
    finally:
        _close(win)
        prefs.set_corners_view("lap")


def test_a_rebuild_refreshes_the_view_and_the_command_rows():
    """M8: a rebuild (a re-segment, a reference change) re-reads the grid — on screen at once, and
    off screen before the next time it is shown or the command palette lists it."""
    from studio import command_palette

    def titles(win):
        return [e.title for e in command_palette.entries(win) if e.title.startswith("Quickest ")]

    for shown in ("quickest", "lap"):
        prefs.set_corners_view(shown)
        win = _window()
        try:
            s, view = win.session, win.view
            assert "Quickest C3 — lap 13" in titles(win)
            orig = s.consistency_lap_ids
            s.consistency_lap_ids = lambda orig=orig: [i for i in orig() if i != 12]
            try:
                view.rebuild_derived_views()
                _settle()
                got = titles(win)
                assert "Quickest C3 — lap 7" in got and "Quickest C3 — lap 13" not in got, (shown,
                                                                                         got)
                view.corners_page.set_view("quickest", remember=False)
                t = view.corners_page.quickest.table
                assert t.item(2, 2).text() == "7", (shown, t.item(2, 2).text())
            finally:
                s.consistency_lap_ids = orig
        finally:
            _close(win)
    prefs.set_corners_view("lap")


def test_a_tie_says_why_it_has_no_star():
    prefs.set_corners_view("quickest")
    win = _window()
    try:
        t = win.view.corners_page.quickest.table
        assert t.item(2, 1).toolTip() == ("5 more laps are level within 0.07 s, so no ★: here it "
                                          "marks a quickest pass no other lap matches."), \
            t.item(2, 1).toolTip()
        assert t.item(4, 1).toolTip() == (
            "The next quickest is 0.071 s slower, within 0.089 s: with 14 passes, the quickest's "
            "gap to the next is expected to read about 0.019 s larger than it truly is, by luck "
            "alone, so no ★."), t.item(4, 1).toolTip()                     # C5: luck, no ★
        hdr = t.horizontalHeaderItem(3)
        assert hdr.textAlignment() & Qt.AlignLeft, "Level with sits over its left-aligned words"
    finally:
        _close(win)
        prefs.set_corners_view("lap")


@_luck_free
def test_provisional_timing_withholds_the_star():
    prefs.set_corners_view("quickest")
    win = _window()
    try:
        q = win.view.corners_page.quickest
        cls = type(win.session)
        saved = cls.timing_verified
        cls.timing_verified = property(lambda _self: False)
        try:
            q.refresh()
            assert q.table.item(4, 1).text() == "3.52", q.table.item(4, 1).text()
            assert q.table.item(4, 3).text() == "none · next +0.071"
        finally:
            cls.timing_verified = saved
        q.refresh()
        assert q.table.item(4, 1).text() == "3.52 ★"
    finally:
        _close(win)
        prefs.set_corners_view("lap")


def test_too_few_laps_and_no_corners():
    from studio.lap_table import QUICKEST_NEEDS_LAPS, CornersPage
    s = _demo_session()
    saved = s.quickest_passes
    s.quickest_passes = lambda: None
    try:
        page = CornersPage(s)
        page.set_view("quickest", remember=False)
        assert page.bar.isVisibleTo(page) and page.quickest.empty.isVisibleTo(page)
        assert page.quickest.empty.findChild(type(page.level_label)) is not None
        texts = [w.text() for w in page.quickest.empty.findChildren(type(page.level_label))]
        assert QUICKEST_NEEDS_LAPS in texts and any("needs 5 clean laps" in t for t in texts)
        assert not page.level_label.isVisibleTo(page)
    finally:
        s.quickest_passes = saved
    corners = s.corners
    saved_list = corners.corner_list
    corners.corner_list = lambda: []
    try:
        page = CornersPage(s)
        page.set_view("quickest", remember=False)
        assert not page.bar.isVisibleTo(page), "no corners: no switch"
        assert page.view() == "lap" and page.stack.currentWidget() is page.lap_view
    finally:
        corners.corner_list = saved_list


def test_cmd_k_lists_one_quickest_row_per_corner_and_runs_it():
    from studio import command_palette
    prefs.set_corners_view("lap")
    win = _window()
    try:
        plays = _record_plays(win.view)
        rows = [e for e in command_palette.entries(win) if e.title.startswith("Quickest ")]
        assert [e.title for e in rows] == [
            "Quickest C1 — lap 7", "Quickest C2 — lap 7", "Quickest C3 — lap 13",
            "Quickest C4 — lap 8", "Quickest C5 — lap 10", "Quickest C6 — lap 13",
            "Quickest C7 — lap 2"]
        rows[2].run()
        _settle()
        assert plays[-1] == win.session.corners.pass_clip(12, 3)
        # run again: still the lap the command NAMES (a row click would cycle to lap 7)
        rows[2].run()
        _settle()
        assert plays[-1] == win.session.corners.pass_clip(12, 3), plays
        assert win.view.corners_page.quickest.playing() == (3, 12)
        assert win.view.tab_bar.currentIndex() == 1
        assert win.view.corners_page.view() == "quickest"
        assert prefs.corners_view() == "lap", "a command shows the view, it does not choose it"
    finally:
        _close(win)

# ------------------------------------------------------------------ the clip end


class _Player:
    """Enough of a QMediaPlayer to watch the pane pause."""

    def __init__(self):
        self.state = QMediaPlayer.PlaybackState.StoppedState

    def play(self):
        self.state = QMediaPlayer.PlaybackState.PlayingState

    def pause(self):
        self.state = QMediaPlayer.PlaybackState.PausedState

    def playbackState(self):
        return self.state

    def setPosition(self, _ms):
        pass


def _pane():
    from studio.player_pane import PlayerPane
    pane = PlayerPane(None)
    pane.player = _Player()
    return pane


def test_the_clip_end_pauses_once_and_lets_playback_go_on():
    pane = _pane()
    pane.seek(10.0)
    pane.play()
    pane.set_clip_end(15.0)
    pane._on_position(14_000)
    assert pane.is_playing()
    pane._on_position(15_000)
    assert not pane.is_playing() and pane.clip_end() is None
    pane.play()                     # ▶ after the clip carries on from there
    pane._on_position(16_000)
    assert pane.is_playing()


def test_any_seek_play_or_pause_drops_the_clip_end():
    """The driver's own transport: a scrub, the slider, ←/→, a lap pick (all seek), Space / ▶."""
    for act in ("seek", "pause", "play", "seek_dragged"):
        pane = _pane()
        pane.play()
        pane.set_clip_end(15.0)
        if act == "seek":
            pane.seek(20.0)
        elif act == "seek_dragged":
            pane.seek_dragged(12.0)
        elif act == "pause":
            pane.pause()
        else:
            pane.play()
        pane.player.play()   # playing again by the backend's own hand, not through pane.play
        pane._on_position(15_500)
        assert pane.clip_end() is None and pane.is_playing(), act

# ------------------------------------------------------------------ the pass zoom
# A played pass zooms the charts onto its corner (the frame `N` and a Coaching Compare use:
# `corner_plot_window` with its own width either side) and the map onto the clip's stretch of the
# lap; the zoom lasts while that pass is the subject (DECISIONS §18 listed "the chart shows the
# whole lap" as open; discovery: the demo's C5 is 5.5 % of the chart's width).


def _chart_x(view):
    lo, hi = view.plots.p_speed.getViewBox().viewRange()[0]
    return lo, hi


def _map_rect(view):
    (x0, x1), (y0, y1) = view.map.plot.getViewBox().viewRange()
    return x0, x1, y0, y1


def _whole_lap(view):
    lo, hi = _chart_x(view)
    fit = view.plots._fit_x_range
    return abs(lo - fit[0]) < 1e-6 and abs(hi - fit[1]) < 1e-6


def _corner_framed(view, cid):
    x0, x1 = view.session.corner_plot_window(cid, view.plots.axis_mode())
    lo, hi = _chart_x(view)
    pad = x1 - x0
    return abs(lo - (x0 - pad)) < 1e-6 and abs(hi - (x1 + pad)) < 1e-6


def _whole_track(view, fitted):
    x0, x1, y0, y1 = _map_rect(view)
    f0, f1, g0, g1 = fitted
    return view.map._view_fitted and abs((x1 - x0) - (f1 - f0)) < 1e-6 and abs(y0 - g0) < 1e-6


def _play(view, row):
    view.corners_page.quickest.activate(row)
    _settle()
    cid, lap = view.corners_page.quickest.playing()
    return cid, lap, view.session.corners.pass_clip(lap, cid)


def _inside(view, clip, frac=0.5):
    """The tick at a point inside the clip, as a playing pane would report it."""
    t = clip[0] + frac * (clip[1] - clip[0])
    view._playback.latest_t = t
    view.tick()
    return t


def test_a_played_pass_zooms_the_charts_and_the_map_onto_its_corner():
    prefs.set_corners_view("quickest")
    win = _window()
    try:
        view = win.view
        _record_plays(view)
        s = win.session
        view.select_lap_tab(1)
        _settle()
        fitted = _map_rect(view)
        assert _whole_lap(view)
        cid, lap, clip = _play(view, 4)                    # C5, lap 10
        assert (cid, lap) == (5, 9)
        assert _corner_framed(view, 5), (_chart_x(view), s.corner_plot_window(5, "distance"))
        # the corner fills a third of the chart (it was 5.5 % of the whole lap)
        lo, hi = _chart_x(view)
        w0, w1 = s.corner_plot_window(5, "distance")
        assert abs((w1 - w0) / (hi - lo) - 1 / 3) < 1e-6
        # the map frames the clip's stretch of lap 10: every point of it inside, the view smaller
        x0, x1, y0, y1 = _map_rect(view)
        f0, f1, g0, g1 = fitted
        assert (x1 - x0) < 0.75 * (f1 - f0) and (y1 - y0) < 0.75 * (g1 - g0)
        import numpy as np
        tt = np.asarray(s.tt)
        sel = (tt >= clip[0]) & (tt <= clip[1])
        xs, ys = np.asarray(s.tx)[sel], np.asarray(s.ty)[sel]
        assert xs.min() > x0 and xs.max() < x1 and ys.min() > y0 and ys.max() < y1
        # ...clear of the map key (left) and the Fit button (right): the free columns
        from PySide6.QtCore import QPointF
        m = view.map
        vbm = m.plot.getViewBox()

        def px(x, y):
            return m.widget.mapFromScene(vbm.mapViewToScene(QPointF(float(x), float(y)))).x()
        left, right = px(xs.min(), ys[xs.argmin()]), px(xs.max(), ys[xs.argmax()])
        assert m._map_key.isVisibleTo(m.widget) and m.fit_btn.isVisibleTo(m.widget)
        assert left > m._map_key.geometry().right(), (left, m._map_key.geometry())
        assert right < m.fit_btn.geometry().left(), (right, m.fit_btn.geometry())
        # the way back where his eyes are: the status line names it
        assert win.statusBar().currentMessage().endswith(
            "next · Esc: whole lap · ⌘K: export this pass"), win.statusBar().currentMessage()
        # ...the marker, at the pass's middle, and the corner's ring are on the canvas
        _inside(view, clip)
        _settle()
        mx, my = view.map.marker.pos().x(), view.map.marker.pos().y()
        assert x0 < mx < x1 and y0 < my < y1
        assert view.map.pinned_corner() == "C5"
        # the visible ways back: the map's Fit, and the chart's readout names Esc
        assert view.map.fit_btn.isVisibleTo(view.map)
        assert view.plots.window_label.text().endswith("Esc: whole lap"), \
            view.plots.window_label.text()
        # again on the row → the next level lap's... C5 has none: C3's next level lap re-frames
        cid, lap, clip = _play(view, 2)
        assert (cid, lap) == (3, 12) and _corner_framed(view, 3)
        cid, lap, clip2 = _play(view, 2)
        assert (cid, lap) == (3, 6) and _corner_framed(view, 3) and clip2 != clip
        # Esc: the whole lap and the whole track, the map's own fit (not the C5 box it came from)
        QTest.keyClick(win, Qt.Key_Escape)
        _settle()
        assert _whole_lap(view) and _whole_track(view, fitted)
        assert not view.map.fit_btn.isVisibleTo(view.map)
        assert not view.plots.window_label.text().endswith("Esc: whole lap")
    finally:
        _close(win)
        prefs.set_corners_view("lap")


def test_the_zoom_stays_through_the_clip_and_its_pause_and_ends_outside_it():
    prefs.set_corners_view("quickest")
    win = _window()
    try:
        view = win.view
        _record_plays(view)
        view.select_lap_tab(1)
        _settle()
        fitted = _map_rect(view)
        cid, lap, clip = _play(view, 0)
        assert (cid, lap) == (1, 6)
        # the tick still reporting where the video was before the clip's seek landed: ignored
        view._playback.latest_t = clip[0] - 30.0
        view.tick()
        assert _corner_framed(view, 1) and view.pass_zoomed()
        for frac in (0.0, 0.3, 0.6, 1.0):
            _inside(view, clip, frac)
            assert _corner_framed(view, 1), frac
        # a lead-in that starts in the lap before crosses the line, and the charts re-draw for
        # the new lap (`_follow_current_lap`): the frame holds through the refresh
        view.plots.set_laps([lap - 1, 12])
        assert _corner_framed(view, 1)
        view.plots.set_laps([lap, 12])
        # a backend that reports the frame just past the end BEFORE the pause lands: still that pass
        view._playback.latest_t = clip[1] + 0.1
        view.tick()
        assert _corner_framed(view, 1) and view.pass_zoomed()
        # the clip pauses itself, and the pause lands late (4K on a loaded Mac): the zoom STAYS
        view.video.clipEnded.emit()
        _settle()
        view._playback.latest_t = clip[1] + 0.5
        view.tick()
        assert _corner_framed(view, 1) and not view.map._view_fitted and view.pass_zoomed()
        for _ in range(3):                    # ...parked there, tick after tick
            view._playback.applied_t = None
            view.tick()
        assert view.pass_zoomed()
        # play on past the clip → whole lap, whole track
        view._playback.latest_t = clip[1] + 1.0
        view.tick()
        assert _whole_lap(view) and _whole_track(view, fitted)
        # a pause that lands only 0.1 s late keeps it too
        _cid, _lap, clip = _play(view, 0)
        _inside(view, clip)
        view.video.clipEnded.emit()
        view._playback.latest_t = clip[1] + 0.1
        view.tick()
        assert view.pass_zoomed() and _corner_framed(view, 1)
        view.end_pass_zoom()
        # the clip ending because he seeked AWAY (the pane drops the end on a seek) still ends it
        _cid, _lap, clip = _play(view, 0)
        _inside(view, clip)
        view.video.clipEnded.emit()
        view._playback.latest_t = clip[1] + 30.0
        view.tick()
        assert not view.pass_zoomed() and _whole_lap(view)
        # a scrub/seek back before the clip also ends it
        _cid, _lap, clip = _play(view, 0)        # again on C1: its next level lap
        _inside(view, clip)
        view._playback.latest_t = clip[0] - 3.0
        view.tick()
        assert _whole_lap(view) and _whole_track(view, fitted)
    finally:
        _close(win)
        prefs.set_corners_view("lap")


def test_every_restore_path_puts_the_whole_lap_and_track_back():
    prefs.set_corners_view("quickest")
    win = _window()
    try:
        view = win.view
        _record_plays(view)
        view.select_lap_tab(1)
        _settle()
        fitted = _map_rect(view)

        def zoomed():
            _cid, _lap, clip = _play(view, 4)
            _inside(view, clip)
            assert _corner_framed(view, 5) and not view.map._view_fitted
            return clip

        restores = {
            "a lap pick": lambda: view.table.laps_selected.emit([3]),
            "a MOMENTS Jump": lambda: view._on_stats_moment_jump(3, 2),
            "compare": lambda: view.video.compare_btn.click(),
            "a Lap race": lambda: view.start_lap_race(),
            "a re-segment": lambda: view.rebuild_derived_views(),
            "the axis flip": lambda: view.plots.x_mode_combo.setCurrentIndex(1),
        }
        for name, act in restores.items():
            zoomed()
            act()
            _settle()
            if view.is_racing():
                view.end_lap_race()
            if view._comparing():
                view.video.compare_btn.click()
            if view.plots.axis_mode() == "time":
                assert _whole_lap(view), name
                view.plots.x_mode_combo.setCurrentIndex(0)
                _settle()
            assert _whole_lap(view) and _whole_track(view, fitted), name
            assert not view.pass_zoomed(), name

        # TAKING a view over by hand: that view stays where he put it, the other goes back
        zoomed()
        vb = view.plots.p_speed.getViewBox()
        vb.setXRange(580.0, 620.0, padding=0)
        vb.sigRangeChangedManually.emit([True, False])     # what a wheel zoom / drag emits
        _settle()
        lo, hi = _chart_x(view)
        assert abs(lo - 580.0) < 1e-6 and abs(hi - 620.0) < 1e-6, "his zoom stays"
        assert _whole_track(view, fitted) and not view.pass_zoomed()
        view.plots._reset_x_range()
        zoomed()
        view.map.plot.getViewBox().sigRangeChangedManually.emit([True, True])
        _settle()
        assert _whole_lap(view) and not view.pass_zoomed() and not view.map._view_fitted
        view.map.fit_btn.click()
        _settle()
        zoomed()
        view.map.fit_btn.click()                           # the map's Fit
        _settle()
        assert _whole_lap(view) and _whole_track(view, fitted) and not view.pass_zoomed()
        zoomed()
        view.plots.jump_to_next_loss()                     # N: the tour's own zoom
        _settle()
        assert not view.pass_zoomed() and _whole_track(view, fitted)
    finally:
        _close(win)
        prefs.set_corners_view("lap")


def test_cmd_k_plays_a_pass_zoomed_and_compare_at_a_corner_does_not_hold_or_zoom_the_map():
    from studio import command_palette
    prefs.set_corners_view("lap")
    win = _window()
    try:
        view = win.view
        _record_plays(view)
        fitted = _map_rect(view)
        rows = [e for e in command_palette.entries(win) if e.title.startswith("Quickest ")]
        rows[5].run()                                      # "Quickest C6 — lap 13"
        _settle()
        assert _corner_framed(view, 6) and view.pass_zoomed() and not view.map._view_fitted
        # a Coaching Compare over the zoom: it ends the pass zoom, frames ITS corner as before
        # (not held: a lap pick or N moves it as ever) and leaves the map on the whole track
        tp = win.session.typical_passes()[1]
        assert view.compare_at_corner(tp, "+0.36 s")
        _settle()
        assert view._comparing() and not view.pass_zoomed() and not view.plots.frame_held()
        assert _corner_framed(view, 1) and _whole_track(view, fitted)
        # ...and a Lap race over a zoom draws on the whole track (Follow off, the race's own view)
        view.video.compare_btn.click()
        _settle()
        rows[5].run()
        _settle()
        assert view.pass_zoomed() and view.start_lap_race()
        _settle()
        assert not view.map.pass_zoomed() and not view.plots.frame_held()
        view.end_lap_race()
        _settle()
        assert _whole_track(view, fitted) and _whole_lap(view)
    finally:
        _close(win)


def test_the_tick_inside_a_zoomed_pass_moves_neither_view():
    """Perf invariant 4 (the tick is cheap lookups): while the playhead runs through the clip, no
    tick re-frames the charts or re-ranges the map — the zoom is set once, on the play."""
    prefs.set_corners_view("quickest")
    win = _window()
    try:
        view = win.view
        _record_plays(view)
        _cid, _lap, clip = _play(view, 4)
        calls = []
        orig_frame, orig_range = view.plots.frame_span, view.map.plot.getViewBox().setRange
        view.plots.frame_span = lambda *a: (calls.append("frame"), orig_frame(*a))
        view.map.plot.getViewBox().setRange = lambda *a, **k: (calls.append("map"),
                                                               orig_range(*a, **k))
        for i in range(60):
            _inside(view, clip, i / 60)
        assert calls == [] and view.pass_zoomed(), calls
    finally:
        _close(win)
        prefs.set_corners_view("lap")


# ------------------------------------------------------------------ every corner time plays its pass
# (cool/play-every-pass) A Corners lap row, a Stats ▸ CORNERS BY LAP cell and the Laps table's
# "▼ C5" cue PLAY that lap's pass through the corner, exactly as a Quickest row plays its own —
# the lead-in, the pause after the exit, the zoom, one status builder — and ⌥← / ⌥→ walk the
# corners one pass per press. One "pass being studied" behind all of them: the zoom, ⌘K's export
# row and the walk follow a pass started anywhere.


def _cell(win, lap, cid):
    m = win.session.corner_matrix()
    return m.cells[m.lap_ids.index(lap)][m.cids.index(cid)]


def _export_rows(win):
    return [t for t, _c in win.quickest_pass_commands() if t.startswith("Export the")]


def _patched_matrix(win, *, unresolved=None, drop_lap=None):
    """The session's grid with one cell unmatched on track, or one lap not a row (⊘ / ⚠)."""
    import dataclasses
    real = win.session.corner_matrix

    def patched():
        m = real()
        resolved = [list(row) for row in m.resolved]
        if unresolved is not None:
            lap, cid = unresolved
            resolved[m.lap_ids.index(lap)][m.cids.index(cid)] = False
        m = dataclasses.replace(m, resolved=resolved)
        if drop_lap is not None:
            k = m.lap_ids.index(drop_lap)
            m = dataclasses.replace(
                m, lap_ids=[i for i in m.lap_ids if i != drop_lap],
                cells=[row for i, row in enumerate(m.cells) if i != k],
                resolved=[row for i, row in enumerate(m.resolved) if i != k])
        return m
    win.session.corner_matrix = patched
    return real


def test_a_corners_lap_row_plays_that_laps_own_pass():
    prefs.set_corners_view("lap")
    win = _window()
    try:
        view, s = win.view, win.session
        plays = _record_plays(view)
        view.table.laps_selected.emit([5])           # the driver picks lap 6 (the slow one)
        view.select_lap_tab(1)
        _settle()
        assert view.corners_page.view() == "lap"
        row = [view.corner_table.cid_at(r) for r in range(7)].index(5)
        view.corner_table.table.cellClicked.emit(row, 1)
        _settle()
        assert plays[-1] == s.corners.pass_clip(5, 5), plays
        assert view.map.pinned_corner() == "C5", "the ring the row click always made stays"
        assert _corner_framed(view, 5) and view.pass_zoomed()
        msg = win.statusBar().currentMessage()
        assert msg == (f"Playing lap 6 through C5 ({_cell(win, 5, 5):.2f}) · Esc: whole lap · "
                       "⌘K: export this pass"), msg
        assert "quickest" not in msg.lower()
        # the lap's own time, as the Corners row and the grid print it (6.45, the spin)
        assert f"({_cell(win, 5, 5):.2f})" == "(6.45)"
        assert view.pass_subject() == (5, 5, "C5")
        assert _export_rows(win) == ["Export the C5 pass — lap 6…"]
        assert view.corners_page.quickest.playing() is None, "no Quickest row names this pass"
    finally:
        _close(win)


def test_a_corners_by_lap_cell_plays_its_pass_and_a_cell_it_cannot_play_says_why():
    prefs.set_corners_view("lap")
    win = _window()
    try:
        view, s = win.view, win.session
        plays = _record_plays(view)
        view.show_stats_maximized() if hasattr(view, "show_stats_maximized") else None
        _settle()
        stats = view.stats_view
        grid = stats.corner_grid_table     # (the hand over playable cells: its own test below)
        m = s.corner_matrix()
        lead = len(stats_panel_lead())
        r, c = m.lap_ids.index(8), m.cids.index(3)          # lap 9, C3
        assert "Click to play this lap's pass" in grid.item(r, c + lead).toolTip()
        grid.cellClicked.emit(r, c + lead)
        _settle()
        assert plays[-1] == s.corners.pass_clip(8, 3)
        assert getattr(view, "_maximized_panel", None) is None, "the grid came back to show it"
        assert win.statusBar().currentMessage().startswith(
            f"Playing lap 9 through C3 ({_cell(win, 8, 3):.2f})")
        assert view.pass_zoomed() and view.pass_subject() == (8, 3, "C3")
        assert _export_rows(win) == ["Export the C3 pass — lap 9…"]
        # the lead columns (the lap, its time) play nothing
        n = len(plays)
        grid.cellClicked.emit(r, 0)
        assert len(plays) == n
        # a cell matched on track at one edge only: not played, and the status line says why
        _patched_matrix(win, unresolved=(8, 4))
        grid.cellClicked.emit(r, m.cids.index(4) + lead)
        assert len(plays) == n
        assert "not matched on track at both edges" in win.statusBar().currentMessage()
        # a lap that is no row of the grid (⊘ excluded / ⚠ dropout): not played either
        _patched_matrix(win, drop_lap=2)
        assert not view.play_lap_pass(2, 1) and len(plays) == n
        assert "not counted in the corner times" in win.statusBar().currentMessage()
        assert "(not a row of the grid)" in win.statusBar().currentMessage()
        # ...and a ⚠ lap is refused under ITS own reason (data_quality.lap_warning_kinds), read
        # off the ⚠ set alone (patching the session's notes would re-cut the grid under the test)
        gap = "Lap 3 was timed across a missing chapter (…)"
        s.lap_warnings, s.chapter_gap_notes = (lambda: {2: gap}), (lambda: {2: gap})
        try:
            assert view._uncounted_why(2, "x") == "⚠ timed across a missing chapter"
        finally:
            del s.lap_warnings, s.chapter_gap_notes
    finally:
        _close(win)


def stats_panel_lead():
    from studio.stats_panel import CORNER_GRID_LEAD_COLUMNS
    return CORNER_GRID_LEAD_COLUMNS


def test_the_slow_lap_cue_plays_its_corner_and_a_plain_row_click_goes_to_the_lap_start():
    win = _window()
    try:
        view, s = win.view, win.session
        plays = _record_plays(view)
        seeks = []
        view.video.seek = lambda t: seeks.append(t)
        view.select_lap_tab(0)
        _settle()
        t = view.table.table
        row = next(r for r in range(t.rowCount()) if view.table._lap_id(r) == 5)
        assert "▼ C5" in t.item(row, 0).text()
        # a plain click on another column: the lap's start, nothing played
        t.selectRow(row)
        view.table.laps_selected.emit([5])
        t.cellClicked.emit(row, 1)
        _settle()
        assert plays == [] and seeks and abs(seeks[-1] - s.lap_window(5)[0]) < 0.1
        # the cue: lap 6's C5, from its lead-in (27.6 s after the lap's start on the demo)
        t.cellClicked.emit(row, 0)
        _settle()
        assert plays == [s.corners.pass_clip(5, 5)], plays
        assert s.corners.corner_entry_media_time(5, 5) - s.lap_window(5)[0] > 20
        assert view.map.pinned_corner() == "C5"
        assert win.statusBar().currentMessage().startswith("Playing lap 6 through C5 (6.45)")
        assert view.pass_zoomed() and _export_rows(win) == ["Export the C5 pass — lap 6…"]
    finally:
        _close(win)


def test_the_corner_walk_plays_one_pass_per_press():
    prefs.set_corners_view("quickest")
    win = _window()
    try:
        view, s = win.view, win.session
        plays = _record_plays(view)
        # from a per-lap pass: the same lap, the next / previous corner
        assert view.play_lap_pass(3, 3)
        win._next_corner_action.trigger()
        assert plays[-1] == s.corners.pass_clip(3, 4) and view.pass_subject() == (3, 4, "C4")
        win._prev_corner_action.trigger()
        win._prev_corner_action.trigger()
        assert plays[-1] == s.corners.pass_clip(3, 2) and len(plays) == 4
        assert win.statusBar().currentMessage().startswith("Playing lap 4 through C2 (")
        # at the lap's last corner it stops and says so — no reel, no wrap
        assert view.play_lap_pass(3, 7)
        n = len(plays)
        assert not view.step_corner_pass(+1) and len(plays) == n
        assert "the last one with a pass on lap 4" in win.statusBar().currentMessage()
        # from a Quickest row: the next corner's QUICKEST pass (C4 → lap 8), the row's own status
        view.select_lap_tab(1)
        _settle()
        q = view.corners_page.quickest
        q.activate(q.row_of(3))
        win._next_corner_action.trigger()
        assert plays[-1] == s.corners.pass_clip(7, 4) and q.playing() == (4, 7)
        assert win.statusBar().currentMessage().startswith("Playing lap 8 (3.02) through C4")
        # with nothing being studied: the corner after the playhead, on its lap
        view._forget_quickest_cycle()
        assert view.pass_subject() is None
        c2_exit = s.corners.corner_edge_media_time(10, 2, "exit")
        view._playback.applied_t = c2_exit + 0.5
        win._next_corner_action.trigger()
        assert plays[-1] == s.corners.pass_clip(10, 3), plays[-1]
        # the keys are the menu actions ⌘K harvests, and the card names them
        assert win._next_corner_action.shortcut().toString() == "Alt+Right"
        assert win._prev_corner_action.shortcut().toString() == "Alt+Left"
    finally:
        _close(win)
        prefs.set_corners_view("lap")


def test_right_click_offers_play_and_export_for_the_pass_a_row_or_cell_names():
    prefs.set_corners_view("quickest")
    win = _window()
    try:
        view, s = win.view, win.session
        plays = _record_plays(view)
        _SHARED.taint()     # rewires the window's export: a connection count cannot see a swap
        assert view.passExportRequested.disconnect(win.exports.export_pass_video), \
            "the window wires the menu's export to the ⌘K row's own export path"
        exported = []
        view.passExportRequested.connect(lambda *a: exported.append(a))
        view.select_lap_tab(1)
        _settle()
        q = view.corners_page.quickest
        pos = q.table.visualRect(q.table.model().index(4, 1)).center()   # C5's row
        menu = view.pass_menu(view._quickest_menu_pass(q.table, pos))
        names = [a.text() for a in menu.actions()]
        assert names == ["Play this pass", "Export this pass…", "Compare with my typical pass"], \
            names
        menu.actions()[0].trigger()
        assert plays[-1] == s.corners.pass_clip(9, 5) and q.playing() == (5, 9)
        menu.actions()[1].trigger()
        assert exported == [(9, 5, "C5")]
        # the CORNERS BY LAP cell's menu, and a cell it cannot play greys both out with the reason
        grid = view.stats_view.corner_grid_table
        lead = len(stats_panel_lead())
        m = s.corner_matrix()
        pos = grid.visualRect(grid.model().index(m.lap_ids.index(4), m.cids.index(2) + lead)).center()
        menu = view.pass_menu(view._grid_menu_pass(grid, pos))
        menu.actions()[1].trigger()
        assert exported[-1] == (4, 2, "C2")
        _patched_matrix(win, unresolved=(4, 2))
        menu = view.pass_menu(view._grid_menu_pass(grid, pos))
        assert not any(a.isEnabled() for a in menu.actions())
        assert "not matched on track" in menu.actions()[0].toolTip()
        # a Corners lap row's menu names its lap's pass
        view.corners_page.set_view("lap", remember=False)
        view.table.laps_selected.emit([6])
        _settle()
        ct = view.corner_table.table
        menu = view.pass_menu(view._corner_row_menu_pass(ct, ct.visualRect(
            ct.model().index(0, 0)).center()))
        menu.actions()[0].trigger()
        assert plays[-1] == s.corners.pass_clip(6, 1)
        # nothing under the pointer: no menu
        assert view.pass_menu(view._grid_menu_pass(grid, grid.viewport().rect().bottomRight()
                                                   + grid.viewport().rect().bottomRight())) is None
    finally:
        _close(win)
        prefs.set_corners_view("lap")


# ------------------------------------------------------------------ review round 1 (#624)


def _click(table, row, col, button=Qt.LeftButton, mods=Qt.NoModifier):
    """A REAL click on a table cell: the viewport's mouse events, as the driver's would arrive."""
    pos = table.visualRect(table.model().index(row, col)).center()
    QTest.mouseClick(table.viewport(), button, mods, pos)
    _settle(0.05)


def test_a_held_corner_walk_key_plays_one_pass_not_the_lap():
    """§31: one press, one pass. A held ⌥→ is one press and a train of auto-repeats; before this
    round the six repeats walked C2 → C7 in a third of a second."""
    from PySide6.QtCore import QEvent
    from PySide6.QtGui import QKeyEvent
    win = _window()
    try:
        view = win.view
        plays = _record_plays(view)
        assert not win._next_corner_action.autoRepeat() and not win._prev_corner_action.autoRepeat()
        assert view.play_lap_pass(3, 1)
        view.select_lap_tab(0)
        view.table.table.setFocus()
        _settle()
        w = QApplication.focusWidget()
        n = len(plays)
        QTest.keyPress(w, Qt.Key_Right, Qt.AltModifier)
        _settle(0.03)
        for _ in range(6):
            QApplication.sendEvent(w, QKeyEvent(QEvent.KeyPress, Qt.Key_Right, Qt.AltModifier,
                                                "", True))
            _settle(0.03)
        QTest.keyRelease(w, Qt.Key_Right, Qt.AltModifier)
        assert len(plays) == n + 1 and view.pass_subject() == (3, 2, "C2"), (len(plays) - n,
                                                                            view.pass_subject())
    finally:
        _close(win)


def test_the_corner_walk_keys_leave_a_text_field_its_word_moves():
    """⌥← / ⌥→ in a focused text field (the Marks note, the palette's search) move a word, as on
    every Mac text field — they do not walk the corners from under the caret."""
    from PySide6.QtWidgets import QLineEdit
    win = _window()
    try:
        view = win.view
        plays = _record_plays(view)
        assert view.play_lap_pass(3, 3)
        edit = QLineEdit(view)
        edit.setText("hello world")
        edit.show()
        edit.setFocus()
        _settle()
        edit.setCursorPosition(11)
        QTest.keyClick(edit, Qt.Key_Left, Qt.AltModifier)
        _settle()
        assert edit.cursorPosition() == 6 and len(plays) == 1, (edit.cursorPosition(), plays)
        QTest.keyClick(edit, Qt.Key_Right, Qt.AltModifier)
        _settle()
        assert edit.cursorPosition() == 11 and len(plays) == 1
        edit.hide()
        edit.deleteLater()
    finally:
        _close(win)


def test_a_command_or_shift_click_is_a_selection_never_a_play():
    """⌘-click and ⇧-click are SELECTION gestures on every surface that plays a pass: they must
    not throw away the driver's multi-lap selection to play something. On the cue the ⌘-click
    still adds the lap and rings its corner, as before this PR."""
    prefs.set_corners_view("quickest")
    win = _window()
    try:
        view, s = win.view, win.session
        plays = _record_plays(view)
        view.select_lap_tab(0)
        _settle()
        t = view.table.table
        row_of = {view.table._lap_id(r): r for r in range(t.rowCount())}
        _click(t, row_of[2], 1)                              # lap 3 picked plainly
        _click(t, row_of[5], 0, mods=Qt.ControlModifier)     # ⌘-click lap 6's "▼ C5" cue
        assert plays == [] and sorted(view.table.selected_lap_ids()) == [2, 5], (
            plays, view.table.selected_lap_ids())
        assert view.map.pinned_corner() == "C5", "the cue's ring, as before"
        _click(t, row_of[5], 0, mods=Qt.ShiftModifier)
        assert plays == []
        # ...and the cue's plain click still plays
        _click(t, row_of[5], 0)
        assert plays == [s.corners.pass_clip(5, 5)]
        n = len(plays)
        # a Quickest row, a Corners lap row, a CORNERS BY LAP cell
        view.select_lap_tab(1)
        _settle()
        q = view.corners_page.quickest
        for mods in (Qt.ControlModifier, Qt.ShiftModifier):
            _click(q.table, 2, 1, mods=mods)
        view.corners_page.set_view("lap", remember=False)
        _settle()
        for mods in (Qt.ControlModifier, Qt.ShiftModifier):
            _click(view.corner_table.table, 0, 1, mods=mods)
        view.select_lap_tab(2)
        _settle()
        grid = view.stats_view.corner_grid_table
        lead = len(stats_panel_lead())
        for mods in (Qt.ControlModifier, Qt.ShiftModifier):
            _click(grid, 3, lead + 1, mods=mods)
        assert len(plays) == n, plays[n:]
        _click(grid, 3, lead + 1)                            # the plain click plays
        assert len(plays) == n + 1
    finally:
        _close(win)
        prefs.set_corners_view("lap")


def test_a_right_click_shows_the_menu_and_plays_nothing():
    """A REAL right-click (the press and the context-menu event) on a Quickest row, a Corners row
    and a grid cell opens the menu and plays nothing by itself."""
    from PySide6.QtGui import QContextMenuEvent
    prefs.set_corners_view("quickest")
    win = _window()
    shown = []
    try:
        view = win.view
        view._run_menu = lambda menu, _at: shown.append([a.text() for a in menu.actions()])
        plays = _record_plays(view)
        view.table.laps_selected.emit([4])
        view.select_lap_tab(1)
        _settle()

        def right_click(table, row, col):
            pos = table.visualRect(table.model().index(row, col)).center()
            QTest.mouseClick(table.viewport(), Qt.RightButton, Qt.NoModifier, pos)
            QApplication.sendEvent(table.viewport(), QContextMenuEvent(
                QContextMenuEvent.Mouse, pos, table.viewport().mapToGlobal(pos)))
            _settle(0.05)
        right_click(view.corners_page.quickest.table, 2, 1)
        view.corners_page.set_view("lap", remember=False)
        _settle()
        right_click(view.corner_table.table, 1, 1)
        view.select_lap_tab(2)
        _settle()
        right_click(view.stats_view.corner_grid_table, 3, len(stats_panel_lead()) + 2)
        assert plays == [], plays
        assert shown == [["Play this pass", "Export this pass…",
                          "Compare with my typical pass"]] * 3, shown
    finally:
        _close(win)
        prefs.set_corners_view("lap")


def test_a_cycled_quickest_rows_menu_exports_the_lap_it_names():
    """The row reads "playing lap 7 (2.35) · 2 of 6": its menu's pass is lap 7's, the same one
    ⌘K's export row names — not the quickest lap 13 beside it."""
    prefs.set_corners_view("quickest")
    win = _window()
    try:
        view = win.view
        plays = _record_plays(view)
        _SHARED.taint()     # rewires the window's export: a connection count cannot see a swap
        view.passExportRequested.disconnect(win.exports.export_pass_video)
        exported = []
        view.passExportRequested.connect(lambda *a: exported.append(a))
        view.select_lap_tab(1)
        _settle()
        q = view.corners_page.quickest
        q.activate(2)
        q.activate(2)                                        # → lap 7, 2 of 6
        assert q.table.item(2, 3).text().endswith("lap 7 (2.35) · 2 of 6")
        pos = q.table.visualRect(q.table.model().index(2, 1)).center()
        menu = view.pass_menu(view._quickest_menu_pass(q.table, pos))
        menu.actions()[1].trigger()
        assert exported == [(6, 3, "C3")], exported
        assert _export_rows(win) == ["Export the C3 pass — lap 7…"]
        menu.actions()[0].trigger()                          # "Play this pass": lap 7 again
        assert plays[-1] == win.session.corners.pass_clip(6, 3) and q.playing() == (3, 6)
    finally:
        _close(win)
        prefs.set_corners_view("lap")


def test_the_pass_being_studied_lives_until_it_is_left_not_until_its_clip_ends():
    """THE RULE (`CentralView.pass_subject`): from play until the pass is LEFT. The auto-pause at
    the clip's end keeps it (export, walk on); Esc, Compare, a Lap race, a lap pick and ▶ playing
    on leave it, and then ⌘K offers no export and the walk steps from the playhead."""
    win = _window()
    try:
        view, s = win.view, win.session
        plays = _record_plays(view)

        def studied():
            assert view.play_lap_pass(3, 3)
            _settle()
            assert view.pass_subject() == (3, 3, "C3")

        # the clip ends by itself (the auto-pause 1 s after the exit): still the subject
        studied()
        view.video.pane.pause()
        view.video.clipEnded.emit()
        _settle()
        assert view.pass_subject() == (3, 3, "C3")
        assert _export_rows(win) == ["Export the C3 pass — lap 4…"]
        win._next_corner_action.trigger()
        assert plays[-1] == s.corners.pass_clip(3, 4), "the walk goes on from the pass he watched"

        leaves = {
            "Esc": lambda: QTest.keyClick(win, Qt.Key_Escape),
            "Compare": lambda: view.video.compare_btn.click(),
            "a Lap race": lambda: view.start_lap_race(),
            "a lap pick": lambda: view.table.laps_selected.emit([9]),
            "▶ playing on": lambda: view.video.pane.play(),
        }
        for name, leave in leaves.items():
            studied()
            leave()
            _settle()
            assert view.pass_subject() is None, name
            assert _export_rows(win) == [], (name, _export_rows(win))
            if view.is_racing():
                view.end_lap_race()
            if view._comparing():
                view.video.compare_btn.click()
            _settle()
        # after Esc the walk steps from the playhead, not back to lap 4
        studied()
        QTest.keyClick(win, Qt.Key_Escape)
        _settle()
        view._playback.applied_t = s.corners.corner_edge_media_time(10, 2, "exit") + 0.5
        win._next_corner_action.trigger()
        assert plays[-1] == s.corners.pass_clip(10, 3), plays[-1]
    finally:
        _close(win)


def test_the_hand_shows_only_over_cells_that_play():
    from PySide6.QtCore import QEvent, QPointF
    from PySide6.QtGui import QMouseEvent
    win = _window()
    try:
        view = win.view
        view.select_lap_tab(2)
        _settle()
        grid = view.stats_view.corner_grid_table
        lead = len(stats_panel_lead())

        def hover(row, col):
            pos = QPointF(grid.visualRect(grid.model().index(row, col)).center())
            QApplication.sendEvent(grid.viewport(), QMouseEvent(
                QEvent.MouseMove, pos, grid.viewport().mapToGlobal(pos), Qt.NoButton,
                Qt.NoButton, Qt.NoModifier))
            return grid.viewport().cursor().shape()
        assert hover(3, lead + 1) == Qt.PointingHandCursor
        assert hover(3, 0) == Qt.ArrowCursor and hover(3, 1) == Qt.ArrowCursor
        _patched_matrix(win, unresolved=(3, 2))
        view.stats_view._corner_matrix = win.session.corner_matrix()
        assert hover(3, lead + 1) == Qt.ArrowCursor, "an unmatched cell does not play"
    finally:
        _close(win)


# ---------------------------------------------- the 0.17.0 QA: small defects between the features


def test_leaving_a_pass_takes_its_status_line_down_at_once():
    """A played pass's line ("… · Esc: whole lap · ⌘K: export this pass") stayed up to 6 s after
    the pass, its zoom and ⌘K's export row were gone. Every way of leaving it takes the line down
    at once — the mechanism the corner compare's line uses (`CentralView._hold_status`) — and a
    newer message is never wiped by it."""
    prefs.set_corners_view("quickest")
    win = _window()
    try:
        view, bar = win.view, win.statusBar()
        _record_plays(view)

        def play():
            v = win.view
            v.select_lap_tab(1)
            _settle()
            q = v.corners_page.quickest
            q.activate(q.row_of(3))
            _settle()
            said = bar.currentMessage()
            assert v.pass_subject() is not None and said.endswith(
                "Esc: whole lap · ⌘K: export this pass"), said
            return said

        def esc():
            QTest.keyClick(win, Qt.Key_Escape)

        def race():
            win._race_action.trigger()

        def jump():
            win._jump_to_opportunity(5, 0.0)

        for name, leave in (("Esc", esc), ("a lap pick", lambda: view.table.laps_selected.emit([4])),
                            ("C", win.toggle_compare), ("a Lap race", race), ("a Jump", jump)):
            said = play()
            leave()
            _settle()
            assert view.pass_subject() is None, name
            assert bar.currentMessage() != said, (name, bar.currentMessage())
            if name == "a Jump":       # the Jump's own line is newer, and stays
                assert bar.currentMessage().startswith("jumped to C5"), bar.currentMessage()
            if view._comparing():
                win.toggle_compare()
            if view.is_racing():
                view.end_lap_race()
            _settle()
        # a re-segment that takes the studied corner away. A real line edit cannot remove a demo
        # corner (they come from the best lap's curvature), and a corner set shrunk under the
        # whole rebuild breaks the tables' row indexing, so this drives the step of the rebuild
        # (`rebuild_derived_views` → `_refresh_quickest`) that re-reads the corners, with C3 gone
        # and the Quickest page's own repaint stubbed: the player still holds the clip, but it is
        # no longer a pass through a corner, and its line goes
        said = play()
        corners, page = win.session.corners, view.corners_page
        real_list, real_refresh = corners.corner_list, page.refresh_quickest
        corners.corner_list = lambda: [c for c in real_list() if c.cid != 3]
        page.refresh_quickest = lambda: None
        try:
            assert view.video.pane.pass_clip() is not None
            view._refresh_quickest()
            _settle()
            assert view.pass_subject() is None
            assert bar.currentMessage() != said, bar.currentMessage()
        finally:
            corners.corner_list, page.refresh_quickest = real_list, real_refresh
        # a newer message is never taken down by the pass it outlived
        said = play()
        bar.showMessage("something else", 6000)
        esc()
        _settle()
        assert bar.currentMessage() == "something else"
        # a reload: the old view's line goes with it
        said = play()
        old = win.view
        win._load([_demo_path()])
        deadline = time.time() + 60
        while (win.view is None or win.view is old) and time.time() < deadline:
            _settle(0.02)
        assert win.view is not None and win.view is not old
        assert bar.currentMessage() != said, bar.currentMessage()
    finally:
        _close(win)
        prefs.set_corners_view("lap")


def test_a_quickest_walk_ends_on_the_corner_not_on_a_lap():
    """⌥→ from a Quickest row plays each corner's QUICKEST pass, on whichever lap it is: at the
    end it said "the last one with a pass on lap 2", a lap the walk had left long before."""
    prefs.set_corners_view("quickest")
    win = _window()
    try:
        view, bar = win.view, win.statusBar()
        _record_plays(view)
        view.select_lap_tab(1)
        _settle()
        q = view.corners_page.quickest
        q.activate(q.row_of(1))
        _settle()
        assert not view.step_corner_pass(-1)
        assert bar.currentMessage() == "No earlier corner to play: C1 is the first corner"
        for _ in range(6):
            assert view.step_corner_pass(+1)
        assert view.pass_subject()[1] == 7
        assert not view.step_corner_pass(+1)
        said = bar.currentMessage()
        assert said == "No later corner to play: C7 is the last corner", said
        assert "lap" not in said
        # a per-lap walk keeps its lap (test_the_corner_walk_plays_one_pass_per_press)
        assert view.play_lap_pass(3, 7) and not view.step_corner_pass(+1)
        assert bar.currentMessage() == ("No later corner to play: this is the last one with a "
                                        "pass on lap 4")
    finally:
        _close(win)
        prefs.set_corners_view("lap")


@_luck_free
def test_esc_leaves_either_corner_compare_and_keeps_its_meaning_in_a_whole_lap_one():
    """Esc left this-pass-vs-typical (its line says "C or Esc") but not a Coaching row's Compare,
    which C leaves. Now Esc leaves any compare AT A CORNER exactly as C does; in a whole-lap compare
    (C, the button) it still does nothing, as on main."""
    win = _window()
    try:
        view, s, bar = win.view, win.session, win.statusBar()
        _record_plays(view)
        tp = s.typical_passes()[1]
        # what C does to a Coaching Compare: one video again, both laps still on the charts
        assert view.compare_at_corner(tp, "+0.36 s")
        _settle()
        win.toggle_compare()
        _settle()
        by_c = (view._comparing(), view.table.selected_lap_ids(), view.plots.selected_lap_ids())
        # ...and Esc does the same, and takes its line down
        assert view.compare_at_corner(tp, "+0.36 s")
        _settle()
        said = bar.currentMessage()
        assert said.startswith("C1 · lap 4") and said.endswith(" · C or Esc: back to one video"), said
        # the Esc order holds: a maximised panel is restored first, the compare stays
        view._toggle_panel_maximized(view._map_panel)
        _settle()
        assert view._maximized_panel is view._map_panel
        QTest.keyClick(win, Qt.Key_Escape)
        _settle()
        assert view._maximized_panel is None and view._comparing()
        assert view.compare.pass_anchor() == "C1"
        QTest.keyClick(win, Qt.Key_Escape)
        _settle()
        assert not view._comparing() and view.compare.pass_anchor() is None
        assert (view._comparing(), view.table.selected_lap_ids(),
                view.plots.selected_lap_ids()) == by_c
        assert bar.currentMessage() == ""
        # this pass vs the typical one: Esc leaves it (back to lap 13), as its line says
        assert view.compare_pass_with_typical(12, 3)
        _settle()
        assert "C or Esc: back to lap 13" in bar.currentMessage()
        QTest.keyClick(win, Qt.Key_Escape)
        _settle()
        assert not view._comparing() and view.table.selected_lap_ids() == [12]
        # a whole-lap compare: Esc is not its way out (C is), unchanged
        view.table.laps_selected.emit([3])
        _settle()
        win.toggle_compare()
        _settle()
        assert view._comparing() and view.compare.pass_anchor() is None
        QTest.keyClick(win, Qt.Key_Escape)
        _settle()
        assert view._comparing()
        win.toggle_compare()
        _settle()
    finally:
        _close(win)


def test_each_strip_mark_says_what_is_true_of_it_on_a_tie():
    """The hover called every level pass "level with the quickest" — the named lap included, level
    with itself. Each mark now says what is true of IT."""
    from studio.lap_table import strip_mark_tip
    qp = _demo_session().quickest_passes()
    c2 = next(p for p in qp.passes if p.cid == 2)            # lap 7 named, 11 more level
    marks = {m.lap_id: m for m in stats.pass_strip(c2, qp.level_s).marks}
    named = strip_mark_tip(marks[c2.lap_id], c2, (), qp.level_s)
    assert named == (f"Lap 7: {marks[6].time_s:.2f} · the lap the Quickest column names; "
                     f"{len(c2.level_laps)} more are level"), named
    other = c2.level_laps[0]
    tip = strip_mark_tip(marks[other], c2, (), qp.level_s)
    assert tip == (f"Lap {other + 1}: {marks[other].time_s:.2f} · level with lap 7 (within "
                   f"{qp.level_s:.2f} s)"), tip
    assert "Quickest column" not in tip and "quickest" not in tip
    slower = next(m for m in marks.values() if not m.level and not m.behind)
    assert strip_mark_tip(slower, c2, (), qp.level_s).endswith("· slower than the band")
    c5 = next(p for p in qp.passes if p.cid == 5)            # clear of the step, not its luck
    m5 = next(m for m in stats.pass_strip(c5, qp.level_s).marks if m.lap_id == c5.lap_id)
    assert strip_mark_tip(m5, c5, (), qp.level_s).endswith("· the lap the Quickest column names")
    lone = stats.quickest_passes(_grid([[3.000], [3.200], [3.3], [3.4], [3.5]])).passes[0]
    m = next(m for m in stats.pass_strip(lone, PB_PRECISION_S).marks if m.lap_id == lone.lap_id)
    assert lone.alone and strip_mark_tip(m, lone).endswith("· the quickest")
    # one more level lap: singular
    one = stats.quickest_passes(_grid([[3.000], [3.040], [3.3], [3.4], [3.5]])).passes[0]
    m = next(m for m in stats.pass_strip(one, PB_PRECISION_S).marks if m.lap_id == one.lap_id)
    assert strip_mark_tip(m, one).endswith("; 1 more is level"), strip_mark_tip(m, one)


# ------------------------------------------------------------------ too few laps: say why

def _few_laps_path(laps: int) -> str:
    """A synthetic recording of the demo's circuit with `laps` timed laps (0 or 1): the real
    loader on real GPMF, as the discovery round's "one" / "zero" cases. The stock driver's
    cold-tyre slice needs three laps, so a 0-lap one drives at form 1.0 everywhere."""
    key = f"few{laps}"
    if key not in _DEMO:
        import numpy as np

        from studio.dev import make_demo as md
        from studio.dev import synth_gopro as sg
        _DEMO[key + "dir"] = tempfile.TemporaryDirectory(prefix=f"quickest_{key}_")
        orig = sg._driver

        def flat(rng, circuit, n):
            nearest, grip, brake = orig(rng, circuit, max(n, 3))
            return nearest, np.ones_like(grip[:n]), np.ones_like(brake[:n])
        sg._driver = flat if laps < 3 else orig
        try:
            rec = sg.generate(os.path.join(_DEMO[key + "dir"].name, "rec"), laps=laps,
                              chapters=1, origin=md.DEMO_ORIGIN)
        finally:
            sg._driver = orig
        (_DEMO[key],) = rec.paths
    return _DEMO[key]


def test_the_corner_walk_on_one_lap_says_why_it_has_nothing_to_play():
    """Corner times need a few clean laps, so on a one-lap session NO pass plays. ⌥→ said "No
    later corner to play: this is the last one with a pass on lap 1" — untrue, and the real reason
    thrown away. It now says the refusal's own sentence; a lap with passes keeps its "last one"
    (test_a_quickest_walk_ends_on_the_corner_not_on_a_lap)."""
    win = _window(_few_laps_path(1))
    try:
        view, bar = win.view, win.statusBar()
        assert len(win.session.valid_lap_ids()) == 1
        lap = win.session.lap_at_time(view._playback.applied_t)
        assert lap is not None, "the playhead opens on the one lap"
        first = win.session.corners.corner_list()[0].cid
        for step in (+1, -1):
            assert not view.step_corner_pass(step)
            said = bar.currentMessage()
            assert said == view.lap_pass_refusal(lap, first), said
            assert said.startswith("No corner times to play here:") and "with a pass" not in said
        win._next_corner_action.trigger()                   # ⌥→ / ⌘K, the same words
        assert bar.currentMessage().startswith("No corner times to play here:")
    finally:
        _close(win)


def test_the_corner_walk_with_no_complete_lap_says_so():
    """No complete lap: the corner list is empty too, and the walk said "No corners on this track
    yet" on a known 7-corner track. It says what every other surface says for that state."""
    from studio import data_quality
    win = _window(_few_laps_path(0))
    try:
        assert win.session.valid_lap_ids() == []
        for step in (+1, -1):
            assert not win.view.step_corner_pass(step)
            assert win.statusBar().currentMessage() == data_quality.NO_LAPS_HEADLINE
    finally:
        _close(win)


def test_a_key_on_a_disabled_transport_button_says_its_reason():
    """C (and ⌘K "Toggle compare mode") clicked the Compare button even while it was disabled,
    below two valid laps: nothing happened and nothing was said, the reason living only on the
    button's tooltip. The status line now says that tooltip — one sentence, one source. G, the
    same one-line shape, does the same for a g-meter toggle a recording cannot have."""
    win = _window(_few_laps_path(1))
    try:
        v, bar = win.view.video, win.statusBar()
        assert not v.compare_btn.isEnabled()
        bar.clearMessage()
        QTest.keyClick(win, Qt.Key_C)
        _settle()
        assert not v.compare_btn.isChecked() and not win.view._comparing()
        assert bar.currentMessage() == v.compare_btn.toolTip(), bar.currentMessage()
        assert "needs ≥2 valid laps" in bar.currentMessage()
        bar.clearMessage()
        v.gmeter_btn.setEnabled(False)                       # what a recording with no g gets
        v.gmeter_btn.setToolTip("No accelerometer data in this recording")
        was = v.gmeter_btn.isChecked()
        win.toggle_gmeter()
        assert v.gmeter_btn.isChecked() == was
        assert bar.currentMessage() == "No accelerometer data in this recording"
    finally:
        _close(win)


def test_f_and_its_command_while_comparing_say_why_the_video_cannot_fill_the_screen():
    """F (and ⌘K "Make the video fill the screen") while comparing two laps did nothing and said
    nothing: the ⤢ button is disabled then (compare owns the two-pane stage) and the reason lived
    only on its tooltip. Both now put that tooltip on the status line, as C and G do — one
    sentence, one source — and neither enters video focus."""
    from studio import help_dialog
    win = _window()
    try:
        view, bar = win.view, win.statusBar()
        v = view.video
        v.compare_btn.click()
        _settle()
        assert view._comparing() and not v.fullscreen_btn.isEnabled()
        reason = v.fullscreen_btn.toolTip()
        assert reason == "Make the video fill the screen (F) — not while comparing two laps"
        bar.clearMessage()
        QTest.keyClick(win, Qt.Key_F)
        _settle()
        assert bar.currentMessage() == reason, repr(bar.currentMessage())
        assert not view.is_video_focused() and view._comparing()
        bar.clearMessage()
        row = next(c for c in help_dialog.COMMANDS if c.run == "toggle_video_focus")
        getattr(win, row.run)()                     # what the ⌘K row runs
        _settle()
        assert bar.currentMessage() == reason, repr(bar.currentMessage())
        assert not view.is_video_focused()
        # ...and so does a double-click on either pane's video (it said nothing before)
        for pane in (v.pane, v.secondary):
            bar.clearMessage()
            QTest.mouseDClick(pane.video, Qt.LeftButton)
            _settle()
            assert bar.currentMessage() == reason, repr(bar.currentMessage())
            assert not view.is_video_focused() and view._comparing()
        # ...and out of compare F does what it always did, saying nothing
        v.compare_btn.click()
        _settle()
        assert not view._comparing() and v.fullscreen_btn.isEnabled()
        bar.clearMessage()
        QTest.keyClick(win, Qt.Key_F)
        _settle()
        assert view.is_video_focused() and bar.currentMessage() == ""
        QTest.keyClick(win, Qt.Key_F)
        _settle()
        assert not view.is_video_focused()
        # ...and a double-click enters video focus and leaves it, saying nothing
        QTest.mouseDClick(v.pane.video, Qt.LeftButton)
        _settle()
        assert view.is_video_focused() and bar.currentMessage() == ""
        QTest.mouseDClick(v.pane.video, Qt.LeftButton)
        _settle()
        assert not view.is_video_focused()
    finally:
        _close(win)


# ------------------------------------------- the quickest is partly luck (cool/quickest-is-partly-luck)
def test_the_quickest_of_n_must_clear_the_step_plus_its_luck_for_a_star_or_an_offer():
    """The quickest of n noisy passes reads quick by luck (`stats.quickest_luck_s`, measured by
    studio/dev/probes/quickest_bias.py): a ★ needs the next gap to clear the step PLUS the next
    gap's luck at that n, and "Compare with my typical pass" on the quickest needs typical −
    quickest to clear the step plus the typical gap's. Any other pass gets no luck term: it was not
    chosen for being quick. Past both, as before. Pinned at the measured values, n = 5 and 14."""
    luck = stats.quickest_luck_s
    # under the measured range (5 passes up) it holds its smallest measured value, and it never
    # falls as n grows (60 passes: a long sprint)
    for key in (1, -1):
        for gap in ("typical", "next"):
            assert luck(key, 2, gap) == luck(key, 4, gap) == luck(key, 5, gap) > 0, (key, gap)
            seq = [luck(key, n, gap) for n in range(1, 61)]
            assert seq[0] == 0.0 and all(b >= a for a, b in zip(seq, seq[1:], strict=False)), seq
    assert (luck(1, 5, "typical"), luck(1, 14, "typical")) == (0.012, 0.020)
    assert (luck(1, 5, "next"), luck(1, 14, "next")) == (0.014, 0.019)
    # a sector's, fitted at the split step's own placement on the de-drifted splits
    # (studio/dev/probes/sector_split_sigma, cool/sector-dedrift)
    assert (luck(-1, 5, "typical"), luck(-1, 14, "typical")) == (0.030, 0.043)
    assert (luck(-1, 5, "next"), luck(-1, 14, "next")) == (0.029, 0.032)
    assert luck(1, 1, "next") == 0.0 and luck(1, 0, "typical") == 0.0
    base = [3.30, 3.31, 3.32, 3.33, 3.34, 3.35, 3.36, 3.37, 3.38, 3.39, 3.40, 3.41, 3.42]
    for next_gap, alone in ((0.075, False), (0.088, False), (0.089, True), (0.30, True)):
        rows = [[round(3.30 - next_gap, 3)]] + [[t] for t in base]        # n = 14
        q = stats.quickest_passes(_grid(rows)).passes[0]
        assert q.n_counted == 14 and q.level_laps == () and q.luck_s == 0.019, q
        assert q.alone is alone, (next_gap, q.next_gap_s, q.alone)
    # a 5-pass corner needs less: 0.07 + 0.014
    five = stats.quickest_passes(_grid([[3.000], [3.084], [3.2], [3.3], [3.4]])).passes[0]
    assert five.luck_s == 0.014 and five.alone, five
    four_short = stats.quickest_passes(_grid([[3.000], [3.083], [3.2], [3.3], [3.4]])).passes[0]
    assert not four_short.alone, four_short
    # the typical offer: 13 passes, the typical (the median) a real pass at 3.35. The quickest
    # 0.08 s under it is level (0.07 + 0.020), 0.09 s under it is offered…
    others = [[round(3.30 + 0.01 * k, 2)] for k in range(12)]            # 3.30 … 3.41
    for quickest, gap, level in ((3.27, 0.08, True), (3.26, 0.09, False)):
        v = _grid([[quickest]] + others).pass_vs_typical(1, 0, PB_PRECISION_S)
        assert (v.n, v.luck_s, v.typical_pass_s) == (13, 0.020, 3.35), v
        assert round(v.gap_s, 2) == gap and v.level is level, v
    # …while a pass that is NOT the quickest carries no luck: 0.08 s under typical is offered
    v = _grid([[3.10], [3.26]] + others[:-1]).pass_vs_typical(1, 1, PB_PRECISION_S)
    assert v.luck_s == 0.0 and round(v.gap_s, 2) == 0.08 and not v.level, v


SECTOR_LUCK_SEEDS = tuple(range(401, 431))    # thirty days for the sector luck re-measure


def test_the_luck_term_is_what_the_probe_re_measures_on_a_small_seed_set():
    """`quickest_bias.measure_bias` on six habit-free days at the reference noise (CHECK_SEEDS,
    about 40 s): at n = 5, 9 and 13 each measured bias lands within 0.006 s of the shipped
    `quickest_luck_s` — the corners' typical and next gaps (six days scatter: the four ten-day seed
    sets ran within ±0.005 s of the pooled fit at these n); and the sectors', re-measured by
    `sector_split_sigma.measure_luck` on THIRTY days (seeds 401-430, `SECTOR_LUCK_SEEDS`) at the
    sector luck's basis placement, within 2.5 standard errors of that sample per cell and with the
    pooled ratio measured / shipped within ±0.15 (2.4 standard errors), which a fit 30 % off in
    either direction fails (checked on these very days below). A hand-typed constant, or a probe
    whose statistic drifted, fails here."""
    import shutil

    from studio import (
        app_support,
        demo,
        focus,
        library,
        logsetup,
        marks,
        session_record,
        sidecar,
        track_db,
    )
    seams = (demo, focus, library, logsetup, marks, prefs, session_record, track_db)
    keep = (sidecar.save, [m._app_support_dir for m in seams],
            os.environ.get(app_support.DIR_ENV))
    from studio.dev import synth_gopro as sg
    from studio.dev.probes import quickest_bias as probe
    from studio.dev.probes import sector_split_sigma as split_probe
    work = tempfile.mkdtemp(prefix="quickest_bias_check_")
    try:
        # the placeholder picture is encoded once per length, not 36 times (cool/sector-dedrift-
        # followup: 58 s → 26 s); the telemetry, all that is measured, is untouched
        with sg.reuse_placeholder_video():
            got = probe.measure_bias(work, probe.REFERENCE_NOISE, probe.CHECK_SEEDS, probe.CHECK_N)
            # a sector's luck is fitted to the upper envelope over the 13 placements (stats.py's
            # luck block), which three slow lines (244, 578, 730 m) set at every n, at the split
            # column's drift time constant (`stats.SPLIT_DRIFT_TAU_S`, measure_luck's default)
            got["sectors"] = split_probe.measure_luck(work, probe.REFERENCE_NOISE,
                                                      SECTOR_LUCK_SEEDS, "three_slow", probe.CHECK_N)
    finally:
        shutil.rmtree(work, ignore_errors=True)
        sidecar.save = keep[0]
        for m, seam in zip(seams, keep[1], strict=True):
            m._app_support_dir = seam
        if keep[2] is None:
            os.environ.pop(app_support.DIR_ENV, None)
        else:
            os.environ[app_support.DIR_ENV] = keep[2]
    for n in probe.CHECK_N:
        typ, nxt = got["corners"][n]
        for gap, measured in (("typical", typ), ("next", nxt)):
            shipped = stats.quickest_luck_s(1, n, gap)
            assert abs(measured - shipped) <= 0.006, ("corners", n, gap, measured, shipped)
    # THE SECTORS' (cool/sector-dedrift review). Thirty days scatter by about 0.0022-0.0033 s per
    # cell (n = 5 / 9 / 13, typical / next; scaled from 18-day draws out of the 80 the fit pools,
    # the widest at n = 13, typical) and their six-cell mean by about 6 % of it: so each cell is
    # held to 0.009 s (2.5 SE of the widest) and the ratio of the sums to ±0.15 (2.4 SE). These
    # thirty read 7 % over the fit (ratio 1.07, about 1.2 SE).
    pairs = [(got["sectors"][n][i], stats.quickest_luck_s(-1, n, gap))
             for n in probe.CHECK_N for i, gap in enumerate(("typical", "next"))]
    for measured, shipped in pairs:
        assert abs(measured - shipped) <= 0.009, ("sectors", pairs)
    ratio = sum(m for m, _ in pairs) / sum(sh for _, sh in pairs)
    assert abs(ratio - 1.0) <= 0.15, ("sectors", ratio, pairs)
    # its teeth, on these very days: a fit 30 % high or low fails one of the two
    for k in (0.7, 1.3):
        off = [(m, sh * k) for m, sh in pairs]
        assert (abs(sum(m for m, _ in off) / sum(sh for _, sh in off) - 1.0) > 0.15
                or any(abs(m - sh) > 0.009 for m, sh in off)), ("a fit off by", k, pairs)
    print(f"ok luck re-measured: {got} (sector ratio {ratio:.3f})")


def test_the_demo_has_no_star_and_two_typical_offers_once_luck_is_allowed_for():
    """cool/quickest-is-partly-luck on the real window over the demo: no row wears a ★ (C5's
    quickest is 0.071 s clear of the next, inside 0.07 s + the 0.019 s the quickest of 14 reads by
    luck alone), and "Compare with my typical pass" is offered on C1 and C5 only; C3's quickest,
    0.08 s under its typical, is greyed out with one plain sentence that says why."""
    prefs.set_corners_view("quickest")
    win = _window()
    try:
        view = win.view
        view.select_lap_tab(1)
        _settle()
        q = view.corners_page.quickest
        t = q.table
        assert not any(t.item(r, 1).text().endswith("★") for r in range(t.rowCount()))
        enabled = {}
        for r in range(7):
            pos = t.visualRect(t.model().index(r, 1)).center()
            compare = view.pass_menu(view._quickest_menu_pass(t, pos)).actions()[2]
            enabled[r + 1] = (compare.isEnabled(), compare.toolTip())
        assert [c for c, (on, _tip) in enabled.items() if on] == [1, 5], enabled
        assert enabled[3][1] == (
            "Lap 13's pass through C3 is within 0.090 s of your typical pass as timed: the "
            "quickest of 14 passes is expected to read about 0.020 s quicker than typical by luck "
            "alone"), enabled[3][1]
        assert enabled[2][1] == ("Lap 7's pass through C2 is within 0.07 s of your typical pass "
                                 "as timed"), enabled[2][1]
        # …and the shipped demo's own offer runs, with no luck patch: C5's quickest (lap 10)
        # beside its typical pass, held neutral
        s = win.session
        v = s.pass_vs_typical(9, 5)
        assert not v.level and round(v.gap_s, 2) == 0.09 and v.luck_s == 0.020, v
        assert view.compare_pass_with_typical(9, 5)
        _settle()
        assert view._comparing() and (view.compare.lap_a, view.compare.lap_b) == (9, v.typical_lap_id)
        assert view.compare.pass_anchor() == "C5"
        assert "0.09 s quicker through C5 as timed" in win.statusBar().currentMessage()
    finally:
        _close(win)
        prefs.set_corners_view("lap")


def test_no_printed_gap_reaches_the_bound_it_is_said_to_be_within():
    """The ★'s and the typical offer's luck sentences print the bound (step + luck) and the luck to
    the millisecond, as the gap beside them: at two decimals n = 5 read "0.083 s slower, within
    0.08 s" (bound 0.084), and n = 2 "about 0.00 s". Swept over n = 2…20 and gaps on a 1 ms grid
    around the bound, corners and sectors: wherever "within" is said the printed gap is under the
    printed bound, and wherever the ★ or the offer stands it is at or past it; the luck never
    prints 0.000."""
    import re

    from studio.central_view import typical_luck_reason
    from studio.lap_table import quickest_no_star_tip
    for key, step in ((1, PB_PRECISION_S), (stats.sector_key(0), stats.SECTOR_LEVEL_S)):
        for n in range(2, 21):
            for gap_name in ("next", "typical"):
                luck = stats.quickest_luck_s(key, n, gap_name)
                bound = stats.with_luck(step, luck)
                assert luck >= 0.012, (key, n, gap_name, luck)
                for k in range(-8, 9):
                    g = round(bound + 0.001 * k, 3)
                    if gap_name == "next":
                        if g < step:          # a level lap would be listed: another sentence
                            continue
                        qp = stats.QuickestPass(key, 10.0, 0, (), g, n, level_s=step)
                        if qp.alone:
                            assert g >= bound, (key, n, g, bound)
                            continue
                        tip = quickest_no_star_tip(qp, step)
                        m = re.match(r"The next quickest is ([0-9.]+) s slower, within "
                                     r"([0-9.]+) s: .* about ([0-9.]+) s larger", tip)
                        assert m, tip
                        gap_p, bound_p, luck_p = (float(x) for x in m.groups())
                    else:
                        g = round(g, 2)       # typical − quickest is a gap of two printed times
                        level = stats.is_level(g, bound)
                        if not level:
                            assert g >= bound, (key, n, g, bound)
                            continue
                        if stats.is_level(g, step):   # under the step alone: its own sentence
                            continue
                        v = stats.PassVsTypical(key, 0, 10.0, 1, 10.0 + g, g, True, False, step,
                                                luck, n)
                        tip = typical_luck_reason("1", "C1", v)
                        m = re.match(r".* within ([0-9.]+) s of your typical pass as timed: "
                                     r".* about ([0-9.]+) s quicker", tip)
                        assert m, tip
                        # the gap is printed beside it at two decimals (the status line's)
                        gap_p, (bound_p, luck_p) = float(f"{g:.2f}"), map(float, m.groups())
                    assert gap_p < bound_p and luck_p > 0, (key, n, gap_name, g, tip)
    print("ok no printed gap reaches its printed bound (n = 2…20, corners and sectors)")


def test_the_not_counted_hover_names_each_laps_own_reason():
    """Release QA, wave 21: a lap that cut across the infield is out of the corner grid (it left
    the line: `Session.lap_warnings`), and the "1 lap not counted" hover listed it under "⊘
    excluded, ⚠ GPS dropout, or a corner edge not matched on track" — every reason but its own.
    Each lap now stands under its own: the ⊘ strip's, the ⚠ set's two (dropout, left the line), or
    the unmatched edge the grid itself knows."""
    from dataclasses import replace

    from studio.lap_table import QuickestPassTable
    s = _demo_session()
    real = s.quickest_passes()
    patched = dict(
        quickest_passes=lambda: replace(real, not_counted=(1, 3, 4, 6, 9)),
        quickest_sectors=lambda: None, excluded_lap_ids=lambda: [3],
        lap_warnings=lambda: {9: "Lap 10 left the line your other laps drive by 34 m, so it is "
                                 "kept out of the bests.", 6: None, 4: "Lap 5 was timed …"},
        chapter_gap_notes=lambda: {4: "Lap 5 was timed …"})
    for k, v in patched.items():
        setattr(s, k, v)
    try:
        q = QuickestPassTable(s)
        q.refresh()
        tip = q.not_counted.toolTip()
    finally:
        for k in patched:
            delattr(s, k)
    assert tip == ("Not counted at one corner or more: lap 2 (a corner edge not matched on track); "
                   "lap 4 (⊘ excluded); lap 5 (⚠ timed across a missing chapter); lap 7 (⚠ GPS "
                   "dropout); lap 10 (⚠ left the line the other laps drive) — as in the Stats "
                   "page's CORNERS BY LAP."), tip
    print("ok the not-counted hover names each lap's own reason")


# ------------------------------------------------------------------ where the slow check runs
#: The luck re-measure re-runs a statistical probe over 36 synthetic days (~25 s alone, ~34 s at
#: -j4): a RE-MEASUREMENT of `stats.quickest_luck_s`, not a behaviour guard, so it is its own
#: registration, `slow.<name>`, run where PACER_SLOW=1 (tests/_slow.py). The behaviour the luck
#: term drives — the ★ and the typical offer withheld by it, the sentences that print it — stays in
#: this file's ordinary run.
SLOW_CHECKS = (test_the_luck_term_is_what_the_probe_re_measures_on_a_small_seed_set,)


if __name__ == "__main__":
    import _slow
    if _slow.requested():
        sys.exit(_slow.run(SLOW_CHECKS))
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_") and v not in SLOW_CHECKS]
    for t in tests:
        t()
        print("ok", t.__name__)
    print(f"\nALL {len(tests)} QUICKEST-PASS TESTS PASSED")
