"""WEB-65: the STINTS, MOMENTS and IDEAL LAP oracle — fixtures/stats_more.json, read by check.mjs.

Each section is the REAL desktop code on an offscreen widget, read back as text:
- STINTS: `StatsView._refresh_stints` (km/h) on the section's own widgets (heading, ReportTable,
  WrapLabel), unbound, so no whole page is built: the heading, every cell, the note; None where the
  section hides (one run or none).
- MOMENTS: `stats_moments.MomentsSection.refresh`: per shown row its label's text (the rich label
  with its tags and no-break spaces taken out: "Best lap: Lap 3 · 0:44.950"), its Jump target, the
  heading's hover (`story.moments_note(..., jump=True)`) and the caveat lines; None where hidden.
- IDEAL LAP: `stats_ideal.IdealSection.refresh`: both tiles' caption and value, whether they are
  muted, the sample line, every table cell with its ring corner and hover, the note; None where hidden.

`sessions`: every synthetic session (dump_oracle.CASES and its cut case, loaded the way
dump_quickest.py loads them). They are single-stint and tidy, so `seeded` carries the branches they
miss, through the same widgets on stand-ins whose accessors are the REAL desktop functions over
seeded inputs — `stats.stint_rows` / `stint_gap_s`, `story.session_moments` over
`stats.corner_matrix`, and a `corner_model.SegmentBests` (its bests and donors taken by
`CornerModel.segment_bests`' rule) — with the inputs written beside the answers for the web.

`real_of(s)` is the same three on a loaded recording, for `dump_oracle.py --real` only.

Run from the repo root, jailed:
  QT_QPA_PLATFORM=offscreen PACER_APP_SUPPORT_JAIL=1 .pixi/envs/default/bin/python \
      web/src/analysis/dump_stats_more.py [out.json]
"""

import html
import json
import os
import re
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_oracle as do  # noqa: E402  (puts the repo root on sys.path, asserts the jail)
import numpy as np  # noqa: E402

from studio import ingest, load, stats, story  # noqa: E402
from studio.dev import synth_gopro as sg  # noqa: E402
from studio.session import Session  # noqa: E402


def _app():
    from PySide6.QtWidgets import QApplication
    return QApplication.instance() or QApplication([])


# ---- the three sections, read off their widgets

def stints_view(st):
    from studio import units
    from studio.stats_common import ROW_HEIGHT, ReportTable, section_heading
    from studio.stats_panel import STINT_COLUMNS, StatsView
    from studio.widgets import WrapLabel
    _app()

    class _Page:   # the attributes _refresh_stints touches, as StatsView builds them
        pass
    v = _Page()
    v._stints_section = section_heading("STINTS")
    v.stints_table = ReportTable(STINT_COLUMNS, ROW_HEIGHT)
    v.stints_note = WrapLabel()
    v._fit_table = lambda _t: None
    StatsView._refresh_stints(v, st, units.KMH, "km/h")
    if v.stints_table.isHidden():
        return None
    t = v.stints_table
    return {"heading": v._stints_section.text(), "note": v.stints_note.text(),
            "rows": [[t.item(r, c).text() for c in range(t.columnCount())] for r in range(t.rowCount())]}


def _plain(rich):
    return html.unescape(re.sub(r"<[^>]+>", "", rich)).replace(" ", " ")


def moments_view(s):
    from studio.stats_moments import MomentsSection
    _app()
    sec = MomentsSection(lambda *_a: None)
    sec.refresh(s)
    if sec.body.isHidden():
        return None
    rows = []
    for i, row in enumerate(sec.rows):
        if row.isHidden():
            continue
        lap, cid = sec._targets[i]
        rows.append({"text": _plain(sec.labels[i].text()), "lapN": None if lap is None else lap + 1, "cid": cid})
    return {"note": sec.heading.toolTip(), "rows": rows,
            "caveat": sec.caveat.text().split("\n") if not sec.caveat.isHidden() else []}


def ideal_view(s):
    from studio import theme
    from studio.stats_common import RING_ROLE
    from studio.stats_ideal import IdealSection
    _app()
    sec = IdealSection(lambda _c: None)
    sec.refresh(s)
    if sec.heading.isHidden():
        return None
    t = sec.table
    rows = [] if t.isHidden() else [
        {"cells": [t.item(r, c).text() for c in range(t.columnCount())], "ring": t.item(r, 0).data(RING_ROLE),
         "tip": t.item(r, 0).toolTip()} for r in range(t.rowCount())]
    return {"tiles": [{"caption": x.caption.text(), "value": x.value.text()} for x in (sec.t_theoretical, sec.t_gap)],
            "muted": theme.PROVISIONAL_COLOR in sec.t_theoretical.value.styleSheet(),
            "sample": sec.sample.text(), "rows": rows, "note": sec.note.text()}


