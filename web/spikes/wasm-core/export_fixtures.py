"""Spike (a): export identical lap-timing inputs for the native/WASM driver, and the Python
bindings' own answers for them, into a NEW directory.

    PACER_APP_SUPPORT_JAIL=1 QT_QPA_PLATFORM=offscreen <main env python> export_fixtures.py OUT_DIR

Fixtures (each `<name>.in`, plus `<name>.py.out` = what `pacer` (the desktop .so) returns):
  * stadium / drift_noise / drift_median / drift_band — the seeded laps of tests/_synthetic.py and
    tests/test_corners.stadium (the golden gate's seeded phases), local metres mapped onto lat/lon
    around a fixed origin, fed to Laps with a start line + two sector lines;
  * gopro — the synthetic GoPro (studio/dev/synth_gopro.py, the golden gate's seed) through the
    REAL loader (studio.load.load_recording): the exact points it handed Laps.add_point, its
    coordinate system and the start line it chose; plus a config with two sector lines;
  * perf10 / perf100 — 30 min of a 1 km loop at 10 Hz and 100 Hz (timing only).
The GoPro chapters stay in OUT_DIR/gopro/ for the driver's `gpmf` mode; `gpmf.py.out` is what the
bindings read from them.
"""
import os
import struct
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "tests"))
assert os.environ.get("PACER_APP_SUPPORT_JAIL") == "1", "run jailed"

import pacer  # noqa: E402

ORIGIN = (47.0, -32.0)
R_EQ, R_POLE = 6_378_000.0, 6_357_000.0


# ------------------------------------------------------------------ input file
def write_input(path, pts, origin, configs):
    """pts: list of (lat, lon, alt, full, ground, ts_ms:int, dop, fix:int, t)."""
    with open(path, "xb") as f:
        f.write(b"PACERIN1")
        f.write(struct.pack("<I", len(pts)))
        for la, lo, al, fs, gs, ts, dop, fix, t in pts:
            f.write(struct.pack("<5dqdid", la, lo, al, fs, gs, int(ts), dop, int(fix), t))
        f.write(struct.pack("<3d", *origin))
        f.write(struct.pack("<I", len(configs)))
        for start, sectors in configs:
            f.write(struct.pack("<4d", *start))
            f.write(struct.pack("<I", len(sectors)))
            for s in sectors:
                f.write(struct.pack("<4d", *s))


# ------------------------------------------------------------------ output records (== driver)
class Out:
    def __init__(self, path):
        self.f = open(path, "xb")

    def rec(self, tag, idx, vals):
        vals = np.asarray(vals, dtype="<f8").ravel()
        self.f.write(tag.encode().ljust(8, b"\0") + struct.pack("<II", idx, len(vals)) + vals.tobytes())

    def close(self):
        self.f.close()


def cols(a):
    return np.concatenate([np.asarray(a.times), np.asarray(a.xs), np.asarray(a.ys),
                           np.asarray(a.full_speed), np.asarray(a.cum_distances)])


def seg4(s):
    return (s.first.x, s.first.y, s.second.x, s.second.y)


def dump_laps(out, laps, cfg):
    n = laps.laps_count()
    out.rec("count", cfg, [n, laps.recorded_sectors(), laps.point_count()])
    for i in range(n):
        out.rec("lap", i, [laps.lap_time(i), laps.start_timestamp(i), laps.lap_entry_speed(i),
                           laps.get_lap_distance(i), laps.sample_count(i)])
        out.rec("lapcols", i, cols(laps.lap_columns(i)))
    for k in range(laps.recorded_sectors()):
        out.rec("sector", k, [laps.sector_time(k), laps.sector_start_timestamp(k),
                              laps.sector_entry_speed(k)])
    out.rec("track", cfg, cols(laps.track_columns()))
    mn, mx = laps.min_max()
    out.rec("minmax", cfg, [mn.x, mn.y, mx.x, mx.y])
    out.rec("pick", cfg, seg4(laps.pick_random_start()))


