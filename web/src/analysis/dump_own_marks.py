"""WEB-161: the driver's own marks — fixtures/own_marks.json, replayed by check.mjs through ./ownMarks.ts and
../video/marksBand.ts.

    PACER_APP_SUPPORT_JAIL=1 QT_QPA_PLATFORM=offscreen <main checkout env python> \
        web/src/analysis/dump_own_marks.py [OUT.json]

Everything is the REAL desktop code: `marks.new_mark`, `_norm_mark`, `anchor_from_global`, `resolve`, `merge`,
`neighbour`, `when_text`, `summary`; `marks_panel.MarksPanel` itself, offscreen (its rows and hovers, every filter,
search and sort, which buttons a row allows, its two empty states); `MarkDialog`'s choices and its rule for the colour;
`_MarksBand` and `StudioWindow._jump_to_mark` as dump_marks.py drives them; and `StudioWindow._on_mark_extend`'s
sentences.

The seeded cases use one clock for both of the desktop's (the web has the picture's alone, WEB-161.22). `sessions`
holds which lap each mark is in: `Session.lap_at_time` over the desktop's telemetry time of marks put at places of the
picture's clock. A new mark's id and its time of day are read only for their form."""
import json
import os
import sys
import tempfile
from types import SimpleNamespace

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_marks as dm  # noqa: E402  (jailed; puts the repository on the path)

from studio import marks, marks_panel  # noqa: E402
from studio.chapters import ChapterMap  # noqa: E402

CMAP = (["/a/GX010062.MP4", "/a/GX020062.MP4", "/a/GX030062.MP4"], [600.0, 580.5, 90.25])
AT = [0.0, 12.3456, 599.999, 600.0, 612.5, 1180.5, 1200.0, 1270.75, 1300.0, -1.0]


def stored():
    """Marks as a store may hold them: each type, ranges, a chapter this open lacks, one time twice."""
    def m(k, chapter, t, **more):
        return marks._norm_mark({**marks.new_mark(chapter, t, **more), "id": f"m{k:02d}", "created": "2026-09-11T14:03:22"})
    return [
        m(1, "GX010062", 12.3456, note="baulked out of 4", type="traffic"),
        m(2, "GX010062", 90.0),
        m(3, "GX020062", 0.0, note="kerb", type="mistake", t_end=4.25),
        m(4, "GX020062", 300.5, type="good", note="that was the one", colour="cyan"),
        m(5, "GX030062", 60.0, type="track", note="wet\nat the hairpin"),
        m(6, "GX040062", 5.0, type="kart", note="Brakes going long"),
        m(7, "GX010062", 90.0, type="kart", note="the same second"),
        m(8, "GX040062", 1.0, note="also elsewhere", t_end=3.0),
        m(9, "GX030062", 88.0, type="note", colour="lime", t_end=4000.0),
    ]


def raw_marks():
    return [
        {"id": " a ", "chapter": " GX010062 ", "t": 3, "t_end": 3, "type": "Traffic ", "colour": "LIME", "note": "  x  ", "created": ""},
        {"id": "b", "chapter": "GX010062", "t": 3.5, "t_end": 2, "type": "traffic?", "colour": "amber", "note": 12, "kind": "auto"},
        {"id": "c", "chapter": "GX010062", "t": 3.5, "t_end": True, "type": "dropout", "colour": "bad", "zeta": [1], "alpha": {"k": 2}},
        {"id": "", "chapter": "GX010062", "t": 1.0}, {"id": "d", "chapter": "", "t": 1.0}, {"id": "e", "chapter": "x", "t": -1.0},
        {"id": "f", "chapter": "x", "t": "1"}, {"id": "g", "chapter": "x", "t": False}, {"id": "h", "chapter": "x", "t": 0, "t_end": 1e-9},
        {"id": "i", "chapter": "x", "t": 1.5, "t_end": -2.0, "type": None, "colour": None, "note": None, "created": 5},
    ]


def autos():
    """Derived marks over the same drive, one of them at the time of an own one."""
    why = "off the session median"
    out, _n = marks.auto_marks([(3, 90.0, 90.6), (9, 610.0, 616.0)], [(12, 700.0, 760.0, why)], None)
    return out


