"""DrivingChannels (F5): brake events, coasting spans, per-corner grip + session thresholds
over Session primitives. numpy-only (no pacer core).

Thresholds are cached for the recording (the g series is constant); only the per-lap results
are dropped on re-segment, since they are projected through the segmentation.

DEPENDENCY INJECTION (like studio/render_cache.py): the constructor takes Session-bound
callables over Session's own primitives, so NO method here reaches a `_`-private attribute of
Session — Session owns the pacer side + the g-meter and wires its privates into the callables.
"""

from __future__ import annotations

import enum
from collections.abc import Callable
from typing import TYPE_CHECKING, Final

import numpy as np

from . import corners, driving
from ._signal import G, speed_long_g

if TYPE_CHECKING:  # the injected meter — typed for the checker, not imported at runtime
    from .gmeter import GMeter

# --- FOUR LONGITUDINAL SERIES, AND A LAP ROW PRINTS TWO OF THEM SIDE BY SIDE --------------------
# `gmeter` documents ONE MAGNITUDE, TWO WINDOWS — the 0.15 s lateral against the 0.35 s
# longitudinal. That block is complete about the g-meter and silent about this module, which
# builds TWO MORE longitudinal series that NEITHER constant governs. All four are the same
# physical quantity:
#
#   1. gm.long_g       IMU forward axis, boxcar LAT_SMOOTH_S (0.15 s), 50 Hz. Vibration-inflated;
#                      a FALLBACK only (r~0.4 vs GPS truth, ~2x RMS — see gmeter-validation.md).
#   2. gm.long_g_gps   GPS d|v|/dt, boxcar LONG_SMOOTH_S (0.35 s), 50 Hz. The DISPLAY series: the
#                      dial, the export overlay, the g-g cloud, the p98 grip envelope, and the
#                      Stats page's "peak braking g" tile/column. Read here by `_lap_g_arrays`
#                      and `_grip_envelope`.
#   3. speed_long_g()  GPS d|v|/dt, NO window (driving.SMOOTH_S rounds to 1 sample at 10 Hz). The
#                      ONSET series: `thresholds` builds it on the 50 Hz g clock, and
#                      `lap_brake_events` / `lap_brake_throttle` build it again per lap on that
#                      lap's native ~10 Hz grid.
#   4. (3) + a boxcar  GPS d|v|/dt, boxcar driving.COAST_SMOOTH_S (0.50 s), ~10 Hz. The BAND
#                      series, read by `lap_coasting_spans` and by `lap_brake_time` — the two
#                      sides of theta_b on one series, so a moment is coast or brake, never both.
#
# 3 AND 4 ARE THE SAME CALL WITH DIFFERENT WINDOWS BECAUSE THE TWO TESTS HAVE OPPOSITE SHAPES, and
# both halves of that are MEASURED on the D24 0060 (38 valid laps) and 0062 (65) recordings, moving
# samples only:
#
#  * AN ONSET IS A STEP, SO SERIES 3 CARRIES NO WINDOW. A centred boxcar smears exactly a step.
#    Re-run the detector on the same laps over a 0.35 s-smoothed copy and the event total goes
#    470 -> 432 and 739 -> 617. Of the 470 and 739 the unsmoothed detector finds, **83 (18 %) and
#    170 (23 %) have no smoothed counterpart within 5 m**, and those peak at a median 0.586 and
#    0.377 g — against a theta_b of 0.163 and 0.160, i.e. 2.4-3.6x the threshold and up to 1.11 g.
#    That is a brake application, not threshold ripple. What the window gives back is 45 and 48
#    events of its own somewhere else, and no precision on the ones both agree about: median onset
#    shift 0.0 m, with 198/470 and 343/739 landing within 0.5 m. Series 3 stays bare.
#  * A COAST IS SUSTAINED MEMBERSHIP OF A BAND NARROWER THAN THE NOISE, SO SERIES 4 EXISTS. Series 3
#    used to feed `coasting_spans` too, and on it the band (0.03 g < decel < theta_b, 0.133 g wide)
#    is narrower than the 0.099 and 0.121 g of noise the 10 Hz derivative carries: a sample dead
#    centre in the band leaves it on noise alone with p = 0.50 / 0.59, so band runs ran p50 = 1,
#    p90 = 2 samples where MIN_COAST_S needs 4. The reported coast was **16.9 s of the 288.1 s
#    actually spent in the band (5.9 %) and 22.3 s of 496.6 s (4.5 %)** — a run-length measurement
#    against a noise floor, not coasting. On series 4 it is 106.9 s and 181.2 s, i.e. 2.81 and
#    2.79 s per lap where the two recordings used to disagree by 26 % (0.44 vs 0.34). The window is
#    bounded from ABOVE too, by the ramps a wider one invents — see driving.COAST_SMOOTH_S for the
#    sweep. The per-sample band time barely moves between 3 and 4 (10.85 % -> 11.68 %, 10.93 % ->
#    10.67 % of moving samples); it was never the membership that was wrong, only the runs.
#  * THE SIDE-BY-SIDE IS ALREADY VISIBLE TO A USER. One Stats lap row prints "peak braking g" off
#    series 2 and "brakes" off series 3. On 37 of 38 laps (and 65 of 65) some brake event's own
#    peak decel EXCEEDS the peak-braking-g the same row reports — median ratio 1.26 and 1.24
#    (0.862 -> 1.081 g, 0.652 -> 0.811 g). Two channels, one axis, no label saying so.

