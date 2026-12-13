"""PB-toast hit targets + dismiss clock + WHERE THE CARD LANDS (QA sweep L10-07 · plan §C).

The "new personal best!" card (studio.overlays.PBToast) deletes itself after AUTO_DISMISS_MS, so
it is the one surface in the app where a small control and a running clock compound: two of its
three controls were sized by their QSS text padding alone (the ✕ at 20x19, the progression link
133x19) against the 24x24 pointer-target floor the QA sweep measures every clickable by, while the
sibling share button cleared it at 130x30 only because it carries variant="primary".

Pinned here:
  * all three controls clear MIN_HIT_PX in BOTH shapes of the card (with and without the share
    action, which is created only when its callback is injected) — measured on the real widget
    geometry after a real show + layout, with the real theme QSS supplying the padding;
  * the auto-dismiss HOLDS while the pointer is on the card and restarts on leave, so the card
    cannot vanish out from under a click;
  * the floor is additive: the wording, the callback routing and the dismiss-on-click behaviour
    are unchanged, and the flat buttons still take their focus cue (colour + underline, which the
    theme paints without touching geometry).

AND WHERE IT LANDS, which is the Phase-5 half. The card was placed top-centre of the WINDOW at a
fixed 16 px from its top edge — a rule from when the window was one picture rather than four
panels. Measured on the shipped app at 1440x900 that put it 36 px into the MAP panel's header
(over the word "MAP"), across all 32 px of the map's toolbar, and 20 px into the track; with the
lap panel maximized it sat on THAT header, cutting the "Dist (m)" column label in half. Every panel
now DECLARES its header height (theme.PANEL_HDR_H), so an overlay on one is not a near miss.

Pinned here: the card never intersects a PanelHeader or a PanelToolbar, at both shipped window
sizes, in the default grid AND with each of the four panels maximized; it sits inside the lap
panel's body when that panel is on screen; and it PAINTS ITS OWN CARD — the theme has drawn
#PBToast a background, an accent border and a radius since the moment shipped, and a bare QWidget
ignores all three without WA_StyledBackground.

Real widgets on the REAL theme (the QSS decides every pixel measured here), so run offscreen.
No pacer, no telemetry file.

Run: python tests/test_pb_toast.py
"""
import os
import sys

_REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, _REPO)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

# The anchoring tests build the REAL CentralView; PACER_NO_MEDIA must be set before studio imports
# (PlayerPane reads it once, at construction).
os.environ["PACER_NO_MEDIA"] = "1"
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from _qtapp import themed_app  # noqa: E402
from _qtwait import settle  # noqa: E402

_APP = themed_app()  # the toast's sizes come from the QSS padding — measure the SHIPPED font+theme

from PySide6.QtCore import QEvent, QObject, QPoint, QPointF, QRect, Qt  # noqa: E402
from PySide6.QtGui import QEnterEvent  # noqa: E402
from PySide6.QtWidgets import QApplication, QWidget  # noqa: E402

from studio import theme  # noqa: E402
from studio.overlays import PBToast  # noqa: E402

# The QA sweep's pointer-target floor, spelled out here rather than read off PBToast so the
# measurement is independent of the code under test (on main these assertions fail with the
# measured 20x19 / 133x19, not with an AttributeError).
_MIN_HIT = 24

_TITLE = "New personal best at Daytona MK!"
_BODY = "1:02.418 — 0.317 s faster than your previous best (12 Aug 2026)."


def _shown_toast(on_share=None, on_compare=None):
    """A real PBToast laid out over a real 1440x900 host, positioned by its own show_for()."""
    host = QWidget()
    host.resize(1440, 900)
    host.show()
    toast = PBToast(_TITLE, _BODY, on_progress=lambda: None, on_share=on_share, parent=host,
                    on_compare=on_compare)
    toast.show_for(host)
    _APP.processEvents()
    return host, toast


def _controls(toast):
    """(name, widget) for every button on the card — the set qa.interactives() measures."""
    return [(w.objectName(), w)
            for w in (toast.close_btn, toast.compare_btn, toast.share_btn, toast.link_btn)
            if w is not None]


