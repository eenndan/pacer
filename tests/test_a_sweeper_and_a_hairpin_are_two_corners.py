"""A sweeper that runs into a hairpin the same way is two corners, not one full circle.

WHY THESE TESTS. Sandown Park's first corner is a long right-hand sweeper (|kappa| peaks 0.0371,
R ≈ 27 m, at ≈ 173 m) that eases to |kappa| 0.0151 (R ≈ 66 m) at ≈ 210 m and then tightens into a
right-hand hairpin (|kappa| 0.0917, R ≈ 11 m, at ≈ 249 m). Measured on the median curvature of
SD_19_09's 36 clean laps, the detector drew it as ONE corner 179.5 m long turning 364.7°: the easing
sits 4x above the Otsu threshold (0.0038), so the hysteresis span never ends there, and both parts
turn right, so the sign split cannot cut it. The owner counted 8 corners where Pacer showed 7.
`corners.detect_corners` now cuts a span at a pronounced valley between two apexes that are each a
corner on their own (`corners.VALLEY_RATIO` and its block).

What is pinned, all on SYNTHETIC curvature profiles (no footage, no Qt): a profile shaped like the
measured Sandown C1 — from the numbers above, not the recording — splits into two corners that tile
it exactly, cut within a few metres of its valley minimum, and stays split under the threshold
scaled 0.8x / 1.25x and the valley moved ±20 %; and the shapes the rule must leave alone — a
constant-radius carousel, a decreasing-radius corner, a shallow double apex (ratio 0.8), a noisy
single apex, a hairpin running out through a 42° kink (the stored MK centerline's C11 shape), a
valley the jitter re-merge already ruled on, a 180° hairpin driven with a double apex at 0.65× —
next to the ones it must cut (two hairpins joined by a brief easing; a valley exactly at the
ratio). The tracks without footage count as on main: the stored MK centerline 12 / 13 / 13 at
1000 / 1300 / 1600 m, the synthetic circuit 7. And one brake onset is one corner's brake point
where the sweeper and the hairpin abut (`driving.corner_onsets`).

And the focus list across the split (`focus.corners_over`): an item saved on the 7-corner basis
keeps its stretch and reads by today's corners over it ("C1–C2", "C4"), with the same verdict on
either basis; the Replace offer and "already on the list?" compare stretches; a stretch over no
corner of today's is never given a number ("C9 (old numbering)"), and one refused as another
layout reads by its saved label with the layout reason, no numbering claim.
No gesture finds an item by its saved id — two items saved as C3 (an old C3, today's C4, and a C3
added today) lose one per Remove, not both — and an explicit save writes today's id wherever a
stretch is exactly one corner of today's.

ON MAIN the split cases fail on their count (one corner where two are expected); the leave-alone
cases pass there by design — they are the guards against the rule over-reaching.

Run: python tests/test_a_sweeper_and_a_hairpin_are_two_corners.py
"""
import contextlib
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from studio import corners  # noqa: E402

STEP = 0.75                       # corners.GRID_STEP_M: the pooled profile's grid
SANDOWN_HI = 0.0038               # the Otsu threshold measured on the Sandown median profile
# On main these constants do not exist; the defaults let a split case fail on its COUNT there.
RATIO = getattr(corners, "VALLEY_RATIO", 0.7)


def _grid(length: float) -> np.ndarray:
    return np.arange(int(round(length / STEP)) + 1) * STEP


def _knots(*pts, lead: float = 60.0, tail: float = 60.0, sign: float = -1.0):
    """A piecewise-linear |kappa| profile through (s, |kappa|) knots, placed `lead` m into a
    straight and followed by `tail` m of straight; `sign` -1 = a right-hander. Knots sit on the
    0.75 m grid so a knot's value is a sample's value exactly."""
    s = np.array([p[0] for p in pts], float) + lead
    k = np.array([p[1] for p in pts], float)
    d = _grid(float(s[-1]) + tail)
    return d, sign * np.interp(d, s, k, left=0.0, right=0.0)


def _gauss(d, centre, peak, sigma_l, sigma_r):
    """An asymmetric Gaussian |kappa| bump."""
    sig = np.where(d < centre, sigma_l, sigma_r)
    return peak * np.exp(-0.5 * ((d - centre) / sig) ** 2)


def _sandown_c1(valley_scale: float = 1.0):
    """A profile shaped like the measured Sandown C1 complex: a right-hand sweeper peaking 0.0371
    at 173 m, falling faster after its apex than before it, then a right-hand hairpin peaking
    0.0917 at 249 m, the valley between them ≈ 0.0143 at ≈ 210 m (measured 0.0151). The lap is
    straight from 0 to ~90 m and after ~290 m. `valley_scale` moves the valley's depth: the
    sweeper's exit flank and the hairpin's entry flank are scaled near 210 m only."""
    d = _grid(400.0)
    sweep = _gauss(d, 173.0, 0.0371, 40.0, 25.0)
    hair = _gauss(d, 249.0, 0.0917, 14.0, 14.0)
    a = sweep + hair
    if valley_scale != 1.0:
        w = np.exp(-0.5 * ((d - 210.0) / 8.0) ** 2)          # a local reshaping of the valley only
        a = a * (1.0 + (valley_scale - 1.0) * w)
    a[a < 1e-4] = 0.0
    return d, -a


