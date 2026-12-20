"""Dump the DESKTOP rotation cross-check's answers, for web/src/analysis/check.mjs (WEB-73).

    PACER_APP_SUPPORT_JAIL=1 QT_QPA_PLATFORM=offscreen <main checkout env python> \
        web/src/analysis/dump_rotation.py [web/src/analysis/fixtures/rotation.json]

`Session.rotation_cross` (studio/rotation.py `_cross_check`: r and gain against the path rate, the
corner / straight split, the closed-lap ratios, the verdict), `RotationCheck.summary` and the DATA
TRUST row (the real stats_trust card, `rotation_cross` patched on the "known" session):

  sessions — the oracle's "known" session (the one fixture case that carries the gyro, oracle.json)
      and the committed synthetic two-chapter GoPro the demux gate reads (web/src/demux/fixtures),
      each the loaded Session's own check; the web side reads the same inputs (the fixture's IMU,
      its own demux of the MP4s).
  seeded — `rotation._cross_check` itself on generated laps and gyro series, one per verdict and
      wording branch: agreeing with and without a measured offset, a GPS path that does not close
      its laps (path off), a gyro at half scale, mirrored, late by 3 s (the corners stop matching),
      dead, a clockwise circuit, one lap, and laps too short to close (no ratio: nan). Three input
      sets are stored (exact float64 bits); each case names its set and the exact transform
      (gyro × a power of two or −1, a time shift, the circuit mirrored, a lap prefix).
  fields — RotationCheck stand-ins with chosen fields through the real card and `summary`: the
      printed-band edge (10.0 % in, 10.1 % out), the 0.1 % floor, an offset of zero, ahead and
      behind, a corner r that prints as zero.

NaN is stored as null. Synthetic data only.
"""
import base64
import json
import os
import sys
import tempfile
from dataclasses import asdict, replace

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, ROOT)
sys.path.insert(0, HERE)
assert os.environ.get("PACER_APP_SUPPORT_JAIL") == "1", "run jailed: PACER_APP_SUPPORT_JAIL=1"

from studio import ingest, load, rotation  # noqa: E402
from studio.dev import synth_gopro as sg  # noqa: E402
from studio.session import Session  # noqa: E402


def b64(a):
    return base64.b64encode(np.asarray(a, "<f8").tobytes()).decode()


def num(x):
    x = float(x)
    return None if x != x else x


def fields(rc):
    return None if rc is None else {k: (num(v) if isinstance(v, float) else v) for k, v in asdict(rc).items()}


def row_of(s, rc):
    """The real card on `s` with `rotation_cross` patched: its Rotation cross-check row."""
    import dump_gmeter as dg
    s.rotation_cross = lambda: rc
    try:
        rows = [r for r in dg.trust_rows(s) if r[0] == "Rotation cross-check"]
    finally:
        del s.rotation_cross
    return rows[0] if rows else None


def answer(s, rc):
    return {"check": fields(rc), "summary": None if rc is None else rc.summary(), "row": row_of(s, rc)}


# --- the seeded inputs -------------------------------------------------------------------------
def make_set(laps, length_m, speed, turns, gyro_hz, path_hz=10.0, seed=0, gyro_gain=0.985):
    """`laps` laps of a four-corner circuit turning `turns` × 2π each (laps not closed when ≠ 1),
    sampled at `path_hz` on a speed that dips in the corners, and a gyro at `gyro_hz` reading the
    true yaw rate ×`gyro_gain` plus a small ripple — so its closed-lap ratio is ~0.985, not the path's."""
    rng = np.random.default_rng(seed)
    s = np.linspace(0.0, length_m, 4001)
    bumps = [(0.15, 0.06, 1.0), (0.38, 0.04, 0.7), (0.62, 0.05, 1.2), (0.85, 0.03, 0.6)]
    k = sum(w * np.exp(-0.5 * ((s / length_m - c) / sd) ** 2) for c, sd, w in bumps)
    k *= turns * 2 * np.pi / np.trapezoid(k, s)
    v = speed * (1.0 - 0.35 * k / k.max())
    tl = np.concatenate(([0.0], np.cumsum(np.diff(s) / ((v[1:] + v[:-1]) / 2))))   # time along the lap
    head = np.concatenate(([0.0], np.cumsum(np.diff(s) * (k[1:] + k[:-1]) / 2)))
    traces, gt, gy = [], [], []
    t0, h0, x0, y0 = 10.0, 0.0, 0.0, 0.0
    for _ in range(laps):
        tq = np.arange(0.0, tl[-1], 1.0 / path_hz)
        sq = np.interp(tq, tl, s)
        hq = h0 + np.interp(sq, s, head)
        ds = np.diff(sq, prepend=0.0)
        x = x0 + np.cumsum(ds * np.cos(hq)) + rng.normal(0, 0.05, len(tq))
        y = y0 + np.cumsum(ds * np.sin(hq)) + rng.normal(0, 0.05, len(tq))
        d = np.concatenate(([0.0], np.cumsum(np.hypot(np.diff(x), np.diff(y)))))
        traces.append((t0 + tq, x, y, np.interp(sq, s, v), d))
        t0 += tl[-1]
        h0 += head[-1]
        x0, y0 = x[-1], y[-1]
    gt = np.arange(9.0, t0 + 1.0, 1.0 / gyro_hz)
    lap_t = np.mod(gt - 10.0, tl[-1])
    w = np.interp(np.interp(lap_t, tl, s), s, k * v)
    gy = gyro_gain * w + 0.02 * np.sin(2 * np.pi * gt / 3.7)
    return {"traces": traces, "gyro_t": gt, "yaw": gy}


