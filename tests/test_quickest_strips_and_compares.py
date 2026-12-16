"""Corners ▸ Quickest passes, part two: each row's strip of every counted pass, the strip's layout
done once, this pass against the typical pass, and the corner readout of that compare.

Moved unchanged out of tests/test_quickest_passes.py (cool/ci-under-45s-each), whose docstring
says what the view is and what part one pins; these sections were its second half. WHY A FILE OF
ITS OWN: test_quickest_passes was the largest registration in CI (69 s at -j3, ~43 s alone on
the dev Mac, 2026-12-13), and CI bin-packs registrations, not tests. The sections moved share no
helper with what stayed but the window and the demo, imported from part one (so this process
builds its own shared window through `test_quickest_passes._window`).

  * each row's strip of every counted pass (`stats.pass_strip`): the row's own cells, the level
    band at its true width, the typical, the ▼ off the scale, the ring on the lap playing, the
    room it may take beside the words, and no repaint on a playback tick;
  * the strip's layout, laid out once and repainted from its cache until the table changes;
  * this pass against the typical pass at the corner, and the corner readout's rule (#626).

Run: QT_QPA_PLATFORM=offscreen python tests/test_quickest_strips_and_compares.py
"""
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ["PACER_NO_MEDIA"] = "1"
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from PySide6.QtCore import Qt  # noqa: E402
from PySide6.QtTest import QTest  # noqa: E402
from PySide6.QtWidgets import QApplication  # noqa: E402
from test_quickest_passes import (  # noqa: E402
    _APP,
    _DEMO,
    _click,
    _close,
    _corner_framed,
    _demo_session,
    _grid,
    _inside,
    _luck_free,
    _play,
    _record_plays,
    _settle,
    _window,
)

from studio import prefs, stats, theme  # noqa: E402
from studio.library import PB_PRECISION_S  # noqa: E402

# ------------------------------------------------------------------ every lap's time, at a glance
# (cool/quickest-sparklines) Each row's strip: every counted pass through the corner as a dot on
# the row's own time scale, quickest at the left, the level band at its true width, the typical
# dashed, a ▼ cell off the scale, the lap the row's cycle names ringed. Read off the SAME
# `stats.quickest_passes` result as the row (one source), shown only where the words keep room.


def test_the_strip_is_the_rows_own_counted_cells_band_and_typical():
    from studio.stats import STRIP_MIN_SPAN_STEPS, pass_strip
    rows = [[3.050, 2.0], [3.000, 2.5], [3.069, 2.6], [3.300, 2.7], [3.020, 2.8], [3.2, 2.9],
            [9.000, 3.0]]
    res = [[True, True]] * 5 + [[False, True], [True, True]]
    qp = stats.quickest_passes(_grid(rows, res))
    c1 = qp.passes[0]
    # every COUNTED pass in lap order: lap 5's unmatched cell is not drawn
    assert c1.marks == ((0, 3.050), (1, 3.000), (2, 3.069), (3, 3.300), (4, 3.020), (6, 9.000))
    assert c1.typical_s == _grid(rows, res).medians[0]
    assert c1.behind_laps == (6,), "the grid's ▼ (9.000 s) is the strip's only off-scale mark"
    s = pass_strip(c1, qp.level_s)
    assert (s.lo, s.hi) == (3.000, 3.300), "quickest → slowest ON-scale pass"
    assert abs(s.band_x - PB_PRECISION_S / 0.300) < 1e-12, "the band is the step at true width"
    assert abs(s.typical_x - (c1.typical_s - 3.0) / 0.3) < 1e-12
    by_lap = {m.lap_id: m for m in s.marks}
    assert [m.lap_id for m in s.marks] == [0, 1, 2, 3, 4, 6]
    assert by_lap[1].x == 0.0 and by_lap[3].x == 1.0
    assert by_lap[6].behind and by_lap[6].x == 1.0 and not by_lap[6].level
    # LEVEL is the row's own rule (play_order, is_level on the printed ms), never the pixel
    assert {m.lap_id for m in s.marks if m.level} == set(c1.play_order()) == {1, 4, 0, 2}
    assert all(m.x <= s.band_x + 1e-9 for m in s.marks if m.level)
    # EXACTLY the step behind is not level (the text's rule, on the printed ms), even though its raw
    # gap (3.070 − 3.000 = 0.06999…) is not more than the step: a pixel rule would call it level
    edge = pass_strip(stats.quickest_passes(_grid([[3.000], [3.070], [3.069], [3.3], [3.4]]))
                      .passes[0], PB_PRECISION_S)
    by_lap = {m.lap_id: m for m in edge.marks}
    assert by_lap[2].level and not by_lap[1].level, edge
    # a tight corner: every pass inside one step → the span floors at two steps, the band at half
    wide = pass_strip(qp.passes[1], qp.level_s)
    # C2: lap 6's 3.0 is the grid's ▼ (0.30 over the median), so the scale stops at 2.9
    assert qp.passes[1].alone and qp.passes[1].behind_laps == (6,)
    assert abs((wide.hi - wide.lo) - 0.9) < 1e-12
    flat = stats.quickest_passes(_grid([[2.00], [2.01], [2.02], [2.03], [2.04]]))
    fs = pass_strip(flat.passes[0], flat.level_s)
    assert abs((fs.hi - fs.lo) - STRIP_MIN_SPAN_STEPS * PB_PRECISION_S) < 1e-12
    assert abs(fs.band_x - 1 / STRIP_MIN_SPAN_STEPS) < 1e-12
    # on an estimated clock the band widens with the step, on the same cells
    est = stats.quickest_passes(_grid(rows, res), clock_estimated=True)
    assert abs(pass_strip(est.passes[0], est.level_s).band_x - 0.15 / 0.300) < 1e-12
    # nothing counted, nothing drawn
    none = stats.quickest_passes(_grid([[2.0, 3.0]] * 5, [[False, True]] * 5))
    assert none.passes[0].marks == () and pass_strip(none.passes[0], none.level_s) is None


def test_the_demo_strips_show_the_lone_quickest_the_habit_and_the_ties():
    """Not forced, read: C5's quickest alone short of every other dot; C1's planted habit as two
    clusters far apart; the ties as several dots inside the band."""
    s = _demo_session()
    qp = s.quickest_passes()
    strips = {p.cid: stats.pass_strip(p, qp.level_s) for p in qp.passes}
    for p in qp.passes:
        assert len(strips[p.cid].marks) == p.n_counted == 14
        assert p.typical_s is not None
    c5 = strips[5]
    others = [m.x for m in c5.marks if m.lap_id != 9]
    # clear of the band (the step), but not of the step plus the quickest of 14's luck: no ★
    assert min(others) > c5.band_x and not qp.passes[4].alone, "C5's quickest stands clear"
    assert qp.passes[4].next_gap_s == 0.071 and qp.passes[4].luck_s == 0.019
    xs = sorted(m.x for m in strips[1].marks)
    gaps = [b - a for a, b in zip(xs, xs[1:], strict=False)]
    big = max(gaps)
    assert big > 0.7 and gaps.index(big) == 5, ("C1: six quick passes, a gap of most of the "
                                                f"scale, eight slow ones: {xs}")
    for cid in (1, 2, 3, 4, 6, 7):
        inside = [m for m in strips[cid].marks if m.level]
        assert len(inside) >= 6 and all(m.x <= strips[cid].band_x + 1e-9 for m in inside)
    # lap 6's spin at C5 and C6 is the grid's ▼: off the scale, not squashing the rest
    assert {m.lap_id for c in (5, 6) for m in strips[c].marks if m.behind} == {5}


def _strip_table(win, w, h, maximised=False):
    view = win.view
    win.resize(w, h)
    _settle(0.3)
    view.select_lap_tab(1)
    if maximised != (view._maximized_panel is view._table_panel):
        view._toggle_panel_maximized(view._table_panel)
    _settle(0.3)
    # Docked, the strip is measured in the column a session OPENED at this size gets: a resize ends
    # there (central_view._MainSplitter). 0.32.0 measured "1280x800" in the 1440x900 window's
    # column narrowed 40/60 to the floor, the same 508 by another road.
    docked = {(1280, 800): 508, (1440, 900): 515}.get((w, h))
    if not maximised and docked is not None:
        assert view._main_splitter.sizes()[0] == docked, (w, h, view._main_splitter.sizes())
    return view.corners_page.quickest


