"""Driving channels (F5): brake events, coasting spans, per-corner grip utilization.

PACER-FREE (numpy only). Labels three things on a lap:

  * BRAKE EVENTS — contiguous deceleration below -theta_b, held open with Schmitt hysteresis
    (release above -theta_b*RELEASE_RATIO) so threshold ripple doesn't shatter one zone. Their
    time ON THE BRAKES is `brake_time`, never their summed length (see the block above it).
  * COASTING SPANS — off-power transitions: the car is DECELERATING from drag/engine braking
    (decel above COAST_DRAG_MIN) but NOT braking (below theta_b), while moving. This is the
    throttle-off-to-brake gap, which decelerates — unlike the old "speed stays flat" test that
    rejected real coasts. Measured on a COAST_SMOOTH_S window, which is NOT the brake detector's
    window: a brake onset is a step and must not be smeared, a coast is sustained membership of a
    band narrower than the raw signal's own noise. Same g, two instruments — see COAST_SMOOTH_S.
  * PER-CORNER GRIP UTILIZATION — median(|g|) inside each corner window over the SESSION grip
    envelope (grip_envelope, the p98 of |g| across the whole recording — not the lap's own peak,
    so a slow lap reads genuinely lower and the values compare across laps).

Brake and coast run on the LONGITUDINAL g derived from the GPS SPEED TRACE (d|v|/dt), not the
IMU longitudinal channel: on real recordings the IMU forward axis is vibration-dominated
(~2x RMS, r~0.4 vs the GPS-derived ground truth — see studio/docs/gmeter-validation.md), so it
mis-scales the threshold and misses ~a third of braking. The speed trace is the clean, validated
brake signal. Grip still uses the IMU lateral g (which correlates strongly).

theta_b is physical: floored to a real brake application and only gently adapted up to the
session's own braking distribution, so the same brake reads consistently across laps/drivers.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from ._signal import G, boxcar

# --- model constants -------------------------------------------------------------------
SMOOTH_S = 0.10           # s; boxcar on the longitudinal g before the BRAKE threshold (and the D3
#                           pedal band that must track it). A NO-OP on every recording here, and
#                           that is the right answer rather than an accident to repair: `_win`
#                           rounds it to round(0.10/dt) = 1 sample on the 10 Hz GPS9 lap grid and
#                           `boxcar` returns w<2 untouched, so the brake detector sees the bare
#                           derivative — which #271 measured to be correct, because an onset is a
#                           STEP and a centred boxcar smears exactly that (at 0.35 s, 18 % and
#                           23 % of the detected events lose any counterpart within 5 m, and those
#                           peak at 2.4-3.6x theta_b — real applications, not ripple). Left at
#                           0.10 rather than 0.0 so a >15 Hz stream still gets a token window.
BRAKE_G_FLOOR = 0.16      # g; a genuine brake application (above lift/engine-braking ~0.05-0.12 g)
BRAKE_G_CEIL = 0.30       # g; clamp the session-adaptive raise to a sane karting range
BRAKE_ADAPT_PCT = 25.0    # adapt theta_b up to this low percentile of the session's braking decel
BRAKE_SAMPLE_FLOOR = 0.05 # decel above this counts toward the braking-decel distribution
RELEASE_RATIO = 0.35      # Schmitt release at theta_b*this; low so one zone with a mid-dip or a
#                           trailing light decel stays a single event (less fragmentation)
MIN_BRAKE_S = 0.25        # drop brake runs shorter than the shortest real brake application
# THE ONSET'S QUANTIZATION, stated in copy and derived here once. An onset lands ON a fix
# (`_brake_fragments` walks back sample by sample), so it moves in steps of one fix period of
# travel: a ~15 m/s kart x the 0.1 s GPS9 period. Measured 2026-09-29 at every onset on the working
# set (no check re-measures it), the step from the fix before is a median 1.49 m (Sandown 3h 2026,
# 472 onsets) and 1.69 m (MK_18_09_26, 200). The BRAKING and peak-braking tooltips and
# `stats.BrakeConsistency` read it from here (TEETH-7: typed three times, a changed copy survived
# every test): a cross-lap onset σ at or below it is measurement, not driving.
ONSET_QUANT_M = 1.5       # m
COAST_DRAG_MIN = 0.03     # g; below this |decel| is steady-state cruise, not coasting
# THE COAST BAND IS NARROWER THAN THE NOISE ON THE SIGNAL IT WAS TESTED AGAINST, WHICH IS WHY THIS
# WINDOW IS FIVE TIMES THE BRAKE DETECTOR'S. `coasting_spans` asks for SUSTAINED membership of
# (COAST_DRAG_MIN, theta_b) — a corridor 0.133 g wide on the D24 0060 recording, 0.130 g on 0062,
# so 0.067 / 0.065 g of half-width. Measure what the estimator itself carries into that corridor:
# the GPS Doppler speed's high-frequency noise is sigma_v = 0.139 and 0.168 m/s (a local-quadratic
# residual over the valid laps), and `speed_long_g`'s central difference at 10 Hz turns that into
# sigma_g = 0.099 and 0.121 g — **1.49x and 1.86x the band's HALF-width**. A sample sitting dead
# centre in the band is thrown out of it by noise alone with probability 0.50 and 0.59, so the
# expected band run is 2.0 and 1.7 samples. The measured runs are p50 = 1, p90 = 2. The run
# requirement was never the defect; it was being asked to hold on a signal that cannot hold it.
#
# 0.50 s IS BOUNDED FROM BOTH SIDES BY MEASUREMENT, not picked for the size of the answer:
#   * FROM BELOW, by that noise. Propagating the same sigma_v through the same chain: a 0.20 s
#     window still leaves sigma_g at 1.06x / 1.31x the half-width (P(exit) 34 % / 45 %), and 0.30 s
#     at 0.71x / 0.87x (16 % / 25 %). Only at 0.50 s (0.47x / 0.53x, P(exit) 3.3 % / 5.7 %) does a
#     genuine half-second coast survive on BOTH recordings. Turning the declared-but-inert SMOOTH_S
#     on would not have fixed this: at its own value the coast only goes 16.9 -> 35.4 s / 22.3 ->
#     59.6 s, still ~12 % of the time spent in the band.
#   * FROM ABOVE, by what a wider window invents. A boxcar this wide smears a throttle->brake ramp
#     ACROSS the band, and a ramp is not a coast. At 1.00 s, 55 % / 57 % of the band runs are
#     strictly monotone and they sweep a median 0.63 / 0.66 of the band width end to end — they are
#     transits wearing a coast's clothes. At 0.50 s that is 28 % / 32 % monotone and 0.30 / 0.39 of
#     the width, i.e. spans that DWELL. 0.70 s and 1.00 s are already past the turn.
# AND THE BIGGER NUMBER IS A RE-SELECTION OF BAND TIME, NOT MANUFACTURED BAND TIME. A boxcar does
# smear a span's edges outward, so the obvious worry is that 16.9 -> 106.9 s is mostly smear. It
# is bounded by the per-sample membership, which barely moves: total time in the band goes 287.5 ->
# 309.5 s on 0060 (+7.7 %) and 495.1 -> 483.5 s on 0062 (-2.4 %, it FALLS). The window rearranges
# 1-2 sample fragments into runs; it does not invent the band.
# The two recordings, which disagreed by 26 % on coast-per-lap under the raw series (0.44 vs
# 0.34 s), agree to 0.9 % under this one (2.81 vs 2.79 s) — the same driver on the same track.
COAST_SMOOTH_S = 0.50     # s; boxcar on the longitudinal g before the COAST BAND test
MIN_COAST_S = 0.25        # s; drop coast blips between brake-release and throttle-pickup. UNCHANGED
#                           by the window fix, deliberately: the sweep above exonerates it. Relaxing
#                           it on the raw series instead (0.10 s) yields 8.7 and 7.3 spans per lap
#                           of which 68 % and 65 % are monotone band transits — noise and ramps, not
#                           coasts. It is also about the shortest lift a driver could act on, and
#                           with the window in place only 9 % / 12 % of the spans it admits are
#                           transits.
MOVING_KMH = 14.4         # 4.0 m/s; below this a sample is "stopped"
# D3: the synthetic brake/throttle band. A SECONDARY VISUALISATION of the SAME speed-derived
# longitudinal g the brake detector runs on (NOT a new detector). Throttle is normalised to a fixed
# accel envelope (karts rarely sustain > ~0.5 g of forward accel). ESTIMATED, never measured.
#
# THE BRAKE HALF IS THE DETECTOR'S OWN BRAKING (D1), and it used to be a second, cruder detector:
# every bare 10 Hz sample past BRAKE_INTENSITY_FLOOR = 0.18 g, no hysteresis, no duration. The
# derivative carries ~0.1 g of noise, so a braking zone broke wherever one sample dipped. Measured
# on the four recordings here (Sandown 3h 0064, SD 0068, SD 0065, MK 0067; 154 valid laps) against
# braking zones defined WITHOUT the band — runs where the 0.5 s-smoothed speed decelerates past
# 0.16 g for 0.3 s and 2 km/h, which leaves that noise at ~0.03 g:
#   * 36.5-50.0 % of zones painted as 2+ pieces, and 20.9-37.7 painted brake runs a lap for 7-12
#     zones. Of the zone samples left unpainted, 69-72 % were a one-sample dip under theta_b, 16-23 %
#     sat between theta_b (0.16) and the 0.18 floor — braking to the detector, 0 to the band — and
#     6-12 % read positive.
#   * NOW: each detector fragment that lasts MIN_BRAKE_S, painted -1 from its first sample past
#     -theta_b to its last. Fragmented zones 5.8-12.9 %; recall 83.6-86.2 -> 91.9-94.6 %; precision
#     74.4-84.0 -> 82.4-88.9 %; brake painted while ACCELERATING 0.23-0.46 -> 0.00-0.02 s a lap.
#     All three improve at every one of 9 reference settings (0.3/0.5/0.7 s x 0.12/0.16/0.20 g) on
#     every recording. The detector itself is untouched: its events are byte-identical, so the
#     glyphs, coaching, the brake-habit table and a_max do not move.
#   * REFUSED, measured: holding -1 over each detected EVENT (#347's suggestion) bridges the
#     maneuver merge's coasts and paints brake 1.3-4.3 s a lap while accelerating (precision
#     45.7-62.1 %); painting the whole fragment, tails included, costs 0.9-3.7 points of precision —
#     its lead-in and release decelerate at 0.056-0.16 g, which is COAST_DRAG_MIN..theta_b, the
#     coast channel's own band.
#   * 5.0-7.4 % of detected events held no fragment that lasts MIN_BRAKE_S (short blips the merge
#     strung together into a span of MIN_BRAKE_S or more). The band painted none of them: 70 of the
#     73 lie in no reference zone. D2 then dropped them from the detector too — see
#     `merge_brake_maneuvers` — so every glyph now sits on a stretch the band paints.
# BINARY ON PURPOSE. Normalised at theta_b, any genuine brake saturates, as designed ("g ==
# -theta_b reads full brake"). A graded level off this series would be half noise: inside the
# reference zones the per-sample noise is sd 0.11-0.14 g against a signal spread of sd 0.12-0.15 g.
THROTTLE_ENV_G = 0.50     # g; positive long-g at/above this reads ~full throttle (clip)
# (longitudinal-g clip MAX_LONG_G and the speed_long_g helper live in studio._signal)
# Maneuver merge: the release hysteresis splits one braking-into-a-corner (threshold brake -> ease/
# trail -> re-brake) into several events. These fuse the fragments back into ONE brake point.
# Discriminator priority is DATA-DRIVEN (measured on real GPS-derived g, _diag_merge.py): adjacent
# same-corner fragments sit within ~17 m of coast (p90) while distinct corners cluster >30 m apart,
# so DISTANCE + the corner-window guard separate them cleanly; the throttle sign does NOT (same-corner
# g blips to +0.06..+0.4 between trail sub-phases on the noisy signal), so it is only a coarse safety.
MERGE_TROUGH_GAP_M = 25.0 # m; PRIMARY cut: fuse fragments within this much coast distance of each
#                           other (same-corner p90<=17 m; distinct corners >30 m). The corner guard
#                           handles the close distinct-corner cases distance alone would over-merge.
MERGE_ACCEL_G = 0.50      # g; SAFETY only: a clear, hard re-throttle (smoothed signed g above this)
#                           between two brakes keeps them separate even inside one corner window — the
#                           fallback for a corner model that wrongly merges two real corners. Set HIGH
#                           on purpose: a low value wrongly blocks valid same-corner merges.
MERGE_GATE_S = 0.30       # s; boxcar for the merge gate's signed g (wider than the detector's SMOOTH_S)
# The merge DOES join applications with the kart back on power between them (3.0-12.5 % of events on
# the working set, most at what was Sandown's two-part C1, a sweeper tightening into a hairpin).
# Splitting them there was measured and refused: `lap_brake_points` then hands close corners the
# next corner's brake, and every matching repair tried drops corners' own brake points
# (refused-2026-09.md §20). Since the corner detector's valley split (v0.52.0) that sweeper and
# hairpin are C1 and C2, each with its own window, and on SD_19_09 the hairpin's brake-onset spread
# went from 42.2 m (as part of the old C1) to 4.1 m, the sweeper's to 6.0 m once one onset serves
# one corner (corner_onsets; the note under §20).
CORNER_LEAD_M = 40.0      # m; widen corner windows upstream (braking starts before the geometry)
GRIP_ENV_PCT = 98.0       # percentile of combined |g| over the session = the grip "limit" (robust max)
GRIP_ENV_FLOOR = 0.3      # g; a session that never loaded the tyres can't make a tiny divisor
# D4: braking-point optimizer. a_max (the deceleration the optimal-brake-distance physics divides by)
# is the session's DEMONSTRATED peak braking, NOT the detection threshold theta_b: a robust high
# percentile of the per-event peak decels (g), floored so a timid session can't yield an absurdly
# tiny a_max (-> absurdly long optimal braking distance). Converted g->m/s^2 via G at use.
AMAX_PCT = 90.0           # percentile of the per-event peak decels = the session's demonstrated brake
AMAX_FLOOR_G = 0.30       # g; a_max floor — a session that never braked hard still gets a sane decel
BRAKE_MATCH_LEAD_M = 30.0 # m; a corner's matched brake event onsets within [enter-this, exit] — the
#                           brake zone starts on the straight before turn-in (mirrors coaching's window)


@dataclass(frozen=True)
class Thresholds:
    """Brake threshold derived from one session's own (speed-derived) braking-decel distribution
    (g, positive magnitudes)."""

    theta_b: float       # brake decel threshold: a brake event is long_g < -theta_b
    n_moving: int        # moving samples the distribution was measured over
    # The measured braking-decel percentiles that motivate the value (for the load-time log line).
    brake_p75: float
    brake_p90: float
    brake_max: float

    def describe(self) -> str:
        # Two sentences because the module ships two instruments off one series: the brake
        # threshold this dataclass carries, and the coast band that threshold caps — whose window
        # and minimum duration are not this dataclass's, yet move the coast number by over 6x.
        return (f"driving channels: brake threshold theta_b={self.theta_b:.3f} g "
                f"(speed-derived longitudinal); over {self.n_moving} moving samples the braking "
                f"decel ran p75={self.brake_p75:.3f}, p90={self.brake_p90:.3f}, "
                f"max={self.brake_max:.3f} g. {coast_instrument(self.theta_b)}")


@dataclass(frozen=True)
class BrakeEvent:
    """One detected braking zone within a lap, in that lap's own odometer/elapsed space."""

    onset_dist: float    # lap odometer (m) where the brake application begins
    onset_time: float    # elapsed (s, from the lap start) at the onset
    peak_decel: float    # peak braking decel over the event (g, positive magnitude)
    duration: float      # how long the event lasts (s)


