"""Tests for studio.driving (F5): brake events, coasting spans, per-corner grip utilization,
and the distribution-derived thresholds — all on SYNTHETIC g traces (no media file, fast,
deterministic), plus the Session wiring + the offscreen UI overlays.

Why synthetic: the real cross-check (the ACCL-derived brake onsets vs the independent GPS
speed-derivative method, on the recording) is validated by the orchestrator on the D24 files
and reported in the PR; these unit tests instead pin the pure detection math — a known brake
pulse is found at the right place, a flat-throttle stretch yields NONE, coasting is classified
where g is at the floor, the grip fraction is in (0,1] and ranks with corner load, and the
thresholds track the synthetic distribution — so a regression is caught without a 12 GB file.

Run: python tests/test_driving.py
"""
import os
import sys
from types import SimpleNamespace

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import _footage  # noqa: E402

from studio import driving as D  # noqa: E402
from studio._signal import MAX_LONG_G, G, boxcar, speed_long_g  # noqa: E402


# --------------------------------------------------------------- synthetic g traces
def _lap_trace(n=1000, dur=20.0, total_dist=400.0):
    """A uniform (dist, elapsed) lap: elapsed 0..dur, odometer 0..total_dist, both monotonic.
    Constant speed keeps dist linear in time so a brake placed at a sample index lands at a
    known distance/time — the detection assertions read those back."""
    elapsed = np.linspace(0.0, dur, n)
    dist = np.linspace(0.0, total_dist, n)
    return dist, elapsed


# Detection tests pass an EXPLICIT theta_b (0.20 g) so the brake-DETECTION logic is isolated
# from the threshold-DERIVATION logic (tested separately below) — the way the real pipeline
# splits the two (Session derives once, brake_events takes the threshold).
THETA_B = 0.20


def test_speed_long_g_survives_run_seam_duplicate_timestamp():
    """A run/chapter seam clamps the time axis monotonic (load._gps9_times -> maximum.accumulate),
    leaving a duplicated instant (dt == 0). speed_long_g must not divide that into NaN — else the
    brake / coast / grip channels near the seam silently vanish (the sibling gmeter.py GPS path
    already guards it). Also pins the NO-OP on clean input so the golden gate stays byte-identical."""
    n = 60
    speed = np.full(n, 100.0)                     # km/h cruise
    speed[30:45] = np.linspace(100.0, 55.0, 15)   # a real brake straddling the seam below

    # (a) clean strictly-increasing axis -> byte-identical to the raw np.gradient path (the guard
    # branch never fires), so this fix cannot move any golden-swept value on clean data.
    t = np.linspace(0.0, 6.0, n)
    raw = np.clip(np.gradient(np.asarray(speed, float) / 3.6, t) / G, -MAX_LONG_G, MAX_LONG_G)
    np.testing.assert_array_equal(speed_long_g(speed, t), raw)

    # (b) a duplicated seam timestamp (dt == 0 at 36->37) -> every sample finite, never NaN.
    t_seam = t.copy()
    t_seam[37:] -= (t_seam[37] - t_seam[36])      # clamp sample 37 onto 36's instant (one dt == 0)
    assert (np.diff(t_seam) <= 0).any()           # the anomaly the fix must survive is present
    out = speed_long_g(speed, t_seam)
    assert np.isfinite(out).all(), out[~np.isfinite(out)]

    # (c) end-to-end: the seam-straddling brake is still detected (the buggy NaN dropped it to 0).
    dist = np.linspace(0.0, 300.0, n)
    events = D.brake_events(dist, t_seam, out, 0.15)
    assert len(events) >= 1, "seam-straddling brake must survive the dt==0 guard"
    print(f"ok speed_long_g: clean no-op + seam all-finite + {len(events)} brake across the seam")


def test_known_brake_pulse_is_detected():
    """A single rectangular brake pulse (long_g = -0.4 g over a known index window) is detected
    as exactly one event at the right onset distance/time, with the right peak decel + duration,
    and NO event on the same trace with the brake removed (flat throttle)."""
    dist, elapsed = _lap_trace()
    n = len(dist)
    g = np.zeros(n)
    g[400:520] = -0.4  # a brake from index 400..519 (~0.4 g, above the 0.20 g threshold)
    events = D.brake_events(dist, elapsed, g, THETA_B)
    assert len(events) == 1, events
    e = events[0]
    # onset distance/time: index 400 of 1000 over 400 m / 20 s -> ~160 m, ~8 s (within smoothing).
    assert abs(e.onset_dist - 160.0) < 5.0, e.onset_dist
    assert abs(e.onset_time - 8.0) < 0.2, e.onset_time
    assert abs(e.peak_decel - 0.4) < 0.02, e.peak_decel
    # duration ~ 120 samples over 20 s / 1000 = ~2.4 s.
    assert abs(e.duration - 2.4) < 0.2, e.duration

    # Flat throttle (no brake): zero false positives.
    flat = np.full(n, 0.05)  # gentle steady accel, never below -theta_b
    assert D.brake_events(dist, elapsed, flat, THETA_B) == []
    print(f"ok brake: 1 event @ {events[0].onset_dist:.0f} m, "
          f"peak {events[0].peak_decel:.2f} g; flat throttle -> 0")


def test_brake_hysteresis_merges_one_zone():
    """A brake with a brief mid-zone ripple back toward zero (but staying in the lo band) stays
    ONE event (Schmitt-trigger hysteresis), not two — the headline reason for the lo/hi split.
    The ripple (-0.13 g) sits between theta_b*RELEASE_RATIO (0.07) and theta_b (0.20), so it
    must NOT release the event."""
    dist, elapsed = _lap_trace()
    n = len(dist)
    g = np.zeros(n)
    g[400:520] = -0.4
    g[455:465] = -0.13  # toward release but still inside the lo (release) band -> one event
    events = D.brake_events(dist, elapsed, g, THETA_B)
    assert len(events) == 1, [(e.onset_dist, e.duration) for e in events]
    print(f"ok hysteresis: ripple kept one zone (dur {events[0].duration:.2f} s)")


def test_short_blip_is_rejected():
    """A brake shorter than MIN_BRAKE_S is dropped as noise (a 2-sample spike)."""
    dist, elapsed = _lap_trace()
    n = len(dist)
    g = np.zeros(n)
    g[500:502] = -0.5  # ~0.04 s at 50 Hz-ish — below MIN_BRAKE_S
    assert D.brake_events(dist, elapsed, g, THETA_B) == []
    print("ok short blip rejected")


def test_trail_brake_merges_to_one_point():
    """One braking maneuver split by the hysteresis (hard brake -> ease above the release band, no
    throttle -> re-brake, close together) fuses to ONE event at the FIRST onset (the brake point)."""
    dist, elapsed = _lap_trace()
    n = len(dist)
    g = np.zeros(n)
    g[200:260] = -0.45             # threshold brake
    g[260:280] = -0.03             # ease (above release band -theta_b*0.35 -> splits the raw event)
    g[280:340] = -0.30             # re-brake, ~8 m later (well within MERGE_TROUGH_GAP_M)
    events = D.brake_events(dist, elapsed, g, THETA_B)
    assert len(events) == 1, [(e.onset_dist, e.peak_decel) for e in events]
    assert abs(events[0].onset_dist - dist[200]) < 5.0, events[0].onset_dist  # onset = first hard decel
    assert abs(events[0].peak_decel - 0.45) < 0.02, events[0].peak_decel       # peak = deepest sub-phase
    print(f"ok merge: trail-brake fused to 1 @ {events[0].onset_dist:.0f} m, peak {events[0].peak_decel:.2f} g")


def test_seam_blip_does_not_anchor_merged_onset():
    """M11: a sub-MIN_BRAKE_S lead-in blip (a start/finish-seam graze where the smoothed long-g just
    kisses -theta_b for a sample or two) must NOT set the merged event's onset. The blip still folds
    into the following real brake (one event), but the reported onset is the SUSTAINED brake's onset,
    not the noise on the S/F line. Regression for the misplaced first-brake glyph ~22 m too early."""
    # Fine sampling so a 2-sample blip is genuinely << MIN_BRAKE_S (0.25 s) while the real brake is
    # comfortably above it. 3000 samples over 30 s -> 0.01 s/sample.
    dist, elapsed = _lap_trace(n=3000, dur=30.0, total_dist=1000.0)
    n = len(dist)
    g = np.zeros(n)
    # The seam blip: 2 samples grazing just past -theta_b, right at the S/F line (~1 m in).
    g[3:5] = -0.22
    # The real T1 brake ~75 m in, well within MERGE_TROUGH_GAP_M of the blip so they FUSE into one
    # group — the blip must not drag the onset back onto the S/F line.
    g[225:340] = -0.45
    events = D.brake_events(dist, elapsed, g, THETA_B)
    assert len(events) == 1, [(e.onset_dist, e.duration) for e in events]
    e = events[0]
    # onset must land on the SUSTAINED brake (~index 225 -> 75 m), NOT the seam blip (~1 m).
    assert abs(e.onset_dist - dist[225]) < 5.0, e.onset_dist
    assert e.onset_dist > 50.0, f"onset must not sit on the S/F seam blip, got {e.onset_dist:.1f} m"
    assert abs(e.peak_decel - 0.45) < 0.02, e.peak_decel
    # A blip with NO following sustained brake is simply dropped (the merged-span floor).
    g_blip = np.zeros(n)
    g_blip[3:5] = -0.30
    assert D.brake_events(dist, elapsed, g_blip, THETA_B) == []
    print(f"ok M11: seam blip folded in but onset anchored on the real brake @ {e.onset_dist:.0f} m")


def test_a_string_of_blips_with_no_sustained_brake_is_not_a_brake_event():
    """D2: a merged group with NO sustained sub-fragment (none of its own fragments lasts
    MIN_BRAKE_S) is not a brake event, however far apart its blips are spread.

    MIN_BRAKE_S used to gate only the MERGED span, blip to blip with the coasts included, so four
    single-sample blips over 0.6 s were one event whose onset was the first blip. On four real
    recordings that was 5.0-7.4 % of events, 70 of 73 in no independently defined braking zone,
    and 61 of 1,121 per-corner brake points. When such a string came after the corner's real brake
    it was the LAST onset in the corner's window, so `lap_brake_points` read the brake point off it.

    On the 10 Hz lap grid every recording has, so SMOOTH_S is the no-op it is in the app."""
    dist, elapsed = _lap_trace(n=300, dur=30.0, total_dist=1000.0)   # 0.1 s, 3.3 m a sample
    blips = [122, 124, 126, 128]
    g = np.zeros(len(dist))
    g[100:110] = -0.40            # the real brake: 1.0 s, one sustained fragment, at 333 m
    g[blips] = -0.40              # 43 m on, past MERGE_TROUGH_GAP_M: each blip one sample past -theta_b
    frags = D._brake_fragments(g, THETA_B)                       # the detector's own fragments
    assert len(frags) == 1 + len(blips), frags
    assert all(elapsed[j1] - elapsed[j0] < D.MIN_BRAKE_S for j0, j1 in frags[1:]), frags
    assert elapsed[blips[-1]] - elapsed[blips[0]] >= D.MIN_BRAKE_S   # ...but their SPAN is not short
    assert dist[blips[0]] - dist[109] > D.MERGE_TROUGH_GAP_M        # ...and they do not merge back
    events = D.brake_events(dist, elapsed, g, THETA_B)
    assert [round(e.onset_dist, 1) for e in events] == [round(dist[100], 1)], (
        f"a blip string after the real brake became an event of its own, and the LAST onset a "
        f"corner's window holds: {[(round(e.onset_dist, 1), round(e.duration, 2)) for e in events]}")
    # Alone, the same string is nothing at all.
    g_alone = np.zeros(len(dist))
    g_alone[blips] = -0.40
    assert D.brake_events(dist, elapsed, g_alone, THETA_B) == []
    # Blips INSIDE a real maneuver still fold into it: they extend its release, never its onset.
    g_trail = g.copy()
    g_trail[[112, 114]] = -0.40   # within MERGE_TROUGH_GAP_M of the brake's release
    trail = D.brake_events(dist, elapsed, g_trail, THETA_B)
    assert abs(trail[0].onset_dist - dist[100]) < 1e-9, trail
    assert abs(trail[0].duration - (elapsed[114] - elapsed[100])) < 1e-9, trail
    print(f"ok D2: blip string dropped; the real brake @ {events[0].onset_dist:.0f} m is the only "
          f"event, and blips inside it still extend it to {trail[0].duration:.1f} s")