def test_a_longer_body_widens_the_card_instead_of_growing_it():
    """Review F5 (cool/quicker-than-last-heat): the previous session's clause wrapped the body to a
    third line, and the card grew 14 px up into the lap rows (298x122 → 298x136 at 1280x800 and
    1440x900). The body widens within the anchor instead, so the card keeps its two-line height;
    a body that already fits keeps the card's width exactly."""
    body = ("Synthetic demo circuit — 0:45.395, 0.10 s faster than your previous best (0:45.500).")
    longer = body.rstrip(".") + " · 0.30 s quicker than your 11:40 session (0:45.700)."
    rects = []
    for text in (body, longer):
        host = QWidget()
        host.resize(1280, 800)
        host.show()
        toast = PBToast("New personal best!", text, on_progress=lambda: None,
                        on_share=lambda: None, parent=host, on_compare=lambda: None)
        toast.show_for(host)
        _APP.processEvents()
        rects.append(toast.geometry())
        toast.dismiss()
        host.close()
    short, long_ = rects
    assert long_.height() == short.height(), (short, long_)
    assert long_.width() > short.width() and long_.width() <= 1280, (short, long_)
    print(f"ok two lines: {short.width()}x{short.height()} → {long_.width()}x{long_.height()}")


def test_every_toast_control_clears_the_hit_floor():
    """The 24x24 pointer-target floor, on the card that deletes itself: ✕ was 20x19 and
    "See your progress →" 133x19 (both under it) while the primary share button passed at 130x30 —
    an accident of ONE button's variant. All three now clear it in both shapes of the card — and
    in the third, where "Compare with your previous PB →" is the primary and share is a link."""
    for label, share, compare in (("with share", lambda: None, None),
                                  ("without share", None, None),
                                  ("with compare", lambda: None, lambda: None)):
        host, toast = _shown_toast(on_share=share, on_compare=compare)
        for name, w in _controls(toast):
            assert w.width() >= _MIN_HIT and w.height() >= _MIN_HIT, (
                f"{label}: {name} is {w.width()}x{w.height()}, under {_MIN_HIT}x{_MIN_HIT}")
        host.close()
    assert PBToast.MIN_HIT_PX == _MIN_HIT, "the widget's own floor must be the 24px rule"
    print("test_every_toast_control_clears_the_hit_floor OK")


def test_toast_controls_are_inside_the_card_they_grew():
    """The floor must not push a control off its own card: every hit rect stays inside the toast,
    which sizes itself to its layout (show_for adjustSize()s before positioning)."""
    host, toast = _shown_toast(on_share=lambda: None)
    card = toast.rect()
    for name, w in _controls(toast):
        r = QRect(w.mapTo(toast, QPoint(0, 0)), w.size())
        assert card.contains(r), f"{name} at {r} is outside the {card} card"
    host.close()
    print("test_toast_controls_are_inside_the_card_they_grew OK")


def test_auto_dismiss_holds_while_the_pointer_is_on_the_card():
    """The 6 s clock pauses on enter and restarts (in full) on leave — a celebration you must
    click before it vanishes must not vanish while you are aiming at it."""
    host, toast = _shown_toast(on_share=lambda: None)
    assert toast._timer.isActive(), "show_for must arm the auto-dismiss"
    QApplication.sendEvent(
        toast, QEnterEvent(QPointF(5, 5), QPointF(5, 5), QPointF(5, 5)))
    assert not toast._timer.isActive(), "the pointer being on the card must hold the clock"
    QApplication.sendEvent(toast, QEvent(QEvent.Leave))
    assert toast._timer.isActive(), "leaving must restart the countdown"
    assert toast._timer.interval() == PBToast.AUTO_DISMISS_MS, "the FULL clock, not a remainder"
    # A dismissed card does not re-arm itself when the pointer leaves the hidden widget.
    toast.dismiss()
    QApplication.sendEvent(toast, QEvent(QEvent.Leave))
    assert not toast._timer.isActive()
    host.close()
    print("test_auto_dismiss_holds_while_the_pointer_is_on_the_card OK")


