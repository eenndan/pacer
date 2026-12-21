"""WEB-76: the Stats page's hovers oracle — fixtures/hovers.json, read by check.mjs.

Each hover is read off the REAL desktop widget after its own refresh, as dump_tiles.py reads the
real `StatsView`: here the DATA TRUST card's tooltip (`stats_trust.TrustSection.card.toolTip()`).

`trust.sessions`: every synthetic session (dump_oracle.CASES and its cut case, loaded with
dump_tiles.load_sessions' readers, the g-meter rebuilt without the IMU first as the gate's web
sessions have it) — the tooltip as the page shows it (`tip`) and with no rotation cross-check
(`noGyro`), for a fixture whose gyro was not dumped (WEB-73.1).

`trust.cases`: the branches those sessions do not reach, on the "known" session's real card with
the accessors the card reads patched — a degraded / estimated / whole-drive clock
(dump_timing.verdict), a refused accelerometer (both refusals: no direction, misaligned), the
partial-GPS coverage, the IMU↔GPS cross-check in each word (agree, loose fit, unweighed,
disagree, reflected), and the rotation cross-check (agrees, disagrees, path off, no offset
measured, an offset under 0.01 s, no camera name) — beside the inputs statsPace.trustTips reads.

`tables`: the tables' and sections' explanations (WEB-76 area 2), off the real `StatsView` after
its own `refresh()` (km/h) on the same sessions — PACE's heading, the STINTS, IDEAL LAP, CORNERS,
BRAKING, COASTING, STRAIGHTS (and its note), PER LAP, CORNERS BY LAP and SPLITS tables — and
`tables.perLapCases`: the PER LAP hover's provenance forms the GPS-derived sessions do not reach
(no g-meter, an IMU meter, a refused accelerometer, one not shown on partial GPS), the real
`_refresh_g_provenance` on the "known" session's view with the meter's accessors patched.

`tiles` (WEB-77, area 3): every tile's and chart's tooltip off the same refreshed `StatsView`s, by
the web's data-hover key — `tile:<caption as printed>` for SESSION, PACE, SPEED · G, DRIVING and the
IDEAL LAP tiles ("" where the desktop tile has none), `driving` (the heading), `bands`, `gg` and
`bandNote:<speed shown><lateral shown>`; `tiles.provCases`: the provenance forms (no g-meter, an IMU
meter, a refused / not-shown / unusable accelerometer, DRIVING's lack) through the real
`_refresh_g_provenance` and `_refresh_bands` on the "known" view; `tiles.seeded`: dump_tiles' seeded
primitives plus PACE's shortfall runs and the stitched targets' provisional / degraded mute, through
dump_tiles.seeded_view (a real stats.SessionStats over them), its PACE, SESSION and slowest-point
tooltips and the grip envelope's, beside the best rolling lap the view read.

`cells` (WEB-79, WEB-80): every body cell's item toolTip() of the per-cell tables ("" where an item
has none) — PER LAP, CORNERS BY LAP, STINTS, IDEAL LAP and MOMENTS per session, plus seeded cases;
`cells.sectors`: SECTORS and SPLITS per session on dump_sectors.line_sets' five line sets (set through
the real set_timing_lines, cleared after), `cells.sectorCases` the laps timed as measured.

Run from the repo root, jailed:
  QT_QPA_PLATFORM=offscreen PACER_APP_SUPPORT_JAIL=1 .pixi/envs/default/bin/python \
      web/src/analysis/dump_hovers.py [out.json]
"""

import json
import math
import os
import sys
import tempfile
from contextlib import contextmanager
from dataclasses import replace

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_oracle as do  # noqa: E402,F401  (puts the repo root on sys.path, asserts the jail)
import dump_tiles as dt  # noqa: E402
import dump_timing as dtm  # noqa: E402

from studio import gmeter  # noqa: E402
from studio.rotation import RotationCheck  # noqa: E402


def trust_tip(s):
    """The real DATA TRUST card's tooltip on `s`."""
    from studio.stats_trust import TrustSection
    sec = TrustSection()
    sec.refresh(s)
    return sec.card.toolTip()


def card_rows(s):
    from studio.stats_trust import TrustSection
    sec = TrustSection()
    sec.refresh(s)
    return [t for t, _v, _c in sec.card.rows()]


