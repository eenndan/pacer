"""The map key moves off the track when its home corner would cover it (cool/map-key-off-the-track).

The key is pinned to the map's bottom-left. At the landscape window sizes the track spans 37-42 %
of the map's width, so that corner is empty; a tall, narrow window fits the track by its WIDTH
instead, and at 1100x1300 on the demo the plate sat on 180 px of the lap and on the C5 label.

The ruling (move only, never fold): bottom-left as before, unless it covers the lap line or the
start/finish mark and bottom-right or top-left covers neither — then the key takes that corner. No
clear corner: bottom-left, as on main. The plate's open/collapsed form and what is saved are main's.
It is re-measured only when a fresh map, a resize or the Fit button re-fits OUR frame, and it is
sticky across resizes. Labels and the playhead are not part of the decision: they move on every lap.

  * the pure rule (studio/map_render.choose_key_corner), stickiness included;
  * MapView on synthetic shapes: a triangle with a vertex in the key's home (the key goes
    bottom-right, open); a frame under every corner (it stays home, as on main);
  * playback: twelve lap changes with jittered brake glyphs and corner labels never move it (the
    previous version of this change re-placed it on every relayout and hopped between corners);
  * a resize sweep: at most one move, and no hop back home while its corner stays clear;
  * five track shapes at the 1280x800 and 1440x900 map canvases: the key is open in every one, and
    either where main put it or in a corner clear of the line;
  * the real window on the demo: off the lap at 1100x1300 (fails on the unfixed tree), and exactly
    where it always was at 1280x800 and 1440x900.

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

# The prefs seam FIRST: MapView reads the key's collapse (test_map_key's idiom).
from studio import prefs  # noqa: E402

_SEAM = tempfile.mkdtemp(prefix="pacer-test-map-key-placement-")
prefs._app_support_dir = (lambda d=_SEAM: d)

from _qtapp import themed_app  # noqa: E402
from PySide6.QtCore import QEventLoop, QPointF, QTimer  # noqa: E402

_APP = themed_app()

from _synthetic import bare_session  # noqa: E402

from studio.map_render import (  # noqa: E402
    KEY_TRACK_CLEAR_PX,
    choose_key_corner,
    key_rect,
    track_px_in_rect,
)
from studio.map_view import _CHROME_INSET, MapView  # noqa: E402

_W, _H, _KW, _KH = 900, 320, 170, 106


# ------------------------------------------------------------------- the pure rule
def _through(rect):
    """A horizontal line across the middle of `rect`, 5 px past each side."""
    return (np.array([rect[0] - 5, rect[2] + 5]), np.full(2, (rect[1] + rect[3]) / 2))


def _rect(corner):
    return key_rect(corner, _W, _H, _KW, _KH, 8)


def _choose(runs, boxes=(), current="bottom-left", **kw):
    return choose_key_corner(runs, list(boxes), _W, _H, _KW, _KH, 8, current=current, **kw)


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


def test_home_unless_home_covers_the_line_and_another_corner_does_not():
    middle = [(np.array([300.0, 600.0]), np.array([150.0, 150.0]))]
    assert _choose(middle) == "bottom-left"
    assert _choose([]) == "bottom-left"
    bl, br, tl = _rect("bottom-left"), _rect("bottom-right"), _rect("top-left")
    assert _choose([_through(bl)]) == "bottom-right"
    assert _choose([_through(bl), _through(br)]) == "top-left"
    # no clear corner: home, exactly as on main
    assert _choose([_through(bl), _through(br), _through(tl)]) == "bottom-left"
    # the start/finish mark counts as track
    finish = (bl[0] + 40, bl[1] + 40, bl[0] + 80, bl[1] + 80)
    assert _choose([], [finish]) == "bottom-right"
    # the line's own paint counts: 3 px outside the plate is still under its edge
    near = [(np.array([0.0, 900.0]), np.full(2, bl[1] - 3.0))]
    assert _choose(near, corners=("bottom-left", "bottom-right")) == "bottom-left"   # BR covered too
    assert track_px_in_rect(near, bl, pad=6.0) > 0 and track_px_in_rect(near, bl) == 0
    print("test_home_unless_home_covers_the_line_and_another_corner_does_not OK")


def test_the_corner_is_sticky():
    """Kept while clear; moved only when covered and a clear corner exists; home only when home is
    clear AND where it is now is not."""
    bl, br = _rect("bottom-left"), _rect("bottom-right")
    assert _choose([], current="bottom-right") == "bottom-right"            # both clear: stays
    assert _choose([_through(br)], current="bottom-right") == "bottom-left"  # covered, home clear
    assert _choose([_through(br), _through(bl)], current="bottom-right") == "top-left"
    # covered everywhere: home, as on main
    tl = _rect("top-left")
    assert _choose([_through(br), _through(bl), _through(tl)], current="bottom-right") \
        == "bottom-left"
    assert _choose([_through(bl)], current="top-left") == "top-left"         # still clear: stays
    print("test_the_corner_is_sticky OK")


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


def _ellipse(a, b, n=360):
    u = np.linspace(0.0, 2 * math.pi, n, endpoint=False)
    return a * np.cos(u), b * np.sin(u)


def _stadium(length, radius, n=400):
    """Two straights of `length` joined by half circles of `radius`."""
    u = np.linspace(0.0, 1.0, n, endpoint=False)
    per = 2 * length + 2 * math.pi * radius
    d = u * per
    xs, ys = np.empty(n), np.empty(n)
    for i, s in enumerate(d):
        if s < length:
            xs[i], ys[i] = -length / 2 + s, -radius
        elif s < length + math.pi * radius:
            a = (s - length) / radius - math.pi / 2
            xs[i], ys[i] = length / 2 + radius * math.cos(a), radius * math.sin(a)
        elif s < 2 * length + math.pi * radius:
            xs[i], ys[i] = length / 2 - (s - length - math.pi * radius), radius
        else:
            a = (s - 2 * length - math.pi * radius) / radius + math.pi / 2
            xs[i], ys[i] = -length / 2 + radius * math.cos(a), radius * math.sin(a)
    return xs, ys


def _figure8(a=150.0, b=225.0, n=400):
    u = np.linspace(0.0, 2 * math.pi, n, endpoint=False)
    return a * np.cos(u), b * np.sin(u) * np.cos(u)


# A right triangle with a vertex in each LEFT corner and the top-right: its hypotenuse runs from
# the top-right to the bottom-left, so the bottom-right corner is the one empty one.
_TRIANGLE = ((0.0, 0.0), (0.0, 320.0), (900.0, 320.0))
# A rectangle of the canvas's own shape: the track runs round every edge, no corner is empty.
_FRAME = ((0.0, 0.0), (900.0, 0.0), (900.0, 320.0), (0.0, 320.0))


def _map(xy, w=900, h=320, corners=None):
    xs, ys = xy
    mv = MapView(_session(xs, ys))
    mv.set_current_lap(0)       # the lap line the key avoids (the faint trace alone is not it)
    if corners is not None:
        mv.set_corners(corners)
    mv.resize(w, h)
    mv.show()
    for _ in range(4):
        _APP.processEvents()
    return mv


def _size_canvas(mv, w, h):
    """Resize the view so its PLOT canvas is w x h (the map canvas of a real window size)."""
    for _ in range(3):
        mv.resize(mv.width() + w - mv.widget.width(), mv.height() + h - mv.widget.height())
        for _ in range(3):
            _APP.processEvents()


def _drop(mv):
    mv.hide()
    mv.deleteLater()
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


def _home_rect(mv):
    """Where main pins the key: bottom-left, at its current height."""
    k = mv._map_key
    return key_rect("bottom-left", mv.widget.width(), mv.widget.height(), k.width(), k.height(),
                    _CHROME_INSET)


def test_a_track_in_the_keys_corner_sends_the_key_to_the_empty_one():
    prefs.set_map_key_collapsed(False)
    mv = _map(_loop(_TRIANGLE))
    key = mv._map_key
    assert _drawn_px(mv, _home_rect(mv)) > 50, "the fixture's vertex is not under the key's home"
    assert mv._key_corner == "bottom-right", mv._key_corner
    assert not key.painted_collapsed(), "the key folded: this change only moves it"
    assert key.x() == mv.widget.width() - key.width() - _CHROME_INSET
    assert key.y() == mv.widget.height() - key.height() - _CHROME_INSET
    assert _drawn_px(mv, _key_rect(mv)) == 0.0
    _drop(mv)
    # under every corner: home, open, exactly as main
    mv = _map(_loop(_FRAME))
    assert mv._key_corner == "bottom-left" and not mv._map_key.painted_collapsed()
    assert _key_rect(mv) == tuple(int(v) for v in _home_rect(mv))
    _drop(mv)
    print("test_a_track_in_the_keys_corner_sends_the_key_to_the_empty_one OK")


def test_placement_follows_the_fit_not_a_zoom():
    """A wheel zoom that brings the line under the key leaves the key where it is; Fit re-measures.
    Driven as pyqtgraph's wheel handler does: the range changes first, the manual signal follows."""
    prefs.set_map_key_collapsed(False)
    mv = _map(_loop(_TRIANGLE), corners=[("C1", 300.0, 213.0, 1)])
    vb = mv.plot.getViewBox()
    assert mv._key_corner == "bottom-right"
    before = _key_rect(mv)
    ox, oy, sx, sy = mv._data_to_px()
    centre = QPointF((100.0 - ox) / sx, (200.0 - oy) / sy)    # canvas px (100, 200), in metres
    vb.scaleBy(s=(1 / 3, 1 / 3), center=centre)
    vb.sigRangeChangedManually.emit(vb.state["mouseEnabled"])
    for _ in range(3):
        _APP.processEvents()
    assert _key_rect(mv) == before, f"the key chased the zoom: {before} -> {_key_rect(mv)}"
    assert _drawn_px(mv, _key_rect(mv)) > 0, "the zoom did not bring the line under the key"
    mv._fit_by_user()
    _APP.processEvents()
    assert mv._key_corner == "bottom-right" and _drawn_px(mv, _key_rect(mv)) == 0.0
    _drop(mv)
    print("test_placement_follows_the_fit_not_a_zoom OK")


