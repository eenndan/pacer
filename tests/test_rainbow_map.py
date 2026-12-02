"""F3 rainbow track map — bucketization + Δ-resampling unit tests (synthetic data, offscreen).

Pure-numpy core (studio.map_view module functions):
  * `bucketize` — values → bucket ids over [lo, hi]: known mappings, hi lands in the TOP bucket
    (clamped), NaN → -1, degenerate (flat) range → the middle bucket, explicit lo/hi override.
  * `bucket_polylines` — per-bucket draw arrays: consecutive same-bucket segments share their
    joint point; NON-adjacent runs are separated by exactly one NaN (the connect='finite'
    break); -1 segments are skipped; unused buckets come back empty.
  * `resample_grid_to_points` — the 400-grid Δ resampled onto a lap's odometer == a direct
    np.interp on normalized distance (REUSE, never recompute), endpoint preserved.
  * `theme.rainbow_colors` — 16 perceptually-ordered entries anchored red (C.behind) → yellow
    (C.data_mid) → green (C.ahead), so bucket 0 = slow/losing and bucket 15 = fast/gaining.

MapView-level (offscreen, stub session — no pacer laps, no telemetry file):
  * toggling OFF restores the EXACT pre-toggle rendering: the same item objects with the same
    pen objects (they were only hidden, never rebuilt) and the rainbow items emptied.
  * the 30 Hz tick path (set_current_lap with an unchanged lap + marker moves) performs ZERO
    bucket rebuilds; a genuine lap change rebuilds exactly once.
  * (fix/map-chrome-and-labels) pyqtgraph's developer chrome — the "A" auto-range button and the
    raw right-click menu — is off the user-facing track map, while its mouse interaction (pan/zoom,
    the draggable timing-line handles + video marker) is preserved exactly; and no corner label is
    ever left buried under the MOVING video-position marker, which the once-per-corner-set declutter
    layout could not see — enforced with the layout itself still off the ~30 Hz tick.
  * (F6) Line: Pedal paints the speed chart's own brake/throttle band array — never a pedal state
    re-derived from the speed — in the band's own brake and throttle colours in both palettes, and
    degrades like grip without a g signal. `footage.test_pedal_mode_paints_the_chart_band` checks
    every valid lap of a real recording (`PACER_GOLDEN_MP4`).
Run: python tests/test_rainbow_map.py
"""
import math
import os
import sys
from types import SimpleNamespace

import numpy as np
import pyqtgraph as pg

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
from PySide6.QtCore import QEvent, Qt  # noqa: E402
from PySide6.QtWidgets import QApplication  # noqa: E402

_APP = QApplication.instance() or QApplication([])

import _footage  # noqa: E402
from _synthetic import bare_session  # noqa: E402

from studio import theme  # noqa: E402
from studio.map_view import (  # noqa: E402
    _RAINBOW_ORDER,
    HERO_CASING_WIDTH,
    HERO_WIDTH,
    RAINBOW_WIDTH,
    TRACE_WIDTH,
    MapView,
    bucket_polylines,
    bucketize,
    resample_grid_to_points,
)


# ------------------------------------------------------------------ bucketize
def test_bucketize_known_values():
    """Values spread over [0, 16) with 16 buckets land in floor(v) buckets; the exact max
    CLAMPS into the top bucket (never an out-of-range id)."""
    v = [0.0, 0.5, 1.0, 7.99, 15.0, 16.0]
    got = bucketize(v, 16, lo=0.0, hi=16.0)
    assert got.tolist() == [0, 0, 1, 7, 15, 15], got
    # Default lo/hi = the data min/max: min → bucket 0, max → top bucket.
    got = bucketize([10.0, 12.0, 20.0], 4)
    assert got[0] == 0 and got[-1] == 3
    # Below-lo / above-hi inputs clamp to the extreme buckets (no -1, no overflow).
    got = bucketize([-5.0, 99.0], 8, lo=0.0, hi=10.0)
    assert got.tolist() == [0, 7], got
    print("test_bucketize_known_values OK")


def test_bucketize_nan_and_flat():
    """NaN/inf → -1 (the 'skip this segment' marker); a FLAT channel (hi <= lo) puts every
    finite value in the MIDDLE bucket — no fake red/green story without contrast."""
    got = bucketize([1.0, float("nan"), 2.0, float("inf")], 16)
    assert got[1] == -1 and got[3] == -1 and got[0] == 0 and got[2] == 15
    flat = bucketize([5.0, 5.0, float("nan")], 16)
    assert flat.tolist() == [7, 7, -1], flat  # (16-1)//2 == 7
    assert bucketize([float("nan")] * 3, 16).tolist() == [-1, -1, -1]
    print("test_bucketize_nan_and_flat OK")


def test_bucketize_monotonic_in_value():
    """Bucket id is non-decreasing in the channel value — the gradient can never invert."""
    v = np.linspace(-3.0, 11.0, 257)
    ids = bucketize(v, 16)
    assert (np.diff(ids) >= 0).all()
    assert ids[0] == 0 and ids[-1] == 15
    print("test_bucketize_monotonic_in_value OK")


# ------------------------------------------------------------- bucket_polylines
def test_bucket_polylines_runs_and_nan_breaks():
    """6 points / 5 segments with seg buckets [0, 0, 1, -1, 1]:
      * bucket 0: one run, segments 0-1 → points 0..2 inclusive, NO NaN;
      * bucket 1: two NON-adjacent runs (segments 2 and 4) → points 2..3, ONE NaN, points 4..5;
      * the -1 segment (3) is painted by nobody; every other bucket is empty."""
    xs = np.array([0.0, 1.0, 2.0, 3.0, 4.0, 5.0])
    ys = xs * 10.0
    out = bucket_polylines(xs, ys, [0, 0, 1, -1, 1], n_buckets=4)
    assert len(out) == 4
    b0x, b0y = out[0]
    assert b0x.tolist() == [0.0, 1.0, 2.0] and b0y.tolist() == [0.0, 10.0, 20.0]
    assert np.isfinite(b0x).all(), "single run must carry no NaN break"
    b1x, b1y = out[1]
    # [x2, x3, NaN, x4, x5] — exactly one NaN, exactly between the two runs.
    assert len(b1x) == 5 and math.isnan(b1x[2]) and math.isnan(b1y[2])
    assert b1x[[0, 1, 3, 4]].tolist() == [2.0, 3.0, 4.0, 5.0]
    # connect='finite' semantics: the finite mask has exactly two runs of 2 points.
    finite_runs = np.flatnonzero(np.diff(np.isfinite(b1x).astype(int)) != 0)
    assert len(finite_runs) == 2, "exactly one break"
    for b in (2, 3):
        assert out[b][0].size == 0 and out[b][1].size == 0
    print("test_bucket_polylines_runs_and_nan_breaks OK")


def test_bucket_polylines_shared_joint_points():
    """Adjacent segments of DIFFERENT buckets both include their shared joint point, so the
    painted line is continuous (no 1-segment hole at every colour change)."""
    xs = np.arange(4.0)
    ys = np.zeros(4)
    out = bucket_polylines(xs, ys, [0, 1, 1], n_buckets=2)
    assert out[0][0].tolist() == [0.0, 1.0]            # segment 0 → points 0..1
    assert out[1][0].tolist() == [1.0, 2.0, 3.0]       # segments 1-2 → points 1..3
    # Point 1 appears in BOTH buckets — the joint is shared, the line unbroken.
    assert 1.0 in out[0][0] and 1.0 in out[1][0]
    print("test_bucket_polylines_shared_joint_points OK")


