"""Dump the DESKTOP lap pipeline's inputs and answers, for web/src/analysis/check.mjs (WEB-13).

    PACER_APP_SUPPORT_JAIL=1 QT_QPA_PLATFORM=offscreen <main checkout env python> \
        web/src/analysis/dump_oracle.py [web/src/analysis/fixtures/oracle.json]
    ... dump_oracle.py --real OUT.json FILE.MP4 [FILE2.MP4 ...]    (WEB-40)

`--real` dumps only EXPECT for the recording you name (files only ever READ; OUT must be a new
file, never beside the footage): `check.mjs --oracle OUT.json FILE...` then feeds analyze() the
web demux's own read of the same files, so no raw columns are needed (the demux check proves
them equal), and real IMU counts are not synth_gopro's scale. WEB-43 adds, for --real only,
`desktop_only` (desktop_only_of): what the web does not port, for the report — the braking-direction
test, the g-meter's IMU verdicts — and every corner's entry on the best lap for journey.mjs.
WEB-44 adds `real_extra` (real_extra_of): the ACCL / GRAV / CORI columns, the loaded g-meter, the
Stats CORNERS and BRAKING cells and compare for five pairs, which check.mjs --oracle gates.
WEB-63 adds the map line's six channels on every valid lap (dump_mapline.real_of) and Quickest
passes with the CORNERS BY LAP note, with no line and over seven line sets (dump_quickest.real_of).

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

  (c) IMU (WEB-28), for the cases listed in IMU_CASES only (fixture size): the GYRO and GRAV
      samples exactly as `ingest.read_recording` returns them, stored LOSSLESSLY and small — each
      value as its int16 count (value * SCAL, asserted to round-trip exactly) and each payload's
      chapter-local span, sample count and chapter offset, from which a sample's time is
      `fma(out - in, s / n, in) + offset` (the native reader's fused expression; asserted
      bit-exact here with math.fma). EXPECT then carries the desktop's measured `gps_lag_s` and
      every lap's start/end on the lag-corrected media clock.

  (d) DELTA (WEB-31), for DELTA_CASES only: the desktop's Δ-to-best trace on its 400-point grid
      for a few laps (`delta_of`).
  (f) COMPARE (WEB-35), into fixtures/compare.json: for the known, cut and habit cases, three
      pairs of laps against each other (`compare_of`): Session.delta_between, the map ghost, and
      the refusals.
  (e) CORNERS (WEB-30), into fixtures/corners.json beside it: for every case the desktop's corner
      list (CornerModel.basis: C1… on the best lap's odometer, with its apex on the map), every
      closed lap's dropout / gap-inside / off-the-line verdicts (Session.lap_has_dropout,
      lap_has_gap_inside, off_line_metres) and, for a valid lap, its corner stats
      (CornerModel.lap_corner_stats), and the consistency figures over the desktop's own clean
      set. One more case lives only there, raw and expect in full: "cut", the demo circuit with
      its quickest lap's fixes moved onto a chord across the infield (`cut`, as
      tests/test_synth_gopro.py plants one), so the corridor test fires.

Float arrays are base64 of little-endian float64 (exact bits); counts are little-endian int16 /
uint16.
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


def b64(a, dtype="<f8"):
    return base64.b64encode(np.ascontiguousarray(a, dtype=dtype).tobytes()).decode()


IMU_CASES = {"known"}
IMU_SCAL = {"gyro": 939.0, "grav": 32767.0}   # synth_gopro.GYRO_SCAL / UNIT_SCAL


def payload_spans(paths, durations):
    """Every chapter's payload spans on its OWN clock, with the chapter's offset on the chain."""
    import math
    spans, offs = [], []
    off = 0.0
    for k, p in enumerate(paths):
        src = ingest._open_source(p)
        src.seek(0)
        while not src.is_end():
            spans.append(src.current_time_span())
            offs.append(off)
            src.next()
        off = off + durations[k]
    return spans, offs, math.fma


def imu_of(paths, durations, arrays):
    """GYRO/GRAV (N,4) arrays -> the lossless compact form described in the module doc."""
    spans, offs, fma = payload_spans(paths, durations)
    out = {"spanIn": b64([a for a, _ in spans]), "spanOut": b64([b for _, b in spans]),
           "offset": b64(offs)}
    for key, arr in arrays.items():
        t = arr[:, 0]
        # A payload's samples run from its first stamp up to the next payload's opening time;
        # the rebuild below proves the split.
        starts = [a + o for (a, _), o in zip(spans, offs, strict=True)] + [np.inf]
        counts, i = [], 0
        for k in range(len(spans)):
            j = int(np.searchsorted(t, starts[k + 1], "left"))
            counts.append(j - i)
            i = j
        assert i == len(t), (key, i, len(t))
        rebuilt, i = [], 0
        for (a, b), o, n in zip(spans, offs, counts, strict=True):
            rebuilt += [fma(b - a, s / n, a) + o for s in range(n)]
        assert np.array_equal(np.asarray(rebuilt), t), f"{key}: times do not rebuild bit-exactly"
        sc = IMU_SCAL[key]
        q = np.rint(arr[:, 1:] * sc)
        assert np.array_equal(q / sc, arr[:, 1:]), f"{key}: values are not count / {sc}"
        out[key] = {"scal": sc, "counts": b64(counts, "<u2"), "xyz": b64(q.ravel(), "<i2")}
    return out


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


def cut(chord):
    """A reader whose fixes between the media times `chord` lie on the straight line between the
    two fixes there: a lap that cut across the infield."""
    import pacer

    def read(paths):
        out = READ(paths)
        t = np.asarray(out[2], float)
        a, b = (int(v) for v in np.searchsorted(t, chord))
        samples = list(out[0])
        for i in range(a + 1, b):
            f = (i - a) / (b - a)
            s = samples[i]
            samples[i] = pacer.GPSSample(
                lat=out[0][a].lat + f * (out[0][b].lat - out[0][a].lat),
                lon=out[0][a].lon + f * (out[0][b].lon - out[0][a].lon),
                altitude=s.altitude, full_speed=s.full_speed, ground_speed=s.ground_speed,
                timestamp_ms=s.timestamp_ms, dop=s.dop, fix=s.fix)
        return (samples, *out[1:])
    return read


def corners_of(s):
    """The desktop's corners and clean-lap verdicts (module doc, (e))."""
    laps = s.laps
    valid = s.valid_lap_ids()
    off = s.off_line_metres()
    best = s.best_lap_id()
    basis = s.corners.basis()
    cl = s.corners.corner_list()
    marks = s.corners.corner_map_markers()
    out_laps = []
    for i in _signal.closed_lap_ids(laps.laps_count()):
        v = i in valid
        row = {"n": i + 1, "valid": v, "dropout": v and s.lap_has_dropout(i),
               "gap_inside": v and s.lap_has_gap_inside(i),
               "off_line_m": off.get(i), "clean": v and not s.lap_out_of_bests(i)}
        if v:
            row["stats"] = [[c.time, c.apex_speed / 3.6, c.apex_dist, c.entry_speed / 3.6,
                             c.exit_speed / 3.6] for c in s.corners.lap_corner_stats(i)]
        out_laps.append(row)
    clean_times = [laps.lap_time(i) for i in s.consistency_lap_ids()]
    pace = stats.pace_stats(clean_times)
    return {
        "best_n": None if best is None else best + 1,
        "ref_dist_m": None if basis is None else basis[1],
        "corners": [{"n": c.cid, "enter": c.enter, "exit": c.exit, "apex": c.apex,
                     "direction": c.direction, "turn_deg": c.turn_deg,
                     "x": marks[k][1], "y": marks[k][2]} for k, c in enumerate(cl)],
        "laps": out_laps, "clean_count": len(clean_times),
        "spread_s": None if pace is None else pace.spread,
        "sigma_s": None if pace is None else pace.sigma,
        **coaching_of(s),
        "channels": channels_of(s),
    }