def test_toast_wording_and_routing_survive_the_floor():
    """Additive only: both actions still carry their words + tooltips and still route to their
    injected callbacks, and the ✕ still dismisses."""
    routed = []
    host = QWidget()
    host.resize(1440, 900)
    host.show()
    toast = PBToast(_TITLE, _BODY, on_progress=lambda: routed.append("progress"),
                    on_share=lambda: routed.append("share"), parent=host)
    toast.show_for(host)
    _APP.processEvents()
    assert "progress" in toast.link_btn.text().lower()
    assert "share" in toast.share_btn.text().lower()
    assert toast.close_btn.toolTip() and toast.link_btn.toolTip() and toast.share_btn.toolTip()
    toast.share_btn.click()
    assert routed == ["share"] and not toast.isVisible()

    host2, toast2 = _shown_toast(on_share=None)
    assert toast2.share_btn is None, "no share callback ⇒ no share button (unchanged)"
    toast2.close_btn.click()
    assert not toast2.isVisible() and not toast2._timer.isActive()
    host.close()
    host2.close()
    print("test_toast_wording_and_routing_survive_the_floor OK")


# ======================================================================== where the card lands
def _hex(px):
    return f"#{px & 0xFFFFFF:06X}"


def test_the_card_paints_the_card_the_theme_draws_it():
    """A #PBToast rule with nobody to paint it. theme.py gives this widget `background-color:
    surface_active`, a `BORDER_PX solid accent` border and a RADIUS_M corner — and Qt runs a
    stylesheet's BOX painting for a plain QWidget subclass only when WA_StyledBackground is set
    (QLabel/QPushButton draw their own box, which is why every other #Name rule in this app just
    works). So the card was transparent: it read as a card only while it sat over the map's empty
    top-left corner, which happens to be flat surface colour. Over the lap grid it was celebration
    text interleaved with lap times.

    Measured on the widget's own render, not on the attribute alone — the attribute is the
    mechanism, the pixels are the claim."""
    host, toast = _shown_toast(on_share=lambda: None)
    assert toast.testAttribute(Qt.WA_StyledBackground), (
        "without WA_StyledBackground the #PBToast background/border/radius are never painted")
    img = toast.grab().toImage()
    mid = img.pixel(toast.width() // 2, toast.height() // 2)
    # The border is BORDER_PX at a RADIUS_M corner, so sample it mid-edge where the corner arc is
    # not in the way. Row 0 of a styled QWidget IS the border.
    edge = img.pixel(toast.width() // 2, 0)
    host.close()
    assert _hex(mid) == theme.C.surface_active.upper(), (
        f"the card's interior is {_hex(mid)}, not the themed {theme.C.surface_active}")
    assert _hex(edge) == theme.C.accent.upper(), (
        f"the card's border is {_hex(edge)}, not the themed accent {theme.C.accent}")
    print(f"test_the_card_paints_the_card_the_theme_draws_it OK "
          f"(fill {_hex(mid)}, border {_hex(edge)})")


def _window_with_toast(size, maximize=None):
    """A REAL StudioWindow + CentralView at `size` with the PB toast up, optionally with one panel
    maximized. Returns (win, view, toast)."""
    from test_central_view_realqt import _studiowindow_with_view

    win, view = _studiowindow_with_view()
    win.resize(*size)
    win.show()
    for _ in range(10):
        _APP.processEvents()
    if maximize is not None:
        view._toggle_panel_maximized(getattr(view, maximize))
        for _ in range(8):
            _APP.processEvents()
    toast = PBToast(_TITLE, _BODY, on_progress=lambda: None, on_share=lambda: None, parent=win)
    toast.show_for(win)
    for _ in range(6):
        _APP.processEvents()
    return win, view, toast


def _chrome_rects(win, view):
    """Every declared panel-chrome row (PanelHeader / PanelToolbar) that is ON SCREEN, in the
    window's coordinates. A maximized panel collapses its siblings' splitter SECTION rather than
    their widgets, so an off-screen header is not a header anyone can collide with."""
    from studio.widgets import PanelHeader, PanelToolbar

    out = []
    for w in [*view.findChildren(PanelHeader), *view.findChildren(PanelToolbar)]:
        if w.isHidden() or w.width() <= 0 or w.height() <= 0:
            continue
        r = QRect(w.mapTo(win, QPoint(0, 0)), w.size()).intersected(win.rect())
        if not r.isEmpty():
            out.append((type(w).__name__, r))
    return out


_CHROME_STATES = (None, "_map_panel", "_table_panel", "_video_panel", "_plots_panel")
CHROME_POINTS = tuple((size, state) for size in ((1440, 900), (1280, 800))
                      for state in _CHROME_STATES)
# The per-PR cut of CHROME_POINTS (all ten are `…_at_every_size`, a slow registration,
# tests/_slow.py): the grid as it opens at both sizes, where main overlaid the map's header, and
# each maximized panel once, the sizes alternating — every placement branch (the lap panel's body,
# and the fallback when a maximized panel collapses it) at each size.
CHROME_POINTS_PR = (((1440, 900), None), ((1280, 800), None), ((1440, 900), "_map_panel"),
                    ((1280, 800), "_table_panel"), ((1440, 900), "_video_panel"),
                    ((1280, 800), "_plots_panel"))


def test_the_toast_never_lands_on_panel_chrome():
    """On CHROME_POINTS_PR: see `_never_on_chrome`."""
    _never_on_chrome(CHROME_POINTS_PR)


def test_the_toast_never_lands_on_panel_chrome_at_every_size():
    """On all of CHROME_POINTS, 2 sizes x 5 layout states (~5 s alone, 2026-12-13): one assertion
    swept over the layouts, so a slow registration (tests/_slow.py)."""
    _never_on_chrome(CHROME_POINTS)


def _never_on_chrome(points):
    """§C, the whole point of it: nothing overlays a declared header.

    On main this fails with a 281x36 intersection with the MAP PanelHeader (and 281x32 with the map
    PanelToolbar) at both window sizes, and with the TABLE PanelHeader once the lap panel is
    maximized. Checked in five states per size, because the defect had two of them."""
    for size, state in points:
        win, view, toast = _window_with_toast(size, maximize=state)
        card = QRect(toast.mapTo(win, QPoint(0, 0)), toast.size())
        hits = [(kind, r, card.intersected(r)) for kind, r in _chrome_rects(win, view)
                if not card.intersected(r).isEmpty()]
        assert card.width() > 0 and card.height() > 0, card
        assert win.rect().contains(card), (
            f"{size} {state}: the card at {card} is not inside the {win.rect()} window")
        win.hide()
        assert not hits, (
            f"{size} maximize={state}: the PB toast at {card} overlays panel chrome — "
            + "; ".join(f"{k} {r} by {i.width()}x{i.height()}" for k, r, i in hits))
    print(f"test_the_toast_never_lands_on_panel_chrome OK ({len(points)} size x layout states)")


def test_the_toast_sits_in_the_lap_panels_body():
    """WHERE it goes, not just where it does not. The PB moment is a LAP fact with two lap actions
    on it, so it belongs over the grid that holds the ★ session-best row — not over the map, whose
    every pixel is the racing line, the corner markers and the draggable start/finish handles.

    And it must survive that panel being collapsed: maximizing another quadrant drives the lap
    panel's splitter section to 0 while leaving its WIDGETS sized (measured: 280x453 at (-1, -430)),
    so a naive `is it big enough` check would put the card off the top of the window."""
    win, view, toast = _window_with_toast((1440, 900))
    body = QRect(view.table_stack.mapTo(win, QPoint(0, 0)), view.table_stack.size())
    card = QRect(toast.mapTo(win, QPoint(0, 0)), toast.size())
    win.hide()
    assert body.contains(card), f"the card at {card} is not inside the lap panel body {body}"
    # ...at the BOTTOM of it: the top of that body is where the grid's own column headers are.
    assert card.bottom() > body.center().y(), (card, body)

    # A COLLAPSED lap panel must not still be chosen. Maximizing the map drives the lap panel's
    # splitter section to 0 while its widgets keep their size (measured on main: 280x453 sitting at
    # (-1, -430)), so the on-screen check is the one that matters, not the widget's own geometry.
    win2, view2, toast2 = _window_with_toast((1440, 900), maximize="_map_panel")
    stack = QRect(view2.table_stack.mapTo(win2, QPoint(0, 0)), view2.table_stack.size())
    card2 = QRect(toast2.mapTo(win2, QPoint(0, 0)), toast2.size())
    win2.hide()
    assert not win2.rect().intersects(stack) or stack.height() < card2.height(), (
        "this fixture is only meaningful while the lap panel really is off screen", stack)
    assert win2.rect().contains(card2), (
        f"with the map maximized the card landed at {card2}, outside the "
        f"{win2.rect()} window — the collapsed lap panel was still used as the anchor")
    print("test_the_toast_sits_in_the_lap_panels_body OK "
          f"(card {card} in body {body}; collapsed-panel fallback keeps it at {card2})")


def _lap_grid_at_scroll_max(win):
    """The window's real lap grid in the state the app's own load path arrives in: MORE laps than
    the viewport holds, scrolled to the maximum, with the row the load selected at the bottom.

    The shared fixture's session has two laps, which no viewport in this app has to scroll for, so
    the grid is padded here — the placement under test is geometry, and what it needs is a grid
    whose selected row is at the BOTTOM of the viewport. On the real D24 recording (21 valid laps)
    the app gets there by itself: it selects the session best, scrolls it into view, and the best
    lap is usually late. Returns (grid, the selected row's band in window coordinates)."""
    from PySide6.QtWidgets import QTableWidgetItem

    from studio.lap_table import LAP_ROLE

    grid = win.view.table.table
    viewport = grid.viewport()
    lap_id = grid.item(0, 0).data(LAP_ROLE)
    while grid.rowCount() * grid.verticalHeader().defaultSectionSize() < viewport.height() * 2:
        r = grid.rowCount()
        grid.insertRow(r)
        # Carrying a real lap id, because LapTable's own selection slot reads column 0's LAP_ROLE
        # and a bare padded row makes it raise inside a Qt slot (swallowed, but noise in the log).
        item = QTableWidgetItem("")
        item.setData(LAP_ROLE, lap_id)
        grid.setItem(r, 0, item)
    for _ in range(4):
        _APP.processEvents()
    row = grid.rowCount() - 1
    grid.selectRow(row)
    bar = grid.verticalScrollBar()
    bar.setValue(bar.maximum())
    for _ in range(6):
        _APP.processEvents()
    cell = grid.visualRect(grid.model().index(row, 0))
    band = QRect(0, cell.y(), viewport.width(), cell.height()).intersected(viewport.rect())
    assert not band.isEmpty(), "the fixture must leave the selected row inside the viewport"
    return grid, QRect(viewport.mapTo(win, band.topLeft()), band.size())


ROW_SIZES = ((1440, 900), (1280, 800), (973, 528))
# The per-PR cut: the commonest window and the window's own minimum, where the card covered most of
# the row (77 % on main); 1280x800 sits between them. All three are `…_at_every_size` (slow).
ROW_SIZES_PR = ((1440, 900), (973, 528))


def test_the_toast_does_not_cover_the_row_it_is_announcing():
    """At ROW_SIZES_PR: see `_off_the_row`."""
    _off_the_row(ROW_SIZES_PR)


def test_the_toast_does_not_cover_the_row_it_is_announcing_at_every_size():
    """At all of ROW_SIZES (~5.5 s alone, 2026-12-13): one assertion swept over the window size,
    so a slow registration (tests/_slow.py)."""
    _off_the_row(ROW_SIZES)


def _off_the_row(sizes):
    """SW3-02: `_place` bottom-anchors the card and justified that with "the rows a card covers
    there are the ones furthest from the ★ best lap this card is about, and they scroll". The
    app's own load path falsifies both halves — it SELECTS the session best and scrolls it into
    view, so the grid arrives at its scroll MAXIMUM with that row at the bottom, under the card.

    Measured on `main` at 1440x900: the card covered all 27 px of the ★ row across 60.5 % of its
    width — the `1:08.771` Time cell included — 68.5 % at 1280x800 and 77.0 % at the window's own
    973x528 minimum, with the table already at scroll max so it could not be scrolled clear. The
    pixel under the overlap read `#2E3440` (the card) with it up and `#3A3326` (the amber best-lap
    tint) with it hidden.

    Checked at all three sizes, and against the case there is nothing to avoid — the fix is
    conditional, and a card with no keep-out must sit exactly where it always did."""
    from test_central_view_realqt import _studiowindow_with_view

    for size in sizes:
        win, _view = _studiowindow_with_view()
        win.resize(*size)
        win.show()
        for _ in range(10):
            _APP.processEvents()
        grid, band = _lap_grid_at_scroll_max(win)
        body = QRect(win.view.table_stack.mapTo(win, QPoint(0, 0)), win.view.table_stack.size())

        toast = PBToast(_TITLE, _BODY, on_progress=lambda: None, on_share=lambda: None, parent=win)
        toast.show_for(win, keepout=win.library_ctl._pb_card_keepout)
        _spin(0.4)
        card = QRect(toast.mapTo(win, QPoint(0, 0)), toast.size())
        keepout = win.library_ctl._pb_card_keepout
        # A list since UX-9a (the excluded strip joined it); this fixture has no excluded lap.
        assert keepout() == [band], (keepout(), band)
        assert not card.intersects(band), (
            f"{size} scroll=max: the card at {card} covers the selected row {band} by "
            f"{card.intersected(band).width()}x{card.intersected(band).height()}")
        # ...and everything #188/#194 established still holds: inside the panel body, below its
        # middle (the grid's own column headers live at the top of that body).
        assert body.contains(card), (size, card, body)
        assert card.bottom() > body.center().y(), (size, card, body)
        toast.dismiss()

        # NOTHING SELECTED — no row to protect, so the keep-out reports None and the placement
        # must be identical to the one that shipped.
        grid.clearSelection()
        for _ in range(6):
            _APP.processEvents()
        assert win.library_ctl._pb_card_keepout() is None, win.library_ctl._pb_card_keepout()
        with_keepout = PBToast(_TITLE, _BODY, on_progress=lambda: None, on_share=lambda: None,
                               parent=win)
        with_keepout.show_for(win, keepout=win.library_ctl._pb_card_keepout)
        _spin(0.4)
        unguarded = QRect(with_keepout.mapTo(win, QPoint(0, 0)), with_keepout.size())
        plain = PBToast(_TITLE, _BODY, on_progress=lambda: None, on_share=lambda: None, parent=win)
        plain.show_for(win)
        _spin(0.4)
        assert unguarded == QRect(plain.mapTo(win, QPoint(0, 0)), plain.size()), (
            f"{size}: a keep-out with nothing to avoid moved the card")
        with_keepout.dismiss()
        plain.dismiss()
        win.hide()
    print(f"test_the_toast_does_not_cover_the_row_it_is_announcing OK "
          f"({len(sizes)} sizes, selected row at scroll max + no selection)")


def test_an_unliftable_keepout_keeps_the_placement_that_shipped():
    """The fallback clause, which is what keeps the worst case no worse than today. A keep-out the
    card cannot be lifted above — one that starts at the very top of the anchor region — must leave
    the placement exactly as it was rather than pushing the card out of the panel it belongs to."""
    win, _view, toast = _window_with_toast((1440, 900))
    shipped = QRect(toast.mapTo(win, QPoint(0, 0)), toast.size())
    body = QRect(win.view.table_stack.mapTo(win, QPoint(0, 0)), win.view.table_stack.size())
    toast._keepout = lambda: QRect(body.left(), body.top(), body.width(), body.height() - 4)
    toast._place()
    for _ in range(4):
        _APP.processEvents()
    assert QRect(toast.mapTo(win, QPoint(0, 0)), toast.size()) == shipped, "the card was displaced"
    # An empty / absent keep-out is the same no-op.
    toast._keepout = lambda: QRect()
    toast._place()
    assert QRect(toast.mapTo(win, QPoint(0, 0)), toast.size()) == shipped
    win.hide()
    print(f"test_an_unliftable_keepout_keeps_the_placement_that_shipped OK ({shipped})")


def _spin(seconds: float):
    """Turn the event loop through what `seconds` of wall clock would run — processEvents alone
    returns in microseconds, and the placement this file checks is deliberately deferred by a
    timer (the card's 0 and 120 ms passes, owned by the card). `settle` returns once nothing such
    a wait would run is still due (tests/_qtwait.py): here the 120 ms pass and the paints after
    it, not the 280 ms of nothing the fixed spin slept through after them."""
    settle(seconds)


def _spin_until(done, cap: float):
    """Turn the event loop until `done()` is true, at most `cap` seconds; returns at once if it is."""
    import time

    end = time.time() + cap
    while not done() and time.time() < end:
        _APP.processEvents()
        time.sleep(0.005)


class _PaintLog(QObject):
    """Every position the card was PAINTED at, in the order it was painted there.

    The distinction this whole test rests on: a widget's final geometry says where it ENDED UP,
    and a card that is shown in the wrong place and corrected 120 ms later ends up in the right
    one. Only the paints say what a user saw."""

    def __init__(self, widget):
        super().__init__(widget)
        self.seen = []
        widget.installEventFilter(self)

    def eventFilter(self, obj, event):
        if event.type() == QEvent.Paint:
            self.seen.append(obj.pos().toTuple())
        return False


def test_the_toast_lands_in_the_lap_panel_on_the_apps_own_load_path():
    """The anchoring above was RIGHT and never reached a real user, and this is the difference.

    Every other test in this file raises the card over a window that is already shown and laid
    out. `StudioWindow._load` does not: it runs `_build_ui()` — which constructs a NEW CentralView
    and setCentralWidget()s it — and then calls `show_pb_moment()` in the SAME synchronous block.
    At that instant the new view has not been shown, so `overlay_anchor()` hands back a widget that
    is still `isHidden()`, `anchor_region` takes its fallback to the whole window, and the card
    lands bottom-CENTRE over the Δ chart. Measured on the shipped app: (571, 792) against a lap
    panel at (0, 425, 515x453) — 449 px away, overlapping the CHARTS panel by 298x86 — on the first
    load and on a second load into an already-visible window, at DPR 1 and DPR 2 alike. The
    exceptional branch was the only branch a production toast ever took.

    So this test reproduces the ORDERING, not the outcome: build the view and celebrate in one
    block, exactly as the load does, then let the event loop turn exactly as it does the instant
    `_load` returns.

    IT USED TO CHECK THE FINAL POSITION, AND THAT IS WHY IT PASSED THROUGH THE DEFECT. Re-placing
    the card on a 120 ms timer does land it in the lap panel — eventually — so the card's geometry
    at the end of the spin was right while the user was still shown the wrong thing: measured on
    the real load path at 1440x900, the card was shown at (568, 792) and PAINTED there SIX times
    over 120 ms before jumping 462 px left (QA W14-01). A test that reads `toast.geometry()` after
    the spin cannot see an eighth of a second of celebration in the wrong place; one that reads
    `paintEvent` can, so this counts PAINTS and requires every one of them to be in the lap panel
    body. On main it fails with six paints over the Δ chart."""
    from test_central_view_realqt import _studiowindow_with_view

    win, _first = _studiowindow_with_view()
    win.resize(1440, 900)
    win.show()
    for _ in range(10):
        _APP.processEvents()
    # ---- the app's own end-of-load block, in the app's own order
    win._build_ui()
    win.library_ctl.show_pb_moment({"kind": "beat", "track": "Stadium", "best": 62.418,
                         "prior": 62.735, "improvement": 0.317})
    toast = win._pb_toast
    assert toast is not None, (
        "show_pb_moment swallowed something — see the studio: line it prints")
    # Installed the instant the block returns, which is still before Qt has run a single paint:
    # nothing here spins the event loop, and show() only schedules one.
    log = _PaintLog(toast)
    # 0.4 s covers the 120 ms re-placement timer and the paints either side of it; then keep turning
    # until the FIRST paint has arrived, which under CI's four parallel tests can come later than
    # 0.4 s ("the card was never painted"). Waiting for it can only add paints to judge, never hide one.
    _spin(0.4)
    _spin_until(lambda: bool(log.seen), cap=10.0)
    view = win.view
    body = QRect(view.table_stack.mapTo(win, QPoint(0, 0)), view.table_stack.size())
    charts = QRect(view._plots_panel.mapTo(win, QPoint(0, 0)), view._plots_panel.size())
    card = QRect(toast.mapTo(win, QPoint(0, 0)), toast.size())
    hit = card.intersected(charts)
    # Every position the card was ever painted at, as a rect of the size it is now.
    painted = [QRect(QPoint(*p), toast.size()) for p in log.seen]
    strays = [r for r in painted if not body.contains(r)]
    visible = toast.isVisible()   # read BEFORE hiding the window, which hides the card with it
    win.hide()
    assert visible, "the celebration never appeared at all"
    assert painted, "the card was never painted — this test cannot see anything"
    assert body.contains(card), (
        f"raised the way the app raises it, the card landed at {card} instead of inside the lap "
        f"panel body {body} — {abs(card.center().x() - body.center().x())} px off centre, "
        f"overlapping the charts by {hit.width()}x{hit.height()}")
    assert hit.isEmpty(), f"the card covers {hit.width()}x{hit.height()} of the Δ chart"
    assert not strays, (
        f"the card was painted {len(strays)} of {len(painted)} times outside the lap panel body "
        f"{body} — a user sees {strays[0]} before it jumps "
        f"{abs(strays[0].x() - card.x())} px to {card}")
    assert len({tuple(p) for p in log.seen}) == 1, (
        f"the card moved while it was on screen: painted at {sorted({tuple(p) for p in log.seen})}")
    print(f"test_the_toast_lands_in_the_lap_panel_on_the_apps_own_load_path OK "
          f"(card {card} in body {body}; {len(painted)} paints, all at {log.seen[0]})")


def test_the_toast_follows_its_anchor_when_the_window_resizes():
    """The other half of "placed once is not enough": the card outlives a drag.

    Its clock is 6 s, which is long enough for a window resize, a splitter drag or a maximize, and
    a card placed once stays where the OLD layout put it — at 1000x700 the 1440-wide placement is
    simply outside the window. Same idempotent `_place`, driven off the parent's resize."""
    win, _view, toast = _window_with_toast((1440, 900))
    before = QRect(toast.mapTo(win, QPoint(0, 0)), toast.size())
    win.resize(1000, 700)
    for _ in range(10):
        _APP.processEvents()
    body = QRect(win.view.table_stack.mapTo(win, QPoint(0, 0)), win.view.table_stack.size())
    after = QRect(toast.mapTo(win, QPoint(0, 0)), toast.size())
    win.hide()
    assert after != before, "the card did not move with the window"
    assert body.contains(after), (
        f"after the resize the card sits at {after}, not inside the lap panel body {body}")
    print(f"test_the_toast_follows_its_anchor_when_the_window_resizes OK ({before} -> {after})")


#: Where the whole sweeps run: each its own registration, `slow.<name>`, where PACER_SLOW=1.
SLOW_CHECKS = (test_the_toast_never_lands_on_panel_chrome_at_every_size,
               test_the_toast_does_not_cover_the_row_it_is_announcing_at_every_size)


if __name__ == "__main__":
    import _slow
    if _slow.requested():
        sys.exit(_slow.run(SLOW_CHECKS))
    test_every_toast_control_clears_the_hit_floor()
    test_toast_controls_are_inside_the_card_they_grew()
    test_auto_dismiss_holds_while_the_pointer_is_on_the_card()
    test_toast_wording_and_routing_survive_the_floor()
    test_the_card_paints_the_card_the_theme_draws_it()
    test_the_toast_never_lands_on_panel_chrome()
    test_the_toast_sits_in_the_lap_panels_body()
    test_the_toast_lands_in_the_lap_panel_on_the_apps_own_load_path()
    test_the_toast_follows_its_anchor_when_the_window_resizes()
    test_the_toast_does_not_cover_the_row_it_is_announcing()
    test_an_unliftable_keepout_keeps_the_placement_that_shipped()
    test_a_longer_body_widens_the_card_instead_of_growing_it()
    print("\nAll PB-toast hit-target + anchoring tests passed.")