def run_python(pts, origin, configs, out_path):
    """The bindings' answers, in the driver's order: per config a FRESH Laps (as the driver)."""
    out = Out(out_path)
    for c, (start, sectors) in enumerate(configs):
        laps = pacer.Laps()
        for la, lo, al, fs, gs, ts, dop, fix, t in pts:
            laps.add_point(pacer.GPSSample(lat=la, lon=lo, altitude=al, full_speed=fs,
                                           ground_speed=gs, timestamp_ms=int(ts), dop=dop,
                                           fix=int(fix)), float(t))
        laps.set_coordinate_system(pacer.CoordinateSystem(
            pacer.GPSSample(lat=origin[0], lon=origin[1], altitude=origin[2])))
        mk = lambda q: pacer.Segment(first=pacer.Point(q[0], q[1]), second=pacer.Point(q[2], q[3]))  # noqa: E731
        laps.sectors = pacer.Sectors(start_line=mk(start), sector_lines=[mk(s) for s in sectors])
        laps.update()
        dump_laps(out, laps, c)
    out.close()


# ------------------------------------------------------------------ helpers
def xy_to_latlon(xs, ys):
    """Local metres -> degrees about ORIGIN (a plain spherical map; it only has to be fixed bytes)."""
    lat0 = np.radians(ORIGIN[0])
    lat = ORIGIN[0] + np.degrees(ys / R_POLE)
    lon = ORIGIN[1] + np.degrees(xs / (R_EQ * np.cos(lat0)))
    return lat, lon


def line_across(xs, ys, i, half=15.0):
    """A line (local metres) perpendicular to travel, through the midpoint of samples i, i+1."""
    mx, my = (xs[i] + xs[i + 1]) / 2, (ys[i] + ys[i + 1]) / 2
    dx, dy = xs[i + 1] - xs[i], ys[i + 1] - ys[i]
    n = np.hypot(dx, dy)
    px, py = -dy / n * half, dx / n * half
    return (float(mx - px), float(my - py), float(mx + px), float(my + py))


def local_xy(pts, origin):
    cs = pacer.CoordinateSystem(pacer.GPSSample(lat=origin[0], lon=origin[1], altitude=origin[2]))
    loc = [cs.local(pacer.GPSSample(lat=p[0], lon=p[1], altitude=p[2])) for p in pts]
    return np.array([v.x for v in loc]), np.array([v.y for v in loc])


def seeded_points(lap_cols):
    """Concatenate (times, xs, ys, speed) laps, dropping the shared crossing sample."""
    T, X, Y, V = [], [], [], []
    for k, (t, x, y, v) in enumerate(lap_cols):
        s = slice(1, None) if k else slice(None)
        T.append(np.asarray(t)[s]); X.append(np.asarray(x)[s]); Y.append(np.asarray(y)[s])
        V.append(np.asarray(v)[s])
    T, X, Y, V = map(np.concatenate, (T, X, Y, V))
    lat, lon = xy_to_latlon(X, Y)
    return [(float(a), float(b), 12.5, float(v), float(v), int(round(t * 1000)), 0.9, 3, float(t))
            for a, b, v, t in zip(lat, lon, V, T, strict=True)]


