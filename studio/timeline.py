"""Timeline: the per-Session cursor / plot / video-sync coordinate conversions, grouped off the
Session facade (E2). Pure numpy over Session-bound CALLABLES (the studio/render_cache.py +
corner_model/driving_channels dependency-injection pattern), so it owns no pacer and reaches no
Session `_`-private directly — Session wires its primitives (per-lap time/dist + trace arrays +
the valid-lap set + lap windows) into the callables here. Session keeps thin delegators
(session.lap_at_time -> self.timeline.lap_at_time, …) so the existing call sites and the tests
that monkey-patch `s.lap_at_time` keep working unchanged.

Coordinate spaces:
  * plot-x <-> TELEMETRY time (lap-scoped, mode-aware: 'time' = t-into-lap seconds;
    'distance'/'delta' = the shared normalized-distance × baseline_total axis delta() draws on, so
    the cursors coincide). best_distance is caller-supplied (the active baseline total stays on
    Session). Two of these are NAMED "media time" and are not; see `media_time_at_plot_x`.
  * telemetry time -> trace index / lap (the NEAREST trace sample, `nearest_sample`, + the O(log n)
    lap-window search), and -> the map dot's position (`trace_point_at`, interpolated).
  * map (x, y) -> trace (whole-trace argmin + the lap-scoped variant for the draggable marker).

Every time in and out of this module is on the GPS9 TELEMETRY clock. Nothing here crosses to the
media axis; the player does that at its own boundary (`player_pane.seek` / `_on_position`).
"""
from __future__ import annotations

from typing import cast

import numpy as np

from .gapfill import GAP_TIME_S

# How far inside a lap's end a compare holds pane A's time when it reaches that end: one
# microsecond, so `Timeline.lap_at_time`'s half-open rule still names the lap (its end instant is
# the NEXT lap's start). The lap-end park (`PlayerPane._on_position`) and the chart scrub's right
# edge (`ScrubController.on_moved`) both read it; outside compare nothing does.
LAP_END_INSIDE_S = 1e-6

# The map-marker drag (`Timeline.drag_time`). DRAG_SPAN_S: how far in time from the marker's instant
# the drag reaches into the piece of driving NEXT TO the one it is in — enough to pass a lap's line
# continuously, never enough to reach another lap's middle (the demo's shortest lap is 45.0 s; a
# drag past a finish in 5 moves stepped 1.2 s). DRAG_PASS_TOL_M: two nearest points closer to the
# pointer than this to each other's distance are THE SAME PLACE on two pieces (a lap's first metres
# and the next lap's): ~1 m lap-to-lap GPS scatter, half a kart track's width.
DRAG_SPAN_S = 10.0
DRAG_PASS_TOL_M = 5.0


def nearest_sample(times, t: float) -> int | None:
    """The index of the sample of `times` (ascending) NEAREST to `t`, clamped to the trace; None
    for an empty one. A tie goes to the later sample, the rule `GMeter.at_time` and
    `Rotation.at_time` already use.

    THE ONE TIME -> SAMPLE RULE FOR EVERYTHING DRAWN OVER THE VIDEO. The map dot, the hero speed
    readout, the compare ghost and the burned-in export overlay all read the sample this returns
    (via `Timeline.index_at_time`), and the test stand-ins for a Session call it too, so none of
    them carries a private copy of the rule.

    IT USED TO BE A CEILING, AND THAT PUT THE OVERLAY 50 ms AHEAD OF THE PICTURE. A bare
    `np.searchsorted(times, t)` returns the first sample AT OR AFTER `t`, i.e. a moment the frame
    has not reached yet: on average half a GPS period, +50 ms at 10 Hz (anywhere in [0, +100) ms
    per frame). Measured on the synthetic recording, whose picture shows the kart's TRUE position
    (`studio/dev/make_demo.py`): the lookup alone put the map dot +50.0 ms ahead (mean over 6,922
    moving frames, at every planted GPS lag); the nearest sample reads 0 on average (within
    +-50 ms per frame). The Δ, the chart cursor and the lap clock interpolate, so they never had
    it — which is also why the two surfaces disagreed with each other by that much."""
    n = len(times)
    if n == 0:
        return None
    i = int(np.searchsorted(times, t))
    if i >= n:
        return n - 1
    if i > 0 and t - times[i - 1] < times[i] - t:
        return i - 1
    return i