def session_case(s):
    return {"stints": stints_view(s.stats), "moments": moments_view(s), "ideal": ideal_view(s)}


def real_of(s):
    """For `dump_oracle.py --real` only: the three sections on the recording you name."""
    return {"sessions": {"real": session_case(s)}, "seeded": {"stints": [], "moments": [], "ideal": []}}


# ---- seeded stand-ins

class _Stats:
    def __init__(self, ids, times, starts, ends, vmins):
        self._rows = stats.stint_rows(ids, times, starts, ends, vmins=vmins)
        self._times = times

    def stints(self):
        return self._rows

    def stint_break_s(self):
        return stats.stint_gap_s(self._times)


def seeded_stints():
    out = []

    def add(name, runs, lap_s=45.0, vmin=None, gaps=None):
        """`runs`: per run its lap times; `gaps`: the unanalysed seconds before each run after the first."""
        ids, times, starts, ends = [], [], [], []
        t, lap = 0.0, 0
        for k, run in enumerate(runs):
            if k:
                t += (gaps or [300.0] * len(runs))[k - 1]
                lap += 3      # the laps the break left out
            for x in run:
                ids.append(lap)
                times.append(float(x))
                starts.append(t)
                ends.append(t + float(x))
                t += float(x)
                lap += 1
        vmins = None if vmin is None else [vmin(k) for k in range(len(ids))]
        view = stints_view(_Stats(ids, times, starts, ends, vmins))
        out.append({"name": name, "input": {"ids": ids, "times": times, "starts": starts, "ends": ends,
                                            "vmins": vmins if vmins is not None else [None] * len(ids)},
                    "view": view})

    rng = np.random.default_rng(65)
    fade = [45.0 + 0.12 * k + float(rng.normal(0, 0.05)) for k in range(9)]
    better = [45.6 - 0.08 * k + float(rng.normal(0, 0.05)) for k in range(7)]
    # Two long runs: both trends, a fading and an improving lap time; the slowest point falling in one.
    add("two runs, both trends", [fade, better], vmin=lambda k: 41.0 - (0.4 * k if k < 9 else 0.01 * k))
    # Three runs, one of two laps (σ and trends dashed) and one of four (trends dashed); no speed channel.
    add("three runs, short ones", [[44.9, 45.3], [45.1, 44.8, 45.6, 45.0], fade])
    # A flat slowest point (|slope| < 0.15 km/h per lap: an unsigned 0.00) and a flat lap time.
    add("flat", [[45.0 + 0.001 * k for k in range(7)], [45.2] * 6], vmin=lambda k: 40.0 + 0.01 * k)
    # A missing speed on some laps (nanmedian), and a break just under the threshold that does not split.
    add("partial speeds, a gap that is no break", [fade, better, fade[:3]], gaps=[300.0, 100.0],
        vmin=lambda k: None if k % 3 == 0 else 39.5 + 0.05 * k)
    # Long laps: the threshold is three median laps (2:15 here), and from an hour up h:mm:ss.
    add("long laps", [[90.0, 91.0, 89.5], [92.0, 90.5]], gaps=[400.0], vmin=lambda k: 60.0)
    add("an hour's threshold", [[1300.0, 1310.0], [1290.0, 1305.0, 1301.0]], gaps=[5000.0], vmin=lambda k: 30.0 + k)
    # One run: no section.
    add("one run", [fade])
    return out


def _tq(estimated):
    """A real TimingQuality: the media clock or GPS9's, GPS quality not low."""
    from studio import data_quality as dq
    return dq.TimingQuality(clock=dq.MEDIA_CLOCK_FALLBACK if estimated else dq.GPS9_TRUECLOCK)


class _MomentsSession:
    def __init__(self, sm, estimated):
        self._sm, self.timing_quality = sm, _tq(estimated)

    def session_moments(self):
        return self._sm