@dataclass(frozen=True)
class CoastSpan:
    """One coasting span within a lap (off power, decelerating but not braking), in that lap's
    own odometer space."""

    start_dist: float    # lap odometer (m) where the coast begins
    end_dist: float      # lap odometer (m) where it ends
    duration: float      # how long it lasts (s)


@dataclass(frozen=True)
class BrakePoint:
    """D4: one corner's braking-point comparison — where the driver actually braked vs the
    apex-speed-matched latest sustainable brake point. ESTIMATED (the optimum assumes constant-decel
    braking at the session's demonstrated peak). All distances are this lap's odometer (m)."""

    cid: int                    # the Corner.cid this row belongs to
    actual_brake_dist: float    # this lap's odometer (m) at the matched brake event's onset
    optimal_brake_dist: float   # apex_dist - braking distance d (the latest sustainable brake point)
    metres_later: float         # optimal - actual; positive => you can brake LATER
    a_max_g: float              # the session's demonstrated peak braking used (g, positive)
    # The matched event's own peak deceleration (g, positive) — the braking-commitment
    # numerator (peak / a_max). Defaulted so pre-existing constructions stay valid.
    peak_decel_g: float = 0.0


def estimate_a_max(peak_decels, *, floor_g: float = AMAX_FLOOR_G) -> float:
    """The session's DEMONSTRATED peak braking deceleration (g, positive) for the brake-point
    optimizer: a robust high percentile (AMAX_PCT) of the per-event peak decels, floored to
    `floor_g`. NOT the detection threshold theta_b — that is a floor for what counts as braking,
    whereas a_max is what the kart can actually do, so the optimal-brake-distance physics matches
    the driver's own demonstrated capability. An empty list -> the floor (a timid/no-brake session
    can't manufacture an absurdly small a_max and thus an absurdly long braking distance)."""
    peaks = np.asarray(list(peak_decels), float)
    peaks = peaks[np.isfinite(peaks) & (peaks > 0.0)]
    if peaks.size == 0:
        return float(floor_g)
    return max(float(np.percentile(peaks, AMAX_PCT)), float(floor_g))


