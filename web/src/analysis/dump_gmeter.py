"""Dump the DESKTOP g-meter's answers on the demux fixtures, for web/src/analysis/gmeter_check.ts (WEB-36).

    PACER_APP_SUPPORT_JAIL=1 QT_QPA_PLATFORM=offscreen <main checkout env python> \
        web/src/analysis/dump_gmeter.py [web/src/analysis/fixtures/gmeter.json]
    ... dump_gmeter.py --stats [web/src/analysis/fixtures/stats.json]

`--stats` dumps the Stats page's CORNERS table instead (stats_corners.CornersSection.refresh's cell
texts, composed here from the same stats_service calls, Qt-free) for every synthetic case
dump_oracle.py generates in oracle.json and corners.json (its CASES and CUT_CASE, same seeds and
readers), so
check.mjs compares the web's cells to these, string for string.

The input is the committed synthetic two-chapter GoPro the demux gate already reads
(web/src/demux/fixtures/GX0*9001.MP4, video stripped; its ACCL / GRAV / CORI are synth_gopro's), so
no IMU sample is stored here: the web side reads the same files through its own demux. Five cases,
each `gmeter.compute` on that recording's own trace (Session.tt / tx / ty / tv / 3.6):

  loaded   — Session.load's own meter (two chapters, one fit each).
  onespan  — the same with segment_bounds=None: one 233 s fit, so the CORI yaw-drift windows run
             (a 116 s chapter holds two windows, under _YAW_MIN_WINDOWS).
  axis     — GRAV's elements permuted (2, 0, 1), as tests/test_gmeter.py's axis-check test does:
             REFUSED by the axis check, the meter falls back to the GPS-derived g.
  cross    — ACCL's rows reversed in time (stamps kept): the axis check passes (gravity points the
             same way throughout) and the cross-check refuses a lateral that no longer tracks the GPS.
  noimu    — accl=None: an older GoPro, the GPS-derived g.

Per case: source, the refusal clause (AxisCheck.refusal), the note a GPS meter shows (the tail of
gmeter_overlay.source_sentence), the axis and cross-check figures, the brake threshold measured on
the meter's grid (DrivingChannels.thresholds), and the series the dial reads — lateral g and the
longitudinal it shows (long_g_gps, else long_g) — every STRIDE-th sample stored as float64 plus
the sum and sum of squares of all of them. A series is not stored whole (fixture size), and its
hash would not do: the web port is not bit-exact (gmeter.ts says why), so the gate is a tolerance.
"""
import base64
import glob
import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, ROOT)
assert os.environ.get("PACER_APP_SUPPORT_JAIL") == "1", "run jailed: PACER_APP_SUPPORT_JAIL=1"

from studio import driving, gmeter, gmeter_overlay, ingest  # noqa: E402
from studio._signal import speed_long_g  # noqa: E402
from studio.session import Session  # noqa: E402

STRIDE = 10


def b64(a):
    return base64.b64encode(np.ascontiguousarray(a, dtype="<f8").tobytes()).decode()


def case_of(gm, s):
    long_shown = gm.long_g_gps if gm.long_g_gps is not None else gm.long_g
    refusal = gm.axis.refusal() if gm.axis is not None else None
    note = None
    if gm.source == "gps":
        note = gmeter_overlay.source_sentence("gps", "gps", refusal).split("\n", 1)[1]
    kmh = np.interp(gm.times, s.tt, s.tv)
    theta = driving.derive_thresholds(speed_long_g(kmh, gm.times), kmh).theta_b
    ax, cr = gm.axis, gm.cross
    return {
        "source": gm.source, "refusal": refusal, "note": note, "theta_b": float(theta),
        "axis": None if ax is None else {"n": ax.n, "tilt_deg": None if np.isnan(ax.tilt_deg) else ax.tilt_deg,
                                         "measurable": ax.measurable, "ok": ax.ok,
                                         "has_direction": ax.has_direction},
        "cross": None if cr is None else {
            "n": cr.n, "lat_corr": cr.lat_corr, "long_corr": cr.long_corr,
            "lat_rms_accl": cr.lat_rms_accl, "lat_rms_gps": cr.lat_rms_gps,
            "long_rms_accl": cr.long_rms_accl, "long_rms_gps": cr.long_rms_gps,
            "align_yaw_deg": cr.align_yaw_deg, "align_reflect": cr.align_reflect, "ok": cr.ok},
        # WEB-71: the partial-GPS coverage and every clause it prints (None on every other path)
        "coverage": coverage_of(gm.coverage),
        "n": len(gm.times), "t0": float(gm.times[0]), "t1": float(gm.times[-1]),
        "t": b64(gm.times[::STRIDE]), "lat": b64(gm.lat_g[::STRIDE]), "long": b64(long_shown[::STRIDE]),
        "sums": [float(np.sum(gm.lat_g)), float(np.sum(gm.lat_g ** 2)),
                 float(np.sum(long_shown)), float(np.sum(long_shown ** 2))],
    }


def coverage_of(c):
    if c is None:
        return None
    return {"footage_s": c.footage_s, "no_fix_share": c.no_fix_share, "moving_s": c.moving_s, "judged": c.judged,
            "explains_source": c.explains_source, "checked_over": c.checked_over(), "not_checked": c.not_checked(),
            "refusal": c.refusal(), "summary": c.summary()}


def strip_of(qt):
    """WEB-71: the loader's quality strip, whole (classes, fixes per cell) and the g-meter's share."""
    from studio import data_quality as dq
    return {"cell_s": qt.cell_s, "cls": qt.cls.tolist(), "n": qt.n.tolist(), "reports": bool(qt.reports_quality),
            "no_fix_share": float(np.mean(np.isin(qt.cls, (dq.NO_FIX, dq.POOR)))), "span_s": qt.span_s}


def main(out_path):
    fixtures = os.path.join(ROOT, "web", "src", "demux", "fixtures")
    paths = sorted(glob.glob(os.path.join(fixtures, "*.MP4")))
    s = Session.load(paths)
    r = ingest.read_recording(paths)
    accl, grav, cori = (np.asarray(a, float) for a in (r[5], r[6], r[7]))
    chs = s.chapters.chapters
    bounds = [(c.offset, chs[i + 1].offset if i + 1 < len(chs) else c.offset + 1e9)
              for i, c in enumerate(chs)]
    trace = {"gps_t": s.tt, "gps_x": s.tx, "gps_y": s.ty, "gps_speed": s.tv / 3.6, "no_fix_share": 0.0}
    grav_bad = grav.copy()
    grav_bad[:, 1:4] = grav[:, [1 + p for p in (2, 0, 1)]]
    accl_rev = accl.copy()
    accl_rev[:, 1:4] = accl[::-1, 1:4]
    cases = {
        "loaded": s._gmeter,
        "onespan": gmeter.compute(accl, grav, cori, segment_bounds=None, **trace),
        "axis": gmeter.compute(accl, grav_bad, cori, segment_bounds=bounds, **trace),
        "cross": gmeter.compute(accl_rev, grav, cori, segment_bounds=bounds, **trace),
        "noimu": gmeter.compute(None, None, None, segment_bounds=bounds, **trace),
    }
    # WEB-71: the PARTIAL-GPS path (gmeter.PARTIAL_GPS_MIN_SHARE) on the same IMU: the share forced
    # past the switch (the recording's own strip reads ~0), over the whole trace and over a trace
    # cut to its first 40 s (39 s of moving GPS: just over CROSS_CHECK_MIN_OVERLAP_S) and 30 s (under it:
    # no verdict), with the
    # accelerometer as it is and with its rows reversed (main's check refuses it: the GPS g shown).
    part = {**trace, "no_fix_share": 0.625, "footage_s": 299.5}
    keep = s.tt < s.tt[0] + 40.0
    short = {**part, "gps_t": s.tt[keep], "gps_x": s.tx[keep], "gps_y": s.ty[keep], "gps_speed": s.tv[keep] / 3.6}
    k30 = s.tt < s.tt[0] + 30.0     # ...and to 30 s: under the floor, no verdict
    shorter = {**part, "gps_t": s.tt[k30], "gps_x": s.tx[k30], "gps_y": s.ty[k30], "gps_speed": s.tv[k30] / 3.6}
    cases.update({
        "partial": gmeter.compute(accl, grav, cori, segment_bounds=bounds, **part),
        "partial-short": gmeter.compute(accl, grav, cori, segment_bounds=bounds, **short),
        "partial-cross": gmeter.compute(accl_rev, grav, cori, segment_bounds=bounds, **part),
        "partial-cross-short": gmeter.compute(accl_rev, grav, cori, segment_bounds=bounds, **shorter),
        "partial-trace": gmeter.compute(accl, grav, cori, segment_bounds=bounds, **{**shorter, "no_fix_share": None,
                                                                                     "footage_s": None}),
    })
    short_n, shorter_n = int(np.sum(keep)), int(np.sum(k30))
    out = {"generator": "web/src/analysis/dump_gmeter.py", "stride": STRIDE,
           "files": [os.path.basename(p) for p in paths], "bounds": bounds,
           "cases": {k: case_of(gm, s) for k, gm in cases.items()},
           "partial": {"no_fix_share": part["no_fix_share"], "footage_s": part["footage_s"], "short_n": short_n, "shorter_n": shorter_n},
           "strip": strip_of(s._quality_timeline),
           # WEB-39: the g-dependent Stats cells on the loaded meter's own (ACCL) grid
           "stats": {"coasting": coasting_cells(s), "grip": grip_cells(s)}}
    for k, c in out["cases"].items():
        print(f"{k}: {c['source']}, {c['n']} samples, refusal={c['refusal']!r}")
    with open(out_path, "w") as f:
        json.dump(out, f, separators=(",", ":"))
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes)")