def _turn(d, k, j0, j1) -> float:
    return float(np.degrees(abs(np.trapezoid(k[j0:j1 + 1], d[j0:j1 + 1]))))


def _valley_min(d, k, lo_m, hi_m) -> float:
    m = (d >= lo_m) & (d <= hi_m)
    return float(d[m][int(np.argmin(np.abs(k[m])))])


@contextlib.contextmanager
def _without_the_split():
    """The detector as it was before the valley split: a ratio no valley can reach."""
    keep = getattr(corners, "VALLEY_RATIO", None)
    corners.VALLEY_RATIO = -1.0
    try:
        yield
    finally:
        if keep is None:
            del corners.VALLEY_RATIO
        else:
            corners.VALLEY_RATIO = keep


def _count(d, k, threshold=SANDOWN_HI) -> int:
    return len(corners.detect_corners(d, k, threshold))


# ----------------------------------------------------------------- the case the owner reported
def test_a_profile_shaped_like_sandown_c1_is_two_corners_that_tile_it():
    """Two corners, both right-handers, the first's exit the second's enter (they tile the span the
    old detector drew as one, to the sample), cut within 3 m of the valley minimum near 210 m; each
    part turns like the measured ones (sweeper ≈ 165°, hairpin ≈ 200°) and has its own apex."""
    d, k = _sandown_c1()
    with _without_the_split():
        (whole,) = corners.detect_corners(d, k, SANDOWN_HI)
    assert whole.turn_deg > 330, f"the fixture must be the full-circle span main drew: {whole}"
    got = corners.detect_corners(d, k, SANDOWN_HI)
    assert len(got) == 2, f"Sandown's C1 complex is a sweeper and a hairpin, got {len(got)}: {got}"
    sweeper, hairpin = got
    assert (sweeper.enter, hairpin.exit) == (whole.enter, whole.exit), (sweeper, hairpin, whole)
    assert sweeper.exit == hairpin.enter, "the two parts must share the cut sample"
    valley = _valley_min(d, k, 180.0, 245.0)
    assert abs(sweeper.exit - valley) <= 3.0 and 200.0 <= sweeper.exit <= 220.0, (sweeper.exit, valley)
    assert sweeper.direction == hairpin.direction == -1
    assert 140 <= sweeper.turn_deg <= 200 and 160 <= hairpin.turn_deg <= 220, (sweeper, hairpin)
    assert sweeper.apex < valley < hairpin.apex
    assert abs((sweeper.turn_deg + hairpin.turn_deg) - whole.turn_deg) < 1e-6
    print(f"ok Sandown C1 shape: {whole.turn_deg:.0f}° -> {sweeper.turn_deg:.0f}° + "
          f"{hairpin.turn_deg:.0f}°, cut at {sweeper.exit:.1f} m (valley {valley:.1f} m)")


def test_the_cut_holds_under_the_threshold_scale_and_the_valley_depth():
    """The detector's documented insensitivity (threshold 0.8x..1.25x) holds for the split, and the
    valley moved ±20 % still splits — at the same place to within 3 m."""
    d, k = _sandown_c1()
    base = corners.detect_corners(d, k, SANDOWN_HI)[0].exit
    for scale in (0.8, 1.0, 1.25):
        got = corners.detect_corners(d, k, SANDOWN_HI * scale)
        assert len(got) == 2 and abs(got[0].exit - base) <= 3.0, (scale, got)
    for depth in (0.8, 1.2):
        dv, kv = _sandown_c1(depth)
        got = corners.detect_corners(dv, kv, SANDOWN_HI)
        assert len(got) == 2 and abs(got[0].exit - base) <= 3.0, (depth, got)
    print(f"ok the cut holds at {base:.1f} m over threshold x0.8..1.25 and the valley ±20 %")


def test_a_sandown_shaped_lap_has_one_more_corner_and_the_rest_do_not_move():
    """A lap with the C1 complex, an S after it and three more corners, on the DERIVED threshold:
    one corner more than without the split, and every other corner's enter/exit/apex/turn exact."""
    d = _grid(737.0)
    a = -(_gauss(d, 173.0, 0.0371, 40.0, 25.0) + _gauss(d, 249.0, 0.0917, 14.0, 14.0))
    a += _gauss(d, 302.0, 0.075, 11.0, 11.0)       # the left-hander straight after (C3)
    a += _gauss(d, 426.0, 0.06, 18.0, 14.0)        # a long left (C4)
    a -= _gauss(d, 595.0, 0.07, 10.0, 11.0)        # a right (C6)
    a -= _gauss(d, 686.0, 0.065, 12.0, 11.0)       # the last right (C8)
    a[np.abs(a) < 1e-4] = 0.0
    with _without_the_split():
        before = corners.detect_corners(d, a)
    after = corners.detect_corners(d, a)
    assert len(after) == len(before) + 1, (before, after)
    assert after[0].exit == after[1].enter and (after[0].enter, after[1].exit) == (before[0].enter, before[0].exit)
    for b, n in zip(before[1:], after[2:], strict=True):
        assert (b.enter, b.exit, b.apex, b.direction, b.turn_deg) == (n.enter, n.exit, n.apex, n.direction, n.turn_deg)
        assert n.cid == b.cid + 1
    print(f"ok a Sandown-shaped lap: {len(before)} -> {len(after)} corners, the rest exact")