# Hill-compensated braking (elevation Phase 2) — OFF by default. When on, optimal_brake_distance
# adds the along-track gravity component to the demonstrated decel (a_eff = a_max + G·sinθ): braking
# UPHILL is aided by gravity (shorter distance → brake later), DOWNHILL is opposed (brake earlier).
# OPT-IN + still labelled ESTIMATED: the slope comes from GPS altitude (the noisiest GPS axis) and
# has NOT been validated against a known-correct undulating recording (the D24 gate is near-flat), so
# it stays off until such a recording confirms it improves the hint rather than adding noise. The
# DEFAULT path (flag off, gradient_rad=0) is byte-identical to the original flat-ground physics.
HILL_COMPENSATE_BRAKING = False


def corner_onsets(windows, apexes, onsets) -> list[list[int]]:
    """For each corner, the indices of the brake onsets (lap odometer m) it may take as its brake
    point: those inside its `windows[i]` = (lo, hi) — ONE onset belongs to at most one corner.
    Where two neighbouring windows overlap (the later one's lead reaches back over the earlier
    corner — always so where two corners abut, as Sandown's sweeper and hairpin do since the valley
    split), an onset inside both belongs to the LATER corner when it lies past the earlier corner's
    apex (`apexes[i]`, lap odometer m) — braking after an apex is braking for what comes next — and
    to the earlier one otherwise. Before this rule the sweeper took the hairpin's brake at ~211 m
    on 3 laps of SD_19_09 0068 and its onset spread read σ 26.0 m over a 113.6 m span.

    `apexes` MUST be each corner's GEOMETRIC apex (`corners.Corner.apex`, the curvature centroid,
    projected onto the lap), never the lap's minimum-speed sample (`CornerStat.apex_dist`): a brake
    for the hairpin begun inside the sweeper drags the sweeper's slowest sample to the cut, so the
    onset is never "past" it and the hairpin loses its own brake point (a flat sweeper into a
    hairpin braked at 180-205 m: all three went to the sweeper). Braking cannot move the geometry.
    The rule at the two extremes: a corner whose geometric apex is EARLY (it turns hard, then runs
    out long towards the next) hands every overlapping onset after that apex to the next corner; one
    whose apex is LATE (it tightens to its exit) keeps an onset that precedes its apex even when the
    next corner begins right after — a brake before a corner's tightest point is braking for it."""
    n = len(windows)
    out: list[list[int]] = []
    for i, (lo, hi) in enumerate(windows):
        mine = []
        for j, x in enumerate(onsets):
            if not lo <= x <= hi:
                continue
            if i + 1 < n and windows[i + 1][0] <= x <= windows[i + 1][1] and x > apexes[i]:
                continue  # past this apex and in the next corner's window: the next corner's
            if i > 0 and windows[i - 1][0] <= x <= windows[i - 1][1] and x <= apexes[i - 1]:
                continue  # not yet past the previous apex: still the previous corner's brake
            mine.append(j)
        out.append(mine)
    return out


