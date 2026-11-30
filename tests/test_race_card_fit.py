"""While the Lap race card shows, the map fits the track beside it (cool/lap-race-card-off-the-track).

The card floats on the map's top-left, 297 px wide and as tall as its rows. The fit centres the
track, so on the demo at 1280x800 the card sat on 214 px of the lap and the racing dots spent 18 %
of the race under it; on a 2:1 oval it covered 232 px, on a triangle 459 px. The fix frames the
track in the column right of the card — the free area Follow already centres in — when the plain
fit puts the lap under that column AND the move costs at most RACE_FIT_MAX_LOSS (10 %) of the scale.
A 5:1 oval (35-42 %) and every shape on a tall, narrow map (~50 %) keep the plain fit: shrinking the
race that much costs more than clearing the card gives.

  * the pure rule (studio/map_render.race_fit_scale);
  * MapView with a stand-in card on synthetic shapes: framed beside it at no scale cost (2:1 oval);
    the plain fit kept exactly where the move costs too much (5:1 oval); hiding the card puts the
    plain fit back exactly; its height changing (packs forming) never re-fits;
  * the real window on the demo: off the lap at 1280x800 and 1440x900 (fails on the unfixed tree),
    unchanged at 1100x1300; a document grabbed mid-race frames the plain map; a race played through
    with six lap selections, a restart and the finish never moves the card or the view; the map key
    and the card are never on screen together; entering moves the view once, the ticks never,
    leaving once, back to the exact pre-race range and picture (also after a mid-race resize, where
    it is a fresh Fit, and after the race finishes by itself).

Run:
    QT_QPA_PLATFORM=offscreen python tests/test_race_card_fit.py
"""
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

os.environ["PACER_NO_MEDIA"] = "1"
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from PySide6.QtCore import QEventLoop, QTimer  # noqa: E402
from PySide6.QtWidgets import QWidget  # noqa: E402

# test_map_key_placement installs the prefs seam and the themed app first, and owns the shapes.
from test_map_key_placement import (  # noqa: E402
    _APP,
    _SHAPES,
    _drawn_px,
    _drop,
    _map,
    _size_canvas,
    _wait,
)

from studio import map_render  # noqa: E402
from studio.map_render import RACE_FIT_MAX_LOSS, race_fit_scale  # noqa: E402

_CARD_W = 297          # the demo's card: its caption's width plus padding (theme fonts)
_CANVAS_1280 = (764, 192)


# ------------------------------------------------------------------- the pure rule
def test_the_column_is_reserved_only_when_it_costs_at_most_the_cap():
    # Height-limited (a wide canvas, a compact track): the column costs nothing.
    assert race_fit_scale(764, 192, 313, 300.0, 200.0, 12.0) == (192 - 24) / 200.0
    # Width-limited: the scale is what the area right of the column allows...
    s = race_fit_scale(1000, 400, 80, 400.0, 100.0, 12.0)
    assert abs(s - (1000 - 24 - 80) / 400.0) < 1e-12
    assert 1 - s / ((1000 - 24) / 400.0) <= RACE_FIT_MAX_LOSS
    # ...and past the cap there is none: the caller keeps the plain fit.
    assert race_fit_scale(1000, 400, 120, 400.0, 100.0, 12.0) is None
    assert race_fit_scale(584, 382, 313, 300.0, 200.0, 12.0) is None      # tall: ~55 %
    assert race_fit_scale(100, 100, 200, 10.0, 10.0, 12.0) is None        # no room at all
    print("test_the_column_is_reserved_only_when_it_costs_at_most_the_cap OK")


# ---------------------------------------------------------- MapView with a stand-in card
def _with_card(xy, canvas=_CANVAS_1280, card_h=174):
    mv = _map(xy)
    _size_canvas(mv, *canvas)
    mv._fit_by_user()
    _APP.processEvents()
    card = QWidget(mv.widget)
    card.hide()
    card.setGeometry(8, 8, _CARD_W, card_h)
    mv.attach_race_card(card)
    return mv, card


def _range(mv):
    return tuple(tuple(round(v, 6) for v in r) for r in mv.plot.getViewBox().viewRange())


def _card_rect(card):
    return (card.x(), card.y(), card.x() + card.width(), card.y() + card.height())