def test_playback_lap_changes_never_move_the_key():
    """The review's probe: every lap change redraws the brake glyphs, which re-lays the corner
    labels out. Twelve laps, each with its own jittered brake points and labels — some of them
    grazing the key's plate — and the key does not move or change form once."""
    prefs.set_map_key_collapsed(False)
    rng = np.random.default_rng(7)
    mv = _map(_loop(_TRIANGLE), corners=[("C1", 300.0, 213.0, 1)])
    key = mv._map_key
    seen = {(_key_rect(mv), key.painted_collapsed())}
    for lap in range(12):
        mv.set_current_lap(lap % 3)
        jx = rng.normal(0.0, 15.0, 3)
        brakes = [(float(450 + jx[0]), float(160 + jx[1]), 0.3), (float(820 + jx[2]), 300.0, 0.5)]
        mv.set_brake_markers([(brakes, "#ffaa00")])
        # labels near the empty bottom-right corner (metres ~ (800, 40)) and in the middle
        mv.set_corners([("C1", float(800 + jx[0]), float(40 + jx[1]), 1),
                        ("C2", float(300 + jx[2]), 213.0, -1)])
        _APP.processEvents()
        seen.add((_key_rect(mv), key.painted_collapsed()))
    assert len(seen) == 1, f"the key moved during playback: {sorted(seen)}"
    _drop(mv)
    print(f"test_playback_lap_changes_never_move_the_key OK — 12 laps, one place {seen}")