# ------------------------------------------------------- Δ resampling (grid → points)
def test_resample_grid_to_points_matches_direct_interp():
    """The helper must equal a DIRECT np.interp of the 400-grid onto normalized distances —
    nothing recomputed, endpoints preserved (Δ at the finish == the laptime difference)."""
    rng = np.random.default_rng(42)
    # A realistic non-uniform odometer (speeds vary) ending at ~830 m.
    steps = rng.uniform(0.4, 1.6, 900)
    cum = np.concatenate([[0.0], np.cumsum(steps)])
    grid_vals = np.cumsum(rng.normal(0.0, 0.01, 400))  # a wandering Δ curve on the 400-grid
    got = resample_grid_to_points(cum, grid_vals)
    want = np.interp(cum / cum[-1], np.linspace(0.0, 1.0, 400), grid_vals)
    assert np.array_equal(got, want)
    assert got[0] == grid_vals[0] and got[-1] == grid_vals[-1]  # endpoints exact
    assert len(got) == len(cum)
    print("test_resample_grid_to_points_matches_direct_interp OK")


def test_delta_sign_convention_ahead_lands_in_green_buckets():
    """The Δ channel is NEGATED before bucketing: ahead (Δ < 0) must land in the HIGH (green)
    buckets and behind (Δ > 0) in the LOW (red) buckets — the colour rule the Δ readout uses."""
    delta = np.array([-1.0, -0.5, 0.0, 0.5, 1.0])  # ahead → behind
    ids = bucketize(-delta, 16)
    assert ids[0] == 15, "most ahead → top (green) bucket"
    assert ids[-1] == 0, "most behind → bottom (red) bucket"
    assert (np.diff(ids) <= 0).all(), "monotonic: more behind → redder"
    print("test_delta_sign_convention_ahead_lands_in_green_buckets OK")


# ------------------------------------------------------------------ colormap
def test_rainbow_colors_anchored_and_ordered():
    """16 entries; ends anchored EXACTLY on the semantic tokens (red C.behind → green C.ahead)
    with the DATA hue (C.data_mid, not the selection accent) mid-ramp; red strictly hands over to
    green along the ramp."""
    cols = theme.rainbow_colors()
    assert len(cols) == theme.MAP_RAINBOW_N == 16
    assert cols[0].upper() == theme.C.behind.upper()
    assert cols[-1].upper() == theme.C.ahead.upper()
    mid = theme.rainbow_colors(3)[1]
    assert mid.upper() == theme.C.data_mid.upper()

    # "Red hands over to green" is a statement about HUE, so it is asserted on the CIELAB hue angle
    # (D65), which must rise bucket by bucket from red (~31 deg) through yellow to green (~160).
    # This used to be "the sRGB green channel never falls", a proxy that held for the amber middle
    # by coincidence: a light-yellow middle — ColorBrewer's RdYlGn, the textbook form of this very
    # ramp, and what C.data_mid is — carries MORE green than the green end, and fails the proxy
    # while being perfectly ordered. The hue angle held for the amber ramp too (31 -> 160 deg,
    # monotone), and it fails for a middle that leaves the red-yellow-green arc (a neutral grey
    # middle wanders 31 -> 30 -> 31), which the green-channel check would not have caught.
    def hue_deg(h):
        rgb = np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float) / 255.0
        lin = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
        x, y, z = np.array([[.4124, .3576, .1805], [.2126, .7152, .0722],
                            [.0193, .1192, .9505]]) @ lin / np.array([.95047, 1.0, 1.08883])
        f = [np.cbrt(t) if t > .008856 else 7.787 * t + 16 / 116 for t in (x, y, z)]
        return math.degrees(math.atan2(200 * (f[1] - f[2]), 500 * (f[0] - f[1])))

    hues = [hue_deg(c) for c in cols]
    assert all(b >= a for a, b in zip(hues[:-1], hues[1:], strict=True)), (
        f"the ramp's hue must rise from red to green: {[round(h) for h in hues]}")
    print("test_rainbow_colors_anchored_and_ordered OK")


# ----------------------------------------------------- MapView toggle / tick invariants
def _stub_session(n=60):
    """A bare Session dressed with the read surface MapView touches — pacer-free stubs over a
    synthetic 2-lap layout (lap 0 = best, lap 1 = current). lap_channels carries a slow→fast
    speed ramp; delta() returns a known ahead→behind curve on the 400-grid."""
    t = np.arange(n) * 0.1
    xs = np.cos(np.linspace(0, 2 * math.pi, n)) * 50.0
    ys = np.sin(np.linspace(0, 2 * math.pi, n)) * 30.0
    speed = np.linspace(20.0, 60.0, n)            # km/h, strictly rising
    cum = np.linspace(0.0, 500.0, n)
    dvals = np.linspace(-0.8, 1.2, 400)           # Δ: ahead early, behind late

    s = bare_session(best=0, valid=[0, 1])
    s.tx, s.ty, s.tt, s.tv = xs, ys, t, speed
    # start_line/sector_lines are read-only properties over laps.sectors — stub the laps shape
    # they (and Seg.from_pacer) read, so MapView's _rebuild constructs real timing lines.
    line = SimpleNamespace(first=SimpleNamespace(x=-60.0, y=0.0),
                           second=SimpleNamespace(x=-40.0, y=0.0))
    # laps_count: the crossings `lap_count()` reports, which the zero-lap copy reads.
    s.laps = SimpleNamespace(sectors=SimpleNamespace(start_line=line, sector_lines=[]),
                             laps_count=lambda: 0)
    s.lap_trace_segments = lambda lid: [SimpleNamespace(xs=xs, ys=ys, measured=True)]
    # lap_channels is the unified per-sample dict (one accessor for the rainbow map AND the
    # CSV export); the map reads t_telemetry_s / x_m / y_m / speed_kmh / dist_m.
    s.lap_channels = lambda lid: {
        "t_telemetry_s": t, "x_m": xs, "y_m": ys, "speed_kmh": speed, "dist_m": cum}
    s.delta = lambda ids, x_mode="distance": (
        0, {}, {lid: (np.linspace(0, 500.0, 400), dvals) for lid in ids})
    # D5 grip channel: a utilization ramp 0.1 (unused) → 1.1 (over the p98 limit), aligned to xy.
    # Stub the DrivingChannels service face MapView reads (session.driving.lap_grip_utilization);
    # set the backing _driving slot since session.driving is a (settable-only-via-slot) property.
    grip = np.linspace(0.1, 1.1, n)
    # F6 Line: Pedal — the D3 band's (dist, elapsed, intensity), deliberately NON-PHYSICAL: it brakes
    # and re-throttles twice while the stub's speed only ever rises. A map that re-derived the pedal
    # state from the speed (a second detector) would paint this lap all throttle; one that paints the
    # band paints the brakes.
    pedal = np.sin(np.linspace(0.0, 4 * math.pi, n))
    s._driving = SimpleNamespace(lap_grip_utilization=lambda lid: grip,
                                 lap_brake_throttle=lambda lid: (cum, t, pedal))
    # F3 Line: Elevation — a synthetic altitude ramp (metres), aligned to xy.
    elev = np.linspace(10.0, 40.0, n)
    s.lap_elevation_channel = lambda lid: elev
    return s


def _pen_key(item):
    p = item.opts["pen"]
    return (p.color().name(), p.width(), p.style().value)