def test_a_track_under_the_card_is_framed_beside_it_and_put_back_after():
    mv, card = _with_card(_SHAPES["oval 2:1 (200x100 m)"])
    plain, scale = _range(mv), abs(mv._data_to_px()[2])
    covered = _drawn_px(mv, _card_rect(card))
    assert covered > 100, f"the fixture's oval is not under the card ({covered:.0f} px)"
    card.show()
    _APP.processEvents()
    assert _drawn_px(mv, _card_rect(card)) == 0.0, "the lap is still under the card"
    assert abs(abs(mv._data_to_px()[2]) / scale - 1) < 1e-6, "the move cost scale it need not"
    assert mv._view_fitted, "our own fit stands: no Fit button"
    # packs forming and splitting change the card's HEIGHT only: never a re-fit
    beside = _range(mv)
    for h in (120, 60, 174, 90, 150):
        card.setFixedHeight(h)
        _APP.processEvents()
        assert _range(mv) == beside, f"the fit moved with the card's height ({h} px)"
    card.hide()
    _APP.processEvents()
    assert _range(mv) == plain, "hiding the card did not put the plain fit back exactly"
    _drop(mv)
    print(f"test_a_track_under_the_card_is_framed_beside_it_and_put_back_after OK — "
          f"{covered:.0f} px -> 0")


def test_a_move_that_costs_more_than_the_cap_keeps_the_plain_fit():
    mv, card = _with_card(_SHAPES["oval 5:1 (400x80 m)"])
    plain = _range(mv)
    covered = _drawn_px(mv, _card_rect(card))
    card.show()
    _APP.processEvents()
    assert _range(mv) == plain, "the 5:1 oval was shrunk past the cap"
    assert abs(_drawn_px(mv, _card_rect(card)) - covered) < 1e-6
    _drop(mv)
    print(f"test_a_move_that_costs_more_than_the_cap_keeps_the_plain_fit OK — {covered:.0f} px "
          f"stay under the card")


def test_a_view_the_driver_moved_is_left_alone():
    mv, card = _with_card(_SHAPES["oval 2:1 (200x100 m)"])
    vb = mv.plot.getViewBox()
    vb.scaleBy(s=(0.8, 0.8))
    vb.sigRangeChangedManually.emit(vb.state["mouseEnabled"])
    _APP.processEvents()
    theirs = _range(mv)
    card.show()
    _APP.processEvents()
    assert _range(mv) == theirs and not mv._view_fitted
    _drop(mv)
    print("test_a_view_the_driver_moved_is_left_alone OK")


# ------------------------------------------------------------- the real window, the demo
def _open_demo(folder):
    from studio.app import StudioWindow
    from studio.dev import make_demo

    rec = os.path.join(folder, "demo.mp4")
    make_demo.make(rec, render=False)
    win = StudioWindow([])
    win.resize(1440, 900)
    win.show()
    loop = QEventLoop()
    win.loadFinished.connect(loop.quit)
    QTimer.singleShot(120_000, loop.quit)
    win._load([rec])
    loop.exec()
    view = win.view
    assert view is not None and view.session is win.session, "the demo did not load"
    _wait(400)                          # past the first show's deferred grid restores
    if view.is_debrief():
        view._end_debrief(True)
    if view._maximized_panel is not None:
        view._toggle_panel_maximized(view._maximized_panel)
    view.tab_bar.setCurrentIndex(0)
    return win, view


def _lap_px_under_card(view):
    mv, rect = view.map, _card_rect(view.race_card)
    return map_render.track_px_in_rect(mv._key_track_px(), rect, map_render.KEY_TRACK_CLEAR_PX)


def _check_sizes(win, view):
    """Off the lap (its paint included) at the landscape sizes; exactly main's fit at 1100x1300."""
    results = {}
    for size in ((1440, 900), (1280, 800), (1100, 1300)):
        win.resize(*size)
        _wait(300)
        view.map._fit_by_user()
        _APP.processEvents()
        plain = _range(view.map)
        assert view.start_lap_race(), "the demo fields no race"
        view.race.toggle_play()            # paused: the race clock never runs on wall time here
        _wait(150)
        results[size] = (_card_rect(view.race_card), round(_lap_px_under_card(view)),
                         _range(view.map) == plain)
        # A document grabbed mid-race shows the plain map (the card is out of it, so is its room)
        with view.map.grab_clean():
            assert _range(view.map) == plain, f"{size}: the document's map was framed for the card"
        view.end_lap_race()
        _APP.processEvents()
        assert _range(view.map) == plain, f"{size}: ending the race did not put the fit back"
    print("  card rect, lap px under it (6 px paint), fit unchanged from race-off:")
    for size, r in results.items():
        print(f"    {size[0]}x{size[1]}: {r}")
    for size in ((1280, 800), (1440, 900)):
        assert results[size][1] == 0, f"at {size} the race card covers {results[size][1]} px of the lap"
    assert results[(1100, 1300)][2], "at 1100x1300 the fit changed although the move costs ~55 %"


