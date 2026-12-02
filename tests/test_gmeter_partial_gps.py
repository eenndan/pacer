"""The IMU↔GPS cross-check on a recording with GPS over only PART of it (wave 42).

WHY THIS FILE EXISTS. `gmeter.compute`'s final cross-check ran over every IMU sample of a chapter,
and outside the GPS trace `np.interp` HOLDS the GPS reference and the moving flag at the trace's
edge values. On a recording whose receiver locked only for its last 20 % that compared a live
accelerometer against a flat line: r = +0.48, gain ×2.12, "DISAGREE", and the g-meter switched a
good accelerometer off for GPS-derived g. Cut to where both instruments exist it reads AGREE.

THE RULE (coordinator's default, wave 42 — the owner can reverse it; `gmeter.PARTIAL_GPS_MIN_SHARE`,
`gmeter.PARTIAL_GPS_MAX_GAP_S`, `gmeter.CROSS_CHECK_MIN_OVERLAP_S`):
  * a recording whose receiver had no usable fix over at most 25 % of it (the loader's quality
    strip) keeps main's cross-check BIT FOR BIT — the figures published for real recordings, and
    the golden gate's `gmeter_cross` leaves;
  * above it the verdict, n, r and gain are computed only where both exist (inside the trace, within
    1 s of a fix), and with under 35 s of moving overlap there is no verdict at all: the meter shows
    the GPS-derived g and says the accelerometer could not be checked.

One row per GPS shape, every recording a synthetic GoPro through the REAL loader (own recording
number and start clock each). The main-path rows pin main's own figures as literals; the restricted
rows pin the overlap values computed BY HAND (the IMU-path lateral against the GPS-derived lateral
on the covered moving samples, studio/docs/gmeter-validation.md) within a stated tolerance.

Run: python tests/test_gmeter_partial_gps.py   (~1-2 min: seven recordings)
"""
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


def _no_fix(row: bytes) -> bytes:
    v = list(struct.unpack(">7i2H", row))
    v[0] = v[1] = v[2] = v[3] = v[4] = 0
    v[7], v[8] = 9999, 0                     # DOP 99.99, no fix
    return struct.pack(">7i2H", *v)


def _recording(name: str, laps: int, number: int, minute: int, keep=None) -> list[str]:
    """A two-chapter synthetic GoPro whose GPS rows at media FRACTION f are kept when keep(f)."""
    from studio.dev import synth_gopro as sg
    saved = (sg._gps_rows, sg.START_UTC, sg.RECORDING_NUMBER)
    gps_rows = sg._gps_rows

    def rows(truth, rng, noise):
        media, rws = gps_rows(truth, rng, noise)
        lo, hi = media[0], media[-1]
        return media, [r if keep((m - lo) / (hi - lo)) else _no_fix(r)
                       for m, r in zip(media, rws, strict=True)]

    try:
        if keep is not None:
            sg._gps_rows = rows
        sg.START_UTC = sg.START_UTC.replace(hour=12, minute=minute)
        sg.RECORDING_NUMBER = number
        return sg.generate(os.path.join(_ROOT, name), laps=laps, chapters=2).paths
    finally:
        sg._gps_rows, sg.START_UTC, sg.RECORDING_NUMBER = saved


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
        laps, number, minute, keep = {
            "two": (6, 9301, 1, None),
            "late20": (4, 9306, 6, lambda f: f >= 0.8),
            "first20": (6, 9302, 2, lambda f: f <= 0.2),
            "islands": (6, 9304, 4, lambda f: 0.1 <= f <= 0.35 or 0.6 <= f <= 0.85),
            "from26": (6, 9336, 36, lambda f: f >= 0.26),
        }[name]
        paths = _recording(name, laps, number, minute, keep)
    _SESSIONS[name] = Session.load(paths)
    return _SESSIONS[name]


def _share_without(s: Session) -> float:
    """The share of the recording the receiver had no usable fix in — what decides the path."""
    from studio import data_quality as dq
    return float(np.mean(np.isin(s._quality_timeline.cls, (dq.NO_FIX, dq.POOR))))


def _paths_of(s: Session) -> list[str]:
    return [c.path for c in s.chapters.chapters] if s.chapters is not None else [s.video_path]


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
              f"{share:.1%} without GPS")
    print("ok  full GPS: main's cross-check, bit for bit")


# --------------------------------------------------------------- 2. partial GPS: the overlap only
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
        # On main each of these read DISAGREE and threw the accelerometer away.
        assert c is not None and c.ok and not c.loose_fit, (name, c and c.summary())
        assert s.gmeter_source() == "accl", name
        assert c.n == n, (name, c.n, n)
        assert abs(c.lat_corr - r) <= _TOL and abs(c.lat_gain - gain) <= _TOL, (name, c)
        cov = s.gmeter_coverage()
        assert cov is not None and cov.judged, name
        assert _share_without(s) > 1.98 * gmeter.PARTIAL_GPS_MIN_SHARE, (name, _share_without(s))
        assert cov.moving_s >= gmeter.CROSS_CHECK_MIN_OVERLAP_S, (name, cov.moving_s)
        print(f"  {name}: AGREE n={c.n} r={c.lat_corr:+.4f} gain ×{c.lat_gain:.4f} — "
              f"{cov.checked_over()}")
    late = _session("late20").gmeter_coverage()
    assert late.checked_over() == "checked over the 0:40 with GPS of 4:38", late.checked_over()
    print("ok  partial GPS: the verdict, n, r and gain come from the overlap")