CHANNEL_LAPS = 2   # laps whose brake_on indicator is stored in full; the rest by sha256 (size)


def channels_of(s):
    """WEB-33: the brake threshold and every valid lap's brake events, coasting spans and
    on-the-brakes indicator (DrivingChannels), the per-sample indicator in full for the first
    CHANNEL_LAPS valid laps and as the sha256 of its float64 bytes for the rest."""
    import hashlib
    th = s.driving.thresholds()
    laps = {}
    for k, i in enumerate(s.valid_lap_ids()):
        on = s.driving.lap_brake_on(i)
        a = np.asarray(on if on is not None else [], dtype="<f8")
        laps[i + 1] = {
            "events": [[e.onset_dist, e.onset_time, e.peak_decel, e.duration]
                       for e in s.driving.lap_brake_events(i)],
            "coasts": [[c.start_dist, c.end_dist, c.duration] for c in s.driving.lap_coasting_spans(i)],
            "on": ("".join("1" if v else "0" for v in a) if k < CHANNEL_LAPS
                   else hashlib.sha256(a.tobytes()).hexdigest())}
    return {"theta_b": None if th is None else th.theta_b, "laps": laps}


def coaching_of(s):
    """WEB-32: the desktop's ideal lap as the Stats page shows it (stats_ideal.IdealSection: hidden
    with no composite or one donor), every closed lap's printed gap to it (Session.ideal_gap), and
    the coaching page's text (coaching.page_text's headline, theme sentence, its "Start with" line
    — theme_actions' line naming the lead corner — the shortlist, and the empty state) over the
    whole ranking (Session.coaching_opportunities)."""
    from studio import coaching
    sb = s.ideal_segment_bests()
    best = s.best_lap_id()
    ideal = None
    if sb is not None and best is not None and s.ideal_donor_lap_id() is None:
        ideal = {"total_s": sb.total, "gap_ms": s.ideal_gap(best).ms, "laps": len(sb.lap_ids),
                 "donors": len(sb.donor_ids()), "corners": len(sb.cids),
                 # WEB-43: every segment's donor (1-based lap n, None for a point segment) and best.
                 "seg_donors": [None if d is None else int(d) + 1 for d in sb.donors],
                 "seg_bests": [float(v) for v in sb.bests],
                 "lap_gaps_ms": {i + 1: s.ideal_gap(i).ms for i in s.valid_lap_ids()}}
    opps = s.coaching_opportunities()
    dirs = s.coaching_brake_direction()
    theme, actions = coaching.theme_lines(opps)
    shown = coaching.shown_rows(opps) if opps.enough else []
    top = coaching.shortlist(opps) if shown else []
    return {"ideal": ideal, "coaching": {
        "enough": opps.enough, "n_laps": opps.n_laps, "headline": coaching.headline(opps),
        "sentence": theme, "start": next((a for a in actions if a.startswith("Start with")), ""),
        "rows": [{"n": r.cid, "lost_s": r.time_lost, "abstain": r.evidence.abstain,
                  "reach": r.evidence.reach, "reason": r.reason.kind,
                  "levers": [r.reason.apex_speed_deficit, r.reason.brake_extra_s,
                             r.reason.coast_extra_s, r.reason.sigma, r.reason.apex_speed_gain,
                             r.reason.exit_speed_gain],
                  "phases": list(r.phases.as_tuple()),
                  "sentence": (coaching.reason_sentence(r, reach=False, one_off=False)
                               if r.evidence.ranked else "")} for r in opps.rows],
        # WEB-33: theme_actions' cause line (the one that is not the "Start with" line).
        "cause": next((a for a in actions if not a.startswith("Start with")), ""),
        "shortlist": [r.cid for r in top], "lost": [coaching.lost_text(r) for r in top],
        "done_it": [coaching.done_it_text(r) for r in top],
        "empty": (list(coaching.empty_state_copy(opps, s)) if not opps.enough or not shown
                  else None),
        # WEB-34: the braking-direction test (Session.coaching_brake_direction) — every tested
        # corner's figures, the line under each shortlisted row, and the onsets it ranked.
        "brake_directions": [{"n": d.cid, "laps": d.n_laps, "rho": d.rho, "p": d.p,
                              "family": d.family, "p_holm": d.p_holm, "verdict": d.verdict}
                             for d in dirs.values()],
        "brake_lines": [coaching.brake_direction_line(dirs.get(r.cid)) or "" for r in top],
        "brake_onsets": [[i + 1, {int(c): v[0] for c, v in row.items()}]
                         for i, row in s._brake_rows_by_lap()]}}