def optimal_brake_distance(v_entry: float, v_apex: float, a_max: float,
                           gradient_rad: float = 0.0) -> float | None:
    """The constant-decel braking distance d (m) needed to slow from `v_entry` to `v_apex`:
    d = (v_entry^2 - v_apex^2) / (2 * a_eff), where `a_eff = a_max + G·sin(gradient_rad)` folds in the
    along-track gravity component (uphill `gradient_rad`>0 aids braking → shorter d; downhill opposes
    → longer d). ALL SI: speeds m/s, a_max m/s^2, gradient_rad the incline angle (rad, +uphill).
    `gradient_rad=0.0` (the default + the flat-ground path) is byte-identical to the original physics.

    Defensive: None (no answer) when v_apex >= v_entry (no braking needed) or the effective decel
    `a_eff` <= 0 (undefined physics). Otherwise a positive d."""
    if v_apex >= v_entry:
        return None
    a_eff = float(a_max) + G * float(np.sin(gradient_rad))
    if not (a_eff > 0.0):
        return None
    return (float(v_entry) ** 2 - float(v_apex) ** 2) / (2.0 * a_eff)


def _win(t: np.ndarray, seconds: float) -> int:
    """Number of samples spanning `seconds` given the (roughly uniform) time step."""
    if len(t) < 3:
        return 1
    dt = float(np.median(np.diff(t)))
    return max(int(round(seconds / max(dt, 1e-9))), 1)


def _smooth_window(t: np.ndarray) -> int:
    """Samples spanning SMOOTH_S (the BRAKE detector's pre-threshold boxcar)."""
    return _win(t, SMOOTH_S)


def _coast_window(t: np.ndarray) -> int:
    """Samples spanning COAST_SMOOTH_S (the COAST band's pre-threshold boxcar). A separate window
    from `_smooth_window` because the two tests have opposite shapes — see COAST_SMOOTH_S."""
    return _win(t, COAST_SMOOTH_S)


def derive_thresholds(long_g, speed_kmh) -> Thresholds:
    """Brake threshold over the session's MOVING samples. `long_g` is the CLEAN (speed-derived)
    longitudinal g (see speed_long_g); `speed_kmh` aligned. theta_b is floored to a physical brake
    application and only gently raised toward the session's own braking distribution, then clamped
    — so a no-braking session yields no false events and a hard session doesn't run away."""
    long_g = np.asarray(long_g, float)
    speed_kmh = np.asarray(speed_kmh, float)
    n = min(len(long_g), len(speed_kmh))
    long_g, speed_kmh = long_g[:n], speed_kmh[:n]
    moving = speed_kmh > MOVING_KMH
    if not np.any(moving):
        moving = np.ones(n, dtype=bool)  # degenerate: use all samples rather than divide by 0
    decel = np.maximum(-long_g[moving], 0.0)  # braking decel magnitude (0 when not braking)
    braking = decel[decel > BRAKE_SAMPLE_FLOOR]
    if braking.size:
        adapt = float(np.percentile(braking, BRAKE_ADAPT_PCT))
        theta_b = float(np.clip(adapt, BRAKE_G_FLOOR, BRAKE_G_CEIL))
    else:
        theta_b = BRAKE_G_FLOOR  # ~no braking in the session: floor it (no false events)
    return Thresholds(
        theta_b=theta_b, n_moving=int(np.sum(moving)),
        brake_p75=float(np.percentile(braking, 75.0)) if braking.size else 0.0,
        brake_p90=float(np.percentile(braking, 90.0)) if braking.size else 0.0,
        brake_max=float(decel.max()) if decel.size else 0.0,
    )


def brake_events(dist, elapsed, long_g, theta_b: float, *,
                 corner_windows=None) -> list[BrakeEvent]:
    """Detect braking zones on one lap (aligned dist/elapsed/long_g, same lap; gmeter sign:
    long_g<0 braking). Held open with Schmitt hysteresis (see RELEASE_RATIO). `long_g` is the
    clean speed-derived longitudinal. Adjacent fragments of ONE braking maneuver (the release
    hysteresis splits a threshold-brake -> trail -> re-brake) are then fused by
    merge_brake_maneuvers, unless the driver got back on the throttle between them (a chicane) —
    so a corner gets one brake point. `corner_windows` (optional lap-odometer (enter,exit) spans)
    is a block-only fail-safe that keeps two genuinely-distinct corners separate. Events in
    track order."""
    dist = np.asarray(dist, float)
    elapsed = np.asarray(elapsed, float)
    g = np.asarray(long_g, float)
    n = min(len(dist), len(elapsed), len(g))
    dist, elapsed, g = dist[:n], elapsed[:n], g[:n]
    if n < 2:
        return []
    g = boxcar(g, _smooth_window(elapsed))
    # Collect raw fragments (no MIN_BRAKE_S yet — a short pre-onset spike must be free to fold into
    # its parent maneuver before the duration test). Each: (i0, i1, onset_dist, onset_time, peak, end_dist).
    raw = [(j0, j1, float(dist[j0]), float(elapsed[j0]), float(-g[j0:j1 + 1].min()), float(dist[j1]))
           for j0, j1 in _brake_fragments(g, theta_b)]
    if not raw:
        return []
    g_gate = boxcar(g, _win(elapsed, MERGE_GATE_S))
    return merge_brake_maneuvers(raw, elapsed, g_gate, corner_windows)