def panel_of(merged, short):
    p = marks_panel.MarksPanel()
    p.set_marks(merged, short)
    ids = [m["id"] for m in merged]
    t = p.table

    def shown():
        return [ids.index(t.item(r, marks_panel.COL_TIME).data(marks_panel._ID_ROLE)) for r in range(t.rowCount())]
    first = shown()
    cells = [None] * len(ids)
    allow = [None] * len(ids)
    for r in range(t.rowCount()):
        k = ids.index(t.item(r, 0).data(marks_panel._ID_ROLE))
        assert len({t.item(r, c).toolTip() for c in range(4)}) == 1
        cells[k] = [[t.item(r, c).text() for c in range(4)], t.item(r, 0).toolTip(), merged[k]["colour"]]
        t.selectRow(r)
        allow[k] = [b.isEnabled() for b in (p.edit_btn, p.extend_btn, p.delete_btn)]
    t.clearSelection()
    views = []
    from PySide6.QtCore import Qt
    for f in range(p.filter_combo.count()):
        for needle in ("", "  KERB ", "gps", "brakes", "note", "nothing like it"):
            p.filter_combo.setCurrentIndex(f)
            p.search.setText(needle)
            views.append([p.filter_combo.currentData(), needle, sorted(shown()) if p.stack.currentIndex() == 0 else None])
    empty = [p._empty.headline.text(), p._empty.body.text()] if hasattr(p._empty, "headline") else None
    p.filter_combo.setCurrentIndex(0)
    p.search.setText("")
    sorts = []
    for c in range(4):
        for order in (Qt.AscendingOrder, Qt.DescendingOrder):
            t.horizontalHeader().setSortIndicator(c, order)
            p._refill()   # from the merged order, as an opening does
            sorts.append([c, 0 if order == Qt.AscendingOrder else 1, shown()])
    out = {"first": first, "cells": cells, "allow": allow, "views": views, "sorts": sorts, "empty": empty,
           "short": p.suppressed_note.text() if short else "",
           "filters": [[p.filter_combo.itemData(k), p.filter_combo.itemText(k)] for k in range(3)],
           "headers": [t.horizontalHeaderItem(c).text() for c in range(4)],
           "tips": [w.toolTip() for w in (p.filter_combo, p.search, p.add_btn, p.edit_btn, p.extend_btn)], "find": p.search.placeholderText()}
    p.deleteLater()
    return out


def dialog():
    """What the editor offers, and what a change of type does to the colour, from every type and colour."""
    out = {"types": None, "colours": None, "turns": []}
    for kind in marks.MANUAL_TYPES:
        for colour in marks.COLOURS[:-2]:
            for to in range(len(marks.MANUAL_TYPES)):
                d = marks_panel.MarkDialog({"type": kind, "colour": colour, "note": " a note ", "t": 61.0, "t_end": None, "placed": True})
                out["types"] = [[d.type_combo.itemData(k), d.type_combo.itemText(k)] for k in range(d.type_combo.count())]
                out["colours"] = [[d.colour_combo.itemData(k), d.colour_combo.itemText(k)] for k in range(d.colour_combo.count())]
                out["placeholder"] = d.note_edit.placeholderText()
                d.type_combo.setCurrentIndex(to)
                r = d.result_mark()
                out["turns"].append([kind, colour, r["type"], r["colour"]])
                d.deleteLater()
    return out


def extends(cmap, resolved):
    """`_on_mark_extend` on every own mark from several playheads: what is said, and the end that is kept."""
    from studio.app import StudioWindow
    out = []
    for m in resolved:
        for t in (0.0, 12.0, 95.5, 599.9, 605.0, 901.0, 1269.0):
            said, kept = [], []
            win = SimpleNamespace(session=SimpleNamespace(chapters=cmap), _mark_by_id=lambda _i, m=m: m, _playhead_time=lambda t=t: t,
                                  statusBar=lambda said=said: SimpleNamespace(showMessage=lambda text, _ms: said.append(text)),
                                  _save_mark=lambda x, text, kept=kept, said=said: (kept.append(x["t_end"]), said.append(text)))
            StudioWindow._on_mark_extend(win, m["id"])
            out.append([m["id"], t, said[0], kept[0] if kept else None])
    return out