# --------------------------------------------------------------- shapes the rule must cut
def test_two_hairpins_joined_by_a_brief_easing_are_two_corners():
    """Two 0.09 hairpins with an 8 m easing to 0.02 between them (ratio 0.22, still far above the
    hysteresis floor, so one span): two corners."""
    d, k = _knots((0, 0), (9, 0.09), (30, 0.09), (37.5, 0.02), (45, 0.09), (66, 0.09), (75, 0))
    assert _count(d, k) == 2, corners.detect_corners(d, k, SANDOWN_HI)
    print("ok two hairpins joined by a brief easing: 2 corners")


def test_a_valley_exactly_at_the_ratio_splits_and_one_just_above_does_not():
    """`ratio <= VALLEY_RATIO` splits, inclusive; one step above it does not. Each side turns
    ≥ 170°, so the ratio is the only gate deciding."""
    peak = 0.06
    v = RATIO * peak
    while v / peak > RATIO:          # the float quotient must read AT the ratio, not one ulp over
        v = float(np.nextafter(v, 0.0))
    shape = lambda val: _knots((0, 0), (15, peak), (45, peak), (60, val), (75, peak), (105, peak), (120, 0))  # noqa: E731
    d, k = shape(v)
    i = int(np.argmin(np.abs(np.abs(k) - v)))
    assert abs(k[i]) == v, "the valley knot must be a sample"
    assert _count(d, k) == 2, f"a valley AT {RATIO} x the lower apex splits"
    d, k = shape((RATIO + 0.01) * peak)
    assert _count(d, k) == 1, f"a valley at {RATIO + 0.01:.2f} x the lower apex does not"
    print(f"ok a valley at {RATIO} splits, at {RATIO + 0.01:.2f} it does not")


# ---------------------------------------------------------- shapes the rule must leave alone
def test_a_constant_radius_carousel_is_one_corner():
    """A 360° carousel at R = 25 m (157 m of constant curvature): no valley at all."""
    r = 25.0
    arc = 2 * np.pi * r
    d, k = _knots((0, 0), (9, 1 / r), (9 + arc, 1 / r), (18 + arc, 0))
    got = corners.detect_corners(d, k, SANDOWN_HI)
    assert len(got) == 1 and got[0].turn_deg > 350, got
    print(f"ok a {got[0].turn_deg:.0f}° carousel: 1 corner")


def test_a_decreasing_radius_corner_is_one_corner():
    """|kappa| climbing 0.02 -> 0.08 over 60 m, then unwinding: one apex, monotone into it."""
    d, k = _knots((0, 0), (6, 0.02), (66, 0.08), (75, 0))
    got = corners.detect_corners(d, k, SANDOWN_HI)
    assert len(got) == 1 and got[0].turn_deg > 150, got
    print(f"ok a decreasing-radius corner ({got[0].turn_deg:.0f}°): 1 corner")


def test_a_shallow_double_apex_is_one_corner():
    """Two equal apexes with a valley at 0.8 of them — each side turning ≥ 170°, so only the ratio
    stops it: one corner."""
    d, k = _knots((0, 0), (15, 0.06), (45, 0.06), (60, 0.048), (75, 0.06), (105, 0.06), (120, 0))
    assert _count(d, k) == 1, corners.detect_corners(d, k, SANDOWN_HI)
    print("ok a shallow double apex (ratio 0.8): 1 corner")


def test_a_noisy_single_apex_is_one_corner():
    """A 215° single-apex corner with ±3 % per-sample curvature noise (ten seeds): the noise makes
    dozens of local minima, none a valley."""
    d = _grid(320.0)
    clean = _gauss(d, 160.0, 0.06, 25.0, 25.0)
    for seed in range(10):
        rng = np.random.default_rng(seed)
        k = -clean * (1.0 + rng.uniform(-0.03, 0.03, len(d)))
        k[np.abs(k) < 1e-4] = 0.0
        got = corners.detect_corners(d, k, SANDOWN_HI)
        assert len(got) == 1, (seed, got)
    print("ok a noisy single apex: 1 corner on 10 seeds")


def test_a_hairpin_running_out_through_a_kink_is_one_corner():
    """The stored MK centerline's C11 shape: a 0.13 hairpin, a valley at 0.0093 (ratio 0.26 —
    deeper than Sandown's), then a 0.036 kink turning ~42°. The kink is in MIN_TURN_DEG's ambiguous
    band, so the span stays one corner; the same kink drawn out to turn ≥ 90° does split."""
    hair = ((0, 0), (9, 0.13), (18, 0.13), (36, 0.0093))
    d, k = _knots(*hair, (51, 0.036), (72, 0.0))
    assert _count(d, k) == 1, ("a 42° kink after a hairpin is not a corner of its own: "
                               f"{corners.detect_corners(d, k, SANDOWN_HI)}")
    j = int(round((36 + 60) / STEP))          # the valley knot (60 m of lead straight)
    kink_turn = _turn(d, k, j, len(d) - 1)
    assert 25 <= kink_turn <= 60, kink_turn
    d, k = _knots(*hair, (51, 0.036), (96, 0.036), (111, 0.0))
    assert _count(d, k) == 2, "a kink that turns ≥ 90° on its own is a corner"
    print(f"ok a hairpin + {kink_turn:.0f}° kink: 1 corner; the kink drawn out past 90°: 2")


