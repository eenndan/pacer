"""WEB-59/60: the map line oracle — fixtures/mapline.json, read by check.mjs.

The desktop colours the current lap's line by a channel (map_view._RAINBOW_ORDER; "speed" by
default) through `map_render.rainbow_channel`, fed by `map_view._build_rainbow`'s fetches. Per
synthetic session (dump_oracle.CASES and its cut case, loaded with dump_sectors' readers) and per
valid lap, for the six channels the browser paints — speed, delta, delta_rate, grip,
brake_throttle, elevation (WEB-60 added grip and elevation) — this dumps what `rainbow_channel` itself returns (the status, every segment's bucket, the two
legend texts or the hint) and, from the same fetched arrays, the per-segment VALUES it bucketed and
the [lo, hi] limits `bucketize` used (the lap's own range, or the channel's fixed one). The values
are dumped for three laps a session (the best, the slowest valid, the first other) to keep the
fixture small; the buckets, limits and texts for every valid lap. Also `theme.rainbow_colors(n)`
for a few n: the ramp the buckets are painted in.

WEB-60: Elevation's legend is dumped as map_view._build_rainbow shows it ("GPS altitude: lowest" …
"+N m · noise not measured", its short pair and its tooltip), and per session the grip envelope
(DrivingChannels._grip_envelope). `seeded` holds the branches the synthetic sessions cannot reach,
each the real desktop function on patched inputs, the same patch the browser's side applies
(check.mjs): on "known", the altitude squeezed toward 31 m ×0.05 (the "+0 m" flat hint), the
altitude all NaN (no channel), a NaN hole in each lap's [1/3, 1/2] of its time (gap segments, the
nan-min/max legend), the g-meter's lateral and longitudinal ×0.1 (the envelope's 0.3 g floor), and
no g signal at all (no grip channel).

WEB-105: Speed's legend in mph too, and units.format_speed over a range of speeds.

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

from studio import driving_channels, ingest, load, map_render, map_view, theme, units  # noqa: E402
from studio.dev import synth_gopro as sg  # noqa: E402
from studio.session import Session  # noqa: E402

MODES = ("speed", "delta", "delta_rate", "grip", "brake_throttle", "elevation")
ALT_C, ALT_K = 31.0, 0.05      # the flat seed: alt' = ALT_C + ALT_K * (alt - ALT_C)
G_K = 0.1                      # the floor seed: lateral and longitudinal g × G_K


def fetch(s, lap_id, mode):
    """map_view._build_rainbow's fetches, verbatim (km/h display unit)."""
    ch = s.lap_channels(lap_id)
    grip = s.driving.lap_grip_utilization(lap_id) if mode == "grip" else None
    elevation = s.lap_elevation_channel(lap_id) if mode == "elevation" else None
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
    return ch, grip, elevation, pedal, delta_grid, delta_frac


def values(mode, ch, grip, elevation, pedal, delta_grid, delta_frac):
    """The per-point values and fixed limits rainbow_channel buckets for `mode` (None, None where
    it paints nothing): the same expressions as map_render's branches."""
    if mode == "speed":
        return np.asarray(ch["speed_kmh"], float), None, None
    if mode == "brake_throttle":
        return np.asarray(pedal[:len(ch["x_m"])], float), map_render.PEDAL_LO, map_render.PEDAL_HI
    if mode == "grip":
        return -np.asarray(grip[:len(ch["x_m"])], float), -map_render.GRIP_UTIL_DISPLAY_MAX, 0.0
    if mode == "elevation":
        return np.asarray(elevation[:len(ch["x_m"])], float), None, None
    d = map_render.resample_grid_to_points(ch["dist_m"], delta_grid, delta_frac)
    if mode == "delta":
        return -d, None, None
    rate = map_render.delta_rate(ch["t_telemetry_s"], d)
    scale = max(float(np.percentile(np.abs(rate), map_render.RATE_SCALE_PCTL)), map_render.RATE_FLAT_EPS_SS)
    return -rate, -scale, scale


def lap_case(s, lap_id, with_values, modes=MODES, patch=None):
    """`patch(mode, ch, grip, elevation)` -> (grip, elevation): the seeded cases' inputs."""
    out = {}
    for mode in modes:
        ch, grip, elev, pedal, grid, frac = fetch(s, lap_id, mode)
        if patch is not None:
            grip, elev = patch(mode, ch, grip, elev)
        t = ch["t_telemetry_s"]
        got = map_render.rainbow_channel(mode, t, ch["x_m"], ch["y_m"], ch["speed_kmh"], ch["dist_m"],
                                         grip, grid, None, elevation=elev, pedal=pedal,
                                         delta_frac=frac)
        if got is None:
            out[mode] = {"status": "none"}
            continue
        seg_buckets, lo_txt, hi_txt = got
        # WEB-105: the same legend in the desktop's other unit
        mph = map_render.rainbow_channel(mode, t, ch["x_m"], ch["y_m"], ch["speed_kmh"], ch["dist_m"], None, None,
                                         speed_unit=units.MPH)[1:] if mode == "speed" else None
        if seg_buckets is None:
            out[mode] = {"status": "hint", "text": lo_txt, **({"mph": mph} if mph else {})}
            continue
        vals, lo, hi = values(mode, ch, grip, elev, pedal, grid, frac)
        seg = 0.5 * (vals[:-1] + vals[1:])
        seg = np.where(np.diff(t) > map_render.GAP_TIME_S, np.nan, seg)
        finite = seg[np.isfinite(seg)]
        lo = float(finite.min()) if lo is None else float(lo)
        hi = float(finite.max()) if hi is None else float(hi)
        again = map_render.bucketize(seg, theme.MAP_RAINBOW_N, lo=lo, hi=hi)
        assert np.array_equal(again, seg_buckets), (mode, lap_id)   # the values ARE what it bucketed
        row = {"status": "painted", "lo": lo, "hi": hi, "loText": lo_txt, "hiText": hi_txt,
               "buckets": "".join("-" if b < 0 else format(int(b), "x") for b in seg_buckets)}
        if mph:
            row["mph"] = mph
        if mode == "elevation":
            # map_view._build_rainbow's wording around map_render's "lowest" / "+N m"
            row["short"] = [f"{map_view.ELEVATION_SOURCE_SHORT}: {lo_txt}",
                            f"{hi_txt} {map_view.ELEVATION_NOISE_SHORT}"]
            row["loText"] = f"{map_view.ELEVATION_SOURCE}: {lo_txt}"
            row["hiText"] = f"{hi_txt} · {map_view.ELEVATION_NOISE}"
            row["tip"] = map_view.ELEVATION_LEGEND_TIP
        if with_values:
            row["seg"] = [None if not np.isfinite(v) else float(v) for v in seg]
        out[mode] = row
    return out


