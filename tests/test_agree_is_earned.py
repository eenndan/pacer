"""DATA TRUST says "agree" in green only where the measurement earns the word.

WHY THIS FILE EXISTS. The card's two cross-check rows said green "agree" / "agrees" on cases a
synthetic study showed were not agreement:

  * IMU↔GPS. The check passes (`CrossCheck.ok`, which ALSO picks the meter's g source) at lateral
    r ≥ 0.4 with an RMS size ratio in [0.8, 1.25]. RMS counts noise, so noise fakes the size: an
    IMU reading 48 % of the true cornering plus band-limited noise printed "agree · … matches the
    GPS path's within 1 %" at r = 0.48, and an IMU 1.65 s late read green at r = 0.46. Every cell
    where noise faked the size had r ≤ 0.70; every clean one r ≥ 0.82.
  * Rotation. The check weighs only the gyro's closed-lap ratio; a path reference 31 % off read
    green "agrees · … within 30.9 %".

The rulings (CTO defaults, display only): below `stats_trust.AGREE_MIN_CORR` the IMU row says what
was measured — a loose fit, r printed, and NO size claim (below it the RMS size counts noise) — in
plain ink, and the load log says the same word; a rotation path whose PRINTED error is past the
gyro's own ±10 % band reads "gyro agrees, path off" in caution, naming both numbers. `ok` is not touched: the meter
keeps using the IMU in the loose band, and that is asserted here too.

The recordings are `synth_gopro`'s with a fault added inside its own rigid-body IMU (`_imu`), so the
app's whole g-meter pipeline — mount fit, CORI yaw windows, smoothing — runs on them, through the
real `Session.load` and the real DATA TRUST card. Four loads, shared; the boundaries are stand-in
checks on the clean one, their `ok` recomputed by the app's own rule.

Run: QT_QPA_PLATFORM=offscreen python tests/test_agree_is_earned.py   (~1 min)
"""
import dataclasses
import logging
import os
import sys
import tempfile

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")
_HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(_HERE))
sys.path.insert(0, _HERE)

import numpy as np  # noqa: E402
from _qtapp import themed_app  # noqa: E402

_APP = themed_app()

from studio import gmeter, rotation  # noqa: E402
from studio.stats_trust import AGREE_MIN_CORR, CAUTION, GOOD, NEUTRAL, TrustSection  # noqa: E402

IMU, ROT = "IMU↔GPS cross-check", "Rotation cross-check"
_TMP = tempfile.TemporaryDirectory(prefix="agree_earned_")
_SESSIONS: dict = {}
_LOG: dict = {}          # name -> the load's log messages

# Main's words for the clean recording, character for character (a86740df).
MAIN_CLEAN = {
    IMU: "agree · the g-meter's cornering force matches the GPS path's within 14 %",
    ROT: ("agrees · the gyro and the GPS path each count one full turn per lap, within 0.7 % over "
          "4 closed laps, and match through the corners (this check uses the raw GPS clock)"),
}

# name: (recording number, lateral scale, lateral noise g, IMU lag s, noise seed, path scale)
_CELLS = {
    "clean": (7101, 1.0, 0.0, 0.0, 0, 1.0),
    "faked_size": (7102, 0.48, 0.55, 0.0, 7003, 1.0),
    "late": (7103, 1.0, 0.0, 1.65, 0, 1.0),
    "path_off": (7104, 1.0, 0.0, 0.0, 0, 1.3),
}


def _bandnoise(t, rms, seed):
    """0.3-3 Hz noise: survives the meter's 0.15 s boxcar, so it is sway, not vibration buzz."""
    if rms <= 0:
        return np.zeros_like(t)
    rng = np.random.default_rng(seed)
    f = rng.uniform(0.3, 3.0, 40)
    ph = rng.uniform(0, 2 * np.pi, 40)
    x = np.sin(2 * np.pi * f[None, :] * t[:, None] + ph[None, :]).sum(axis=1)
    return x * (rms / np.sqrt(40 / 2.0))