def test_a_valley_the_jitter_merge_ruled_on_stays_one_corner():
    """Two hairpins whose easing dips UNDER the hysteresis floor for 6 m: the jitter re-merge joins
    them (gap < MERGE_GAP_M) and the valley split does not overturn that ruling."""
    lo = SANDOWN_HI * corners.HYSTERESIS_RATIO
    d, k = _knots((0, 0), (9, 0.09), (30, 0.09), (36, 0.5 * lo), (42, 0.5 * lo), (48, 0.09),
                  (69, 0.09), (78, 0))
    assert _count(d, k) == 1, corners.detect_corners(d, k, SANDOWN_HI)
    print("ok a valley inside a re-merged jitter gap: 1 corner")


def _pieces(segs, lead=150.0, tail=150.0, smooth=4.0):
    """A right-hand |kappa| profile of (length m, |kappa| start, |kappa| end) linear pieces between
    straights, boxcar-smoothed over `smooth` m (the adversarial review's shape builder)."""
    s, k, pos = [0.0, lead], [0.0, 0.0], lead
    for length, a, b in segs:
        s += [pos + 1e-6, pos + length]
        k += [a, b]
        pos += length
    s += [pos + 1e-6, pos + tail]
    k += [0.0, 0.0]
    d = _grid(pos + tail)
    w = max(int(round(smooth / STEP)), 1)
    return d, -np.convolve(np.interp(d, s, k), np.ones(w) / w, mode="same")


def test_a_double_apex_hairpin_at_0_65_is_one_corner():
    """A 180° hairpin, R 11 m, driven with a consistent double apex whose 4 m mid-corner valley is
    0.65× the apex: ONE corner. VALLEY_RATIO is 0.6, not the 0.7 first chosen, because at 0.7 the
    review's 0.6× version of this hairpin split into two ~95°/~107° corners in 14 of 15 noisy
    pools — and this 0.65× one splits at 0.7 too, so the case pins the constant's side."""
    half = np.pi / 2 * 11.0
    d, k = _pieces([(half, 1 / 11, 1 / 11), (4.0, 0.65 / 11, 0.65 / 11), (half, 1 / 11, 1 / 11)])
    got = corners.detect_corners(d, k)
    assert len(got) == 1 and got[0].turn_deg > 170, got
    keep = corners.VALLEY_RATIO
    corners.VALLEY_RATIO = 0.7
    try:
        at_07 = corners.detect_corners(d, k)
    finally:
        corners.VALLEY_RATIO = keep
    assert len(at_07) == 2, ("the shape no longer bites at the old 0.7", at_07)
    print(f"ok a double-apex hairpin at 0.65: 1 corner of {got[0].turn_deg:.0f}° (2 at the old 0.7)")


def _loop(xy, length):
    """The pooled profile of one closed polyline scaled to `length` m."""
    xy = np.vstack([xy, xy[:1]])
    xy = xy * (length / np.hypot(*np.diff(xy, axis=0).T).sum())
    cum = np.concatenate(([0.0], np.cumsum(np.hypot(*np.diff(xy, axis=0).T))))
    return corners.pooled_curvature([(xy[:, 0], xy[:, 1], cum)], cum[-1])


def test_the_mk_centreline_and_the_synthetic_circuit_count_as_on_main():
    """What the PR claims of the tracks without footage, pinned. The stored MK centreline
    (studio/mk_centerline.json) scaled to 1000, 1300 and 1600 m counts 12, 13 and 13 corners — the
    13 is main's too (the scale moves the profile, not this rule): at every scale the count equals
    the detector's with the valley split switched off. The synthetic GoPro's circuit, plain, mirrored
    and reversed, is 7 corners, as without the split."""
    import json

    from studio.dev import synth_gopro
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    with open(os.path.join(root, "studio", "mk_centerline.json")) as fh:
        mk = np.array(json.load(fh)["points_norm"], float)
    got = {}
    for length, want in ((1000.0, 12), (1300.0, 13), (1600.0, 13)):
        d, k = _loop(mk, length)
        n = len(corners.detect_corners(d, k))
        with _without_the_split():
            before = len(corners.detect_corners(d, k))
        assert n == before == want, (length, n, before, want)
        got[length] = n
    for kw in ({}, {"mirror": True}, {"reverse": True}):
        c = synth_gopro.build_circuit(**kw)
        g = np.linspace(0, c.s[-1], max(int(round(c.s[-1] / corners.GRID_STEP_M)), 16))
        kk = np.interp(g, c.s, c.kappa[:len(c.s)])
        n = len(corners.detect_corners(g, kk))
        with _without_the_split():
            before = len(corners.detect_corners(g, kk))
        assert n == before == 7, (kw, n, before)
    print(f"ok MK centreline {got} as on main; synthetic circuit 7 (plain, mirrored, reversed)")