def case_of(s, modes=MODES):
    valid = s.valid_lap_ids()
    best = s.best_lap_id()
    keep = {best, max(valid, key=s.lap_time)} | {next((i for i in valid if i != best), best)}
    return {str(i + 1): lap_case(s, i, i in keep, modes) for i in valid}


def drop_grip_caches(s):
    s.driving.invalidate()
    s.driving._grip_env_cache = driving_channels._UNSET
    s.driving._grip_util_cache.clear()


def gps_meter(s):
    """The g-meter rebuilt without the IMU, as dump_gmeter.per_lap_cells(gps_only=True) does: the
    gate's web sessions are built from fixes alone (dump_oracle.raw_of), so their g is the
    GPS-derived meter, and grip is compared on its desktop twin."""
    s._build_gmeter(None, None, None)
    s.stats.invalidate()
    drop_grip_caches(s)


def seeded_of(s):
    """The branches the synthetic sessions cannot reach (module doc), on the "known" session."""
    valid, best = s.valid_lap_ids(), s.best_lap_id()

    def run(modes, patch):
        return {str(i + 1): lap_case(s, i, i == best, modes, patch) for i in valid}

    def hole(ch, elev):
        t = np.asarray(ch["t_telemetry_s"], float)
        a, b = t[0] + (t[-1] - t[0]) / 3.0, t[0] + (t[-1] - t[0]) / 2.0
        return np.where((t >= a) & (t <= b), np.nan, elev)

    out = {
        "elev_flat": run(("elevation",), lambda m, ch, g, e: (g, ALT_C + ALT_K * (e - ALT_C))),
        "elev_nan": run(("elevation",), lambda m, ch, g, e: (g, np.full_like(e, np.nan))),
        "elev_hole": run(("elevation",), lambda m, ch, g, e: (g, hole(ch, e))),
        "grip_none": run(("grip",), lambda m, ch, g, e: (None, e)),
    }
    # The envelope's floor, and the ACCL meter's branch (its long_g_gps is the envelope's and the
    # numerator's longitudinal): the GPS meter's own arrays ×G_K, its longitudinal set as
    # long_g_gps, the caches dropped, the real accessors. The browser's side: source 'accl'.
    gm = s.driving._gmeter()
    assert gm.long_g_gps is None, "the floor seed starts from the GPS meter"
    gm.lat_g = gm.lat_g * G_K
    gm.long_g_gps = gm.long_g * G_K
    drop_grip_caches(s)
    out["grip_floor"] = run(("grip",), None)
    out["grip_floor_env"] = s.driving._grip_envelope()
    return out


def real_of(s):
    """WEB-63, for `dump_oracle.py --real` only: the recording you name, all six channels on every
    valid lap through the same fetches, on the meter Session.load built (the ACCL meter on a GoPro
    with IMU, which no synthetic session reaches) and on the recording's own altitude, plus its grip
    envelope — the shape main() writes, keyed "real"."""
    return {"n": theme.MAP_RAINBOW_N, "colors": {str(n): theme.rainbow_colors(n) for n in (2, 3, 5, 7, 16)},
            "cases": {"real": case_of(s)}, "env": {"real": s.driving._grip_envelope()},
            "meter": "accl" if s.driving._gmeter().long_g_gps is not None else "gps"}


def main(out_path):
    from studio.dev._jail import divert_app_support
    divert_app_support("pacer-web-mapline-")
    cases, envs, seeded = {}, {}, None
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
            s = Session.load(paths)
            cases[name] = case_of(s, tuple(m for m in MODES if m != "grip"))
            gps_meter(s)
            for lap, row in case_of(s, ("grip",)).items():
                cases[name][lap].update(row)
            envs[name] = s.driving._grip_envelope()
            if name == "known":
                seeded = seeded_of(s)
        ingest.read_recording = load.read_recording = do.READ
    colors = {str(n): theme.rainbow_colors(n) for n in (2, 3, 5, 7, 16)}
    with open(out_path, "w") as f:
        json.dump({"generator": "web/src/analysis/dump_mapline.py", "n": theme.MAP_RAINBOW_N,
                   "colors": colors, "cases": cases,
                   "env": envs, "seeded": seeded,
                   # WEB-105: units.format_speed over km/h values, as its readouts print them
                   "units": [[v, units.format_speed(v, units.KMH), units.format_speed(v, units.MPH), units.format_speed(v, units.MPH, decimals=1)]
                             for v in (round(k * 0.773, 3) for k in range(261))]}, f, separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): "
          + ", ".join(f"{k} {len(v)} laps" for k, v in cases.items()))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "mapline.json"))
