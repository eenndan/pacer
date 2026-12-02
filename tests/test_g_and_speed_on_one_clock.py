"""The g meter's two contents on one clock: the IMU's drift out, #303's alignment kept.

WHY. `gmeter.compute` lays the GPS speed derivative (`long_g_gps`) on its grid BY TELEMETRY LABEL
and the accelerometer's content (`lat_g`) on the same grid BY ITS MEDIA STAMP, and every analysis
figure reads that grid at telemetry times. #303 measured that by-label join as the best
whole-recording alignment on real footage, and it is — on average. Across a recording it walks with
the camera clock's drift (off from the stamp map by a constant plus drift x elapsed time: 0.16 s
over 100 minutes at 27 ppm), so the figures that pair lateral and longitudinal on one grid —
per-corner grip, grip utilisation, the envelope — slid progressively through a long session. And
the live dial read `long_g_gps` through the stamp map, as if it were IMU content, so it ran ahead
of the playhead by that map's correction (0.17 g rms late in a 100-minute synthetic).

THE RULE PINNED HERE (a ruling, reversible by `gmeter.ONE_AXIS`): `Session._build_gmeter` moves the
IMU content by the stamp map's applied rate about the grid's mean, once, for every consumer —
  * zero drift (an identity clock) is today's meter, the same object;
  * no ramp: a load's label error against its telemetry instant is the same early and late;
  * the mean anchor: averaged over the recording, the error is the by-label join's;
  * the dial reads its longitudinal at the playhead's own telemetry instant, and its lateral on the
    map it had;
  * lap peaks, braking, the DRIVING medians, the longest coast and lap times do not move at all.

Each of the first four was watched failing on the tree before this change (see the PR). The fifth
passes there by construction; it was watched failing against an interpolating version of the shift,
which shaved peaks by up to 0.004 g.

Run: python tests/test_g_and_speed_on_one_clock.py   (~5 s; the last test writes a 14-lap synthetic
GoPro and needs the pixi env's ffmpeg)
"""
import os
import sys
import tempfile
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
from studio.dev import synth_gopro as sg  # noqa: E402
from studio.session import Session  # noqa: E402

SPAN_S = 6000.0                      # 100 minutes, the study's long recording
DRIFT = 27.1e-6                      # the camera's measured rate
OFFSET = 0.021                       # the stamp map's constant, as fitted on the synthetics
LOADS = np.arange(150.0, SPAN_S - 100.0, 300.0)   # one narrow lateral load every 5 minutes


def _drifted_session(clock):
    """A bare Session whose g meter `gmeter.compute` "builds" from known content, through the real
    `_build_gmeter`: lateral loads at known TELEMETRY instants, stamped where the stamp map puts
    them (as the camera stamps its ACCL), and a GPS longitudinal laid by telemetry label."""
    stamp = clock.without_gps_lag()
    t = np.arange(0.0, SPAN_S, 1.0 / gmeter.OUTPUT_HZ)
    lat = 0.3 * np.sin(2.0 * np.pi * t / 2.7)          # ordinary cornering, under every load
    for c in LOADS:
        lat[np.abs(t - stamp.to_media(c)) < 0.05] = 1.0
    long_gps = np.sin(2.0 * np.pi * t / 4.0)          # a 4 s swing: a 0.17 s slip is ~0.26 g
    built = gmeter.GMeter(times=t, lat_g=lat, long_g=np.zeros(len(t)), cross=None,
                          source="accl", long_g_gps=long_gps)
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


def _load_errors(gm):
    """Each load's label error against its telemetry instant, read as every consumer reads the grid."""
    out = []
    for c in LOADS:
        near = np.abs(gm.times - c) < 1.0
        load = gm.times[near][gm.lat_g[near] > 0.5]
        out.append(float(load.mean()) - c)
    return np.array(out)


_CLOCK = media_clock.MediaClock(rate=1.0 + DRIFT, offset=OFFSET, gps_lag=0.43)


def test_zero_drift_is_todays_meter():
    """An identity clock leaves the meter exactly as `compute` built it — the same object — and the
    dial reads what it read."""
    s, built = _drifted_session(media_clock.IDENTITY)
    assert s._gmeter is built, "a zero-drift recording must keep today's meter untouched"
    for t in (10.0, 2999.37, 5900.01):
        assert s.g_at_time(t) == built.at_time(t), t
    print("ok zero drift: the meter compute built, untouched; the dial reads what it read")