def test_one_brake_onset_serves_one_of_two_abutting_corners():
    """Two abutting right-handers shaped like Sandown's split (sweeper 97.6-210.2 m, apex 160 m;
    hairpin 210.2-277.1 m, apex 248 m), each window opening driving.BRAKE_MATCH_LEAD_M before its
    corner, so they overlap over 180-210 m. A brake begun at 208 m, near the cut and past the
    sweeper's apex, is the hairpin's only; the sweeper keeps its own at 115 m. Before the rule each
    window took its LAST onset on its own and the 208 m brake was both corners' brake point."""
    from studio import driving
    lead = driving.BRAKE_MATCH_LEAD_M
    windows = [(97.6 - lead, 210.2), (210.2 - lead, 277.1)]
    apexes = [160.0, 248.0]
    onsets = [115.0, 208.0]
    owned = driving.corner_onsets(windows, apexes, onsets)
    assert owned == [[0], [1]], owned
    every = [j for mine in owned for j in mine]
    assert len(every) == len(set(every)), "an onset owned twice"
    # Inside both windows but NOT yet past the earlier apex: still the earlier corner's brake.
    assert driving.corner_onsets([(0.0, 100.0), (80.0, 200.0)], [95.0, 150.0], [90.0]) == [[0], []]
    # Outside any overlap nothing changes: each window keeps all its onsets.
    assert driving.corner_onsets([(0.0, 50.0), (80.0, 200.0)], [30.0, 150.0],
                                 [10.0, 45.0, 120.0]) == [[0, 1], [2]]
    print("ok one brake onset, one corner: the 208 m brake is the hairpin's only")


def _braked_lap_session(onset_m: float, corner_spans, v_sweep=24.0, v_hair=11.0, decel=9.0):
    """A bare Session with one straight 400 m lap sampled every 2 m (≈10 Hz at 20 m/s), its corners
    seeded as `corner_spans` = [(enter, exit, geometric apex), …], and ONE hard brake begun at
    `onset_m` down to the hairpin's speed by 250 m — after the sweeper's own slight scrub at 150 m.
    The brake events, the corner stats (min-speed apex) and the brake points all come off the
    session's real paths (`DrivingChannels.lap_brake_points` over `CornerModel.lap_corner_stats`)."""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from _synthetic import bare_session, reset_corner_caches, reset_driving_caches

    from studio import gmeter
    x = np.arange(0.0, 400.0 + 1e-9, 2.0)
    v = v_sweep - 0.4 * np.exp(-((x - 150.0) / 20.0) ** 2)
    vb = np.sqrt(np.maximum(v_sweep ** 2 - 2 * decel * (x - onset_m), v_hair ** 2))
    v = np.where((x >= onset_m) & (x <= 250.0), np.minimum(v, vb), v)
    v = np.where(x > 250.0, np.minimum(v_sweep, v_hair + 0.05 * (x - 250.0)), v)
    elapsed = np.concatenate(([0.0], np.cumsum(np.diff(x) / (0.5 * (v[1:] + v[:-1])))))
    times = 100.0 + elapsed
    s = bare_session(valid=[0], best=0)
    n = len(x)
    s._dist_cache[0] = (times, x, elapsed)
    s._cols_cache = {0: (times, x.copy(), np.zeros(n), v.copy(), x.copy())}
    s.tt, s.tv = times.copy(), v * 3.6
    s._gmeter = gmeter.GMeter(times=times.copy(), lat_g=np.zeros(n), long_g=np.zeros(n),
                              cross=None, source="accl")
    reset_driving_caches(s)
    reset_corner_caches(s, basis=([corners.Corner(cid=i + 1, enter=lo, exit=hi, apex=apex,
                                                  direction=-1, turn_deg=90.0)
                                   for i, (lo, hi, apex) in enumerate(corner_spans)], 400.0))
    return s


def test_the_hairpin_keeps_its_brake_when_braking_starts_in_the_sweeper():
    """B1, through the REAL path that builds the corner stats: a flat sweeper (100-210 m, geometric
    apex 155 m) into a hairpin (210-280 m, apex 250 m), braked for the hairpin at 180 / 195 / 205 /
    209 m. The braking itself drags the sweeper's slowest sample (`CornerStat.apex_dist`) to the
    cut, so ownership read off THAT apex gave the sweeper the hairpin's brake at 180-205 m and the
    hairpin read N/A. Read off the geometric apex the hairpin owns it every time. A brake begun in
    the overlap BEFORE a late sweeper's geometric apex (195 m) stays the sweeper's; with a straight
    between two corners the windows do not overlap and nothing changes."""
    abutting = [(100.0, 210.0, 155.0), (210.0, 280.0, 250.0)]
    got = {}
    for onset in (180.0, 195.0, 205.0, 209.0):
        s = _braked_lap_session(onset, abutting)
        events = s.driving.lap_brake_events(0)
        assert len(events) == 1 and abs(events[0].onset_dist - onset) <= 6.0, (onset, events)
        st = s.corners.lap_corner_stats(0)
        bps = {bp.cid: bp.actual_brake_dist for bp in s.driving.lap_brake_points(0)}
        got[onset] = (round(st[0].apex_dist), sorted(bps))
        assert sorted(bps) == [2], (f"brake at {onset:.0f} m (sweeper's slowest sample "
                                    f"{st[0].apex_dist:.0f} m): owned by {sorted(bps)}")
    # The overlap before a LATE geometric apex: the sweeper tightens to 195 m, braked at 185 m.
    late = [(100.0, 210.0, 195.0), (210.0, 280.0, 250.0)]
    s = _braked_lap_session(185.0, late)
    assert [bp.cid for bp in s.driving.lap_brake_points(0)] == [1], s.driving.lap_brake_points(0)
    # A straight between: C1 100-150 m, C2 250-320 m; the 230 m brake is in C2's window only.
    apart = [(100.0, 150.0, 125.0), (250.0, 320.0, 290.0)]
    s = _braked_lap_session(230.0, apart)
    assert [bp.cid for bp in s.driving.lap_brake_points(0)] == [2], s.driving.lap_brake_points(0)
    print(f"ok the hairpin keeps its brake (onset: sweeper's slowest sample m, owners) {got}")


