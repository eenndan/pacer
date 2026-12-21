"""WEB-53: the sector oracle — fixtures/sectors.json, read by check.mjs.

The desktop has sector lines only when the driver places them (the map's "Add sector" lays an even
set through `Session.suggest_sectors`, which he then drags), so every case here PASSES its lines:
per synthetic session (dump_oracle.CASES and its cut case, loaded with the same readers as
`dump_gmeter.py --stats`) five line sets — one and three even lines, three lines one of which
collapses onto another, two slanted lines, four lines shortened to 2 m (each crossed beyond its
ends). Each set goes through `Session.set_timing_lines` on the session's own start line, then:
the lines in local metres, every valid lap's `lap_sector_splits`, `collapsed_sector_lines`, and
the SECTORS and SPLITS cells as `stats_panel._refresh_sectors` / `_refresh_splits` print them
(their hovers: dump_hovers.py's `cells.sectors`, WEB-80).

WEB-54 adds `suggest`: per session, `Session.suggest_sectors(n)` for n = 1..4 in local metres — the
lines the map's Add sector places (it replaces the whole set with `suggest_sectors(n + 1)` while
the lines are still the suggested ones, `map_view._add_sector`).

Run from the repo root, jailed:
  QT_QPA_PLATFORM=offscreen PACER_APP_SUPPORT_JAIL=1 .pixi/envs/default/bin/python \
      web/src/analysis/dump_sectors.py [out.json]
"""

import json
import math
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_oracle as do  # noqa: E402  (puts the repo root on sys.path, asserts the jail)
import numpy as np  # noqa: E402

from studio import ingest, load, stats  # noqa: E402
from studio._signal import fmt_time  # noqa: E402
from studio.dev import synth_gopro as sg  # noqa: E402
from studio.session import Seg, Session  # noqa: E402
from studio.stats_panel import SPLITS_NOTE  # noqa: E402

DASH = "—"
BEST_SECTOR_MARK = " ★"
BEHIND = "▼"


def sectors_cells(s):
    """stats_panel._refresh_sectors' cells, or None where the section is hidden."""
    sigmas = s.sector_sigmas()
    if not sigmas:
        return None
    bests = s.session_best_splits()
    medians = s.sector_medians()
    counts = stats.sector_counts([s.lap_sector_splits(i) for i in s.consistency_lap_ids()])
    rows = []
    for k in range(len(sigmas)):
        best = bests[k] if k < len(bests) else None
        med = medians[k] if k < len(medians) else None
        n = counts[k] if k < len(counts) else 0
        sig = stats.spread_shown(sigmas[k], n)
        rows.append({"n": k + 1, "cells": [f"S{k + 1}", fmt_time(best) if best is not None else DASH,
                                           fmt_time(med) if med is not None else DASH,
                                           f"{sig:.2f}" if sig is not None else DASH]})
    return rows


def splits_cells(s):
    """stats_panel._refresh_splits' columns, cells and note, or None where it is hidden."""
    m = s.split_matrix()
    if m is None:
        return None
    d = stats.MATRIX_DECIMALS
    rows = []
    for r, lap_id in enumerate(m.lap_ids):
        cells, complete = [str(lap_id + 1)], True
        for c in range(m.columns):
            val = m.cells[r][c]
            if val is None:
                complete = False
                cells.append(DASH)
                continue
            text = f"{val:.{d}f}"
            if m.is_best(r, c):
                text += BEST_SECTOR_MARK
            elif m.is_behind(r, c):
                text = BEHIND + " " + text
            cells.append(text)
        cells.append(fmt_time(s.lap_time(lap_id)) if complete else DASH)
        rows.append({"n": lap_id + 1, "cells": cells})
    lo, hi = min(m.scales), max(m.scales)
    return {"columns": ["Lap", *[f"S{c + 1}" for c in range(m.columns)], "Lap time"], "rows": rows,
            "note": SPLITS_NOTE.format(n=len(m.lap_ids), c=m.columns,
                                       scale=f"{lo:.2f} s" if lo == hi else f"{lo:.2f}–{hi:.2f} s")}


def lap_s_cells(s):
    """The real LapTable's S headers and, per lap number, its S cells' texts."""
    from studio.lap_table import COLUMNS, LAP_ROLE, LapTable
    t = LapTable(s)
    t.refresh()
    tb = t.table
    n = len(COLUMNS)
    heads = [tb.horizontalHeaderItem(c).text() for c in range(n, tb.columnCount())]
    heads = [h for h in heads if h.startswith("S")]
    rows = {}
    for r in range(tb.rowCount()):
        lap = tb.item(r, 0).data(LAP_ROLE)
        rows[str(lap + 1)] = [tb.item(r, n + i).text() if tb.item(r, n + i) else "" for i in range(len(heads))]
    t.deleteLater()
    return {"columns": heads, "rows": rows}


