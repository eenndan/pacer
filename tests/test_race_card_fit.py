"""While the Lap race card shows, the map fits the track beside it (cool/lap-race-card-off-the-track).

The card floats on the map's top-left, 297 px wide and as tall as its rows. The fit centres the
track, so on the demo at 1280x800 the card sat on 214 px of the lap and the racing dots spent 18 %
of the race under it; on a 2:1 oval it covered 232 px, on a triangle 459 px. The fix frames the
track in the column right of the card — the free area Follow already centres in — when the plain
fit puts the lap under that column AND the move costs at most RACE_FIT_MAX_LOSS (10 %) of the scale.
A 5:1 oval (35-42 %) and every shape on a tall, narrow map (~50 %) keep the plain fit: shrinking the
race that much costs more than clearing the card gives.

  * the pure rule (studio/map_render.race_fit);
  * MapView with a stand-in card on synthetic shapes: framed beside it at no scale cost (2:1 oval);
    hiding the card puts the plain fit back exactly; its height changing (packs forming) never
    re-fits;
  * the real window on the demo: off the lap at 1280x800 and 1440x900 (fails on the unfixed tree);
    a document grabbed mid-race frames the plain map; a race played through
    with six lap selections, a restart and the finish never moves the card or the view; the map key
    and the card are never on screen together; entering moves the view once, the ticks never,
    leaving once, back to the exact pre-race range and picture (also after a mid-race resize, where
    it is a fresh Fit, and after the race finishes by itself).

cool/lap-race-fit-just-far-enough made the fit a continuous function of the window size. The first
version CENTRED the track in the column right of the card, and kept main's fit untouched where that
cost more than the cap: a resize across the point the column became worth reserving moved the
track 155-168 px in one 2 px step, and a stadium 3:1 at 1280x800 kept 420 px of its lap under the
card. Now the track moves just far enough to clear the column, and past the cap spends exactly the
cap (the track at the right margin at 90 % scale):
  * the pure rule: no shift when already clear, the least shift, the cap spent exactly, continuous
    across both thresholds (2 px window steps), and on the five shapes a partial spend never covers
    more lap px, more racing-dot positions or the start/finish than the plain fit;
  * MapView: a 5:1 oval spends exactly the cap and covers less; the stadium at 1280x800 clears;
  * the real window: a mid-race resize across both of #780's thresholds moves the track by a few
    px a step (fails on the centring version: 155 and 168 px); 1100x1300 covers less at <= 10 %.

Run:
    QT_QPA_PLATFORM=offscreen python tests/test_race_card_fit.py
"""
import math
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

os.environ["PACER_NO_MEDIA"] = "1"
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

import numpy as np  # noqa: E402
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
from studio.map_render import (  # noqa: E402
    KEY_TRACK_CLEAR_PX,
    RACE_FIT_LABEL_GUTTER_PX,
    RACE_FIT_MAX_LOSS,
    race_fit,
)
from studio.map_view import _CHROME_INSET, FINISH_CLEAR_PX, FIT_LABEL_ROOM_PX  # noqa: E402

_CARD_W = 297          # the demo's card: its caption's width plus padding (theme fonts)
_CANVAS_1280 = (764, 192)
_ROOM = FIT_LABEL_ROOM_PX
_DOT_R = 5.0           # RACE_DOT_PX 9 with its 1 px rim
_LAP_KEEP = KEY_TRACK_CLEAR_PX + RACE_FIT_LABEL_GUTTER_PX   # what the map keeps the lap from it


