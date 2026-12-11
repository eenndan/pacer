"""Unit tests for studio.timeline.Timeline (E2): the cursor/plot/video-sync coordinate
conversions extracted off the Session facade. Timeline is Qt-FREE and pacer-FREE — it runs on
injected callables over a synthetic 2-lap layout, so these pin the conversions in isolation
(the Session delegators that forward to them are exercised end-to-end elsewhere: test_scrub_
conversion, test_controllers, test_studio_features, and the whole-API golden).

Run:  python tests/test_timeline.py
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from studio.timeline import Timeline  # noqa: E402


def _timeline():
    """A Timeline over two contiguous laps on a shared media clock:
      lap 0: media [100, 110], odometer [0, 200]
      lap 1: media [110, 120], odometer [0, 220]  (contiguous: 110 is lap 1's START)
    The full trace is the two laps concatenated; xy is a simple rising line so argmin is obvious."""
    t0 = np.linspace(100.0, 110.0, 11)
    d0 = np.linspace(0.0, 200.0, 11)
    t1 = np.linspace(110.0, 120.0, 11)
    d1 = np.linspace(0.0, 220.0, 11)
    td = {0: (t0, d0), 1: (t1, d1)}
    tt = np.concatenate([t0, t1])
    tx = np.concatenate([np.linspace(0.0, 100.0, 11), np.linspace(100.0, 200.0, 11)])
    ty = np.zeros(22)
    xyt = {0: (np.linspace(0.0, 100.0, 11), np.zeros(11), t0),
           1: (np.linspace(100.0, 200.0, 11), np.zeros(11), t1)}
    windows = {0: (100.0, 110.0), 1: (110.0, 120.0)}
    return Timeline(
        lap_time_dist=lambda lid: td.get(lid),
        lap_trace_xyt=lambda lid: xyt[lid],
        valid_lap_ids=lambda: [0, 1],
        lap_window=lambda lid: windows[lid],
        trace_times=lambda: tt,
        trace_xs=lambda: tx,
        trace_ys=lambda: ty,
    )


def test_lap_at_time_half_open_windows():
    """lap_at_time resolves the [start, start+lap_time) window; the upper bound is HALF-OPEN so a
    `t` exactly on lap 1's start (== lap 0's end) is lap 1, not lap 0 (the seek-to-start case)."""
    tl = _timeline()
    assert tl.lap_at_time(105.0) == 0
    assert tl.lap_at_time(110.0) == 1, "the contiguous boundary belongs to the LATER lap"
    assert tl.lap_at_time(119.9) == 1
    assert tl.lap_at_time(120.0) is None, "the last lap's exact finish is a between-laps None"
    assert tl.lap_at_time(99.0) is None, "before the first lap"
    print("test_lap_at_time_half_open_windows OK")


def test_invalidate_rebuilds_window_table():
    """invalidate() drops the cached window table so a later valid-set change is reflected."""
    tl = _timeline()
    assert tl.lap_at_time(105.0) == 0
    # Shrink the valid set behind the cache: without invalidate the stale table still answers.
    tl._valid_lap_ids = lambda: [1]
    assert tl.lap_at_time(105.0) == 0, "stale cached table still resolves lap 0"
    tl.invalidate()
    assert tl.lap_at_time(105.0) is None, "after invalidate, lap 0 is gone from the table"
    assert tl.lap_at_time(115.0) == 1
    print("test_invalidate_rebuilds_window_table OK")


def test_index_at_time_clamps():
    """index_at_time is a clamped nearest-sample lookup into the full telemetry trace (22 samples)."""
    tl = _timeline()
    assert tl.index_at_time(50.0) == 0           # before the trace -> first
    assert tl.index_at_time(1e6) == 21           # after -> last index
    i = tl.index_at_time(110.0)
    assert 0 <= i <= 21 and abs(tl._trace_times()[i] - 110.0) < 1.0
    print("test_index_at_time_clamps OK")


def test_index_at_time_takes_the_nearest_sample_not_the_next():
    """The map dot, the speed readout, the compare ghost and the export overlay all show the
    sample `index_at_time` returns, so it must be the sample NEAREST the frame's instant.

    It was `np.searchsorted` — a ceiling, the first sample AT OR AFTER `t` — which drew the
    overlay half a GPS period ahead of the picture on average: +50.0 ms at 10 Hz, measured end to
    end on the synthetic recording whose picture shows the kart's true position
    (`timeline.nearest_sample`). Here the fixture's samples are 1 s apart, so the ceiling is off by
    +0.5 s on average and the nearest sample by ~0."""
    tl = _timeline()
    tt = tl._trace_times()
    assert tl.index_at_time(101.2) == 1, "101.0 is nearer than 102.0 (the ceiling answered 2)"
    assert tl.index_at_time(101.7) == 2
    assert tl.index_at_time(101.5) == 2, "a tie goes to the later sample, as GMeter.at_time's"
    assert tl.index_at_time(101.0) == 1, "an exact hit is the sample itself"
    # The lap seam duplicates an instant (110.0 ends lap 0 and starts lap 1): still that instant.
    assert tt[tl.index_at_time(109.9)] == 110.0 and tt[tl.index_at_time(110.2)] == 110.0
    # Over a uniform sweep the shown sample is unbiased and never more than half a period away.
    sweep = np.linspace(100.0, 120.0, 20_001)
    err = np.array([tt[tl.index_at_time(float(t))] - t for t in sweep])
    assert abs(err.mean()) < 0.01, f"shown sample biased by {err.mean():+.3f} s (a ceiling: +0.5)"
    assert np.abs(err).max() <= 0.5 + 1e-9, np.abs(err).max()
    print(f"test_index_at_time_takes_the_nearest_sample_not_the_next OK (mean {err.mean():+.4f} s)")


def test_plot_x_media_time_roundtrip_both_modes():
    """media_time_at_plot_x and plot_x_at_media_time invert each other inside a lap, in TIME mode
    (x = t - lap_start) and the shared-DISTANCE mode (x = s * best_distance)."""
    tl = _timeline()
    t = 104.0  # inside lap 0 (media [100, 110])
    # TIME mode: x is seconds-into-lap; round-trips exactly.
    x_t = tl.plot_x_at_media_time(0, t, "time")
    assert abs(x_t - 4.0) < 1e-9, x_t
    assert abs(tl.media_time_at_plot_x(0, x_t, "time") - t) < 1e-9
    # DISTANCE mode: x = s * best_distance; round-trips through the lap odometer.
    best = 500.0
    x_d = tl.plot_x_at_media_time(0, t, "distance", best_distance=best)
    assert abs(tl.media_time_at_plot_x(0, x_d, "distance", best_distance=best) - t) < 1e-9
    # Distance mode with no best_distance -> None (caller no-ops); a degenerate lap -> None.
    assert tl.plot_x_at_media_time(0, t, "distance") is None
    assert tl.media_time_at_plot_x(99, 0.0, "time") is None  # unknown lap is degenerate
    print("test_plot_x_media_time_roundtrip_both_modes OK")


def test_media_time_at_plot_x_clamps_to_lap():
    """The result is CLAMPED to the lap's [start, end] media window so a drag can't leave it."""
    tl = _timeline()
    assert tl.media_time_at_plot_x(0, 1e6, "time") == 110.0   # past the end -> lap end
    assert tl.media_time_at_plot_x(0, -1e6, "time") == 100.0  # before -> lap start
    print("test_media_time_at_plot_x_clamps_to_lap OK")


def test_nearest_index_whole_trace_vs_lap_scoped():
    """nearest_index searches the WHOLE trace; nearest_index_in_lap stays inside the given lap
    (so a draggable marker can't snap across spatially-overlapping laps); nearest_time clamps."""
    tl = _timeline()
    # Whole-trace nearest to x=200 is the very last trace point.
    assert tl.nearest_index(200.0, 0.0) == 21
    # Lap-scoped: within lap 0 (x in [0,100]) the nearest to x=1000 is lap 0's last point (idx 10).
    assert tl.nearest_index_in_lap(0, 1000.0, 0.0) == 10
    assert tl.nearest_index_in_lap(0, -1000.0, 0.0) == 0
    # nearest_time_in_lap clamps to the lap's media window [100, 110].
    assert abs(tl.nearest_time_in_lap(0, 1e6, 0.0) - 110.0) < 1e-9
    assert abs(tl.nearest_time_in_lap(0, -1e6, 0.0) - 100.0) < 1e-9
    print("test_nearest_index_whole_trace_vs_lap_scoped OK")


def _tail_trace(gap_at: float | None = None):
    """A 10 Hz drive along y = 0 at 10 m/s for 10 s (x = 10 t), optionally with a 1 s dropout
    starting at `gap_at` (the samples inside it missing — what `gapfill` would leave)."""
    tt = np.arange(0.0, 10.0001, 0.1)
    if gap_at is not None:
        tt = tt[(tt <= gap_at + 1e-9) | (tt >= gap_at + 1.0 - 1e-9)]
    return tt, 10.0 * tt, np.zeros_like(tt)


def test_trace_tail_ends_on_the_marker_and_spans_its_seconds():
    """`trace_tail` (moved here from export_video beside `trace_point_at`; both maps draw it): the
    path over the last TRACE_TAIL_S, oldest first, ENDING ON the marker and STARTING where the
    marker was TRACE_TAIL_S ago — both ends interpolated, so its length in time never steps."""
    from studio.timeline import TRACE_TAIL_S, trace_point_at, trace_tail
    assert TRACE_TAIL_S == 2.4, "the export's comet length (E6)"
    tt, tx, ty = _tail_trace()
    for t in (5.0, 5.03, 5.07, 7.55):
        xs, ys = trace_tail(tt, tx, ty, t)
        hx, hy, _ = trace_point_at(tt, tx, ty, t)
        assert (xs[-1], ys[-1]) == (hx, hy), "the tail does not end on the marker"
        assert abs(xs[0] - 10.0 * (t - TRACE_TAIL_S)) < 1e-9, (t, xs[0])   # 2.4 s back, exactly
        assert np.all(np.diff(xs) >= 0), "not oldest-first along the drive"
    xs, _ = trace_tail(tt, tx, ty, 5.0, span=1.0)
    assert abs((xs[-1] - xs[0]) / 10.0 - 1.0) < 1e-9, "a shorter span is that many seconds"
    print("test_trace_tail_ends_on_the_marker_and_spans_its_seconds OK")


def test_trace_tail_is_cut_at_a_dropout():
    """A tail never bridges a GPS dropout (> GAP_TIME_S between samples): the straight chord across
    a missing second runs somewhere the kart never was. 0.6 s after a 1 s gap, the 2.4 s tail is
    only the 0.6 s since the receiver came back."""
    from studio.timeline import trace_tail
    tt, tx, ty = _tail_trace(gap_at=4.0)
    xs, _ = trace_tail(tt, tx, ty, 5.6)
    assert abs(xs[0] - 50.0) < 1e-9 and abs(xs[-1] - 56.0) < 1e-9, (xs[0], xs[-1])
    xs, _ = trace_tail(tt, tx, ty, 8.0)       # past the gap by more than the span: whole again
    assert abs(xs[0] - 56.0) < 1e-9
    print("test_trace_tail_is_cut_at_a_dropout OK")


# ------------------------------------------------- the marker drag: a gesture along the drive
def _drive(curve, lap_s=10.0, laps=4, out=None, tail_s=5.0, hz=10.0):
    """A Timeline over a drive: an optional out-lap (`out` = (curve, seconds)), `laps` laps of
    `curve(phase)` (phase 0..1 per lap) each `lap_s` long, then `tail_s` more of the same curve.
    The laps' own arrays are the trace samples in their windows, both ends included, as Session's
    are (its start and finish interpolated on the line)."""
    pts = []
    t = 0.0
    if out is not None:
        out_curve, out_s = out
        for k in range(int(round(out_s * hz))):
            pts.append((t, *out_curve(k / (out_s * hz))))
            t += 1.0 / hz
    first = t
    n = int(round((laps * lap_s + tail_s) * hz))
    for k in range(n + 1):
        tk = first + k / hz
        pts.append((tk, *curve(((tk - first) / lap_s) % 1.0)))
    tt, tx, ty = (np.array(c) for c in zip(*pts, strict=True))
    windows = {i: (first + i * lap_s, first + (i + 1) * lap_s) for i in range(laps)}

    def xyt(lid):
        a, b = windows[lid]
        m = (tt >= a - 1e-9) & (tt <= b + 1e-9)
        return tx[m], ty[m], tt[m]

    def td(lid):
        xs, ys, ts = xyt(lid)
        return ts, np.concatenate(([0.0], np.cumsum(np.hypot(np.diff(xs), np.diff(ys)))))

    return Timeline(lap_time_dist=td, lap_trace_xyt=xyt, valid_lap_ids=lambda: list(range(laps)),
                    lap_window=lambda lid: windows[lid], trace_times=lambda: tt,
                    trace_xs=lambda: tx, trace_ys=lambda: ty), windows


def _circle(r=50.0):
    return lambda ph: (r * np.cos(2 * np.pi * ph), r * np.sin(2 * np.pi * ph))


def test_a_drag_past_the_finish_goes_on_into_the_next_lap():
    """The finish line's far side is the NEXT lap's first metres and THIS lap's first metres too.
    Searching the current lap alone (`nearest_time_in_lap`, the drag's old rule) put a drag from
    0.3 s before lap 1's finish to 0.3 s past it back at lap 1's START, a whole lap away; the
    drag goes on into lap 2, as the slider dragged across the boundary does."""
    tl, w = _drive(_circle())
    x, y = _circle()(0.03)                      # 0.3 s past the line
    old = tl.nearest_time_in_lap(1, x, y)
    assert abs(old - (w[1][0] + 0.3)) < 1e-9, f"the old rule: {old} (lap 1's own first metres)"
    t = tl.drag_time(x, y, w[1][1] - 0.3)
    assert abs(t - (w[2][0] + 0.3)) < 1e-9 and tl.lap_at_time(t) == 2, t
    # ...and backwards past lap 2's start: into lap 1's last metres, not lap 2's end.
    x, y = _circle()(0.97)
    t = tl.drag_time(x, y, w[2][0] + 0.3)
    assert abs(t - (w[1][1] - 0.3)) < 1e-9 and tl.lap_at_time(t) == 1, t
    print("test_a_drag_past_the_finish_goes_on_into_the_next_lap OK")


def test_a_drag_in_the_out_lap_stays_in_the_out_lap():
    """With no current lap the old rule took the nearest sample of the WHOLE trace: an out-lap
    passing 0.6 m off the racing line lost to whichever racing lap passed nearer the pointer, up
    to the far end of the recording. Near in time, the out-lap's own pass wins."""
    tl, w = _drive(_circle(), laps=6, out=(_circle(50.6), 10.0))
    x, y = _circle()(0.40)                      # on the racing line
    old = float(tl._trace_times()[tl.nearest_index(x, y)])
    assert tl.lap_at_time(old) is not None, f"the old rule stayed in the out-lap ({old})"
    t = tl.drag_time(x, y, 3.0)
    assert t < w[0][0] and abs(t - 4.0) < 0.15, f"the out-lap drag landed at {t}"
    # The tail likewise: from 2 s after the last finish, it stays in the tail.
    end = w[5][1]
    x, y = _circle()(0.25)
    assert abs(tl.drag_time(x, y, end + 2.0) - (end + 2.5)) < 1e-9
    print("test_a_drag_in_the_out_lap_stays_in_the_out_lap OK")


def _hairpin(sep, straight=100.0):
    """Out along y=0, round a hairpin, back along y=`sep`, round again: two straights `sep` apart."""
    r = sep / 2
    arc = np.pi * r
    total = 2 * straight + 2 * arc

    def f(ph):
        s = ph * total
        if s < straight:
            return s, 0.0
        if s < straight + arc:
            a = (s - straight) / arc * np.pi
            return straight + r * np.sin(a), r - r * np.cos(a)
        if s < 2 * straight + arc:
            return straight - (s - straight - arc), sep
        a = (s - 2 * straight - arc) / arc * np.pi
        return -r * np.sin(a), r + r * np.cos(a)
    return f


def _eight(ph):
    return 40.0 * np.sin(2 * np.pi * ph), 20.0 * np.sin(4 * np.pi * ph)


def test_a_drag_inside_a_lap_is_the_lap_scoped_nearest_point():
    """Within the piece of driving the marker is in, the pick is the pure nearest point — the
    lap-scoped nearest point of the drag before wave 43, exactly — on every shape, wherever the
    pointer goes: a circle, a figure-8 (crossing itself, the pointer wobbling across the crossing),
    and hairpins whose straights run 3 m and 4 m apart on a 25 s lap. So pointing at the OTHER
    straight picks it, and dragging along it moves the marker along it; a rule that preferred the
    pass nearer in time among passes within 5 m of the nearest one could do neither (review of
    #832). The instant is mid-lap, more than DRAG_SPAN_S from both ends, so no neighbour is in
    reach (the boundary cases are the tests above and below)."""
    from studio.timeline import DRAG_SPAN_S
    rng = np.random.default_rng(7)
    for name, shape, lap_s in (("circle", _circle(), 45.0), ("figure-8", _eight, 25.0),
                               ("hairpin 4 m", _hairpin(4.0), 25.0),
                               ("hairpin 3 m", _hairpin(3.0), 25.0)):
        tl, w = _drive(shape, lap_s=lap_s, laps=3)
        lo, hi = w[1][0] + DRAG_SPAN_S, w[1][1] - DRAG_SPAN_S
        for _ in range(60):
            px, py = shape(rng.uniform(0.0, 1.0))
            x, y = px + rng.uniform(-2.0, 2.0), py + rng.uniform(-2.0, 2.0)
            t_from = rng.uniform(lo, hi)
            assert tl.drag_time(x, y, t_from) == tl.nearest_time_in_lap(1, x, y), (name, x, y)
    # pointing at the other straight 3 m away picks it, and dragging along it runs along it
    tl, w = _drive(_hairpin(3.0), lap_s=25.0, laps=3)
    t = w[1][0] + 11.0                                  # out along y=0
    t_other = tl.drag_time(40.0, 3.0, t)
    assert abs(_hairpin(3.0)((t_other - w[1][0]) / 25.0)[1] - 3.0) < 1e-6, t_other - t
    steps = []
    for xp in np.linspace(40.0, 20.0, 9):               # along y=3 the way it is driven: −x
        nxt = tl.drag_time(xp, 3.0, t_other)
        steps.append(nxt - t_other)
        t_other = nxt
    assert all(s >= 0.0 for s in steps), steps
    # ...and so it does with the previous lap in reach: 5 s into the lap, the pointer 0-6 m off
    # the other straight. The previous lap's same straight lies just past the span's cut; its
    # nearest point there is the cut, no pass, and must not win on time.
    for sep in (3.0, 4.0):
        tl, w = _drive(_hairpin(sep), lap_s=25.0, laps=3)
        for dy in (0.0, 1.0, 3.0, 6.0):
            got = tl.drag_time(43.0, sep + dy, w[1][0] + 5.0)
            assert got == tl.nearest_time_in_lap(1, 43.0, sep + dy), (sep, dy, got - w[1][0])
    print("test_a_drag_inside_a_lap_is_the_lap_scoped_nearest_point OK")


def test_a_fast_drag_ends_under_the_pointer():
    """Qt merges mouse-moves when the GUI thread is busy, so one move can cover half a lap. The
    marker goes where the pointer is: half a lap of a 45 s circle in 1, 2, 3, 5 or 30 moves ends
    within 1 m of the pointer (the samples are 1.5 m apart, so ≤ 0.75 m is the nearest sample), in
    the lap pointed at — as the lap-scoped rule did at once. Searching only 10 s from the marker's
    instant stopped a one-move flick 32.6 s short, 205.6 m from the pointer (review of #832)."""
    r = 110.0
    tl, w = _drive(_circle(r), lap_s=45.0, laps=4)
    t0 = w[1][0] + 5.0
    for n in (1, 2, 3, 5, 30):
        aims = np.linspace(t0, t0 + 22.5, n + 1)[1:]
        t = t0
        for a in aims:
            x, y = _circle(r)(((a - w[0][0]) / 45.0) % 1.0)
            t = tl.drag_time(x, y, t)
        px, py = _circle(r)(((t - w[0][0]) / 45.0) % 1.0)
        miss = float(np.hypot(px - x, py - y))
        assert miss <= 1.0 and tl.lap_at_time(t) == 1, (n, miss, t - aims[-1])
    # A one-move flick from mid-lap to the lap's first metres: the CURRENT lap's start wins (the
    # next lap is more than DRAG_SPAN_S away), as before; from 3 s before the finish, the next lap.
    x, y = _circle(r)(0.02)
    assert tl.lap_at_time(tl.drag_time(x, y, w[1][0] + 22.5)) == 1
    assert tl.lap_at_time(tl.drag_time(x, y, w[1][1] - 3.0)) == 2
    print("test_a_fast_drag_ends_under_the_pointer OK")


def test_a_drag_with_no_trace_is_none():
    """An empty trace: None, and the map falls back to the nearest sample (there is none)."""
    tl = Timeline(lap_time_dist=lambda lid: None, lap_trace_xyt=lambda lid: None,
                  valid_lap_ids=lambda: [], lap_window=lambda lid: None,
                  trace_times=lambda: np.empty(0), trace_xs=lambda: np.empty(0),
                  trace_ys=lambda: np.empty(0))
    assert tl.drag_time(0.0, 0.0, 0.0) is None
    print("test_a_drag_with_no_trace_is_none OK")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} TIMELINE TESTS PASSED")