def trace_point_at(times, xs, ys, t: float, gap_s: float = GAP_TIME_S):
    """(x, y, stamp) of the trace at time `t`: linear between the two samples that bracket it, so a
    marker drawn at 30 fps off a 10 Hz trace moves every frame instead of holding three and jumping.
    THE MARKER RULE for both map dots: the burned-in export's (E6) and the live map's during
    playback (`MapView.set_playhead_time`, HEALTH-2), so the two cannot disagree about where the
    kart is. The READOUTS still read `nearest_sample` — a speed is a measurement, not a position
    between two of them.
    ACROSS A DROPOUT (samples more than `gap_s` apart — `gapfill`'s rule, the one the map draws its
    gaps by) it HOLDS the nearest sample instead: the straight line between the two sides of a
    missing second runs across the infield, which is somewhere the kart never was. `stamp` is the
    time of the position returned (`t`, or the held sample's). Clamped to the trace; None if empty."""
    n = len(times)
    if n == 0:
        return None
    i = int(np.searchsorted(times, t, side="right"))    # times[i-1] <= t < times[i]
    if i <= 0:
        return float(xs[0]), float(ys[0]), float(times[0])
    if i >= n:
        return float(xs[-1]), float(ys[-1]), float(times[-1])
    ta, tb = float(times[i - 1]), float(times[i])
    if tb - ta > gap_s:
        j = i - 1 if t - ta < tb - t else i             # `timeline.nearest_sample`'s tie rule
        return float(xs[j]), float(ys[j]), float(times[j])
    f = (t - ta) / (tb - ta)
    return (float(xs[i - 1] + f * (xs[i] - xs[i - 1])),
            float(ys[i - 1] + f * (ys[i] - ys[i - 1])), float(t))


# The comet tail is a TIME span: the path driven over the last `TRACE_TAIL_S` seconds. It used to be
# `24 * k` lap points, which was 2.4 s at 1080p on the 10 Hz GPS (median sample interval 100.00 ms
# on MK_18_09_26 and SD_19_09_26 alike) and twice that at 4K, where k is 2. The stroke still scales
# with k; how much of the lap the tail shows does not. ONE tail for both maps that draw one: the
# burned-in export's inset (`export_video._MapInset`) and the live map's playhead (`map_view`).
TRACE_TAIL_S = 2.4


def trace_tail(times, xs, ys, t: float, span: float = TRACE_TAIL_S,
               gap_s: float = GAP_TIME_S) -> tuple[np.ndarray, np.ndarray]:
    """The path over `(t - span, t]`, oldest first, ENDING AT `trace_point_at(t)` — the marker — so
    the tail can only ever trail the dot it belongs to. Both ends are interpolated, so its length
    in time is `span` on every frame rather than stepping at the GPS rate. It is CUT at the last
    dropout inside the span (see `trace_point_at`), for the same reason the marker holds there.
    It reads the whole trace, so near a lap's start it reaches back into the lap before: it is
    where the kart was, not a lap's property. Empty arrays for an empty trace; a single point when
    the marker is all there is."""
    head = trace_point_at(times, xs, ys, t, gap_s)
    if head is None:
        return np.empty(0), np.empty(0)
    # Never None: the trace is non-empty, or `head` would have been.
    back = cast("tuple[float, float, float]", trace_point_at(times, xs, ys, t - span, gap_s))
    lo = int(np.searchsorted(times, t - span, side="right"))
    hi = int(np.searchsorted(times, t, side="right"))
    px = np.concatenate(([back[0]], np.asarray(xs[lo:hi], float), [head[0]]))
    py = np.concatenate(([back[1]], np.asarray(ys[lo:hi], float), [head[1]]))
    stamps = np.concatenate(([back[2]], np.asarray(times[lo:hi], float), [head[2]]))
    cut = np.nonzero(np.diff(stamps) > gap_s)[0]
    if len(cut):
        px, py = px[cut[-1] + 1:], py[cut[-1] + 1:]
    return px, py