def _painted_whole(t, row, col):
    """Whether cell (row, col)'s text is painted WHOLE, measured as Qt paints it: the style's text
    rect less its text margin, against the text's fractional advance (and its elision). A size
    hint is not the paint: it passed while the cell read "… · 11 of…" (the review of #627)."""
    from PySide6.QtGui import QFontMetricsF
    from PySide6.QtWidgets import QStyle, QStyleOptionViewItem
    idx = t.model().index(row, col)
    opt = QStyleOptionViewItem()
    opt.initFrom(t.viewport())
    opt.widget = t
    t.itemDelegateForIndex(idx).initStyleOption(opt, idx)
    opt.rect = t.visualRect(idx)
    style = t.style()
    avail = (style.subElementRect(QStyle.SE_ItemViewItemText, opt, t).width()
             - 2 * (style.pixelMetric(QStyle.PM_FocusFrameHMargin, None, t) + 1))
    fm = QFontMetricsF(opt.font)
    return (fm.horizontalAdvance(opt.text) <= avail
            and fm.elidedText(opt.text, Qt.ElideRight, avail) == opt.text), (opt.text, avail)


def _strip_room_everywhere():
    """The fit, at whatever device pixel ratio this process runs: docked at 1280×800 and 1440×900
    and in a maximised panel, every row's "Level with" words painted whole in every state — its
    count, each level lap cycled, playing, and with Loop on — no scrollbar, the strip shown beside
    them (stepping aside under Loop). Returns the strip widths."""
    from studio.lap_table import QUICKEST_LEVEL_COL, QUICKEST_STRIP_COL
    prefs.set_corners_view("quickest")
    win = _window()
    widths = {}
    try:
        t = win.view.corners_page.quickest.table
        for size in ((1440, 900, False), (1280, 800, False), (1440, 900, True),
                     (1280, 800, True)):
            q = _strip_table(win, *size)
            assert not t.isColumnHidden(QUICKEST_STRIP_COL), (size, t.viewport().width(),
                                                               q._level_need_px)
            widths[size] = t.columnWidth(QUICKEST_STRIP_COL)
            assert t.rowCount() == 7
            states = [(None, False, False)] + [
                ((qp.cid, k), running, looping) for qp in q.passes()
                for k in range(len(qp.play_order())) for running in (False, True)
                for looping in (False, True)]
            longest = ""
            for cycle, running, looping in states:
                q._cycle, q._running = cycle, running
                q.set_looping(looping)
                q._paint_playing()
                assert t.isColumnHidden(QUICKEST_STRIP_COL) == looping, size
                for r in range(7):
                    whole, why = _painted_whole(t, r, QUICKEST_LEVEL_COL)
                    assert whole, (size, cycle, running, looping, why)
                    longest = max(longest, why[0], key=len)
                assert t.verticalScrollBar().maximum() == 0, size    # every row in view...
                assert not q.rows_bar.isVisible(), size              # ...so no bar says otherwise
                assert not t.horizontalScrollBar().isVisible(), size
            assert longest.endswith("· 11 of 12 · looping"), longest   # C2: 12 laps level
            q.set_looping(False)
            q._cycle, q._running = None, False
            q._paint_playing()
    finally:
        _close(win)
        prefs.set_corners_view("lap")
    return widths


def test_the_strip_shows_only_where_the_words_keep_their_room():
    """Docked at 1280×800 and 1440×900, and in a maximised panel, the strip takes what the words
    leave. Never a scrollbar, never an elided word, in any state a row prints (C2 cycled to its
    11th level lap is the longest); while Loop runs it steps aside and the longer "· looping" words
    fit too. The words never move when it shows or hides."""
    from studio.lap_table import (
        QUICKEST_LEVEL_COL,
        QUICKEST_PLAY_COL,
        QUICKEST_STRIP_COL,
        STRIP_MAX_PX,
        STRIP_MIN_PX,
        QuickestPassTable,
    )
    widths = _strip_room_everywhere()
    assert all(STRIP_MIN_PX <= w for w in widths.values()), widths
    assert widths[(1440, 900, True)] == widths[(1280, 800, True)] == STRIP_MAX_PX, widths
    # between the words and ▶: showing it never moves the words
    q = QuickestPassTable(_demo_session())
    hdr = q.table.horizontalHeader()
    assert hdr.visualIndex(QUICKEST_STRIP_COL) == hdr.visualIndex(QUICKEST_PLAY_COL) - 1
    assert hdr.visualIndex(QUICKEST_LEVEL_COL) == QUICKEST_LEVEL_COL
    assert q.table.horizontalHeaderItem(QUICKEST_STRIP_COL).text() == "Every lap"
    print("strip widths", widths)


def test_the_words_are_whole_at_two_device_pixels_per_point_too():
    """The same fit at QT_SCALE_FACTOR=2 (a Retina screen's device pixel ratio), in a child
    process: the ratio is fixed when the QApplication starts."""
    import subprocess
    code = ("import sys; sys.path.insert(0, 'tests'); import test_quickest_strips_and_compares as T; "
            "print('widths', T._strip_room_everywhere())")
    # The child is jailed in its own right (AGENTS.md rule 2): it builds a window and writes prefs.
    env = {**os.environ, "QT_SCALE_FACTOR": "2", "QT_QPA_PLATFORM": "offscreen",
           "PACER_APP_SUPPORT_JAIL": "1", "PACER_NO_MEDIA": "1"}
    repo = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    r = subprocess.run([sys.executable, "-c", code], cwd=repo, env=env, capture_output=True,
                       text=True, timeout=300)
    assert r.returncode == 0, (r.stdout[-2000:], r.stderr[-4000:])
    assert "widths {" in r.stdout, r.stdout[-2000:]


def _paint_cell(delegate, table, row, col, margin=12):
    """Paint one cell through the delegate into an image with `margin` px of transparency round
    it: (image, the cell's rect inside it)."""
    from PySide6.QtCore import QRect
    from PySide6.QtGui import QImage, QPainter
    from PySide6.QtWidgets import QStyle, QStyleOptionViewItem
    w, h = table.columnWidth(col), table.rowHeight(row)
    img = QImage(w + 2 * margin, h + 2 * margin, QImage.Format_ARGB32)
    img.fill(0)
    opt = QStyleOptionViewItem()
    opt.initFrom(table.viewport())
    opt.state &= ~QStyle.State_HasFocus      # no current-cell outline: only what the strip paints
    cell = QRect(margin, margin, w, h)
    opt.rect = QRect(cell)
    opt.widget = table
    p = QPainter(img)
    delegate.paint(p, opt, table.model().index(row, col))
    p.end()
    return img, cell