def test_chicane_throttle_squirt_stays_two():
    """Two genuine brake points with a clear hard re-throttle between them (a chicane) stay TWO —
    the throttle-sign safety (smoothed g above +MERGE_ACCEL_G) blocks the merge."""
    dist, elapsed = _lap_trace()
    n = len(dist)
    g = np.zeros(n)
    g[200:260] = -0.40
    g[260:300] = 0.60              # a clear throttle squirt (> MERGE_ACCEL_G=0.50)
    g[300:360] = -0.40
    events = D.brake_events(dist, elapsed, g, THETA_B)
    assert len(events) == 2, [(e.onset_dist) for e in events]
    print("ok merge: chicane with a throttle squirt stayed 2 points")


def test_corner_guard_blocks_back_to_back_corners():
    """Two brakes close together with NO throttle between (distance gate alone would merge) stay
    TWO when they sit in DIFFERENT corner windows — the block-only corner guard."""
    dist, elapsed = _lap_trace()
    n = len(dist)
    g = np.zeros(n)
    g[200:240] = -0.40            # onset ~80 m
    g[250:290] = -0.40            # onset ~100 m, ~8 m of coast between, no throttle
    windows = [(70.0, 95.0), (96.0, 120.0)]  # the two onsets fall in different corners
    merged = D.brake_events(dist, elapsed, g, THETA_B)                       # no guard -> merges
    guarded = D.brake_events(dist, elapsed, g, THETA_B, corner_windows=windows)
    assert len(merged) == 1, "without the guard the close no-throttle pair should merge"
    assert len(guarded) == 2, "the corner guard must keep two distinct corners separate"
    print("ok merge: corner guard kept back-to-back corners separate (1 -> 2 with windows)")


def test_corner_guard_inert_outside_windows():
    """Two close no-throttle brakes OUTSIDE all corner windows still merge — the guard never wrongly
    blocks (the out-of-window fail-safe; regression for the guard-hole)."""
    dist, elapsed = _lap_trace()
    n = len(dist)
    g = np.zeros(n)
    g[200:240] = -0.40
    g[250:290] = -0.40
    far = [(1000.0, 1100.0)]  # both onsets are outside this window -> guard inert
    events = D.brake_events(dist, elapsed, g, THETA_B, corner_windows=far)
    assert len(events) == 1, "out-of-window events must be decided by the gates, not blocked"
    print("ok merge: guard inert outside windows (close pair still merged)")


def test_distance_keeps_far_brakes_separate():
    """Two brakes far apart (more than MERGE_TROUGH_GAP_M of coast) stay TWO on distance alone."""
    dist, elapsed = _lap_trace()
    n = len(dist)
    g = np.zeros(n)
    g[100:160] = -0.40
    g[400:460] = -0.40   # ~96 m later, far beyond MERGE_TROUGH_GAP_M
    events = D.brake_events(dist, elapsed, g, THETA_B)
    assert len(events) == 2, [(e.onset_dist) for e in events]
    print("ok merge: far-apart brakes stayed separate on the distance cut")


def test_coasting_classification():
    """Coasting is the off-power band: DECELERATING from drag (COAST_DRAG_MIN < decel < theta_b)
    while moving — NOT where the kart is braking or accelerating."""
    dist, elapsed = _lap_trace(n=1000, dur=20.0)
    n = len(dist)
    long_g = np.zeros(n)
    speed = np.full(n, 60.0)
    # Segment A [100:300): genuine coast (gentle ~0.06 g decel, below the brake threshold).
    long_g[100:300] = -0.06
    # Segment B [400:600): braking (decel 0.4 g, above theta_b) -> not coast.
    long_g[400:600] = -0.4
    # Segment C [700:900): accelerating (long_g +0.2) -> not coast (not decelerating).
    long_g[700:900] = 0.2
    th = D.derive_thresholds(long_g, speed)
    spans = D.coasting_spans(dist, elapsed, speed, long_g, th.theta_b)
    covered = np.zeros(n, dtype=bool)
    for s in spans:
        covered |= (dist >= s.start_dist) & (dist <= s.end_dist)
    a_mid, b_mid, c_mid = int(0.5 * (100 + 300)), int(0.5 * (400 + 600)), int(0.5 * (700 + 900))
    assert covered[a_mid], "coast segment A not detected"
    assert not covered[b_mid], "braking misclassified as coast"
    assert not covered[c_mid], "acceleration misclassified as coast"
    print(f"ok coasting: {len(spans)} span(s); A coast, B brake, C accel correctly separated")


def test_coast_rejects_steady_pull():
    """A steady mild ACCEL (speed climbing) is not coasting — coast requires the car to be
    decelerating off-power, not on the throttle."""
    dist, elapsed = _lap_trace(n=1000, dur=20.0)
    n = len(dist)
    long_g = np.full(n, 0.05)   # mild but real acceleration (positive longitudinal g)
    speed = np.linspace(40.0, 80.0, n)
    th = D.derive_thresholds(long_g, speed)
    spans = D.coasting_spans(dist, elapsed, speed, long_g, th.theta_b)
    assert spans == [], [(s.start_dist, s.duration) for s in spans]
    print("ok coast: a steady mild pull (accelerating) is not coasting")


def test_coast_window_is_wider_than_the_brake_window_at_10hz():
    """The two pre-threshold windows are deliberately different sizes, and on the 10 Hz GPS9 lap
    grid the app actually runs on, ONE of them must survive `_win`'s rounding.

    This is the anti-regression for a whole class of bug this module has already shipped once:
    SMOOTH_S is declared as a boxcar and rounds to a single sample at 10 Hz, so `boxcar` returns
    the array untouched — a filter that is documented, imported and inert. That is the RIGHT
    answer for a brake onset (a step, which a centred boxcar smears) and the wrong one for the
    coast band (sustained membership of a corridor narrower than the signal's own noise), so the
    coast test asserts a real multi-sample window while the brake test pins the no-op."""
    _, elapsed = _lap_trace(n=700, dur=69.9)      # a ~70 s kart lap at the real 10 Hz fix rate
    assert abs(float(np.median(np.diff(elapsed))) - 0.1) < 1e-6
    assert D._coast_window(elapsed) >= 2, "the coast band must be smoothed on a 10 Hz lap grid"
    assert D._smooth_window(elapsed) == 1, "the brake onset must NOT be smoothed on that grid"
    print(f"ok windows: coast {D._coast_window(elapsed)} samples vs brake "
          f"{D._smooth_window(elapsed)} at 10 Hz")


def test_coast_survives_gps_speed_noise():
    """A REAL coast, sampled at 10 Hz with the GPS Doppler noise the fixes actually carry, must
    still be reported — and the unfiltered series is what fails that.

    The defect this pins is entirely a noise phenomenon, which is why no noise-free fixture can
    see it: the band is only theta_b - COAST_DRAG_MIN wide (0.13 g, asserted below) and the speed
    noise measured on the D24 recordings (sigma_v ~ 0.14-0.17 m/s) turns into ~0.10-0.12 g on the
    10 Hz derivative, so a sample sitting dead centre in the band leaves it on noise alone about
    half the time. The truth here is a 4 s off-power coast at a drag-like 0.10 g; the assertion is
    that the shipped detector recovers most of it and that the same detector on the bare series
    does not."""
    rng = np.random.default_rng(11)
    n, dur = 700, 69.9                            # 10 Hz, a lap-length trace
    dist, elapsed = _lap_trace(n=n, dur=dur, total_dist=1000.0)
    speed = np.full(n, 70.0)                      # km/h, on the throttle at a steady speed
    coast = slice(300, 341)                       # 4.0 s off power
    # 0.10 g of drag decel integrated onto the speed trace, then held at the lower speed.
    dv = 0.10 * G * 3.6 * np.arange(coast.stop - coast.start) * (dur / (n - 1))
    speed[coast] -= dv
    speed[coast.stop:] -= dv[-1]
    clean = speed.copy()
    speed = speed + rng.normal(0.0, 0.16 * 3.6, n)   # sigma_v = 0.16 m/s, the measured GPS noise
    th = D.derive_thresholds(speed_long_g(clean, elapsed), clean)
    truth = float(elapsed[coast.stop - 1] - elapsed[coast.start])
    assert abs((th.theta_b - D.COAST_DRAG_MIN) - 0.13) < 5e-3, "the band width the docstring cites"

    spans = D.coasting_spans(dist, elapsed, speed, speed_long_g(speed, elapsed), th.theta_b)
    found = sum(s.duration for s in spans)
    assert found >= 0.6 * truth, f"the {truth:.1f} s coast came back as {found:.1f} s: {spans}"

    # The same detector with the window rounded away (the pre-fix arithmetic) loses most of it.
    saved = D.COAST_SMOOTH_S
    try:
        D.COAST_SMOOTH_S = 0.10                   # -> 1 sample at 10 Hz -> boxcar is a no-op
        bare = D.coasting_spans(dist, elapsed, speed, speed_long_g(speed, elapsed), th.theta_b)
    finally:
        D.COAST_SMOOTH_S = saved
    bare_s = sum(s.duration for s in bare)
    assert bare_s < 0.5 * found, ("the unfiltered series is supposed to shatter this coast; it "
                                  f"returned {bare_s:.1f} s against {found:.1f} s")
    print(f"ok coast noise: {truth:.1f} s of coast -> {found:.1f} s smoothed, "
          f"{bare_s:.1f} s unfiltered")


def test_coast_instrument_states_window_minimum_and_band():
    """Every coasting number leaves the app with the three settings that produced it. They move
    the answer by more than 6x on one recording, so a bare "2.8 s" is not a disclosed number."""
    sentence = D.coast_instrument(0.163)
    for token in (f"{D.COAST_SMOOTH_S:.2f}", f"{D.MIN_COAST_S:.2f}", f"{D.COAST_DRAG_MIN:.2f}",
                  "0.163"):
        assert token in sentence, f"{token!r} missing from: {sentence}"
    # It is also the second half of the load-time threshold line, so one print discloses both
    # instruments this module builds off the one series.
    th = D.derive_thresholds(np.full(50, -0.3), np.full(50, 60.0))
    assert D.coast_instrument(th.theta_b) in th.describe()
    print(f"ok disclosure: {sentence}")


# ------------------------------------------------------------------- braking TIME (LOOK-2)
def _brake_tail_lap(n_apps=1, noise_ms=0.0, seed=0):
    """A 10 Hz lap built from KNOWN decelerations: per application a 0.15 s ramp to 0.55 g, 1.2 s
    held, a 0.4 s trail to 0.20 g, then a LIGHT TAIL of 0.10 g — lift-off, between the release
    (theta_b * RELEASE_RATIO = 0.056 g at a 0.16 g floor) and theta_b — for 4 s, then power.
    Returns (dist, elapsed, speed_kmh, truth_s, decel_s): truth is the time the noise-free profile
    is at or past 0.16 g, decel the time it decelerates at all. `noise_ms` is Gaussian speed noise
    (the fixes' own is 0.11-0.17 m/s)."""
    fine = 0.001
    segs = [(0.0, 0.0, 3.0)]
    for _ in range(n_apps):
        segs += [(0.0, -0.55, 0.15), (-0.55, -0.55, 1.2), (-0.55, -0.20, 0.40),
                 (-0.20, -0.10, 0.10), (-0.10, -0.10, 4.0), (-0.10, 0.25, 0.30),
                 (0.25, 0.25, 4.5), (0.25, 0.0, 0.3), (0.0, 0.0, 2.0)]
    a = np.concatenate([np.linspace(g0, g1, int(round(secs / fine)), endpoint=False)
                        for g0, g1, secs in segs])
    v = 20.0 + np.cumsum(a * G) * fine
    k = np.arange(0, len(a), 100)                       # the per-lap GPS9 grid, 10 Hz
    elapsed = k * fine
    vs = v[k] + np.random.default_rng(seed).normal(0.0, noise_ms, len(k))
    dist = np.concatenate([[0.0], np.cumsum(0.5 * (vs[1:] + vs[:-1]) * np.diff(elapsed))])
    return (dist, elapsed, vs * 3.6, float(np.sum(a <= -D.BRAKE_G_FLOOR) * fine),
            float(np.sum(a < 0.0) * fine))