def seeded_moments():
    out = []

    def add(name, times, best=None, cells=None, resolved=None, provisional=False, estimated=False):
        ids = sorted(times)
        best = min(ids, key=lambda i: times[i]) if best is None else best
        cm = None
        cids = []
        if cells is not None:
            cids = list(range(1, len(cells[0]) + 1))
            res = resolved or [[True] * len(cids) for _ in ids]
            cm = stats.corner_matrix(ids, cids, cells, res)
        sm = story.session_moments(times, cm, best, provisional=provisional, clock_estimated=estimated)
        out.append({"name": name, "times": [[i, times[i]] for i in ids], "best": best, "provisional": provisional,
                    "estimated": estimated, "matrix": None if cm is None else
                    {"ids": list(cm.lap_ids), "cids": cids, "cells": cm.cells, "resolved": cm.resolved},
                    "view": moments_view(_MomentsSession(sm, estimated))})

    base = [45.30, 45.12, 45.05, 45.40, 45.20, 45.18, 45.90, 45.10, 45.08, 45.35, 45.22, 45.60]
    tied = dict(enumerate(base))
    tied[2], tied[8] = 45.050, 45.069     # best 45.050; lap 9 level at 0.019 s; 45.12 not (0.07)
    tied[1] = 45.120                      # exactly 0.070: not level
    grid = [[10.0 + 0.02 * ((r * 7 + c * 3) % 5) for c in range(3)] for r in range(12)]
    grid[6][1] += 0.90                    # the biggest loss
    grid[11][2] += 0.86                   # level with it at the step (0.04 apart)
    grid[3][0] += 0.70                    # behind, not level
    add("ties everywhere", tied, cells=grid)
    # More than two level stretches (id gaps cut the runs): "No single best 5-lap run … +1 more".
    many = {i: 45.0 + 0.01 * (i % 3) for i in [*range(0, 6), *range(10, 16), *range(20, 26), *range(30, 36)]}
    many[31] = 44.9
    add("no single best run", many)
    # Two stretches: the best window's own wider span, then another level one.
    two = {i: 45.0 + (0.5 if 7 <= i <= 9 else 0.01 * (i % 2)) for i in range(18)}
    add("two stretches", two)
    # The estimated clock: 0.149 level, 0.150 not; the caveat line.
    est = {i: 46.0 + 0.3 * (i % 4) for i in range(8)}
    est[0], est[5], est[6] = 45.500, 45.649, 45.650
    add("estimated clock", est, estimated=True, cells=[[10.0 + 0.1 * (r % 3), 12.0] for r in range(8)])
    # Provisional: no best-lap row; the window and the loss stay; its caveat.
    add("provisional", dict(enumerate(base)), provisional=True, cells=grid)
    add("provisional and estimated", dict(enumerate(base)), provisional=True, estimated=True, cells=grid)
    # A lone untied best lap (five laps: one window): no section.
    add("lone best", {0: 45.0, 1: 45.5, 2: 45.6, 3: 45.7, 4: 45.8})
    # One 5-lap window only, a loss: two rows (no run row), a muted cell left unmarked.
    res = [[True, r != 2] for r in range(6)]
    add("loss, one window", {0: 45.0, 1: 45.5, 2: 45.6, 3: 45.7, 4: 45.8, 6: 45.2},
        cells=[[10.0, 12.0], [10.05, 12.0], [10.0, 13.5], [10.9, 12.05], [10.02, 12.0], [10.01, 12.02]], resolved=res)
    return out


class _IdealSession:
    def __init__(self, sb, best, verified, estimated):
        self._sb, self._best, self.timing_verified = sb, best, verified
        self.timing_quality = _tq(estimated)

    def ideal_segment_bests(self):
        return self._sb

    def best_lap_id(self):
        return self._best

    def ideal_donor_lap_id(self):
        return None if self._sb is None else self._sb.single_donor_id()


def _segment_bests(cids, lap_ids, times, admitted, resolved):
    """A real SegmentBests, its bests and donors by CornerModel.segment_bests' rule."""
    from studio.corner_model import SegmentBests
    times, adm, res = np.asarray(times, float), np.asarray(admitted, bool), np.asarray(resolved, bool)
    bests, donors = [], []
    for j in range(times.shape[1]):
        may = adm[:, j] & res[:, j]
        if not may.any():
            may = adm[:, j]
        col = np.where(may, times[:, j], np.inf)
        k = int(np.argmin(col))
        bests.append(float(col[k]))
        donors.append(None if col[k] <= 0 else lap_ids[k])
    n = times.shape[1]
    return SegmentBests(labels=[""] * n, cids=cids, lap_ids=lap_ids, times=times, admitted=adm, resolved=res,
                        bests=bests, donors=donors, s_edges=[float(j) for j in range(n + 1)],
                        donor_span=[(0.0, 0.0)] * n)