@contextmanager
def patched(s, **acc):
    """`s` with each named accessor answering the given value: a method gets a lambda on the
    instance, a property (timing_quality) a class-level property, put back after."""
    cls, saved = type(s), {}
    try:
        for k, v in acc.items():
            if isinstance(getattr(cls, k, None), property):
                saved[k] = getattr(cls, k)
                setattr(cls, k, property(lambda _s, v=v: v))
            else:
                setattr(s, k, lambda v=v: v)
        yield s
    finally:
        for k, p in saved.items():
            setattr(cls, k, p)
        for k in acc:
            if k not in saved:
                s.__dict__.pop(k, None)


def num(v):
    return None if isinstance(v, float) and not math.isfinite(v) else v


def rot_dict(rc):
    from dataclasses import asdict
    return None if rc is None else {k: num(v) for k, v in asdict(rc).items()}


def rot_of(d):
    return RotationCheck(**{k: (math.nan if v is None and k != "gps_lag_s" else v) for k, v in d.items()})


def axis_dict(a):
    return {"n": a.n, "tiltDeg": num(a.tilt_deg), "measurable": a.measurable, "ok": a.ok, "hasDirection": a.has_direction}


def cross_dict(c):
    return {"n": c.n, "latCorr": c.lat_corr, "longCorr": c.long_corr, "latRmsAccl": c.lat_rms_accl,
            "latRmsGps": c.lat_rms_gps, "longRmsAccl": c.long_rms_accl, "longRmsGps": c.long_rms_gps,
            "alignYawDeg": c.align_yaw_deg, "alignReflect": c.align_reflect, "ok": c.ok}


def cov_dict(c):
    return {"footageS": c.footage_s, "noFixShare": c.no_fix_share, "movingS": c.moving_s, "judged": c.judged,
            "explainsSource": c.explains_source}


def trust_cases(known):
    rows = card_rows(known)
    base_rot = known.rotation_cross()
    fx = json.load(open(os.path.join(HERE, "fixtures", "rotation.json")))
    seeded_rot = {c["name"]: c["check"] for c in fx["fields"] if c.get("check")}
    rot_names = list(seeded_rot)

    def cov(moving, judged, explains, share=0.625, footage=299.5):
        return gmeter.GpsCoverage(footage_s=footage, no_fix_share=share, moving_s=moving, judged=judged,
                                  explains_source=explains)

    def cc(r, gain, ok, gps_rms=0.4, n=46_600, yaw=12.0, reflect=False):
        return gmeter.CrossCheck(n=n, lat_corr=r, long_corr=-0.512, lat_rms_accl=gps_rms * gain, lat_rms_gps=gps_rms,
                                 long_rms_accl=0.3, long_rms_gps=0.2, align_yaw_deg=yaw, align_reflect=reflect, ok=ok)

    def ax(n, tilt, measurable, ok, direction=True):
        return gmeter.AxisCheck(n=n, tilt_deg=tilt, measurable=measurable, ok=ok, has_direction=direction)

    def q(name):
        t = next(x for x in dtm.TEXT if x[0] == name)
        return dtm.verdict(*t[1:])

    lag0 = replace(base_rot, gps_lag_s=0.003) if base_rot is not None else None
    specs = [
        *[(f"clock: {t[0]}", dict(timing_quality=q(t[0]))) for t in dtm.TEXT[1:6]],
        ("refused: no direction", dict(gmeter_axis=ax(0, math.nan, False, False, direction=False))),
        ("refused: misaligned", dict(gmeter_axis=ax(812, 31.46, True, False))),
        ("axis aligned (no hover line)", dict(gmeter_axis=ax(812, 4.2, True, True))),
        ("cross: agree", dict(gmeter_cross=cc(0.853, 1.1335, True))),
        ("cross: loose fit, reflected", dict(gmeter_cross=cc(0.62, 1.0, True, yaw=-171.6, reflect=True))),
        ("cross: unweighed", dict(gmeter_cross=cc(0.8, 1.6, True, gps_rms=0.1))),
        ("cross: disagree", dict(gmeter_cross=cc(0.31, 1.42, False, n=812))),
        ("partial GPS, agree", dict(gmeter_coverage=cov(191.3, True, False), gmeter_cross=cc(0.853, 1.1335, True))),
        ("partial GPS, not checked", dict(gmeter_coverage=cov(34.97, False, True, share=0.5), gmeter_cross=None)),
        *[(f"rotation: {n}", dict(rotation_cross=rot_of(seeded_rot[n]), rotation_device="HERO11 Black"))
          for n in rot_names[:5]],
        ("rotation: offset under 0.01 s", dict(rotation_cross=lag0)),
        ("rotation: no camera name", dict(rotation_cross=base_rot, rotation_device="")),
    ]
    out = []
    for name, acc in specs:
        with patched(known, **acc) as s:
            tip = trust_tip(s)
            qq, axis = s.timing_quality, s.gmeter_axis()
            cov_, cross, rot = s.gmeter_coverage(), s.gmeter_cross(), s.rotation_cross()
            inp = {"quality": dtm.fields(qq) if qq is not None else None,
                   "sync": "Video sync" in rows, "strip": "GPS quality over time" in rows,
                   "axis": axis_dict(axis) if axis is not None else None,
                   "coverage": cov_dict(cov_) if cov_ is not None else None,
                   "cross": cross_dict(cross) if cross is not None else None,
                   "rotation": rot_dict(rot), "device": s.rotation_device()}
        out.append({"name": name, "input": inp, "want": tip})
    return out


