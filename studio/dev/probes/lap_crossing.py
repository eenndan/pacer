"""lap_crossing: today's lap times and `studio.dev.lap_crossing`'s against known truth, on synthetic
recordings with a receiver that drifts (`synth_gopro`'s `gps_drift`) and a driver who does not hold
one line (`line_wander_m`), each through the real loader.

    PACER_APP_SUPPORT_JAIL=1 python -m studio.dev.probes.lap_crossing [--seeds 6] [--jobs 3]
    ... --recording <chapter> [<chapter> ...]     # no truth: what the method would move, seconds only

The write-up is docs/research/lap-crossing.md.
"""
from __future__ import annotations

import argparse
import contextlib
import io
import tempfile
from multiprocessing import get_context

import numpy as np

# (gps_noise, (drift m, s), the driver's line m)
CASES = {
    "as generated": (1.0, None, 0.0),
    "as recording C": (1.9, None, 0.0),
    "as recording A": (6.5, None, 0.0),
    "line 1 m": (1.9, None, 1.0),
    "drift 1 m / 30 s, line 0.7 m": (1.9, (1.0, 30.0), 0.7),
    "drift 2 m / 30 s, line 0.7 m": (1.9, (2.0, 30.0), 0.7),
    "drift 4 m / 60 s, line 0.7 m": (1.9, (4.0, 60.0), 0.7),
    "drift 4 m / 30 s, line 0.7 m": (1.9, (4.0, 30.0), 0.7),
    "drift 4 m / 30 s, line 1.5 m": (1.9, (4.0, 30.0), 1.5),
    "drift 4 m / 15 s, line 0.7 m": (1.9, (4.0, 15.0), 0.7),
}


def both_ways(paths):
    """(the session, today's crossings, the fit) of a recording opened by the app's own loader."""
    from studio import load
    from studio.dev import lap_crossing
    from studio.session import Session
    seen = {}
    smooth = load._smooth_track

    def watch(samples, times, *a):          # the gated fixes on their final clock, before the smoother
        seen["fixes"] = samples, np.asarray(times, float)
        return smooth(samples, times, *a)
    load._smooth_track = watch
    try:
        s = Session.load_whole(paths)
    finally:
        load._smooth_track = smooth
    fixes, t = seen["fixes"]
    xy = np.array([(p[0], p[1]) for p in map(s.cs.local, fixes)], float)
    v = np.array([f.ground_speed for f in fixes], float)
    k = s.start_line
    n = s.laps.laps_count()
    now = np.array([s.laps.start_timestamp(i) for i in range(n)])
    now = np.r_[now, now[-1] + s.laps.lap_time(n - 1)] if n else now
    return s, now, lap_crossing.fit(t, xy, v, now, ((k.x1, k.y1), (k.x2, k.y2)))


def near(times, wanted):
    """The entry of `times` within 2 s of each wanted one, else nan."""
    if not len(times):
        return np.full(len(wanted), np.nan)
    x = times[np.abs(times[None] - np.asarray(wanted)[:, None]).argmin(1)]
    return np.where(np.abs(x - wanted) < 2.0, x, np.nan)


def one(job):
    name, seed = job
    from studio.dev import _jail, synth_gopro
    _jail.divert_app_support("lap_crossing_")
    noise, drift, line = CASES[name]
    with tempfile.TemporaryDirectory() as d, contextlib.redirect_stdout(io.StringIO()):
        rec = synth_gopro.generate(d + "/r", seed=seed, laps=14, gps_noise=noise, gps_drift=drift,
                                   line_wander_m=line)
        s, now, fit = both_ways(rec.paths)
        true = rec.truth.crossings(s.timing_lines_latlon()[0])
    at = true + rec.truth.gps_lag_s         # the session's clock files a fix this late; the rest is under 0.1 s
    a = near(now, at)
    b = near(fit.times, at) if fit else np.full(len(true), np.nan)
    sig = near(fit.times, at) if fit else b
    if fit:
        sig = np.where(np.isfinite(b), fit.sigma[np.abs(fit.times[None] - at[:, None]).argmin(1)], np.nan)
    lap = np.diff(true)
    return name, np.diff(a) - lap, np.diff(b) - lap, np.hypot(sig[1:], sig[:-1])


def line(e):
    n, e = len(e), e[np.isfinite(e)]
    a = np.abs(e)
    return (f"median {np.median(a) * 1e3:4.0f}  p90 {np.percentile(a, 90) * 1e3:4.0f}  most {a.max() * 1e3:5.0f}  "
            f"sd {e.std() * 1e3:4.0f} ms ({len(e)} of {n})")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--seeds", type=int, default=6)
    ap.add_argument("--jobs", type=int, default=3)
    ap.add_argument("--recording", nargs="+")
    a = ap.parse_args()
    if a.recording:
        from studio.dev import _jail
        _jail.divert_app_support("lap_crossing_")
        _, now, fit = both_ways(a.recording)
        if fit is None:
            print("too few laps")
            return 1
        moved = np.diff(near(fit.times, now)) - np.diff(now)
        print(f"{len(now)} crossings today, {len(fit.times)} by the fit; lap times would move by", line(moved))
        return 0
    jobs = [(name, 501 + i) for name in CASES for i in range(a.seeds)]
    with get_context("spawn").Pool(a.jobs) as pool:
        got = pool.map(one, jobs, chunksize=1)
    for name in CASES:
        now, new, sig = (np.concatenate([g[i] for g in got if g[0] == name]) for i in (1, 2, 3))
        moved = (new - now)[np.isfinite(new - now)]
        print(f"{name}\n  today {line(now)}\n  fit   {line(new)}  model sd {np.nanmedian(sig) * 1e3:.0f}"
              f"  sd of the move {moved.std() * 1e3:.0f} ms", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
