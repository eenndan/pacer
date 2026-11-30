"""The map key goes where the track is not (cool/map-key-off-the-track).

The key was pinned to the map's bottom-left. At the landscape window sizes the track spans 37-42 %
of the map's width, so that corner is empty; a tall, narrow window fits the track by its WIDTH
instead, and at 1100x1300 on the demo the plate sat on the lap and on the C5 label. The ruling:
the map shows the track first, so the key never covers track, a corner label, the start/finish
mark or the playhead when some corner lets it cover none of them.

  * the pure rule (studio/map_render.choose_key_corner): bottom-left first — so nothing moves where
    it was already clear — then bottom-right, then top-left; the first corner that covers nothing.
    Only when every corner would cover something does the plate fold to its title chip, in the
    corner where that covers least;
  * MapView on synthetic tracks of other shapes: a triangle whose bottom-left vertex is in the key's
    home (the key goes bottom-right), and a rectangle filling the canvas (no corner is clear: the
    key folds, the user's click opens it and nothing refolds it, nothing is written to prefs);
  * placement follows the FITTED view: a zoom that brings the track under the key does not move it;
  * the real window on the demo: off the track at 1100x1300 (this fails on the unfixed tree), and
    exactly where it always was at 1280x800 and 1440x900.

Run:
    QT_QPA_PLATFORM=offscreen python tests/test_map_key_placement.py
"""
import math
import os
import sys
import tempfile
from types import SimpleNamespace

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

os.environ["PACER_NO_MEDIA"] = "1"
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

# The prefs seam FIRST: MapView reads and writes the key's collapse (test_map_key's idiom).
from studio import prefs  # noqa: E402

_SEAM = tempfile.mkdtemp(prefix="pacer-test-map-key-placement-")
prefs._app_support_dir = (lambda d=_SEAM: d)

from _qtapp import themed_app  # noqa: E402
from PySide6.QtCore import QEventLoop, QPoint, QPointF, Qt, QTimer  # noqa: E402
from PySide6.QtGui import QMouseEvent  # noqa: E402

_APP = themed_app()

from _synthetic import bare_session  # noqa: E402

from studio import map_render  # noqa: E402
from studio.map_render import choose_key_corner, key_rect, track_px_in_rect  # noqa: E402
from studio.map_view import _CHROME_INSET, MapView  # noqa: E402

_KEY = (170, 106)       # the plate's expanded size, for the pure tests
_CHIP = (170, 34)       # ...and its title chip


# ------------------------------------------------------------------- the pure rule
def test_a_horizontal_line_is_measured_exactly_and_a_nan_breaks_it():
    rect = (10.0, 10.0, 60.0, 30.0)
    runs = [(np.array([0.0, 100.0]), np.array([20.0, 20.0]))]
    assert track_px_in_rect(runs, rect) == 50.0
    assert track_px_in_rect(runs, rect, pad=5.0) == 60.0
    broken = [(np.array([0.0, 30.0, np.nan, 40.0, 100.0]), np.full(5, 20.0))]
    assert track_px_in_rect(broken, rect) == 20.0 + 20.0       # 10-30 and 40-60, not 30-40
    assert track_px_in_rect([(np.array([0.0, 100.0]), np.array([50.0, 50.0]))], rect) == 0.0
    diagonal = [(np.array([10.0, 60.0]), np.array([10.0, 30.0]))]
    assert abs(track_px_in_rect(diagonal, rect) - math.hypot(50.0, 20.0)) < 1e-9
    print("test_a_horizontal_line_is_measured_exactly_and_a_nan_breaks_it OK")


def test_the_preferred_corner_wins_whenever_it_is_clear():
    """An empty corner is never traded for another: bottom-left stays wherever it covers nothing."""
    runs = [(np.array([300.0, 600.0]), np.array([150.0, 150.0]))]     # through the middle only
    assert choose_key_corner(runs, [], 900, 320, [_KEY, _CHIP], 8) == ("bottom-left", 0, 0.0, 0)
    assert choose_key_corner([], [], 900, 320, [_KEY], 8)[:2] == ("bottom-left", 0)
    print("test_the_preferred_corner_wins_whenever_it_is_clear OK")


