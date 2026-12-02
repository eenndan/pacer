"""The debrief's hero leads with its finding (cool/debrief-leads-with-finding).

WHY. The debrief is the first thing the demo shows, and its hero's left column held only BEST LAP,
the time, the caption and the speed key over ~186,000 px² of empty page at 1440x900, while the
page's finding — its first ranked row, "C1 · +0.36 s · 6 of 14 laps · carry more apex speed" and its
Jump — sat at 93.0 % of the page's height at 1280x800 and 93.8 % at 1440x900. The CTO ruled (the
owner left it a design question at 0.34.0) that the column's empty foot repeats that row, as a
default one constant reverses (`coaching_panel.HERO_LEADS_WITH_FINDING`).

What is pinned, on the real window over the three-habit demo circuit and on two synthetic sessions:
  1. NO NEW WORDS: the card's cells and sentence are the first ranked row's, character for
     character, with the row's colours and turn arrow — built by the row's own cell builders;
  2. THE SAME JUMP: the card's Jump emits what the row's does, and on the real window lands the
     same lap selection, tab and video seek;
  3. HONEST STATES: no card when nothing is ranked, on one lap, on no laps, and off the debrief;
  4. NOTHING ELSE MOVES: at 1100x900, 1280x800 and 1440x900 every other widget keeps its geometry
     and the window's pixels outside the card are identical with the card on and off; the card is
     left-aligned with the time and never reaches the map's box. (Off, the page was also compared
     with main's at those sizes and 2560x1400 outside this suite: byte-identical grabs.)
  5. TOO SHORT, NO CARD: the card shows exactly while the hero has room for all of it.

Run: python tests/test_debrief_leads_with_finding.py
"""
import os
import sys
import tempfile

import numpy as np

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from _qtapp import themed_app  # noqa: E402
from test_debrief_landing import _fresh_app_support, _open, _settle, _two_recordings  # noqa: E402

_APP = themed_app()

from studio import coaching as K  # noqa: E402
from studio import coaching_panel as CP  # noqa: E402
from studio import theme  # noqa: E402


def _window(size):
    from studio.app import StudioWindow
    os.environ.pop("PACER_DEMO_MP4", None)
    win = StudioWindow([])
    win.resize(*size)
    win.show()
    return win


def _close(win) -> None:
    win.close()
    win.deleteLater()
    _APP.processEvents()


def _row_matches_card(panel) -> None:
    """The card is row 0 in the row's own words, colours and arrow."""
    t, card = panel.table, panel.finding
    cells, sentence = card.texts()
    assert cells == [t.item(0, c).text() for c in range(3)], (cells, t.item(0, 0).text())
    opp = panel._all_rows[0]
    assert opp is panel._shortlist[0] and card.cid == opp.cid
    # The row's sentence as the row prints it beside "Done it?" (no count clause, no braking line).
    assert sentence == CP._reason_cell(opp, {}, panel._speed_unit, reach=False).text(), sentence
    if not t.isColumnHidden(CP._PANEL_COL_REACH):
        assert sentence == t.item(0, CP._PANEL_COL_REASON).text(), sentence
    for got, want in zip(card.cells._items, (t.item(0, c) for c in range(3)), strict=True):
        assert got.foreground().color() == want.foreground().color(), (got.text(), want.text())
        assert got.icon().isNull() == want.icon().isNull(), got.text()
        assert got.toolTip() == want.toolTip(), got.text()
    jump = card.jump
    assert jump.property("variant") == "primary" and jump.text() == "Jump"
    assert jump.accessibleName() == f"Jump to C{opp.cid}" and jump.accessibleDescription() == sentence
    assert jump.toolTip() == (f"{sentence}\n{CP._jump_tip(opp.cid)}" if card.is_compact()
                              else CP._jump_tip(opp.cid))


def _primaries(panel) -> list:
    """The amber buttons on the page (visible ones)."""
    from PySide6.QtWidgets import QPushButton
    return [b for b in panel.findChildren(QPushButton)
            if b.isVisibleTo(panel) and b.property("variant") == "primary"]


def _one_primary(panel) -> None:
    """ONE PRIMARY: the card's Jump while the card shows, else the first ranked row's."""
    row_jump = panel.table.cellWidget(0, CP._PANEL_COL_GO).jump
    want = panel.finding.jump if panel.finding.isVisibleTo(panel) else row_jump
    assert _primaries(panel) == [want], ([b.text() for b in _primaries(panel)],
                                         panel.finding.isVisibleTo(panel))