def test_toggle_off_restores_exact_items_and_pens():
    """OFF after Speed/Δ restores the EXACT pre-toggle rendering: the same _LapOverlay item
    OBJECTS (identity) with the same pen OBJECTS, visible again — they were only hidden, never
    rebuilt — and every rainbow bucket item is emptied."""
    s = _stub_session()
    mv = MapView(s)
    mv.set_rainbow_mode("off")  # start from OFF (the map now defaults to speed) for a clean baseline
    mv.set_current_lap(1)
    before_items = list(mv._current_overlay._items)
    before_pens = [it.opts["pen"] for it in before_items]
    before_keys = [_pen_key(it) for it in before_items]
    assert all(it.isVisible() for it in before_items)

    mv._cycle_rainbow()  # off → speed
    assert mv._rainbow_mode == "speed"
    assert all(not it.isVisible() for it in mv._current_overlay._items), "overlay must hide"
    assert sum(it.xData.size for it in mv._rainbow._items) > 0, "rainbow must hold data"
    assert mv._legend.isVisibleTo(mv), "legend shows while painted"

    mv._cycle_rainbow()  # speed → delta
    assert mv._rainbow_mode == "delta"
    mv._cycle_rainbow()  # delta → delta rate
    assert mv._rainbow_mode == "delta_rate"
    assert sum(it.xData.size for it in mv._rainbow._items) > 0, "Δ-rate rainbow must hold data"
    mv._cycle_rainbow()  # delta rate → grip
    assert mv._rainbow_mode == "grip"
    assert sum(it.xData.size for it in mv._rainbow._items) > 0, "grip rainbow must hold data"
    mv._cycle_rainbow()  # grip → pedal
    assert mv._rainbow_mode == "brake_throttle"
    assert sum(it.xData.size for it in mv._rainbow._items) > 0, "pedal rainbow must hold data"
    mv._cycle_rainbow()  # pedal → elevation
    assert mv._rainbow_mode == "elevation"
    assert sum(it.xData.size for it in mv._rainbow._items) > 0, "elevation rainbow must hold data"
    mv._cycle_rainbow()  # elevation → off
    assert mv._rainbow_mode == "off"
    after_items = list(mv._current_overlay._items)
    assert [id(a) for a in after_items] == [id(b) for b in before_items], "items rebuilt!"
    assert [id(it.opts["pen"]) for it in after_items] == [id(p) for p in before_pens], "pens!"
    assert [_pen_key(it) for it in after_items] == before_keys
    assert all(it.isVisible() for it in after_items)
    assert all(it.xData is None or it.xData.size == 0 for it in mv._rainbow._items)
    assert not mv._legend.isVisibleTo(mv), "legend hides when off"
    print("test_toggle_off_restores_exact_items_and_pens OK")


def _race_field(n=7):
    """A `lap_race.RaceTracks` of `n` constant-speed laps round the stub's own ellipse."""
    from studio import lap_race
    laps = []
    for k in range(n):
        lt = 6.0 + 0.2 * k
        el = np.linspace(0.0, lt, 61)
        ang = np.linspace(0, 2 * math.pi, 61)
        d = np.linspace(0.0, 500.0, 61)
        laps.append(lap_race.RaceLap(lap_id=k, lap_time=lt, clock_start=0.0, elapsed=el, dist=d,
                                     xs=np.cos(ang) * 50.0, ys=np.sin(ang) * 30.0,
                                     warp=(np.array([0.0, 500.0]), np.array([0.0, 500.0]))))
    return lap_race.build(laps, laps[0], {})


def test_race_layer_is_one_scatter_with_bounds_ignored_and_exits_clean():
    """The Lap Race layer (map_view._RaceLayer): one scatter for every dot, a ring, a trail per
    coloured lap and a veil — all added with ignoreBounds (one that joins the bounds costs ~9 ms an
    update) — over a hidden marker and key; an update moves the dots to the state and adds no item;
    the veil sits under the start/finish mark; the exit leaves the plot exactly as it was."""
    from studio import lap_race
    mv = MapView(_stub_session())
    vb = mv.plot.getViewBox()
    before = list(mv.plot.items)
    bounded = list(vb.addedItems)
    key_hidden = mv._map_key.isHidden()
    tracks = _race_field()
    colours = {lap: k for k, lap in enumerate(i for i in tracks.ids if i in tracks.coloured)}
    mv.start_race(tracks, colours, selected=6)
    items = mv.race_items()
    assert len(items) == 4 + lap_race.COLOURED_LAPS, len(items)
    assert all(it in mv.plot.items for it in items) and list(vb.addedItems) == bounded, \
        "a race item joined the view's bounds"
    assert not mv.marker.isVisible() and mv._map_key.isHidden()
    assert mv._race.veil.zValue() < mv._finish_mark.item.zValue() < mv._race.dots.zValue()
    n = len(mv.plot.items)
    for t in (0.0, 2.5, 7.0):
        state = lap_race.race_state(tracks, t)
        mv.update_race(state)
        x, y = mv._race.positions()
        o = mv._race.order
        assert np.allclose(x, state.x[o]) and np.allclose(y, state.y[o]), t
        assert list(o[-1:]) == [tracks.index(tracks.ids[0])], "the fastest lap is not on top"
        rx, ry = mv._race.ring.getData()
        k = tracks.index(6)
        assert (rx[0], ry[0]) == (state.x[k], state.y[k]), "the ring is not on the selected lap"
        tx, ty = mv._race.trails[tracks.ids[0]].getData()
        assert (tx[-1], ty[-1]) == (state.x[tracks.index(tracks.ids[0])],
                                    state.y[tracks.index(tracks.ids[0])])
    assert len(mv.plot.items) == n, "an update added plot items"
    # the trails ride over the grey field and under the coloured dots (review of #553)
    trail = next(iter(mv._race.trails.values()))
    assert mv._race.grey.zValue() < trail.zValue() < mv._race.dots.zValue()
    # a clean grab (the HTML report's, the share card's) never shows the race or its card
    from PySide6.QtWidgets import QWidget
    card = QWidget(mv.widget)
    mv.attach_race_card(card)
    with mv.grab_clean():
        assert not any(it.isVisible() for it in items) and card.isHidden()
    assert all(it.isVisible() for it in items) and not card.isHidden()
    mv.end_race()
    assert list(mv.plot.items) == before and mv.race_items() == []
    assert mv.marker.isVisible() and mv._map_key.isHidden() == key_hidden


def test_map_line_weights_follow_the_device_pixel_ratio():
    """W5-01 on the map. pyqtgraph pens are COSMETIC — their width is in DEVICE pixels — so at DPR 2
    the rainbow ribbon (RAINBOW_WIDTH=3) drew 1.5 LOGICAL px and its parallel strands stopped
    merging into one band, and the whole-recording trace (width 1.0) halved to a 0.5 px hairline.
    Every width now goes through theme.line_width, and MapView re-resolves it on Qt's
    DevicePixelRatioChange so dragging the window between screens re-pens rather than freezing on
    whichever screen the window opened."""
    try:
        s = _stub_session()
        mv = MapView(s)
        mv.set_rainbow_mode("speed")
        mv.set_current_lap(1)
        assert {it.opts["pen"].widthF() for it in mv._rainbow._items} == {float(RAINBOW_WIDTH)}
        assert {it.opts["pen"].widthF() for it in mv._trace_overlay._items} == {float(TRACE_WIDTH)}

        mv.devicePixelRatioF = lambda: 2.0                # dragged onto the Retina panel
        mv.event(QEvent(QEvent.Type.DevicePixelRatioChange))
        for _ in range(4):
            _APP.processEvents()
        assert theme.pen_scale() == 2.0
        assert {it.opts["pen"].widthF() for it in mv._rainbow._items} == {2.0 * RAINBOW_WIDTH}
        assert {it.opts["pen"].widthF() for it in mv._trace_overlay._items} == {2.0 * TRACE_WIDTH}
        # the lap overlays are memoized (they are not rebuilt per tick), so they need re-penning
        # in place — the case a plain "redraw on change" would silently miss
        assert {it.opts["pen"].widthF() for it in mv._current_overlay._items} == {2.0 * HERO_WIDTH}
        # ...and so do the hero casings under the rainbow and the plain line
        assert mv._rainbow._casing.items, "the painted lap has no casing"
        assert {it.opts["pen"].widthF() for it in mv._rainbow._casing.items} == {
            2.0 * HERO_CASING_WIDTH}
        assert mv._current_overlay._casing.items, "the plain hero line has no casing"
        assert {it.opts["pen"].widthF() for it in mv._current_overlay._casing.items} == {
            2.0 * HERO_CASING_WIDTH}
        assert mv.marker.pen.widthF() == 4.0      # a 2 logical-px marker outline

        mv.devicePixelRatioF = lambda: 1.0                # ...and back again
        mv.event(QEvent(QEvent.Type.DevicePixelRatioChange))
        for _ in range(4):
            _APP.processEvents()
        assert {it.opts["pen"].widthF() for it in mv._rainbow._items} == {float(RAINBOW_WIDTH)}
        assert {it.opts["pen"].widthF() for it in mv._current_overlay._items} == {float(HERO_WIDTH)}
    finally:
        theme.set_pen_scale(1.0)
    print("test_map_line_weights_follow_the_device_pixel_ratio OK")


