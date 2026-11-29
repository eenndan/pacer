"""The docked lap column opens at one width per window size, whatever the session says.

The column under the video is pinned at 498 px at 1280x800 and 515 px at 1440x900 by the layout
tests, all measured on the demo. At 1440x900 the 515 is the splitter's own default; at 1280x800 the
column opens at its MINIMUM, the widest of its pages' minimums, and that was the Coaching headline
strip's, which reserves its widest wording (`coaching.widest_headline`, #740). That reservation still
followed the session in two ways (0.30.0, measured on synthetic recordings of the demo circuit):

  * ROUNDING: `_HeadlineLabel` added ceil(widest − text) to QLabel's ceil(text), two roundings, so a
    headline whose advance ends in .34 (seed 52: 451.34 px) reserved 483 px and one ending in .64
    (the demo: 451.64 px) 482: the column opened 499 on the one, 498 on the other;
  * LAP COUNT: the widest wording carries the session's clean-lap count, so a session of under 10
    clean laps reserved a digit less and opened at 493 / 494.

The column now has a floor of its own (`central_view.LAP_COLUMN_MIN_W`) and the strip rounds once.
What this file pins: a sweep of synthetic sessions (seeds × lap counts × with and without a planted
habit) opens 498 / 515 in a fresh real window, and no page's own minimum or the strip's text is wider
than the column it opens in (the floor never cuts: it only adds room).

A session of 20 to 99 clean laps whose count has two wide digits (72 of those 80 counts: not 21,
31, … 91) still opens wider at 1280x800, 499 to 501 px (100 or more laps: up to 507): its widest
headline ("4.44 s across your top 3 corners … (median of 44 clean laps)") needs up to 484.3 px of
text, 2.3 px more than a 498 px column leaves the strip. That is content that does not fit, and
`test_some_counts_past_19_still_widen_the_strip` states it.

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

# The pins every layout test measures on the demo (test_coaching_panel_layout.DOCKED_1280 / DEFAULT_PANEL).
OPENS = {(1280, 800): 498, (1440, 900): 515}
# 20 recordings: seeds that opened 499 at 0.30.0 (52; 47 on v0.29.0) among others, at lap counts
# under 10 (where the count printed a digit less) and from 10 to 19, half with the demo's planted
# habit (a ranked, top-N headline) and half without (a one-corner or "nothing stands out" one).
SWEEP = [(seed, laps, seed % 2 == 0) for seed, laps in zip(
    range(41, 61), (14, 9, 14, 6, 12, 14, 16, 8, 14, 11, 14, 14, 7, 13, 14, 9, 15, 14, 12, 14),
    strict=True)]


def _strip(text: str = "") -> _HeadlineLabel:
    lbl = _HeadlineLabel(text)
    lbl.setProperty("role", "BarLabel")     # the strip's stylesheet font, as the page sets it
    lbl.ensurePolished()
    return lbl


def test_the_strip_rounds_its_reserve_once():
    """Every wording of a 14-lap session reserves one width: the widest form's advance rounded up
    once, plus QLabel's own chrome. Measured over every total from 0.00 to 0.99 s in each form."""
    lbl = _strip()
    fm = QFontMetricsF(lbl.font())
    widest = coaching.widest_headline(14)
    digit = max("0123456789", key=fm.horizontalAdvance)
    need = math.ceil(fm.horizontalAdvance(widest.replace("0.00 s", f"{digit}.{digit}{digit} s")))
    seen = {}
    for cents in range(100):
        for form in ("in your worst corner", "across your top 2 corners", "across your top 3 corners"):
            text = (f"{coaching.SCOPE_PREFIX} · 0.{cents:02d} s {form} {coaching.LOSS_BASELINE} "
                    f"({coaching.clean_laps_phrase(14)})")
            lbl.setText(text)
            lbl.widest = widest
            seen.setdefault(lbl.minimumSizeHint().width(), text)
    lbl.setText("")
    lbl.widest = ""
    chrome = lbl.minimumSizeHint().width()          # QLabel's margins around no text
    assert list(seen) == [chrome + need], seen
    print(f"ok strip: 300 wordings reserve {chrome + need} px (ceil of {need - 1}.x once)")


def test_some_counts_past_19_still_widen_the_strip():
    """The one session content the floor cannot absorb, stated: every count from 1 to 19 fits the
    482 px of text a 498 px column leaves the strip (the page's margins take the other 16), and a
    count of two wide digits does not: 72 of the counts from 20 to 99 (all but 21, 31, … 91, whose
    "1" is narrow) reserve up to 484.3 px and open the column at 499 to 501."""
    lbl = _strip()
    fm = QFontMetricsF(lbl.font())
    digit = max("0123456789", key=fm.horizontalAdvance)

    def need(n):
        w = coaching.widest_headline(n).replace("0.00 s", f"{digit}.{digit}{digit} s")
        return fm.horizontalAdvance(w)
    over = [n for n in range(1, 100) if need(n) > 482]
    assert over and min(over) == 20 and len(over) == 72, over
    print(f"ok counts: 1-19 laps need ≤ {max(need(n) for n in range(1, 20)):.1f} px; {len(over)} "
          f"counts of 20-99 up to {max(need(n) for n in range(20, 100)):.1f} px of the strip's 482")


def test_the_column_opens_at_one_width_per_window_size():
    """The sweep, on the real window, jailed: ONE window per size opens the 20 recordings one after
    another (each load builds a new view, so each lays out its column afresh: the window keeps no
    grid of its own unless the user drags a handle, which this test asserts it never stored)."""
    import datetime as dt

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
                            # ...and the strip's own words fit the strip.
                            text_w = QFontMetricsF(strip.font()).horizontalAdvance(strip.text())
                            assert text_w <= strip.contentsRect().width(), (
                                seed, laps, strip.text(), text_w, strip.contentsRect().width())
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


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} LAP COLUMN TESTS PASSED")