def raw_of(paths, with_imu=False):
    (samples, _spans, naive, durations, _meta, _accl, grav, _cori, gyro, device) = \
        ingest.read_recording(paths)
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
        **({"imu": imu_of(paths, durations, {"gyro": np.asarray(gyro, float),
                                               "grav": np.asarray(grav, float)})}
           if with_imu else {}),
        # WEB-33: the ACCL stamps' two ends, the g-meter grid the brake threshold is measured on.
        **({"accl_span": [float(_accl[0, 0]), float(_accl[-1, 0])]}
           if with_imu and _accl is not None and len(_accl) else {}),
    }


DELTA_CASES = {"known", "cut"}   # "cut": ten laps (the warp's anchor) and an off-line lap
DELTA_LAPS = 3   # the first non-best closed laps whose Δ trace is dumped (fixture size)


def delta_of(s, closed):
    """(d) DELTA (WEB-31): the desktop's Δ to the best lap (`Session.delta`, distance mode) for the
    best lap and the first DELTA_LAPS other closed laps, on the PLAIN distance-fraction alignment —
    `_warp_to_best` forced to None, which is the desktop's own fallback when no corner warp can be
    built. The default (corner-warped, TRUTH-10) trace is dumped beside it as `delta_warped`,
    which check.mjs gates as the web's default Δ (WEB-30). A lap off the line is added too: it
    keeps its warp, and the "cut" case's is past the first DELTA_LAPS."""
    best = s.best_lap_id()
    ids = [best] + [i for i in closed if i != best][:DELTA_LAPS]
    ids += [i for i in sorted(s.off_line_metres()) if i not in ids]
    out = []
    _b, speed_w, delta_w = s.delta(ids, "distance")
    warp = s._warp_to_best
    s._warp_to_best = lambda lap_id: None
    try:
        b, speed, delta = s.delta(ids, "distance")
    finally:
        s._warp_to_best = warp
    assert b == best
    for i in ids:
        out.append({"n": i + 1, "x": b64(delta[i][0]), "delta": b64(delta[i][1]),
                    "speed_kmh": b64(speed[i][1]), "delta_warped": b64(delta_w[i][1])})
    return out