def test_map_brake_glyphs_carry_a_shape_channel():
    """The map's brake markers ride the same CHART_SERIES identity colours as the speed chart's, so
    they get the same non-colour channel: shape by slot, plus a canvas outline that also keeps the
    glyph off the rainbow ribbon it sits on. Shipped, compare mode drew both laps' glyphs as the
    same filled triangle."""
    s = _stub_session()
    mv = MapView(s)
    mv.set_current_lap(1)
    markers = [(0.0, 0.0, 0.30), (10.0, 5.0, 0.40)]
    mv.set_brake_markers([(markers, theme.CHART_SERIES[k]) for k in (2, 3)])
    items = mv._brake_markers._items
    assert len(items) == 2, items
    # slots 2 and 3 are the deuteranopic dE 1.27 pair — on the map too, shape is what tells them
    # apart, since their hues do not
    assert items[0].opts["symbol"] != items[1].opts["symbol"], "compare's two laps share a shape"
    for it in items:
        assert it.opts["pen"] is not None and it.opts["pen"].style() != Qt.NoPen
    # a single-lap map (slot 0) still draws exactly the triangle it always drew
    mv.set_brake_markers([(markers, theme.CHART_SERIES[0])])
    assert mv._brake_markers._items[0].opts["symbol"] == "t"
    print("test_map_brake_glyphs_carry_a_shape_channel OK")


def test_tick_path_does_zero_rainbow_rebuilds():
    """With the rainbow ON, the per-tick calls (set_current_lap with an UNCHANGED lap +
    marker placement) must do ZERO bucket rebuilds; a genuine lap change rebuilds exactly
    once, and a re-segment (refresh_overlays) rebuilds exactly once."""
    s = _stub_session()
    mv = MapView(s)
    mv.set_current_lap(1)
    mv.set_rainbow_mode("speed")  # ensure the SPEED channel is on (independent of the default)
    base = mv._rainbow.rebuilds
    assert base >= 1
    for k in range(100):  # 100 ticks inside the same lap
        mv.set_current_lap(1)
        mv.set_marker_index(k % len(s.tx))
    assert mv._rainbow.rebuilds == base, "tick path rebuilt the buckets!"
    mv.set_current_lap(0)  # lap-change edge
    assert mv._rainbow.rebuilds == base + 1
    mv.refresh_overlays()  # re-segment path
    assert mv._rainbow.rebuilds == base + 2
    print("test_tick_path_does_zero_rainbow_rebuilds OK")


def test_speed_extremes_land_in_extreme_buckets():
    """On the stub's strictly-rising speed ramp the FASTEST segment is painted by the TOP
    bucket item and the SLOWEST by the BOTTOM one (red = slow, green = fast)."""
    s = _stub_session()
    mv = MapView(s)
    mv.set_current_lap(1)
    mv.set_rainbow_mode("speed")  # the SPEED channel (also the map's default on a fresh load)
    items = mv._rainbow._items
    assert items[0].xData.size > 0, "slowest segments missing from the bottom (red) bucket"
    assert items[-1].xData.size > 0, "fastest segments missing from the top (green) bucket"
    # The slow end of the ramp is the polyline's START → bucket 0 holds the first point.
    assert items[0].xData[0] == s.tx[0]
    # The fast end is the polyline's END → the top bucket holds the last point.
    assert items[-1].xData[-1] == s.tx[-1]
    print("test_speed_extremes_land_in_extreme_buckets OK")


def test_default_channel_is_speed_and_combo_reads_speed():
    """A freshly-built MapView leads with the SPEED gradient (the signature visual): the mode is
    'speed', the labelled combo already shows 'Line: Speed', and once the current lap is set the
    speed rainbow paints without any user action. Cycling still walks the WHOLE channel list in
    order — off → speed → Δ → Δ rate → grip → pedal → elevation → off, the two Δ channels adjacent
    and the two estimated g channels adjacent — and the combo stays in sync at every step."""
    s = _stub_session()
    mv = MapView(s)
    assert mv._rainbow_mode == "speed", "the map must open speed-coloured"
    assert mv.rainbow_combo.currentData() == "speed"
    assert mv.rainbow_combo.currentText() == "Line: Speed"
    # Setting the current lap paints the speed rainbow with no explicit toggle.
    mv.set_current_lap(1)
    assert sum(it.xData.size for it in mv._rainbow._items) > 0, "speed line must paint on load"
    assert mv._legend.isVisibleTo(mv), "the speed legend shows on load"
    # Cycling still visits every channel in order, combo mirroring the mode each step.
    seen = [mv._rainbow_mode]
    for _ in range(7):
        mv._cycle_rainbow()
        assert mv.rainbow_combo.currentData() == mv._rainbow_mode, "combo must stay in sync"
        seen.append(mv._rainbow_mode)
    assert seen == ["speed", "delta", "delta_rate", "grip", "brake_throttle", "elevation", "off",
                    "speed"], seen
    print("test_default_channel_is_speed_and_combo_reads_speed OK")


# ----------------------------------------------------- D5 grip-utilization map channel
def test_grip_channel_paints_and_on_limit_is_red():
    """Selecting Grip colours the line by per-sample utilization: on the stub's 0.1→1.1 ramp the
    ON-LIMIT end (highest util, polyline END) lands in the BOTTOM (red) bucket and the UNUSED end
    (lowest util, polyline START) in the TOP (green) bucket — green = grip left unused."""
    s = _stub_session()
    mv = MapView(s)
    mv.set_rainbow_mode("off")  # normalise the start point (default is now speed)
    mv.set_current_lap(1)
    # Cycle all the way to grip. The step COUNT is read from the channel list rather than typed:
    # it was a literal 3, and adding a sixth channel ahead of grip walked this test onto a
    # different channel than the one it is named for, silently.
    for _ in range(_RAINBOW_ORDER.index("grip")):
        mv._cycle_rainbow()
    assert mv._rainbow_mode == "grip"
    items = mv._rainbow._items
    assert sum(it.xData.size for it in items) > 0, "grip must paint the line"
    # The painted buckets reproduce the negated-util-on-fixed-scale contract: util RISES 0.1→1.1, so
    # the per-segment bucket ids must FALL (more util = redder = lower bucket) on the fixed 0..1.2
    # scale. Rebuild them the same way _build_rainbow does and check monotone-decreasing.
    util = s.driving.lap_grip_utilization(1)
    vals = -np.asarray(util, float)
    seg_vals = 0.5 * (vals[:-1] + vals[1:])
    seg_ids = bucketize(seg_vals, theme.MAP_RAINBOW_N, lo=-1.2, hi=0.0)
    assert (np.diff(seg_ids) <= 0).all(), "rising util must paint monotonically redder"
    assert seg_ids[0] > seg_ids[-1], (seg_ids[0], seg_ids[-1])  # unused greener than on-limit
    assert mv._legend.isVisibleTo(mv)
    print(f"test_grip_channel_paints_and_on_limit_is_red OK "
          f"(unused b{seg_ids[0]} > on-limit b{seg_ids[-1]})")


def test_grip_channel_degrades_when_no_g():
    """No g signal (driving.lap_grip_utilization → None) must NOT paint or crash: the rainbow stays empty and
    the normal current-lap overlay remains visible (graceful degrade, like Δ with no best lap)."""
    s = _stub_session()
    s.driving.lap_grip_utilization = lambda lid: None  # no g signal on this recording
    mv = MapView(s)
    mv.set_rainbow_mode("off")  # normalise the start point (default is now speed)
    mv.set_current_lap(1)
    # Cycle all the way to grip. The step COUNT is read from the channel list rather than typed:
    # it was a literal 3, and adding a sixth channel ahead of grip walked this test onto a
    # different channel than the one it is named for, silently.
    for _ in range(_RAINBOW_ORDER.index("grip")):
        mv._cycle_rainbow()
    assert mv._rainbow_mode == "grip"
    assert all(it.xData is None or it.xData.size == 0 for it in mv._rainbow._items), "must not paint"
    assert all(it.isVisible() for it in mv._current_overlay._items), "overlay stays visible"
    assert not mv._legend.isVisibleTo(mv), "legend hidden when nothing painted"
    print("test_grip_channel_degrades_when_no_g OK")


