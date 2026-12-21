"""WEB-64: the Stats page's tile groups oracle — fixtures/tiles.json, read by check.mjs.

The desktop Stats page's SESSION, SPEED · G and DRIVING groups, read off the REAL `StatsView`
after its own `refresh()` on an offscreen widget: per group the heading (SESSION has a fixed one),
each VISIBLE tile's caption and value in the grid's order, and SPEED · G's no-g note when it shows.
A group the page hides (its heading hidden) is None. Tooltips are not read (not ported).

`sessions`: every synthetic session (dump_oracle.CASES and its cut case, loaded with the readers
dump_quickest.py uses), its g-meter rebuilt without the IMU first — the gate's web sessions are
built from fixes alone (dump_oracle.raw_of), so their g is the GPS-derived meter
(dump_gmeter.per_lap_cells(gps_only=True) does the same).

`seeded`: the branches those sessions do not reach — a stop (moving ≠ the trace's span), a trace
too broken to measure, a wall clock, two runs, a top speed tied on two and on three laps, a .5
median of brake events, no g, no clean lap, no valid lap, a one-sample trace, an hour-long span —
through the same widget on a stand-in session over the "known" one whose `stats` is a REAL
`stats.SessionStats` over seeded primitives (trace, wall clock, laps, windows, per-lap arrays, a
g-meter, brake events and coast spans), with its valid laps, ⊘ count and ⚠ set patched. The
primitives go into the fixture, so the web builds the same input from them. The sections the tile
groups do not read (moments, ideal, the tables, the charts) are not refreshed on a stand-in.

Run from the repo root, jailed:
  QT_QPA_PLATFORM=offscreen PACER_APP_SUPPORT_JAIL=1 .pixi/envs/default/bin/python \
      web/src/analysis/dump_tiles.py [out.json]
"""

import json
import os
import sys
import tempfile
import time
from types import SimpleNamespace

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_oracle as do  # noqa: E402  (puts the repo root on sys.path, asserts the jail)
import numpy as np  # noqa: E402

from studio import data_quality, ingest, load, stats  # noqa: E402
from studio.dev import synth_gopro as sg  # noqa: E402
from studio.session import Session  # noqa: E402

# The "on track" tile prints wall-clock times in the machine's zone. The fixture must not depend on
# where it was cut (CI runs in UTC), so the dump — and check.mjs, which sets the same — runs in UTC.
os.environ["TZ"] = "UTC"
time.tzset()


def _tiles(*tiles):
    return [{"caption": t.caption.text(), "value": t.value.text()} for t in tiles if not t.isHidden()]


def groups_of(v):
    """The three groups off a refreshed StatsView `v`."""
    session = {"heading": "SESSION", "tiles": _tiles(v.t_laps, v.t_duration, v.t_moving, v.t_distance,
                                                      v.t_clock, v.t_runs)}
    speed = None
    if not v._speed_section.isHidden():
        speed = {"heading": v._speed_section.text(), "tiles": _tiles(v.t_vmax, v.t_vmin, v.t_peak_lat, v.t_peak_brake)}
        if not v.no_gmeter_note.isHidden():
            speed["note"] = v.no_gmeter_note.text()
    driving = None
    if not v._driving_section.isHidden():
        driving = {"heading": v._driving_section.text(),
                   "tiles": _tiles(v.t_brake, v.t_brake_n, v.t_coast, v.t_longest_coast, v.t_grip_ceiling)}
    return {"session": session, "speed": speed, "driving": driving}


def view_of(session):
    """The real StatsView's tile groups after refresh() on `session` (km/h, the default unit)."""
    from studio.stats_panel import StatsView
    v = StatsView(session)
    v.refresh()
    out = groups_of(v)
    v.deleteLater()
    return out


def real_of(s):
    """For `dump_oracle.py --real` only: the groups on the recording you name, on its loaded (ACCL)
    meter, as the web's own. Needs a QApplication (the view is a widget)."""
    return {"sessions": {"real": view_of(s)}, "seeded": []}


class _Proxy:
    """A stand-in Session: the real one, with the named attributes replaced."""

    def __init__(self, base, **over):
        self.__dict__["_base"], self.__dict__["_over"] = base, over

    def __getattr__(self, k):
        return self._over[k] if k in self._over else getattr(self._base, k)


# What a stand-in's refresh skips: every section the tile groups do not read.
_SKIP = ("_refresh_spark", "_refresh_stints", "_refresh_bands", "_refresh_gg", "_refresh_sectors",
         "_refresh_splits", "_refresh_corner_grid", "_refresh_lap_table", "_refresh_g_provenance")