def _session(name):
    """The real Session for one cell, built once per process, each with its own fingerprint."""
    if name in _SESSIONS:
        return _SESSIONS[name]
    from studio.dev import synth_gopro as sg
    from studio.session import Session
    number, scale, noise, lag, seed, path_scale = _CELLS[name]
    orig_imu = sg._imu

    def imu(truth, media, start):
        f_cam, w_cam, up, q = orig_imu(truth, media - lag, start)
        ey = sg.MOUNT[:, 1]
        lat = (f_cam @ sg.MOUNT)[:, 1]                   # body-frame lateral specific force
        new = lat * scale + _bandnoise(media, noise * sg.G, seed)
        return f_cam + np.outer(new - lat, ey), w_cam, up, q

    saved = (sg._imu, sg.START_UTC, sg.RECORDING_NUMBER)
    try:
        sg._imu = imu
        sg.RECORDING_NUMBER = number
        sg.START_UTC = saved[1].replace(hour=6, minute=number % 60)
        paths = sg.generate(os.path.join(_TMP.name, name), seed=7, laps=4, chapters=1).paths
    finally:
        sg._imu, sg.START_UTC, sg.RECORDING_NUMBER = saved
    orig_path = rotation._path_reference

    def path_reference(traces):                         # the path-derived yaw rate, scaled
        t, w, k, sl = orig_path(traces)
        return t, w * path_scale, k, sl
    records: list = []
    catch = logging.Handler(logging.INFO)
    catch.emit = lambda rec: records.append(rec.getMessage())
    log = logging.getLogger("studio.session")
    level = log.level
    try:
        rotation._path_reference = path_reference
        log.addHandler(catch)
        log.setLevel(logging.INFO)
        _SESSIONS[name] = Session.load(paths)
    finally:
        rotation._path_reference = orig_path
        log.removeHandler(catch)
        log.setLevel(level)
    _LOG[name] = records
    return _SESSIONS[name]


def _rows(session, **stand_in):
    """{term: (value, verdict words, tone, caveat)} for the cross-check rows, and the tooltip."""
    for k, v in stand_in.items():
        setattr(session, k, lambda v=v: v)
    try:
        sec = TrustSection()
        sec.refresh(session)
    finally:
        for k in stand_in:
            delattr(session, k)
    out = {t: (v, vd.words if vd else None, vd.tone if vd else None, c)
           for (t, v, c), vd in zip(sec.card.rows(), sec.card.verdicts(), strict=True)
           if "cross-check" in t}
    return out, sec.card.toolTip()


def _assert_loose(name):
    s = _session(name)
    cross = s.gmeter_cross()
    rows, tip = _rows(s)
    value, words, tone, caveat = rows[IMU]
    # The app USES this IMU, as on main: `ok` and the meter's g source are not display.
    assert cross.ok and s.gmeter_source() == "accl", (cross.ok, s.gmeter_source())
    assert 0.4 <= cross.lat_corr < AGREE_MIN_CORR, cross.lat_corr
    assert "agree" not in value and "matches" not in value, value
    # No size claim: the size measure counts noise down here (the faked cell read "within 1 %").
    assert "same size" not in value and "within" not in value and "%" not in value, value
    assert (words, tone, caveat) == ("loose fit", NEUTRAL, False), rows[IMU]
    assert value.endswith(f"(r = {cross.lat_corr:.2f}), so their sizes were not compared"), value
    assert "[AGREE]" not in tip and "[LOOSE FIT · IMU g used]" in tip, tip
    # The load log (pacer.log, what a bug report carries) names the recording as the card does.
    said = [m for m in _LOG.get(name, []) if "g cross-check [" in m]
    assert said and all("[LOOSE FIT · IMU g used]" in m for m in said), said
    print(f"  {name}: {value}")


# ------------------------------------------------------------------------------ IMU↔GPS
def test_clean_rows_read_as_main():
    s = _session("clean")
    rows, tip = _rows(s)
    assert {t: r[0] for t, r in rows.items()} == MAIN_CLEAN, rows
    assert rows[IMU][1:] == ("agree", GOOD, False) and rows[ROT][1:] == ("agrees", GOOD, False)
    assert s.gmeter_cross().lat_corr >= 0.8 and "[AGREE]" in tip
    assert any("g cross-check [AGREE]" in m for m in _LOG["clean"]), _LOG["clean"]
    print("test_clean_rows_read_as_main OK")


def test_noise_faked_size_is_not_agree():
    """Main: "agree · the g-meter's cornering force matches the GPS path's within 1 %", green."""
    _assert_loose("faked_size")
    print("test_noise_faked_size_is_not_agree OK")