def corner_cells(s):
    """stats_corners.CornersSection.refresh, the cell texts only (km/h, the default unit)."""
    from studio import stats as stats_service
    from studio._signal import DASH, fmt_signed
    report = s.corner_report() or []
    worst = {r.cid for r in stats_service.marked_corners(report, stats_service.CORNER_MARK_N)}

    def cell(val, f):
        return DASH if val is None else (f(val) if callable(f) else f.format(val))
    rows = []
    for cr in report:
        loss = cell(stats_service.printed_med_loss(cr), lambda v: fmt_signed(v, 2))
        if cr.cid in worst:
            loss = stats_service.CORNER_MARK + " " + loss
        rows.append({"n": cr.cid, "direction": "left" if cr.direction > 0 else "right", "cells": [
            f"C{cr.cid}", cell(cr.best_s, "{:.2f}"), cell(cr.median_s, "{:.2f}"),
            cell(stats_service.spread_shown(cr.sigma_s, cr.n), "{:.2f}"), loss,
            cell(cr.apex_best_kmh, "{:.1f}"), cell(cr.apex_median_kmh, "{:.1f}")]})
    return rows


def braking_cells(s):
    """stats_braking.BrakingSection.refresh, the cell texts only."""
    from studio import stats as stats_service
    from studio._signal import DASH, MINUS
    report = [r for r in (s.brake_report() or []) if r.n > 0]

    def cell(val, f):
        return f.format(val).replace("-", MINUS) if val is not None else DASH
    return [{"n": bc.cid, "cells": [
        f"C{bc.cid}", cell(bc.n, "{:d}"), cell(stats_service.spread_shown(bc.sigma_m, bc.n), "{:.1f}"),
        cell(bc.span_m if bc.n >= 2 else None, "{:.1f}"), cell(bc.commit_pct, "{:.0f}"),
        cell(bc.metres_later_med, "{:.1f}")]} for bc in report]


def straights_cells(s):
    """WEB-39: stats_straights.StraightsSection.refresh — the heading and the cell texts (km/h), or
    None where the section hides. Its exit-leverage note is added by stats_main (WEB-51: section_note)."""
    from studio import stats as stats_service
    from studio._signal import DASH, fmt_signed
    report = s.straights_report() or []
    full_n = len(report)
    report = [st for st in report
              if (st.n == 0 and st.n_laps) or max(st.best_s or 0.0, st.median_s or 0.0) >= 0.05]
    if not report:
        return None
    stubs = full_n - len(report)

    def cell(val, f):
        return DASH if val is None else (f(val) if callable(f) else f.format(val))
    rows = []
    for st in report:
        n_exit = st.n_exit if st.n_exit is not None else st.n
        exit_delta = st.exit_delta_kmh if n_exit >= 2 else None
        rows.append({"n": st.ring_cid, "cells": [
            st.label, cell(st.best_s, "{:.2f}"), cell(st.median_s, "{:.2f}"),
            cell(stats_service.spread_shown(st.sigma_s, st.n), "{:.2f}"),
            cell(st.trap_best_kmh, "{:.1f}"), cell(st.trap_median_kmh, "{:.1f}"),
            cell(exit_delta, lambda v: fmt_signed(v, 1))]})
    return {"heading": f"STRAIGHTS · speeds in km/h{f' · {stubs} too short to list' if stubs else ''}",
            "rows": rows}


def coasting_cells(s, report=False):
    """WEB-39: stats_coasting.CoastingSection.refresh — heading, note and the listed rows' cells, or
    None where the section hides (no corners / clean lap / g signal). `report`: one given instead of
    the Session's (coast_cases)."""
    from studio import stats_coasting as sc
    report = s.coast_report() if report is False else report
    if report is None:
        return None
    listed = [p for p in report.places if p.s_per_lap >= sc.COAST_LIST_MIN_S]
    unlisted = len(report.places) - len(listed)
    heading = (f"COASTING · {unlisted} {'place' if unlisted == 1 else 'places'} under "
               f"{sc.COAST_LIST_MIN_S:.2f} s/lap not listed" if unlisted else "COASTING")
    return {"heading": heading, "note": sc.coast_note(report), "rows": [
        {"n": p.ring_cid, "cells": [
            p.label, f"{p.s_per_lap:.2f}", f"{p.laps}/{report.n_laps}", f"{p.share * 100.0:.0f}",
            sc.COAST_LESS if not p.tied else sc.COAST_TOP if report.lead_separable else sc.COAST_TIED]}
        for p in listed]}


def grip_cells(s):
    """WEB-39: the CORNERS table's eighth column, "Grip (est)" — stats_corners' cell over
    Session.corner_report's grip_median, one per corner in track order."""
    from studio._signal import DASH
    return [DASH if cr.grip_median is None else f"{cr.grip_median * 100.0:.0f}"
            for cr in (s.corner_report() or [])]


def coast_cases():
    """WEB-39: stats.coast_report on seeded matrices (the synthetic sessions do not coast, so the
    ranking, the sign-flip ties and every note form are compared here), and coast_seconds_by_piece
    on seeded spans."""
    from studio import stats
    rng = np.random.default_rng(39)
    cases = []

    def add(cids, m):
        m = np.round(np.asarray(m, float), 4)
        cases.append({"cids": cids, "rows": m.tolist(),
                      "want": coasting_cells(None, stats.coast_report(cids, m.tolist()))})
    base = rng.uniform(0.0, 0.3, size=(9, 7))
    lead = base.copy()
    lead[:, 3] += 1.2
    add([1, 2, 3], lead)                                        # one leader, separable
    tie = base.copy()
    tie[:, 3] += 0.5
    tie[:, 5] += 0.5 + rng.normal(0, 0.2, 9)
    add([1, 2, 3], tie)                                         # tied at the top
    one = np.zeros((4, 7))
    one[:, 2] = rng.uniform(0.3, 0.6, 4)
    add([1, 2, 3], one)                                         # one place only
    add([1, 2, 3], np.where(base > 0.29, 0.01, 0.0))            # too little to list
    add([4, 7], rng.uniform(0.0, 1.0, size=(1, 5)))            # one lap
    add([1, 2, 3, 4, 5], rng.uniform(0.2, 0.25, size=(5, 11)))  # tied, "and N more"
    add([1, 2, 3, 4, 5], rng.uniform(0.0, 0.2, size=(12, 11)) * (rng.uniform(size=(12, 11)) > 0.4))
    dist = np.cumsum(rng.uniform(0.5, 1.5, 400))
    elapsed = np.cumsum(rng.uniform(0.04, 0.06, 400))
    spans = []
    for a in sorted(rng.uniform(0, dist[-1], 12)):
        spans.append(type("Span", (), {"start_dist": float(a), "end_dist": float(a + rng.uniform(2, 60))}))
    edges = [0.0, *sorted(rng.uniform(0, dist[-1], 6).tolist()), float(dist[-1])]
    pieces = {"dist": dist.tolist(), "elapsed": elapsed.tolist(), "edges": edges,
              "spans": [[sp.start_dist, sp.end_dist] for sp in spans],
              "want": stats.coast_seconds_by_piece(spans, edges, dist, elapsed).tolist()}
    return {"reports": cases, "pieces": pieces}