def seeded_stats(prim):
    """A real SessionStats over `prim`'s primitives (WEB-88's dump_report.py reads it too)."""
    t = np.asarray(prim["trace"]["t"], float)
    v_ms = np.asarray(prim["trace"]["speed"], float)
    laps = prim["laps"]
    by = {lap["id"]: lap for lap in laps}
    g = prim["g"]
    gm = (SimpleNamespace(has_data=True, times=np.asarray(g["t"], float), lat_g=np.asarray(g["lat"], float),
                          long_g=np.asarray(g["long"], float), long_g_gps=None)
          if g else SimpleNamespace(has_data=False))
    st = stats.SessionStats(
        gmeter=lambda: gm, trace_times=lambda: t, trace_speed_kmh=lambda: v_ms * 3.6,
        trace_xy=lambda: (np.asarray(prim["trace"]["x"], float), np.asarray(prim["trace"]["y"], float)),
        wall_clock_ms=lambda: tuple(prim["wallMs"]), valid_lap_ids=lambda: prim["valid"],
        consistency_lap_ids=lambda: prim["clean"], lap_time=lambda i: by[i]["time"],
        lap_arrays=lambda i: (np.asarray(by[i]["d"], float), np.asarray(by[i]["v"], float),
                              np.asarray(by[i]["elapsed"], float)),
        lap_window=lambda i: tuple(by[i]["window"]),
        brake_events=lambda i: [object()] * by[i]["brakeN"],
        brake_time=lambda i: by[i]["brakeS"],
        coast_spans=lambda i: [SimpleNamespace(duration=d) for d in by[i]["coasts"]])
    return st


def seeded_view(base, prim):
    """The groups for one seeded case: a real SessionStats over `prim`'s primitives."""
    from studio.stats_panel import StatsView
    st = seeded_stats(prim)
    g = prim["g"]
    warned = {i: data_quality.WARN_DROPOUT for i in prim["warned"]}
    real_warnings = data_quality.lap_warnings
    data_quality.lap_warnings = lambda _s: warned
    try:
        sess = _Proxy(base, stats=st, valid_lap_ids=lambda: list(prim["valid"]),
                      excluded_lap_ids=lambda: list(range(1000, 1000 + prim["excluded"])),
                      has_gmeter=bool(g))
        v = StatsView(sess, render=False)
        for name in _SKIP:
            setattr(v, name, lambda *a, **k: None)
        for sec in ("moments", "ideal", "corners", "braking", "coasting", "straights", "trust"):
            getattr(v, sec).refresh = lambda *a, **k: None
        v.refresh()
        out = groups_of(v)
        v.deleteLater()
        return out
    finally:
        data_quality.lap_warnings = real_warnings


def _lap(i, time, start, vs, brake_n=3, brake_s=4.0, coasts=(1.0,)):
    n = len(vs)
    return {"id": i, "time": time, "window": [start, start + time], "d": [round(float(a), 4) for a in np.linspace(0, 1000.0, n)],
            "v": list(vs), "elapsed": [round(float(a), 4) for a in np.linspace(0, time, n)], "brakeN": brake_n, "brakeS": brake_s,
            "coasts": list(coasts)}


def _trace(n, dt=0.1, v=20.0, stop=None, teleport=0):
    t = np.arange(n) * dt
    sp = np.full(n, v)
    if stop:
        sp[stop[0]:stop[1]] = 0.0
    x = np.cumsum(sp * dt)
    y = np.zeros(n)
    for k in range(teleport):   # one fix in every 3 jumps 500 m sideways: its two chords are rejected
        j = 3 * k + 1
        if j < n:
            y[j] = 500.0
    # rounded before either side reads them (fixture size); both sides read the rounded values
    return {k: [round(float(a), 4) for a in arr] for k, arr in (("t", t), ("x", x), ("y", y), ("speed", sp))}


def _g(windows, step=0.1, seed=1):
    rng = np.random.default_rng(seed)
    t = np.concatenate([np.arange(a, b, step) for a, b in windows])
    return {k: [round(float(a), 4) for a in arr] for k, arr in
            (("t", t), ("lat", rng.normal(0, 0.6, len(t))), ("long", rng.normal(-0.1, 0.4, len(t))))}