def table_tips(v):
    """The explanations on a refreshed StatsView `v`, by the web's data-hover key."""
    w = {"pace": v._pace_section, "stints": v.stints_table, "ideal": v.ideal.table, "corners": v.corners.table,
         "braking": v.braking.table, "coasting": v.coasting.table, "straights": v.straights.table,
         "straightsNote": v.straights.note, "perlap": v.lap_table, "bylap": v.corner_grid_table,
         "splits": v.splits_table}
    return {k: x.toolTip() for k, x in w.items()}


class _Axis:
    def __init__(self, why):
        self.why = why

    def refusal(self):
        return self.why


def per_lap_cases(known):
    from studio.stats_panel import StatsView
    v = StatsView(known)
    v.refresh()
    refused = "its gravity reading points 31.5° away from its own accelerometer (the limit is 20°), so its axes cannot be trusted"
    cov = gmeter.GpsCoverage(footage_s=4000.0, no_fix_share=0.875, moving_s=39.96, judged=True, explains_source=True)
    specs = [
        ("no g-meter", dict(has_gmeter=False), None),
        ("IMU meter", dict(gmeter_source="accl"), {"source": "accl"}),
        ("GPS: refused accelerometer", dict(gmeter_source="gps", gmeter_axis=_Axis(refused)),
         {"source": "gps", "refusal": refused}),
        ("GPS: not shown on partial GPS", dict(gmeter_source="gps", gmeter_axis=None, gmeter_coverage=cov),
         {"source": "gps", "notShown": cov.refusal()}),
        ("GPS: no usable accelerometer", dict(gmeter_source="gps", gmeter_axis=None, gmeter_coverage=None),
         {"source": "gps"}),
    ]
    out = []
    for name, acc, g in specs:
        has = acc.pop("has_gmeter", True)
        cls = type(known)
        prop = cls.__dict__.get("has_gmeter")
        try:
            if not has:
                cls.has_gmeter = property(lambda _s: False)
            with patched(known, **acc) as s:
                v._refresh_g_provenance(s)
                out.append({"name": name, "g": g, "want": v.lap_table.toolTip()})
        finally:
            if prop is not None:
                cls.has_gmeter = prop
    return out


def _tip(w):
    return w.toolTip()


def tile_tips(v, seeded=False):
    """Every tile's and chart's tooltip on a refreshed StatsView `v`, by the web's data-hover key.
    `seeded`: a dump_tiles.seeded_view, which skips the provenance and chart refreshes — only the
    tiles those do not own."""
    out = {}

    def add(*tiles):
        for t in tiles:
            if not t.isHidden():
                out[f"tile:{t.caption.text()}"] = t.toolTip()

    add(v.t_laps, v.t_duration, v.t_moving, v.t_distance, v.t_clock, v.t_runs)
    add(v.t_best, v.t_median, v.t_race_pace, v.t_rolling, v.t_sigma, v.t_trend)
    if not v._speed_section.isHidden():
        add(v.t_vmax, v.t_vmin) if seeded else add(v.t_vmax, v.t_vmin, v.t_peak_lat, v.t_peak_brake)
    if not v._driving_section.isHidden():
        add(v.t_grip_ceiling)
        if not seeded:
            add(v.t_brake, v.t_brake_n, v.t_coast, v.t_longest_coast)
            out["driving"] = v._driving_section.toolTip()
    if seeded:
        return out
    if v.ideal.sample.text():
        add(v.ideal.t_theoretical, v.ideal.t_gap)
    if not v._bands_section.isHidden():
        out["bands"] = v._bands_section.toolTip()
        out[f"bandNote:{int(not v.speed_bands.isHidden())}{int(not v.lat_bands.isHidden())}"] = v.bands_note.toolTip()
    out["gg"] = v.gg.toolTip()
    return out