def seeded():
    cmap = ChapterMap(*CMAP)
    own = stored()
    fresh = [marks.new_mark("GX010062", 5.5, type=t) for t in marks.MANUAL_TYPES]
    for f in fresh:
        assert len(f["id"]) == 12 and int(f["id"], 16) >= 0 and len(f["created"]) == 19
        f["id"] = f["created"] = ""
    kept = sorted(own, key=lambda m: (m["chapter"], m["t"], m["id"]))
    resolved = marks.resolve(kept, cmap)
    cases = {}
    for name, auto, mine in (("own and derived", autos(), resolved), ("own only", [], resolved), ("derived only", autos(), [])):
        merged = marks.merge(auto, mine)
        for m in merged:   # StudioWindow._refresh_marks: a lap only for a placed mark (the seeded ones are in none)
            m.setdefault("lap", None)
        placed = [m for m in merged if m.get("placed")]
        from studio.video_view import _MarksBand
        rest = []
        _MarksBand._refresh_tooltip(SimpleNamespace(_marks=placed, setToolTip=rest.append, setAccessibleDescription=lambda _t: None))
        near = [[t, d, (lambda n: None if n is None else [x["id"] for x in merged].index(n["id"]))(marks.neighbour(merged, t, d))]
                for t in sorted({0.0, 1300.0, *(max(m["t"] + e, 0.0) for m in placed for e in (-0.06, -0.04, 0.0, 0.04, 0.06))}) for d in (1, -1)]
        ends = [{**m, "t_end": m["t"] if m["t_end"] is None else m["t_end"]} for m in placed]
        cases[name] = {
            "merged": [[m["id"] if m["kind"] == "manual" else None, m["type"], m["t"], m["t_end"], bool(m.get("placed")),
                        marks.when_text(m) if m.get("placed") else None, marks.when_text(m, start_only=True) if m.get("placed") else None,
                        marks.summary(m), m["lap"]] for m in merged],
            "near": near, "rest": rest[-1], "panel": panel_of(merged, 2),
            "bands": [dm.band(ms, a, b) for ms in ([m for m in placed],) for a, b in ((0.0, 1270.75), (80.0, 95.0), (601.0, 603.0))],
            "jumps": dm.jumps(merged_for_jumps(ends, placed), 1270.75)}
    return {"chapters": [[marks.chapter_stem(p), d] for p, d in zip(*CMAP, strict=True)],
            "anchors": [[t, *marks.anchor_from_global(cmap, t)] for t in AT],
            "raw": [[m, marks._norm_mark(m) if marks._valid_mark(m) else None] for m in raw_marks()],
            "new": fresh, "stored": own, "kept": [m["id"] for m in kept], "cases": cases, "dialog": dialog(),
            "extends": extends(cmap, resolved), "labels": marks.TYPE_LABEL}


def merged_for_jumps(_ends, placed):
    return placed


def laps_of(s):
    """Marks at places of the picture's clock, and the derived ones: the lap each is in (`_refresh_marks`)."""
    clock = s.media_clock
    auto, _short = s.auto_marks()
    out = {"own": [], "auto": []}
    hi = float(sum(c.duration for c in s.chapters.chapters))
    for k in range(60):
        media = hi * (k + 0.37) / 60
        out["own"].append([media, s.lap_at_time(float(clock.to_telemetry(media)))])
    for m in marks.merge(dm.on_bar(auto, clock.to_media), []):
        # `m`'s own times are the bar's by now: its lap by the telemetry time it was made at
        orig = next(a for a in auto if a["id"] == m["id"])
        out["auto"].append(orig["lap"] if orig["lap"] is not None else s.lap_at_time(orig["t"]))
    out["own"] = [[m, None if lap is None else lap + 1] for m, lap in out["own"]]
    out["auto"] = [None if lap is None else lap + 1 for lap in out["auto"]]
    return out


def main(out_path):
    from PySide6.QtWidgets import QApplication

    from studio.dev._jail import divert_app_support
    divert_app_support("pacer-web-own-marks-")
    app = QApplication.instance() or QApplication([])
    got = {}
    dm.real_of, keep, dm.seeds, keep_seeds = laps_of, dm.real_of, lambda: [], dm.seeds
    with tempfile.TemporaryDirectory(prefix="pacer-web-own-") as tmp:
        try:
            # dump_marks.main's own summary line reads its figures: not wanted here
            dm.main(os.path.join(tmp, "s.json"))
        except KeyError:
            pass
        with open(os.path.join(tmp, "s.json"), encoding="utf-8") as f:
            got = json.load(f)["sessions"]
    dm.real_of, dm.seeds = keep, keep_seeds
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump({"generator": "web/src/analysis/dump_own_marks.py", "sessions": got, "seeded": seeded()}, f, separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes)")
    del app


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "own_marks.json"))