def expect_of(paths, with_delta=False):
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
        mc_ = s.media_clock
        out_laps.append({
            "start_media_t": float(mc_.to_media(laps.start_timestamp(i))),
            "end_media_t": float(mc_.to_media(float(times[-1]))),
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
        "gps_lag_s": (None if getattr(getattr(s, "_rotation", None), "cross", None) is None
                      else s._rotation.cross.gps_lag_s),
        "media_clock": None if mc is None else {
            "rate": mc.rate, "offset": mc.offset, "gps_lag": mc.gps_lag},
        "t": b64(raw_t), "x": b64(tc.xs), "y": b64(tc.ys),
        "speed": b64(tc.full_speed),
        **({"delta": delta_of(s, _signal.closed_lap_ids(laps.laps_count()))} if with_delta else {}),
    }


CASES = [
    # The demo circuit's place: detected as the built-in "Synthetic demo circuit", its seed line.
    ("known", {"seed": 20260924, "laps": 6, "chapters": 2, "origin": (46.0, -31.0)}),
    # synth_gopro's own ORIGIN, the open Atlantic: no seed within 1.5 km -> the heuristic line.
    ("unknown", {"seed": 20260925, "laps": 7, "chapters": 2}),
    # The demo circuit again, its reader damaged (`damage`): gate, cleaner, holes, dropout laps.
    ("damaged", {"seed": 20260926, "laps": 7, "chapters": 1, "origin": (46.0, -31.0)}),
]


# Only in corners.json: the corridor's case (module doc, (e)); ten laps, so the corner warp's
# anchor (corners.ANCHOR_MIN_LAPS = 8 clean laps) is exercised too.
CUT_CASE = ("cut", {"seed": 20260927, "laps": 10, "chapters": 1, "origin": (46.0, -31.0)})


def habit_of(tmp):
    """WEB-32's planted habit: the demo's own recording (web/scripts/make_demo.py: the desktop's
    demo seed, its habit at C1), loaded by the desktop. Only its corners, coaching and lap times go
    into corners.json; check.mjs reads the raw from web/src/demo/demo.bin, and the lap times prove
    the two are one recording."""
    sys.path.insert(0, os.path.join(ROOT, "web", "scripts"))
    import make_demo as wd

    from studio.dev import make_demo as md
    rec = sg.generate(os.path.join(tmp, "habit"), md.DEMO_SEED, wd.DEMO_LAPS, chapters=1,
                      origin=md.DEMO_ORIGIN, habit=wd.HABIT)
    s = Session.load(list(rec.paths))
    out = corners_of(s)
    COMPARE["habit"] = compare_of(s)
    out["lap_times"] = [s.laps.lap_time(i) for i in _signal.closed_lap_ids(s.laps.laps_count())]
    c = out["coaching"]
    print(f"habit: {len(out['lap_times'])} laps, ideal {out['ideal'] and out['ideal']['total_s']}, "
          f"{c['headline']!r} {c['sentence']!r} {c['start']!r}")
    return out


# WEB-34's firing case: the braking-direction line on synthetic laps. A graded habit at circuit
# corner 4 — each flying lap brakes a little earlier and softer than the one before (eight stacked
# `Habit`s, lap k carrying k − 1 of them) — so later braking goes with quicker passes there; on this
# seed the line fires at two detected corners, both shortlisted, with five more tested and silent.
# Its raw ships as fixtures/brake.bin in the demo's compact format (pack_demo.mjs, ~200 KB), not as
# base64 columns (~1 MB).
BRAKE_SEED, BRAKE_LAPS = 20260924 + 7, 9
BRAKE_HABIT = tuple(sg.Habit(cid=4, grip=0.97, brake=0.9, clean_laps=tuple(range(1, k + 1)))
                    for k in range(1, BRAKE_LAPS))


def brake_of(tmp, bin_path):
    """WEB-34: the firing case, its recording packed to `bin_path` by the web's own demuxer and
    loaded by the desktop; only its corners, coaching and lap times go into corners.json."""
    import shutil
    import subprocess

    from studio.dev import make_demo as md
    ffmpeg = shutil.which("ffmpeg", path=os.path.join(sys.prefix, "bin")) or shutil.which("ffmpeg")
    rec = sg.generate(os.path.join(tmp, "brake"), BRAKE_SEED, BRAKE_LAPS, chapters=1,
                      origin=md.DEMO_ORIGIN, ffmpeg=ffmpeg, habit=BRAKE_HABIT)
    if os.path.lexists(bin_path):
        os.remove(bin_path)
    subprocess.run(["node", os.path.join(ROOT, "web", "scripts", "pack_demo.mjs"), rec.paths[0],
                    bin_path], check=True)
    s = Session.load(list(rec.paths))
    out = corners_of(s)
    out["lap_times"] = [s.laps.lap_time(i) for i in _signal.closed_lap_ids(s.laps.laps_count())]
    print(f"brake: {len(out['lap_times'])} laps, lines {out['coaching']['brake_lines']}")
    return out


# WEB-35: compare, any lap against any other — written to fixtures/compare.json (its own file, so
# the corners fixture is not rewritten by it), for the known, cut and habit cases.
COMPARE = {}


def compare_of(s):
    """(f) COMPARE (WEB-35): `Session.delta_between` for three pairs — a clean lap against the best,
    two non-best laps, and a pair with the off-line lap (else the best against a clean lap) — at
    every sample of lap A's own columns; the pair's trace on `Session.delta`'s 400-point grid (the
    two Δ-to-best curves' difference); the map ghost's sample (`CompareController.tick`: lap B's
    index at pane B's time, through the shared distance axis) at every 10th inner sample of lap A;
    and the refusals of `CompareController.enter_pair` (same lap, a lap outside the valid set)."""
    best = s.best_lap_id()
    valid = s.valid_lap_ids()
    out_b = s.lap_out_of_bests
    clean = sorted((i for i in valid if i != best and not out_b(i)), key=s.lap_time)
    off = [i for i in sorted(s.off_line_metres()) if i in valid]
    pairs = [(clean[0], best), (clean[1], clean[2]), (off[0], clean[0]) if off else (best, clean[1])]
    bd = s.best_lap_total_distance()
    out = {"pairs": [], "refusals": []}
    for a, b in pairs:
        times = s._lap_time_dist_elapsed(a)[0]
        along = np.array([s.delta_between(a, b, float(t)) for t in times], float)
        _best, _sp, dl = s.delta([a, b], "distance")
        ghost = []
        for k in range(1, len(times) - 1, 10):
            x = s.plot_x_at_media_time(a, float(times[k]), "distance", best_distance=bd)
            tb = s.media_time_at_plot_x(b, x, "distance", best_distance=bd)
            ghost.append([k, int(s.index_at_time(tb))])
        out["pairs"].append({"a": a + 1, "b": b + 1, "along": b64(along),
                             "grid": b64(dl[a][1] - dl[b][1]), "ghost": ghost,
                             "flagged": bool(out_b(a) or out_b(b))})
    invalid = [i for i in range(s.laps.laps_count()) if i not in valid]
    for a, b in [(best, best), (clean[0], best), *([(invalid[0], best)] if invalid else [])]:
        out["refusals"].append([a + 1, b + 1, a in valid and b in valid and a != b])
    return out


def main(out_path):
    cases, extra, corner_cases = [], [], {}
    with tempfile.TemporaryDirectory() as tmp:
        for name, args in [*CASES, CUT_CASE]:
            rec = sg.generate(os.path.join(tmp, name), **args)
            paths = list(rec.paths)
            if name == "damaged":
                ingest.read_recording = load.read_recording = lambda p: damage(READ(p))
            elif name == "cut":
                # The chord goes across the quickest lap's sharpest corner of the clean load, from
                # its entry to its exit (tests/test_synth_gopro.py cuts one by time on a circuit
                # whose line it places itself; here the seed line is the demo circuit's).
                ingest.read_recording = load.read_recording = READ
                first = Session.load(paths)
                k = min(first.valid_lap_ids(), key=first.lap_time)
                c = max(first.corners.corner_list(), key=lambda c: c.turn_deg)
                t, d, _e = first._lap_time_dist_elapsed(k)
                span = [first.media_clock.to_media(float(np.interp(x, d, t)))
                        for x in (c.enter, c.exit)]
                ingest.read_recording = load.read_recording = cut(tuple(span))
            else:
                ingest.read_recording = load.read_recording = READ
            case = {"name": name, "args": {k: list(v) if isinstance(v, tuple) else v
                                           for k, v in args.items()},
                    "raw": raw_of(paths, name in IMU_CASES), "expect": expect_of(paths, name in DELTA_CASES)}
            corner_cases[name] = corners_of(s_case := Session.load(paths))
            if name in ("known", "cut"):
                COMPARE[name] = compare_of(s_case)
            c = corner_cases[name]
            print(f"  corners: {len(c['corners'])}, best {c['best_n']}, off the line "
                  f"{[(L['n'], round(L['off_line_m'], 1)) for L in c['laps'] if L['off_line_m']]}")
            e = case["expect"]
            print(f"{name}: {e['lap_count']} laps, best {e['best_n']} {e['best_s']}, "
                  f"track {e['track_name']!r}, clean {e['clean_count']}, "
                  f"gps lag {e['gps_lag_s']} (installed {e['media_clock']['gps_lag']})")
            (extra if name == "cut" else cases).append(case)
        ingest.read_recording = load.read_recording = READ
        corner_cases["habit"] = habit_of(tmp)
        corner_cases["brake"] = brake_of(tmp, os.path.join(os.path.dirname(out_path), "brake.bin"))
    ingest.read_recording = load.read_recording = READ
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "w") as f:
        json.dump({"generator": "web/src/analysis/dump_oracle.py", "cases": cases}, f,
                  separators=(",", ":"))
    print(f"wrote {out_path}: {os.path.getsize(out_path)} bytes")
    cpath = os.path.join(os.path.dirname(out_path), "corners.json")
    with open(cpath, "w") as f:
        json.dump({"generator": "web/src/analysis/dump_oracle.py", "corners": corner_cases,
                   "cases": extra}, f, separators=(",", ":"))
    print(f"wrote {cpath}: {os.path.getsize(cpath)} bytes")
    mpath = os.path.join(os.path.dirname(out_path), "compare.json")
    with open(mpath, "w") as f:
        json.dump({"generator": "web/src/analysis/dump_oracle.py", "cases": COMPARE}, f,
                  separators=(",", ":"))
    print(f"wrote {mpath}: {os.path.getsize(mpath)} bytes")


