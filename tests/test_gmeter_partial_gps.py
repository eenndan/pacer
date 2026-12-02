"""The IMU↔GPS cross-check on a recording with GPS over only PART of it (wave 42).

WHY THIS FILE EXISTS. `gmeter.compute`'s final cross-check ran over every IMU sample of a chapter,
and outside the GPS trace `np.interp` HOLDS the GPS reference and the moving flag at the trace's
edge values. On a recording whose receiver locked only for its last 20 % that compared a live
accelerometer against a flat line: r = +0.48, gain ×2.12, "DISAGREE". Cut to where both
instruments exist the same data reads AGREE.

THE RULE (coordinator's defaults, wave 42 and its review — the owner can reverse them;
`gmeter.PARTIAL_GPS_MIN_SHARE`, `gmeter.PARTIAL_GPS_MAX_GAP_S`, `gmeter.CROSS_CHECK_MIN_OVERLAP_S`):
  * a recording whose receiver had no usable fix over at most 25 % of it (the loader's quality
    strip) keeps main's cross-check BIT FOR BIT — the figures published for real recordings, and
    the golden gate's `gmeter_cross` leaves;
  * above it the VERDICT, n, r and gain are computed only where both exist (inside the trace,
    within 1 s of a fix), and with under 35 s of moving overlap there is no verdict at all;
  * the SOURCE is a separate question and stays main's on every recording: which g the meter shows
    (and `g_at_time`, and so the export) is byte-identical to main. Outside the GPS the
    accelerometer's lateral would be split along a heading frozen at the trace's edge.

One row per GPS shape, every recording a synthetic GoPro through the REAL loader (own recording
number and start clock each). Main-path rows pin main's own figures; the restricted rows pin the
overlap values computed BY HAND (the IMU-path lateral against the GPS-derived lateral on the
covered moving samples, studio/docs/gmeter-validation.md) within a stated tolerance; the "g
unchanged" rows pin hashes of the g series and of `g_at_time` captured from main at 4b0142e9.

Run: python tests/test_gmeter_partial_gps.py   (~1-2 min: nine recordings)
"""
import hashlib
import os
import struct
import sys
import tempfile

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")
_HERE = os.path.dirname(os.path.abspath(__file__))
_REPO = os.path.dirname(_HERE)
sys.path.insert(0, _REPO)
sys.path.insert(0, _HERE)

import numpy as np  # noqa: E402

from studio import gmeter  # noqa: E402
from studio.session import Session  # noqa: E402

_TMP = tempfile.TemporaryDirectory(prefix="gmeter_partial_gps_")
_ROOT = os.environ.get("PACER_PARTIAL_GPS_DIR") or _TMP.name
_SESSIONS: dict = {}

# Tolerance on the hand-computed overlap figures: the hand reference re-derives the GPS lateral
# from the session's trace and reads it at the IMU stamps, a path a few floating-point steps from
# the module's; measured |Δr| <= 0.0005 and |Δgain| < 0.0001 on all three restricted shapes.
_TOL = 0.002


def _no_fix(v: list) -> list:
    v[0] = v[1] = v[2] = v[3] = v[4] = 0
    v[7], v[8] = 9999, 0                     # DOP 99.99, no fix
    return v


def _recording(name, laps, chapters, number, hour, minute, mutate=None) -> list[str]:
    """A synthetic GoPro; `mutate(media_t, fraction, row_fields)` rewrites each GPS row."""
    from studio.dev import synth_gopro as sg
    saved = (sg._gps_rows, sg.START_UTC, sg.RECORDING_NUMBER)
    gps_rows = sg._gps_rows

    def rows(truth, rng, noise):
        media, rws = gps_rows(truth, rng, noise)
        lo, hi = media[0], media[-1]
        return media, [struct.pack(">7i2H", *mutate(m, (m - lo) / (hi - lo),
                                                     list(struct.unpack(">7i2H", r))))
                       for m, r in zip(media, rws, strict=True)]

    try:
        if mutate is not None:
            sg._gps_rows = rows
        sg.START_UTC = sg.START_UTC.replace(hour=hour, minute=minute)
        sg.RECORDING_NUMBER = number
        return sg.generate(os.path.join(_ROOT, name), laps=laps, chapters=chapters).paths
    finally:
        sg._gps_rows, sg.START_UTC, sg.RECORDING_NUMBER = saved


