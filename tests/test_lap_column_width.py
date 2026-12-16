"""The docked lap column opens at one width per window size, whatever the session says.

The column under the video opens at 508 px at 1280x800 and 515 px at 1440x900. At 1440x900 the 515
is the splitter's own default; at 1280x800 the column opens at its MINIMUM, the widest of its pages'
minimums, and that was the Coaching headline strip's, which reserves its widest wording
(`coaching.widest_headline`, #740). That reservation followed the session in three ways (measured
on synthetic recordings of the demo circuit):

  * ROUNDING (0.30.0): `_HeadlineLabel` added ceil(widest − text) to QLabel's ceil(text), two
    roundings, so a headline whose advance ends in .34 (seed 52: 451.34 px) reserved 483 px and one
    ending in .64 (the demo: 451.64 px) 482: the column opened 499 on the one, 498 on the other;
  * FEWER THAN 10 LAPS (0.30.0): the widest wording carried the session's clean-lap count, so a
    session of under 10 clean laps reserved a digit less and opened at 493 / 494;
  * 20 LAPS OR MORE (0.31.0, after #759 floored the column at 498): a two-digit count of wide
    digits needs up to 484.3 px of headline, 2.3 px more than a 498 px column leaves the strip, and
    a three-digit one up to 491.6: sessions of 20, 45 and 99 clean laps opened the column at
    500 px, of 100 and 120 at 505. That was content that did not fit, not a rounding.

The strip now reserves a three-digit count at the widest digits, whatever the session's count, and
the column's floor (`central_view.LAP_COLUMN_MIN_W`) is that reserve: 508 px. What this file pins:
a sweep of synthetic sessions (seeds × 5 to 120 laps × with and without a planted habit) opens
508 / 515 in a fresh real window (one recording per known defect on every pull request, all 20 as
a slow registration, tests/_slow.py); no page's own minimum or the strip's text is wider than the column
it opens in (the floor never cuts: it only adds room); every lap-table column holds its values at
that width; and every count from 1 to 999 fits the reserve, with a total under 10 s. A top-3 total
of 10 s or more beside a three-digit count (498.9 px) is the known exception: that session's column
widens, to about 515 px, rather than clip its headline.

A window resize ends at the layout a session opened at that window size would have. On 0.32.0
Qt re-split a resize 40/60 from whatever the column had: a view opened at 1280x800 sits on the
508 px floor, so a resize to 1440x900 carried a 572 px column (515 for a session opened there), and
Esc out of a debrief held across that resize gave the same. Pinned here, on the real window: with
no drag and no saved layout a resize, and Esc after one, ends at a fresh open's width (the video's
column still grows: 619 px at 1728x1117); once the user drags, or a saved layout is restored, the
resize is the ratio re-split 0.32.0 had, equal to what a relaunch at that size restores.

Nor does a resize depend on the tab it happened on (0.57.0): a Coaching page last shown in a wide
window kept asking the stack for that window's room while put away (564 px at 1440x900, after a
resize on Laps), and the opening split was scaled from a column a page's passing minimum had
already raised (728 px at 1920x1200, against 688). Both are pinned here without a window.

Run: QT_QPA_PLATFORM=offscreen python tests/test_lap_column_width.py
"""
import contextlib
import math
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")

from PySide6.QtGui import QFontMetricsF  # noqa: E402
from test_debrief_landing import _fresh_app_support, _open, _settle  # noqa: E402

from studio import coaching  # noqa: E402
from studio.coaching_panel import _HeadlineLabel  # noqa: E402

# 508 at 1280x800 is the floor; 515 at 1440x900 the splitter's default (both measured on the demo).
OPENS = {(1280, 800): 508, (1440, 900): 515}
# 20 recordings: seeds that opened 499 at 0.30.0 (52; 47 on v0.29.0) among others, at lap counts
# under 10 (where the count printed a digit less), from 10 to 19, and the counts that opened 500 /
# 505 at 0.31.0 (20, 45, 99; 100, 120), half with the demo's planted habit (a ranked, top-N
# headline) and half without (a one-corner or "nothing stands out" one).
SWEEP = [(seed, laps, seed % 2 == 0) for seed, laps in zip(
    range(41, 61), (14, 9, 14, 5, 12, 10, 19, 8, 14, 20, 11, 14, 7, 45, 13, 99, 15, 100, 12, 120),
    strict=True)]