def test_the_first_clear_corner_in_order():
    W, H = 900, 320
    bl = key_rect("bottom-left", W, H, *_KEY, 8)
    br = key_rect("bottom-right", W, H, *_KEY, 8)
    through = lambda r: (np.array([r[0] - 5, r[2] + 5]), np.full(2, (r[1] + r[3]) / 2))  # noqa: E731
    assert choose_key_corner([through(bl)], [], W, H, [_KEY, _CHIP], 8)[:2] == ("bottom-right", 0)
    assert choose_key_corner([through(bl), through(br)], [], W, H, [_KEY, _CHIP], 8)[:2] \
        == ("top-left", 0)
    # a corner label alone is enough to move the plate (the C5 the tall window hid)
    label = (bl[0] + 10, bl[1] + 10, bl[0] + 33, bl[1] + 32)
    assert choose_key_corner([], [label], W, H, [_KEY, _CHIP], 8)[:2] == ("bottom-right", 0)
    # the line's own paint counts: a line 3 px outside the plate is still under its edge
    near = [(np.array([0.0, 900.0]), np.full(2, bl[1] - 3.0))]
    assert choose_key_corner(near, [], W, H, [_KEY], 8, corners=("bottom-left",))[2] > 0
    assert choose_key_corner(near, [], W, H, [_KEY], 8, corners=("bottom-left",), pad=0.0)[2] == 0
    print("test_the_first_clear_corner_in_order OK")


def test_the_chip_only_when_every_corner_covers_something():
    W, H = 900, 320
    # A frame round the whole canvas, 20 px in: every corner's full plate sits on it.
    fx = np.array([20.0, 880.0, 880.0, 20.0, 20.0])
    fy = np.array([20.0, 20.0, 300.0, 300.0, 20.0])
    corner, si, px, _nb = choose_key_corner([(fx, fy)], [], W, H, [_KEY, _CHIP], 8)
    assert si == 1 and px > 0, (corner, si, px)
    # ...and the chip goes where it covers least: on the frame the chip covers the same in each
    # corner, so the earlier corner keeps it
    assert corner == "bottom-left", corner
    # with the chip not allowed (the user's own choice), the full plate takes the least corner
    corner, si, px, _nb = choose_key_corner([(fx, fy)], [], W, H, [_KEY], 8)
    assert si == 0 and px > 0
    # a frame only round the TOP-left: the chip clears the bottom corners, so it takes the first
    tl = (np.array([20.0, 200.0, 200.0, 20.0, 20.0]), np.array([20.0, 20.0, 130.0, 130.0, 20.0]))
    bl_hit = (np.array([0.0, 200.0]), np.full(2, 240.0))   # under the plate, above the chip
    br_hit = (np.array([700.0, 900.0]), np.full(2, 240.0))
    assert choose_key_corner([tl, bl_hit, br_hit], [], W, H, [_KEY, _CHIP], 8)[:2] \
        == ("bottom-left", 1)
    print("test_the_chip_only_when_every_corner_covers_something OK")


def test_the_bottom_row_never_leaves_the_top_of_a_short_canvas():
    assert key_rect("bottom-left", 900, 60, *_KEY, 8) == (8.0, 8.0, 178.0, 114.0)
    assert key_rect("bottom-right", 900, 320, *_KEY, 8) == (722.0, 206.0, 892.0, 312.0)
    assert key_rect("top-left", 900, 320, *_KEY, 8) == (8.0, 8.0, 178.0, 114.0)
    print("test_the_bottom_row_never_leaves_the_top_of_a_short_canvas OK")