@_luck_free
def test_the_strip_paints_each_mark_where_its_time_is_and_nothing_outside_its_cell():
    from PySide6.QtCore import QPointF, QRectF
    from PySide6.QtGui import QColor

    from studio.lap_table import (
        QUICKEST_STRIP_COL,
        STRIP_DOT_R,
        STRIP_PLAYING_ROLE,
        STRIP_RING_PX,
        STRIP_ROLE,
        strip_geometry,
    )
    prefs.set_corners_view("quickest")
    win = _window()
    try:
        q = _strip_table(win, 1440, 900, maximised=True)
        t = q.table
        rect = QRectF(t.visualRect(t.model().index(0, QUICKEST_STRIP_COL)))
        for r, qp in enumerate(q.passes()):
            strip, star_lap = t.item(r, QUICKEST_STRIP_COL).data(STRIP_ROLE)
            assert strip == stats.pass_strip(qp, q.level_s()), "one source: the row's own result"
            lay = strip_geometry(strip, rect)
            band, typical, marks, rad = lay.band, lay.typical, lay.marks, lay.r
            assert len(marks) == qp.n_counted and lay.piled == 0, (r, len(marks), lay.piles)
            pad = theme.SPACE_XS + STRIP_DOT_R + STRIP_RING_PX
            gutter = 2 * STRIP_DOT_R + theme.SPACE_XS if qp.behind_laps else 0
            span_px = rect.width() - 2 * pad - gutter        # the row's scale, lo → hi
            assert band.left() == rect.left() + pad
            # each dot at its own time on the row's scale — a pass NOT level pushed clear of the
            # band (one radius at most) — the quickest at the band's left edge, ▼ in the gutter
            for m, c in marks:
                want = band.left() + m.x * span_px
                if m.behind:
                    want = band.left() + span_px + gutter
                elif not m.level:
                    assert c.x() - rad >= band.right() - 1e-9, (r, m, "a not-level dot on the band")
                    assert c.x() - want <= rad + 1e-9, (r, m)
                    want = max(want, band.right() + rad)
                assert abs(c.x() - want) < 1e-9, (r, m)
            assert next(c.x() for m, c in marks if m.lap_id == qp.lap_id) == band.left()
            on_scale = [c.x() for m, c in marks if not m.behind]
            for m, c in marks:
                if m.behind:   # the gutter: a ▼ never sits on the slowest dot (C5)
                    assert c.x() - max(on_scale) >= 2 * rad, (r, c.x(), max(on_scale))
            # the band in px is the step on this row's scale: band_px / span_px == step / span
            assert abs(band.width() / span_px - q.level_s() / (strip.hi - strip.lo)) < 1e-9
            assert abs(typical - (band.left() + strip.typical_x * span_px)) < 1e-9
            assert all(rect.contains(c) for _m, c in marks)
            assert star_lap == (qp.lap_id if qp.alone else None), r
        # paint the cycled C3 row: the ring is round the lap the cycle names, nothing leaks out
        q._cycle, q._running = (3, 1), True
        q._paint_playing()
        assert t.item(2, QUICKEST_STRIP_COL).data(STRIP_PLAYING_ROLE) == 6
        img, cell = _paint_cell(q.strip_delegate, t, 2, QUICKEST_STRIP_COL)
        for y in range(img.height()):
            for x in range(img.width()):
                if not cell.contains(x, y):
                    assert img.pixel(x, y) == 0, f"painted outside the cell at {x},{y}"
        strip = t.item(2, QUICKEST_STRIP_COL).data(STRIP_ROLE)[0]
        marks = strip_geometry(strip, QRectF(cell)).marks
        centre = next(c for m, c in marks if m.lap_id == 6)
        # a pass NOT level is a hollow ring (shape, not only a grey), a level one a filled dot:
        # the C3 row's isolated ones, read at their centres
        def isolated(m, c):
            return all(o is m or (o_c - c).manhattanLength() > 8 for o, o_c in marks)
        hollow = [c for m, c in marks if not m.level and not m.behind and isolated(m, c)]
        filled = [c for m, c in marks if m.level and isolated(m, c)]
        assert hollow and filled, "the C3 row has isolated dots of both kinds"
        for c in hollow:
            px = QColor.fromRgba(img.pixel(int(c.x()), int(c.y())))
            assert px.alpha() < 64 or px.lightness() < 100, ("a hollow ring's centre", px.name())
        for c in filled:
            px = QColor.fromRgba(img.pixel(int(c.x()), int(c.y())))
            assert px.lightness() > 150, ("a level dot is filled", px.name())
        accent = QColor(theme.C.accent)

        def accent_near(c):
            return any(QColor(img.pixel(int(c.x()) + dx, int(c.y()) + dy)).red() > 200
                       and abs(QColor(img.pixel(int(c.x()) + dx, int(c.y()) + dy)).hue()
                               - accent.hue()) < 12
                       for dx in range(-5, 6) for dy in range(-5, 6))
        assert accent_near(centre), "lap 7 (2 of 6) is ringed"
        far = [c for m, c in marks if abs(c.x() - centre.x()) > 12]
        assert far and not any(accent_near(QPointF(c)) for c in far), "and no other dot"
        # the lone C5 quickest takes the purple; withheld below
        img5, cell5 = _paint_cell(q.strip_delegate, t, 4, QUICKEST_STRIP_COL)
        s5 = t.item(4, QUICKEST_STRIP_COL).data(STRIP_ROLE)[0]
        c9 = next(c for m, c in strip_geometry(s5, QRectF(cell5)).marks if m.lap_id == 9)
        assert QColor(img5.pixel(int(c9.x()), int(c9.y()))).name() == \
            QColor(theme.best_sector_colour()).name()
    finally:
        _close(win)
        prefs.set_corners_view("lap")


@_luck_free
def test_provisional_timing_withholds_the_strips_purple():
    from studio.lap_table import QUICKEST_STRIP_COL, STRIP_ROLE
    prefs.set_corners_view("quickest")
    win = _window()
    try:
        q = _strip_table(win, 1440, 900, maximised=True)
        cls = type(win.session)
        saved = cls.timing_verified
        cls.timing_verified = property(lambda _self: False)
        try:
            q.refresh()
            assert all(q.table.item(r, QUICKEST_STRIP_COL).data(STRIP_ROLE)[1] is None
                       for r in range(7))
        finally:
            cls.timing_verified = saved
        q.refresh()
        assert q.table.item(4, QUICKEST_STRIP_COL).data(STRIP_ROLE)[1] == 9
    finally:
        _close(win)
        prefs.set_corners_view("lap")


def test_a_playback_tick_never_repaints_the_strips_and_a_new_lap_repaints_one():
    from studio.lap_table import QUICKEST_STRIP_COL
    prefs.set_corners_view("quickest")
    win = _window()
    try:
        q = _strip_table(win, 1440, 900, maximised=True)
        view = win.view
        _record_plays(view)
        _cid, _lap, clip = _play(view, 2)
        _settle(0.2)
        before = q.strip_delegate.paints
        assert not q.table.isColumnHidden(QUICKEST_STRIP_COL) and before > 0
        for i in range(60):
            _inside(view, clip, i / 60)
            _APP.processEvents()
        _settle(0.1)
        assert q.strip_delegate.paints == before, (before, q.strip_delegate.paints)
        q.activate(2)                       # the next level lap: its row's strip re-rings
        _settle(0.2)
        assert 1 <= q.strip_delegate.paints - before <= 2, q.strip_delegate.paints - before
    finally:
        _close(win)
        prefs.set_corners_view("lap")


@_luck_free
def test_the_strip_says_its_dots_in_words():
    from PySide6.QtCore import QPoint
    from PySide6.QtGui import QHelpEvent

    from studio.lap_table import QUICKEST_STRIP_COL
    prefs.set_corners_view("quickest")
    win = _window()
    try:
        q = _strip_table(win, 1440, 900, maximised=True)
        t = q.table
        c5 = t.item(4, QUICKEST_STRIP_COL)
        words = c5.data(Qt.AccessibleTextRole)
        assert words == c5.toolTip() == ("14 counted laps through C5: the quickest alone, the next "
                                         "0.071 s slower; typical 3.61; 1 lap ▼ far slower, off "
                                         "the scale at the right."), words
        assert t.item(1, QUICKEST_STRIP_COL).toolTip().startswith(
            "14 counted laps through C2: 12 level with the quickest (within 0.07 s)")
        assert "fastest" not in " ".join(t.item(r, QUICKEST_STRIP_COL).toolTip().lower()
                                         for r in range(7))
        assert t.item(4, 3).text() == "none · next +0.071", "the row's words are unchanged"
        # a hover names the nearest dot's lap and its own time
        shown = []
        from studio import lap_table
        saved = lap_table.QToolTip.showText
        lap_table.QToolTip.showText = staticmethod(lambda _p, text, *_a: shown.append(text))
        try:
            rect = t.visualRect(t.model().index(4, QUICKEST_STRIP_COL))
            pos = QPoint(rect.left() + 9, rect.center().y())
            ev = QHelpEvent(QHelpEvent.ToolTip, pos, t.viewport().mapToGlobal(pos))
            QApplication.sendEvent(t.viewport(), ev)
        finally:
            lap_table.QToolTip.showText = saved
        assert shown and shown[0].startswith("Lap 10: 3.52 · the quickest\n14 counted laps"), shown
    finally:
        _close(win)
        prefs.set_corners_view("lap")


def _crowded(lay):
    """Pairs of dot centres on one strip closer than a dot's width that no pile owns up to."""
    import math
    out = []
    for i, (m1, c1) in enumerate(lay.marks):
        for m2, c2 in lay.marks[i + 1:]:
            close = math.hypot(c1.x() - c2.x(), c1.y() - c2.y()) < 2 * lay.r - 1e-9
            if close and m1.lap_id not in lay.piles and m2.lap_id not in lay.piles:
                out.append((m1.lap_id, m2.lap_id))
    return out


def _sixty_lap_passes(seed=7, laps=60):
    """A synthetic 60-lap session's Quickest passes (the owner's real sessions run 38-65 laps):
    seven corners, each a tight cluster (σ 0.012-0.08 s) round its own typical."""
    import numpy as np
    rng = np.random.default_rng(seed)
    base = [3.0, 2.6, 2.3, 3.0, 3.5, 2.8, 3.4]
    sig = [0.012, 0.02, 0.03, 0.04, 0.05, 0.06, 0.08]
    cols = [[b + abs(rng.normal(0, s)) for b, s in zip(base, sig, strict=True)]
            for _ in range(laps)]
    return stats.quickest_passes(_grid(cols))