def _keep(pred):
    return lambda m, f, v: v if pred(f) else _no_fix(v)


def _dop(m, f, v):
    """Lock kept throughout; DOP 99.99 (every fix rejected) for media 150-240 s."""
    if 150.0 <= m < 240.0:
        v[7] = 9999
    return v


_SHAPES = {   # name: (laps, chapters, recording number, hour, minute, mutate)
    "two": (6, 2, 9301, 12, 1, None),
    "late20": (4, 2, 9306, 12, 6, _keep(lambda f: f >= 0.8)),
    "first20": (6, 2, 9302, 12, 2, _keep(lambda f: f <= 0.2)),
    "islands": (6, 2, 9304, 12, 4, _keep(lambda f: 0.1 <= f <= 0.35 or 0.6 <= f <= 0.85)),
    "from26": (6, 2, 9336, 12, 36, _keep(lambda f: f >= 0.26)),
    "heat3": (2, 1, 9404, 13, 4, lambda m, f, v: _no_fix(v) if m < 60.0 else v),
    "dop90": (6, 2, 9465, 13, 45, _dop),
}


def _session(name: str) -> Session:
    if name in _SESSIONS:
        return _SESSIONS[name]
    if name == "demo":
        from studio.dev import make_demo as md
        out = os.path.join(_ROOT, "demo.mp4")
        md.make(out, render=False)
        paths = [out]
    elif name == "dropout":
        from _synthetic import write_dropout_gopro
        paths, _holes = write_dropout_gopro(os.path.join(_ROOT, "dropout"))
    else:
        paths = _recording(name, *_SHAPES[name])
    _SESSIONS[name] = Session.load(paths)
    return _SESSIONS[name]


def _share_without(s: Session) -> float:
    """The share of the recording the receiver had no usable fix in — what decides the path."""
    from studio import data_quality as dq
    return float(np.mean(np.isin(s._quality_timeline.cls, (dq.NO_FIX, dq.POOR))))


def _paths_of(s: Session) -> list[str]:
    return [c.path for c in s.chapters.chapters] if s.chapters is not None else [s.video_path]


def _segments(s: Session):
    chs = s.chapters.chapters
    return [(c.offset, chs[i + 1].offset if i + 1 < len(chs) else c.offset + 1e9)
            for i, c in enumerate(chs)]


def _compute(s: Session, k: int | None = None, accl=None):
    """`gmeter.compute` as `Session._build_gmeter` calls it — the STRIP-based switch included —
    on this session's IMU, its trace optionally cut to its first k fixes."""
    from studio.ingest import read_recording
    a, grav, cori = read_recording(_paths_of(s))[5:8]
    sl = slice(None) if k is None else slice(0, k)
    qt = s._quality_timeline
    return gmeter.compute(a if accl is None else accl, grav, cori, s.tt[sl], s.tx[sl], s.ty[sl],
                          s.tv[sl] / 3.6, _segments(s), no_fix_share=_share_without(s),
                          footage_s=qt.span_s)


def _h(a) -> str:
    return hashlib.sha256(np.ascontiguousarray(a, float).tobytes()).hexdigest()[:16]


def _g_at_hash(s: Session) -> str:
    grid = np.linspace(0.0, float(s.tt[-1]) + 30.0, 400)
    return hashlib.sha256(repr([s.g_at_time(float(t)) for t in grid]).encode()).hexdigest()[:16]


# --------------------------------------------------------------- 1. full GPS: main, bit for bit
#: (n, lateral r as main printed it to the last bit, lateral gain to 4 places), captured from main
#: at 4b0142e9 through this file's own generators.
MAIN_LITERALS = {
    "demo": (147800, 0.8840111264893856, 1.1481),
    "two": (74800, 0.8846428045659145, 1.1445),
    "dropout": (73600, 0.822258529877623, 1.1081),
}