def turned(seg, deg, half):
    """`seg` turned by `deg` about its midpoint, `half` metres each side."""
    mx, my = (seg.x1 + seg.x2) / 2, (seg.y1 + seg.y2) / 2
    a = math.atan2(seg.y2 - seg.y1, seg.x2 - seg.x1) + math.radians(deg)
    return Seg(mx - half * math.cos(a), my - half * math.sin(a), mx + half * math.cos(a), my + half * math.sin(a))


def line_sets(s):
    two = s.suggest_sectors(2)
    dup = Seg(two[0].x1 + 0.3, two[0].y1, two[0].x2 + 0.3, two[0].y2)
    return [("even 1", s.suggest_sectors(1)), ("even 3", s.suggest_sectors(3)),
            ("collapse", [two[0], two[1], dup]),
            ("slanted", [turned(x, 35, 20) for x in two]),
            ("short", [turned(x, 0, 1) for x in s.suggest_sectors(4)])]


def case_of(s):
    start = s.start_line
    out = []
    for label, lines in line_sets(s):
        s.set_timing_lines(start, lines, user_confirm=False)
        out.append({"label": label, "lines": [[x.x1, x.y1, x.x2, x.y2] for x in lines],
                    "collapsed": s.collapsed_sector_lines(),
                    "splits": {str(i + 1): s.lap_sector_splits(i) for i in s.valid_lap_ids()},
                    "drift": sorted({s.sector_drift_status(i) for i in s.valid_lap_ids()}),
                    "sectors": sectors_cells(s), "grid": splits_cells(s),
                    "lap_s": lap_s_cells(s), "verified": bool(s.timing_verified),
                    "guides": [[lb, x] for lb, x in s.sector_plot_positions("distance")]})
    s.set_timing_lines(start, [], user_confirm=False)
    return out


def real_of(s):
    """WEB-56, for `dump_oracle.py --real` only: the recording you name through the same in-memory
    calls — suggest_sectors(n) for n = 1..4, then the even sets for n = 2 and 4 beside line_sets'
    five, each through set_timing_lines on the session's own start line (never a path that saves:
    the desktop writes its sidecar only from CentralView), and every lap's de-drift word counted."""
    suggest = {str(n): [[x.x1, x.y1, x.x2, x.y2] for x in s.suggest_sectors(n)] for n in range(1, 5)}
    out = case_of(s)
    start = s.start_line
    for n in (2, 4):
        lines = s.suggest_sectors(n)
        s.set_timing_lines(start, lines, user_confirm=False)
        out.append({"label": f"even {n}", "lines": [[x.x1, x.y1, x.x2, x.y2] for x in lines],
                    "collapsed": s.collapsed_sector_lines(),
                    "splits": {str(i + 1): s.lap_sector_splits(i) for i in s.valid_lap_ids()},
                    "drift": sorted({s.sector_drift_status(i) for i in s.valid_lap_ids()}),
                    "sectors": sectors_cells(s), "grid": splits_cells(s),
                    "lap_s": lap_s_cells(s), "verified": bool(s.timing_verified),
                    "guides": [[lb, x] for lb, x in s.sector_plot_positions("distance")]})
    words = [s.sector_drift_status(i) for i in s.valid_lap_ids()]
    s.set_timing_lines(start, [], user_confirm=False)
    return {"cases": {"real": out}, "suggest": {"real": suggest},
            "drift_counts": {w: words.count(w) for w in sorted(set(words))}}


def main(out_path):
    from studio.dev._jail import divert_app_support
    divert_app_support("pacer-web-sectors-")
    from PySide6.QtWidgets import QApplication
    _app = QApplication.instance() or QApplication([])  # noqa: F841  (the lap table is a widget)
    cases, suggest = {}, {}
    with tempfile.TemporaryDirectory() as tmp:
        for name, args in [*do.CASES, do.CUT_CASE]:
            rec = sg.generate(os.path.join(tmp, name), **args)
            paths = list(rec.paths)
            # dump_gmeter.stats_main's readers: the damaged reader, the cut chord.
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
            suggest[name] = {str(n): [[x.x1, x.y1, x.x2, x.y2] for x in s.suggest_sectors(n)]
                             for n in range(1, 5)}
            cases[name] = case_of(s)
        ingest.read_recording = load.read_recording = do.READ
    with open(out_path, "w") as f:
        json.dump({"generator": "web/src/analysis/dump_sectors.py", "cases": cases, "suggest": suggest}, f,
                  separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): "
          + ", ".join(f"{k} {len(v)} line sets" for k, v in cases.items()))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "sectors.json"))
