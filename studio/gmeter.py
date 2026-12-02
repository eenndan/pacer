"""Vehicle-frame g from the GoPro's real accelerometer, with a GPS-derived cross-check.

Computes kart-frame lateral/longitudinal g (in g) from the GoPro IMU streams (ACCL, GRAV, CORI,
all on the media clock) plus an independent GPS-derived cross-check. Axis conventions resolved
empirically (see studio/docs/gmeter-validation.md).

The camera->kart transform:
  0. Axis-check: GRAV must carry a direction at all (`MIN_GRAV_NORM`), and GRAV_PERM'd GRAV must
     point the same way as the recording's own unloaded ACCL, or the IMU path is REFUSED and the
     meter falls back to GPS (`axis_check`; the reason is shown on the g-meter toggle and the DATA
     TRUST card via `AxisCheck.refusal`). This is the one
     assumption nothing downstream can absorb: the yaw and handedness are fitted per chapter, but
     a wrong element frame leaves up to 2 g of un-removed gravity that the correlation cannot see.
  1. Gravity-remove: GRAV permuted onto ACCL's axes via GRAV_PERM=(1,0,2); linear = ACCL - 9.81*ĝ.
  2. Rotate camera->world via CORI's conjugate (CORI stores world->camera); the rotated gravity
     is constant over time, confirming the rotation.
  3. Project onto the horizontal plane (perpendicular to world-gravity). Magnitude is correct but
     the in-plane yaw is arbitrary (CORI yaw drifts, not tied to GPS north).
  4. Resolve the constant yaw + handedness by a per-recording Procrustes (SVD) fit of the ACCL
     horizontal accel onto the GPS-derived one (a one-time mount calibration). Then split each
     sample into forward (along GPS velocity) and lateral using the GPS heading.

  longitudinal_g = a_forward / 9.81     (+ = accelerating, - = braking)
  lateral_g      = a_left    / 9.81     (+ = turning left, - = turning right)

GPS cross-check (the acid test of the transform): from the GPS trajectory,
longitudinal_g = (d|v|/dt)/9.81 and lateral_g = (|v|*yaw_rate)/9.81; compared over the moving
session via correlation + RMS (lateral correlates strongly; longitudinal magnitude matches but
its per-sample correlation is weaker, as expected for the noisy forward-g channel). The verdict
weighs BOTH shape (correlation) and scale (the lateral RMS gain) — a scale error is invisible to
a correlation, so the gain is what catches a channel that tracks the corners but reads half.

All of this runs once at load; GMeter.at_time is a cheap searchsorted lookup for the 30 Hz tick.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass

import numpy as np

from ._signal import G, boxcar, plural, speed_long_g

_log = logging.getLogger(__name__)

# Empirically resolved GoPro stream-frame conventions (see module docstring + validation doc).
# GRAV/CORI element order is a permutation of ACCL's native (Z,X,Y on a HERO13) element order.
# PUBLIC because a second channel now needs the SAME permutation: `rotation.py` projects the GYRO
# vector onto this gravity direction, and GYRO carries ACCL's element orientation (their GPMF
# ORIN/ORIO fields are identical on every camera measured), so the two modules must agree on how
# GRAV maps onto that frame or one of them is silently rotated. Read, never retyped — the wrong
# permutation measures as a real signal, not as breakage: un-permuted, the rotation channel still
# scored r=+0.65/+0.62 against the GPS path (permuted: +0.87/+0.85), which reads as a scale problem
# rather than a wrong axis. Only rotation.py's closed-lap test catches it outright.
#
# --- WHY THIS IS A FITTED CONSTANT AND NOT A READ OF `ORIN` -------------------------------------
# GoPro moved the IMU between models, so the RAW element order differs by camera, and the container
# says so: GPMF's ORIN field (now readable as `pacer.RawGPSSource.read_imu_orientation`) reads
# "ZXY" on a HERO13, "zxY" on a HERO8, "XzY" on a Max, "YxZ" on a HERO6/7, and is absent entirely
# on a HERO5 / Karma / Fusion (and on older HERO6 firmware). The obvious-looking fix — canonicalise
# ACCL/GYRO through ORIN->ORIO before any of this runs — was MEASURED AND REJECTED, because it is
# wrong:
#
#   * ORIN/ORIO are written ONLY on ACCL and GYRO. GRAV, CORI and IORI carry no orientation field
#     on ANY camera that has them (checked on hero8, both Max modes and both D24 recordings). So
#     there is nothing to canonicalise the other half of this transform by.
#   * And they must not be canonicalised, because GRAV/CORI ride the camera's RAW element frame,
#     not the presented one. Differentiating CORI into a body angular rate and asking which signed
#     permutation maps raw GYRO onto it picks the SAME map — this constant, (+g1,+g0,+g2) — on a
#     HERO8 (ORIN "zxY"), a GoPro Max ("XzY") and a HERO13 ("ZXY"), three DIFFERENT declarations,
#     at rank 1 of 48 every time (9-21 deg median, next candidate 38-53 deg). The ORIN-honouring
#     alternative ranks 36/48, 17/48 and 15/48 on those same clips (81-105 deg).
#
# So honouring ORIN would change NOTHING on a HERO13 (where it is the identity) and would BREAK
# every other camera. What it was standing in for — "is this recording's GRAV actually in the frame
# this constant assumes?" — is now MEASURED per recording by `axis_check` below, which is the
# honest version of the guarantee: the constant stays, and a recording it does not fit is refused
# out loud instead of being silently mis-oriented.
GRAV_PERM = (1, 0, 2)
# CORI stores world->camera; conjugate it to rotate camera->world.
_CORI_CONJUGATE = True

# The output rate and the pre-output low-pass. PUBLIC for the same reason LONG_SMOOTH_S below is:
# a second module now has to SAY them. The Stats page's lateral-g DISTRIBUTION is a distribution of
# this series, and a histogram of a filtered channel owes the reader its filter exactly the way a
# peak owes its window — "the 200 Hz accelerometer" would be a claim about a sensor, not about the
# numbers on the axis, which are a 0.15 s boxcar resampled to 50 Hz. Read there, never retyped.
OUTPUT_HZ = 50.0     # output rate; g is band-limited well below ACCL 200Hz
LAT_SMOOTH_S = 0.15  # pre-output low-pass (s): kills road buzz without lagging corners/brakes
_MOVING_MS = 4.0     # m/s; heading is ill-defined at a standstill (used for fit + cross-check)
# The live dial / export overlay read LONGITUDINAL g from the GPS speed derivative, not the IMU
# forward axis: the latter is vibration-dominated (~1.5x inflated, weakly correlated with the
# validated GPS-derived g — see studio/docs/gmeter-validation.md and the brake/coast channels). A
# 0.35 s boxcar removes the d|v|/dt spikes, leaving a signal that is both correctly scaled AND
# smoother than the raw IMU. Lateral g (which the IMU gets right, r~0.9) is unchanged.
# PUBLIC because a second module now has to SAY it: the Stats page's "peak braking g" tile and
# the g-g cloud both describe a signal smoothed over this window, and a window is the whole
# story for a maximum (§4.3 — the per-lap peak runs a median 0.862 g smoothed against 1.081 g
# raw on the D24 0060 pair). Those two are on DIFFERENT GRIDS, which understates the window: the
# 1.081 is the maximum of the unsmoothed derivative on the 10 Hz GPS trace, while on the 50 Hz
# grid this series actually lives on it is 1.58 g, with the 2.0 g MAX_LONG_G clip firing on both
# D24 pairs. Read, never retyped, so the copy cannot drift from the signal.
LONG_SMOOTH_S = 0.35

# --- ONE MAGNITUDE, TWO WINDOWS -----------------------------------------------------------------
# The two constants above are UNEQUAL BY 2.3x, so everything built on hypot(lat, long) — the g-g
# cloud, its p98 grip envelope, the dial's |g| readout, every grip-utilization number — combines a
# 0.15 s axis with a 0.35 s one. That reads as an oversight. It was measured on both D24 pairs (38
# and 65 valid laps) before being kept, and the measurement is why it stays:
#
#  * MATCHING THEM AT THE LATERAL'S 0.15 s BARELY MOVES A NUMBER. The p98 envelope (the dashed ring
#    and the "grip ceiling" tile) goes 1.425 -> 1.447 g and 1.368 -> 1.378 g — +1.5 % and +0.7 %,
#    one last digit of a tile that prints two — and the CORNERS "Grip (est)" column moves at most one
#    point, reordering 0 and 1 of its 66 corner pairs. p98|a| is very nearly a LATERAL statistic:
#    1.375 of that 1.425 g, and 1.334 of the 1.368, is the lateral axis on its own.
#  * MATCHING THEM AT 0.35 s COSTS THE ONE AXIS THIS APP MEASURES WELL. Peak lateral g falls
#    1.717 -> 1.503 and 1.858 -> 1.495 g (-12 % and -20 %), every corner's Grip % shifts +4 to +6
#    points, 4 of 66 corner pairs reorder, and the cross-check's lateral GAIN moves 1.092 -> 1.075
#    and 1.108 -> 1.091. Its correlation IMPROVES (0.956 -> 0.967) while the scale drifts — the
#    exact shape of the CORI yaw-drift defect the gain exists to catch.
#  * MATCHING THE MAGNITUDE ALONE BREAKS THE PICTURE IT WOULD FIX. Give |a| one bandwidth and leave
#    each display channel as it is, and the dashed ring — labelled "p98 of combined g" — is
#    computed off a series the cloud under it is not drawn from: at 0.35 s it sits at 1.344 and
#    1.297 g with 4.85 % and 4.58 % of that cloud's own points outside it, i.e. a p95 wearing a p98's
#    label. A ring and the cloud it bounds must come off one series.
#
# And the wider longitudinal window is not generic noise rejection: its input is a 10 Hz GPS speed
# differentiated, and BEFORE the boxcar 10 % of that series' power sits above 4.45 Hz (4.97 on
# 0062) and 1 % above 12.6 Hz — above the 5 Hz Nyquist of the fixes it is made of, so it cannot be
# driving. Unsmoothed, the per-lap peak deceleration runs a median 1.58 and 1.17 g with the 2.0 g
# MAX_LONG_G clip firing on both recordings. The window is what makes that axis a measurement.
#
# WHERE THAT ABOVE-NYQUIST POWER COMES FROM, because it is not the GPS. Those figures describe this
# series on the 50 Hz OUTPUT grid, and the resampling is upstream of the differentiation: `spd_kmh`
# is a linear interpolation of a 10 Hz speed, and `np.gradient` over its knots is what puts power
# where the fixes have none. Differentiate at the NATIVE 10 Hz instead and the same trace is cleanly
# band-limited — 90 % of its power below 2.13 Hz (2.49 on 0062), 99 % below 3.74 (4.01), all inside
# the 5 Hz Nyquist — with an RMS of 0.302 against 0.353 g and the 2.0 g clip firing ONCE instead of
# 81 times. So the 0.35 s window is doing two jobs here, and only one of them was named: rejecting
# real GPS differentiation noise, and cleaning up after this module's own interpolation.
#
# THE THIRD SERIES. Neither constant above reaches the brake/coast/pedal channels at all:
# driving_channels rebuilds the GPS derivative per lap on the lap's own ~10 Hz grid with NO window,
# and detects on that. It is the right call for an onset and the wrong one for a coast, with the
# numbers for both in the THREE LONGITUDINAL SERIES block at the top of studio/driving_channels.py.
# Changing either constant here moves the dial, the cloud and the tiles — and moves no brake count,
# no coast second and (BRAKE_G_FLOOR absorbing it) no threshold.
#
# What the asymmetry DOES shape is the cloud's height: on the lateral's window the p98 braking
# extent is 9-13 % larger and the acceleration extent 22-26 % larger, with the width untouched. So
# the circle is drawn as it is and the asymmetry is STATED where it is read — stats_panel's
# GG_TOOLTIP composes both constants rather than naming one. See studio/docs/gmeter-validation.md.

# --- CORI yaw DRIFT ---------------------------------------------------------------------------
# The GoPro derives CORI's world frame by integrating its gyro, with no magnetometer to hold it, so
# the "world" yaw DRIFTS steadily through a chapter — measured at ~0.08 deg/s on a D24 recording and
# ~0.15 deg/s on a Sandown one, i.e. 130-200 deg end to end over a ~27 min chapter. ONE Procrustes
# fit per chapter can therefore only be right where the drift crosses its mean (the middle laps);
# towards either end the g vector comes out rotated by the accumulated error, which SHRINKS the
# lateral g the driver reads by cos(error) and eventually INVERTS it. Measured per lap, the observed
# lateral gain tracked cos(residual yaw) to within a few percent across every lap of both
# recordings — a pure rotation error, not noise.
#
# So the yaw is fitted in WINDOWS across the chapter and interpolated per sample. The window is a
# compromise: long enough that a window holds several corners in both directions (a fit needs both
# to be conditioned), short enough to track the drift within a few degrees.
_YAW_WIN_S = 90.0          # window length for one yaw fit
_YAW_HOP_S = 45.0          # hop between window centres (50% overlap)
_YAW_MIN_SAMPLES = 200     # moving samples a window needs before its fit is trusted
_YAW_MIN_LAT_RMS = 0.15    # g; a window with no real cornering can't fit a yaw — skip it
_YAW_MIN_WINDOWS = 3       # below this, keep the single whole-chapter fit (nothing to interpolate)
# A rotation is only determined if the reference vectors point in a SPREAD of directions. If they
# are near-collinear — a single long corner, or a slalom whose lateral acceleration always lies on
# one world axis — every rotation mapping that line onto itself fits equally well and the fit
# returns noise, which would corrupt an alignment that was already correct. Gate on the 2x2
# direction scatter's singular-value ratio; a real lap sweeps the full circle and clears this
# easily. (Measured: without the gate, a collinear synthetic drove a clean fixture from
# lateral r=+0.69 down to -0.05.)
_YAW_MIN_COND = 0.08

# --- the TRUST VERDICT: shape AND scale ---------------------------------------------------------
# Lateral is the discriminating channel (a clear correlation means a real mount; a weak one means
# head/vibration-dominated garbage), so the correlation floor stands.
_LAT_CORR_MIN = 0.4
# But Pearson r is scale-INVARIANT by construction, so the correlation alone cannot see a
# MIS-SCALED g channel at all: halve the accelerometer and r comes out bit-identical while every
# number the driver reads halves. That is the shape of the CORI yaw-drift defect too — it shrank
# lateral g by cos(residual yaw) with the correlation barely moving. So the verdict also checks
# MAGNITUDE: the ratio of the two lateral RMS values, which must sit near 1.
# Measured on four real recordings (two tracks, two cameras): 1.077 / 1.101 / 1.108 / 1.114 — a
# tight cluster a little above 1, because the 200 Hz IMU keeps the kerb/bump content the 10 Hz GPS
# derivative smooths away. The band leaves that cluster ~0.28 of margin below and ~0.14 above,
# while a x0.5 fault lands at 0.56 and a x2 at 2.2.
# AGAINST TRUTH the gain of an exact mount is not 1 either. On the synthetic GoPro, whose IMU is the
# GPS trajectory itself and which has no kerbs, it reads 1.138-1.148 at GPS noise 0, 2 and 4.5 over
# three seeds (tests/test_truth_matrix.py, row 10). The reference is what reads low: the ACCL
# lateral's RMS is 0.98 of the true v^2*kappa, the GPS-derived lateral's 0.855-0.861, because the
# load-time position boxcar and _gps_derived_g's own median and boxcars round every corner off
# (fed the true, unsmoothed positions it still reads 0.894). Checked against the true lateral
# instead, the same samples give 0.98 (TRUTH-2, 2026-09-29). So kerb content is not needed to put a
# true mount above 1. The band is not re-centred on it: nothing, synthetic or real, is misjudged.
_GAIN_MIN = 0.8
_GAIN_MAX = 1.25
# ...but a ratio of two noise floors measures nothing. Below this much GPS lateral RMS the span
# holds no real cornering (the same threshold the yaw windows use), so the gain is REPORTED and not
# gated on — otherwise a slow transit chapter would condemn a perfectly good mount.
_GAIN_MIN_LAT_RMS = _YAW_MIN_LAT_RMS

#: THE WORD "agree" IS EARNED (CTO ruling, wave 39; the owner can reverse it by setting this to
#: _LAT_CORR_MIN). `_verdict` passes from lateral r = 0.4 — a floor for USING the IMU, never a
#: claim that the two instruments agree — and its size test weighs RMS, which counts noise: on
#: synthetic recordings an IMU reading 48 % of the true cornering plus sway noise printed "matches
#: … within 1 %" at r = 0.48, and an IMU 1.65 s late passed at r = 0.46. Every measured cell where
#: noise faked the size had r <= 0.70; every clean one >= 0.82 (synthetic), 0.89-0.97 on the
#: validation doc's real karts. 0.7 is r^2 ~ 0.5, 0.12 under the worst clean fixture. WORDS ONLY
#: (`CrossCheck.loose_fit`): DATA TRUST and the load log say "loose fit"; `ok` is unchanged.
AGREE_MIN_CORR = 0.7

# --- PARTIAL GPS: the cross-check compares the two instruments only where BOTH exist ------------
# The final cross-check runs over every IMU sample of a chapter, and outside the GPS trace
# `np.interp` HOLDS the GPS reference and the moving flag at the trace's edge values — a flat
# reference against a live accelerometer. On a recording whose receiver locked only for its last
# 20 % that read r = +0.48, gain x2.12, DISAGREE, and threw a good accelerometer away for GPS g;
# cut to the samples that have GPS the same data reads r = +0.89, gain x1.14, AGREE (wave 42,
# studio/docs/gmeter-validation.md "partial GPS").
#
# Every full-GPS recording has some of that too — a receiver acquiring its lock, the stationary
# lead-in the loader trims, a tail: 5.7 % of the demo's IMU samples, 11.3 % of a two-chapter
# synthetic's, 29 % of a one-lap one's. Cutting those moved the golden gate's `gmeter_cross` leaves
# and the cross-check figures published for real recordings, so the cut is CONDITIONAL
# (coordinator's default, wave 42; the owner can reverse it by setting this to 1.0): it applies
# only when the RECEIVER had no usable fix over more than this share of the recording — the
# loader's quality strip, seconds with no fix or with every fix rejected (`compute`'s
# `no_fix_share`). Measured that way the trimmed lead-in counts as GPS, because it is: 1.1-5.6 % on
# five full-GPS synthetics (the demo, one, two and six laps, mid-recording dropouts) against
# 49.6-81.9 % on the partial ones — 0.25 is x4.5 above the first and x1.98 below the second. Below
# it the cross-check is main's, bit for bit.
# AT THE SWITCH THE FIGURES MOVE, AND THE VERDICT CAN TOO. A synthetic locking at 26 % of its
# length (25.9 % without a fix) reads AGREE either side: n 74,800 -> 52,068, r +0.797 -> +0.853,
# gain x1.203 -> x1.1335. But a recording that keeps its lock and has 90 s of fixes rejected
# mid-way (25.9 % too) reads DISAGREE on main's path (r +0.741, x1.339) and AGREE restricted
# (x1.128): main's path interpolates the reference straight across the hole. The restricted
# verdict is the one computed where both instruments exist.
#
# THE VERDICT IS NOT THE SOURCE (coordinator's ruling, wave 42 review; reversible). On this path
# the restricted cross-check only changes what the app SAYS about the accelerometer. Which g the
# meter SHOWS is still decided by main's whole-recording check, so no recording gets another g
# series than main gave it: outside the GPS the accelerometer's lateral would be split along a
# heading frozen at the trace's edge (measured: r = -0.52 against the truth before a 60 s late
# lock), so an accelerometer that agrees where GPS exists is still not oriented where it does not.
PARTIAL_GPS_MIN_SHARE = 0.25
# A sample counts as HAVING GPS when it lies inside the trace's span AND within this many seconds
# of a fix — so a long hole inside the span (the two-islands case: 93 s between two stints of GPS)
# is not evidence either, while a dropped fix or two (10 Hz) is interpolated over as it always was.
# The two-islands recording reads DISAGREE x1.36 with its hole counted and AGREE x1.13 without.
PARTIAL_GPS_MAX_GAP_S = 1.0
#: ...and on that restricted path a verdict needs this much MOVING time with GPS. Measured with the
#: trace of three synthetics (a correct accelerometer on each) cut to k seconds of fixes at several
#: starting points: 1-15 s read DISAGREE in 10 of 15 cells and once passed as a loose fit at gain
#: x4.0; at 20-30 s the late-20 % recording still read DISAGREE in 4 of its 9 cells (gain x1.258-
#: x1.269, just past the band's x1.25); every one of the 26 cells at 35 s or more read AGREE. The
#: late-20 % recording itself has 39.9 s, 4.9 s above the floor — the margin is that thin, and it
#: is stated. Below the floor the app gives no verdict and says the accelerometer could not be
#: checked; the g it shows is main's, as above.
CROSS_CHECK_MIN_OVERLAP_S = 35.0


def _gps_covered(ta, gps_t) -> np.ndarray:
    """Per IMU sample: does it have GPS (inside the trace's span and within
    PARTIAL_GPS_MAX_GAP_S of a fix)? Joined by label, as everything in this module is."""
    if len(gps_t) < 2:
        return np.zeros(len(ta), bool)
    j = np.clip(np.searchsorted(gps_t, ta), 1, len(gps_t) - 1)
    near = np.minimum(np.abs(ta - gps_t[j - 1]), np.abs(ta - gps_t[j]))
    return (ta >= gps_t[0]) & (ta <= gps_t[-1]) & (near <= PARTIAL_GPS_MAX_GAP_S)


def fmt_span(seconds: float, floor: bool = False) -> str:
    """m:ss — the clock face the DATA TRUST card and the load log state a stretch of recording in.
    `floor` for a MEASURED amount set against a threshold, so 34.6 s can never print as the 0:35
    it falls short of."""
    x = max(float(seconds), 0.0)
    s = int(x) if floor else int(round(x))
    return f"{s // 60}:{s % 60:02d}"


def _pct(share: float) -> str:
    return f"{share * 100:.0f} %"


@dataclass
class GpsCoverage:
    """What the IMU<->GPS cross-check could look at on a PARTIAL-GPS recording. Present on a GMeter
    only when that path ran (`PARTIAL_GPS_MIN_SHARE`); None on every other recording, whose
    cross-check is unchanged. Each figure is on one named base:
      * `no_fix_share` — the share of the FOOTAGE in which the receiver had no usable fix (the
        loader's quality strip, the figure that chose this path);
      * `footage_s` — the length that share is of (the strip's span: the video);
      * `moving_s` — the driving with GPS the cross-check compared (its sample count over the
        IMU rate), floored when printed against CROSS_CHECK_MIN_OVERLAP_S."""
    footage_s: float
    no_fix_share: float
    moving_s: float
    judged: bool              # False below CROSS_CHECK_MIN_OVERLAP_S: no verdict
    # True when the meter shows GPS-derived g on this recording and the accelerometer was not
    # found wanting where GPS exists (judged AGREE, or not judged): the source row then says why
    # the accelerometer is not shown — not that it disagrees.
    explains_source: bool = False

    def _footage(self) -> str:
        return (f"{_pct(self.no_fix_share)} of the {fmt_span(self.footage_s)} of footage had no "
                f"usable GPS fix")

    def checked_over(self) -> str:
        """The clause a verdict on this recording carries: what it was checked over."""
        return (f"checked over the {fmt_span(self.moving_s, floor=True)} of driving with GPS; "
                f"{self._footage()}")

    def not_checked(self) -> str:
        """Why there is no verdict (below CROSS_CHECK_MIN_OVERLAP_S)."""
        return (f"only {fmt_span(self.moving_s, floor=True)} of driving has GPS, and a check needs "
                f"{fmt_span(CROSS_CHECK_MIN_OVERLAP_S)}; {self._footage()}")

    def refusal(self) -> str | None:
        """Why the accelerometer is not what the meter shows — a clause a surface finishes its own
        sentence with, as `AxisCheck.refusal` is — or None when that is not this object's to say."""
        if not self.explains_source:
            return None
        return (f"{self._footage()}, and without GPS its forward and sideways axes cannot be "
                f"found")

    def summary(self) -> str:
        what = "compared" if self.judged else "could not judge"
        return (f"g cross-check on PARTIAL GPS: {self._footage()} (the switch is at "
                f"{_pct(PARTIAL_GPS_MIN_SHARE)}), so it {what} only the "
                f"{fmt_span(self.moving_s, floor=True)} of driving with GPS (a verdict needs "
                f"{fmt_span(CROSS_CHECK_MIN_OVERLAP_S)}).")


def _lat_gain(lat_rms_accl: float, lat_rms_gps: float) -> float:
    """ACCL lateral RMS over GPS lateral RMS — 1.0 = the two agree in MAGNITUDE, not merely in
    shape. See the _GAIN_* constants for why the correlation cannot do this job."""
    return float(lat_rms_accl) / max(float(lat_rms_gps), 1e-9)


def _verdict(lat_corr: float, lat_rms_accl: float, lat_rms_gps: float) -> bool:
    """Is the ACCL-derived g trustworthy? It must TRACK the GPS-derived lateral (correlation) AND
    MATCH ITS SCALE (gain). One shared function so the per-chapter fit, the post-correction
    re-check and the whole-recording merge can never apply different rules."""
    if not np.isfinite(lat_corr) or lat_corr < _LAT_CORR_MIN:
        return False
    if lat_rms_gps < _GAIN_MIN_LAT_RMS:
        return True   # nothing to weigh the magnitude against (see _GAIN_MIN_LAT_RMS)
    return bool(_GAIN_MIN <= _lat_gain(lat_rms_accl, lat_rms_gps) <= _GAIN_MAX)


# --- THE AXIS GUARD: is GRAV actually in the frame GRAV_PERM assumes? ---------------------------
# Everything downstream starts with `ACCL - G*GRAV_PERM(GRAV)`, so if those two streams are not in
# the same element frame the subtraction ADDS gravity instead of removing it — up to 2 g of
# camera-fixed error that the display cannot distinguish from cornering. The invariant that makes
# the subtraction legal is directly measurable and needs no camera model: while the kart is not
# loaded, the accelerometer IS gravity, so the permuted GRAV direction must point the same way as
# the low-passed ACCL direction.
#
# THE THRESHOLD IS THE MEASURED GAP, not a guess. On the six real recordings with a usable GRAV
# stream (four HERO13 chapters across both D24 pairs, both GoPro Max sample clips) the correct
# constant measures 1.46 / 1.90 / 4.30 / 5.06 / 9.33 / 9.38 deg. The nearest WRONG element order
# that moves the DOMINANT gravity element — the class of error that actually corrupts the meter —
# measures 31.93 / 36.85 / 41.04 / 45.50 / 75.58 / 81.81 deg on those same recordings. 20 deg sits
# 2.1x above the worst true value and 1.6x below the nearest damaging one.
#
# The maps in between are deliberately NOT caught, and on a mount whose gravity has a near-zero
# element they come close: the nearest wrong order of ANY kind reaches 9.71 deg on the Max clips.
# That is the point — such a relabelling only moves an element that carries almost no gravity, so
# it leaves ~0.17 g of residual rather than 1-2 g. Gating on it would be gating on noise, and the
# mount that makes it possible is the same mount that makes it harmless.
AXIS_MAX_TILT_DEG = 20.0
# ...but an angle needs a DIRECTION to be measured from. GRAV is a UNIT vector on every camera that
# writes one — |GRAV| measures 1.0000 at the 5th, 50th and 95th percentile on both GoPro Max sample
# clips and on both D24 recordings — so a stream carrying no direction is unmistakable, and 0.5 sits
# halfway between the only two values that occur. The bundled `hero8.mp4` is that stream: 378 rows,
# all zeros. Read as an angle it came out at EXACTLY 90 deg, because a zero vector's dot with
# anything is 0 and arccos(0) is 90 whatever the camera did — a tilt nobody measured. And on a
# recording too loaded to measure any angle it was not refused at all: "not measurable" let the IMU
# path run on `gdir / norm(gdir)` = 0/0, and `compute` shipped a full-length all-NaN meter with
# `has_data` True. Whether a direction EXISTS does not depend on how loaded the kart is, so
# `axis_check` decides it first and reports it as what it is. `rotation.py` projects its gyro on
# the same direction and reads this same floor.
MIN_GRAV_NORM = 0.5
_AXIS_SMOOTH_S = 1.0     # low-pass applied to ACCL before it is read as a gravity direction
_AXIS_QUIET_TOL = 0.02   # |low-passed ACCL| must sit within this fraction of g to count as unloaded
_AXIS_MIN_QUIET = 200    # below this many unloaded samples the angle is not a measurement


@dataclass
class AxisCheck:
    """Does this recording's GRAV point the same way as its own ACCL, once GRAV_PERM is applied?

    The one assumption in the camera->kart transform that no fit downstream can absorb: a mount
    yaw is fitted per chapter, a handedness flip is fitted, but a wrong ELEMENT FRAME leaves
    un-removed gravity in the signal and every later statistic inherits it."""
    n: int             # unloaded samples the angle was measured over
    tilt_deg: float    # median angle between GRAV_PERM(GRAV) and the low-passed ACCL direction
    measurable: bool   # False when the recording held too few unloaded samples to judge
    ok: bool           # verdict: False means the IMU path is refused (see AXIS_MAX_TILT_DEG)
    # False when GRAV carries no direction at all (MIN_GRAV_NORM): refused, and no angle exists.
    has_direction: bool = True

    def refusal(self) -> str | None:
        """WHY the IMU path was refused, as a clause a surface finishes its own sentence with; None
        when it was not refused. ONE wording for every surface that states it — the g-meter
        toggle's tooltip and the DATA TRUST card — so the two can never give different reasons.

        It never quotes the angle of a directionless stream, because that angle was not measured
        (see MIN_GRAV_NORM)."""
        if self.ok:
            return None
        if not self.has_direction:
            return ("its gravity stream carries no direction, so gravity could not be taken out of "
                    "the accelerometer")
        # One decimal on the tilt, none on the limit: at .0f a refused 20.4 deg would print as
        # "20° away (the limit is 20°)" and read as a recording refused for meeting its limit.
        return (f"its gravity reading points {self.tilt_deg:.1f}° away from its own accelerometer "
                f"(the limit is {AXIS_MAX_TILT_DEG:.0f}°), so its axes cannot be trusted")

    def summary(self) -> str:
        if not self.has_direction:
            return (f"g-meter axis check [NO DIRECTION]: this recording's GRAV stream has no "
                    f"direction (|GRAV| below {MIN_GRAV_NORM:g}, where a camera that writes GRAV "
                    f"writes a unit vector), so there is no gravity to remove from its ACCL.")
        if not self.measurable:
            # Under _AXIS_MIN_QUIET by definition, so any small count — 1 included — can print.
            return (f"g-meter axis check: not measurable ({plural(self.n, 'unloaded sample')}, "
                    f"need {_AXIS_MIN_QUIET}) — the ACCL/GRAV frame is assumed, not verified.")
        verdict = "ALIGNED" if self.ok else "MISALIGNED"
        return (f"g-meter axis check [{verdict}]: GRAV sits {self.tilt_deg:.1f} deg off this "
                f"recording's own ACCL over {self.n} unloaded samples "
                f"(limit {AXIS_MAX_TILT_DEG:.0f} deg).")


def axis_check(accl, grav) -> AxisCheck | None:
    """Measure the ACCL<->GRAV element-frame agreement for one recording.

    Returns None when there is no usable pair of streams at all. Note what it does NOT consult:
    the camera's own ORIN declaration. That field says which PHYSICAL axis each raw element is,
    which is not the same question and is measurably not the invariant this transform needs — see
    the GRAV_PERM block."""
    if accl is None or grav is None or len(accl) < 10 or len(grav) < 4:
        return None
    accl = np.asarray(accl, float)
    grav = np.asarray(grav, float)
    ta = accl[:, 0]
    span = float(ta[-1] - ta[0])
    if span <= 0:
        return None
    w = max(int(round(_AXIS_SMOOTH_S * len(ta) / span)), 1)
    a_lp = np.column_stack([boxcar(accl[:, 1 + i], w) for i in range(3)])
    g_p = np.column_stack(
        [np.interp(ta, grav[:, 0], grav[:, 1 + GRAV_PERM[i]]) for i in range(3)])
    # FIRST, before any unloaded sample is counted: is there a direction to measure from at all?
    # (MIN_GRAV_NORM.) Asked after the count, a directionless stream on a loaded kart came back
    # "not measurable, do not gate" and the IMU path ran on a 0/0 gravity direction.
    if float(np.median(np.linalg.norm(g_p, axis=1))) < MIN_GRAV_NORM:
        return AxisCheck(n=0, tilt_deg=float("nan"), measurable=True, ok=False,
                         has_direction=False)
    mag = np.linalg.norm(a_lp, axis=1)
    quiet = np.abs(mag - G) < _AXIS_QUIET_TOL * G
    n = int(np.count_nonzero(quiet))
    if n < _AXIS_MIN_QUIET:
        # Not enough unloaded time to read a gravity direction off the accelerometer. Report it
        # and do NOT gate — the same call the cross-check's gain makes when there is too little
        # cornering to weigh a magnitude against.
        return AxisCheck(n=n, tilt_deg=float("nan"), measurable=False, ok=True)
    dots = np.sum(_norm_rows(a_lp[quiet]) * _norm_rows(g_p[quiet]), axis=1)
    tilt = float(np.degrees(np.median(np.arccos(np.clip(dots, -1.0, 1.0)))))
    return AxisCheck(n=n, tilt_deg=tilt, measurable=True,
                     ok=bool(np.isfinite(tilt) and tilt <= AXIS_MAX_TILT_DEG))


def _norm_rows(a):
    return a / np.maximum(np.linalg.norm(a, axis=1, keepdims=True), 1e-12)


def _quat_rotate_world(qw, qx, qy, qz, v):
    """Rotate camera-frame vectors `v` (N,3) into the world frame using the per-sample CORI
    quaternion (already conjugated if needed). Vectorised; builds the rotation matrix terms
    inline so it stays pure-numpy and fast."""
    r00 = 1 - 2 * (qy * qy + qz * qz)
    r01 = 2 * (qx * qy - qz * qw)
    r02 = 2 * (qx * qz + qy * qw)
    r10 = 2 * (qx * qy + qz * qw)
    r11 = 1 - 2 * (qx * qx + qz * qz)
    r12 = 2 * (qy * qz - qx * qw)
    r20 = 2 * (qx * qz - qy * qw)
    r21 = 2 * (qy * qz + qx * qw)
    r22 = 1 - 2 * (qx * qx + qy * qy)
    return np.column_stack([
        r00 * v[:, 0] + r01 * v[:, 1] + r02 * v[:, 2],
        r10 * v[:, 0] + r11 * v[:, 1] + r12 * v[:, 2],
        r20 * v[:, 0] + r21 * v[:, 1] + r22 * v[:, 2],
    ])


@dataclass
class CrossCheck:
    """ACCL-derived g vs GPS-derived g over the moving session: per-channel correlation + RMS,
    the fitted mount yaw/handedness, and a trust verdict (ok)."""
    n: int               # number of moving samples compared
    lat_corr: float      # Pearson r, ACCL lateral g vs GPS lateral g
    long_corr: float     # Pearson r, ACCL longitudinal g vs GPS longitudinal g
    lat_rms_accl: float
    lat_rms_gps: float
    long_rms_accl: float
    long_rms_gps: float
    align_yaw_deg: float    # fitted CORI-world -> ENU yaw (per-recording mount calibration)
    align_reflect: bool     # whether the fit needed a handedness flip
    ok: bool                # verdict: is the ACCL g trustworthy in SHAPE and SCALE (see _verdict)?

    @property
    def lat_gain(self) -> float:
        """The lateral MAGNITUDE agreement (ACCL rms / GPS rms). ~1 means the g the app displays is
        scaled right; the correlation beside it cannot tell you that (Pearson r is scale-blind)."""
        return _lat_gain(self.lat_rms_accl, self.lat_rms_gps)

    @property
    def gain_measurable(self) -> bool:
        """False when there was too little real cornering to weigh a magnitude against — the gain
        is then reported for information and is NOT part of the verdict."""
        return self.lat_rms_gps >= _GAIN_MIN_LAT_RMS

    @property
    def loose_fit(self) -> bool:
        """Passed (`ok`: the meter uses the IMU) but the two only loosely track each other — the
        card does not say "agree" (AGREE_MIN_CORR). On the PRINTED r, so a row never reads
        "loose fit (r = 0.70)". A word, not a verdict: `ok` is unchanged by it."""
        return self.ok and round(self.lat_corr, 2) < AGREE_MIN_CORR

    def summary(self) -> str:
        # The card's word, so the load log (pacer.log, what a bug report carries) and DATA TRUST
        # never name one recording two ways; "IMU g used" keeps `ok`'s meaning on the line.
        verdict = ("LOOSE FIT · IMU g used" if self.loose_fit else "AGREE" if self.ok
                   else "DISAGREE (ACCL may be mount/vibration-dominated)")
        gain = (f"gain x{self.lat_gain:.2f}" if self.gain_measurable
                else f"gain x{self.lat_gain:.2f}, not weighed — too little cornering")
        return (f"g cross-check [{verdict}] over {self.n} moving samples: "
                f"lateral r={self.lat_corr:+.2f} (rms {self.lat_rms_accl:.2f} vs "
                f"{self.lat_rms_gps:.2f} g, {gain}), longitudinal r={self.long_corr:+.2f} "
                f"(rms {self.long_rms_accl:.2f} vs {self.long_rms_gps:.2f} g); "
                f"mount yaw {self.align_yaw_deg:+.0f} deg"
                f"{', reflected' if self.align_reflect else ''}.")


@dataclass
class GMeter:
    """Precomputed vehicle-frame g time series on the MEDIA clock, plus the GPS cross-check.

    `times` is strictly increasing (seconds, global media clock — the ACCL sample stamps, NOT
    the telemetry axis the lap columns and every lap time are on). `lat_g`/`long_g` are the
    kart-frame lateral / longitudinal acceleration in g. `at_time` is the cheap per-tick lookup
    the overlay uses. `source` records which sensor produced the live signal ("accl" by default;
    "gps" if the GPS fallback was selected)."""
    times: np.ndarray
    lat_g: np.ndarray
    long_g: np.ndarray
    cross: CrossCheck | None
    source: str = "accl"
    # The dial/overlay longitudinal series (GPS speed derivative, smoothed) on the same `times`
    # grid; None for a synthetic/GPS-only meter, in which case at_time falls back to long_g.
    long_g_gps: np.ndarray | None = None
    # The ACCL<->GRAV element-frame measurement (see AxisCheck). None when there was no IMU to
    # check. A failing one is WHY `source` is "gps" on a recording that had an IMU.
    axis: AxisCheck | None = None
    # Set only when the cross-check ran on the PARTIAL-GPS path (`PARTIAL_GPS_MIN_SHARE`): what it
    # could look at, and whether that was enough to judge. None on every other recording.
    coverage: GpsCoverage | None = None

    def __len__(self) -> int:
        return len(self.times)

    @property
    def long_source(self) -> str:
        """Where the dial's longitudinal g comes from: 'gps' (the validated speed derivative) when
        available, else 'accl' (the raw IMU forward axis)."""
        return "gps" if self.long_g_gps is not None else self.source

    def at_time(self, t: float, long_t: float | None = None) -> tuple[float, float, float] | None:
        """(lateral_g, longitudinal_g, total_g) at grid time `t`, or None if no g series. Which
        clock `t` is on depends on the column's CONTENT, and `Session.g_at_time` is the seam that
        chooses: on an IMU meter (`source == "accl"`) the lateral is accelerometer content on its
        MEDIA stamps, and LONGITUDINAL is the GPS-derived signal (long_g_gps; the IMU forward axis
        is vibration-inflated), GPS content laid on the grid by TELEMETRY label, so it is read at
        telemetry time `long_t` when given (at `t`'s sample otherwise). On a GPS-only meter
        (`source == "gps"`) both columns are GPS content on a telemetry grid and `t` is telemetry
        time. O(log n) searchsorted + nearest pick; called at the 30 Hz tick."""
        n = len(self.times)
        if n == 0:
            return None
        i = self._nearest(t)
        lat = float(self.lat_g[i])
        if self.long_g_gps is not None:
            lon = float(self.long_g_gps[i if long_t is None else self._nearest(long_t)])
        else:
            lon = float(self.long_g[i])
        return lat, lon, float(np.hypot(lat, lon))

    def _nearest(self, t: float) -> int:
        n = len(self.times)
        i = min(max(int(np.searchsorted(self.times, t)), 0), n - 1)
        # nearest of the two bracketing samples (the series is dense, so this is plenty)
        if 0 < i < n and abs(self.times[i - 1] - t) < abs(self.times[i] - t):
            i -= 1
        return i

    @property
    def has_data(self) -> bool:
        return len(self.times) > 0


def _empty() -> GMeter:
    z = np.empty(0)
    return GMeter(times=z, lat_g=z.copy(), long_g=z.copy(), cross=None)


def _gps_derived_g(gt, gx, gy, gspeed):
    """GPS-derived signed (longitudinal_g, lateral_g) and the per-sample forward/left unit
    vectors in ENU, plus a `moving` mask. Robust to GPS glitches: positions are median-filtered
    then boxcar-smoothed before differencing; speed is taken from the GPS-reported value (clean)
    and only its time-derivative is used for longitudinal g; lateral g = v*yaw_rate. Spikes are
    clipped to a sane karting envelope so a lone glitch can't dominate the cross-check."""
    n = len(gt)
    dt = np.gradient(gt)
    dt[dt <= 0] = np.median(dt[dt > 0]) if np.any(dt > 0) else 1.0

    def medfilt(a, k=5):
        # Edge-shrinking running median: interior via sliding_window_view; the h windows at each end shrink.
        h = k // 2
        if n < k:  # too short for any full window — every window shrinks; do them all directly
            return np.array([np.median(a[max(0, i - h):min(n, i + h + 1)]) for i in range(n)])
        out = np.empty_like(a)
        out[h:n - h] = np.median(np.lib.stride_tricks.sliding_window_view(a, k), axis=1)
        for i in range(h):
            out[i] = np.median(a[:i + h + 1])          # left edge: window clipped at 0
            out[n - 1 - i] = np.median(a[n - 1 - i - h:])  # right edge: window clipped at n
        return out

    xs = boxcar(medfilt(gx), 11)
    ys = boxcar(medfilt(gy), 11)
    vx = np.gradient(xs) / dt
    vy = np.gradient(ys) / dt
    vmag = np.hypot(vx, vy)
    fwd = np.column_stack([vx, vy]) / np.maximum(vmag, 1e-6)[:, None]
    left = np.column_stack([-fwd[:, 1], fwd[:, 0]])
    psi = np.unwrap(np.arctan2(vy, vx))
    yaw_rate = np.gradient(boxcar(psi, 11)) / dt
    spd = boxcar(gspeed, 9)
    long_g = np.clip(np.gradient(spd) / dt / G, -2.0, 2.0)
    lat_g = np.clip(spd * yaw_rate / G, -3.0, 3.0)
    moving = spd > _MOVING_MS
    return long_g, lat_g, fwd, left, moving


def compute(accl, grav, cori, gps_t, gps_x, gps_y, gps_speed, segment_bounds=None,
            no_fix_share=None, footage_s=None):
    """Build the vehicle-frame g series from the raw IMU + GPS trajectory.

    THE TWO INPUT FAMILIES ARE NOT ON ONE CLOCK, and this function joins them BY LABEL. The IMU
    arrays carry the camera's media stamps; `gps_t` is the GPS9 TRUE-clock (telemetry) axis
    `studio/load.py` builds, which runs ~27 ppm slower (`studio/media_clock.py`) — up to 0.097 s
    (0060) / 0.167 s (0062) apart at the end of the two D24 recordings. The join is deliberate and
    MEASURED, not an oversight: #303 put the g series against the product's own path reference and
    read +0.011 / −0.047 s joined by label against −0.399 / −0.404 s joined through the PICTURE map
    (`Session.media_clock`, which carries the GPS lag), so crossing that map here would misalign
    what is currently aligned (it would have moved a CORNERS
    grip cell by up to 38.8 points). The ACCL content arrives late WITH the GPS; the stamps do not.

    Inputs:
      accl: (Na,4) [t, x, y, z]  accelerometer m/s^2 (native ACCL element order), MEDIA clock
      grav: (Ng,4) [t, x, y, z]  gravity unit vector (native GRAV element order), MEDIA clock
      cori: (Nc,5) [t, w, x, y, z] camera-orientation quaternion, MEDIA clock
      gps_t, gps_x, gps_y: GPS trajectory time (TELEMETRY axis) + local-metre east/north
      gps_speed: GPS speed (m/s) aligned to gps_t
      segment_bounds: optional list of (t_start, t_end) spans, one per chapter. CORI's world yaw
        resets each chapter, so the CORI-plane->ENU alignment MUST be fit independently per
        chapter; None = a single global fit.
      no_fix_share: the share of the recording in which the RECEIVER had no usable fix (the
        loader's quality strip: seconds with no fix or every fix rejected) — what decides the
        partial-GPS path (PARTIAL_GPS_MIN_SHARE). None = judge it off the trace given here, for a
        caller with no strip (a test handing in arrays).
      footage_s: the length `no_fix_share` is a share of (the strip's span); None = the IMU's.

    Returns a GMeter. If the IMU is missing, its axes do not line up (`axis_check`), or the
    cross-check shows the ACCL is unusable, the GPS-derived g is used instead (source/axis/cross
    say so) — we never ship a garbage meter.
    """
    gps_t = np.asarray(gps_t, float)
    if len(gps_t) >= 4:
        long_gps, lat_gps, fwd, left, moving = _gps_derived_g(
            gps_t, np.asarray(gps_x, float), np.asarray(gps_y, float),
            np.asarray(gps_speed, float))
    else:
        long_gps = lat_gps = fwd = left = moving = None

    have_imu = (accl is not None and len(accl) > 10
                and grav is not None and len(grav) > 4
                and cori is not None and len(cori) > 4)

    if not have_imu:
        # No IMU (e.g. an older GoPro): fall back to the GPS-derived g as the live signal.
        if long_gps is None:
            return _empty()
        return _resample_gps_only(gps_t, long_gps, lat_gps)

    accl = np.asarray(accl, float)
    grav = np.asarray(grav, float)
    cori = np.asarray(cori, float)
    ta = accl[:, 0]

    # THE AXIS GATE, BEFORE ANY OF THE TRANSFORM RUNS. A wrong element frame is the one error the
    # per-chapter yaw/handedness fit downstream cannot absorb and the correlation cannot see, so it
    # is measured on the two raw streams and refused here rather than fitted around.
    axis = axis_check(accl, grav)
    if axis is not None and not axis.ok:
        _log.warning("%s IMU g refused; %s.", axis.summary(),
                     "using GPS-derived g" if long_gps is not None else "no g-meter")
        if long_gps is None:
            gm = _empty()
            gm.axis = axis
            return gm
        gm = _resample_gps_only(gps_t, long_gps, lat_gps)
        gm.axis = axis
        return gm

    h1, h2 = _horizontal_accel(accl, grav, cori, ta)

    # Per-chapter alignment: CORI's world yaw resets each chapter, so fit the CORI-plane->ENU
    # rotation independently on each segment, then stitch the aligned g back together.
    if segment_bounds is None:
        segment_bounds = [(ta[0], ta[-1] + 1.0)]

    long_g = np.zeros_like(ta)
    lat_g = np.zeros_like(ta)
    crosses = []
    # PARTIAL GPS (see PARTIAL_GPS_MIN_SHARE): decided once for the recording. `covered` is None
    # on every other recording, and then nothing below differs from what it always did. On the
    # partial path `said` collects the cross-check computed only where both instruments exist;
    # `crosses` stays main's, and main's alone decides which g the meter shows.
    covered = None
    said = []
    share = 0.0
    if long_gps is not None and len(ta) > 1:
        cov = _gps_covered(ta, gps_t)
        share = 1.0 - float(np.mean(cov)) if no_fix_share is None else float(no_fix_share)
        if share > PARTIAL_GPS_MIN_SHARE:
            covered = cov
    fwd_a = left_a = None
    if fwd is not None:
        fwd_a = np.column_stack([np.interp(ta, gps_t, fwd[:, 0]),
                                 np.interp(ta, gps_t, fwd[:, 1])])
        left_a = np.column_stack([-fwd_a[:, 1], fwd_a[:, 0]])

    for (t0, t1) in segment_bounds:
        seg = (ta >= t0) & (ta < t1)
        if not np.any(seg):
            continue
        R, reflect, cross = (np.eye(2), False, None)
        have_ref = long_gps is not None and moving is not None
        seg_g = ((gps_t >= t0) & (gps_t < t1)) if have_ref else None
        # The five GPS reference series are None together (fewer than 4 fixes) or not at all, and
        # `cross` is set only here, where they exist. The `is not None` runs below spell that
        # invariant out name by name, which is what pyright can narrow on; they change no path.
        if (seg_g is not None and long_gps is not None and lat_gps is not None
                and fwd is not None and left is not None and moving is not None
                and np.any(moving & seg_g)):
            R, reflect, cross = _fit_segment(
                ta[seg], h1[seg], h2[seg], gps_t[seg_g],
                long_gps[seg_g], lat_gps[seg_g], fwd[seg_g], left[seg_g],
                moving[seg_g])
        P = np.column_stack([h1[seg], h2[seg]]) / G
        if reflect:
            P = np.column_stack([P[:, 0], -P[:, 1]])
        P_enu = P @ R.T
        # Undo the CORI gyro's yaw drift WITHIN this chapter (see the _YAW_* constants). Without
        # this the single fit above is only right near the drift's midpoint; the first and last
        # laps come out rotated by 60-110 deg, which is what shrank the lateral g the driver reads
        # by cos(error) and eventually inverted it.
        if (cross is not None and seg_g is not None and long_gps is not None
                and lat_gps is not None and fwd is not None and left is not None
                and moving is not None):
            drift = _yaw_drift_correction(
                ta[seg], P_enu, gps_t[seg_g], long_gps[seg_g], lat_gps[seg_g],
                fwd[seg_g], left[seg_g], moving[seg_g])
            if drift is not None:
                P_enu = _rotate(P_enu, drift)
                # Report the yaw this chapter actually used at its midpoint, drift included.
                cross.align_yaw_deg += float(np.degrees(drift[len(drift) // 2]))
        if fwd_a is not None and left_a is not None:  # None together
            long_g[seg] = np.sum(P_enu * fwd_a[seg], axis=1)
            lat_g[seg] = np.sum(P_enu * left_a[seg], axis=1)
        else:
            long_g[seg], lat_g[seg] = P_enu[:, 0], P_enu[:, 1]
        # Re-derive the trust verdict from the CORRECTED series: the pre-correction correlation was
        # averaged over a chapter whose ends were badly rotated, so it understated a good mount and
        # its reported rms described a signal nobody ever sees.
        if (cross is not None and fwd_a is not None and long_gps is not None
                and lat_gps is not None and moving is not None):
            ref_long = np.interp(ta[seg], gps_t, long_gps)
            ref_lat = np.interp(ta[seg], gps_t, lat_gps)
            mv = np.interp(ta[seg], gps_t, moving.astype(float)) > 0.5
            fixed = _cross_check(long_g[seg], lat_g[seg], ref_long, ref_lat, mv,
                                 cross.align_yaw_deg, reflect)
            if covered is not None:
                # Only where BOTH instruments exist. A chapter with under 10 such samples says
                # nothing (its fit-time cross counts GPS fixes, not IMU samples).
                here = _cross_check(long_g[seg], lat_g[seg], ref_long, ref_lat,
                                    mv & covered[seg], cross.align_yaw_deg, reflect)
                if here is not None:
                    said.append(here)
            cross = fixed if fixed is not None else cross
        if cross is not None:
            crosses.append(cross)

    cross = _merge_crosses(crosses)
    times, lat_g, long_g = _resample(ta, lat_g, long_g)

    # WHICH g IS SHOWN is main's decision, on main's whole-recording cross-check, on every path.
    use_gps = cross is not None and not cross.ok and long_gps is not None
    shown, coverage = cross, None
    if covered is not None:
        # WHAT IS SAID about the accelerometer: the check where both exist, or none at all below
        # the floor (CROSS_CHECK_MIN_OVERLAP_S).
        rate = (len(ta) - 1) / max(float(ta[-1] - ta[0]), 1e-9)
        here = _merge_crosses(said)
        moving_s = (here.n if here is not None else 0) / rate
        judged = moving_s >= CROSS_CHECK_MIN_OVERLAP_S
        shown = here if judged else None
        coverage = GpsCoverage(
            footage_s=float(footage_s) if footage_s else float(ta[-1] - ta[0]),
            no_fix_share=share, moving_s=float(moving_s), judged=judged,
            explains_source=bool(use_gps and (shown is None or shown.ok)))

    if use_gps:
        gm = _resample_gps_only(gps_t, long_gps, lat_gps)
        gm.cross = shown
        gm.source = "gps"
        gm.axis = axis
        gm.coverage = coverage
        return gm
    # The dial/overlay longitudinal: the GPS speed derivative on the output grid, smoothed (the IMU
    # forward axis is vibration-inflated). Lateral keeps the IMU. None if there's no GPS trajectory.
    long_g_gps = None
    if len(gps_t) >= 4:
        spd_kmh = np.interp(times, gps_t, np.asarray(gps_speed, float) * 3.6)
        w = max(int(round(LONG_SMOOTH_S * OUTPUT_HZ)), 1)
        long_g_gps = boxcar(speed_long_g(spd_kmh, times), w)
    return GMeter(times=times, lat_g=lat_g, long_g=long_g, cross=shown, source="accl",
                  long_g_gps=long_g_gps, axis=axis, coverage=coverage)


def _horizontal_accel(accl, grav, cori, ta):
    """ACCL -> linear (gravity removed) -> CORI-world -> horizontal plane. Returns the two
    in-plane components (h1,h2) in m/s^2 at the ACCL times `ta` (lightly low-passed). The plane
    is perpendicular to the constant world-gravity direction; its in-plane yaw is arbitrary
    (resolved per-chapter against GPS by the caller)."""
    A = accl[:, 1:4]
    # gravity unit vector in the ACCL frame (GRAV permuted onto ACCL's axes)
    gperm = np.column_stack([np.interp(ta, grav[:, 0], grav[:, 1 + GRAV_PERM[i]]) for i in range(3)])
    gperm = _norm_rows(gperm)
    lin = A - G * gperm                                  # linear (gravity-removed) accel
    lin_p = np.column_stack([lin[:, GRAV_PERM[i]] for i in range(3)])    # to CORI axis order
    g_p = gperm[:, list(GRAV_PERM)]                                       # gravity in CORI axis order

    qw = np.interp(ta, cori[:, 0], cori[:, 1])
    qx = np.interp(ta, cori[:, 0], cori[:, 2])
    qy = np.interp(ta, cori[:, 0], cori[:, 3])
    qz = np.interp(ta, cori[:, 0], cori[:, 4])
    qn = np.sqrt(qw**2 + qx**2 + qy**2 + qz**2)
    qn[qn == 0] = 1.0
    qw, qx, qy, qz = qw / qn, qx / qn, qy / qn, qz / qn
    if _CORI_CONJUGATE:
        qx, qy, qz = -qx, -qy, -qz

    lin_world = _quat_rotate_world(qw, qx, qy, qz, lin_p)
    g_world = _quat_rotate_world(qw, qx, qy, qz, g_p)
    gdir = g_world.mean(axis=0)
    gdir = gdir / np.linalg.norm(gdir)                   # constant world-down (validated)

    horiz = lin_world - (lin_world @ gdir)[:, None] * gdir
    e1 = np.cross(gdir, [1.0, 0.0, 0.0])
    if np.linalg.norm(e1) < 1e-3:
        e1 = np.cross(gdir, [0.0, 1.0, 0.0])
    e1 = e1 / np.linalg.norm(e1)
    e2 = np.cross(gdir, e1)
    e2 = e2 / np.linalg.norm(e2)
    lp_w = max(int(LAT_SMOOTH_S * len(ta) / max(ta[-1] - ta[0], 1e-6)), 1)
    return boxcar(horiz @ e1, lp_w), boxcar(horiz @ e2, lp_w)


def _fit_segment(ta, h1, h2, gps_t, long_gps, lat_gps, fwd, left, moving):
    """Fit one CORI-plane->ENU rotation (+ optional handedness flip) via Procrustes on the
    moving samples of a single chapter, and build that chapter's cross-check. Returns
    (R, reflect, CrossCheck|None)."""
    h1g = np.interp(gps_t, ta, h1) / G
    h2g = np.interp(gps_t, ta, h2) / G
    a_gps_world = long_gps[:, None] * fwd + lat_gps[:, None] * left  # ENU (g)
    m = moving & np.isfinite(h1g) & np.isfinite(h2g)
    if np.sum(m) < 10:
        return np.eye(2), False, None
    P = np.column_stack([h1g, h2g])

    best = None
    for s in (1, -1):
        Ps = np.column_stack([P[m, 0], s * P[m, 1]])
        H = Ps.T @ a_gps_world[m]
        U, _, Vt = np.linalg.svd(H)
        R = Vt.T @ U.T
        pred = Ps @ R.T
        along = np.sum(pred * fwd[m], axis=1)
        lat = np.sum(pred * left[m], axis=1)
        ca = _corr(along, long_gps[m])
        cl = _corr(lat, lat_gps[m])
        score = ca + cl
        if best is None or score > best[0]:
            best = (score, s, R, ca, cl, along, lat)

    _, s, R, ca, cl, along, lat = best
    reflect = (s == -1)
    yaw = float(np.degrees(np.arctan2(R[1, 0], R[0, 0])))
    lat_rms_accl = float(np.sqrt(np.mean(lat**2)))
    lat_rms_gps = float(np.sqrt(np.mean(lat_gps[m]**2)))
    cross = CrossCheck(
        n=int(np.sum(m)), lat_corr=float(cl), long_corr=float(ca),
        lat_rms_accl=lat_rms_accl, lat_rms_gps=lat_rms_gps,
        long_rms_accl=float(np.sqrt(np.mean(along**2))),
        long_rms_gps=float(np.sqrt(np.mean(long_gps[m]**2))),
        align_yaw_deg=yaw, align_reflect=reflect,
        ok=_verdict(cl, lat_rms_accl, lat_rms_gps))
    return R, reflect, cross


def _fit_yaw(A, B, weights):
    """Best-fit rotation angle (radians) taking the 2-D vectors `A` onto `B`, sample-weighted.

    Weighted Procrustes restricted to a pure rotation — the mount is rigid, so only the angle is
    free (a free scale would silently absorb a genuinely mis-scaled axis). Weighting exists because
    the IMU's FORWARD axis is vibration-dominated garbage (r~0.1-0.3): left unweighted its noise
    dominates the least squares and drags the angle off the true mount yaw."""
    wa = A * weights[:, None]
    h = wa.T @ (B * weights[:, None])
    u, _s, vt = np.linalg.svd(h)
    r = vt.T @ u.T
    return float(np.arctan2(r[1, 0], r[0, 0]))


def _yaw_drift_correction(ta, p_enu, gps_t, long_gps, lat_gps, fwd, left, moving):
    """Per-sample residual yaw (radians) undoing the CORI gyro drift across one chapter.

    Fits the leftover rotation between the chapter-aligned IMU vector and the GPS-derived one in
    overlapping windows (see _YAW_WIN_S), then interpolates the unwrapped angle onto `ta`. Windows
    without enough moving samples or without real cornering are dropped — their angle comes from
    the neighbours the interpolation spans. Returns None when too few windows survive, in which
    case the caller keeps the single whole-chapter fit.

    Note the interpolation is over TIME, not sample index, so a GPS gap can't skew the ramp."""
    if len(gps_t) < 2:
        return None
    a_imu = np.column_stack([np.interp(gps_t, ta, p_enu[:, 0]),
                             np.interp(gps_t, ta, p_enu[:, 1])])
    a_gps = long_gps[:, None] * fwd + lat_gps[:, None] * left
    centres, angles = [], []
    t_first, t_last = float(gps_t[0]), float(gps_t[-1])
    starts = np.arange(t_first, max(t_last - _YAW_WIN_S, t_first) + _YAW_HOP_S, _YAW_HOP_S)
    for t0 in starts:
        win = moving & (gps_t >= t0) & (gps_t < t0 + _YAW_WIN_S)
        n = int(np.sum(win))
        if n < _YAW_MIN_SAMPLES:
            continue
        lat_w = lat_gps[win]
        if float(np.sqrt(np.mean(lat_w**2))) < _YAW_MIN_LAT_RMS:
            continue          # a straight/parade stint pins nothing down
        b = a_gps[win] * np.abs(lat_w)[:, None]
        sv = np.linalg.svd(b, compute_uv=False)
        if sv[0] <= 0 or sv[1] / sv[0] < _YAW_MIN_COND:
            continue          # near-collinear: no rotation is determined (see _YAW_MIN_COND)
        centres.append(float(np.mean(gps_t[win])))
        angles.append(_fit_yaw(a_imu[win], a_gps[win], np.abs(lat_w)))
    if len(centres) < _YAW_MIN_WINDOWS:
        return None
    order = np.argsort(centres)
    centres = np.asarray(centres)[order]
    # Unwrap before interpolating: consecutive fits can straddle +-pi mid-drift, and a naive
    # interpolation across that seam would sweep the correction the wrong way round the circle.
    angles = np.unwrap(np.asarray(angles)[order])
    theta = np.interp(ta, centres, angles)
    # Linear EXTRAPOLATION past the first/last window CENTRE. np.interp clamps there, which would
    # freeze the correction across the half-window at each end of the chapter — i.e. the first and
    # last laps, precisely where the accumulated drift is largest (measured: it left ~20 deg on the
    # table). The drift is a gyro bias integrating, so continuing the end slope is the right model.
    for mask, i0, i1 in ((ta < centres[0], 0, 1), (ta > centres[-1], -1, -2)):
        if not np.any(mask):
            continue
        span = centres[i0] - centres[i1]
        if abs(span) < 1e-9:
            continue
        slope = (angles[i0] - angles[i1]) / span
        theta[mask] = angles[i0] + slope * (ta[mask] - centres[i0])
    return theta


def _rotate(p, theta):
    """Rotate each row of the (n,2) array `p` by its own angle `theta[i]` (radians)."""
    c, s = np.cos(theta), np.sin(theta)
    return np.column_stack([c * p[:, 0] - s * p[:, 1], s * p[:, 0] + c * p[:, 1]])


def _cross_check(along, lat, long_gps, lat_gps, moving, yaw_deg, reflect):
    """The IMU-vs-GPS trust verdict, built from the FINAL aligned series (post drift correction) so
    the reported correlations describe the g the app actually shows."""
    m = moving & np.isfinite(along) & np.isfinite(lat)
    if int(np.sum(m)) < 10:
        return None
    cl = _corr(lat[m], lat_gps[m])
    ca = _corr(along[m], long_gps[m])
    lat_rms_accl = float(np.sqrt(np.mean(lat[m]**2)))
    lat_rms_gps = float(np.sqrt(np.mean(lat_gps[m]**2)))
    return CrossCheck(
        n=int(np.sum(m)), lat_corr=float(cl), long_corr=float(ca),
        lat_rms_accl=lat_rms_accl, lat_rms_gps=lat_rms_gps,
        long_rms_accl=float(np.sqrt(np.mean(along[m]**2))),
        long_rms_gps=float(np.sqrt(np.mean(long_gps[m]**2))),
        align_yaw_deg=float(yaw_deg), align_reflect=bool(reflect),
        ok=_verdict(cl, lat_rms_accl, lat_rms_gps))


def _merge_crosses(crosses):
    """Combine per-chapter cross-checks (sample-count-weighted correlations + RMS). `ok` keys off
    the WHOLE recording's weighted lateral correlation AND weighted lateral gain, so one weak
    chapter can't condemn it — and no chapter can hide a mis-scaled channel behind a good r."""
    crosses = [c for c in crosses if c is not None and c.n > 0]
    if not crosses:
        return None
    n = sum(c.n for c in crosses)
    wl = sum(c.lat_corr * c.n for c in crosses) / n
    wa = sum(c.long_corr * c.n for c in crosses) / n
    def wrms(attr):
        return float(np.sqrt(sum(getattr(c, attr)**2 * c.n for c in crosses) / n))
    lat_rms_accl, lat_rms_gps = wrms("lat_rms_accl"), wrms("lat_rms_gps")
    # report the first chapter's alignment as representative (per-chapter yaw differs)
    return CrossCheck(
        n=n, lat_corr=float(wl), long_corr=float(wa),
        lat_rms_accl=lat_rms_accl, lat_rms_gps=lat_rms_gps,
        long_rms_accl=wrms("long_rms_accl"), long_rms_gps=wrms("long_rms_gps"),
        align_yaw_deg=crosses[0].align_yaw_deg, align_reflect=crosses[0].align_reflect,
        ok=_verdict(wl, lat_rms_accl, lat_rms_gps))


def _corr(a, b):
    if len(a) < 2 or np.std(a) < 1e-9 or np.std(b) < 1e-9:
        return 0.0
    return float(np.corrcoef(a, b)[0, 1])


def _resample(t, lat_g, long_g):
    """Resample a per-sample g signal to the uniform output rate, on the same media clock."""
    t = np.asarray(t, float)
    if len(t) < 2:
        return t, np.asarray(lat_g, float), np.asarray(long_g, float)
    out_t = np.arange(t[0], t[-1], 1.0 / OUTPUT_HZ)
    return out_t, np.interp(out_t, t, lat_g), np.interp(out_t, t, long_g)


def _resample_gps_only(gps_t, long_gps, lat_gps):
    """Build a GMeter from the GPS-derived g alone (IMU absent or rejected)."""
    t, lat_g, long_g = _resample(gps_t, lat_gps, long_gps)
    return GMeter(times=t, lat_g=lat_g, long_g=long_g, cross=None, source="gps")
