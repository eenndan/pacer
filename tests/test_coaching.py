"""Synthetic unit tests for studio.coaching + the Coaching page (F10).

The coaching summary must be DETERMINISTIC and EXPLAINABLE — numbers only, no ML/randomness.
The tests assert, on engineered inputs where the answer is known by construction:

  * the per-corner ranking is by MEDIAN time lost vs the best lap (biggest first);
  * the dominant-reason selection picks the right cause: a planted apex-speed deficit ⇒ the
    APEX reason; a planted late-throttle coast the best lap lacks ⇒ the COASTING reason; a
    planted earlier/longer brake ⇒ the BRAKING reason; pure cross-lap spread ⇒ the LINE reason;
  * DETERMINISM: summarize() called twice on the same inputs is byte-identical;
  * the <MIN_LAPS gate returns the friendly excluded state (enough=False, no rows, no crash).

The Session wiring runs on a bare Session (tests/_synthetic + test_corners' stadium idiom — no
pacer Laps, no telemetry file): coaching_opportunities() ranks the planted slow corner first and
corner_entry_media_time projects the corner entry onto the best lap exactly. The dialog runs
offscreen on the real dataclasses: populate, Go→jump_to(cid, entry_dist), the excluded state.
Run:  QT_QPA_PLATFORM=offscreen python tests/test_coaching.py
"""
import contextlib
import dataclasses
import math
import os
import re
import sys
from types import SimpleNamespace

import numpy as np

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from _qtapp import themed_app  # noqa: E402

from studio import coaching as K  # noqa: E402
from studio import corners as corners_mod  # noqa: E402
from studio.corners import Corner  # noqa: E402


def _corners(n: int) -> list[Corner]:
    """n corners spaced 100 m apart, alternating direction (the cid/enter/exit/apex/direction
    the model reads — turn_deg is irrelevant to coaching)."""
    return [Corner(cid=i + 1, enter=100.0 * i + 50, exit=100.0 * i + 90,
                   apex=100.0 * i + 70, direction=(1 if i % 2 else -1), turn_deg=90.0)
            for i in range(n)]


def _brake(onset_dist, onset_time=0.0, peak=0.8, duration=0.5):
    return SimpleNamespace(onset_dist=float(onset_dist), onset_time=float(onset_time),
                           peak_decel=float(peak), duration=float(duration))


def _coast(start_dist, end_dist, duration=0.6):
    return SimpleNamespace(start_dist=float(start_dist), end_dist=float(end_dist),
                           duration=float(duration))


def _levers(times, best, *, brake=None, coast=None, apex=None,
            best_brake=None, best_coast=None, best_apex=None, exit=None, best_exit=None) -> dict:
    """summarize's per-lap lever inputs (ADV-1) for a fixture shaped like `_plan_times`: every lap
    SLOWER than the best through a corner carries that corner's planted cell (`brake` / `coast`
    seconds, `apex` km/h), and every lap ON the baseline carries the best lap's own (`best_*`;
    0 s and 100 km/h by default). The laps' habit — the median over the cells of lap − best — is
    then the planted difference wherever the slow laps are the majority. A scalar applies to every
    corner; None means "the same as the best lap". `exit` / `best_exit` (km/h, the line signature's
    second half, COACHING-5) are passed only when either is given."""
    n = len(best)

    def row(v, default):
        if v is None:
            return list(default)
        return [float(v)] * n if np.isscalar(v) else [float(x) for x in v]

    bb, bc = row(best_brake, [0.0] * n), row(best_coast, [0.0] * n)
    ba = row(best_apex, [100.0] * n)
    lb, lc, la = row(brake, bb), row(coast, bc), row(apex, ba)

    def per_lap(slow, base):
        return [[slow[j] if t[j] > best[j] else base[j] for j in range(n)] for t in times]

    out = dict(brake_time_by_lap=per_lap(lb, bb), coast_time_by_lap=per_lap(lc, bc),
               apex_by_lap=per_lap(la, ba), best_brake_time=bb, best_coast_time=bc,
               best_apex=ba)
    if exit is not None or best_exit is not None:
        be = row(best_exit, [60.0] * n)
        out.update(exit_by_lap=per_lap(row(exit, be), be), best_exit=be)
    return out


# ------------------------------------------------------------------ median-lap selection
def test_median_lap_id_is_deterministic_lower_of_two():
    # odd count: the true median-TIME lap. times {68,70,71} -> median 70 -> its id (3).
    assert K.median_lap_id([3, 7, 1], [70.0, 68.0, 71.0]) == 3
    # even count: the LOWER-middle (deterministic, no averaging). sorted times [68,69,70,71];
    # the lower of the two central (69,70) is 69 -> its id (1).
    assert K.median_lap_id([0, 1, 2, 3], [70.0, 69.0, 71.0, 68.0]) == 1
    assert K.median_lap_id([], []) is None
    print("ok median-lap: median time, lower-of-two for even n, None for empty")


# ----------------------------------------------------------------------- ranking
def test_ranking_is_by_median_time_lost_biggest_first():
    corners = _corners(4)
    best = [5.0, 6.0, 7.0, 4.0]
    # Per-lap per-corner times: C2 loses ~0.8 s, C0 ~0.3, C3 ~0.1, C1 ~0.0 (typical).
    rng = np.random.default_rng(0)
    losses_plan = [0.30, 0.00, 0.80, 0.10]
    times = []
    for _ in range(5):
        times.append([best[j] + losses_plan[j] + rng.normal(0, 0.01) for j in range(4)])
    lap_times = [sum(r) for r in times]
    opp = K.summarize(corners, [0, 1, 2, 3, 4], lap_times, times, best, sigmas_by_cid={})
    assert opp.enough and opp.median_lap_id is not None
    cids = [r.cid for r in opp.rows]
    # ranked by median loss: C3(cid 3) biggest, then C1(cid 1), then C4(cid 4); C2(cid 2) ~0 is
    # dropped (no positive loss).
    assert cids[0] == 3 and cids[1] == 1 and cids[2] == 4, cids
    assert 2 not in cids, "a corner with ~0 median loss is not an opportunity"
    # the losses are monotonic non-increasing
    losses = [r.time_lost for r in opp.rows]
    assert losses == sorted(losses, reverse=True), losses
    print(f"ok ranking: {[(r.cid, round(r.time_lost, 2)) for r in opp.rows]} biggest-first")


# --------------------------------------------------------------- reason selection
def _plan_times(best, plan, at_best=2, slow=3):
    """Per-lap per-corner times whose MEDIAN loses `plan[j]` s at corner j, shaped the way a real
    session is: `at_best` laps sitting on the baseline (the best lap is always one of the
    consistency laps) and `slow` laps `plan` slower. Returns (times, lap_times).

    Fixtures that make EVERY lap slower than the baseline describe a session that cannot exist, and
    the per-corner evidence gate reads exactly the relation they get wrong — it abstains on a corner
    no second lap ever reached, so such a fixture silently turns any test into an abstain test."""
    slow_row = [best[j] + plan[j] for j in range(len(best))]
    times = [list(best) for _ in range(at_best)] + [list(slow_row) for _ in range(slow)]
    return times, [sum(r) for r in times]


def _one_corner_lossy(loss=0.5):
    """A single-corner setup whose TYPICAL lap loses `loss` s, with NO apex/brake/coast signal by
    default — the per-test planting flips exactly one signal on so it must dominate.

    THE BEST LAP IS IN THE CANDIDATE SET, and twice over. That is not decoration: in production the
    best lap is always one of the consistency laps, so `min(corner times) <= best_corner_time` holds
    by construction, and the per-corner evidence gate reads exactly that relation. The fixture used
    to be four laps ALL slower than the baseline — a distribution no real session can produce — and
    under the gate every one of those corners correctly abstains as "no second lap ever matched
    your best here", which would have turned every reason test into an abstain test. Five laps: two
    on the baseline, three `loss` slower, so the median loses `loss` and the corner reads as
    reachable (2 of 5) with an interquartile spread of `loss` that the claim clears."""
    corners = _corners(1)
    best = [5.0]
    times = [[5.0], [5.0]] + [[5.0 + loss] for _ in range(3)]
    lap_times = [r[0] for r in times]
    return corners, best, times, lap_times


def test_apex_deficit_picks_apex_reason():
    corners, best, times, lap_times = _one_corner_lossy(0.5)
    # the slow laps are 5 km/h DOWN at the apex vs best — a clear apex-speed deficit habit
    opp = K.summarize(corners, list(range(len(lap_times))), lap_times, times, best,
                      sigmas_by_cid={1: 0.03}, **_levers(times, best, apex=95.0))
    r = opp.rows[0]
    assert r.reason.kind == K.REASON_APEX, r.reason
    assert abs(r.reason.apex_speed_deficit - 5.0) < 1e-9
    assert "apex speed" in K.reason_sentence(r) and "5.0 km/h" in K.reason_sentence(r)
    print(f"ok apex reason: {K.reason_sentence(r)} (contrib {r.reason.contribution:.2f}s)")


def test_coasting_picks_coasting_reason():
    corners, best, times, lap_times = _one_corner_lossy(0.5)
    # a coast INSIDE the corner window [50,90] the best lap does NOT have, and NO apex deficit
    med_coast = [_coast(60.0, 80.0, duration=0.6)]
    _brake_s, coast_s = K.lap_window_inputs(corners, [], med_coast)
    opp = K.summarize(corners, list(range(len(lap_times))), lap_times, times, best,
                      sigmas_by_cid={1: 0.03}, **_levers(times, best, coast=coast_s))
    r = opp.rows[0]
    assert r.reason.kind == K.REASON_COASTING, r.reason
    assert abs(r.reason.coast_extra_s - 0.6) < 1e-9
    assert "throttle sooner" in K.reason_sentence(r)
    # M6 (same as braking): the raw coast_extra_s is a cause ("~N s longer coasting"), not a "+N s"
    # recoverable gain.
    sent = K.reason_sentence(r)
    assert "longer coasting" in sent and "+" not in sent, sent
    print(f"ok coasting reason: {sent} (contrib {r.reason.contribution:.2f}s)")


def test_braking_picks_braking_reason():
    corners, best, times, lap_times = _one_corner_lossy(0.5)
    # median lap brakes LONGER in the corner's approach [50-30, 90] than best (0.9 s vs 0.3 s),
    # no apex deficit, no coast
    med_brakes = [_brake(onset_dist=30.0, duration=0.9)]   # within [20, 90]
    best_brakes = [_brake(onset_dist=40.0, duration=0.3)]
    opp = K.summarize(corners, list(range(len(lap_times))), lap_times, times, best,
                      sigmas_by_cid={1: 0.03},
                      **_levers(times, best, brake=K.lap_window_inputs(corners, med_brakes, [])[0],
                                best_brake=K.lap_window_inputs(corners, best_brakes, [])[0]))
    r = opp.rows[0]
    assert r.reason.kind == K.REASON_BRAKING, r.reason
    assert abs(r.reason.brake_extra_s - 0.6) < 1e-9  # 0.9 - 0.3
    assert "brake later" in K.reason_sentence(r)
    # M6: the raw brake_extra_s is a CAUSE (extra seconds on the brakes), not recoverable time — the
    # sentence now phrases it "~N s longer on the brakes" so it can't read as a recoverable gain
    # larger than the corner's whole loss (the old "+N s on the brakes" advertised a gain).
    sent = K.reason_sentence(r)
    assert "longer on the brakes" in sent and "+" not in sent, sent
    print(f"ok braking reason: {sent} (contrib {r.reason.contribution:.2f}s)")


def _flat_lap(total=300.0, v_mps=20.0):
    """A constant-20 m/s lap as the (dist, elapsed) pair the overlap integral runs on: 1 m
    samples, so 20 m of odometer is exactly 1.0 s and every expected value below is exact."""
    dist = np.linspace(0.0, total, int(total) + 1)
    return dist, dist / v_mps


def test_brake_event_is_counted_by_overlap_not_by_its_onset():
    """L5-01. Corner 1's window is [50, 90] m, so the approach cut is at 50 − BRAKE_APPROACH_M
    = 20 m. A 2.0 s application that STARTS at 10 m (upstream of the cut) and releases at 50 m
    spends 30 m == 1.5 s of itself inside the window; the onset rule scored the whole event
    0.00 s. This is the D24 shape: the best lap's 2.2 s brake into C3 began 14.5 m upstream."""
    dist, elapsed = _flat_lap()
    straddling = [_brake(onset_dist=10.0, onset_time=0.5, duration=2.0)]  # releases at 50 m
    assert K._window_brake_time(straddling, 50.0, 90.0) == 0.0, "the onset rule drops it whole"
    got = K._window_brake_time(straddling, 50.0, 90.0, dist, elapsed)
    assert abs(got - 1.5) < 1e-6, got
    # A lap that braked EARLIER and LONGER than another can therefore never score 0.00 against it.
    assert K._window_brake_time(straddling, 50.0, 90.0, dist, elapsed) > K._window_brake_time(
        [_brake(onset_dist=30.0, onset_time=1.5, duration=0.5)], 50.0, 90.0, dist, elapsed)
    # An event that releases before the cut still scores 0 (no overlap) …
    early = [_brake(onset_dist=0.0, onset_time=0.0, duration=0.5)]      # releases at 10 m
    assert K._window_brake_time(early, 50.0, 90.0, dist, elapsed) == 0.0
    # … and one running past the exit is clipped there (80→90 m = 0.5 s of a 2.0 s application).
    late = [_brake(onset_dist=80.0, onset_time=4.0, duration=2.0)]      # releases at 120 m
    assert abs(K._window_brake_time(late, 50.0, 90.0, dist, elapsed) - 0.5) < 1e-6
    print("ok brake overlap: straddling 2.0 s application scores its in-window 1.5 s, not 0.00")


def test_one_brake_is_counted_once_where_two_corners_abut():
    """B2. A flat sweeper (100-210 m, geometric apex 155 m) runs into a hairpin (210-280 m, apex
    250 m); with the 30 m approach their windows share 180-210 m. A 2.25 s brake begun at 195 m —
    past the sweeper's apex, so the hairpin's brake point — read 0.75 s on the sweeper's row AND
    2.25 s on the hairpin's: 3.0 s for one 2.25 s application. It now counts once, for the corner
    that owns its onset, and the two cells sum to the event. A brake begun at 150 m (the sweeper's
    own) running to 240 m keeps the shared stretch on the sweeper; the hairpin counts only what lies
    past the sweeper's window. Two corners with a straight between share nothing and do not move."""
    from studio.corners import Corner
    dist, elapsed = _flat_lap(400.0)          # 20 m/s: 20 m is 1.0 s
    abut = [Corner(1, 100.0, 210.0, 155.0, -1, 90.0), Corner(2, 210.0, 280.0, 250.0, -1, 180.0)]
    on = np.ones_like(dist)                   # brake_on held through every event: the on-path too
    for brake_on in (None, on):
        hairpins = [_brake(195.0, 9.75, duration=2.25)]                 # 195 → 240 m
        got = K.lap_window_inputs(abut, hairpins, [], dist, elapsed, brake_on)[0]
        assert np.allclose(got, [0.0, 2.25]), got
        own = [_brake(150.0, 7.5, duration=4.5)]                        # 150 → 240 m
        got = K.lap_window_inputs(abut, own, [], dist, elapsed, brake_on)[0]
        assert np.allclose(got, [3.0, 1.5]) and abs(sum(got) - 4.5) < 1e-9, got
    # A straight between (C1 100-150, C2 250-320 m: windows [70,150] and [220,320]): a brake from
    # 140 to 260 m counts in each window as before — no stretch is shared, so no rule applies.
    apart = [Corner(1, 100.0, 150.0, 125.0, -1, 90.0), Corner(2, 250.0, 320.0, 285.0, -1, 90.0)]
    long_brake = [_brake(140.0, 7.0, duration=6.0)]                     # 140 → 260 m
    got = K.lap_window_inputs(apart, long_brake, [], dist, elapsed)[0]
    assert got == [K._window_brake_time(long_brake, 100.0, 150.0, dist, elapsed),
                   K._window_brake_time(long_brake, 250.0, 320.0, dist, elapsed)], got
    assert np.allclose(got, [0.5, 2.0]), got
    print("ok one brake counted once where two corners abut: [0.00, 2.25] s, not [0.75, 2.25]")


def test_braking_extra_measures_only_the_in_window_part():
    """L5-01 end to end: the best lap's straddling application is no longer invisible, so the
    printed cause shrinks from the whole-event difference to the in-window one."""
    corners, best, times, lap_times = _one_corner_lossy(0.5)
    dist, elapsed = _flat_lap()
    med_brakes = [_brake(onset_dist=50.0, onset_time=2.5, duration=1.4)]   # wholly inside [20,90]
    best_brakes = [_brake(onset_dist=10.0, onset_time=0.5, duration=1.5)]  # onset upstream of 20
    assert K._window_brake_time(best_brakes, 50.0, 90.0) == 0.0, "the pre-fix rule saw nothing"
    lap_brake = K.lap_window_inputs(corners, med_brakes, [], dist, elapsed)[0]
    best_brake = K.lap_window_inputs(corners, best_brakes, [], dist, elapsed)[0]
    opp = K.summarize(corners, list(range(len(lap_times))), lap_times, times, best,
                      sigmas_by_cid={1: 0.03},
                      **_levers(times, best, brake=lap_brake, best_brake=best_brake))
    r = opp.rows[0]
    assert r.reason.kind == K.REASON_BRAKING, r.reason
    assert abs(r.reason.brake_extra_s - 0.4) < 1e-6, r.reason  # 1.4 − 1.0, not 1.4 − 0.0
    print(f"ok in-window braking: {K.reason_sentence(r)} (was ~1.40 s under the onset rule)")


def test_every_ranked_row_is_analysed_not_only_the_first_three():
    """L5-04: a row below the old top-3 cut carried REASON_NONE because it was never analysed,
    so it printed "find time here" under a "How to find it" header while its own ±σ column held
    a usable signal. Every ranked row now gets the same measured pick; `top_n` still caps it."""
    corners = _corners(5)
    best = [5.0] * 5
    times = [[best[j] + (0.50 - 0.10 * j) for j in range(5)] for _ in range(4)]
    lap_times = [sum(r) for r in times]
    kw = dict(sigmas_by_cid={c.cid: 0.20 for c in corners})
    opp = K.summarize(corners, list(range(len(lap_times))), lap_times, times, best, **kw)
    assert len(opp.rows) == 5
    kinds = [r.reason.kind for r in opp.rows]
    assert kinds == [K.REASON_CONSISTENCY] * 5, kinds
    assert all("find time here" not in K.reason_sentence(r) for r in opp.rows)
    capped = K.summarize(corners, list(range(len(lap_times))), lap_times, times, best, top_n=3, **kw)
    assert [r.reason.kind for r in capped.rows] == [K.REASON_CONSISTENCY] * 3 + [K.REASON_NONE] * 2
    print(f"ok all rows analysed: {kinds} (top_n=3 still caps at 3)")


def test_the_sigma_fallback_is_named_consistency_not_line():
    """DOMAIN-5 (COACHING-5). The fallback fires on the corner's lap-to-lap spread alone — nothing
    positional enters it — and it was stored and printed as "line" ("repeat your best line"), the
    reason on 14 of the 15 ranked working-set rows. It is named by its trigger now; the stored id
    and the words both say consistency, and neither says line."""
    corners, best, times, lap_times = _one_corner_lossy(0.5)
    # no apex/brake/coast/line signal at all, but real cross-lap spread -> the spread fallback
    opp = K.summarize(corners, list(range(len(lap_times))), lap_times, times, best,
                      sigmas_by_cid={1: 0.20})
    r = opp.rows[0]
    assert r.reason.kind == "consistency", r.reason
    assert abs(r.reason.sigma - 0.20) < 1e-9
    sent = K.reason_sentence(r)
    assert sent.startswith("consistency: middle half of laps spans 0.50 s"), sent
    assert "line" not in sent, f"a spread nothing positional measured reads as a line: {sent!r}"
    print(f"ok consistency reason (fallback): {sent}")


def _line_fixture(*, apex_gain: float, exit_gain: float, sigma: float = 0.03):
    """`_one_corner_lossy`'s five laps with the best lap's apex and exit planted `apex_gain` /
    `exit_gain` km/h against the three slower laps (best − lap; the two baseline laps carry the
    best lap's own speeds), so the habit medians are exactly the planted numbers."""
    corners, best, times, lap_times = _one_corner_lossy(0.5)
    lev = _levers(times, best, apex=100.0 - apex_gain, best_apex=100.0,
                  exit=60.0 - exit_gain, best_exit=60.0)
    return K.summarize(corners, list(range(len(lap_times))), lap_times, times, best,
                       sigmas_by_cid={1: sigma}, **lev)


def test_line_needs_a_measured_slower_apex_and_faster_exit():
    """COACHING-5: "line" is said only where the laps' habit shows a line-shaped difference — the
    best lap SLOWER at the apex by LINE_APEX_DELTA_KMH or more AND faster out by LINE_EXIT_DELTA_KMH
    or more. Each half alone is not a line, a faster apex is the apex lever (exclusive by sign), and
    the row's numbers are the habit's, signed."""
    da, de = K.LINE_APEX_DELTA_KMH, K.LINE_EXIT_DELTA_KMH
    r = _line_fixture(apex_gain=-3.0, exit_gain=2.0).rows[0].reason
    assert r.kind == K.REASON_LINE == "line", r
    assert (r.apex_speed_gain, r.exit_speed_gain, r.apex_speed_deficit) == (-3.0, 2.0, 0.0), r
    assert abs(r.contribution - 0.5 * K._saturate(2.0, de)) < 1e-12, r
    opp = _line_fixture(apex_gain=-3.0, exit_gain=2.0).rows[0]
    kmh = K.reason_sentence(opp, reach=False)
    assert kmh == "take your best lap's line (its apex −3.0, exit +2.0 km/h)", kmh
    mph = K.reason_sentence(opp, "mph", reach=False)
    assert mph == "take your best lap's line (its apex −1.9, exit +1.2 mph)", mph
    # Exactly at both thresholds it fires; a hair under either, it does not.
    assert _line_fixture(apex_gain=-da, exit_gain=de).rows[0].reason.kind == K.REASON_LINE
    for a, e in ((-da + 0.01, 5.0), (-5.0, de - 0.01), (-5.0, 0.0), (0.0, 5.0), (-5.0, -2.0)):
        got = _line_fixture(apex_gain=a, exit_gain=e).rows[0].reason
        assert got.kind == K.REASON_CONSISTENCY, (a, e, got)
        assert abs(got.apex_speed_gain - a) < 1e-9 and abs(got.exit_speed_gain - e) < 1e-9, got
    # A FASTER apex with the same exit is the apex lever, never a line.
    fast = _line_fixture(apex_gain=4.0, exit_gain=0.0).rows[0].reason
    assert fast.kind == K.REASON_APEX and fast.apex_speed_deficit == 4.0, fast
    # It competes like every reason: a spread far wider than the exit gain still wins the row.
    wide = _line_fixture(apex_gain=-3.0, exit_gain=1.2, sigma=1.0).rows[0].reason
    assert wide.kind == K.REASON_CONSISTENCY and abs(wide.exit_speed_gain - 1.2) < 1e-9, wide
    print(f"ok line signature: {kmh!r} / {mph!r}")


def test_no_row_says_line_without_its_measured_signature():
    """COACHING-5 pass criterion 1, as a property: across a seeded sweep of habit inputs (apex and
    exit gains either side of the thresholds, every lever and spread) and the three drift phases of
    the golden gate, a row whose kind is "line" always carries the signature — apex gain ≤
    −LINE_APEX_DELTA_KMH and exit gain ≥ LINE_EXIT_DELTA_KMH — and nothing else ever reads "line"."""
    from _synthetic import drift_band_session, drift_median_session, drift_noise_session

    da, de = K.LINE_APEX_DELTA_KMH, K.LINE_EXIT_DELTA_KMH
    rng = np.random.default_rng(5)
    seen = {}
    for _ in range(400):
        n_laps, n_c = int(rng.integers(3, 9)), int(rng.integers(1, 5))
        corners = _corners(n_c)
        best = [5.0] * n_c
        times = [[5.0 + max(0.0, rng.normal(0.2, 0.2)) for _j in range(n_c)] for _i in range(n_laps)]
        times[0] = list(best)                                  # the best lap is a candidate
        lap_times = [sum(t) for t in times]

        def cells(scale, base, n_c=n_c, n_laps=n_laps):
            return [[base + rng.normal(0.0, scale) for _j in range(n_c)] for _i in range(n_laps)]
        opp = K.summarize(
            corners, list(range(n_laps)), lap_times, times, best,
            {c.cid: float(abs(rng.normal(0.0, 0.3))) for c in corners},
            apex_by_lap=cells(3.0, 60.0), best_apex=list(60.0 + rng.normal(0, 3.0, n_c)),
            exit_by_lap=cells(3.0, 80.0), best_exit=list(80.0 + rng.normal(0, 3.0, n_c)),
            brake_time_by_lap=cells(0.2, 1.0), best_brake_time=[1.0] * n_c)
        for row in opp.rows:
            r = row.reason
            seen[r.kind] = seen.get(r.kind, 0) + 1
            shaped = r.apex_speed_gain <= -da and r.exit_speed_gain >= de
            assert r.kind != K.REASON_LINE or shaped, r
    for make in (drift_band_session, drift_median_session, drift_noise_session):
        for row in make().coaching_opportunities().rows:
            r = row.reason
            seen[r.kind] = seen.get(r.kind, 0) + 1
            assert r.kind != K.REASON_LINE or (r.apex_speed_gain <= -da
                                               and r.exit_speed_gain >= de), (make.__name__, r)
    # The sweep must reach the branch it guards, and the other kinds beside it.
    assert seen.get(K.REASON_LINE, 0) >= 10 and seen.get(K.REASON_CONSISTENCY, 0) >= 10, seen
    print(f"ok no line without its signature: {seen}")


def test_dominant_reason_is_the_largest_contribution():
    """With BOTH an apex deficit AND a coast present, the one with the larger seconds-of-loss
    contribution wins — here a big coast (0.6 s) beats a tiny apex deficit (0.3 km/h)."""
    corners, best, times, lap_times = _one_corner_lossy(0.5)
    med_coast = [_coast(60.0, 80.0, duration=0.6)]
    coast_s = K.lap_window_inputs(corners, [], med_coast)[1]
    opp = K.summarize(corners, list(range(len(lap_times))), lap_times, times, best,
                      sigmas_by_cid={1: 0.03}, **_levers(times, best, coast=coast_s, apex=99.7))
    assert opp.rows[0].reason.kind == K.REASON_COASTING, opp.rows[0].reason
    # and a big apex deficit beats a tiny coast
    med_coast_small = [_coast(60.0, 62.0, duration=0.05)]
    coast_small = K.lap_window_inputs(corners, [], med_coast_small)[1]
    opp2 = K.summarize(corners, list(range(len(lap_times))), lap_times, times, best,
                       sigmas_by_cid={1: 0.03}, **_levers(times, best, coast=coast_small, apex=92.0))
    assert opp2.rows[0].reason.kind == K.REASON_APEX, opp2.rows[0].reason
    print("ok dominant: largest seconds-of-loss contribution wins (coast vs apex both ways)")


# ------------------------------------------------ ADV-1: the levers are the habit, not one lap
def _six_laps():
    """One corner, six laps: two on the best lap's time (lap 0 IS the best) and four slower, so
    the median-TIME lap (`median_lap_id`, the lower middle) is lap 2 and the corner is reachable."""
    corners = _corners(1)
    best = [5.0]
    times = [[5.0], [5.0], [5.3], [5.4], [5.5], [5.6]]
    return corners, best, times, [r[0] for r in times]


def test_the_lever_is_the_habit_not_one_lap():
    """ADV-1 (QA r4, 2026-09-28). The reason used to difference the median-TIME lap alone against
    the best lap and print that one lap's anecdote as the instruction: SD_19_09 C2 read "back to
    throttle sooner (~1.50 s longer coasting)" while the laps' median difference was 0.00 s. Each
    lever is now the median, over the corner's counted laps, of each lap's difference from best.

    Both directions: the median-time lap ALONE coasts 1.5 s longer and every other lap matches the
    best lap → no coasting lever (0.00 s, LINE on the corner's spread); four of six laps spend
    0.30 s longer on the brakes while the median-time lap does not → BRAKING at 0.30 s."""
    corners, best, times, lap_times = _six_laps()
    assert K.median_lap_id(list(range(6)), lap_times) == 2
    coast = [[0.0], [0.0], [1.5], [0.0], [0.0], [0.0]]            # only the median-time lap
    opp = K.summarize(corners, list(range(6)), lap_times, times, best, sigmas_by_cid={1: 0.20},
                      coast_time_by_lap=coast, best_coast_time=[0.0])
    r = opp.rows[0]
    assert r.reason.coast_extra_s == 0.0, r.reason
    assert r.reason.kind == K.REASON_CONSISTENCY, (
        f"one lap's 1.5 s coast became the instruction: {K.reason_sentence(r)}", r.reason)

    brake = [[0.0], [0.30], [0.0], [0.30], [0.30], [0.30]]         # 4 of 6, not the median lap
    opp = K.summarize(corners, list(range(6)), lap_times, times, best, sigmas_by_cid={1: 0.03},
                      brake_time_by_lap=brake, best_brake_time=[0.0])
    r = opp.rows[0]
    assert abs(r.reason.brake_extra_s - 0.30) < 1e-12 and r.reason.kind == K.REASON_BRAKING, r.reason
    # The apex lever is the same statistic, signed the other way (best − lap).
    apex = [[100.0], [100.0], [90.0], [100.0], [100.0], [100.0]]
    opp = K.summarize(corners, list(range(6)), lap_times, times, best, sigmas_by_cid={1: 0.03},
                      apex_by_lap=apex, best_apex=[100.0])
    assert opp.rows[0].reason.apex_speed_deficit == 0.0, opp.rows[0].reason
    print(f"ok ADV-1 habit: a lone 1.5 s coast on the median-time lap -> {K.REASON_CONSISTENCY}; "
          f"4 of 6 laps +0.30 s on the brakes -> {K.REASON_BRAKING} {r.reason.brake_extra_s:.2f} s")


def test_a_session_reads_the_laps_coasting_habit_not_the_median_laps_coast():
    """ADV-1 through the real Session: on the golden gate's drift-band session the median-time lap
    coasts 0.60 s longer than the best lap through C2 and the other laps do not, so the row said
    "coasting" off one lap. Its lever is now the laps' median difference — none."""
    from _synthetic import drift_band_session

    s = drift_band_session()
    opp = s.coaching_opportunities()
    c2 = next(r for r in opp.rows if r.cid == 2)
    assert c2.reason.coast_extra_s == 0.0 and c2.reason.kind != K.REASON_COASTING, (
        f"C2's coasting lever is {c2.reason.coast_extra_s:.3f} s ({c2.reason.kind}) — one lap's "
        "anecdote, not the laps' habit", c2.reason)
    # ...and the anecdote is really there on the median-time lap, so the assertion above has teeth.
    cells = s._coaching_lap_inputs(s.consistency_lap_ids())
    k = [c.cid for c in s.corners.corner_list()].index(2)
    best = s.best_lap_id()
    lone = cells[opp.median_lap_id][1][k] - cells[best][1][k]
    assert lone > 0.5, lone
    others = [cells[i][1][k] - cells[best][1][k] for i in cells if i not in (opp.median_lap_id, best)]
    assert max(others) < 0.05, others
    print(f"ok ADV-1 session: C2's median-time lap coasts +{lone:.2f} s alone; the habit reads "
          f"{c2.reason.coast_extra_s:.2f} s ({c2.reason.kind})")


def test_the_levers_take_the_median_of_the_signed_differences_then_the_floor():
    """ADV-1's order of operations, pinned: the median of the SIGNED lap − best differences, THEN
    floored at 0. For an even count the two orders differ — cells {−0.4, +0.2} read 0 this way and
    0.1 the other — and for a lever the laps do not share (half faster than best, half slower) 0 is
    the honest answer."""
    corners = _corners(1)
    best = [5.0]
    times = [[5.0], [5.0], [5.5], [5.5]]
    lap_times = [r[0] for r in times]
    brake = [[0.6], [0.6], [1.2], [1.2]]           # best lap on 1.0 s: cells −0.4, −0.4, +0.2, +0.2
    opp = K.summarize(corners, list(range(4)), lap_times, times, best, sigmas_by_cid={1: 0.03},
                      brake_time_by_lap=brake, best_brake_time=[1.0])
    assert opp.rows[0].reason.brake_extra_s == 0.0, opp.rows[0].reason
    print("ok ADV-1 order: median of signed differences, then the floor")


def test_an_unresolved_cell_counts_in_none_of_the_lever_medians():
    """The levers read EXACTLY the cells the row's `time_lost` is a median of: a lap whose corner
    was not matched on track at both edges (C5, `resolved_by_lap`) is out of the loss, and must be
    out of the brake, coast and apex medians too — here its wild cells would move all three."""
    corners = _corners(1)
    best = [5.0]
    times = [[5.0], [5.0], [5.5], [5.5], [5.5], [5.5]]
    lap_times = [r[0] for r in times]
    kw = dict(brake_time_by_lap=[[0.0], [0.0], [0.0], [0.2], [0.2], [9.0]], best_brake_time=[0.0],
              coast_time_by_lap=[[0.0], [0.0], [0.0], [0.2], [0.2], [9.0]], best_coast_time=[0.0],
              apex_by_lap=[[100.0], [100.0], [100.0], [98.0], [98.0], [50.0]], best_apex=[100.0],
              sigmas_by_cid={1: 0.03})
    masked = K.summarize(corners, list(range(6)), lap_times, times, best,
                         resolved_by_lap=[[True]] * 5 + [[False]], best_resolved=[True], **kw)
    r = masked.rows[0].reason
    assert (r.brake_extra_s, r.coast_extra_s, r.apex_speed_deficit) == (0.0, 0.0, 0.0), r
    counted = K.summarize(corners, list(range(6)), lap_times, times, best,
                          resolved_by_lap=[[True]] * 6, best_resolved=[True], **kw)
    c = counted.rows[0].reason
    assert (c.brake_extra_s, c.coast_extra_s, c.apex_speed_deficit) == (0.1, 0.1, 1.0), c
    print("ok ADV-1 mask: an unmatched lap's cells stay out of all three lever medians")


def test_session_levers_equal_an_independent_median_over_the_laps():
    """The Session wiring, recomputed independently: on the braking stadium (a real g signal, a
    coasting tail on the three slow laps) every row's apex / brake / coast lever equals, bit for
    bit, the median over the counted laps of `lap_window_inputs` (each lap's memoized warp) and
    `lap_corner_stats`' apex speed, minus the best lap's, floored at 0."""
    s = _braking_stadium_session()
    cl = s.corners.corner_list()
    n = len(cl)
    best = s.best_lap_id()
    total_ref = float(s.corners.basis()[1])
    ids = [i for i in s.consistency_lap_ids() if len(s.corners.lap_corner_stats(i)) == n]

    def cells(i):
        tot = (s.best_lap_total_distance() if i == best
               else float(s._lap_time_dist(i)[1][-1]))
        dist, _v, el = s._lap_arrays(i)
        b, c = K.lap_window_inputs(cl, s.driving.lap_brake_events(i), s.driving.lap_coasting_spans(i),
                                   dist, el, s.driving.lap_brake_on(i), corner_dist_total=total_ref,
                                   lap_total=tot, align=s.corners.lap_alignment(i, tot))
        return b, c, [st.apex_speed for st in s.corners.lap_corner_stats(i)]

    B = cells(best)
    L = {i: cells(i) for i in ids}
    rows = {r.cid: r.reason for r in s.coaching_opportunities().rows}
    assert rows, "the braking stadium ranks nothing"
    best_ok = s.corners.lap_corner_resolved(best)
    for j, c in enumerate(cl):
        if c.cid not in rows:
            continue
        ok = [i for i in ids if s.corners.lap_corner_resolved(i)[j] and best_ok[j]]
        want = [max(float(np.median([sign * (L[i][k][j] - B[k][j]) for i in ok])), 0.0)
                for k, sign in ((2, -1.0), (0, 1.0), (1, 1.0))]
        got = [rows[c.cid].apex_speed_deficit, rows[c.cid].brake_extra_s, rows[c.cid].coast_extra_s]
        assert got == want, (c.cid, got, want)
    assert rows[2].coast_extra_s > 1.0, rows[2]   # the tail the three slow laps share
    print(f"ok session levers == independent median over {len(ids)} laps on {len(rows)} rows")


def test_the_coaching_cells_and_thirds_are_derived_once_and_follow_every_upstream_change():
    """COACHING-2: `coaching_opportunities` runs five times a refresh, and it now reads the phase
    report too, so its per-lap lever cells (`_coaching_lap_inputs`) and the report's per-lap thirds
    are MEMOIZED — a warm call runs neither `lap_window_inputs` nor `corner_phase_losses`. The memo
    is keyed on its whole input set instead of being invalidated, so the teeth are the other way
    round: the invalidations `set_timing_lines` fires (the corner and driving services') make the
    next call derive everything again, and after the best lap moves the warm session answers
    exactly what a fresh one does."""
    s = _braking_stadium_session()
    calls = {"cells": 0, "thirds": 0}
    real_cells, real_thirds = K.lap_window_inputs, K.corner_phase_losses

    def cells(*a, **k):
        calls["cells"] += 1
        return real_cells(*a, **k)

    def thirds(*a, **k):
        calls["thirds"] += 1
        return real_thirds(*a, **k)

    K.lap_window_inputs, K.corner_phase_losses = cells, thirds
    try:
        first = repr(s.coaching_opportunities())
        cold = dict(calls)
        assert cold["cells"] > 0 and cold["thirds"] > 0, cold
        for _ in range(4):
            assert repr(s.coaching_opportunities()) == first
        assert calls == cold, f"a warm call derived its inputs again: {calls} after {cold}"
        s.corners.invalidate()
        s.driving.invalidate()
        assert repr(s.coaching_opportunities()) == first
        assert calls == {k: 2 * v for k, v in cold.items()}, (
            f"after the re-segment's invalidations the memo still answered: {calls}, cold {cold}")
    finally:
        K.lap_window_inputs, K.corner_phase_losses = real_cells, real_thirds

    fresh = _braking_stadium_session()
    for sess in (s, fresh):          # the best lap moves, as a test seeds it
        sess._best_cache = 1
        sess.corners.invalidate()
        sess.driving.invalidate()
    moved = repr(s.coaching_opportunities())
    assert moved != first, "moving the best lap changed nothing — the comparison below is vacuous"
    assert moved == repr(fresh.coaching_opportunities()), "the warm session kept a stale answer"
    print(f"ok coaching memo: cold {cold}, warm 0, re-derived after invalidation, follows the best")


def test_the_consistency_row_states_the_iqr_its_gate_reads_never_sigma():
    """ADV-4 (QA r4). "laps vary ±1.28 s" printed σ on SD3h C1 while the row's own evidence gate
    reads the interquartile range (0.31 s there): 90 % of the laps sat inside the printed band. The
    spread sentence ("line" until COACHING-5) states the middle half; a row with no measured
    evidence states no spread."""
    import dataclasses

    ev = K.Evidence(n_laps=62, reach_laps=4, reach=K.REACH_RARE, iqr=0.309, abstain=K.ABSTAIN_NONE)
    opp = dataclasses.replace(_opp_with(K.REASON_CONSISTENCY, K._NO_PHASES, sigma=1.278),
                              evidence=ev)
    sent = K.reason_sentence(opp, reach=False)
    assert sent == "consistency: middle half of laps spans 0.31 s", sent
    assert "1.28" not in sent and "±" not in sent, sent
    bare = _opp_with(K.REASON_CONSISTENCY, K._NO_PHASES, sigma=1.278)  # _NO_EVIDENCE, n_laps 0
    assert K.reason_sentence(bare) == "consistency", K.reason_sentence(bare)
    print(f"ok ADV-4 consistency copy: {sent!r}; unmeasured: {K.reason_sentence(bare)!r}")


# ----------------------------------------------- D2: entry/apex/exit Δt-vs-best decomposition
def _flat_trace(d0: float, d1: float, v_kmh: float, n: int = 200):
    """A constant-speed lap as the decomposition now reads it: (dist, ELAPSED). Constant v keeps
    the clock analytic — the time over a span L (m) at v (m/s) is exactly L/v — so the thirds are
    exact. (These fixtures used to hand back speed, because the thirds were ∫ds/v; they are now
    read off the lap's own clock, the same quantity `segment_times` measures.)"""
    dist = np.linspace(d0, d1, n)
    return dist, (dist - d0) / (float(v_kmh) / 3.6)


def _clock_from_speed(dist: np.ndarray, v_kmh: np.ndarray) -> np.ndarray:
    """The elapsed array a piecewise speed profile implies: cumulative ∫ds/v. For a fixture whose
    speed changes mid-window, this is the exact clock that speed would have produced."""
    v_mps = np.maximum(np.asarray(v_kmh, float), 1e-6) / 3.6
    dt = np.diff(dist) / ((v_mps[:-1] + v_mps[1:]) / 2.0)
    return np.concatenate([[0.0], np.cumsum(dt)])


def test_phase_losses_sum_to_total_and_signs():
    """The three thirds telescope to the corner's total Δt-vs-best, and the sign is right:
    a lap slower than best ⇒ positive total; faster ⇒ negative."""
    enter, exit_ = 100.0, 220.0  # a 120 m corner window
    best_dist, best_t = _flat_trace(0.0, 400.0, 80.0)   # best is fast everywhere
    # SLOWER lap: 72 km/h through the window -> positive Δt over every third.
    slow_dist, slow_t = _flat_trace(0.0, 400.0, 72.0)
    pl = K.corner_phase_losses(slow_dist, slow_t, best_dist, best_t, enter, exit_)
    # each third is 40 m: 40/(72/3.6) - 40/(80/3.6) = 40/20 - 40/22.222 = 2.0 - 1.8 = 0.2 s
    for v in pl.as_tuple():
        assert v > 0, ("slower than best must be a positive loss per third", pl)
    assert abs(pl.total - sum(pl.as_tuple())) < 1e-9, "total must equal the sum of the thirds"
    expected_total = (exit_ - enter) / (72.0 / 3.6) - (exit_ - enter) / (80.0 / 3.6)
    assert abs(pl.total - expected_total) < 1e-3, (pl.total, expected_total)
    # FASTER lap ⇒ negative total (each third negative).
    fast_dist, fast_t = _flat_trace(0.0, 400.0, 88.0)
    pf = K.corner_phase_losses(fast_dist, fast_t, best_dist, best_t, enter, exit_)
    assert pf.total < 0 and all(v < 0 for v in pf.as_tuple()), pf
    print(f"ok phases: thirds sum to total; slow⇒+{pl.total:.3f}s, fast⇒{pf.total:.3f}s")


def test_phase_losses_all_on_entry_attributes_to_entry():
    """A lap that loses ALL its time in the entry third (slow there, on-best elsewhere) attributes
    the loss to entry — entry positive, apex/exit ~0, dominant == PHASE_ENTRY."""
    enter, exit_ = 100.0, 220.0  # thirds: [100,140] entry, [140,180] apex, [180,220] exit
    best_dist, best_t = _flat_trace(0.0, 400.0, 80.0)
    # Lap is 60 km/h in the entry third only, matches best (80) elsewhere. Build piecewise.
    n = 600
    lap_dist = np.linspace(0.0, 400.0, n)
    lap_v = np.full(n, 80.0)
    lap_v[(lap_dist >= 100.0) & (lap_dist < 140.0)] = 60.0
    lap_t = _clock_from_speed(lap_dist, lap_v)
    pl = K.corner_phase_losses(lap_dist, lap_t, best_dist, best_t, enter, exit_)
    assert pl.dominant == K.PHASE_ENTRY, pl
    assert pl.entry > 0.0, pl
    # apex/exit are on-best ⇒ ~0 (a tiny residual is just boundary interpolation smear at the
    # speed step, << the entry loss).
    assert abs(pl.apex) < 0.01 and abs(pl.exit) < 0.01, ("apex/exit on-best ~0", pl)
    # entry ≈ the whole loss; the thirds still sum to the total
    assert abs(pl.total - sum(pl.as_tuple())) < 1e-9
    assert pl.entry > 0.9 * pl.total, ("entry holds the loss", pl)
    print(f"ok phases-entry: dominant=entry, entry={pl.entry:.3f}s apex={pl.apex:.3f} "
          f"exit={pl.exit:.3f}")


def test_phase_thirds_telescope_to_the_corners_own_time():
    """THE INVARIANT THE ∫ds/v DECOMPOSITION DID NOT HOLD: the three thirds are the corner's own
    time, split three ways — so they must sum to exactly what the Corners table reports for that
    corner (`corners.lap_corner_stats(...).time`), and the Δt triple must sum to exactly that
    row's `delta` vs best.

    It used to be an ∫ds/v approximation of the smoothed speed channel while the table read the
    lap's clock, and the two disagreed on EVERY corner. Measured on the best lap of the D24 0060
    pair, where there is no drift and nothing to compare against:

        C7   clock 4.484 s  vs  ∫ds/v 4.870 s   (+0.385, +8.6%)   apex 31.1 km/h
        C11  clock 6.384 s  vs  ∫ds/v 6.877 s   (+0.493, +7.7%)   apex 19.2 km/h

    r = -0.46 between apex speed and the signed error — 1/v amplifies a speed error exactly where
    the kart is slowest, which is where a corner's time is largest. On the coaching panel that
    error sat beside a true-clock "time lost" and, on 4 of 11 D24 rows, netted the opposite sign.
    This test fails if anyone reintroduces an estimator here."""
    corner_list = _corners(3)
    total = 400.0
    # A lap whose speed varies over the whole trace, so an integral and a clock cannot agree by
    # accident: the clock is built from the speed profile, then only the clock is handed over.
    dist = np.linspace(0.0, total, 800)
    v_kmh = 60.0 + 25.0 * np.sin(dist / 40.0)          # 35-85 km/h, slowest inside the corners
    elapsed = _clock_from_speed(dist, v_kmh)
    stats = corners_mod.lap_corner_stats(corner_list, total, dist, v_kmh, elapsed)
    for c, st in zip(corner_list, stats, strict=True):
        thirds = K.corner_best_thirds(dist, elapsed, c.enter, c.exit,
                                      corner_dist_total=total, best_total=total)
        assert abs(sum(thirds) - st.time) < 1e-9, (
            f"C{c.cid}: thirds sum to {sum(thirds):.6f} s but the Corners table says "
            f"{st.time:.6f} s — the decomposition is measuring a different quantity again")

    # ...and the Δt triple telescopes to the same row's delta vs best.
    slow_v = v_kmh * 0.92
    slow_elapsed = _clock_from_speed(dist, slow_v)
    ref = corners_mod.lap_corner_stats(corner_list, total, dist, v_kmh, elapsed)
    slow_stats = corners_mod.lap_corner_stats(corner_list, total, dist, slow_v, slow_elapsed,
                                              ref=ref)
    for c, st in zip(corner_list, slow_stats, strict=True):
        pl = K.corner_phase_losses(dist, slow_elapsed, dist, elapsed, c.enter, c.exit,
                                   corner_dist_total=total, lap_total=total, best_total=total)
        assert abs(pl.total - st.delta) < 1e-9, (
            f"C{c.cid}: thirds net {pl.total:+.6f} s but the row's delta is {st.delta:+.6f} s")
        assert pl.total > 0, ("a slower lap must decompose to a positive net", c.cid, pl)
    print("ok phase-thirds: sum == the Corners table's own corner time, and the triple == its "
          "delta, on every corner")


def test_phase_losses_are_deterministic_and_degenerate_is_zero():
    best_dist, best_t = _flat_trace(0.0, 400.0, 80.0)
    slow_dist, slow_t = _flat_trace(0.0, 400.0, 72.0)
    a = K.corner_phase_losses(slow_dist, slow_t, best_dist, best_t, 100.0, 220.0)
    b = K.corner_phase_losses(slow_dist, slow_t, best_dist, best_t, 100.0, 220.0)
    assert a == b, "corner_phase_losses must be deterministic"
    # a degenerate (exit <= enter) window, and a too-short trace, both ⇒ zero phases
    deg = K.corner_phase_losses(slow_dist, slow_t, best_dist, best_t, 220.0, 220.0)
    assert deg.as_tuple() == (0.0, 0.0, 0.0), deg
    short = K.corner_phase_losses(np.array([1.0]), np.array([0.1]), best_dist, best_t,
                                  100.0, 220.0)
    assert short.as_tuple() == (0.0, 0.0, 0.0), short
    print("ok phases-det: identical across calls; degenerate window/short trace ⇒ zero")


def test_phase_losses_projected_onto_each_laps_own_odometer():
    """The corner window is in the reference (best) odometer; for a lap whose own odometer is
    scaled vs the basis, the window projects onto that lap's odometer (d·lap_total/basis_total) so
    the third boundaries land on the SAME track fraction on both laps. A lap that is 1.05× longer
    in odometer but takes the SAME time per track-fraction (speed scaled 1.05× too) integrates to
    ~0 loss — proving the boundaries are projected, not taken literally."""
    enter, exit_ = 100.0, 220.0
    corner_total = 400.0
    best_dist, best_t = _flat_trace(0.0, 400.0, 80.0)          # best lap == corner basis frame
    # 1.05× longer odometer AND 1.05× faster ⇒ same time over the same track fraction.
    s = 1.05
    lap_total = corner_total * s
    lap_dist, lap_t = _flat_trace(0.0, lap_total, 80.0 * s)
    pl = K.corner_phase_losses(lap_dist, lap_t, best_dist, best_t, enter, exit_,
                               corner_dist_total=corner_total, lap_total=lap_total,
                               best_total=corner_total)
    assert all(abs(v) < 1e-6 for v in pl.as_tuple()), ("projected boundaries ⇒ ~0 loss", pl)
    # Without projection (literal window on the longer-odometer lap) the same trace WOULD register
    # a loss — the window covers a 1.05× longer slice of track. Confirms projection is doing work.
    pl_literal = K.corner_phase_losses(lap_dist, lap_t, best_dist, best_t, enter, exit_)
    assert pl_literal.total < -1e-3, ("literal (unprojected) window differs", pl_literal)
    print(f"ok phases-proj: projected per-lap ⇒ {pl.as_tuple()}; literal ⇒ {pl_literal.total:.3f}s")


def test_summarize_attaches_phase_decomposition():
    """summarize takes each row's PhaseLoss from `phases_by_cid` exactly as handed in (the phase
    report's median triple — COACHING-2); a corner absent from it, or None there, gets zero phases
    and so no "most of it on" clause."""
    corners, best, times, lap_times = _one_corner_lossy(0.5)
    args = (corners, list(range(len(lap_times))), lap_times, times, best)
    triple = (0.021, 0.094, -0.013)
    opp = K.summarize(*args, sigmas_by_cid={1: 0.03}, **_levers(times, best, apex=97.0),
                      phases_by_cid={1: triple})
    pl = opp.rows[0].phases
    assert pl.as_tuple() == triple, pl
    assert "most of it on the apex" in K.reason_sentence(opp.rows[0]), K.reason_sentence(opp.rows[0])
    for absent in (None, {}, {1: None}):
        opp0 = K.summarize(*args, sigmas_by_cid={1: 0.03}, **_levers(times, best, apex=97.0),
                           phases_by_cid=absent)
        assert opp0.rows[0].phases.as_tuple() == (0.0, 0.0, 0.0), absent
        assert "most of it on" not in K.reason_sentence(opp0.rows[0])
    print(f"ok summarize-phases: row thirds {pl.as_tuple()} as handed in; absent ⇒ zero")


def _opp_with(reason_kind: str, phases: "K.PhaseLoss", *, time_lost: float = 0.30,
              **reason_kw) -> "K.Opportunity":
    """A hand-built Opportunity with a chosen reason kind + phase decomposition, for the copy
    (M4/M5/M6) guards that must be deterministic regardless of the summarize plumbing."""
    reason = K.Reason(kind=reason_kind, contribution=reason_kw.pop("contribution", 0.1),
                      apex_speed_deficit=reason_kw.pop("apex_speed_deficit", 0.0),
                      brake_extra_s=reason_kw.pop("brake_extra_s", 0.0),
                      coast_extra_s=reason_kw.pop("coast_extra_s", 0.0),
                      sigma=reason_kw.pop("sigma", 0.05),
                      apex_speed_gain=reason_kw.pop("apex_speed_gain", 0.0),
                      exit_speed_gain=reason_kw.pop("exit_speed_gain", 0.0))
    return K.Opportunity(cid=1, direction=-1, time_lost=time_lost, entry_dist=50.0,
                         reason=reason, phases=phases)


def test_m5_phase_clause_is_reason_aware():
    """M5: the "most of it on <phase>" clause reads as a FIX LOCATION, so it must only be appended
    when the dominant third matches the reason's natural lever phase. A BRAKING (entry/approach)
    reason whose EXIT third dominates must NOT read "brake … — most of it on exit" (nonsense — an
    entry fix pointed at the exit); it must read as a consequence instead ("… and it carries to
    exit"). The matching case (braking + entry-dominant) keeps the fix-location clause."""
    # Exit dominates (>= half of the positive total) but the reason is a braking/entry lever.
    exit_dom = K.PhaseLoss(entry=0.02, apex=0.02, exit=0.20)
    brake_opp = _opp_with(K.REASON_BRAKING, exit_dom, brake_extra_s=0.5)
    sent = K.reason_sentence(brake_opp)
    assert "most of it on exit" not in sent, ("an entry fix must not point at the exit", sent)
    assert "carries to exit" in sent, ("the incompatible phase reads as a consequence", sent)
    assert sent.startswith("brake later"), sent
    # The compatible case: braking reason with the ENTRY third dominant -> the fix-location clause.
    entry_dom = K.PhaseLoss(entry=0.20, apex=0.02, exit=0.02)
    brake_entry = _opp_with(K.REASON_BRAKING, entry_dom, brake_extra_s=0.5)
    assert "most of it on entry" in K.reason_sentence(brake_entry), K.reason_sentence(brake_entry)
    # An APEX reason with the apex third dominant -> "most of it on the apex" (compatible).
    apex_dom = K.PhaseLoss(entry=0.02, apex=0.20, exit=0.02)
    apex_opp = _opp_with(K.REASON_APEX, apex_dom, apex_speed_deficit=5.0)
    assert "most of it on the apex" in K.reason_sentence(apex_opp), K.reason_sentence(apex_opp)
    # The CONSISTENCY (spread) reason is phase-agnostic -> the plain fix-location clause on any
    # dominant third.
    spread_opp = _opp_with(K.REASON_CONSISTENCY, exit_dom, sigma=0.2)
    assert "most of it on exit" in K.reason_sentence(spread_opp), K.reason_sentence(spread_opp)
    spread_entry = _opp_with(K.REASON_CONSISTENCY, entry_dom, sigma=0.2)
    assert "most of it on entry" in K.reason_sentence(spread_entry)
    # A measured LINE trades apex speed for the exit (COACHING-5): apex/exit are its phases, and an
    # entry-dominant loss reads as where it shows, not where the line is fixed.
    line_exit = _opp_with(K.REASON_LINE, exit_dom, apex_speed_gain=-2.0, exit_speed_gain=1.5)
    assert K.reason_sentence(line_exit).endswith("km/h) — most of it on exit"), \
        K.reason_sentence(line_exit)
    line_entry = _opp_with(K.REASON_LINE, entry_dom, apex_speed_gain=-2.0, exit_speed_gain=1.5)
    assert K.reason_sentence(line_entry).endswith("km/h), and it carries to entry"), \
        K.reason_sentence(line_entry)
    print("ok M5 reason-aware clause: entry fix never 'most of it on exit'; compatible phases keep it")


def test_m6_raw_channel_number_is_a_cause_not_a_gain():
    """M6: brake_extra_s / coast_extra_s are raw driving-channel CAUSES that can exceed the corner's
    whole time_lost — the sentence must phrase them as a cause ("~N s longer on the brakes"), never
    as a "+N s" recoverable gain larger than the corner's own measured loss."""
    # brake_extra_s (1.40 s) is 8.5x the corner's whole loss (0.16 s) — the M6 fixture shape.
    opp = _opp_with(K.REASON_BRAKING, K._NO_PHASES, time_lost=0.16, brake_extra_s=1.40)
    sent = K.reason_sentence(opp)
    assert "1.40 s longer on the brakes" in sent, sent
    assert "+1.40" not in sent and "+" not in sent, ("the raw cause must not read as a +gain", sent)
    # coasting mirrors it.
    opp_c = _opp_with(K.REASON_COASTING, K._NO_PHASES, time_lost=0.16, coast_extra_s=1.40)
    assert "1.40 s longer coasting" in K.reason_sentence(opp_c), K.reason_sentence(opp_c)
    print("ok M6: raw brake/coast seconds read as a cause, never a +gain above the corner's loss")


def test_brake_approach_window_and_coast_only_when_best_lacks_it():
    """A brake/coast that the BEST lap matches is NOT a loss (the difference is what counts);
    and a brake event OUTSIDE the corner approach window is ignored."""
    corners, best, times, lap_times = _one_corner_lossy(0.5)
    # identical brake on both laps -> brake contribution 0 (falls back to consistency)
    same_brake = [_brake(onset_dist=35.0, duration=0.7)]
    same_s = K.lap_window_inputs(corners, same_brake, [])[0]
    assert same_s == [0.7], same_s   # the application IS counted — on both laps alike
    opp = K.summarize(corners, list(range(len(lap_times))), lap_times, times, best, sigmas_by_cid={1: 0.10},
                      **_levers(times, best, brake=same_s, best_brake=same_s))
    assert opp.rows[0].reason.kind == K.REASON_CONSISTENCY, opp.rows[0].reason
    # a brake far before the approach window (outside [enter-30, exit]) is ignored
    far_brake = [_brake(onset_dist=-100.0, duration=2.0)]
    far_s = K.lap_window_inputs(corners, far_brake, [])[0]
    assert far_s == [0.0], far_s
    opp2 = K.summarize(corners, list(range(len(lap_times))), lap_times, times, best, sigmas_by_cid={1: 0.10},
                       **_levers(times, best, brake=far_s))
    assert opp2.rows[0].reason.kind == K.REASON_CONSISTENCY, opp2.rows[0].reason
    print("ok windows: matched brake/coast not a loss; out-of-window brake ignored")


# ----------------------------------------------------------------------- determinism
def test_summarize_is_deterministic():
    corners = _corners(4)
    best = [5.0, 6.0, 7.0, 4.0]
    rng = np.random.default_rng(3)
    times = [[best[j] + (0.4 if j == 2 else 0.1) + rng.normal(0, 0.02) for j in range(4)]
             for _ in range(6)]
    lap_times = [sum(r) for r in times]
    brake_s, coast_s = K.lap_window_inputs(corners, [_brake(220.0, duration=0.7)],
                                           [_coast(260.0, 280.0)])
    kw = dict(sigmas_by_cid={1: 0.1, 2: 0.2, 3: 0.05, 4: 0.05},
              **_levers(times, best, brake=brake_s, coast=coast_s, apex=[99.0, 100.0, 97.0, 100.0]))
    a = K.summarize(corners, [0, 1, 2, 3, 4, 5], lap_times, times, best, **kw)
    b = K.summarize(corners, [0, 1, 2, 3, 4, 5], lap_times, times, best, **kw)
    assert a == b, "summarize must be byte-identical across calls (determinism)"
    print("ok determinism: identical Opportunities across two calls")


# ----------------------------------------------------------------------- gates
def test_too_few_laps_is_friendly_excluded_state():
    corners = _corners(3)
    best = [5.0, 6.0, 7.0]
    times = [[5.1, 6.1, 7.1], [5.2, 6.0, 7.3]]  # only 2 laps < MIN_LAPS
    lap_times = [sum(r) for r in times]
    opp = K.summarize(corners, [0, 1], lap_times, times, best, sigmas_by_cid={})
    assert opp.enough is False and opp.rows == [] and opp.n_laps == 2
    print("ok gate: < MIN_LAPS -> enough=False, no rows, no crash")


def test_no_corners_or_no_loss_excluded():
    # no corners
    opp = K.summarize([], [0, 1, 2], [70, 71, 72], [[], [], []], [], {})
    assert opp.enough is False and opp.rows == []
    # enough laps + corners but NO corner loses time -> enough=True but no rows (dialog shows the
    # "nice driving" empty state)
    corners = _corners(2)
    best = [5.0, 6.0]
    times = [[5.0, 6.0], [5.0, 6.0], [5.0, 6.0]]  # the typical lap matches best everywhere
    opp2 = K.summarize(corners, [0, 1, 2], [11.0, 11.0, 11.0], times, best, {})
    assert opp2.enough is True and opp2.rows == []
    print("ok gate: no corners -> excluded; no loss -> enough but empty rows")


# ---------------------------------------- D13: coaching row halves share ONE baseline (local best)
def test_brake_window_projected_onto_each_laps_own_odometer():
    """D13 (odometer-frame): a corner's [enter, exit] is in the BEST-lap (reference) odometer, but
    each lap's brake events live in its OWN odometer. `lap_window_inputs` (the per-lap cells the
    braking reason takes its median over) must project the window onto the lap's own odometer
    before matching. Here the corner is [50, 90] in a 1000 m reference frame; the lap is 1100 m
    long, so its window is [55, 99]. A brake at onset 96 m (inside the PROJECTED [55-30, 99]
    window, but OUTSIDE the un-projected [50-30, 90]) must count — proving the projection
    happened; end to end, the slow laps' habit then reads BRAKING."""
    corners, best, times, lap_times = _one_corner_lossy(0.5)  # one corner: enter 50, exit 90
    med_brakes = [_brake(onset_dist=96.0, duration=0.9)]   # in projected [25, 99], not raw [20, 90]
    best_brakes = [_brake(onset_dist=40.0, duration=0.3)]  # best frame == reference frame here
    lap_s = K.lap_window_inputs(corners, med_brakes, [], corner_dist_total=1000.0,
                                lap_total=1100.0)[0]
    best_s = K.lap_window_inputs(corners, best_brakes, [], corner_dist_total=1000.0,
                                 lap_total=1000.0)[0]
    assert lap_s == [0.9] and best_s == [0.3], (lap_s, best_s)
    opp = K.summarize(corners, list(range(len(lap_times))), lap_times, times, best,
                      sigmas_by_cid={1: 0.03}, **_levers(times, best, brake=lap_s, best_brake=best_s))
    r = opp.rows[0]
    assert r.reason.kind == K.REASON_BRAKING, r.reason
    assert abs(r.reason.brake_extra_s - 0.6) < 1e-9  # 0.9 - 0.3
    # control: the SAME events WITHOUT the totals (identity projection) leave the brake outside the
    # un-projected window -> it does NOT count -> the row falls back to CONSISTENCY.
    raw_s = K.lap_window_inputs(corners, med_brakes, [])[0]
    assert raw_s == [0.0], raw_s
    opp0 = K.summarize(corners, list(range(len(lap_times))), lap_times, times, best,
                       sigmas_by_cid={1: 0.03}, **_levers(times, best, brake=raw_s, best_brake=best_s))
    assert opp0.rows[0].reason.kind == K.REASON_CONSISTENCY, opp0.rows[0].reason
    print("ok D13 odometer-frame: corner window projected onto each lap's own odometer for braking")


def test_reason_window_is_the_same_drift_gated_window_the_phases_use():
    """C1: a corner's [enter, exit] lives in the REFERENCE odometer, and on a drifted lap the
    window the BRAKE/COAST evidence is matched in must be the spatially aligned one — the single
    warp `lap_corner_stats`, `segment_times` and the phase triple already read — not the bare
    normalized scale `d·lap_total/ref_total`. Since ADV-1 that window is `lap_window_inputs`'.

    Fixture (both laps down the same straight line, so the spatial match is exact and the two
    projections are analytic): reference 1000 m, typical lap 1050 m — 5 % line-length drift, ten
    times the gate. The spatial match therefore maps reference metre d onto lap metre d, while the
    normalized projection maps it onto 1.05·d. The one corner is [50, 90] reference, so the gated
    window is [50, 90] and the normalized one [52.5, 94.5] — 4.5 m of daylight at the exit.

    The lap brakes at 92.0 m, which on the track is 2 m PAST the corner exit. Under the warped
    window that application is outside the corner and contributes nothing (⇒ LINE, on the
    corner's own spread). Under the normalized window it lands inside and manufactures 0.125 s of
    "extra braking in the corner" that never happened there (⇒ BRAKING) — a row pairing a
    warp-derived phase triple with a normalized-frame reason, which is the defect."""
    corners, best, times, lap_times = _one_corner_lossy(0.5)  # one corner: enter 50, exit 90
    ref_total, lap_total = 1000.0, 1050.0
    assert corners_mod.line_length_drift(lap_total, ref_total) > 0.005

    # Straight-line traces: (ref_xs, ref_ys, ref_cum, lap_xs, lap_ys, lap_cum), xs == odometer.
    ref_x = np.linspace(0.0, ref_total, 1001)
    lap_x = np.linspace(0.0, lap_total, 1051)
    med_traces = (ref_x, np.zeros_like(ref_x), ref_x, lap_x, np.zeros_like(lap_x), lap_x)
    frame = [50.0, 90.0]

    # FIXTURE GUARD, asked of the real projection (the #286 lesson: a golden/fixture assertion must
    # ask the matcher, not the thing built from it): the two frames really do disagree here.
    align = corners_mod.lap_alignment(frame, ref_total, lap_total, traces=med_traces)
    gated = corners_mod.project_boundaries(frame, ref_total, lap_total, alignment=align)
    normalized = np.array(frame) * (lap_total / ref_total)
    assert abs(float(gated[1]) - 90.0) < 1e-6, gated
    assert float(normalized[1]) - float(gated[1]) > 2.0, (gated, normalized)

    # Constant 20 m/s, so the overlap integral is analytic.
    med_dist, med_elapsed = _flat_trace(0.0, lap_total, 72.0, n=1051)
    med_brakes = [_brake(onset_dist=92.0, onset_time=92.0 / 20.0, duration=0.5)]
    kw = dict(corner_dist_total=ref_total, lap_total=lap_total, frame=frame)
    warped = K.lap_window_inputs(corners, med_brakes, [], med_dist, med_elapsed, align=align, **kw)
    assert warped[0] == [0.0], (
        "the brake application is 2 m past the corner exit on the track; the warped window must "
        f"not count it, got {warped[0]}")
    # The SAME window the phase thirds read: `_project_window` through the same warp.
    assert K._project_window(50.0, 90.0, ref_total, lap_total, frame=frame,
                             alignment=align) == (float(gated[0]), float(gated[1]))
    opp = K.summarize(corners, list(range(len(lap_times))), lap_times, times, best,
                      sigmas_by_cid={1: 0.03}, **_levers(times, best, brake=warped[0]))
    row = opp.rows[0]
    assert row.reason.brake_extra_s == 0.0 and row.reason.kind == K.REASON_CONSISTENCY, row.reason

    # CONTROL, the normalized projection (align=None): the out-of-corner brake counts.
    normal = K.lap_window_inputs(corners, med_brakes, [], med_dist, med_elapsed, align=None, **kw)
    assert abs(normal[0][0] - 0.125) < 1e-9, normal
    ug = K.summarize(corners, list(range(len(lap_times))), lap_times, times, best,
                     sigmas_by_cid={1: 0.03}, **_levers(times, best, brake=normal[0])).rows[0]
    assert ug.reason.kind == K.REASON_BRAKING, ug.reason
    print(f"ok C1 gated reason window: warped ⇒ {row.reason.kind} "
          f"(brake {row.reason.brake_extra_s:.3f} s), normalized ⇒ {ug.reason.kind} "
          f"(brake {ug.reason.brake_extra_s:.3f} s)")


def _stadium_reference(s, *, apex_scale):
    """Build a ReferenceLap for the stadium session whose speed profile is `apex_scale`× the best
    lap's — so its per-corner APEX speeds differ from the local best's. If the apex signal followed
    the reference (the D13 bug) loading this would CHANGE the reported apex deficit; the fix keeps
    it pinned to the local best, so the deficit is identical with and without the reference."""
    from studio import cross_reference
    t0, _xs, _ys, sp0, cum = s._cols_cache[0]  # the best lap (0)
    dist = np.asarray(cum, float)
    speed_kmh = np.asarray(sp0, float) * 3.6 * apex_scale
    elapsed = np.asarray(t0, float) - float(t0[0])
    return cross_reference.ReferenceLap(
        dist=dist, speed_kmh=speed_kmh, elapsed=elapsed, total_time=float(elapsed[-1]),
        source_label="ref", lap_id=0, overlay_xy=None, map_fit_rms=None,
    )


def test_apex_signal_and_loss_share_local_best_baseline_under_reference():
    """D13 (apex baseline): with a CROSS-RECORDING reference loaded, the per-corner Δ baseline for
    the lap table switches to the reference — but the coaching loss is still vs the LOCAL best, so
    the apex SIGNAL must stay vs the local best too (both halves of a row on ONE baseline). Assert
    the reported apex deficit is IDENTICAL with and without a reference whose apex speeds differ."""
    s = _stadium_session()
    base = s.coaching_opportunities()  # no reference: apex deficit measured vs local best
    base_apex = {r.cid: r.reason.apex_speed_deficit for r in base.rows}
    # Load a reference whose apex speeds are 10% lower than the local best's (so the OLD code, which
    # measured the median's apex vs the reference, would report a DIFFERENT — smaller — deficit).
    s._reference = _stadium_reference(s, apex_scale=0.90)
    s.corners.invalidate_stats()  # drop the deltas computed against the now-different baseline (F1)
    with_ref = s.coaching_opportunities()
    with_ref_apex = {r.cid: r.reason.apex_speed_deficit for r in with_ref.rows}
    assert base_apex == with_ref_apex, (base_apex, with_ref_apex)
    # and the losses (the OTHER half of the row) are also unchanged — both halves on the local best.
    base_loss = {r.cid: round(r.time_lost, 9) for r in base.rows}
    ref_loss = {r.cid: round(r.time_lost, 9) for r in with_ref.rows}
    assert base_loss == ref_loss, (base_loss, ref_loss)
    print(f"ok D13 apex baseline: apex deficit + loss unchanged by a reference {base_apex}")


# ------------------------------------------------------------------- Session wiring
def _stadium_session():
    """Bare Session (test_corners stadium idiom): 4 clean laps that all lose time in the SAME
    corner vs the best lap, plus a 5th dropout lap that must be EXCLUDED. The best lap (0) is the
    fastest; laps 1-3 are slower THROUGH ONE CORNER by construction (a slower speed profile only
    on the second half of the lap, where corner 2 lives)."""
    from _synthetic import bare_session, reset_corner_caches, reset_driving_caches
    from test_corners import elapsed_for, speed_profile, stadium

    s = bare_session(valid=[0, 1, 2, 3, 4], best=0)
    s._cols_cache = {}
    s._gmeter = SimpleNamespace(has_data=False)  # no g signal -> brake/coast empty
    # F1: corner + driving caches live in the CornerModel / DrivingChannels services now; reset
    # through the service-aware helpers (REAL corner detection; thresholds re-derive None for
    # the no-g meter, so the apex/line signals drive the coaching reasons).
    reset_corner_caches(s)
    reset_driving_caches(s)

    xs, ys, cum = stadium()
    # best lap: fast everywhere
    sp0 = speed_profile(cum, 0.7)
    t0 = 100.0 + elapsed_for(cum, sp0)
    s._cols_cache[0] = (t0, xs, ys, sp0, cum)
    # laps 1-3: same line, but SLOWER in the second half (the second corner, ~[294,...]) — a
    # multiplicative slowdown on the far half drops the apex speed there and costs time.
    lap_times = {0: float(t0[-1] - t0[0])}
    for lid, base_t in ((1, 300.0), (2, 460.0), (3, 620.0)):
        sp = speed_profile(cum, 0.7).copy()
        sp[cum > 0.55 * cum[-1]] *= 0.80   # 20% slower on the far half -> loses time in corner 2
        t = base_t + elapsed_for(cum, sp)
        s._cols_cache[lid] = (t, xs, ys, sp, cum)
        lap_times[lid] = float(t[-1] - t[0])
    # lap 4: a DROPOUT lap (interior time gap > gapfill threshold) — must be excluded
    sp4 = speed_profile(cum, 2.1)
    t4 = 800.0 + elapsed_for(cum, sp4)
    t4[len(t4) // 2:] += 1.0
    s._cols_cache[4] = (t4, xs, ys, sp4, cum)
    lap_times[4] = float(t4[-1] - t4[0])

    s.laps = SimpleNamespace(lap_time=lambda i: lap_times[i],
                             sectors=SimpleNamespace(sector_lines=[]),
                             laps_count=lambda: 5)
    return s


def test_session_coaching_opportunities_ranks_the_slow_corner():
    s = _stadium_session()
    # the dropout lap (4) is excluded from the consistency set
    assert s.consistency_lap_ids() == [0, 1, 2, 3]
    opp = s.coaching_opportunities()
    assert opp.enough is True, opp
    assert opp.rows, "expected at least one opportunity"
    corner_list = s.corners.corner_list()
    assert len(corner_list) == 2, corner_list
    # the second corner (the one the slow laps bleed time in) ranks first
    top = opp.rows[0]
    assert top.cid == 2, [(r.cid, round(r.time_lost, 3)) for r in opp.rows]
    # cross-check the time lost == direct median over laps 1-3 of (corner-2 time - best corner-2)
    best_stats = s.corners.lap_corner_stats(0)
    best_c2 = best_stats[1].time
    losses = [s.corners.lap_corner_stats(i)[1].time - best_c2 for i in (1, 2, 3)]
    assert abs(top.time_lost - float(np.median(losses))) < 1e-9, (top.time_lost, losses)
    # no g signal -> the reason falls back to apex (the slow half drops the apex speed) or consistency
    assert top.reason.kind in (K.REASON_APEX, K.REASON_CONSISTENCY), top.reason
    print(f"ok session: C{top.cid} ranked first, lost {top.time_lost:.3f}s, "
          f"reason {top.reason.kind}")


def test_session_corner_entry_media_time_projects_onto_best():
    s = _stadium_session()
    corner_list = s.corners.corner_list()
    c2 = corner_list[1]
    best = 0
    t0, _xs, _ys, _sp, cum = s._cols_cache[best]
    total_ref = float(cum[-1])  # best lap is the reference; total_lap == total_ref here
    # project the corner's enter odometer onto the best lap and read its media time
    expected = float(np.interp(c2.enter / total_ref * float(cum[-1]), cum, t0))
    got = s.corners.corner_entry_media_time(best, c2.cid)
    assert got is not None and abs(got - expected) < 1e-6, (got, expected)
    # the entry time is INSIDE the corner window's start, before the apex time
    assert t0[0] <= got <= t0[-1]
    # an unknown cid -> None (no crash)
    assert s.corners.corner_entry_media_time(best, 999) is None
    print(f"ok entry-time: C{c2.cid} entry on best lap = {got:.3f}s (== manual projection)")


def test_session_determinism_across_reloads():
    s = _stadium_session()
    a = s.coaching_opportunities()
    # clear the corner caches (simulate a recompute) and run again — must be identical. F1: the
    # corner caches live in the CornerModel service; invalidate() drops all three (basis, per-lap
    # stats, session bests) so the second call genuinely recomputes from scratch.
    from _synthetic import reset_corner_caches
    reset_corner_caches(s)
    b = s.coaching_opportunities()
    assert a == b, "coaching_opportunities must be deterministic across recomputes"
    print("ok session determinism: identical Opportunities after a cache clear")


def _braking_stadium_session():
    """Bare Session on the stadium, WITH a g signal, whose laps brake into corner 2 (the arc
    [494.25, 588.5]) with ONE identical application: 0.5 g from 20 to 12 m/s, onset at 470 m.
    Laps 1-3 then hold a 0.10 g lift-off for 20 m — between the release (theta_b * RELEASE_RATIO)
    and theta_b, so the event stays open through it — and carry the lower speed into the corner;
    the best lap (0) holds 12 m/s. Known by construction: every lap is on the brakes for the same
    application, and the tail is coasting."""
    from _synthetic import bare_session, reset_corner_caches, reset_driving_caches
    from test_corners import elapsed_for, stadium

    from studio import gmeter
    from studio._signal import G

    s = bare_session(valid=[0, 1, 2, 3], best=0)
    s._cols_cache = {}
    xs, ys, cum = stadium()
    app_m = (20.0 ** 2 - 12.0 ** 2) / (2 * 0.5 * G)

    def profile(tail_m):
        v = np.full_like(cum, 20.0)
        app = (cum >= 470.0) & (cum < 470.0 + app_m)
        v[app] = np.sqrt(20.0 ** 2 - 2 * 0.5 * G * (cum[app] - 470.0))
        s1 = 470.0 + app_m
        v[cum >= s1] = 12.0
        tail = (cum >= s1) & (cum < s1 + tail_m)
        v[tail] = np.sqrt(12.0 ** 2 - 2 * 0.10 * G * (cum[tail] - s1))
        v[cum >= s1 + tail_m] = np.sqrt(12.0 ** 2 - 2 * 0.10 * G * tail_m)
        return v

    lap_times, tt, tv = {}, [], []
    for lid, base, tail_m in ((0, 100.0, 0.0), (1, 300.0, 20.0), (2, 460.0, 20.0), (3, 620.0, 20.0)):
        sp = profile(tail_m)
        t = base + elapsed_for(cum, sp)
        s._cols_cache[lid] = (t, xs, ys, sp, cum)
        lap_times[lid] = float(t[-1] - t[0])
        tt.append(t)
        tv.append(sp * 3.6)
    s.tt, s.tv = np.concatenate(tt), np.concatenate(tv)
    s._gmeter = gmeter.GMeter(times=s.tt.copy(), lat_g=np.zeros(len(s.tt)),
                              long_g=np.zeros(len(s.tt)), cross=None, source="accl")
    s.laps = SimpleNamespace(lap_time=lambda i: lap_times[i],
                             start_timestamp=lambda i: float(s._cols_cache[i][0][0]),
                             sectors=SimpleNamespace(sector_lines=[]), laps_count=lambda: 4)
    reset_corner_caches(s)
    reset_driving_caches(s)
    return s


def test_the_brake_reason_counts_time_on_the_brakes_not_the_event_span():
    """K, through the REAL wiring (Session -> DrivingChannels -> coaching.summarize): the coaching
    row's "~X s longer on the brakes" is time ON THE BRAKES — `driving.brake_on`, the quantity the
    Stats page's braking figure counts since #421 — not the brake events' spans.

    Every lap brakes into corner 2 with the same application; the slower laps then lift off at
    0.10 g, which the release hysteresis holds the event open through. The row used to integrate
    the spans and blame the brakes for the lift-off tail ("~1.8 s longer on the brakes", with the
    same tail counted again as coasting). Measured on the owner's recordings the span read 3x the
    braking (0064 chapter 3's C1: 1.70 s for 0.60 s) and moved the reason on three ranked rows."""
    from studio import driving as D

    s = _braking_stadium_session()
    assert abs(s.driving.thresholds().theta_b - D.BRAKE_G_FLOOR) < 1e-9, s.driving.thresholds()
    med = s.coaching_opportunities().median_lap_id
    (ev_med,), (ev_best,) = s.driving.lap_brake_events(med), s.driving.lap_brake_events(0)
    assert ev_med.duration > ev_best.duration + 1.0, (ev_med, ev_best)   # the tail holds it open
    row = next(r for r in s.coaching_opportunities().rows if r.cid == 2)
    assert row.time_lost > 0.5, row
    # Not 0: the coast window smears the application's trailing edge into the tail, and this
    # lap is sampled every 1.5 m, so its 7-sample window spans ~1 s in the slow corner (0.32 s
    # here). The spans read the whole tail.
    assert row.reason.brake_extra_s < 0.5, (
        f"C2's row says ~{row.reason.brake_extra_s:.2f} s longer on the brakes, but every lap is on "
        f"the brakes for the same application: the typical lap's event spans {ev_med.duration:.2f} s "
        f"through its lift-off tail against the best lap's {ev_best.duration:.2f} s")
    assert row.reason.kind == K.REASON_COASTING and row.reason.coast_extra_s > 1.0, row.reason
    print(f"ok brake reason: {row.reason.brake_extra_s:.2f} s longer on the brakes (spans "
          f"{ev_med.duration:.2f} vs {ev_best.duration:.2f} s), reason {row.reason.kind} "
          f"({row.reason.coast_extra_s:.2f} s coasting)")


def test_session_gate_under_min_laps():
    """A session with only 2 clean laps yields the friendly excluded state."""
    from _synthetic import bare_session, reset_corner_caches, reset_driving_caches
    from test_corners import elapsed_for, speed_profile, stadium

    s = bare_session(valid=[0, 1], best=0)
    s._cols_cache = {}
    s._gmeter = SimpleNamespace(has_data=False)
    reset_corner_caches(s)  # F1: corner + driving caches live in the services now
    reset_driving_caches(s)
    xs, ys, cum = stadium()
    for lid, ph, base in ((0, 0.7, 100.0), (1, 2.1, 300.0)):
        sp = speed_profile(cum, ph)
        t = base + elapsed_for(cum, sp)
        s._cols_cache[lid] = (t, xs, ys, sp, cum)
    lt = {i: float(s._cols_cache[i][0][-1] - s._cols_cache[i][0][0]) for i in (0, 1)}
    s.laps = SimpleNamespace(lap_time=lambda i: lt[i],
                             sectors=SimpleNamespace(sector_lines=[]), laps_count=lambda: 2)
    opp = s.coaching_opportunities()
    assert opp.enough is False and opp.rows == [], opp
    print("ok session gate: 2 clean laps -> enough=False, no crash")


# ----------------------------------------------------------------------- UI (offscreen)
# The dialog half of this file makes 12 geometry assertions (column widths, row heights), all of
# them functions of the FONT — so it runs in the app's real regime, not Qt's default stack. See
# tests/_qtapp.py; W10-03.
_APP = themed_app()


def _qapp():
    return _APP


def _settle(n=6):
    for _ in range(n):
        _APP.processEvents()


def _populated_opps():
    corners = _corners(4)
    best = [5.0, 6.0, 7.0, 4.0]
    # Two laps ON the baseline + three slower — the shape a real session has (the best lap is one
    # of the candidate laps), so the corners are REACHED and survive the per-corner evidence gate.
    # C1 loses 0.6 s, the rest 0.05 s.
    slow = [best[j] + (0.6 if j == 0 else 0.05) for j in range(4)]
    times = [list(best), list(best)] + [list(slow) for _ in range(3)]
    lap_times = [sum(r) for r in times]
    return K.summarize(corners, list(range(len(lap_times))), lap_times, times, best,
                       sigmas_by_cid={1: 0.05, 2: 0.02, 3: 0.02, 4: 0.02},
                       **_levers(times, best, apex=[95.0, 100.0, 100.0, 100.0]))


_FULL_WINDOW = (1432, 808)   # the lap panel maximized on the 1440x900 default window
_PAGES: list = []            # built pages stay alive until their test ends (`_close_pages`)


def _full_window_page(opp, directions=None, size=_FULL_WINDOW):
    """The Coaching page over `opp`, shown and settled at `size` (default: full-window, where the
    width budget gives every optional column its room). The stand-in session offers exactly what a
    real one does for the page: its opportunities and its braking directions (L8 retired the
    braking habit, `coaching_brake_points`, that no Coaching row had printed since L7)."""
    from studio.coaching_panel import OpportunitiesPanel

    class _S:
        def coaching_opportunities(self):
            return opp

        def coaching_brake_direction(self):
            return directions or {}

    page = OpportunitiesPanel(_S())
    _PAGES.append(page)
    page.resize(*size)
    page.show()
    _settle()
    return page


def _close_pages():
    """Close every page `_full_window_page` showed: the test that built them calls this last. Held
    (a dropped page is deleted mid-expression) and left SHOWN, a 1432×808 top-level stayed over
    the later tests' windows — under `pytest`, which runs the file in order, the debrief hero's
    hover test moved the mouse onto it and read the wrong cursor."""
    while _PAGES:
        page = _PAGES.pop()
        page.close()
        page.deleteLater()
    _settle()


def test_the_full_window_page_has_the_modals_columns_and_jump_emits():
    """R11: the Coaching page replaced the modal that rendered its ranking a second time. Full-window
    it carries that modal's two extra columns — the D2 Entry·Apex·Exit bar and a Jump per row — and
    a Jump emits (cid, entry_dist) for the app to act on. The header's hover says what the modal's
    title used to — since COACHING-2 that the reasons AND the bars are medians over the clean laps,
    so it names no lap (it named the typical lap, as the 1-based lap NUMBER, M9)."""
    _qapp()
    from studio.coaching_panel import (
        _PANEL_COL_GO,
        _PANEL_COL_PHASES,
        _PANEL_COL_REACH,
        _PANEL_COL_REASON,
        PhaseBar,
    )
    opp = _populated_opps()
    page = _full_window_page(opp)
    t = page.table
    assert t.rowCount() == len(opp.rows)
    assert not any(t.isColumnHidden(c) for c in (_PANEL_COL_REACH, _PANEL_COL_PHASES,
                                                  _PANEL_COL_GO)), "full-window shows every column"
    assert t.item(0, 0).text().startswith(f"C{opp.rows[0].cid}")
    assert t.item(0, 1).text() == f"+{opp.rows[0].time_lost:.2f} s"
    ev = opp.rows[0].evidence
    assert t.item(0, _PANEL_COL_REACH).text() == f"{ev.reach_laps} of {ev.n_laps} laps", \
        t.item(0, _PANEL_COL_REACH).text()
    assert isinstance(t.cellWidget(0, _PANEL_COL_PHASES), PhaseBar)
    assert "apex speed" in t.item(0, _PANEL_COL_REASON).text()
    tip = page.summary_label.toolTip()
    assert "the Entry·Apex·Exit bars are medians over your clean laps." in tip, tip
    assert not re.search(r"\blap \d", tip), f"the hover names a lap: {tip}"
    calls = []
    page.jump_requested.connect(lambda c, d: calls.append((c, d)))
    go = t.cellWidget(0, _PANEL_COL_GO).jump   # the cell is ActionCell: Jump (+ Compare)
    assert not go.autoDefault(), "B10: focused-default styling repainted the arrow amber-on-amber"
    go.click()
    assert calls == [(opp.rows[0].cid, opp.rows[0].entry_dist)], calls
    print(f"ok page: {t.rowCount()} rows full-window, bars + Jump shown, Jump -> {calls[0]}")
    _close_pages()


def _direction(cid, rho, p=0.01, n_laps=20, family=1, p_holm=None):
    """A coaching.BrakeDirection; a family of one by default, where Holm's p IS the raw p."""
    return K.BrakeDirection(cid=cid, n_laps=n_laps, rho=rho, p=p, family=family,
                            p_holm=p if p_holm is None else p_holm)


def test_the_braking_direction_is_a_rank_test_over_the_laps():
    """L7: `brake_direction` is Spearman ρ of the onset against the time through the corner, with
    a seeded two-sided permutation p. Pinned on laps whose answer is known by construction."""
    rng = np.random.default_rng(7)
    n = 24
    onsets = np.sort(rng.uniform(80.0, 110.0, n))
    # Later onset -> quicker pass, monotone: ρ is exactly −1 and no shuffle of 24 laps reaches it.
    quick = K.brake_direction(3, onsets, 6.0 - 0.01 * onsets)
    assert quick.rho == -1.0 and quick.n_laps == n, quick
    assert quick.p == 1.0 / (K.BRAKE_DIRECTION_DRAWS + 1.0), quick.p
    assert quick.verdict == K.BRAKE_LATER
    # The mirror image says "earlier": the line can point either way.
    slow = K.brake_direction(3, onsets, 5.0 + 0.01 * onsets)
    assert slow.rho == 1.0 and slow.verdict == K.BRAKE_EARLIER, slow
    # Unrelated times: no verdict, and the same call renders the same p (seeded per corner).
    noise = rng.permutation(np.linspace(5.0, 6.0, n))
    a, b = K.brake_direction(3, onsets, noise), K.brake_direction(3, onsets, noise)
    assert a == b and a.p > K.BRAKE_DIRECTION_ALPHA and a.verdict is None, a
    # Ties take their mean rank (Spearman's convention), and a constant side reads ρ 0, p 1.
    tied = K.brake_direction(3, [1.0, 1.0, 2.0, 3.0], [4.0, 3.0, 2.0, 1.0])
    assert abs(tied.rho - float(np.corrcoef([0.5, 0.5, 2.0, 3.0], [3.0, 2.0, 1.0, 0.0])[0, 1])) < 1e-12
    assert K.brake_direction(3, onsets, np.full(n, 5.5)) == K.BrakeDirection(3, n, 0.0, 1.0, 1, 1.0)
    # The braking habit's floor: a corner with fewer pairs is absent, not tested — and not counted
    # in the family either, so the one corner left is a family of one.
    pairs = {1: list(zip(onsets[:K.MIN_BRAKE_LAPS - 1], noise[:K.MIN_BRAKE_LAPS - 1], strict=True)),
             2: list(zip(onsets, 6.0 - 0.01 * onsets, strict=True))}
    got = K.brake_directions(pairs)
    assert set(got) == {2} and got[2].verdict == K.BRAKE_LATER, got
    assert (got[2].family, got[2].p_holm) == (1, got[2].p), got[2]
    print(f"ok L7 rank test: ρ −1 -> later (p {quick.p:.5f}), ρ +1 -> earlier, noise p {a.p:.3f}")


def test_the_line_is_corrected_for_every_corner_the_recording_tested():
    """L7: choosing WHERE to speak is a search over the recording's corners, so a line needs its
    corner to survive Holm's step-down over every corner tested there, at BRAKE_DIRECTION_ALPHA.
    (refused-2026-09.md §16 lists the working-set corners that fire uncorrected; coaching.py's table
    has the ones that survive.)"""
    # Holm on a textbook family: all four raw p are under 0.05; two survive the correction.
    got = K.holm_adjust([0.01, 0.04, 0.03, 0.005])
    assert all(abs(g - w) < 1e-12 for g, w in zip(got, [0.03, 0.06, 0.06, 0.02], strict=True)), got
    assert K.holm_adjust([0.6, 0.7]) == [1.0, 1.0] and K.holm_adjust([]) == []
    # A corner whose laps separate a direction when tested ALONE ...
    n = 20
    on = np.arange(n, dtype=float)
    moderate = list(zip(on, -on + np.random.default_rng(4).normal(0.0, 9.0, n), strict=True))
    alone = K.brake_directions({2: moderate})[2]
    assert alone.p < K.BRAKE_DIRECTION_ALPHA and alone.verdict == K.BRAKE_LATER, alone
    # ... prints nothing among the seven a recording tested, while a decisive one still does.
    family = {1: list(zip(on, -on, strict=True)), 2: moderate}
    for c in range(3, 8):
        family[c] = list(zip(on, np.random.default_rng(100 + c).permutation(n).astype(float),
                             strict=True))
    got = K.brake_directions(family)
    assert all(d.family == 7 for d in got.values()), got
    assert got[2].p == alone.p and got[2].p_holm >= K.BRAKE_DIRECTION_ALPHA, got[2]
    assert got[2].verdict is None and K.brake_direction_line(got[2]) is None, got[2]
    assert got[1].verdict == K.BRAKE_LATER and got[1].p_holm < K.BRAKE_DIRECTION_ALPHA, got[1]
    assert [c for c, d in got.items() if d.verdict] == [1], got
    # The verdict reads the CORRECTED p: an uncorrected pass alone prints nothing.
    assert _direction(3, -0.40, p=0.016, family=7, p_holm=0.1113).verdict is None
    print(f"ok L7 Holm: C2 alone p {alone.p:.4f} -> later; among 7, p Holm {got[2].p_holm:.4f} -> "
          f"nothing; the decisive C1 still fires (p Holm {got[1].p_holm:.4f})")


def test_the_braking_line_is_a_direction_and_a_count_never_metres():
    """L7: the row's braking line is words and a lap count, only where the laps separate a
    direction at BRAKE_DIRECTION_ALPHA once corrected for the recording's corners — and carries no
    metres and no (est) mark: it is measured."""
    from studio import theme
    assert (K.brake_direction_line(_direction(3, -0.40, n_laps=36))
            == "Braking later went with quicker passes here (36 laps)")
    assert (K.brake_direction_line(_direction(3, 0.40, n_laps=17))
            == "Braking earlier went with quicker passes here (17 laps)")
    # Not separated from chance, or no association at all: no line, rather than a default.
    assert K.brake_direction_line(_direction(3, -0.40, p=K.BRAKE_DIRECTION_ALPHA)) is None
    assert K.brake_direction_line(_direction(3, -0.40, p=0.016, family=7, p_holm=0.11)) is None
    assert K.brake_direction_line(_direction(3, 0.0, p=0.0)) is None
    assert K.brake_direction_line(None) is None
    line = K.brake_direction_line(_direction(3, -0.9))
    assert line is not None and theme.ESTIMATED_MARK not in line and " m " not in line, line
    print("ok L7 line: 'Braking later/earlier went with quicker passes here (N laps)', else None")


def test_the_page_prints_no_braking_metres_only_the_direction_where_it_holds():
    """L7: no Coaching row prints the ESTIMATED "Brake ~N m later" any more — it said "later" at 33
    of 33 working-set corners by construction (and since L8 the session no longer computes the
    habit it read). A row whose laps separate a direction says so with its count; a row whose laps
    do not says nothing; and the first-open debrief carries neither line."""
    _qapp()
    from studio.coaching_panel import _PANEL_COL_REASON
    opp = _populated_opps()
    assert opp.rows[0].evidence.ranked and len(opp.rows) > 1, opp.rows
    top, other = opp.rows[0].cid, opp.rows[1].cid
    # The top row has 0064 C6's numbers (it survives Holm among 7 corners), the other 0068 C3's
    # (p 0.016 uncorrected, 0.111 once corrected) — which is exactly the line that must NOT print.
    directions = {top: _direction(top, -0.419, p=0.0019, n_laps=57, family=7, p_holm=0.0133),
                  other: _direction(other, -0.399, p=0.0159, n_laps=36, family=7, p_holm=0.1113)}
    page = _full_window_page(opp, directions)
    cells = [page.table.item(r, _PANEL_COL_REASON) for r in range(page.table.rowCount())]
    for cell in cells:
        text = cell.text()
        assert "Brake ~" not in text and " m later" not in text and "(est)" not in text, text
    assert cells[0].text().endswith("\nBraking later went with quicker passes here (57 laps)"), \
        cells[0].text()
    tip = cells[0].toolTip()
    assert "over the 57 clean laps" in tip and "ρ −0.42" in tip and "p = 0.002" in tip, tip
    assert "still p = 0.013 once corrected for all 7 corners tested on this recording" in tip, tip
    assert "Braking" not in cells[1].text(), "an uncorrected pass the family does not keep prints nothing"
    page.set_debrief(True, None, [])
    _settle()
    assert not any("Braking" in page.table.item(r, _PANEL_COL_REASON).text()
                   for r in range(page.table.rowCount())), "the debrief carries no braking line"
    print("ok L7 page: no metres on any row; the direction line where the laps hold it, with n")
    _close_pages()


def test_full_window_reason_column_outweighs_the_bars_and_jump():
    """Full-window the page carries the retired modal's two extra columns (the fixed 150-px
    Entry·Apex·Exit bar + the per-row Jump), and the stretch reason column must still be the widest
    and hold real room — asserted as its SHARE of the viewport, which no font change can move (the
    W10-03 lesson from the modal's own version of this test: measure a SHOWN, laid-out table)."""
    _qapp()
    from studio.coaching_panel import _PANEL_COL_GO, _PANEL_COL_PHASES, _PANEL_COL_REASON
    page = _full_window_page(_populated_opps())
    t = page.table
    assert not t.isColumnHidden(_PANEL_COL_PHASES) and not t.isColumnHidden(_PANEL_COL_GO)
    widths = [0 if t.isColumnHidden(c) else t.columnWidth(c) for c in range(t.columnCount())]
    reason_px, viewport_px = widths[_PANEL_COL_REASON], t.viewport().width()
    assert reason_px == max(widths), f"the prose column must be the widest one: {widths}"
    assert reason_px >= 0.4 * viewport_px, (
        f"the reason column holds only {reason_px}px of a {viewport_px}px viewport")
    assert not t.horizontalScrollBar().isVisible(), "the full-window columns must fit the viewport"
    print(f"ok page: reason column {reason_px}px of a {viewport_px}px viewport beside the bars + "
          "Jump")
    _close_pages()


def test_m4_phasebar_tooltip_does_not_claim_time_lost_and_guards_sign_flip():
    """M4: the Entry·Apex·Exit PhaseBar is a WHERE-in-the-corner Δt PROFILE, a DIFFERENT statistic
    from the row's "Time lost". Since COACHING-2 each third is its own median over the laps, so the
    bar states NO sum at all — three medians add up to no lap's net and not to Time lost — and
    never says "net faster" (the claim nothing measured). Its tooltip says what the three are and
    still names the slowest third; the face and the tooltip name no lap."""
    _qapp()
    from PySide6.QtWidgets import QLabel

    from studio.coaching_panel import PhaseBar
    # The C12-shaped case: the entry third's median faster, the other two slower.
    flip = K.PhaseLoss(entry=-0.30, apex=0.05, exit=0.04)   # sum = -0.21
    pos = K.PhaseLoss(entry=0.05, apex=0.20, exit=0.03)     # sum +0.28, apex slowest
    for ph, sum_text in ((flip, "0.21"), (pos, "0.28")):
        bar = PhaseBar(ph)
        tip = bar.toolTip()
        text = " ".join([tip] + [lb.text() for lb in bar.findChildren(QLabel)])
        assert "need not add up to the row's Time lost" in tip, tip
        assert sum_text not in text, f"the bar states the thirds' sum: {text}"
        assert "net" not in text.lower(), f"the bar claims a net: {text}"
        assert not re.search(r"\blap \d", text), f"the bar names a lap: {text}"
        assert "Time lost vs your best lap, split" not in tip, ("old 'time lost' label", tip)
    assert "Slowest third: apex." in PhaseBar(pos).toolTip()
    assert "Slowest third: apex." in PhaseBar(flip).toolTip()   # the apex median is the largest
    print("ok M4: phase-bar states three medians, no sum, no net, no lap")


def test_l2_zero_rounding_rows_are_not_shown_opportunities():
    """L2: summarize keeps the internal 1e-9 ranking (golden fingerprint + share card), but the
    DISPLAYED opportunity lists (dialog + panel) drop rows whose time_lost rounds to "+0.00 s" at
    the shown 2-dp resolution (< 0.005 s) — no informationless row with a live Jump button."""
    _qapp()
    from studio.coaching import DISPLAY_MIN_LOST_S, shown_rows
    from studio.coaching_panel import OpportunitiesPanel
    corners = _corners(4)
    best = [5.0, 6.0, 7.0, 4.0]
    # Two REAL losers (C1 ~0.30 s, C3 ~0.10 s) and two sub-resolution "losers" (C2 0.0043 s,
    # C4 0.0026 s) that summarize still ranks (> 1e-9) but that round to +0.00 s on screen.
    plan = [0.30, 0.0043, 0.10, 0.0026]
    times, lap_times = _plan_times(best, plan)
    opp = K.summarize(corners, list(range(len(lap_times))), lap_times, times, best,
                      sigmas_by_cid={1: 0.05, 2: 0.02, 3: 0.02, 4: 0.02},
                      **_levers(times, best, apex=[95.0, 100.0, 100.0, 100.0]))
    # summarize still RANKS all four (the internal 1e-9 threshold is unchanged).
    assert [r.cid for r in opp.rows] == [1, 3, 2, 4], [r.cid for r in opp.rows]
    # but the shown rows drop the two that round to +0.00 s.
    shown = shown_rows(opp)
    assert [r.cid for r in shown] == [1, 3], [r.cid for r in shown]
    assert all(r.time_lost >= DISPLAY_MIN_LOST_S for r in shown)
    # PANEL: same filter — the "+0.00 s" corners never appear, and the summary counts only shown rows.
    class _S:
        def coaching_opportunities(self):
            return opp

        def coaching_brake_direction(self):
            return {}

    panel = OpportunitiesPanel(_S())
    assert panel.body.currentIndex() == 0
    assert panel.table.rowCount() == 2, panel.table.rowCount()
    panel_lost = [panel.table.item(r, 1).text() for r in range(panel.table.rowCount())]
    assert all(t != "+0.00 s" for t in panel_lost), panel_lost
    print("ok L2: sub-0.005 s rows ranked internally but dropped from the shown dialog + panel")


def test_p1_summary_grammar_by_count():
    """P1: the panel's headline summary phrases by COUNT — one shown corner reads "in your worst
    corner" (never the ungrammatical "across the top 1"); several read "across your top N corners".

    Declutter PR: the panel now ships COLLAPSED by default, so its summary label leads with a
    "Coaching · " prefix (the thin header is a self-labelling re-open affordance). The COUNT phrasing
    is unchanged and is what we assert as a substring."""
    _qapp()
    from studio.coaching_panel import OpportunitiesPanel
    corners = _corners(3)
    best = [5.0, 6.0, 7.0]

    def _panel_for(plan):
        times, lap_times = _plan_times(best, plan)
        o = K.summarize(corners, list(range(len(lap_times))), lap_times, times, best,
                        sigmas_by_cid={1: 0.05, 2: 0.02, 3: 0.02})

        class _S:
            def coaching_opportunities(self):
                return o

            def coaching_brake_direction(self):
                return {}

        return OpportunitiesPanel(_S())

    # exactly ONE shown corner -> "in your worst corner", NOT "across the top 1".
    p1 = _panel_for([0.30, 0.0, 0.0])   # keep a ref so Qt doesn't GC the C++ label
    one = p1.summary_label.text()
    assert "in your worst corner" in one and "across the top 1" not in one, one
    # several shown corners -> "across your top N corners".
    p3 = _panel_for([0.30, 0.20, 0.10])
    many = p3.summary_label.text()
    assert "across your top 3 corners" in many, many
    print(f"ok P1: 1-corner => '{one}'; many => '{many}'")


# ------------------------------------------- the PERSISTENT top-3 panel (the coaching front-door)
def test_panel_renders_top3_off_a_session():
    """The always-on OpportunitiesPanel reads the session's coaching_opportunities() directly and
    renders the ranked rows (corner · time lost · done-it? · reason), the SAME data the modal dialog
    shows. On the stadium session (4 clean laps, the far corner losing time) it shows the ranked
    rows, leads with the slow corner, and the body is on the table page (not the excluded state).

    L5-08: PANEL_TOP_N is the FLOOR, not a ceiling — the page shows at least the shortlist and then
    as much of the ranking as its viewport holds, so assert the band, not a literal 3."""
    _qapp()
    from studio.coaching_panel import PANEL_TOP_N, OpportunitiesPanel
    s = _stadium_session()
    opp = s.coaching_opportunities()
    assert opp.enough and opp.rows, "fixture must produce real opportunities"
    panel = OpportunitiesPanel(s)
    assert panel.body.currentIndex() == 0, "enough laps -> the table page, not the excluded state"
    n = min(len(opp.rows), PANEL_TOP_N)
    assert n <= panel.table.rowCount() <= len(opp.rows), (panel.table.rowCount(), n, len(opp.rows))
    # Row 0 is the top-ranked corner (the far corner, cid 2), with the +time-lost format.
    assert panel.table.item(0, 0).text().startswith(f"C{opp.rows[0].cid}")
    assert panel.table.item(0, 1).text() == f"+{opp.rows[0].time_lost:.2f} s"
    # col 2: "have you already done this?" as the count over its denominator, no verdict word
    # (LOOK-9) — the same cell the dialog builds, from the same shared builder.
    ev = opp.rows[0].evidence
    assert panel.table.item(0, 2).text() == f"{ev.reach_laps} of {ev.n_laps} laps", \
        panel.table.item(0, 2).text()
    assert coaching_module_reason(panel, opp), "the reason cell must carry the coaching sentence"
    # A row click emits the corner cid (the map-ring consumer); selecting row 0 -> rows[0].cid.
    got = []
    panel.corner_clicked.connect(lambda c: got.append(c))
    panel.table.selectRow(0)
    assert got and got[-1] == opp.rows[0].cid, got
    print(f"ok panel: top-{n} rows, C{opp.rows[0].cid} first, row-click emits cid")


def test_panel_reason_cell_is_not_truncated():
    """The persistent panel's "How to find it" reason cell must show its FULL text (no ellipsis
    clip) even at a narrow panel width: word-wrap is on AND the vertical header sizes rows to their
    content, so a wrapped 2nd line grows the row instead of being cut off (the truncation bug). We
    assert the layout invariants (word-wrap + ResizeToContents rows) and that a squeezed panel still
    gives the reason row height for its multi-line wrapped sentence."""
    _qapp()
    from PySide6.QtWidgets import QHeaderView

    from studio.coaching_panel import _PANEL_COL_REASON, OpportunitiesPanel, _fit_reason_rows
    s = _stadium_session()
    panel = OpportunitiesPanel(s)
    assert panel.table.wordWrap() is True, "the reason cell must word-wrap, not elide"
    assert (panel.table.verticalHeader().sectionResizeMode(0)
            == QHeaderView.ResizeToContents), "rows must auto-fit their wrapped content, not clip"

    # A genuinely long, two-line "How to find it" reason at a narrow (1512-px-laptop) panel width:
    # the stretch column squeezes, the sentence wraps, and the row MUST grow past the old fixed
    # 34-px section (which clipped the 2nd line). Set the long text directly so the assertion is
    # deterministic regardless of the fixture's exact reason wording.
    panel.resize(360, panel.height())
    long_reason = ("Carry more apex speed here — your typical lap is ~5 km/h slower than your "
                   "best through the slowest point.\n"
                   "Braking later went with quicker passes here (36 laps)")
    panel.table.item(0, 3).setText(long_reason)
    # L5-03: row heights come from the panel's own fit pass now (it measures the width the delegate
    # PAINTS into, which a bare resizeRowsToContents does not) — drive the same call the panel does.
    _fit_reason_rows(panel.table, _PANEL_COL_REASON)
    assert panel.table.rowHeight(0) > 34, (
        f"a wrapped 2-line reason must grow the row, not clip: {panel.table.rowHeight(0)}px")
    print(f"ok panel: reason cell not truncated (row0 h={panel.table.rowHeight(0)}px, "
          f"wrap+auto-height)")


def coaching_module_reason(panel, opp) -> bool:
    """The panel's reason cell (col 3, after σ was folded in at col 2) shows the same coaching
    sentence the dialog renders."""
    return K.reason_sentence(opp.rows[0])[:12] in panel.table.item(0, 3).text()


def test_panel_shows_need_more_laps_state_not_empty_box():
    """Under MIN_LAPS clean laps the panel shows the FRIENDLY 'drive more laps' message (the
    excluded page), NOT an empty table — the same no-table state the dialog uses."""
    _qapp()
    from studio.coaching_panel import OpportunitiesPanel
    # The <MIN_LAPS fixture (2 clean laps) -> coaching_opportunities().enough is False.
    s = _gate_session()
    assert s.coaching_opportunities().enough is False
    panel = OpportunitiesPanel(s)
    assert panel.body.currentIndex() == 1, "too few laps -> the excluded (friendly) page"
    assert panel.table.rowCount() == 0, "the excluded state must not fill the table"
    msg = panel.empty_state.text().lower()
    assert "clean" in msg and "lap" in msg, msg
    assert str(K.MIN_LAPS) in panel.empty_state.text(), "the friendly state names the lap minimum"
    print("ok panel: <MIN_LAPS -> friendly need-more-laps state, no empty box")


def test_panel_refresh_swaps_between_states():
    """refresh() recomputes from the session: a panel built on a too-few-laps session shows the
    excluded page, then re-pointing it at a full session + refresh() swaps to the top-3 table (the
    re-segmentation path the central view drives)."""
    _qapp()
    from studio.coaching_panel import OpportunitiesPanel
    panel = OpportunitiesPanel(_gate_session())
    assert panel.body.currentIndex() == 1
    panel.session = _stadium_session()
    panel.refresh()
    assert panel.body.currentIndex() == 0, "refresh must surface the rows once the laps qualify"
    assert panel.table.rowCount() >= 1
    print("ok panel: refresh swaps excluded <-> populated off the live session")


def test_panel_is_a_full_uncapped_page_with_headline():
    """Tabbed-panel PR: the coaching panel is a FULL tab page now — no collapse machinery, no
    height cap (the old strip's body was clamped to 132 px; its entire splitter drag range was
    68 px). The body is always visible, takes the page's height, and the headline strip reads
    the plain summary (no "Coaching · " re-open prefix — the tab bar names the page)."""
    _qapp()
    from studio.coaching_panel import OpportunitiesPanel
    s = _stadium_session()
    panel = OpportunitiesPanel(s)
    assert panel.body.isVisibleTo(panel), "the body is always visible (no collapse state)"
    assert panel._header.isVisibleTo(panel), "the headline strip frames the page"
    assert panel.body.maximumHeight() > 10_000, "the old 132 px cap must be gone"
    assert panel.body.minimumHeight() == 0, "…and the old 64 px floor with it"
    assert not hasattr(panel, "collapse_btn"), "no chevron — a tab you leave costs nothing"
    txt = panel.summary_label.text()
    assert txt and not txt.startswith("Coaching · "), txt
    # The summary sentence itself (`coaching.headline`). It said "corner" in every form until the
    # held-back one ("C2 +1.92 s: only your best lap was that quick", this 4-lap stadium session),
    # which names the corner by its label instead.
    assert txt == K.headline(s.coaching_opportunities()), "the headline reads the summary sentence"
    print("ok panel: full uncapped page, plain headline, no collapse machinery")


def test_ia01_panel_headline_names_its_session_scope():
    """IA-01: the Coaching page is SESSION-scoped — `coaching_opportunities()` takes no lap, so it
    cannot re-scope to your selection the way the sibling Corners tab does (which renames itself
    "Corners · L6"). Its headline therefore has to SAY so, or the number reads as the selected lap's
    and understates it (on D24 lap 6: "0.21 s" beside the lap's own +2.08 s). Pin that the headline
    leads with the scope AND carries the sample it is a median over, and that the tooltip says
    plainly that these rows do not follow the selection."""
    _qapp()
    from studio.coaching import SCOPE_PREFIX as _SCOPE_PREFIX
    from studio.coaching_panel import OpportunitiesPanel
    s = _stadium_session()
    opp = s.coaching_opportunities()
    assert opp.enough and opp.rows, "fixture must produce real opportunities"
    panel = OpportunitiesPanel(s)
    txt = panel.summary_label.text()
    assert txt.startswith(_SCOPE_PREFIX), f"the headline must LEAD with the scope: {txt!r}"
    assert f"median of {opp.n_laps} clean lap" in txt, f"…and carry its own denominator: {txt!r}"
    tip = panel.summary_label.toolTip().lower()
    assert "whole session" in tip and "do not follow the lap you select" in tip, tip
    # The rows are a pure function of the session: nothing about a lap selection is an input, so a
    # panel built twice off the same session is identical — the honest label is the whole fix.
    again = OpportunitiesPanel(s)
    assert again.summary_label.text() == txt, "session-scoped => stable headline"
    print(f"ok IA-01: headline scoped => {txt!r}")


def test_l5_03_reason_row_is_tall_enough_for_the_painted_wrap():
    """L5-03: the row height must cover the wrap the delegate PAINTS, not the wider one it measures.
    QTableWidget sizes rows from the delegate's sizeHint, which the stylesheet style computes at the
    full section width and then ADDS `QTableWidget::item {padding: 4px 8px}` to, while the paint pass
    DEDUCTS that padding — so a sentence that fits the section but not the text rect is measured as
    one line and painted as two, silently dropping the row's "(est)" brake line.

    Asserted on rowHeight vs the painter's own wrapped boundingRect — NEVER on an elide probe, which
    reports this exact cell as *not* elided (a false negative: the text is dropped, not clipped)."""
    _qapp()
    from PySide6.QtCore import QRect, Qt
    from PySide6.QtWidgets import QStyle, QStyleOptionViewItem

    from studio.coaching_panel import _PANEL_COL_REASON, OpportunitiesPanel, _fit_reason_rows
    panel = OpportunitiesPanel(_stadium_session())
    # The cause is the app's own cell padding (theme.py's `QTableView::item, QTableWidget::item
    # {padding: 4px 8px}`), which the sizeHint adds and the painter deducts. Apply that one rule to
    # THIS widget only — the suite shares a QApplication, so setting the app stylesheet here would
    # silently change every later test's metrics.
    panel.setStyleSheet("QTableWidget::item { padding: 4px 8px; }")
    panel.resize(515, 320)          # the app's own default left-column width
    panel.layout().activate()
    t, col = panel.table, _PANEL_COL_REASON

    # The width the delegate really paints into (QSS padding included), from the style itself.
    opt = QStyleOptionViewItem()
    opt.initFrom(t)
    opt.features = QStyleOptionViewItem.HasDisplay
    opt.rect = QRect(0, 0, t.columnWidth(col), 100)
    paint_w = t.style().subElementRect(QStyle.SE_ItemViewItemText, opt, t).width()
    assert 0 < paint_w < t.columnWidth(col), (paint_w, t.columnWidth(col))
    fm = t.fontMetrics()

    # Craft the defect: a first sentence that FITS the width Qt MEASURES but not the one it PAINTS,
    # plus the braking line that used to disappear. Search for that band rather than assume its
    # width — Qt's own measuring inset is a style detail, the 2-16 px gap is the point.
    head = "brake later / shorter"
    while fm.horizontalAdvance(head) <= paint_w:
        head += " and a little more"
    naive = need = 0
    while len(head) > 24:
        head = head[:-1]
        text = f"{head}\nBraking later went with quicker passes here (17 laps)"
        t.item(0, col).setText(text)
        t.item(0, col).setData(Qt.SizeHintRole, None)   # Qt's own answer, unpinned
        t.resizeRowsToContents()
        naive = t.rowHeight(0)
        need = fm.boundingRect(QRect(0, 0, paint_w, 0), Qt.TextWordWrap, text).height()
        if naive < need:
            break
    assert naive < need, "the defect band must exist between the measured and painted widths"

    _fit_reason_rows(t, col)
    assert t.rowHeight(0) >= need, (
        f"the reason row must fit its PAINTED wrap: {t.rowHeight(0)}px < {need}px")
    assert t.rowHeight(0) > naive, "…and that must be more than Qt's own short answer"
    # Every other row stays fitted too (and is not gratuitously grown).
    for r in range(t.rowCount()):
        own = fm.boundingRect(QRect(0, 0, paint_w, 0), Qt.TextWordWrap,
                              t.item(r, col).text()).height()
        assert t.rowHeight(r) >= own, (r, t.rowHeight(r), own)
    print(f"ok L5-03: row0 {naive}px -> {t.rowHeight(0)}px for a {need}px painted wrap")


def test_l5_05_all_faster_phase_bar_is_visible_not_a_border_sliver():
    """L5-05: a corner whose typical lap is FASTER than best through all three thirds used to paint
    three `C.border` slivers — 1.19:1 against the row — so a row headlined "+0.08 s" (a cross-lap
    median, a different statistic) looked self-contradictory with nothing on screen to reconcile it
    but a tooltip. The thirds now take the palette's ahead colour, are sized by |Δt|, and the row
    face says so in the ahead hue. Since COACHING-2 the thirds are medians over the laps and the
    face names that statistic, never a lap or a net (a sum of three medians is neither), while the
    tooltip reconciles it with Time lost in words."""
    _qapp()
    from PySide6.QtWidgets import QLabel

    from studio import theme
    from studio.coaching_panel import PhaseBar
    from studio.theme import C
    bar = PhaseBar(K.PhaseLoss(entry=-0.0283, apex=-0.0441, exit=-0.0207))   # the measured C12 row
    segs = bar.layout().itemAt(0).layout()
    widths, colours = [], []
    for i in range(segs.count()):
        colours.append(segs.itemAt(i).widget().styleSheet())
        widths.append(segs.stretch(i))   # the proportional-bar stretch == the third's |Δt| share
    ahead = theme.ahead_colour()
    assert all(ahead in c for c in colours), f"faster thirds must be the ahead hue, got {colours}"
    assert all(C.border not in c for c in colours), f"never the 1.19:1 border grey: {colours}"
    # sized by |Δt|: the apex (biggest |Δ|) takes the widest stretch, the exit the narrowest.
    assert widths[1] > widths[0] > widths[2], widths
    # …and the all-quicker state is on the row FACE, not only in the tooltip. VIEW-9/JOURNEY-8:
    # the face names WHOSE numbers the bars are — the laps' medians, not a lap's, with no number of
    # its own to be read against the row's Time lost.
    face = [lb for lb in bar.findChildren(QLabel) if lb.text() == PhaseBar.FACE]
    assert len(face) == 1 and ahead in face[0].styleSheet(), [lb.text() for lb in face]
    assert "Every third's median is quicker than your best lap's" in bar.toolTip(), bar.toolTip()
    assert "net" not in bar.toolTip().lower(), bar.toolTip()
    # A row with a slower third keeps the face muted: the ahead hue means "every third quicker".
    mixed_bar = PhaseBar(K.PhaseLoss(-0.03, 0.02, -0.01))
    mixed = [lb for lb in mixed_bar.findChildren(QLabel) if lb.text() == PhaseBar.FACE]
    assert mixed and ahead not in mixed[0].styleSheet(), mixed[0].styleSheet()
    face = [face[0].text()]
    print(f"ok L5-05: faster thirds {ahead} sized {widths}, row face says {face[0]!r}")


def _gate_session():
    """The <MIN_LAPS (2 clean laps) bare stadium session — coaching_opportunities() is excluded."""
    from _synthetic import bare_session, reset_corner_caches, reset_driving_caches
    from test_corners import elapsed_for, speed_profile, stadium

    s = bare_session(valid=[0, 1], best=0)
    s._cols_cache = {}
    s._gmeter = SimpleNamespace(has_data=False)
    reset_corner_caches(s)
    reset_driving_caches(s)
    xs, ys, cum = stadium()
    for lid, ph, base in ((0, 0.7, 100.0), (1, 2.1, 300.0)):
        sp = speed_profile(cum, ph)
        t = base + elapsed_for(cum, sp)
        s._cols_cache[lid] = (t, xs, ys, sp, cum)
    lt = {i: float(s._cols_cache[i][0][-1] - s._cols_cache[i][0][0]) for i in (0, 1)}
    s.laps = SimpleNamespace(lap_time=lambda i: lt[i],
                             sectors=SimpleNamespace(sector_lines=[]), laps_count=lambda: 2)
    return s


# =============================================== spread, reach and the per-corner evidence gate
# The two questions `time_lost` alone cannot answer: is this corner something the driver has ALREADY
# DONE (execution) or has never done (pace), and does the row carry a claim at all.

def _evidence_for(times, target, loss=None):
    """corner_evidence over one corner's per-lap times (loss defaults to median − target)."""
    med = float(np.median(times))
    return K.corner_evidence(times, target, med - target if loss is None else loss)


def test_reach_tells_a_repeated_target_from_a_rare_one():
    """The FEATURE, in one assertion: two corners with the SAME time_lost and the SAME dominant
    reason get DIFFERENT instructions, because one is a pace the driver produces routinely and the
    other is one they have hit twice in twenty.

    A ranking built on median-minus-best cannot distinguish them — that is the whole complaint the
    reviewer of a rival product was making — so the distinction has to come from the distribution
    the median was taken over, which is the only place it exists."""
    target, loss, n = 5.0, 0.20, 25
    # REPEAT: 6 of 25 laps at the target, the rest 0.20 s slower.
    repeat = [target] * 6 + [target + loss] * (n - 6)
    # RARE: 2 of 25 at the target — the same median, the same loss, under 1 lap in 10.
    rare = [target] * 2 + [target + loss] * (n - 2)
    ev_r, ev_n = _evidence_for(repeat, target, loss), _evidence_for(rare, target, loss)
    assert ev_r.reach == K.REACH_REPEAT and ev_r.reach_laps == 6, ev_r
    assert ev_n.reach == K.REACH_RARE and ev_n.reach_laps == 2, ev_n
    # ...and the SENTENCE changes with it, which is the point — same lever, opposite instruction.
    def _sentence(ev):
        return K.reason_sentence(K.Opportunity(
            cid=1, direction=1, time_lost=loss, entry_dist=0.0,
            reason=K.Reason(kind=K.REASON_APEX, contribution=0.1, apex_speed_deficit=3.0,
                            brake_extra_s=0.0, coast_extra_s=0.0, sigma=0.1), evidence=ev))
    s_r, s_n = _sentence(ev_r), _sentence(ev_n)
    # LOOK-9 (QA 2026-09-26): the COUNT carries it, in one form either side of REACH_REPEAT_FRAC;
    # the "already"/"rarely" verdict flipped at one lap (2/19 vs 1/19 on MK_18_09).
    assert "6 of 25 laps matched your best lap here" in s_r, s_r
    assert "2 of 25 laps matched your best lap here" in s_n, s_n
    assert s_r != s_n
    print(f"ok reach: repeat => {s_r!r}\n           rare   => {s_n!r}")


def test_a_claim_inside_the_corners_own_spread_abstains():
    """The gate that fires on real data. A corner whose middle half of laps spans 0.40 s cannot be
    aimed at with a 0.10 s median claim, however real that 0.10 s is — and the row says so instead
    of printing a lever.

    Measured on the two working-set recordings (coaching.py's evidence table, T16b): sigma >=
    time_lost on 12 of the 13 shown rows (worst 81.5x), and this test's shape is the smallest
    reproduction of it."""
    target = 5.0
    times = [target, target, target, target + 0.4, target + 0.4, target + 0.4]
    # 0.10 s, past the timing step: under it the row reads level first (cool/level-is-level).
    ev = _evidence_for(times, target, 0.10)
    assert ev.abstain == K.ABSTAIN_SPREAD, ev
    assert not ev.ranked and ev.iqr > 0.2, ev
    opp = K.Opportunity(cid=4, direction=1, time_lost=0.10, entry_dist=0.0,
                        reason=K.Reason(kind=K.REASON_BRAKING, contribution=0.05,
                                        apex_speed_deficit=0.0, brake_extra_s=0.4,
                                        coast_extra_s=0.0, sigma=0.2), evidence=ev)
    sentence = K.reason_sentence(opp)
    assert sentence.startswith("Not ranked:"), sentence
    assert "brake" not in sentence.lower(), ("an abstained row must not print a lever — the "
                                             "collapse-to-a-default is what the gate prevents",
                                             sentence)
    assert "0.10 s" in sentence and "spread" in sentence, sentence
    # ...and a claim that DOES clear the spread keeps its lever.
    ok = K.corner_evidence(times, target, 0.30)
    assert ok.ranked and ok.abstain == K.ABSTAIN_NONE, ok
    print(f"ok abstain-spread: {sentence!r}; a 0.30 s claim on the same corner stays ranked")


def test_an_unreplicated_target_and_a_thin_corner_both_abstain():
    """The other two evidence tests, and the honest note about one of them.

    ONE_OFF — nothing but the baseline itself ever reached the target — is the test the brief was
    built around, and it fired on 0 of the 13 rows across both working-set recordings: the ranking's
    baseline is the BEST LAP's time through the corner, and on both recordings at least one OTHER
    lap beats it on every shown row — at least two OTHER laps on every one of them (2..25 of
    them). It fired on all five single chapters before the next-pass step, and on neither of
    0068's two since (re-measured 2026-11-29; coaching.py's evidence block), and a short session can
    trivially produce it. FEW_LAPS guards the ragged case the session-level MIN_LAPS gate cannot see (a corner
    only some laps project onto)."""
    # The next-quickest pass is 0.45 s behind the best lap's and the typical pass 0.50 s: against
    # the next-quickest it is level, so the target was reached once (cool/coaching-reach-within-
    # the-step; `test_a_target_only_the_best_lap_reached_ranks_past_the_step_to_the_next_pass`).
    one_off = K.corner_evidence([5.0, 5.45, 5.5, 5.55, 5.6], 5.0, 0.5)
    assert one_off.abstain == K.ABSTAIN_ONE_OFF and one_off.reach_laps == 1, one_off
    said = K.abstain_sentence(
        K.Opportunity(cid=1, direction=1, time_lost=0.5, entry_dist=0.0,
                      reason=K.Reason(K.REASON_APEX, 0.1, 3.0, 0.0, 0.0, 0.1),
                      evidence=one_off))
    assert said == ("Not ranked: only your best lap has been this quick here, and your typical pass "
                    "is within 0.07 s of your next-quickest, so there is no repeatable target to "
                    "aim at."), said
    thin = K.corner_evidence([5.0, 5.4], 5.0, 0.2)
    assert thin.abstain == K.ABSTAIN_FEW_LAPS, thin
    empty = K.corner_evidence([], 5.0, 0.2)
    assert empty.abstain == K.ABSTAIN_FEW_LAPS and empty.n_laps == 0, empty
    # An Opportunity built with no per-lap times at all is UNMEASURED, not gated out — every
    # pre-existing caller and fixture must behave exactly as it did before the gate existed.
    bare = K.Opportunity(cid=1, direction=1, time_lost=0.5, entry_dist=0.0,
                         reason=K.Reason(K.REASON_APEX, 0.1, 3.0, 0.0, 0.0, 0.1))
    assert bare.evidence.ranked and bare.evidence.reach == K.REACH_UNKNOWN
    assert K.reach_clause(bare) == "" and "apex speed" in K.reason_sentence(bare)
    print("ok abstain: one-off / too-few-laps gate; an unmeasured row is untouched")


def test_a_ranked_row_has_always_been_reached_so_never_is_only_ever_an_abstain():
    """The invariant the ranked sentence is written against. "Reached" means a clean lap matched
    the target, ranking needs MIN_REACH_LAPS of them — or the best lap's own one with the typical
    pass past the step against the next-quickest too — so a ranked row is REPEAT, RARE or (unmeasured)
    UNKNOWN — never NEVER. `reach_clause` and `theme_actions` only ever see ranked rows, which is why
    neither carries a "no lap has matched this" wording: that sentence belongs to the abstain.
    Swept over random corners, including targets no lap reaches and corners with too few laps."""
    rng = np.random.default_rng(20260915)
    nevers = 0
    for _ in range(4000):
        n = int(rng.integers(0, 12))
        times = rng.normal(5.0, 0.3, n).tolist()
        target = float(rng.normal(5.0, 0.6))
        loss = float(abs(rng.normal(0.2, 0.3)))
        ev = K.corner_evidence(times, target, loss)
        if ev.ranked:
            # Exactly: two laps at the target, or one (the best lap's own) with the typical pass
            # past the step against the next-quickest pass too.
            assert ev.reach != K.REACH_NEVER, ev
            assert ev.reach_laps >= K.MIN_REACH_LAPS or (
                ev.reach_laps == 1 and not K.loss_to_next_is_level(times, target, loss)), ev
        if ev.reach == K.REACH_NEVER:
            nevers += 1
            assert not ev.ranked and ev.abstain in (K.ABSTAIN_FEW_LAPS, K.ABSTAIN_ONE_OFF,
                                                    K.ABSTAIN_LEVEL), ev
    assert nevers > 100, nevers
    print(f"ok invariant: {nevers} NEVER corners, every one abstained")


def test_a_target_only_the_best_lap_reached_ranks_past_the_step_to_the_next_pass():
    """cool/coaching-reach-within-the-step: the second witness is judged at the timing step, not to
    the millisecond. A corner whose next-quickest pass was 0.001 s slower than the best lap's was
    held back as "no second lap has matched your best here" however far behind both the typical
    pass sat — on the synthetic grid the strict match ranked a corner planted 0.20 s slower on 46
    of 72 days. It now ranks when the typical pass loses the step (0.07 s, printed) against the
    next-quickest pass as well; the row's loss and its "Done it?" count stay exact."""
    best, lost = 5.0, 0.20
    # Next-quickest 0.001 s behind the best lap, the typical pass 0.20 s behind: a repeatable
    # target in all but the last millisecond. It used to abstain ONE_OFF.
    near = [best, best + 0.001, best + 0.19, best + 0.20, best + 0.20, best + 0.21, best + 0.22]
    ev = K.corner_evidence(near, best, lost)
    assert ev.ranked and ev.abstain == K.ABSTAIN_NONE, ev
    assert (ev.reach_laps, ev.reach) == (1, K.REACH_RARE), ev       # the count is still exact
    assert K.done_it_text(K.Opportunity(cid=4, direction=1, time_lost=lost, entry_dist=0.0,
                                        reason=K.Reason(K.REASON_APEX, 0.1, 3.0, 0.0, 0.0, 0.1),
                                        evidence=ev)) == "1 of 7 laps"
    # The edge, on the printed figure: 0.20 − 0.13 prints 0.07 and ranks ("+0.07 s" never reads
    # level); 0.20 − 0.14 prints 0.06 and abstains.
    for nxt, ranked in ((0.12, True), (0.13, True), (0.14, False), (0.30, False)):
        times = [best, best + nxt, best + 0.20, best + 0.20, best + 0.20, best + 0.30, best + 0.30]
        ev = K.corner_evidence(times, best, lost)
        assert ev.ranked is ranked, (nxt, ev)
        assert ranked or ev.abstain == K.ABSTAIN_ONE_OFF, (nxt, ev)
    # Two laps at the target is the old route and does not read the next pass at all; a target no
    # counted lap reached (the best lap's own pass not counted) is never ranked.
    assert K.corner_evidence([best, best, best + 0.2, best + 0.2], best, 0.2).ranked
    assert K.corner_evidence([best + 0.1, best + 0.2, best + 0.3], best, 0.2).abstain == (
        K.ABSTAIN_ONE_OFF)
    # A loss inside the step never ranks by this route, whatever its next pass: it is level
    # (cool/level-is-level; it read ONE_OFF, "only your best lap has been this quick here").
    assert K.corner_evidence([best, best + 0.06, best + 0.06, best + 0.06], best, 0.06).abstain == (
        K.ABSTAIN_LEVEL)
    print("ok reach within the step: a one-lap target ranks past the step to the next-quickest")


def test_the_reach_switch_off_is_the_strict_match_exactly():
    """`SECOND_PASS_STEP_S = None` restores the strict "matched or beat" gate (it amends an owner
    ruling by the coordinator's, so it must be reversible by one constant): over random corners
    `corner_evidence` then equals the rule it replaced, inline here, and the two-lap line's corner
    drops out again with its sentence (COACHING-4 amendment (1))."""
    saved = K.SECOND_PASS_STEP_S
    rng = np.random.default_rng(20261128)
    try:
        K.SECOND_PASS_STEP_S = None
        differs = 0
        for _ in range(3000):
            n = int(rng.integers(0, 12))
            times = rng.normal(5.0, 0.2, n).tolist()
            target = float(min(times)) if times and rng.random() < 0.8 else float(rng.normal(5, .3))
            loss = float(abs(rng.normal(0.1, 0.1)))
            ev = K.corner_evidence(times, target, loss)
            t = np.asarray(times, float)
            reach = int(np.count_nonzero(t <= target + 1e-9))
            iqr = float(np.subtract(*np.percentile(t, [75, 25]))) if n >= 2 else 0.0
            # cool/level-is-level: the step is checked right after FEW_LAPS, which moves a reason
            # and never a rank — every test it moved ahead of abstains too (`strict`, the order
            # before it, ranks exactly the same corners).
            want = (K.ABSTAIN_FEW_LAPS if n < K.MIN_CORNER_LAPS else
                    K.ABSTAIN_LEVEL if K.loss_is_level(loss) else
                    K.ABSTAIN_ONE_OFF if reach < K.MIN_REACH_LAPS else
                    K.ABSTAIN_SPREAD if loss < K.SPREAD_MARGIN * iqr else K.ABSTAIN_NONE)
            strict = (K.ABSTAIN_FEW_LAPS if n < K.MIN_CORNER_LAPS else
                      K.ABSTAIN_ONE_OFF if reach < K.MIN_REACH_LAPS else
                      K.ABSTAIN_SPREAD if loss < K.SPREAD_MARGIN * iqr else
                      K.ABSTAIN_LEVEL if K.loss_is_level(loss) else K.ABSTAIN_NONE)
            assert ev.abstain == want and ev.ranked == (strict == K.ABSTAIN_NONE), (
                times, target, loss, ev)
            K.SECOND_PASS_STEP_S = saved
            differs += K.corner_evidence(times, target, loss).abstain != want
            K.SECOND_PASS_STEP_S = None
        moved = K._one_lap_over(_corner(1, 0.2, 19, 2).evidence)
        assert (moved.reach_laps, moved.abstain) == (1, K.ABSTAIN_ONE_OFF), moved
        rows = [_corner(1, 0.4, 19, 2), _corner(2, 0.3, 19, 6), _corner(3, 0.3, 19, 0)]
        said = K.theme_sentence(K.headline_theme(rows), rows)
        assert said.endswith("one lap fewer at its target and it would not count."), said
        one_off = K.corner_evidence([5.0, 5.45, 5.5, 5.55, 5.6], 5.0, 0.5)
        assert K.abstain_sentence(K.Opportunity(
            cid=1, direction=1, time_lost=0.5, entry_dist=0.0,
            reason=K.Reason(K.REASON_APEX, 0.1, 3.0, 0.0, 0.0, 0.1), evidence=one_off)).startswith(
            "Not ranked: no second lap has matched your best here")
    finally:
        K.SECOND_PASS_STEP_S = saved
    assert differs > 0, "the switch on moved no corner of the sweep"
    print(f"ok reach switch off == strict on 3000 corners (on, {differs} of them rank differently)")


def test_a_one_lap_target_is_sized_from_the_next_quickest_pass():
    """#750 review, M2 (the honesty rule: the number is what the evidence supports). Times
    [10.0, 10.30, 10.5 x6] with the best lap's pass at 10.0: the strict match called it a one-off;
    the next-pass step ranks it, but its time lost against the lone best pass is +0.50 s where the
    pace two laps reached gives 0.20 s. A row ranked ONLY through that step prints, sums and is
    ordered by its loss to the next-quickest pass, and its sentence says what the figure is
    measured from; a row with two laps at its target is untouched; the switch off restores strict.
    On the unfixed tree C1 printed +0.50 s and led the ranking."""
    ev = K.corner_evidence([10.0, 10.30] + [10.5] * 6, 10.0, 0.5)
    assert ev.ranked and (ev.reach_laps, round(ev.one_off_s, 6)) == (1, 0.30), ev
    two = K.corner_evidence([10.0, 10.0] + [10.5] * 6, 10.0, 0.5)
    assert two.ranked and two.one_off_s == 0.0, two
    corners = _corners(2)
    best = [10.0, 5.0]
    times = ([[10.0, 5.0], [10.30, 5.0]] + [[10.5, 5.25] for _ in range(6)])
    lap_times = [sum(t) for t in times]
    opps = K.summarize(corners, list(range(len(times))), lap_times, times, best,
                       sigmas_by_cid={1: 0.05, 2: 0.05}, **_levers(times, best, apex=95.0))
    by = {r.cid: r for r in opps.rows}
    assert by[1].evidence.ranked and round(by[1].time_lost, 6) == 0.20, by[1]
    assert round(by[2].time_lost, 6) == 0.25 and by[2].evidence.one_off_s == 0.0, by[2]
    # Ordered by the printed loss: C2's +0.25 s leads C1's +0.20 s (unsized, C1's +0.50 s led).
    assert [r.cid for r in K.shortlist(opps)] == [2, 1], opps.rows
    assert K.lost_text(by[1]) == "+0.20 s" and round(K.shown_total(K.shortlist(opps)), 2) == 0.45
    said = K.reason_sentence(by[1])
    assert said.endswith(" It is to your second-quickest pass here: your best lap was a one-off, "
                         "0.30 s quicker still."), said
    assert K.reason_text(by[1], reach=False).startswith(K.reason_sentence(by[1], reach=False))
    assert "one-off" in K.reason_sentence(by[1], reach=False)          # beside "Done it?" too
    assert "one-off" not in K.reason_sentence(by[1], reach=False, one_off=False)   # the card
    assert "one-off" not in K.reason_sentence(by[2])
    saved = K.SECOND_PASS_STEP_S
    try:
        K.SECOND_PASS_STEP_S = None
        strict = K.summarize(corners, list(range(len(times))), lap_times, times, best,
                             sigmas_by_cid={1: 0.05, 2: 0.05}, **_levers(times, best, apex=95.0))
    finally:
        K.SECOND_PASS_STEP_S = saved
    sb = {r.cid: r for r in strict.rows}
    assert sb[1].evidence.abstain == K.ABSTAIN_ONE_OFF and round(sb[1].time_lost, 6) == 0.50, sb[1]
    print(f"ok one-off sizing: C1 +0.20 s (not +0.50 s), {said!r}")


def test_the_one_off_clause_states_no_gap_under_the_step():
    """#750 re-review, A (a claim must beat the step): 53 of 62 sized rows on the reviewer's grid
    said "your best lap was a one-off, 0.0x s quicker still", 9 of them "0.00 s" (seed 8003, 9 laps,
    C4 planted). Under the printed step the best pass and the second-quickest are level, and the
    clause says so with no number; at or past it, the number. On the printed figure: 0.0649 prints
    0.06 (level), 0.0651 and 0.07 print 0.07."""
    def clause(gap):
        ev = K.Evidence(n_laps=9, reach_laps=1, reach=K.REACH_RARE, iqr=0.02, abstain="",
                        one_off_s=gap)
        return K.one_off_clause(K.Opportunity(
            cid=4, direction=1, time_lost=0.2, entry_dist=0.0,
            reason=K.Reason(K.REASON_APEX, 0.1, 3.0, 0.0, 0.0, 0.1), evidence=ev))
    level = " It is to your second-quickest pass here, level with your best lap (within 0.07 s)."
    for gap in (0.001, 0.004, 0.0649):
        assert clause(gap) == level, (gap, clause(gap))
    for gap in (0.0651, 0.07):
        assert clause(gap) == (" It is to your second-quickest pass here: your best lap was a "
                               "one-off, 0.07 s quicker still."), (gap, clause(gap))
    assert clause(0.0) == ""
    print(f"ok one-off clause under the step: {level!r}")


def test_a_sized_figure_is_labelled_against_the_second_quickest_pass():
    """#750 re-review, B: a figure measured to the second-quickest pass was labelled "vs your best
    lap" where no clause corrects it: the share card's baseline line over its opportunity (drawn
    with the lever alone) and the Time-lost column's hover, which the report prints as its column
    note. The card says "typical pass vs your second-quickest pass" over a sized corner and "vs your
    best passes" over a tie holding one, printed whole under its heading; the hover gains the
    sentence."""
    from PySide6.QtGui import QImage, QPainter

    from studio import share_card, theme
    _qapp()
    one = share_card.TopOpp(corner_label="C4", time_lost_s=0.2, reason="", cids=(4,), sized=True)
    tie = share_card.TopOpp(corner_label="C1 · C4", time_lost_s=0.2, reason="", tied_low_s=0.15,
                            cids=(1, 4), sized=True)
    plain = share_card.TopOpp(corner_label="C1", time_lost_s=0.2, reason="", cids=(1,))
    assert share_card.opp_baseline(one) == "typical pass vs your second-quickest pass"
    assert share_card.opp_baseline(tie) == "typical pass vs your best passes"
    assert share_card.opp_baseline(plain) == share_card.opp_baseline() == (
        "typical pass vs your best lap's")
    pad, right = 72, share_card.CARD_W - 72
    probe = QImage(10, 10, QImage.Format_ARGB32)
    p = QPainter(probe)
    try:
        for top in (one, tie):
            p.setFont(share_card._font(28, theme.W_SEMIBOLD))
            avail = (right - pad - p.fontMetrics().horizontalAdvance(share_card.opp_heading(top))
                     - share_card._OPP_GAP)
            txt, font = share_card._fit_line(p, share_card.opp_baseline(top), avail,
                                             share_card._OPP_BASE_PX_STEPS)
            # The first size that holds it: the heading's 28 beside one corner (W46), 24 beside
            # a tie's wider heading — whole either way.
            want = 24 if top.tied_low_s is not None else 28
            assert txt == share_card.opp_baseline(top) and font.pixelSize() == want, (txt, avail)
    finally:
        p.end()
    assert ("A corner only your best lap reached is measured to your second-quickest pass"
            in K.COLUMN_TIPS["Time lost"]), K.COLUMN_TIPS["Time lost"]
    # The card's own opportunity carries it: C1, reached once, leads at its loss to the
    # second-quickest pass (0.45 s against C2's 0.25 s).
    corners, best = _corners(2), [10.0, 5.0]
    times = [[10.0, 5.0], [10.05, 5.0]] + [[10.5, 5.25] for _ in range(6)]
    opps = K.summarize(corners, list(range(len(times))), [sum(t) for t in times], times, best,
                       sigmas_by_cid={1: 0.05, 2: 0.05}, **_levers(times, best, apex=95.0))
    top = share_card._top_opportunity(None, "kmh", opps)
    assert top is not None and top.cids == (1,) and top.sized, top
    assert share_card.opp_baseline(top) == "typical pass vs your second-quickest pass"
    print("ok sized labels: card baseline and the Time-lost hover")


def test_a_corner_ranked_by_the_next_pass_step_is_not_called_held_back():
    """#751 meets #750: a corner past the step that only the best lap reached is named by the
    held-back headline ("C1 +0.50 s: only your best lap was that quick") while it is a one-off,
    and only then. With the next-pass step (the switch on) the same corner ranks, sized from its
    second-quickest pass, and the headline is its total, "vs best passes"; with the switch off it is
    the held-back form again. The golden GoPro's C3 (+0.08 s, 0.05 s behind its next-quickest pass)
    stays held back under either (`test_a_level_session_says_so_in_one_sentence`)."""
    corners, best = _corners(2), [10.0, 5.0]
    times = [[10.0, 5.0], [10.30, 5.0]] + [[10.5, 5.03] for _ in range(6)]

    def opps():
        return K.summarize(corners, list(range(len(times))), [sum(t) for t in times], times, best,
                           sigmas_by_cid={1: 0.05, 2: 0.05}, **_levers(times, best, apex=95.0))
    on = opps()
    assert K.held_back_one_off(on) is None
    assert K.headline(on) == ("Whole session · 0.20 s in your worst corner vs best passes "
                              "(median of 8 clean laps)"), K.headline(on)
    saved = K.SECOND_PASS_STEP_S
    try:
        K.SECOND_PASS_STEP_S = None
        off = opps()
    finally:
        K.SECOND_PASS_STEP_S = saved
    assert K.held_back_one_off(off).cid == 1
    assert K.headline(off) == ("Whole session · C1 +0.50 s: only your best lap was that quick "
                               "(median of 8 clean laps)"), K.headline(off)
    print(f"ok held-back vs ranked: {K.headline(on)!r} / {K.headline(off)!r}")


def test_the_headline_says_best_passes_when_a_summed_row_is_sized():
    """#750 re-review B (coordinator's ruling): the headline's total includes a row measured to the
    second-quickest pass, so "vs your best lap" was untrue of it; it says "vs best passes" when
    any ranked row in its sum is sized, "vs your best lap" when none is. The sized form fits the
    width the strip reserves (`widest_headline`) in the strip's font at the worst case."""
    from PySide6.QtGui import QFontMetricsF
    _qapp()
    corners, best = _corners(2), [10.0, 5.0]
    times = [[10.0, 5.0], [10.30, 5.0]] + [[10.5, 5.25] for _ in range(6)]
    sized = K.summarize(corners, list(range(len(times))), [sum(t) for t in times], times, best,
                        sigmas_by_cid={1: 0.05, 2: 0.05}, **_levers(times, best, apex=95.0))
    assert K.headline(sized) == ("Whole session · 0.45 s across your top 2 corners vs best "
                                 "passes (median of 8 clean laps)"), K.headline(sized)
    plain = _populated_opps()
    assert K.headline(plain).endswith(" vs your best lap (median of 5 clean laps)"), K.headline(plain)
    page = _full_window_page(sized)
    label = page.summary_label
    assert label.text() == K.headline(sized)
    fm = QFontMetricsF(label.font())
    d = max("0123456789", key=fm.horizontalAdvance)
    widest = K.widest_headline().replace("0", d)
    sized_widest = widest.replace(K.LOSS_BASELINE, K.SIZED_LOSS_BASELINE)
    assert fm.horizontalAdvance(sized_widest) <= fm.horizontalAdvance(widest), (
        fm.horizontalAdvance(sized_widest), fm.horizontalAdvance(widest))
    _close_pages()
    print(f"ok sized headline: {fm.horizontalAdvance(sized_widest):.1f} px within the reserved "
          f"{fm.horizontalAdvance(widest):.1f} px")


def test_the_step_to_the_next_pass_is_decided_on_the_printed_figure():
    """#750 review, L3: a mutant comparing the UNROUNDED loss-to-next-pass with the step survived
    test_coaching. On the printed figure, as `loss_is_level` decides: 0.0649 prints 0.06 (a one-off),
    0.0651 prints 0.07 and ranks, and 0.07 ranks."""
    for to_next, ranked in ((0.0649, False), (0.0651, True), (0.07, True)):
        gap = 0.20 - to_next
        times = [5.0, 5.0 + gap] + [5.2] * 5
        ev = K.corner_evidence(times, 5.0, 0.20)
        assert ev.ranked is ranked, (to_next, ev)
        assert ranked or ev.abstain == K.ABSTAIN_ONE_OFF, (to_next, ev)
    print("ok next-pass step on the printed figure: 0.0649 one-off, 0.0651 and 0.07 rank")


def test_a_nan_loss_never_ranks_a_one_lap_target():
    """#750 review, L4: a NaN time lost clears the spread and level tests (every comparison with NaN
    is False), so under the next-pass step a one-lap target ranked on it where the strict match held
    it back as a one-off."""
    ev = K.corner_evidence([5.0, 5.3, 5.5, 5.5, 5.5], 5.0, float("nan"))
    assert not ev.ranked and ev.abstain == K.ABSTAIN_ONE_OFF, ev
    print("ok NaN loss: a one-lap target is a one-off")


def test_a_one_sided_theme_never_reads_no_single_theme():
    """#750 review, M1 (seed 8104, 14 laps, C4 planted): every ranked corner on the execution side,
    and the page read "No single theme: 100% of the time on offer is in corners you have already
    driven at this pace, 0% in corners you have rarely reached — C5 sits on the line between the
    two." Since a one-lap target can rank, a corner on the two-lap line moves side instead of
    dropping out, and the hedge fired on a 100 / 0 split. A theme whose halves print 100 % / 0 % says
    the plain theme sentence."""
    rows = [_corner(5, 0.25, 14, 2), _corner(1, 0.20, 14, 4), _corner(3, 0.10, 14, 5)]
    theme = K.headline_theme(rows)
    assert theme.kind == K.THEME_EXECUTION and round(theme.share, 2) == 1.0, theme
    assert K.theme_tipping_row(theme, rows) is None
    said = K.theme_sentence(theme, rows)
    assert said.startswith("All of the time on offer is in corners you have already driven"), said
    assert "No single theme" not in said and "sits on the line" not in said, said
    print(f"ok one-sided theme: {said!r}")


def test_abstained_rows_sink_below_the_ranked_ones_and_are_never_summed():
    """Order + arithmetic. An abstained corner is SHOWN (never silently dropped — a row that says
    why it is not ranked is worth more than a missing row), but it sits below every row that
    carries a claim, and nothing sums it into a "time available" figure."""
    _qapp()
    from studio.coaching import ranked_shown as _ranked_shown
    from studio.coaching import shown_rows as _shown_rows
    from studio.coaching_panel import OpportunitiesPanel
    corners = _corners(2)
    best = [5.0, 6.0]
    # C1: a 0.50 s claim over a 0.375 s interquartile spread — aimable. C2: a 0.08 s claim over a
    # 0.375 s spread — past the timing step, and inside the driver's own scatter, so there is
    # nothing to aim at. (It was 0.025 s, which since cool/level-is-level reads level first.)
    times = [[5.0, 6.0], [5.0, 6.0], [5.5, 6.08], [5.5, 6.08], [5.5, 6.5], [5.5, 6.5]]
    lap_times = [sum(r) for r in times]
    opp = K.summarize(corners, list(range(len(lap_times))), lap_times, times, best,
                      sigmas_by_cid={1: 0.25, 2: 0.20},
                      **_levers(times, best, apex=[96.0, 100.0]))
    kinds = {r.cid: r.evidence.abstain for r in opp.rows}
    assert kinds.get(1) == K.ABSTAIN_NONE and kinds.get(2) == K.ABSTAIN_SPREAD, kinds
    assert [r.cid for r in opp.rows] == [1, 2], "the ranked row leads, the abstained one follows"
    assert [r.cid for r in opp.ranked_rows()] == [1]
    assert [r.cid for r in _ranked_shown(opp)] == [1]
    assert [r.cid for r in _shown_rows(opp)] == [1, 2], "the abstained row is still SHOWN"

    class _S:
        def coaching_opportunities(self):
            return opp

        def coaching_brake_direction(self):
            return {2: _direction(2, -0.9, p=0.001, n_laps=6)}

    panel = OpportunitiesPanel(_S())
    assert panel.table.rowCount() == 2
    # the headline totals ONLY the ranked row
    assert f"{opp.rows[0].time_lost:.2f} s" in panel.summary_label.text(), \
        panel.summary_label.text()
    assert f"{opp.rows[1].time_lost:.2f}" not in panel.summary_label.text()
    # the abstained row: muted number, "Not ranked" sentence, and no braking line of either kind
    from PySide6.QtGui import QColor

    from studio.theme import C
    assert (panel.table.item(1, 1).foreground().color().name().upper()
            == QColor(C.text_dim).name().upper()), "an abstained loss must not read as a claim"
    reason = panel.table.item(1, 3).text()
    assert reason.startswith("Not ranked:") and "Brake ~" not in reason, reason
    assert "Braking" not in reason, "an abstained row grows no lever under it"
    print(f"ok abstain rows: shown but demoted; headline totals {panel.summary_label.text()!r}")


def _themed(plan_reach, kinds=None, losses=None):
    """Opportunities whose rows carry the given reach states (and optional reasons/losses)."""
    kinds = kinds or [K.REASON_BRAKING] * len(plan_reach)
    losses = losses or [1.0] * len(plan_reach)
    rows = [K.Opportunity(
        cid=i + 1, direction=1, time_lost=losses[i], entry_dist=0.0,
        reason=K.Reason(kinds[i], 0.1, 3.0, 0.3, 0.0, 0.1),
        evidence=K.Evidence(n_laps=20, reach_laps=(6 if r == K.REACH_REPEAT else 2),
                            reach=r, iqr=0.01, abstain=K.ABSTAIN_NONE))
        for i, r in enumerate(plan_reach)]
    return rows


def test_the_session_theme_is_one_line_and_refuses_to_invent_one():
    """Part 3: cluster to ONE theme, on SHARE OF RANKED TIME (the ranking's own unit), and say
    "no single theme" rather than crowning a plurality.

    Measured on the real recordings the two working-set recordings come out OPPOSITE — 0068 is 61 %
    execution and 0064 is 100 % pace — which is what makes the axis worth stating at all."""
    execution = K.session_theme(_themed([K.REACH_REPEAT] * 3 + [K.REACH_RARE]))
    assert execution.kind == K.THEME_EXECUTION and execution.share == 0.75, execution
    assert "execution, not pace" in K.theme_sentence(execution)
    pace = K.session_theme(_themed([K.REACH_RARE] * 3 + [K.REACH_REPEAT]))
    assert pace.kind == K.THEME_PACE, pace
    assert "pace, not execution" in K.theme_sentence(pace)
    # 50/50 clears neither side's THEME_SHARE -> say so, with both halves.
    split = K.session_theme(_themed([K.REACH_REPEAT, K.REACH_RARE]))
    assert split.kind == K.THEME_SPLIT, split
    assert "No single theme" in K.theme_sentence(split), K.theme_sentence(split)
    # ...and it is SHARE OF TIME, not a row count: three trivial corners must not outvote the one
    # that holds the seconds.
    by_time = K.session_theme(_themed([K.REACH_REPEAT] * 3 + [K.REACH_RARE],
                                      losses=[0.02, 0.02, 0.02, 1.00]))
    assert by_time.kind == K.THEME_PACE, by_time
    # Nothing ranked -> no theme, no sentence (the empty states own that case).
    none = K.session_theme([])
    assert none.kind == K.THEME_NONE and K.theme_sentence(none) == ""
    assert K.theme_actions(none, []) == []
    print(f"ok theme: {K.theme_sentence(execution)!r} / split => {K.theme_sentence(split)!r}")


def test_the_theme_names_at_most_two_actions_and_no_cause_it_cannot_measure():
    """Compression is the point: one theme, then AT MOST two actions — and when no cause holds a
    majority the action says exactly that instead of naming one.

    Measured, the cause axis does not generalize to every lap set: consistency holds 61 % of
    0068's ranked time and 100 % of 0064's (a theme on each), but one of the five single chapters
    names no single cause on coaching.py's THEME table — 0064's chapter 1, as measured before the
    next-pass step and the corner split (0068's chapter 2 did until that split); 0064's three
    chapter rows are not re-measured, so the count holds only if they still stand. Either way the "no single cause"
    branch is a real case on real recordings and is asserted here as a first-class output, not as a
    fallback."""
    # DISTINCT losses on purpose: four IDENTICAL ones are a tie by construction, and a tied lead is
    # now named as one (see test_t4_a_lead_corner_inside_the_pairs_own_spread_is_not_crowned_alone).
    # This test is about the CAUSE axis and the two-action cap, so it keeps a clear lead.
    spread = [1.0, 0.5, 0.4, 0.3]
    one_cause = K.headline_theme(_themed([K.REACH_REPEAT] * 4, losses=spread))
    acts = K.theme_actions(one_cause, _themed([K.REACH_REPEAT] * 4, losses=spread))
    assert len(acts) == 2, acts
    assert acts[0].startswith("Braking is the common thread"), acts[0]
    assert acts[1].startswith("Start with C1:"), acts[1]
    mixed_rows = _themed([K.REACH_REPEAT] * 4,
                         kinds=[K.REASON_BRAKING, K.REASON_APEX, K.REASON_CONSISTENCY,
                                K.REASON_COASTING])
    mixed = K.headline_theme(mixed_rows)
    mixed_acts = K.theme_actions(mixed, mixed_rows)
    assert mixed.cause == K.REASON_NONE and mixed.cause_cids == ()
    assert len(mixed_acts) == 2 and mixed_acts[0].startswith("No single cause dominates"), \
        mixed_acts
    print(f"ok theme actions: {acts}")


def _ranked_row(cid: int, loss: float, iqr: float, reach=K.REACH_REPEAT,
                kind=K.REASON_BRAKING, n_laps: int = 65, reach_laps: int = 12) -> K.Opportunity:
    """One RANKED row with a chosen loss, lap-to-lap spread and lap count (the numbers the tie
    test reads), everything else fixed."""
    return K.Opportunity(
        cid=cid, direction=1, time_lost=loss, entry_dist=0.0,
        reason=K.Reason(kind, 0.1, 3.0, 0.3, 0.0, 0.1),
        evidence=K.Evidence(n_laps=n_laps, reach_laps=reach_laps, reach=reach, iqr=iqr,
                            abstain=K.ABSTAIN_NONE))


def test_t4_a_lead_corner_inside_the_pairs_own_spread_is_not_crowned_alone():
    """T4: "Start with C<n>" must not name ONE corner when the corner behind it is the same
    number.

    MEASURED on both real recordings (current `main`, after #289 and #300 moved these numbers),
    with a paired within-lap permutation test on the corner labels, 20,000 permutations:

        0060  top C12 +0.330 s vs C4 +0.244 s — gap 0.086 s, p = 0.125  -> a TIE
        0062  top C3  +0.148 s vs C12 +0.143 s — gap 0.005 s, p = 0.837 -> a TIE

    and a paired lap bootstrap crowns a DIFFERENT corner in 13.8 % (0060) / 46.0 % (0062) of
    20,000 resamples. Split the same session in half (odd vs even laps) and the crown changes on
    BOTH recordings. Yet 17 of the 30 ranked pairs ARE separable, so the ranking itself stands —
    it is only the top-of-the-list crown that the data does not support.

    The numbers here are 0062's real ones. C1 is the third row, which the same permutation test
    DOES separate from the lead (p = 0.0042), so it must not be dragged into the sentence."""
    rows = [_ranked_row(3, 0.148, 0.158), _ranked_row(12, 0.143, 0.206),
            _ranked_row(1, 0.085, 0.109)]
    acts = K.theme_actions(K.headline_theme(rows), rows)
    start = acts[-1]
    assert start.split(":")[0] == "Start with C3 or C12", start
    assert "+0.15 s and +0.14 s" in start, start
    assert "lap-to-lap spread" in start, start
    print(f"ok T4 tie: {start!r}")


def test_t4_a_lead_that_clears_the_spread_still_reads_exactly_as_before():
    """The other half of the same rule: a lead the measurement DOES separate keeps the sentence it
    has always had, word for word. 0060's C12 (+0.330 s, IQR 0.331) against its C2 (+0.204 s, IQR
    0.220) — the permutation test separates them at p = 0.0046 and the rule agrees."""
    rows = [_ranked_row(12, 0.330, 0.331), _ranked_row(2, 0.204, 0.220),
            _ranked_row(9, 0.153, 0.193)]
    acts = K.theme_actions(K.headline_theme(rows), rows)
    assert acts[-1] == ("Start with C12: +0.33 s, and you have matched it on 12 of 65 laps."), \
        acts[-1]
    print(f"ok T4 clear lead: {acts[-1]!r}")


def test_the_stats_reconciliation_names_best_passes_when_a_summed_row_is_sized():
    """0.30.0 release QA: over a session whose ranked row is sized to the second-quickest pass
    (#750), Coaching's headline says "… vs best passes" but Stats ▸ CORNERS (and the report's
    CORNERS note) said "The Coaching tab measures the SAME corners against your best lap: its
    headline totals 0.12 s" (synthetic seed 52, C4 planted with one clean lap). It now names the
    baseline the headline names; with no sized row the sentence is unchanged."""
    sized = plain = 0
    for name, s in {**_sweep_sessions(), "demo": _level_sessions()["demo"]}.items():
        opps = s.coaching_opportunities()
        text = K.corners_reconciliation(opps, 0)
        if not text:
            continue
        if any(r.evidence.one_off_s > 0.0 for r in K.ranked_shown(opps)):
            sized += 1
            assert "measures the SAME corners against your best passes:" in text, (name, text)
        else:
            plain += 1
            assert "measures the SAME corners against your best lap:" in text, (name, text)
    assert sized >= 1 and plain >= 1, (sized, plain)
    print(f"ok reconciliation baseline: {sized} sized, {plain} plain sessions")


def test_a_lead_only_one_lap_matched_reads_in_the_singular():
    """0.30.0 release QA: a lead corner only the best lap has reached can rank since #750 (the
    next-pass step), and its theme line read "Start with C4: +0.19 s, and only 1 of 12 laps have
    matched it" on a synthetic older-day session (seed 30, C4 planted). One lap HAS matched it;
    two or more still HAVE."""
    one = [_ranked_row(4, 0.189, 0.05, reach=K.REACH_RARE, n_laps=12, reach_laps=1)]
    acts = K.theme_actions(K.headline_theme(one), one)
    assert acts[-1] == "Start with C4: +0.19 s, and only 1 of 12 laps has matched it.", acts[-1]
    two = [_ranked_row(4, 0.189, 0.05, reach=K.REACH_RARE, n_laps=20, reach_laps=2)]
    acts = K.theme_actions(K.headline_theme(two), two)
    assert acts[-1] == "Start with C4: +0.19 s, and only 2 of 20 laps have matched it.", acts[-1]
    print(f"ok singular reach: {acts[-1]!r}")


# The working set's RANKED rows, biggest loss first, as the QA r4 ADVICE lane extracted them through
# the real (jailed) loader on 13099c4 (qa-2026-09-28-r4/ADVICE/adv_<KEY>.pkl):
# (cid, time lost s, IQR s, counted laps, laps at the target, reach).
_R, _P = K.REACH_REPEAT, K.REACH_RARE
_WORKING_SET_RANKED = {
    "MK_18_09_26": [(5, 0.134780, 0.230944, 19, 6, _R), (2, 0.087096, 0.106218, 16, 3, _R),
                    (8, 0.064168, 0.107409, 17, 4, _R)],
    "SD_19_09_26": [(1, 0.146633, 0.200070, 36, 4, _R), (5, 0.093451, 0.064636, 35, 3, _P),
                    (7, 0.077588, 0.101853, 36, 4, _R), (2, 0.059539, 0.096228, 35, 5, _R),
                    (3, 0.049277, 0.090632, 36, 9, _R)],
    "SD_30_08_26": [(7, 0.099327, 0.095077, 37, 5, _R), (5, 0.082542, 0.113700, 37, 6, _R),
                    (3, 0.046750, 0.078567, 37, 9, _R)],
    "Sandown 3h 2026": [(1, 0.229400, 0.309380, 61, 3, _P), (4, 0.193470, 0.230531, 61, 5, _P),
                        (7, 0.177929, 0.304993, 62, 4, _P), (6, 0.167461, 0.187463, 62, 4, _P)],
}


def _working_set_rows(name: str, n_laps: int | None = None) -> list[K.Opportunity]:
    return [_ranked_row(cid, loss, iqr, reach=reach, n_laps=n if n_laps is None else n_laps,
                        reach_laps=hit)
            for cid, loss, iqr, n, hit, reach in _WORKING_SET_RANKED[name]]


def test_lead_ties_widen_on_a_short_session():
    """ADV-2 (QA r4): the tie margin had no lap-count term, so the fewer the laps the more often
    "Start with" crowned a corner the laps cannot separate. MK_18_09_26 (19 laps): C5 +0.135 s vs
    C8 +0.064 s — gap 0.071 s, above half the smaller spread (0.054 s), so C8 was left out, while
    the lane's paired permutation test (20,000) calls the pair a tie at p = 0.190.

    The margin now also takes 1.5 standard errors of the pair's difference (each median's SE from
    its own IQR and lap count), which is 0.082 s here. The other three recordings' sentences are
    byte-identical to 13099c4's: SD_19_09_26's C1 stays alone (the permutation separates it from
    C5 at p = 0.001), SD_30_08_26's C3 stays out (p = 0.010), and the 62-lap Sandown 3h keeps its
    four-way tie."""
    spread = "sit closer together than your own lap-to-lap spread"
    expect = {
        "MK_18_09_26": f"Start with C5, C2 or C8: +0.13 s down to +0.06 s {spread}, so this "
                       "cannot rank them.",
        "SD_19_09_26": "Start with C1: +0.15 s, and you have matched it on 4 of 36 laps.",
        "SD_30_08_26": f"Start with C7 or C5: +0.10 s and +0.08 s {spread}, so either is the same "
                       "call.",
        "Sandown 3h 2026": f"Start with C1, C4, C7 or C6: +0.23 s down to +0.17 s {spread}, "
                           "so this cannot rank them.",
    }
    for name, sentence in expect.items():
        rows = _working_set_rows(name)
        acts = K.theme_actions(K.headline_theme(rows), rows)
        assert acts[-1] == sentence, (name, acts[-1])
    # The floor shrinks with √n: MK's same three losses and spreads over 60 laps a corner separate
    # C8 again (C2 stays, inside half the smaller spread on its own).
    long = _working_set_rows("MK_18_09_26", n_laps=60)
    assert [r.cid for r in K.lead_ties(long, 5)] == [5, 2], K.lead_ties(long, 5)
    print(f"ok ADV-2 short-session ties: {expect['MK_18_09_26']!r}")


def test_a_pace_theme_is_not_argued_with_by_a_consistency_cause_and_every_start_corner_is_named():
    """QA1-THEME-CLASH (REG-2, W1 close-out QA). Sandown 3h's debrief read "All of the time on offer
    is in corners you have rarely been quick through: it needs new speed, not repetition." directly
    above "Consistency is the common thread — 100% of that time is in C1, C4, C7, C6." — and then
    "Start with C1, C4, C7 or 1 more", a fourth corner the debrief's three-row grid does not show.

    The consistency cause is the spread fallback: no lever fired, so it names no input to change,
    and under a pace theme it only argues. The reword the QA offered ("the gap is the rare best lap,
    not the spread") does not survive the numbers: on Sandown 3h's four rows 51-56 % of each
    corner's time on offer lies beyond the laps' fast quartile and the rest INSIDE their spread
    (coaching.py, above `theme_actions`). So the line is dropped for that pairing and nothing else.

    The rows are the working set's real ones (`_WORKING_SET_RANKED`) with their real reasons, as the
    loader gives them on 95694b9: consistency everywhere but SD_19_09_26's C5 (braking). The other
    three recordings' actions are exactly what they printed before."""
    import dataclasses
    real_kinds = {"SD_19_09_26": {5: K.REASON_BRAKING}}

    def rows_of(name):
        kinds = real_kinds.get(name, {})
        return [dataclasses.replace(r, reason=dataclasses.replace(
            r.reason, kind=kinds.get(r.cid, K.REASON_CONSISTENCY)))
            for r in _working_set_rows(name)]

    spread = "sit closer together than your own lap-to-lap spread"
    expect = {
        "MK_18_09_26": (K.THEME_EXECUTION, [
            "Consistency is the common thread — 100% of that time is in C5, C2, C8.",
            f"Start with C5, C2 or C8: +0.13 s down to +0.06 s {spread}, so this cannot rank "
            "them."]),
        # Five ranked, three on the shortlist (C1, C5, C7): the share is of those three's printed
        # cells, and C2, C3 — consistency rows off the shortlist — are no longer named
        # (`coaching.headline_theme`). It read "79% of the time your 5 ranked corners lose is in
        # C1, C7, C2, C3".
        "SD_19_09_26": (K.THEME_EXECUTION, [
            "Consistency is the common thread — 72% of that time is in C1, C7.",
            "Start with C1: +0.15 s, and you have matched it on 4 of 36 laps."]),
        "SD_30_08_26": (K.THEME_EXECUTION, [
            "Consistency is the common thread — 100% of that time is in C7, C5, C3.",
            f"Start with C7 or C5: +0.10 s and +0.08 s {spread}, so either is the same call."]),
        "Sandown 3h 2026": (K.THEME_PACE, [
            f"Start with C1, C4, C7 or C6: +0.23 s down to +0.17 s {spread}, so this cannot rank "
            "them."]),
    }
    for name, (kind, lines) in expect.items():
        rows = rows_of(name)
        theme = K.headline_theme(rows)
        acts = K.theme_actions(theme, rows)
        assert theme.kind == kind and theme.cause == K.REASON_CONSISTENCY, (name, theme)
        assert acts == lines, (name, acts)
        page = " ".join([K.theme_sentence(theme), *acts])
        assert not ("not repetition" in page and "Consistency" in page), (name, page)
        # Every corner "Start with" names is named, never counted: the debrief shows three rows.
        start = acts[-1].split(":")[0]
        named = [int(c) for c in re.findall(r"C(\d+)", start)]
        tied = [r.cid for r in K.lead_ties(rows, theme.lead_cid)]
        assert named == tied and "more" not in start, (name, start, tied)
    # The rule is the PAIRING, not either half: a pace theme keeps a concrete cause, a consistency
    # cause keeps its line under an execution or split theme, and "most" pace drops it like "all".
    pace = [_ranked_row(c, loss, 0.01, reach=K.REACH_RARE, n_laps=40, reach_laps=2,
                        kind=K.REASON_BRAKING) for c, loss in ((1, 0.5), (2, 0.3), (3, 0.2))]
    assert K.theme_actions(K.headline_theme(pace), pace)[0].startswith("Braking is the common")
    cons = [dataclasses.replace(r, reason=dataclasses.replace(r.reason, kind=K.REASON_CONSISTENCY))
            for r in pace]

    def repeat(rows, cid):
        return [dataclasses.replace(r, evidence=dataclasses.replace(
            r.evidence, reach=K.REACH_REPEAT, reach_laps=12)) if r.cid == cid else r for r in rows]

    most = repeat(cons, 3)                                  # 0.8 s of 1.0 s rarely reached
    most_theme = K.headline_theme(most)
    assert most_theme.kind == K.THEME_PACE and most_theme.share < 1.0, most_theme
    assert [a.split(":")[0] for a in K.theme_actions(most_theme, most)] == ["Start with C1"]
    split = repeat(cons, 1)                                 # 0.5 s against 0.5 s
    split_theme = K.headline_theme(split)
    assert split_theme.kind == K.THEME_SPLIT, split_theme
    assert K.theme_actions(split_theme, split)[0].startswith("Consistency is the common thread")
    # A wide tie names all of its corners (the page and the Stats note name the same ones).
    wide = [_ranked_row(c, 0.40 - 0.005 * i, 0.3) for i, c in enumerate((3, 1, 4, 5, 9))]
    assert K.corner_names([r.cid for r in K.lead_ties(wide, 3)]) == "C3, C1, C4, C5 or C9"
    assert K.theme_actions(K.headline_theme(wide), wide)[-1].startswith(
        "Start with C3, C1, C4, C5 or C9: +0.40 s down to +0.38 s")
    assert [K.corner_names(c) for c in ([7], [7, 5], [])] == ["C7", "C7 or C5", ""]
    # Ends that PRINT the same are said once (discovery, synthetic best-lap-first session: "+0.01 s
    # down to +0.01 s"), in the share card's "each" (`share_card.opp_loss`).
    flat = [_ranked_row(c, 0.012 - 0.001 * i, 0.3) for i, c in enumerate((4, 1, 3))]
    assert [r.cid for r in K.lead_ties(flat, 4)] == [4, 1, 3]
    assert K.theme_actions(K.headline_theme(flat), flat)[-1] == (
        "Start with C4, C1 or C3: at +0.01 s each they sit closer together than your own "
        "lap-to-lap spread, so this cannot rank them.")
    pair = [_ranked_row(c, 0.012 - 0.001 * i, 0.3) for i, c in enumerate((4, 1))]
    assert K.theme_actions(K.headline_theme(pair), pair)[-1].startswith(
        "Start with C4 or C1: at +0.01 s each they sit closer together")
    print(f"ok QA1-THEME-CLASH: Sandown 3h => {expect['Sandown 3h 2026'][1]!r}")


def test_a_tie_decided_by_the_standard_error_never_outruns_the_spread_it_prints():
    """The tied sentence says the corners "sit closer together than your own lap-to-lap spread".
    At n = 3 (MIN_CORNER_LAPS, a 3-lap session) 1.5 standard errors of a difference are 1.14 x a
    shared IQR, so the SE term is capped at the wider of the two spreads: a gap past it separates
    even when the uncapped term would have tied it, and every tied gap stays inside a spread."""
    se3 = 1.5 * math.hypot(*[1.2533 / 1.349 * 0.10 / math.sqrt(3)] * 2)
    assert se3 > 0.11, se3                     # the uncapped term: 0.114 s on a 0.10 s spread
    inside = [_ranked_row(1, 0.30, 0.10, n_laps=3), _ranked_row(2, 0.21, 0.10, n_laps=3)]
    past = [_ranked_row(1, 0.30, 0.10, n_laps=3), _ranked_row(2, 0.195, 0.10, n_laps=3)]
    assert [r.cid for r in K.lead_ties(inside, 1)] == [1, 2]   # 0.09 s: half a spread is 0.05
    assert [r.cid for r in K.lead_ties(past, 1)] == [1]        # 0.105 s: past the 0.10 s spread
    # Asymmetric spreads at n = 3: every tied gap is inside the wider spread of its pair.
    rows = [_ranked_row(1, 0.40, 0.30, n_laps=3), _ranked_row(2, 0.25, 0.02, n_laps=3),
            _ranked_row(3, 0.05, 0.02, n_laps=3)]
    tied = K.lead_ties(rows, 1)
    assert [r.cid for r in tied] == [1, 2], tied
    for r in tied[1:]:
        assert tied[0].time_lost - r.time_lost < max(tied[0].evidence.iqr, r.evidence.iqr)
    # A row with no counted laps (_NO_EVIDENCE: iqr 0, n 0) still never ties.
    bare = K.Opportunity(cid=9, direction=1, time_lost=0.30, entry_dist=0.0,
                         reason=K.Reason(K.REASON_BRAKING, 0.1, 3.0, 0.3, 0.0, 0.1))
    assert [r.cid for r in K.lead_ties([inside[0], bare], 1)] == [1]
    # The constants the arithmetic above spells out (SE_MEDIAN_K is public for the focus verdict).
    assert (K.TIE_SE_K, K.SE_MEDIAN_K) == (1.5, 1.2533 / 1.349)
    print("ok ADV-2 SE tie capped at the printed spread")


def test_the_page_leads_with_the_theme():
    """The theme block is the first thing on the page — one story, stated once, in one place in
    the model (the modal that restated it was retired in R11).

    It also has to DISAPPEAR when there is nothing to state, or the "not enough clean laps" empty
    state would sit under a headline claiming a theme."""
    _qapp()
    from studio.coaching_panel import OpportunitiesPanel
    # Two rare corners and one repeat in the top three: the theme counts the headline's shortlist
    # (`headline_theme`), so a fourth row would not reach the sentence.
    rows = _themed([K.REACH_RARE] * 2 + [K.REACH_REPEAT])
    opp = K.Opportunities(enough=True, n_laps=20, median_lap_id=4, rows=rows,
                          theme=K.headline_theme(rows))
    sentence = K.theme_sentence(opp.theme, opp.rows)   # the rows, as the page reads it
    assert sentence and "pace, not execution" in sentence

    class _S:
        def coaching_opportunities(self):
            return opp

        def coaching_brake_direction(self):
            return {}

    panel = OpportunitiesPanel(_S())
    assert panel.theme_block.headline.text() == sentence, panel.theme_block.headline.text()
    shown = [lb.text() for lb in panel.theme_block.actions if lb.text()]
    assert 1 <= len(shown) <= 2, shown
    # nothing ranked -> no theme block at all (the empty state owns the page)
    empty = K.Opportunities(enough=False, n_laps=1, median_lap_id=None, rows=[])

    class _E:
        def coaching_opportunities(self):
            return empty

        def coaching_brake_direction(self):
            return {}

    p2 = OpportunitiesPanel(_E())
    assert p2.theme_block.headline.text() == ""
    assert p2.body.currentIndex() == 1, "the friendly excluded state still owns the body"
    print(f"ok theme block: the page leads with {sentence!r}")


def test_the_share_card_never_publishes_an_abstained_opportunity():
    """A card is the one coaching surface that LEAVES the app. If every corner failed the evidence
    gate it shows no opportunity at all, rather than publishing the biggest un-aimable number."""
    from studio import share_card
    ev = K.Evidence(n_laps=20, reach_laps=8, reach=K.REACH_REPEAT, iqr=0.40,
                    abstain=K.ABSTAIN_SPREAD)
    row = K.Opportunity(cid=3, direction=1, time_lost=0.05, entry_dist=10.0,
                        reason=K.Reason(K.REASON_APEX, 0.02, 2.0, 0.0, 0.0, 0.2), evidence=ev)
    opps = K.Opportunities(enough=True, n_laps=20, median_lap_id=4, rows=[row])
    sess = SimpleNamespace(coaching_opportunities=lambda: opps)
    assert share_card._top_opportunity(sess, "km/h") is None
    # the same row, ranked, IS published
    ranked = K.Opportunity(**{**row.__dict__,
                              "evidence": K.Evidence(n_laps=20, reach_laps=8,
                                                     reach=K.REACH_REPEAT, iqr=0.02,
                                                     abstain=K.ABSTAIN_NONE)})
    ok = SimpleNamespace(coaching_opportunities=lambda: K.Opportunities(
        enough=True, n_laps=20, median_lap_id=4, rows=[ranked]))
    top = share_card._top_opportunity(ok, "km/h")
    assert top is not None and top.corner_label.startswith("C3"), top
    print("ok share card: abstained top row publishes nothing; a ranked one publishes")


# ------------------------------------ U2: the empty state names WHAT removed the laps (D2-08)
class _LapAccountSession:
    """A coaching read surface whose summary is the excluded state, with the lap account the real
    panel reads set independently: the VALID lap ids the lap table lists and the ⚠ DROPOUT subset.
    `n_clean` is the summary's own denominator (valid minus dropouts, as Session computes it)."""

    def __init__(self, n_clean, valid, dropout):
        self._opps = K.Opportunities(enough=False, n_laps=n_clean, median_lap_id=None, rows=[])
        self._valid = list(valid)
        self._dropout = set(dropout)

    def coaching_opportunities(self):
        return self._opps

    def coaching_brake_direction(self):
        return {}

    def valid_lap_ids(self):
        return list(self._valid)

    def dropout_lap_ids(self):
        return set(self._dropout)


_U2_ALIVE: list = []


def _panel_state_text(s) -> str:
    from studio.coaching_panel import OpportunitiesPanel
    panel = OpportunitiesPanel(s)
    _U2_ALIVE.append(panel)
    assert panel.body.currentIndex() == 1, "fixture must reach the excluded page"
    return panel.empty_state.text()


def test_u2_zero_lap_coaching_states_the_same_fact_as_every_other_panel():
    """hero6.mp4 / hero8.mp4, measured in the real StudioWindow: the Laps page, the map, the charts
    and the status bar all said "No complete laps in this recording." with the GPS-lock / drag-the-
    line body, while the Coaching page on the same frame said "Not enough clean laps yet. … this
    session has 0. Drive a few more laps and reload." — the driver blamed for a recording that has
    no lap at all, and a next action no other panel gave. Zero valid laps is data_quality's state."""
    _qapp()
    from studio import data_quality
    s = _LapAccountSession(n_clean=0, valid=[], dropout=[])
    want = f"{data_quality.NO_LAPS_HEADLINE}\n\n{data_quality.no_laps_body()}"
    got = _panel_state_text(s)
    assert got == want, got
    print("ok U2: zero-lap coaching copy is the app's one no-laps sentence (the page)")


def test_u2_dropout_decided_coaching_copy_does_not_tell_the_driver_to_drive_more():
    """Five valid laps, three with a GPS dropout: two clean, under MIN_LAPS. The driver drove
    enough laps — the GPS removed them — so "Drive a few more laps" is the wrong reason. The copy
    names the dropout count against the lap table's own total, and both surfaces say it."""
    _qapp()
    s = _LapAccountSession(n_clean=2, valid=range(5), dropout=[0, 1, 2])
    got = _panel_state_text(s)
    assert "Drive a few more laps" not in got, got
    assert "3 of its 5 laps had a GPS dropout" in got, got
    assert "this session has 2" in got, got           # the clean denominator is still stated
    print("ok U2: dropout-decided copy names the GPS, not the driver")


def test_u2_count_decided_coaching_copy_keeps_its_next_action_and_reconciles_totals():
    """Under MIN_LAPS valid laps the count IS the reason, so the next action stays. A dropout among
    them is named so "this session has 1" reconciles with the 2 rows the lap table lists; a
    session with none reads exactly as before."""
    _qapp()
    got = _panel_state_text(_LapAccountSession(n_clean=1, valid=[0, 1], dropout=[1]))
    assert "Drive a few more laps" in got, got
    assert "1 of its 2 laps had a GPS dropout" in got, got
    plain = _panel_state_text(_LapAccountSession(n_clean=2, valid=[0, 1], dropout=[]))
    assert plain == ("Not enough clean laps yet.\n\nCoaching needs 3 clean laps (valid; no GPS "
                     "dropout, not off the line, not timed across a missing chapter); this session has 2. Drive a few more laps in your next "
                     "session."), plain
    print("ok U2: count-decided copy keeps 'drive more' and reconciles a dropout")


def test_few_laps_copy_never_says_reload():
    """Discovery, synthetic two-lap session: "…this session has 2. Drive a few more laps and
    reload." Reloading the same recording finds the same two laps, so the remedy is the next
    session, and no "reload" is offered."""
    for n_clean, valid, dropout in ((2, [0, 1], []), (1, [0, 1], [1]), (0, [0], [])):
        title, body = K.empty_state_copy(
            K.Opportunities(enough=False, n_laps=n_clean, median_lap_id=None, rows=[]),
            _LapAccountSession(n_clean=n_clean, valid=valid, dropout=dropout))
        assert title == K.FEW_LAPS_TITLE, title
        assert "reload" not in body.lower(), body
        assert body.endswith("Drive a few more laps in your next session."), body
    print("ok few laps: the next session is the remedy, not a reload")


class _OneCrossingSession(_LapAccountSession):
    """Zero valid laps on a trace that crosses the start/finish line `crossings` times (what
    `Session.lap_count()` counts: every crossing opens a lap), with `dropped` of its fixes rejected
    by the quality gate."""

    laps = object()

    def __init__(self, crossings, dropped=0.0):
        from studio import data_quality as dq
        super().__init__(n_clean=0, valid=[], dropout=[])
        self._crossings = crossings
        self.timing_quality = dq.TimingQuality(dropped_fraction=dropped)

    def lap_count(self):
        return self._crossings


def test_zero_laps_after_one_crossing_names_the_crossing_not_the_gps():
    """Discovery, synthetic session with a clean GPS lock whose kart crossed the line ONCE: every
    zero-lap surface guessed "The GPS may not have locked, or the recording is too short…" — both
    false there. With one crossing the body states the known cause and keeps both ways out; any
    other count keeps the guesses."""
    from studio import data_quality as dq
    opps = K.Opportunities(enough=False, n_laps=0, median_lap_id=None, rows=[])
    title, body = K.empty_state_copy(opps, _OneCrossingSession(1))
    assert title == dq.NO_LAPS_HEADLINE, title
    assert body.startswith("The GPS trace crosses the start/finish line only once, and a lap "
                           "needs two crossings."), body
    assert "GPS may not have locked" not in body, body
    assert dq.NO_LAPS_NEXT_ACTION in body and dq.NO_LAPS_ALT_ACTION in body, body
    for n in (0, 2, 5):
        assert K.empty_state_copy(opps, _OneCrossingSession(n))[1] == dq.no_laps_body(), n
    # No lap account at all (a caller with no session) keeps the plain body.
    assert dq.no_laps_body_for(None) == dq.no_laps_body()
    print("ok zero laps: one crossing is named as the cause")


def test_one_crossing_on_a_low_quality_gps_trace_keeps_the_gps_reason():
    """Review of #636: `lap_count` counts the crossings of the trace that SURVIVED the quality gate.
    A synthetic session that drove 7 crossings but lost ~88 % of its fixes counted 1, and every
    surface said the trace crossed once — replacing the GPS-lock reason that was the true one. Low
    (or unknown) GPS quality keeps the plain body, whatever the count."""
    from studio import data_quality as dq
    opps = K.Opportunities(enough=False, n_laps=0, median_lap_id=None, rows=[])
    lost = _OneCrossingSession(1, dropped=0.88)
    assert lost.timing_quality.low_gps_quality
    assert K.empty_state_copy(opps, lost)[1] == dq.no_laps_body(), K.empty_state_copy(opps, lost)
    assert "GPS may not have locked" in dq.no_laps_body_for(lost)
    unknown = _OneCrossingSession(1)
    del unknown.timing_quality                  # no quality verdict: not evidence the GPS held
    assert dq.no_laps_body_for(unknown) == dq.no_laps_body()
    print("ok zero laps: a low-quality trace keeps the GPS reason")


def test_look_9_the_page_states_counts_not_verdicts_and_says_all_at_100_percent():
    """LOOK-9 (QA 2026-09-26). On MK_18_09 C11 read "Yes · 2/19" and "You have already done this"
    beside C7's "Rarely · 1/19" / "You have rarely done this": a verdict that flipped at one lap
    (REACH_REPEAT_FRAC). And the theme said "Most of the time on offer is execution … — 100% of
    it is …". The reason sentence now states the count in one form whatever side of the threshold
    it falls, and a 100 % share says "All"."""
    import dataclasses

    def row(k, n, reach):
        ev = K.Evidence(n_laps=n, reach_laps=k, reach=reach, iqr=0.02,
                               abstain=K.ABSTAIN_NONE)
        reason = K.Reason(kind=K.REASON_CONSISTENCY, contribution=0.05,
                                 apex_speed_deficit=0.0, brake_extra_s=0.0, coast_extra_s=0.0,
                                 sigma=0.3)
        return K.Opportunity(cid=1, direction=1, time_lost=0.1, entry_dist=0.0,
                                    reason=reason, evidence=ev)
    two, one = (K.reach_clause(row(2, 19, K.REACH_REPEAT)),
                K.reach_clause(row(1, 19, K.REACH_RARE)))
    assert two == " 2 of 19 laps matched your best lap here.", two
    assert one == " 1 of 19 laps matched your best lap here.", one
    whole = K.Theme(kind=K.THEME_EXECUTION, share=1.0, execution_s=0.28,
                           pace_s=0.0, n_ranked=3, n_abstained=8, cause=K.REASON_CONSISTENCY,
                           cause_share=0.78)
    sentence = K.theme_sentence(whole)
    assert sentence.startswith("All of the time on offer") and "Most" not in sentence, sentence
    most = dataclasses.replace(whole, share=0.78, pace_s=0.08)
    assert K.theme_sentence(most).startswith("Most of the time on offer"), most
    print(f"ok LOOK-9: {two.strip()!r} / {one.strip()!r}; {sentence!r}")


# ------------------------------------------------------- COACHING-4: the corner on the reach line
#
# The four recordings' rows as the QA round-4 ADVICE lane saved them through the real loader
# (.claude/qa-2026-09-28-r4/ADVICE/adv_*.pkl, 2026-09-28): (cid, time_lost, n_laps, reach_laps,
# reach, abstain, iqr), in the app's ranked order. Copied by hand — the footage is not in CI.
_R, _P, _S, _O = K.REACH_REPEAT, K.REACH_RARE, K.ABSTAIN_SPREAD, K.ABSTAIN_ONE_OFF
_SAVED_ROWS = {
    "SD19": [(1, 0.1466, 36, 4, _R, "", 0.2001), (5, 0.0935, 35, 3, _P, "", 0.0646),
             (7, 0.0776, 36, 4, _R, "", 0.1019), (2, 0.0595, 35, 5, _R, "", 0.0962),
             (3, 0.0493, 36, 9, _R, "", 0.0906), (4, 0.0716, 35, 10, _R, _S, 0.1709)],
    "MK": [(5, 0.1348, 19, 6, _R, "", 0.2309), (2, 0.0871, 16, 3, _R, "", 0.1062),
           (8, 0.0642, 17, 4, _R, "", 0.1074), (7, 0.2504, 19, 1, _P, _O, 0.3194),
           (11, 0.1872, 19, 2, _R, _S, 0.5614), (6, 0.1373, 19, 6, _R, _S, 0.3237),
           (9, 0.0697, 17, 8, _R, _S, 0.2826), (4, 0.0528, 17, 7, _R, _S, 0.3083),
           (10, 0.0367, 18, 7, _R, _S, 0.1344), (12, 0.0304, 19, 9, _R, _S, 0.2577),
           (1, 0.0197, 16, 7, _R, _S, 0.1221), (3, 0.0032, 16, 8, _R, _S, 0.1004)],
    "SD30": [(7, 0.0993, 37, 5, _R, "", 0.0951), (5, 0.0825, 37, 6, _R, "", 0.1137),
             (3, 0.0467, 37, 9, _R, "", 0.0786), (1, 0.0753, 35, 7, _R, _S, 0.2164),
             (4, 0.0265, 37, 13, _R, _S, 0.0832), (6, 0.0205, 37, 16, _R, _S, 0.1536),
             (2, 0.0160, 37, 14, _R, _S, 0.0947)],
    "SD3h": [(1, 0.2294, 61, 3, _P, "", 0.3094), (4, 0.1935, 61, 5, _P, "", 0.2305),
             (7, 0.1779, 62, 4, _P, "", 0.3050), (6, 0.1675, 62, 4, _P, "", 0.1875),
             (2, 0.0961, 62, 14, _R, _S, 0.2164), (3, 0.0103, 62, 26, _R, _S, 0.2272)],
}


def _saved(rec: str) -> list:
    return [K.Opportunity(cid=cid, direction=1, time_lost=lost, entry_dist=0.0,
                          reason=K.Reason(K.REASON_CONSISTENCY, 0.1, 0.0, 0.0, 0.0, 0.1),
                          evidence=K.Evidence(n_laps=n, reach_laps=k, reach=reach, iqr=iqr,
                                              abstain=abstain))
            for cid, lost, n, k, reach, abstain, iqr in _SAVED_ROWS[rec]]


def _corner(cid, lost, n, k, reach=None, abstain=K.ABSTAIN_NONE):
    reach = reach or (K.REACH_NEVER if k == 0 else
                      K.REACH_REPEAT if k >= K.reach_line(n) else K.REACH_RARE)
    return K.Opportunity(cid=cid, direction=1, time_lost=lost, entry_dist=0.0,
                         reason=K.Reason(K.REASON_CONSISTENCY, 0.1, 0.0, 0.0, 0.0, 0.1),
                         evidence=K.Evidence(n_laps=n, reach_laps=k, reach=reach, iqr=0.01,
                                             abstain=abstain))


def test_reach_line_is_corner_evidences_own_rule():
    """COACHING-4 amendment (3): the line rule is shared, not copied. `corner_evidence` now reads
    `reach_line`, and its REPEAT/RARE/NEVER classification is unchanged from the inline rule it
    replaced (`k >= MIN_REACH_LAPS and k >= REACH_REPEAT_FRAC * n`) for every n = 1..200 and every
    reach count 0..n."""
    for n in range(1, 201):
        for k in range(n + 1):
            times = [1.0] * k + [2.0] * (n - k)
            ev = K.corner_evidence(times, 1.0, 0.5)
            assert ev.reach_laps == k, (n, k, ev)
            old = (K.REACH_NEVER if k == 0 else K.REACH_REPEAT
                   if k >= K.MIN_REACH_LAPS and k >= K.REACH_REPEAT_FRAC * n else K.REACH_RARE)
            assert ev.reach == old, (n, k, ev.reach, old)
            assert (k >= K.reach_line(n)) == (old == K.REACH_REPEAT), (n, k)
    assert (K.reach_line(19), K.reach_line(30), K.reach_line(35), K.reach_line(62)) == (2, 3, 4, 7)
    print("ok reach_line == corner_evidence's rule for n = 1..200")


def test_the_theme_names_the_one_corner_on_the_reach_line():
    """COACHING-4 (ADV-5, owner's ruling RUL-8): when one ranked corner within one lap of the
    reach line decides the side, the sentence prints the SPLIT form — both halves — and names it.

    On SD19 the app said "Most of the time on offer is execution, not pace — 78 % …" while its C1
    (4 of 36, line 4) and C7 (4 of 36) each turn it into a SPLIT one lap the other way, and 1,000
    resamples reproduced the 78 % in only 56 % of them. On the four saved recordings the rule fires
    on SD19 alone (pass criterion 1); MK, SD30 and the Sandown 3 h keep their sentences."""
    fired = {}
    for rec in _SAVED_ROWS:
        rows = _saved(rec)
        theme = K.headline_theme(rows)
        tip = K.theme_tipping_row(theme, rows)
        fired[rec] = None if tip is None else tip.cid
        # Theme itself never moves: only the words hedge.
        assert theme.kind in (K.THEME_EXECUTION, K.THEME_PACE), (rec, theme)
    assert fired == {"SD19": 1, "MK": None, "SD30": None, "SD3h": None}, fired

    sd19 = _saved("SD19")
    theme = K.headline_theme(sd19)
    # Five ranked corners under a headline summing three (C1, C5, C7): the theme counts those three
    # (`headline_theme`), 0.71 where every ranked row gave 0.78 — and C1 still decides the side.
    assert (theme.kind, round(theme.share, 2), theme.lead_cid) == (K.THEME_EXECUTION, 0.71, 1), theme
    assert round(K.session_theme(sd19).share, 2) == 0.78
    said = K.theme_sentence(theme, sd19)
    # The halves print as the shortlist's cells add up (W9): +0.15 +0.08 of +0.32 s, 72 / 28. With
    # base the sentence names the headline's (it read "of the time your 5 ranked corners lose,
    # 79% is in … 21% …"), in the headline's words, since C2 and C3 are ranked and listed below it.
    assert said == ("No single theme: 72% of the time in your top 3 corners is in corners you have "
                    "already driven at this pace, 28% in corners you have rarely reached — C1 sits "
                    "on the line between the two."), said
    # Without the rows the sentence is what it always was (every other caller is unchanged).
    assert K.theme_sentence(theme).startswith("Most of the time on offer is execution"), theme
    # C7 tips it too (59.9 % < THEME_SHARE): the LARGEST-loss tipping corner is the one named. C5,
    # one lap under its line (3 of 35, line 4), would only add to execution and is not named.
    c7_only = [r if r.cid != 1 else _corner(1, r.time_lost, 36, 9) for r in sd19]
    assert K.theme_tipping_row(K.headline_theme(c7_only), c7_only).cid == 7

    for rec, start in (("MK", "All of the time on offer is in corners you have already driven"),
                       ("SD30", "All of the time on offer is in corners you have already driven"),
                       # SD3h ranks 4 and sums 3: the sentence names the headline's base.
                       ("SD3h", "All of the time in your top 3 corners is in corners you have "
                                "rarely been quick")):
        rows = _saved(rec)
        assert K.theme_sentence(K.headline_theme(rows), rows).startswith(start), rec
    print(f"ok COACHING-4: fires on {[r for r, c in fired.items() if c]} — {said!r}")


def test_a_corner_on_the_two_lap_line_changes_sides_rather_than_dropping_out():
    """COACHING-4 amendment (1) said: at line == MIN_REACH_LAPS (any corner of a ≤ 20-lap session)
    a REPEAT corner one lap short abstains ABSTAIN_ONE_OFF, as `corner_evidence` classified 1 of n,
    so its time leaves the ranked total, and the sentence read "one lap fewer at its target and it
    would not count". Since cool/coaching-reach-within-the-step a corner the best lap alone reached
    still ranks when its typical pass loses the step against the next-quickest pass too, and the
    lap moved off the target lands just over it: the corner stays ranked, as pace work, like any
    other corner one lap the other side of its line."""
    moved = K._one_lap_over(_corner(1, 0.2, 19, 2).evidence)
    assert (moved.reach_laps, moved.reach, moved.ranked) == (1, K.REACH_RARE, True), moved
    # ...which is what `corner_evidence` says of that lap just over the target.
    near = K.corner_evidence([1.0, 1.001] + [1.2] * 17, 1.0, 0.2)
    assert (near.reach_laps, near.reach, near.ranked) == (1, K.REACH_RARE, True), near
    # 0.2 on the line, 0.5 routine, 0.3 never reached: 70 % execution. Moving the 0.2 to pace reads
    # 0.5 of 1.0, a SPLIT: hedged, and in the one form a tipping corner now takes.
    rows = [_corner(1, 0.2, 19, 2), _corner(2, 0.5, 19, 6), _corner(3, 0.3, 19, 0)]
    theme = K.headline_theme(rows)
    assert theme.kind == K.THEME_EXECUTION and K.theme_tipping_row(theme, rows).cid == 1, theme
    import dataclasses
    flipped = [dataclasses.replace(rows[0], evidence=K._one_lap_over(rows[0].evidence)), *rows[1:]]
    assert K.headline_theme(flipped).kind == K.THEME_SPLIT, K.headline_theme(flipped)
    said = K.theme_sentence(theme, rows)
    assert said.endswith("— C1 sits on the line between the two."), said
    assert "would not count" not in said, said
    # The lead (the assert this test carried before the step): with C1 the bigger corner, dropping
    # it made a SPLIT led by C2; moving it to the pace side makes a PACE theme it still leads.
    rows = [_corner(1, 0.4, 19, 2), _corner(2, 0.3, 19, 6), _corner(3, 0.3, 19, 0)]
    flipped = [dataclasses.replace(rows[0], evidence=K._one_lap_over(rows[0].evidence)), *rows[1:]]
    assert (K.headline_theme(flipped).kind, K.headline_theme(flipped).lead_cid) == (K.THEME_PACE, 1)
    assert K.theme_tipping_row(K.headline_theme(rows), rows).cid == 1
    # The other direction: a PACE theme decided by a pace corner one lap UNDER its line (3 of 36,
    # line 4). C1 gaining that lap moves 0.10 s to execution: pace 0.55 of 1.00, a SPLIT. C2 (2 of
    # 36) is two laps short and is not a candidate.
    rows = [_corner(1, 0.10, 36, 3), _corner(2, 0.55, 36, 2), _corner(3, 0.35, 36, 9)]
    theme = K.headline_theme(rows)
    assert (theme.kind, round(theme.share, 2)) == (K.THEME_PACE, 0.65), theme
    assert K._one_lap_over(rows[0].evidence).reach == K.REACH_REPEAT
    assert K._one_lap_over(rows[1].evidence) is None
    assert K.theme_tipping_row(theme, rows).cid == 1
    pace_said = K.theme_sentence(theme, rows)
    assert pace_said == ("No single theme: 35% of the time on offer is in corners you have already "
                         "driven at this pace, 65% in corners you have rarely reached — C1 sits on "
                         "the line between the two."), pace_said
    # Amendment (2): only an EXECUTION or a PACE theme is hedged — a SPLIT already states both.
    split = [_corner(1, 0.5, 36, 4), _corner(2, 0.5, 36, 0)]
    assert K.headline_theme(split).kind == K.THEME_SPLIT
    assert K.theme_tipping_row(K.headline_theme(split), split) is None
    print(f"ok COACHING-4 two-lap line: {said!r}")


def test_the_theme_block_prints_the_corner_and_fits_its_budget():
    """COACHING-4 on the page: ThemeBlock passes the rows, so SD19's block leads with the split form
    naming C1 — and the three sentence forms it can now print fit THEME_MAX_FRACTION of a 640 × 600
    page with both actions (pass criterion 3; `fit_into` sheds actions, then itself, below that)."""
    _qapp()
    from studio.coaching_panel import THEME_MAX_FRACTION, OpportunitiesPanel

    def panel(rows):
        opp = K.Opportunities(enough=True, n_laps=36, median_lap_id=4, rows=rows,
                              theme=K.headline_theme(rows))

        class _S:
            def coaching_opportunities(self):
                return opp

            def coaching_brake_direction(self):
                return {}
        return OpportunitiesPanel(_S())

    heights = {}
    # The two-lap line's corner, which until cool/coaching-reach-within-the-step printed the longest
    # form ("… one lap fewer at its target and it would not count."), now prints "between the two".
    cases = {rec: _saved(rec) for rec in ("SD19", "MK", "SD3h")}
    cases["two-lap line"] = [_corner(1, 0.4, 19, 2), _corner(2, 0.3, 19, 6),
                             _corner(3, 0.3, 19, 0)]
    for rec, rows in cases.items():
        block = panel(rows).theme_block
        heights[rec] = block._needed_px(640, len(block._lines))
        assert heights[rec] <= THEME_MAX_FRACTION * 600, (rec, heights[rec], block.full_text())
        if rec == "SD19":
            assert block.headline.text().endswith("— C1 sits on the line between the two."), (
                block.headline.text())
        if rec == "two-lap line":
            assert block.headline.text().endswith("— C1 sits on the line between the two."), (
                block.headline.text())
    print(f"ok COACHING-4 theme block: {heights} px at 640 px wide (budget "
          f"{THEME_MAX_FRACTION * 600:.0f} px)")


# ------------------------------------------------------------------ the debrief hero
# cool/debrief-hero: the first open led with grey prose over ~60 % of empty page, and the app's best
# visual — the track with its speed-coloured line — was not on its first screen. The debrief now
# carries a hero in the canvas the shortlist leaves: the best lap's time, large, with the lap
# table's own string and demotions, and the best lap's line with the focus corners ringed (a ring
# answers like its row's Jump). Pinned on the real window over the demo circuit (the demo landing,
# and an ordinary first open), plus the trust marks on a double.
@contextlib.contextmanager
def _hero_window(path: str, size, *, demo_env: str | None):
    """A real StudioWindow on `path` at `size`, landed, closed on exit. `demo_env` makes `path` the
    demo (PACER_DEMO_MP4), held for the window's whole life: the app asks again on every focus
    gesture whether the loaded recording is the demo."""
    import test_debrief_landing as D

    from studio.app import StudioWindow
    old = os.environ.get("PACER_DEMO_MP4")
    if demo_env:
        os.environ["PACER_DEMO_MP4"] = demo_env
    else:
        os.environ.pop("PACER_DEMO_MP4", None)
    win = None
    try:
        win = StudioWindow([])
        win.resize(*size)
        win.show()
        D._open(win, path)
        yield win
    finally:
        if win is not None:
            win.close()
            win.deleteLater()
            _APP.processEvents()
        if old is None:
            os.environ.pop("PACER_DEMO_MP4", None)
        else:
            os.environ["PACER_DEMO_MP4"] = old


def _wait_hero_rendered(hero, timeout_s: float = 20.0) -> None:
    """Until the landing has SETTLED: the hero's quiet clock has run out and its picture is rendered
    at the size it has. A condition, not `_open`'s fixed 0.4 s spin — on a loaded box the landing's
    layout passes outlast that spin, and the hero must neither be read mid-settle (a render forced
    by `target_points` at a size about to change) nor counted before its one render."""
    import time
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        _APP.processEvents()
        if (hero.data() is not None and not hero._settle.isActive() and hero._key is not None
                and hero._key[:2] == (hero.width(), hero.height())):
            return
        time.sleep(0.01)
    raise AssertionError(f"the hero never settled: {hero.size()}, key {hero._key}")


def _check_hero_landing(win):
    """The hero on a landed debrief: shown, the lap table's time, the focus list ringed, one
    primary Jump, and nothing of the page below its fold or shed for it."""
    from PySide6.QtWidgets import QPushButton

    from studio.coaching_panel import _PANEL_COL_GO, HERO_MIN_PX
    view, panel = win.view, win.view.opportunities
    hero = panel.hero
    _wait_hero_rendered(hero)
    assert view.is_debrief() and not panel.debrief_block.isHidden(), "no debrief landing"
    assert hero.shows_picture(), (hero.isVisible(), hero.height(), hero.data() is not None)
    # The time is the lap table's Time cell for the best lap, character for character, with its
    # demotion: a verified, clean clock here, so no mark and no italic on either.
    best = win.session.best_lap_id()
    lt = view.table
    cell = lt.table.item(lt._row_for_lap(best), 1)
    assert hero.time_text() == cell.text(), (hero.time_text(), cell.text())
    assert hero.data().trust == "" and not cell.font().italic(), hero.data().trust
    # The ringed corners ARE the focus list, in its order, and each has a click target.
    cids = panel.focus_block.cids()
    assert cids and hero.focus_cids() == cids, (hero.focus_cids(), cids)
    assert [c for c, _p in hero.target_points()] == cids, hero.target_points()
    # One primary Jump on the page: the hero's finding card's while it shows (the table then has
    # none), else the top row's (`_sync_primary`).
    t = panel.table
    variants = [t.cellWidget(r, _PANEL_COL_GO).jump.property("variant") for r in range(t.rowCount())]
    card_on = panel.finding.isVisibleTo(panel)
    if card_on:
        assert "primary" not in variants, variants
        assert panel.finding.jump.property("variant") == "primary"
    else:
        assert variants[0] == "primary" and variants.count("primary") == 1, variants
    assert sum(b.isVisibleTo(panel) and b.property("variant") == "primary"
               for b in panel.findChildren(QPushButton)) == 1, "not one primary on the page"
    # Nothing below the fold, nothing shed: every shortlist row whole inside the table's viewport,
    # the hero inside the page, and the lead, the focus list and the theme each whole.
    for r in range(t.rowCount()):
        assert t.rowViewportPosition(r) + t.rowHeight(r) <= t.viewport().height(), (
            "a shortlist row is cut", r, t.viewport().height())
    assert not t.verticalScrollBar().isVisible(), "the shortlist scrolls"
    assert hero.geometry().bottom() < panel.height() and hero.height() >= HERO_MIN_PX
    # THE PICTURE COMES FIRST (cool/debrief-picture-first): the hero is the page's top, then the
    # headline it illustrates, then the lead, the focus list, the theme and the shortlist. Under
    # the shortlist it began 487 px down a 1440x900 window.
    assert hero.geometry().top() == 0, ("the picture is not the page's first thing",
                                        hero.geometry())
    tops = [w.geometry().top() for w in (hero, panel._header, panel.debrief_block,
                                         panel.focus_block, panel.theme_block, panel.body)]
    assert tops == sorted(tops) and hero.geometry().bottom() < panel._header.geometry().top(), (
        "the debrief's order", tops)
    assert not panel.debrief_block.note.isHidden(), "the lead shed its note for the hero"
    tb = panel.theme_block
    assert sum(not a.isHidden() for a in tb.actions) == len(tb._lines), "the theme shed a line"
    assert not panel.focus_block.isHidden(), "the focus list shed for the hero"
    # The table is capped at its shortlist on the debrief (the stretch factors alone would leave it
    # its own size hint), and the hero takes the rest.
    assert panel.body.height() <= panel._shortlist_px(), (panel.body.height(),
                                                           panel._shortlist_px())
    assert panel.body.maximumHeight() == panel._shortlist_px(), (
        panel.body.maximumHeight(), panel._shortlist_px())
    # The caption is the circuit and the headline's own sample: "… · N clean laps", where N is the
    # n in the header's "median of N clean laps".
    n = panel._n_clean
    assert f"(median of {n} clean laps)" in panel.summary_label.text(), panel.summary_label.text()
    assert hero.data().caption == f"{win.session.track_name} · {n} clean laps", (
        hero.data().caption, n)
    # Every ring a click can act on has a row; on these recordings every focus corner has one.
    assert hero._jumpable == {o.cid for o in panel._all_rows}, (hero._jumpable, panel._all_rows)
    return hero


def test_debrief_hero_on_the_demo_landing_and_a_first_open():
    """The demo landing at the small 1280x800 window, then an ordinary first open at 1728x1117."""
    import tempfile

    import test_debrief_landing as D
    from PySide6.QtCore import Qt
    from PySide6.QtTest import QTest
    with tempfile.TemporaryDirectory(prefix="hero_rec_") as folder, D._fresh_app_support():
        a, b = D._two_recordings(folder)
        with _hero_window(a, (1280, 800), demo_env=a) as win:
            hero = _check_hero_landing(win)
            panel = win.view.opportunities
            # PAINTED ONCE: settled, the picture has been rendered once, and a repaint is a blit.
            renders = hero.renders
            assert renders == 1, renders
            hero.repaint()
            assert hero.renders == renders, "a repaint re-rendered the picture"
            # The speed key follows the window's unit, then comes back.
            assert hero.data().speed_hi.endswith("km/h"), hero.data().speed_hi
            panel.set_speed_unit("mph")
            assert hero.data().speed_hi.endswith("mph"), hero.data().speed_hi
            panel.set_speed_unit("kmh")
            D._settle(0.2)
            renders = hero.renders
            # A Remove re-rings the picture: one render more, the corner gone.
            gone = panel.focus_block.cids()[-1]
            (drop,) = D._visible(panel.focus_block.drop_buttons, f"Remove C{gone}")
            drop.click()
            D._settle(0.2)
            assert gone not in hero.focus_cids(), hero.focus_cids()
            assert hero.focus_cids() == panel.focus_block.cids(), hero.focus_cids()
            assert [c for c, _p in hero.target_points()] == hero.focus_cids()
            assert hero.renders == renders + 1, hero.renders
            # A ring does what its row's Jump does (which, like the row's, leaves the debrief).
            jumps = []
            panel.jump_requested.connect(lambda c, d: jumps.append((c, d)))
            cid, at = hero.target_points()[0]
            entry = next(o.entry_dist for o in panel._all_rows if o.cid == cid)
            QTest.mouseClick(hero, Qt.LeftButton, Qt.NoModifier, at.toPoint())
            assert jumps == [(cid, float(entry))], (jumps, cid, entry)
            D._settle(0.2)
            # Off the debrief the hero is gone, and the ordinary maximized page has none.
            if win.view.is_debrief():
                QTest.keyClick(win, Qt.Key_Escape)
                D._settle(0.2)
            assert not win.view.is_debrief() and hero.isHidden() and hero.data() is None
            win.view.show_coaching_maximized()
            D._settle(0.2)
            assert hero.isHidden(), "the ordinary maximized page grew a hero"
            assert panel.body.maximumHeight() > panel.height(), "the table is still capped"
        with _hero_window(b, (1728, 1117), demo_env=None) as win:
            hero = _check_hero_landing(win)
            assert win.session.track_name in hero.data().caption, hero.data().caption
    print("ok debrief hero: demo landing 1280x800 + first open 1728x1117 — time = lap table, "
          "rings = focus list (and follow a Remove), one primary Jump, nothing below the fold")


def test_debrief_too_short_for_the_picture_reads_as_before():
    """At the window's minimum size (1059x546 on the demo) the blocks and the shortlist leave the
    picture ~21 px, under HERO_MIN_PX: the hero hides and the spare height goes to the foot of the
    page, so the headline is still the page's top — not a blank band above it."""
    import tempfile

    import test_debrief_landing as D
    with tempfile.TemporaryDirectory(prefix="hero_min_") as folder, D._fresh_app_support():
        a, _b = D._two_recordings(folder)
        with _hero_window(a, (400, 300), demo_env=a) as win:
            D._settle(0.5)
            panel = win.view.opportunities
            assert win.view.is_debrief() and win.height() < 600, (win.size(),)
            assert panel.hero.data() is not None and panel.hero.isHidden(), (
                panel.hero.isVisible(), panel.hero.height())
            assert panel._header.geometry().top() == 0, panel._header.geometry()
            assert panel.body.maximumHeight() == panel._shortlist_px(), "the table is not capped"
            assert panel.hero.renders == 0, panel.hero.renders
            # THE SWEEP (review of #616): the window's height from its minimum to 800 px in 5 px
            # steps. At every height the card is either hidden or tall enough to draw, and nothing
            # blank sits above the headline: hidden, the headline is the page's top; shown, the
            # headline starts where the card ends. A hero budget that forgot the theme block's
            # height drew 82-147 px blank bands above the headline at 591-656 px.
            from studio.coaching_panel import HERO_MIN_PX
            hero, header = panel.hero, panel._header
            seen = set()
            for h in range(win.minimumSizeHint().height(), 801, 5):
                win.resize(1280, h)
                D._settle(0.03)
                for _ in range(3):
                    _APP.processEvents()
                shown = not hero.isHidden()
                seen.add(shown)
                assert not shown or hero.height() >= HERO_MIN_PX, (h, hero.height())
                top = hero.geometry().bottom() + 1 if shown else 0
                assert header.geometry().top() == top, ("a blank band over the headline", h,
                                                        shown, hero.geometry(), header.geometry())
                # ...and the spare height of a short window is the page's foot, not padding
                # inside the lead or the focus list (each block stands at its own text's height).
                for blk in (panel.debrief_block, panel.focus_block, panel.theme_block):
                    if not blk.isHidden():
                        assert blk.height() <= blk.sizeHint().height(), (
                            "a block stretched by the spare height", h, type(blk).__name__,
                            blk.height(), blk.sizeHint().height())
            assert seen == {True, False}, ("the sweep never crossed the card's threshold", seen)
    print("ok debrief at the minimum window and swept to 800 px: no blank band over the headline")


def test_debrief_hero_carries_the_lap_tables_trust_marks():
    """The largest number in the app never reads as more certain than the cell it repeats."""
    from studio import lap_table
    from studio._signal import fmt_time
    from studio.coaching_panel import HERO_PROVISIONAL, debrief_hero_data

    clean = debrief_hero_data(_hero_session(True), 36)
    prov = debrief_hero_data(_hero_session(False), 36)
    media = debrief_hero_data(_hero_session(True, degraded=True, media_clock=True), 36)
    gps_low = debrief_hero_data(_hero_session(True, degraded=True), 36)
    no_gps = debrief_hero_data(_hero_session(True, degraded=True, no_gps=True), 36)
    for d in (clean, media, gps_low, no_gps):
        assert d.time_text == fmt_time(46.8085), d.time_text
    # The lap table names no best lap on a provisional line (`best_lap = ... if verified else
    # None`), so the hero shows no BEST LAP figure there: only the demotion, in words.
    assert prov.time_text == "" and prov.trust == HERO_PROVISIONAL, prov
    assert prov.trust_tip == lap_table.PROVISIONAL_TOOLTIP, prov.trust_tip
    # The lap panel chip's word, never "estimated" for a true clock: ESTIMATED only on the
    # media-clock fallback (data_quality.timing_word).
    assert (clean.trust, media.trust, gps_low.trust, no_gps.trust) == (
        "", "ESTIMATED", "GPS LOW", "NO GPS"), (media.trust, gps_low.trust, no_gps.trust)
    assert media.trust_tip == "est. detail", media.trust_tip
    assert clean.caption == "Stadium · 36 clean laps", clean.caption
    assert debrief_hero_data(_hero_session(True), 1).caption == "Stadium · 1 clean lap"
    assert clean.corners == {1: (100.0, 0.0), 4: (-100.0, 0.0)}, clean.corners
    # A double without the accessors (every older panel test) has no hero, and no crash.
    assert debrief_hero_data(SimpleNamespace(), 36) is None
    print(f"ok hero trust: {clean.time_text!r} plain / provisional no figure / "
          f"{media.trust!r} / {gps_low.trust!r} / {no_gps.trust!r}")


def _hero_session(verified, *, degraded=False, media_clock=False, no_gps=False):
    """A Session double with what `debrief_hero_data` reads: an oval best lap, C1 and C4."""
    n = 50
    ang = np.linspace(0, 2 * np.pi, n)
    ch = {"x_m": 100 * np.cos(ang), "y_m": 60 * np.sin(ang), "t_telemetry_s": np.linspace(0, 47, n),
          "speed_kmh": 50 + 20 * np.sin(3 * ang), "dist_m": np.linspace(0, 520, n)}
    return SimpleNamespace(
        best_lap_id=lambda: 3, lap_time=lambda _i: 46.8085, lap_channels=lambda _i: ch,
        corners=SimpleNamespace(corner_map_markers=lambda: [("C1", 100.0, 0.0, 1),
                                                             ("C4", -100.0, 0.0, -1)]),
        timing_verified=verified, track_name="Stadium",
        timing_quality=SimpleNamespace(degraded=degraded, media_clock=media_clock, no_gps=no_gps,
                                       detail=lambda: "est. detail"))


def test_debrief_hero_renders_once_at_the_size_a_queued_layout_pass_gives_it():
    """cool/hero-render-once: on the demo landing the hero's final height arrives on a QUEUED
    layout pass (the panel's `_relayout`, run inside the maximize's resize, re-fits the lead blocks
    and shows the theme block; the page takes the new heights a turn later). The hero's 60 ms quiet
    clock is wall time, and on a loaded Mac it ran out — and the hero painted — with that pass still
    queued: the first open rendered the picture at 275 px and again at 291 px (`renders == 1` in
    the demo-landing test failed 3 of 75 times beside 4 CPU burners). Here a block's height
    changes in the same turn as the hero's resize, the clock runs out first and a paint arrives
    before the queued pass: the hero renders once, at the size the pass gives it."""
    from PySide6.QtWidgets import QVBoxLayout, QWidget

    from studio.coaching_panel import HERO_MAX_PX, DebriefHero, debrief_hero_data
    _qapp()
    page = QWidget()
    # Both of the hero's heights below sit under HERO_MAX_PX, where the layout (not the cap)
    # decides them (cool/debrief-on-a-big-window; this page was 600 -> 700 px before the cap).
    page.resize(900, 400)
    lay = QVBoxLayout(page)
    block = QWidget()                # stands in for the lead/focus/theme blocks above the hero
    block.setFixedHeight(20)
    hero = DebriefHero()
    hero.set_data(debrief_hero_data(_hero_session(True), 36))
    hero.set_focus([1, 4])
    lay.addWidget(block)
    lay.addWidget(hero, 1)
    hero.setVisible(True)
    page.show()

    _wait_hero_rendered(hero)
    before = hero.renders
    page.resize(900, 500)            # the maximize: the hero takes a new size at once...
    h0 = hero.height()
    assert h0 < HERO_MAX_PX, h0
    block.setFixedHeight(60)         # ...and a block re-fitted in the same turn QUEUES a layout
    #                                  pass: the hero's size is not final yet
    hero._settle.stop()              # the quiet clock runs out first, as it did under load
    hero._settle.timeout.emit()
    hero.repaint()                   # and a paint arrives before the queued pass has run
    _wait_hero_rendered(hero)
    hero.repaint()
    assert hero.height() == h0 - 40, (hero.height(), h0)
    assert hero.renders == before + 1, (
        f"{hero.renders - before} renders for one size change: the picture was rendered at "
        f"{h0} px, the height a queued layout pass was about to take away")
    page.close()
    print(f"ok hero: one render at the size a queued layout pass decides ({h0} -> "
          f"{hero.height()} px)")


def test_debrief_hero_rings_every_focus_corner_but_only_a_row_is_a_target():
    """QA review of #544: a focus corner carried from an earlier session can have no coaching row
    today. It is ringed (the picture shows the whole list) but takes no hand cursor and no click,
    where it used to look clickable and do nothing."""
    from PySide6.QtCore import Qt
    from PySide6.QtTest import QTest

    from studio.coaching_panel import DebriefHero, debrief_hero_data
    _qapp()
    hero = DebriefHero()
    hero.set_data(debrief_hero_data(_hero_session(True), 36))
    hero.set_focus([1, 4])
    hero.set_jumpable([1])          # C1 has a row today; C4 is a carried-over focus corner
    hero.resize(900, 300)
    hero.show()
    _settle()
    rings = dict(hero.ring_points())
    assert sorted(rings) == [1, 4], rings
    assert [c for c, _p in hero.target_points()] == [1], hero.target_points()
    clicks = []
    hero.corner_clicked.connect(clicks.append)
    for cid in (4, 1):
        QTest.mouseMove(hero, rings[cid].toPoint())
        _settle(2)
        want = Qt.PointingHandCursor if cid == 1 else Qt.ArrowCursor
        assert hero.cursor().shape() == want, (cid, hero.cursor().shape())
        QTest.mouseClick(hero, Qt.LeftButton, Qt.NoModifier, rings[cid].toPoint())
    assert clicks == [1], clicks
    hero.close()
    print("ok hero targets: C1 and C4 ringed; only C1 (a row) takes the hand and the click")


def test_debrief_hero_label_takes_the_least_overlap_when_nothing_is_clear():
    """When none of the eight positions is clear, the plate goes where it overlaps least — first
    of the equals, outward from the trace — not wherever the last try happened to land."""
    from PySide6.QtCore import QPointF, QRectF

    from studio.coaching_panel import _label_rect
    c = QPointF(200, 200)
    box = QRectF(0, 0, 400, 400)
    clear = _label_rect(c, 0.0, 30, 20, [], box)
    assert clear.center().x() > c.x(), clear       # outward (ang 0 = to the right), when clear
    # Everything around the ring is taken, equally: the outward position wins the tie. The old
    # loop fell out with its eighth try, the opposite side (ang + 180°).
    covered = _label_rect(c, 0.0, 30, 20, [QRectF(100, 100, 200, 200)], box)
    assert covered.center().x() > c.x(), covered
    # Only the left is partly free: the least-overlapping position is to the left.
    partial = _label_rect(c, 0.0, 30, 20, [QRectF(170, 100, 200, 200)], box)
    assert partial.center().x() < c.x(), partial
    print("ok hero labels: clear outward; least overlap otherwise")


def test_debrief_hero_draws_the_start_finish_mark_at_the_laps_crossing():
    """cool/share-card: the hero gains the live map's chequered start/finish mark and its arrow at
    the best lap's crossing (`HeroData.finish`), which also covers where the lap's two ends meet.
    Without a crossing it draws none — and the rest of the picture is unchanged by the mark."""
    from PySide6.QtGui import QColor, QImage

    from studio import theme
    from studio.coaching_panel import DebriefHero, HeroData

    a = np.linspace(0.0, 2 * np.pi, 240)

    def render(finish):
        d = HeroData(time_text="1:00.000", trust="", trust_tip="", caption="", xs=60 * np.cos(a),
                     ys=40 * np.sin(a), seg=np.arange(239) % theme.MAP_RAINBOW_N, speed_lo="40",
                     speed_hi="70 km/h", corners={}, finish=finish)
        hero = DebriefHero()
        hero.resize(900, 330)
        hero.set_data(d)
        img = hero._render(1.0).toImage().convertToFormat(QImage.Format_RGBA8888)
        return np.frombuffer(img.constBits(), np.uint8).reshape(img.height(), img.width(), 4).copy()

    with_mark, without = render((60.0, 0.0, 0.0, 1.0)), render(None)
    diff = np.any(with_mark != without, axis=2)
    ys, xs = np.nonzero(diff)
    assert len(xs), "the hero drew no start/finish mark"
    # Confined to the mark (its reach is ~19 px at the live size), on the right end of the loop.
    assert xs.max() - xs.min() < 40 and ys.max() - ys.min() < 40, (xs.min(), xs.max(), ys.min(),
                                                                    ys.max())
    lt = QColor(theme.C.text)
    light = np.all(np.abs(with_mark[..., :3].astype(int)
                          - [lt.red(), lt.green(), lt.blue()]) <= 30, axis=-1) & diff
    assert light.any(), "the mark has no light chequer / arrow ink"
    print("ok hero: start/finish mark at the crossing, nothing else moved")


def test_debrief_hero_arrow_points_the_way_the_lap_runs_both_ways_round():
    """The hero's arrow is the live map's, along the lap's direction at the crossing: ink ahead of
    the mark's centre along the travel, none the same distance behind it — for a lap run
    anticlockwise and the same loop run clockwise."""
    from PySide6.QtGui import QColor, QImage

    from studio import map_render, theme, trace_paint
    from studio.coaching_panel import DebriefHero, HeroData

    a = np.linspace(0.0, 2 * np.pi, 240)
    _b, _s, arrow, _r = map_render.finish_mark_geometry(0.0, 1.0)
    tip = max(abs(y) for _x, y in arrow)
    inside = int(round(tip - map_render.FINISH_ARROW_LEN_PX / 2))      # mid-arrow, live size
    lt = QColor(theme.C.text)
    for reverse in (False, True):
        xs, ys = 60 * np.cos(a), 40 * np.sin(a)
        if reverse:
            xs, ys = xs[::-1].copy(), ys[::-1].copy()
        uy = -1.0 if reverse else 1.0          # anticlockwise runs +y at (60, 0); reversed, −y
        d = HeroData(time_text="1:00.000", trust="", trust_tip="", caption="", xs=xs, ys=ys,
                     seg=np.arange(239) % theme.MAP_RAINBOW_N, speed_lo="40", speed_hi="70 km/h",
                     corners={}, finish=(60.0, 0.0, 0.0, uy))
        centres = []
        real = trace_paint.paint_finish_mark
        def spy(p, c, *rest, centres=centres, real=real):
            centres.append(c)
            return real(p, c, *rest)

        trace_paint.paint_finish_mark = spy
        try:
            hero = DebriefHero()
            hero.resize(900, 330)
            hero.set_data(d)
            img = hero._render(1.0).toImage().convertToFormat(QImage.Format_RGBA8888)
        finally:
            trace_paint.paint_finish_mark = real
        px = np.frombuffer(img.constBits(), np.uint8).reshape(img.height(), img.width(), 4)
        light = np.all(np.abs(px[..., :3].astype(int) - [lt.red(), lt.green(), lt.blue()]) <= 30,
                       axis=-1) & (px[..., 3] > 200)
        (c,) = centres
        cx, cy = int(round(c.x())), int(round(c.y()))
        ahead = -1 if not reverse else 1                 # data +y is screen up
        assert light[cy + ahead * inside - 1:cy + ahead * inside + 2, cx - 1:cx + 2].any(), (
            f"no arrow ink {inside} px along the travel (reverse={reverse})")
        assert not light[cy - ahead * inside - 1:cy - ahead * inside + 2, cx - 1:cx + 2].any(), (
            f"the hero's arrow points against the travel (reverse={reverse})")
    print("ok hero: the arrow points the way the lap runs, both ways round")


# --------------------------------------------- the level step: a reason rule, never a ranking rule
# cool/coaching-level-step. Coaching printed "consistency: middle half of laps spans 0.04 s" at
# corners Stats ▸ CORNERS calls level (middle half under 0.07 s). Only the printed reason moves; the
# ranked corners, their order and their losses are main's, pinned here from main (19e3841) for the
# demo and two habit-free synthetic recordings of the demo circuit.
_MAIN_RANKED = {"demo": [1, 2, 7, 4], "seed 20260924, 14 laps": [7, 2, 4], "seed 7, 12 laps": [5, 6]}
_LEVEL_SESSIONS: dict = {}


def _telemetry_picture(path, truth, first_payload, n_payloads, ffmpeg):
    """`synth_gopro.generate(video=)` for the sessions below, which are read for their telemetry
    only: the default placeholder's frame count, rate and track timescale, at 16x16, not 320x180.
    The picture was 60 % of these 42 recordings' time (48.7 -> 18.4 s, 2026-11-20), and x264's
    threads made it more of a 3-core CI runner's. Every session these caches hold reads the same
    either way: coaching rows, lap times, best lap and timing flags compared on all 42 that day."""
    import subprocess

    from studio.dev import synth_gopro as sg
    subprocess.run([ffmpeg, "-nostdin", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i",
                    "color=c=0x1d2330:s=16x16:r=30000/1001",
                    "-frames:v", str(n_payloads * sg.FRAMES_PER_PAYLOAD), "-c:v", "libx264",
                    "-preset", "ultrafast", "-tune", "stillimage", "-pix_fmt", "yuv420p",
                    "-x264-params", "keyint=300:min-keyint=300:scenecut=0",
                    "-video_track_timescale", "30000", "-an", "-n", path],
                   check=True, capture_output=True)


def _generate(out_dir: str, seed: int, laps: int, habit=None):
    """One chapter of the synthetic GoPro under `_telemetry_picture`, with `habit` planted."""
    from studio.dev import synth_gopro as sg
    return sg.generate(out_dir, seed, laps, chapters=1, video=_telemetry_picture, habit=habit)


def _sweep_habits(laps: int):
    """`_synthetic.sweep_habits` (moved there: the report test drives it too)."""
    from _synthetic import sweep_habits
    return sweep_habits(laps)


_LEVEL_NAMES = ("demo", "seed 20260924, 14 laps", "seed 7, 12 laps")


def _level_sessions() -> dict:
    """The three sessions above, generated once per process (a TemporaryDirectory kept alive with
    them: the sessions read their files lazily) — exactly `_LEVEL_NAMES`, whatever else this
    process has cached and in whatever order its tests ran. It once tested "is the cache empty",
    and a session another test cached in the same dict first (cool/level-is-level's session D,
    under the file's own sorted-name runner) left the three unbuilt and D in their place."""
    if any(name not in _LEVEL_SESSIONS for name in _LEVEL_NAMES):
        import tempfile

        from studio.dev import make_demo as md
        from studio.session import Session
        tmp = tempfile.TemporaryDirectory(prefix="coach_level_")
        _LEVEL_SESSIONS["_tmp"] = tmp
        demo = os.path.join(tmp.name, "GX019000.MP4")
        md.make(demo, render=False)
        _LEVEL_SESSIONS["demo"] = Session.load([demo])
        for name, seed, laps in (("seed 20260924, 14 laps", 20260924, 14), ("seed 7, 12 laps", 7, 12)):
            rec = _generate(os.path.join(tmp.name, str(seed)), seed, laps)
            _LEVEL_SESSIONS[name] = Session.load(rec.paths)
    got = {k: _LEVEL_SESSIONS[k] for k in _LEVEL_NAMES if k in _LEVEL_SESSIONS}
    assert tuple(got) == _LEVEL_NAMES, f"level sessions not built: {sorted(set(_LEVEL_NAMES) - set(got))}"
    return got


def test_coaching_never_prints_consistency_where_corners_calls_the_spread_level():
    """No row, ranked or not, names consistency at a corner whose CORNERS middle half is under the
    level step, and both tabs read one middle half; a level row says so and names no cause. On main
    the demo's C2, C7 and C4 printed "consistency: middle half of laps spans 0.04 / 0.05 / 0.05 s"."""
    from studio import stats as stats_service
    seen_level = 0
    for name, s in _level_sessions().items():
        report = {r.cid: r for r in s.corner_report()}
        for row in s.coaching_opportunities().rows:
            mh = report[row.cid].middle_half_s
            level = mh is not None and not stats_service.corner_spread_clears_level(mh)
            sent = K.reason_sentence(row)
            if level:
                assert row.reason.kind != K.REASON_CONSISTENCY, (name, row.cid, mh, row.reason)
                assert "consistency" not in sent, (name, row.cid, sent)
            if row.reason.kind == K.REASON_LEVEL:
                seen_level += 1
                assert level and abs(row.evidence.iqr - mh) < 1e-12, (name, row.cid, mh, row.evidence)
                assert row.reason.contribution == 0.0, row.reason
                if row.evidence.ranked:
                    assert sent.startswith("no one habit explains it: your passes here are level "
                                           "with each other (middle half spans 0."), sent
                    assert ", under 0.07 s)" in sent, sent
    assert seen_level >= 3, seen_level
    print(f"ok level step: no consistency reason where CORNERS calls it level ({seen_level} level rows)")


def test_the_level_reason_moves_no_rank_and_the_step_holds_level_losses_back():
    """#587's level REASON moves a reason, never a rank; the timing step (cool/coaching-ranks-past-
    the-step) is what holds a row back. Before it the ranked corners were `_MAIN_RANKED`: the demo's
    C2, C7 and C4 lost +0.04 / +0.03 / +0.03 s, all under 0.07 s, and still ranked — the debrief
    pre-promoted C1, C2 and C7. Now only the rows past the step rank, and each held-back row keeps
    its measured level reason underneath (`ABSTAIN_LEVEL` decides the rank, not the reason)."""
    now = {"demo": [1], "seed 20260924, 14 laps": [], "seed 7, 12 laps": []}
    sessions = _level_sessions()
    assert set(sessions) == set(now), f"sessions {sorted(sessions)}, the test names {sorted(now)}"
    for name, s in sessions.items():
        opps = s.coaching_opportunities()
        ranked = [r.cid for r in opps.ranked_rows()]
        assert ranked == now[name], (name, ranked)
        # The rows the step ALONE holds back are the ones that ranked before it. Since
        # cool/level-is-level a row under the step reads level before the reach and spread tests
        # too, so those are the level rows that clear both.
        held = [r.cid for r in opps.rows if r.evidence.abstain == K.ABSTAIN_LEVEL
                and r.evidence.reach_laps >= K.MIN_REACH_LAPS
                and r.time_lost >= K.SPREAD_MARGIN * r.evidence.iqr]
        assert held and set(held) <= set(_MAIN_RANKED[name]), (name, held, _MAIN_RANKED[name])
        for r in opps.rows:
            assert (r.evidence.abstain == K.ABSTAIN_LEVEL) == (
                r.evidence.abstain != K.ABSTAIN_FEW_LAPS and K.loss_is_level(r.time_lost)), r
    demo = _level_sessions()["demo"].coaching_opportunities()
    kinds = [(r.cid, r.reason.kind) for r in demo.rows if r.cid in (1, 2, 7, 4)]
    assert kinds == [(1, K.REASON_APEX), (2, K.REASON_LEVEL), (7, K.REASON_LEVEL),
                     (4, K.REASON_LEVEL)], kinds
    # The theme counts C1 alone now (84 % of +0.43 s before; all of +0.36 s now).
    assert K.theme_actions(demo.theme, demo.rows) == [
        "Apex speed is the common thread — 100% of that time is in C1.",
        "Start with C1: +0.36 s, and you have matched it on 6 of 14 laps."]
    print(f"ok ranking: {now} (before the step: {_MAIN_RANKED})")


def test_the_demo_ranks_only_past_the_timing_step():
    """The owner's ruling, on the shipped demo and the real panel: C2 (+0.04 s), C7 and C4 (+0.03 s)
    are not ranked, not in the loss colour and say they are level with the best lap in words (the
    "Not ranked:" sentence reads the same in greyscale); C1 is ranked and leads; the headline is
    "0.36 s in your worst corner" and the debrief's focus default is C1 alone."""
    _qapp()
    from PySide6.QtGui import QColor

    from studio import theme
    from studio.coaching_panel import _PANEL_COL_REASON, OpportunitiesPanel
    from studio.theme import C
    s = _level_sessions()["demo"]
    opps = s.coaching_opportunities()
    assert K.headline(opps) == ("Whole session · 0.36 s in your worst corner vs your best lap "
                                "(median of 14 clean laps)"), K.headline(opps)
    assert [r.cid for r in K.shortlist(opps)] == [1]
    panel = OpportunitiesPanel(s)
    panel.resize(1400, 900)
    panel.show()
    for _ in range(6):
        _APP.processEvents()
    assert panel.shortlist_cids() == [1], panel.shortlist_cids()
    t = panel.table
    cells = {t.item(r, 0).text().split()[0]: (t.item(r, 1), t.item(r, _PANEL_COL_REASON))
             for r in range(t.rowCount())}
    lost, reason = cells["C1"]
    assert lost.foreground().color() == QColor(theme.delta_colour(0.36)), lost.foreground().color()
    assert reason.text().startswith("carry more apex speed"), reason.text()
    for c, printed in (("C2", "0.04"), ("C7", "0.03"), ("C4", "0.03")):
        lost, reason = cells[c]
        assert lost.foreground().color() == QColor(C.text_dim), (c, lost.foreground().color())
        # The TYPICAL pass is what is level (0.29.0 QA): Corners ▸ Lap 5 shows C2 bold "+0.07"
        # for one lap, and a row that said only "level with your best lap" read as contradicting it.
        assert reason.text() == (f"Not ranked: your typical pass here is level with your best lap "
                                 f"— {printed} s, within timing precision (under 0.07 s)."), \
            (c, reason.text())
    # The column's number is the same typical pass, and its hover says so and where one lap's is.
    tip = t.horizontalHeaderItem(1).toolTip()
    assert tip.startswith("Your typical pass: the median time lost through this corner") \
        and "Corners tab" in tip, tip
    panel.close()
    print("ok demo: C1 ranked alone; C2, C7, C4 muted and 'Not ranked: your typical pass …' in words")


def test_a_planted_corner_ranks_past_the_step_and_one_inside_it_does_not():
    """Planted truth on the demo circuit (seed 402 at the reference noise, the probe grid of
    cool/coaching-ranks-past-the-step): C4 driven slower by a true ~0.20 s on every lap but the
    three truly fastest ranks, first; the same corner slower by ~0.05 s — inside the 0.07 s step —
    is held back as level and is on no shortlist."""
    import tempfile

    from studio import chapters
    from studio.dev import make_demo as md
    from studio.dev import synth_gopro as sg
    from studio.session import Session
    from studio.stats import REFERENCE_SIGMAS
    t = sg.simulate(402, 14, origin=md.DEMO_ORIGIN)
    d = np.arange(1, 16) * t.circuit.length - t.s_start
    clean = tuple(int(k) + 1 for k in np.argsort(np.diff(np.interp(d, t.d_nodes, t.t_nodes)))[:3])
    got = {}
    with tempfile.TemporaryDirectory(prefix="coach_plant_") as tmp:
        for planted, grip in ((0.20, 0.837), (0.05, 0.955)):
            habit = sg.Habit(cid=4, grip=grip, brake=1.0, clean_laps=clean)
            rec = sg.generate(os.path.join(tmp, str(planted)), 402, 14, chapters=1,
                              gps_noise=REFERENCE_SIGMAS.noise, origin=md.DEMO_ORIGIN,
                              habit=habit, video=_telemetry_picture)
            opps = Session.load(chapters.discover_siblings(rec.paths[0])).coaching_opportunities()
            got[planted] = next(r for r in opps.rows if r.cid == 4), K.shortlist(opps)
    row, short = got[0.20]
    assert row.evidence.ranked and short and short[0].cid == 4 and row.time_lost > 0.15, row
    row, short = got[0.05]
    assert row.evidence.abstain == K.ABSTAIN_LEVEL and 4 not in [r.cid for r in short], row
    print(f"ok planted: 0.20 s ranks first (+{got[0.20][0].time_lost:.2f} s), 0.05 s held back "
          f"(+{got[0.05][0].time_lost:.2f} s)")


def test_the_step_is_decided_on_the_printed_loss_at_its_edge():
    """The boundary, on the row's number, its colour and its ranked state together: +0.0651 s
    prints "+0.07 s" and ranks in the loss colour, as does exactly 0.07; +0.0649 prints "+0.06 s"
    and is held back, muted. Deciding on the raw value (0.0651 < 0.07) or with `<=` (0.07 level)
    breaks one of the three."""
    _qapp()
    from PySide6.QtGui import QColor, QFont

    from studio import theme
    from studio.coaching_panel import _lost_cell
    from studio.theme import C
    for loss, printed, ranked in ((0.0651, "+0.07 s", True), (0.07, "+0.07 s", True),
                                  (0.0649, "+0.06 s", False)):
        corners, best, times, lap_times = _level_fixture([loss] * 3, [0.01] * 3)
        opp = K.summarize(corners, list(range(len(lap_times))), lap_times, times, best,
                          sigmas_by_cid={c.cid: 0.01 for c in corners})
        row = opp.rows[0]
        assert K.lost_text(row) == printed, (loss, K.lost_text(row))
        assert row.evidence.ranked == ranked, (loss, row.evidence)
        assert (row.evidence.abstain == K.ABSTAIN_LEVEL) == (not ranked), (loss, row.evidence)
        colour = _lost_cell(row, QFont()).foreground().color()
        want = QColor(theme.delta_colour(row.time_lost)) if ranked else QColor(C.text_dim)
        assert colour == want, (loss, colour.name(), want.name())
    print("ok step edge: +0.0651 and +0.07 rank in the loss colour, +0.0649 is level and muted")


def test_a_level_session_says_so_in_one_sentence():
    """A session where nothing ranks and the losses are inside the step is a real answer, not an
    empty panel: the headline and the theme block say so, in `coaching`'s words, the page shows
    the held-back rows, and no row's Jump is the amber CTA (nothing is recommended). The synthetic
    GoPro seed 20260924 (the golden gate's recording) holds its three corners back as level, its C3
    (+0.08 s) as a one-off and the rest on their spread; a session of level rows alone reads "no
    corner stands out", and so does one whose one-off is itself inside the step (seed 7).

    cool/coaching-headline-names-the-held-back-corner: on seed 20260924 the headline said "no corner
    stands out vs your best lap" over a top row reading "C3 +0.08 s — Not ranked: no second lap has
    matched your best here". C3 does stand out; it lacks a second lap at its target, and the
    headline and the sentence under it now say that."""
    import dataclasses
    _qapp()
    from studio.coaching_panel import _PANEL_COL_GO, OpportunitiesPanel
    s = _level_sessions()["seed 20260924, 14 laps"]
    opps = s.coaching_opportunities()
    assert not K.shortlist(opps) and opps.theme.kind == K.THEME_NONE
    held = ("No corner is ranked: C3's typical pass is +0.08 s off your best lap's, but no other lap "
            "has been as quick there, so there is no repeatable target yet. Look at your "
            "consistency and your ideal lap instead.")
    held_headline = ("Whole session · C3 +0.08 s: only your best lap was that quick (median of "
                     "14 clean laps)")
    assert K.theme_lines(opps) == (held, []), K.theme_lines(opps)
    assert K.headline(opps) == held_headline, K.headline(opps)
    assert "stands out" not in K.headline(opps)
    sentence = ("No corner is ranked: each is within timing precision (0.07 s) of your best lap, "
                "or its row says why. Look at your consistency and your ideal lap instead.")
    headline = ("Whole session · no corner stands out vs your best lap (median of 14 clean laps)")
    panel = OpportunitiesPanel(s)
    panel.resize(1400, 900)
    panel.show()
    for _ in range(6):
        _APP.processEvents()
    assert panel.theme_block.headline.text() == held and not panel.theme_block.isHidden()
    assert panel.summary_label.text() == held_headline
    t = panel.table
    assert t.rowCount() >= 3 and panel.shortlist_cids() == []
    variants = [t.cellWidget(r, _PANEL_COL_GO).jump.property("variant") for r in range(t.rowCount())]
    assert "primary" not in variants, variants
    panel.close()
    level = [r for r in opps.rows if r.evidence.abstain == K.ABSTAIN_LEVEL]
    only = dataclasses.replace(opps, rows=level)
    assert K.no_focus_sentence(only) == sentence and K.headline(only) == headline
    # A one-lap target inside the step stands out no more than a level row: seed 7 at 12 laps (C1
    # +0.04 s, one lap at its target) keeps "no corner stands out" — and since cool/level-is-level
    # the row itself reads level (it read "only your best lap has been this quick here").
    o7 = _level_sessions()["seed 7, 12 laps"].coaching_opportunities()
    c1 = next(r for r in o7.rows if r.cid == 1)
    assert c1.evidence.reach_laps == 1 and c1.evidence.abstain == K.ABSTAIN_LEVEL, c1
    assert K.held_back_one_off(o7) is None and "no corner stands out" in K.headline(o7)
    assert K.no_focus_sentence(o7) == sentence
    # A session whose corners fail only the spread test keeps the words it always had.
    spread = dataclasses.replace(opps, rows=[dataclasses.replace(r, evidence=dataclasses.replace(
        r.evidence, abstain=K.ABSTAIN_SPREAD)) for r in opps.rows])
    assert K.no_focus_sentence(spread) == "" and K.theme_lines(spread) == ("", [])
    assert "no corner clears its own lap-to-lap spread" in K.headline(spread)
    print(f"ok level session: {sentence!r}")


# ============================================== a gap inside the timing step is not a gap
# cool/level-is-level (the coordinator's ruling): a row whose PRINTED loss is under the 0.07 s step
# is level whatever its reach or spread, and says the level reason; the one-off reason is for rows
# at or past the step. A thin-session pass found two pages contradicting each other on one corner:
# Coaching "C4 +0.03 s · 1 of 5 laps · only your best lap has been this quick here" beside Corners
# ▸ Quickest passes "Level with 3 more laps", and a session whose every loss was under the step
# headlined "no corner clears its own lap-to-lap spread".

_SESSION_D: dict = {}


def _session_d():
    """Session D of that pass: the demo circuit (built-in track, verified timing), seed 15, five
    laps, the half-spin on the second timed lap — every corner's best pass on the best lap. One
    chapter, a 16x16 picture; generated once per process in its OWN cache, never `_LEVEL_SESSIONS`
    (which the level tests iterate: a D there failed them under the sorted-name runner)."""
    if "D" not in _SESSION_D:
        import datetime as dt
        import tempfile

        from studio.dev import make_demo as md
        from studio.dev import synth_gopro as sg
        from studio.session import Session
        tmp = tempfile.TemporaryDirectory(prefix="coach_d_")
        _SESSION_D["_tmp"] = tmp
        saved = sg.SLOW_LAP, sg.RECORDING_NUMBER, sg.START_UTC
        try:
            sg.SLOW_LAP, sg.RECORDING_NUMBER = 1, 9101
            sg.START_UTC = dt.datetime(2026, 6, 1, 10, 0, 0, tzinfo=dt.UTC)
            rec = sg.generate(os.path.join(tmp.name, "D"), 15, 5, chapters=1,
                              origin=md.DEMO_ORIGIN, video=_telemetry_picture)
        finally:
            sg.SLOW_LAP, sg.RECORDING_NUMBER, sg.START_UTC = saved
        _SESSION_D["D"] = Session.load(rec.paths)
    assert _SESSION_D.get("D") is not None, "session D could not be built"
    return _SESSION_D["D"]


def _row(times, target, cid=4):
    """A Coaching row over one corner's per-lap times, its loss the median minus `target`."""
    loss = float(np.median(times)) - target
    return K.Opportunity(cid=cid, direction=1, time_lost=loss, entry_dist=0.0,
                         reason=K.Reason(K.REASON_LEVEL, 0.0, 0.0, 0.0, 0.0, 0.0),
                         evidence=K.corner_evidence(times, target, loss))


def test_a_row_under_the_step_is_level_even_when_only_one_lap_reached_it():
    """The rule, on `corner_evidence`: under the printed step a row is LEVEL whatever else is true
    of it — one lap at its target (it read ONE_OFF) or a wide spread (it read SPREAD) — and says
    the level reason, with "level" in its "Done it?" cell; at or past the step the one-off and
    spread reasons stand, with their counts."""
    one_lap = _row([5.0, 5.02, 5.03, 5.03, 5.05], 5.0)            # +0.03 s, only the best lap at it
    # Two laps at the target and a middle half 0.19 s wide: +0.04 s is inside half of it (SPREAD).
    wide = dataclasses.replace(one_lap, time_lost=0.04, evidence=K.corner_evidence(
        [5.0, 5.0, 5.03, 5.2, 5.2, 5.2], 5.0, 0.04))
    for opp in (one_lap, wide):
        assert opp.evidence.abstain == K.ABSTAIN_LEVEL, opp.evidence
        assert K.abstain_sentence(opp) == (
            f"Not ranked: your typical pass here is level with your best lap — "
            f"{opp.time_lost:.2f} s, within timing precision (under 0.07 s)."), K.abstain_sentence(opp)
        assert K.done_it_text(opp) == K.DONE_IT_LEVEL == "level"
        assert not opp.evidence.ranked and opp.evidence.one_off_s == 0.0
    assert one_lap.evidence.reach_laps == 1    # the exact count is still the evidence's
    # At the step ("+0.07 s" never reads level) and past it, the one-off keeps its words and count.
    for typical in (5.066, 5.5):
        past = _row([5.0, typical - 0.01, typical, typical, typical + 0.01], 5.0)
        assert past.evidence.abstain == K.ABSTAIN_ONE_OFF, (typical, past.evidence)
        assert K.abstain_sentence(past).startswith("Not ranked: only your best lap has been this "
                                                   "quick here"), K.abstain_sentence(past)
        assert K.done_it_text(past) == "1 of 5 laps"
    spread = dataclasses.replace(wide, time_lost=0.09, evidence=K.corner_evidence(
        [5.0, 5.0, 5.03, 5.2, 5.2, 5.2], 5.0, 0.09))
    assert spread.evidence.abstain == K.ABSTAIN_SPREAD and K.done_it_text(spread) == "2 of 6 laps"
    print("ok level is level: one-lap and wide rows under the step read level; past it, as before")


def test_the_headline_follows_the_rows_when_every_loss_is_under_the_step():
    """A session whose every shown loss is under the step — some held back by the one-lap test,
    some by the spread on main — is headlined "no corner stands out", with its theme sentence;
    the spread headline stays for a session whose row AT the step is held back by its spread, and
    the held-back one-off headline for a one-off past the step (§33, untouched)."""
    rows = [_row([5.0, 5.02, 5.04, 5.04, 5.05], 5.0, 7),            # +0.04, one lap: was ONE_OFF
            dataclasses.replace(_row([5.0, 5.0, 5.03, 5.2], 5.0, 5), time_lost=0.03,   # was SPREAD
                                evidence=K.corner_evidence([5.0, 5.0, 5.03, 5.2], 5.0, 0.03)),
            _row([5.0, 5.01, 5.03, 5.03, 5.04], 5.0, 6)]            # +0.03, one lap: was ONE_OFF
    opps = K.Opportunities(enough=True, n_laps=4, median_lap_id=1, rows=rows)
    assert [r.evidence.abstain for r in rows] == [K.ABSTAIN_LEVEL] * 3, rows
    assert K.headline(opps) == ("Whole session · no corner stands out vs your best lap (median of "
                                "4 clean laps)"), K.headline(opps)
    assert K.no_focus_sentence(opps).startswith("No corner is ranked: each is within timing "
                                                "precision (0.07 s) of your best lap")
    # A row at the step held back by its spread: the spread headline is its, and true.
    at = K.corner_evidence([5.0, 5.0, 5.03, 5.3, 5.3, 5.3], 5.0, 0.07)
    assert at.abstain == K.ABSTAIN_SPREAD, at
    spread = K.Opportunities(enough=True, n_laps=6, median_lap_id=1, rows=[dataclasses.replace(
        rows[0], time_lost=0.07, evidence=at)])
    assert "no corner clears its own lap-to-lap spread" in K.headline(spread), K.headline(spread)
    # A one-off past the step keeps the owner-facing held-back headline.
    past = _row([5.0, 5.07, 5.08, 5.08, 5.1], 5.0, 7)
    held = K.Opportunities(enough=True, n_laps=5, median_lap_id=1, rows=[past, *rows[1:]])
    assert K.headline(held) == ("Whole session · C7 +0.08 s: only your best lap was that quick "
                                "(median of 5 clean laps)"), K.headline(held)
    print(f"ok headline: {K.headline(opps)!r}")


def test_a_page_held_back_only_for_too_few_laps_does_not_blame_the_spread():
    """Every shown row held back for too few matched laps (ABSTAIN_FEW_LAPS): no row was held back
    by its spread, so "no corner clears its own lap-to-lap spread" was false; the headline names
    the real reason, fits the strip's reserve and prints whole on the share card. One at/past-step
    spread row beside them keeps the spread words."""
    from PySide6.QtGui import QFontMetricsF, QImage, QPainter

    from studio import share_card
    _qapp()
    thin = [_row([5.0, 5.3], 5.0, 3), _row([5.0, 5.2], 5.0, 5)]
    assert [r.evidence.abstain for r in thin] == [K.ABSTAIN_FEW_LAPS] * 2, thin
    opps = K.Opportunities(enough=True, n_laps=3, median_lap_id=1, rows=thin)
    want = ("Whole session · too few laps matched on track to call a corner (median of 3 clean "
            "laps)")
    assert K.headline(opps) == want, K.headline(opps)
    spread_row = dataclasses.replace(thin[0], cid=6, time_lost=0.09, evidence=K.corner_evidence(
        [5.0, 5.0, 5.03, 5.2, 5.2, 5.2], 5.0, 0.09))
    assert spread_row.evidence.abstain == K.ABSTAIN_SPREAD
    mixed = dataclasses.replace(opps, rows=[spread_row, *thin])
    assert "no corner clears its own lap-to-lap spread" in K.headline(mixed), K.headline(mixed)
    # Within the strip's reserve and whole on the card at its smallest size, at a three-digit count.
    page = _full_window_page(dataclasses.replace(opps, n_laps=148))
    fm = QFontMetricsF(page.summary_label.font())
    text = page.summary_label.text()
    assert text == K.headline(dataclasses.replace(opps, n_laps=148)), text
    digit = max("0123456789", key=fm.horizontalAdvance)
    assert fm.horizontalAdvance(text) <= fm.horizontalAdvance(K.widest_headline().replace("0", digit))
    probe = QImage(10, 10, QImage.Format_ARGB32)
    p = QPainter(probe)
    try:
        line, _font = share_card._fit_line(p, text, share_card.CARD_W - 144,
                                           share_card._NO_OPP_PX_STEPS[-1:])
        assert line == text, line
    finally:
        p.end()
    _close_pages()
    print(f"ok too-few-laps headline: {want!r}")


def test_the_no_rank_headline_names_the_reason_true_of_every_row_shown():
    """Review of cool/level-is-level (P2): with every row under the step level, "any level row"
    was the old test for "no corner stands out", and it put that headline — and "each is within
    timing precision (0.07 s) of your best lap" under it — beside C1 +0.30 s held back by its
    spread. The rule, nothing ranked: a one-off past the step is named first (§33, as before);
    then EVERY row level → "no corner stands out" with its line; else any spread row → the spread
    words; else the too-few-laps words. The card prints the headline itself."""
    from test_share_card import FakeSession

    from studio import share_card

    def opps(*rows):
        return K.Opportunities(enough=True, n_laps=6, median_lap_id=1, rows=list(rows))

    spread30 = dataclasses.replace(_row([5.0, 5.0, 5.03, 5.7, 5.7, 5.7], 5.0, 1), time_lost=0.30,
                                   evidence=K.corner_evidence([5.0, 5.0, 5.03, 5.7, 5.7, 5.7],
                                                              5.0, 0.30))
    level = _row([5.0, 5.0, 5.02, 5.04, 5.04, 5.05], 5.0, 2)              # +0.03, two laps
    one_lap = _row([5.0, 5.02, 5.03, 5.03, 5.05], 5.0, 4)                # +0.03, one lap
    few25 = dataclasses.replace(_row([5.0, 5.5], 5.0, 3), time_lost=0.25,
                                evidence=K.corner_evidence([5.0, 5.5], 5.0, 0.25))
    few = _row([5.0, 5.3], 5.0, 5)
    spread09 = dataclasses.replace(spread30, cid=6, time_lost=0.09,
                                   evidence=K.corner_evidence([5.0, 5.0, 5.03, 5.2, 5.2, 5.2],
                                                              5.0, 0.09))
    past_one_off = _row([5.0, 5.07, 5.08, 5.08, 5.1], 5.0, 7)            # +0.08, one lap
    assert ([r.evidence.abstain for r in (spread30, level, one_lap, few25, few, spread09,
                                          past_one_off)]
            == [K.ABSTAIN_SPREAD, K.ABSTAIN_LEVEL, K.ABSTAIN_LEVEL, K.ABSTAIN_FEW_LAPS,
                K.ABSTAIN_FEW_LAPS, K.ABSTAIN_SPREAD, K.ABSTAIN_ONE_OFF])
    stands, spread, thin = ("no corner stands out vs your best lap",
                            "no corner clears its own lap-to-lap spread",
                            "too few laps matched on track to call a corner")
    cases = [((spread30, level), spread), ((spread30, one_lap), spread), ((few25, level), thin),
             ((level, one_lap), stands), ((spread09,), spread), ((few,), thin),
             ((few, one_lap), thin),
             # The held-back one-off is named before any of the three, beside any of them.
             ((past_one_off, spread30, level), "C7 +0.08 s: only your best lap was that quick"),
             ((past_one_off, few, level), "C7 +0.08 s: only your best lap was that quick")]
    for rows, gains in cases:
        o = opps(*rows)
        want = f"Whole session · {gains} (median of 6 clean laps)"
        assert K.headline(o) == want, ([r.cid for r in rows], K.headline(o))
        assert share_card.card_data(FakeSession(opps=o)).no_opp == want
        line = K.no_focus_sentence(o)
        assert ("each is within timing precision" in line) == (gains == stands), (gains, line)
        assert (line != "") == (gains in (stands,) or gains.startswith("C7")), (gains, line)
    print(f"ok no-rank headline: {len(cases)} cases name the reason true of their rows")


def _old_order(real):
    """`corner_evidence` with the step checked LAST, as before cool/level-is-level (main's order:
    few laps, one-off, spread, level) — to prove the reorder moves no rank or size."""
    def evidence(times, target, time_lost):
        ev = real(times, target, time_lost)
        if ev.abstain != K.ABSTAIN_LEVEL:
            return ev
        t = np.asarray(list(times), float)
        t = t[np.isfinite(t)]
        if ev.reach_laps < K.MIN_REACH_LAPS and (
                ev.reach_laps == 0 or K.SECOND_PASS_STEP_S is None
                or K.loss_to_next_is_level(t, float(target), float(time_lost))):
            return dataclasses.replace(ev, abstain=K.ABSTAIN_ONE_OFF)
        if float(time_lost) < K.SPREAD_MARGIN * ev.iqr:
            return dataclasses.replace(ev, abstain=K.ABSTAIN_SPREAD)
        return ev
    return evidence


def test_the_step_moves_no_rank_and_every_loss_under_it_reads_level():
    """On the demo, the golden gate's seed 20260924, seed 7 and session D: the ranked corners, their
    printed sizes, their one-off sizing and the row order are those of the old order exactly;
    every shown row whose loss prints under the step is level, says so, and its "Done it?" says
    "level" (on main the demo's C6, seed 7's C1 and five of D's six rows read one-off)."""
    sessions = {**_level_sessions(), "D": _session_d()}
    assert set(sessions) == {*_LEVEL_NAMES, "D"}, sorted(sessions)
    real = K.corner_evidence
    moved = {}
    for name, s in sessions.items():
        new = s.coaching_opportunities()
        try:
            K.corner_evidence = _old_order(real)
            old = s.coaching_opportunities()
        finally:
            K.corner_evidence = real
        key = [(r.cid, r.time_lost, r.evidence.one_off_s) for r in new.ranked_rows()]
        assert key == [(r.cid, r.time_lost, r.evidence.one_off_s) for r in old.ranked_rows()], name
        assert [r.cid for r in new.rows] == [r.cid for r in old.rows], name
        assert K.headline_theme(new.rows) == K.headline_theme(old.rows), name
        for r in K.shown_rows(new):
            if r.evidence.abstain != K.ABSTAIN_FEW_LAPS and K.loss_is_level(r.time_lost):
                assert r.evidence.abstain == K.ABSTAIN_LEVEL, (name, r.cid, r.evidence)
                assert "only your best lap" not in K.reason_text(r), (name, r.cid)
                assert K.done_it_text(r) == "level", (name, r.cid)
        moved[name] = [r.cid for r, o in zip(new.rows, old.rows, strict=True)
                       if r.evidence.abstain != o.evidence.abstain]
    assert [r.cid for r in sessions["demo"].coaching_opportunities().ranked_rows()] == [1]
    assert moved["demo"] == [6] and moved["seed 7, 12 laps"] and len(moved["D"]) == 5, moved
    print(f"ok no rank moved; rows re-labelled level: {moved}")


def test_coaching_and_quickest_passes_agree_on_a_level_corner():
    """Session D's C4: the best lap holds the quickest pass and Quickest passes puts 3 more laps
    level with it. On main Coaching said "1 of 5 laps · only your best lap has been this quick
    here" for the same pass; now it says the typical pass is level and "Done it?" reads "level".
    Over every corner of D whose quickest pass is the best lap's with laps level with it, no
    Coaching row under the step claims the best lap was alone."""
    s = _session_d()
    opps = s.coaching_opportunities()
    best = s.best_lap_id()
    rows = {r.cid: r for r in K.shown_rows(opps)}
    qp = {p.cid: p for p in s.quickest_passes().passes}
    c4 = rows[4]
    assert K.lost_text(c4) == "+0.03 s" and qp[4].lap_id == best and len(qp[4].level_laps) == 3, (
        c4, qp[4])
    assert K.done_it_text(c4) == "level" and K.reason_text(c4).startswith(
        "Not ranked: your typical pass here is level with your best lap — 0.03 s"), K.reason_text(c4)
    checked = 0
    for cid, r in rows.items():
        p = qp[cid]
        if p.lap_id == best and p.level_laps and K.loss_is_level(r.time_lost):
            checked += 1
            assert "only your best lap" not in K.reason_text(r) and K.done_it_text(r) == "level", (
                cid, K.done_it_text(r), K.reason_text(r))
    assert checked >= 4, checked
    print(f"ok Coaching and Quickest passes agree on {checked} level corners of session D")


def test_the_held_back_headline_fits_the_strip_and_the_card():
    """The held-back headline ("C4 +0.22 s: only your best lap was that quick") must not widen
    the headline strip, whose width is reserved for `widest_headline` so that no other page moves
    with a Coaching wording, and it must print whole on the share card at its smallest size. Both
    measured at the worst case: a two-digit corner and the widest digits, at a three-digit lap
    count. And it names the BIGGEST one-off past the step, only when nothing is ranked."""
    import dataclasses

    from PySide6.QtGui import QFontMetricsF, QImage, QPainter

    from studio import share_card
    _qapp()

    def row(cid, lost, abstain, reach=1):
        return K.Opportunity(cid=cid, direction=1, time_lost=lost, entry_dist=0.0,
                             reason=K.Reason(K.REASON_LEVEL, 0.0, 0.0, 0.0, 0.0, 0.0),
                             evidence=K.Evidence(n_laps=14, reach_laps=reach, reach=K.REACH_RARE,
                                                 iqr=0.02, abstain=abstain))

    rows = [row(4, 0.22, K.ABSTAIN_ONE_OFF), row(6, 0.15, K.ABSTAIN_ONE_OFF),
            row(2, 0.04, K.ABSTAIN_LEVEL, 2)]
    opps = K.Opportunities(enough=True, n_laps=14, median_lap_id=3, rows=rows)
    assert K.held_back_one_off(opps).cid == 4
    assert K.headline(opps) == ("Whole session · C4 +0.22 s: only your best lap was that quick "
                                "(median of 14 clean laps)"), K.headline(opps)
    # Something ranked: the headline is the total, as ever.
    ranked = dataclasses.replace(opps, rows=[dataclasses.replace(rows[1], evidence=dataclasses.replace(
        rows[1].evidence, abstain=K.ABSTAIN_NONE, reach_laps=3)), rows[0], rows[2]])
    assert K.held_back_one_off(ranked) is None and "in your worst corner" in K.headline(ranked)

    worst = K.Opportunities(enough=True, n_laps=148, median_lap_id=3,
                            rows=[row(88, 8.88, K.ABSTAIN_ONE_OFF)])
    page = _full_window_page(worst)
    label = page.summary_label
    assert label.text() == K.headline(worst), label.text()
    fm = QFontMetricsF(label.font())
    digit = max("0123456789", key=fm.horizontalAdvance)
    text = label.text().replace("8.88 s", f"{digit}.{digit}{digit} s").replace("C88", f"C{digit}{digit}")
    widest = K.widest_headline().replace("0", digit)
    assert fm.horizontalAdvance(text) <= fm.horizontalAdvance(widest), (text, widest)
    # The card prints the headline itself (`share_card.no_opportunity_line`): whole at its smallest.
    probe = QImage(10, 10, QImage.Format_ARGB32)
    p = QPainter(probe)
    try:
        pad, right = 72, share_card.CARD_W - 72
        line, font = share_card._fit_line(p, text, right - pad, share_card._NO_OPP_PX_STEPS[-1:])
        assert line == text, (font.pixelSize(), line)
    finally:
        p.end()
    _close_pages()
    print(f"ok held-back headline: {fm.horizontalAdvance(text):.0f} px against the reserved "
          f"{fm.horizontalAdvance(widest):.0f} px; whole on the card at "
          f"{share_card._NO_OPP_PX_STEPS[-1]} px")


def _level_fixture(plan, spread):
    """Three corners, nine laps: two on the baseline and seven `plan[j]` slower with a middle half of
    `spread[j]` (offsets plan + spread × (k − 2) / 4, k = 0..6)."""
    corners = _corners(3)
    best = [5.0, 6.0, 7.0]
    times = [list(best), list(best)] + [
        [b + p + w * (k - 2) / 4 for b, p, w in zip(best, plan, spread, strict=True)]
        for k in range(7)]
    lap_times = [sum(r) for r in times]
    return corners, best, times, lap_times


def test_a_steadily_slow_corner_stays_ranked_and_names_no_spread():
    """Review of #587 (P1-a): +0.30 s at every corner on every lap but the best two — a tiny spread,
    the clearest time on the table. Every corner stays ranked, C1 first, as on main; the reason no
    longer calls it a spread to work on, and with no lever over its floor it names no cause."""
    corners, best, times, lap_times = _level_fixture([0.30] * 3, [0.02] * 3)
    opp = K.summarize(corners, list(range(len(lap_times))), lap_times, times, best,
                      sigmas_by_cid={c.cid: 0.03 for c in corners})
    assert [r.cid for r in opp.ranked_rows()] == [1, 2, 3], opp.rows
    for r in opp.rows:
        assert r.reason.kind == K.REASON_LEVEL and abs(r.time_lost - 0.30) < 1e-9, r
        assert "consistency" not in K.reason_sentence(r), K.reason_sentence(r)
    # Where σ (one wide pass, say) makes the spread the pick, a lever over its own floor is named
    # instead of "level" (C1, 1.5 km/h short); one under it is not (C2, 0.5 km/h).
    lev = _levers(times, best, apex=[98.5, 99.5, 100.0])
    kinds = [r.reason.kind for r in K.summarize(
        corners, list(range(len(lap_times))), lap_times, times, best,
        sigmas_by_cid={1: 0.60, 2: 0.60, 3: 0.03}, **lev).rows]
    assert kinds == [K.REASON_APEX, K.REASON_LEVEL, K.REASON_LEVEL], kinds
    print("ok steady loss: +0.30 s on every lap stays ranked #1, reason level, not consistency")


def test_a_level_width_just_under_the_step_never_prints_as_the_step():
    """Re-review of #587 (P3): a middle half of 0.066 s rounds to "0.07 s" at two decimals, and the
    sentence read "middle half spans 0.07 s, under 0.07 s". The one formatter CORNERS shares prints a
    third decimal in that band, on both tabs; outside it nothing changes."""
    from studio import stats as stats_service
    floor = stats_service.CORNER_MIDDLE_HALF_FLOOR_S
    assert stats_service.fmt_middle_half(0.066, floor) == "0.066 s"
    assert stats_service.fmt_middle_half(0.064, floor) == "0.06 s"
    assert stats_service.fmt_middle_half(0.07, floor) == "0.07 s"
    assert stats_service.fmt_middle_half(0.0749, floor) == "0.07 s"
    # Laps keep their floor form below the step ("< 0.07 s"), so never reach the band.
    assert stats_service.fmt_middle_half(0.066) == "< 0.07 s"
    # Through the Coaching row: plan a 0.066 s middle half at C1 and read the sentence.
    corners, best, times, lap_times = _level_fixture([0.30] * 3, [0.066, 0.02, 0.02])
    opp = K.summarize(corners, list(range(len(lap_times))), lap_times, times, best,
                      sigmas_by_cid={c.cid: 0.03 for c in corners})
    sent = K.reason_sentence(opp.rows[0], reach=False)
    assert sent == ("no one habit explains it: your passes here are level with each other "
                    "(middle half spans 0.066 s, under 0.07 s)"), sent
    print(f"ok P3: {sent!r}")


def test_level_rows_count_towards_no_cause_in_the_theme():
    """The theme's cause share is over all ranked time, and a level row counts towards no cause: one
    real spread (0.50 s middle half) holding 0.30 of 0.80 s does not become "Consistency is the
    common thread" by borrowing two level rows' 0.50 s."""
    corners, best, times, lap_times = _level_fixture([0.30, 0.25, 0.25], [0.50, 0.02, 0.02])
    opp = K.summarize(corners, list(range(len(lap_times))), lap_times, times, best,
                      sigmas_by_cid={1: 0.25, 2: 0.25, 3: 0.25})
    assert [r.reason.kind for r in opp.ranked_rows()] == [
        K.REASON_CONSISTENCY, K.REASON_LEVEL, K.REASON_LEVEL], opp.rows
    assert opp.theme.cause == K.REASON_NONE and opp.theme.cause_cids == (), opp.theme
    assert K.theme_actions(opp.theme, opp.rows)[0] == (
        "No single cause dominates these corners — work them one at a time."), opp.theme
    print("ok theme: level rows count in the ranked time and towards no cause")


# ------------------------------------------------------------- ONE shortlist, ONE set of words
def test_the_panel_the_card_and_the_stats_page_read_one_shortlist():
    """There is ONE definition of the shortlist (`coaching.shortlist`): replace it, and the Coaching
    headline, the debrief's pre-promotion list (`shortlist_cids`), the share card's "biggest
    opportunity" and the Stats STRAIGHTS start-here all follow. On main each re-derived it — the
    panel and the Stats page from `coaching_panel._ranked_shown`, the card from `ranked_rows()`."""
    _qapp()
    from studio import share_card, stats_straights
    from studio.coaching_panel import OpportunitiesPanel
    corners = _corners(4)
    best = [5.0, 6.0, 7.0, 4.0]
    times, lap_times = _plan_times(best, [0.30, 0.20, 0.10, 0.15])
    opp = K.summarize(corners, list(range(len(lap_times))), lap_times, times, best,
                      sigmas_by_cid={1: 0.05, 2: 0.02, 3: 0.02, 4: 0.02},
                      **_levers(times, best, apex=[95.0, 100.0, 100.0, 100.0]))
    assert len(opp.ranked_rows()) >= 3, opp.rows

    class _S:
        def coaching_opportunities(self):
            return opp

        def coaching_brake_direction(self):
            return {}

    natural = [r.cid for r in K.shortlist(opp)]
    assert OpportunitiesPanel(_S()).shortlist_cids() == natural
    # Plant a different shortlist: the LAST shown row alone, a corner no surface would pick itself.
    planted = K.shown_rows(opp)[-1]
    assert planted.cid != natural[0], (planted.cid, natural)
    real = K.shortlist
    K.shortlist = lambda _opps: [planted]
    try:
        panel = OpportunitiesPanel(_S())
        assert panel.shortlist_cids() == [planted.cid], panel.shortlist_cids()
        assert "in your worst corner" in panel.summary_label.text(), panel.summary_label.text()
        assert panel.summary_label.text() == K.headline(opp)
        top = share_card._top_opportunity(_S(), "kmh")
        assert top is not None and top.cids[0] == planted.cid, top
        assert stats_straights.StraightsSection._coaching_start(_S())[0] == planted.cid
    finally:
        K.shortlist = real
    print(f"ok one shortlist: natural {natural}; planted C{planted.cid} reached panel, card, Stats")


def test_page_text_is_what_the_coaching_page_prints_on_the_demo():
    """`coaching.page_text` — the one call a widget-less surface (the exported report) prints the
    Coaching answer from — returns the page's own strings, cell for cell, on the shipped demo: the
    headline, the theme and its "Start with C1" action, and every rendered row (corner, time lost,
    done it, reason), on the ordinary page and on the debrief (no braking line)."""
    _qapp()
    from studio import units
    from studio.coaching_panel import _PANEL_COL_REACH, _PANEL_COL_REASON, OpportunitiesPanel
    s = _level_sessions()["demo"]
    opps, dirs = s.coaching_opportunities(), s.coaching_brake_direction()
    panel = OpportunitiesPanel(s)
    panel.resize(1400, 900)
    panel.show()
    for _ in range(6):
        _APP.processEvents()

    def rows_on_screen():
        t = panel.table
        return [(t.item(r, 0).text(), t.item(r, 1).text(), t.item(r, 2).text(),
                 t.item(r, _PANEL_COL_REASON).text()) for r in range(t.rowCount())]

    for debrief in (False, True):
        if debrief:
            panel.set_debrief(True, None, [], False, saved=False)
            for _ in range(6):
                _APP.processEvents()
        reach = panel.table.isColumnHidden(_PANEL_COL_REACH)
        page = K.page_text(opps, None if debrief else dirs, units.DEFAULT_UNIT, reach=reach)
        assert page.headline == panel.summary_label.text() != "", page.headline
        assert page.theme == panel.theme_block.headline.text() != "", page.theme
        assert list(page.actions) == panel.theme_block.full_text().split("\n")[1:], page.actions
        assert page.actions[-1] == "Start with C1: +0.36 s, and you have matched it on 6 of 14 laps."
        assert [r.cid for r in page.shortlist] == panel.shortlist_cids() == [1]
        shown = rows_on_screen()
        assert len(shown) >= len(page.shortlist), shown
        assert shown == [(r.corner, r.lost, r.done_it, r.reason)
                         for r in page.rows[:len(shown)]], (shown, page.rows)
    # THE SHORTLIST IS THE RANKED ROWS, NOT THE FIRST ROWS. The demo ranks C1 and abstains on the
    # next shown ones (C3 a one-off, then the level rows), so a shortlist cut as `rows[:3]` would
    # sum two abstained corners into the headline. (The planted sweep's seed 3 at 10 laps was the
    # subject, ranking two, until cool/coaching-reach-within-the-step ranked its planted C3, C6 and
    # C7 too; seed 7 at 12 laps, habit-free, before the timing step held both its corners back.)
    p7 = K.page_text(opps, None)
    assert [r.cid for r in p7.shortlist] == [1], p7.shortlist
    assert all(r.ranked for r in p7.shortlist), p7.shortlist
    assert len(p7.rows) >= 3 and not p7.rows[1].ranked, p7.rows   # rows[:3] would differ
    assert [r.cid for r in p7.shortlist] != [r.cid for r in p7.rows[:3]]
    assert p7.headline.startswith("Whole session · ") and "your worst corner" in p7.headline, \
        p7.headline
    print(f"ok page_text: {page.headline!r}; {len(page.rows)} rows equal the page's cells; "
          f"the demo's shortlist C1 over {len(p7.rows)} shown rows")


def test_the_scope_hover_counts_the_shortlist_the_headline_sums():
    """Review of #592 (P3): the headline strip's hover said "The total is your top 3 corners" over a
    headline summing two (seed 7), and described a total where none is ranked. It counts the
    shortlist now; with three ranked it is the sentence it always was, byte for byte."""
    _qapp()
    import dataclasses

    from studio import coaching_panel as cp
    main_scope = (
        "The biggest realistic time gains vs your own best lap, across the WHOLE session "
        "(the median over your clean laps: no GPS dropout, not off the line, not timed across a "
        "missing chapter) — these rows do NOT follow the "
        "lap you select; the Corners tab is the per-lap view. The total is your top 3 corners "
        "that cleared the evidence gate; corners that did not are listed below with the reason. "
        "Coaching ▸ Opportunities (or the panel's maximize button) shows this page full-window, "
        "where each row also carries where in the corner the time goes and a Jump to it.")
    assert cp._SCOPE_TOOLTIP == cp.scope_tooltip(3) == main_scope
    # Three ranked: the planted sweep's seed 2 at 10 laps (the demo, since the timing step, ranks C1
    # alone and says "your worst corner"); two: the populated rows with the rest held back (the
    # sweep's seed 3 at 10 laps ranked two until cool/coaching-reach-within-the-step ranked five).
    three = _sweep_sessions()["seed 2, 10 laps"]
    assert cp.OpportunitiesPanel(three).summary_label.toolTip().endswith(
        main_scope + " " + K.medians_note())
    demo_tip = cp.OpportunitiesPanel(_level_sessions()["demo"]).summary_label.toolTip()
    assert "The total is your worst corner that cleared" in demo_tip, demo_tip
    # Two: a real session ranking two corners, synthetic seed 3 at 10 laps with two of the sweep's
    # habits planted (C1, C3), as the report test's PROVISIONAL drive is.
    import tempfile

    from studio.session import Session
    with tempfile.TemporaryDirectory(prefix="coach_two_") as tmp:
        s2 = Session.load(_generate(os.path.join(tmp, "two"), 3, 10, _sweep_habits(10)[:2]).paths)
        assert [r.cid for r in K.shortlist(s2.coaching_opportunities())] == [1, 3]
        tip7 = cp.OpportunitiesPanel(s2).summary_label.toolTip()
    assert "The total is your top 2 corners that cleared" in tip7 and "top 3" not in tip7, tip7
    opp = _populated_opps()
    one = dataclasses.replace(opp, rows=[opp.rows[0]] + [dataclasses.replace(
        r, evidence=dataclasses.replace(r.evidence, abstain=K.ABSTAIN_SPREAD))
        for r in opp.rows[1:]])
    tip1 = _full_window_page(one).summary_label.toolTip()
    assert "The total is your worst corner that cleared" in tip1, tip1
    none = dataclasses.replace(opp, rows=[dataclasses.replace(
        r, evidence=dataclasses.replace(r.evidence, abstain=K.ABSTAIN_SPREAD)) for r in opp.rows])
    tip0 = _full_window_page(none).summary_label.toolTip()
    assert "No corner is ranked, so there is no total" in tip0, tip0
    assert "The total is" not in tip0, tip0
    print("ok scope hover: top 3 unchanged, top 2 / worst corner / no total where true")
    _close_pages()


def test_the_no_total_note_claims_only_the_rows_it_prints():
    """Release QA of 0.29.0: with nothing ranked, the scope note said "every corner is listed
    below/above with the reason it is not", but a corner losing under `DISPLAY_MIN_LOST_S` (it
    would print +0.00 s) is never a row — on the habit-free demo circuit 5 of its 7 corners are
    listed, C5 and C6 are not. The note may speak only for the rows it prints."""
    level = [s for s in _level_sessions().values()
             if not K.shortlist(s.coaching_opportunities()) and s.coaching_opportunities().enough]
    assert level, "no level session among the fixtures"
    short = 0
    for s in level:
        opps = s.coaching_opportunities()
        shown = K.shown_rows(opps)
        short += len(shown) < len(opps.rows)
        for page in (True, False):
            note = K.scope_note(page=page, n=0)
            assert "No corner is ranked, so there is no total" in note, note
            if len(shown) < len(opps.rows):
                assert "every corner" not in note, (len(shown), len(opps.rows), note)
    assert short, "no level fixture drops a sub-resolution row: the case is untested"
    print(f"ok no-total note: {len(level)} level session(s), {short} with an unprinted corner")


# --------------------------------------------------- W8: coaching says only what the page shows
def test_a_level_row_takes_no_phase_tail():
    """A level row's sentence says its passes are level, under the 0.07 s step; on main the demo's C7
    went on "— most of it on the apex" over thirds of 0.011 / 0.020 / 0.001 s, each under the step
    the same sentence quotes. Every surface prints this one sentence (`page_text` feeds the report
    and the debrief, `test_page_text_is_what_the_coaching_page_prints_on_the_demo` pins it to the
    page's cells). A row with any other reason keeps its tail, here over a third at the step."""
    # Since the timing step (cool/coaching-ranks-past-the-step) the demo's C7 (+0.03 s) is held
    # back, so its row prints the level sentence of the step — still with no phase tail.
    demo = _level_sessions()["demo"].coaching_opportunities()
    c7 = next(r for r in demo.rows if r.cid == 7)
    assert c7.reason.kind == K.REASON_LEVEL and c7.phases.dominant == K.PHASE_APEX, c7
    assert max(c7.phases.as_tuple()) < K.LEVEL_STEP_S, c7.phases
    held = ("Not ranked: your typical pass here is level with your best lap — 0.03 s, within "
            "timing precision (under 0.07 s).")
    assert K.reason_sentence(c7, reach=False) == held, K.reason_sentence(c7, reach=False)
    for directions in (None, _level_sessions()["demo"].coaching_brake_direction()):
        row = next(r for r in K.page_text(demo, directions).rows if r.cid == 7)
        assert row.reason == held, row.reason
    # A RANKED level-reason row (+0.30 s on every lap, a 0.02 s spread) over an apex-heavy third.
    corners, best, times, lap_times = _level_fixture([0.30] * 3, [0.05, 0.02, 0.02])
    opp = K.summarize(corners, list(range(len(lap_times))), lap_times, times, best,
                      sigmas_by_cid={c.cid: 0.03 for c in corners},
                      phases_by_cid={1: (0.011, 0.020, 0.001)})
    r1 = opp.rows[0]
    assert r1.evidence.ranked and r1.reason.kind == K.REASON_LEVEL, r1
    assert r1.phases.dominant == K.PHASE_APEX, r1.phases
    want = ("no one habit explains it: your passes here are level with each other "
            "(middle half spans 0.05 s, under 0.07 s)")
    assert K.reason_sentence(r1, reach=False) == want, K.reason_sentence(r1, reach=False)
    for name, s in _level_sessions().items():
        for r in s.coaching_opportunities().rows:
            if r.reason.kind == K.REASON_LEVEL:
                assert K.dominant_phase_clause(r) == "", (name, r.cid, r.phases)
    # Whatever the thirds, a level row names none of them.
    big_apex = K.PhaseLoss(entry=0.01, apex=0.30, exit=0.01)
    assert K.dominant_phase_clause(_opp_with(K.REASON_LEVEL, big_apex)) == ""
    # Another reason over a dominant third at the step keeps its tail, as before.
    at_step = K.PhaseLoss(entry=0.01, apex=K.LEVEL_STEP_S + 0.01, exit=0.01)
    apex = _opp_with(K.REASON_APEX, at_step, apex_speed_deficit=3.0)
    assert K.reason_sentence(apex).endswith("km/h) — most of it on the apex"), \
        K.reason_sentence(apex)
    spread = _opp_with(K.REASON_CONSISTENCY, at_step, sigma=0.2)
    assert K.dominant_phase_clause(spread) == " — most of it on the apex"
    print(f"ok level row: {want!r} with no phase tail; other reasons keep theirs")


def test_the_how_to_find_it_tip_promises_only_what_the_cell_prints():
    """The column hover still promised "the ESTIMATED brake-point line", retired from every row in L7
    (coaching_panel._reason_cell): the cell's second line is the measured braking direction."""
    tip = K.COLUMN_TIPS["How to find it"]
    assert "ESTIMATED" not in tip and "brake-point" not in tip, tip
    assert "MEASURED braking-direction line" in tip, tip
    d = K.BrakeDirection(cid=1, n_laps=36, rho=-0.5, p=0.001, family=4, p_holm=0.004)
    assert "went with quicker passes here" in K.brake_direction_line(d) and \
        "went with quicker passes here" in tip, tip
    # The line sits under a RANKED row only (`reason_text`), and the hover says so.
    assert "under a ranked row" in tip, tip
    # Review of #595: the debrief shows the same header over cells that never carry the line (on
    # the demo C1 separates "later": the page prints it, the debrief does not), so its hover
    # promises none — and the ordinary page's comes back when the debrief ends.
    _qapp()
    from studio.coaching_panel import _PANEL_COL_REASON, OpportunitiesPanel
    panel = OpportunitiesPanel(_level_sessions()["demo"])
    panel.resize(1400, 900)
    panel.show()
    for _ in range(6):
        _APP.processEvents()

    def hover_and_c1():
        head = panel.table.horizontalHeaderItem(_PANEL_COL_REASON)
        return head.toolTip(), panel.table.item(0, _PANEL_COL_REASON).text()

    page_tip, page_c1 = hover_and_c1()
    assert page_tip.endswith(tip) and "Braking later went with quicker passes" in page_c1, \
        (page_tip, page_c1)
    panel.set_debrief(True, None, [], False, saved=False)
    for _ in range(6):
        _APP.processEvents()
    deb_tip, deb_c1 = hover_and_c1()
    assert "Braking" not in deb_c1, deb_c1
    assert "braking" not in deb_tip.lower(), deb_tip
    assert deb_tip.endswith(K.REASON_TIP_DEBRIEF), deb_tip
    panel.set_debrief(False)
    for _ in range(6):
        _APP.processEvents()
    assert hover_and_c1()[0].endswith(tip), hover_and_c1()[0]
    print(f"ok tip: page {tip!r}; debrief {K.REASON_TIP_DEBRIEF!r}")


def test_the_theme_counts_the_headlines_corners():
    """Owner ruling 2026-11-18 (the DECISIONS §16 open item): the theme counts the corners the
    headline above it sums. The demo's page read "0.43 s across your top 3 corners" over "Apex speed
    is the common thread — 78% of the time your 4 ranked corners lose is in C1" (C1's +0.36 of the
    +0.46 s all 4 RANKED corners lose); it now reads 84 %, +0.36 of the headline's +0.43 s, and with
    one base the line no longer names it. The CLASSIFICATION moves with the numbers
    (`coaching.headline_theme`): a side or a cause chosen over every ranked row and printed as a
    share of three is two bases in one sentence. Each form, main's words → these (four ranked
    corners, three on the shortlist):

      cause, one corner    "78% of the time your 4 ranked corners lose is in C1." → "84% of that time …"
      cause, several       "80% of the time your 4 ranked corners lose is in C1, C2." → "89% of that time …"
      Most … execution     "Most of the time your 4 ranked corners lose is execution … 73% …" →
                           "Most of the time on offer is execution … 80% …"
      Most … pace          the same, pace: 73 % → 80 %
      split                "No single theme: of the time your 4 ranked corners lose, 46% … 54% …" →
                           "No single theme: 42% of the time on offer … 58% …"
      All of …             it never named a base (every corner on one side puts every counted one
                           there too).

    Review of #607 (P2): with a fourth ranked corner LISTED under the shortlist, "the time on offer"
    in the sentence reads as all of it, so there the sentence names the headline's base, "the time
    in your top 3 corners" (`test_the_sentence_names_its_base_when_more_is_ranked_than_summed`);
    the three rows alone, and the rows-less call, keep "the time on offer"."""
    # The subject: more ranked corners than the shortlist's three. The demo was it (its C4 fourth)
    # until the timing step held its C2, C7 and C4 back (cool/coaching-ranks-past-the-step); then the
    # planted sweep's seed 1 at 10 laps (four ranked), until cool/coaching-reach-within-the-step
    # ranked its planted C1 too and apex came to lead every row; then seed 4 at 10 laps, until the
    # one-off sizing (`Evidence.one_off_s`, #750 review) shrank its C1 and C5 and apex led every row
    # there too. Seed 3 at 6 laps is it now: C1, C5, C3 summed, C6 and C7 listed under them.
    s1 = _sweep_sessions()["seed 3, 6 laps"].coaching_opportunities()
    assert K.headline(s1).startswith("Whole session · 0.58 s across your top 3 corners"), \
        K.headline(s1)
    assert (len(s1.ranked_rows()), s1.theme.n_ranked, len(K.shortlist(s1))) == (5, 3, 3), \
        s1.theme
    sentence, acts = K.theme_lines(s1)
    assert sentence == ("No single theme: 78% of the time in your top 3 corners is in corners you "
                        "have already driven at this pace, 22% in corners you have rarely reached — "
                        "C1 sits on the line between the two."), sentence
    assert acts[0] == "Apex speed is the common thread — 62% of that time is in C1, C3.", acts[0]
    # The printed percentage is the shortlist's printed cells' ratio, the headline's 0.58 s.
    cause = [r for r in K.shortlist(s1) if r.cid in (1, 3)]
    assert (round(K.shown_total(cause), 2), round(K.shown_total(K.shortlist(s1)), 2)) == (0.36, 0.58)
    assert f"{K.shown_total(cause) / K.shown_total(K.shortlist(s1)):.0%}" == "62%"
    # `session_theme` itself still clusters every row it is given (the THEME tables' verdict):
    # over all five ranked rows apex falls under THEME_SHARE and no cause is named.
    assert K.session_theme(s1.rows).cause == K.REASON_NONE

    def rows(reaches, kinds, losses=(0.5, 0.3, 0.2, 0.1)):
        return [_ranked_row(i + 1, loss, 0.01, reach=reach, kind=kind, n_laps=40,
                            reach_laps=12 if reach == K.REACH_REPEAT else 2)
                for i, (reach, kind, loss) in enumerate(zip(reaches, kinds, losses, strict=False))]

    R, P, B, A = K.REACH_REPEAT, K.REACH_RARE, K.REASON_BRAKING, K.REASON_APEX
    cases = {   # name: (four ranked rows, biggest first; the sentence; the cause line)
        "execution, two cause corners": (
            rows([R, R, R, P], [A, A, B, B], (0.7, 0.1, 0.1, 0.1)),
            "All of the time on offer is in corners you have already driven at this pace: repeat "
            "it, no new speed needed.",
            "Apex speed is the common thread — 89% of that time is in C1, C2."),
        "execution, most": (
            rows([R, R, P, P], [A, A, B, B]),
            "Most of the time on offer is execution, not pace — 80% of it is in corners you have "
            "already driven at this pace.",
            "Apex speed is the common thread — 80% of that time is in C1, C2."),
        "pace, most": (
            rows([P, P, R, R], [B, B, B, A]),
            "Most of the time on offer is pace, not execution — 80% of it is in corners you have "
            "rarely been quick through.",
            "Braking is the common thread — 100% of that time is in C1, C2, C3."),
        "split": (
            rows([R, P, P, R], [B, B, B, B], (0.5, 0.4, 0.3, 0.1)),
            "No single theme: 42% of the time on offer is in corners you have already driven at "
            "this pace, 58% in corners you have rarely reached.",
            "Braking is the common thread — 100% of that time is in C1, C2, C3."),
        "all of it, one cause corner": (
            rows([R, R, R, R], [A, B, B, B], (0.8, 0.1, 0.05, 0.05)),
            "All of the time on offer is in corners you have already driven at this pace: repeat "
            "it, no new speed needed.",
            "Apex speed is the common thread — 84% of that time is in C1."),
    }
    for name, (four, sentence, cause) in cases.items():
        th = K.headline_theme(four)
        got = (K.theme_sentence(th, four), K.theme_actions(th, four)[0])
        # Four ranked and listed, three summed: the sentence names the headline's base.
        named = sentence.replace("the time on offer", "the time in your top 3 corners", 1)
        assert named != sentence and got == (named, cause), (name, got)
        assert "ranked corner" not in "".join(got) and "C4" not in "".join(got), (name, got)
        # Without the rows there is no shortlist to compare: the unrounded share, the unnamed base.
        assert K.theme_sentence(th) == sentence, (name, K.theme_sentence(th))
        # The fourth corner never reaches the theme: it is the three rows' own, and with the counts
        # equal every form is the unnamed one, byte for byte.
        three = four[:3]
        th3 = K.headline_theme(three)
        assert th3 == th and (K.theme_sentence(th3, three), K.theme_actions(th3, three)[0]) == \
            (sentence, cause), name
    # The classification is the shortlist's too: over all four the split above is a split at 46 %
    # and the "most" sides 73 %; seed 9 at 20 laps (below) names no cause where all four said apex.
    assert K.session_theme(cases["split"][0]).kind == K.THEME_SPLIT
    assert round(K.session_theme(cases["execution, most"][0]).share, 2) == 0.73
    # A ranked corner under the display floor is shown nowhere, so the theme does not count it.
    tiny = rows([R, R], [B, B], (0.5, 0.004))
    assert K.theme_actions(K.headline_theme(tiny), tiny)[0] == (
        "Braking is the common thread — 100% of that time is in C1.")
    print("ok theme base: the headline's shortlist, one base, no base named")


_THEME_SWEEP: dict = {}
# The recordings the theme sweep generates for itself, on top of the demo and `_sweep_sessions`
# (which other tests build anyway): seeds 1-12 at 14 and 20 laps, ~0.9 s each alone.
THEME_SEEDS = tuple((seed, laps) for seed in range(1, 13) for laps in (14, 20))
# The per-PR cut of THEME_SEEDS (all of them is `…_over_every_seed`, a slow registration,
# tests/_slow.py). The demo and the 16 `_sweep_sessions` already hold every branch the sweep reaches
# (each theme kind: execution, pace, split; a cause line and none; a shortlist that lists every
# ranked corner and one that does not, so the base named and not), read off the whole sweep on
# 2026-12-13; to them it adds the two sessions main got wrong (seed 8 at 14 laps named C4 and seed 9
# at 20 laps C3, each a fourth ranked corner) and seed 5 at 20 laps, the one that names a corner
# (C5) but prints no cause line.
THEME_SEEDS_PR = ((8, 14), (9, 20), (5, 20))


def _theme_sweep(seeds) -> dict:
    """name -> coaching rows: the demo, `_sweep_sessions` (8 seeds x 6/10 laps) and the synthetic
    `seeds` (seed, laps) — THEME_SEEDS: 12 seeds at 2 lap counts, 8 of them at 4. Only the rows are
    kept; each recording is generated once per process, whichever cut asked first."""
    import tempfile

    from studio.session import Session
    if "demo" not in _THEME_SWEEP:
        _THEME_SWEEP["demo"] = list(_level_sessions()["demo"].coaching_opportunities().rows)
        for name, s in _sweep_sessions().items():
            _THEME_SWEEP[name] = list(s.coaching_opportunities().rows)
    wanted = [f"seed {seed}, {laps} laps" for seed, laps in seeds]
    with tempfile.TemporaryDirectory(prefix="theme_sweep_") as tmp:
        for (seed, laps), name in zip(seeds, wanted, strict=True):
            if name not in _THEME_SWEEP:
                rec = _generate(os.path.join(tmp, f"s{seed}_l{laps}"), seed, laps,
                                _sweep_habits(laps))
                _THEME_SWEEP[name] = list(Session.load(rec.paths).coaching_opportunities().rows)
    return {n: _THEME_SWEEP[n] for n in ("demo", *_sweep_sessions(), *wanted)}


def test_every_corner_the_theme_names_is_on_the_headlines_shortlist():
    """The sweep on THEME_SEEDS_PR (the per-PR cut, which holds each branch of the whole sweep):
    see `_theme_names_the_shortlist`."""
    _theme_names_the_shortlist(THEME_SEEDS_PR)


def test_every_corner_the_theme_names_is_on_the_headlines_shortlist_over_every_seed():
    """The whole sweep, 41 sessions (~20 s alone, 2026-12-13, nearly all of it generating 24
    recordings): one assertion over the seeds, so a slow registration (tests/_slow.py)."""
    _theme_names_the_shortlist(THEME_SEEDS)


def _theme_names_the_shortlist(seeds):
    """The sweep behind the ruling: on every session, every corner the theme sentence and its cause
    line name is on the headline's shortlist (the top 3 ranked rows that print, taken here by the
    rule's own words, not through `coaching.shortlist`), and every percentage is the ratio of the
    shortlist's printed cells or the guard's unrounded fallback (`_check_printed_shares`). On main
    seed 8 at 14 laps named C4 and seed 9 at 20 laps C3, each a fourth ranked corner; seed 9 at 20
    laps now names no cause (apex is 61 % of its 4 ranked corners and under 60 % of its top 3)."""
    sweep = _theme_sweep(seeds)
    off, fell, longer = [], 0, 0
    for name, rows in sweep.items():
        short = [r for r in rows if r.evidence.ranked and round(r.time_lost, 2) > 0][:3]
        longer += sum(r.evidence.ranked for r in rows) > len(short)
        th = K.headline_theme(rows)
        assert {r.cid for r in short} == {r.cid for r in K.shortlist_of(rows)}, name
        assert set(th.cause_cids) <= {r.cid for r in short}, (name, th)
        said = K.theme_sentence(th, rows)
        acts = K.theme_actions(th, rows)
        cause = acts[0] if acts and "common thread" in acts[0] else ""
        # A ranked corner listed under the shortlist: the sentence names the headline's base.
        listed = sum(r.evidence.ranked and round(r.time_lost, 2) > 0 for r in rows)
        assert not said or ("the time on offer" in said) == (listed <= len(short)), (name, said)
        named = {int(c) for c in re.findall(r"\bC(\d+)", said + " " + cause)}
        if not named <= {r.cid for r in short}:
            off.append((name, said, cause))
        fell += _check_printed_shares(rows)
    assert not off, off
    assert len(sweep) == 17 + len(seeds) and longer >= 5, (len(sweep), longer)
    # The classification is the shortlist's: the planted seed 3 at 6 laps names apex over its top 3
    # (C1, C3) where all five ranked rows name no cause. (Seed 1 and then seed 4 at 10 laps were this
    # subject until the reach rule and its one-off sizing moved them; habit-free seed 9 at 20 laps,
    # the other way round, until the timing step held its corners back.)
    s1 = sweep["seed 3, 6 laps"]
    assert K.theme_actions(K.headline_theme(s1), s1)[0] == (
        "Apex speed is the common thread — 62% of that time is in C1, C3.")
    assert K.session_theme(s1).cause == K.REASON_NONE
    print(f"ok theme sweep: {len(sweep)} sessions, {longer} ranking more than the shortlist, "
          f"{fell} share(s) on the guard's fallback")


def test_the_sentence_names_its_base_when_more_is_ranked_than_summed():
    """Review of #607 (P2). The page and the report list every ranked corner, and the headline sums
    the top 3; "All of the time on offer is in corners you have already driven at this pace" then
    read as an absolute above a fourth ranked corner that is pace work. Rows R R R P at
    0.7/0.1/0.1/0.1 printed it with C4 (a pace corner) listed underneath; R R R P P at
    0.3/0.2/0.2/0.15/0.15 printed it — "repeat it, no new speed needed" — with 30 % of the ranked
    time in pace corners. When more corners are ranked and listed than the shortlist holds, every
    sentence form names the headline's base in its words; with the counts equal, today's bytes.
    Before → after (four or five ranked corners, three summed):

      All of …     "All of the time on offer is in corners …" →
                   "All of the time in your top 3 corners is in corners …"
      Most of …    "Most of the time on offer is execution, not pace — 80% of it …" →
                   "Most of the time in your top 3 corners is execution, not pace — 80% of it …"
      split        "No single theme: 42% of the time on offer is in …" →
                   "No single theme: 42% of the time in your top 3 corners is in …"

    The cause line's "that time" follows the sentence and is unchanged."""
    def rows(reaches, losses):
        return [_ranked_row(i + 1, loss, 0.01, reach=reach, kind=K.REASON_BRAKING, n_laps=40,
                            reach_laps=12 if reach == K.REACH_REPEAT else 2)
                for i, (reach, loss) in enumerate(zip(reaches, losses, strict=True))]

    R, P = K.REACH_REPEAT, K.REACH_RARE
    all_of = ("All of the time in your top 3 corners is in corners you have already driven at "
              "this pace: repeat it, no new speed needed.")
    cases = {
        "C4, a pace corner, listed under three execution ones": (
            rows([R, R, R, P], (0.7, 0.1, 0.1, 0.1)), all_of),
        "30 % of the ranked time in pace corners": (
            rows([R, R, R, P, P], (0.3, 0.2, 0.2, 0.15, 0.15)), all_of),
        "all of it pace": (
            rows([P, P, P, R], (0.7, 0.1, 0.1, 0.1)),
            "All of the time in your top 3 corners is in corners you have rarely been quick "
            "through: it needs new speed, not repetition."),
        "most, execution": (
            rows([R, R, P, P], (0.5, 0.3, 0.2, 0.1)),
            "Most of the time in your top 3 corners is execution, not pace — 80% of it is in "
            "corners you have already driven at this pace."),
        "most, pace": (
            rows([P, P, R, R], (0.5, 0.3, 0.2, 0.1)),
            "Most of the time in your top 3 corners is pace, not execution — 80% of it is in "
            "corners you have rarely been quick through."),
        "split": (
            rows([R, P, P, R], (0.5, 0.4, 0.3, 0.1)),
            "No single theme: 42% of the time in your top 3 corners is in corners you have "
            "already driven at this pace, 58% in corners you have rarely reached."),
    }
    for name, (ranked, want) in cases.items():
        said = K.theme_sentence(K.headline_theme(ranked), ranked)
        assert said == want, (name, said)
        assert "the time on offer" not in said, (name, said)
        # The same three corners alone: the counts are equal, and the sentence is today's.
        three = ranked[:3]
        alone = K.theme_sentence(K.headline_theme(three), three)
        assert alone == want.replace("the time in your top 3 corners", "the time on offer"), \
            (name, alone)
    # A ranked corner under the display floor is listed nowhere, so it is not "more ranked".
    tiny = rows([R, R, R, P], (0.5, 0.3, 0.2, 0.004))
    assert K.theme_sentence(K.headline_theme(tiny), tiny).startswith("All of the time on offer")
    print("ok theme base: named as the headline's top 3 when more is ranked and listed")


def test_a_tied_corner_that_prints_nothing_is_not_named():
    """Review of #607 (P3). Synthetic seed 5 at 6 laps said "Start with C3 or C1: +0.01 s and
    +0.00 s sit closer together …": C1 ties with C3 on the spread test, but at +0.003 s it is under
    the display floor (`DISPLAY_MIN_LOST_S`) and shown on no surface. A tied corner that prints
    +0.00 s is not named; the tie test itself is unchanged. The lap card asks the same
    `lead_ties`, so its opportunity there is C3 alone, as on the page."""
    # Since the timing step (cool/coaching-ranks-past-the-step) a corner that prints +0.00 s can no
    # longer be ranked from real laps at all: it is held back as level, so no session can tie it.
    # Seed 5 at 6 laps, habit-free (C3 +0.01 s, C1 +0.003 s), ranked neither; the sweeps' sessions
    # hold every sub-floor corner back.
    for name, s in _sweep_sessions().items():
        for r in s.coaching_opportunities().rows:
            if r.time_lost < K.DISPLAY_MIN_LOST_S:
                assert not r.evidence.ranked, (name, r.cid, r.time_lost, r.evidence)
    # `lead_ties`' own floor still holds for rows built without the gate (constructed here).
    rows = [_ranked_row(3, 0.0100, 0.05, n_laps=6, reach_laps=2),
            _ranked_row(1, 0.0030, 0.05, n_laps=6, reach_laps=2)]
    assert abs(rows[0].time_lost - rows[1].time_lost) < K._tie_margin(rows[0], rows[1])
    assert [r.cid for r in K.lead_ties(rows, 3)] == [3]
    print("ok sub-floor tie: no real sub-floor corner ranks; lead_ties drops a constructed one")

# --------------------------------------------- a row's Compare: see the loss the row names
# cool/compare-at-corner. Seeing a row's "+0.36 s" took ~10 actions: Jump put the best lap alone at
# the corner, C compared the two FASTEST laps (0.008 s apart at the demo's C1) and the typical pass
# never appeared. A ranked row's Compare puts the corner's typical pass beside the best lap's.
def _widget_count() -> int:
    """Live widgets once every deferred delete has run (processEvents alone never runs them)."""
    from PySide6.QtCore import QCoreApplication, QEvent
    from PySide6.QtWidgets import QApplication
    for _ in range(3):
        QCoreApplication.sendPostedEvents(None, QEvent.DeferredDelete)
        QCoreApplication.processEvents()
    return len(QApplication.allWidgets())


_SWEEP_SESSIONS: dict = {}


def _sweep_sessions() -> dict:
    """Synthetic recordings of the demo circuit, 8 seeds x 2 lap counts, generated once per process
    (their TemporaryDirectory kept alive with them: sessions read their files lazily)."""
    if not _SWEEP_SESSIONS:
        import tempfile

        from studio.session import Session
        tmp = tempfile.TemporaryDirectory(prefix="coach_sweep_")
        _SWEEP_SESSIONS["_tmp"] = tmp
        for seed in range(1, 9):
            for laps in (6, 10):
                rec = _generate(os.path.join(tmp.name, f"s{seed}_l{laps}"), seed, laps,
                                _sweep_habits(laps))
                _SWEEP_SESSIONS[f"seed {seed}, {laps} laps"] = Session.load(rec.paths)
    return {k: v for k, v in _SWEEP_SESSIONS.items() if not k.startswith("_")}


def test_a_rows_compare_says_the_rows_own_time_lost():
    """PR #601 review (P1): the status a row's Compare posts named "+0.04 s" beside a row that
    reads "+0.03 s" — round(median) − round(best) where the row prints the median of (t − best)
    rounded once — on 29 of 88 ranked rows of synthetic seeds 1-8. The status now carries the
    row's OWN printed figure, as the loss through the corner. Swept over every enabled Compare the
    page builds, through the signal it emits, on 8 seeds x 2 lap counts plus the demo."""
    from studio import coaching_panel as cp
    from studio.coaching_panel import OpportunitiesPanel
    sessions = {**_sweep_sessions(), "demo": _level_sessions()["demo"]}
    checked, bad = 0, []
    for name, s in sessions.items():
        page = OpportunitiesPanel(s)
        got: list = []
        page.compare_requested.connect(lambda *a, into=got: into.append(a))
        for opp in page._all_rows:
            btn = page._cmp_button(opp)
            if not btn.isEnabled():
                continue
            got.clear()
            btn.click()
            assert len(got) == 1, (name, opp.cid, got)
            status = cp.compare_status(*got[0])
            figure = re.findall(r"[+\u2212-]\d+\.\d\d s", status)[-1]
            checked += 1
            if figure != K.lost_text(opp):
                bad.append(f"{name} C{opp.cid}: status {figure} vs row {K.lost_text(opp)}")
        page.deleteLater()
    assert not bad, f"{len(bad)} of {checked} rows:\n" + "\n".join(bad)
    assert checked >= 20, checked
    print(f"ok status = row Time lost on all {checked} enabled Compares of {len(sessions)} sessions")


def test_a_sized_rows_compare_says_what_its_figure_is_measured_from():
    """0.30.0 release QA: a row ranked only through the next-pass step prints its loss to the
    SECOND-quickest pass (#750, `Evidence.one_off_s`), but its Compare puts the best lap's pass in
    pane B. On a synthetic session (seed 52, C4 planted with one clean lap) the status read "lap 10
    3.06 s vs lap 5 2.85 s (best lap) … typical loss through C4: +0.12 s" and the hero counted
    "Δbest +0.21 s since C4 entry" at the exit: 0.09 s apart, past the step, with no word saying
    why. The status now names the baseline, as the row does; every other row's is unchanged."""
    from studio import coaching_panel as cp
    from studio.coaching_panel import OpportunitiesPanel

    def opp(gap):
        ev = K.Evidence(n_laps=9, reach_laps=1, reach=K.REACH_RARE, iqr=0.02, abstain="",
                        one_off_s=gap)
        return K.Opportunity(cid=4, direction=1, time_lost=0.12, entry_dist=0.0,
                             reason=K.Reason(K.REASON_APEX, 0.1, 3.0, 0.0, 0.0, 0.1), evidence=ev)
    assert K.compare_lost_text(opp(0.0)) == K.lost_text(opp(0.0)) == "+0.12 s"
    for gap in (0.094, 0.04):     # past the step or under it: the row's clause says which
        assert K.compare_lost_text(opp(gap)) == "+0.12 s to your second-quickest", gap
    # Through the page's own Compare buttons: a sized row emits the named figure, the rest the row's.
    sized = plain = 0
    for name, s in _sweep_sessions().items():
        page = OpportunitiesPanel(s)
        got: list = []
        page.compare_requested.connect(lambda *a, into=got: into.append(a))
        for o in page._all_rows:
            btn = page._cmp_button(o)
            if not btn.isEnabled():
                continue
            got.clear()
            btn.click()
            status = cp.compare_status(*got[0])
            if o.evidence.one_off_s > 0.0:
                sized += 1
                assert status.endswith(K.compare_lost_text(o)) and "second-quickest" in status, (
                    name, o.cid, status)
            else:
                plain += 1
                assert status.endswith(f"typical loss through C{o.cid}: {K.lost_text(o)}"), status
        page.deleteLater()
    assert sized >= 1 and plain >= 10, (sized, plain)
    print(f"ok a sized row's Compare names its baseline ({sized} sized, {plain} plain rows)")


def _land_compare_at_c1(v, s, button, typical: int = 3, status: str | None = None) -> float:
    """Click `button` on the demo's window; the compare it lands must be the one C1's row
    names (lap 4's typical pass vs lap 13's, both panes at their own C1 entry, the charts on
    C1, C1 ringed, the status naming both passes). Returns the click's cost in ms. `typical` is
    the typical pass's lap id and `status` the status line, for a recording other than the demo
    (`status` None leaves the demo's)."""
    import time

    from test_debrief_landing import _settle
    c, best = v.compare, s.best_lap_id()
    seeks, notices = [], []
    real_seek = v.video.seek_pane
    v.video.seek_pane = lambda side, sec: (seeks.append((side, sec)),
                                           real_seek(side, sec))
    v.statusNotice.connect(notices.append)
    try:
        t0 = time.perf_counter()
        button.click()
        took = 1000 * (time.perf_counter() - t0)
        _settle(0.2)
    finally:
        v.video.seek_pane = real_seek
        v.statusNotice.disconnect(notices.append)
    assert c.active and not c.cross and (c.lap_a, c.lap_b) == (typical, best), (
        c.lap_a, c.lap_b)
    assert getattr(v, "_maximized_panel", None) is None, "the grid is back"
    entry = {side: s.corners.corner_entry_media_time(lap, 1)
             for side, lap in ((0, typical), (1, best))}
    assert {side: sec for side, sec in seeks} == entry, (seeks, entry)
    x0, x1 = s.corner_plot_window(1, v.plots.axis_mode())
    lo, hi = v.plots.p_speed.getViewBox().viewRange()[0]
    pad = x1 - x0
    assert lo <= x0 and hi >= x1 and lo >= x0 - pad - 1e-6 and hi <= x1 + pad + 1e-6, (
        lo, hi, x0, x1)
    assert v.map.pinned_corner() == "C1"
    assert notices[-1] == status or status is None and notices[-1] == (
        "C1 · lap 4 3.39 s vs lap 13 3.02 s (best lap) as timed — lap 4's is your typical pass "
        "here (median of 14: 3.38 s); typical loss through C1: +0.36 s · C or Esc: back to one "
        "video"), notices
    assert "median lap" not in notices[-1]
    return took


def test_a_rows_compare_shows_the_typical_pass_against_the_best_lap_at_the_corner():
    """The published demo in the real window, offscreen: the debrief's row Compares too; the C
    key's pair is unchanged; a ranked row's Compare pins (lap 4, the typical C1 pass; lap 13, the
    best lap), seeks each pane to its own entry to C1, frames the charts on C1 as N frames a loss,
    rings C1 and names both passes; its figures reconcile with the row; it ends a race; a lap pick
    leaves it; and 20 activations leave no widget behind."""
    import tempfile

    from test_debrief_landing import _fresh_app_support, _open, _settle

    from studio import coaching_panel as cp
    from studio import sidecar
    from studio import stats as S
    from studio.app import StudioWindow
    from studio.dev import make_demo as md
    saved = sidecar.save
    sidecar.save = lambda *a, **k: None
    with tempfile.TemporaryDirectory(prefix="coach_cmp_") as folder, _fresh_app_support():
        path = os.path.join(folder, "demo", "GX019001.MP4")
        md.make(path, render=False)
        win = StudioWindow([])
        win.resize(1440, 900)
        win.show()
        try:
            _open(win, path)
            v, s = win.view, win.session
            page, t = v.opportunities, v.opportunities.table
            # THE DEBRIEF'S RANKED ROW OFFERS THE SAME COMPARE (corner-first, so RUL-7 does not
            # keep it off: coordinator ruling, wave 27): its own column beside Jump, and its click
            # lands what the docked row's lands, on the docked Coaching page whose row says why.
            assert page.is_debrief() and t.rowCount() >= 1
            assert not t.isColumnHidden(cp._PANEL_COL_CMP)
            assert not t.isColumnHidden(cp._PANEL_COL_GO)
            _land_compare_at_c1(v, s, t.cellWidget(0, cp._PANEL_COL_CMP))
            assert not page.is_debrief() and v.tab_bar.currentIndex() == 3
            win.toggle_compare()
            _open(win, path)
            win._escape_out()
            v, s = win.view, win.session                 # a load builds a new view
            page, t = v.opportunities, v.opportunities.table
            c, best = v.compare, s.best_lap_id()
            assert best == 12, best                       # lap 13
            # THE C KEY'S PAIR IS TODAY'S: the playhead's lap (else the selection) against the best.
            def c_key_pair():
                valid = s.valid_lap_ids()
                a = s.lap_at_time(v._playback.applied_t or 0.0)
                if a not in valid:
                    a = ([i for i in v.plots.selected_lap_ids() if i in valid] or [best])[0]
                if a == best:     # then the next-fastest lap
                    return a, sorted((i for i in valid if i != a), key=s.lap_time)[0]
                return a, best

            want = c_key_pair()
            win.toggle_compare()
            assert c.active and (c.lap_a, c.lap_b) == want, (c.lap_a, c.lap_b, want)
            win.toggle_compare()
            assert not c.active

            v.select_lap_tab(3)
            v.show_coaching_maximized()
            _settle(0.3)
            assert not page.is_debrief() and not t.isColumnHidden(cp._PANEL_COL_CMP)
            rows = page._all_rows[:t.rowCount()]
            assert rows[0].cid == 1 and rows[0].evidence.ranked
            for r, opp in enumerate(rows):
                b = t.cellWidget(r, cp._PANEL_COL_CMP)
                assert b.text() == "Compare" and b.accessibleName() == f"Compare at C{opp.cid}"
                assert b.isEnabled() == opp.evidence.ranked, (opp.cid, b.toolTip())
            btn = t.cellWidget(0, cp._PANEL_COL_CMP)
            tp = s.typical_passes()[1]
            assert "not your median lap" in btn.toolTip(), btn.toolTip()
            # ...and the held gap after the exit is as timed, uncoloured (DECISIONS §21)
            assert cp.COMPARE_HELD_AS_TIMED in btn.toolTip(), btn.toolTip()

            # RECONCILED WITH THE ROW: 14 passes, whose middle two are lap 5's 3.37 and lap 4's
            # 3.39 around a typical of 3.38; lap 4 is the lower of the tie. The typical less the
            # best lap's pass, as printed, is the row's Time lost; lap 4's own pass is 0.01 more,
            # because it is one of the two passes the median sits between, not the median.
            assert (tp.lap_id, tp.n, tp.best_lap_id) == (3, 14, best), tp
            assert [f"{x:.2f}" for x in (tp.pass_s, tp.typical_s, tp.best_pass_s)] == [
                "3.39", "3.38", "3.02"], tp
            assert K.lost_text(rows[0]) == "+0.36 s"
            assert S.printed_gap_s(tp.typical_s, tp.best_pass_s) == 0.36   # agrees here, not always
            assert S.printed_gap_s(tp.pass_s, tp.best_pass_s) == 0.37

            def activate_and_check(button) -> float:
                return _land_compare_at_c1(v, s, button)

            took_ms = activate_and_check(btn)
            win.toggle_compare()
            assert not c.active

            # DOCKED: the default 1440x900 page (515 px) affords no Jump, so no Compare — as on
            # main. Widened to a docked width that shows Jump (640 px of the 1440), the C1 row's
            # Compare sits under its Jump, visible, enabled, after it in the tab order, and lands
            # the same compare; the rows keep their height.
            v.select_lap_tab(3)
            _settle(0.2)
            assert t.isColumnHidden(cp._PANEL_COL_GO) and t.isColumnHidden(cp._PANEL_COL_CMP)
            v._main_splitter.setSizes([640, 800])
            _settle(0.3)
            assert not t.isColumnHidden(cp._PANEL_COL_GO) and t.isColumnHidden(cp._PANEL_COL_CMP)
            cell = t.cellWidget(0, cp._PANEL_COL_GO)
            under = cell.compare
            assert cell.is_stacked() and under.isVisible() and under.isEnabled(), cell
            assert under.accessibleName() == "Compare at C1" and "not your median lap" in (
                under.toolTip())
            assert cell.jump.nextInFocusChain() is under
            assert cell.jump.geometry().bottom() < under.geometry().top()
            assert min(t.rowHeight(r) for r in range(t.rowCount())) >= cp.STACKED_ROW_PX
            activate_and_check(under)

            # A LAP PICK LEAVES IT, as it leaves any compare; the C key then makes today's pair.
            v.table.select([5])
            v._on_laps_selected([5])
            assert not c.active
            want = c_key_pair()
            win.toggle_compare()
            assert c.active and (c.lap_a, c.lap_b) == want, (c.lap_a, c.lap_b, want)
            win.toggle_compare()

            # A RACE ENDS FIRST, the gate C's own compareToggled applies.
            assert v.start_lap_race() and v.is_racing()
            assert v.compare_at_corner(tp, K.lost_text(rows[0])) and not v.is_racing() and c.active

            # 20 activations, from the grid (the page's Compare is off screen there but its widget
            # is the same), add no widget: each compare tears the last one's panes down.
            before = _widget_count()
            for _ in range(20):
                t.cellWidget(0, cp._PANEL_COL_CMP).click()
                _settle(0.02)
            assert _widget_count() == before and c.active and (c.lap_a, c.lap_b) == (3, best)
            win.toggle_compare()
            print(f"ok row compare: lap 4 3.39 vs lap 13 3.02 at C1, typical 3.38, +0.36 s; "
                  f"{took_ms:.0f} ms from the full-window page, {before} widgets after 20")
        finally:
            sidecar.save = saved
            win.close()
            win.deleteLater()
            _APP.processEvents()


# THE SWITCH's widths, 500-639 px of the docked tab. The per-PR cut checks every SWITCH_STEP-th
# width and then EVERY width between two checked ones that disagree: the pair and the row's Jump
# trade places once, so a band where both or neither show at the threshold lies inside that
# interval or under a checked width — caught either way. Only a glitch that shows and goes again
# between two checked widths on the same side would slip it; every width is
# `…_at_every_width`, a slow registration (tests/_slow.py).
SWITCH_WIDTHS = range(500, 640)
SWITCH_STEP = 10


def _switch_cut(check) -> None:
    """`check(w)` (the state at width w, asserted) at every SWITCH_STEP-th width and the last, then
    at every width inside each interval whose two ends disagree."""
    coarse = [*SWITCH_WIDTHS[::SWITCH_STEP], SWITCH_WIDTHS[-1]]
    states = [check(w) for w in coarse]
    for k in range(1, len(coarse)):
        if states[k - 1] != states[k]:
            for w in range(coarse[k - 1] + 1, coarse[k]):
                check(w)


def _switch_all(check) -> None:
    for w in SWITCH_WIDTHS:
        check(w)


def test_the_docked_page_jumps_and_compares_without_widening():
    """The journey below with the per-PR cut of its width sweep (`_switch_cut`)."""
    _docked_page(_switch_cut)


def test_the_docked_page_jumps_and_compares_without_widening_at_every_width():
    """The same journey checking THE SWITCH at every one of SWITCH_WIDTHS (~6 s of its ~11 s alone,
    2026-12-13): one assertion swept over the widths, so a slow registration (tests/_slow.py)."""
    _docked_page(_switch_all)


def _docked_page(sweep_switch):
    """Wave 10, design 1A (owner-approved 2026-11-18, Q1 (a)), on the demo circuit (three planted habits) in the real
    window, offscreen. At 1280x800 the docked Coaching tab (508 px) gives no row its Jump or
    Compare; on main the page offered neither without a widen or a maximize. Now the focus list's
    line carries "Jump to C1" (the one primary) and "Compare C1", nothing selected for the driver:
    each lands exactly what C1's own row button lands; picking the C2 row re-aims both; Return in
    the table is the Jump; the debrief has no pair; at 1440x900 the list keeps to its chip and one
    click shows it whole; a pixel sweep of the tab's width never shows the pair beside a row's
    Jump, nor neither; and 30 activations leave no widget behind."""
    import tempfile

    from PySide6.QtCore import Qt
    from PySide6.QtTest import QTest
    from test_debrief_landing import _fresh_app_support, _open, _settle

    from studio import coaching_panel as cp
    from studio import sidecar
    from studio.app import StudioWindow
    from studio.dev import make_demo as md
    saved = sidecar.save
    sidecar.save = lambda *a, **k: None
    with tempfile.TemporaryDirectory(prefix="coach_pair_") as folder, _fresh_app_support():
        path = os.path.join(folder, "demo", "GX019001.MP4")
        # The demo's circuit with THREE planted habits (`test_debrief_landing.three_habits`):
        # since Coaching ranks only past the timing step the demo itself ranks C1 alone, and this
        # page needs a second ranked row to pick.
        from test_debrief_landing import three_habits

        from studio.dev import synth_gopro as sg
        rec = sg.generate(os.path.join(folder, "gen"), md.DEMO_SEED, md.DEMO_LAPS, chapters=1,
                          origin=md.DEMO_ORIGIN, habit=three_habits())
        os.makedirs(os.path.dirname(path))
        os.replace(rec.paths[0], path)
        win = StudioWindow([])
        win.resize(1280, 800)
        win.show()
        try:
            _open(win, path)
            v, s = win.view, win.session
            page, t = v.opportunities, v.opportunities.table
            jump, cmp_ = page.jump_button, page.compare_button
            # THE DEBRIEF IS UNCHANGED: its rows carry their Jumps; the line carries no pair.
            assert page.is_debrief() and not t.isColumnHidden(cp._PANEL_COL_GO)
            assert not jump.isVisibleTo(page) and not cmp_.isVisibleTo(page)
            # ...and Return on its table jumps nowhere: the debrief gains no key either.
            debrief_jumps = []
            page.jump_requested.connect(lambda cid, d: debrief_jumps.append(cid))
            t.setFocus()
            QTest.keyClick(t, Qt.Key_Return)
            _settle(0.1)
            assert debrief_jumps == [] and page.is_debrief(), debrief_jumps
            win._escape_out()
            _settle(0.3)
            v.select_lap_tab(3)
            _settle(0.4)
            best = s.best_lap_id()

            def whole_rows() -> int:
                vp = t.viewport().height()
                return sum(1 for r in range(min(cp.PANEL_TOP_N, t.rowCount()))
                           if 0 <= t.rowViewportPosition(r)
                           and t.rowViewportPosition(r) + t.rowHeight(r) <= vp)

            def back_to_page():
                if c.active:
                    win.toggle_compare()
                v.select_lap_tab(3)
                _settle(0.3)

            # DOCKED, 1280x800: no row action, the pair on the chip's line, aimed at C1.
            c = v.compare
            # The column's own width (`LAP_COLUMN_MIN_W`, 508 px), not this recording's: the
            # headline strip rounds its reserve once (this recording opened 499 px when its
            # headline's advance ended in .34 where the demo's ended in .64) and reserves a
            # three-digit lap count whatever the session's (tests/test_lap_column_width.py).
            assert page.width() == 508 and t.isColumnHidden(cp._PANEL_COL_GO), page.width()
            assert jump.isVisible() and cmp_.isVisible() and jump.isEnabled() and cmp_.isEnabled()
            assert (jump.text(), cmp_.text()) == ("Jump to C1", "Compare C1")
            assert (jump.accessibleName(), cmp_.accessibleName()) == ("Jump to C1", "Compare at C1")
            assert jump.property("variant") == "primary"
            assert page.focus_line.isVisible() and page.focus_line.text() == (
                "Focus list: C1 · C5 · C6")
            assert page.focus_line.geometry().right() < jump.geometry().left()
            assert not t.selectionModel().selectedRows() and v.map.pinned_corner() is None, (
                "nothing is selected, and nothing ringed, on the driver's behalf")
            assert whole_rows() == cp.PANEL_TOP_N, whole_rows()
            assert cmp_.toolTip() == t.cellWidget(0, cp._PANEL_COL_CMP).toolTip()

            # JUMP lands what C1's own Jump lands: the same emission, the best lap at C1's entry,
            # C1 ringed, the Corners page.
            jumps = []
            page.jump_requested.connect(lambda cid, d: jumps.append((cid, d)))
            seeks = []
            real_seek = v.video.seek
            v.video.seek = lambda sec: (seeks.append(sec), real_seek(sec))
            try:
                for button in (jump, t.cellWidget(0, cp._PANEL_COL_GO).jump):
                    v.map.highlight_corner(None)
                    button.click()
                    _settle(0.2)
                    assert v.map.pinned_corner() == "C1" and v.tab_bar.currentIndex() == 1
                    assert seeks[-1] == s.corners.corner_entry_media_time(best, 1), seeks
                    back_to_page()
            finally:
                v.video.seek = real_seek
            assert jumps[0] == jumps[1] and jumps[0][0] == 1, jumps

            # COMPARE lands what C1's own Compare lands (the v0.14.0 assertions, reused).
            compares = []
            page.compare_requested.connect(lambda tp, lost: compares.append((tp, lost)))
            # This recording's C1 compare: lap 5's typical pass against the best lap's.
            at_c1 = {"typical": 4, "status": (
                "C1 · lap 5 3.45 s vs lap 13 3.07 s (best lap) as timed — lap 5's is your typical "
                "pass here (median of 14: 3.46 s); typical loss through C1: +0.39 s · C or Esc: "
                "back to one video")}
            took_ms = _land_compare_at_c1(v, s, cmp_, **at_c1)
            back_to_page()
            _land_compare_at_c1(v, s, t.cellWidget(0, cp._PANEL_COL_CMP), **at_c1)
            back_to_page()
            assert compares[0] == compares[1], compares

            # PICKING THE C5 ROW re-aims both, and Return in the table is its Jump.
            t.selectRow(1)
            _settle(0.1)
            assert (jump.text(), cmp_.text()) == ("Jump to C5", "Compare C5")
            assert cmp_.accessibleName() == "Compare at C5"
            assert cmp_.toolTip() == t.cellWidget(1, cp._PANEL_COL_CMP).toolTip()
            jumps.clear()
            compares.clear()
            jump.click()
            back_to_page()
            t.cellWidget(1, cp._PANEL_COL_GO).jump.click()
            back_to_page()
            t.setFocus()
            QTest.keyClick(t, Qt.Key_Return)
            back_to_page()
            assert len(jumps) == 3 and len(set(jumps)) == 1 and jumps[0][0] == 5, jumps
            cmp_.click()
            back_to_page()
            t.cellWidget(1, cp._PANEL_COL_CMP).click()
            back_to_page()
            assert len(compares) == 2 and compares[0] == compares[1], compares
            assert compares[0][0].cid == 5, compares
            t.clearSelection()
            _settle(0.1)
            assert jump.text() == "Jump to C1", "an empty selection aims the pair back at the top"

            # 1440x900 (Q1 (a)): the list keeps to its chip while the pair is up; one click on
            # the chip shows it whole, full-window, where the rows carry their own and the pair
            # is gone.
            win.resize(1440, 900)     # a resize keeps the grid's proportions: put the 1440x900
            _settle(0.3)              # default's 515 px tab back (as a fresh window lays it out)
            total = sum(v._main_splitter.sizes())
            v._main_splitter.setSizes([515, total - 515])
            _settle(0.5)
            assert page.width() == 515 and jump.isVisible(), page.width()
            assert page.focus_block.isHidden() and page.focus_line.isVisible()
            assert whole_rows() == cp.PANEL_TOP_N, whole_rows()
            page.focus_line.click()
            _settle(0.4)
            assert not page.focus_block.isHidden() and not jump.isVisible()
            assert not t.isColumnHidden(cp._PANEL_COL_CMP)
            v._toggle_panel_maximized(v._table_panel)
            _settle(0.4)
            assert jump.isVisible()

            # THE SWITCH, pixel by pixel across the threshold: never both, never neither.
            seen = {True: 0, False: 0}

            def check(w):
                v._main_splitter.setSizes([w, total - w])
                for _ in range(6):
                    _APP.processEvents()
                pair, go = jump.isVisibleTo(page), not t.isColumnHidden(cp._PANEL_COL_GO)
                assert pair != go and cmp_.isVisibleTo(page) == pair, (page.width(), pair, go)
                seen[pair] += 1
                return pair
            sweep_switch(check)
            assert seen[True] and seen[False], seen
            v._main_splitter.setSizes([515, total - 515])
            _settle(0.3)

            # 30 activations of the pair add no widget (each compare tears the last one down).
            jump.click()
            cmp_.click()
            _settle(0.2)
            before = _widget_count()
            for i in range(30):
                (cmp_ if i % 2 else jump).click()   # ends on a Compare, as `before` did
                _settle(0.02)
            _settle(0.2)
            assert c.active and _widget_count() == before, (_widget_count(), before)
            win.toggle_compare()
            print(f"ok docked pair: Jump to C1 / Compare C1 at 508 and 515 px, C5 on a pick, "
                  f"Return jumps; compare {took_ms:.0f} ms; switch at "
                  f"{seen[True]}/{seen[False]} widths; {before} widgets after 30")
        finally:
            sidecar.save = saved
            win.close()
            win.deleteLater()
            _APP.processEvents()


# ------------------------------------------------- W9: say it at the timing step, from what prints
def test_a_phase_tail_names_only_a_third_the_timing_step_resolves():
    """"— most of it on the apex" locates a loss inside the corner, and a named third under the
    timing step (LEVEL_STEP_S, 0.07 s) is a location the clock cannot resolve: on main 25 of 26
    tails over 8 synthetic seeds named one (0.005-0.067 s). Under the step the row ends at its
    lever; at and over it, the tail is main's, in both its forms (the fix location and the
    "carries to" consequence)."""
    step = K.LEVEL_STEP_S
    for named, want_tail in ((step - 0.001, False), (step, True), (step + 0.001, True)):
        ph = K.PhaseLoss(entry=0.0, apex=named, exit=0.0)
        fix = K.dominant_phase_clause(_opp_with(K.REASON_APEX, ph, apex_speed_deficit=3.0))
        ph_exit = K.PhaseLoss(entry=0.0, apex=0.0, exit=named)
        consequence = K.dominant_phase_clause(_opp_with(K.REASON_BRAKING, ph_exit,
                                                        brake_extra_s=0.2))
        if want_tail:
            assert (fix, consequence) == (" — most of it on the apex", ", and it carries to exit"), \
                (named, fix, consequence)
        else:
            assert (fix, consequence) == ("", ""), (named, fix, consequence)
    # The real loader: no tail anywhere names a third under the step.
    for name, s in _level_sessions().items():
        if name.startswith("_"):
            continue
        for r in s.coaching_opportunities().rows:
            if K.dominant_phase_clause(r):
                assert max(r.phases.as_tuple()) >= step, (name, r.cid, r.phases)
    print(f"ok phase tail: only over a named third of {step:.2f} s or more")


def _printed_pcts(text: str) -> list[int]:
    return [int(p) for p in re.findall(r"(\d+)%", text)]


def _cells_ratio(part, whole) -> float:
    """The ratio a reader computes from the printed cells (each "+0.36 s" at 2 dp)."""
    return sum(round(r.time_lost, 2) for r in part) / sum(round(r.time_lost, 2) for r in whole)


def _check_printed_shares(rows) -> int:
    """Every percentage the theme prints over `rows` is the ratio of the printed cells, except where
    that ratio crosses the line the words were chosen at (then the unrounded share prints, and the
    words stay true). The cells are the headline's shortlist's: the top 3 ranked rows that print
    (the theme counts the headline's corners). Returns how many shares fell back."""
    theme = K.headline_theme(rows)
    if theme.kind == K.THEME_NONE:
        return 0
    ranked = [r for r in rows if r.evidence.ranked and round(r.time_lost, 2) > 0][:3]
    ex = [r for r in ranked if r.evidence.reach == K.REACH_REPEAT]
    pa = [r for r in ranked if r.evidence.reach in (K.REACH_RARE, K.REACH_NEVER)]
    fell_back = 0
    sentence = K.theme_sentence(theme, rows)
    pcts = _printed_pcts(sentence)
    if sentence.startswith("No single theme"):
        ratio = _cells_ratio(ex, ex + pa)
        clears = max(ratio, 1 - ratio) >= K.THEME_SHARE
        exec_pct = theme.execution_s / (theme.execution_s + theme.pace_s)
        # The two halves are ONE rounding: they always add up to 100 (review of #600: cells of
        # +0.23 / +0.17 are 0.575 / 0.425 exactly, which printed "57% … 42%").
        assert len(pcts) == 2 and sum(pcts) == 100, (sentence, pcts)
        if clears == (max(exec_pct, 1 - exec_pct) >= K.THEME_SHARE):
            assert pcts[0] == int(f"{ratio:.0%}"[:-1]), (sentence, ratio)
        else:
            fell_back += 1
    elif sentence.startswith("Most"):
        ratio = _cells_ratio(ex if theme.kind == K.THEME_EXECUTION else pa, ranked)
        if K.THEME_SHARE <= ratio and f"{ratio:.0%}" != "100%":
            assert pcts == [int(f"{ratio:.0%}"[:-1])], (sentence, ratio)
        else:
            fell_back += 1
            assert pcts == [int(f"{theme.share:.0%}"[:-1])] and pcts != [100], sentence
    acts = K.theme_actions(theme, rows)
    if acts and "common thread" in acts[0]:
        named = [r for r in ranked if r.cid in theme.cause_cids]
        ratio = _cells_ratio(named, ranked)
        # 100 % beside a ranked corner the line does not name (its loss prints +0.00) is the
        # unrounded share, as "Most" is.
        whole_but_not_all = f"{ratio:.0%}" == "100%" and len(named) < len(ranked)
        if ratio >= K.THEME_SHARE and not whole_but_not_all:
            assert _printed_pcts(acts[0]) == [int(f"{ratio:.0%}"[:-1])], (acts[0], ratio)
        else:
            fell_back += 1
            assert _printed_pcts(acts[0]) == [int(f"{theme.cause_share:.0%}"[:-1])], acts[0]
    return fell_back


def test_the_theme_share_is_the_ratio_of_the_printed_cells():
    """The demo's cause line said 79 % above cells reading +0.36 of +0.46 s, which make 78 %: the
    share was computed from unrounded losses (0.3601 of 0.4579 s). The headline already sums what
    prints (`shown_total`); every theme percentage now does too. Display only: the theme, its cause,
    its corners and the stored shares are as they were.

    Checked on the demo and the two seeded sessions through the real loader, and on 400 seeded row
    sets whose losses sit on rounding edges, in every form that prints a share (the execution and
    pace "Most", the split, the cause line). Where the printed ratio would cross the line its words
    were chosen at — "Most" at 100 %, a split with a half at 60 % — the unrounded share prints.

    Since the theme counts the headline's corners (`test_the_theme_counts_the_headlines_corners`)
    the cells are the shortlist's: the demo's +0.36 of +0.43 s, 84 % (unrounded 0.3605 of
    0.4307 s, also 84 %), and a ranked corner under the display floor is no longer counted, so the
    guard's edges below are big losses beside a +0.01 s one."""
    # The demo's shortlist is C1 alone since the timing step (100 %, nothing to round); the planted
    # sweep's seed 2 at 10 laps carries a cause over two of its three summed corners.
    s2 = _sweep_sessions()["seed 2, 10 laps"].coaching_opportunities()
    short = K.shortlist(s2)
    cause = [r for r in short if r.cid in (1, 7)]
    assert (round(K.shown_total(cause), 2), round(K.shown_total(short), 2)) == (0.43, 0.60), \
        [r.time_lost for r in short]
    assert round(s2.theme.cause_share, 2) == 0.72, s2.theme
    line = K.theme_actions(s2.theme, s2.rows)[0]
    assert line == "Apex speed is the common thread — 72% of that time is in C1, C7.", line
    for name, s in _level_sessions().items():
        if not name.startswith("_"):
            assert _check_printed_shares(s.coaching_opportunities().rows) == 0, name
    # Rounding edges: losses drawn on the half-centisecond, both sides and both kinds.
    rng = np.random.default_rng(20261117)
    fell = 0
    for _ in range(400):
        n = int(rng.integers(2, 6))
        losses = np.round(rng.uniform(0.004, 0.25, n), 3) + rng.choice([0.0, 0.0049, 0.0051], n)
        reaches = rng.choice([K.REACH_REPEAT, K.REACH_RARE], n, p=[0.6, 0.4])
        kinds = rng.choice([K.REASON_APEX, K.REASON_BRAKING], n, p=[0.7, 0.3])
        rows = [_ranked_row(i + 1, float(loss), 0.01, reach=str(reach), kind=str(kind), n_laps=40,
                            reach_laps=12 if reach == K.REACH_REPEAT else 2)
                for i, (loss, reach, kind) in enumerate(zip(losses, reaches, kinds, strict=True))]
        rows.sort(key=lambda r: -r.time_lost)
        fell += _check_printed_shares(rows)
    # The guard, at its edges. "Most" never prints 100 %: cells of +1.99 and +0.01 s make 99.5 %.
    most = [_ranked_row(1, 1.994, 0.01, n_laps=40),
            _ranked_row(2, 0.0149, 0.01, reach=K.REACH_RARE, n_laps=40, reach_laps=2)]
    th = K.headline_theme(most)
    assert K.theme_sentence(th, most) == (
        "Most of the time on offer is execution, not pace — 99% of it is in "
        "corners you have already driven at this pace."), K.theme_sentence(th, most)
    # A pace corner under the display floor is not counted at all: every counted corner is
    # execution work, and the sentence says "All of" with no share.
    floor = [_ranked_row(1, 0.5, 0.01, n_laps=40),
             _ranked_row(2, 0.004, 0.01, reach=K.REACH_RARE, n_laps=40, reach_laps=2)]
    assert K.theme_sentence(K.headline_theme(floor), floor).startswith("All of the time on offer")
    # A split stays a split in its numbers: cells of +0.06 / +0.04 would read 60 % beside "No single
    # theme"; the unrounded 59 % prints.
    split = [_ranked_row(1, 0.0594, 0.001, n_laps=40),
             _ranked_row(2, 0.0406, 0.001, reach=K.REACH_RARE, n_laps=40, reach_laps=2)]
    th = K.headline_theme(split)
    assert th.kind == K.THEME_SPLIT and K.theme_sentence(th, split).startswith(
        "No single theme: 59% of the time on offer"), K.theme_sentence(th, split)
    # One cell off the edge, the split prints its cells: +0.06 / +0.05 → 55 % / 45 %.
    split2 = [_ranked_row(1, 0.0596, 0.001, n_laps=40),
              _ranked_row(2, 0.0454, 0.001, reach=K.REACH_RARE, n_laps=40, reach_laps=2)]
    th = K.headline_theme(split2)
    assert K.theme_sentence(th, split2).startswith(
        "No single theme: 55% of the time on offer"), K.theme_sentence(th, split2)
    # Review of #600: cells of +0.17 / +0.23 are 0.425 / 0.575, and two separate roundings printed
    # "42% … 57%" — 99. One rounding, the second half 100 minus the first.
    halves = [_ranked_row(1, 0.1726, 0.001, n_laps=40),
              _ranked_row(2, 0.2284, 0.001, reach=K.REACH_RARE, n_laps=40, reach_laps=2)]
    said = K.theme_sentence(K.headline_theme(halves), halves)
    assert said.startswith("No single theme: 42% of the time on offer") and "58% in corners" in \
        said, said
    _check_printed_shares(halves)
    # The cause line never prints 100 % beside a counted corner it does not name: C2's +0.01 s
    # against +1.99 s, the cells would make 100 %, and the unrounded 99 % prints, as "Most" does.
    cause = [_ranked_row(1, 1.994, 0.01, kind=K.REASON_APEX, n_laps=40),
             _ranked_row(2, 0.0149, 0.01, kind=K.REASON_BRAKING, n_laps=40)]
    th = K.headline_theme(cause)
    assert th.cause == K.REASON_APEX and th.cause_cids == (1,), th
    assert K.theme_actions(th, cause)[0] == (
        "Apex speed is the common thread — 99% of that time is in C1."), \
        K.theme_actions(th, cause)[0]
    # Every counted corner named: 100 % is the cells' own ratio and prints.
    both = [_ranked_row(1, 0.5, 0.01, kind=K.REASON_APEX, n_laps=40),
            _ranked_row(2, 0.004, 0.01, kind=K.REASON_APEX, n_laps=40)]
    assert "— 100% of" in K.theme_actions(K.headline_theme(both), both)[0]
    print(f"ok printed shares: demo {line!r}; 400 row sets, {fell} share(s) kept unrounded")


#: Where the whole sweeps run: each its own registration, `slow.<name>`, where PACER_SLOW=1.
SLOW_CHECKS = (test_every_corner_the_theme_names_is_on_the_headlines_shortlist_over_every_seed,
               test_the_docked_page_jumps_and_compares_without_widening_at_every_width)


if __name__ == "__main__":
    import _slow
    if _slow.requested():
        sys.exit(_slow.run(SLOW_CHECKS))
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_") and v not in SLOW_CHECKS]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} COACHING TESTS PASSED")
