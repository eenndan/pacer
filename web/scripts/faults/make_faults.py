"""Ten made-up drivers with ONE known fault each, written as real GoPro telemetry (studio/dev/synth_gopro's
GPS / IMU / GPMF / MP4 writers), with the TRUE loss beside them (SRV-100). read.mts reads them as the app does and
writes what src/app/lead_check.ts holds.

  python3 web/scripts/faults/make_faults.py --set dev --out DIR [--from i] [--to j]      dev | held | fresh | last | next
  python3 web/scripts/faults/make_faults.py --set dev --list
The rules of src/app/lead.ts were set on `dev`. `held` was looked at while they were, and `fresh` once, after which some
were changed again. `last` was opened when they stood, once: a rule changed after that needs drivers and tracks of its own:
`next` was opened once for the brakes that lead over the speed (SRV-103).

The kart: synth_gopro's two-pass speed limit on a 0.25 m grid, but SLOW_LAP and CORNER_BIAS are gone: no corner is slow
by construction. Every corner of every lap has its own ordinary scatter (grip, braking force, onset, throttle). A fault is
put on top at one corner, on every lap but the few that have it right (the quickest one is among those). The same laps
without the fault, all scatter equal, are driven too: the difference is the true loss, exactly, place by place."""

import argparse
import functools
import json
import math
import os
import shutil
import sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
sys.path.insert(0, ROOT)
from studio.dev import synth_gopro as sg

DS, G = sg.DS, sg.G
COAST = 1.0  # m/s2 lost off both pedals (0.1 g)
FAULTS = {
    1: "brakes early",
    2: "brakes soft",
    3: "turns in late",
    4: "too slow at apex",
    5: "late on throttle",
    6: "coasts",
    7: "uneven",
    8: "tired",
    9: "one spin",
    10: "clean",
}
SIZES = (0.10, 0.20, 0.40)
MOST = {1: 35, 2: 2.0, 3: 0.6, 4: 0.6, 5: 30, 6: 50, 7: 0.7}  # past this it is no habit of a driver any more: another corner is taken


# ---------------------------------------------------------------- circuits
@functools.lru_cache(None)
def random_layout(seed, nc):
    """A closed circuit of `nc` corners that does not come within 14 m of itself; clockwise."""
    rng = np.random.default_rng(seed)
    for _ in range(20000):
        turns = rng.uniform(45, 135, nc)
        left = rng.random(nc) < 0.3
        left[0] = left[1] = False
        t = np.where(left, 1, -1) * turns
        k = -360 - t.sum()
        t[~left] += k / max(1, (~left).sum())
        if (np.abs(t) < 42).any() or (np.abs(t) > 150).any() or (np.sign(t) != np.where(left, 1, -1)).any():
            continue
        lay = []
        for i in range(nc):
            lay += [("S", float(rng.uniform(50, 130))), ("C", float(t[i]), float(rng.uniform(12, 27)))]
        lay[0] = ("S", 200.0)
        try:
            c = sg.build_circuit(layout=tuple(lay))
        except Exception:
            continue
        ln = [b - a for a, b in c.straights]
        if min(ln) < 40 or ln[0] < 110 or max(ln) > 260 or not 700 < c.length < 1300:
            continue
        s = c.s[::12]
        x, y = c.x[::12], c.y[::12]
        d = np.hypot(x[:, None] - x[None], y[:, None] - y[None])
        gap = np.abs(s[:, None] - s[None])
        gap = np.minimum(gap, c.length - gap)
        if d[gap > 40].min() < 14:
            continue
        return tuple(lay)
    raise SystemExit(f"no layout for {seed}")