def corner_grid_cells(s):
    """WEB-38: stats_panel.StatsView._refresh_corner_grid, the cell texts, heat levels and muted
    flags only (CORNERS BY LAP). None where the page hides the grid."""
    from studio import stats as stats_service
    from studio._signal import DASH, fmt_time
    m = s.corner_matrix()
    if m is None:
        return None
    best = s.best_lap_id() if s.timing_verified else None
    d = stats_service.MATRIX_DECIMALS
    rows = []
    for r, lap_id in enumerate(m.lap_ids):
        cells, heat, muted, complete = [], [], [], True
        for c in range(len(m.cids)):
            val = m.cells[r][c]
            text = DASH if val is None else f"{val:.{d}f}"
            if val is None:
                complete = False
            elif m.resolved[r][c] and m.medians[c] is not None and m.is_behind(r, c):
                text = "\u25bc " + text
            cells.append(text)
            heat.append(m.heat(r, c))
            muted.append(val is not None and not m.resolved[r][c])
        lt = s.lap_time(lap_id) if complete else None
        rows.append({"n": lap_id + 1, "cells": [f"{'★ ' if lap_id == best else ''}{lap_id + 1}",
                                                fmt_time(lt) if lt is not None else DASH, *cells],
                     "heat": heat, "muted": muted})
    return {"columns": ["Lap", "Lap time", *[f"C{c}" for c in m.cids]], "rows": rows}


def per_lap_cells(s, gps_only=False):
    """WEB-38: stats_panel.StatsView._refresh_lap_table, the cell texts only (km/h). `gps_only`: the
    meter rebuilt without the IMU first — the synthetic gate's web sessions are built from fixes
    alone (dump_oracle.raw_of), so their g is the GPS-derived meter and this is its desktop twin."""
    if gps_only:
        s._build_gmeter(None, None, None)
        s.stats.invalidate()
    from studio import data_quality
    from studio._signal import DASH, best_lap_mark_ids, fmt_time
    rows = s.stats.lap_stats()
    best = s.best_lap_id() if s.timing_verified else None
    warned = data_quality.lap_warnings(s)
    starred = best_lap_mark_ids({r.idx: r.time for r in rows}, best, set(warned))

    def num(v, f):
        return f.format(v) if v is not None else DASH
    return [{"n": r.idx + 1, "cells": [
        f"{'★ ' if r.idx in starred else ''}{r.idx + 1}{' ⚠' if r.idx in warned else ''}", fmt_time(r.time),
        num(r.vmax_kmh, "{:.1f}"), num(r.avg_kmh, "{:.1f}"), num(r.vmin_kmh, "{:.1f}"),
        num(r.peak_lat_g, "{:.2f}"), num(r.peak_brake_g, "{:.2f}"), num(r.brake_s, "{:.1f}"),
        num(r.coast_s, "{:.1f}")]} for r in rows]


def pace_cells(s):
    """WEB-47: stats_panel.StatsView.refresh's PACE tiles, (caption, value) in the grid's order, and
    the section heading — composed from the same stats_service calls, Qt-free (the sparkline is not)."""
    from studio import stats as stats_service
    from studio._signal import DASH, fmt_time
    st = s.stats
    figs = stats_service.pace_figures(st)
    pace = figs.pace
    tiles = {}
    if pace is not None:
        tiles["best"] = ["best lap", fmt_time(pace.best)]
        tiles["median"] = [f"median · {pace.n} clean lap{'' if pace.n == 1 else 's'}", fmt_time(pace.median)]
        tiles["sigma"] = [stats_service.sigma_caption(pace.middle_half),
                          f"{figs.sigma:.2f} s" if figs.sigma is not None else DASH]
        tiles["race"] = [stats_service.RACE_PACE_CAPTION,
                         fmt_time(figs.race_pace) if figs.race_pace is not None else DASH]
        verdict = stats_service.trend_verdict(figs.trend)
        tiles["trend"] = (["trend", DASH] if verdict is None
                          else [f"trend · {verdict}", stats_service.fmt_trend(figs.trend)])
    else:
        tiles = {"best": ["best lap", DASH], "median": ["median lap", DASH],
                 "sigma": [stats_service.SIGMA_CAPTION, DASH],
                 "race": [stats_service.RACE_PACE_CAPTION, DASH], "trend": ["trend", DASH]}
    whole = figs.why.get(stats_service.BEST)
    heading = "PACE" if whole is None else f"PACE · {whole.caption}"
    if whole is None:   # set_shortfall(on_face=True): a dashed tile's caption says what it needs
        for key, why_key in (("best", stats_service.BEST), ("median", stats_service.MEDIAN),
                             ("sigma", stats_service.SIGMA), ("race", stats_service.RACE_PACE),
                             ("trend", stats_service.TREND)):
            why = figs.why.get(why_key)
            if why is not None:
                tiles[key][0] = stats_service.blank_caption(tiles[key][0], why)
    rolling = stats_service.rolling_shown(s.best_rolling_lap(), figs)
    best = pace.best if pace is not None else None
    estimated = bool(s.timing_quality.media_clock)
    caption = stats_service.rolling_caption(rolling, best, estimated)
    short = figs.why.get(stats_service.ROLLING)
    if short is not None:
        caption = stats_service.blank_caption(stats_service.ROLLING_CAPTION, short)
    tiles["rolling"] = [caption, fmt_time(rolling) if rolling is not None else DASH]
    return {"heading": heading, "rows": [{"caption": tiles[k][0], "value": tiles[k][1]}
                                         for k in ("best", "median", "race", "rolling", "sigma", "trend")]}


def section_note(s, which):
    """WEB-51: the note under CORNERS or STRAIGHTS — the real section's refresh on an offscreen
    widget (km/h, the default unit), its note's text; None where the note is hidden."""
    from PySide6.QtWidgets import QApplication

    from studio import units
    from studio.stats_corners import CornersSection
    from studio.stats_straights import StraightsSection
    _app = QApplication.instance() or QApplication([])
    sec = (CornersSection if which == "corners" else StraightsSection)(lambda _cid: None)
    sec.refresh(s, units.KMH, "km/h")
    return sec.note.text() if not sec.note.isHidden() else None


def corners_note_cases(s):
    """WEB-51: the CORNERS note's branches the synthetic sessions never reach — laps left out, a
    corner no lap matched, every cell a dash, a Coaching ranking measured from the best lap with
    more ranked and unranked rows, none at all, no ideal lap — each the real section's _note_text
    on `s`'s own report and ranking with fields replaced, beside the statsTables.cornersNote input
    that states the same. The session object is a stub carrying only what _note_text reads."""
    from dataclasses import replace

    from PySide6.QtWidgets import QApplication

    from studio import coaching
    from studio import stats as stats_service
    from studio.stats_corners import CornersSection
    _app = QApplication.instance() or QApplication([])
    sec = CornersSection(lambda _cid: None)
    base = s.corner_report()
    opps0 = s.coaching_opportunities()

    class Stub:
        def __init__(self, opps, gap):
            self.coaching_opportunities = lambda: opps
            if gap:
                self.ideal_total = lambda: 44.0
                self.best_lap_id = lambda: 0
                self.lap_time = lambda _i: 44.0 + gap
                self.ideal_donor_lap_id = lambda: None

    def untimed(r):
        return replace(r, n=0, best_s=None, median_s=None, sigma_s=None, median_loss_s=None,
                       middle_half_s=None)

    def ranked_rows(k, sized=False):
        """`opps0`'s rows, the first `k` ranked (one_off_s 0 unless `sized`), the rest abstained."""
        rows = []
        for j, r in enumerate(opps0.rows):
            ev = replace(r.evidence, abstain="" if j < k else coaching.ABSTAIN_SPREAD,
                         one_off_s=(0.05 if sized and j == 0 else 0.0))
            rows.append(replace(r, evidence=ev, time_lost=0.04 + 0.03 * (len(opps0.rows) - j)))
        return replace(opps0, rows=rows)

    def case(name, report, opps, gap):
        stub = Stub(opps, gap)
        want = sec._note_text(stub, report)
        g = coaching.ideal_gap_s(stub)
        return {"name": name, "input": {
            "rows": [{"cid": r.cid, "n": r.n, "nLaps": r.n_laps, "loss": stats_service.printed_med_loss(r),
                      "half": r.middle_half_s} for r in report],
            "opps": None if opps is None else {"enough": opps.enough, "nLaps": opps.n_laps, "rows": [
                {"cid": r.cid, "timeLost": r.time_lost,
                 "evidence": {"abstain": r.evidence.abstain, "oneOffS": r.evidence.one_off_s}} for r in opps.rows]},
            "gapMs": None if g is None else g.ms}, "want": want}
    one_out = [replace(r, n=r.n - 1) if k == 0 else r for k, r in enumerate(base)]
    many_out = [untimed(r) if k == 2 else replace(r, n=r.n - 2) if k == 4 else r for k, r in enumerate(base)]
    two_untimed = [untimed(r) if k in (1, 5) else r for k, r in enumerate(base)]
    dashes = [replace(r, n=1, middle_half_s=None) for r in base]
    none = replace(opps0, enough=False, rows=[])
    return [
        case("one left out, sized", one_out, ranked_rows(1, sized=True), 0.123),
        case("left out + one untimed, five ranked", many_out, ranked_rows(5), 0.0896),
        case("two untimed, four ranked, one unranked", two_untimed,
             replace(ranked_rows(4), rows=ranked_rows(4).rows[:5]), None),
        case("every cell a dash, nothing ranked", dashes, none, None),
        case("two ranked, a half-ms gap", base, ranked_rows(2), 0.125),
        case("no ranking at all", base, None, 0.31),
    ]


