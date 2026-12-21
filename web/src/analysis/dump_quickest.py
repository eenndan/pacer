"""WEB-61: the Quickest passes oracle — fixtures/quickest.json, read by check.mjs.

The desktop's Corners tab ▸ Quickest passes (`lap_table.QuickestPassTable`), read off the REAL
widget after its own `refresh()`: per row the Corner · Quickest · Lap · Level with texts, whether
the row's Corner cell sits under the sector rule, the "N laps not counted" label, the legend
(`lap_table.level_note` with the steps `CornersPage._apply` passes it) and, with no grid, the empty
state's title and body. Per row also the "Level with" text while each of its play-order passes is
cycled (`quickest_cycle_text(qp, k, False, False)`: the web plays no clip, so never "playing" or
"· looping").

`sessions`: every synthetic session (dump_oracle.CASES and its cut case, loaded with the readers
dump_sectors.py uses) with no sector line, then with each of dump_sectors.line_sets' five sets.

`seeded`: the branches those sessions do not reach — a lone ★ and its luck margin, ties at exactly
the step, an estimated clock's wider step, unverified timing, an untimed corner, one counted pass,
laps not counted, sector rows under their own step — through the same widget on a stand-in session
whose `quickest_passes` / `quickest_sectors` are the REAL `stats.quickest_passes` /
`stats.quickest_sectors` over `stats.corner_matrix` / `stats.split_matrix` of seeded times. The
matrices go into the fixture as the desktop built them, so the web reads the same cells.

Part C rides along: `gridNote`, the line under Stats ▸ CORNERS BY LAP (the real
`StatsView._corner_grid_note_text`) on each session (None without the grid) and on each seeded
matrix, whose stand-in session names its ⊘ count and ⚠ kinds (`data_quality.lap_warning_kinds`
patched to them).

Run from the repo root, jailed:
  QT_QPA_PLATFORM=offscreen PACER_APP_SUPPORT_JAIL=1 .pixi/envs/default/bin/python \
      web/src/analysis/dump_quickest.py [out.json]
"""

import json
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_oracle as do  # noqa: E402  (puts the repo root on sys.path, asserts the jail)
import dump_sectors as ds  # noqa: E402
import numpy as np  # noqa: E402

from studio import ingest, load, stats  # noqa: E402
from studio.dev import synth_gopro as sg  # noqa: E402
from studio.session import Session  # noqa: E402


def view_of(session):
    """The real QuickestPassTable's texts after refresh() on `session`."""
    from studio import lap_table as lt
    t = lt.QuickestPassTable(session)
    t.refresh()
    passes = t.passes()
    rows = []
    for r, qp in enumerate(passes):
        cells = [t.table.item(r, c).text() for c in range(lt.QUICKEST_LEVEL_COL + 1)]
        rows.append({"key": qp.cid, "cells": cells,
                     "laps": [lap + 1 for lap in qp.play_order()],
                     "cycle": [lt.quickest_cycle_text(qp, k, False, False) for k in range(len(qp.play_order()))],
                     "rule": bool(t.table.item(r, 0).data(lt.GROUP_ROW_ROLE)),
                     # WEB-80: the cells' hovers (dump_hovers.py's rule: the item's toolTip(), "" for none)
                     "tips": [t.table.item(r, c).toolTip() for c in range(lt.QUICKEST_LEVEL_COL + 1)]})
    out = {"rows": rows,
           "notCounted": t.not_counted.text() if not t.not_counted.isHidden() else None,
           # CornersPage._apply: shown only with a result, its text from both steps
           "level": lt.level_note(t.level_s(), t.sector_level_s()) if t.result is not None else None,
           "empty": None}
    if not passes:
        out["empty"] = {"title": lt.QUICKEST_NEEDS_LAPS, "body": t._needs_laps_body()}
    t.deleteLater()
    return out


def grid_note(s):
    """Part C: the line under CORNERS BY LAP (StatsView._corner_grid_note_text), None without the grid."""
    from studio.stats_panel import StatsView
    m = s.corner_matrix()
    return None if m is None else StatsView._corner_grid_note_text(s, m)