def test_full_gps_recordings_keep_mains_cross_check_bit_for_bit():
    for name, (n, r, gain) in MAIN_LITERALS.items():
        s = _session(name)
        c = s.gmeter_cross()
        # These pass on main too: they ARE main (captured there), the pin that nothing moved.
        assert (c.n, c.lat_corr, round(c.lat_gain, 4)) == (n, r, gain), (name, c)
        assert c.ok and s.gmeter_source() == "accl", name
        assert getattr(s._gmeter, "coverage", None) is None, f"{name}: took the partial-GPS path"
        share = _share_without(s)
        assert share < gmeter.PARTIAL_GPS_MIN_SHARE / 4, (name, share)   # x4.5 margin, stated
        print(f"  {name}: main's path, n={c.n} r={c.lat_corr:+.4f} gain ×{c.lat_gain:.4f}, "
              f"{share:.1%} without a fix")
    print("ok  full GPS: main's cross-check, bit for bit")


# --------------------------------------------------------------- 2. the g shown is main's
#: (source, hash of the g grid's times, of lat_g, of long_g, of g_at_time on a 400-point grid),
#: captured from main at 4b0142e9: what the dial, the Stats g figures and the export read.
MAIN_G = {
    "late20": ("gps", "243c48585312a06c", "1edba25a351c6b95", "528eca17239d7500", "2de8e021c55b4826"),
    "first20": ("gps", "dd7a02423fcca11c", "92f6c0fec99c9022", "4b9fb6d735645e30", "41658e1bf0b2056e"),
    "islands": ("gps", "5f52c2e9a3496ce8", "a6c2daa5841f4386", "739b6a95c0ca5789", "3845456fcdf8ff60"),
    "heat3": ("accl", "958fbfcab0933e5d", "8313b29494a1f084", "2087ddb8a8de86e0", "27e6ed66f04d3b8b"),
    "dop90": ("gps", "2aafb7b04dccbad9", "9b15507ba98b17a6", "1d054de8a5f52936", "47824675d71678af"),
}


def test_partial_gps_shows_the_same_g_as_main():
    """The verdict is not the source: on every partial shape the g series is main's, byte for byte."""
    for name, want in MAIN_G.items():
        s = _session(name)
        gm = s._gmeter
        got = (s.gmeter_source(), _h(gm.times), _h(gm.lat_g), _h(gm.long_g), _g_at_hash(s))
        assert got == want, (name, got, want)
        assert gm.coverage is not None, f"{name}: did not take the partial path"
        print(f"  {name}: source {got[0]}, g series and g_at_time identical to main")
    print("ok  partial GPS: the g shown is main's")


# --------------------------------------------------------------- 3. partial GPS: the overlap only
#: The hand-computed overlap: (n, r, gain), studio/docs/gmeter-validation.md.
HAND = {
    "late20": (7973, 0.8901, 1.1405),
    "first20": (9771, 0.8899, 1.1292),
    "islands": (37643, 0.8743, 1.1267),
}


def test_partial_gps_is_checked_only_where_both_instruments_exist():
    for name, (n, r, gain) in HAND.items():
        s = _session(name)
        c = s.gmeter_cross()
        # On main each of these read DISAGREE.
        assert c is not None and c.ok and not c.loose_fit, (name, c and c.summary())
        assert c.n == n, (name, c.n, n)
        assert abs(c.lat_corr - r) <= _TOL and abs(c.lat_gain - gain) <= _TOL, (name, c)
        cov = s.gmeter_coverage()
        assert cov is not None and cov.judged and cov.explains_source, name
        assert _share_without(s) > 1.98 * gmeter.PARTIAL_GPS_MIN_SHARE, (name, _share_without(s))
        assert cov.moving_s >= gmeter.CROSS_CHECK_MIN_OVERLAP_S, (name, cov.moving_s)
        print(f"  {name}: AGREE n={c.n} r={c.lat_corr:+.4f} gain ×{c.lat_gain:.4f} — "
              f"{cov.checked_over()}")
    late = _session("late20").gmeter_coverage()
    assert late.checked_over() == ("checked over the 0:39 of driving with GPS; 80 % of the 4:39 of "
                                   "footage had no usable GPS fix"), late.checked_over()
    print("ok  partial GPS: the verdict, n, r and gain come from the overlap")