# "cache not yet computed" sentinel (None is a legal cached value); module-local to avoid
# importing Session. An enum member rather than a bare object() so that `is _UNSET` narrows a
# cache's type for pyright; it is compared only by identity, as the object() was.
class _Unset(enum.Enum):
    TOKEN = 0


_UNSET: Final = _Unset.TOKEN


class DrivingChannels:
    """Brake / coast / grip channels + session-wide thresholds, computed over Session-bound
    primitives.

    All inputs are Session-bound callables (Session owns the pacer side + the g-meter):
    `gmeter` returns the live GMeter (built after construction, so it must be a callable);
    `trace_times` / `trace_speed_kmh` return the full-trace media clock + km/h speed (Session.tt /
    .tv); `lap_arrays` / `lap_time_dist` / `lap_time_dist_elapsed` / `lap_columns` are the per-lap
    fetches; `best_lap_id` / `valid_lap_ids` the memoized lap sets; `active_baseline_total_distance`
    the shared distance-axis basis; `corner_basis` / `lap_corner_stats` the composed CornerModel's
    detection basis + per-lap stats.
    """

    def __init__(self, *,
                 gmeter: Callable[[], GMeter],
                 trace_times: Callable[[], np.ndarray],
                 trace_speed_kmh: Callable[[], np.ndarray],
                 lap_arrays: Callable[[int], tuple | None],
                 lap_time_dist: Callable[[int], tuple | None],
                 lap_time_dist_elapsed: Callable[[int], tuple | None],
                 lap_columns: Callable[[int], tuple],
                 best_lap_id: Callable[[], int | None],
                 valid_lap_ids: Callable[[], list[int]],
                 active_baseline_total_distance: Callable[[], float | None],
                 corner_basis: Callable[[], tuple | None],
                 lap_corner_stats: Callable[[int], list],
                 lap_elevation: Callable[[int], np.ndarray] | None = None,
                 corner_alignment: Callable[[int, float], corners.Alignment | None] | None = None,
                 lap_distance_on_baseline: Callable[[int, np.ndarray], np.ndarray | None]
                 | None = None):
        self._gmeter = gmeter
        # (lap_id, lap odometer m) -> the Δ baseline's odometer at the same place on track
        # (`Session.lap_distance_on_baseline`, TRUTH-10): the distance-mode x the speed and Δ
        # curves are drawn at. Optional: a bare/old construction keeps the normalized fraction.
        self._lap_distance_on_baseline = lap_distance_on_baseline
        # Per-sample altitude for the lap (for the OPT-IN hill-compensated braking, driving.py);
        # optional so a bare/old construction still works — a None just keeps braking flat-ground.
        self._lap_elevation = lap_elevation
        self._trace_times = trace_times
        self._trace_speed_kmh = trace_speed_kmh
        self._lap_arrays = lap_arrays
        self._lap_time_dist = lap_time_dist
        self._lap_time_dist_elapsed = lap_time_dist_elapsed
        self._lap_columns = lap_columns
        self._best_lap_id = best_lap_id
        self._valid_lap_ids = valid_lap_ids
        self._active_baseline_total_distance = active_baseline_total_distance
        self._corner_basis = corner_basis
        self._lap_corner_stats = lap_corner_stats
        # The composed CornerModel's MEMOIZED per-lap warp (corner_model.lap_alignment). Optional
        # so a bare/old construction still works — a None just derives the warp per call, which is
        # what every one of the three projection sites below used to do (three spatial matches per
        # lap per refresh, on top of the corner service's own).
        self._corner_alignment = corner_alignment
        # thresholds + grip envelope: _UNSET until computed (None = legal no-g); both derive from the
        # g series, which is constant -> kept across re-segments.
        self._thresholds_cache: driving.Thresholds | None | _Unset = _UNSET
        self._grip_env_cache: float | _Unset = _UNSET
        # D4: the session's demonstrated peak braking decel (g), derived from EVERY valid lap's brake
        # events -> depends on the segmentation, so it is dropped on re-segment with the per-lap caches.
        self._a_max_cache: float | _Unset = _UNSET
        # Per-lap channels, all projected through the segmentation -> cleared on re-segment.
        self._brake_events_cache: dict[int, list[driving.BrakeEvent]] = {}
        self._coasting_spans_cache: dict[int, list[driving.CoastSpan]] = {}
        # Seconds on the brakes per lap (driving.brake_time over that lap's brake events), and the
        # per-sample indicator it integrates (driving.brake_on), which coaching clips to a corner.
        self._brake_time_cache: dict[int, float] = {}
        self._brake_on_cache: dict[int, np.ndarray] = {}
        self._corner_grip_cache: dict[int, list[float]] = {}
        # D5: per-lap per-sample grip utilization, aligned to the lap's map xy points.
        self._grip_util_cache: dict[int, object] = {}
        # D3: per-lap (dist, elapsed, intensity) for the synthetic brake/throttle band.
        self._brake_throttle_cache: dict[int, tuple] = {}
        # D4: per-lap per-corner braking-point comparisons.
        self._brake_points_cache: dict[int, list[driving.BrakePoint]] = {}

    def invalidate(self) -> None:
        """Drop the per-lap caches on re-segment (Session.set_timing_lines); thresholds are
        kept (the g series is unchanged)."""
        self._brake_events_cache.clear()
        self._coasting_spans_cache.clear()
        self._brake_time_cache.clear()
        self._brake_on_cache.clear()
        self._corner_grip_cache.clear()
        self._grip_util_cache.clear()
        self._brake_throttle_cache.clear()
        self._brake_points_cache.clear()
        self._a_max_cache = _UNSET  # depends on the per-lap brake events, which re-project

    # -------------------------------------------------------- spatial traces for the per-lap warp
    def _best_trace(self) -> tuple | None:
        """The best (reference) lap's local-frame trace (xs, ys, cum) — the spatial anchor side of
        the per-lap warp (corners.project_boundaries), mirroring CornerModel._best_trace.
        The reference-odometer corner windows are expressed in this lap's frame, so it is the fixed
        half of every (ref, comparison) trace pair. None when there is no usable best lap."""
        best = self._best_lap_id()
        if best is None:
            return None
        _t, xs, ys, _v, cum = self._lap_columns(best)
        if len(cum) < 2 or float(cum[-1]) <= 0:
            return None
        return xs, ys, cum

    def _corner_traces(self, lap_id: int) -> tuple | None:
        """The (ref_xs, ref_ys, ref_cum, lap_xs, lap_ys, lap_cum) trace pair the spatial
        alignment needs to map this session's corner windows onto `lap_id` (mirrors
        CornerModel._lap_traces). None (→ this lap keeps the normalized projection) when either
        trace is degenerate."""
        ref_trace = self._best_trace()
        if ref_trace is None:
            return None
        _t, xs, ys, _v, cum = self._lap_columns(lap_id)
        if len(cum) < 2 or float(cum[-1]) <= 0:
            return None
        return (*ref_trace, xs, ys, cum)

    def _corner_align(self, lap_id: int, total_lap: float):
        """This lap's spatial warp from the corner service's MEMO, or the DERIVE sentinel when
        no accessor was injected (then `project_boundaries` builds it itself, as before).

        The three sites below all project the same whole-partition frame onto the same lap, so they
        must read the same warp — sharing the corner service's memo is what makes "the SAME
        alignment lap_corner_stats uses", which each of their docstrings claims, true by construction instead
        of by two parallel implementations agreeing (`_corner_traces` mirrors `_lap_traces`)."""
        if self._corner_alignment is None:
            return corners.DERIVE_ALIGNMENT
        return self._corner_alignment(lap_id, float(total_lap))

    # ------------------------------------------------------------------ g + thresholds
    def _lap_g_arrays(self, lap_id: int):
        """(long_g, lat_g) for a lap, read off the g meter at the lap's OWN trace times.
        (None, None) when there's no g signal or a degenerate lap.

        THE JOIN IS BY LABEL, AND THAT IS A MEASUREMENT, NOT AN OVERSIGHT. The lap times are GPS9
        TELEMETRY seconds and the g series is stamped on the camera's MEDIA clock — two axes
        (studio/media_clock.py), so the obvious repair is to cross a clock here. WHICH map matters,
        and the names do not say: `Session.media_clock.to_media` / `Session.media_time` is the
        PICTURE map, carrying the GPS lag since #301, and `media_clock.without_gps_lag()` is the
        STAMP map (the rate fit alone), which is what `Session.g_at_time` crosses since #309.
        Measured on both D24 recordings, the picture map is BACKWARDS. Residual offset of
        `gm.lat_g` against the path-derived lateral g (`rotation.measure_lag`, the product's own
        estimator, 0060 / 0062):

            joined BY LABEL (shipped)    +0.009 s / -0.047 s     r 0.961 / 0.971
            the STAMP map                +0.072 s / +0.040 s     r 0.961 / 0.972
            the PICTURE map              -0.409 s / -0.418 s     r 0.961 / 0.972

        (Re-measured when T9 added the stamp-map row; #303's original run read +0.011 / -0.047 by
        label and -0.399 / -0.404 through the picture map. Neither verdict moves: by label is
        within the ~0.07 s by which ACCL's content delay differs from the GPS stamps' either way.)

        and a bias-free ENU-vector sweep of the whole IMU acceleration against the path's peaks at
        -0.01 s / -0.06 s. The same run reproduces `RotationCheck.gps_lag_s` to four decimals off
        the GYRO (+0.4764 / +0.4589), so it is not the harness: the camera's ACCL content arrives
        carrying the same ~0.45 s the GPS timestamps carry, and the two series are therefore
        already on one axis where this reads them — a corner's grip is measured against that
        corner's own odometer window. Crossing the clock would move shipped grip numbers by up to
        38.8 grip points on a corner. NOTE THE PEAK CORRELATION IS IDENTICAL TO THREE DECIMALS
        EITHER WAY: read the LAG, never the r. See studio/docs/gmeter-validation.md ("The analysis
        join"); tests/test_driving.py::test_the_lap_g_join_does_not_cross_the_media_clock guards it.

        LONGITUDINAL prefers the GPS speed-derivative (gm.long_g_gps) when present — the IMU forward
        axis is vibration-inflated (see gmeter/driving), so the dial, the map grip colour, the
        per-corner grip AND the friction-circle envelope (_grip_envelope) all read this same
        validated longitudinal. Falls back to the IMU long_g for a GPS-only/synthetic meter. LATERAL
        is always the IMU lateral (which it gets right, r~0.9).

        SERIES 2 of the three (see the module block): 0.35 s smoothed, so this is NOT the series the
        brake/coast detectors below run on, and its peak reads ~20 % lower than theirs."""
        gm = self._gmeter()
        if not gm.has_data:
            return None, None
        td = self._lap_time_dist_elapsed(lap_id)
        if td is None:
            return None, None
        times, _dists, _elapsed = td
        long_src = gm.long_g_gps if gm.long_g_gps is not None else gm.long_g
        long_g = np.interp(times, gm.times, long_src)
        lat_g = np.interp(times, gm.times, gm.lat_g)
        return long_g, lat_g

    def thresholds(self):
        """Session-wide brake threshold (None when no g signal); cached. Derived from the CLEAN
        speed-derived longitudinal g, not the vibration-dominated IMU forward axis (see driving).

        SERIES 3 of the four (see the module block), on the 50 Hz g clock and UNSMOOTHED — and
        this is the one place the grid shows: resampling a 10 Hz speed to 50 Hz and differentiating
        THAT manufactures content the fixes cannot carry (RMS 0.353 vs 0.302 g on 0060; the
        ±MAX_LONG_G clip fires 81 times against 1 for differentiate-then-resample). It changes
        nothing today only because `theta_b` is pinned near BRAKE_G_FLOOR: 0.1632 g on 0060 and
        0.1600 on 0062, against 0.1644 / 0.1607 off the honest derivative and 0.1600 / 0.1600 off
        the 0.35 s display series. The floor is absorbing the artifact, not the arithmetic."""
        if self._thresholds_cache is not _UNSET:
            return self._thresholds_cache
        gm = self._gmeter()
        if not gm.has_data:
            self._thresholds_cache = None
            return None
        # Speed resampled onto the g grid BY LABEL — the same join `_lap_g_arrays` documents and
        # measures (the two axes are not one clock, but they carry one delay) — then the clean
        # longitudinal g = d|v|/dt, the validated brake signal.
        speed_kmh = np.interp(gm.times, self._trace_times(), self._trace_speed_kmh())
        long_clean = speed_long_g(speed_kmh, gm.times)
        self._thresholds_cache = driving.derive_thresholds(long_clean, speed_kmh)
        return self._thresholds_cache

    def brake_time_instrument(self) -> str | None:
        """What every braking-TIME figure here counts (driving.brake_time_instrument), carrying
        this session's theta_b; None without a g signal. The exported DRIVING note prints it next
        to `coast_instrument`, because the two figures are the two sides of one threshold."""
        th = self.thresholds()
        return None if th is None else driving.brake_time_instrument(th.theta_b)

    def coast_instrument(self) -> str | None:
        """The sentence that discloses what every coasting number here was measured with — the
        window, the minimum duration and the band, carrying this session's own theta_b. None
        without a g signal (there are no coasting numbers to qualify either). Printed beside the
        figures it qualifies, the way `Thresholds.describe()` is: the three settings move the
        answer by more than 6x, so a bare "2.8 s" is not a disclosed number."""
        th = self.thresholds()
        return None if th is None else driving.coast_instrument(th.theta_b)

    # ------------------------------------------------------------------ per-lap channels
    def lap_brake_events(self, lap_id: int) -> list[driving.BrakeEvent]:
        """Brake events on one lap (onset odometer/time, peak decel, duration), in track order.
        [] when no g signal or a degenerate lap.

        SERIES 3 of the three (see the module block), rebuilt here on the lap's own ~10 Hz grid and
        UNSMOOTHED — a different signal from the 0.35 s `long_g_gps` the "peak braking g" tile
        reports for the same lap, and deliberately so: a boxcar smears an onset, and 18 % / 23 % of
        the events found here have no smoothed counterpart within 5 m, including ones peaking above
        1.0 g. `e.peak_decel` is therefore read off THIS series and runs ~25 % above that tile on
        essentially every lap."""
        got = self._brake_events_cache.get(lap_id)
        if got is not None:
            return got
        th = self.thresholds()
        arr = self._lap_arrays(lap_id)
        if th is None or arr is None:
            return []
        dists, speed_kmh, elapsed = arr
        if len(dists) < 2:
            return []
        # Brake detection on the CLEAN speed-derived longitudinal (d|v|/dt), not the IMU axis.
        # Corner windows are passed as a block-only guard so the maneuver merge keeps two genuinely-
        # distinct corners separate; None (no corner model) just lets the throttle gate decide.
        long_clean = speed_long_g(speed_kmh, elapsed)
        windows = self._corner_windows(lap_id, float(dists[-1]))
        events = driving.brake_events(dists, elapsed, long_clean, th.theta_b,
                                      corner_windows=windows)
        self._brake_events_cache[lap_id] = events
        return events

    def lap_brake_time(self, lap_id: int) -> float:
        """Seconds ON THE BRAKES on one lap: inside its brake events, the time the SERIES 4
        deceleration is at or past theta_b (driving.brake_time; its block says why this is not
        the events' summed `duration`). 0.0 when no g signal or a degenerate lap, like the empty
        event list it reduces; the Stats page asks only when there IS a g signal. Cached per lap.

        Reads the events, never rebuilds them: onsets, peaks and spans stay exactly what the
        glyphs, the BRAKING table, coaching and the pedal band read."""
        got = self._brake_time_cache.get(lap_id)
        if got is not None:
            return got
        on = self.lap_brake_on(lap_id)
        if on is None or (arr := self._lap_arrays(lap_id)) is None:
            return 0.0
        secs = driving.brake_time_on(arr[2], on, self.lap_brake_events(lap_id))
        self._brake_time_cache[lap_id] = secs
        return secs

    def lap_brake_on(self, lap_id: int) -> np.ndarray | None:
        """The per-sample indicator `lap_brake_time` integrates (driving.brake_on: SERIES 4 at or
        past theta_b), aligned to the lap's own `_lap_arrays` clock. None without a g signal or on
        a degenerate lap. Cached per lap. Coaching's "~X s longer on the brakes" integrates the
        SAME indicator inside the events, clipped to a corner's window, so the two surfaces that
        say "on the brakes" read one quantity."""
        got = self._brake_on_cache.get(lap_id)
        if got is not None:
            return got
        th = self.thresholds()
        arr = self._lap_arrays(lap_id)
        if th is None or arr is None:
            return None
        dists, speed_kmh, elapsed = arr
        if len(dists) < 2:
            return None
        on = driving.brake_on(elapsed, speed_long_g(speed_kmh, elapsed), th.theta_b)
        self._brake_on_cache[lap_id] = on
        return on

    def _corner_windows(self, lap_id: int, total_lap: float):
        """The detected corners projected onto this lap's odometer as (enter, exit) spans, widened
        CORNER_LEAD_M upstream (braking starts before the geometric entry). None when there's no
        corner model — the brake merge then runs purely on the throttle/distance gates.

        The enter/exit boundaries are mapped by the shared alignment (corners.project_boundaries —
        one monotone spatial warp per lap, built from the robust nearest-point match; the same
        alignment lap_corner_stats uses)."""
        basis = self._corner_basis()
        if not basis or not basis[0] or total_lap <= 0:
            return None
        corner_list, total_ref = basis
        if total_ref <= 0:
            return None
        interior = [b for c in corner_list for b in (c.enter, c.exit)]
        proj = corners.project_boundaries(interior, total_ref, total_lap,
                                          traces=self._corner_traces(lap_id),
                                          alignment=self._corner_align(lap_id, total_lap))
        return [(max(0.0, float(proj[2 * i]) - driving.CORNER_LEAD_M), float(proj[2 * i + 1]))
                for i in range(len(corner_list))]

    def lap_coasting_spans(self, lap_id: int) -> list[driving.CoastSpan]:
        """Coasting spans on one lap, in track order. [] when no g signal or a degenerate lap.

        SERIES 4 — the only reader of it: the same ~10 Hz speed derivative the brake onsets run on,
        but boxcarred over driving.COAST_SMOOTH_S first, because a coast is sustained membership of
        a band 0.133 g wide and the bare derivative carries 0.099-0.121 g of noise into it. On the
        bare series the runs ran p50 = 1, p90 = 2 samples where MIN_COAST_S needs 4, so this
        accessor returned 5.9 % and 4.5 % of the time the car actually spends in the band. See the
        module block for why the same series stays bare for an onset, and driving.COAST_SMOOTH_S
        for the sweep that bounds the window from both sides."""
        got = self._coasting_spans_cache.get(lap_id)
        if got is not None:
            return got
        th = self.thresholds()
        arr = self._lap_arrays(lap_id)
        if th is None or arr is None:
            return []
        dists, speed_kmh, elapsed = arr
        if len(dists) < 2:
            return []
        long_clean = speed_long_g(speed_kmh, elapsed)
        spans = driving.coasting_spans(dists, elapsed, speed_kmh, long_clean, th.theta_b)
        self._coasting_spans_cache[lap_id] = spans
        return spans

    def lap_brake_throttle(self, lap_id: int):
        """D3: (dist, elapsed, intensity) for the synthetic brake/throttle band on one lap.
        `intensity` is per-sample ESTIMATED pedal intensity in [-1, 1] (negative braking, positive
        throttle), derived from the SAME clean speed-derived longitudinal g + session brake
        threshold the brake detector uses (see driving.brake_throttle_intensity). (None, None,
        None) when there's no g signal or a degenerate lap. Cached per lap.

        SERIES 3, unsmoothed on the ~10 Hz lap grid — the same signal the brake glyphs sit on, so
        the band and the glyphs agree with each other and (by ~25 % at the peak) not with the
        g-meter dial drawn beside them."""
        got = self._brake_throttle_cache.get(lap_id)
        if got is not None:
            return got
        th = self.thresholds()
        arr = self._lap_arrays(lap_id)
        if th is None or arr is None:
            return None, None, None
        dists, speed_kmh, elapsed = arr
        if len(dists) < 2:
            return None, None, None
        long_clean = speed_long_g(speed_kmh, elapsed)
        intensity = driving.brake_throttle_intensity(elapsed, long_clean, th.theta_b)
        result = (np.asarray(dists, float), np.asarray(elapsed, float), intensity)
        self._brake_throttle_cache[lap_id] = result
        return result

    def lap_corner_grip(self, lap_id: int) -> list[float]:
        """Per-corner grip utilization for one lap, one value per detected corner in track order.
        [] when no g signal, no corners, or a degenerate lap."""
        got = self._corner_grip_cache.get(lap_id)
        if got is not None:
            return got
        long_g, lat_g = self._lap_g_arrays(lap_id)
        basis = self._corner_basis()
        if long_g is None or basis is None or not basis[0]:
            return []
        corner_list, total_ref = basis
        td = self._lap_time_dist_elapsed(lap_id)
        if td is None:
            return []
        _times, dists, _elapsed = td
        total_lap = float(dists[-1])
        if total_lap <= 0:
            return []
        # Project each corner's reference-odometer window onto this lap by the shared alignment
        # (corners.project_boundaries — the SAME one lap_corner_stats uses: one monotone spatial
        # warp per lap, built from the robust nearest-point match).
        interior = [b for c in corner_list for b in (c.enter, c.exit)]
        proj = corners.project_boundaries(interior, total_ref, total_lap,
                                          traces=self._corner_traces(lap_id),
                                          alignment=self._corner_align(lap_id, total_lap))
        windows = [(float(proj[2 * i]), float(proj[2 * i + 1])) for i in range(len(corner_list))]
        grip = driving.corner_grip(dists, long_g, lat_g, windows, self._grip_envelope())
        self._corner_grip_cache[lap_id] = grip
        return grip

    def lap_grip_utilization(self, lap_id: int):
        """D5: per-sample grip utilization for one lap (hypot(lat,long) / session envelope, clipped),
        aligned 1:1 to the lap's MAP xy points (the lap_channels / _lap_columns sample grid) so the
        track map can colour the racing line by it. None when there's no g signal or a degenerate
        lap. ESTIMATED, lateral-dominant (see driving.grip_utilization). Cached per lap (dropped on
        re-segment with the other per-lap channels)."""
        got = self._grip_util_cache.get(lap_id)
        if got is not None:
            return got
        long_g, lat_g = self._lap_g_arrays(lap_id)
        if long_g is None or len(long_g) < 2:
            return None
        util = driving.grip_utilization(lat_g, long_g, self._grip_envelope())
        self._grip_util_cache[lap_id] = util
        return util

    def _grip_envelope(self) -> float:
        """The session-wide combined-g grip limit (cached; constant across re-segments). corner_grip
        normalizes to this so a slow lap reads lower, vs normalizing to each lap's own peak.

        AXIS: the friction circle is built from the SAME trusted axes the per-corner / per-sample
        grip numerator uses — the CLEAN speed-derived longitudinal g (long_g_gps when present; see
        _lap_g_arrays) and the IMU lateral. Using the raw IMU long_g here (vibration-inflated, ~2x
        RMS) would inflate the divisor and bias every grip reading systematically LOW.

        CLOCK: the three series are paired at ONE INDEX on the g grid — GPS-derived longitudinal,
        IMU lateral, trace speed — i.e. by label, exactly as `_lap_g_arrays` does and for the
        reason measured there. Crossing `Session.media_clock`'s PICTURE map (the one carrying the
        GPS lag; see `_lap_g_arrays` for which map is which) for the lateral moves this divisor
        1.424 -> 1.406 g (-1.21 %) and 1.370 -> 1.349 g (-1.49 %) on the two D24 recordings, away
        from the path reference it is checked against."""
        if self._grip_env_cache is not _UNSET:
            return self._grip_env_cache
        gm = self._gmeter()
        speed_kmh = np.interp(gm.times, self._trace_times(), self._trace_speed_kmh())
        # Clean longitudinal on the g clock: prefer the GPS speed-derivative the dial/corner grip
        # use; for a GPS-only/synthetic meter (no long_g_gps) derive it from the resampled speed,
        # falling back to the IMU long_g only when there's no speed trace to differentiate.
        if gm.long_g_gps is not None:
            long_clean = gm.long_g_gps
        elif gm.times.size >= 2:
            long_clean = speed_long_g(speed_kmh, gm.times)
        else:
            long_clean = gm.long_g
        self._grip_env_cache = driving.grip_envelope(long_clean, gm.lat_g, speed_kmh)
        return self._grip_env_cache

    # ------------------------------------------------------------------ D4 braking-point optimizer
    def _a_max(self) -> float:
        """The session's DEMONSTRATED peak braking deceleration (g) for the brake-point optimizer:
        a robust high percentile of every valid lap's per-event peak decels, floored (see
        driving.estimate_a_max). NOT the detection threshold theta_b. Cached; dropped on re-segment.
        0.0 only when there's no g signal at all (the accessor then reports N/A everywhere)."""
        if self._a_max_cache is not _UNSET:
            return self._a_max_cache
        if self.thresholds() is None:  # no g signal -> no brake-point math
            self._a_max_cache = 0.0
            return 0.0
        peaks: list[float] = []
        for lap_id in self._valid_lap_ids():
            peaks.extend(e.peak_decel for e in self.lap_brake_events(lap_id))
        self._a_max_cache = driving.estimate_a_max(peaks)
        return self._a_max_cache

    def lap_brake_points(self, lap_id: int) -> list[driving.BrakePoint]:
        """D4: per-corner braking-point comparison for one lap (one BrakePoint per detected corner,
        track order) — where the driver actually braked vs the apex-speed-matched LATEST sustainable
        brake point (see driving.BrakePoint). ESTIMATED.

        Each corner is matched to the brake event whose onset falls in [enter - lead, exit] on THIS
        lap's odometer (the brake zone starts on the straight before turn-in); the LAST such onset is
        taken (the brake into the corner, not an earlier corner's release). One onset serves at most
        one corner: inside two neighbouring windows it is the later corner's when it lies past the
        earlier one's geometric apex (`Corner.apex`, driving.corner_onsets). entry speed = the
        speed at that onset; v_apex/apex_dist come from this lap's lap_corner_stats. A corner with
        no matched brake event, or where v_apex >= v_entry (no braking needed) / no a_max, is
        OMITTED (N/A).

        [] when there's no g signal, no corners, or the lap is degenerate."""
        got = self._brake_points_cache.get(lap_id)
        if got is not None:
            return got
        a_max_g = self._a_max()
        stats = self._lap_corner_stats(lap_id)
        arr = self._lap_arrays(lap_id)
        if a_max_g <= 0.0 or not stats or arr is None:
            return []
        dists, speed_kmh, _elapsed = arr
        if len(dists) < 2:
            return []
        basis = self._corner_basis()
        if basis is None or not basis[0]:
            return []
        corner_list, total_ref = basis
        if total_ref <= 0:
            return []
        total_lap = float(dists[-1])
        a_max_ms2 = a_max_g * G
        # Opt-in hill-compensated braking (driving.HILL_COMPENSATE_BRAKING, OFF by default): the
        # per-sample altitude for this lap, else None (flat-ground physics — the byte-identical default).
        elevation = (self._lap_elevation(lap_id)
                     if driving.HILL_COMPENSATE_BRAKING and self._lap_elevation is not None
                     else None)
        events = self.lap_brake_events(lap_id)
        # Project every corner's [enter, exit] onto THIS lap's odometer via the shared alignment
        # (corners.project_boundaries — the SAME one lap_corner_stats / grip use: one monotone
        # spatial warp per lap, built from the robust nearest-point match).
        interior = [b for c in corner_list for b in (c.enter, c.exit)]
        proj = corners.project_boundaries(interior, total_ref, total_lap,
                                          traces=self._corner_traces(lap_id),
                                          alignment=self._corner_align(lap_id, total_lap))
        out: list[driving.BrakePoint] = []
        n = min(len(corner_list), len(stats))
        # Each corner's projected [enter - lead, exit] window; an onset inside two neighbouring
        # windows goes to ONE of them (driving.corner_onsets: past the earlier corner's GEOMETRIC
        # apex -> the later). The apex is the detector's curvature apex projected through the same
        # warp, never this lap's min-speed sample (`apex_dist`): braking for the next corner drags
        # that sample to the cut, and the onset would never be "past" it.
        windows = [(float(proj[2 * i]) - driving.BRAKE_MATCH_LEAD_M, float(proj[2 * i + 1]))
                   for i in range(n)]
        apexes = corners.project_boundaries([float(c.apex) for c in corner_list[:n]], total_ref,
                                            total_lap, traces=self._corner_traces(lap_id),
                                            frame=interior,
                                            alignment=self._corner_align(lap_id, total_lap))
        owned = driving.corner_onsets(windows, [float(a) for a in apexes],
                                      [float(e.onset_dist) for e in events])
        for i, c in enumerate(corner_list[:n]):
            st = stats[i]
            # Take the LAST brake onset this corner owns as the brake into it.
            matched = [events[j] for j in owned[i]]
            if not matched:
                continue  # no detected brake into this corner -> N/A
            onset = float(matched[-1].onset_dist)
            v_entry = float(np.interp(onset, dists, speed_kmh)) / 3.6  # km/h -> m/s
            v_apex = float(st.apex_speed) / 3.6
            gradient_rad = 0.0
            if elevation is not None and len(elevation) >= len(dists):
                # slope of the braking zone [onset → apex]: Δaltitude / Δodometer → incline angle.
                a_alt, apex_alt = np.interp(
                    [onset, float(st.apex_dist)], dists, elevation[:len(dists)])
                dx = float(st.apex_dist) - onset
                if dx > 0:
                    gradient_rad = float(np.arctan2(apex_alt - a_alt, dx))
            d = driving.optimal_brake_distance(v_entry, v_apex, a_max_ms2, gradient_rad)
            if d is None:  # v_apex >= v_entry (no braking needed) -> N/A for this corner
                continue
            optimal = float(st.apex_dist) - d
            out.append(driving.BrakePoint(
                cid=c.cid, actual_brake_dist=onset, optimal_brake_dist=optimal,
                metres_later=optimal - onset, a_max_g=a_max_g,
                peak_decel_g=float(matched[-1].peak_decel)))
        self._brake_points_cache[lap_id] = out
        return out

    # ------------------------------------------------------------------ map / plot glue
    def lap_brake_map_markers(self, lap_id: int) -> list[tuple[float, float, float]]:
        """(x, y, peak_decel) per brake onset on one lap, in LOCAL metres on that lap's own
        trace — for the map's brake glyphs. [] when no brake events. The onset odometer is
        mapped to the lap's (x, y) via the lap's cached columns."""
        events = self.lap_brake_events(lap_id)
        if not events:
            return []
        _t, xs, ys, _v, cum = self._lap_columns(lap_id)
        onsets = np.asarray([e.onset_dist for e in events])
        mx = np.interp(onsets, cum, xs)
        my = np.interp(onsets, cum, ys)
        return [(float(mx[i]), float(my[i]), e.peak_decel) for i, e in enumerate(events)]

    def _baseline_x(self, lap_id: int, dists, total_lap: float, best_total: float) -> np.ndarray:
        """Lap odometer positions `dists` as distance-mode chart x: the Δ baseline's odometer at the
        same place on track (TRUTH-10), or, without that seam, the lap's normalized fraction scaled
        to `best_total` — the same x `Session.delta` draws the speed and Δ curves at."""
        d = np.asarray(dists, float)
        on_base = (self._lap_distance_on_baseline(lap_id, d)
                   if self._lap_distance_on_baseline is not None else None)
        return d / total_lap * best_total if on_base is None else np.asarray(on_base, float)

    def lap_brake_plot_positions(self, lap_id: int, mode: str) -> list[tuple[float, float]]:
        """(plot-x, peak_decel) per brake onset on one lap, on the speed chart's SHARED axis
        for `mode` ('distance' or 'time'). [] when no brake events / no best lap (distance mode).
          * 'distance': x = the Δ baseline's odometer at onset_dist (`_baseline_x`)
          * 'time':     x = onset_time (elapsed into the lap)"""
        events = self.lap_brake_events(lap_id)
        if not events:
            return []
        if mode == "time":
            return [(e.onset_time, e.peak_decel) for e in events]
        # 'distance' — normalize by this lap's total, scale to the active baseline's distance
        # (the reference total when one is loaded) so the glyphs sit on the curves/cursor.
        best = self._best_lap_id()
        td = self._lap_time_dist(lap_id)
        if best is None or td is None:
            return []
        _times, dists = td
        total_lap = float(dists[-1])
        best_total = self._active_baseline_total_distance()
        if total_lap <= 0 or not best_total:
            return []
        xs = self._baseline_x(lap_id, [e.onset_dist for e in events], total_lap, best_total)
        return [(float(x), e.peak_decel) for x, e in zip(xs, events, strict=True)]

    def lap_brake_throttle_plot(self, lap_id: int, mode: str):
        """D3: (plot_x, intensity) for the synthetic brake/throttle band on one lap, on the speed
        chart's SHARED axis for `mode`. Same x projection as the brake glyphs / coast bands so the
        band lines up under the speed curve. (None, None) when no g signal / no best lap (distance
        mode).
          * 'distance': x = the Δ baseline's odometer at dist (`_baseline_x`)
          * 'time':     x = elapsed (into the lap)"""
        dists, elapsed, intensity = self.lap_brake_throttle(lap_id)
        if intensity is None or dists is None:  # None together (lap_brake_throttle)
            return None, None
        if mode == "time":
            return elapsed, intensity
        total_lap = float(dists[-1])
        best_total = self._active_baseline_total_distance()
        if total_lap <= 0 or not best_total:
            return None, None
        return self._baseline_x(lap_id, dists, total_lap, best_total), intensity

    def lap_coasting_plot_spans(self, lap_id: int, mode: str) -> list[tuple[float, float]]:
        """(plot-x0, plot-x1) per coasting span on one lap, on the speed chart's SHARED axis
        for `mode`. Same projection as lap_brake_plot_positions. [] when no spans / no best
        lap (distance mode)."""
        spans = self.lap_coasting_spans(lap_id)
        if not spans:
            return []
        if mode == "time":
            # Elapsed at each span edge: interp the span's odometer edges into the lap's elapsed.
            td = self._lap_time_dist_elapsed(lap_id)
            if td is None:
                return []
            _times, dists, elapsed = td
            return [(float(np.interp(sp.start_dist, dists, elapsed)),
                     float(np.interp(sp.end_dist, dists, elapsed))) for sp in spans]
        best = self._best_lap_id()
        td = self._lap_time_dist(lap_id)
        if best is None or td is None:
            return []
        _times, dists = td
        total_lap = float(dists[-1])
        # active baseline total (reference when loaded) — the shared axis delta() uses.
        best_total = self._active_baseline_total_distance()
        if total_lap <= 0 or not best_total:
            return []
        xs = self._baseline_x(lap_id, [v for sp in spans for v in (sp.start_dist, sp.end_dist)],
                              total_lap, best_total)
        return [(float(xs[2 * k]), float(xs[2 * k + 1])) for k in range(len(spans))]