# ---------------------------------------------------------- MapView on synthetic shapes
def _session(xs, ys):
    """A bare Session drawing one closed loop (test_map_key's read surface, any shape)."""
    xs, ys = np.asarray(xs, float), np.asarray(ys, float)
    n = len(xs)
    t = np.arange(n) * 0.1
    sp = np.linspace(20.0, 60.0, n)
    s = bare_session(best=0, valid=[0])
    s.tx, s.ty, s.tt, s.tv = xs, ys, t, sp
    line = SimpleNamespace(first=SimpleNamespace(x=xs[0] - 5.0, y=ys[0]),
                           second=SimpleNamespace(x=xs[0] + 5.0, y=ys[0]))
    s.laps = SimpleNamespace(sectors=SimpleNamespace(start_line=line, sector_lines=[]))
    s.lap_trace_segments = lambda lid: [SimpleNamespace(xs=xs, ys=ys, measured=True)]
    s.lap_trace_xy = lambda lid: (xs, ys)
    s.lap_channels = lambda lid: {"t_telemetry_s": t, "x_m": xs, "y_m": ys, "speed_kmh": sp,
                                  "dist_m": np.linspace(0.0, 500.0, n)}
    s.delta = lambda ids, x_mode="distance": (0, {}, {})
    return s


def _loop(corners, per_side=60):
    """A closed polyline through `corners` (metres), densely sampled."""
    pts = list(corners) + [corners[0]]
    xs, ys = [], []
    for (x0, y0), (x1, y1) in zip(pts[:-1], pts[1:], strict=True):
        u = np.linspace(0.0, 1.0, per_side, endpoint=False)
        xs.append(x0 + (x1 - x0) * u)
        ys.append(y0 + (y1 - y0) * u)
    return np.concatenate(xs), np.concatenate(ys)


# A right triangle with a vertex in each LEFT corner and the top-right: its hypotenuse runs from
# the top-right to the bottom-left, so the bottom-right corner is the one empty one.
_TRIANGLE = ((0.0, 0.0), (0.0, 320.0), (900.0, 320.0))
# A rectangle of the canvas's own shape: the track runs round every edge, no corner is empty.
_FRAME = ((0.0, 0.0), (900.0, 0.0), (900.0, 320.0), (0.0, 320.0))


def _map(shape, w=900, h=320):
    mv = MapView(_session(*_loop(shape)))
    mv.set_current_lap(0)       # the lap line _drawn_px measures (the trace alone is under it)
    # One corner label, mid-canvas, clear of every corner: with labels on the map a zoom's range
    # change re-lays them out, which is the path that could re-place the key mid-gesture.
    cx = sum(p[0] for p in shape) / len(shape)
    cy = sum(p[1] for p in shape) / len(shape)
    mv.set_corners([("C1", cx, cy, 1)])
    mv.resize(w, h)
    mv.show()
    for _ in range(4):
        _APP.processEvents()
    return mv


def _drop(mv):
    mv.hide()
    mv.deleteLater()
    _APP.processEvents()