def test_every_dot_has_a_place_or_its_pile_is_said():
    """No two dots on a row drawn closer than a dot's width unless the row's words say a pile is
    there and its hover names the laps. The demo needs no pile at any width it is shown at; a
    60-lap session's tight corners take the smaller pile stack, and what still overflows is said."""
    from PySide6.QtCore import QPointF, QRectF

    from studio.lap_table import (
        QUICKEST_STRIP_COL,
        STRIP_MIN_PX,
        STRIP_PILE_R,
        strip_geometry,
        strip_mark_tip,
        strip_words,
    )
    qp = _demo_session().quickest_passes()
    for w in (STRIP_MIN_PX, 76, 93, 192):
        for p in qp.passes:
            lay = strip_geometry(stats.pass_strip(p, qp.level_s), QRectF(0, 0, w, theme.GRID_ROW_H))
            assert lay.piled == 0 and not _crowded(lay), (w, p.cid, lay.r)
    # a pass exactly the step behind: not level, so a ring clear of the band
    edge = stats.pass_strip(stats.quickest_passes(_grid([[3.000], [3.070], [3.069], [3.3], [3.4]]))
                            .passes[0], PB_PRECISION_S)
    lay = strip_geometry(edge, QRectF(0, 0, 76, theme.GRID_ROW_H))
    c = {m.lap_id: cc for m, cc in lay.marks}
    assert c[1].x() - lay.r >= lay.band.right() - 1e-9 and c[2].x() <= lay.band.right() + 1e-9
    # sixty laps
    many = _sixty_lap_passes()
    radii = set()
    for p in many.passes:
        s = stats.pass_strip(p, many.level_s)
        lay = strip_geometry(s, QRectF(0, 0, 76, theme.GRID_ROW_H))
        radii.add(lay.r)
        assert len(lay.marks) == 60 and not _crowded(lay), (p.cid, _crowded(lay))
        assert all(QRectF(0, 0, 76, theme.GRID_ROW_H).contains(cc) for _m, cc in lay.marks)
        words = strip_words(f"C{p.cid}", p, s, many.level_s, lay.piled)
        assert ("drawn on top of another dot" in words) == bool(lay.piled), words
        for lap, under in lay.piles.items():
            m, cc = next((m, cc) for m, cc in lay.marks if m.lap_id == lap)
            assert under and lay.pile_at(QPointF(cc), lap) == under
            tip = strip_mark_tip(m, p, under)
            assert f"{len(under) + 1} laps here" in tip, tip
    assert STRIP_PILE_R in radii, radii   # sixty laps overflow the first stack at every corner
    # ...and the view says it in the cell's words at the width it has
    prefs.set_corners_view("quickest")
    win = _window()
    try:
        q = _strip_table(win, 1440, 900)   # at 1280×800 docked sixty laps' longer words hide it
        saved = win.session.quickest_passes
        win.session.quickest_passes = lambda: many
        try:
            q.refresh()
            _settle(0.1)
            t = q.table
            assert not t.isColumnHidden(QUICKEST_STRIP_COL)
            said = [t.item(r, QUICKEST_STRIP_COL).toolTip() for r in range(7)]
            cell = QRectF(0, 0, t.columnWidth(QUICKEST_STRIP_COL), theme.GRID_ROW_H)
            for r, p in enumerate(many.passes):
                piled = strip_geometry(stats.pass_strip(p, many.level_s), cell).piled
                assert ("drawn on top" in said[r]) == bool(piled), (r, piled, said[r])
                assert t.item(r, QUICKEST_STRIP_COL).data(Qt.AccessibleTextRole) == said[r]
        finally:
            win.session.quickest_passes = saved
    finally:
        _close(win)
        prefs.set_corners_view("lap")


# ------------------------------------------------------------------ the strip's layout, once
# The strip's layout was recomputed on every paint of every cell, and its dot search was O(laps²):
# ~80 ms per repaint of the table at 70 laps, a splitter drag at ~5 fps. It is now laid out once
# per strip and cell size (the delegate's cache, cell-local) and its search looks only at the dots
# within reach on x. Neither may move a pixel.


def _flat(lay):
    """A StripLayout as exact floats (QPointF/QRectF `==` is fuzzy)."""
    return (lay.band.getRect(), lay.typical, lay.r, sorted(lay.piles.items()),
            [(m.lap_id, c.x(), c.y()) for m, c in lay.marks])


def _full_search_strip_geometry(strip, rect):
    """`strip_geometry` as it was before the windowed search: every candidate place tested
    against EVERY dot already placed. The reference the windowed search must equal exactly."""
    import math

    from PySide6.QtCore import QPointF, QRectF

    from studio import lap_table as LT
    pad = theme.SPACE_XS + LT.STRIP_DOT_R + LT.STRIP_RING_PX
    gutter = 2 * LT.STRIP_DOT_R + theme.SPACE_XS if any(m.behind for m in strip.marks) else 0.0
    left, width = rect.left() + pad, max(rect.width() - 2 * pad - gutter, 1.0)
    inset = theme.SPACE_XS
    band = QRectF(left, rect.top() + inset, strip.band_x * width, rect.height() - 2 * inset)
    typical = None if strip.typical_x is None else left + strip.typical_x * width
    mid = rect.center().y()
    order = sorted(range(len(strip.marks)), key=lambda j: (strip.marks[j].x, j))
    for r, stack in ((LT.STRIP_DOT_R, LT.STRIP_STACK), (LT.STRIP_PILE_R, LT.STRIP_PILE_STACK)):
        # `placed` holds each centre's (x, y) as the very floats its QPointF stores: the same
        # distances as reading them back through x() / y(), without ~6 M Qt calls a run.
        centres, piles, placed = {}, {}, []
        for i in order:
            m = strip.marks[i]
            x = left + width + gutter if m.behind else left + m.x * width
            if not m.behind and not m.level:
                x = max(x, band.right() + r)

            def clear(lv, x=x, r=r, placed=placed):
                y = mid + lv * 2 * r
                return min((math.hypot(cx - x, cy - y) for cx, cy in placed), default=math.inf)
            lv = next((lv for lv in stack if clear(lv) >= 2 * r - 1e-9), None)
            if lv is None:
                lv = max(stack, key=clear)
                piles[i] = ()
            centres[i] = QPointF(x, mid + lv * 2 * r)
            placed.append((centres[i].x(), centres[i].y()))
        lay = LT.StripLayout(band, typical, [(m, centres[i]) for i, m in enumerate(strip.marks)],
                             r, piles)
        if not piles:
            break
    return LT.StripLayout(lay.band, lay.typical, lay.marks, lay.r,
                          {strip.marks[i].lap_id: lay.pile_at(lay.marks[i][1],
                                                              strip.marks[i].lap_id)
                           for i in lay.piles})


def test_the_windowed_dot_search_places_every_dot_where_the_full_search_did():
    """Bit for bit, piles included: the demo, and synthetic 60- and 70-lap sessions (which pile at
    the narrow widths), at the widths the strip takes, at the cell's origin and off it."""
    from PySide6.QtCore import QRectF

    from studio.lap_table import STRIP_MAX_PX, STRIP_MIN_PX, strip_geometry
    sessions = [_demo_session().quickest_passes(), _sixty_lap_passes(),
                _sixty_lap_passes(seed=3, laps=70)]
    piled = 0
    for qps in sessions:
        for p in qps.passes:
            s = stats.pass_strip(p, qps.level_s)
            for w in (STRIP_MIN_PX, 75, 76, 92, 93, 131, STRIP_MAX_PX):
                for rect in (QRectF(0, 0, w, theme.GRID_ROW_H),
                             QRectF(517, 233, w - 1, theme.GRID_ROW_H - 1)):
                    got = strip_geometry(s, rect)
                    assert _flat(got) == _flat(_full_search_strip_geometry(s, rect)), (p.cid, w)
                    piled += got.piled
    assert piled, "the synthetic sessions reach the pile path"


def _strip_cache_is_fresh(q):
    """Every layout the strip delegate holds is of a strip a row shows NOW and equals a fresh
    `strip_geometry` at its size, and each row's painted size is among them."""
    from PySide6.QtCore import QRectF

    from studio.lap_table import QUICKEST_STRIP_COL, STRIP_ROLE, strip_geometry
    t, d = q.table, q.strip_delegate
    strips = [data[0] for r in range(t.rowCount())
              if (data := t.item(r, QUICKEST_STRIP_COL).data(STRIP_ROLE))]
    assert strips
    for s, sizes in d._layouts.values():
        assert any(s is x for x in strips), "a layout of a strip no row shows any more"
        for (w, h), lay in sizes.items():
            assert _flat(lay) == _flat(strip_geometry(s, QRectF(0, 0, w, h))), (w, h)
    grid = 1 if t.showGrid() else 0
    painted = (t.columnWidth(QUICKEST_STRIP_COL) - grid, t.rowHeight(0) - grid)
    for s in strips:
        assert painted in d._layouts[id(s)][1], (painted, list(d._layouts[id(s)][1]))