def _check_playback(win, view):
    """A race played through: six lap selections, scrubs across the whole race, a restart and the
    finish. Nothing re-places: the card keeps its column and the view its range."""
    win.resize(1280, 800)
    _wait(300)
    assert view.start_lap_race()
    race = view.race
    race.toggle_play()
    _wait(100)
    card = view.race_card
    columns, ranges, heights, keys = set(), set(), set(), set()
    laps = list(race.tracks.ids)
    picks = 0
    for i in range(30):
        if i % 5 == 0:
            race.set_selected(laps[(i // 5) % len(laps)])
            picks += 1
        if i == 20:
            race.restart()
            race.toggle_play()
        race.scrub(i / 29)
        race.tick()
        _APP.processEvents()
        columns.add((card.x(), card.y(), card.width()))
        heights.add(card.height())
        ranges.add(_range(view.map))
        keys.add(view.map._map_key.isVisible())
    assert race.state().over, "the scrub never reached the finish"
    assert picks >= 5
    assert len(columns) == 1, f"the card moved during the race: {sorted(columns)}"
    assert len(ranges) == 1, f"the map's view moved during the race: {len(ranges)} ranges"
    assert keys == {False}, "the map key showed beside the race card"
    view.end_lap_race()
    _APP.processEvents()
    assert view.map._map_key.isVisible() and not card.isVisible(), "the key did not come back"
    print(f"  playback: {picks} lap selections, 30 steps, card heights {sorted(heights)}, "
          f"one column, one view")


def _check_entry_and_leaving(win, view):
    """Entering moves the view ONCE as the driver sees it, the ticks never, leaving once — back to
    the exact pre-race range and picture. Counted per user action (one synchronous call may emit
    several range signals: that is one move), with the signal watched over the ticks. Then two
    ways out the reviewer measured: after a mid-race resize, leaving gives a fresh Fit at the new
    size; after the race finishes by itself, leaving gives the pre-race fit."""
    mv = view.map
    vb = mv.plot.getViewBox()
    win.resize(1280, 800)
    _wait(300)
    mv._fit_by_user()
    _APP.processEvents()
    plain, plain_px = _range(mv), mv.widget.grab().toImage()

    assert view.start_lap_race()
    race = view.race
    race.toggle_play()                 # paused: ticks redraw, the race clock is moved by hand
    _APP.processEvents()
    entered = _range(mv)
    assert entered != plain, "entering at 1280x800 did not frame the track beside the card"
    ticks = []

    def count(*_):
        ticks.append(1)
    vb.sigRangeChanged.connect(count)
    try:
        for f in (0.1, 0.35, 0.6, 0.85):
            race.scrub(f)
            race.tick()
            _APP.processEvents()
    finally:
        vb.sigRangeChanged.disconnect(count)
    assert ticks == [] and _range(mv) == entered, f"{len(ticks)} range changes on ticks"
    view.end_lap_race()
    _APP.processEvents()
    assert _range(mv) == plain, "leaving did not put the pre-race range back"
    assert mv.widget.grab().toImage() == plain_px, "leaving did not put the pre-race picture back"

    # A resize mid-race: leaving gives exactly a fresh Fit at the new size.
    assert view.start_lap_race()
    view.race.toggle_play()
    win.resize(1440, 900)
    _wait(300)
    view.end_lap_race()
    _APP.processEvents()
    after_resize = _range(mv)
    mv._fit_by_user()
    _APP.processEvents()
    assert after_resize == _range(mv), "leaving after a mid-race resize is not a fresh Fit"

    # The race finishes by itself (the clock run past the line in one tick, no wall-clock wait).
    fresh = _range(mv)
    assert view.start_lap_race()
    race = view.race
    race.t = race.tracks.duration - 0.05
    race._last = race._clock() - 1.0
    race.tick()
    _APP.processEvents()
    assert race.state().over and not race.playing, "the race did not finish"
    view.end_lap_race()
    _APP.processEvents()
    assert _range(mv) == fresh, "leaving a finished race did not put the fit back"
    print("  entry: one move, ticks: none, leaving: the exact range and picture; mid-race resize "
          "and a finished race leave the fresh Fit")


def test_the_real_window_keeps_the_race_card_off_the_demo_track():
    with tempfile.TemporaryDirectory(prefix="race_card_fit_") as folder:
        win, view = _open_demo(folder)
        try:
            _check_sizes(win, view)
            _check_playback(win, view)
            _check_entry_and_leaving(win, view)
        finally:
            win.close()
            win.deleteLater()
            _APP.processEvents()
    print("test_the_real_window_keeps_the_race_card_off_the_demo_track OK")


if __name__ == "__main__":
    test_the_column_is_reserved_only_when_it_costs_at_most_the_cap()
    test_a_track_under_the_card_is_framed_beside_it_and_put_back_after()
    test_a_move_that_costs_more_than_the_cap_keeps_the_plain_fit()
    test_a_view_the_driver_moved_is_left_alone()
    test_the_real_window_keeps_the_race_card_off_the_demo_track()
    print("\nall race-card fit tests passed")