def straights_note_cases(s):
    """WEB-51: the STRAIGHTS note's branches (the synthetic straights are all level, so the sessions
    reach only its empty state) — each the real section's _note_text on `s`'s own straights report,
    ideal-lap composite and Coaching ranking with fields replaced: a straight made slower than its
    best, the IDEAL LAP's give-back planted on another straight's donor, the Coaching lead moved or
    tied, none at all, an estimated clock. Beside each, the statsTables.straightsNote input."""
    from dataclasses import replace
    from types import SimpleNamespace

    from PySide6.QtWidgets import QApplication

    from studio import units
    from studio.stats_straights import StraightsSection
    _app = QApplication.instance() or QApplication([])
    sec = StraightsSection(lambda _cid: None)
    base = [st for st in s.straights_report()
            if (st.n == 0 and st.n_laps) or max(st.best_s or 0.0, st.median_s or 0.0) >= 0.05]
    sb0 = s.ideal_segment_bests()
    best = s.best_lap_id()
    opps0 = s.coaching_opportunities()

    def slower(report, by):
        """`report` with straight k's median `by[k][0]` s over its best and its exit Δ `by[k][1]`."""
        out = []
        for st in report:
            if st.index in by:
                spread, delta = by[st.index]
                st = replace(st, median_s=st.best_s + spread, exit_delta_kmh=delta,
                             leverage=max(0.0, -delta) * spread)
            out.append(st)
        return out

    def gave_back(js):
        """sb0 with the best lap 0.1 s off the donor on each piece in `js`, and the donor 0.2 s
        slower than the best lap on the piece before it: its net lead across the three is gone."""
        t = np.array(sb0.times, float)
        a = sb0.lap_ids.index(best)
        for j in js:
            b = sb0.lap_ids.index(sb0.donors[j])
            t[a, j] = sb0.bests[j] + 0.1
            t[b, j - 1] = t[a, j - 1] + 0.2
            if j + 1 < t.shape[1]:
                t[b, j + 1] = t[a, j + 1]
        ones = np.ones_like(sb0.admitted, bool)
        return replace(sb0, times=t, admitted=ones, resolved=ones)

    def tied():
        """opps0 with C3 ranked 0.01 s under the lead C5, both spreads wide: lead_ties names both."""
        rows = []
        for r in opps0.rows:
            if r.cid in (5, 3):
                r = replace(r, time_lost=0.093 if r.cid == 5 else 0.083,
                            evidence=replace(r.evidence, abstain="", iqr=0.2))
            rows.append(r)
        return replace(opps0, rows=sorted(rows, key=lambda r: (bool(r.evidence.abstain), -r.time_lost)))

    def case(name, report, sb=None, opps=opps0, estimated=False):
        sb = sb or sb0
        stub = SimpleNamespace(ideal_segment_bests=lambda: sb, best_lap_id=lambda: best,
                               coaching_opportunities=lambda: opps,
                               timing_quality=SimpleNamespace(media_clock=estimated))
        want = sec._note_text(stub, report, units.KMH, "km/h")

        def ev(e):
            return {"nLaps": e.n_laps, "reachLaps": e.reach_laps, "reach": e.reach, "iqr": e.iqr,
                    "abstain": e.abstain, "oneOffS": e.one_off_s}
        return {"name": name, "input": {
            "report": [{"index": st.index, "label": st.label, "ring": st.ring_cid, "best": st.best_s,
                        "med": st.median_s, "delta": st.exit_delta_kmh, "leverage": st.leverage}
                       for st in report],
            "sb": {"cids": list(sb.cids), "lapIds": list(sb.lap_ids),
                   "times": np.asarray(sb.times, float).tolist(),
                   "admitted": np.asarray(sb.admitted, bool).tolist(),
                   "resolved": np.asarray(sb.resolved, bool).tolist(),
                   "bests": [float(v) for v in sb.bests], "donors": list(sb.donors)},
            "best": best, "estimated": estimated,
            "opps": None if opps is None else {"enough": opps.enough, "nLaps": opps.n_laps, "rows": [
                {"cid": r.cid, "timeLost": r.time_lost, "evidence": ev(r.evidence)} for r in opps.rows]}},
            "want": want}
    # straight k is partition piece 2k; on the known session C5 leads Coaching, and pieces 2, 12
    # and 14 (C1 → C2, C6 → C7, C7 → S/F) are donated by laps other than the best.
    return [
        case("Coaching starts there", slower(base, {5: (0.12, -2.85)})),
        case("Coaching starts elsewhere", slower(base, {3: (0.15, -1.9)})),
        case("Coaching's tie includes it", slower(base, {3: (0.15, -1.9)}), opps=tied()),
        case("no Coaching ranking", slower(base, {3: (0.15, -1.9)}), opps=None),
        case("one given back above it", slower(base, {1: (0.2, -2.0), 5: (0.12, -2.85)}), sb=gave_back([2])),
        case("two given back above it", slower(base, {1: (0.2, -2.0), 6: (0.3, -1.5), 5: (0.12, -2.85)}),
             sb=gave_back([2, 12])),
        case("only one, given back", slower(base, {1: (0.2, -2.0)}), sb=gave_back([2])),
        case("three, all given back", slower(base, {1: (0.2, -2.0), 6: (0.3, -1.5), 7: (0.25, -1.0)}),
             sb=gave_back([2, 12, 14])),
        case("estimated clock: 0.12 s is level", slower(base, {5: (0.12, -2.85), 3: (0.16, -0.5)}), estimated=True),
        case("estimated clock: 0.149 s level, 0.151 s not", slower(base, {5: (0.1494, -2.85), 3: (0.1506, -0.5)}),
             estimated=True),
    ]


QBAR_WIDTHS = (300, 101, 1385)


def qbar_of(tl, t0, t1, widths=QBAR_WIDTHS):
    """WEB-82: the desktop's GPS quality bar as video_view._QualityStrip computes it — its own runs()
    and describe_at() on the strip (at the first width) (unbound, on a stand-in for the widget whose slider spans [t0, t1]
    over `span` px of travel from x0 = 0), and the resting tooltip _refresh_tooltip sets. The hover
    prints the cells' own seconds (`_footage` None): the web's bar is on the footage clock (WEB-82.2)."""
    from types import SimpleNamespace

    from studio.video_view import _QualityStrip
    out = {"t0": t0, "t1": t1, "cellS": tl.cell_s, "cls": tl.cls.tolist(), "n": tl.n.tolist(),
           "drop": tl.dropped.tolist(), "dop": [None if not np.isfinite(v) else float(v) for v in tl.dop],
           "reports": bool(tl.reports_quality), "summary": tl.summary(), "widths": {}}
    tips = []
    fake = SimpleNamespace(_timeline=tl, _footage=None, _span_s=lambda: (t0, t1),
                           setToolTip=tips.append, setAccessibleDescription=lambda _t: None)
    _QualityStrip._refresh_tooltip(fake)
    out["rest"] = tips[-1]
    for span in widths:
        fake._slider = SimpleNamespace(_travel=lambda span=span: (0, span, 0))
        runs = _QualityStrip.runs(fake)
        # the hover at the first width only: every run's first and last pixel and every 23rd
        px = sorted({0, span - 1, *range(0, span, 23), *(x for x, _w, _c in runs), *(x + w - 1 for x, w, _c in runs)})
        out["widths"][str(span)] = {"runs": [list(r) for r in runs],
                                    "hover": [[x, _QualityStrip.describe_at(fake, x)] for x in px] if span == widths[0] else []}
    return out