# Every headline form the strip can print, with the total's digits as "0"s.
_FORMS = ("in your worst corner", "across your top 2 corners", "across your top 3 corners")
_BASELINES = (coaching.LOSS_BASELINE, coaching.SIZED_LOSS_BASELINE)


def _strip(text: str = "") -> _HeadlineLabel:
    lbl = _HeadlineLabel(text)
    lbl.setProperty("role", "BarLabel")     # the strip's stylesheet font, as the page sets it
    lbl.ensurePolished()
    return lbl


def test_the_strip_rounds_its_reserve_once():
    """Every wording at every lap count reserves one width: the widest form's advance rounded up
    once, plus QLabel's own chrome. Measured over every total from 0.00 to 0.99 s in each form, at
    counts of one, two and three digits."""
    lbl = _strip()
    fm = QFontMetricsF(lbl.font())
    widest = coaching.widest_headline()
    digit = max("0123456789", key=fm.horizontalAdvance)
    need = math.ceil(fm.horizontalAdvance(widest.replace("0", digit)))
    seen = {}
    for n in (5, 14, 45, 120):
        for cents in range(100):
            for form in _FORMS:
                text = (f"{coaching.SCOPE_PREFIX} · 0.{cents:02d} s {form} "
                        f"{coaching.LOSS_BASELINE} ({coaching.clean_laps_phrase(n)})")
                lbl.setText(text)
                lbl.widest = widest
                seen.setdefault(lbl.minimumSizeHint().width(), text)
    lbl.setText("")
    lbl.widest = ""
    chrome = lbl.minimumSizeHint().width()          # QLabel's margins around no text
    assert list(seen) == [chrome + need], seen
    print(f"ok strip: 1200 wordings at 5-120 laps reserve {chrome + need} px (ceil of "
          f"{need - 1}.x once)")


def test_every_count_fits_the_reserve():
    """No session's headline is wider than what the strip reserves: every count from 1 to 999, in
    every form and either baseline, with the widest digits in its total. At 0.31.0 the reserve
    printed the session's count, and 72 counts from 20 to 99 (and every one from 100) needed more
    than the 482 px a 498 px column leaves the strip; the column widened for them."""
    lbl = _strip()
    fm = QFontMetricsF(lbl.font())
    digit = max("0123456789", key=fm.horizontalAdvance)
    reserve = fm.horizontalAdvance(coaching.widest_headline().replace("0", digit))
    worst = max((fm.horizontalAdvance(f"{coaching.SCOPE_PREFIX} · {digit}.{digit}{digit} s {form} "
                                      f"{base} ({coaching.clean_laps_phrase(n)})"), n)
                for n in range(1, 1000) for form in _FORMS for base in _BASELINES)
    assert worst[0] <= reserve, (worst, reserve)
    print(f"ok counts: 1-999 laps need at most {worst[0]:.1f} px ({worst[1]} laps) of the "
          f"{reserve:.1f} px reserved")


# The per-PR cut of SWEEP: one recording per way the reservation once followed the session, each
# of which opened the column off 508 at 1280x800 on its release — seed 52 at 14 laps (ROUNDING:
# 499 at 0.30.0), seed 44 at 5 laps (FEWER THAN 10: 493/494) and seed 58 at 100 laps (a THREE-digit
# count: 505 at 0.31.0). Those three seeds are even, so all three plant the habit; seed 53 at 7 laps
# adds the other headline (a one-corner or "nothing stands out" one), which otherwise ran only in
# the slow tier — the cheapest odd seed: +1.2-1.7 s alone (2026-12-13), against +2.7 s for seed 41
# at 14 laps. The whole sweep is `test_…_over_the_whole_sweep`, a slow registration.
SWEEP_PR = [entry for entry in SWEEP if entry[0] in (44, 52, 53, 58)]