def session_case(s):
    out = [{"label": "no lines", "lines": [], "gridNote": grid_note(s), **view_of(s)}]
    start = s.start_line
    for label, lines in ds.line_sets(s):
        s.set_timing_lines(start, lines, user_confirm=False)
        out.append({"label": label, "lines": [[x.x1, x.y1, x.x2, x.y2] for x in lines], **view_of(s)})
    s.set_timing_lines(start, [], user_confirm=False)
    return out


def real_of(s):
    """WEB-63, for `dump_oracle.py --real` only: session_case on the recording you name, then the
    even sets for n = 2 and 4 (with line_sets' even 1 and 3, Add sector's suggested 1-4 lines), each
    through set_timing_lines on the session's own start line — never a path that saves (the desktop
    writes its sidecar only from CentralView). Needs a QApplication (the view is a widget)."""
    out = session_case(s)
    start = s.start_line
    for n in (2, 4):
        lines = s.suggest_sectors(n)
        s.set_timing_lines(start, lines, user_confirm=False)
        out.append({"label": f"even {n}", "lines": [[x.x1, x.y1, x.x2, x.y2] for x in lines], **view_of(s)})
    s.set_timing_lines(start, [], user_confirm=False)
    return {"sessions": {"real": out}, "seeded": []}


class _Corner:
    def __init__(self, cid, direction):
        self.cid, self.label, self.direction = cid, f"C{cid}", direction


class _Corners:
    def __init__(self, cl):
        self._cl = cl

    def corner_list(self):
        return self._cl


class _Seeded:
    """A stand-in Session with exactly what QuickestPassTable.refresh reads."""

    def __init__(self, cm, sm, cids, estimated, verified, expected, counted, asm=frozenset()):
        self.corners = _Corners([_Corner(c, 1 if c % 2 else -1) for c in cids])
        self._cm, self._sm, self._est, self._exp = cm, sm, estimated, expected
        self.timing_verified = verified
        self._counted = counted
        self._asm = asm

    def quickest_passes(self):
        return stats.quickest_passes(self._cm, clock_estimated=self._est, lap_ids=self._exp)

    def quickest_sectors(self):
        return stats.quickest_sectors(self._sm, clock_estimated=self._est, lap_ids=self._exp)

    def sector_as_measured_ids(self):
        return self._asm

    def consistency_lap_ids(self):
        return list(range(self._counted))


