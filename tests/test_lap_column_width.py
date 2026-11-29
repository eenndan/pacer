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
508 / 515 in a fresh real window; no page's own minimum or the strip's text is wider than the column
it opens in (the floor never cuts: it only adds room); every lap-table column holds its values at
that width; and every count from 1 to 999 fits the reserve, with a total under 10 s. A top-3 total
of 10 s or more beside a three-digit count (498.9 px) is the known exception: that session's column
widens, to about 515 px, rather than clip its headline.

The width a session OPENS at is one thing; what a resize does to it is another. Until 0.32.0 the
main splitter re-split every window resize by its opening 40/60, so a 1280x800 window widened to
1440x900 carried a 572 px column (40 % of the 160 px), and so did Esc out of a debrief held across
that resize. Pinned here: a resize keeps the column's width, the opening one or one the user
dragged; a session opened after a resize still opens at that window size's width.

Run: QT_QPA_PLATFORM=offscreen python tests/test_lap_column_width.py
"""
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


def test_the_column_opens_at_one_width_per_window_size():
    """The sweep, on the real window, jailed: ONE window per size opens the 20 recordings one after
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
            for n, (seed, laps, habit) in enumerate(SWEEP):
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
    print(f"ok column: {len(SWEEP)} sessions ({counts[0]}-{counts[-1]} clean laps) open "
          f"{OPENS[(1280, 800)]} px at 1280x800 and {OPENS[(1440, 900)]} px at 1440x900")


def _demo_like(folder: str) -> str:
    """One synthetic recording of the demo: its seed, laps, circuit and planted habit."""
    from studio.dev import make_demo as md
    from studio.dev import synth_gopro as sg
    return sg.generate(os.path.join(folder, "demo"), md.DEMO_SEED, md.DEMO_LAPS, chapters=1,
                       origin=md.DEMO_ORIGIN, habit=md.DEMO_HABIT).paths[0]


def _out_of_debrief(win) -> None:
    if win.view._maximized_panel is not None:                 # a first open's debrief
        win._escape_out()
        _settle(0.3)


def _column(win) -> int:
    return win.view._main_splitter.sizes()[0]


def test_a_window_resize_keeps_the_column_and_a_reopen_takes_the_size_s_width():
    """A session OPENED at a window size gets that size's width, whatever size the window had
    before; while the window is only resized, the column keeps the width it has and the change goes
    to the video, map and charts. Until 0.32.0 the main splitter re-split by its opening 40/60 on
    every resize: a 1280x800 window widened to 1440x900 grew the column from 508 to 572 px (and a
    1440x900 one narrowed to 1280x800 shrank it from 515 to its floor, 508). One window per
    direction, jailed, nothing stored as a grid."""
    from studio import sidecar
    from studio.app import StudioWindow
    saved = sidecar.save
    sidecar.save = lambda *a, **k: None
    seen = {}
    try:
        with tempfile.TemporaryDirectory(prefix="lap_column_resize_") as folder:
            path = _demo_like(folder)
            for start, then in (((1280, 800), (1440, 900)), ((1440, 900), (1280, 800))):
                with _fresh_app_support():
                    win = StudioWindow([])
                    win.resize(*start)
                    win.show()
                    try:
                        _open(win, path)
                        _out_of_debrief(win)
                        opened = _column(win)
                        win.resize(*then)
                        _settle(0.3)
                        resized = _column(win)
                        _open(win, path)
                        _out_of_debrief(win)
                        reopened = _column(win)
                        assert not win._grid_sizes, win._grid_sizes
                        seen[start] = (opened, resized, reopened)
                    finally:
                        win.close()
                        win.deleteLater()
                        _settle(0.2)
    finally:
        sidecar.save = saved
    for start, then in (((1280, 800), (1440, 900)), ((1440, 900), (1280, 800))):
        want = (OPENS[start], OPENS[start], OPENS[then])
        assert seen[start] == want, (start, then, "opened/resized/reopened", seen[start], want)
    print(f"ok resize: 1280x800 -> 1440x900 keeps {seen[(1280, 800)][1]} px, a reopen there opens "
          f"{seen[(1280, 800)][2]}; 1440x900 -> 1280x800 keeps {seen[(1440, 900)][1]}, reopens "
          f"{seen[(1440, 900)][2]}")


def test_esc_after_a_resize_and_a_dragged_column_keep_their_width():
    """Two ways the old re-split reached a column the user had not resized: Esc out of the first
    open's debrief (the lap panel maximized) after the window was widened from 1280x800 to
    1440x900 spread the 1280x800 snapshot 40/60, 572 px; and a column the user dragged to 650 px
    at 1440x900 shrank to 577 when the window narrowed to 1280x800. Both now keep their width."""
    from studio import sidecar
    from studio.app import StudioWindow
    saved = sidecar.save
    sidecar.save = lambda *a, **k: None
    try:
        with tempfile.TemporaryDirectory(prefix="lap_column_esc_") as folder:
            path = _demo_like(folder)
            with _fresh_app_support():
                win = StudioWindow([])
                win.resize(1280, 800)
                win.show()
                try:
                    _open(win, path)
                    v = win.view
                    assert v._maximized_panel is v._table_panel, v._maximized_panel  # the debrief
                    win.resize(1440, 900)
                    _settle(0.3)
                    assert v._maximized_panel is v._table_panel        # the resize kept it
                    win._escape_out()
                    _settle(0.3)
                    after_esc = _column(win)
                    assert after_esc == OPENS[(1280, 800)], ("Esc after the resize", after_esc)

                    # The user drags the handle; that width outlives a resize of the window.
                    v._main_splitter.moveSplitter(650, 1)
                    _settle(0.6)                                       # past the 400 ms save
                    assert _column(win) == 650 and win._grid_sizes, win._grid_sizes
                    win.resize(1280, 800)
                    _settle(0.3)
                    narrowed = _column(win)
                    assert narrowed == 650, ("a dragged column after a resize", narrowed)
                finally:
                    win.close()
                    win.deleteLater()
                    _settle(0.2)
    finally:
        sidecar.save = saved
    print(f"ok kept: Esc after a resize {after_esc} px; a dragged 650 px column narrowed to "
          f"1280x800 stays {narrowed}")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} LAP COLUMN TESTS PASSED")