def _brake_fragments(g: np.ndarray, theta_b: float) -> list[tuple[int, int]]:
    """The brake detector's Schmitt fragments on an already-smoothed long-g, as inclusive
    (i0, i1) index pairs in track order: ENTER below -theta_b, extended backwards and forwards for
    as long as the decel stays past -theta_b*RELEASE_RATIO. Every sample of a fragment is
    therefore decelerating (g < -theta_b*RELEASE_RATIO < 0).

    ONE loop, two readers: `brake_events` fuses these into maneuvers (the glyphs, coaching, the
    brake-habit table, a_max); `brake_throttle_intensity` paints the sustained ones as the band's
    brake half. Before D1 the band thresholded each sample itself and they disagreed."""
    n = len(g)
    hi = float(theta_b)                  # ENTER braking below -hi
    lo = float(theta_b) * RELEASE_RATIO  # RELEASE only once decel recovers above -lo
    out: list[tuple[int, int]] = []
    i = 0
    while i < n:
        if g[i] < -hi:
            j0 = i
            while i > 0 and g[i - 1] < -lo:  # extend backwards into the lo band (onset)
                j0 -= 1
                i -= 1
            j1 = j0
            while j1 + 1 < n and g[j1 + 1] < -lo:  # extend forwards until decel releases
                j1 += 1
            out.append((j0, j1))
            i = j1 + 1
        else:
            i += 1
    return out


def merge_brake_maneuvers(raw, elapsed, g_gate, corner_windows=None) -> list[BrakeEvent]:
    """Fuse adjacent brake fragments that belong to ONE braking maneuver. `raw` is the per-fragment
    (i0, i1, onset_dist, onset_time, peak, end_dist) list in track order; `g_gate` the merge-gate
    smoothed signed g. Two fragments stay SEPARATE iff: more than MERGE_TROUGH_GAP_M of coast
    separates them (the primary distance cut), OR (block-only guard) they sit in two different corner
    windows, OR (coarse safety) a clear hard re-throttle (smoothed g above +MERGE_ACCEL_G) sits
    between them.

    Onset anchoring (M11 fix): a merged group's onset is the EARLIEST onset of a *SUSTAINED*
    sub-fragment — one whose OWN onset->release span is >= MIN_BRAKE_S. A shorter lead-in blip (e.g.
    a single-sample S/F-seam graze where the smoothed long-g just kisses -theta_b) still folds into
    the maneuver (peak/release/duration), but it does NOT get to set the brake point: that would
    yank the onset back onto the noise. peak = max, duration = the true onset->release span.

    A GROUP WITH NO SUSTAINED SUB-FRAGMENT IS DROPPED (D2). MIN_BRAKE_S used to gate only the
    MERGED span, blip to blip with the coasts between included, so a string of 1-3-sample blips
    spread over 0.25 s or more survived as an event whose onset was its first blip. On the four
    recordings measured (Sandown 3h 0064, SD 0068, SD 0065, MK 0067; 154 valid laps) that was 73
    events, 5.0-7.4 % per recording, and 70 of them overlap no braking zone defined without the
    detector (0.5 s-smoothed speed decelerating past 0.16 g for 0.3 s and 2 km/h; the D3 band
    painted none of them either). They were 61 of the 1,121 per-corner brake points
    (`DrivingChannels.lap_brake_points`), and not in the way first reported:
      * 54 sat on a corner that lap did not brake for at all — no sustained event anywhere in the
        corner's window, and the blip string near where the driver brakes for it on other laps.
        Those now read N/A, as the laps that never touched the brakes there already did. None of
        the 54 overlapped a reference zone, so no braked corner loses its brake point.
      * 7 came after a sustained event in the same window, and the brake point takes the LAST
        onset there. Five now move back 22.7-40.5 m to the corner's own brake. Two move 12.1 and
        37.4 m onto an event the PREVIOUS corner also takes as its brake point: where two
        corners' windows overlap, the last-onset rule lets both claim one event. That is the
        matching rule's own limit, not this one's — it already held on 4 of the 1,121 points,
        and holds on 6 of the 1,067 now.
    Measured against the reference zones, brake-point precision (the event overlaps a zone) goes
    80.9 -> 85.6 % and corners with a zone starting in their window that get a brake point on it
    898 -> 904 of 963, with none lost. The cost is 3 of the 73 dropped events that DID touch a
    zone, all on MK: real but brief brakes that the detector cannot tell from a lift at 10 Hz.
    One was a brake point, and it moves 12.1 m to the sustained brake before it; the other two
    were glyphs only. A sustained sub-fragment already spans MIN_BRAKE_S, so the old span test is
    implied by this one."""
    def corner_of(d):
        if corner_windows is None:
            return None
        for k, (a, b) in enumerate(corner_windows):
            if a <= d <= b:
                return k
        return None  # out of all windows -> the guard stays inert for this event

    def sustained(ev) -> bool:
        # A fragment whose OWN onset->release span clears the shortest-real-brake floor.
        return float(elapsed[ev[1]] - elapsed[ev[0]]) >= MIN_BRAKE_S

    # Each group carries a trailing flag: has it yet locked its onset from a sustained sub-fragment?
    groups = [list(raw[0]) + [sustained(raw[0])]]
    for ev in raw[1:]:
        a = groups[-1]
        if ev[0] > a[1]:  # samples between a's release and ev's onset
            between = g_gate[a[1]:ev[0] + 1]
            got_throttle = between.size > 0 and float(between.max()) > MERGE_ACCEL_G
        else:
            got_throttle = False  # overlapping/abutting fragments -> certainly one maneuver
        trough_gap = ev[2] - a[5]  # onset_dist_b - end_dist_a (coast distance between)
        ca, cb = corner_of(a[2]), corner_of(ev[2])
        block = ca is not None and cb is not None and ca != cb
        if (not got_throttle) and (trough_gap <= MERGE_TROUGH_GAP_M) and (not block):
            a[1] = ev[1]                 # extend the group's release index
            a[4] = max(a[4], ev[4])      # peak = deepest sub-phase
            a[5] = ev[5]                 # extend the group's end distance
            # If the group's current onset came from a sub-floor lead-in blip and THIS sub-fragment
            # is sustained, adopt its onset (index + dist/time) — the first REAL brake application,
            # not the noise, becomes the brake point (and anchors the reported duration).
            if not a[6] and sustained(ev):
                a[0], a[2], a[3] = ev[0], ev[2], ev[3]
                a[6] = True
        else:
            groups.append(list(ev) + [sustained(ev)])
    out: list[BrakeEvent] = []
    for grp in groups:
        if grp[6]:  # a sustained sub-fragment set the onset (see the docstring: D2)
            span = float(elapsed[grp[1]] - elapsed[grp[0]])
            out.append(BrakeEvent(onset_dist=grp[2], onset_time=grp[3],
                                  peak_decel=grp[4], duration=span))
    return out


