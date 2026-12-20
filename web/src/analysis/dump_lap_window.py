"""WEB-66: the fixture that pins which clock PER LAP cuts a lap's g by — fixtures/lapwindow.json.

`stats.SessionStats.lap_stats` (the Stats ▸ PER LAP grid's peak lateral / braking g) masks
`gm.times` by `Session.lap_window(i)` = (start_timestamp, start + lap_time), t0 inclusive, t1
exclusive: the TELEMETRY window, with no clock conversion on either meter. The web once cut by the
lap's MEDIA window (rate·t + offset − GPS lag), which no synthetic session could tell apart (their
peaks sit far from the line). Here a seeded meter puts a lateral and a braking spike just BEFORE
each lap boundary — inside the media window of the lap that starts there (the GPS lag below is the
owner's recording's 0.43 s), inside the telemetry window of the lap that ends there — and one
sample exactly on the first start and the last end. The REAL `lap_stats` and the REAL
`Session.lap_window` (on a stand-in laps object) produce the cells; check.mjs reads them.

    python web/src/analysis/dump_lap_window.py web/src/analysis/fixtures/lapwindow.json
"""

import json
import os
import sys
from types import SimpleNamespace

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.abspath(os.path.join(HERE, "..", "..", "..")))

from studio import stats  # noqa: E402
from studio._signal import DASH, fmt_time  # noqa: E402
from studio.session import Session  # noqa: E402

LAP_TIMES = [30.123, 29.871, 31.402, 30.05, 29.9]
START = 7.37
CLOCK = {"rate": 1.0000123, "offset": 0.0371, "gpsLag": 0.43}   # media = rate·t + offset − lag
HZ = 25.0


def main(out: str) -> None:
    rnd = np.random.default_rng(66)
    starts = list(START + np.concatenate([[0.0], np.cumsum(LAP_TIMES)[:-1]]))
    end = starts[-1] + LAP_TIMES[-1]
    t = np.round(np.arange(0.0, end + 2.0, 1.0 / HZ), 6)
    lat = np.round(rnd.uniform(-0.8, 0.8, len(t)), 4)
    lon = np.round(rnd.uniform(-0.6, 0.35, len(t)), 4)
    extra = [(starts[0], 1.95, -0.2), (end, 2.1, -1.9)]           # the inclusive / exclusive edges
    for k, b in enumerate(starts[1:], 1):
        extra += [(b - 0.2, 1.6 + 0.07 * k, 0.0), (b - 0.3, 0.1, -(1.1 + 0.05 * k))]
    t = np.concatenate([t, [e[0] for e in extra]])
    lat = np.concatenate([lat, [e[1] for e in extra]])
    lon = np.concatenate([lon, [e[2] for e in extra]])
    order = np.argsort(t, kind="stable")
    t, lat, lon = t[order], lat[order], lon[order]

    laps = SimpleNamespace(laps_count=lambda: len(LAP_TIMES), start_timestamp=lambda i: starts[i],
                           lap_time=lambda i: LAP_TIMES[i])
    stand_in = SimpleNamespace(laps=laps)
    gm = SimpleNamespace(has_data=True, times=t, lat_g=lat, long_g=lon, long_g_gps=None)
    ids = list(range(len(LAP_TIMES)))
    arrays = {i: (np.array([0.0, 400.0 + 3 * i]), np.array([41.0 + i, 87.5 - i, 63.25]),
                  np.array([0.0, LAP_TIMES[i]])) for i in ids}
    st = stats.SessionStats(
        gmeter=lambda: gm, trace_times=lambda: t, trace_speed_kmh=lambda: np.zeros(len(t)),
        trace_xy=lambda: (np.zeros(len(t)), np.zeros(len(t))), wall_clock_ms=lambda: (0, 0),
        valid_lap_ids=lambda: ids, consistency_lap_ids=lambda: ids, lap_time=lambda i: LAP_TIMES[i],
        lap_arrays=lambda i: arrays[i], lap_window=lambda i: Session.lap_window(stand_in, i),
        brake_events=lambda i: [], brake_time=lambda i: 0.0, coast_spans=lambda i: [])

    def num(v, f):
        return f.format(v) if v is not None else DASH
    rows = [{"n": r.idx + 1, "cells": [
        f"{r.idx + 1}", fmt_time(r.time), num(r.vmax_kmh, "{:.1f}"), num(r.avg_kmh, "{:.1f}"),
        num(r.vmin_kmh, "{:.1f}"), num(r.peak_lat_g, "{:.2f}"), num(r.peak_brake_g, "{:.2f}"),
        num(r.brake_s, "{:.1f}"), num(r.coast_s, "{:.1f}")]} for r in st.lap_stats()]
    fx = {"generator": "web/src/analysis/dump_lap_window.py", "clock": CLOCK, "lapTimes": LAP_TIMES,
          "starts": starts, "arrays": {i: [a.tolist() for a in arrays[i]] for i in ids},
          "g": {"t": t.tolist(), "lat": lat.tolist(), "long": lon.tolist()}, "rows": rows}
    with open(out, "w") as f:
        json.dump(fx, f, separators=(",", ":"))
    print(f"{len(rows)} laps, {len(t)} g samples -> {out}")
    for r in rows:
        print(r["cells"])


if __name__ == "__main__":
    main(sys.argv[1])