def test_the_column_opens_at_one_width_per_window_size():
    """The sweep's per-PR cut (SWEEP_PR), on the real window: see `_sweep`. It holds both habit
    branches, so the per-PR run sees both headline kinds."""
    assert {habit for _, _, habit in SWEEP_PR} == {True, False}, SWEEP_PR
    _sweep(SWEEP_PR)


def test_the_column_opens_at_one_width_per_window_size_over_the_whole_sweep():
    """All 20 recordings of SWEEP (45.0 s alone, warm cache, 2026-12-13): a RE-MEASUREMENT of the
    opening width across the lap counts and habits, so it is a slow registration (tests/_slow.py);
    SWEEP_PR keeps one recording per known defect, and both habit branches, on every pull
    request."""
    _sweep(SWEEP)


def _sweep(entries):
    """The sweep, on the real window, jailed: ONE window per size opens the recordings one after
    another (each load builds a new view, so each lays out its column afresh: the window keeps no
    grid of its own unless the user drags a handle, which this test asserts it never stored)."""
    import datetime as dt

    from test_lap_table_columns import _value_floors

    from studio import sidecar
    from studio.app import StudioWindow
    from studio.dev import make_demo as md
    from studio.dev import synth_gopro as sg
    saved = sidecar.save
    sidecar.save = lambda *a, **k: None
    keep = (sg.RECORDING_NUMBER, sg.START_UTC)
    seen: dict[tuple, dict[int, list]] = {size: {} for size in OPENS}
    try:
        with tempfile.TemporaryDirectory(prefix="lap_column_") as folder:
            paths = []
            for seed, laps, habit in entries:
                n = SWEEP.index((seed, laps, habit))    # its number and clock in the whole sweep
                # Each its own GoPro number and clock: the Library sees 20 recordings, not one.
                sg.RECORDING_NUMBER = 9500 + n
                sg.START_UTC = dt.datetime(2026, 6, 1, 8, 0, tzinfo=dt.UTC) + dt.timedelta(hours=n)
                rec = sg.generate(os.path.join(folder, f"gen{seed}"), seed, laps, chapters=1,
                                  origin=md.DEMO_ORIGIN, habit=md.DEMO_HABIT if habit else None)
                paths.append((seed, laps, rec.paths[0]))
            sg.RECORDING_NUMBER, sg.START_UTC = keep
            for size in OPENS:
                with _fresh_app_support():
                    win = StudioWindow([])
                    win.resize(*size)
                    win.show()
                    try:
                        for seed, laps, path in paths:
                            _open(win, path)
                            v = win.view
                            if v._maximized_panel is not None:     # a first open's debrief
                                win._escape_out()
                                _settle(0.3)
                            v.select_lap_tab(3)
                            _settle(0.1)
                            assert not win._grid_sizes, win._grid_sizes
                            col = v._main_splitter.sizes()[0]
                            page = v.opportunities
                            strip = page.summary_label
                            seen[size].setdefault(col, []).append((seed, laps, page._n_clean))
                            # Nothing is cut to hold it: no page needs more than the column...
                            stack = v.table_stack
                            wider = {stack.widget(i).__class__.__name__:
                                     stack.widget(i).minimumSizeHint().width()
                                     for i in range(stack.count())
                                     if stack.widget(i).minimumSizeHint().width() > col}
                            assert not wider, (seed, laps, size, col, wider)
                            # ...the strip's own words fit the strip...
                            text_w = QFontMetricsF(strip.font()).horizontalAdvance(strip.text())
                            assert text_w <= strip.contentsRect().width(), (
                                seed, laps, strip.text(), text_w, strip.contentsRect().width())
                            # ...and every lap-table column holds its values, three-digit lap
                            # numbers included, with no sideways scroll.
                            v.select_lap_tab(0)
                            _settle(0.1)
                            tb = v.table.table
                            real = v.table._n_real_cols()
                            widths = [tb.columnWidth(c) for c in range(real)]
                            need = _value_floors(v.table)
                            short = [(tb.horizontalHeaderItem(c).text(), widths[c], need[c])
                                     for c in range(real) if widths[c] < need[c]]
                            assert not short, (seed, laps, size, short)
                            assert not tb.horizontalScrollBar().isVisible(), (
                                seed, laps, size, widths, tb.viewport().width())
                    finally:
                        win.close()
                        win.deleteLater()
                        _settle(0.2)
    finally:
        sg.RECORDING_NUMBER, sg.START_UTC = keep
        sidecar.save = saved
    for size, want in OPENS.items():
        assert list(seen[size]) == [want], (size, {w: s for w, s in seen[size].items()})
    counts = sorted({n for s in seen[(1280, 800)].values() for _, _, n in s})
    print(f"ok column: {len(entries)} sessions ({counts[0]}-{counts[-1]} clean laps) open "
          f"{OPENS[(1280, 800)]} px at 1280x800 and {OPENS[(1440, 900)]} px at 1440x900")