# BRAKING TIME IS NOT AN EVENT'S LENGTH, and until 2026-09 the Stats page summed the length.
# An event ENTERS past theta_b but only RELEASES under theta_b*RELEASE_RATIO, and the merge above
# fuses fragments across up to MERGE_TROUGH_GAP_M of coast — right for placing ONE brake point per
# corner, wrong for a stopwatch: the span runs through the light lead-in and the lift-off tail
# (0.056-0.16 g, the coast band's own range), and a merged event bridges the power between two
# applications. Measured on the owner's MK 0067 and SD 0068 (19 + 36 valid laps): 34 % and 39 % of
# event time was not at or past theta_b on the window below; the tile read 26.0 / 14.5 s a lap
# against 17.8 / 9.4 s at or past it; SD 0068 lap 1 booked 24.4 s of a 50.0 s lap, one "event" of
# 12.5 s being three applications with the kart back on power between them. And 79 % / 81 % of the
# coasting time was ALSO booked as braking, so Brake s + Coast s counted one moment twice.
#
# WHY THE COAST WINDOW, NOT THE BARE ONSET SERIES. "Time at or past theta_b" is membership of a
# band, the coast's shape, not an onset's, and the bare 10 Hz derivative's ~0.1 g of noise flickers
# a light tail across theta_b. Against a synthetic truth (8 known applications a lap, each followed
# by a 2.5 s tail at 0.04, 0.08 or 0.12 g; 200 laps a setting; speed noise 0.10-0.17 m/s, the
# fixes' own) the event span read +51-194 %, samples past theta_b on the bare series +2-70 %, and
# the same test on this 0.50 s window +2.0-6.7 % (+11.8-27.3 % only for the tail parked at 0.12 g,
# just under a 0.16 g theta_b). Without tails every at-or-past version is within ±2.1 %. On the
# real laps the bare-series count sits within 0.3 % (MK) and 3 % (SD 0068) of this one, so the
# window buys robustness, not a different answer today. And it is the coast band's own series, so
# a moment is braking (smoothed decel at or past theta_b) or coasting (short of it), never both —
# measured 0.0 s of overlap on both recordings.
def brake_time(elapsed, long_g, theta_b: float, events) -> float:
    """Seconds ON THE BRAKES on one lap: inside each of `events` (this lap's detected BrakeEvents,
    from `brake_events` over the SAME `elapsed`), the time the longitudinal g — boxcarred over
    COAST_SMOOTH_S, the coast band's window — is at or past -theta_b. `long_g` is the clean
    speed-derived series the events were detected on (it is smoothed here, like `coasting_spans`
    smooths its own copy). See the block above for why this and not `e.duration`.

    Integrated as a trapezoid of the at-or-past indicator on the lap's own clock, clipped to each
    event's onset->release span: a sample's state holds for half an interval each side, so the
    answer never exceeds the event's own duration. The events are only READ — onsets, peaks and
    durations (the glyphs, the BRAKING table, coaching, the pedal band) do not move. 0.0 with no
    event. Two halves, so a second reader measures the same quantity: `brake_on` (the indicator)
    and `brake_time_on` (its integral, which the coaching rows clip to a corner's window)."""
    elapsed = np.asarray(elapsed, float)
    g = np.asarray(long_g, float)
    n = min(len(elapsed), len(g))
    if n < 2 or not events:
        return 0.0
    return brake_time_on(elapsed[:n], brake_on(elapsed[:n], g[:n], theta_b), events)


def brake_on(elapsed, long_g, theta_b: float) -> np.ndarray:
    """The indicator `brake_time` integrates: 1.0 where the longitudinal g, boxcarred over
    COAST_SMOOTH_S (the coast band's window, so a moment is on the brakes or coasting, never
    both), is at or past -theta_b, else 0.0. Aligned to the shorter of `elapsed` / `long_g`."""
    elapsed = np.asarray(elapsed, float)
    g = np.asarray(long_g, float)
    n = min(len(elapsed), len(g))
    elapsed, g = elapsed[:n], g[:n]
    return (boxcar(g, _coast_window(elapsed)) <= -float(theta_b)).astype(float)


def outside_window(e, t_from: float, t_to: float) -> bool:
    """True when brake event `e` lies wholly outside [t_from, t_to] on its lap's clock, by the
    bounds of `brake_time_on`'s own sample scan — so such an event contributes exactly nothing
    there, and skipping it first leaves that sum bit-identical. The coaching levers clip every
    lap's events to every corner window (COACHING-1), and the whole-lap scan per event was most
    of their cost."""
    return e.onset_time + e.duration + 1e-9 < t_from or e.onset_time - 1e-9 > t_to


