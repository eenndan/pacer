"""Dump the DESKTOP core's answers on fixed inputs, for web/core/check.mjs (the WASM core's gate).

    PACER_APP_SUPPORT_JAIL=1 QT_QPA_PLATFORM=offscreen <main checkout env python> \
        web/core/dump_fixture.py [web/core/fixtures/laps.json]

Run with the main checkout's pixi env: it imports the `pacer` the desktop app runs on (the
nanobind .so), not the WASM build. Two inputs:

  * gopro — the synthetic GoPro (studio/dev/synth_gopro.py, the golden gate's generator) through
    the REAL loader (studio.load.load_recording): the exact points it fed Laps.add_point, the
    coordinate-system origin it chose (the min/max centre, altitude 0) and the start line it fitted.
    Replayed twice: start line only, and start line + two sector lines.
  * drift_noise — tests/_synthetic.py's seeded laps (local metres mapped onto lat/lon about a fixed
    origin) with a start line across lap 1 near sample 7.

Every float array is stored as base64 of little-endian float64, so the fixture carries the exact
bits (JSON decimal would round-trip too, but at ~2.5x the size). Crossing indices are derived from
the desktop's own lap columns: a lap's materialised points are [start crossing, raw[start_idx],
..., raw[end_idx - 1], finish crossing] (laps.cpp, GetLapDistance's note), so start_idx is the raw
index of lap_columns(i).times[1] and end_idx = start_idx + sample_count - 2.
"""
import base64
import os
import sys
import tempfile

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "tests"))
assert os.environ.get("PACER_APP_SUPPORT_JAIL") == "1", "run jailed: PACER_APP_SUPPORT_JAIL=1"

import json  # noqa: E402

import pacer  # noqa: E402

ORIGIN = (47.0, -32.0)
R_EQ, R_POLE = 6_378_000.0, 6_357_000.0
STRIDE = 7  # every STRIDE-th point of the full-trace columns goes in the fixture (size)


def b64(a):
    return base64.b64encode(np.ascontiguousarray(a, dtype="<f8").tobytes()).decode()


def seg4(s):
    return [s.first.x, s.first.y, s.second.x, s.second.y]


def mkseg(q):
    return pacer.Segment(first=pacer.Point(q[0], q[1]), second=pacer.Point(q[2], q[3]))


def line_across(xs, ys, i, half=15.0):
    """A line (local metres) square to travel through the midpoint of samples i, i+1."""
    mx, my = (xs[i] + xs[i + 1]) / 2, (ys[i] + ys[i + 1]) / 2
    dx, dy = xs[i + 1] - xs[i], ys[i + 1] - ys[i]
    n = np.hypot(dx, dy)
    px, py = -dy / n * half, dx / n * half
    return [float(mx - px), float(my - py), float(mx + px), float(my + py)]


def replay(pts, origin, start, sectors):
    """The desktop's calling sequence (studio/load.py load_recording): add_point every fix, then
    set_coordinate_system(CoordinateSystem(origin)), then laps.sectors = Sectors(...), update()."""
    laps = pacer.Laps()
    for la, lo, al, fs, t in zip(*pts, strict=True):
        laps.add_point(pacer.GPSSample(lat=la, lon=lo, altitude=al, full_speed=fs,
                                       ground_speed=fs, timestamp_ms=0), float(t))
    laps.set_coordinate_system(pacer.CoordinateSystem(
        pacer.GPSSample(lat=origin[0], lon=origin[1], altitude=origin[2])))
    laps.sectors = pacer.Sectors(start_line=mkseg(start), sector_lines=[mkseg(s) for s in sectors])
    laps.update()
    return laps


def expected(laps, raw_t):
    out = {"lap_count": laps.laps_count(), "laps": [], "sectors": []}
    for i in range(laps.laps_count()):
        c = laps.lap_columns(i)
        n = laps.sample_count(i)
        times = np.asarray(c.times)
        if n > 2:
            si = int(np.searchsorted(raw_t, times[1]))
            assert raw_t[si] == times[1], "lap interior must start on a raw point"
        else:  # both crossings on one chord: no interior point to read the index from
            si = int(np.searchsorted(raw_t, times[0], side="right"))
        out["laps"].append({
            "start_t": laps.start_timestamp(i), "lap_time": laps.lap_time(i),
            "end_t": float(times[-1]), "distance_m": laps.get_lap_distance(i),
            "entry_speed": laps.lap_entry_speed(i), "sample_count": n,
            "start_idx": si, "end_idx": si + n - 2,
            "cols_sum": [float(np.sum(np.asarray(getattr(c, k)))) for k in
                         ("times", "xs", "ys", "full_speed", "cum_distances")],
        })
    for k in range(laps.recorded_sectors()):
        out["sectors"].append([laps.sector_time(k), laps.sector_start_timestamp(k),
                               laps.sector_entry_speed(k)])
    tc = laps.track_columns()
    out["track_stride"] = STRIDE
    out["track_xs"] = b64(np.asarray(tc.xs)[::STRIDE])
    out["track_ys"] = b64(np.asarray(tc.ys)[::STRIDE])
    out["track_cum"] = b64(np.asarray(tc.cum_distances)[::STRIDE])
    mn, mx = laps.min_max()
    out["min_max"] = [mn.x, mn.y, mx.x, mx.y]
    out["pick_random_start"] = seg4(laps.pick_random_start())
    return out