def test_a_resize_sweep_moves_the_key_at_most_once_and_never_hops_back():
    """Narrowing past the width where home starts covering the line moves the key once; widening
    back does not send it home while its corner stays clear (the sticky band)."""
    prefs.set_map_key_collapsed(False)
    mv = _map(_loop(_TRIANGLE), w=1500)
    assert mv._key_corner == "bottom-left", "at 1500 px the triangle should leave home clear"
    path = []
    for w in list(range(1500, 899, -50)) + list(range(950, 1501, 50)):       # 13 + 12 widths
        _size_canvas(mv, w, mv.widget.height())
        path.append(mv._key_corner)
    moves = [(i, a, b) for i, (a, b) in enumerate(zip(path, path[1:], strict=False)) if a != b]
    assert len(moves) == 1 and moves[0][1:] == ("bottom-left", "bottom-right"), (moves, path)
    assert path[-1] == "bottom-right", "the key hopped back home although its corner stayed clear"
    _drop(mv)
    print(f"test_a_resize_sweep_moves_the_key_at_most_once_and_never_hops_back OK — {moves}")


# Five track shapes, wide to tall, symmetric and not.
_SHAPES = {
    "oval 5:1 (400x80 m)": _ellipse(200.0, 40.0),
    "oval 2:1 (200x100 m)": _ellipse(100.0, 50.0),
    "stadium 3:1": _stadium(240.0, 60.0),
    "figure-8": _figure8(),
    "triangle (vertex in the key's home)": _loop(_TRIANGLE),
}
# The map canvas at the two tuned window sizes (measured on the demo window).
_CANVASES = {"1280x800": (764, 193), "1440x900": (917, 231)}