def _others(win, card) -> dict:
    """Every visible widget's window geometry except the card's own subtree."""
    from PySide6.QtCore import QPoint
    from PySide6.QtWidgets import QWidget
    out = {}
    for i, w in enumerate(win.findChildren(QWidget)):
        if w is card or card.isAncestorOf(w) or not w.isVisible():
            continue
        p = w.mapTo(win, QPoint(0, 0))
        out[(i, type(w).__name__, w.objectName())] = (p.x(), p.y(), w.width(), w.height())
    return out


def _pixels(win) -> np.ndarray:
    from PySide6.QtGui import QImage
    img = win.grab().toImage().convertToFormat(QImage.Format_RGBA8888)
    return np.frombuffer(img.constBits(), np.uint8).reshape(img.height(), img.width(), 4).copy()


def test_the_card_is_the_first_ranked_row_and_moves_nothing_at_the_tuned_sizes():
    from PySide6.QtCore import QPoint, QRect
    with tempfile.TemporaryDirectory(prefix="lead_find_") as folder:
        a, _b = _two_recordings(folder)
        for size in ((1100, 900), (1280, 800), (1440, 900)):
            with _fresh_app_support():
                win = _window(size)
                try:
                    _open(win, a)
                    _settle(0.5)
                    panel = win.view.opportunities
                    hero, card = panel.hero, panel.finding
                    assert win.view.is_debrief() and hero.shows_picture(), size
                    assert not card.isHidden(), ("no card on the landing", size)
                    _row_matches_card(panel)
                    assert card.form() == "full", size
                    _one_primary(panel)
                    # Keyboard: a tab stop, and the page's first — before the row's own Jump.
                    from PySide6.QtCore import Qt
                    assert card.jump.focusPolicy() & Qt.TabFocus
                    chain, w = [], panel.nextInFocusChain()
                    while w is not panel and len(chain) < 2000:
                        chain.append(w)
                        w = w.nextInFocusChain()
                    row_jump = panel.table.cellWidget(0, CP._PANEL_COL_GO).jump
                    stops = [x for x in chain if panel.isAncestorOf(x) and x.isVisible()
                             and x.focusPolicy() & Qt.TabFocus]
                    assert stops and stops[0] is card.jump and row_jump in stops, (
                        [type(x).__name__ + ":" + getattr(x, "text", lambda: "")() for x in stops])
                    # In the left column: left-aligned with the time, under the speed key, never
                    # into the map's box (which starts SPACE_2XL right of the column).
                    d = hero.data()
                    text_w, foot = hero._paint_text(None, d, theme.SPACE_L, hero.height())
                    g = card.geometry()
                    assert g.left() == theme.SPACE_L and g.top() > foot, (g, foot)
                    assert g.right() < theme.SPACE_L + text_w + theme.SPACE_2XL, (g, text_w)
                    assert g.bottom() <= hero.height() - theme.SPACE_L, (g, hero.height())
                    # The finding now sits in the page's top third (it sat at 93-94 %).
                    assert card.mapTo(panel, QPoint(0, 0)).y() < panel.height() / 3, size
                    # NOTHING ELSE MOVES: geometry and pixels with the card on vs off.
                    # The card, and the first row's Jump, which is amber exactly while the card is
                    # not there (one primary), are the only pixels that change.
                    masks = []
                    for w_ in (card, panel.table.cellWidget(0, CP._PANEL_COL_GO).jump):
                        at = w_.mapTo(win, QPoint(0, 0))
                        masks.append(QRect(at.x(), at.y(), w_.width(), w_.height()))
                    on_geo, on_px = _others(win, card), _pixels(win)
                    CP.HERO_LEADS_WITH_FINDING = False
                    try:
                        panel._sync_finding()
                        _settle(0.2)
                        assert card.isHidden() and card.cid is None, size
                        _one_primary(panel)
                        off_geo, off_px = _others(win, card), _pixels(win)
                    finally:
                        CP.HERO_LEADS_WITH_FINDING = True
                        panel._sync_finding()
                        _settle(0.2)
                    assert on_geo == off_geo, ("a widget moved with the card", size)
                    keep = np.ones(on_px.shape[:2], bool)
                    for mask in masks:
                        keep[mask.top():mask.bottom() + 1, mask.left():mask.right() + 1] = False
                    assert (on_px[keep] == off_px[keep]).all(), ("pixels changed off the card", size)
                    assert (on_px[~keep] != off_px[~keep]).any(), "the card painted nothing"
                    assert not card.isHidden(), "the card did not come back"
                    _one_primary(panel)
                    # The two forms' thresholds, as FINDING_*_MIN_HERO_PX state them (demo circuit,
                    # one-line cells and sentence).
                    room = hero.finding_room(theme.SPACE_L)
                    top = room.top()
                    needs = {}
                    for compact in (False, True):
                        card.set_compact(compact)
                        needs[compact] = top + card.heightForWidth(room.width()) + theme.SPACE_L
                    hero.place_finding()
                    assert (needs[False], needs[True]) == (CP.FINDING_FULL_MIN_HERO_PX,
                                                           CP.FINDING_COMPACT_MIN_HERO_PX), needs
                finally:
                    _close(win)
    print("ok the card is row 0 in its own words; nothing else moves at 1100x900/1280x800/1440x900")