def test_brake_time_counts_the_application_not_its_lift_off_tail():
    """`driving.brake_time` is the time AT OR PAST theta_b inside the events, not their length.

    The fixture's one application is at or past 0.16 g for 1.75 s and is followed by 4 s of 0.10 g
    lift-off, which the release hysteresis holds the event open through: the event spans 5.8 s,
    which is what the Stats page summed until LOOK-2. The events themselves are only read."""
    dist, elapsed, kmh, truth, _decel = _brake_tail_lap()
    g = speed_long_g(kmh, elapsed)
    events = D.brake_events(dist, elapsed, g, D.BRAKE_G_FLOOR)
    assert len(events) == 1 and events[0].duration > truth + 3.0, (
        f"premise: one event, held open through the tail: {events}")
    secs = D.brake_time(elapsed, g, D.BRAKE_G_FLOOR, events)
    assert abs(secs - truth) <= 0.15, (
        f"{secs:.2f} s on the brakes for an application at/past theta_b for {truth:.2f} s "
        f"(the event spans {events[0].duration:.2f} s)")
    assert secs <= events[0].duration
    assert D.brake_time(elapsed, g, D.BRAKE_G_FLOOR, []) == 0.0
    assert D.brake_events(dist, elapsed, g, D.BRAKE_G_FLOOR) == events   # onsets untouched
    print(f"ok brake time: {secs:.2f} s (truth {truth:.2f} s, event span {events[0].duration:.2f} s)")


def test_brake_time_on_is_brake_time_and_clips_to_a_window():
    """K: `brake_time_on` over the lap's `brake_on` indicator IS `brake_time` (bit for bit) — the
    coaching rows read the same quantity as the Stats page, clipped to a corner's window — and a
    clip counts only what lies inside it, the two sides of a cut adding back to the whole."""
    dist, elapsed, kmh, _truth, _decel = _brake_tail_lap(n_apps=2, noise_ms=0.12, seed=3)
    g = speed_long_g(kmh, elapsed)
    events = D.brake_events(dist, elapsed, g, D.BRAKE_G_FLOOR)
    on = D.brake_on(elapsed, g, D.BRAKE_G_FLOOR)
    whole = D.brake_time(elapsed, g, D.BRAKE_G_FLOOR, events)
    assert D.brake_time_on(elapsed, on, events) == whole, (D.brake_time_on(elapsed, on, events), whole)
    cut = events[0].onset_time + 0.37 * events[0].duration          # between two samples
    head = D.brake_time_on(elapsed, on, events, t_to=cut)
    tail = D.brake_time_on(elapsed, on, events, t_from=cut)
    assert 0.0 < head < whole and 0.0 < tail < whole and abs(head + tail - whole) < 1e-9, (head, tail, whole)
    assert D.brake_time_on(elapsed, on, events, t_from=elapsed[-1] + 1.0) == 0.0
    print(f"ok brake_time_on: {whole:.3f} s whole = {head:.3f} + {tail:.3f} s across a cut")


def test_brake_time_holds_under_gps_speed_noise():
    """WHY THE COAST WINDOW (see the block above driving.brake_time): at-or-past-theta_b is band
    membership, and the bare 10 Hz derivative's noise flickers a 0.10 g tail across a 0.16 g
    threshold. Six applications with 4 s tails, speed noise 0.15 m/s, three seeds: on the
    COAST_SMOOTH_S series the answer is within 20 % of the truth (measured +4-13 %); the same count
    on the bare series reads +42-48 %, and the event span +143-167 %."""
    for seed in range(3):
        dist, elapsed, kmh, truth, _decel = _brake_tail_lap(n_apps=6, noise_ms=0.15, seed=seed)
        g = speed_long_g(kmh, elapsed)
        events = D.brake_events(dist, elapsed, g, D.BRAKE_G_FLOOR)
        secs = D.brake_time(elapsed, g, D.BRAKE_G_FLOOR, events)
        assert abs(secs - truth) / truth < 0.20, (
            f"seed {seed}: {secs:.2f} s on the brakes against a truth of {truth:.2f} s "
            f"({len(events)} events spanning {sum(e.duration for e in events):.2f} s)")
    print(f"ok brake time under noise: last seed {secs:.2f} s vs truth {truth:.2f} s")


def test_brake_throttle_intensity_band():
    """D3: the synthetic brake/throttle band maps the SAME speed-derived long-g to a bounded
    [-1,1] pedal intensity — hard brake -> strongly negative, on-power -> positive, cruise/
    sub-floor lift -> ~0, clipped to the envelope, length == the lap."""
    dist, elapsed = _lap_trace(n=1000, dur=20.0)
    n = len(dist)
    g = np.zeros(n)
    g[300:420] = -0.40           # hard brake (above theta_b) -> strong negative
    g[600:720] = 0.30            # clear acceleration -> positive throttle
    g[800:880] = -0.10           # lift/engine braking, never past theta_b: no detector fragment -> 0
    inten = D.brake_throttle_intensity(elapsed, g, THETA_B)
    assert len(inten) == n, len(inten)
    assert inten.min() >= -1.0 and inten.max() <= 1.0, (inten.min(), inten.max())
    assert inten[360] < -0.8, inten[360]                      # mid brake reads ~full brake
    assert inten[660] > 0.4, inten[660]                       # mid throttle reads positive
    assert abs(inten[0]) < 1e-9                               # cruise is zero
    assert abs(inten[840]) < 1e-9, inten[840]                 # a lift below the floor is not a brake
    # A brake DEEPER than theta_b still clips to -1 (the envelope), never beyond.
    deep = np.zeros(n)
    deep[300:420] = -1.5
    assert D.brake_throttle_intensity(elapsed, deep, THETA_B).min() == -1.0
    # No g signal (theta_b <= 0) -> all zeros.
    assert np.all(D.brake_throttle_intensity(elapsed, g, 0.0) == 0.0)
    print("ok brake/throttle band: hard brake strong-, on-power +, lift/cruise 0, clipped to [-1,1]")


def _pedal_lap():
    """A 10 Hz lap (the real lap grid, so SMOOTH_S is the no-op it is on the footage) at 25 m/s,
    with theta_b = 0.16 g — the value all four recordings on this machine derive. Three stretches:

      * ONE braking zone, 100..129, at 0.45 g with three single-sample dips the bare 10 Hz
        derivative's ~0.1 g of noise produces inside a real zone: to 0.10 and 0.12 g (under
        theta_b, above the detector's 0.056 g release) and to 0.17 g (above theta_b, under the old
        band's 0.18 g floor). A 0.4 s lift at 0.08 g leads into it (96..99) and a 0.3 s 0.07 g
        release trails it (130..132): decel the detector's Schmitt fragment reaches into, and the
        coast channel's own band (COAST_DRAG_MIN..theta_b);
      * a one-sample 0.30 g noise spike in a cruise at 200 — shorter than MIN_BRAKE_S;
      * two 1.0 s brake applications, 250..259 and 265..274, with a 0.5 s (12.5 m) coast between
        them that decelerates at only 0.02 g. The detector's maneuver merge fuses them into ONE
        event (the coast is under MERGE_TROUGH_GAP_M), but nobody is braking in that gap."""
    n = 400
    elapsed = np.arange(n) * 0.1
    dist = np.arange(n) * 2.5
    g = np.zeros(n)
    g[96:100] = -0.08
    g[100:130] = -0.45
    g[108], g[115], g[121] = -0.10, -0.12, -0.17
    g[130:133] = -0.07
    g[200] = -0.30
    g[250:260] = -0.40
    g[260:265] = -0.02
    g[265:275] = -0.40
    g[320:340] = 0.30            # on power
    return dist, elapsed, g, 0.16


def _runs(mask):
    m = np.asarray(mask, bool).astype(int)
    d = np.diff(np.r_[0, m, 0])
    return [(int(a), int(b))
            for a, b in zip(np.flatnonzero(d == 1), np.flatnonzero(d == -1) - 1, strict=True)]


def test_pedal_band_paints_one_braking_zone_as_one_piece():
    """D1: the band's brake half is the brake DETECTOR'S own braking — each of its Schmitt fragments
    (enter below -theta_b, release above -theta_b*RELEASE_RATIO) that lasts MIN_BRAKE_S, painted at
    full from its first sample past -theta_b to its last.

    It used to threshold each bare 10 Hz sample at BRAKE_INTENSITY_FLOOR (0.18 g) with no
    hysteresis, so the derivative's own noise cut one zone into pieces: on the four recordings on
    this machine 36-50 % of independently-defined braking zones painted as 2+ pieces (5.8-12.9 %
    now), and the band painted 21-38 brake runs a lap for 7-12 zones, 69-80 % of them shorter than
    5 m. The floor also sat ABOVE theta_b (0.18 vs 0.16), so a sample the detector counts as braking
    read 0.

    Four claims: the zone paints as ONE piece; its lift lead-in and release tail do not (the
    fragment reaches into them, and painting them cost precision against every reference tried); a
    noise spike shorter than MIN_BRAKE_S paints nothing; and a coast the detector's maneuver MERGE
    bridges is NOT painted — that one refuses "hold the band over each detected event", which
    painted brake for 1.3-4.3 s a lap while the kart was ACCELERATING."""
    dist, elapsed, g, theta = _pedal_lap()
    band = D.brake_throttle_intensity(elapsed, g, theta)
    brake = band < 0

    zone = _runs(brake[90:140])
    assert zone == [(10, 39)], (
        f"the braking zone 100..129 painted as {len(zone)} piece(s) "
        f"{[(a + 90, b + 90) for a, b in zone]} — one zone is one piece, from its first sample past "
        f"-theta_b to its last; values {band[94:134].round(2).tolist()}")
    assert not brake[195:206].any(), (
        f"a 0.1 s noise spike painted brake at {np.flatnonzero(brake[195:206]) + 195} — shorter than "
        f"MIN_BRAKE_S ({D.MIN_BRAKE_S} s), it is not a brake application")

    events = D.brake_events(dist, elapsed, g, theta)
    merged = [e for e in events if 250 * 2.5 - 1 <= e.onset_dist <= 250 * 2.5 + 1]
    assert len(merged) == 1 and merged[0].onset_time + merged[0].duration >= elapsed[274] - 1e-9, (
        f"the fixture must make the detector MERGE the two applications across the coast: {events}")
    assert not brake[260:265].any(), (
        f"the band painted brake over the coast the maneuver merge bridged: {band[258:267].round(2)}")
    assert _runs(brake[245:280]) == [(5, 14), (20, 29)], _runs(brake[245:280])

    # Binary brake half, proportional throttle half: the throttle is untouched by the fix.
    assert set(np.unique(band[brake]).tolist()) == {-1.0}, np.unique(band[brake])
    assert np.allclose(band[320:340], 0.30 / D.THROTTLE_ENV_G), band[320:340]
    # The band and the glyphs are one detector: every painted run lies inside a detected event, and
    # each event's red starts at its first sample past -theta_b (its glyph sits at the fragment's
    # lead-in, which the band leaves to the coast channel).
    inside = np.zeros(len(g), bool)
    for e in events:
        span = (elapsed >= e.onset_time - 1e-9) & (elapsed <= e.onset_time + e.duration + 1e-9)
        inside |= span
        first_past = int(np.flatnonzero(span & (g < -theta))[0])
        assert brake[first_past] and not brake[span & (elapsed < elapsed[first_past])].any(), (
            f"the event at {e.onset_time:.1f} s: red must open at its first sample past -theta_b "
            f"({elapsed[first_past]:.1f} s)")
    assert [round(e.onset_time, 1) for e in events] == [9.6, 25.0], events
    assert not (brake & ~inside).any(), np.flatnonzero(brake & ~inside)
    print(f"ok pedal band: one zone one piece, tails / spike / merged coast unpainted ({events})")


