"""The crossing prototype (studio/dev/lap_crossing.py; docs/research/lap-crossing.md) on made-up
drives with known truth: it takes a drifting receiver's error out of lap times, it finds the passes a
drifted trace misses, it leaves a good recording about as good, and it says None when it cannot know
the track. The generator's `gps_drift` and `line_wander_m` are held here too: they move the fixes and
never the truth. No loader and no file: the fixes come straight from the generator's rows."""
import os
import struct
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from studio.dev import lap_crossing  # noqa: E402
from studio.dev import synth_gopro as sg  # noqa: E402

LINE_AT = 120.0         # m along the main straight


def drive(seed, laps=10, noise=1.9, **more):
    """(t, xy, v, line, true crossings) of one synthetic drive, the acquisition left out."""
    truth = sg.simulate(seed, laps)
    media, rows = sg._gps_rows(truth, np.random.default_rng([seed, 1]), noise, **more)
    raw = np.array([struct.unpack(">7i2H", r) for r in rows], float)
    x, y = sg.to_local(raw[:, 0] / 1e7, raw[:, 1] / 1e7, truth.origin)
    v = raw[:, 3] / 1000.0
    t = 0.037 + 0.1 * np.arange(len(rows))
    keep = np.flatnonzero(v > 3.0)
    keep = np.arange(keep[0], keep[-1] + 1)
    ends = truth.line_at(LINE_AT)
    a, b = np.column_stack(sg.to_local(np.array([p[0] for p in ends]), np.array([p[1] for p in ends]), truth.origin))
    return t[keep], np.column_stack([x, y])[keep], v[keep], (a, b), truth.times_at(LINE_AT)


def today(t, xy, line):
    """The app's way: a 13-fix average, crossed with the line."""
    p = np.column_stack([np.convolve(np.pad(c, 6, "edge"), np.ones(13) / 13, "valid") for c in xy.T])
    a, b = line
    way = (b - a) / np.hypot(*(b - a))
    d, u = (p - a) @ np.array([way[1], -way[0]]), (p - a) @ way
    i = np.flatnonzero((d[:-1] * d[1:] < 0) & (u[:-1] > 0) & (u[:-1] < np.hypot(*(b - a))))
    return t[i] + d[i] / (d[i] - d[i + 1]) * (t[i + 1] - t[i])


def error(times, true):
    """Lap-time errors over the true laps whose two crossings were found."""
    x = times[np.abs(times[None] - true[:, None]).argmin(1)]
    x = np.where(np.abs(x - true) < 2.0, x, np.nan)
    e = np.diff(x) - np.diff(true)
    return e[np.isfinite(e)]


def test_a_drifting_receiver_is_taken_out():
    now, new = [], []
    for seed in (11, 12):
        t, xy, v, line, true = drive(seed, gps_drift=(4.0, 30.0), line_wander_m=0.7)
        c = today(t, xy, line)
        fit = lap_crossing.fit(t, xy, v, c, line)
        now.append(error(c, true))
        new.append(error(fit.times, true))
        assert len(new[-1]) == len(true) - 1
        assert (fit.sigma > 0).all() and (fit.sigma < 0.2).all()
    now, new = np.concatenate(now), np.concatenate(new)
    assert now.std() > 0.10, now.std()              # the fault is there to be taken out
    assert new.std() < 0.6 * now.std(), (now.std(), new.std())


def test_a_good_recording_stays_good():
    t, xy, v, line, true = drive(13, line_wander_m=0.7)
    fit = lap_crossing.fit(t, xy, v, today(t, xy, line), line)
    e = error(fit.times, true)
    assert len(e) == len(true) - 1 and e.std() < 0.05, e.std()


def test_a_missed_pass_and_a_false_one_are_put_right():
    t, xy, v, line, true = drive(14)
    c = today(t, xy, line)
    c = np.sort(np.r_[np.delete(c, 5), 0.5 * (c[7] + c[8])])
    fit = lap_crossing.fit(t, xy, v, c, line)
    assert len(fit.times) == len(true)
    assert np.abs(error(fit.times, true)).max() < 0.15


def test_laps_add_up_and_the_line_may_be_drawn_either_way():
    t, xy, v, (a, b), _ = drive(15, laps=7)
    c = today(t, xy, (a, b))
    one, other = (lap_crossing.fit(t, xy, v, c, k) for k in ((a, b), (b, a)))
    np.testing.assert_allclose(one.times, other.times, atol=1e-6)
    laps = one.laps()
    assert abs(laps[:, 1].sum() - (one.times[-1] - one.times[0])) < 1e-9


def test_too_few_laps_is_none():
    t, xy, v, line, _ = drive(16, laps=7)
    c = today(t, xy, line)
    assert lap_crossing.fit(t, xy, v, c[:4], line) is None


def test_the_generators_drift_moves_the_fixes_only():
    _, a, _, line, true = drive(17, laps=6)
    _, b, _, line2, true2 = drive(17, laps=6, gps_drift=(4.0, 30.0))
    np.testing.assert_array_equal(true, true2)
    np.testing.assert_array_equal(line, line2)
    off = b - a
    assert 1.5 < off.std() < 8.0
    # Slow: from one fix to the next it moves by centimetres.
    assert np.median(np.abs(np.diff(off, axis=0))) < 0.4


if __name__ == "__main__":
    test_a_drifting_receiver_is_taken_out()
    test_a_good_recording_stays_good()
    test_a_missed_pass_and_a_false_one_are_put_right()
    test_laps_add_up_and_the_line_may_be_drawn_either_way()
    test_too_few_laps_is_none()
    test_the_generators_drift_moves_the_fixes_only()