# ─── the focus list across the split: a saved stretch read under today's numbering ─────────────
# Qt-free and synthetic: a 1000 m lap whose 7-corner basis has C1 over 10-28 % (the sweeper and the
# hairpin as one) and whose 8-corner basis cuts it at 21 %, every later corner one number up.
_SEVEN = [(0.10, 0.28, -1), (0.35, 0.42, 1), (0.50, 0.58, -1), (0.62, 0.66, -1), (0.70, 0.74, 1),
          (0.78, 0.82, -1), (0.86, 0.90, -1)]
_EIGHT = [(0.10, 0.21, -1), (0.21, 0.28, -1), *_SEVEN[1:]]


def _saved(cid, enter, exit_, median=5.00, hand=-1, fingerprint="GX0064", date="2026-07-19"):
    from studio import coaching, focus
    return focus.FocusItem(cid=cid, direction=hand, enter_frac=enter, exit_frac=exit_, median_s=median,
                           iqr_s=0.10, n_laps=30, time_lost=0.2, reason=coaching.REASON_BRAKING,
                           reach=coaching.REACH_REPEAT, fingerprint=fingerprint, date=date,
                           lap_total=1000.0, verified=True, degraded=False)


def _check(items, corners, medians):
    """The verdict on `items` against a later session whose corners are `corners` (None: not told),
    both sessions recorded dry so the gate lets every comparison through."""
    from studio import focus, session_record
    store = session_record.empty_store()
    for fp in ("GX0064", "GX0065", "GX0068"):
        session_record.put(store, fp, {**session_record.blank_record(), "conditions": "dry"})
    now = {"list_track": "Sandown Park", "track": "Sandown Park", "fingerprint": "GX0068",
           "date": "2026-09-19", "lap_total": 1004.0, "verified": True, "degraded": False,
           "corners": corners}
    samples = [focus.CornerSample(median=m, iqr=0.10, n_laps=30) for m in medians]
    return focus.verdict(items, now, samples, store)


def test_a_focus_item_saved_on_seven_corners_reads_today_s_numbers():
    """An item saved as C1 on the 7-corner basis is over today's C1 and C2 and reads "C1–C2"; one
    saved as C3 reads "C4". The verdict — kind and seconds — is the same whatever the basis, since
    it reads the stretch, never the id; and the stored id is what a save writes back."""
    from studio import focus
    sweeper, c3 = _saved(1, 0.10, 0.28), _saved(3, 0.50, 0.58, median=4.00)
    assert (focus.corners_over(sweeper, _EIGHT), focus.corners_over(c3, _EIGHT)) == ((1, 2), (4,))
    assert (focus.corners_over(sweeper, _SEVEN), focus.corners_over(c3, _SEVEN)) == ((1,), (3,))
    reports = {name: _check([sweeper, c3], corners, [4.70, 4.02])
               for name, corners in (("eight", _EIGHT), ("seven", _SEVEN), ("untold", None))}
    labels = {name: [o.label for o in r.outcomes] for name, r in reports.items()}
    assert labels == {"eight": ["C1–C2", "C4"], "seven": ["C1", "C3"], "untold": ["C1", "C3"]}, labels
    verdicts = {name: [(o.kind, o.delta) for o in r.outcomes] for name, r in reports.items()}
    assert verdicts["eight"] == verdicts["seven"] == verdicts["untold"], verdicts
    assert verdicts["eight"][0][0] == focus.OUTCOME_IMPROVED, verdicts
    lines = focus.report_lines(reports["eight"])
    assert lines[0].startswith("C1–C2 — 0.30 s faster than") and lines[1].startswith("C4 — "), lines
    # Opening rewrites nothing: the item keeps its saved id (what a later save writes:
    # test_what_a_save_writes).
    assert focus.item_to_dict(reports["eight"].outcomes[1].item)["cid"] == 3
    print(f"ok saved on 7 corners, read on 8: {labels['eight']}; verdicts identical ({verdicts['eight']})")


def test_the_replace_offer_and_already_on_the_list_ask_the_stretch():
    """"Is today's shortlist already the list?" and "is this corner already on it?" are asked of
    the stretches: a list saved as C1 + C3 is over today's C1, C2 and C4, so the shortlist C1, C2, C4
    IS the list, and C1, C3 is not (the saved ids alone would have said the opposite of both)."""
    from studio import focus
    items = [_saved(1, 0.10, 0.28), _saved(3, 0.50, 0.58, median=4.00)]
    report = _check(items, _EIGHT, [4.70, 4.02])
    assert focus.replace_offer(report, [1, 2, 4]) is None
    assert focus.replace_offer(report, [1, 3]) == [1, 3]
    assert focus.covered(items, _EIGHT) == {1, 2, 4} and 3 not in focus.covered(items, _EIGHT)
    # Today's corners not told: the saved ids, as before the split.
    assert focus.covered(items, None) == {1, 3}
    assert focus.replace_offer(_check(items, None, [4.70, 4.02]), [1, 3]) is None
    print("ok the replace offer and the Add's 'already on the list?' compare stretches")