# --------------------------------------------------------------- 3. the floor
def test_too_little_overlap_is_not_judged_and_shows_gps_g():
    """The late-20 % recording's trace cut to its first 5, 15 and 25 s: no verdict, GPS g, words."""
    from studio.ingest import read_recording
    s = _session("late20")
    accl, grav, cori = read_recording(_paths_of(s))[5:8]
    tt, tx, ty, tv = (np.asarray(a, float) for a in (s.tt, s.tx, s.ty, s.tv))
    chs = s.chapters.chapters
    seg = [(c.offset, chs[i + 1].offset if i + 1 < len(chs) else c.offset + 1e9)
           for i, c in enumerate(chs)]
    for secs in (5, 15, 25):
        k = secs * 10
        gm = gmeter.compute(accl, grav, cori, tt[:k], tx[:k], ty[:k], tv[:k] / 3.6, seg)
        # On main each of these printed a verdict on a few seconds of GPS.
        assert gm.cross is None, (secs, gm.cross.summary())
        assert gm.source == "gps" and gm.has_data, (secs, gm.source)
        cov = gm.coverage
        assert cov is not None and not cov.judged, secs
        assert cov.refusal() == (
            f"it could not be checked, because only 0:{secs:02d} of driving in this 4:38 "
            f"recording has GPS (a check needs 0:35)"), cov.refusal()
        print(f"  {secs} s of GPS: not judged — {cov.refusal()}")
    print("ok  below CROSS_CHECK_MIN_OVERLAP_S: no verdict, GPS-derived g, and the reason")


# --------------------------------------------------------------- 4. the threshold
def test_at_the_threshold_the_numbers_move_and_the_verdict_does_not():
    """A recording that locks at 26 % of its length: 25.9 % without a fix, just over the threshold.
    Both sides of the switch read AGREE; n, r and gain move (stated in PARTIAL_GPS_MIN_SHARE)."""
    s = _session("from26")
    restricted = s.gmeter_cross()
    # On main there is one path: the whole recording, n = 74,800.
    assert restricted.n == 52068 and restricted.ok, restricted
    share = _share_without(s)
    assert gmeter.PARTIAL_GPS_MIN_SHARE < share < 0.26, share
    assert s.gmeter_coverage() is not None
    saved = gmeter.PARTIAL_GPS_MIN_SHARE
    try:
        gmeter.PARTIAL_GPS_MIN_SHARE = share + 1e-4
        main = Session.load(_paths_of(s))
    finally:
        gmeter.PARTIAL_GPS_MIN_SHARE = saved
    whole = main.gmeter_cross()
    assert main.gmeter_coverage() is None and whole.ok, whole
    assert whole.n == 74800, whole.n
    print(f"  share {share:.2%}: main path n={whole.n} r={whole.lat_corr:+.3f} gain "
          f"×{whole.lat_gain:.3f} | restricted n={restricted.n} r={restricted.lat_corr:+.3f} "
          f"gain ×{restricted.lat_gain:.3f}; both AGREE")
    print("ok  at the threshold: the verdict is continuous, the figures are not")


# --------------------------------------------------------------- 5. what DATA TRUST says
def test_data_trust_says_what_was_checked_and_what_was_not():
    """The one widget test here (offscreen, no window): the card's IMU rows on both partial paths."""
    from _qtapp import themed_app
    _app = themed_app()
    from studio.ingest import read_recording
    from studio.stats_trust import TrustSection

    def rows(session):
        sec = TrustSection()
        sec.refresh(session)
        return {t: v for t, v, _c in sec.card.rows()}, sec.card.toolTip()

    s = _session("late20")
    got, tip = rows(s)
    # On main: "DISAGREE · lateral r=+0.48 · lateral gain ×2.12 · …" and a GPS-derived g-meter.
    assert got["IMU↔GPS cross-check"] == (
        "agree · the g-meter's cornering force matches the GPS path's within 14 % "
        "(checked over the 0:40 with GPS of 4:38)"), got["IMU↔GPS cross-check"]
    assert got["g-meter"] == "IMU lateral · GPS-derived longitudinal", got["g-meter"]
    assert ("g cross-check on PARTIAL GPS: 86% of the IMU samples have no GPS, so it compared "
            "only the 0:40 with GPS of 4:38 (0:40 of it moving; a verdict needs 0:35).") in tip
    # …and with 15 s of GPS: no verdict row, and the g-meter row says why the IMU was not used.
    accl, grav, cori = read_recording(_paths_of(s))[5:8]
    chs = s.chapters.chapters
    seg = [(c.offset, chs[i + 1].offset if i + 1 < len(chs) else c.offset + 1e9)
           for i, c in enumerate(chs)]
    saved = s._gmeter
    try:
        s._gmeter = gmeter.compute(accl, grav, cori, s.tt[:150], s.tx[:150], s.ty[:150],
                                   s.tv[:150] / 3.6, seg)
        got, _tip = rows(s)
    finally:
        s._gmeter = saved
    assert "IMU↔GPS cross-check" not in got, got
    assert got["g-meter"] == (
        "GPS lateral · GPS-derived longitudinal — the accelerometer was not used: it could not "
        "be checked, because only 0:15 of driving in this 4:38 recording has GPS (a check needs "
        "0:35)"), got["g-meter"]
    print("ok  DATA TRUST: 'checked over the 0:40 with GPS of 4:38', and 'could not be checked'")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} partial-GPS cross-check tests passed")