def configs_for(pts, origin, start_i, lap_len):
    xs, ys = local_xy(pts, origin)
    start = line_across(xs, ys, start_i)
    secs = [line_across(xs, ys, start_i + lap_len // 3), line_across(xs, ys, start_i + 2 * lap_len // 3)]
    return [(start, []), (start, secs)]


def emit(out_dir, name, pts, origin, configs):
    write_input(os.path.join(out_dir, f"{name}.in"), pts, origin, configs)
    run_python(pts, origin, configs, os.path.join(out_dir, f"{name}.py.out"))
    print(f"{name}: {len(pts)} points, {len(configs)} configs")


def main(out_dir):
    os.makedirs(out_dir)  # must be new
    origin = (ORIGIN[0], ORIGIN[1], 0.0)

    # --- seeded phases
    from _synthetic import drift_band_laps, drift_median_laps, drift_noise_laps
    from test_corners import elapsed_for, speed_profile, stadium
    xs, ys, cum = stadium()
    sp_a, sp_b = speed_profile(cum, 0.7), speed_profile(cum, 2.1)
    st = [(100.0 + elapsed_for(cum, sp_a), xs, ys, sp_a)]
    st.append((st[0][0][-1] + elapsed_for(cum, sp_b), xs, ys, sp_b))
    fixtures = {"stadium": st}
    for nm, fn in (("drift_noise", drift_noise_laps), ("drift_median", drift_median_laps),
                   ("drift_band", drift_band_laps)):
        fixtures[nm] = [lap["cols"][:4] for lap in fn()]
    for nm, laps in fixtures.items():
        pts = seeded_points(laps)
        n0 = len(laps[0][0])
        emit(out_dir, nm, pts, origin, configs_for(pts, origin, 7, n0))

    # --- the synthetic GoPro through the real loader
    from studio import load
    from studio.dev import synth_gopro as sg
    rec = sg.generate(os.path.join(out_dir, "gopro"), seed=20260924, laps=14, chapters=2)
    laps, cs, *_ = load.load_recording(list(rec.paths))
    pts = []
    for i in range(laps.point_count()):
        p = laps.get_point(i)
        s = p.point
        pts.append((s.lat, s.lon, s.altitude, s.full_speed, s.ground_speed, s.timestamp_ms, s.dop,
                    s.fix, p.time))
    mn, mx = laps.min_max()
    g_origin = ((mn.y + mx.y) / 2, (mn.x + mx.x) / 2, 0.0)  # exactly load.py's centre
    start = seg4(laps.sectors.start_line)
    a = laps.lap_columns(1)
    lx, ly = np.asarray(a.xs), np.asarray(a.ys)
    # sector lines on lap 1's own geometry at 1/3 and 2/3 of its samples
    secs = [line_across(lx, ly, len(lx) // 3), line_across(lx, ly, 2 * len(lx) // 3)]
    emit(out_dir, "gopro", pts, g_origin, [(start, []), (start, secs)])
    print("gopro loader laps:", laps.laps_count(), "lap times:", [round(laps.lap_time(i), 3) for i in range(laps.laps_count())])
    with open(os.path.join(out_dir, "gopro.paths"), "x") as f:
        f.write("\n".join(rec.paths) + "\n")
    dump_gpmf(list(rec.paths), os.path.join(out_dir, "gpmf.py.out"))

    # --- perf sessions: 30 min of a ~1 km loop
    for hz in (10, 100):
        t = np.arange(0, 1800.0, 1.0 / hz)
        rng = np.random.default_rng(7)
        u = 2 * np.pi * np.cumsum(np.full_like(t, 1.0 / hz) / 60.0)  # ~60 s laps
        x = 250 * np.cos(u) + rng.normal(0, 0.3, len(t))
        y = 120 * np.sin(u) + rng.normal(0, 0.3, len(t))
        v = np.hypot(np.gradient(x, t), np.gradient(y, t))
        lat, lon = xy_to_latlon(x, y)
        pts = [(float(a), float(b), 12.5, float(s), float(s), int(round(tt * 1000)), 0.9, 3, float(tt))
               for a, b, s, tt in zip(lat, lon, v, t, strict=True)]
        emit(out_dir, f"perf{hz}", pts, origin, configs_for(pts, origin, 3, 60 * hz)[1:])


def dump_gpmf(paths, out_path):
    """What the bindings read off the chapters: every GPS sample + its (i, n), per payload span;
    then the IMU columns and durations. Same record order as the driver's `gpmf` mode."""
    out = Out(out_path)
    srcs = [pacer.GPMFSource(p) for p in paths]
    head = srcs[0]
    keep = list(srcs)
    for s in srcs[1:]:
        head = pacer.SequentialGPSSource(head, s)
        keep.append(head)
    out.rec("dur", 0, [x for s in srcs for x in (s.get_video_duration(), s.get_total_duration())])
    head.seek(0)
    k = 0
    while not head.is_end():
        a, b = head.current_time_span()
        chunk = []
        head.read_samples(lambda s, i, n, _c=chunk: _c.append((s, i, n)))
        vals = [a, b]
        for s, i, n in chunk:
            vals += [s.lat, s.lon, s.altitude, s.full_speed, s.ground_speed, s.timestamp_ms, s.dop,
                     s.fix, i, n]
        out.rec("payload", k, vals)
        k += 1
        head.next()
    for nm in ("accl", "gyro", "grav"):
        c = getattr(head, f"read_{nm}_columns")()
        out.rec(nm, 0, np.concatenate([np.asarray(c.times), np.asarray(c.xs), np.asarray(c.ys), np.asarray(c.zs)]))
    c = head.read_cori_columns()
    out.rec("cori", 0, np.concatenate([np.asarray(c.times), np.asarray(c.ws), np.asarray(c.xs),
                                       np.asarray(c.ys), np.asarray(c.zs)]))
    out.close()


if __name__ == "__main__":
    main(sys.argv[1])