def tile_prov_cases(known):
    """The tiles' and charts' provenance forms on the "known" view, through the real
    `_refresh_g_provenance` (and `_refresh_bands` where there is a meter)."""
    from studio import stats as stats_service
    from studio.stats_panel import StatsView
    v = StatsView(known)
    v.refresh()
    refused = "its gravity reading points 31.5° away from its own accelerometer (the limit is 20°), so its axes cannot be trusted"
    cov = gmeter.GpsCoverage(footage_s=4000.0, no_fix_share=0.875, moving_s=39.96, judged=True, explains_source=True)
    specs = [
        ("no g-meter, speed bands only", dict(has_gmeter=False), None, False),
        ("IMU meter", dict(gmeter_source="accl"), {"source": "accl"}, False),
        ("IMU meter, DRIVING needs a clean lap", dict(gmeter_source="accl"), {"source": "accl"}, True),
        ("GPS: refused accelerometer", dict(gmeter_source="gps", gmeter_axis=_Axis(refused)),
         {"source": "gps", "refusal": refused}, False),
        ("GPS: not shown on partial GPS", dict(gmeter_source="gps", gmeter_axis=None, gmeter_coverage=cov),
         {"source": "gps", "notShown": cov.refusal()}, False),
        ("GPS: no usable accelerometer, DRIVING needs a clean lap",
         dict(gmeter_source="gps", gmeter_axis=None, gmeter_coverage=None), {"source": "gps"}, True),
    ]
    out = []
    cls = type(known)
    prop = cls.__dict__.get("has_gmeter")
    st = known.stats
    for name, acc, g, lack in specs:
        has = acc.pop("has_gmeter", True)
        try:
            if not has:
                cls.has_gmeter = property(lambda _s: False)
                st.lateral_g_bands = lambda: None
            with patched(known, **acc) as s:
                v._driving_why = stats_service.Shortfall(1, 0) if lack else None
                v._refresh_g_provenance(s)
                v._refresh_bands(st, "kmh", "km/h")
                want = {f"tile:{t.caption.text()}": t.toolTip() for t in
                        (v.t_peak_lat, v.t_peak_brake, v.t_brake, v.t_brake_n, v.t_coast, v.t_longest_coast)}
                want["driving"] = v._driving_section.toolTip()
                want["gg"] = v.gg.toolTip()
                want[f"bandNote:{int(not v.speed_bands.isHidden())}{int(not v.lat_bands.isHidden())}"] = v.bands_note.toolTip()
                out.append({"name": name, "g": g, "lack": lack, "want": want})
        finally:
            st.__dict__.pop("lateral_g_bands", None)
            if prop is not None:
                cls.has_gmeter = prop
    v._driving_why = None
    return out


def tile_seeded(known):
    """dump_tiles' seeded primitives, PACE's shortfall runs and the targets' mute, through the real
    view over a real stats.SessionStats (dump_tiles.seeded_view, its tooltips read instead)."""
    cases = dt.seeded_cases()
    n_tiles = len(cases)

    def laps_of(times, gap=0.0):
        out, t0 = [], 0.0
        for i, lt in enumerate(times):
            out.append(dt._lap(i, lt, t0, [40 + i, 80.0 + i * 0.1, 50]))
            t0 += lt + gap
        return out

    def add(name, times, clean, **extra):
        cases.append({"name": name, "input": {"trace": dt._trace(40), "wallMs": [0, 0], "laps": laps_of(times),
                                               "valid": list(range(len(times))), "clean": clean, "warned": [],
                                               "excluded": 0, "g": None}, **extra})

    add("PACE: 2 clean laps, at most 1 in a row", [60.0, 61.2, 60.4, 62.0], [0, 2])
    add("PACE: 4 clean laps in a row", [60.0, 61.2, 60.4, 62.0, 63.0], [0, 1, 2, 3])
    add("PACE: 7 clean laps", [60.0, 61.2, 60.4, 62.0, 60.9, 61.5, 60.2], list(range(7)))
    add("target: provisional timing", [60.0, 61.2, 60.4], [0, 1, 2], mute="provisional")
    add("target: degraded clock", [60.0, 61.2, 60.4], [0, 1, 2], mute="degraded")
    real_groups = dt.groups_of
    dt.groups_of = lambda v: tile_tips(v, seeded=True)
    degraded = next(dtm.verdict(*t[1:]) for t in dtm.TEXT if dtm.verdict(*t[1:]).degraded)
    try:
        for c in cases:
            m = c.get("mute")
            base = (dt._Proxy(known, timing_verified=False) if m == "provisional"
                    else dt._Proxy(known, timing_quality=degraded) if m == "degraded" else known)
            c["want"] = dt.seeded_view(base, c["input"])
            c["rolling"] = num(known.best_rolling_lap())
            c["estimated"] = bool(getattr(base.timing_quality, "media_clock", False))
            if m == "degraded":
                c["muteText"] = degraded.detail()
    finally:
        dt.groups_of = real_groups
    for c in cases[:n_tiles]:
        c.pop("input")   # tiles.json carries dump_tiles' own seeded inputs, by the same name
    return cases