# ----------------------------------------------- F6 Line: Pedal (the D3 band on the racing line)
def _painted(mv):
    """Every rainbow bucket item's (xData, yData), empty arrays for an unused bucket."""
    out = []
    for it in mv._rainbow._items:
        x = np.empty(0) if it.xData is None else np.asarray(it.xData)
        y = np.empty(0) if it.yData is None else np.asarray(it.yData)
        out.append((x, y))
    return out


def _same_polylines(a, b):
    return len(a) == len(b) and all(
        np.array_equal(ax, bx, equal_nan=True) and np.array_equal(ay, by, equal_nan=True)
        for (ax, ay), (bx, by) in zip(a, b, strict=True))


def _pedal_polylines(xs, ys, pedal):
    """What the band's own array paints, bucket by bucket, on the fixed [-1, 1] scale."""
    seg = 0.5 * (pedal[:-1] + pedal[1:])
    return bucket_polylines(xs, ys, bucketize(seg, theme.MAP_RAINBOW_N, lo=-1.0, hi=1.0),
                            theme.MAP_RAINBOW_N)


def test_pedal_channel_paints_the_bands_own_array():
    """F6, one quantity one source, on the REAL widget. The stub's band brakes twice while its speed
    only rises, so the painting separates the two possible sources: the band's own array paints
    brake buckets; the pedal state re-derived from this speed trace through the detector's own
    helpers — a second detector — paints none, and the test checks the two really do differ before
    it trusts the comparison."""
    from studio import driving
    from studio._signal import speed_long_g

    s = _stub_session()
    mv = MapView(s)
    mv.set_current_lap(1)
    mv.set_rainbow_mode("brake_throttle")
    _APP.processEvents()
    assert mv.rainbow_combo.currentText() == "Line: Pedal (est)", mv.rainbow_combo.currentText()
    xs, ys = s.tx, s.ty
    _d, _e, band = s.driving.lap_brake_throttle(1)
    want = _pedal_polylines(xs, ys, np.asarray(band, float))
    rederived = driving.brake_throttle_intensity(np.asarray(s.tt), speed_long_g(s.tv, s.tt), 0.16)
    second = _pedal_polylines(xs, ys, rederived)
    assert not _same_polylines(want, second), "the stub cannot tell the band from a re-derivation"
    got = _painted(mv)
    assert _same_polylines(got, want), "the map did not paint the band's own array"
    assert got[0][0].size > 0, "the band's full-brake stretches must paint the bottom bucket"
    assert all(not it.isVisible() for it in mv._current_overlay._items), "painted over the overlay"
    lg = mv._legend
    assert lg.isVisibleTo(mv) and lg._strip.isVisibleTo(lg), "the legend and its ramp show"
    assert (lg.lo_label.text(), lg.hi_label.text()) == ("brake (est)", "throttle (est)")
    print("test_pedal_channel_paints_the_bands_own_array OK")


def test_pedal_channel_degrades_when_no_g():
    """No g signal (the band accessor's (None, None, None)) paints nothing, keeps the plain overlay
    and hides the legend — the grip channel's degrade, not a crash and not a flat mid-colour line."""
    s = _stub_session()
    s.driving.lap_brake_throttle = lambda lid: (None, None, None)
    mv = MapView(s)
    mv.set_current_lap(1)
    mv.set_rainbow_mode("brake_throttle")
    assert all(x.size == 0 for x, _y in _painted(mv)), "must not paint"
    assert all(it.isVisible() for it in mv._current_overlay._items), "overlay stays visible"
    assert not mv._legend.isVisibleTo(mv), "legend hidden when nothing painted"
    print("test_pedal_channel_degrades_when_no_g OK")