def _demo_like(folder: str) -> str:
    """One synthetic recording of the demo: its seed, laps, circuit and planted habit."""
    from studio.dev import make_demo as md
    from studio.dev import synth_gopro as sg
    return sg.generate(os.path.join(folder, "demo"), md.DEMO_SEED, md.DEMO_LAPS, chapters=1,
                       origin=md.DEMO_ORIGIN, habit=md.DEMO_HABIT).paths[0]


def _out_of_debrief(win) -> bool:
    """Esc out of a first open's debrief, if one is up; whether one was."""
    if win.view._maximized_panel is None:
        return False
    win._escape_out()
    _settle(0.3)
    return True


def _column(win) -> int:
    return win.view._main_splitter.sizes()[0]


@contextlib.contextmanager
def _one_window(size, grid=None):
    """A real window at `size` in a fresh jailed app-support (with `grid` persisted, if given),
    sidecars unsaved; closed and drained afterwards."""
    from studio import prefs, sidecar
    from studio.app import StudioWindow
    saved = sidecar.save
    sidecar.save = lambda *a, **k: None
    try:
        with _fresh_app_support():
            if grid is not None:
                prefs.set_grid_sizes(grid)
            win = StudioWindow([])
            win.resize(*size)
            win.show()
            try:
                yield win
            finally:
                win.close()
                win.deleteLater()
                _settle(0.2)
    finally:
        sidecar.save = saved


def _resize(win, size) -> None:
    win.resize(*size)
    _settle(0.3)


# A window size the opening split puts above both floors, the video's column included.
LARGE = (1728, 1117)


def test_a_resize_ends_at_the_width_a_session_opens_at_that_size():
    """With no drag and no persisted layout, a window resize ends at the column a session opened
    at the new size gets: after each resize the recording is opened again (a new view, laid out
    afresh) and must find the column where the resize left it. On 0.32.0 a 1280x800 window widened
    to 1440x900 carried 572 px (and 687 at 1728x1117, against an opening 619): Qt spread the
    change 40/60 from the 508 px floor the view had opened on."""
    seen = []
    with tempfile.TemporaryDirectory(prefix="lap_column_resize_") as folder:
        path = _demo_like(folder)
        with _one_window((1280, 800)) as win:
            _open(win, path)
            _out_of_debrief(win)
            seen.append(((1280, 800), _column(win), None))
            for size in ((1440, 900), LARGE, (1440, 900), (1280, 800)):
                _resize(win, size)
                resized = _column(win)
                _open(win, path)
                _out_of_debrief(win)
                seen.append((size, resized, _column(win)))
                assert not win._grid_sizes, win._grid_sizes
    for size, resized, opened in seen[1:]:
        assert resized == opened, (size, "resized", resized, "a session opened there", opened)
        if size in OPENS:
            assert opened == OPENS[size], (size, opened)
    large = next(o for s, _r, o in seen if s == LARGE)
    assert large > OPENS[(1440, 900)], large          # the video's column grows with the window
    print("ok resize: " + ", ".join(f"{w}x{h} {r}" for (w, h), r, _o in seen)
          + " px, each a fresh open's width")