def seeded_cases():
    from studio import lap_table as lt
    lt.not_counted_tip = lambda *a, **k: ""   # a hover, not ported; it reads a real session's lap kinds
    ids = list(range(7))
    T = lambda *v: list(v)  # noqa: E731
    cases = []

    from studio import data_quality
    from studio.stats_panel import StatsView

    def add(name, corners, resolved=None, sectors=None, estimated=False, verified=True, expected=None, n_laps=None,
            excluded=0, kinds=(), asm=frozenset()):
        lap_ids = ids[:n_laps] if n_laps else ids
        cids = list(range(1, len(corners) + 1))
        times = [[corners[c][r] for c in range(len(corners))] for r in range(len(lap_ids))]
        res = resolved or [[True] * len(corners) for _ in lap_ids]
        cm = stats.corner_matrix(lap_ids, cids, times, res)
        sm = None
        if sectors is not None:
            sm = stats.split_matrix(lap_ids, [[sectors[c][r] for c in range(len(sectors))] if sectors[0][r] is not None
                                              else [] for r in range(len(lap_ids))], columns=len(sectors))
        exp = sorted(set(lap_ids) | set(expected or ()))
        sess = _Seeded(cm, sm, cids, estimated, verified, exp, len(lap_ids), asm)
        # the grid note's left-out laps: a stand-in's ⊘ count and ⚠ kinds (lap_warning_kinds patched)
        sess.excluded_lap_ids = lambda: list(range(100, 100 + excluded))
        data_quality.lap_warning_kinds = lambda _s: {200 + i: k for i, k in enumerate(kinds)}
        note = None if cm is None else StatsView._corner_grid_note_text(sess, cm)
        cases.append({
            "name": name, "asm": sorted(i + 1 for i in asm), "estimated": estimated, "verified": verified, "expected": exp, "counted": len(lap_ids),
            "corners": [{"cid": c, "direction": "left" if c % 2 else "right"} for c in cids],
            "matrix": None if cm is None else {"ids": list(cm.lap_ids), "cells": cm.cells, "resolved": cm.resolved,
                                                "medians": cm.medians, "scales": cm.scales},
            "excluded": excluded, "kinds": [{"dropout": "dropout", "off line": "off-line", "chapter gap": "missing-chapter"}[k]
                                           for k in kinds], "gridNote": note,
            "splits": None if sm is None else {"ids": list(sm.lap_ids), "columns": sm.columns,
                                                "cells": [None if any(v is None for v in row) else row for row in sm.cells]},
            **view_of(sess)})

    # C1 one lap clear by 0.30 s (★); C2 a gap of 0.075 s: past the step, inside step + luck (no ★);
    # C3 ties: 0.069 level, exactly 0.070 not; equal times ordered by lap.
    add("alone, luck, ties",
        [T(44.50, 44.80, 44.81, 44.90, 44.85, 44.95, 44.82),
         T(20.000, 20.075, 20.30, 20.31, 20.40, 20.33, 20.29),
         T(10.000, 10.069, 10.070, 10.000, 10.20, 10.25, 10.0695)])
    # The same under an estimated clock (0.15 s): 0.149 level, 0.150 not; and with timing unverified.
    add("estimated clock",
        [T(30.00, 30.149, 30.150, 30.40, 30.50, 30.45, 30.60),
         T(44.50, 44.80, 44.81, 44.90, 44.85, 44.95, 44.82)], estimated=True, excluded=2)
    add("unverified",
        [T(44.50, 44.80, 44.81, 44.90, 44.85, 44.95, 44.82)], verified=False, kinds=("chapter gap",))
    # C1 untimed (no cell matched at both edges); C2 one counted pass; laps 8 and 9 expected but no row.
    res = [[False, r == 3, True] for r in ids]
    add("untimed, one pass, not counted",
        [T(*[12.0 + 0.1 * r for r in ids]), T(*[15.0 + 0.1 * r for r in ids]), T(*[9.0 + 0.05 * r for r in ids])],
        resolved=res, expected=[7, 8], excluded=1, kinds=("dropout", "off line", "dropout"))
    # Sector rows: one split clear by 0.40 s (★ past 0.15 s + luck), one tie at 0.149, a blank lap.
    add("sectors",
        [T(*[20.0 + 0.11 * r for r in ids])],
        sectors=[T(22.0, 22.40, 22.45, 22.50, None, 22.42, 22.60),
                 T(23.0, 23.149, 23.150, 23.30, None, 23.35, 23.10),
                 T(21.0, 21.10, 21.20, 21.05, None, 21.30, 21.40)])
    # WEB-80: the same with laps 1 and 4 timed as measured (their quickest sector rows say so)
    add("sectors, as measured",
        [T(*[20.0 + 0.11 * r for r in ids])],
        sectors=[T(22.0, 22.40, 22.45, 22.50, None, 22.42, 22.60),
                 T(23.0, 23.149, 23.150, 23.30, None, 23.35, 23.10),
                 T(21.0, 21.10, 21.20, 21.05, None, 21.30, 21.40)], asm=frozenset({0, 3}))
    add("sectors, estimated",
        [T(*[20.0 + 0.11 * r for r in ids])],
        sectors=[T(22.0, 22.149, 22.45, 22.50, 22.0, 22.42, 22.60),
                 T(23.0, 23.40, 23.50, 23.30, 23.45, 23.35, 23.60)], estimated=True)
    # No cell matched on track at both edges: every row untimed, no corner can be marked.
    add("nothing matched", [T(*[12.0 + 0.1 * r for r in ids]), T(*[15.0 + 0.1 * r for r in ids])],
        resolved=[[False, False] for _ in ids])
    # Under MATRIX_MIN_LAPS laps: no grid, the empty state.
    add("too few laps", [T(10.0, 10.1, 10.2, 10.3)], n_laps=4)
    return cases


def main(out_path):
    from studio.dev._jail import divert_app_support
    divert_app_support("pacer-web-quickest-")
    from PySide6.QtWidgets import QApplication
    _app = QApplication.instance() or QApplication([])  # noqa: F841  (the view is a widget)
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
    seeded = seeded_cases()
    with open(out_path, "w") as f:
        json.dump({"generator": "web/src/analysis/dump_quickest.py", "sessions": sessions, "seeded": seeded}, f,
                  separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): "
          + ", ".join(f"{k} {len(v)} states" for k, v in sessions.items()) + f", {len(seeded)} seeded")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "quickest.json"))