# A braking zone defined WITHOUT the band or the detector, for the real-footage check below: a run
# where the SMOOTHED speed decelerates past a physical brake application for long enough to lose
# speed. 0.5 s takes the 10 Hz derivative's ~0.1 g of noise down to ~0.03 g, so the reference does
# not flicker the way the old band did; it has no hysteresis and no merge, so it favours neither the
# old band nor the new one. The D1 PR swept 0.3/0.5/0.7 s x 0.12/0.16/0.20 g: every setting ranks
# the two the same way.
_REF_SMOOTH_S, _REF_DECEL_G, _REF_MIN_S, _REF_MIN_DV_KMH = 0.5, 0.16, 0.3, 2.0


def _reference_braking_zones(elapsed, speed_kmh):
    """(mask, [(i0, i1)], smoothed long-g) of the reference braking zones on one lap."""
    elapsed = np.asarray(elapsed, float)
    speed_kmh = np.asarray(speed_kmh, float)
    g_ref = speed_long_g(boxcar(speed_kmh, D._win(elapsed, _REF_SMOOTH_S)), elapsed)
    zones = [(a, b) for a, b in _runs(g_ref < -_REF_DECEL_G)
             if elapsed[b] - elapsed[a] >= _REF_MIN_S
             and np.ptp(speed_kmh[a:b + 1]) >= _REF_MIN_DV_KMH]
    mask = np.zeros(len(elapsed), bool)
    for a, b in zones:
        mask[a:b + 1] = True
    return mask, zones, g_ref


def test_pedal_band_holds_each_braking_zone_whole():
    """D1 on a REAL recording (`PACER_GOLDEN_MP4`, chapters expanded): the band the chart draws and
    the map's Line: Pedal paints (`driving.lap_brake_throttle`) holds each braking zone whole,
    judged against braking zones defined without it (`_reference_braking_zones`), on every valid
    lap. The recording's folder is snapshotted (size + mtime) and must be unchanged afterwards.

    Each bound sits between what the old per-sample band and this one measured on the four
    recordings on this machine (Sandown 3h 0064, SD 0068, SD 0065, MK 0067 — old | new):
      * zones painted as 2+ pieces     36.5-50.0 %  |  5.8-12.9 %    -> under 20 %
      * zone samples painted (recall)  83.6-86.2 %  | 91.9-94.6 %    -> at least 89 %
      * brake painted while the smoothed speed RISES  0.23-0.46 | 0.00-0.02 s a lap -> under 0.1 s
    and two hold by construction: every painted brake sample lies inside a detected brake event
    (the glyphs'), and the brake half is binary.

    D2 adds the converse: every detected brake event (every glyph, and every event a brake point
    can be read off) holds painted brake. Before D2, 25 / 17 / 15 / 16 events on those four
    recordings held none — strings of blips with no fragment lasting MIN_BRAKE_S, 70 of the 73 in
    no reference zone — and a corner's brake point was read off 61 of them."""
    from studio import chapters
    from studio.session import Session

    path = _footage.recording()
    files = chapters.discover_siblings(path)
    folder = os.path.dirname(os.path.abspath(files[0]))

    def state():
        return {f: (os.stat(os.path.join(folder, f)).st_size,
                    os.stat(os.path.join(folder, f)).st_mtime_ns)
                for f in sorted(os.listdir(folder)) if not f.startswith(".")}

    before = state()
    session = Session.load(files)
    assert state() == before, f"a file in {folder} changed during the load"
    ids = session.valid_lap_ids()
    assert ids, "no valid laps"
    pieces, tp, fn, rising_s, outside, unpainted, n_events = [], 0.0, 0.0, 0.0, [], [], 0
    for lid in ids:
        dists, elapsed, band = session.driving.lap_brake_throttle(lid)
        assert band is not None, f"lap {lid}: no band"
        ch = session.lap_channels(lid)
        n = len(band)
        assert np.allclose(ch["dist_m"][:n], dists), f"lap {lid}: the band is not on the lap's grid"
        brake = band < 0
        assert not brake.any() or set(np.unique(band[brake]).tolist()) == {-1.0}, (
            f"lap {lid}: brake levels {np.unique(band[brake])}")
        inside = np.zeros(n, bool)
        for e in session.driving.lap_brake_events(lid):
            span = (elapsed >= e.onset_time - 1e-9) & (elapsed <= e.onset_time + e.duration + 1e-9)
            inside |= span
            n_events += 1
            if not brake[span].any():
                unpainted.append((lid, round(e.onset_dist, 1)))
        outside += [(lid, round(float(d), 1)) for d in dists[brake & ~inside]]
        zmask, zones, g_ref = _reference_braking_zones(elapsed, ch["speed_kmh"][:n])
        runs = _runs(brake)
        pieces += [sum(1 for a, b in runs if b >= z0 and a <= z1) for z0, z1 in zones]
        dt = np.gradient(elapsed)
        tp += float(dt[brake & zmask].sum())
        fn += float(dt[~brake & zmask].sum())
        rising_s += float(dt[brake & (g_ref > 0)].sum())
    assert state() == before, f"a file in {folder} changed during the check"
    pieces = np.asarray(pieces)
    frag = float((pieces >= 2).mean())
    recall = tp / (tp + fn)
    rising = rising_s / len(ids)
    summary = (f"{len(pieces)} zones over {len(ids)} laps of {os.path.basename(files[0])} "
               f"(+{len(files) - 1} chapters): {100 * frag:.1f} % in 2+ pieces, recall "
               f"{100 * recall:.1f} %, {rising:.3f} s a lap painted while accelerating, "
               f"{len(outside)} brake samples outside every detected event, {len(unpainted)} of "
               f"{n_events} detected events holding no painted brake")
    assert frag < 0.20, f"the band breaks braking zones into pieces: {summary}"
    assert recall >= 0.89, f"the band leaves braking unpainted: {summary}"
    assert rising < 0.10, f"the band paints brake while the kart accelerates: {summary}"
    assert not outside, f"brake painted where no glyph's event is: {summary}; (lap, m) {outside[:8]}"
    assert not unpainted, (f"brake events (glyphs, brake points) where the band paints no brake at "
                           f"all: {summary}; (lap, onset m) {unpainted[:8]}")
    print(f"test_pedal_band_holds_each_braking_zone_whole: {summary}")


def test_corner_grip_math():
    """Grip utilization = median(|g|) in each window / the SESSION envelope, clamped to
    [0, CORNER_GRIP_CLIP]; higher in the harder corner; an empty window -> 0; a corner AT the
    envelope reads ~1.0 (the honest "at the limit"); a corner well past it clamps at the ceiling."""
    n = 600
    dist = np.linspace(0.0, 600.0, n)
    long_g = np.zeros(n)
    lat_g = np.zeros(n)
    # Corner 1 [100:200): |g| ~ 0.3 ; Corner 2 [300:400): |g| ~ 0.6.
    lat_g[100:200] = 0.3
    lat_g[300:400] = 0.6
    windows = [(dist[100], dist[199]), (dist[300], dist[399]), (590.0, 600.0)]
    env = 0.6  # the session grip envelope (passed in, not this lap's own peak)
    grip = D.corner_grip(dist, long_g, lat_g, windows, env)
    assert len(grip) == 3
    assert abs(grip[0] - 0.5) < 1e-6, grip[0]   # 0.3 / 0.6
    assert abs(grip[1] - 1.0) < 1e-6, grip[1]   # 0.6 / 0.6 (AT the envelope -> honest ~100%)
    assert grip[2] == 0.0                         # empty window
    # HONESTY: a corner just at/over the robust-p98 envelope is NOT capped at a misleading 1.0 — the
    # ceiling is CORNER_GRIP_CLIP (>1) so the value can read "at the limit" (~100%) and a hair over.
    over = D.corner_grip(dist, long_g, lat_g, [(dist[300], dist[399])], 0.3)  # 0.6/0.3 = 2.0
    assert over == [D.CORNER_GRIP_CLIP] and D.CORNER_GRIP_CLIP > 1.0, over
    # A corner driven exactly AT the envelope reads ~1.0 (no longer pre-capped below it).
    at_limit = D.corner_grip(dist, long_g, lat_g, [(dist[300], dist[399])], 0.6)
    assert abs(at_limit[0] - 1.0) < 1e-9, at_limit
    # The cross-lap win: the SAME corner driven slower (less g) reads LOWER against the SAME
    # session envelope — lap-self-normalization (the old metric) could not show this.
    slow = lat_g.copy()
    slow[300:400] = 0.4
    g_fast = D.corner_grip(dist, long_g, lat_g, [(dist[300], dist[399])], env)[0]
    g_slow = D.corner_grip(dist, long_g, slow, [(dist[300], dist[399])], env)[0]
    assert g_slow < g_fast, (g_slow, g_fast)
    print(f"ok grip: 0.3->{grip[0]:.2f}, 0.6->{grip[1]:.2f} (clamped), empty 0, slower corner lower")


def test_grip_envelope_is_session_robust_and_floored():
    """grip_envelope = p98 of combined g over MOVING samples, floored — robust to a lone IMU spike
    and to a session that never loaded the tyres."""
    n = 2000
    rng = np.random.default_rng(1)
    long_g = rng.normal(0.0, 0.2, n)
    lat_g = rng.normal(0.0, 0.5, n)
    speed = np.full(n, 60.0)
    env = D.grip_envelope(long_g, lat_g, speed)
    assert abs(env - np.percentile(np.hypot(long_g, lat_g), D.GRIP_ENV_PCT)) < 1e-9
    long_g[0] = 50.0  # a single huge spike must NOT blow up the envelope (p98, not max)
    assert D.grip_envelope(long_g, lat_g, speed) < 5.0
    calm = np.full(n, 0.01)  # a calm session floors out
    assert D.grip_envelope(calm, calm, speed) == D.GRIP_ENV_FLOOR
    print(f"ok grip envelope: p98 robust max = {env:.2f} g, spike-proof, floored when calm")


def test_grip_utilization_per_sample():
    """D5: per-sample utilization = hypot(lat,long)/envelope, clipped to [0, GRIP_UTIL_CLIP].
    A sample AT the envelope reads ~1.0; below reads <1; way above clips; non-finite -> NaN."""
    env = 1.0
    # lat-only samples (long = 0) at fractions/above the envelope.
    lat = np.array([0.0, 0.5, 1.0, 1.5, 10.0])
    lon = np.zeros_like(lat)
    util = D.grip_utilization(lat, lon, env)
    assert util[0] == 0.0
    assert abs(util[1] - 0.5) < 1e-9          # 0.5 / 1.0 -> grip left UNUSED
    assert abs(util[2] - 1.0) < 1e-9          # AT the envelope -> ~1.0 (on the limit)
    assert abs(util[3] - 1.2) < 1e-9          # 1.5 clipped to GRIP_UTIL_CLIP
    assert util[4] == D.GRIP_UTIL_CLIP        # a huge transient clamps, never blows up the scale
    # combined magnitude: a (lat, long) at the envelope on the circle reads ~1.0.
    on = D.grip_utilization([0.6], [0.8], 1.0)  # hypot = 1.0
    assert abs(on[0] - 1.0) < 1e-9
    print(f"ok grip util: 0.5->{util[1]:.2f} (unused), 1.0->{util[2]:.2f} (limit), "
          f"clipped at {D.GRIP_UTIL_CLIP}")


def test_grip_utilization_floored_divisor_and_nan():
    """A tiny/zero envelope is FLOORED to GRIP_ENV_FLOOR (mirror corner_grip) so a low-load session
    can't make a divisor that inflates utilization to infinity; non-finite inputs pass through NaN
    so the map skips those segments."""
    lat = np.array([0.3, 0.3])
    lon = np.array([0.0, 0.0])
    # envelope below the floor must be replaced by the floor (0.3) -> util == 1.0, not blown up.
    util = D.grip_utilization(lat, lon, 1e-6)
    assert abs(util[0] - (0.3 / D.GRIP_ENV_FLOOR)) < 1e-9 and util[0] <= D.GRIP_UTIL_CLIP
    # NaN / inf in either axis -> NaN (skipped by the map's bucketize).
    nan_util = D.grip_utilization([0.5, np.nan, 0.5], [0.0, 0.0, np.inf], 1.0)
    assert not np.isfinite(nan_util[1]) and not np.isfinite(nan_util[2])
    assert np.isfinite(nan_util[0])
    # mismatched lengths align to the shorter input.
    assert len(D.grip_utilization([0.1, 0.2, 0.3], [0.0, 0.0], 1.0)) == 2
    print(f"ok grip util: floored divisor (env<{D.GRIP_ENV_FLOOR} -> floor), NaN passthrough")