def brake_time_on(elapsed, on, events, t_from: float = -np.inf, t_to: float = np.inf) -> float:
    """Seconds ON THE BRAKES inside `events`, from the lap's `brake_on` indicator: the trapezoid
    of `on` over each event's onset->release samples. [t_from, t_to] (seconds on the same clock)
    clips it, interpolating the indicator at a cut that falls between samples; unclipped it is
    exactly `brake_time`'s arithmetic. The coaching rows read it clipped to a corner's window."""
    elapsed = np.asarray(elapsed, float)
    on = np.asarray(on, float)
    n = min(len(elapsed), len(on))
    if n < 2 or not events:
        return 0.0
    elapsed, on = elapsed[:n], on[:n]
    total = 0.0
    for e in events:
        if outside_window(e, t_from, t_to):
            continue
        # onset_time IS elapsed[onset] and onset_time + duration lands on elapsed[release] (the
        # detector's own span), so the event's samples are recovered from its two times.
        idx = np.flatnonzero((elapsed >= e.onset_time - 1e-9)
                             & (elapsed <= e.onset_time + e.duration + 1e-9))
        if len(idx) < 2:
            continue
        i0, i1 = int(idx[0]), int(idx[-1])
        t, v = elapsed[i0:i1 + 1], on[i0:i1 + 1]
        if t_from > t[0] or t_to < t[-1]:
            a, b = max(float(t_from), float(t[0])), min(float(t_to), float(t[-1]))
            if not b > a:
                continue
            cut = np.concatenate(([a], t[(t > a) & (t < b)], [b]))
            t, v = cut, np.interp(cut, t, v)
        total += float(np.sum(np.diff(t) * 0.5 * (v[:-1] + v[1:])))
    return total


def brake_time_instrument(theta_b: float) -> str:
    """The sentence that says what a braking-TIME figure counts — the house pattern of
    `coast_instrument`, composed from the constants and carrying this session's theta_b. The
    exported DRIVING note prints it beside the braking figure it qualifies."""
    return (f"Braking time: the part of each detected brake event where the GPS longitudinal g — "
            f"smoothed over {COAST_SMOOTH_S:.2f} s, the coasting band's own window — is at or "
            f"past this session's brake threshold {theta_b:.3f} g. The light lead-in and the "
            f"lift-off tail the event is held open through (down to {RELEASE_RATIO:g} × that "
            f"threshold) are not counted.")


def coast_instrument(theta_b: float) -> str:
    """The one sentence that says what a coasting number was measured with — the window, the
    minimum duration and the band, in the units they are set in. The three together move the
    answer by more than 6x on one recording, so a bare "2.8 s" discloses none of what produced
    it; same house pattern as `Thresholds.describe()` for the brake threshold.

    It reaches the user through the load-time threshold line (`describe`, which appends it), the
    exported session report's DRIVING note, and — since #279 — the Stats page's two coasting TILES,
    which carry the window in `stats_panel.DRIVING_TOOLTIP` like the brake tiles beside them.
    `DrivingChannels.coast_instrument` is the accessor that wiring reads."""
    return (f"Coasting: off-power spans of at least {MIN_COAST_S:.2f} s where the GPS "
            f"longitudinal g — smoothed over {COAST_SMOOTH_S:.2f} s — decelerates between "
            f"{COAST_DRAG_MIN:.2f} g and this session's own brake threshold {theta_b:.3f} g. "
            f"That window is wider than the brake detector's on purpose: a coast is sustained "
            f"membership of a band, a brake onset is a step.")


def coasting_spans(dist, elapsed, speed_kmh, long_g, theta_b: float) -> list[CoastSpan]:
    """Detect coasting spans on one lap: off power, decelerating from drag/engine braking
    (COAST_DRAG_MIN < decel < theta_b) while moving. `long_g` is the clean speed-derived
    longitudinal. Aligned arrays, same lap; spans in track order.

    SMOOTHED OVER COAST_SMOOTH_S, NOT the brake detector's SMOOTH_S, and that is the whole
    difference between this reading a coast and reading its own noise floor: the band is 0.133 g
    wide and the raw 10 Hz derivative carries 0.099-0.121 g of noise into it, so on the bare series
    a band run lasts the 2 samples MIN_COAST_S needs 4 of. See COAST_SMOOTH_S for the sweep that
    bounds the window from both sides; `coast_instrument` is the sentence the UI prints."""
    dist = np.asarray(dist, float)
    elapsed = np.asarray(elapsed, float)
    speed_kmh = np.asarray(speed_kmh, float)
    g = np.asarray(long_g, float)
    n = min(len(dist), len(elapsed), len(speed_kmh), len(g))
    if n < 2:
        return []
    dist, elapsed, speed_kmh, g = dist[:n], elapsed[:n], speed_kmh[:n], g[:n]
    g = boxcar(g, _coast_window(elapsed))
    # Decelerating but below the brake threshold, and moving: the throttle-off-to-brake coast.
    coast = (g < -COAST_DRAG_MIN) & (g > -theta_b) & (speed_kmh > MOVING_KMH)
    out: list[CoastSpan] = []
    i = 0
    while i < n:
        if coast[i]:
            j0 = i
            while i + 1 < n and coast[i + 1]:
                i += 1
            j1 = i
            duration = float(elapsed[j1] - elapsed[j0])
            if duration >= MIN_COAST_S:
                out.append(CoastSpan(start_dist=float(dist[j0]), end_dist=float(dist[j1]),
                                     duration=duration))
        i += 1
    return out


def brake_throttle_intensity(elapsed, long_g, theta_b: float) -> np.ndarray:
    """D3: per-sample ESTIMATED brake/throttle intensity in [-1, 1] from the SAME clean
    speed-derived longitudinal g the brake detector uses (NOT a new detector) — for the chart's
    pedal-style band under the speed curve, and the map's Line: Pedal, which paints this array.

      * braking: -1.0 over each of the brake detector's own Schmitt fragments (`_brake_fragments`)
        that lasts MIN_BRAKE_S, from its first sample past -theta_b to its last — the detector's
        hysteresis holds it across the noise dips between — and 0 everywhere else a sample
        decelerates, the fragment's lift lead-in and release tail included. No threshold of the
        band's own. The D3 block above THROTTLE_ENV_G has the measurements behind each of those,
        and behind the level being binary.
      * throttle (g > 0): +min(accel / THROTTLE_ENV_G, 1), proportional to forward accel and
        clipped to a sane envelope so a GPS-noise spike can't exceed full. A fragment never holds a
        sample with g > 0, so the two halves never overwrite each other.
      * near-zero g (cruise / mild coast): 0.

    Same SMOOTH_S boxcar as the detector so the band tracks the brake glyphs: every painted brake
    run lies inside a detected event. Aligned to the shorter of `elapsed`/`long_g`; theta_b<=0 (no
    g signal) -> zeros."""
    elapsed = np.asarray(elapsed, float)
    g = np.asarray(long_g, float)
    n = min(len(elapsed), len(g))
    if n < 1 or theta_b <= 0:
        return np.zeros(n)
    elapsed, g = elapsed[:n], g[:n]
    g = boxcar(g, _smooth_window(elapsed))
    out = np.zeros(n)
    accel = g > 0.0
    out[accel] = np.minimum(g[accel] / THROTTLE_ENV_G, 1.0)
    for i0, i1 in _brake_fragments(g, theta_b):
        if float(elapsed[i1] - elapsed[i0]) < MIN_BRAKE_S:
            continue  # the detector's own shortest-real-brake floor: a noise spike, not a brake
        past = np.flatnonzero(g[i0:i1 + 1] < -theta_b)  # never empty: a fragment ENTERS there
        out[i0 + past[0]:i0 + past[-1] + 1] = -1.0
    return out


