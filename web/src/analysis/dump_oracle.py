"""Dump the DESKTOP lap pipeline's inputs and answers, for web/src/analysis/check.mjs (WEB-13).

    PACER_APP_SUPPORT_JAIL=1 QT_QPA_PLATFORM=offscreen <main checkout env python> \
        web/src/analysis/dump_oracle.py [web/src/analysis/fixtures/oracle.json]

Run with the main checkout's pixi env (it imports the desktop's `pacer` and `studio`). Each case
is the synthetic GoPro (studio/dev/synth_gopro.py) written into a fresh temporary directory, then:

  (a) RAW — the fixes exactly as the native reader hands them to load_recording, BEFORE any Python
      cleaning (studio.ingest.read_recording), in RawTelemetry's shape: `t` = GPS clock seconds
      from the first fix ((timestamp_ms - first) / 1000, NaN where a fix carries no stamp),
      `mediaT` = the payload-derived ("naive") media time, `speed` = 2D, `speed3d` = 3D (the
      column the desktop gates and times on), `gpsMs` = the raw stamp (0 = none), dop/fix as decoded
      (fix -1 = unknown -> 255, dop -1 = unknown) — web/src/demux's readRecording shape.
  (b) EXPECT — the desktop's answers off Session.load on the same paths: every closed lap (the
      trailing piece the segmenter opens at the last crossing is no lap: _signal.closed_lap_ids)
      with its time, crossings, odometer, raw index range, validity and clean flag; the best lap,
      the fitted start line, the track name, the media clock, the consistency figures and the
      per-sample track columns.

`clean` here is the web MVP's rule (WEB-PLAN §4): valid and no GPS dropout its time can feel
(Session.lap_has_dropout). The desktop's own `consistency_lap_ids` also drops a lap that left the
line (corners.py's corridor) or was timed across a missing chapter; it is dumped beside it as
`desktop_clean` so the check can say where the two differ.

Float arrays are base64 of little-endian float64 (exact bits).
"""
import base64
import json
import os
import sys
import tempfile

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, ROOT)
assert os.environ.get("PACER_APP_SUPPORT_JAIL") == "1", "run jailed: PACER_APP_SUPPORT_JAIL=1"

from studio import _signal, ingest, load, stats  # noqa: E402
from studio.dev import synth_gopro as sg  # noqa: E402
from studio.session import Session  # noqa: E402


def b64(a):
    return base64.b64encode(np.ascontiguousarray(a, dtype="<f8").tobytes()).decode()


def damage(out):
    """The "damaged" case's reader: the synthetic fixes with what real footage does to them — a
    0.6 s dropout and a 6 s one (each removed from every column), a teleport, fixes without a 3D
    lock and with a poor DOP. Applied identically to the raw dump and to the desktop's own load."""
    import pacer
    samples, spans, naive, *rest = out
    keep, new = [], []
    for i, (s, t) in enumerate(zip(samples, naive, strict=True)):
        if 160.0 <= t < 160.6 or 300.0 <= t < 306.0 or 340.0 <= t < 365.0:
            continue
        lat, fix, dop = s.lat, s.fix, s.dop
        if abs(t - 200.0) < 0.05:
            lat += 0.001                      # ~111 m off for one fix
        if abs(t - 120.0) < 0.25:
            fix = 2                           # 2D fixes: the gate drops them
        if abs(t - 250.0) < 0.15:
            dop = 15.0                        # poor geometry
        keep.append(i)
        new.append(pacer.GPSSample(lat=lat, lon=s.lon, altitude=s.altitude, full_speed=s.full_speed,
                                   ground_speed=s.ground_speed, timestamp_ms=s.timestamp_ms,
                                   dop=dop, fix=fix))
    return (new, [spans[i] for i in keep], [naive[i] for i in keep], *rest)


READ = ingest.read_recording


def raw_of(paths):
    (samples, _spans, naive, durations, _meta, *_imu, device) = ingest.read_recording(paths)
    ts = np.array([float(getattr(s, "timestamp_ms", 0)) for s in samples])
    have = ts > 0
    t0 = ts[have][0] if have.any() else 0.0
    t = np.where(have, (ts - t0) / 1000.0, np.nan)
    naive = np.asarray(naive, float)
    starts = np.concatenate([[0.0], np.cumsum(durations)[:-1]])
    first_idx = [int(np.searchsorted(naive, s)) for s in starts]
    fix = [int(getattr(s, "fix", -1)) for s in samples]
    return {
        "t": b64(t), "mediaT": b64(naive), "gpsMs": b64(ts),
        "lat": b64([s.lat for s in samples]), "lon": b64([s.lon for s in samples]),
        "alt": b64([s.altitude for s in samples]),
        "speed": b64([s.ground_speed for s in samples]),
        "speed3d": b64([s.full_speed for s in samples]),
        "dop": [float(getattr(s, "dop", -1.0)) for s in samples],
        "fix": [f if f >= 0 else 255 for f in fix],
        "chapterFirstIdx": first_idx,
        "chapterMediaStartS": [float(v) for v in starts],
        "chapterDurationS": [float(v) for v in durations],
        "camera": device or "",
        "gps": "GPS9" if load._used_gps9_trueclock(samples) else "GPS5",
    }