def test_thresholds_physical_and_floored():
    """theta_b is PHYSICAL: a low percentile of the session's braking-only decel, clamped to
    [BRAKE_G_FLOOR, BRAKE_G_CEIL] so the same brake reads consistently and a no-braking session
    can't manufacture events. The distribution mimics the measured D24 shape (braking 0.2..0.8 g)."""
    n = 4000
    rng = np.random.default_rng(0)
    long_g = np.abs(rng.normal(0.0, 0.15, n))        # accel/coast bulk (positive-ish, near 0)
    brake_idx = rng.choice(n, size=int(0.35 * n), replace=False)
    long_g[brake_idx] = -rng.uniform(0.2, 0.8, len(brake_idx))
    speed = np.full(n, 60.0)
    th = D.derive_thresholds(long_g, speed)
    decel = np.maximum(-long_g, 0.0)
    braking = decel[decel > D.BRAKE_SAMPLE_FLOOR]
    expected = float(np.clip(np.percentile(braking, D.BRAKE_ADAPT_PCT),
                             D.BRAKE_G_FLOOR, D.BRAKE_G_CEIL))
    assert abs(th.theta_b - expected) < 1e-9, (th.theta_b, expected)
    assert D.BRAKE_G_FLOOR <= th.theta_b <= D.BRAKE_G_CEIL, th.theta_b
    # A session with NO braking: theta_b floors out, so brake detection finds nothing.
    calm = np.abs(rng.normal(0.0, 0.02, n))  # all (mild) accel, never braking
    th_calm = D.derive_thresholds(calm, speed)
    assert th_calm.theta_b == D.BRAKE_G_FLOOR, th_calm.theta_b
    dist, elapsed = _lap_trace(n=n, dur=40.0)
    assert D.brake_events(dist, elapsed, -calm, th_calm.theta_b) == []
    print(f"ok thresholds: theta_b={th.theta_b:.3f} g (physical, clamped); "
          f"calm session floors to {D.BRAKE_G_FLOOR} -> 0 events")


# ------------------------------------------------------- D4 braking-point optimizer (physics)
def test_optimal_brake_distance_exact_known_case():
    """d = (v_entry^2 - v_apex^2) / (2*a_max), SI units. A known case: 30 -> 20 m/s at 5 m/s^2
    needs (900 - 400) / 10 = 50 m."""
    d = D.optimal_brake_distance(30.0, 20.0, 5.0)
    assert d is not None and abs(d - 50.0) < 1e-9, d
    # symmetric textbook check: 40 -> 0 m/s at 8 m/s^2 -> 1600/16 = 100 m
    assert abs(D.optimal_brake_distance(40.0, 0.0, 8.0) - 100.0) < 1e-9
    print(f"ok D4 physics: 30->20 m/s @ 5 m/s^2 = {d:.1f} m (exact)")


def test_optimal_brake_distance_guards():
    """v_apex >= v_entry (no braking needed) -> None; a_max <= 0 (no demonstrated braking) -> None;
    equal speeds -> None (d would be 0)."""
    assert D.optimal_brake_distance(20.0, 25.0, 5.0) is None  # apex faster than entry
    assert D.optimal_brake_distance(20.0, 20.0, 5.0) is None  # equal -> no braking
    assert D.optimal_brake_distance(30.0, 20.0, 0.0) is None  # no a_max
    assert D.optimal_brake_distance(30.0, 20.0, -1.0) is None  # negative a_max
    print("ok D4 physics: guards (apex>=entry, a_max<=0) -> None")


def test_optimal_brake_distance_hill_compensation():
    """Elevation Phase 2: a_eff = a_max + G·sin(gradient). gradient=0 is byte-identical to the
    flat-ground formula (the default + all existing 3-arg callers); uphill (gravity aids braking)
    SHORTENS d, downhill LENGTHENS it — checked against the closed form with a hand-computed a_eff."""
    v_e, v_a, a_max = 30.0, 15.0, 9.0
    flat = D.optimal_brake_distance(v_e, v_a, a_max)
    # (a) gradient=0 == the flat-ground formula, byte-identical
    assert D.optimal_brake_distance(v_e, v_a, a_max, 0.0) == flat == (v_e**2 - v_a**2) / (2 * a_max)
    theta = float(np.radians(6.0))
    # (b) uphill: a_eff = a_max + G·sinθ > a_max -> shorter d, matching the closed form
    up = D.optimal_brake_distance(v_e, v_a, a_max, theta)
    assert abs(up - (v_e**2 - v_a**2) / (2 * (a_max + G * np.sin(theta)))) < 1e-9
    assert up < flat
    # (c) downhill: a_eff < a_max -> longer d
    down = D.optimal_brake_distance(v_e, v_a, a_max, -theta)
    assert abs(down - (v_e**2 - v_a**2) / (2 * (a_max - G * np.sin(theta)))) < 1e-9
    assert down > flat
    # (d) a downhill steep enough to cancel the demonstrated decel -> a_eff <= 0 -> None (undefined)
    assert D.optimal_brake_distance(v_e, v_a, 0.5, float(np.radians(-90.0))) is None
    print(f"ok hill braking: flat={flat:.1f} m, uphill={up:.1f} < flat < downhill={down:.1f}")


def test_estimate_a_max_percentile_and_floor():
    """a_max = the AMAX_PCT percentile of the per-event peak decels (g), floored — the session's
    DEMONSTRATED peak braking, not the detection threshold."""
    peaks = [0.40, 0.45, 0.50, 0.55, 0.60, 0.65, 0.70, 0.75, 0.80, 0.90]
    expected = max(float(np.percentile(peaks, D.AMAX_PCT)), D.AMAX_FLOOR_G)
    assert abs(D.estimate_a_max(peaks) - expected) < 1e-9, D.estimate_a_max(peaks)
    # a TIMID session (all tiny decels) floors out so the braking distance can't blow up.
    assert D.estimate_a_max([0.05, 0.08, 0.10]) == D.AMAX_FLOOR_G
    # empty / no braking -> the floor (no division by ~0).
    assert D.estimate_a_max([]) == D.AMAX_FLOOR_G
    # non-finite / non-positive peaks are ignored, not poisoning the percentile.
    assert abs(D.estimate_a_max([np.nan, 0.0, -0.3, 0.6, 0.7]) - max(
        float(np.percentile([0.6, 0.7], D.AMAX_PCT)), D.AMAX_FLOOR_G)) < 1e-9
    print(f"ok D4 a_max: p{D.AMAX_PCT:.0f} of peaks (floored {D.AMAX_FLOOR_G}); timid floors out")


def test_brake_point_metres_later_sign():
    """metres_later = optimal - actual, positive when the driver can brake LATER. With a_max derived
    from the demonstrated peaks, an optimum AHEAD of the actual onset is a positive metres-later."""
    # demonstrated a_max from a hard session: p90 of these is well above the floor.
    a_max_g = D.estimate_a_max([0.8, 0.85, 0.9, 0.95, 1.0])
    a_max_ms2 = a_max_g * G
    v_entry, v_apex = 30.0, 18.0  # m/s
    d = D.optimal_brake_distance(v_entry, v_apex, a_max_ms2)
    apex_dist = 200.0
    optimal = apex_dist - d
    # driver braked 10 m BEFORE the optimum -> can brake ~10 m later (positive).
    actual_early = optimal - 10.0
    assert (optimal - actual_early) > 0
    # driver braked 10 m AFTER the optimum -> should brake earlier (negative).
    actual_late = optimal + 10.0
    assert (optimal - actual_late) < 0
    print(f"ok D4 sign: a_max {a_max_g:.2f} g, d={d:.1f} m, early=+later late=-later")


# ------------------------------------------------------------------- Session wiring
def _bare_driving_session():
    """A bare Session (tests/_synthetic idiom) with one straight lap + a seeded g-meter that
    brakes mid-lap, and the driving-channel + corner caches reset through the F1 services."""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from _synthetic import bare_session, reset_corner_caches, reset_driving_caches

    from studio import gmeter

    s = bare_session(valid=[0], best=0)
    n = 600
    times = 100.0 + np.linspace(0.0, 12.0, n)
    dists = np.linspace(0.0, 300.0, n)
    # Brake/coast now read the SPEED-derived longitudinal (not the IMU), so the synthetic must
    # move the speed: a hard brake mid-lap, then a brief gentle off-power coast.
    speed = np.full(n, 16.0)                       # m/s
    speed[250:330] = np.linspace(16.0, 10.0, 80)   # hard brake (~0.38 g) -> onset at ~125 m
    speed[330:430] = np.linspace(10.0, 9.0, 100)   # gentle off-power coast (~0.05 g)
    speed[430:] = 9.0
    s._dist_cache[0] = (times, dists, times - times[0])
    s._cols_cache = {0: (times, dists.copy(), np.zeros(n), speed.copy(), dists.copy())}
    s.tt = times.copy()
    s.tv = speed * 3.6  # km/h
    # A g meter is still required (the channels gate on a g signal), but its long_g is no longer
    # used for brake/coast; lat_g feeds grip only.
    s._gmeter = gmeter.GMeter(times=times.copy(), lat_g=np.zeros(n), long_g=np.zeros(n),
                              cross=None, source="accl")
    # F1: the driving + corner caches live in the DrivingChannels / CornerModel services now;
    # reset them through the service-aware helpers (the raw slots moved off Session).
    reset_driving_caches(s)
    reset_corner_caches(s)
    return s


def test_session_driving_accessors_and_caching():
    s = _bare_driving_session()
    th = s.driving.thresholds()
    assert th is not None and th is s.driving.thresholds(), "thresholds must cache"
    events = s.driving.lap_brake_events(0)
    assert len(events) == 1, events
    assert s.driving.lap_brake_events(0) is events, "brake events must cache per lap"
    # onset at index 250/600 over 300 m -> ~125 m.
    assert abs(events[0].onset_dist - 125.0) < 5.0, events[0].onset_dist
    # map markers map the onset to the lap's (x,y) (straight lap: x == odometer).
    markers = s.driving.lap_brake_map_markers(0)
    assert len(markers) == 1
    assert abs(markers[0][0] - events[0].onset_dist) < 1e-6 and markers[0][2] == events[0].peak_decel
    # plot positions: distance mode scales by best distance (== this lap's, so identity here).
    pos_d = s.driving.lap_brake_plot_positions(0, "distance")
    assert len(pos_d) == 1 and abs(pos_d[0][0] - events[0].onset_dist) < 1e-6
    pos_t = s.driving.lap_brake_plot_positions(0, "time")
    assert abs(pos_t[0][0] - events[0].onset_time) < 1e-9
    # coasting spans exist (the flat-throttle stretches before/after the brake).
    spans = s.driving.lap_coasting_spans(0)
    assert len(spans) >= 1 and s.driving.lap_coasting_spans(0) is spans
    # D3: the synthetic brake/throttle band — per-sample [-1,1], caches, strong brake at the onset.
    dists_bt, _elapsed_bt, inten = s.driving.lap_brake_throttle(0)
    assert s.driving.lap_brake_throttle(0)[2] is inten, "brake/throttle must cache per lap"
    assert len(inten) == len(dists_bt) and inten.min() >= -1.0 and inten.max() <= 1.0
    onset_idx = int(np.argmin(np.abs(dists_bt - events[0].onset_dist)))
    assert inten[onset_idx + 10] < -0.5, inten[onset_idx + 10]  # braking reads strongly negative
    # plot projection: distance mode scales by best (==self here); time mode is elapsed.
    px_d, iy_d = s.driving.lap_brake_throttle_plot(0, "distance")
    assert px_d is not None and len(px_d) == len(iy_d)
    px_t, _iy_t = s.driving.lap_brake_throttle_plot(0, "time")
    assert px_t is not None and abs(px_t[0]) < 1e-6  # elapsed starts at 0
    print(f"ok session: brake @ {events[0].onset_dist:.0f} m, "
          f"{len(spans)} coast span(s), brake/throttle band [-1,1], markers+positions consistent")