def _hover_strips(q):
    """A hover over every strip cell (its tip uses the cached layout too); returns the tips."""
    from PySide6.QtCore import QPoint
    from PySide6.QtGui import QHelpEvent

    from studio import lap_table
    from studio.lap_table import QUICKEST_STRIP_COL
    t, shown = q.table, []
    saved = lap_table.QToolTip.showText
    lap_table.QToolTip.showText = staticmethod(lambda _p, text, *_a: shown.append(text))
    try:
        for r in range(t.rowCount()):
            rect = t.visualRect(t.model().index(r, QUICKEST_STRIP_COL))
            pos = QPoint(rect.left() + 9, rect.center().y())
            QApplication.sendEvent(t.viewport(), QHelpEvent(QHelpEvent.ToolTip, pos,
                                                            t.viewport().mapToGlobal(pos)))
    finally:
        lap_table.QToolTip.showText = saved
    return shown


def test_an_unchanged_table_repaints_its_strips_without_laying_them_out_again():
    """The hard gate: repaints and hovers of an unchanged table compute no layout; a new width
    computes each row's once more, and what is held is always a fresh computation's equal."""
    from studio.lap_table import QUICKEST_STRIP_COL
    prefs.set_corners_view("quickest")
    win = _window()
    try:
        q = _strip_table(win, 1440, 900)
        t, d = q.table, q.strip_delegate
        assert not t.isColumnHidden(QUICKEST_STRIP_COL)
        t.viewport().repaint()
        _strip_cache_is_fresh(q)
        laid, painted = d.layouts, d.paints
        for _ in range(3):
            t.viewport().repaint()
        assert len(_hover_strips(q)) == t.rowCount() == 7
        q._strip_words_at_width()
        assert d.paints >= painted + 3 * 7, (painted, d.paints)
        assert d.layouts == laid, f"an unchanged table laid out {d.layouts - laid} strips again"
        # a narrower window narrows the strip: each row is laid out at the new width, once
        wide = t.columnWidth(QUICKEST_STRIP_COL)
        q = _strip_table(win, 1280, 800)
        assert t.columnWidth(QUICKEST_STRIP_COL) != wide and not t.isColumnHidden(
            QUICKEST_STRIP_COL)
        t.viewport().repaint()
        _strip_cache_is_fresh(q)
        assert d.layouts > laid
        laid = d.layouts
        t.viewport().repaint()
        _hover_strips(q)
        assert d.layouts == laid
    finally:
        _close(win)
        prefs.set_corners_view("lap")


def test_a_resegment_a_line_edit_and_a_reload_lay_the_strips_out_afresh():
    """Every rebuild path drops the layouts of strips no row shows any more, and what each row
    then paints is a fresh computation's equal."""
    from studio.lap_table import QUICKEST_STRIP_COL, STRIP_ROLE
    prefs.set_corners_view("quickest")
    win = _window()
    try:
        q = _strip_table(win, 1440, 900, maximised=True)
        t, view, s = q.table, win.view, win.session
        t.viewport().repaint()
        _strip_cache_is_fresh(q)
        before = t.item(2, QUICKEST_STRIP_COL).data(STRIP_ROLE)[0]
        # a re-segment (here: lap 12 left out of the counted laps, as an exclusion does)
        orig = s.consistency_lap_ids
        s.consistency_lap_ids = lambda orig=orig: [i for i in orig() if i != 12]
        try:
            view.rebuild_derived_views()
            _settle()
            assert t.item(2, QUICKEST_STRIP_COL).data(STRIP_ROLE)[0] is not before
            t.viewport().repaint()
            _strip_cache_is_fresh(q)
        finally:
            s.consistency_lap_ids = orig
        # a sector-line edit, through the map's own signal (its sidecar write stubbed), from
        # three lines mid-straight (test_quickest_sectors' placement)
        truth = _DEMO["truth"]
        start, _ = s.timing_lines_latlon()
        assert s.apply_timing_lines_latlon(start, [truth.line_at(sum(truth.circuit.straights[j]) / 2)
                                                   for j in (1, 3, 5)], confirmed=True)
        view.rebuild_derived_views()
        _settle()
        view._save_sidecar = lambda: None
        view.map.timing_lines_changed.emit(s.start_line, list(s.sector_lines)[:2])
        _settle()
        assert q.sectors is not None and t.rowCount() == 10
        t.viewport().repaint()
        _strip_cache_is_fresh(q)
        # a reload: a new view, a new table, its own layouts
        old = win.view
        win._load(list(win._paths))
        deadline = time.time() + 60
        while (win.view is old or win.view is None) and time.time() < deadline:
            _settle(0.02)
        q = _strip_table(win, 1440, 900, maximised=True)
        assert q.strip_delegate is not old.corners_page.quickest.strip_delegate
        q.table.viewport().repaint()
        _strip_cache_is_fresh(q)
    finally:
        _close(win)
        prefs.set_corners_view("lap")


def _render_strip(delegate, table, row, at):
    """Paint strip cell `row` through `delegate` at `at` (a QPoint) with the table's own cell
    size, into a transparent image; returns the cell's pixels."""
    from PySide6.QtCore import QRect
    from PySide6.QtGui import QImage, QPainter
    from PySide6.QtWidgets import QStyle, QStyleOptionViewItem

    from studio.lap_table import QUICKEST_STRIP_COL
    grid = 1 if table.showGrid() else 0
    w = table.columnWidth(QUICKEST_STRIP_COL) - grid
    h = table.rowHeight(row) - grid
    img = QImage(at.x() + w, at.y() + h, QImage.Format_ARGB32)
    img.fill(0)
    opt = QStyleOptionViewItem()
    opt.initFrom(table.viewport())
    opt.state &= ~QStyle.State_HasFocus
    opt.rect = QRect(at.x(), at.y(), w, h)
    opt.widget = table
    p = QPainter(img)
    delegate.paint(p, opt, table.model().index(row, QUICKEST_STRIP_COL))
    p.end()
    return img.copy(opt.rect)


def test_a_cached_strip_paints_the_same_pixels_as_one_laid_out_afresh():
    """At 1280×800 and 1440×900 docked: every demo row painted where the table puts it, from the
    cached cell-local layout (twice: the second paint is all cache), equals the uncached path —
    laid out afresh in the cell's own rect in the viewport and drawn untranslated, as every paint
    was before the cache. The ringed lap and the lone quickest's purple included."""
    from PySide6.QtCore import QPoint, QRectF
    from PySide6.QtWidgets import QStyledItemDelegate

    from studio.lap_table import (
        QUICKEST_STRIP_COL,
        STRIP_PLAYING_ROLE,
        STRIP_ROLE,
        _PassStripDelegate,
        paint_group_rule,
        strip_geometry,
    )

    class Fresh(_PassStripDelegate):
        def paint(self, painter, option, index):
            QStyledItemDelegate.paint(self, painter, option, index)
            paint_group_rule(painter, option, index)
            strip, star_lap = index.data(STRIP_ROLE)
            rect = QRectF(option.rect)
            painter.save()
            painter.setClipRect(option.rect)
            self.draw(painter, strip_geometry(strip, rect), rect, star_lap,
                      index.data(STRIP_PLAYING_ROLE))
            painter.restore()

    prefs.set_corners_view("quickest")
    win = _window()
    try:
        for size in ((1280, 800), (1440, 900)):
            q = _strip_table(win, *size)
            t = q.table
            q._cycle, q._running = (3, 1), True    # C3 cycled: its strip rings lap 6
            q._paint_playing()
            assert not t.isColumnHidden(QUICKEST_STRIP_COL)
            fresh = Fresh(t)
            for r in range(t.rowCount()):
                at = t.visualRect(t.model().index(r, QUICKEST_STRIP_COL)).topLeft() + QPoint(3, 5)
                _render_strip(q.strip_delegate, t, r, at)
                laid = q.strip_delegate.layouts
                cached = _render_strip(q.strip_delegate, t, r, at)
                assert q.strip_delegate.layouts == laid
                assert cached == _render_strip(fresh, t, r, at), (size, r)
            q._cycle, q._running = None, False
            q._paint_playing()
    finally:
        _close(win)
        prefs.set_corners_view("lap")


