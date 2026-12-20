"""WEB-67: the Stats page's three charts oracle — fixtures/charts.json, read by check.mjs.

The desktop Stats page's PACE trend sparkline, DISTRIBUTIONS band charts and g-g friction circle,
read off the REAL `StatsView` after its own `refresh()` on an offscreen widget — what each plot item
was handed, not what the model would say: the sparkline's curve, PB and plain dots, off-scale
triangles, view range, both axes' tick labels and its tooltip; each band chart's bar centres,
heights and width, the two step outlines, view range, tick labels and x label, and the group's
heading and note; the friction circle's cloud (its count, sums and 41 sampled points — the whole
cloud would be 4000 points a session), its solid rings and dashed envelope ring (radii off the
items' own data), tick labels, requested range and key. A hidden chart is None.

`sessions`: every synthetic session (dump_oracle.CASES and its cut case, as dump_tiles.py loads
them), the g-meter rebuilt from fixes alone, as the gate's web sessions have it.

`seeded`: the branches those sessions do not reach — a fenced slow lap, a degenerate IQR, too few
laps for a fence or a split, one clean lap, no clean lap (the envelope-less key, the 0.5 g ring
floor), no valid lap, no g, an accelerometer meter and a refused one, speeds on band edges and a
dropout gap inside a lap — through `_refresh_spark`, `_refresh_bands` and `_refresh_gg` on a
stand-in session whose `stats` is a REAL `stats.SessionStats` over the seeded primitives (which
go into the fixture, so the web builds the same input from them).

Run from the repo root, jailed:
  QT_QPA_PLATFORM=offscreen PACER_APP_SUPPORT_JAIL=1 .pixi/envs/default/bin/python \
      web/src/analysis/dump_charts.py [out.json]
"""

import json
import os
import sys
import tempfile
from types import SimpleNamespace

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_oracle as do  # noqa: E402,F401  (puts the repo root on sys.path, asserts the jail)
import dump_tiles as dt  # noqa: E402
import numpy as np  # noqa: E402
from PySide6.QtCore import Qt  # noqa: E402

from studio import stats  # noqa: E402


def _f(a):
    return [float(x) for x in np.asarray(a, float)]


def _ticks(axis):
    levels = getattr(axis, "_tickLevels", None) or [[]]
    return [[float(v), s] for v, s in levels[0]]


def _range(plot):
    return [_f(r) for r in plot.getViewBox().targetRange()]


def spark_of(v):
    if v.spark.isHidden():
        return None
    plot = v.spark.getPlotItem()
    dots, pbs, over = (it.getData() for it in (v._spark_dots, v._spark_pb_dots, v._spark_over_dots))
    return {"laps": _f(v._spark_curve.xData), "times": _f(v._spark_curve.yData),
            "dots": [_f(dots[0]), _f(dots[1])], "pbDots": [_f(pbs[0]), _f(pbs[1])],
            "over": [_f(over[0]), _f(over[1])], "baseline": float(v._spark_baseline.value()),
            "range": _range(plot), "yTicks": _ticks(plot.getAxis("left")),
            "xTicks": _ticks(plot.getAxis("bottom")), "tip": v.spark.toolTip()}


def band_of(chart):
    if chart.isHidden():
        return None
    plot = chart.getPlotItem()
    o = chart._bars.opts
    out = {"centres": _f(o["x"]), "heights": _f(o["height"]), "barWidth": float(o["width"]),
           "range": _range(plot), "xTicks": _ticks(plot.getAxis("bottom")),
           "yTicks": _ticks(plot.getAxis("left")), "xLabel": plot.getAxis("bottom").labelText}
    for k, item in (("fast", chart._fast), ("slow", chart._slow)):
        x, y = item.getData()
        out[k] = None if x is None or len(x) == 0 else {"edges": _f(x), "seconds": _f(y)}
    return out


def bands_of(v):
    if v._bands_section.isHidden():
        return None
    return {"heading": v._bands_section.text(), "speed": band_of(v.speed_bands),
            "lat": band_of(v.lat_bands), "note": v.bands_note.text()}