def seeded_ideal():
    out = []

    def add(name, cids, times, best=None, admitted=None, resolved=None, verified=True, estimated=False):
        lap_ids = list(range(len(times)))
        n = len(times[0])
        adm = admitted or [[True] * n for _ in lap_ids]
        res = resolved or [[True] * n for _ in lap_ids]
        sb = _segment_bests(cids, lap_ids, times, adm, res)
        best = min(lap_ids, key=lambda i: sum(times[i])) if best is None else best
        out.append({"name": name, "best": best, "verified": verified, "estimated": estimated,
                    "sb": {"cids": cids, "lapIds": lap_ids, "times": [list(map(float, r)) for r in times],
                           "admitted": adm, "resolved": res, "bests": sb.bests, "donors": sb.donors},
                    "view": ideal_view(_IdealSession(sb, best, verified, estimated))})

    # Three corners (7 pieces), six laps: rows above the floor, ties in the ranking, give-backs (lap 3
    # is quick into C2 and slower out of it: some back; lap 5 quick on C1 → C2 and all of it back).
    T = [[5.00, 8.10, 6.00, 7.20, 4.00, 9.00, 5.50],
         [5.06, 8.00, 6.02, 7.40, 4.10, 9.05, 5.52],
         [5.10, 8.20, 5.80, 7.00, 4.30, 9.10, 5.40],
         [5.02, 8.30, 6.10, 7.10, 4.05, 8.80, 5.49],
         [5.08, 8.15, 5.70, 7.60, 4.02, 9.01, 5.51],
         [5.04, 8.25, 6.05, 7.25, 3.90, 9.20, 5.47]]
    add("three corners", [1, 2, 3], T, best=0)
    add("three corners, provisional", [1, 2, 3], T, best=0, verified=False)
    add("three corners, estimated", [1, 2, 3], T, best=0, estimated=True)
    # The best lap not admitted on one piece (dropped from the table), unresolved cells, a point piece
    # (0 s on every lap: no donor), one row listed and one under the floor.
    adm = [[True, True, True] for _ in range(4)]
    adm[0][2] = False
    res = [[True, True, True] for _ in range(4)]
    res[2][1] = False
    add("one listed, one left", [4], [[0.0, 10.20, 6.00], [0.0, 10.00, 6.04], [0.0, 9.80, 6.03], [0.0, 10.10, 5.98]],
        best=0, admitted=adm, resolved=res)
    # Near-identical laps: nothing clears the floor.
    add("nothing listed", [1, 2], [[5.00, 8.00, 6.00, 7.00, 4.00], [5.01, 7.99, 6.02, 7.01, 3.98],
                                    [4.99, 8.01, 6.01, 6.99, 4.01]], best=0)
    # One lap wins every piece: no section.
    add("one donor", [1], [[5.0, 8.0, 6.0], [5.1, 8.1, 6.1], [5.2, 8.2, 6.2]], best=0)
    # Many pieces (13 corners, 27: numpy's pairwise sum of the best lap's row) and two rows the remainder holds.
    rng = np.random.default_rng(650)
    big = [[float(3.0 + 0.4 * j + rng.normal(0, 0.06)) for j in range(27)] for _ in range(7)]
    add("thirteen corners", list(range(1, 14)), big)
    return out


def main(out_path):
    from studio.dev._jail import divert_app_support
    divert_app_support("pacer-web-stats-more-")
    _app()
    sessions = {}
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
            sessions[name] = session_case(Session.load(paths))
        ingest.read_recording = load.read_recording = do.READ
    seeded = {"stints": seeded_stints(), "moments": seeded_moments(), "ideal": seeded_ideal()}
    with open(out_path, "w") as f:
        json.dump({"generator": "web/src/analysis/dump_stats_more.py", "sessions": sessions, "seeded": seeded}, f,
                  separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): "
          + ", ".join(f"{k}: " + "/".join(sec for sec, v in c.items() if v is not None) for k, c in sessions.items())
          + "; seeded " + ", ".join(f"{len(v)} {k}" for k, v in seeded.items()))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "stats_more.json"))