def test_esc_out_of_a_debrief_held_across_a_resize_gives_the_opening_width():
    """The first open's debrief maximizes the lap panel; the window is resized under it, then Esc.
    The grid comes back at the column a session opened at the new size gets. On 0.32.0 the
    1280x800 snapshot was put back and spread 40/60: 572 px at 1440x900, 687 at 1728x1117."""
    got = {}
    with tempfile.TemporaryDirectory(prefix="lap_column_esc_") as folder:
        path = _demo_like(folder)
        for size in ((1440, 900), LARGE):
            with _one_window((1280, 800)) as win:
                _open(win, path)
                v = win.view
                assert v._maximized_panel is v._table_panel, v._maximized_panel  # the debrief
                _resize(win, size)
                assert v._maximized_panel is v._table_panel          # the resize kept it
                assert _out_of_debrief(win)
                after_esc = _column(win)
                _open(win, path)                                     # a session opened there
                _out_of_debrief(win)
                got[size] = (after_esc, _column(win))
    for size, (after_esc, opened) in got.items():
        assert after_esc == opened, (size, "Esc", after_esc, "opened", opened)
    assert got[(1440, 900)][0] == OPENS[(1440, 900)], got
    print("ok debrief: Esc after a resize from 1280x800 gives "
          + ", ".join(f"{w}x{h} {e}" for (w, h), (e, _o) in got.items()) + " px")


# A column the user dragged to 650 px in a 1440x900 window, as the window persists it.
_DRAGGED = [[650, 782], [393, 453], [322, 524]]
# What Qt's ratio re-split makes of it (the same on 0.32.0): live after a resize, and restored.
_DRAGGED_AT = {(1280, 800): 577, LARGE: 781}


def test_a_dragged_column_resizes_as_a_relaunch_restores_it():
    """Once the user drags the handle the resize is Qt's ratio re-split of their layout, as on
    0.32.0, and what a resize shows is what a relaunch at that size restores from the saved
    layout: a column dragged to 650 px at 1440x900 reads 577 at 1280x800 either way."""
    with tempfile.TemporaryDirectory(prefix="lap_column_drag_") as folder:
        path = _demo_like(folder)
        with _one_window((1440, 900)) as win:
            _open(win, path)
            _out_of_debrief(win)
            win.view._main_splitter.moveSplitter(650, 1)
            _settle(0.6)                                     # past the 400 ms debounced save
            assert win._grid_sizes == _DRAGGED, win._grid_sizes
            live = {}
            for size in _DRAGGED_AT:
                _resize(win, size)
                live[size] = _column(win)
    assert live == _DRAGGED_AT, live
    print(f"ok drag: a 650 px column at 1440x900 resizes to {live}")


def test_a_persisted_layout_through_the_debrief_and_esc_is_restored_by_ratio():
    """The real first-open path with a saved layout: restored, the debrief maximizes the lap
    panel over it, Esc gives the grid back. The column is the saved layout's ratio restore, the
    same as 0.32.0's, at 1280x800 and 1728x1117 (`test_grid_and_timing_guards`' persisted-layout
    test builds a bare CentralView with no debrief, which is where a px restore once hid)."""
    got = {}
    with tempfile.TemporaryDirectory(prefix="lap_column_saved_") as folder:
        path = _demo_like(folder)
        for size in _DRAGGED_AT:
            with _one_window(size, grid=_DRAGGED) as win:
                _open(win, path)
                assert _out_of_debrief(win), "no debrief on a first open"
                got[size] = _column(win)
    assert got == _DRAGGED_AT, got
    print(f"ok saved: a persisted 650 px column through the debrief and Esc reads {got}")


def _settled():
    """Qt's posted layout passes, run out (no timer the two tests below rely on)."""
    from PySide6.QtWidgets import QApplication
    for _ in range(6):
        QApplication.processEvents()