def gg_of(v):
    if v.gg.isHidden():
        return None
    lat, lon = (np.asarray(a, float) for a in v._gg_dots.getData())
    n = len(lat)
    idx = sorted({int(k) for k in np.linspace(0, n - 1, 41)})
    rings, env = [], None
    for it in v._gg_rings:
        if not hasattr(it, "xData"):
            continue   # the two hairline axes (InfiniteLines)
        r = float(np.max(it.xData))
        if it.opts["pen"].style() == Qt.DashLine:
            env = r
        else:
            rings.append(r)
    plot = v.gg.getPlotItem()
    return {"n": n, "sum": [float(np.sum(lat)), float(np.sum(lon))],
            "points": [[k, float(lat[k]), float(lon[k])] for k in idx],
            "rings": rings, "env": env, "ticks": _ticks(plot.getAxis("bottom")),
            "yTicks": _ticks(plot.getAxis("left")), "range": _range(plot), "key": v.gg_key.text()}


def charts_of(v):
    return {"spark": spark_of(v), "bands": bands_of(v), "gg": gg_of(v)}


def view_of(session):
    from studio.stats_panel import StatsView
    v = StatsView(session)
    v.refresh()
    out = charts_of(v)
    v.deleteLater()
    return out


def real_of(s):
    """For `dump_oracle.py --real` only: the three charts on the recording you name, on its loaded
    meter, as the web's own. Needs a QApplication (the view is a widget)."""
    return {"sessions": {"real": view_of(s)}, "seeded": []}


def seeded_view(base, prim):
    """The three charts for one seeded case: a real SessionStats over `prim`'s primitives."""
    from studio.stats_panel import StatsView
    by = {lap["id"]: lap for lap in prim["laps"]}
    g = prim["g"]
    gm = (SimpleNamespace(has_data=True, times=np.asarray(g["t"], float), lat_g=np.asarray(g["lat"], float),
                          long_g=np.asarray(g["long"], float), long_g_gps=None)
          if g else SimpleNamespace(has_data=False))
    st = stats.SessionStats(
        gmeter=lambda: gm, trace_times=lambda: np.zeros(0), trace_speed_kmh=lambda: np.zeros(0),
        trace_xy=lambda: (np.zeros(0), np.zeros(0)), wall_clock_ms=lambda: (0, 0),
        valid_lap_ids=lambda: prim["valid"], consistency_lap_ids=lambda: prim["clean"],
        lap_time=lambda i: by[i]["time"],
        lap_arrays=lambda i: (np.zeros(len(by[i]["v"])), np.asarray(by[i]["v"], float),
                              np.asarray(by[i]["elapsed"], float)),
        lap_window=lambda i: tuple(by[i]["window"]),
        brake_events=lambda i: [], brake_time=lambda i: 0.0, coast_spans=lambda i: [])
    refusal = (g or {}).get("refusal")
    axis = SimpleNamespace(refusal=lambda: refusal)
    sess = dt._Proxy(base, stats=st, valid_lap_ids=lambda: list(prim["valid"]),
                     lap_time_trend=lambda: [(i, by[i]["time"]) for i in prim["clean"]],
                     has_gmeter=bool(g), gmeter_source=lambda: (g or {}).get("source", "accl"),
                     gmeter_axis=lambda: axis, gmeter_coverage=lambda: None)
    v = StatsView(sess, render=False)
    v._refresh_spark(sess)
    v._refresh_bands(st, "km/h", "km/h")
    v._refresh_gg(st)
    out = charts_of(v)
    v.deleteLater()
    return out


def _lap(i, time, start, vs, gap_at=None):
    n = len(vs)
    el = np.linspace(0, time, n)
    if gap_at is not None:   # a 2 s hole inside the lap: that step weighs neither end
        el[gap_at:] = np.minimum(el[gap_at:] + 2.0, time)
    return {"id": i, "time": time, "window": [start, start + time], "v": [round(float(a), 4) for a in vs],
            "elapsed": [round(float(a), 4) for a in el]}


def _speeds(n, seed, lo=30.0, hi=95.0):
    rng = np.random.default_rng(seed)
    return lo + (hi - lo) * (0.5 + 0.5 * np.sin(np.linspace(0, 6 * np.pi, n) + rng.normal(0, 0.3, n)))


