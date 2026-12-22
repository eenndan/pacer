"""WEB-106: what the desktop's analysis page and saved report say in mph — fixtures/units_mph.json, read
by check.mjs.

The km/h answers are the other dumps'. This runs the same real code twice, View ▸ Units on km/h and on
mph, and keeps only what mph changes, so the web's own km/h → mph changes can be held to be exactly
these, no more and no less:

  `view`     every text of the real `StatsView` that changed: the SPEED · G tiles, the CORNERS, STRAIGHTS,
             STINTS and PER LAP cells, headings and notes, and the hovers, by the web's keys. The page is
             also walked widget by widget (labels, items, headers, axes, tooltips): a text that changes and
             is under no key stops the dump, so none is left out unseen.
  `bands`    the speed DISTRIBUTION, whole (the desktop bins mph in 2.5 mph bands, stats.SPEED_BAND_MPH)
  `coaching` the "How to find it" cells that changed (coaching.page_text)
  `summary`  the changed lines of "Copy stats summary"; `page`: of the saved report with its four figures
  `chart`, `map`, `card`, `thumb`  the report's figures: the chart's speed range, axis and gain signs, the
             colour bar's ends, the texts drawn on the lap card and on its map

`seeded`: the same over the seeded inputs of dump_tiles.py (a top speed tied at the printed 0.1 in one
unit and not in the other), dump_stats_more.py's stints, dump_gmeter.py's STRAIGHTS
notes, dump_hovers.py's STRAIGHTS cells, dump_charts.py and dump_report_html.py's COACH.

Distances do not change (units.py: "Distances are out of scope — they stay in metres"), nor does any
slow-lap note, moment, ideal-lap or braking text: none is in `view`.
Run from the repo root, jailed:
  QT_QPA_PLATFORM=offscreen PACER_APP_SUPPORT_JAIL=1 .pixi/envs/default/bin/python \
      web/src/analysis/dump_mph.py [out.json]
"""

import json
import os
import sys
import tempfile
from contextlib import contextmanager

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_charts as dc  # noqa: E402
import dump_gmeter as dg  # noqa: E402
import dump_hovers as dh  # noqa: E402
import dump_oracle as do  # noqa: E402  (puts the repo root on sys.path, asserts the jail)
import dump_report as dr  # noqa: E402
import dump_report_doc as dd  # noqa: E402
import dump_report_figures as df  # noqa: E402
import dump_report_html as rh  # noqa: E402
import dump_stats_more as dm  # noqa: E402
import dump_tiles as dt  # noqa: E402

from studio import coaching, export_data, units  # noqa: E402
from studio.dev import make_demo, synth_gopro  # noqa: E402
from studio.session import Session  # noqa: E402

UNITS = (units.KMH, units.MPH)


def changed(f):
    """`f(unit)`'s flat texts in mph where they differ from km/h."""
    k, m = (f(u) for u in UNITS)
    assert k.keys() - m.keys() == set() or any("tile" in x for x in k), k.keys() ^ m.keys()
    return {key: v for key, v in m.items() if k.get(key) != v}


def lines(f):
    """The changed lines of `f(unit)`'s text, as [index, line]; None where it writes none."""
    k, m = (f(u) for u in UNITS)
    if k is None:
        return None
    k, m = k.split("\n"), m.split("\n")
    assert len(k) == len(m)
    return [[i, b] for i, (a, b) in enumerate(zip(k, m, strict=True)) if a != b]


def table(key, t):
    if t.isHidden():
        return {}
    return {f"{key}.{r}.{c}": t.item(r, c).text() for r in range(t.rowCount()) for c in range(t.columnCount())}


def group_texts(groups):
    return {f"tile.{g}.{i}.{k}": t[k] for g, v in groups.items() if v for i, t in enumerate(v["tiles"]) for k in t}


def view_texts(v):
    out = {**table("corners", v.corners.table), **table("straights", v.straights.table), **table("stints", v.stints_table),
           **table("perLap", v.lap_table), **group_texts(dt.groups_of(v)),
           "corners.heading": v.corners.heading.text(), "corners.note": v.corners.note.text(),
           "straights.heading": v.straights.heading.text(), "straights.note": v.straights.note.text(),
           "stints.heading": v._stints_section.text(), "perLap.heading": v._laps_section.text()}
    out.update({f"tip.{k}": x for k, x in dh.table_tips(v).items()})
    out["tip.slowest"] = v.t_vmin.toolTip()
    for k, rows in dh.cell_tips(v).items():
        out.update({f"cell.{k}.{r}.{c}": x for r, row in enumerate(rows) for c, x in enumerate(row) if isinstance(x, str)})
    return out