def desktop_only_of(s):
    """WEB-43: what the web does not port, for the report — the braking-direction permutation test
    (Session.coaching_brake_direction, its line under each ranked row) and the g-meter's IMU
    verdicts (gmeter.axis_check, the ACCL-vs-GPS cross-check) and which source the meter used."""
    from studio import coaching
    dirs = s.coaching_brake_direction()
    opps = s.coaching_opportunities()
    gm = s._gmeter
    ax = getattr(gm, "axis", None)
    cr = gm.cross
    th = s.driving.thresholds()
    # Every corner's entry on the best lap, on the media clock: where a "Where the time is" row
    # puts the video (journey.mjs --measure compares the frame it lands on).
    best = s.best_lap_id()
    t, d, _e = s._lap_time_dist_elapsed(best)
    entry = {int(c.cid): float(s.media_clock.to_media(float(np.interp(c.enter, d, t))))
             for c in s.corners.corner_list()}
    return {
        "best_entry_media_t": entry,
        "brake_directions": [{"n": d.cid, "laps": d.n_laps, "rho": d.rho, "p": d.p,
                              "family": d.family, "p_holm": d.p_holm, "verdict": d.verdict}
                             for d in dirs.values()],
        "brake_lines": {r.cid: coaching.brake_direction_line(dirs.get(r.cid)) for r in opps.rows
                        if r.evidence.ranked and coaching.brake_direction_line(dirs.get(r.cid))},
        "gmeter_source": gm.source, "gmeter_n": len(gm),
        "axis": None if ax is None else {"ok": ax.ok, "measurable": ax.measurable, "n": ax.n,
                                         "tilt_deg": ax.tilt_deg, "refusal": ax.refusal()},
        "cross": None if cr is None else {"ok": cr.ok, "lat_corr": cr.lat_corr,
                                          "long_corr": cr.long_corr},
        "thresholds": None if th is None else th.describe(),
    }