TRACKS = {  # name: (layout, mirror, reverse)
    "dev7": lambda: (sg.LAYOUT, False, False),
    "dev9": lambda: (random_layout(101, 9), False, False),
    "held6": lambda: (random_layout(906, 6), False, False),
    "held8mr": lambda: (random_layout(908, 8), True, True),
    "held11r": lambda: (random_layout(911, 11), False, True),
    "fresh7r": lambda: (random_layout(1307, 7), False, True),
    "fresh8": lambda: (random_layout(1308, 8), False, False),
    "fresh10m": lambda: (random_layout(1310, 10), True, False),
    "last6": lambda: (random_layout(2406, 6), False, False),
    "last9r": lambda: (random_layout(2409, 9), False, True),
    "last10m": lambda: (random_layout(2412, 10), True, False),
    "next7": lambda: (random_layout(3407, 7), False, False),
    "next8m": lambda: (random_layout(3408, 8), True, False),
    "next9r": lambda: (random_layout(3409, 9), False, True),
}


# ---------------------------------------------------------------- the driver
class Kart:
    def __init__(self, track):
        lay, mir, rev = TRACKS[track]()
        self.c = c = sg.build_circuit(mir, reverse=rev, layout=lay)
        self.nc = len(c.corners)
        self.apex = np.array([k.apex_s for k in c.corners])
        self.arc = np.array([abs(math.radians(k.turn_deg)) * k.radius for k in c.corners])
        grid = c.s[:-1]
        gap = np.abs(grid[:, None] - self.apex[None])
        self.near = np.argmin(np.minimum(gap, c.length - gap), axis=1)
        # out of the pits and back in from the middle of the straight furthest round from the main one
        self.pit = max(range(1, len(c.straights)), key=lambda i: c.straights[i][1] - c.straights[i][0])
        self.s0 = sum(c.straights[self.pit]) / 2

    def grid(self, laps):
        c = self.c
        n = int(round((laps + 1) * c.length / DS)) + 1
        d = np.arange(n) * DS
        s = self.s0 + d
        lap = np.floor(s / c.length).astype(int)
        sl = s - lap * c.length
        return n, d, lap, sl, np.minimum((sl / DS).astype(int), len(c.s) - 2)

    def drive(self, laps, P):
        """(d, t, v). P: per grid lap x corner arrays grip, brake, early (m), late (m), coast (0/1), shift (0..1), and spin (lap, corner) | None."""
        c = self.c
        n, d, lap, sl, idx = self.grid(laps)
        kap = np.abs(c.kappa[idx])
        cor = self.near[idx]
        glat = sg.LAT_G * G * P["grip"][lap, cor]
        abrk = sg.BRAKE_G * G * P["brake"][lap, cor]
        vtop = np.full(n, sg.V_TOP)
        # a late turn-in: the slowest place comes later in the arc, and is slower
        sh = P["shift"][lap, cor]
        rel = (sl - self.apex[cor]) / self.arc[cor]
        glat = glat * (1 - sh * np.exp(-0.5 * ((rel - 0.28) / 0.14) ** 2))
        gentle = (lap == 0) | ((lap == laps + 1) & (sl > c.straights[0][1]))
        glat = np.where(gentle, glat * 0.75, glat)
        vtop = np.where(gentle, vtop * 0.8, vtop)
        abrk = np.where(gentle, np.minimum(abrk, 0.5 * G), abrk)
        if P.get("spin"):
            L, k = P["spin"]
            glat = np.where((lap == L) & (np.abs(sl - self.apex[k]) < 10), glat * 0.12, glat)
            vtop = np.where((lap == L) & (sl > self.apex[k]) & (sl < self.apex[k] + 150), 0.6 * sg.V_TOP, vtop)
        vlim = np.minimum(np.sqrt(glat / np.maximum(kap, 1e-9)), vtop).tolist()
        vt = vtop.tolist()
        ab = abrk.tolist()
        v = [0.0] * n
        A = sg.ACCEL0
        sq = math.sqrt
        for i in range(n - 1):
            a = A * max(0.0, 1 - (v[i] / vt[i]) ** 2)
            w = sq(v[i] * v[i] + 2 * a * DS)
            v[i + 1] = w if w < vlim[i + 1] else vlim[i + 1]
        v[-1] = 0.0
        for i in range(n - 2, -1, -1):
            w = sq(v[i + 1] * v[i + 1] + 2 * ab[i] * DS)
            if w < v[i]:
                v[i] = w
        # the pedals: braking done `early` m before it had to be, then off both pedals to the turn-in; the throttle `late` m after it could be
        for L in range(1, laps + 1):
            for k in range(self.nc):
                e, m, co = P["early"][L, k], P["late"][L, k], P["coast"][L, k]
                if e <= 0 and m <= 0:
                    continue
                o = L * c.length - self.s0
                lo, hi = int((o + self.apex[k] - self.arc[k] / 2 - 6) / DS), int((o + self.apex[k] + self.arc[k] / 2 + 6) / DS)
                seg = v[lo:hi]
                mn = min(seg)
                at = [i for i, x in enumerate(seg) if x <= mn * 1.03]
                it, ie = lo + at[0], lo + at[-1]
                if e > 0:
                    ne = int(e / DS)
                    i = it - 1
                    w = v[it]
                    while i > 0:
                        w = sq(w * w + 2 * (COAST if it - i <= ne else ab[i]) * DS)
                        if w >= v[i]:
                            break
                        v[i] = w
                        i -= 1
                if m > 0 or co:
                    i = it if co else ie
                    end = i + int(m / DS)
                    w = v[i]
                    while i < n - 2:
                        w = sq(max(9.0, w * w - 2 * COAST * DS)) if i < end else sq(w * w + 2 * A * max(0.0, 1 - (w / vt[i]) ** 2) * DS)
                        i += 1
                        if w >= v[i] and i > end:
                            break
                        v[i] = w = min(w, v[i])
        v = np.array(v)
        t = sg.T_LEAD + np.concatenate([[0.0], np.cumsum(2 * DS / (v[:-1] + v[1:]))])
        return d, t, v

    def blank(self, laps):
        def z(f):
            return np.full((laps + 2, self.nc), float(f))

        return dict(grip=z(1), brake=z(1), early=z(0), late=z(0), coast=z(0), shift=z(0))

    def lap_t(self, laps, d, t):
        """True time of grid laps 1..laps, from the middle of the main straight."""
        m = sum(self.c.straights[0]) / 2
        x = np.arange(1, laps + 2) * self.c.length + m - self.s0
        return np.diff(np.interp(x, d, t))