def every_text(v):
    """Every text a reader can meet on the page, by widget."""
    from PySide6.QtWidgets import QLabel, QTableWidget, QWidget
    out = {}
    for n, w in enumerate(v.findChildren(QWidget)):
        out[n, "tip"] = w.toolTip()
        if isinstance(w, QLabel):
            out[n, "text"] = w.text()
        if isinstance(w, QTableWidget):
            for c in range(w.columnCount()):
                h = w.horizontalHeaderItem(c)
                out[n, "head", c] = (h.text(), h.toolTip()) if h else ""
                for r in range(w.rowCount()):
                    it = w.item(r, c)
                    if it is not None:
                        out[n, r, c], out[n, r, c, "tip"] = it.text(), it.toolTip()
    return out


def view_of(s):
    from studio.stats_panel import StatsView
    v = StatsView(s)
    seen, all_, bands = {}, {}, None
    for u in UNITS:
        v.set_speed_unit(u)
        v.refresh()
        seen[u], all_[u] = view_texts(v), every_text(v)
        bands = dc.bands_of(v)
    out = changed(lambda u: seen[u])
    known = set(out.values())
    for key, text in all_[units.MPH].items():
        assert text == all_[units.KMH].get(key) or text in known, (key, text)
    v.deleteLater()
    return {"view": out, "bands": bands and bands["speed"]}


def coach_texts(s):
    def texts(u):
        p = coaching.page_text(s.coaching_opportunities(), s.coaching_brake_direction(), u)
        return {f"{k}.{i}": r.reason for k in ("shortlist", "rows") for i, r in enumerate(getattr(p, k))}
    return changed(texts)


def drawn(s, u):
    df.UNIT = u
    c = df.card_of(s)
    return {k: [o["text"] for o in c.get(k, []) if o["op"] in ("text", "textbox")] for k in ("ops", "mapOps")}


def report_of(s):
    if not list(s.valid_lap_ids()):
        return {}
    names, state = dr.loaded_names(s), {}

    def page(u):
        dd.UNIT = u
        f = dd.figures(s)
        state.update(f["state"])
        return dd.page(s, names, f)[0]
    out = {"page": lines(page), "summary": lines(lambda u: export_data.stats_summary_text(s, u, title="t"))}
    c, m = state["chart"], state["map"]
    out["chart"] = {k: c[k] for k in ("speed_y", "axes", "gain")}
    out["map"] = [m["lo"], m["hi"]]
    k, m = (drawn(s, u) for u in UNITS)
    out["card"], out["thumb"] = (changed(lambda u, q=q: {str(i): t for i, t in enumerate((k if u == units.KMH else m)[q])})
                                 for q in ("ops", "mapOps"))
    return out


def seeded_tiles(base):
    """dump_tiles' cases, and a top speed two laps tie on at the printed 0.1 mph and not at 0.1 km/h."""
    from studio import stats_panel
    real, out = stats_panel.StatsView, {}
    cases = dt.seeded_cases()
    laps = [dt._lap(0, 60.0, 0.0, [50, 98.24, 60]), dt._lap(1, 61.0, 60.0, [48, 98.12, 61])]
    cases.append({"name": "tied in mph only", "input": {
        "trace": dt._trace(1), "wallMs": [0, 0], "laps": laps, "valid": [0, 1], "clean": [0, 1], "warned": [],
        "excluded": 0, "g": None}})
    for c in cases:
        def one(u, c=c):
            class View(real):
                def __init__(self, *a, **k):
                    super().__init__(*a, **k)
                    self._speed_unit = u
            stats_panel.StatsView = View
            try:
                return dt.seeded_view(base, c["input"])
            finally:
                stats_panel.StatsView = real
        want = one(units.MPH)
        out[c["name"]] = {**({"input": c["input"]} if c["name"] == "tied in mph only" else {}),
                          "want": changed(lambda u, one=one, want=want: group_texts(want if u == units.MPH else one(u)))}
    return out


@contextmanager
def in_unit(cls, name, u):
    """`cls.name` handed the unit `u`, whatever its caller (another dump: km/h) passes last."""
    real = getattr(cls, name)
    setattr(cls, name, lambda self, *a: real(self, *a[:-2], u, units.speed_label(u)))
    try:
        yield
    finally:
        setattr(cls, name, real)