def test_the_stats_braking_figure_is_time_on_the_brakes():
    """LOOK-2, through the REAL wiring: Session -> DrivingChannels -> SessionStats.lap_stats, the
    row the DRIVING tile, the PER LAP `Brake s` column and the exported DRIVING group all reduce.

    One application at or past theta_b for 1.75 s, then 4 s of 0.10 g lift-off. The page used to
    sum the event's span and print 5.8 s — and that same tail is COAST time on the coast band's
    series, so Brake s + Coast s came to 9.7 s on a lap that decelerates for 5.9 s. Now the brake
    figure is the time at or past theta_b, the event count is unchanged, and the two figures split
    the deceleration at theta_b instead of counting its tail twice."""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from _synthetic import bare_session, reset_corner_caches, reset_driving_caches

    from studio import gmeter

    dist, elapsed, kmh, truth, decel = _brake_tail_lap()
    n = len(dist)
    times = 100.0 + elapsed
    s = bare_session(valid=[0], best=0)
    s._dist_cache[0] = (times, dist, times - times[0])
    s._cols_cache = {0: (times, dist.copy(), np.zeros(n), kmh / 3.6, dist.copy())}
    s.tt, s.tv = times.copy(), kmh.copy()
    s.laps = SimpleNamespace(laps_count=lambda: 1, start_timestamp=lambda i: float(times[0]),
                             lap_time=lambda i: float(times[-1] - times[0]))
    s._gmeter = gmeter.GMeter(times=times.copy(), lat_g=np.zeros(n), long_g=np.zeros(n),
                              cross=None, source="accl")
    reset_driving_caches(s)
    reset_corner_caches(s)
    assert s.driving.thresholds().theta_b == D.BRAKE_G_FLOOR  # the truth is measured at 0.16 g
    (event,) = s.driving.lap_brake_events(0)
    (row,) = s.stats.lap_stats()
    assert abs(row.brake_s - truth) <= 0.15, (
        f"the Stats page books {row.brake_s:.2f} s of braking on a lap whose one application is "
        f"at or past theta_b for {truth:.2f} s — the event spans {event.duration:.2f} s through "
        f"its lift-off tail")
    assert row.brake_n == 1                                   # brake events / lap: unchanged
    assert row.brake_s + row.coast_s <= decel + 0.2, (
        f"Brake s {row.brake_s:.2f} + Coast s {row.coast_s:.2f} count one moment twice on a lap "
        f"that decelerates for {decel:.2f} s")
    assert s.driving.lap_brake_time(0) is s.driving.lap_brake_time(0)  # cached per lap
    print(f"ok stats braking: {row.brake_s:.2f} s on the brakes (truth {truth:.2f} s, event "
          f"{event.duration:.2f} s) + {row.coast_s:.2f} s coasting within {decel:.2f} s of decel")


def test_session_grip_channel_aligned_and_cached():
    """D5 wiring: lap_grip_channel returns one per-sample utilization value per MAP xy point
    (lap_channels length), caches per lap, and degrades to None with no g signal."""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from _synthetic import reset_driving_caches

    from studio import gmeter

    s = _bare_driving_session()
    # Seed a real lateral-g load on the same media clock the lap g-arrays interpolate onto, so the
    # utilization is non-trivial; long stays 0 (lateral-dominant, the validated channel).
    n = len(s._gmeter.times)
    lat = np.zeros(n)
    lat[250:330] = 0.5  # a loaded corner mid-lap
    s._gmeter = gmeter.GMeter(times=s._gmeter.times.copy(), lat_g=lat, long_g=np.zeros(n),
                              cross=None, source="accl")
    reset_driving_caches(s)

    util = s.driving.lap_grip_utilization(0)
    assert util is not None
    # aligned 1:1 to the lap's map xy points (the _lap_columns grid lap_channels' x_m comes from).
    _t, xs, _ys, _v, _cum = s._lap_columns(0)
    assert len(util) == len(xs), (len(util), len(xs))
    assert s.driving.lap_grip_utilization(0) is util, "grip channel must cache per lap"
    # the loaded stretch reads higher utilization than the unloaded straight.
    assert float(np.nanmax(util)) > float(util[0]) + 1e-3
    assert float(np.nanmax(util)) <= D.GRIP_UTIL_CLIP

    # no g signal -> None (graceful degrade), like the map's no-g path.
    s2 = _bare_driving_session()
    s2._gmeter = gmeter.GMeter(times=np.empty(0), lat_g=np.empty(0), long_g=np.empty(0),
                               cross=None, source="accl")
    reset_driving_caches(s2)
    assert s2.driving.lap_grip_utilization(0) is None
    print(f"ok D5 session: grip channel len {len(util)} aligned to xy, cached, "
          f"max {float(np.nanmax(util)):.2f}; no-g -> None")


def test_grip_envelope_uses_clean_not_raw_longitudinal():
    """HONESTY FIX: the friction-circle envelope (the grip DIVISOR) must be built from the CLEAN
    GPS-derived longitudinal (gm.long_g_gps), NOT the vibration-inflated raw IMU gm.long_g. A raw
    long_g blown far past the clean one used to inflate the divisor and bias EVERY grip reading
    systematically low. Here raw and clean differ hugely; the envelope must follow the clean axis."""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from _synthetic import reset_driving_caches

    from studio import gmeter

    s = _bare_driving_session()
    n = len(s._gmeter.times)
    times = s._gmeter.times.copy()
    lat = np.zeros(n)
    lat[250:330] = 0.5  # a real lateral load (the validated axis)
    raw_long = np.zeros(n)
    raw_long[100:500] = 1.8  # the IMU forward axis grossly vibration-inflated (~1.8 g of "noise")
    clean_long = np.zeros(n)  # the CLEAN GPS-derived longitudinal: essentially no forward g here
    s._gmeter = gmeter.GMeter(times=times, lat_g=lat, long_g=raw_long, cross=None,
                              source="accl", long_g_gps=clean_long)
    reset_driving_caches(s)

    env = s.driving._grip_envelope()
    # The clean friction circle is just the lateral 0.5 g (long ~0) -> p98 ~0.5 g, floored at 0.3.
    # If the RAW long (1.8 g) had leaked into the divisor, hypot(0.5,1.8) ~1.87 -> env ~1.8.
    assert env < 0.7, f"envelope {env:.3f} g — raw inflated long_g leaked into the grip divisor"
    # And it equals the envelope computed directly from the CLEAN axes (numerator==divisor axes).
    speed_kmh = np.interp(times, s.tt, s.tv)
    expect = D.grip_envelope(clean_long, lat, speed_kmh)
    assert abs(env - expect) < 1e-9, (env, expect)
    print(f"ok grip envelope: clean-axis divisor = {env:.2f} g (NOT the raw 1.8 g IMU long)")


def test_the_lap_g_join_is_the_label_join_less_its_drift():
    """A MEASURED REFUSAL (#303), AMENDED 2026-12-02 — what it pinned, and what it pins now.

    IT PINNED, AND STILL DOES: `_lap_g_arrays` reads the g meter at the lap's own TELEMETRY times
    BY LABEL and never consults `Session.media_clock`. Measured on both D24 recordings, `gm.lat_g`
    sits +0.011 s / -0.047 s from the path-derived lateral joined BY LABEL and -0.399 s / -0.404 s
    joined through the PICTURE map (the stamp map, `without_gps_lag()`, reads +0.072 / +0.040 s),
    and the same probe run reproduces `RotationCheck.gps_lag_s` off the gyro to four decimals. So the
    consumer stays label-based under a real clock, and the TEETH show crossing that clock slides the
    lateral ~0.4 s (silently: the peak correlation is the same either way; only the LAG tells).

    IT USED TO PIN "label join, ramp and all" too: the meter as `gmeter.compute` built it. It now
    pins the source rule that replaced that, `gmeter.on_one_axis` (applied once in
    `Session._build_gmeter`): the stamp map's DRIFT is taken out of the IMU content about the grid's
    mean and the label join's ALIGNMENT is kept as that mean — an identity clock (zero drift)
    returns the meter untouched, a load early in a 100-minute recording moves later and one late
    moves earlier, each by drift x its distance from the anchor, and the shift averages to zero."""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from _synthetic import reset_driving_caches

    from studio import gmeter, media_clock

    s = _bare_driving_session()
    n = len(s._gmeter.times)
    times = s._gmeter.times.copy()
    lat = np.zeros(n)
    lat[250:330] = 0.5                      # one lateral load, at a known place on the grid
    s._gmeter = gmeter.GMeter(times=times, lat_g=lat, long_g=np.zeros(n), cross=None,
                              source="accl", long_g_gps=np.zeros(n))
    reset_driving_caches(s)
    _long_flat, lat_flat = s.driving._lap_g_arrays(0)
    env_flat = s.driving._grip_envelope()

    # The same session, now carrying the D24-shaped clock: 27 ppm fast, with the measured GPS lag.
    s.chapters = SimpleNamespace(media_clock=media_clock.MediaClock(
        rate=1.0 + 27.1e-6, offset=0.038, gps_lag=0.4589))
    assert not s.media_clock.is_identity, "the fixture must carry a real clock or this proves nothing"
    reset_driving_caches(s)
    _long_clk, lat_clk = s.driving._lap_g_arrays(0)
    assert np.array_equal(lat_flat, lat_clk), "the lap g join must not consult the media clock"
    assert s.driving._grip_envelope() == env_flat, "nor may the grip divisor"

    # TEETH: crossing the clock here is not a no-op — it slides the lateral by the correction.
    lap_times = s._dist_cache[0][0]
    c = float(s.media_clock.to_media(lap_times[0]) - lap_times[0])
    crossed = np.interp(s.media_clock.to_media(lap_times), times, lat)

    def centroid(y):
        w = np.abs(np.asarray(y, float))
        return float(np.sum(lap_times * w) / np.sum(w))

    moved = centroid(crossed) - centroid(lat_flat)
    assert abs(moved - (-c)) < 0.05, (moved, -c)
    assert abs(moved) > 0.3, f"the clock join must move the load materially, moved {moved:.3f} s"

    # THE SOURCE RULE. Zero drift: the meter itself, untouched.
    gm0 = s._gmeter
    assert gmeter.on_one_axis(gm0, 1.0) is gm0, "an identity clock must not touch the meter"
    # No ramp: 100 minutes at 50 Hz, three narrow loads (early, middle, late), 27.1 ppm.
    t = np.arange(0.0, 6000.0, 0.02)
    lat_long = np.zeros(len(t))
    at = (300.0, 3000.0, 5700.0)
    for c in at:
        lat_long[np.abs(t - c) < 0.05] = 1.0
    long_gm = gmeter.GMeter(times=t, lat_g=lat_long, long_g=np.zeros(len(t)), cross=None,
                            source="accl", long_g_gps=np.zeros(len(t)))
    rate = 1.0 + 27.1e-6
    one = gmeter.on_one_axis(long_gm, rate)
    assert one.long_g_gps is long_gm.long_g_gps and one.times is long_gm.times
    anchor = float(np.mean(t))
    for c in at:
        near = np.abs(t - c) < 1.0
        got = float(np.sum(t[near] * one.lat_g[near]) / np.sum(one.lat_g[near])) - c
        want = -(rate - 1.0) * (c - anchor)          # +0.073 s early, ~0 mid, -0.073 s late
        assert abs(got - want) <= 0.011, (c, got, want)
    shift = t - t[one.imu_index]
    assert abs(float(shift.mean())) < 1e-3, f"the anchor must keep the mean, {shift.mean():+.4f} s"
    print(f"ok lap g join: label-joined under a live clock (identical arrays); crossing it would "
          f"slide the lateral {moved:+.3f} s; the source removes the drift ({rate - 1:.1e}: "
          f"{-(rate - 1) * (at[0] - anchor):+.3f} s early, {-(rate - 1) * (at[2] - anchor):+.3f} s "
          f"late) about a zero-mean anchor")