def test_a_page_put_away_in_a_wide_window_does_not_hold_the_column():
    """The lap column is the window's, whatever tab a resize happened on. The Coaching page shown
    wide has its Jump column, so no pair line, so its focus block whole, and the "Both dry?" row
    makes the page that wide at least. Qt's stack resizes only its current page but takes its
    minimum from every page, so on 0.57.0 the page put away at that width kept asking for it: a
    window resized from 1920x1200 to 1440x900 on the Laps tab held the column at 564 px (515 in a
    window that sat on Coaching), and shown there the page's Jump still fitted, so it stayed.
    The real page in the real stack, with a list as a start-line drag leaves it: one corner under
    its old number, so the block's Remove row is "Remove C4 · Remove C5 · Remove C6 (old
    numbering) · Add to focus list", the widest thing on the page."""
    import dataclasses

    from PySide6.QtWidgets import QWidget
    from test_coaching_panel_layout import _focus_report, _rows, _Session

    from studio.central_view import LAP_COLUMN_MIN_W, _LapStack
    from studio.coaching_panel import _PANEL_COL_GO, OpportunitiesPanel
    report = _focus_report((4, 5, 6))
    report = dataclasses.replace(report, outcomes=[
        *report.outcomes[:2], dataclasses.replace(report.outcomes[2], today=())])
    stack = _LapStack()
    laps = QWidget()
    page = OpportunitiesPanel(_Session(_rows(6)))
    page.set_focus_report(report)
    stack.addWidget(laps)
    stack.addWidget(page)
    stack.resize(688, 740)            # the column and its page at 1920x1200
    stack.show()
    try:
        stack.setCurrentWidget(page)
        _settled()
        wide = page.minimumSizeHint().width()
        assert not page.table.isColumnHidden(_PANEL_COL_GO), "no Jump column at 688 px"
        assert wide > OPENS[(1440, 900)], (wide, "the wide page asks for no more than 515 px")
        stack.setCurrentWidget(laps)
        _settled()
        stack.resize(OPENS[(1440, 900)], 417)         # the window resized on the Laps tab
        _settled()
        put_away = stack.minimumSizeHint().width()
        stack.setCurrentWidget(page)
        _settled()
        shown = (stack.minimumSizeHint().width(), page.table.isColumnHidden(_PANEL_COL_GO))
    finally:
        stack.close()
        stack.deleteLater()
        _settled()
    assert put_away == LAP_COLUMN_MIN_W, (put_away, "the put-away page asked for", wide)
    assert shown == (LAP_COLUMN_MIN_W, True), (shown, "shown at 515 px: no Jump, the floor")
    print(f"ok put away: a page {wide} px at least when wide asks {put_away} px once put away")


def test_the_opening_split_is_scaled_before_the_floor_clamps_it():
    """A resize's opening split does not depend on the minimum the lap column had at that moment.
    Qt raises each size it is handed to its column's minimum and only then scales the pair to the
    width, so 0.57.0 turned 1920x1200's 688 px into 728 whenever the Coaching page had just shown
    its Jump column (minimum 564 px): sitting on Coaching through 1920 -> 1125 -> 1920 ended at
    728 px with the Entry·Apex·Exit column, a window that never showed Coaching at 688."""
    from PySide6.QtCore import Qt
    from PySide6.QtWidgets import QWidget

    from studio.central_view import MAIN_OPENING_SIZES, _MainSplitter

    class _View:
        _maximized_panel = None

    got = {}
    for floor in (0, 564):
        split = _MainSplitter(Qt.Horizontal, _View())
        lap, rest = QWidget(), QWidget()
        split.addWidget(lap)
        split.addWidget(rest)
        split.setChildrenCollapsible(False)
        split.resize(1440, 300)
        split.show()
        try:
            _settled()
            assert split.sizes() == list(MAIN_OPENING_SIZES), split.sizes()
            lap.setMinimumWidth(floor)      # the page's minimum of the moment (Jump came in)
            _settled()
            split.resize(1920, 300)
            _settled()
            got[floor] = split.sizes()[0]
        finally:
            split.close()
            split.deleteLater()
            _settled()
    assert got == {0: 688, 564: 688}, got
    print(f"ok opening: 1920 px reads {got[564]} px under a 564 px floor, as with none")


#: Where the whole sweep runs: its own registration, `slow.<name>`, where PACER_SLOW=1.
SLOW_CHECKS = (test_the_column_opens_at_one_width_per_window_size_over_the_whole_sweep,)


if __name__ == "__main__":
    import _slow
    if _slow.requested():
        sys.exit(_slow.run(SLOW_CHECKS))
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_") and v not in SLOW_CHECKS]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} LAP COLUMN TESTS PASSED")