CELL_TABLES = ("perlap", "bylap", "stints", "ideal")


def cell_tips(v):
    """Every body cell's item toolTip() of the per-cell tables on a refreshed StatsView `v`, by the
    web's data-hover key: rows × cells ("" where an item has none; [] for a hidden table)."""
    w = {"perlap": v.lap_table, "bylap": v.corner_grid_table, "stints": v.stints_table, "ideal": v.ideal.table,
         "corners": v.corners.table, "braking": v.braking.table, "straights": v.straights.table}
    out = {"momentsTable": moment_tips(v.moments)} if hasattr(v, "moments") else {}
    for k, t in w.items():
        rows = []
        if not t.isHidden():
            for r in range(t.rowCount()):
                rows.append([(t.item(r, c).toolTip() if t.item(r, c) is not None else "") for c in range(t.columnCount())])
        out[k] = rows
    return out


def moment_tips(sec):
    """MOMENTS' rows as the web lays them out: [the Jump button's hover (the label's where the row
    has no button), the row's label hover] per shown row; the heading's apart (moment_head)."""
    if sec.body.isHidden():
        return []
    return [[(sec.buttons[i].toolTip() if not sec.buttons[i].isHidden() else sec.labels[i].toolTip()), sec.labels[i].toolTip()]
            for i in range(len(sec.rows)) if not sec.rows[i].isHidden()]


def moment_head(sec):
    return "" if sec.heading.isHidden() else sec.heading.toolTip()


def moment_cases():
    """MOMENTS on seeded moments (dump_stats_more's _MomentsSession through the real section): one
    row (a tied best lap and no 5-lap window), and a provisional session (no best-lap row)."""
    import dump_stats_more as dsm

    from studio import story
    from studio.stats_moments import MomentsSection
    out = []
    base = [45.30, 45.12, 45.05, 45.40, 45.20, 45.18, 45.90, 45.10, 45.08, 45.35, 45.22, 45.60]
    for name, times, prov in (("one row", {0: 45.0, 1: 45.03, 2: 45.5}, False), ("provisional", dict(enumerate(base)), True)):
        best = min(times, key=times.get)
        sm = story.session_moments(times, None, best, provisional=prov, clock_estimated=False)
        sec = MomentsSection(lambda *_: None)
        sec.refresh(dsm._MomentsSession(sm, False))
        out.append({"name": name, "times": [[i, t] for i, t in times.items()], "best": best, "provisional": prov,
                    "want": {"momentsTable": moment_tips(sec)}, "head": moment_head(sec)})
    return out