def real_extra_of(s, paths):
    """WEB-44, for --real only: what WEB-35/36 added, on the recording you name — the IMU columns
    the g-meter reads (ACCL, GRAV and the CORI quaternion, exactly as ingest.read_recording returns
    them, for the demux equality), the loaded g-meter (dump_gmeter.case_of: source, verdicts,
    refusal / note, strided series, the brake threshold on its grid), the Stats CORNERS and BRAKING
    cells (dump_gmeter.corner_cells / braking_cells) and compare for five pairs (`compare_real_of`).
    WEB-45 adds STRAIGHTS, COASTING and CORNERS' Grip (est) column; WEB-50 PACE and DATA TRUST;
    WEB-63 the map line's channels and Quickest passes; WEB-64 the Stats tile groups; WEB-65 STINTS,
    MOMENTS and IDEAL LAP; WEB-68 the GPS timing quality; WEB-73 the rotation cross-check; WEB-74 the
    skipped / desynced chapters; WEB-84 the GPS quality bar; WEB-90 the slow-lap notes."""
    sys.path.insert(0, HERE)
    import dump_chart_ink as dci
    import dump_charts as dc
    import dump_gmeter as dg
    import dump_hovers as dh
    import dump_mapline as dm
    import dump_marks as dmk
    import dump_pass as dps
    import dump_quickest as dq
    import dump_report as drp
    import dump_report_figures as drf
    import dump_report_html as drh
    import dump_rotation as dr
    import dump_sectors as ds
    import dump_slowlaps as dsl
    import dump_stats_more as dsm
    import dump_tiles as dt
    import dump_timing as dtq
    import dump_unread as du
    from PySide6.QtWidgets import QApplication
    _app = QApplication.instance() or QApplication([])  # noqa: F841  (QuickestPassTable is a widget)
    r = ingest.read_recording(list(paths))
    imu = {}
    for k, a, cols in (("accl", r[5], "txyz"), ("grav", r[6], "txyz"), ("cori", r[7], "twxyz")):
        a = np.asarray(a, float).reshape(-1, len(cols))
        imu[k] = {"n": len(a), **{c: b64(a[:, j]) for j, c in enumerate(cols)}}
    straights = dg.straights_cells(s)
    # WEB-56: its exit-leverage note as dump_gmeter.stats_main adds it, for the table's own check
    if straights is not None and (note := dg.section_note(s, "straights")):
        straights["note"] = note
    return {"imu": imu, "gmeter": dg.case_of(s._gmeter, s),
            "stats": {"corners": dg.corner_cells(s), "braking": dg.braking_cells(s),
                      "byLap": dg.corner_grid_cells(s), "perLap": dg.per_lap_cells(s),
                      # WEB-45: the rest of the page on the loaded (ACCL) meter, as the web's own
                      "straights": straights, "coasting": dg.coasting_cells(s),
                      "grip": dg.grip_cells(s),
                      # WEB-50: PACE and the DATA TRUST card, on the recording itself
                      "pace": dg.pace_cells(s), "trust": dg.trust_rows(s),
                      # WEB-56: the note under CORNERS (dump_gmeter.stats_main's)
                      "cornersNote": dg.section_note(s, "corners")},
            "compare": compare_real_of(s),
            # WEB-74: the chapters it skipped and the desynced ones (dump_unread.real_of)
            "unread": du.real_of(s),
            # WEB-63: the map line's six channels (dump_mapline.real_of) and Quickest passes with
            # the CORNERS BY LAP note (dump_quickest.real_of, which moves the lines and puts them back)
            "mapline": dm.real_of(s), "quickest": dq.real_of(s),
            # WEB-64: the SESSION, SPEED · G and DRIVING tiles (dump_tiles.real_of: the real StatsView)
            "tiles": dt.real_of(s),
            # WEB-88: the copied stats summary (dump_report.real_of: export_data.stats_summary_text)
            "report": drp.real_of(s, paths),
            # WEB-91: the HTML session report's page (dump_report_html.real_of: write_report_html into
            # a temp dir of its own, no figures, read back)
            "reportHtml": drh.real_of(s, paths),
            # WEB-92: the lap card and lap strip the report draws (dump_report_figures.real_of: the
            # real painters through a recording QPainter / QFontMetrics shim)
            "reportFigures": drf.real_of(s, paths),
            # WEB-65: STINTS, MOMENTS and the IDEAL LAP section (dump_stats_more.real_of)
            "statsMore": dsm.real_of(s),
            # WEB-90: the slow-lap notes (dump_slowlaps.real_of: Session.slow_lap_notes, held as the Laps table holds them; WEB-96
            # that table's hovers and finder footer, and every pass clip)
            "slowLaps": dsl.real_of(s),
            # WEB-113: the derived marks, their band and the , / . jumps (dump_marks.real_of)
            "marks": dmk.real_of(s),
            # WEB-113: the played passes' clips, framing and lines, and the N walk (dump_pass.real_of)
            "pass": dps.real_of(s),
            # WEB-168: the brake points, the gain shading and the ideal line (dump_chart_ink.real_of)
            "chart_ink": dci.real_of(s),
            # WEB-67: the PACE sparkline, DISTRIBUTIONS and the friction circle (dump_charts.real_of)
            "charts": dc.real_of(s),
            # WEB-68: Session.timing_quality with its census counts and printed words (dump_timing)
            "timing": dtq.session_of(s),
            # WEB-73: Session.rotation_cross's figures and summary (dump_rotation.real_of)
            "rotation": dr.real_of(s),
            # WEB-76: the Stats page's hovers off the real widgets (dump_hovers.real_of)
            "hovers": dh.real_of(s),
            # WEB-84: the GPS quality bar (dump_gmeter.qbar_of: _QualityStrip.runs / describe_at /
            # _refresh_tooltip on Session.quality_timeline over 0 … the chapters' video end, the
            # synthetic sessions' range)
            "qbar": dg.qbar_of(s.quality_timeline, 0.0, float(sum(c.duration for c in s.chapters.chapters))),
            # WEB-85: the lap ruler on the seek bar (dump_gmeter.ruler_session: _push_lap_ruler,
            # _apply_lap_ticks and _LapRulerSlider's plan, marks, tooltip and hovers on the real laps)
            "ruler": dg.ruler_session(s),
            # WEB-56: suggested lines and the sector tables (dump_sectors.real_of), last: it moves
            # the session's lines and puts them back
            "sectors": ds.real_of(s)}