def case(name, pts, origin, configs):
    pts = [np.asarray(a, float) for a in pts]
    raw_t = pts[4]
    assert np.all(np.diff(raw_t) > 0), "fixture times must strictly increase"
    runs = []
    for start, sectors in configs:
        laps = replay(pts, origin, start, sectors)
        runs.append({"start_line": start, "sector_lines": sectors, "expect": expected(laps, raw_t)})
    # The coordinate-system helpers on their own (cs.local / cs.global_, as tracks.py and
    # session.py call them), on every STRIDE-th fix and with the fix's altitude.
    cs = pacer.CoordinateSystem(pacer.GPSSample(lat=origin[0], lon=origin[1], altitude=origin[2]))
    sel = slice(None, None, STRIDE)
    loc = [cs.local(pacer.GPSSample(lat=float(a), lon=float(b), altitude=float(h)))
           for a, b, h in zip(pts[0][sel], pts[1][sel], pts[2][sel], strict=True)]
    lx = np.array([v.x for v in loc])
    ly = np.array([v.y for v in loc])
    glob = [cs.global_(pacer.Vec3f(float(x), float(y), 0.0)) for x, y in zip(lx, ly, strict=True)]
    print(f"{name}: {len(raw_t)} points, laps {[r['expect']['lap_count'] for r in runs]}")
    return {
        "name": name, "origin": list(origin),
        "lat": b64(pts[0]), "lon": b64(pts[1]), "alt": b64(pts[2]),
        "full_speed": b64(pts[3]), "t": b64(raw_t), "runs": runs,
        "cs_local_x": b64(lx), "cs_local_y": b64(ly),
        "cs_global_lat": b64([g.lat for g in glob]), "cs_global_lon": b64([g.lon for g in glob]),
    }


def gopro_case(tmp):
    from studio import load
    from studio.dev import synth_gopro as sg
    rec = sg.generate(os.path.join(tmp, "gopro"), seed=20260924, laps=6, chapters=2)
    laps, *_ = load.load_recording(list(rec.paths))
    cols = [[], [], [], [], []]
    for i in range(laps.point_count()):
        p = laps.get_point(i)
        s = p.point
        for c, v in zip(cols, (s.lat, s.lon, s.altitude, s.full_speed, p.time), strict=True):
            c.append(v)
    mn, mx = laps.min_max()
    origin = ((mn.y + mx.y) / 2, (mn.x + mx.x) / 2, 0.0)  # exactly load.py's centre
    start = seg4(laps.sectors.start_line)
    a = laps.lap_columns(1)
    lx, ly = np.asarray(a.xs), np.asarray(a.ys)
    secs = [line_across(lx, ly, len(lx) // 3), line_across(lx, ly, 2 * len(lx) // 3)]
    return case("gopro", cols, origin, [(start, []), (start, secs)])


def drift_case():
    from _synthetic import drift_noise_laps
    T, X, Y, V = [], [], [], []
    for k, lap in enumerate(drift_noise_laps()):
        t, x, y, v = (np.asarray(c, float) for c in lap["cols"][:4])
        s = slice(1, None) if k else slice(None)  # consecutive laps share the crossing sample
        T.append(t[s])
        X.append(x[s])
        Y.append(y[s])
        V.append(v[s])
    T, X, Y, V = map(np.concatenate, (T, X, Y, V))
    lat0 = np.radians(ORIGIN[0])
    lat = ORIGIN[0] + np.degrees(Y / R_POLE)
    lon = ORIGIN[1] + np.degrees(X / (R_EQ * np.cos(lat0)))
    alt = np.full_like(T, 12.5)
    origin = (ORIGIN[0], ORIGIN[1], 0.0)
    cs = pacer.CoordinateSystem(pacer.GPSSample(lat=origin[0], lon=origin[1], altitude=0.0))
    loc = [cs.local(pacer.GPSSample(lat=float(a), lon=float(b), altitude=12.5)) for a, b in zip(lat, lon, strict=True)]
    xs, ys = np.array([v.x for v in loc]), np.array([v.y for v in loc])
    start = line_across(xs, ys, 7)
    return case("drift_noise", [lat, lon, alt, V, T], origin, [(start, [])])


def main(out_path):
    with tempfile.TemporaryDirectory() as tmp:
        cases = [gopro_case(tmp), drift_case()]
    doc = {"generator": "web/core/dump_fixture.py", "pacer_version": getattr(pacer, "__version__", ""),
           "cases": cases}
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "w") as f:
        json.dump(doc, f, separators=(",", ":"))
    print(f"wrote {out_path}: {os.path.getsize(out_path)} bytes")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "laps.json"))
