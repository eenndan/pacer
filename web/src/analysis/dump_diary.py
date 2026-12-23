"""WEB-172: the driver's logbook as the desktop says it — fixtures/diary.json, read by check.mjs.

records   seeded session records (junk among them): `session_record`'s normalized fields, every line it makes of one, what two of them
          differ in, the form's prefill and its "Carried over" line, and `LibraryDialog._comparability_text`.
libraries seeded libraries of a few tracks (untrustworthy, undated and lapless rows, race days, two cameras on a heat, both ways
          round, gaps at the timing's precision; no time on half a millisecond, where the page's own printing and Python's part): for every row, the real `LibraryDialog._show_summary` and `_show_pb` — the line, the
          title, the empty state, every point, ring and hollow mark, the ranges and the day labels.
tracks    File ▸ Save as track… over dump_tiles.py's sessions with the start line moved: `track_db.make_entry`'s entry, and what
          the same recording is timed by when it is opened again.

Run from the repo root, jailed, in UTC:
  TZ=UTC QT_QPA_PLATFORM=offscreen PACER_APP_SUPPORT_JAIL=1 .pixi/envs/default/bin/python web/src/analysis/dump_diary.py [out.json]
"""

import datetime as dt
import json
import math
import os
import random
import sys
import tempfile
from types import SimpleNamespace

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_timing_line as tl  # noqa: E402  (puts the repo root on sys.path, asserts the jail)

from studio import library, track_db  # noqa: E402
from studio import library_dialog as ld  # noqa: E402
from studio import session_record as sr
from studio.session_record_dialog import carried_over_line  # noqa: E402


def raw_record(rng):
    def some(*v):
        return rng.choice(v) if rng.random() < 0.6 else None
    return {k: v for k, v in {
        "conditions": some("dry", "damp", " Wet ", "mixed", "very wet", ""), "kart_no": some("12", "#12", " # 7", "DMAX 7", "dmax 7", "##", 12),
        "air_temp_c": some(24, 24.5, -3, 27, 0, True), "track_temp_c": some(38, 22.25, 33, 33.0), "humidity_pct": some(41, 51, 100, 0),
        "tyre_set": some("MG Yellow #3", "MG Yellow #4", "  ", " Vega "), "tyre_laps": some(0, 1, 42, 61, 62.9, -4), "pressure_unit": some("psi", "BAR", "kPa"),
        "cold_front": some(10, 0.7, 1.05), "cold_rear": some(10.5, 11), "hot_front": some(13, 13.55), "hot_rear": some(13.5, 1.0),
        "chassis": some("OTK 401R", "CRG"), "sprocket_front": some(11, 12, 0), "sprocket_rear": some(82, 83), "axle": some("H", "Medium"), "seat": some("5 mm back", "standard"),
        "notes": some("Late into C3\nagain", " ")}.items() if v is not None}


def one_record(rec):
    n = sr._norm_record(rec)
    return {"raw": rec, "empty": sr.is_empty(rec), "own": sr.own_kart_filled(rec), "norm": {k: n[k] for k in ("conditions", *sr.TEXT_FIELDS, *sr.NUM_FIELDS, *sr.INT_FIELDS, "pressure_unit") if n[k] not in ("", None)},
            "says": [sr.conditions_text(rec), sr.kart_no_text(rec), sr.tyre_text(rec), sr.pressure_text(rec), sr.kart_text(rec)], "line": sr.summary_line(rec)}


def records(rng):
    all_ = [raw_record(rng) for _ in range(260)] + [{}]
    pairs = []
    for _ in range(400):
        a, b = rng.randrange(len(all_)), rng.randrange(len(all_))
        when = rng.choice(("2026-06-14", None))
        # the dialog reads only stored records: an empty one is none
        ra, rb = [None if sr.is_empty(all_[k]) else sr._norm_record(all_[k]) for k in (a, b)]
        me, best = {"fingerprint": "a", "track": "T"}, {"fingerprint": "b", "track": "T", "best": 1.0, "date": when}
        fake = SimpleNamespace(_one_way=lambda t, w, best=best: ({"entries": [best]}, t), _record_for=lambda e, rb=rb: rb)
        laps = rng.randrange(0, 40)
        store = {"records": {} if ra is None else {"x": {**ra, "lap_count": laps, "updated": "2026-01-01T00:00:00"}}}
        pre = sr.prefill(store)
        pairs.append({"a": a, "b": b, "when": when, "diff": sr.comparable(all_[a], all_[b]), "karts": sr.kart_pair(all_[a], all_[b]),
                      "like": ld.LibraryDialog._comparability_text(fake, me, ra), "laps": laps, "carried": carried_over_line(pre),
                      "pre": {k: v for k, v in pre.items() if v not in ("", None)}})
    return {"all": [one_record(r) for r in all_], "pairs": pairs}


class Item:
    """What `_show_pb` draws on."""
    def __init__(self):
        self.data = [[], []]

    def setData(self, x, y, data=None):  # noqa: N802
        self.data = [list(x), list(y)]

    def setText(self, t):  # noqa: N802
        self.text = t