def cell_cases(known):
    """The cell branches the sessions may not reach, on the "known" view through the real refresh:
    a ⚠ set of every kind (a dropout, off the line, timed across a missing / an unreadable chapter),
    provisional timing and a degraded clock (PER LAP's Time, CORNERS BY LAP's lap time), and STINTS
    from a patched stint list (a σ under 3 laps, an hour-long run). Each beside the inputs the web
    builder reads that the session does not carry (cellTip.warn, the mute, the runs)."""
    from studio import chapters
    from studio import stats as stats_service
    from studio.stats_panel import StatsView
    valid = list(known.valid_lap_ids())
    degraded = next(dtm.verdict(*t[1:]) for t in dtm.TEXT if dtm.verdict(*t[1:]).degraded)
    a, b, c, d = valid[1], valid[2], valid[3], valid[4]
    hit_m = [(2, "GX020068.MP4")]
    hit_u = [(3, "GX030068.MP4"), (4, "GX040068.MP4"), (5, "GX050068.MP4"), (6, "GX060068.MP4")]

    def gap(i, what, hit):
        # Session.chapter_gap_notes' sentence (its words; the chapter map it reads is not seeded)
        return (f"Lap {i + 1} was timed across {what} ({chapters.missing_names(hit)}), so its time is wrong and "
                "it is kept out of the bests.")
    gaps = {c: gap(c, "a missing chapter", hit_m), d: gap(d, "a chapter that could not be read", hit_u)}
    warn = [[b + 1, 12.46, 0], [c + 1, [list(x) for x in hit_m], 0], [d + 1, [list(x) for x in hit_u], 1]]
    out = []
    specs = [("every ⚠ kind", dict(dropout_lap_ids=[a], off_line_metres={b: 12.46}, chapter_gap_notes=gaps),
              {"warn": warn}),
             ("provisional timing", dict(timing_verified=False), {"provisional": True}),
             ("degraded clock", dict(timing_quality=degraded), {"mute": degraded.detail()})]
    for name, acc, inp in specs:
        with patched(known, **acc) as s:
            for memo in ("_gap_notes_memo", "_off_line_memo"):
                s.__dict__.pop(memo, None)
            v = StatsView(s)
            v.refresh()
            want = cell_tips(v)
            want.pop("momentsTable", None)   # MOMENTS has its own cases (moment_cases)
            for k in ("corners", "braking", "straights"):   # the sessions cover these (WEB-80): the
                want.pop(k, None)                           # case does not re-derive the web's rows
            lap_text = [v.lap_table.item(r, 0).text() for r in range(v.lap_table.rowCount())]
        out.append({"name": name, "input": {**inp, "lapText": lap_text}, "want": want})
    # CORNERS BY LAP: the real _refresh_corner_grid over a seeded stats.CornerMatrix — every shade
    # both ways, a column too thin for a typical (its cells unmarked), muted cells, a blank row
    ids = valid[:6]
    times = [[3.00, 2.10, 4.00], [3.24, 2.20, 4.05], [3.31, 2.15, 3.98], [2.77, 2.30, 4.40],
             [2.69, 2.12, 4.01], [3.05]]
    res = [[True, True, True], [True, False, True], [True, False, False], [True, True, True],
           [True, False, True], [True]]
    m = stats_service.corner_matrix(ids, [1, 4, 7], times, res)
    with patched(known, corner_matrix=m) as s:
        v._refresh_corner_grid(s)
        t = v.corner_grid_table
        texts = [[t.item(r, c).text() for c in range(t.columnCount())] for r in range(t.rowCount())]
        heat = [[m.heat(r, c) if m.cells[r][c] is not None and m.resolved[r][c] and m.medians[c] is not None else 0
                 for c in range(len(m.cids))] for r in range(len(m.lap_ids))]
        muted = [[m.cells[r][c] is not None and not m.resolved[r][c] for c in range(len(m.cids))] for r in range(len(m.lap_ids))]
        want = cell_tips(v)["bylap"]
    out.append({"name": "corners by lap: seeded grid", "input": {
        "matrix": {"ids": m.lap_ids, "cells": m.cells, "resolved": [[bool(x) for x in r] for r in m.resolved]},
        "columns": ["Lap", "Lap time", *[f"C{c}" for c in m.cids]], "texts": texts, "heat": heat, "muted": muted},
        "want": {"bylap": want}})
    # STINTS: the real _refresh_stints over a patched list
    v = StatsView(known)
    v.refresh()
    st = known.stats
    runs = [stats_service.Stint(1, [0, 1], 10.0, 130.4, None, 60.1, 60.2, None, None, None, None),
            stats_service.Stint(2, list(range(3, 9)), 400.0, 4060.6, 269.6, 59.0, 59.5, 0.3, -0.05, 80.0, 0.0),
            stats_service.Stint(3, [10, 11, 12], 4500.2, 4682.7, 439.6, 59.1, 59.3, 0.12, None, 81.0, None)]
    try:
        st.stints = lambda: runs
        v._refresh_stints(st, "kmh", "km/h")
        want = cell_tips(v)["stints"]
    finally:
        st.__dict__.pop("stints", None)
    out.append({"name": "stints: seeded runs", "input": {"runs": [
        {"first": r.lap_ids[0] + 1, "last": r.lap_ids[-1] + 1, "n": r.n, "span": [r.duration_s, r.gap_before_s]} for r in runs]},
        "want": {"stints": want}})
    return out