def _press(widget, y=8):
    pos = QPoint(widget.width() // 2, y)
    widget.mousePressEvent(QMouseEvent(
        QMouseEvent.Type.MouseButtonPress, pos, widget.mapToGlobal(pos),
        Qt.LeftButton, Qt.LeftButton, Qt.NoModifier))
    for _ in range(3):
        _APP.processEvents()


def _drawn_px(mv, rect):
    """The px of the drawn LAP under `rect`, measured here and not by the code under test: the lap
    overlay's points mapped through Qt's own float transform, each segment sampled every 0.5 px."""
    vb = mv.plot.getViewBox()
    vp, to_vp = mv.widget.viewport().pos(), mv.widget.viewportTransform()
    left, top, right, bottom = rect
    covered = 0.0
    for it in mv._current_overlay._items:
        xs, ys = it.getData()
        pts = [to_vp.map(vb.mapViewToScene(QPointF(float(x), float(y))))
               for x, y in zip(xs, ys, strict=True) if np.isfinite(x) and np.isfinite(y)]
        P = np.array([(p.x() + vp.x(), p.y() + vp.y()) for p in pts])
        for (x0, y0), (x1, y1) in zip(P[:-1], P[1:], strict=True):
            seg = math.hypot(x1 - x0, y1 - y0)
            k = max(int(seg * 2), 1)
            u = (np.arange(k) + 0.5) / k
            sx, sy = x0 + (x1 - x0) * u, y0 + (y1 - y0) * u
            inside = (sx >= left) & (sx <= right) & (sy >= top) & (sy <= bottom)
            covered += seg * inside.mean()
    return covered


def _key_rect(mv):
    k = mv._map_key
    return (k.x(), k.y(), k.x() + k.width(), k.y() + k.height())


def test_a_track_in_the_keys_corner_sends_the_key_to_the_empty_one():
    prefs.set_map_key_collapsed(False)
    mv = _map(_TRIANGLE)
    key = mv._map_key
    home = key_rect("bottom-left", mv.widget.width(), mv.widget.height(), key.width(),
                    key.expanded_height(), _CHROME_INSET)
    assert _drawn_px(mv, home) > 50, "the fixture's vertex is not under the key's home"
    assert mv._key_corner == "bottom-right", mv._key_corner
    assert not key.painted_collapsed()
    assert key.x() == mv.widget.width() - key.width() - _CHROME_INSET
    assert key.y() == mv.widget.height() - key.height() - _CHROME_INSET
    assert _drawn_px(mv, _key_rect(mv)) == 0.0
    _drop(mv)
    print("test_a_track_in_the_keys_corner_sends_the_key_to_the_empty_one OK")


def test_placement_follows_the_fit_not_a_zoom():
    """A wheel zoom that brings the line under the key leaves the key where it is (it would chase
    the user's gesture otherwise); Fit re-measures. The zoom is driven the way pyqtgraph's own wheel
    handler does it: the range changes FIRST, the manual-range signal follows."""
    prefs.set_map_key_collapsed(False)
    mv = _map(_TRIANGLE)
    vb = mv.plot.getViewBox()
    assert mv._key_corner == "bottom-right"
    before = _key_rect(mv)
    ox, oy, sx, sy = mv._data_to_px()
    centre = QPointF((100.0 - ox) / sx, (200.0 - oy) / sy)    # canvas px (100, 200), in metres
    vb.scaleBy(s=(1 / 3, 1 / 3), center=centre)
    vb.sigRangeChangedManually.emit(vb.state["mouseEnabled"])
    for _ in range(3):
        _APP.processEvents()
    assert _key_rect(mv) == before and not mv._map_key.painted_collapsed(), (
        f"the key chased the zoom: {before} -> {_key_rect(mv)} ({mv._key_corner}, folded "
        f"{mv._map_key.painted_collapsed()})")
    assert _drawn_px(mv, _key_rect(mv)) > 0, "the zoom did not bring the line under the key"
    mv._fit_by_user()
    _APP.processEvents()
    assert mv._key_corner == "bottom-right" and _drawn_px(mv, _key_rect(mv)) == 0.0
    _drop(mv)
    print("test_placement_follows_the_fit_not_a_zoom OK")


def test_no_clear_corner_folds_the_key_and_the_users_click_wins():
    prefs.set_map_key_collapsed(False)
    stored = os.path.join(_SEAM, "prefs.json")
    mv = _map(_FRAME)
    key = mv._map_key
    writes = []
    key._on_toggle = writes.append
    assert key.painted_collapsed() and key.crowd_folded() and not key.collapsed()
    assert key.height() == key.collapsed_height()
    assert "every corner" in key.toolTip()
    before = open(stored).read() if os.path.exists(stored) else None
    _press(key)
    assert not key.painted_collapsed() and key.height() == key.expanded_height()
    assert not writes and prefs.map_key_collapsed() is False
    assert (open(stored).read() if os.path.exists(stored) else None) == before
    # a re-fit (a resize) measures again — and leaves his open plate open
    mv.resize(880, 320)
    for _ in range(4):
        _APP.processEvents()
    mv._fit_view()
    assert not key.painted_collapsed(), "the fold came back over the user's own click"
    # his explicit collapse is the ordinary, saved toggle; and his re-open stays open too
    _press(key)
    assert key.collapsed() and writes == [True]
    _press(key)
    mv._fit_view()
    assert not key.painted_collapsed() and writes == [True, False]
    _drop(mv)
    # the next map (the next recording) starts measured again
    mv = _map(_FRAME)
    assert mv._map_key.crowd_folded()
    _drop(mv)
    print("test_no_clear_corner_folds_the_key_and_the_users_click_wins OK")


def test_a_collapsed_key_is_placed_at_its_collapsed_size_and_stays_collapsed():
    prefs.set_map_key_collapsed(True)
    mv = _map(_FRAME)
    key = mv._map_key
    assert key.collapsed() and not key.crowd_folded() and key.height() == key.collapsed_height()
    _drop(mv)
    prefs.set_map_key_collapsed(False)
    print("test_a_collapsed_key_is_placed_at_its_collapsed_size_and_stays_collapsed OK")


# ------------------------------------------------------------- the real window, the demo
def _wait(ms):
    loop = QEventLoop()
    QTimer.singleShot(ms, loop.quit)
    loop.exec()


def test_the_real_window_keeps_the_key_off_the_demo_track():
    """1100x1300 (tall, narrow): the plate covered ~1/15 of the lap and C5 on the unfixed tree. At
    1280x800 and 1440x900 the plate is exactly where it always was: bottom-left, open."""
    from studio.app import StudioWindow
    from studio.dev import make_demo

    prefs.set_map_key_collapsed(False)
    with tempfile.TemporaryDirectory(prefix="key_placement_") as folder:
        rec = os.path.join(folder, "demo.mp4")
        make_demo.make(rec, render=False)
        win = StudioWindow([])
        try:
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
            results = {}
            for size in ((1100, 1300), (1280, 800), (1440, 900)):
                win.resize(*size)
                _wait(300)
                mv = view.map
                key = mv._map_key
                rect = _key_rect(mv)
                under = [t.textItem.toPlainText()
                         for t, (hw, hh) in zip(mv._corner_markers._texts,
                                                mv._corner_markers._half, strict=True)
                         if _label_hits(mv, t, hw, hh, rect)]
                results[size] = (rect, round(_drawn_px(mv, rect)), under,
                                 key.painted_collapsed(), mv.widget.height())
            print("  key rect, lap px under it, labels under it, folded, canvas height:")
            for size, r in results.items():
                print(f"    {size[0]}x{size[1]}: {r}")
            rect, px, under, folded, _h = results[(1100, 1300)]
            assert px == 0 and not under, (
                f"at 1100x1300 the map key {rect} covers {px} px of the lap and {under}")
            for size in ((1280, 800), (1440, 900)):
                rect, px, under, folded, canvas = results[size]
                k = view.map._map_key
                pinned = (_CHROME_INSET, canvas - k.expanded_height() - _CHROME_INSET,
                          _CHROME_INSET + k.width(), canvas - _CHROME_INSET)
                assert rect == pinned and not folded, (size, rect, pinned, folded)
                assert px == 0 and not under, (size, px, under)
        finally:
            win.close()
            win.deleteLater()
            _APP.processEvents()
    print("test_the_real_window_keeps_the_key_off_the_demo_track OK")


def _label_hits(mv, text, hw, hh, rect):
    vb = mv.plot.getViewBox()
    vp, to_vp = mv.widget.viewport().pos(), mv.widget.viewportTransform()
    c = to_vp.map(vb.mapViewToScene(text.pos()))
    cx, cy = c.x() + vp.x(), c.y() + vp.y()
    return cx + hw > rect[0] and cx - hw < rect[2] and cy + hh > rect[1] and cy - hh < rect[3]


if __name__ == "__main__":
    test_a_horizontal_line_is_measured_exactly_and_a_nan_breaks_it()
    test_the_preferred_corner_wins_whenever_it_is_clear()
    test_the_first_clear_corner_in_order()
    test_the_chip_only_when_every_corner_covers_something()
    test_the_bottom_row_never_leaves_the_top_of_a_short_canvas()
    test_a_track_in_the_keys_corner_sends_the_key_to_the_empty_one()
    test_placement_follows_the_fit_not_a_zoom()
    test_no_clear_corner_folds_the_key_and_the_users_click_wins()
    test_a_collapsed_key_is_placed_at_its_collapsed_size_and_stays_collapsed()
    test_the_real_window_keeps_the_key_off_the_demo_track()
    print(f"\nall map-key placement tests passed ({map_render.KEY_CORNERS})")