def test_no_ramp_on_a_drifted_recording():
    """By label, a load's error walked from +0.02 s (2.5 minutes in) to +0.18 s (97.5 minutes in);
    on one axis it is the same at every load, to the grid's half sample."""
    s, built = _drifted_session(_CLOCK)
    before, after = _load_errors(built), _load_errors(s._gmeter)
    assert np.ptp(before) > 0.14, f"the fixture must carry the walk, spread {np.ptp(before):.3f} s"
    assert np.ptp(after) <= 0.021, (
        f"the label join must not walk across the recording: {after[0]:+.3f} s at "
        f"{LOADS[0]:.0f} s, {after[-1]:+.3f} s at {LOADS[-1]:.0f} s")
    print(f"ok no ramp: load error {before[0]:+.3f} -> {before[-1]:+.3f} s by label, "
          f"{after.min():+.3f} .. {after.max():+.3f} s on one axis")


def test_the_mean_anchor_keeps_the_label_joins_alignment():
    """#303's measured whole-recording alignment is the by-label join; the drift comes out about
    the recording's mean, so the mean error is the label join's to the sample — and the loads did
    move (no vacuous pass)."""
    s, built = _drifted_session(_CLOCK)
    before, after = _load_errors(built), _load_errors(s._gmeter)
    assert np.abs(after - before).max() > 0.05, "the drift must actually come out"
    assert abs(after.mean() - before.mean()) < 0.005, (before.mean(), after.mean())
    print(f"ok mean anchor: mean load error {before.mean():+.4f} s by label, "
          f"{after.mean():+.4f} s on one axis")


def test_the_dial_reads_the_playheads_instant_late_in_a_long_recording():
    """`g_at_time(t)`'s longitudinal is the GPS speed derivative at telemetry `t`; through the stamp
    map it read `t + correction` (+0.18 s here). Its lateral keeps the stamp map: the sample
    STAMPED where the map puts `t`, wherever the drift removal moved it."""
    s, built = _drifted_session(_CLOCK)
    stamp = _CLOCK.without_gps_lag()
    for t in (5800.003, 5850.511, 5901.27):
        lat, lon, _tot = s.g_at_time(t)
        want = float(np.interp(t, built.times, built.long_g_gps))
        assert abs(lon - want) < 0.02, (
            f"the dial's longitudinal at {t} s must be the playhead's instant: {lon:+.3f} g, "
            f"{want:+.3f} g there (the stamp map's read: "
            f"{built.at_time(stamp.to_media(t))[1]:+.3f} g)")
        assert lat == built.at_time(stamp.to_media(t))[0], t
    print("ok dial: longitudinal at the playhead's instant late on; lateral on its own map")


def test_peaks_braking_and_lap_times_do_not_move():
    """Through the real loader, on a drifted synthetic (14 laps, 100 ppm planted so the shift is
    sample-sized): every lap's peak lateral and braking g, braking and coasting time, the threshold,
    the DRIVING medians, the longest coast and the lap times are identical to the meter `compute`
    built — while per-corner grip does move (no vacuous pass)."""
    built = []
    saved = gmeter.compute

    def spy(*a, **k):
        built.append(saved(*a, **k))
        return built[-1]

    with tempfile.TemporaryDirectory(prefix="g_one_clock_") as tmp:
        rec = sg.generate(os.path.join(tmp, "rec"), laps=14, media_ppm=100.0)
        gmeter.compute = spy
        try:
            s = Session.load(rec.paths)
        finally:
            gmeter.compute = saved

    def figures(gm):
        s._gmeter = gm
        s._stats = s._build_session_stats()
        s._driving = s._build_driving_channels()
        st = s.stats
        rows = [(r.time, r.peak_lat_g, r.peak_brake_g, r.brake_s, r.coast_s)
                for r in st.lap_stats()]
        grip = [s.driving.lap_corner_grip(i) for i in s.valid_lap_ids()]
        return (rows, st.session_peak_g(), st.driving_medians(), st.longest_coast_s(),
                s.driving.thresholds().theta_b), grip

    shipped = s._gmeter
    assert shipped is not built[-1], "the drifted recording's meter must be put on one axis"
    one, grip_one = figures(shipped)
    label, grip_label = figures(built[-1])
    assert one == label, "peaks, braking, medians, coast and lap times must not move at all"
    moved = sum(a != b for ga, gb in zip(grip_one, grip_label, strict=True)
                for a, b in zip(ga, gb, strict=True))
    assert moved > 0, "per-corner grip must move, or the drift removal did nothing here"
    print(f"ok peaks/braking/lap times identical over {len(one[0])} laps; {moved} grip cells moved")


def _run_all():
    fns = [v for k, v in sorted(globals().items()) if k.startswith("test_") and callable(v)]
    for fn in fns:
        fn()
    print(f"\n{len(fns)} one-clock tests passed")


if __name__ == "__main__":
    _run_all()