# ------------------------------------------------------------------- the pure rule
def test_the_column_is_cleared_by_the_least_move_and_at_most_the_cap():
    # Already clear (the lap's left 6 px past the column): the plain fit, exactly.
    plain = (192 - 24) / 200.0
    assert race_fit(764, 192, 313, 300.0, 200.0, 12.0, [(-50.0, 6.0)]) == (plain, 0.0)
    assert race_fit(764, 192, 313, 300.0, 200.0, 12.0, []) == (plain, 0.0)
    # Height-limited (a wide canvas, a compact track): the least shift, at no scale cost — the
    # lap's left edge lands exactly 6 px right of the column, not in the column's centre.
    s, shift = race_fit(764, 192, 313, 300.0, 200.0, 12.0, [(-140.0, 6.0)])
    assert s == plain and abs(764 / 2 - 140.0 * s + shift - 6.0 - 313) < 1e-9
    # Width-limited: the box at the right margin, the scale what clears the column...
    s, shift = race_fit(1000, 400, 80, 400.0, 100.0, 12.0, [(-190.0, 6.0)])
    full = (1000 - 24) / 400.0
    assert 0 < 1 - s / full <= RACE_FIT_MAX_LOSS
    assert abs(500 + 200.0 * s + shift - (1000 - 12)) < 1e-9, "not at the right margin"
    assert abs(500 - 190.0 * s + shift - 6.0 - 80) < 1e-9, "not just clear"
    # ...and past the cap exactly the cap, at the right margin: the column still overlaps.
    for args in ((1000, 400, 160, 400.0, 100.0, 12.0, [(-190.0, 6.0)]),
                 (584, 382, 313, 300.0, 200.0, 12.0, [(-140.0, 6.0)]),     # tall: ~55 % needed
                 (100, 100, 200, 10.0, 10.0, 12.0, [(-4.0, 6.0)])):        # no room at all
        s, shift = race_fit(*args)
        w, h, reserve, sx, sy, room, _ = args
        cap = (1 - RACE_FIT_MAX_LOSS) * min((w - 2 * room) / sx, (h - 2 * room) / sy)
        assert abs(s - cap) < 1e-12, (args, s, cap)
        assert abs(w / 2 + sx / 2 * s + shift - (w - room)) < 1e-9, args
    # The start/finish mark counts with its half-size: it alone can need the move.
    s, shift = race_fit(764, 192, 313, 300.0, 200.0, 12.0, [(-100.0, 6.0), (-120.0, 20.0)])
    assert abs(764 / 2 - 120.0 * s + shift - 20.0 - 313) < 1e-9
    print("test_the_column_is_cleared_by_the_least_move_and_at_most_the_cap OK")


def _left_px(w, s, shift, o):
    return w / 2 + o * s + shift


def test_the_fit_is_continuous_across_both_thresholds():
    """2 px window steps across the point the lap first touches the column, and across the point
    the needed loss passes the cap: the lap's left edge and the scale move a little each step. The
    centring rule moved them 155-168 px and 9.6 % in one step (#780's review)."""
    # A 5:1 oval's padded box on a 200 px tall map: clear from w = 1484, shifted at full scale down
    # to 1194, shrunk below that, and at the cap below 1108.
    sx, sy, edges = 416.0, 83.2, [(-200.0, KEY_TRACK_CLEAR_PX)]
    worst_px, worst_s = 0.0, 0.0
    clear, capped = set(), set()
    for h, w0 in ((200, 1456), (200, 1080)):
        prev = None
        for i in range(30):
            w = w0 + 2 * i
            s, shift = race_fit(w, h, 313, sx, sy, _ROOM, edges)
            plain = min((w - 2 * _ROOM) / sx, (h - 2 * _ROOM) / sy)
            clear.add(shift == 0.0)
            capped.add(abs(s - (1 - RACE_FIT_MAX_LOSS) * plain) < 1e-12)
            left, right = _left_px(w, s, shift, -sx / 2), _left_px(w, s, shift, sx / 2)
            if prev is not None:
                worst_px = max(worst_px, abs(left - prev[0]), abs(right - prev[1]))
                worst_s = max(worst_s, abs(s / prev[2] - 1))
            prev = (left, right, s)
    assert clear == {True, False} and capped == {True, False}, "a threshold was not crossed"
    assert worst_px <= 4.0, f"the track jumped {worst_px:.1f} px in one 2 px step"
    assert worst_s <= 0.01, f"the scale jumped {100 * worst_s:.2f} % in one 2 px step"
    print(f"test_the_fit_is_continuous_across_both_thresholds OK — worst step {worst_px:.2f} px, "
          f"{100 * worst_s:.2f} %")


