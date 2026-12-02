"""A recording whose GPS never made a trace still carries its accelerometer — and the app says so.

WHY THIS FILE EXISTS (wave 42, "the file that goes wrong"). A GoPro whose receiver never reached a
3D lock writes a full IMU stream and no usable fix. `load.load_recording` returned NO IMU when no GPS
fix survived cleaning, so the Session could not tell that recording from a camera that has no
accelerometer, and DATA TRUST said "⚠ no accelerometer in this recording" of a recording that has
one (the g-meter toggle's tooltip said "No accelerometer data in this recording" with it). Both are
now said only when the recording carries no accelerometer stream.

What does NOT change, and is pinned here: nothing is built from that accelerometer. The g-meter
splits it into forward and sideways along the GPS heading and checks it against the GPS path, and
there is no path — so no g series, no cross-check, no rotation channel, exactly as before. The
sentence changes; what the app shows does not.

The recordings: a two-lap synthetic GoPro (`synth_gopro`, its own RECORDING_NUMBER and start
clock) whose every GPS row is rewritten as no-fix, and the bundled `karma.mp4` — no GPS stream at
all, and (a premise the suite had wrong) an accelerometer: 2,397 ACCL samples, no GRAV or CORI.
Every bundled clip carries an accelerometer stream, so the no-accelerometer sentence is pinned on a
stand-in session.

Run: python tests/test_accelerometer_without_gps.py   (~10 s)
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

from studio import load  # noqa: E402
from studio.session import Session  # noqa: E402
from studio.stats_common import NO_GMETER_VERDICT  # noqa: E402

_KARMA = os.path.join(_REPO, "3rdparty", "gpmf-parser", "samples", "karma.mp4")
_TMP = tempfile.TemporaryDirectory(prefix="accl_without_gps_")
_PATHS: list[str] = []


def _no_fix_recording() -> list[str]:
    """Two laps, one chapter, every GPS row a no-fix row (zero position, DOP 99.99, fix 0)."""
    if _PATHS:
        return _PATHS
    from studio.dev import synth_gopro as sg
    gps_rows = sg._gps_rows

    def no_fix(truth, rng, gps_noise):
        media, rows = gps_rows(truth, rng, gps_noise)
        out = []
        for r in rows:
            v = list(struct.unpack(">7i2H", r))
            v[0] = v[1] = v[2] = v[3] = v[4] = 0
            v[7], v[8] = 9999, 0
            out.append(struct.pack(">7i2H", *v))
        return media, out

    saved = (sg._gps_rows, sg.START_UTC, sg.RECORDING_NUMBER)
    try:
        sg._gps_rows = no_fix
        sg.START_UTC = sg.START_UTC.replace(hour=8, minute=42)
        sg.RECORDING_NUMBER = 9421
        _PATHS.extend(sg.generate(os.path.join(_TMP.name, "nofix"), laps=2, chapters=1).paths)
    finally:
        sg._gps_rows, sg.START_UTC, sg.RECORDING_NUMBER = saved
    return _PATHS


def test_loader_hands_over_the_imu_without_a_trace():
    """On main `imu` came back None here, which is what erased the accelerometer."""
    laps, _cs, _v, _cm, imu, _track, tq, _strip = load.load_recording(_no_fix_recording())
    assert laps.point_count() == 0, "a no-fix recording must keep no GPS trace"
    assert tq.clock == "no_gps_trace", tq.clock
    assert imu is not None, "the loader dropped the IMU of a recording with no GPS trace"
    accl = imu[0]
    assert accl is not None and len(accl) > 1000, "the synthetic IMU was not read"
    print(f"ok  no GPS trace, IMU handed over ({len(accl)} accelerometer samples)")


def test_session_knows_the_accelerometer_is_there_and_builds_nothing():
    s = Session.load(_no_fix_recording())
    assert s.accelerometer_without_gps(), "the session lost the fact that an accelerometer exists"
    # …and nothing is built from it: what the app SHOWS is unchanged.
    assert not s.has_gmeter and s.gmeter_cross() is None and s.gmeter_axis() is None
    assert not s.has_rotation and s.rotation_cross() is None
    karma = Session.load([_KARMA])
    assert karma.accelerometer_without_gps(), "karma.mp4 carries an ACCL stream and no GPS"
    # …and no GRAV/CORI, so it could not be used even with GPS; the synthetic has both.
    assert karma.accelerometer_unorientable()
    assert not Session.load(_no_fix_recording()).accelerometer_unorientable()
    assert not karma.has_gmeter and not karma.has_rotation
    print("ok  accelerometer present without GPS: said, nothing built (synthetic and karma.mp4)")


def test_data_trust_says_the_accelerometer_was_not_used_and_why():
    """The DATA TRUST g-meter row: never "no accelerometer" of a recording that has one."""
    from _qtapp import themed_app
    _app = themed_app()
    from studio.stats_trust import TrustSection

    def g_row(session):
        sec = TrustSection()
        sec.refresh(session)
        rows = {t: v for t, v, _c in sec.card.rows()}
        verdicts = {t: v for (t, _v, _c), v in
                    zip(sec.card.rows(), sec.card.verdicts(), strict=True)}
        return rows["g-meter"], verdicts["g-meter"]

    value, verdict = g_row(Session.load(_no_fix_recording()))
    assert NO_GMETER_VERDICT not in value, value
    from studio.stats_trust import NO_GPS_FOR_ACCL_CLAUSE  # after the assert main fails on
    assert value == "the accelerometer was not used" + NO_GPS_FOR_ACCL_CLAUSE, value
    assert value == ("the accelerometer was not used: there is no GPS trace to check it against or "
                     "to tell its forward from its sideways axis — lateral g, braking g and grip "
                     "are unavailable."), value
    assert verdict.words == "the accelerometer was not used", verdict
    value, _verdict = g_row(Session.load([_KARMA]))
    # Both reasons hold for karma.mp4, so both are given (wave 42 review).
    assert value == ('the accelerometer was not used: it comes without the gravity and orientation streams neede'
                     'd to take gravity out of it, and there is no GPS trace to check it against or to tell its '
                     'forward from its sideways axis — lateral g, braking g and grip are unavailable.'), value
    # A recording with no accelerometer stream keeps main's sentence, word for word. No real clip
    # is one, so the read surface of `TrustSection.refresh` stands in.
    from types import SimpleNamespace

    from studio import data_quality as dq
    bare = SimpleNamespace(valid_lap_ids=lambda: [], excluded_lap_ids=lambda: [],
                           timing_verified=True, track_name=None,
                           timing_quality=dq.TimingQuality(clock=dq.NO_GPS_TRACE),
                           has_gmeter=False, quality_timeline=dq.empty_timeline(),
                           lap_quality=lambda lid: None, gmeter_cross=lambda: None,
                           dropout_lap_ids=lambda: set())
    value, _verdict = g_row(bare)
    assert value == ("no accelerometer in this recording — lateral g, braking g and grip are "
                     "unavailable."), value
    print("ok  DATA TRUST: 'not used: no GPS trace…' with an accelerometer, 'no accelerometer' "
          "without")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} accelerometer-without-GPS tests passed")