def plant(P, fault, L, k, a):
    """`a` >= 0: how much of the fault, in its own unit."""
    if fault == 1:
        P["early"][L, k] += a
    elif fault == 2:
        P["brake"][L, k] *= 1 / (1 + a)
    elif fault == 3:
        P["shift"][L, k] = 1 - 1 / (1 + a)
    elif fault in (4, 7):
        P["grip"][L, k] *= 1 / (1 + a)
    elif fault == 5:
        P["late"][L, k] += a
    elif fault == 6:
        P["early"][L, k] += a / 2
        P["late"][L, k] += a / 2
        P["coast"][L, k] = 1
    elif fault == 8:
        P["grip"][L, :] *= 1 / (1 + a)


def calibrate(kart, fault, k, loss):
    """The amount that costs a level lap `loss` s."""
    base = kart.lap_t(3, *kart.drive(3, kart.blank(3))[:2])

    def cost(a):
        P = kart.blank(3)
        plant(P, fault, 2, k, a)
        lt = kart.lap_t(3, *kart.drive(3, P)[:2])
        return float((lt - base).sum())

    lo, hi = 0.0, 0.05
    while cost(hi) < loss:
        lo, hi = hi, hi * 2
        if hi > 80:
            return None
    for _ in range(14):
        m = (lo + hi) / 2
        if cost(m) < loss:
            lo = m
        else:
            hi = m
    return hi