def test_session_brake_points_accessor_and_caching():
    """D4 wiring: lap_brake_points matches the lap's brake event to a seeded corner and reports the
    apex-speed-matched optimum vs the actual onset, derived from the session's DEMONSTRATED a_max
    (not theta_b). The numbers are pinned by construction; the accessor caches per lap."""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from _synthetic import reset_corner_caches

    from studio.corners import Corner

    s = _bare_driving_session()
    # Seed ONE corner whose [enter, exit] window contains both the brake onset (~125 m) and the
    # apex (the slowest sample, ~9 m/s near the end). The basis frame == this lap's odometer.
    corner = Corner(cid=1, enter=120.0, exit=260.0, apex=190.0, direction=1, turn_deg=90.0)
    reset_corner_caches(s, basis=([corner], 300.0))

    events = s.driving.lap_brake_events(0)
    assert len(events) == 1, events
    bps = s.driving.lap_brake_points(0)
    assert len(bps) == 1, bps
    bp = bps[0]
    assert bp.cid == 1
    assert s.driving.lap_brake_points(0) is bps, "brake points must cache per lap"

    # a_max is the DEMONSTRATED peak (single event -> its own peak decel), NOT the threshold theta_b.
    th = s.driving.thresholds()
    assert bp.a_max_g > th.theta_b, (bp.a_max_g, th.theta_b)
    assert abs(bp.a_max_g - events[0].peak_decel) < 1e-6, (bp.a_max_g, events[0].peak_decel)

    # The actual onset matches the detected brake event's onset.
    assert abs(bp.actual_brake_dist - events[0].onset_dist) < 1e-6

    # The optimum reproduces the physics exactly: apex_dist - (v_entry^2 - v_apex^2)/(2*a_max).
    st = s.corners.lap_corner_stats(0)[0]
    dists, speed_kmh, _e = s._lap_arrays(0)
    v_entry = float(np.interp(bp.actual_brake_dist, dists, speed_kmh)) / 3.6
    v_apex = float(st.apex_speed) / 3.6
    d = D.optimal_brake_distance(v_entry, v_apex, bp.a_max_g * G)
    assert d is not None
    expected_optimal = float(st.apex_dist) - d
    assert abs(bp.optimal_brake_dist - expected_optimal) < 1e-6, (bp.optimal_brake_dist,
                                                                  expected_optimal)
    assert abs(bp.metres_later - (bp.optimal_brake_dist - bp.actual_brake_dist)) < 1e-9
    print(f"ok D4 session: C1 actual {bp.actual_brake_dist:.0f} m, optimal "
          f"{bp.optimal_brake_dist:.0f} m, metres_later {bp.metres_later:+.1f} (a_max "
          f"{bp.a_max_g:.2f} g > theta_b {th.theta_b:.2f})")


def test_session_brake_points_na_when_no_brake_in_corner():
    """A corner with NO brake event in its [enter-lead, exit] window is omitted (N/A) — the brake is
    far from this corner."""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from _synthetic import reset_corner_caches

    from studio.corners import Corner

    s = _bare_driving_session()
    # corner near the START (before the brake onset ~125 m, even past the lead) -> no matched brake.
    corner = Corner(cid=1, enter=10.0, exit=40.0, apex=25.0, direction=1, turn_deg=90.0)
    reset_corner_caches(s, basis=([corner], 300.0))
    assert s.driving.lap_brake_points(0) == [], s.driving.lap_brake_points(0)
    print("ok D4 session: corner with no braking -> N/A (omitted)")


def _high_drift_two_lap_session():
    """A bare Session with lap 0 = best (reference frame) and lap 1 = the current lap sharing the
    SAME xy geometry but a HIGH-DRIFT (non-uniformly scaled) odometer — the driving_channels
    analogue of test_corners' _scaled_odometer fixture. Both laps get the brake-mid speed + g
    signal the other driving tests use, so the grip/brake-window projections actually run. Returns
    (session, total_ref, total_lap_drifted)."""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from _synthetic import bare_session, reset_corner_caches, reset_driving_caches

    from studio import gmeter

    n = 600
    # A gently BENT trace (not a pure straight) so the spatial nearest-point match has real heading
    # to gate on; xs sweeps, ys bows — shared by BOTH laps (same physical line).
    u = np.linspace(0.0, 1.0, n)
    xs = 300.0 * u
    ys = 20.0 * np.sin(np.pi * u)
    seg = np.hypot(np.diff(xs), np.diff(ys))
    cum0 = np.concatenate(([0.0], np.cumsum(seg)))          # lap 0's true odometer
    total_ref = float(cum0[-1])
    # Lap 1: SAME xy, but the first third's step lengths scaled 1.15x (the driver weaved there) →
    # the total line length drifts ~5%, so the normalized fraction biases the
    # corner boundaries by metres while the spatial match recovers the true position.
    diffs = seg.astype(float).copy()
    diffs[cum0[:-1] < total_ref / 3.0] *= 1.15
    cum1 = np.concatenate(([0.0], np.cumsum(diffs)))
    total_lap = float(cum1[-1])

    times = 100.0 + np.linspace(0.0, 12.0, n)
    speed = np.full(n, 16.0)
    speed[250:330] = np.linspace(16.0, 10.0, 80)   # a hard brake mid-lap (the onset the tests read)
    speed[330:] = 10.0

    s = bare_session(valid=[0, 1], best=0)
    s._cols_cache = {
        0: (times.copy(), xs.copy(), ys.copy(), speed.copy(), cum0.copy()),
        1: (times.copy(), xs.copy(), ys.copy(), speed.copy(), cum1.copy()),
    }
    s.tt = times.copy()
    s.tv = speed * 3.6
    s._gmeter = gmeter.GMeter(times=times.copy(), lat_g=np.full(n, 0.4), long_g=np.zeros(n),
                              cross=None, source="accl")
    reset_driving_caches(s)
    reset_corner_caches(s)
    return s, total_ref, total_lap


def test_grip_and_brake_windows_engage_spatial_drift_fallback():
    """CORRECTNESS FIX (#43 leftover): the grip-window and brake-point-window corner projections in
    DrivingChannels must go through the SAME alignment (corners.project_boundaries) that
    lap_corner_stats already uses — one monotone spatial warp per lap, built from the robust
    nearest-point match. On a HIGH-DRIFT lap that warp must yield a window that DIFFERS from the
    biased raw normalized projection, mirroring test_corners'
    test_high_drift_engages_spatial_and_recovers_true_position."""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from _synthetic import reset_corner_caches

    from studio import corners as C
    from studio.corners import Corner

    s, total_ref, total_lap = _high_drift_two_lap_session()
    # One corner spanning the bent stretch (its window lands where the odometer drift lives).
    corner = Corner(cid=1, enter=total_ref * 0.20, exit=total_ref * 0.45,
                    apex=total_ref * 0.32, direction=1, turn_deg=90.0)
    reset_corner_caches(s, basis=([corner], total_ref))
    dc = s.driving

    # The drift is genuinely large and the spatial traces are usable (so the warp has something
    # to match against).
    traces = dc._corner_traces(1)
    assert traces is not None
    drift = C.line_length_drift(total_lap, total_ref)
    assert drift > 0.005, drift

    interior = [corner.enter, corner.exit]
    normalized = np.asarray(interior) * (total_lap / total_ref)
    gated = C.project_boundaries(interior, total_ref, total_lap, traces=traces)
    # The gate ENGAGED: the spatial projection differs materially from the biased normalized one.
    assert np.max(np.abs(gated - normalized)) > 1.0, (gated, normalized)

    # _corner_windows (the brake-merge guard) now carries the SPATIAL projection, NOT the normalized.
    win = dc._corner_windows(1, total_lap)
    assert len(win) == 1
    lo, hi = win[0]
    assert abs(hi - float(gated[1])) < 1e-6, (hi, gated[1])                 # exit == spatial
    assert abs(hi - float(normalized[1])) > 1.0, (hi, normalized[1])        # != biased normalized
    assert abs(lo - (float(gated[0]) - D.CORNER_LEAD_M)) < 1e-6, (lo, gated[0])

    # The grip + brake-point accessors run through the SAME gated projection without error.
    grip = dc.lap_corner_grip(1)
    assert len(grip) == 1 and 0.0 <= grip[0]
    _bps = dc.lap_brake_points(1)  # may be [] if no brake matches, but must not raise / mis-project
    assert isinstance(_bps, list)
    print(f"ok drift fallback: drift {drift:.3f}; grip/brake windows use "
          f"spatial (max|gated-normalized|={float(np.max(np.abs(gated - normalized))):.1f} m)")


def test_session_no_gmeter_degrades_to_empty():
    """With no g signal (empty meter), every driving accessor returns [] and the thresholds are
    None — the channels degrade gracefully (a recording with no IMU + no GPS fallback)."""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from _synthetic import bare_session, reset_corner_caches, reset_driving_caches

    from studio import gmeter
    s = bare_session(valid=[0], best=0)
    n = 100
    times = np.linspace(0.0, 5.0, n)
    s._dist_cache[0] = (times, np.linspace(0, 100, n), times - times[0])
    s._cols_cache = {0: (times, np.linspace(0, 100, n), np.zeros(n), np.full(n, 16.0),
                         np.linspace(0, 100, n))}
    s.tt = times.copy()
    s.tv = np.full(n, 57.6)
    s._gmeter = gmeter._empty()
    reset_driving_caches(s)
    reset_corner_caches(s)
    assert s.driving.thresholds() is None
    assert s.driving.lap_brake_events(0) == []
    assert s.driving.lap_coasting_spans(0) == []
    assert s.driving.lap_corner_grip(0) == []
    assert s.driving.lap_brake_map_markers(0) == []
    assert s.driving.lap_brake_throttle(0) == (None, None, None)
    assert s.driving.lap_brake_throttle_plot(0, "distance") == (None, None)
    assert s.driving.lap_brake_points(0) == []  # D4: no g -> no a_max -> no brake points
    print("ok no-g: all driving channels empty, thresholds None")


# ----------------------------------------------------------------------- UI (offscreen)
def _qapp():
    from PySide6.QtWidgets import QApplication
    return QApplication.instance() or QApplication([])


def test_map_brake_markers_overlay():
    _qapp()
    import pyqtgraph as pg

    from studio.map_view import _BrakeMarkers
    from studio.theme import brake_glyph_size
    widget = pg.PlotWidget()
    bm = _BrakeMarkers(widget.getPlotItem())
    # two laps' brake sets (compare mode) -> one scatter item per non-empty lap.
    bm.set_markers([([(0.0, 0.0, 0.2), (10.0, 5.0, 0.45)], "#F5A623"),
                    ([(3.0, 3.0, 0.15)], "#7FB3D5")])
    assert len(bm._items) == 2, bm._items
    bm.set_markers([])  # clears
    assert bm._items == []
    # harder braking -> bigger glyph
    assert brake_glyph_size(0.45) > brake_glyph_size(0.10)
    print("ok map overlay: one scatter per lap, sizes ramp with decel, clears cleanly")


def test_plots_brake_and_coast_overlays():
    _qapp()
    from studio.plots_view import PlotsView

    class FakeSession:
        def best_lap_id(self):
            return 0

        def has_reference(self):  # F7: no cross-recording reference here — dormant baseline
            return False

        def lap_time(self, i):
            return 70.0

        def delta(self, ids, x_mode="distance"):
            sx = np.linspace(0.0, 200.0, 100)
            return 0, {0: (sx, np.full(100, 60.0))}, {0: (sx, np.zeros(100))}

        def delta_to_ideal(self, ids, x_mode="distance"):
            return None  # P7: no ideal here → the Δ chart keeps its Δ-to-best baseline

        def ideal_delta_to_best(self, x_mode="distance"):
            return None  # the OVERLAY's accessor; the toggle's enablement reads it too

        def ideal_donor_lap_id(self):
            return None  # plots_view reads this on every plotted refresh

        def sector_plot_positions(self, m):
            return []

    pv = PlotsView(FakeSession())
    pv.set_laps([0])
    pv.set_brake_markers([([(50.0, 0.4)], "#F5A623")])
    pv.set_coasting_spans([([(100.0, 140.0)], "#F5A623")])
    assert len(pv._brake_items) == 1, pv._brake_items
    assert len(pv._coast_items) == 1, pv._coast_items
    # the glyph rides the speed curve: y == the (flat 60) speed at x=50.
    spot = pv._brake_items[0].points()[0]
    assert abs(spot.pos().y() - 60.0) < 1e-6, spot.pos().y()
    # a selection refresh re-pushes from cached data without leaking items.
    pv.refresh()
    assert len(pv._brake_items) == 1 and len(pv._coast_items) == 1
    pv.set_brake_markers([])
    pv.set_coasting_spans([])
    assert pv._brake_items == [] and pv._coast_items == []
    print("ok plots overlay: brake glyph rides the curve, coast band drawn, survives refresh")