def qbar_cases():
    """WEB-82: seeded strips the four sessions do not reach — all good, one hole, holes at both ends,
    every class side by side, a strip shorter and longer than the bar, three chapters (whole and lap
    A's window), a GPS5 stream, a two-hour strip of 1.25 s cells."""
    from studio import data_quality as dq

    def tl(cls, cell=1.0, n=None, dropped=None, dop=None, reports=True):
        cls = np.asarray(cls, np.int8)
        n = np.asarray(n if n is not None else [0 if c == dq.NO_FIX else 10 for c in cls], np.int32)
        dropped = np.asarray(dropped if dropped is not None else
                             [10 if c == dq.POOR else 3 if c == dq.MODERATE else 0 for c in cls], np.int32)
        dop = np.asarray(dop if dop is not None else
                         [np.nan if c in (dq.POOR, dq.NO_FIX) else 6.25 if c == dq.MODERATE else 1.35 for c in cls], float)
        return dq.QualityTimeline(cell_s=cell, cls=cls, n=n, dropped=dropped, dop=dop, reports_quality=reports)
    G, M, P, N, U = dq.GOOD, dq.MODERATE, dq.POOR, dq.NO_FIX, dq.UNREPORTED
    cases = []

    def add(name, t, t0, t1):
        cases.append({"name": name, **qbar_of(t, t0, t1)})
    add("all good", tl([G] * 60), 0.0, 60.0)
    add("one hole", tl([G] * 60).with_holes([(20.3, 21.6)]), 0.0, 60.0)
    add("holes at both ends", tl([G] * 60).with_holes([(0.0, 2.5), (57.2, 60.0)]), 0.0, 60.0)
    add("adjacent classes", tl([G, M, P, N, G, P, M, N, N, G, G, M] * 5), 0.0, 60.0)
    add("strip shorter than the video", tl([G] * 30 + [M] * 10 + [G] * 20), 0.0, 90.0)
    add("strip longer than the video", tl([G] * 30 + [P] * 10 + [G] * 20), 0.0, 40.0)
    three = tl([G] * 150 + [M] * 5 + [G] * 100 + [N] * 3 + [G] * 142).with_holes([(301.5, 302.25)])
    add("three chapters", three, 0.0, 400.0)
    add("three chapters, lap A's window", three, 137.2, 201.9)
    add("GPS5: not reported", tl([U] * 50 + [N] * 4 + [U] * 6, dop=[np.nan] * 60, dropped=[0] * 60, reports=False), 0.0, 60.0)
    add("two hours: 1.25 s cells", tl(([G] * 900 + [M] * 20 + [P] * 3 + [G] * 277) * 6, cell=1.25), 0.0, 9000.0)
    return cases


# WEB-85: the lap ruler on the seek bar. The travel widths, and the handle the bracket must clear:
# the web's seek head (app.css .seek-head, 14 px) in place of the desktop's themed 24 px handle.
RULER_WIDTHS = (300, 101, 1385)
RULER_HANDLE = 14


def ruler_of(laps, verified, warned, best, hi_s, comparing=False, widths=RULER_WIDTHS, notes=()):
    """WEB-85: the desktop's lap ruler (video_view._LapRulerSlider) for the seek bar over [0, hi_s].

    `laps` is [(lap id, start s, end s, lap time s)] for the VALID laps, on the bar's own clock (the
    web's chained media seconds, WEB-85.2). The segments come from the REAL CentralView._push_lap_ruler
    (on stand-ins for the video, the table and the session), its marks and words from the REAL
    LapTable.ruler_marks / star_words / slow_note_text over _signal.best_lap_mark_ids and `notes` (the
    slow-lap notes, story.SlowLapNote, held as LapTable._read_slow_notes holds them: WEB-90); the ticks, segments and tooltip go through the REAL VideoView._apply_lap_ticks
    (a compare clears them, set_span_note words it), and the plan, marks, tooltip and hovers are the
    REAL _LapRulerSlider.tick_plan / mark_plan / _refresh_tooltip / segment_at, unbound, on a stand-in
    slider whose handle travels `span` px from x0 = 0 by the REAL QStyle.sliderPositionFromValue.
    `font` records the mark font's metrics mark_plan read (the ▼'s and ★'s advance, the line height):
    the web's markPlan is compared on these, its own canvas measuring the same three on the page."""
    from types import SimpleNamespace

    from PySide6.QtGui import QFontMetrics
    from PySide6.QtWidgets import QApplication, QStyle

    from studio import theme
    from studio._signal import best_lap_mark_ids
    from studio.central_view import CentralView
    from studio.lap_table import LapTable
    from studio.video_view import VideoView, _LapRulerSlider
    _app = QApplication.instance() or QApplication([])
    ids = [lid for lid, *_ in laps]
    win = {lid: (a, b) for lid, a, b, _t in laps}
    times = {lid: t for lid, _a, _b, t in laps}
    best_id = best if verified else None
    table = SimpleNamespace(_slow_notes={n.lap_id: n for n in notes if n.lap_id not in set(warned)}, _best_lap_id=best_id,
                            _best_mark_ids=best_lap_mark_ids(times, best_id, set(warned)))
    table.ruler_marks = lambda: LapTable.ruler_marks(table)
    table._cue = lambda lid: LapTable._cue(table, lid)
    table.star_words = lambda lid: LapTable.star_words(table, lid)
    table.slow_note_text = lambda lid: LapTable.slow_note_text(table, lid)
    got = {}
    video = SimpleNamespace(set_lap_ticks=lambda b: got.__setitem__("bounds", b),
                            set_lap_segments=lambda s: got.__setitem__("segments", s),
                            set_quality_timeline=lambda *_a: None)
    session = SimpleNamespace(valid_lap_ids=lambda: ids, lap_window=win.get, lap_time=times.get,
                              timing_verified=verified, quality_timeline=None)
    CentralView._push_lap_ruler(SimpleNamespace(video=video, table=table, session=session, _footage_time=None))
    lo, hi = 0, int(round(hi_s * 1000))
    tips = []
    f = SimpleNamespace(_lap_ticks=[], _segments=[], _span_note="", _mark_font=theme.ui_font(theme.CAPTION, theme.W_SEMIBOLD),
                        minimum=lambda: lo, maximum=lambda: hi, setToolTip=tips.append,
                        toolTip=lambda: tips[-1] if tips else "")
    f.set_lap_ticks = lambda v: (setattr(f, "_lap_ticks", sorted({int(x) for x in v})), _LapRulerSlider._refresh_tooltip(f))
    f.set_lap_segments = lambda s: setattr(f, "_segments", sorted(s))
    f.set_span_note = lambda n: _LapRulerSlider.set_span_note(f, n)
    for k in ("_MIN_PITCH", "_MAJOR_EVERY", "_STEPS"):   # the class's own constants
        setattr(f, k, getattr(_LapRulerSlider, k))
    f._tick_xs = lambda: _LapRulerSlider._tick_xs(f)
    f.tick_plan = lambda: _LapRulerSlider.tick_plan(f)
    f._refresh_tooltip = lambda: _LapRulerSlider._refresh_tooltip(f)
    f._mark_rect = lambda x, g, cy=None: _LapRulerSlider._mark_rect(f, x, g, cy)
    f._groove_rect = lambda: SimpleNamespace(center=lambda: SimpleNamespace(y=lambda: 13))
    view = SimpleNamespace(slider=f, _lap_boundaries_s=got["bounds"], _lap_segments=got["segments"],
                           _panes_mounted=lambda: comparing)
    if comparing:   # _enter_compare's order: the span note, then the ruler cleared
        f.set_span_note("this bar spans the compared lap, not the whole session")
    out = {"hi": hi, "verified": verified, "comparing": comparing, "handle": RULER_HANDLE, "laps": [list(x) for x in laps],
           "best": best, "warned": sorted(warned), "widths": {}}
    fm = QFontMetrics(f._mark_font)
    out["font"] = {"down": fm.horizontalAdvance("▼"), "star": fm.horizontalAdvance("★"), "h": fm.height()}
    for span in widths:
        f._travel = lambda span=span: (0, span, RULER_HANDLE)
        f._x_for = lambda v, span=span: QStyle.sliderPositionFromValue(lo, hi, min(max(int(v), lo), hi), span, False)
        f.value = lambda: lo
        VideoView._apply_lap_ticks(view)
        if span == widths[0]:
            out["segments"] = [list(s) for s in f._segments]
            out["ticks"] = list(f._lap_ticks)
        # the playhead in the middle of every lap, on its start, and at the bar's two ends
        values = sorted({lo, hi, *(int(round(1000 * (a + b) / 2)) for _l, a, b, _t in laps),
                         *(int(round(1000 * a)) for _l, a, _b, _t in laps)})
        plans = []
        for v in values:
            f.value = lambda v=v: v
            p = _LapRulerSlider.tick_plan(f)
            plans.append([v, p["current"] and list(p["current"])])
        f.value = lambda: lo
        p = _LapRulerSlider.tick_plan(f)
        _LapRulerSlider._refresh_tooltip(f)
        px = sorted({0, span - 1, *range(0, span, 23)}) if span == widths[0] else []
        hover = []
        for x in px:
            seg = _LapRulerSlider.segment_at(f, x)
            hover.append([x, f"{seg[3]}\n{f.toolTip()}" if seg is not None else f.toolTip()])
        out["widths"][str(span)] = {"step": p["step"], "minor": p["minor"], "major": p["major"], "bracketable": p["bracketable"],
                                    "current": plans, "marks": [list(m) for m in _LapRulerSlider.mark_plan(f)],
                                    "rest": f.toolTip(), "hover": hover}
    return out