def test_pedal_line_and_chart_band_brake_and_throttle_in_the_same_colours():
    """The map's Pedal line and the speed chart's Brake/Throttle band are two drawings of one array,
    so they must not colour its two halves differently — in EITHER palette. Full brake paints the
    map's bottom bucket and full throttle its top one; those pens must be the band's brake and
    throttle fills (the band's alpha aside), read off the real PlotsView and the real MapView."""
    from test_accessible_cues import _bt_fill_colours, _FakeChartSession

    from studio.plots_view import PlotsView

    s = _stub_session()
    n = len(s.tx)
    full = np.where(np.arange(n) < n // 2, -1.0, 1.0)
    s.driving.lap_brake_throttle = lambda lid: (None, None, full)
    seen = {}
    try:
        for pal in (theme.PALETTE_STANDARD, theme.PALETTE_COLORBLIND):
            theme.set_palette(pal)
            pv = PlotsView(_FakeChartSession())
            pv.set_laps([0])
            pv.set_brake_throttle([(np.linspace(0.0, 200.0, 100),
                                    np.where(np.arange(100) < 50, -1.0, 1.0))])
            pv.brake_throttle_btn.setChecked(True)
            band_brake, band_throttle = _bt_fill_colours(pv)
            mv = MapView(s)
            mv.refresh_palette()
            mv.set_current_lap(1)
            mv.set_rainbow_mode("brake_throttle")
            # The pen that actually DRAWS each stretch — found by the stretch's own points, not by
            # bucket index, so a channel that put the brakes in the wrong bucket cannot pass on the
            # ramp's two end colours alone.
            def pen_drawing(x, items=mv._rainbow._items):
                owners = [it for it in items if it.xData is not None and np.any(it.xData == x)]
                assert len(owners) == 1, f"{len(owners)} bucket items draw the point x={x}"
                return owners[0].opts["pen"].color().name().upper()
            map_brake = pen_drawing(float(s.tx[2]))            # inside the full-brake half
            map_throttle = pen_drawing(float(s.tx[n - 3]))     # inside the full-throttle half
            assert (map_brake, map_throttle) == (band_brake, band_throttle), (
                f"{pal}: the map paints brake/throttle {map_brake}/{map_throttle}, the chart band "
                f"{band_brake}/{band_throttle}")
            seen[pal] = (map_brake, map_throttle)
    finally:
        theme.set_palette(theme.PALETTE_STANDARD)
    assert seen[theme.PALETTE_STANDARD] != seen[theme.PALETTE_COLORBLIND], "the flip moved nothing"
    print(f"test_pedal_line_and_chart_band_brake_and_throttle_in_the_same_colours OK {seen}")


# ---------------------------------------------------------------- real footage (tests/_footage.py)
def test_pedal_mode_paints_the_chart_band():
    """F6 on a REAL recording: for EVERY valid lap the map's Pedal line is exactly the chart band's
    array (`lap_brake_throttle_plot`, the accessor the speed chart draws from), painted — and it
    paints on every one of them, so the band reaches the map points on every lap rather than being
    refused as short. The recording is `PACER_GOLDEN_MP4`'s, chapters expanded; its folder is
    snapshotted (size + mtime) and must be unchanged afterwards."""
    from studio import chapters
    from studio.map_render import rainbow_channel
    from studio.session import Session

    path = _footage.recording()
    files = chapters.discover_siblings(path)
    folder = os.path.dirname(os.path.abspath(files[0]))

    def state():
        return {f: (os.stat(os.path.join(folder, f)).st_size,
                    os.stat(os.path.join(folder, f)).st_mtime_ns)
                for f in sorted(os.listdir(folder)) if not f.startswith(".")}

    before = state()
    session = Session.load_whole(files)
    assert state() == before, f"a file in {folder} changed during the load"
    ids = session.valid_lap_ids()
    assert ids, "no valid laps"
    mv = MapView(session)
    mv.set_rainbow_mode("brake_throttle")
    painted = 0
    for lid in ids:
        mv.set_current_lap(lid)
        _x, band = session.driving.lap_brake_throttle_plot(lid, "time")
        assert band is not None, f"lap {lid}: the chart band has nothing to draw"
        _xd, band_d = session.driving.lap_brake_throttle_plot(lid, "distance")
        assert band_d is None or np.array_equal(band_d, band), f"lap {lid}: the band's two x modes"
        ch = session.lap_channels(lid)
        got = rainbow_channel("brake_throttle", ch["t_telemetry_s"], ch["x_m"], ch["y_m"],
                              ch["speed_kmh"], ch["dist_m"], None, None, pedal=band)
        assert got is not None and got[0] is not None, f"lap {lid}: the band was not paintable"
        want = bucket_polylines(ch["x_m"], ch["y_m"], got[0], theme.MAP_RAINBOW_N)
        assert _same_polylines(_painted(mv), want), f"lap {lid}: the map is not the chart band"
        painted += 1
    assert state() == before, f"a file in {folder} changed during the check"
    print(f"test_pedal_mode_paints_the_chart_band: {painted}/{len(ids)} valid laps of "
          f"{os.path.basename(files[0])} (+{len(files) - 1} chapters) paint the band's own array")


# ----------------------------------------------- B4 unknown-track provisional start cue
# The auto-fitted start/finish line on an UNKNOWN track is only a guess, so lap times are
# arbitrary until the user drags it. MapView overlays a dashed accent line + a "drag to set
# start/finish — lap timing provisional" callout while session.track_name is None, and REMOVES
# both once the track is known. Losing that cue silently = wrong lap times with no warning, so
# pin the unknown→present / known→absent gate and the re-pin-not-duplicate behaviour.
def test_provisional_cue_present_on_unknown_track():
    """Unknown track (track_name is None, the bare-Session default): the cue is PRESENT — both
    the dashed line and the callout exist, are added to the plot, and the label warns the user
    the timing is a guess they must drag to set."""
    s = _stub_session()
    assert getattr(s, "track_name", None) is None, "bare stub must read as an unknown track"
    mv = MapView(s)
    assert mv._provisional_line is not None, "unknown track must overlay the dashed start cue"
    assert mv._provisional_label is not None, "unknown track must show the provisional callout"
    assert mv._provisional_line in mv.plot.items, "the cue line must be added to the plot"
    assert mv._provisional_label in mv.plot.items, "the callout must be added to the plot"
    text = mv._provisional_label.toPlainText()
    assert "drag to set start/finish" in text, text
    assert "provisional" in text, text
    print("test_provisional_cue_present_on_unknown_track OK")


def test_provisional_cue_absent_on_known_track():
    """Known track (track_name set): NO cue — both state slots are None and neither a stray line
    nor callout lingers in the plot (the start/finish line is trusted, no warning needed)."""
    s = _stub_session()
    s.track_name = "Daytona"
    mv = MapView(s)
    assert mv._provisional_line is None, "a known track must not draw the provisional line"
    assert mv._provisional_label is None, "a known track must not draw the provisional callout"
    assert not any(isinstance(it, pg.TextItem) for it in mv.plot.items), \
        "no provisional callout may linger on a known track"
    print("test_provisional_cue_absent_on_known_track OK")


def test_provisional_cue_clears_when_timing_confirmed():
    """The cue now gates on session.timing_verified, not track_name alone: an unknown track whose
    start line the user has CONFIRMED (a drag) is Verified, so dragging the line into place must
    clear the dashed cue + callout. Simulate the confirm + the post-drag refresh_overlays the app
    runs, and assert the cue is gone (Provisional → Verified live)."""
    s = _stub_session()
    assert getattr(s, "track_name", None) is None
    mv = MapView(s)
    assert mv._provisional_line is not None, "starts Provisional (unknown, unconfirmed)"
    # A user drag confirms the timing (what Session.set_timing_lines does), then the app re-segments
    # and calls map.refresh_overlays(), which re-evaluates the cue. The stub's laps cannot
    # re-segment, so set the flag set_timing_lines(user_confirm=True) sets.
    s._timing_user_confirmed = True
    assert s.timing_verified is True
    mv.refresh_overlays()
    assert mv._provisional_line is None, "confirming the start line must clear the dashed cue"
    assert mv._provisional_label is None, "confirming the start line must clear the callout"
    assert not any(isinstance(it, pg.TextItem) for it in mv.plot.items), \
        "no provisional callout may linger once the timing is confirmed"
    print("test_provisional_cue_clears_when_timing_confirmed OK")


def test_provisional_cue_repins_not_duplicates_on_refresh():
    """Re-pinning (a start-line move / rebuild / trust flip re-runs refresh_provisional_cue)
    REPOSITIONS the one cue rather than stacking a second: the same line+label OBJECTS persist and
    the plot gains no extra items. A drift on each move would litter the map with stale callouts."""
    s = _stub_session()
    mv = MapView(s)
    line0, label0 = mv._provisional_line, mv._provisional_label
    n_items = len(mv.plot.items)
    n_labels = sum(isinstance(it, pg.TextItem) for it in mv.plot.items)
    mv.refresh_provisional_cue()
    mv.refresh_provisional_cue()
    assert mv._provisional_line is line0, "the cue line must be repositioned, not rebuilt"
    assert mv._provisional_label is label0, "the callout must be repositioned, not rebuilt"
    assert len(mv.plot.items) == n_items, "re-pinning must not add plot items"
    assert sum(isinstance(it, pg.TextItem) for it in mv.plot.items) == n_labels == 1, \
        "exactly one provisional callout, never a stack"
    print("test_provisional_cue_repins_not_duplicates_on_refresh OK")


# ----------------------------------------------------- zero-lap in-panel empty state (FIX 5)
def test_map_empty_state_shown_only_with_zero_valid_laps():
    """The honest-first-run-UX fix: a load with ZERO valid laps must show a prominent, in-panel
    empty state over the map (the largest quadrant) — with the recovery action — not a black void.
    A session WITH laps must not show it. A re-segmentation that recovers laps (refresh_overlays)
    must hide it."""
    # isVisibleTo(parent), not isVisible(): the latter is False for any child of an unshown
    # top-level window, which every offscreen MapView is — it tests the widget's own visible flag.
    # With laps: the placeholder exists but stays hidden (the track/marker show through).
    with_laps = _stub_session()
    mv = MapView(with_laps)
    assert mv._empty_state is not None
    assert not mv._empty_state.isVisibleTo(mv.widget), "empty state must hide when there are laps"

    # Zero valid laps: the placeholder is shown, carries a message, and names the recovery action.
    no_laps = _stub_session()
    no_laps._valid_cache = []  # bare_session memo slot: valid_lap_ids() -> []
    mv2 = MapView(no_laps)
    assert mv2._empty_state.isVisibleTo(mv2.widget), "0-lap load must show the in-panel empty state"
    text = mv2._empty_state.text()
    assert text, "empty-state placeholder must carry a message"
    assert "start/finish" in text.lower() and "drag" in text.lower(), text
    assert mv2._empty_state.objectName() == "EmptyState"   # widgets.EmptyState, the one object

    # Recovering laps (a dragged start line → refresh_overlays) hides the empty state again.
    no_laps._valid_cache = [0, 1]
    mv2.refresh_overlays()
    assert not mv2._empty_state.isVisibleTo(mv2.widget), "recovering laps must hide the empty state"
    print("test_map_empty_state_shown_only_with_zero_valid_laps OK")


# ------------------------------------------------- pyqtgraph dev chrome off the track map
def test_map_plot_hides_pyqtgraph_dev_chrome_without_touching_mouse_interaction():
    """fix/map-chrome-and-labels, defect 1. The track map is a USER-FACING picture, not a plotting
    scratchpad: pyqtgraph's "A" auto-range button (which fades in over the bottom-left of the track
    on hover) and its raw right-click developer menu (Transforms / Downsample / Average / Export…)
    must both be off — the same treatment the stats sparklines already get.

    Equally load-bearing: this is a DISPLAY-only change. The map's mouse interaction is intentional
    (drag the timing-line handles, drag the video marker to seek, pan/zoom the trace) and must be
    preserved EXACTLY, so the mouse-enabled axes, the drag mode, and every draggable handle are
    pinned here too — a future `setMouseEnabled(False)` copied from stats_panel would fail this."""
    mv = MapView(_stub_session())
    plot, vb = mv.plot, mv.plot.getViewBox()
    # (a) the "A" auto-range button is hidden, and pyqtgraph agrees it should not be shown.
    assert plot.buttonsHidden is True, "the 'A' auto-range button must be hidden on the track map"
    assert not plot.autoBtn.isVisible(), "the auto-range button must not be showing"
    # (b) no raw developer context menu — on the PlotItem OR the ViewBox underneath it.
    assert plot.menuEnabled() is False, "the PlotItem right-click menu must be off"
    assert vb.menuEnabled() is False, "the ViewBox right-click menu must be off"
    # (c) mouse interaction UNCHANGED: both axes still draggable/zoomable, still rect-free pan mode.
    assert list(vb.state["mouseEnabled"]) == [True, True], vb.state["mouseEnabled"]
    assert vb.state["mouseMode"] == pg.ViewBox.PanMode
    # (d) every drag handle the user actually uses is still movable.
    assert mv.marker.movable is True, "the video marker must stay drag-to-seek"
    assert mv._start.h1.movable is True and mv._start.h2.movable is True, \
        "the start-line handles must stay draggable"
    print("test_map_plot_hides_pyqtgraph_dev_chrome_without_touching_mouse_interaction OK")


# ------------------------------------------- corner labels vs the moving video marker (P6)
def _label_boxes_vs_marker(mv):
    """[(label, dx_px, dy_px)] between every corner label and the video marker, in px."""
    cm = mv._corner_markers
    sx, sy = cm._px_per_data()
    m = mv.marker.pos()
    out = []
    for text in cm._texts:
        p = text.pos()
        out.append((text.textItem.toPlainText(),
                    abs(p.x() - m.x()) * sx, abs(p.y() - m.y()) * sy))
    return out


def _sized_map(session, w=700, h=560):
    """A MapView with a REAL px viewbox size, so px-per-data (and therefore every px-space
    clearance test) is meaningful rather than the 1.0 fallback."""
    mv = MapView(session)
    mv.resize(w, h)
    mv.show()
    _APP.processEvents()
    return mv


def test_corner_labels_stay_clear_of_the_moving_video_marker():
    """fix/map-chrome-and-labels, defect 2 — THE BUG: the corner-label declutter runs ONCE per
    corner set (set_corners → _label_positions), and its video-marker clearance anchor is a single
    SNAPSHOT of marker.pos(). The marker then moves every video frame, so a label it wanders onto is
    simply painted over (marker z=10 vs label z=6) — the reported "C2 buried under the red marker".

    THE INVARIANT: at EVERY position the marker takes along the trace, no corner label's box may
    overlap the marker's box. Driven through the production path (set_marker_index, exactly what the
    ~30 Hz tick calls), with the corners planted ON the trace so the marker must run over them."""
    from studio.map_view import (
        CORNER_LABEL_BOX_PX,
        CORNER_MARKER_CLEAR_PX,
    )
    s = _stub_session()
    mv = _sized_map(s)
    half_w = CORNER_LABEL_BOX_PX[0] / 2.0 + CORNER_MARKER_CLEAR_PX
    half_h = CORNER_LABEL_BOX_PX[1] / 2.0 + CORNER_MARKER_CLEAR_PX
    # Corners planted on trace samples the marker will pass straight through.
    idx = [5, 17, 29, 41, 53]
    markers = [(f"C{k + 1}", float(s.tx[i]), float(s.ty[i]), 1 if k % 2 else -1)
               for k, i in enumerate(idx)]
    mv.set_corners(markers)
    assert len(mv._corner_markers._texts) == len(markers)

    # Baseline: the OLD behaviour is reproducible by freezing the labels at their laid-out homes.
    homes = list(mv._corner_markers._home)
    collided_at_home = 0
    for i in range(len(s.tx)):
        mv.set_marker_index(i)
        m = mv.marker.pos()
        sx, sy = mv._corner_markers._px_per_data()
        for hx, hy in homes:
            if (abs(hx - m.x()) * sx < half_w and abs(hy - m.y()) * sy < half_h):
                collided_at_home += 1
        # THE ASSERTION: with the fix, the DRAWN label positions never overlap the marker box.
        for label, dx, dy in _label_boxes_vs_marker(mv):
            assert dx >= half_w or dy >= half_h, (
                f"label {label} is buried under the video marker at trace index {i}: "
                f"dx={dx:.1f}px dy={dy:.1f}px (needs dx>={half_w} or dy>={half_h})")
    assert collided_at_home > 0, (
        "the fixture no longer reproduces the bug — the marker never reaches a laid-out label box, "
        "so this test would pass even with the fix reverted")

    # And the nudge is TRANSIENT: parked far from every corner, each label sits back at the exact
    # position the declutter laid out (the fix must not permanently relocate anything).
    mv.set_marker_index(int(np.argmax(s.ty)))
    for text, home in zip(mv._corner_markers._texts, homes, strict=True):
        p = text.pos()
        if (abs(home[0] - mv.marker.pos().x()) * mv._corner_markers._px_per_data()[0] >= half_w * 3):
            assert (p.x(), p.y()) == home, ("a label away from the marker must sit at its laid-out "
                                            f"home {home}, not {(p.x(), p.y())}")
    print(f"test_corner_labels_stay_clear_of_the_moving_video_marker OK "
          f"({collided_at_home} home-position collisions dodged)")


def test_share_grab_drops_the_marker_dodge_and_restores_it():
    """grab_clean hides the video marker for the share card, so the labels must also drop the nudge
    they were holding to dodge it — otherwise the card shows a label shoved off its apex with
    nothing on screen to explain why. The live map gets the dodge back when the grab ends."""
    s = _stub_session()
    mv = _sized_map(s)
    markers = [(f"C{k + 1}", float(s.tx[i]), float(s.ty[i]), 1)
               for k, i in enumerate((5, 17, 29, 41, 53))]
    mv.set_corners(markers)
    cm = mv._corner_markers
    # Park the marker right on top of a label so at least one is actively nudged.
    home = cm._home[0]
    mv.marker.setPos(pg.Point(*home))
    nudged = [i for i in range(len(cm._texts)) if cm._applied[i] != cm._home[i]]
    assert nudged, "fixture failed to put the marker on a label"
    with mv.grab_clean():
        assert not mv.marker.isVisible(), "the grab must still hide the marker"
        for text, h in zip(cm._texts, cm._home, strict=True):
            assert (text.pos().x(), text.pos().y()) == h, \
                "a marker-dodge nudge must not survive into the share card"
    assert [i for i in range(len(cm._texts)) if cm._applied[i] != cm._home[i]] == nudged, \
        "leaving the grab must restore the live map's marker dodge"
    print("test_share_grab_drops_the_marker_dodge_and_restores_it OK")


def test_marker_tick_never_relayouts_the_corner_labels():
    """The PERF contract the fix had to respect: the declutter LAYOUT (`_label_positions`, an
    O(n²)-ish iterative separation pass that also rebuilds nothing cheaply) must stay OFF the ~30 Hz
    tick. Sweeping the marker over the whole trace may run only the O(n) box test — `_label_positions`
    must be called exactly ONCE, by set_corners, and the label TextItems must never be rebuilt."""
    s = _stub_session()
    mv = _sized_map(s)
    cm = mv._corner_markers
    calls = []
    real = cm._label_positions
    cm._label_positions = lambda *a, **k: (calls.append(1), real(*a, **k))[1]
    markers = [(f"C{k + 1}", float(s.tx[i]), float(s.ty[i]), 1)
               for k, i in enumerate((5, 17, 29, 41, 53))]
    mv.set_corners(markers)
    assert len(calls) == 1, calls
    items_after_build = list(mv.plot.items)
    text_ids = [id(t) for t in cm._texts]
    for i in range(len(s.tx)):
        mv.set_marker_index(i)
    assert len(calls) == 1, f"the marker tick re-ran the label layout {len(calls) - 1} times"
    assert [id(t) for t in cm._texts] == text_ids, "the tick rebuilt label items"
    assert mv.plot.items == items_after_build, "the tick added/removed plot items"
    print("test_marker_tick_never_relayouts_the_corner_labels OK")


# ----------------------------------------------------- the playhead's fading tail (cool/playhead-tail)
def _play(mv, t0, t1, speed=2.0):
    """Drive the marker the way the 30 Hz playback tick does, at `speed`; returns the last time."""
    t = t0
    mv.set_playhead_time(t)
    while t + speed / 30.0 <= t1:
        t += speed / 30.0
        mv.set_playhead_time(t)
    return t


def test_playhead_tail_is_the_export_tail_ending_on_the_marker():
    """In playback the map's tail IS the export inset's: `timeline.trace_tail` (one function, two
    callers — export_video imports the same object), TRACE_TAIL_S long, ending exactly on the
    marker, drawn as TAIL_STEPS steps that tile it oldest → newest, faint and thin → bright and
    wide, each over a canvas-dark halo (a bare magenta fade was measured lost on the speed line)."""
    from studio import export_video, timeline
    from studio.map_view import TAIL_STEPS
    assert export_video.trace_tail is timeline.trace_tail, "the export carries its own tail copy"
    s = _stub_session()
    mv = MapView(s)
    t = _play(mv, 0.2, 5.0)
    xs, ys = mv._tail.xy
    ex, ey = timeline.trace_tail(s.tt, s.tx, s.ty, t)
    assert np.array_equal(xs, ex) and np.array_equal(ys, ey), "the map's tail is not the export's"
    m = mv.marker.pos()
    assert (xs[-1], ys[-1]) == (m.x(), m.y()), "the tail does not end on the marker"
    bx, by, _ = timeline.trace_point_at(s.tt, s.tx, s.ty, t - timeline.TRACE_TAIL_S)
    assert (xs[0], ys[0]) == (bx, by), "the tail is not TRACE_TAIL_S long"
    steps = mv._tail.steps()
    assert len(steps) == TAIL_STEPS
    assert (steps[0][0][0], steps[-1][0][-1]) == (xs[0], xs[-1])
    for (ax, ay), (bx2, by2) in zip(steps, steps[1:], strict=False):
        assert (ax[-1], ay[-1]) == (bx2[0], by2[0]), "the steps leave a gap"
    item = mv._tail.item
    alphas = [p.color().alpha() for p in item.stroke_pens]
    widths = [p.widthF() for p in item.stroke_pens]
    assert alphas == sorted(alphas) and alphas[0] < alphas[-1], alphas
    assert widths == sorted(widths) and widths[0] < widths[-1], widths
    for halo, stroke in zip(item.halo_pens, item.stroke_pens, strict=True):
        assert halo.color().name() == theme.C.canvas.lower() and halo.widthF() > stroke.widthF()
    print("test_playhead_tail_is_the_export_tail_ending_on_the_marker OK")


def test_playhead_tail_starts_after_a_jump_and_is_cut_at_a_dropout():
    """After a JUMP — the first placement, a lap picked (a seek far away), a backward move, a hand
    drag of the marker — the tail is empty and grows from where the playhead landed: parked on a
    lap's start line it shows no run-up nobody watched. And it never bridges a GPS dropout."""
    from studio import timeline
    s = _stub_session()
    mv = MapView(s)
    mv.set_playhead_time(1.0)
    assert len(mv._tail.xy[0]) == 0 and mv._tail.steps() == [], "a tail at the first placement"
    t = _play(mv, 1.0, 1.5)
    xs, _ = mv._tail.xy
    bx, _, _ = timeline.trace_point_at(s.tt, s.tx, s.ty, 1.0)
    assert xs[0] == bx and xs[-1] == mv.marker.pos().x(), "a grown tail reaches back to the jump"
    mv.set_playhead_time(t + 3.0)               # a seek past the tail's length
    assert mv._tail.steps() == [], "a seek kept the old tail"
    _play(mv, t + 3.0, t + 3.5)
    assert mv._tail.steps(), "playback after the seek grows no tail"
    mv.set_playhead_time(t + 3.2)               # a step backward
    assert mv._tail.steps() == []
    _play(mv, t + 3.2, t + 3.6)
    mv.marker.setPos(pg.Point(0.0, 0.0))        # the user drags the marker
    assert mv._tail.steps() == [], "a dragged marker kept a tail trailing nothing"
    # A 1 s dropout at 3.0 s: 0.6 s after it the tail is the 0.6 s since the receiver came back.
    g = _stub_session()
    keep = (g.tt <= 3.0 + 1e-9) | (g.tt >= 4.0 - 1e-9)
    g.tt, g.tx, g.ty = g.tt[keep], g.tx[keep], g.ty[keep]
    mv = MapView(g)
    _play(mv, 1.0, 4.6)
    xs, ys = mv._tail.xy
    k = int(np.searchsorted(g.tt, 4.0 - 1e-9))
    assert (xs[0], ys[0]) == (g.tx[k], g.ty[k]), "the tail bridged the dropout"
    print("test_playhead_tail_starts_after_a_jump_and_is_cut_at_a_dropout OK")


def test_playhead_tail_is_one_item_moved_in_place_and_out_of_the_bounds():
    """The tail runs on the 30 Hz tick: ONE item, built with the map, never re-created or re-added
    (the plot's item list does not change over a playback sweep; every tick is one placement), and
    added with ignoreBounds (an item in the view's bounds re-runs auto-range bookkeeping per move)."""
    s = _stub_session()
    mv = MapView(s)
    vb = mv.plot.getViewBox()
    items = mv.tail_items()
    assert len(items) == 1 and all(it in mv.plot.items for it in items)
    assert not any(it in vb.addedItems for it in items), "a tail item joined the view's bounds"
    before = list(mv.plot.items)
    n0 = mv._tail.updates
    mv.set_playhead_time(0.2)
    t, ticks = 0.2, 1
    while t < 5.5:
        t += 2.0 / 30.0
        mv.set_playhead_time(t)
        ticks += 1
    assert list(mv.plot.items) == before, "the tick added or removed plot items"
    assert mv.tail_items() == items, "the tail's item was re-created"
    assert mv._tail.updates - n0 == ticks, (mv._tail.updates - n0, ticks)
    print("test_playhead_tail_is_one_item_moved_in_place_and_out_of_the_bounds OK")


def test_playhead_tail_hides_in_a_race_and_in_clean_grabs():
    """The tail is the video marker's: hidden while a Lap Race runs (race time is not media time;
    the marker is hidden there) and in the clean map grabs the HTML report, the share card and the
    docs media are made from — each restored exactly afterwards."""
    s = _stub_session()
    mv = MapView(s)
    _play(mv, 0.2, 4.0)
    tail = mv.tail_items()
    assert mv._tail.steps() and all(it.isVisible() for it in tail)
    with mv.grab_clean():
        assert not any(it.isVisible() for it in tail), "a clean grab carried the tail"
    assert all(it.isVisible() for it in tail), "the grab did not give the tail back"
    tracks = _race_field()
    colours = {lap: k for k, lap in enumerate(i for i in tracks.ids if i in tracks.coloured)}
    mv.start_race(tracks, colours, selected=0)
    assert not any(it.isVisible() for it in tail), "the tail stayed up in a race"
    mv.end_race()
    assert all(it.isVisible() for it in tail) and mv.marker.isVisible()
    print("test_playhead_tail_hides_in_a_race_and_in_clean_grabs OK")


# Its own CTest registration, `footage.<name>` (tests/_footage.py): reported SKIPPED by name without
# its recording, and left out of the ordinary run below.
FOOTAGE_CHECKS = (test_pedal_mode_paints_the_chart_band,)


if __name__ == "__main__":
    if _footage.requested():
        sys.exit(_footage.run(FOOTAGE_CHECKS))
    tests = [v for k, v in sorted(globals().items())
             if k.startswith("test_") and v not in FOOTAGE_CHECKS]
    for t in tests:
        t()
        print(f"ok  {t.__name__}")
    print(f"\nALL {len(tests)} RAINBOW MAP TESTS PASSED")