def test_the_cards_jump_lands_what_the_rows_jump_lands():
    from PySide6.QtCore import Qt
    from PySide6.QtTest import QTest

    def landed(win, press) -> tuple:
        seeks, jumps = [], []
        v = win.view
        v.video.seek = lambda s, _f=v.video.seek: (seeks.append(round(float(s), 6)), _f(s))
        v.opportunities.jump_requested.connect(lambda c, e: jumps.append((c, round(e, 6))))
        press(v.opportunities)
        _settle(0.3)
        return (jumps, seeks, v.table.selected_lap_ids(), v.is_debrief(),
                v.tab_bar.currentIndex())

    with tempfile.TemporaryDirectory(prefix="lead_jump_") as folder:
        a, _b = _two_recordings(folder)
        results = []
        for press in (lambda p: QTest.mouseClick(p.finding.jump, Qt.LeftButton),
                      lambda p: QTest.mouseClick(p.table.cellWidget(0, CP._PANEL_COL_GO).jump,
                                                 Qt.LeftButton)):
            with _fresh_app_support():
                win = _window((1280, 800))
                try:
                    _open(win, a)
                    _settle(0.5)
                    assert win.view.is_debrief() and not win.view.opportunities.finding.isHidden()
                    results.append(landed(win, press))
                finally:
                    _close(win)
        card, row = results
        assert card == row, (card, row)
        assert card[0] and card[1] and not card[3], card   # it jumped, seeked, left the debrief
    print(f"ok the card's Jump lands what the row's does: {card[0]} -> seek {card[1]}")


# ------------------------------------------------------------------ synthetic sessions, no window
def _session(plan, *, at_best=2, slow=3):
    """A session double: the coaching rows `K.summarize` gives for `plan` (test_coaching's shapes)
    and the hero's accessors (test_coaching._hero_session's oval with C1 and C4)."""
    import test_coaching as TC
    corners = TC._corners(len(plan))
    best = [5.0 + j for j in range(len(plan))]
    times, lap_times = TC._plan_times(best, plan, at_best=at_best, slow=slow)
    o = K.summarize(corners, list(range(len(lap_times))), lap_times, times, best,
                    sigmas_by_cid={c.cid: 0.02 for c in corners})
    s = TC._hero_session(True)
    s.coaching_opportunities = lambda: o
    s.coaching_brake_direction = lambda: {}
    return s, o


def _debrief_panel(s, size=(1440, 900)):
    panel = CP.OpportunitiesPanel(s)
    panel.resize(*size)
    panel.set_debrief(True, None, [], saved=False)
    panel.show()
    _settle(0.3)
    return panel


def test_two_synthetic_sessions_card_text_and_jump_are_the_rows():
    from PySide6.QtCore import Qt
    from PySide6.QtTest import QTest
    for plan in ([0.30, 0.20, 0.10], [0.04, 0.25, 0.12, 0.0]):
        s, o = _session(plan)
        panel = _debrief_panel(s)
        try:
            assert K.shortlist(o), plan
            assert not panel.finding.isHidden(), ("no card", plan, panel.hero.height())
            _row_matches_card(panel)
            got = []
            panel.jump_requested.connect(lambda c, e, g=got: g.append((c, e)))
            QTest.mouseClick(panel.finding.jump, Qt.LeftButton)
            QTest.mouseClick(panel.table.cellWidget(0, CP._PANEL_COL_GO).jump, Qt.LeftButton)
            assert len(got) == 2 and got[0] == got[1], got
            assert got[0] == (o.rows[0].cid, float(o.rows[0].entry_dist)), got
        finally:
            panel.close()
            panel.deleteLater()
            _APP.processEvents()
    print("ok two synthetic sessions: card == row 0, the two Jumps emit the same (cid, entry)")