def test_a_stretch_over_two_corners_or_none_never_gets_a_wrong_number():
    """A stretch over two of today's corners names both; three in a row read as a run; two apart are
    listed; a neighbour sharing only an edge or a sliver is not named; and a stretch over no corner
    of today's reads by its saved id marked as old — never a number it does not have."""
    from studio import focus
    two = _saved(5, 0.62, 0.74)                    # today's C5 and C6, with the straight between
    assert focus.stretch_label(two, focus.corners_over(two, _EIGHT)) == "C5–C6"
    run = _saved(1, 0.10, 0.42)
    assert focus.stretch_label(run, focus.corners_over(run, _EIGHT)) == "C1–C3"
    assert focus.stretch_label(two, (2, 4)) == "C2, C4"
    sliver = _saved(4, 0.495, 0.585)               # 0.5 % past C4's ends on both sides
    assert focus.corners_over(sliver, _EIGHT) == (4,)
    edge = _saved(2, 0.21, 0.28)                   # exactly today's C2, sharing C1's exit point
    assert focus.corners_over(edge, _EIGHT) == (2,)
    nowhere = _saved(9, 0.92, 0.97)                # a straight today
    assert focus.corners_over(nowhere, _EIGHT) == ()
    # With its hand stored, the layout check refuses it ("no corner was picked out there"): today's
    # numbers belong to another lap, so it gets none of them — and no "(old numbering)" either,
    # which would claim a comparison the refusal says cannot be made. Its saved label and reason.
    report = _check([nowhere], _EIGHT, [5.02])
    assert report.outcomes[0].blocker == focus.BLOCK_LAYOUT, report.outcomes[0]
    assert report.outcomes[0].label == "C9", report.outcomes[0].label
    assert focus.report_lines(report)[0].startswith("C9 — can't say: no corner was picked out"), \
        focus.report_lines(report)
    # An item stored before its hand was kept is not layout-checked: it is compared, and named by
    # its saved id marked as old.
    from dataclasses import replace
    report = _check([replace(nowhere, direction=0)], _EIGHT, [5.02])
    assert report.outcomes[0].label == "C9 (old numbering)", report.outcomes[0].label
    assert focus.report_lines(report)[0].startswith("C9 (old numbering) — "), focus.report_lines(report)
    print("ok two corners C5–C6, a run C1–C3, a sliver and an edge not named, no corner: C9 (old numbering)")


def _today(cid):
    """Corner `cid` of the 8-corner basis as a session would measure it today (its own hand)."""
    f0, f1, hand = _EIGHT[cid - 1]
    return _saved(cid, f0, f1, hand=hand, fingerprint="GX0068", date="2026-09-19")


def _controller(stored):
    """The real LibraryController gestures over an in-memory list (its demo path: nothing reaches
    focus.json) on a session whose corners are the 8-corner basis. Returns (ctl, the held list)."""
    from types import SimpleNamespace

    from studio.library_controller import LibraryController
    session = SimpleNamespace(
        focus_context=lambda _entry, track: {"track": "Sandown Park", "list_track": track,
                                             "corners": _EIGHT, "rotation": 0, "lap_total": 1004.0},
        focus_items=lambda cids, _entry: [_today(int(c)) for c in cids])
    win = SimpleNamespace(session=session, statusBar=lambda: SimpleNamespace(showMessage=lambda *_a: None))
    ctl = LibraryController(win, 0)
    ctl._demo_loaded = lambda: True
    ctl._demo_focus = (session, list(stored))
    ctl._focus_entry = lambda: {"fingerprint": "GX0068", "track": "Sandown Park"}
    ctl._baseline_refusal = lambda *_a: ""
    ctl.update_focus_list = lambda: None
    return ctl, (lambda: list(ctl._demo_focus[1]))


def test_removing_one_of_two_items_saved_as_c3_keeps_the_other():
    """THE LOST ITEM (adversarial review of #856). A list saved before the split holds old C3 —
    today's C4 — and Add accepts today's C3, so two items are both stored as cid 3. Remove used to
    send the stored id and keep `i.cid != 3`: one click removed BOTH. Now the block sends the item
    and the controller finds it by its stretch: one goes, the other stays — either way round, and by
    today's number too (`focus.find_item`)."""
    old_c3, new_c3 = _saved(3, 0.50, 0.58), _today(3)
    assert old_c3.cid == new_c3.cid == 3
    for gone, kept in ((old_c3, new_c3), (new_c3, old_c3)):
        ctl, held = _controller([old_c3, new_c3])
        ctl.focus_remove(gone)
        left = held()
        assert len(left) == 1 and (left[0].enter_frac, left[0].exit_frac) == (kept.enter_frac, kept.exit_frac), left
    ctl, held = _controller([old_c3, new_c3])
    ctl.focus_remove(4)                                 # today's C4: the old C3's stretch
    assert [(i.enter_frac, i.cid) for i in held()] == [(new_c3.enter_frac, 3)], held()
    ctl.focus_remove(4)                                 # no item is exactly today's C4 any more
    assert len(held()) == 1, held()
    print("ok two items saved as C3: Remove takes the one clicked, the other stays")