def test_a_bad_accelerometer_still_disagrees_on_the_restricted_path():
    """Late-20 %, the accelerometer's lateral element scaled ×1.6: the restricted check still
    catches it (and main's path showed GPS g there anyway)."""
    from studio.ingest import read_recording
    s = _session("late20")
    accl = np.asarray(read_recording(_paths_of(s))[5], float).copy()
    _lo, lat_ref, _f, _l, _m = gmeter._gps_derived_g(s.tt, s.tx, s.ty, s.tv / 3.6)
    inside = (accl[:, 0] >= s.tt[0]) & (accl[:, 0] <= s.tt[-1])
    ref = np.interp(accl[inside, 0], s.tt, lat_ref)
    k = 40      # 0.2 s boxcar before choosing the element that carries the cornering
    col = max((1, 2, 3), key=lambda c: abs(np.corrcoef(
        np.convolve(accl[inside, c], np.ones(k) / k, "same"), ref)[0, 1]))
    accl[:, col] *= 1.6
    gm = _compute(s, accl=accl)
    assert gm.coverage is not None and gm.coverage.judged, gm.coverage
    assert gm.cross is not None and not gm.cross.ok, gm.cross and gm.cross.summary()
    assert gm.coverage.refusal() is None, "a DISAGREE is the reason; coverage must not be blamed"
    print(f"  ×1.6 on element {col}: {gm.cross.summary()}")
    print("ok  a ×1.6 accelerometer reads DISAGREE where both exist")


# --------------------------------------------------------------- 4. the floor
def test_too_little_overlap_is_not_judged():
    """The late-20 % recording's trace cut to its first 5, 15 and 25 s, through the strip-based
    switch the app uses: no verdict, the g main showed, and the reason."""
    s = _session("late20")
    for secs in (5, 15, 25):
        gm = _compute(s, k=secs * 10)
        # On main each of these printed a verdict on a few seconds of GPS.
        assert gm.cross is None, (secs, gm.cross.summary())
        cov = gm.coverage
        assert cov is not None and not cov.judged, secs
        assert cov.not_checked() == (
            f"only 0:{secs - 1:02d} of driving has GPS, and a check needs 0:35; 80 % of the "
            f"4:39 of footage had no usable GPS fix"), cov.not_checked()
        print(f"  {secs} s of GPS: not judged — {cov.not_checked()}")
    print("ok  below CROSS_CHECK_MIN_OVERLAP_S: no verdict, and the reason")


def test_the_two_figures_cannot_read_equal_below_the_floor():
    """34.504 s of driving rounds to 0:35, the floor it falls short of: the measured one floors."""
    cov = gmeter.GpsCoverage(footage_s=279.0, no_fix_share=0.8, moving_s=34.504, judged=False)
    assert cov.not_checked().startswith("only 0:34 of driving has GPS, and a check needs 0:35"), (
        cov.not_checked())
    print("ok  34.504 s reads 0:34 against the 0:35 it needs")


# --------------------------------------------------------------- 5. the switch
def test_at_the_threshold_the_figures_move():
    """A recording that locks at 26 % of its length: 25.9 % without a fix, just over the threshold.
    Both sides read AGREE; n, r and gain move (stated in PARTIAL_GPS_MIN_SHARE)."""
    s = _session("from26")
    restricted = s.gmeter_cross()
    # On main there is one path: the whole recording, n = 74,800.
    assert restricted.n == 52068 and restricted.ok, restricted
    share = _share_without(s)
    assert gmeter.PARTIAL_GPS_MIN_SHARE < share < 0.26, share
    saved = gmeter.PARTIAL_GPS_MIN_SHARE
    try:
        gmeter.PARTIAL_GPS_MIN_SHARE = share + 1e-4
        whole = Session.load(_paths_of(s)).gmeter_cross()
    finally:
        gmeter.PARTIAL_GPS_MIN_SHARE = saved
    assert whole.n == 74800 and whole.ok, whole
    print(f"  share {share:.2%}: main path n={whole.n} r={whole.lat_corr:+.3f} gain "
          f"×{whole.lat_gain:.3f} | restricted n={restricted.n} r={restricted.lat_corr:+.3f} "
          f"gain ×{restricted.lat_gain:.3f}; both AGREE")
    print("ok  locking late at the threshold: the figures move, the verdict does not")