def both(cls, name, f):
    """{case: its changed texts} over `f()`'s {case: flat texts}, `cls.name` run in either unit."""
    got = {}
    for u in UNITS:
        with in_unit(cls, name, u):
            got[u] = f()
    return {k: v and changed(lambda u, k=k: got[u][k]) for k, v in got[units.KMH].items()}


def cells_of(rows):
    return {f"{r}.{c}": x for r, row in enumerate(rows) for c, x in enumerate(row)}


def stint_cases():
    """dump_stats_more's, and a slowest point falling 0.2 km/h a lap: past the steady band (0.15 km/h),
    though what is printed in mph is under it."""
    n = [*range(7), *range(20, 27)]
    p = {"ids": n, "times": [45.0] * 14, "starts": [50.0 * i for i in n], "ends": [50.0 * i + 45.0 for i in n],
         "vmins": [50.0 - 0.2 * i for i in n]}
    return [*dm.seeded_stints(), {"name": "past the band in km/h only", "input": p,
                                  "view": dm.stints_view(dm._Stats(*p.values()))}]


def seeded_stints():
    from studio.stats_panel import StatsView
    out = both(StatsView, "_refresh_stints", lambda: {c["name"]: c["view"] and {
        "heading": c["view"]["heading"], **cells_of(c["view"]["rows"])} for c in stint_cases()})
    return {"own": stint_cases()[-1]["input"], "want": out}


def seeded_straights(base):
    """The STRAIGHTS note's branches (dump_gmeter's cases) and the cells' hovers (dump_hovers')."""
    from studio.stats_straights import StraightsSection
    notes = both(StraightsSection, "_note_text", lambda: {c["name"]: {"note": c["want"]} for c in dg.straights_note_cases(base)})
    tips = both(StraightsSection, "refresh", lambda: {c["name"]: cells_of(c["want"]["straights"]) for c in dh.corner_cases(base)
                                                      if "straights" in c["want"]})
    return {"notes": {k: v.get("note") for k, v in notes.items()}, "tips": tips}


def seeded_bands(base):
    from studio.stats_panel import StatsView
    with in_unit(StatsView, "_refresh_bands", units.MPH):
        got = {c["name"]: dc.seeded_view(base, c["input"])["bands"] for c in dc.seeded_cases()}
    return {k: v and v["speed"] for k, v in got.items()}


def seeded_coaching(base):
    def page(u, case):
        rh.UNIT = u
        doc = rh.coach_case(*case, base, rh.tokens_of())["want"].split("\n")
        return "\n".join(doc[doc.index("<h2>COACHING</h2>"):doc.index("</section>", doc.index("<h2>COACHING</h2>"))])
    from studio import share_card
    real, card = rh.page, {}

    def spy(sess, names, tokens):
        top = share_card._top_opportunity(sess, rh.UNIT)
        card[rh.UNIT] = top and top.reason
        return real(sess, names, tokens)
    rh.page = spy
    try:
        return {case[0]: {"page": lines(lambda u, case=case: page(u, case)), "card": card[units.MPH]} for case in rh.COACH}
    finally:
        rh.page = real


def main(out_path):
    from studio.dev._jail import divert_app_support
    divert_app_support("pacer-web-mph-")
    from PySide6.QtWidgets import QApplication
    _app = QApplication.instance() or QApplication([])  # noqa: F841
    df.install()
    bases = {}

    def one(name, s):
        s._build_gmeter(None, None, None)   # the GPS-derived meter, as dump_tiles.py
        s.driving.invalidate()
        s.stats.invalidate()
        bases[name] = s
        return {**view_of(s), "coaching": coach_texts(s), **report_of(s)}

    with tempfile.TemporaryDirectory() as tmp:
        sessions = dt.load_sessions(tmp, one)
        rec = synth_gopro.generate(os.path.join(tmp, "brake"), do.BRAKE_SEED, do.BRAKE_LAPS, chapters=1,
                                   origin=make_demo.DEMO_ORIGIN, habit=do.BRAKE_HABIT)
        sessions["brake"] = one("brake", Session.load(list(rec.paths)))
        known = bases["known"]
        seeded = {"tiles": seeded_tiles(known), "stints": seeded_stints(), "bands": seeded_bands(known), "straights": seeded_straights(known),
                  "coaching": seeded_coaching(known)}
    with open(out_path, "w") as f:
        json.dump({"generator": "web/src/analysis/dump_mph.py", "sessions": sessions, "seeded": seeded}, f, indent=1,
                  ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes)")
    for k, v in sessions.items():
        print(k, {q: len(x) for q, x in v.items() if x})


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "units_mph.json"))