def test_the_debrief_default_beside_an_old_c3_saves_two_distinct_ids():
    """The debrief's pre-fill makes the same pair: a list holding old C3 (today's C4) and the
    shortlist C3, C4 — C4 is already on the list by its stretch, C3 is not, so C3 is added. The save
    writes the old item under TODAY'S id, 4, so the two no longer share one; and a Remove still
    takes exactly one."""
    from studio import focus
    ctl, held = _controller([_saved(3, 0.50, 0.58)])
    assert ctl.pre_promote_focus([3, 4]) == [3]
    saved = held()
    assert [(i.cid, i.enter_frac) for i in saved] == [(4, 0.50), (3, 0.35)], saved
    assert [focus.item_to_dict(i)["cid"] for i in saved] == [4, 3]
    ctl.focus_remove(saved[1])
    assert [(i.cid, i.enter_frac) for i in held()] == [(4, 0.50)], held()
    print("ok the debrief default beside an old C3: saved as C4 and C3, Remove takes one")


def test_replace_over_a_list_with_duplicate_saved_ids():
    """Two items saved as cid 3 (old C3 = today's C4, and today's C3): the offer asks the
    stretches, so the shortlist C3, C4 IS the list and is not offered, while C3, C5 is; and Replace
    writes exactly today's measured items, whatever the old ids were."""
    from studio import focus
    stored = [_saved(3, 0.50, 0.58), _today(3)]
    report = _check(stored, _EIGHT, [4.02, 4.10])
    assert [o.label for o in report.outcomes] == ["C4", "C3"], [o.label for o in report.outcomes]
    assert focus.replace_offer(report, [3, 4]) is None
    assert focus.replace_offer(report, [3, 5]) == [3, 5]
    ctl, held = _controller(stored)
    ctl.focus_replace([3, 5])
    assert [(i.cid, i.enter_frac) for i in held()] == [(3, 0.35), (5, 0.62)], held()
    print("ok Replace over two items saved as C3: offered by stretch, writes today's items")


def test_what_a_save_writes():
    """An explicit save writes each kept item under today's id where its stretch is exactly one
    corner of today's on the same layout, and the rest as loaded: an old C1 over today's C1–C2
    keeps 1, an old C3 becomes 4, an old C7 (today's C8) becomes 8 — and an item whose corner today
    turns the other way (another layout) keeps its id and reads by its saved label with the layout
    reason — no numbering claim. Opening writes nothing; the save is the Remove of one item."""
    from studio import focus
    sweeper, c3, c7 = _saved(1, 0.10, 0.28), _saved(3, 0.50, 0.58), _saved(7, 0.86, 0.90)
    flipped = _saved(3, 0.50, 0.58, hand=1, fingerprint="GX0065")
    nowhere = _saved(9, 0.92, 0.97, hand=0)
    ctl, held = _controller([sweeper, c3, c7, flipped, nowhere])
    ctl.focus_remove(nowhere)
    assert [i.cid for i in held()] == [1, 4, 8, 3], held()
    report = _check([flipped], _EIGHT, [4.02])
    assert report.outcomes[0].blocker == focus.BLOCK_LAYOUT
    assert report.outcomes[0].label == "C3", report.outcomes[0].label
    assert focus.report_lines(report)[0] == (
        "C3 — can't say: the corner there on 19 Sep turns the other way — a different layout?"), \
        focus.report_lines(report)
    # Today's corners not known: nothing is renumbered.
    assert [i.cid for i in focus.today_ids([c3, c7], {"track": "T", "list_track": "T", "corners": None})] == [3, 7]
    print("ok a save writes today's ids for one-corner stretches: [1, 4, 8, 3]")


if __name__ == "__main__":
    test_a_profile_shaped_like_sandown_c1_is_two_corners_that_tile_it()
    test_the_cut_holds_under_the_threshold_scale_and_the_valley_depth()
    test_a_sandown_shaped_lap_has_one_more_corner_and_the_rest_do_not_move()
    test_two_hairpins_joined_by_a_brief_easing_are_two_corners()
    test_a_valley_exactly_at_the_ratio_splits_and_one_just_above_does_not()
    test_a_constant_radius_carousel_is_one_corner()
    test_a_decreasing_radius_corner_is_one_corner()
    test_a_shallow_double_apex_is_one_corner()
    test_a_noisy_single_apex_is_one_corner()
    test_a_hairpin_running_out_through_a_kink_is_one_corner()
    test_a_valley_the_jitter_merge_ruled_on_stays_one_corner()
    test_a_double_apex_hairpin_at_0_65_is_one_corner()
    test_the_mk_centreline_and_the_synthetic_circuit_count_as_on_main()
    test_one_brake_onset_serves_one_of_two_abutting_corners()
    test_the_hairpin_keeps_its_brake_when_braking_starts_in_the_sweeper()
    test_a_focus_item_saved_on_seven_corners_reads_today_s_numbers()
    test_the_replace_offer_and_already_on_the_list_ask_the_stretch()
    test_a_stretch_over_two_corners_or_none_never_gets_a_wrong_number()
    test_removing_one_of_two_items_saved_as_c3_keeps_the_other()
    test_the_debrief_default_beside_an_old_c3_saves_two_distinct_ids()
    test_replace_over_a_list_with_duplicate_saved_ids()
    test_what_a_save_writes()
    print("ALL OK")