def ruler_session(sess):
    """WEB-85: the ruler of a loaded session: its valid laps' windows on the media clock (the web's bar)."""
    from studio import data_quality
    laps = []
    for lid in sess.valid_lap_ids():
        a, b = sess.lap_window(lid)
        laps.append((int(lid), float(sess.media_clock.to_media(a)), float(sess.media_clock.to_media(b)), float(sess.lap_time(lid))))
    hi = float(sum(c.duration for c in sess.chapters.chapters))    # the seek bar's end (qbar_of's t1)
    return ruler_of(laps, bool(sess.timing_verified), set(data_quality.lap_warnings(sess)),
                    sess.best_lap_id() if sess.timing_verified else None, hi, notes=sess.slow_lap_notes())


def ruler_cases():
    """WEB-85: seeded rulers the four sessions do not reach — one lap; 300 laps narrower than a pixel
    at 101 px; invalid and out laps (absent from the valid set) with a ⚠ lap printing the best time
    and a clean tie; a skipped chapter (no laps across a 700 s gap); provisional timing (no ★); a
    compare (the ruler cleared, the span note); a session past 524.287 s (Qt's float branch) and one
    shorter than the bar's travel (Qt's exact branch)."""
    def laps_of(starts_times, first_id=0):
        return [(first_id + k, a, a + t, t) for k, (a, t) in enumerate(starts_times)]
    cases = []

    def add(name, laps, hi, verified=True, warned=(), best=None, comparing=False, notes=()):
        if best is None and laps:
            best = min(laps, key=lambda x: x[3])[0]
        cases.append({"name": name, **ruler_of(laps, verified, set(warned), best, hi, comparing=comparing, notes=notes)})

    def note(lap, category, *cids):
        """WEB-90: a slow-lap note as story.slow_lap_notes builds it — `category` with its culprit
        corners (one, two, over the lap: a cue) or none (partial / spread: no cue); the REAL
        culprit_cue and row_text word it."""
        from studio import story
        cs = tuple(story.CornerLoss(cid=c, loss_s=0.41 + 0.1 * k, typical_s=6.0, step_s=0.3) for k, c in enumerate(cids))
        named = cs if category in (story.OVER_LAP, story.ONE, story.TWO, story.PARTIAL) else ()
        return story.SlowLapNote(lap_id=lap, first_lap=lap == 0, after_gap=None, after_reason=None, gap_to_best_s=None,
                                 excess_s=0.73, category=category, corners=named, also=(), unmeasured=(), caveat=(),
                                 rule="", text="")
    add("one lap", laps_of([(12.25, 61.402)]), 80.0)
    add("300 laps narrower than a pixel", laps_of([(3.0 + 2.01 * k, 2.0 + 0.001 * (k % 7)) for k in range(300)]), 610.0)
    ok = [(0, 8.1, 70.4, 62.3), (2, 140.2, 199.9, 59.7), (3, 199.9, 259.6, 59.7004), (5, 330.0, 389.7, 59.7001)]
    add("invalid and out laps, ties", ok, 420.0, warned=(5,), best=2)
    add("a skipped chapter", laps_of([(5.0 + 61.0 * k, 61.0 - 0.1 * k) for k in range(5)])
        + laps_of([(1010.0 + 60.5 * k, 60.5) for k in range(4)], 5), 1300.0)
    add("provisional timing", laps_of([(4.0 + 50.0 * k, 50.0 - k) for k in range(6)]), 320.0, verified=False)
    add("compare", laps_of([(4.0 + 50.0 * k, 50.0 - k) for k in range(6)]), 320.0, comparing=True)
    add("40 laps, 30 minutes", laps_of([(20.0 + 44.5 * k, 44.0 + 0.37 * ((k * 7) % 5)) for k in range(40)]), 1800.0)
    add("a bar shorter than its travel", laps_of([(0.02, 0.05), (0.07, 0.06)]), 0.2)
    # WEB-90: slow laps — ▼ at 1385 px, the reduced tick at 300, nothing at 101; a tick beside a ★
    # (lap 1 by lap 0) left out; a note on a ★ lap (5) wears the ★; a partial lap (8) no mark; the
    # first lap's own row text; two corners and over the lap
    from studio import story
    forty = laps_of([(20.0 + 44.5 * k, 44.0 + 0.37 * ((k * 7) % 5)) for k in range(40)])
    add("slow laps: ▼, the reduced tick, none", forty, 1800.0,
        notes=[note(1, story.ONE, 4), note(3, story.TWO, 2, 5), note(5, story.ONE, 1), note(8, story.PARTIAL, 3),
               note(17, story.OVER_LAP, 6), note(33, story.ONE, 2), note(0, story.SPREAD)])
    add("slow laps, provisional timing", laps_of([(4.0 + 50.0 * k, 50.0 - k) for k in range(6)]), 320.0, verified=False,
        notes=[note(0, story.ONE, 3), note(2, story.TWO, 1, 4)])
    add("slow laps, a ⚠ lap's note held out", ok, 420.0, warned=(5,), best=2,
        notes=[note(0, story.ONE, 2), note(5, story.ONE, 3)])
    return cases


def trust_rows(s):
    """WEB-47: the DATA TRUST card itself — stats_trust.TrustSection.refresh on an offscreen widget,
    its rows as (term, value, caveat)."""
    from PySide6.QtWidgets import QApplication

    from studio.stats_trust import TrustSection
    _app = QApplication.instance() or QApplication([])
    sec = TrustSection()
    sec.refresh(s)
    return [[t, v, bool(c)] for t, v, c in sec.card.rows()]


def strip_row(s):
    """WEB-71: what statsPace.trustRows reads off the strip (quality.ts StripRow): the holed strip's
    verdict, whether it has holes, and how many valid laps inherit a class below good / at most poor."""
    from studio import data_quality as dq
    strip = s.quality_timeline
    if not len(strip):
        return None
    lead, words, rest, tone = strip.verdict()
    cls = [q for lid in s.valid_lap_ids() if (q := s.lap_quality(lid)) is not None]
    return {"lead": lead, "words": words, "rest": rest, "tone": tone, "holes": bool(strip.holes_s),
            "degraded": sum(q < dq.GOOD for q in cls), "holed": sum(q <= dq.POOR for q in cls)}