def _coverage(xs, ys, start, w, h, s, shift, card):
    """(lap px, racing-dot share %, start/finish covered) under `card` for a lap framed at scale
    `s` and `shift` px right of centre, as MapView frames it (the aspect lock centres y)."""
    cx, cy = (xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2
    px, py = w / 2 + (xs - cx) * s + shift, h / 2 - (ys - cy) * s
    left, top, right, bottom = card
    lap = 0.0
    for x0, y0, x1, y1 in zip(px, py, np.roll(px, -1), np.roll(py, -1), strict=True):
        k = max(int(math.hypot(x1 - x0, y1 - y0) * 2), 1)
        u = (np.arange(k) + 0.5) / k
        sx, sy = x0 + (x1 - x0) * u, y0 + (y1 - y0) * u
        lap += math.hypot(x1 - x0, y1 - y0) * np.mean((sx >= left) & (sx <= right)
                                                       & (sy >= top) & (sy <= bottom))
    idx = np.linspace(0, len(px) - 1, 120).round().astype(int)
    dx = np.maximum.reduce([left - px[idx], np.zeros(len(idx)), px[idx] - right])
    dy = np.maximum.reduce([top - py[idx], np.zeros(len(idx)), py[idx] - bottom])
    dots = 100.0 * np.mean(dx * dx + dy * dy < _DOT_R ** 2)
    fx, fy = w / 2 + (start[0] - cx) * s + shift, h / 2 - (start[1] - cy) * s
    box = (fx - FINISH_CLEAR_PX, fy - FINISH_CLEAR_PX, fx + FINISH_CLEAR_PX, fy + FINISH_CLEAR_PX)
    return lap, dots, map_render.boxes_in_rect([box], card) > 0


def test_a_partial_spend_never_covers_more_than_the_plain_fit():
    """Five shapes at the 1280x800, 1440x900, 1100x1300 and minimum-window map canvases: where the
    cap binds (the column cannot be cleared at 90 %), the move still never puts more lap px, more
    racing-dot positions or the start/finish mark under the card than the plain fit did. Every
    point moves right (or stays), and the shrink pulls the lap toward the centre."""
    canvases = {"1280x800": (764, 193), "1440x900": (917, 231), "1100x1300": (584, 382),
                "minimum": (553, 72)}
    partial = 0
    for name, (xs, ys) in _SHAPES.items():
        xs, ys = np.asarray(xs, float), np.asarray(ys, float)
        dx, dy = xs.max() - xs.min(), ys.max() - ys.min()
        cx = (xs.min() + xs.max()) / 2
        start = (xs[0], ys[0])
        edges = [(xs.min() - cx, _LAP_KEEP), (start[0] - cx, FINISH_CLEAR_PX)]
        for size, (w, h) in canvases.items():
            card = (8.0, 8.0, 8.0 + _CARD_W, 8.0 + min(174.0, h - 16.0))
            plain = min((w - 2 * _ROOM) / (dx * 1.04), (h - 2 * _ROOM) / (dy * 1.04))
            s, shift = race_fit(w, h, card[2] + _CHROME_INSET, dx * 1.04, dy * 1.04, _ROOM, edges)
            before = _coverage(xs, ys, start, w, h, plain, 0.0, card)
            after = _coverage(xs, ys, start, w, h, s, shift, card)
            partial += s < plain * (1 - RACE_FIT_MAX_LOSS) + 1e-12 and after[0] > 0
            assert after[0] <= before[0] + 1e-6, (name, size, "lap px", before, after)
            assert after[1] <= before[1], (name, size, "dot share", before, after)
            assert after[2] <= before[2], (name, size, "start/finish", before, after)
    assert partial >= 3, f"only {partial} partial spends among the cases"
    print(f"test_a_partial_spend_never_covers_more_than_the_plain_fit OK — {partial} partial "
          f"spends, none covers more")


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
    # Just clear, not centred in the column: the lap's paint and a corner label's gutter end at the
    # column's edge (to within the half px the view box's float size differs from the canvas by).
    ox, _, sx, _ = mv._data_to_px()
    left = ox + sx * float(min(_SHAPES["oval 2:1 (200x100 m)"][0]))
    column = card.x() + card.width() + _CHROME_INSET + _LAP_KEEP
    assert abs(left - column) <= 1.0, f"the lap starts at {left:.1f} px, the column ends at " \
                                      f"{column:.1f}"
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


def test_a_move_past_the_cap_spends_exactly_the_cap_and_covers_less():
    """The 5:1 oval cannot clear the card at 90 %: it spends exactly the cap, pushed to the right
    margin, and covers less of the lap than the plain fit (the first version kept the plain fit)."""
    mv, card = _with_card(_SHAPES["oval 5:1 (400x80 m)"])
    scale = abs(mv._data_to_px()[2])
    covered = _drawn_px(mv, _card_rect(card))
    card.show()
    _APP.processEvents()
    now = _drawn_px(mv, _card_rect(card))
    loss = 1 - abs(mv._data_to_px()[2]) / scale
    assert abs(loss - RACE_FIT_MAX_LOSS) < 0.002, f"spent {100 * loss:.2f} %, not the cap"
    assert now < covered - 100, f"the lap under the card went {covered:.0f} -> {now:.0f} px"
    _drop(mv)
    print(f"test_a_move_past_the_cap_spends_exactly_the_cap_and_covers_less OK — {covered:.0f} -> "
          f"{now:.0f} px at {100 * loss:.2f} %")


def test_the_stadium_at_1280x800_clears_the_card():
    """The reviewer's case: a stadium 3:1 at the 1280x800 map kept 420 px of its lap under the card
    (needing a little more than the cap); spending the cap leaves none of the line under it."""
    mv, card = _with_card(_SHAPES["stadium 3:1"], canvas=(764, 193))
    scale = abs(mv._data_to_px()[2])
    covered = _drawn_px(mv, _card_rect(card))
    card.show()
    _APP.processEvents()
    now = _drawn_px(mv, _card_rect(card))
    loss = 1 - abs(mv._data_to_px()[2]) / scale
    assert covered > 300, f"the fixture's stadium is not under the card ({covered:.0f} px)"
    assert now == 0.0, f"the stadium keeps {now:.0f} px under the card"
    assert loss <= RACE_FIT_MAX_LOSS + 0.002, f"spent {100 * loss:.2f} %"
    _drop(mv)
    print(f"test_the_stadium_at_1280x800_clears_the_card OK — {covered:.0f} -> 0 px at "
          f"{100 * loss:.2f} %")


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


def _labels_under_card(view):
    """The corner labels whose drawn plate (the TextItem's own scene rect, in canvas px) meets the
    race card's rect — a result check: labels are never an input to the fit."""
    mv, (left, top, right, bottom) = view.map, _card_rect(view.race_card)
    vp, to_vp = mv.widget.viewport().pos(), mv.widget.viewportTransform()
    hits = []
    for text in mv._corner_markers._texts:
        if not text.isVisible():
            continue
        r = to_vp.mapRect(text.sceneBoundingRect()).translated(vp.x(), vp.y())
        if r.left() < right and r.right() > left and r.top() < bottom and r.bottom() > top:
            hits.append(text.textItem.toPlainText())
    return hits


def _check_sizes(win, view):
    """Off the lap (its paint included) at the landscape sizes; at 1100x1300, where the card is
    half the canvas each way, less of the lap under it for at most the cap."""
    results = {}
    for size in ((1440, 900), (1280, 800), (1100, 1300)):
        win.resize(*size)
        _wait(300)
        view.map._fit_by_user()
        _APP.processEvents()
        plain, scale = _range(view.map), abs(view.map._data_to_px()[2])
        assert view.start_lap_race(), "the demo fields no race"
        view.race.toggle_play()            # paused: the race clock never runs on wall time here
        _wait(150)
        with view.map.grab_clean():        # the plain map: its lap under where the card is
            before = round(_lap_px_under_card(view))
        loss = 1 - abs(view.map._data_to_px()[2]) / scale
        results[size] = (_card_rect(view.race_card), before, round(_lap_px_under_card(view)),
                         round(100 * loss, 2), _labels_under_card(view))
        assert loss <= RACE_FIT_MAX_LOSS + 0.002, (size, loss)
        # A document grabbed mid-race shows the plain map (the card is out of it, so is its room)
        with view.map.grab_clean():
            assert _range(view.map) == plain, f"{size}: the document's map was framed for the card"
        view.end_lap_race()
        _APP.processEvents()
        assert _range(view.map) == plain, f"{size}: ending the race did not put the fit back"
    print("  card rect, lap px under it (6 px paint) plain -> race, scale loss %, labels under it:")
    for size, r in results.items():
        print(f"    {size[0]}x{size[1]}: {r}")
    for size in ((1280, 800), (1440, 900)):
        assert results[size][2] == 0, f"at {size} the race card covers {results[size][2]} px of the lap"
        # The label gutter (a constant, not an input from the labels) keeps every corner label as
        # laid out at race entry off the card, at no scale cost on the demo.
        assert results[size][4] == [], f"at {size} the card covers corner labels {results[size][4]}"
        assert results[size][3] == 0.0, f"at {size} the demo shrank {results[size][3]} %"
    tall = results[(1100, 1300)]
    assert tall[2] < tall[1], f"at 1100x1300 the card covers {tall[1]} -> {tall[2]} px"


def _check_resize_sweep(win, view):
    """A resize mid-race across #780's two snaps — at height 900 the width where the lap first
    touches the card's column (1470 -> 1472 moved it 155 px), at height 800 the width where the
    needed loss passes the cap (1082 -> 1084: 168 px and 9.6 %). 2 px steps; each moves the lap's
    ends by a few px, never a jump."""
    mv = view.map
    worst = []
    for h, w0, n in ((900, 1462, 9), (800, 1074, 9)):
        win.resize(w0, h)
        _wait(300)
        mv._fit_by_user()
        _APP.processEvents()
        assert view.start_lap_race()
        view.race.toggle_play()
        _wait(150)
        prev = None
        for i in range(n):
            win.resize(w0 + 2 * i, h)
            _wait(40)
            xs = np.concatenate([x for x, _ in mv._key_track_px()])
            now = (float(np.nanmin(xs)), float(np.nanmax(xs)), abs(mv._data_to_px()[2]))
            if prev is not None:
                worst.append((h, w0 + 2 * i, max(abs(now[0] - prev[0]), abs(now[1] - prev[1])),
                              abs(now[2] / prev[2] - 1)))
            prev = now
        view.end_lap_race()
        _APP.processEvents()
    px = max(worst, key=lambda r: r[2])
    sc = max(worst, key=lambda r: r[3])
    print(f"  resize sweep: worst step {px[2]:.1f} px (h {px[0]}, w {px[1]}), scale "
          f"{100 * sc[3]:.2f} % (h {sc[0]}, w {sc[1]})")
    assert px[2] <= 4.0, f"the track jumped {px[2]:.1f} px at {px[1]}x{px[0]}"
    assert sc[3] <= 0.01, f"the scale jumped {100 * sc[3]:.2f} % at {sc[1]}x{sc[0]}"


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
            _check_resize_sweep(win, view)
        finally:
            win.close()
            win.deleteLater()
            _APP.processEvents()
    print("test_the_real_window_keeps_the_race_card_off_the_demo_track OK")


if __name__ == "__main__":
    test_the_column_is_cleared_by_the_least_move_and_at_most_the_cap()
    test_the_fit_is_continuous_across_both_thresholds()
    test_a_partial_spend_never_covers_more_than_the_plain_fit()
    test_a_track_under_the_card_is_framed_beside_it_and_put_back_after()
    test_a_move_past_the_cap_spends_exactly_the_cap_and_covers_less()
    test_the_stadium_at_1280x800_clears_the_card()
    test_a_view_the_driver_moved_is_left_alone()
    test_the_real_window_keeps_the_race_card_off_the_demo_track()
    print("\nall race-card fit tests passed")
