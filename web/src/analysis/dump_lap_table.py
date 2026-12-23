"""WEB-161: the desktop's Laps table beyond its cells — fixtures/lap_table.json, read by check.mjs.

The real `lap_table.LapTable`, refreshed offscreen over dump_report_html.py's sessions (as dump_parity.py: its loads, its
edited recordings, its sector lines), read off its widgets:

  sort    the lap numbers down the table after each of a run of header clicks (`_KeyboardSortHeader._sort_focused`, the
          click's own rule), so also what equal and blank cells do after one another;
  delta   per lap the Δbest text, its bar [share, clipped, tone] and hover, the Lap cell's ★ and its hover;
  tips    the headers' hovers but for the Lap column's;
  strip   the excluded strip: its line, whether it warns, its note, its hover, and the laps with their reasons.

`card` is the shortcut card's rows (help_dialog.COMMANDS).

Runs in UTC, jailed:
  QT_QPA_PLATFORM=offscreen PACER_APP_SUPPORT_JAIL=1 .pixi/envs/default/bin/python web/src/analysis/dump_lap_table.py [out.json]
"""

import json
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_report_html as rh  # noqa: E402  (puts the repo root on sys.path, asserts the jail)

from studio import help_dialog as hd  # noqa: E402
from studio import lap_table as lt  # noqa: E402


def clicks(n_splits):
    """Columns to click, one after another: each twice, then across them. Dist and Entry are no columns of the web's."""
    cols = [0, 1, 2, *(len(lt.COLUMNS) + i for i in range(n_splits))]
    return [c for c in cols for _ in (0, 1)] + cols[::-1] + [2, 2, 1, 2, 0]


def read(session, sort=True):
    view = lt.LapTable(session)
    tb = view.table
    rows = tb.rowCount()

    def order():
        return [view._lap_id(r) + 1 for r in range(rows)]
    out = {"tips": [tb.horizontalHeaderItem(c).toolTip() for c in (1, 2, *range(len(lt.COLUMNS), view._n_real_cols()))]}
    delta = []
    for r in range(rows):
        gap, name = tb.item(r, 2), tb.item(r, 0)
        star = "★" in name.text()
        bar = gap.data(lt.DELTA_BAR_ROLE)
        delta.append([view._lap_id(r) + 1, gap.text(), list(bar) if bar else None, gap.toolTip(),
                      view.star_tip(view._lap_id(r)) if star else ""])
    out["delta"] = delta
    if sort and rows:
        hdr, runs = tb.horizontalHeader(), []
        for c in clicks(view._n_split_cols()):
            hdr._focus_section = c
            hdr._sort_focused()
            runs.append([c if c < 3 else c - 2, hdr.sortIndicatorOrder() == lt.Qt.DescendingOrder, order()])

        out["sort"] = runs
    if not view._excluded_strip.isHidden():
        rows_x = view._excluded_has_rows
        if rows_x and view._excluded_collapsed:
            view._toggle_excluded_collapsed()
        out["strip"] = [view._excluded_header.text() if rows_x else "", view._excluded_header.property("tone") == "warn",
                        view._excluded_note.text(), view._excluded_note.toolTip(),
                        view._excluded_body.text().split("\n") if rows_x else []]
    else:
        out["strip"] = None
    view.deleteLater()
    return out


def scales():
    """`delta_bar_scale` on lists of its own: the fence at its edges."""
    lists = [[], [0.0], [0.0, 0.0], [0.0, 1.0], [0.0, 0.2, 9.0], [0.0, 0.2, 0.3, 9.0], [0.0, 0.1, 0.2, 0.3, 0.4, 5.0], [-0.4, 0.0, 0.3, 0.31, 0.5, 0.52, 0.9],
             [0.0, 1.0, 1.0, 1.0, 1.0, 1.001], [0.0, 0.5, float("nan"), 0.7, 0.8, 3.25], [round(0.013 * (k * k % 29), 3) for k in range(23)]]
    return [[[None if g != g else g for g in v], lt.delta_bar_scale(v)] for v in lists]


def seeded(base):
    """The known session with other times, ⚠ laps, laps left out and brief crossings: [what the web is given, the table]."""
    out, ids = [], list(base.valid_lap_ids())
    for times, flagged, left, brief in (
            ([45.0004, 45.0001, 45.0004, 45.21, 45.06, 52.5], [2], 0, 0), ([45.0, 44.2, 45.1, 45.2, 45.3, 60.0], [1, 5], 0, 1),
            ([45.0, 45.0, 45.0, 45.0, 45.0, 45.0], [], 0, 3), ([45.3, 45.2, 45.1, 45.0, 45.4, 45.0], [0, 1, 2, 3, 4, 5], 0, 0),
            ([45.3, 45.2, 45.1, 45.0, 45.4, 45.6], [], 1, 0), ([45.3, 45.2, 45.1, 45.0, 45.4, 45.6], [], 2, 1),
            ([45.3, 45.2, 45.1, 45.0, 45.4, 45.6], [], 3, 2), ([45.3, 45.2, 45.1, 45.0, 45.4, 45.6], [], 12, 0)):
        rows = [{"idx": i, "time": t, "dist": 960.5 + k, "entry": 60.0} for k, (i, t) in enumerate(zip(ids, times, strict=True))]
        gone = [{"idx": 100 + k, "time": 20.0004 + k, "dist": 300.5 + 7 * k, "entry": 60.0, "why": "off the session median"} for k in range(left)]
        ok = [i for k, i in enumerate(ids) if k not in flagged] or ids
        count = len(rows) + left + brief + 1
        best = min(ok, key=lambda i: times[ids.index(i)])
        warn = {ids[k]: "" for k in flagged}
        s = rh.dt._Proxy(base, lap_rows=lambda rows=rows: rows, excluded_lap_rows=lambda gone=gone: gone, best_lap_id=lambda best=best: best,
                         lap_warnings=lambda warn=warn: warn, slow_lap_notes=lambda: [], timing_verified=True,
                         lap_count=lambda n=count: n)
        out.append([{"times": times, "flagged": flagged, "left": left, "brief": brief, "best": ids.index(best)}, read(s)])
    return out


def main(out_path):
    more = []

    def case(session, _names, _tokens, synthetic=False):
        if isinstance(session, rh.dt._Proxy):
            return None     # a stand-in patches the report's reads, not the table's
        if not more and len(session.valid_lap_ids()) == 6 and session.timing_verified:
            more.extend(seeded(session))
        return read(session)
    rh.page = case
    rh.COACH = []
    with tempfile.TemporaryDirectory(prefix="pacer-web-lap-table-") as tmp:
        rh.main(os.path.join(tmp, "all.json"))
        with open(os.path.join(tmp, "all.json"), encoding="utf-8") as f:
            got = json.load(f)
    wants = {**{k: v["want"] for k, v in got["sessions"].items()}, **{k: v["want"] for k, v in got["recordings"].items()},
             **{f'sectors "{c["name"]}"': c["want"] for c in got["sectors"]}}
    wants = {k: v for k, v in wants.items() if v}
    tips = [[g, c, lt.delta_tip(g, c)] for g in (-0.0004, -0.731, 0.0, 0.001, 0.069, 0.07, 1.2345, 12.0) for c in (False, True)]
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump({"generator": "web/src/analysis/dump_lap_table.py", "scales": scales(), "tips": tips, "card": [[c.group, hd._cap_text(c.key), c.title] for c in hd.COMMANDS], "seeded": more, "sessions": wants}, f, separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): {len(wants)} tables")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "lap_table.json"))