def table_cells(t):
    """Every body cell's item toolTip() of a QTableWidget ([] when hidden)."""
    if t.isHidden():
        return []
    return [[(t.item(r, c).toolTip() if t.item(r, c) is not None else "") for c in range(t.columnCount())]
            for r in range(t.rowCount())]


def sector_cells(s, lines, **acc):
    """SECTORS' and SPLITS' cell hovers (WEB-80) on `s` with `lines` set through the real
    set_timing_lines, off a refreshed StatsView (its _refresh_sectors / _refresh_splits), the
    accessors in `acc` patched; the lines cleared after."""
    from studio.stats_panel import StatsView
    start = s.start_line
    s.set_timing_lines(start, lines, user_confirm=False)
    try:
        with patched(s, **acc) as p:
            v = StatsView(p)
            v.refresh()
            return {"sectors": table_cells(v.sector_table), "splits": table_cells(v.splits_table)}
    finally:
        s.set_timing_lines(start, [], user_confirm=False)


def sector_sets(bases):
    """Per session, dump_sectors.line_sets' five line sets (the lines the sectors gate passes)."""
    import dump_sectors as dsc
    out = {}
    for name, s in bases.items():
        out[name] = [{"label": label, "lines": [[x.x1, x.y1, x.x2, x.y2] for x in lines], "want": sector_cells(s, lines)}
                     for label, lines in dsc.line_sets(s)]
    return out


def sector_cases(known):
    """The SPLITS branches the sessions miss, through the real refresh on the "known" session's
    "even 3" set: laps timed as measured (sector_as_measured_ids patched: a ★ lap, a ▼ / plain lap)."""
    import dump_sectors as dsc
    lines = dict(dsc.line_sets(known))["even 3"]
    clean = list(known.consistency_lap_ids())
    asm = frozenset(clean[:3])
    return [{"name": "splits: timed as measured", "label": "even 3", "lines": [[x.x1, x.y1, x.x2, x.y2] for x in lines],
             "asm": sorted(i + 1 for i in asm), "want": sector_cells(known, lines, sector_as_measured_ids=asm)}]


def corner_cases(known):
    """CORNERS' and STRAIGHTS' branches the sessions miss (WEB-80), through the real sections over a
    seeded report: Best / Median on a corner some laps (and one no lap) were not matched at, a
    middle half under the 0.01 s floor and one printed to a third decimal, one ◆ alone; a straight
    counted on fewer laps at both ends, at the trap and at the exit, and on none. Each beside the
    figures the web builder reads (the rows as printed, cellTip.crn / .str)."""
    from studio import stats as stats_service
    from studio.stats_panel import StatsView
    v = StatsView(known)
    v.refresh()
    rep = list(known.corner_report())
    of = rep[0].n_laps
    seeded = [replace(rep[0], n=of - 2), replace(rep[1], n=0, best_s=None, median_s=None, sigma_s=None, middle_half_s=None,
                                                  score=0.0, worst_pass_lap=None, worst_pass_vs_median_s=None, sigma_without_worst_s=None),
              replace(rep[2], middle_half_s=0.004, score=0.0), replace(rep[3], middle_half_s=0.0661),
              replace(rep[4], n=of - 1, middle_half_s=0.9, score=5.0), *rep[5:]]
    phase = known.phase_report()
    tri = dict(zip(phase.cids, phase.rows, strict=True)) if phase is not None else {}
    out = []
    with patched(known, corner_report=seeded) as s:
        v.corners.refresh(s, "kmh", "km/h")
        t = v.corners.table
        texts = [[t.item(r, c).text() for c in range(t.columnCount())] for r in range(t.rowCount())]
        rows = [{"n": cr.cid, "direction": "left" if cr.direction > 0 else "right", "cells": texts[r],
                 "marked": texts[r][4].startswith("◆")} for r, cr in enumerate(seeded)]
        crn = [[cr.n, cr.n_laps, cr.middle_half_s, cr.score,
                [cr.worst_pass_lap + 1, stats_service._worst_pass_gap(cr), cr.sigma_without_worst_s] if cr.one_pass_sigma else None,
                list(tri[cr.cid]) if tri.get(cr.cid) is not None else None] for cr in seeded]
        out.append({"name": "corners: seeded report", "input": {"corners": rows, "crn": crn}, "want": {"corners": table_cells(t)}})
    srep = [x for x in known.straights_report() if max(x.best_s or 0, x.median_s or 0) >= 0.05]
    n = srep[0].n_laps
    sseed = [replace(srep[0], n=n - 1, n_trap=n - 2, n_exit=n - 3), replace(srep[1], n=0, n_trap=0, n_exit=0), *srep[2:]]
    with patched(known, straights_report=sseed) as s:
        v.straights.refresh(s, "kmh", "km/h")
        t = v.straights.table
        rows = [{"n": x.ring_cid, "cells": [t.item(r, c).text() for c in range(t.columnCount())]} for r, x in enumerate(sseed)]
        out.append({"name": "straights: seeded report", "input": {"straights": rows,
                    "str": [[x.n, x.n_laps, x.n_trap if x.n_trap is not None else 0, x.n_exit] for x in sseed]},
                    "want": {"straights": table_cells(t)}})
    return out