def chart(index, recs, entry):
    out, box = {}, {}
    d = SimpleNamespace(_index=index, _entries=index["entries"], _records={"records": recs}, _summary=Item(), _pb_title=Item(), _pb_curve=Item(), _pb_wet=Item(), _pb_rings=Item(),
                        _set_pb_axes=lambda on: None, _set_pb_empty=lambda m: box.update(empty=m), _frame_pb=lambda xs, ys: box.update(x=ld._pb_x_range(xs), y=ld._pb_y_range(ys)))
    d._one_way = lambda t, r: ld.LibraryDialog._one_way(d, t, r)
    way = library.rotation_of(entry)
    ld.LibraryDialog._show_summary(d, entry["track"], way)
    ld.LibraryDialog._show_pb(d, entry["track"], way)
    out.update(summary=d._summary.text, title=d._pb_title.text, empty=box.get("empty"), pts=d._pb_curve.data, wet=d._pb_wet.data[0], rings=d._pb_rings.data[0], x=box.get("x"), y=box.get("y"))
    if box.get("x"):
        axis = ld._SessionDateAxis(orientation="bottom")
        axis.set_session_days(d._pb_curve.data[0])
        size = 420
        from PySide6.QtGui import QFontMetrics
        axis.fontMetrics = QFontMetrics(axis.font())   # what its first paint sets
        axis.tickValues(*box["x"], size)
        out["byDay"] = axis._day_mode
        if axis._day_mode:
            label = QFontMetrics(axis.style.get("tickFont") or axis.font()).horizontalAdvance("0000-00-00") + ld.theme.SPACE_S
            out.update(size=size, label=label, days=[math.floor(v / 86400) for v in axis._day_ticks(*box["x"], size)])
    best = library.best_entry(library.one_way(index, way), entry["track"])
    out["best"] = best and best["fingerprint"]
    return out


def libraries(rng):
    out = []
    for _ in range(120):
        rows, recs, days = [], {}, rng.choice((1, 3, 12, 40, 400))
        base = 44 + rng.random()
        for k in range(rng.randint(1, 9)):
            start = dt.datetime(2026, 1, 3, 9, tzinfo=dt.UTC) + dt.timedelta(days=rng.randrange(days), minutes=rng.randrange(600))
            if rows and rows[-1].get("start_ms") and rng.random() < 0.25:
                start = dt.datetime.fromtimestamp(rows[-1]["start_ms"] / 1000, dt.UTC) + dt.timedelta(seconds=rng.choice((0, 7, 59, 60, 61, 100)))
            e = {"fingerprint": f"GX{k:04d}", "stem": "x", "track": rng.choice(("Bowl", "Bowl", "Bowl", "Ring")), "date": start.date().isoformat(), "start_ms": int(start.timestamp() * 1000), "rotation": rng.choice((1, 1, 1, -1, 0)),
                 "lap_count": 9, "best": round(rng.choice((base, base + rng.random() * 2, base - rng.random() / 3, base - 0.07, base + rng.randint(-9, 9) / 100)), 5) + 1e-6, "theoretical": None,
                 "verified": rng.random() > 0.1, "degraded": rng.random() < 0.08, "dropout": rng.random() < 0.08, "paths": []}
            if rng.random() < 0.1:
                e["date"] = None
                e.pop("start_ms")
            elif rng.random() < 0.08:
                e.pop("start_ms")
            if rng.random() < 0.07:
                e["best"] = None
            if rng.random() < 0.3:
                recs[e["fingerprint"]] = sr._norm_record({"conditions": rng.choice(("wet", "wet", "damp", "dry"))})
            rows.append(e)
        index = {"version": library.VERSION, "entries": rows}
        out.append({"rows": [[e["fingerprint"], e["track"], e["date"], e.get("start_ms") or 0, e["rotation"], e["best"], library.trust_label(e) or "", (recs.get(e["fingerprint"]) or {}).get("conditions") == "wet"] for e in rows],
                    "charts": [chart(index, recs, e) for e in rows]})
    return out


def tracks(tmp):
    from studio.session import Session

    def one(name, s):
        if not s.valid_lap_ids():
            return None
        line = s._sector_seg_at(0.37)
        s._build_gmeter(None, None, None)
        view = tl.view_on(s, os.path.join(tmp, f"{name}.pacer.json"))
        view._on_lines(line, [])
        view._on_lines(line, s.suggest_sectors(2))
        import glob
        paths = sorted(glob.glob(os.path.join(tmp, name, "*.MP4")))
        centroid, bbox = s.track_location()
        start, sectors = s.timing_lines_latlon()
        entry = track_db.make_entry("Mine", centroid, start, sectors, bbox=bbox)
        track_db.save_track(entry)
        again = Session.load(paths)
        out = {"line": tl.seg4(s.start_line), "sectors": [tl.seg4(x) for x in s.sector_lines], "entry": entry,
               "again": {"name": again.track_name, "verified": bool(again.timing_verified), "line": tl.seg4(again.start_line), "sectors": [tl.seg4(x) for x in again.sector_lines],
                         "laps": [[float(again.lap_time(i)), i in set(again.valid_lap_ids())] for i in range(max(0, int(again.lap_count()) - 1))]}}
        os.remove(track_db.db_path())
        return out
    return tl.dt.load_sessions(tmp, one)


def main(out_path):
    from studio.dev._jail import divert_app_support
    divert_app_support("pacer-web-diary-")
    from PySide6.QtWidgets import QApplication
    _app = QApplication.instance() or QApplication([])  # noqa: F841
    rng = random.Random(172)
    with tempfile.TemporaryDirectory(prefix="pacer-web-diary-") as tmp:
        out = {"generator": "web/src/analysis/dump_diary.py", "records": records(rng), "libraries": libraries(rng), "tracks": tracks(tmp)}
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(out, f, separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes)")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "diary.json"))