def test_five_shapes_at_the_tuned_sizes_keep_the_key_open_and_off_the_line():
    """The key is OPEN in every shape (this change never folds it) and either where main pins it
    or in a corner clear of the line. Prints main's and this change's corner and lap px."""
    prefs.set_map_key_collapsed(False)
    rows = []
    for name, xy in _SHAPES.items():
        for size, (cw, ch) in _CANVASES.items():
            mv = _map(xy)
            _size_canvas(mv, cw, ch)
            # As a recording OPENED at this size: forget the corner the 900x320 build painted
            # (the sticky rule would keep it), so the measurement starts from home.
            mv._map_key.painted_once = False
            mv._key_corner = "bottom-left"
            mv._fit_by_user()
            _APP.processEvents()
            key = mv._map_key
            assert (mv.widget.width(), mv.widget.height()) == (cw, ch), (mv.widget.size(), cw, ch)
            home = _home_rect(mv)
            main_px, now_px = _drawn_px(mv, home), _drawn_px(mv, _key_rect(mv))
            # ...and within the line's paint margin, as the rule counts it
            main_pad = track_px_in_rect(mv._key_track_px(), home, KEY_TRACK_CLEAR_PX)
            rows.append((name, size, round(main_px), round(main_pad), mv._key_corner,
                         round(now_px)))
            assert not key.painted_collapsed(), (name, size, "folded")
            assert mv._key_corner == "bottom-left" or now_px == 0.0, rows[-1]
            if mv._key_corner == "bottom-left":
                assert _key_rect(mv) == tuple(int(v) for v in home), (name, size)
            _drop(mv)
    print("  shape | canvas | main: bottom-left lap px (within 6 px) | PR: corner, lap px")
    for r in rows:
        print(f"    {r[0]} | {r[1]} | {r[2]} ({r[3]}) | {r[4]}, {r[5]}")
    print("test_five_shapes_at_the_tuned_sizes_keep_the_key_open_and_off_the_line OK")


# ------------------------------------------------------------- the real window, the demo
def _wait(ms):
    loop = QEventLoop()
    QTimer.singleShot(ms, loop.quit)
    loop.exec()


def _label_hits(mv, text, hw, hh, rect):
    vb = mv.plot.getViewBox()
    vp, to_vp = mv.widget.viewport().pos(), mv.widget.viewportTransform()
    c = to_vp.map(vb.mapViewToScene(text.pos()))
    cx, cy = c.x() + vp.x(), c.y() + vp.y()
    return cx + hw > rect[0] and cx - hw < rect[2] and cy + hh > rect[1] and cy - hh < rect[3]


def test_the_real_window_keeps_the_key_off_the_demo_track():
    """1100x1300 (tall, narrow): the plate covered 180 px of the lap on the unfixed tree. At
    1280x800 and 1440x900 the plate is exactly where it always was: bottom-left, open. Labels are
    not part of the rule; whether C5 is still covered is printed, not asserted."""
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
            # The tuned sizes first (the window opened at 1440x900): from 1100x1300 the key would
            # stay bottom-right on the way back, by the sticky rule, while that corner stays clear.
            for size in ((1440, 900), (1280, 800), (1100, 1300)):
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
            print("  key rect, lap px under it, labels under it (not asserted), folded, canvas h:")
            for size, r in results.items():
                print(f"    {size[0]}x{size[1]}: {r}")
            rect, px, under, folded, _h = results[(1100, 1300)]
            assert px == 0 and not folded, f"at 1100x1300 the map key {rect} covers {px} px of the lap"
            for size in ((1280, 800), (1440, 900)):
                rect, px, under, folded, canvas = results[size]
                k = view.map._map_key
                pinned = (_CHROME_INSET, canvas - k.expanded_height() - _CHROME_INSET,
                          _CHROME_INSET + k.width(), canvas - _CHROME_INSET)
                assert rect == pinned and not folded, (size, rect, pinned, folded)
        finally:
            win.close()
            win.deleteLater()
            _APP.processEvents()
    print("test_the_real_window_keeps_the_key_off_the_demo_track OK")


if __name__ == "__main__":
    test_a_horizontal_line_is_measured_exactly_and_a_nan_breaks_it()
    test_home_unless_home_covers_the_line_and_another_corner_does_not()
    test_the_corner_is_sticky()
    test_a_track_in_the_keys_corner_sends_the_key_to_the_empty_one()
    test_placement_follows_the_fit_not_a_zoom()
    test_playback_lap_changes_never_move_the_key()
    test_a_resize_sweep_moves_the_key_at_most_once_and_never_hops_back()
    test_five_shapes_at_the_tuned_sizes_keep_the_key_open_and_off_the_line()
    test_the_real_window_keeps_the_key_off_the_demo_track()
    print("\nall map-key placement tests passed")