def seeded_cases():
    cases = []
    W0 = 1_790_000_000_000   # a wall clock in 2026

    def add(name, prim):
        cases.append({"name": name, "input": prim})

    # A stop (30 s at 0), a two-run split (a 120 s break between laps 2 and 3), a top speed tied on
    # three laps (laps 1, 2 and 4 at 98.2 km/h), brake events 4 and 5 on the two clean laps (a .5
    # median, to even: 4), a wall clock; 2 ⊘ and two ⚠ laps.
    laps = [_lap(0, 60.0, 10.0, [50, 98.21, 60], brake_n=4, brake_s=3.3, coasts=(0.4, 2.25)),
            _lap(1, 61.0, 70.0, [48, 98.19, 61], brake_n=5, brake_s=3.6, coasts=(1.5,)),
            _lap(2, 62.0, 251.0, [47, 97.0, 60], brake_n=6, brake_s=3.9, coasts=()),
            _lap(3, 60.5, 313.0, [52, 98.2, 66], brake_n=2, brake_s=4.1, coasts=(3.0,))]
    add("stop, runs, three-way top speed", {
        "trace": _trace(4000, stop=(1000, 1300)), "wallMs": [W0, W0 + 400_000], "laps": laps,
        "valid": [0, 1, 2, 3], "clean": [0, 1], "warned": [2, 3], "excluded": 2,
        "g": _g([lap["window"] for lap in laps])})
    # A broken trace (distance dashed), no wall clock, no g: SPEED · G's note, peaks dashed, no
    # DRIVING; a top speed tied on two laps; one run.
    laps = [_lap(0, 50.0, 0.0, [40, 80.04, 50]), _lap(1, 50.5, 50.0, [41, 80.0, 52])]
    add("broken trace, no g, two-way top speed", {
        "trace": _trace(900, teleport=300), "wallMs": [0, 0], "laps": laps,
        "valid": [0, 1], "clean": [0, 1], "warned": [], "excluded": 0, "g": None})
    # Every valid lap ⚠: no clean lap — runs, slowest point, peaks, DRIVING's medians, longest coast
    # and the envelope dash, DRIVING's heading says what they need.
    laps = [_lap(0, 55.0, 0.0, [40, 70.0, 50]), _lap(1, 56.0, 55.0, [42, 71.0, 51])]
    add("no clean lap", {
        "trace": _trace(1200), "wallMs": [W0, W0 + 120_000], "laps": laps,
        "valid": [0, 1], "clean": [], "warned": [0, 1], "excluded": 1, "g": _g([lap["window"] for lap in laps])})
    # No valid lap: the laps tile dashes, SPEED · G and DRIVING hide.
    add("no valid lap", {
        "trace": _trace(600), "wallMs": [W0, W0 + 60_000], "laps": [], "valid": [], "clean": [],
        "warned": [], "excluded": 3, "g": _g([(0.0, 60.0)])})
    # One fix: no span, so the trace's four tiles dash (and none hides).
    laps = [_lap(0, 40.0, 0.0, [30, 60.0, 40])]
    add("one fix", {
        "trace": _trace(1), "wallMs": [W0, W0], "laps": laps, "valid": [0], "clean": [0], "warned": [],
        "excluded": 0, "g": _g([(0.0, 40.0)])})
    # An hour and more (h:mm:ss), brake events 5 and 6 (a .5 median the other way), no coasting.
    laps = [_lap(0, 70.0, 100.0, [55, 101.0, 60], brake_n=5, coasts=()),
            _lap(1, 71.0, 170.0, [56, 100.0, 61], brake_n=6, coasts=())]
    add("an hour, no coasting", {
        "trace": _trace(1900, dt=2.0, stop=(10, 20)), "wallMs": [W0, W0 + 3_800_000], "laps": laps,
        "valid": [0, 1], "clean": [0, 1], "warned": [], "excluded": 0, "g": _g([lap["window"] for lap in laps])})
    return cases


def load_sessions(tmp, fn):
    out = {}
    for name, args in [*do.CASES, do.CUT_CASE]:
        rec = sg.generate(os.path.join(tmp, name), **args)
        paths = list(rec.paths)
        if name == "damaged":
            ingest.read_recording = load.read_recording = lambda p: do.damage(do.READ(p))
        elif name == "cut":
            ingest.read_recording = load.read_recording = do.READ
            first = Session.load(paths)
            k = min(first.valid_lap_ids(), key=first.lap_time)
            c = max(first.corners.corner_list(), key=lambda c: c.turn_deg)
            t, d, _e = first._lap_time_dist_elapsed(k)
            span = [first.media_clock.to_media(float(np.interp(x, d, t))) for x in (c.enter, c.exit)]
            ingest.read_recording = load.read_recording = do.cut(tuple(span))
        else:
            ingest.read_recording = load.read_recording = do.READ
        out[name] = fn(name, Session.load(paths))
    ingest.read_recording = load.read_recording = do.READ
    return out


def main(out_path):
    from studio.dev._jail import divert_app_support
    divert_app_support("pacer-web-tiles-")
    from PySide6.QtWidgets import QApplication
    _app = QApplication.instance() or QApplication([])  # noqa: F841  (the view is a widget)
    bases = {}

    def one(name, s):
        # the GPS-derived meter, as the gate's web sessions have (dump_gmeter.per_lap_cells)
        s._build_gmeter(None, None, None)
        s.driving.invalidate()
        s.stats.invalidate()
        bases[name] = s
        return view_of(s)

    with tempfile.TemporaryDirectory() as tmp:
        sessions = load_sessions(tmp, one)
        seeded = seeded_cases()
        for c in seeded:
            c["want"] = seeded_view(bases["known"], c["input"])
    with open(out_path, "w") as f:
        json.dump({"generator": "web/src/analysis/dump_tiles.py", "sessions": sessions, "seeded": seeded}, f,
                  separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): {len(sessions)} sessions, {len(seeded)} seeded")
    for k, v in sessions.items():
        print(k, json.dumps(v, ensure_ascii=False))
    for c in seeded:
        print(c["name"], json.dumps(c["want"], ensure_ascii=False))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "tiles.json"))
