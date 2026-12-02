"""The g dial's two contents, each read on its own clock: the braking g at the playhead's instant.

WHY. `gmeter.compute` lays two contents on one grid: the accelerometer's lateral (`lat_g`) BY ITS
MEDIA STAMP, and the GPS speed derivative (`long_g_gps`, the dial's braking/acceleration g) BY
TELEMETRY LABEL. `Session.g_at_time` crosses the stamp map to find the lateral, which is right for
IMU content (#309, T9) — and read the longitudinal at that same sample, which put GPS content
through a map its values are not on. It ran ahead of the playhead by the map's correction: 0.035 g
rms against the same-instant value on the 12-minute demo, 0.172 g rms (0.72 g worst) in the last
ten minutes of a 100-minute synthetic at 27 ppm. Now the longitudinal is read at the playhead's own
telemetry instant (0.0065 / 0.0067 g, the nearest-sample pick) and the lateral is the very sample it
was. The rule is that each column is read on the clock its CONTENT lives on, so a GPS-only meter
(the IMU absent, refused or failing the cross-check: GPS content in both columns, on a telemetry
grid) is read at the playhead's instant in both — through the stamp map both ran ahead.

Not changed, on purpose: the analysis join. Every figure that reads the grid at lap times reads it
by label, a measured choice (#303); moving the IMU content onto a drift-corrected axis was measured
and refused (studio/docs/refused-2026-09.md §48). The last test pins that the meter is still the one
`compute` built under a drifted clock.

The dial tests were watched failing on the tree before this change (see the PR); the zero-drift and
untouched-meter ones pass there by construction.

Run: python tests/test_g_and_speed_on_one_clock.py   (~1 s)
"""
import os
import sys
from types import SimpleNamespace

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import numpy as np  # noqa: E402
from PySide6.QtWidgets import QApplication  # noqa: E402

_APP = QApplication.instance() or QApplication([])

from _synthetic import bare_session  # noqa: E402

from studio import gmeter, media_clock  # noqa: E402

SPAN_S = 6000.0                      # 100 minutes, the study's long recording
DRIFT = 27.1e-6                      # the camera's measured rate
OFFSET = 0.021                       # the stamp map's constant, as fitted on the synthetics
_CLOCK = media_clock.MediaClock(rate=1.0 + DRIFT, offset=OFFSET, gps_lag=0.43)


def _session(clock, built=None):
    """A bare Session whose g meter `gmeter.compute` "builds", through the real `_build_gmeter`:
    by default an IMU lateral on the media grid, and a GPS longitudinal laid on it by telemetry
    label (a 4 s swing, so a 0.17 s slip reads ~0.26 g)."""
    t = np.arange(0.0, SPAN_S, 1.0 / gmeter.OUTPUT_HZ)
    if built is None:
        built = gmeter.GMeter(times=t, lat_g=0.8 * np.sin(2.0 * np.pi * t / 2.7),
                              long_g=np.zeros(len(t)), cross=None, source="accl",
                              long_g_gps=np.sin(2.0 * np.pi * t / 4.0))
    s = bare_session()
    s.chapters = SimpleNamespace(media_clock=clock, chapters=[SimpleNamespace(offset=0.0)])
    s.tt = np.arange(0.0, SPAN_S, 0.1)
    s.tx = s.ty = np.zeros(len(s.tt))
    s.tv = np.full(len(s.tt), 60.0)
    saved = gmeter.compute
    gmeter.compute = lambda *a, **k: built
    try:
        s._build_gmeter(None, None, None)
    finally:
        gmeter.compute = saved
    return s, built


def _check_dial(times):
    s, built = _session(_CLOCK)
    stamp = _CLOCK.without_gps_lag()
    for t in times:
        lat, lon, _tot = s.g_at_time(t)
        want = float(np.interp(t, built.times, built.long_g_gps))
        assert abs(lon - want) < 0.02, (
            f"the dial's longitudinal at {t} s must be the playhead's instant: {lon:+.3f} g, "
            f"{want:+.3f} g there (the stamp map's read: "
            f"{built.at_time(stamp.to_media(t))[1]:+.3f} g)")
        assert lat == built.at_time(stamp.to_media(t))[0], f"the lateral must not move at {t} s"


def test_the_dial_reads_the_playheads_instant_early_in_a_recording():
    """Early on the stamp map's correction is its constant (+0.02 s): still a slip, still gone."""
    _check_dial((61.013, 120.507, 299.27))
    print("ok dial early: longitudinal at the playhead's instant; lateral the same sample")


def test_the_dial_reads_the_playheads_instant_late_in_a_long_recording():
    """98 minutes in, the correction is +0.18 s; the longitudinal is still the same-instant value."""
    _check_dial((5800.003, 5850.511, 5901.27))
    print("ok dial late: longitudinal at the playhead's instant; lateral the same sample")


def test_a_gps_only_meter_reads_both_columns_at_the_playheads_instant():
    """When the IMU is absent, refused or fails the cross-check, the meter is `_resample_gps_only`:
    GPS content in BOTH columns, on the TELEMETRY axis. Late in a drifting recording both must be
    the same-instant values; through the stamp map both read +0.18 s ahead."""
    gt = np.arange(0.0, SPAN_S, 0.1)
    built = gmeter._resample_gps_only(gt, np.sin(2.0 * np.pi * gt / 4.0),
                                      0.8 * np.sin(2.0 * np.pi * gt / 2.7))
    assert built.source == "gps" and built.long_g_gps is None
    s, _ = _session(_CLOCK, built)
    assert s._gmeter is built
    for t in (5800.003, 5850.511, 5901.27):
        lat, lon, _tot = s.g_at_time(t)
        want_lat = float(np.interp(t, built.times, built.lat_g))
        want_lon = float(np.interp(t, built.times, built.long_g))
        assert abs(lat - want_lat) < 0.02 and abs(lon - want_lon) < 0.02, (
            f"a GPS-only meter at {t} s must read the playhead's instant: lateral {lat:+.3f} g vs "
            f"{want_lat:+.3f} g, longitudinal {lon:+.3f} g vs {want_lon:+.3f} g")
    print("ok GPS-only meter: both columns at the playhead's instant late on")


def test_zero_drift_reads_what_it_read():
    """An identity clock: both contents land on one sample, exactly the old read."""
    s, built = _session(media_clock.IDENTITY)
    for t in (10.0, 2999.37, 5900.01):
        assert s.g_at_time(t) == built.at_time(t), t
    print("ok zero drift: the dial reads what it read")


def test_the_analysis_join_is_untouched():
    """The refused axis move (§48) is not here: under a drifted clock the meter every analysis
    figure reads is the one `compute` built, the same object."""
    s, built = _session(_CLOCK)
    assert s._gmeter is built
    print("ok analysis join: the meter compute built, untouched under a drifted clock")


def _run_all():
    fns = [v for k, v in sorted(globals().items()) if k.startswith("test_") and callable(v)]
    for fn in fns:
        fn()
    print(f"\n{len(fns)} dial-clock tests passed")


if __name__ == "__main__":
    _run_all()