# ---------------------------------------------------------------- the cases
def cases(which):
    out = []
    tracks = {"dev": ["dev7", "dev9"], "held": ["held6", "held8mr", "held11r"], "fresh": ["fresh7r", "fresh8", "fresh10m"], "last": ["last6", "last9r", "last10m"], "next": ["next7", "next8m", "next9r"]}[which]
    base = {"dev": 7_000, "held": 52_000, "fresh": 91_000, "last": 133_000, "next": 171_000}[which]
    laps_of = [12, 14, 16, 18] if which == "dev" else [13, 15, 17, 19, 20]
    noises = (1.0, 2.0) if which == "dev" else (1.0, 1.5, 2.0)
    i = 0
    for f in FAULTS:
        for size in SIZES if f < 9 else (0.0,):
            for tr in tracks:
                for r, noise in enumerate(noises if f < 9 else noises * 2):
                    if which != "dev" and f < 9 and (r + tracks.index(tr) + SIZES.index(size)) % 3 == 2:
                        continue  # two of the three noises each
                    out.append(
                        dict(id=f"{which}{i:03d}", fault=f, size=size, track=tr, noise=noise, seed=base + 37 * i + r, laps=laps_of[i % len(laps_of)])
                    )
                    i += 1
    return out


def make(case, out):
    rng = np.random.default_rng([case["seed"], 9])
    kart = Kart(case["track"])
    nl, nc, f = case["laps"], kart.nc, case["fault"]
    P = kart.blank(nl)
    sh = (nl + 2, nc)
    form = 1 + rng.normal(0, 0.003, nl + 2)
    form[1:3] -= (0.03, 0.012)  # cold tyres
    P["grip"] *= (1 + rng.normal(0, 1, sh) * rng.uniform(0.015, 0.035, nc)[None]) * form[:, None]
    P["grip"] *= case.get("grip", 1.0)  # the track and the tyres of this run (make_day.py): the same in every corner
    P["brake"] *= np.clip(rng.normal(1, 0.06, sh), 0.85, 1.12)
    P["early"] += np.abs(rng.normal(0, 2.5, sh))
    P["late"] += np.abs(rng.normal(0, 1.5, sh))
    d, t0, v0 = kart.drive(nl, P)
    cf = kart.lap_t(nl, d, t0)
    k, amount, faulty = None, None, []
    order = [int(i) + 1 for i in np.argsort(cf)]
    if f <= 7:
        # a corner one brakes for, picked by the seed
        drop = []
        c = kart.c
        vv = kart.drive(3, kart.blank(3))[2]
        for q in range(nc):
            o = int((2 * c.length - kart.s0 + kart.apex[q]) / DS)
            drop.append(vv[o - int(70 / DS) : o].max() - vv[o - 40 : o + 40].min())
        share = 0.55 if f == 7 else 1.0
        for k in [case["k"]] if "k" in case else rng.permutation([q for q in range(nc) if drop[q] > 6]).tolist():
            amount = calibrate(kart, f, k, case["size"] / share)
            if amount is not None and amount <= MOST[f]:
                break
        else:
            amount = MOST[f]  # no corner here loses as much this way: the last one, at the most of it (truth.json has what it cost)
        rest = [L for L in range(1, nl + 1) if L != order[0]]
        right = {order[0], *(int(x) for x in rng.choice(rest, 2 if nl < 16 else 3, replace=False))}
        faulty = [L for L in range(1, nl + 1) if L not in right]
        if f == 7:
            faulty = sorted(int(x) for x in rng.choice(rest, round(0.55 * nl), replace=False))
        for L in faulty:
            plant(P, f, L, k, amount * (rng.uniform(0.5, 1.6) if f == 7 else max(0.4, rng.normal(1, 0.15))))
    elif f == 8:
        last = list(range(nl - nl // 3 + 1, nl + 1))
        amount = calibrate(kart, 8, 0, 2 * case["size"])
        faulty = last
        for j, L in enumerate(last):
            plant(P, 8, L, None, amount * 2 * (j + 1) / (len(last) + 1))
    elif f == 9:
        k = int(rng.integers(nc))
        L = int(rng.integers(4, nl))
        P["spin"] = (L, k)
        faulty = [L]
    d, t1, v1 = kart.drive(nl, P)
    lt = kart.lap_t(nl, d, t1)
    c = kart.c
    truth = sg.Truth(
        circuit=c,
        seed=case["seed"],
        laps=nl,
        slow_lap=-1,
        s_start=kart.s0,
        d_nodes=d,
        t_nodes=t1,
        v_nodes=v1,
        t_end=float(t1[-1] + sg.T_TAIL),
        gps_lag_s=sg.GPS_LAG_S,
        media_ppm=sg.MEDIA_PPM,
    )
    # the line driven: everyone's wanders; a late turn-in is wide on the way in
    own = sg._wander.__wrapped__ if hasattr(sg._wander, "__wrapped__") else sg._wander

    def line(tr, s_abs, sigma):
        off = own(tr, s_abs, sigma)
        if f == 3:
            lap = np.floor(s_abs / c.length).astype(int)
            sl = s_abs - lap * c.length
            w = 1.5 * np.exp(-0.5 * ((sl - (kart.apex[k] - kart.arc[k] * 0.4)) / 8.0) ** 2) * np.isin(lap, faulty)
            off = off - np.sign(c.corners[k].turn_deg) * w
        return off

    sg._wander = line
    try:
        g = np.random.default_rng([case["seed"], 1])
        total = math.ceil(truth.t_end * (1 + truth.media_ppm * 1e-6) / sg.PAYLOAD_S)
        gps = sg._gps_rows(truth, g, case["noise"], line_wander_m=0.3)
        pay = sg._payloads(truth, g, total, 0, gps, accl_noise=1.0)
    finally:
        sg._wander = own
    os.makedirs(f"{out}/{case['id']}", exist_ok=True)
    clip = f"{out}/{case['id']}/clip.mp4"
    dst = f"{out}/{case['id']}/GX019001.MP4"
    for p in (clip, dst):
        if os.path.exists(p):
            os.remove(p)
    sg._first_frames(placeholder(out), clip, total * 30, FF, 30)
    sg._write_mp4(dst, pay, clip)
    os.remove(clip)
    np.savez(f"{out}/{case['id']}/truth.npz", d=d, t=t1, t0=t0, v=v1, v0=v0, s0=kart.s0, length=c.length, x=c.x, y=c.y)
    loss = lt - cf
    json.dump(
        {
            **case,
            "what": FAULTS[f],
            "corner": None if k is None else k + 1,
            "apex_s": None if k is None else float(kart.apex[k]),
            "amount": amount,
            "faulty": faulty,
            "corners": nc,
            "apexes": kart.apex.tolist(),
            "lap_true": lt.tolist(),
            "lap_cf": cf.tolist(),
            "loss_mean": float(loss.mean()),
            "loss_faulty": float(loss[[L - 1 for L in faulty]].mean()) if faulty else 0.0,
            "best_true": int(np.argmin(lt)) + 1,
            "best_has_fault": (int(np.argmin(lt)) + 1) in faulty,
        },
        open(f"{out}/{case['id']}/truth.json", "w"),
    )
    return truth


FF = shutil.which("ffmpeg") or "/usr/local/bin/ffmpeg"


def placeholder(out):
    p = f"{out}/placeholder.mp4"
    if not os.path.exists(p):
        sg._encode_placeholder(p, 45000, FF, 30)
    return p


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--set", required=True)
    ap.add_argument("--out")
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--from", dest="a", type=int, default=0)
    ap.add_argument("--to", dest="b", type=int, default=10**6)
    o = ap.parse_args()
    cs = cases(o.set)
    if o.list:
        print(len(cs))
        sys.exit([print(c) for c in cs] and None)
    os.makedirs(o.out, exist_ok=True)
    for c in cs[o.a : o.b]:
        make(c, o.out)