def test_seventy_laps_repaint_the_table_without_laying_a_strip_out():
    """A 70-lap session (synthetic) at 1440×900: once laid out, a repaint of the whole table lays
    out no strip — on main every repaint redid seven O(laps²) layouts, 65-85 ms. The counter is the
    gate; the time bound is its back-up against a per-repaint cost the counter cannot see.

    What the bound is FOR: a cost paid on EVERY repaint, like the one #648 removed. Planted again
    (each strip laid out on every paint with the pre-#648 full search) it measured 34.6-37.7 ms on
    every sample on an M-series Mac, against 3.5-4.8 ms today; a cached layout lost with today's
    windowed search measured 23.2-27.2 ms (its margin is thin: ~3 ms). A cost like that raises every sample, so the FASTEST
    of the seven still exceeds 20 ms: both fail. A scheduler stall on a loaded runner raises only
    some: CI failed a median < 30 ms bound twice, last on [9.6, 141.5, 40.4, 57.8, 18.9, 10.8,
    31.4] (median 31.4, fastest 9.6). So the bound is on the minimum, at 20 ms.

    What it no longer catches: a regression that slows only SOME repaints. Every other repaint
    ([34.4, 7.1, 33.5, 6.8, 34.5, 7.4, 34.3]) and a cost growing with each repaint ([88.1, 106.8,
    131.3, 139.9, 5.7, 26.6, 48.1]) failed the median and pass the minimum; no order statistic
    of seven tells them from CI's stall. The counter still pins that no repaint lays a strip
    out. The risk the other way: a runner so loaded that even its fastest repaint of the seven
    exceeds 20 ms (the worst minimum seen in CI is 9.6) fails it."""
    from studio.lap_table import QUICKEST_STRIP_COL, STRIP_ROLE
    many = _sixty_lap_passes(seed=3, laps=70)
    prefs.set_corners_view("quickest")
    win = _window()
    try:
        q = _strip_table(win, 1440, 900)
        saved = win.session.quickest_passes
        win.session.quickest_passes = lambda: many
        try:
            q.refresh()
            _settle(0.1)
            t, d = q.table, q.strip_delegate
            assert not t.isColumnHidden(QUICKEST_STRIP_COL)
            assert len(t.item(0, QUICKEST_STRIP_COL).data(STRIP_ROLE)[0].marks) == 70
            t.viewport().repaint()
            _strip_cache_is_fresh(q)
            laid, painted = d.layouts, d.paints
            ms = []
            for _ in range(7):
                _APP.processEvents()
                t0 = time.perf_counter()
                t.viewport().repaint()
                ms.append((time.perf_counter() - t0) * 1e3)
            assert d.paints - painted == 7 * 7 and d.layouts == laid, (d.paints, d.layouts)
            print("70-lap full-table repaint, ms", [round(m, 1) for m in ms])
            assert min(ms) < 20, ms  # a per-repaint cost raises every sample; a stall, some
        finally:
            win.session.quickest_passes = saved
    finally:
        _close(win)
        prefs.set_corners_view("lap")


def test_a_click_on_the_strip_plays_the_row_and_a_tie_is_never_called_the_quickest():
    from PySide6.QtCore import QPoint, QRectF
    from PySide6.QtGui import QHelpEvent

    from studio import lap_table
    from studio.lap_table import QUICKEST_STRIP_COL, STRIP_ROLE, strip_geometry
    prefs.set_corners_view("quickest")
    win = _window()
    try:
        q = _strip_table(win, 1440, 900)
        t = q.table
        plays = _record_plays(win.view)
        _click(t, 2, QUICKEST_STRIP_COL)                 # a REAL click on C3's strip
        assert plays and plays[-1] == win.session.corners.pass_clip(12, 3), plays
        # hover C2's quickest (lap 7): a tie of 12, so "level", never "the quickest"
        rect = t.visualRect(t.model().index(1, QUICKEST_STRIP_COL))
        lay = strip_geometry(t.item(1, QUICKEST_STRIP_COL).data(STRIP_ROLE)[0], QRectF(rect))
        c = next(c for m, c in lay.marks if m.lap_id == 6)
        shown = []
        saved = lap_table.QToolTip.showText
        lap_table.QToolTip.showText = staticmethod(lambda _p, text, *_a: shown.append(text))
        try:
            pos = QPoint(round(c.x()), round(c.y()))
            QApplication.sendEvent(t.viewport(), QHelpEvent(QHelpEvent.ToolTip, pos,
                                                            t.viewport().mapToGlobal(pos)))
        finally:
            lap_table.QToolTip.showText = saved
        assert shown and shown[0].startswith(
            "Lap 7: 2.62 · the lap the Quickest column names; 11 more are level"), shown
        assert "· the quickest" not in shown[0], shown
    finally:
        _close(win)
        prefs.set_corners_view("lap")


# ------------------------------------------------------------------ this pass vs the typical pass
# (cool/compare-this-pass) "What did I do differently?" in one step: the pass being studied (pane
# A) beside the corner's typical pass (pane B) — Coaching's typical, the same `typical_pass_lap` —
# both from the lead-in, playing once, the charts and map on the corner. Offered only where the two
# printed times are not level under the timing step.


def test_the_typical_pass_is_coachings_and_level_pairs_are_not_offered():
    """Qt-free: `Session.pass_vs_typical` picks Coaching's typical lap (the same
    `CornerMatrix.typical_pass`, this lap where the best lap stands); 4 of the demo's 7 quickest
    passes clear the 0.07 s step against it — 2 once the quickest pass's luck is allowed for
    (`stats.quickest_luck_s`, cool/quickest-is-partly-luck); a lap whose pass IS the typical one
    says so."""
    s = _demo_session()
    tps = s.typical_passes()
    offered = []
    for q in s.quickest_passes().passes:
        v = s.pass_vs_typical(q.lap_id, q.cid)
        # the lap Coaching's Compare puts in pane A at every corner of the demo
        assert v.typical_lap_id == tps[q.cid].lap_id, (q.cid, v, tps[q.cid])
        assert v.typical_lap_id != q.lap_id and not v.is_typical
        if not v.level:
            offered.append(q.cid)
    assert offered == [1, 5], offered          # [1, 3, 5, 7] at the step alone
    c3 = s.pass_vs_typical(12, 3)
    assert (c3.typical_lap_id, round(c3.gap_s, 2)) == (0, 0.08) and c3.level, c3
    assert (c3.luck_s, c3.n) == (0.020, 14), c3        # 0.08 < 0.07 + 0.020
    # lap 4's C1 pass is the corner's typical one (Coaching compares it with the best lap's)
    assert tps[1].lap_id == 3 and s.pass_vs_typical(3, 1).is_typical


@_luck_free
def test_compare_this_pass_with_the_typical_pass_at_the_corner():
    prefs.set_corners_view("quickest")
    win = _window()
    try:
        view, s = win.view, win.session
        _record_plays(view)
        seeks = []
        real_seek_pane = view.video.seek_pane

        def seek_pane(side, t):
            seeks.append((side, t))
            real_seek_pane(side, t)
        view.video.seek_pane = seek_pane
        view.select_lap_tab(1)
        _settle()
        q = view.corners_page.quickest
        q.activate(q.row_of(3))                              # lap 13's C3, the quickest
        _settle()
        assert view.pass_subject() == (12, 3, "C3")
        # the right-click menu offers it beside Play / Export
        pos = q.table.visualRect(q.table.model().index(2, 1)).center()
        menu = view.pass_menu(view._quickest_menu_pass(q.table, pos))
        names = [a.text() for a in menu.actions()]
        assert names == ["Play this pass", "Export this pass…", "Compare with my typical pass"]
        assert menu.actions()[2].isEnabled()
        menu.actions()[2].trigger()
        _settle()
        v = s.pass_vs_typical(12, 3)
        assert view._comparing() and (view.compare.lap_a, view.compare.lap_b) == (12, 0)
        assert v.typical_lap_id == s.typical_passes()[3].lap_id, "Coaching's typical pass"
        clip_a, clip_b = s.corners.pass_clip(12, 3), s.corners.pass_clip(0, 3)
        assert seeks[-2:] == [(0, clip_a[0]), (1, clip_b[0])], seeks[-2:]
        assert view.video.pane.clip_end() == clip_a[1]
        assert view.video.secondary.clip_end() == clip_b[1]
        assert view.pass_zoomed() and _corner_framed(view, 3) and not view.map._view_fitted
        # the readouts count from the corner's entry, and the seam says so
        assert view.compare.pass_anchor() == "C3"
        # the pair named for the whole comparison (the status line expires in 6 s)
        assert view.video.seam.caption.text() == "lap 13 (2.32) vs typical lap 1 (2.40) · C3"
        msg = win.statusBar().currentMessage()
        assert msg == (f"Comparing lap 13 ({v.pass_s:.2f}) with your typical pass, lap 1 "
                       f"({v.typical_pass_s:.2f}): 0.08 s quicker through C3 as timed · C or Esc: "
                       "back to lap 13"), msg
        tip = view.video.seam.toolTip()
        assert "the difference between these two passes as timed" in tip, tip
        assert "partly luck" in tip and "Coloured only beyond timing precision" not in tip, tip
        assert "fastest" not in msg.lower()
        assert view.pass_subject() is None, "compare is not a pass: nothing stale to export"
        # Esc leaves it: lap 13 alone, the whole lap and track
        QTest.keyClick(win, Qt.Key_Escape)
        _settle()
        assert not view._comparing() and view.plots.selected_lap_ids() == [12]
        assert view.table.selected_lap_ids() == [12] and not view.pass_zoomed()
        assert view.compare.pass_anchor() is None
    finally:
        _close(win)
        prefs.set_corners_view("lap")