def main(out_path):
    from studio.dev._jail import divert_app_support
    divert_app_support("pacer-web-hovers-")
    from PySide6.QtWidgets import QApplication
    _app = QApplication.instance() or QApplication([])  # noqa: F841  (the card is a widget)
    bases, tables, tiles, cells, heads = {}, {}, {}, {}, {}

    def one(name, s):
        # the GPS-derived meter, as the gate's web sessions have (dump_gmeter.per_lap_cells)
        s._build_gmeter(None, None, None)
        s.driving.invalidate()
        s.stats.invalidate()
        bases[name] = s
        tip = trust_tip(s)
        with patched(s, rotation_cross=None):
            no_gyro = trust_tip(s)
        from studio.stats_panel import StatsView
        v = StatsView(s)
        v.refresh()
        tables[name] = table_tips(v)
        tiles[name] = tile_tips(v)
        cells[name] = cell_tips(v)
        heads[name] = moment_head(v.moments)
        return {"tip": tip, "noGyro": no_gyro}

    with tempfile.TemporaryDirectory() as tmp:
        sessions = dt.load_sessions(tmp, one)
        cases = trust_cases(bases["known"])
        plc = per_lap_cases(bases["known"])
        tpc = tile_prov_cases(bases["known"])
        tsd = tile_seeded(bases["known"])
        ccs = cell_cases(bases["known"])
        mcs = moment_cases()
        scs = sector_sets(bases)
        sccs = sector_cases(bases["known"])
        ccs += corner_cases(bases["known"])
    # the tiles' texts repeat across sessions and cases: each is stored once, in `tiles.strings`,
    # and a want holds its index there
    strings, at = [], {}

    def one_ref(t):
        if t not in at:
            at[t] = len(strings)
            strings.append(t)
        return at[t]

    def ref(want):
        return {k: one_ref(t) for k, t in want.items()}

    for name in tiles:
        tiles[name] = ref(tiles[name])
    for c in [*tpc, *tsd]:
        c["want"] = ref(c["want"])
    # the cells' texts: one list of their own, each cell its index there
    cstr, cat = [], {}

    def cref(t):
        if t not in cat:
            cat[t] = len(cstr)
            cstr.append(t)
        return cat[t]

    def crefs(tbls):
        return {k: [[cref(t) for t in row] for row in rows] for k, rows in tbls.items()}
    cref("")
    for name in cells:
        cells[name] = crefs(cells[name])
    for c in [*ccs, *mcs, *sccs, *(x for sets in scs.values() for x in sets)]:
        c["want"] = crefs(c["want"])
    with open(out_path, "w") as f:
        json.dump({"generator": "web/src/analysis/dump_hovers.py", "trust": {"sessions": sessions, "cases": cases},
                   "tables": {"sessions": tables, "perLapCases": plc},
                   "tiles": {"sessions": tiles, "provCases": tpc, "seeded": tsd, "strings": strings},
                   "cells": {"sessions": cells, "cases": ccs, "moments": mcs, "heads": heads,
                             "sectors": scs, "sectorCases": sccs, "strings": cstr}},
                  f, separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): {len(sessions)} sessions, {len(cases)} trust cases")


def real_of(s):
    """For `dump_oracle.py --real` only: the hovers on the recording you name, as loaded."""
    from studio.stats_panel import StatsView
    v = StatsView(s)
    v.refresh()
    return {"trust": trust_tip(s), "tables": table_tips(v), "tiles": tile_tips(v), "cells": cell_tips(v),
            "sectors": sector_sets({"real": s})["real"]}   # WEB-80: SECTORS / SPLITS on line_sets' five


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "hovers.json"))
