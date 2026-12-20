"""WEB-59: the map line oracle — fixtures/mapline.json, read by check.mjs.

The desktop colours the current lap's line by a channel (map_view._RAINBOW_ORDER; "speed" by
default) through `map_render.rainbow_channel`, fed by `map_view._build_rainbow`'s fetches. Per
synthetic session (dump_oracle.CASES and its cut case, loaded with dump_sectors' readers) and per
valid lap, for the four channels the browser paints — speed, delta, delta_rate, brake_throttle —
this dumps what `rainbow_channel` itself returns (the status, every segment's bucket, the two
legend texts or the hint) and, from the same fetched arrays, the per-segment VALUES it bucketed and
the [lo, hi] limits `bucketize` used (the lap's own range, or the channel's fixed one). The values
are dumped for three laps a session (the best, the slowest valid, the first other) to keep the
fixture small; the buckets, limits and texts for every valid lap. Also `theme.rainbow_colors(n)`
for a few n: the ramp the buckets are painted in.

Run from the repo root, jailed:
  QT_QPA_PLATFORM=offscreen PACER_APP_SUPPORT_JAIL=1 .pixi/envs/default/bin/python \
      web/src/analysis/dump_mapline.py [out.json]
"""

import json
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_oracle as do  # noqa: E402  (puts the repo root on sys.path, asserts the jail)
import numpy as np  # noqa: E402

from studio import ingest, load, map_render, theme  # noqa: E402
from studio.dev import synth_gopro as sg  # noqa: E402
from studio.session import Session  # noqa: E402

MODES = ("speed", "delta", "delta_rate", "brake_throttle")


def fetch(s, lap_id, mode):
    """map_view._build_rainbow's fetches, verbatim (km/h display unit)."""
    ch = s.lap_channels(lap_id)
    pedal = s.driving.lap_brake_throttle(lap_id)[2] if mode == "brake_throttle" else None
    delta_grid = delta_frac = None
    if mode in ("delta", "delta_rate"):
        got = s.delta([lap_id])
        if got is not None and lap_id in got[2]:
            delta_grid = got[2][lap_id][1]
            on_base = s.lap_distance_on_baseline(lap_id, ch["dist_m"])
            total = s.active_baseline_total_distance() if on_base is not None else None
            if total:
                delta_frac = np.asarray(on_base, float) / float(total)
    return ch, pedal, delta_grid, delta_frac


def values(mode, ch, pedal, delta_grid, delta_frac):
    """The per-point values and fixed limits rainbow_channel buckets for `mode` (None, None where
    it paints nothing): the same expressions as map_render's branches."""
    if mode == "speed":
        return np.asarray(ch["speed_kmh"], float), None, None
    if mode == "brake_throttle":
        return np.asarray(pedal[:len(ch["x_m"])], float), map_render.PEDAL_LO, map_render.PEDAL_HI
    d = map_render.resample_grid_to_points(ch["dist_m"], delta_grid, delta_frac)
    if mode == "delta":
        return -d, None, None
    rate = map_render.delta_rate(ch["t_telemetry_s"], d)
    scale = max(float(np.percentile(np.abs(rate), map_render.RATE_SCALE_PCTL)), map_render.RATE_FLAT_EPS_SS)
    return -rate, -scale, scale


def lap_case(s, lap_id, with_values):
    out = {}
    for mode in MODES:
        ch, pedal, grid, frac = fetch(s, lap_id, mode)
        t = ch["t_telemetry_s"]
        got = map_render.rainbow_channel(mode, t, ch["x_m"], ch["y_m"], ch["speed_kmh"], ch["dist_m"],
                                         None, grid, None, pedal=pedal, delta_frac=frac)
        if got is None:
            out[mode] = {"status": "none"}
            continue
        seg_buckets, lo_txt, hi_txt = got
        if seg_buckets is None:
            out[mode] = {"status": "hint", "text": lo_txt}
            continue
        vals, lo, hi = values(mode, ch, pedal, grid, frac)
        seg = 0.5 * (vals[:-1] + vals[1:])
        seg = np.where(np.diff(t) > map_render.GAP_TIME_S, np.nan, seg)
        finite = seg[np.isfinite(seg)]
        lo = float(finite.min()) if lo is None else float(lo)
        hi = float(finite.max()) if hi is None else float(hi)
        again = map_render.bucketize(seg, theme.MAP_RAINBOW_N, lo=lo, hi=hi)
        assert np.array_equal(again, seg_buckets), (mode, lap_id)   # the values ARE what it bucketed
        row = {"status": "painted", "lo": lo, "hi": hi, "loText": lo_txt, "hiText": hi_txt,
               "buckets": "".join("-" if b < 0 else format(int(b), "x") for b in seg_buckets)}
        if with_values:
            row["seg"] = [None if not np.isfinite(v) else float(v) for v in seg]
        out[mode] = row
    return out


def case_of(s):
    valid = s.valid_lap_ids()
    best = s.best_lap_id()
    keep = {best, max(valid, key=s.lap_time)} | {next((i for i in valid if i != best), best)}
    return {str(i + 1): lap_case(s, i, i in keep) for i in valid}


def main(out_path):
    from studio.dev._jail import divert_app_support
    divert_app_support("pacer-web-mapline-")
    cases = {}
    with tempfile.TemporaryDirectory() as tmp:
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
            cases[name] = case_of(Session.load(paths))
        ingest.read_recording = load.read_recording = do.READ
    colors = {str(n): theme.rainbow_colors(n) for n in (2, 3, 5, 7, 16)}
    with open(out_path, "w") as f:
        json.dump({"generator": "web/src/analysis/dump_mapline.py", "n": theme.MAP_RAINBOW_N,
                   "colors": colors, "cases": cases}, f, separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): "
          + ", ".join(f"{k} {len(v)} laps" for k, v in cases.items()))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "mapline.json"))