@_luck_free
def test_level_or_typical_passes_are_not_compared_and_say_why():
    prefs.set_corners_view("quickest")
    win = _window()
    try:
        view = win.view
        _record_plays(view)
        view.select_lap_tab(1)
        _settle()
        q = view.corners_page.quickest
        pos = q.table.visualRect(q.table.model().index(1, 1)).center()      # C2: level
        compare = view.pass_menu(view._quickest_menu_pass(q.table, pos)).actions()[2]
        assert not compare.isEnabled()
        assert compare.toolTip() == ("Lap 7's pass through C2 is within 0.07 s of your typical "
                                     "pass as timed"), compare.toolTip()
        assert not view.compare_pass_with_typical(6, 2) and not view._comparing()
        assert "within 0.07 s of your typical pass" in win.statusBar().currentMessage()
        assert not view.compare_pass_with_typical(3, 1)                     # lap 4 IS C1's typical
        assert "is your typical pass through C1" in win.statusBar().currentMessage()
        # ⌘K: no compare row while a level pass is studied, one while C3's quickest is
        q.activate(q.row_of(2))
        _settle()
        assert not [t for t, _c in win.quickest_pass_commands() if t.startswith("Compare")]
        q.activate(q.row_of(3))
        _settle()
        rows = {t: c for t, c in win.quickest_pass_commands() if t.startswith("Compare")}
        assert list(rows) == ["Compare lap 13 through C3 with typical lap 1"], list(rows)
        rows["Compare lap 13 through C3 with typical lap 1"]()
        _settle()
        assert view._comparing() and (view.compare.lap_a, view.compare.lap_b) == (12, 0)
        # C leaves it (C keeps its meaning): back to lap 13 alone
        win.toggle_compare()
        _settle()
        assert not view._comparing() and view.plots.selected_lap_ids() == [12]
        # a lap pick leaves it and the PICK stands
        rows = {t: c for t, c in win.quickest_pass_commands() if t.startswith("Compare")}
        assert rows == {}, "the pass was left with the compare"
        assert view.compare_pass_with_typical(12, 3)
        view.table.laps_selected.emit([4])
        _settle()
        assert not view._comparing() and view.plots.selected_lap_ids() == [4]
    finally:
        _close(win)
        prefs.set_corners_view("lap")


def test_a_coaching_compare_counts_from_the_corner_and_jump_says_how_its_pass_stands():
    win = _window()
    try:
        view, s = win.view, win.session
        tp = s.typical_passes()[1]
        assert view.compare_at_corner(tp, "+0.36 s")
        _settle()
        assert view.compare.pass_anchor() == "C1"
        assert view.video.seam.caption.text() == (
            f"lap 4 ({tp.pass_s:.2f}) vs best lap 13 ({tp.best_pass_s:.2f}) · C1")
        view.video.compare_btn.click()
        _settle()
        # Jump shows the BEST lap's pass, which is not always a good one there: it says how it
        # stands. The demo's C5 (discovery 6: best lap 3.615 vs typical 3.605, quickest 3.522)
        # is LEVEL with the typical at print — 3.61 and 3.61 — not "slower" as the raw figures read;
        # C1's best-lap pass is quicker than the typical one by 0.36 s
        v5 = s.pass_vs_typical(12, 5)
        assert v5.level and win._jump_pass_clause(12, 5, "C5") == (
            f"; its C5 pass ({v5.pass_s:.2f}) is level with your typical pass (lap "
            f"{v5.typical_lap_id + 1}, {v5.typical_pass_s:.2f})")
        v1 = s.pass_vs_typical(12, 1)
        assert v1.gap_s > 0 and not v1.level
        assert win._jump_pass_clause(12, 1, "C1").startswith(
            f"; its C1 pass ({v1.pass_s:.2f}) is quicker than your typical pass (lap 4, ")
        assert win._jump_pass_clause(3, 1, "C1") == (
            f"; its C1 pass ({s.pass_vs_typical(3, 1).pass_s:.2f}) is your typical pass there")
        # Level only through the quickest pass's luck (the demo's C3): the typical pass's lap and
        # time sit beside "your typical pass", not after the luck clause (0.21.0 QA: "(lap 1, 2.40)"
        # trailed it), and the whole Jump line fits the 1440 px status bar it is read on.
        v3 = s.pass_vs_typical(12, 3)
        assert v3.level and v3.luck_s > 0 and not stats.is_level(v3.gap_s, v3.level_s)
        bound = stats.with_luck(v3.level_s, v3.luck_s)
        assert win._jump_pass_clause(12, 3, "C3") == (
            f"; its C3 pass ({v3.pass_s:.2f}) is level with your typical pass (lap "
            f"{v3.typical_lap_id + 1}, {v3.typical_pass_s:.2f}) within {bound:.3f} s, the step "
            f"plus luck for the quickest of {v3.n} passes")
        win._jump_to_opportunity(3, 0.0)
        _settle()
        msg = win.statusBar().currentMessage()
        assert msg.endswith(win._jump_pass_clause(12, 3, "C3")), msg
        from PySide6.QtGui import QFontMetrics
        assert QFontMetrics(win.statusBar().font()).horizontalAdvance(msg) < 1200, msg
    finally:
        _close(win)


# ---------------------------------------------- review round 1 (#626): the corner readout rule


def _panes_at(view, t_a, t_b):
    """Put the two compare panes at telemetry times (t_a, t_b), as playing panes report them, and
    run the compare tick: (seam text, pane A badge, pane B badge, seam caption)."""
    view.video.pane.current_global_time = lambda: t_a
    view.video.secondary.current_global_time = lambda: t_b
    view.compare._compare_last_t = None
    view.compare.tick()
    v = view.video
    return (v.seam.value.text(), v._cell_a.badge.text(), v._cell_b.badge.text(),
            v.seam.caption.text())


def _edges(s, lap, cid):
    c = s.corners
    return (c.corner_edge_media_time(lap, cid, "enter"), c.corner_edge_media_time(lap, cid, "exit"),
            c.pass_clip(lap, cid))