def sync_input(s):
    """WEB-71: what statsPace.videoSync reads (stats_trust._video_sync's accessors)."""
    c = s.media_clock.without_gps_lag()
    span = getattr(getattr(s, "chapters", None), "total_duration", None)
    return {"clock": {"rate": c.rate, "offset": c.offset,
                      **({"rateFitted": c.rate_fitted, "rateSigma": c.rate_sigma} if c.rate_sigma is not None else {})},
            "applied": s.gps_lag_applied_s or 0.0, "span": span, "media": bool(s.timing_quality.media_clock)}


def sync_cases():
    """WEB-71: the Video sync row's branches the four sessions do not reach — the real
    stats_trust._video_sync on stand-in sessions (a fitted map with a measurable drift, all of it
    removed or part, no span, a refused lag, a refused fit, the media-clock fallback)."""
    from types import SimpleNamespace

    from studio import data_quality as dq
    from studio import media_clock as mc
    from studio import stats_trust as stt
    out = []

    def add(name, rate, offset, fitted, sigma, applied, span, media=False):
        clock = mc.MediaClock(rate=rate, offset=offset, rate_sigma=sigma, rate_fitted=fitted)
        if applied:
            clock = clock.with_gps_lag(applied)
        q = dq.TimingQuality(clock=dq.MEDIA_CLOCK_FALLBACK if media else dq.GPS9_TRUECLOCK)
        ses = SimpleNamespace(media_clock=clock, timing_quality=q, gps_lag_applied_s=applied or None,
                              chapters=SimpleNamespace(total_duration=span))
        row = stt.video_sync_row(ses)
        out.append({"name": name, "input": {"clock": {"rate": rate, "offset": offset,
                                                      **({"rateFitted": fitted, "rateSigma": sigma} if sigma is not None else {})},
                                            "applied": applied or 0.0, "span": span, "media": media},
                    "want": None if row is None else list(row)})
    add("measured, all removed", 1 + 26.7e-6, 0.012, 26.73e-6, 0.7e-6, 0.4764, 2684.0)
    add("measured, part removed", 1 + 20e-6, 0.012, 28e-6, 3e-6, 0.4589, 2684.0)
    add("measured, no span", 1 + 20e-6, 0.012, 28e-6, 3e-6, 0.4589, None)
    add("blurred, nothing removed", 1 + 0.2e-6, 0.01, 4e-6, 40e-6, 0.44, 420.0)
    add("blurred, no span, a leading 1", 1 + 0.04e-6, 0.01, -15e-6, 13e-6, -0.31, None)
    add("blurred, a large sigma", 1 + 0.01e-6, 0.01, -200e-6, 480e-6, 0.5, 90.0)
    add("lag refused, measured drift", 1 + 26.7e-6, 0.012, 26.73e-6, 0.7e-6, 0.0, 2684.0)
    add("lag refused, part removed", 1 + 20e-6, 0.012, 28e-6, 3e-6, 0.0, 2684.0)
    add("lag refused, blurred", 1 + 0.2e-6, 0.01, 4e-6, 40e-6, 0.0, 420.0)
    add("fit refused, lag measured", 1.0, 0.0, None, None, 0.43, 420.0)
    add("fit refused", 1.0, 0.0, None, None, 0.0, 420.0)
    add("media clock", 1.0, 0.0, None, None, 0.0, 420.0, media=True)
    add("a zero drift: never -0", 1.0 + 1e-12, 0.01, -0.01e-6, 30e-6, 0.4, 300.0)
    return out


def strip_cases():
    """WEB-71: seeded raw fixes through the loader's grading (build_quality_timeline, the gate's own
    _quality_ok on each), the ⚠ holes put in (with_holes), its verdict() and worst_between over a few
    windows — the branches the four sessions do not reach (nothing graded, no fix at all, all good,
    holes under a second / overlapping / over a poor second, cells past MAX_CELLS, an unknown span)."""
    from types import SimpleNamespace

    from studio import data_quality as dq
    from studio._signal import _quality_ok
    out = []
    wins = [(0.0, 10.0), (25.0, 26.0), (29.9, 30.1), (59.0, 70.0), (3.0, 3.0)]

    def add(name, t, fix, dop, span, holes=(), windows=wins):
        t = [float(v) for v in t]
        samples = [SimpleNamespace(lat=46.0, lon=-31.0, full_speed=10.0, fix=f, dop=d) for f, d in zip(fix, dop, strict=True)]
        rej = [not _quality_ok(x) for x in samples]
        qt = dq.build_quality_timeline(t, rej, [float(d) for d in dop], span_s=span).with_holes(holes)
        out.append({"name": name, "t": t, "fix": [255 if f < 0 else f for f in fix], "dop": [float(d) for d in dop],
                    "span": span, "holes": [list(h) for h in holes], "windows": [list(w) for w in windows],
                    "want": {"verdict": list(qt.verdict()), "cells": len(qt), "worst": [qt.worst_between(*w) for w in windows]}})
    t = np.round(np.arange(0, 62.3, 0.1), 6)
    n = len(t)
    good = ([3] * n, [1.25] * n)
    add("all good", t, *good, 62.3)
    fix = [2 if v < 8 else 3 for v in t]
    dop = [6.5 if 20 <= v < 27 else 1.25 for v in t]
    add("lead-in poor, a moderate stretch", t, fix, dop, 62.3)
    keep = [i for i, v in enumerate(t) if not (40 <= v < 41)]
    dop3 = [11.5 if 30 <= t[i] < 30.3 else 1.25 for i in keep]
    add("rejected within a second, a second with no fix", t[keep], [3] * len(keep), dop3, 62.3)
    add("GPS5: nothing graded", t, [-1] * n, [-1.0] * n, 62.3)
    add("no fixes", [], [], [], 45.0)
    add("holes: merged, under a second, over a poor second", t, fix, dop, 62.3,
        holes=((30.2, 30.75), (30.5, 34.0), (50.0, 50.4), (2.0, 5.0), (61.9, 70.0)))
    add("one short hole", t, *good, 62.3, holes=((10.1, 10.4),))
    add("holes on a GPS5 stream", t, [-1] * n, [-1.0] * n, 62.3, holes=((10.0, 20.0),))
    t2 = np.arange(0.0, 9000.0, 1.0)
    add("over two hours: 1.25 s cells", t2, [3] * len(t2), [7.5 if 100 <= v < 200 else 1.25 for v in t2], 9000.0,
        holes=((4000.0, 4001.0),), windows=[(0.0, 10.0), (99.0, 101.0), (3999.5, 4002.5)])
    add("span unknown: the last fix", t, *good, 0.0)
    t3 = np.round(np.arange(0, 60.95, 0.1), 6)
    add("fixes past the span", t3, [3] * len(t3), [11.5 if v > 60 else 1.25 for v in t3], 60.0)
    return out