class Timeline:
    def __init__(self, *, lap_time_dist, lap_trace_xyt, valid_lap_ids, lap_window,
                 trace_times, trace_xs, trace_ys, baseline_warp=None):
        self._lap_time_dist = lap_time_dist      # (lap_id) -> (times, dists) | None
        # (lap_id) -> (knot_base, knot_lap) | None: the lap's odometer as a function of the Δ
        # baseline's (`Session._baseline_warp`), the frame `delta()` draws on. None → the
        # normalized fraction (a double built without one, or no baseline).
        self._baseline_warp = baseline_warp
        self._lap_trace_xyt = lap_trace_xyt      # (lap_id) -> (xs, ys, times) local metres
        self._valid_lap_ids = valid_lap_ids      # () -> list[int] (memoized on Session)
        self._lap_window = lap_window            # (lap_id) -> (start_ts, start_ts + lap_time)
        self._trace_times = trace_times          # () -> tt (full-trace TELEMETRY times)
        self._trace_xs = trace_xs                # () -> tx (full-trace local-metre xs)
        self._trace_ys = trace_ys                # () -> ty
        # [start, end) windows on the GLOBAL clock for the O(log n) lap_at_time binary search;
        # cleared on re-segment via invalidate() (driven by Session.set_timing_lines).
        self._lap_windows: tuple[np.ndarray, np.ndarray, list[int]] | None = None
        # (times, xs, ys) of the whole drive for the marker drag (`drag_time`); same lifetime.
        self._drive: list[tuple[np.ndarray, np.ndarray, np.ndarray]] | None = None

    def invalidate(self) -> None:
        """Drop the cached lap-window table and drive (a re-segment shifted the lap ids/times)."""
        self._lap_windows = None
        self._drive = None

    # ----------------------------------------- cursor scrub: plot-x <-> telemetry time
    # Speed + delta share one x-linked axis:
    #   * TIME mode:     x = t − lap_start
    #   * DISTANCE mode: x = s × baseline_total, s = the BASELINE lap's fraction at the place on
    #     track the lap is at t (its warp, TRUTH-10; dist_in_lap(t)/lap_total without one) — the
    #     same axis delta() draws on, so the cursor sits on its curve. The caller passes
    #     active_baseline_total_distance() as best_distance so both halves use the SAME total.
    # 'distance' and 'delta' are the same shared-distance mode; all clamp to the lap window.
    def media_time_at_plot_x(self, lap_id: int, x: float, mode: str,
                             best_distance: float | None = None) -> float | None:
        """Absolute TELEMETRY (GPS9 true-clock) time (s) for a plot x-value within `lap_id`.

        THE NAME SAYS "media" AND THE CLOCK IS NOT: this function is named for the day the app
        believed there was one clock. It reads the lap's own column times, which are telemetry
        seconds, and every caller hands the result to the player, which crosses to the media axis
        itself. NOT RENAMED, AND THE REASON IS NOT THE FINGERPRINT: the golden dump's key is a
        string literal it would keep. It is the 67 call sites and definitions across 20 files a rename
        touches while nothing reads the name wrongly — every caller passes and receives telemetry (T9
        checked each). The hazard that DID bite is the other way round: `Session.media_time`,
        which does cross, is the PICTURE map, not a camera stamp's own number on that axis.

        `mode` is 'time' (time-into-lap x, seconds) or 'distance'/'delta' (the SHARED distance
        axis, x = s × best_distance metres — both plots use it, so the cursors coincide). For
        the distance/delta modes pass the ACTIVE baseline's total distance as `best_distance`
        (`active_baseline_total_distance()` — the reference total when one is loaded, else the
        local best) so this inverts delta()'s x-grid exactly. The result is CLAMPED to `lap_id`'s
        [start, end] media window so a drag can't leave the current lap. Returns None if the lap
        is degenerate (so the caller can no-op)."""
        td = self._lap_time_dist(lap_id)
        if td is None:
            return None
        times, dists = td
        t0, t1 = float(times[0]), float(times[-1])
        if mode == "time":
            t = t0 + float(x)
        else:  # 'distance' / 'delta' — the shared normalized-distance × best_distance axis
            if not best_distance:
                return None
            s = float(x) / float(best_distance)            # normalized fraction [0,1]
            warp = self._baseline_warp(lap_id) if self._baseline_warp is not None else None
            if warp is None or len(warp[0]) <= 2:  # no warp (session._real_warp): the fraction
                d = s * float(dists[-1])                    # → this lap's odometer (m)
            else:  # the baseline's odometer there → this lap's at the same place on track
                d = float(np.interp(s * float(warp[0][-1]), warp[0], warp[1]))
            # Invert distance→time within the lap on the monotonic odometer.
            t = float(np.interp(d, dists, times))
        return min(max(t, t0), t1)

    def plot_x_at_media_time(self, lap_id: int, t: float, mode: str,
                             best_distance: float | None = None) -> float | None:
        """Inverse of `media_time_at_plot_x`: the plot x-value for TELEMETRY time `t` within
        `lap_id`, in the given `mode` ('time', or the shared-distance 'distance'/'delta'). Used
        to re-place a cursor from the shared playhead time — telemetry, whatever the name says
        (see `media_time_at_plot_x`). Returns None if the lap is degenerate
        (or distance/delta with no best distance)."""
        td = self._lap_time_dist(lap_id)
        if td is None:
            return None
        times, dists = td
        if mode == "time":
            return float(t) - float(times[0])
        # 'distance' / 'delta' — the shared normalized-distance × best_distance axis.
        if not best_distance:
            return None
        if dists[-1] <= 0:  # zero-length odometer (≥2 stationary points): degenerate → no x
            return None     # (same `<= 0` convention as delta() / sector_plot_positions)
        d = float(np.interp(t, times, dists))  # distance-into-lap at t
        warp = self._baseline_warp(lap_id) if self._baseline_warp is not None else None
        if warp is None or len(warp[0]) <= 2:  # no warp (session._real_warp): the fraction
            s = d / float(dists[-1])           # normalized fraction [0,1]
        else:  # the baseline's fraction at the same place on track
            s = float(np.interp(d, warp[1], warp[0])) / float(warp[0][-1])
        return s * float(best_distance)

    # -------------------------------------------------- telemetry time -> trace index / lap
    def index_at_time(self, t: float) -> int | None:
        """The trace sample nearest TELEMETRY time `t` (clamped; None for an empty trace) — see
        `nearest_sample`, which is the rule."""
        return nearest_sample(self._trace_times(), t)

    def _lap_window_table(self):
        """Cached parallel arrays (starts, ends, lap_ids) over the VALID laps, sorted by start
        time, for the O(log n) `lap_at_time` binary search. Cleared on re-segment. The windows
        are [start_timestamp, start+lap_time), single-sourced via lap_window."""
        if self._lap_windows is None:
            valid = self._valid_lap_ids()
            rows = [(*self._lap_window(i), i) for i in valid]
            rows.sort(key=lambda r: r[0])  # by start time (valid is id-ascending => time-ascending)
            starts = np.array([r[0] for r in rows], dtype=float)
            ends = np.array([r[1] for r in rows], dtype=float)
            ids = [r[2] for r in rows]
            self._lap_windows = (starts, ends, ids)
        return self._lap_windows

    def lap_at_time(self, t: float) -> int | None:
        """The valid lap whose [start_timestamp, start+lap_time) window contains `t` (TELEMETRY
        (GPS9 true-clock) seconds, like every window on this object), else None — for the readout
        + current-lap highlight.

        The upper bound is HALF-OPEN (`t < end`) on purpose: consecutive laps are contiguous, so
        an inclusive bound would resolve a `t` exactly on a lap's START — the time select→seek
        produces — to the PREVIOUS lap, jumping the highlight back one lap. The sole side-effect
        (the exact finish instant of the LAST lap resolving to None) is a harmless between-laps
        moment auto-follow holds through.

        O(log n) binary search on the cached, start-sorted window table."""
        starts, ends, ids = self._lap_window_table()
        if len(starts) == 0:
            return None
        k = int(np.searchsorted(starts, t, side="right")) - 1
        if k < 0:
            return None
        if starts[k] <= t < ends[k]:
            return ids[k]
        return None

    # ------------------------------------------------------------- map (x, y) -> trace
    def nearest_index(self, x: float, y: float) -> int | None:
        tx = self._trace_xs()
        if len(tx) == 0:
            return None
        return int(np.argmin((tx - x) ** 2 + (self._trace_ys() - y) ** 2))

    # The red map marker is draggable; dragging seeks the video. Searching the WHOLE trace for the
    # nearest point makes the marker JUMP to another lap wherever the laps overlap spatially. So
    # constrain the search to the CURRENT lap's own trace — the same lap-scoped behaviour as the
    # scrub cursor. Pure numpy on the lap's local-metre points; no pacer.
    def _lap_xy_t(self, lap_id: int):
        """(xs, ys, times) for one lap in local metres + telemetry seconds. Reads the shared
        per-lap cache (built once, cleared on re-segment), so a marker drag's nearest-point lookup
        no longer rebuilds the arrays on every mouse-move. Returns None if the lap is degenerate."""
        td = self._lap_time_dist(lap_id)  # ensures the lap is segmented/usable
        if td is None:
            return None
        xs, ys, ts = self._lap_trace_xyt(lap_id)
        if len(xs) < 1:
            return None
        return xs, ys, ts

    def nearest_index_in_lap(self, lap_id: int, x: float, y: float) -> int | None:
        """Index (into `lap_id`'s OWN point array) of the trace point nearest (x, y), searching
        ONLY within that lap. Returns None if the lap is degenerate. Pure numpy — used to keep
        the dragged map marker on the current lap instead of snapping across spatial overlaps."""
        got = self._lap_xy_t(lap_id)
        if got is None:
            return None
        xs, ys, _ = got
        return int(np.argmin((xs - x) ** 2 + (ys - y) ** 2))

    def nearest_time_in_lap(self, lap_id: int, x: float, y: float) -> float | None:
        """Media-clock time (s) of the point within `lap_id` nearest (x, y), CLAMPED to the lap's
        [start, end] window. The map marker uses this so a drag scrubs smoothly inside the one
        lap and never jumps to another lap. None if the lap is degenerate."""
        i = self.nearest_index_in_lap(lap_id, x, y)
        if i is None:
            return None
        # not None: nearest_index_in_lap just found a point in this same (cached) lap
        _, _, ts = cast(tuple, self._lap_xy_t(lap_id))
        return float(min(max(ts[i], ts[0]), ts[-1]))

    # ------------------------------------------------- the marker drag: a gesture along the drive
    def _pieces(self):
        """The drive as PIECES of driving in time order, each (times, xs, ys): every valid lap's
        own points (the arrays `nearest_time_in_lap` searches, its interpolated start and finish
        included) and the trace between and around them — the out-lap, a gap between laps, the
        tail. Empty pieces are left out. Cached until a re-segment (`invalidate`)."""
        if self._drive is None:
            tt = np.asarray(self._trace_times(), float)
            tx = np.asarray(self._trace_xs(), float)
            ty = np.asarray(self._trace_ys(), float)
            starts, ends, ids = self._lap_window_table()
            pieces = []

            def trace_piece(mask):
                if mask.any():
                    pieces.append((tt[mask], tx[mask], ty[mask]))

            prev = -np.inf
            for start, end, lid in zip(starts, ends, ids, strict=True):
                got = self._lap_xy_t(lid)
                if got is None:
                    continue
                trace_piece((tt > prev) & (tt < start))
                xs, ys, ts = got
                pieces.append((np.asarray(ts, float), np.asarray(xs, float),
                               np.asarray(ys, float)))
                prev = end
            trace_piece(tt > prev)
            self._drive = pieces
        return self._drive

    def drag_time(self, x: float, y: float, t_from: float,
                  span_s: float | None = None, tol_m: float | None = None) -> float | None:
        """The TELEMETRY time a drag of the map marker to (x, y) lands on, from the instant
        `t_from` the marker is at (wave 43). THE MARKER GOES WHERE THE POINTER IS:

          * the candidates are the WHOLE piece of driving `t_from` is in — the lap, the out-lap,
            a gap between laps, the tail: main's reach, at once, however far one mouse-move goes
            — and, of the pieces next to it, only the part within `span_s` (DRAG_SPAN_S) of
            `t_from`, so the drag passes a boundary continuously but never reaches a far-away lap;
          * within the current piece the pick is the pure nearest point — inside a lap,
            `nearest_time_in_lap`'s answer, sample for sample;
          * the time preference is used ONLY to choose between the same place on DIFFERENT pieces
            (nearest points within `tol_m`, DRAG_PASS_TOL_M, of each other's distance: this lap's
            start vs the next lap's start, this lap's end vs the previous lap's end): the one
            nearer in time to `t_from` wins. That is what removes the wrap to the same lap's start
            at its finish. A neighbour's point nearer the pointer by more than that wins outright.

        None for an empty trace."""
        span = DRAG_SPAN_S if span_s is None else span_s
        tol = DRAG_PASS_TOL_M if tol_m is None else tol_m
        pieces = self._pieces()
        if not pieces:
            return None
        k = int(np.searchsorted([p[0][0] for p in pieces], t_from, side="right")) - 1
        k = min(max(k, 0), len(pieces) - 1)

        def nearest(piece, lo: float, hi: float) -> tuple[float, float] | None:
            """The nearest point of `piece` in [lo, hi] — None when there is none, or when it is
            the point where the span CUTS the piece: that is no pass of the pointer's spot, only
            the drive still heading towards one beyond reach (it took a 3 m hairpin's other
            straight from the previous lap, 10 s back, over this lap's own, 14 s on)."""
            ts, xs, ys = piece
            m = np.flatnonzero((ts >= lo) & (ts <= hi))
            if not len(m):
                return None
            d = np.hypot(xs[m] - x, ys[m] - y)
            i = int(np.argmin(d))
            if (i == 0 and m[0] > 0) or (i == len(m) - 1 and m[-1] < len(ts) - 1):
                return None
            return float(d[i]), float(ts[m[i]])

        best = cast("tuple[float, float]", nearest(pieces[k], -np.inf, np.inf))
        for j, lo, hi in ((k - 1, t_from - span, np.inf), (k + 1, -np.inf, t_from + span)):
            got = nearest(pieces[j], lo, hi) if 0 <= j < len(pieces) else None
            if got is None:
                continue
            same_place = abs(got[0] - best[0]) <= tol
            if got[0] < best[0] - tol or (
                    same_place and abs(got[1] - t_from) < abs(best[1] - t_from)):
                best = got
        return best[1]