def _check_corner_readout(view, s, a, b, cid, held, caption, held_neutral=False):
    """The readout rule through one corner compare of lap `a` (pane A) with lap `b` (pane B).
    `held_neutral`: a "Compare with my typical pass", whose held gap is printed as measured but
    never coloured nor arrowed (`PassAnchor.held_neutral`); otherwise coloured as before."""
    from studio import theme
    from studio.library import within_timing_precision
    ea, xa, ca = _edges(s, a, cid)
    eb, xb, cb = _edges(s, b, cid)
    # the lead-in: no number, the corner still named
    seam, ba, bb, cap = _panes_at(view, ca[0] + 0.05, cb[0] + 0.05)
    assert (seam, ba, bb) == ("Δ —", "Δ —", "Δ —"), (seam, ba, bb)
    assert cap == caption, cap
    # the entry: zero, neutral
    seam, ba, bb, _ = _panes_at(view, ea, eb)
    assert "0.00" in seam and "0.00" in ba and "0.00" in bb, (seam, ba, bb)
    # inside: a number
    seam, ba, bb, _ = _panes_at(view, (ea + xa) / 2, (eb + xb) / 2)
    assert "—" not in seam and "—" not in ba, (seam, ba)
    # after the exit (the tail, then both paused at their clip ends): HELD at the passes' printed
    # gap, the gap the status line names; pane B mirrors it
    for ta, tb in ((xa + 0.2, xb + 0.2), (ca[1] + 0.03, cb[1] + 0.05)):
        seam, ba, bb, _ = _panes_at(view, ta, tb)
        colours = (view.video._cell_a._badge_colour, view.video._cell_b._badge_colour,
                   view.video.seam.value.colour())
        if held_neutral:
            assert ba == theme.format_delta_run(held, arrow=False), (ba, held)
            assert bb == theme.format_delta_run(-held, arrow=False), (bb, held)
            assert seam == theme.format_delta_run(held, arrow=False), (seam, held)
            assert colours == (None, None, None), colours
            continue
        assert ba == theme.format_delta_run(held), (ba, held)
        assert bb == theme.format_delta_run(-held), (bb, held)
        arrow = not within_timing_precision(held)
        assert seam == theme.format_delta_run(held, arrow=arrow), (seam, held)
        assert colours[:2] == (theme.delta_colour(held), theme.delta_colour(-held)), colours
    assert view.compare.pass_anchor() == f"C{cid}"
    # a pane scrubbed out of its clip: the whole lap's Δ again, under the plain caption
    t_out = ca[1] + 10.0                         # ten seconds on, still on lap a, far past C#
    seam, ba, _bb, cap = _panes_at(view, t_out, xb + 0.2)
    assert view.compare.pass_anchor() is None
    assert cap == f"lap {a + 1} vs lap {b + 1}", cap
    assert ba == theme.format_delta_run(s.delta_between(a, b, t_out)), ba


def test_the_corner_readout_is_blank_before_the_entry_live_inside_and_held_after():
    """#626 review P1: the anchored readout was subtracted everywhere — before the corner, after
    it, and after a scrub to the other end of the lap ("lap 6 vs lap 9 · from C5 entry −0.67 s ▲"
    in green for a pass 2.84 s SLOWER). The rule (`compare_controller.PassAnchor`), for this
    compare and for Coaching's Compare, which share it."""
    from studio.stats import printed_gap_s
    win = _window()
    try:
        view, s = win.view, win.session
        _record_plays(view)
        assert view.compare_pass_with_typical(5, 5)                   # lap 6's spin at C5
        _settle()
        v = s.pass_vs_typical(5, 5)
        assert -v.gap_s == printed_gap_s(v.pass_s, v.typical_pass_s) == 2.84
        _check_corner_readout(view, s, 5, 8, 5, 2.84,
                              "lap 6 (6.45) vs typical lap 9 (3.61) · C5", held_neutral=True)
        assert not view._comparing() or view.compare.pass_anchor() is None
        view.video.compare_btn.click() if view._comparing() else None
        _settle()
        # the Coaching Compare: the typical lap (pane A) against the best lap (pane B) at C1. Its
        # held gap is neutral too (DECISIONS §21 open item): the best lap's pass on a row ranked
        # by that loss is partly luck — on habit-free seeds 1-8, 8 of the 12 gaps the seam would
        # have coloured were truly under the step (studio/dev/probes/coaching_compare_held_gap)
        tp = s.typical_passes()[1]
        assert view.compare_at_corner(tp, "+0.36 s")
        _settle()
        held = printed_gap_s(tp.pass_s, tp.best_pass_s)
        assert abs(held) >= 0.07, "C1's held gap is past the step: it was coloured before"
        tip = view.video.seam.toolTip()
        assert "as timed" in tip and "your best lap's) is partly luck" in tip, tip
        _check_corner_readout(view, s, tp.lap_id, tp.best_lap_id, 1, held,
                              f"lap 4 ({tp.pass_s:.2f}) vs best lap 13 ({tp.best_pass_s:.2f}) · C1",
                              held_neutral=True)
        # ...while a plain C compare keeps the colour rule
        view.video.compare_btn.click()
        _settle()
        win.toggle_compare()
        _settle()
        assert view._comparing() and view.compare.pass_anchor() is None
        assert "Coloured only beyond timing precision" in view.video.seam.toolTip()
    finally:
        _close(win)


@_luck_free
def test_the_held_gap_is_the_status_lines_gap_for_every_offered_pair():
    from studio.stats import printed_gap_s
    win = _window()
    try:
        view, s = win.view, win.session
        _record_plays(view)
        m = s.corner_matrix()
        offered = 0
        for lap in m.lap_ids:
            for cid in m.cids:
                if view.typical_compare_refusal(lap, cid) is not None:
                    continue
                v = s.pass_vs_typical(lap, cid)
                assert view.compare_pass_with_typical(lap, cid)
                held = view.compare._anchor.sides[0][5]
                said = win.statusBar().currentMessage()
                way = "slower" if held > 0 else "quicker"
                assert f": {abs(held):.2f} s {way} through C{cid}" in said, (lap, cid, held, said)
                assert held == printed_gap_s(v.pass_s, v.typical_pass_s) == -v.gap_s
                offered += 1
        assert offered >= 17, offered
    finally:
        _close(win)


@_luck_free
def test_leaving_a_corner_compare_any_way_clears_it_and_its_status():
    from studio.app import LOOP_OFF_IN_COMPARE
    prefs.set_corners_view("quickest")
    win = _window()
    try:
        view = win.view
        _record_plays(view)
        bar = win.statusBar()
        # Esc: the status line goes at once, not 6 s later
        assert view.compare_pass_with_typical(12, 3)
        QTest.keyClick(win, Qt.Key_Escape)
        _settle()
        assert not view._comparing() and bar.currentMessage() == ""
        # L in a corner compare loops the pair of passes, again stops it
        # (cool/loop-a-corner-in-two-panes; a whole-lap compare still says why not, below)
        assert view.compare_pass_with_typical(12, 3)
        win.toggle_pass_loop()
        assert view.compare.pair_looping() and view.video.loop_btn.isChecked()
        win.toggle_pass_loop()
        assert not view.compare.pair_looping() and not view.video.loop_btn.isChecked()
        # a pane repoint is not "this corner" any more (M4): the anchor and the state go
        view.compare.on_pane_repoint(1, 6)
        _settle()
        assert view.compare.pass_anchor() is None and view._corner_compare is None
        assert view.video.seam.caption.text() == "lap 13 vs lap 7"
        view.video.compare_btn.click()
        _settle()
        # left through a Quickest row (compare.exit, no compareToggled): nothing stale stays, so
        # Esc in a LATER plain compare does not "restore" the old lap
        assert view.compare_pass_with_typical(12, 3)
        view.select_lap_tab(1)
        _settle()
        view.corners_page.quickest.activate(4)
        _settle()
        assert not view._comparing() and view._corner_compare is None
        view.table.laps_selected.emit([3])
        _settle()
        win.toggle_compare()
        _settle()
        pair = (view.compare.lap_a, view.compare.lap_b)
        win.toggle_pass_loop()             # a whole-lap compare has no pass to loop: it says so
        assert bar.currentMessage() == LOOP_OFF_IN_COMPARE
        assert not view.compare.pair_looping() and not view.video.loop_btn.isVisible()
        QTest.keyClick(win, Qt.Key_Escape)
        _settle()
        assert view._comparing() and (view.compare.lap_a, view.compare.lap_b) == pair
        win.toggle_compare()
        _settle()
    finally:
        _close(win)
        prefs.set_corners_view("lap")


def test_c_keeps_its_whole_lap_meaning_while_a_pass_is_studied():
    """C and the Compare button are one action: a whole-lap compare from the start line, whatever
    is being studied (#626 review: mutant M8 survived)."""
    prefs.set_corners_view("quickest")
    win = _window()
    try:
        view = win.view
        _record_plays(view)
        view.select_lap_tab(1)
        _settle()
        view.corners_page.quickest.activate(2)            # lap 13's C3: offered against typical
        _settle()
        assert view.pass_subject() == (12, 3, "C3")
        win.toggle_compare()
        _settle()
        assert view._comparing() and view.compare.pass_anchor() is None
        assert getattr(view, "_corner_compare", None) is None
        assert view.video.seam.caption.text() == (
            f"lap {view.compare.lap_a + 1} vs lap {view.compare.lap_b + 1}")
        win.toggle_compare()
        _settle()
    finally:
        _close(win)
        prefs.set_corners_view("lap")




if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
        print("ok", t.__name__)
    print(f"\nALL {len(tests)} QUICKEST STRIP AND COMPARE TESTS PASSED")