def compare_real_of(s):
    """WEB-44: compare_of's measures for five named pairs — the best against the next-quickest clean
    lap, two mid-pack clean laps, an off-line lap against a clean one (when the desktop finds one),
    the first valid lap against the last, and CompareController.enter's default for a non-best lap
    (A = that lap, B = the best) — plus enter_pair's refusals."""
    best = s.best_lap_id()
    valid = s.valid_lap_ids()
    out_b = s.lap_out_of_bests
    clean = sorted((i for i in valid if i != best and not out_b(i)), key=s.lap_time)
    off = [i for i in sorted(s.off_line_metres()) if i in valid]
    mid = len(clean) // 2
    named = [("best vs next-quickest clean", best, clean[0]),
             ("two mid-pack", clean[mid], clean[mid + 1]),
             *([("off-line vs clean", off[0], clean[0])] if off else []),
             ("first vs last valid", valid[0], valid[-1]),
             ("default for a non-best lap", clean[mid - 1], best)]
    bd = s.best_lap_total_distance()
    out = {"pairs": [], "refusals": [], "off_line": [i + 1 for i in sorted(s.off_line_metres())]}
    for label, a, b in named:
        times = s._lap_time_dist_elapsed(a)[0]
        along = np.array([s.delta_between(a, b, float(t)) for t in times], float)
        _best, _sp, dl = s.delta([a, b], "distance")
        ghost = []
        for k in range(1, len(times) - 1, 10):
            x = s.plot_x_at_media_time(a, float(times[k]), "distance", best_distance=bd)
            tb = s.media_time_at_plot_x(b, x, "distance", best_distance=bd)
            ghost.append([k, int(s.index_at_time(tb))])
        out["pairs"].append({"label": label, "a": a + 1, "b": b + 1, "along": b64(along),
                             "grid": b64(dl[a][1] - dl[b][1]), "ghost": ghost,
                             "flagged": bool(out_b(a) or out_b(b))})
    invalid = [i for i in range(s.laps.laps_count()) if i not in valid]
    for a, b in [(best, best), (clean[0], best), *([(invalid[0], best)] if invalid else [])]:
        out["refusals"].append([a + 1, b + 1, a in valid and b in valid and a != b])
    return out