def trust_cases(s):
    """WEB-47: the DATA TRUST rows the synthetic sessions never reach — laps left out (with brief
    crossings), brief crossings alone, the three ⚠ kinds over several laps, a refused accelerometer,
    no g at all — each the real card on `s` with the one accessor it reads patched, beside the
    statsPace.trustRows input that states the same session."""
    from studio import data_quality, stats_panel
    from studio import stats_trust as stt
    valid = s.valid_lap_ids()
    closed = s.lap_count() - 1
    real = data_quality.laps_by_kind

    class Axis:
        def refusal(self):
            return "its gravity axis points sideways, so its forward and lateral cannot be told apart"

        def summary(self):
            return "axis check: refused"

    def case(name, excluded=None, extra=0, kinds=None, g="gps", track=True, coverage=None, cross=None, src="gps"):
        patches = {}
        if coverage is not None or cross is not None:
            # WEB-71: the partial-GPS clauses — the coverage, the cross-check it re-took, the g shown
            patches["gmeter_coverage"] = lambda: coverage
            patches["gmeter_cross"] = lambda: cross
            patches["gmeter_source"] = lambda: src
        if excluded is not None:
            patches["excluded_lap_ids"] = lambda: sorted(excluded)
            patches["excluded_lap_reasons"] = lambda: dict(excluded)
        if extra:
            patches["lap_count"] = lambda: closed + 1 + extra
        if g == "refused":
            patches["gmeter_axis"] = lambda: Axis()
            patches["gmeter_source"] = lambda: "gps"
        if g is None:
            patches["has_gmeter"] = False
        if not track:
            patches["track_name"] = None
            patches["timing_verified"] = False
        kinds = kinds or {}
        if kinds:
            stt.data_quality.laps_by_kind = lambda _s: {k: list(kinds.get(k, [])) for k in data_quality.WARN_REASON}
        saved = {k: s.__dict__.get(k, None) for k in patches}
        cls_props = {}
        try:
            for k, v in patches.items():
                if isinstance(getattr(type(s), k, None), property):
                    cls_props[k] = getattr(type(s), k)
                    setattr(type(s), k, property(lambda _self, v=v: v))
                else:
                    setattr(s, k, v)
            rows = trust_rows(s)
            lateral = stats_panel.gps_lateral_clause(s)
            src_now = s.gmeter_source()
            axis = s.gmeter_axis()
            refused = axis.refusal() if axis is not None else None
            note = (gmeter_overlay.source_sentence("gps", "gps", refused or (coverage.refusal() if coverage is not None
                                                                              else None)).split("\n", 1)[1]
                    if src_now == "gps" else None)
            strip = strip_row(s)
        finally:
            stt.data_quality.laps_by_kind = real
            for k, prop in cls_props.items():
                setattr(type(s), k, prop)
            for k in patches:
                if k not in cls_props:
                    if saved[k] is None:
                        s.__dict__.pop(k, None)
                    else:
                        s.__dict__[k] = saved[k]
        by = {i: k for k, ids in kinds.items() for i in ids}
        word = {data_quality.WARN_DROPOUT: "dropout", data_quality.WARN_OFF_LINE: "off-line",
                data_quality.WARN_CHAPTER_GAP: "missing-chapter"}
        laps = [{"n": i + 1, "valid": i in valid, **({"excludedBy": word[by[i]]} if i in by else {})}
                for i in range(closed + extra) if i in valid or i < closed]
        return {"name": name, "input": {
            "laps": laps, "closed": closed + extra, "excluded": {str(k): v for k, v in (excluded or {}).items()},
            "trackName": "synthetic" if track else None, "provisional": not track,
            "g": None if g is None else {"source": src, **({"refusal": Axis().refusal()} if g == "refused" else {}),
                                         **({"notShown": coverage.refusal()} if coverage is not None and coverage.refusal() else {})},
            "strip": strip, "sync": sync_input(s),
            **({"coverage": {"footageS": coverage.footage_s, "noFixShare": coverage.no_fix_share, "movingS": coverage.moving_s,
                             "judged": coverage.judged, "explainsSource": coverage.explains_source}} if coverage is not None else {}),
            **({"cross": {"n": cross.n, "latCorr": cross.lat_corr, "longCorr": cross.long_corr, "latRmsAccl": cross.lat_rms_accl,
                          "latRmsGps": cross.lat_rms_gps, "longRmsAccl": cross.long_rms_accl, "longRmsGps": cross.long_rms_gps,
                          "alignYawDeg": cross.align_yaw_deg, "alignReflect": cross.align_reflect, "ok": cross.ok}}
               if cross is not None else {})},
            "want": rows, "lateral": lateral, "note": note}
    W = data_quality

    def cov(moving, judged, explains, share=0.625, footage=299.5):
        return gmeter.GpsCoverage(footage_s=footage, no_fix_share=share, moving_s=moving, judged=judged,
                                  explains_source=explains)

    def cc(r, gain, ok, gps_rms=0.4, n=46_600):
        return gmeter.CrossCheck(n=n, lat_corr=r, long_corr=0.512, lat_rms_accl=gps_rms * gain, lat_rms_gps=gps_rms,
                                 long_rms_accl=0.3, long_rms_gps=0.2, align_yaw_deg=12.0, align_reflect=False, ok=ok)
    return [
        case("partial GPS, agree, IMU shown", coverage=cov(191.3, True, False), cross=cc(0.853, 1.1335, True), src="accl"),
        case("partial GPS, agree, GPS shown", coverage=cov(39.96, True, True, share=0.875, footage=4000.0),
             cross=cc(0.91, 1.004, True), src="gps"),
        case("partial GPS, loose fit", coverage=cov(35.0, True, False, share=0.255), cross=cc(0.62, 1.0, True), src="accl"),
        case("partial GPS, unweighed", coverage=cov(60.0, True, True), cross=cc(0.8, 1.6, True, gps_rms=0.1), src="gps"),
        case("partial GPS, disagree", coverage=cov(191.3, True, False), cross=cc(0.31, 1.42, False), src="gps"),
        case("partial GPS, not checked", coverage=cov(34.97, False, True, share=0.5), cross=None, src="gps"),
        case("partial GPS, not checked, IMU shown", coverage=cov(0.0, False, False, share=0.995, footage=59.5),
             cross=None, src="accl"),
        case("left out + brief", excluded={len(valid): "open", len(valid) + 1: "band", len(valid) + 2: "band"}, extra=5),
        case("left out, one", excluded={len(valid): "stopped"}),
        case("brief only", extra=1),
        case("brief, several", extra=3),
        case("kinds", kinds={W.WARN_DROPOUT: [0], W.WARN_OFF_LINE: [2, 3, 4], W.WARN_CHAPTER_GAP: [5]}),
        case("kinds, one each", kinds={W.WARN_DROPOUT: [1, 2], W.WARN_OFF_LINE: [3], W.WARN_CHAPTER_GAP: [4, 5]}),
        case("refused accelerometer", g="refused"),
        case("no g, unknown track", g=None, track=False),
    ]


def stats_main(out_path):
    import tempfile

    sys.path.insert(0, HERE)
    import dump_oracle as do

    from studio import load
    from studio.dev import synth_gopro as sg
    out, braking, by_lap, per_lap, straights, coasting, grip = {}, {}, {}, {}, {}, {}, {}
    pace, trust, corners_note, qbar, ruler = {}, {}, {}, {}, {}
    with tempfile.TemporaryDirectory() as tmp:
        for name, args in [*do.CASES, do.CUT_CASE]:
            rec = sg.generate(os.path.join(tmp, name), **args)
            paths = list(rec.paths)
            # dump_oracle.main's readers, verbatim in effect: the damaged reader, the cut chord.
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
            sess = Session.load(paths)
            out[name] = corner_cells(sess)
            corners_note[name] = section_note(sess, "corners")
            braking[name] = braking_cells(sess)
            by_lap[name] = corner_grid_cells(sess)
            straights[name] = straights_cells(sess)
            if straights[name] is not None and (note := section_note(sess, "straights")):
                straights[name]["note"] = note
            pace[name] = pace_cells(sess)
            per_lap[name] = per_lap_cells(sess, gps_only=True)
            # after per_lap_cells: the g-meter row names the GPS meter the gate's web sessions have
            trust[name] = trust_rows(sess)
            qbar[name] = qbar_of(sess.quality_timeline, 0.0, float(sum(c.duration for c in sess.chapters.chapters)))
            for k in ("n", "drop", "dop"):   # the web reads its own; the classes are compared
                del qbar[name][k]
            ruler[name] = ruler_session(sess)
            if name == "known":
                tcases = trust_cases(sess)
                ncases = corners_note_cases(sess)
                scases = straights_note_cases(sess)
            # after per_lap_cells: the meter is the GPS one there, as on the gate's web sessions
            coasting[name] = coasting_cells(sess)
            # the grip caches (the envelope, each lap's corners) were filled on the IMU meter by
            # corner_cells above, and the gps_only rebuild keeps them: drop them first
            from studio import driving_channels
            sess.driving.invalidate()
            sess.driving._grip_env_cache = driving_channels._UNSET
            grip[name] = grip_cells(sess)
        ingest.read_recording = load.read_recording = do.READ
    with open(out_path, "w") as f:
        json.dump({"generator": "web/src/analysis/dump_gmeter.py --stats", "corners": out, "braking": braking,
                   "byLap": by_lap, "perLap": per_lap, "straights": straights, "coasting": coasting, "grip": grip,
                   "coastCases": coast_cases(), "pace": pace, "trust": trust, "trustCases": tcases,
                   "cornersNote": corners_note, "cornersNoteCases": ncases,
                   "straightsNoteCases": scases, "stripCases": strip_cases(), "syncCases": sync_cases(),
                   "qbar": qbar, "qbarCases": qbar_cases(), "ruler": ruler, "rulerCases": ruler_cases()}, f,
                  separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): "
          + ", ".join(f"{k} {len(v)} corners, {len(braking[k])} braking" for k, v in out.items()))


if __name__ == "__main__":
    if sys.argv[1:2] == ["--stats"]:
        stats_main(sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, "fixtures", "stats.json"))
    else:
        main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "gmeter.json"))