def _g(windows, scale=0.6, step=0.25, seed=1, source="accl", refusal=None):
    rng = np.random.default_rng(seed)
    t = np.concatenate([np.arange(a, b, step) for a, b in windows]) if windows else np.zeros(0)
    out = {k: [round(float(a), 4) for a in arr] for k, arr in
           (("t", t), ("lat", rng.normal(0, scale, len(t))), ("long", rng.normal(-0.1, scale * 0.7, len(t))))}
    out["source"] = source
    if refusal:
        out["refusal"] = refusal
    return out


def seeded_cases():
    cases = []

    def add(name, laps, valid, clean, g):
        cases.append({"name": name, "input": {"laps": laps, "valid": valid, "clean": clean, "g": g}})

    def run(times, n=60, gap=None):
        laps, start = [], 0.0
        for i, t in enumerate(times):
            laps.append(_lap(i, t, start, _speeds(n, i), gap if i == 0 else None))
            start += t
        return laps

    # Ten laps, one 30 s slow: the fence leaves it out of the frame (a triangle at the top); a
    # quartile split (10 ≥ 8 laps: three a side); an accelerometer meter (the plain lateral note).
    times = [60.4, 60.1, 59.8, 60.6, 59.9, 60.2, 59.7, 60.3, 90.0, 60.0]
    laps = run(times)
    ids = list(range(len(laps)))
    add("fenced slow lap, split, accelerometer", laps, ids, ids, _g([lap["window"] for lap in laps]))
    # Seven equal laps: a degenerate IQR (no fence), one PB; no split (7 < 8); a refused
    # accelerometer on a GPS meter (the refusal clause), and a dropout gap in lap 1.
    laps = run([61.0] * 7, gap=20)
    ids = list(range(7))
    add("degenerate IQR, refused accelerometer, a gap", laps, ids, ids,
        _g([lap["window"] for lap in laps], source="gps", refusal="its gravity vector disagrees with its own acceleration"))
    # Five laps, one far slower: under SPARK_MIN_FOR_FENCE nothing is fenced; no g (the lateral
    # chart and the circle hidden); speeds landing ON band edges.
    laps = run([58.0, 57.5, 70.0, 57.9, 58.2])
    laps[1]["v"] = [50.0, 55.0, 60.0, 55.0, 50.0, 45.0] * 10
    add("five laps, no g, values on edges", laps, list(range(5)), list(range(5)), None)
    # One clean lap of two valid: the sparkline hides; "Only 1 clean lap"; the envelope over the
    # clean lap only while the cloud draws both; a GPS meter with no refusal.
    laps = run([62.0, 63.0])
    add("one clean lap", laps, [0, 1], [0], _g([lap["window"] for lap in laps], seed=3, source="gps"))
    # Valid laps, none clean: no sparkline, no bands; the circle draws with the ring-only key and,
    # its cloud under 0.25 g, the 0.5 g ring floor.
    laps = run([64.0, 65.0])
    add("no clean lap, small g", laps, [0, 1], [], _g([lap["window"] for lap in laps], scale=0.05, seed=4))
    # No valid lap: everything hidden.
    add("no valid lap", run([66.0]), [], [], _g([(0.0, 66.0)]))
    return cases


def main(out_path):
    from studio.dev._jail import divert_app_support
    divert_app_support("pacer-web-charts-")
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
        sessions = dt.load_sessions(tmp, one)
        seeded = seeded_cases()
        for c in seeded:
            c["want"] = seeded_view(bases["known"], c["input"])
    with open(out_path, "w") as f:
        json.dump({"generator": "web/src/analysis/dump_charts.py", "sessions": sessions, "seeded": seeded}, f,
                  separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): {len(sessions)} sessions, {len(seeded)} seeded")
    for k, v in [*sessions.items(), *((c["name"], c["want"]) for c in seeded)]:
        print(k, {c: (None if v[c] is None else "shown") for c in v},
              (v["bands"] or {}).get("note", "")[:160], (v["gg"] or {}).get("key", ""))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "charts.json"))
