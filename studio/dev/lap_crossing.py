"""A PROTOTYPE that nothing uses: start/finish crossings with the receiver's slow drift taken out.

The app crosses the smoothed GPS positions with the line. Under a poor sky those positions are off
by metres, and the error moves within a lap: half a second at the line. Here the kart's place ALONG
the session's own median lap is estimated instead. Between fixes it moves by the Doppler speed,
which has no such bias; a fix is that place, plus the driver's offset across the track, plus a
receiver bias that drifts. The corners tell the two apart: an offset across the track turns with
the track, a bias does not, and it shifts corners of different headings along different axes.
One Kalman filter and its backward pass per stint, linearised about the last estimate.

docs/research/lap-crossing.md has the measurements, the constants' origin (chosen before any
comparison with a reference, not fitted to one) and what is still open.

Pure numpy: local metres, m/s, seconds. No Qt, no `pacer`.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np

MAP_POINTS = 2000       # along the median lap
# The model: standard deviation, and the seconds in which it is forgotten.
SPEED_SD, SPEED_TAU = 0.15, 8.0     # m/s: Doppler speed's slow error
SPEED_WHITE = 0.10                  # m/s: and its error from fix to fix
LINE_SD, LINE_TAU = 1.0, 3.0        # m across the track: the driver's own line
BIAS_SD, BIAS_TAU = 4.0, 30.0       # m, each way: the receiver's drift
FIX_SD = 0.4                        # m: what is left of a fix
PLACE_SD = 5.0                      # m: how far off the first guess may be
ROUNDS = 4                          # linearisations
LEAD_S, LEAD_MIN_S = 12.0, 2.0      # driving used before the first and after the last crossing
LEAD_SPEED = 0.6                    # ... while faster than this share of the median: a pit lane is off the map
LOST_BY = 5.0           # m/s: Doppler speed this far under the positions' own has lost the sky
LOST_SD = 3.0           # m/s, kept for a second: how well the gap it leaves is known
STOOD, STOOD_S = 1.5, 4.0           # m/s and s: slower for longer is a stop, less is the receiver in a hairpin
DIST_OFF = 0.16                     # how much of a lap's distance the Doppler speed may lose
SHORT, SLOW = 0.03, 0.7             # a gap short of road by this share lost speed; under this share of the usual is where
MIN_LAPS = 4                        # fewer make no median line


@dataclass(frozen=True)
class Crossings:
    times: np.ndarray       # s, every pass of the line, those the positions missed included
    sigma: np.ndarray       # s, 1 sigma of each by the model, without the receiver's latency
    stint: np.ndarray       # which run of laps it belongs to: a lap lies between two of one stint

    def laps(self) -> np.ndarray:
        """(start, seconds, 1 sigma) of each lap."""
        k = np.flatnonzero(np.diff(self.stint) == 0)
        return np.column_stack([self.times[k], self.times[k + 1] - self.times[k],
                                np.hypot(self.sigma[k], self.sigma[k + 1])])


class _Map:
    """A closed line with its direction, its left-hand normal and its curvature by distance."""

    def __init__(self, xy):
        d = np.roll(xy, -3, 0) - np.roll(xy, 3, 0)
        d /= np.hypot(d[:, 0], d[:, 1])[:, None]
        self.xy, self.tan = xy, d
        gap = np.roll(xy, -1, 0) - xy
        self.s = np.r_[0.0, np.cumsum(np.hypot(gap[:, 0], gap[:, 1]))]
        self.length = float(self.s[-1])
        k = np.gradient(np.unwrap(np.arctan2(d[:, 1], d[:, 0]))) / np.gradient(self.s[:-1])
        self.kappa = np.convolve(np.r_[k[-5:], k, k[:5]], np.ones(11) / 11, "valid")

    def at(self, s):
        s = np.mod(s, self.length)

        def f(a):
            return np.interp(s, self.s, np.r_[a, a[:1]])
        tan = np.column_stack([f(self.tan[:, 0]), f(self.tan[:, 1])])
        tan /= np.hypot(tan[:, 0], tan[:, 1])[:, None]
        nor = np.column_stack([-tan[:, 1], tan[:, 0]])
        return np.column_stack([f(self.xy[:, 0]), f(self.xy[:, 1])]), tan, nor, f(self.kappa)


def _resample(xy, n):
    d = np.r_[0.0, np.cumsum(np.hypot(*np.diff(xy, axis=0).T))]
    g = np.linspace(0.0, d[-1], n)
    return np.column_stack([np.interp(g, d, xy[:, 0]), np.interp(g, d, xy[:, 1])])


def _smooth5(xy):
    k = np.ones(5) / 5
    return np.column_stack([np.convolve(np.pad(a, 2, "edge"), k, "valid") for a in xy.T])


def _nearest(xy, m):
    i = ((m.xy ** 2).sum(1) - 2.0 * (xy @ m.xy.T)).argmin(1)     # squared distance, less the fix's own
    nor = np.column_stack([-m.tan[i, 1], m.tan[i, 0]])
    return i, nor, ((xy - m.xy[i]) * nor).sum(1)


def _shift(xy, m):
    """The one 2-D shift that lays a lap on the map, by its distance ACROSS the track alone: along
    it, a kart that was early and a receiver that was wrong look the same."""
    b = np.zeros(2)
    for _ in range(4):
        _, nor, c = _nearest(xy - b, m)
        w, d = np.ones(len(c)), np.zeros(2)
        for _ in range(8):
            g = nor * w[:, None]
            d = np.linalg.solve(g.T @ nor + 1e-6 * np.eye(2), g.T @ c)
            w = 1.0 / (1.0 + (c - nor @ d) ** 2)
        b = b + d
    return b


def _first_map(laps):
    m = _Map(np.median([_resample(p, MAP_POINTS) for p in laps], axis=0))
    grid = np.arange(MAP_POINTS)
    for _ in range(6):
        acc = []
        for p in laps:
            i, _, c = _nearest(p - _shift(p, m), m)
            o = np.argsort(i, kind="stable")
            acc.append(np.interp(grid, i[o], c[o], period=MAP_POINTS))
        m = _moved(m, np.median(acc, axis=0), 15)
    return m


def _moved(m, across, w):
    k = np.hanning(w + 2)[1:-1]
    a = np.convolve(np.r_[across[-(w // 2):], across, across[:w // 2]], k / k.sum(), "valid")
    xy = m.xy + np.column_stack([-m.tan[:, 1], m.tan[:, 0]]) * a[:, None]
    return _Map(_resample(np.r_[xy, xy[:1]], MAP_POINTS + 1)[:-1])


def _mended(t, even, v):
    """The Doppler speed with its drop-outs bridged, and where they are. Under a poor sky it falls
    towards 0 for a second or two on a kart at full speed, and a lap loses a hundred metres."""
    k = np.arange(len(t))
    lo, hi = np.maximum(k - 7, 0), np.minimum(k + 7, len(t) - 1)
    going = np.hypot(*(even[hi] - even[lo]).T) / np.maximum(t[hi] - t[lo], 1e-9)    # over a chord: never too fast
    lost = np.convolve(going - v > LOST_BY, np.ones(5), "same") > 0.5
    return (np.interp(t, t[~lost], v[~lost]) if lost.any() and not lost.all() else v), lost


def _plan(t, dist, v, cross):
    """The crossings worth starting from, and how many laps lie between each and the next. Drift
    can carry a trace past the end of the line (two laps read as one) or over it on another part of
    the track (a lap in two); 0 is a gap that is no number of laps: a stop, a pit lane."""
    c, lap = list(cross), float(np.median(np.diff(cross)))
    i = 0
    while i < len(c) - 1:
        if c[i + 1] - c[i] < 0.7 * lap:
            c.pop(i + 1)
        else:
            i += 1
    c = np.array(c)
    d = np.diff(np.interp(c, t, dist))
    one, n_laps = float(np.median(d)), []
    for a, b, k in zip(c[:-1], c[1:], d, strict=True):
        n = int(round((b - a) / lap))
        stood = np.diff(t, prepend=t[0])[(t > a) & (t < b) & (v < STOOD)].sum() > STOOD_S
        n_laps.append(n if n and not stood and abs(k / one - n) < DIST_OFF * n and b - a < 1.25 * n * lap else 0)
    return c, n_laps


def _track(m, t, xy, v, lost, s):
    """Place along the map, metres left of it, receiver bias, and the variance of the place."""
    n, dt = len(t), np.r_[0.0, np.diff(t)]
    vm = np.r_[0.0, 0.5 * (v[1:] + v[:-1])]
    fe, fl, fb = np.exp(-dt / SPEED_TAU), np.exp(-dt / LINE_TAU), np.exp(-dt / BIAS_TAU)
    q = np.zeros((n, 5, 5))
    for j, x in enumerate(((SPEED_WHITE * dt) ** 2 + 1e-8, SPEED_SD ** 2 * (1 - fe ** 2),
                           LINE_SD ** 2 * (1 - fl ** 2), BIAS_SD ** 2 * (1 - fb ** 2),
                           BIAS_SD ** 2 * (1 - fb ** 2))):
        q[:, j, j] = x
    q[:, 0, 0] += lost * LOST_SD ** 2 * dt * 1.0
    start = np.diag([PLACE_SD ** 2, SPEED_SD ** 2, LINE_SD ** 2, BIAS_SD ** 2, BIAS_SD ** 2])
    weight, one = np.ones(n), np.eye(2)
    out = np.empty((n, 5))
    var = np.empty(n)
    for _ in range(ROUNDS):
        at, tan, nor, kappa = m.at(s)
        f = np.zeros((n, 5, 5))
        f[:, 0, 0], f[:, 0, 1], f[:, 0, 2] = 1.0, dt, vm * kappa * dt  # inside a corner is less road
        f[:, 1, 1], f[:, 2, 2], f[:, 3, 3], f[:, 4, 4] = fe, fl, fb, fb
        push = vm * dt - np.diff(s, prepend=s[0])
        h = np.zeros((n, 2, 5))
        h[:, :, 0], h[:, :, 2], h[:, :, 3:] = tan, nor, one
        z = xy - at
        xf, pf, xp, pp = np.empty((n, 5)), np.empty((n, 5, 5)), np.empty((n, 5)), np.empty((n, 5, 5))
        x, p = np.zeros(5), start
        for i in range(n):
            if i:
                x, p = f[i] @ x, f[i] @ p @ f[i].T + q[i]
                x[0] += push[i]
            xp[i], pp[i] = x, p
            ph = p @ h[i].T
            c = h[i] @ ph + one * (FIX_SD ** 2 / weight[i])
            g = ph @ np.array([[c[1, 1], -c[0, 1]], [-c[1, 0], c[0, 0]]]) / (c[0, 0] * c[1, 1] - c[0, 1] * c[1, 0])
            x, p = x + g @ (z[i] - h[i] @ x), p - g @ ph.T
            p = 0.5 * (p + p.T)
            xf[i], pf[i] = x, p
        inv = np.linalg.inv(pp)
        out[-1], var[-1] = x, p[0, 0]
        for i in range(n - 2, -1, -1):
            g = pf[i] @ f[i + 1].T @ inv[i + 1]
            out[i] = xf[i] + g @ (out[i + 1] - xp[i + 1])
            p = pf[i] + g @ (p - pp[i + 1]) @ g.T
            var[i] = p[0, 0]
        s = s + out[:, 0]
        off = z - np.einsum("nij,nj->ni", h, out)
        weight = 1.0 / (1.0 + (off ** 2).sum(1) / (3 * FIX_SD) ** 2)      # a glitch loses its say
    return s, out[:, 2], out[:, 3:], var


def fit(t, xy, speed, crossings, line) -> Crossings | None:
    """`t`, `xy`, `speed`: the fixes that passed the quality gate, BEFORE the position smoother.
    `crossings`: the times today's method finds, only a starting point. `line`: its two ends.
    None where there are too few whole laps to know the track by."""
    t, xy, v = np.asarray(t, float), np.asarray(xy, float), np.asarray(speed, float)
    crossings, (a, b) = np.asarray(crossings, float), np.asarray(line, float)
    if len(crossings) < MIN_LAPS + 1:
        return None
    even = _smooth5(xy)
    v, lost = _mended(t, even, v)
    dist = np.r_[0.0, np.cumsum(0.5 * (v[1:] + v[:-1]) * np.diff(t))]
    c, n_laps = _plan(t, dist, v, crossings)
    whole = [even[(t >= c[i]) & (t < c[i + 1])] for i, k in enumerate(n_laps) if k == 1]
    if len(whole) < MIN_LAPS:
        return None
    m = _first_map(whole)
    ahead = np.array([b[1] - a[1], a[0] - b[0]]) / np.hypot(*(b - a))
    i = np.searchsorted(t, c).clip(1, len(t) - 1)
    if np.median((xy[i] - xy[i - 1]) @ ahead) < 0:
        ahead = -ahead

    runs, i = [], 0
    while i < len(n_laps):
        j = i
        while j < len(n_laps) and n_laps[j]:
            j += 1
        if j > i:
            runs.append((i, j))
        i = j + 1
    pace = LEAD_SPEED * float(np.median(v[(t > c[0]) & (t < c[-1])]))

    def reach(at, way):
        k = int(np.searchsorted(t, at))
        while 0 < k < len(t) - 1 and abs(t[k] - at) < LEAD_S and (v[k] > pace or abs(t[k] - at) < LEAD_MIN_S):
            k += way
        return k

    def usual(m, solved):
        """The speed again, where a gap between crossings is short of road by the Doppler speed:
        there, whatever is far under the usual speed of that place was lost and not slow."""
        grid, prof = np.arange(MAP_POINTS) * m.length / MAP_POINTS, []
        for q, _, s, *_ in solved:
            for k in range(int(s[0] // m.length) + 1, int(s[-1] // m.length)):
                prof.append(np.interp(k * m.length + grid, s, v[q]))
        prof = np.median(prof, axis=0)
        w, gone = v.copy(), lost.copy()
        for q, _, s, *_ in solved:
            here = np.interp(np.mod(s, m.length), grid, prof)
            for x, y, n in zip(c[:-1], c[1:], n_laps, strict=True):
                k = np.flatnonzero((t[q] >= x) & (t[q] < y))
                if n and len(k) and np.diff(np.interp((x, y), t, dist))[0] < (1 - SHORT) * n * road:
                    k = k[v[q][k] < SLOW * here[k]]
                    w[q.start + k], gone[q.start + k] = here[k], True
        return w, gone

    def solve(m):
        d = (m.xy - a) @ ahead
        near = np.hypot(*(m.xy - 0.5 * (a + b)).T) < np.hypot(*(b - a))
        z = np.flatnonzero((d <= 0) & (np.roll(d, -1) > 0) & near)[0]
        s_line = m.s[z] - d[z] / (d[(z + 1) % len(d)] - d[z]) * (m.s[z + 1] - m.s[z])
        for lo, hi in runs:
            q = slice(reach(c[lo], -1), reach(c[hi], 1) + 1)
            at, goal = np.interp(c[lo:hi + 1], t, dist), s_line + m.length * np.r_[0, np.cumsum(n_laps[lo:hi])]
            s = np.interp(dist[q], at, goal)
            s += np.minimum(dist[q] - at[0], 0.0) + np.maximum(dist[q] - at[-1], 0.0)
            yield q, s_line, *_track(m, t[q], xy[q], v[q], lost[q], s)

    road = float(np.median([d for d, n in zip(np.diff(np.interp(c, t, dist)), n_laps, strict=True) if n == 1]))
    laps, first = [], list(solve(m))
    # The median line again, now with each lap's own moving bias taken off
    for q, _, s, _, bias, _ in first:
        at, _, nor, _ = m.at(s)
        across = ((even[q] - bias - at) * nor).sum(1)
        laps += [np.interp((k + np.arange(MAP_POINTS) / MAP_POINTS) * m.length, s, across)
                 for k in range(int(s[0] // m.length) + 1, int(s[-1] // m.length))]
    v, lost = usual(m, first)
    dist = np.r_[0.0, np.cumsum(0.5 * (v[1:] + v[:-1]) * np.diff(t))]
    if len(laps) >= MIN_LAPS:
        m = _moved(m, np.median(laps, axis=0), 21)

    times, sigma, stint = [], [], []
    for r, (q, s_line, s, left, _, var) in enumerate(solve(m)):
        at, _, nor, _ = m.at(s)
        d = (at + left[:, None] * nor - a) @ ahead
        half = 0.5 * m.length
        here = np.abs((s - s_line + half) % m.length - half) < 0.06 * m.length
        z = np.flatnonzero((d[:-1] <= 0) & (d[1:] > 0) & here[:-1])
        x = t[q]
        times.append(x[z] + d[z] / (d[z] - d[z + 1]) * (x[z + 1] - x[z]))
        sigma.append(np.sqrt(var[z]) / np.maximum(np.interp(times[-1], t, v), 1.0))
        stint.append(np.full(len(z), r))
    return Crossings(np.concatenate(times), np.concatenate(sigma), np.concatenate(stint))