def expect_of(paths):
    s = Session.load(list(paths))
    laps = s.laps
    tc = laps.track_columns()
    raw_t = np.asarray(tc.times)
    valid = set(s.valid_lap_ids())
    desktop_clean = set(s.consistency_lap_ids())
    out_laps = []
    for i in _signal.closed_lap_ids(laps.laps_count()):
        c = laps.lap_columns(i)
        n = laps.sample_count(i)
        times = np.asarray(c.times)
        if n > 2:
            si = int(np.searchsorted(raw_t, times[1]))
        else:
            si = int(np.searchsorted(raw_t, times[0], side="right"))
        v = i in valid
        out_laps.append({
            "n": i + 1, "start_t": laps.start_timestamp(i), "end_t": float(times[-1]),
            "time_s": laps.lap_time(i), "distance_m": laps.get_lap_distance(i),
            "start_idx": si, "end_idx": si + n - 2, "sample_count": n,
            "valid": v, "clean": v and not s.lap_has_dropout(i),
            "desktop_clean": i in desktop_clean,
        })
    clean_times = [L["time_s"] for L in out_laps if L["clean"]]
    pace = stats.pace_stats(clean_times)
    best = s.best_lap_id()
    seg = laps.sectors.start_line
    mc = s.media_clock if hasattr(s, "media_clock") else None
    mc = mc or getattr(s.chapter_map, "media_clock", None)
    return {
        "lap_count": len(out_laps), "laps": out_laps,
        "best_n": None if best is None else best + 1,
        "best_s": None if best is None else laps.lap_time(best),
        "clean_count": len(clean_times),
        "median_s": None if pace is None else pace.median,
        "spread_s": None if pace is None else pace.spread,
        "sigma_s": None if pace is None else pace.sigma,
        "start_line": [seg.first.x, seg.first.y, seg.second.x, seg.second.y],
        "track_name": s.track_name, "timing_verified": bool(s.timing_verified),
        "media_clock": None if mc is None else {
            "rate": mc.rate, "offset": mc.offset, "gps_lag": mc.gps_lag},
        "t": b64(raw_t), "x": b64(tc.xs), "y": b64(tc.ys),
        "speed": b64(tc.full_speed),
    }


CASES = [
    # The demo circuit's place: detected as the built-in "Synthetic demo circuit", its seed line.
    ("known", {"seed": 20260924, "laps": 6, "chapters": 2, "origin": (46.0, -31.0)}),
    # synth_gopro's own ORIGIN, the open Atlantic: no seed within 1.5 km -> the heuristic line.
    ("unknown", {"seed": 20260925, "laps": 7, "chapters": 2}),
    # The demo circuit again, its reader damaged (`damage`): gate, cleaner, holes, dropout laps.
    ("damaged", {"seed": 20260926, "laps": 7, "chapters": 1, "origin": (46.0, -31.0)}),
]


def main(out_path):
    cases = []
    with tempfile.TemporaryDirectory() as tmp:
        for name, args in CASES:
            rec = sg.generate(os.path.join(tmp, name), **args)
            paths = list(rec.paths)
            if name == "damaged":
                ingest.read_recording = load.read_recording = lambda p: damage(READ(p))
            else:
                ingest.read_recording = load.read_recording = READ
            case = {"name": name, "args": {k: list(v) if isinstance(v, tuple) else v
                                           for k, v in args.items()},
                    "raw": raw_of(paths), "expect": expect_of(paths)}
            e = case["expect"]
            print(f"{name}: {e['lap_count']} laps, best {e['best_n']} {e['best_s']}, "
                  f"track {e['track_name']!r}, clean {e['clean_count']}")
            cases.append(case)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "w") as f:
        json.dump({"generator": "web/src/analysis/dump_oracle.py", "cases": cases}, f,
                  separators=(",", ":"))
    print(f"wrote {out_path}: {os.path.getsize(out_path)} bytes")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "oracle.json"))