def grip_envelope(long_g, lat_g, speed_kmh) -> float:
    """The session's combined-g grip limit: the GRIP_ENV_PCT percentile of hypot(lat,long) over the
    MOVING samples (robust against a one-sample IMU spike), floored. corner_grip normalizes to this —
    the car/tyre's session-wide capability — so a slow lap reads genuinely lower, unlike normalizing
    to each lap's own peak (which renders every lap ~the same)."""
    long_g = np.asarray(long_g, float)
    lat_g = np.asarray(lat_g, float)
    speed_kmh = np.asarray(speed_kmh, float)
    n = min(len(long_g), len(lat_g), len(speed_kmh))
    if n == 0:
        return GRIP_ENV_FLOOR
    gmag = np.hypot(long_g[:n], lat_g[:n])
    moving = speed_kmh[:n] > MOVING_KMH
    if not np.any(moving):
        moving = np.ones(n, dtype=bool)
    return max(float(np.percentile(gmag[moving], GRIP_ENV_PCT)), GRIP_ENV_FLOOR)


GRIP_UTIL_CLIP = 1.2          # display clip for per-sample utilization (a little over the p98 limit)
CORNER_GRIP_CLIP = 1.1        # display clip for the per-corner median grip: a corner can genuinely
#                               sit AT (~1.0) or just past the session's robust-p98 envelope, so the
#                               cap is OVER 1.0 (was a dishonest 1.0 that could never read "at the
#                               limit"). Tighter than GRIP_UTIL_CLIP because a median is far less
#                               spiky than the per-sample series, so 1.1 is ample honest headroom.


def grip_utilization(lat_g, long_g, envelope: float, *,
                     clip_max: float = GRIP_UTIL_CLIP) -> np.ndarray:
    """D5: per-sample grip utilization = hypot(lat_g, long_g) / envelope, clipped to
    [0, clip_max], for the track-map "unused grip" colouring.

    `envelope` is the SESSION g-g limit (see grip_envelope) — the same divisor corner_grip uses, so
    map colour and the per-corner numbers tell one story; it is floored to GRIP_ENV_FLOOR here too so
    a low-load session can't make a tiny divisor inflate utilization. ~1.0 = on the session's grip
    limit, < 1.0 = grip left UNUSED, > 1.0 (up to clip_max) = a transient peak above the robust p98.

    Pure numpy. Aligned to the shorter of lat_g/long_g; ESTIMATED — lateral g is validated (r~0.9)
    but the combined magnitude mixes in the noisier longitudinal axis, so it is lateral-dominant by
    construction, never a precise friction-circle reading. NaN where either input is non-finite (the
    map skips those segments)."""
    lat = np.asarray(lat_g, float)
    lon = np.asarray(long_g, float)
    n = min(len(lat), len(lon))
    lat, lon = lat[:n], lon[:n]
    env = max(float(envelope), GRIP_ENV_FLOOR)
    util = np.hypot(lat, lon) / env
    util = np.clip(util, 0.0, float(clip_max))
    # carry non-finite inputs through as NaN so the map's bucketize skips those segments
    util[~(np.isfinite(lat) & np.isfinite(lon))] = np.nan
    return util


def corner_grip(dist, long_g, lat_g, windows, envelope: float, *,
                clip_max: float = CORNER_GRIP_CLIP) -> list[float]:
    """Per-corner grip utilization: median(hypot(lat,long)) inside each (enter,exit) odo window
    / the SESSION grip `envelope` (see grip_envelope), clamped to [0, clip_max]. Normalizing to the
    session envelope rather than this lap's own peak makes the values comparable across laps — a slow
    lap reads lower. The ceiling is OVER 1.0 (CORNER_GRIP_CLIP) so a corner genuinely AT or just past
    the session's robust-p98 envelope reads ~100%+ honestly, instead of being capped at a misleading
    1.0 that can never say "you're at the limit". One float per window (0.0 if empty).

    `long_g`/`lat_g` are the SAME validated axes the envelope is built from (clean speed-derived
    longitudinal + IMU lateral; see DrivingChannels._lap_g_arrays / _grip_envelope), so numerator
    and divisor share one friction circle and the value is unbiased.

    WHAT THE NUMBER IS GOOD FOR, measured (studio/docs/grip-regrounding-2026-09.md, M5): WITHIN one
    corner, across the laps of one session, it tracks that corner's own time — pooled Spearman
    -0.43 to -0.71 on four recordings, still -0.25 to -0.60 with the lap's own pace removed, and it
    keeps most of that with the apex-speed column beside it held. BETWEEN corners it says nothing
    that was demonstrable: against each corner's median time lost the rank correlation runs -0.07 to
    -0.61 at p 0.17-0.91, and with 7-12 corners that test needs |rho| > 0.75 to reach 5 %, so a
    corner reading 70 % is NOT thereby a corner with 30 % to give. The roadmap's "grip headroom per
    corner" stays gated on that."""
    dist = np.asarray(dist, float)
    lg = np.asarray(long_g, float)
    la = np.asarray(lat_g, float)
    n = min(len(dist), len(lg), len(la))
    dist, lg, la = dist[:n], lg[:n], la[:n]
    gmag = np.hypot(la, lg)
    if envelope <= 0 or n == 0:
        return [0.0 for _ in windows]
    out: list[float] = []
    for d0, d1 in windows:
        idx = np.flatnonzero((dist >= d0) & (dist <= d1))
        if len(idx):
            out.append(min(float(np.median(gmag[idx])) / envelope, float(clip_max)))
        else:
            out.append(0.0)
    return out