def test_no_card_when_nothing_is_ranked_on_one_lap_on_no_laps_or_off_the_debrief():
    cases = {
        "nothing ranked (only the best lap reached its pace)": _session(
            [0.30, 0.20], at_best=1, slow=3),
        "every corner level": _session([0.0, 0.0, 0.0]),
        "one lap": _session([0.30, 0.20], at_best=1, slow=0),
    }
    s0, _o0 = _session([0.30, 0.20])
    empty = K.summarize([], [], [], [], [], sigmas_by_cid={})     # zero laps
    s0.coaching_opportunities = lambda: empty
    cases["no laps"] = (s0, empty)
    for name, (s, o) in cases.items():
        panel = _debrief_panel(s)
        try:
            assert not K.shortlist(o), (name, K.shortlist(o))
            assert panel.finding_opp() is None and panel.finding.cid is None, name
            assert panel.finding.isHidden(), name
        finally:
            panel.close()
            panel.deleteLater()
            _APP.processEvents()
    # A ranked session off the debrief: the ordinary page has no hero and no card.
    s, _o = _session([0.30, 0.20, 0.10])
    panel = _debrief_panel(s)
    try:
        assert not panel.finding.isHidden()
        panel.set_debrief(False)
        _settle(0.2)
        assert panel.finding.isHidden() and panel.finding.cid is None
        # ...and a row whose count reads "level" never reaches the card, even leading the list.
        panel.set_debrief(True, None, [], saved=False)
        keep = K.done_it_text
        K.done_it_text = lambda _opp: K.DONE_IT_LEVEL
        try:
            panel._sync_finding()
            assert panel.finding_opp() is None and panel.finding.isHidden()
        finally:
            K.done_it_text = keep
            panel._sync_finding()
    finally:
        panel.close()
        panel.deleteLater()
        _APP.processEvents()
    print(f"ok no card: {', '.join(cases)}, and off the debrief")


def _expected_form(hero, card) -> str:
    """The first of FINDING_FORMS whose card fits whole in its room, measured independently."""
    keep = card.is_compact()
    try:
        for compact, gap in CP.FINDING_FORMS:
            room = hero.finding_room(gap)
            if room is None or card.min_width() > room.width():
                return "none"
            card.set_compact(compact)
            if card.heightForWidth(room.width()) <= room.height():
                return "compact" if compact else "full"
        return "none"
    finally:
        card.set_compact(keep)


def test_the_card_degrades_to_compact_then_hides_and_one_primary_follows_it_both_ways():
    """The hero tries the full card SPACE_2XL under the key, then SPACE_L under it, then the compact
    card (cells and Jump, the sentence on the Jump's hover), then none; at every height exactly one
    Jump on the page is amber — the card's while it shows, else the first row's — and the same
    holds swept back up and after a refresh."""
    s, _o = _session([0.30, 0.20, 0.10])
    panel = _debrief_panel(s, (1280, 740))
    try:
        hero, card = panel.hero, panel.finding
        seen = []
        for h in range(740, 450, -10):          # 29 heights
            panel.resize(1280, h)
            _settle(0.1)
            form = card.form() if card.isVisibleTo(panel) else "none"
            if not hero.isHidden():
                assert form == _expected_form(hero, card), (h, hero.height(), form)
            if form != "none":
                assert card.geometry().bottom() <= hero.height() - theme.SPACE_L, (h, card.geometry())
                _row_matches_card(panel)
            _one_primary(panel)
            if not seen or seen[-1] != form:
                seen.append(form)
        assert seen == ["full", "compact", "none"], seen
        panel.resize(1280, 740)          # ...and back up
        _settle(0.2)
        assert card.isVisibleTo(panel) and card.form() == "full"
        _one_primary(panel)
        panel.refresh()
        _settle(0.2)
        assert card.isVisibleTo(panel) and card.form() == "full"
        _one_primary(panel)
    finally:
        panel.close()
        panel.deleteLater()
        _APP.processEvents()
    print(f"ok the card goes {' -> '.join(seen)} as the window shortens; one primary throughout")


def test_cells_too_wide_for_one_line_wrap_rather_than_hide_the_card():
    """An endurance-length session: "C14  +12.34 s  38 of 120 laps" is wider than the column, so
    the count drops to the next line — the card does not vanish."""
    plan = [0.0] * 13 + [12.34]
    s, _o = _session(plan, at_best=38, slow=82)
    panel = _debrief_panel(s)
    try:
        card = panel.finding
        assert card.isVisibleTo(panel), ("no card", panel.hero.height())
        cells, _sentence = card.texts()
        assert cells == ["C14", "+12.34 s", "38 of 120 laps"], cells
        _row_matches_card(panel)
        line = card.cells.sizeHint()
        assert line.width() > card.width(), ("the cells fit one line: nothing to wrap", line)
        assert card.cells.height() > line.height(), "the cells did not wrap"
        assert card.geometry().right() <= panel.hero.finding_room().right()
        _one_primary(panel)
    finally:
        panel.close()
        panel.deleteLater()
        _APP.processEvents()
    print("ok a 120-lap row's cells wrap in the column and the card stays")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} DEBRIEF-LEADS-WITH-FINDING TESTS PASSED")