def test_a_mid_recording_hole_at_the_threshold_flips_the_verdict():
    """Lock kept, 90 s of fixes rejected mid-way (25.9 % without a usable fix): main's path reads
    DISAGREE — its reference runs straight across the hole — and the restricted check, computed
    where both exist, AGREE. The g shown stays main's (test 2)."""
    s = _session("dop90")
    c = s.gmeter_cross()
    share = _share_without(s)
    assert gmeter.PARTIAL_GPS_MIN_SHARE < share < 0.26, share
    # On main: n 74,800, r +0.741, gain ×1.339, DISAGREE.
    assert c.ok and c.n == 48732, c
    saved = gmeter.PARTIAL_GPS_MIN_SHARE
    try:
        gmeter.PARTIAL_GPS_MIN_SHARE = share + 1e-4
        whole = Session.load(_paths_of(s)).gmeter_cross()
    finally:
        gmeter.PARTIAL_GPS_MIN_SHARE = saved
    assert not whole.ok and whole.n == 74800, whole
    print(f"  share {share:.2%}: main path DISAGREE r={whole.lat_corr:+.3f} ×{whole.lat_gain:.3f}"
          f" | restricted AGREE r={c.lat_corr:+.3f} ×{c.lat_gain:.3f}")
    print("ok  a mid-recording hole: the verdict differs at the switch, stated")


# --------------------------------------------------------------- 6. what DATA TRUST says
def test_data_trust_says_what_was_checked_and_what_is_shown():
    """The one widget test here (offscreen, no window): the card's g rows on the partial path."""
    from _qtapp import themed_app
    _app = themed_app()
    from studio.stats_trust import TrustSection

    def rows(session):
        sec = TrustSection()
        sec.refresh(session)
        return {t: v for t, v, _c in sec.card.rows()}, sec.card.toolTip()

    s = _session("late20")
    got, tip = rows(s)
    # On main: "DISAGREE · lateral r=+0.48 · lateral gain ×2.12 · …" over a plain GPS source row.
    assert got["IMU↔GPS cross-check"] == (
        "agree · the accelerometer's cornering force matches the GPS path's within 14 % (checked "
        "over the 0:39 of driving with GPS; 80 % of the 4:39 of footage had no usable GPS fix)"), (
        got["IMU↔GPS cross-check"])
    assert got["g-meter"] == (
        "GPS lateral · GPS-derived longitudinal — the accelerometer is not shown: 80 % of the 4:39 "
        "of footage had no usable GPS fix, and without GPS its forward and sideways axes cannot be "
        "found"), got["g-meter"]
    assert ("g cross-check on PARTIAL GPS: 80 % of the 4:39 of footage had no usable GPS fix (the "
            "switch is at 25 %), so it compared only the 0:39 of driving with GPS (a verdict "
            "needs 0:35).") in tip, tip
    # …and with 15 s of GPS: no verdict, said as such.
    saved = s._gmeter
    try:
        s._gmeter = _compute(s, k=150)
        got, _tip = rows(s)
    finally:
        s._gmeter = saved
    assert got["IMU↔GPS cross-check"] == (
        "not checked · only 0:14 of driving has GPS, and a check needs 0:35; 80 % of the 4:39 of "
        "footage had no usable GPS fix"), got["IMU↔GPS cross-check"]
    print("ok  DATA TRUST: what was checked, over what, and why the GPS's g is shown")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} partial-GPS cross-check tests passed")