def main_real(out_path, paths):
    from studio.dev._jail import divert_app_support
    divert_app_support("pacer-web-oracle-")
    assert not os.path.exists(out_path), f"{out_path} exists: --real writes a NEW file only"
    import time
    t0 = time.perf_counter()
    e = expect_of(paths, with_delta=True)
    ms = (time.perf_counter() - t0) * 1000
    s = Session.load(list(paths))
    corners = corners_of(s)
    corners["desktop_only"] = desktop_only_of(s)
    extra = real_extra_of(s, paths)
    from studio import chapters
    _h, _o, durations, _m = ingest.chain_sources(chapters.load_order(paths))
    e["chapter_starts"] = [float(v) for v in np.concatenate([[0.0], np.cumsum(durations)[:-1]])]
    print(f"real: {e['lap_count']} laps, clean {e['clean_count']}, track {e['track_name']!r}, "
          f"gps lag {e['gps_lag_s']} (installed {e['media_clock']['gps_lag']}); Session.load {ms:.0f} ms")
    print(f"desktop only: {json.dumps(corners['desktop_only'])}")
    with open(out_path, "x") as f:
        json.dump({"generator": "web/src/analysis/dump_oracle.py --real", "load_ms": ms,
                   "cases": [{"name": "real", "files": [os.path.basename(p) for p in paths],
                              "expect": e}], "corners": {"real": corners}, "real_extra": extra},
                  f, separators=(",", ":"), ensure_ascii=False)


if __name__ == "__main__":
    if len(sys.argv) > 2 and sys.argv[1] == "--real":
        main_real(sys.argv[2], sys.argv[3:])
        sys.exit(0)
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "oracle.json"))