def test_a_late_imu_is_not_agree():
    """Main: "agree · … matches the GPS path's within 10 %", green, at r = 0.46."""
    _assert_loose("late")
    print("test_a_late_imu_is_not_agree OK")


def test_the_word_turns_at_agree_min_corr():
    """Either side of 0.70, weighed and hedged; the turn is on the PRINTED r, so a row never
    says "loose fit (r = 0.70)"."""
    s = _session("clean")
    real = s.gmeter_cross()

    def stand_in(r, rms_gps=None):
        c = dataclasses.replace(real, lat_corr=r)
        if rms_gps is not None:                          # too little cornering: scale not weighed
            c = dataclasses.replace(c, lat_rms_gps=rms_gps, lat_rms_accl=rms_gps)
        c = dataclasses.replace(c, ok=gmeter._verdict(c.lat_corr, c.lat_rms_accl, c.lat_rms_gps))
        assert c.ok, c
        return _rows(s, gmeter_cross=c)[0][IMU]

    assert stand_in(0.701)[1:3] == ("agree", GOOD)
    assert stand_in(0.6951)[1:3] == ("agree", GOOD)      # prints r = 0.70
    low = stand_in(0.694)
    assert low[1:3] == ("loose fit", NEUTRAL) and "(r = 0.69), so" in low[0], low
    assert stand_in(0.41)[1:3] == ("loose fit", NEUTRAL)
    hedged_hi, hedged_lo = stand_in(0.75, rms_gps=0.10), stand_in(0.45, rms_gps=0.10)
    assert hedged_hi[1:3] == ("agree", NEUTRAL) and "could not be weighed" in hedged_hi[0]
    assert hedged_lo[1:3] == ("loose fit", NEUTRAL), hedged_lo     # one wording, weighed or not
    assert hedged_lo[0] == low[0].replace("0.69", "0.45"), (hedged_lo, low)
    print("test_the_word_turns_at_agree_min_corr OK")


# ------------------------------------------------------------------------------ rotation
def test_a_path_off_band_is_not_green_agrees():
    """Main: "agrees · … each count one full turn per lap, within 30.9 % …", green."""
    s = _session("path_off")
    rot = s.rotation_cross()
    value, words, tone, caveat = _rows(s)[0][ROT]
    assert rot.ok, rot                                   # the check's pass/fail is untouched
    assert (words, tone, caveat) == ("gyro agrees, path off", CAUTION, True), (value, tone)
    gyro = abs(rot.loop_ratio_gyro - rot.loop_exact) * 100.0
    path = abs(rot.loop_ratio_path - rot.loop_exact) * 100.0
    assert path > 25.0 and gyro < 2.0, (gyro, path)
    assert f"within {gyro:.1f} %" in value and f"only within {path:.1f} %" in value, value
    assert "outside ±10 %" in value, value
    print(f"  path_off: {value}")
    print("test_a_path_off_band_is_not_green_agrees OK")


def test_the_path_is_held_to_the_gyros_band():
    s = _session("clean")
    real = s.rotation_cross()
    sign = 1.0 if real.loop_exact > 0 else -1.0

    def stand_in(path):
        return _rows(s, rotation_cross=dataclasses.replace(real, loop_ratio_path=sign * path))[0][ROT]

    inside = stand_in(rotation._LOOP_MAX - 0.001)
    assert inside[1:] == ("agrees", GOOD, False) and "within 9.9 %" in inside[0], inside
    # Judged on the PRINTED figure: "10.0 %" is always inside, a caution row prints more.
    for path in (1.1004, 1.0996, 0.8996):
        edge = stand_in(path)
        assert edge[1:] == ("agrees", GOOD, False) and "within 10.0 %" in edge[0], (path, edge)
    for path in (1.1006, 0.8994, rotation._LOOP_MAX + 0.001, rotation._LOOP_MIN - 0.001):
        out = stand_in(path)
        assert out[1:] == ("gyro agrees, path off", CAUTION, True), out
        assert "only within 10.1 %" in out[0], (path, out)
    print("test_the_path_is_held_to_the_gyros_band OK")


def _run_all():
    fns = [v for k, v in sorted(globals().items()) if k.startswith("test_") and callable(v)]
    for fn in fns:
        fn()
    print(f"\n{len(fns)} agree-is-earned tests passed")


if __name__ == "__main__":
    _run_all()