def test_plots_brake_glyphs_ride_their_own_lap_curve():
    """L4: in a MULTI-lap overlay each lap's brake glyph must ride ITS OWN cached speed curve, not
    the nearest one. With a tagged (positions, colour, lap_id) series, a glyph for lap B at an x
    where lap A dips lower must sit on B's speed there — the old nearest-curve anchoring would have
    snapped it onto A's trough. An unknown lap id draws nothing (no cached curve)."""
    _qapp()
    from studio.plots_view import PlotsView

    sx = np.linspace(0.0, 200.0, 100)
    # Two clearly-separated curves: lap 0 flat at 40, lap 1 flat at 80, so "nearest" vs "own" differ.
    spd0 = np.full(100, 40.0)
    spd1 = np.full(100, 80.0)

    class FakeSession:
        def best_lap_id(self):
            return 0

        def has_reference(self):
            return False

        def lap_time(self, i):
            return 70.0 + i

        def delta(self, ids, x_mode="distance"):
            speed = {0: (sx, spd0.copy()), 1: (sx, spd1.copy())}
            dl = {i: (sx, np.zeros(100)) for i in ids}
            return 0, {i: speed[i] for i in ids if i in speed}, dl

        def ideal_delta_to_best(self, x_mode="distance"):
            return None  # the OVERLAY's accessor; the toggle's enablement reads it too

        def ideal_donor_lap_id(self):
            return None  # plots_view reads this on every plotted refresh

        def sector_plot_positions(self, m):
            return []

    pv = PlotsView(FakeSession())
    pv.set_laps([0, 1])
    # Tagged per-lap glyphs: lap 0 at x=100 (its curve is 40), lap 1 at x=100 (its curve is 80).
    pv.set_brake_markers([
        ([(100.0, 0.4)], "#F5A623", 0),
        ([(100.0, 0.4)], "#7FB3D5", 1),
    ])
    assert len(pv._brake_items) == 2, pv._brake_items
    y_lap0 = pv._brake_items[0].points()[0].pos().y()
    y_lap1 = pv._brake_items[1].points()[0].pos().y()
    assert abs(y_lap0 - 40.0) < 1e-6, y_lap0  # rides lap 0's own curve, not lap 1's
    assert abs(y_lap1 - 80.0) < 1e-6, y_lap1  # rides lap 1's own curve, not the nearest

    # An unknown lap id has no cached curve -> its glyph series draws nothing (safely skipped).
    pv.set_brake_markers([([(100.0, 0.4)], "#F5A623", 999)])
    assert pv._brake_items == [], pv._brake_items

    # Back-compat: a 2-tuple (no lap id) still rides the nearest cached curve.
    pv.set_brake_markers([([(100.0, 0.4)], "#F5A623")])
    assert len(pv._brake_items) == 1
    print("ok plots overlay: multi-lap brake glyphs ride their own lap curve (L4)")


def test_plots_speed_legend_hides_past_threshold_no_truncation():
    """L3: the fixed top-left speed legend is hidden once it would blanket the x=0 curve region /
    overflow the plot (past LEGEND_MAX_ROWS curves) — never a silently-truncated legend. Under the
    threshold it stays visible; a large overlay hides it (the capped selection keeps it under in
    practice, this guards the defensive fallback)."""
    _qapp()
    from studio.plots_view import LEGEND_MAX_ROWS, PlotsView

    sx = np.linspace(0.0, 200.0, 50)

    class FakeSession:
        def __init__(self, n):
            self.n = n

        def best_lap_id(self):
            return 0

        def has_reference(self):
            return False

        def lap_time(self, i):
            return 60.0 + i

        def delta(self, ids, x_mode="distance"):
            speed = {i: (sx, np.full(50, 60.0 + i)) for i in ids}
            dl = {i: (sx, np.zeros(50)) for i in ids}
            return 0, speed, dl

        def ideal_delta_to_best(self, x_mode="distance"):
            return None  # the OVERLAY's accessor; the toggle's enablement reads it too

        def ideal_donor_lap_id(self):
            return None  # plots_view reads this on every plotted refresh

        def sector_plot_positions(self, m):
            return []

    # Under the threshold: legend visible.
    small = PlotsView(FakeSession(LEGEND_MAX_ROWS))
    small.set_laps(list(range(LEGEND_MAX_ROWS)))
    assert small._speed_legend.isVisible(), "legend must show for a small overlay"

    # Past the threshold: legend hidden (no blanket / no silent truncation).
    big = PlotsView(FakeSession(LEGEND_MAX_ROWS + 4))
    big.set_laps(list(range(LEGEND_MAX_ROWS + 4)))
    assert not big._speed_legend.isVisible(), "legend must hide past LEGEND_MAX_ROWS curves"
    print("ok plots overlay: speed legend hides past the threshold, never truncates (L3)")


def test_plots_brake_throttle_band_toggle():
    """D3: the brake/throttle band is OFF by default (no items) even when data is pushed; turning
    the toggle on draws the sub-track and turning it off clears it. Survives a selection refresh.

    M8: the band now lives in RESERVED space entirely BELOW the lowest speed trough — it must never
    overlap the data range (where the speed trace legitimately dips at every braking corner). We
    assert the reserved band window's TOP is below the minimum plotted speed, and that toggling the
    band off restores the tight y-range (no leftover reserved gap)."""
    _qapp()
    from studio.plots_view import PlotsView

    # A curve with a real trough (down to 20) so the OLD bottom-16% strip would have overlapped it.
    sx = np.linspace(0.0, 200.0, 100)
    spd = np.full(100, 60.0)
    spd[45:55] = 20.0  # a braking-zone dip — the exact place the band used to collide with the curve
    speed_min = float(spd.min())

    class FakeSession:
        def best_lap_id(self):
            return 0

        def has_reference(self):
            return False

        def lap_time(self, i):
            return 70.0

        def delta(self, ids, x_mode="distance"):
            return 0, {0: (sx, spd.copy())}, {0: (sx, np.zeros(100))}

        def delta_to_ideal(self, ids, x_mode="distance"):
            return None  # P7: no ideal here → the Δ chart keeps its Δ-to-best baseline

        def ideal_delta_to_best(self, x_mode="distance"):
            return None  # the OVERLAY's accessor; the toggle's enablement reads it too

        def ideal_donor_lap_id(self):
            return None  # plots_view reads this on every plotted refresh

        def sector_plot_positions(self, m):
            return []

    pv = PlotsView(FakeSession())
    pv.set_laps([0])
    xs = np.linspace(0.0, 200.0, 100)
    inten = np.zeros(100)
    inten[20:40] = -0.9   # braking
    inten[60:80] = 0.5    # throttle
    pv.set_brake_throttle([(xs, inten)])
    assert pv._brake_throttle_items == [], "band must stay off until toggled on"
    pv.brake_throttle_btn.setChecked(True)  # toggled -> refresh (reserves space) -> _draw_brake_throttle
    assert pv._show_brake_throttle and len(pv._brake_throttle_items) > 0
    # M8: the reserved band window sits BELOW the lowest speed trough (its top < speed min), so the
    # speed curve can never enter it. Before the fix the strip's TOP sat well ABOVE this trough.
    assert pv._bt_band_range is not None, "band-on refresh must reserve a band window"
    band_bottom, band_top = pv._bt_band_range
    assert band_top < speed_min, (band_top, speed_min)
    assert band_bottom < band_top
    # And the frozen speed y-range was widened down to include the reserved strip.
    y0, _y1 = pv.p_speed.getViewBox().viewRange()[1]
    assert y0 <= band_bottom + 1e-6, (y0, band_bottom)

    pv.refresh()  # a selection refresh re-pins the band on the fitted axes
    assert len(pv._brake_throttle_items) > 0 and pv._bt_band_range is not None

    pv.brake_throttle_btn.setChecked(False)
    assert not pv._show_brake_throttle and pv._brake_throttle_items == []
    # Off: the reserved-space cache clears and the y-range tightens back to the data (no dead gap).
    assert pv._bt_band_range is None
    y0_off, _ = pv.p_speed.getViewBox().viewRange()[1]
    assert y0_off > band_bottom, (y0_off, band_bottom)  # bottom rose back toward the speed min
    print("ok plots overlay: brake/throttle band reserved below the speed min, toggles cleanly (M8)")


def test_corner_table_has_grip_column():
    _qapp()
    from studio import corners as C
    from studio import theme
    from studio.lap_table import CORNER_COLUMNS, CornerTable
    # The grip column carries the shared ESTIMATED marker (honest: it's an inferred friction-circle
    # estimate, not a measured percentage) — "Grip (est)", units/meaning in the header tooltip.
    assert CORNER_COLUMNS[-1] == theme.estimated_label("Grip") == "Grip (est)", CORNER_COLUMNS

    stub = SimpleNamespace(
        lap_count=lambda: 4,
        corners=SimpleNamespace(
            corner_list=lambda: [C.Corner(cid=1, enter=0, exit=10, apex=5, direction=1, turn_deg=90)],
            lap_corner_stats=lambda i: [C.CornerStat(cid=1, time=2.0, delta=0.0, apex_speed=40.0,
                                                     apex_speed_delta=0.0, apex_dist=5.0,
                                                     entry_speed=60.0, exit_speed=55.0)],
            corner_session_bests=lambda: [2.0],
        ),
        driving=SimpleNamespace(lap_corner_grip=lambda i: [0.73]),
    )
    t = CornerTable(stub)
    t.set_lap(1)
    assert t.table.columnCount() == len(CORNER_COLUMNS)
    assert t.table.item(0, len(CORNER_COLUMNS) - 1).text() == "73"
    # ...with the % named once, in the table's unit caption (QA L3-10) rather than in every cell:
    # the suffix costs this column 16px of floor width and L3-03 left it none to spend.
    assert "grip %" in t.unit_note.text(), t.unit_note.text()
    print("ok corner table: Grip % column populated (0.73 -> '73', unit in the caption)")


def test_corner_table_grip_dash_without_g():
    """When there's no g signal, lap_corner_grip returns [] and the Grip cell shows a dash —
    the Corners view still works on a session without IMU/GPS-fallback g."""
    _qapp()
    from studio import corners as C
    from studio.lap_table import CORNER_COLUMNS, CornerTable

    stub = SimpleNamespace(
        lap_count=lambda: 4,
        corners=SimpleNamespace(
            corner_list=lambda: [C.Corner(cid=1, enter=0, exit=10, apex=5, direction=1, turn_deg=90)],
            lap_corner_stats=lambda i: [C.CornerStat(cid=1, time=2.0, delta=0.0, apex_speed=40.0,
                                                     apex_speed_delta=0.0, apex_dist=5.0,
                                                     entry_speed=60.0, exit_speed=55.0)],
            corner_session_bests=lambda: [2.0],
        ),
        driving=SimpleNamespace(lap_corner_grip=lambda i: []),
    )
    t = CornerTable(stub)
    t.set_lap(1)
    assert t.table.item(0, len(CORNER_COLUMNS) - 1).text() == "–"
    print("ok corner table: Grip cell dashes when no g signal")


# Its own CTest registration, `footage.<name>` (tests/_footage.py): reported SKIPPED by name without
# its recording, and left out of the ordinary run below.
FOOTAGE_CHECKS = (test_pedal_band_holds_each_braking_zone_whole,)


if __name__ == "__main__":
    if _footage.requested():
        sys.exit(_footage.run(FOOTAGE_CHECKS))
    tests = [v for k, v in sorted(globals().items())
             if k.startswith("test_") and v not in FOOTAGE_CHECKS]
    for t in tests:
        t()
        print(f"ok  {t.__name__}")