def stored(st):
    return {"laps": [{c: b64(a) for c, a in zip("txyvd", tr, strict=True)} for tr in st["traces"]],
            "gyro_t": b64(st["gyro_t"]), "yaw": b64(st["yaw"])}


def apply(st, scale=1.0, shift=0.0, mirror=False, laps=None):
    tr = st["traces"][:laps] if laps else st["traces"]
    if mirror:
        tr = [(t, x, -y, v, d) for t, x, y, v, d in tr]
    yaw = st["yaw"] * scale * (-1.0 if mirror else 1.0)
    return tr, st["gyro_t"] + shift, yaw


LAG = [0.4213, 0.913, 0.702]
SEEDED = [
    # name, set, transform, lag
    ("agrees", "A", {}, LAG),
    ("agrees, no offset measured", "A", {}, None),
    ("half scale", "A", {"scale": 0.5}, LAG),
    ("mirrored", "A", {"scale": -1.0}, LAG),
    ("late by 3 s", "A", {"shift": 3.0}, LAG),
    ("dead", "A", {"scale": 0.0}, None),
    ("clockwise", "A", {"mirror": True}, LAG),
    ("one lap", "A", {"laps": 1}, LAG),
    ("path off", "C", {}, LAG),
    ("laps too short to close", "D", {}, LAG),
]


def main(out_path):
    import dump_oracle as do
    from PySide6.QtWidgets import QApplication
    _app = QApplication.instance() or QApplication([])  # noqa: F841
    out = {"generator": "web/src/analysis/dump_rotation.py", "sessions": {}, "sets": {}, "seeded": [], "fields": []}
    with tempfile.TemporaryDirectory() as tmp:
        ingest.read_recording = load.read_recording = do.READ
        name, args = do.CASES[0]
        assert name == "known"
        known = Session.load(list(sg.generate(os.path.join(tmp, name), **args).paths))
        out["sessions"]["known"] = answer(known, known.rotation_cross())
    demux = sorted(os.path.join(ROOT, "web", "src", "demux", "fixtures", f)
                   for f in os.listdir(os.path.join(ROOT, "web", "src", "demux", "fixtures")) if f.upper().endswith(".MP4"))
    sd = Session.load(demux)
    out["sessions"]["demux"] = {**answer(known, sd.rotation_cross()), "files": [os.path.basename(p) for p in demux]}
    sets = {"A": make_set(3, 420.0, 18.0, 1.0, 25.0, seed=1),
            # the path turns 1.16 × 2π a lap; the gyro reads one turn (×0.985)
            "C": make_set(2, 420.0, 18.0, 1.16, 25.0, seed=2, gyro_gain=0.985 / 1.16),
            "D": make_set(2, 22.0, 15.0, 1.0, 25.0, path_hz=10.0, seed=3)}
    for k, st in sets.items():
        if k == "D":   # exactly 16 fixes a lap: in the path reference, but not > 16 for a closed loop
            st["traces"] = [tuple(a[:16] for a in tr) for tr in st["traces"]]
        out["sets"][k] = stored(st)
    for name, set_, tf, lag in SEEDED:
        tr, gt, yaw = apply(sets[set_], **tf)
        # the offset copied from a check measured earlier, as `rotation.recheck` copies it (lag_of)
        was = replace(known.rotation_cross(), gps_lag_s=lag[0], lag_corr=lag[1], lag_corr_at_zero=lag[2]) if lag else None
        rc = rotation._cross_check(gt, yaw, tr, lag_of=was)
        out["seeded"].append({"name": name, "set": set_, "transform": tf, "lag": lag, **answer(known, rc)})
    base = known.rotation_cross()
    for name, patch in [
        ("path printed 10.0 % (inside)", {"loop_ratio_path": 1.1004, "loop_ratio_gyro": 0.97}),
        ("path printed 10.1 % (outside)", {"loop_ratio_path": 1.1006, "loop_ratio_gyro": 0.97}),
        ("both within 0.1 %", {"loop_ratio_path": 1.0006, "loop_ratio_gyro": 1.0004}),
        ("path off, gyro exact", {"loop_ratio_path": 0.85, "loop_ratio_gyro": 1.0}),
        ("offset zero", {"gps_lag_s": 0.0031}),
        ("offset ahead", {"gps_lag_s": -0.3049}),
        ("offset behind, clockwise", {"gps_lag_s": 0.4589, "loop_ratio_path": -0.999, "loop_ratio_gyro": -0.974}),
        ("no offset", {"gps_lag_s": None}),
        ("corner r prints as zero", {"corner_corr": -0.0004, "ok": False, "corr": -0.004}),
        ("gyro outside the band", {"loop_ratio_gyro": 1.104, "ok": False}),
    ]:
        rc = replace(base, **patch)
        out["fields"].append({"name": name, **answer(known, rc)})
    with open(out_path, "w") as f:
        json.dump(out, f, separators=(",", ":"), ensure_ascii=False, allow_nan=False)
    print(f"wrote {out_path}: {os.path.getsize(out_path)} bytes")
    for k, v in out["sessions"].items():
        print(f"  {k}: {v['row']}")
    for c in out["seeded"] + out["fields"]:
        print(f"  {c['name']}: {c['row'][1] if c['row'] else None}")


def real_of(s):
    """WEB-73, for dump_oracle --real: the loaded Session's own check and its summary (the row is
    compared with the rest of the real card)."""
    rc = s.rotation_cross()
    return {"check": fields(rc), "summary": None if rc is None else rc.summary()}


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "rotation.json"))
