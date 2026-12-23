"""WEB-155: comparing with a lap of another recording, the desktop's answers — fixtures/cross.json, read by check.mjs.

Every recording is one of dump_oracle.py's synthetic ones ("known", "unknown", "damaged", "cut": their raw
columns are already in oracle.json / corners.json), its fixes edited by the few `ops` named below. The ops
ride in the fixture and check.mjs applies the same ones to the same columns, so no raw column is stored here:

  ["reverse"]             the same places driven backwards (positions and speeds in reverse order)
  ["day", ms]             every stamp later by that much: another outing
  ["wander", m]           the line moved by up to `m` metres, slowly: another drive of the circuit
  ["scale", k, e, y, x]   the whole trace k times as long north, k*e east, about that latitude and longitude
  ["move", dlat, dlon]    the circuit elsewhere
  ["cut", n]              the first n fixes only
  ["none"]                no fix at all

Per pair, `Session.set_reference_session`'s sentence, or what the loaded reference then says: its label, the laps
pane B may show, and per lap A and lap B, at instants inside the laps, both Δ badges as shown and as they run,
where pane B settles, pane A's time for pane B's place, the ghost; the Δ chart's curves; the captions, off the
real CompareController methods on a stand-in window. `rows`: library.reference_refusal;
`drawable`: cross_reference.fit_is_drawable (the length guard leaves no pair whose fit is near and the wrong size).

WEB-171, per accepted pair: `shading`, the real speed chart's gain shading against the reference; `corners`, the real CornerTable of lap A's picks with the reference loaded, in km/h and mph, its
heads and hovers; `hero`, what CentralView._update_diff_box hands to the full screen's readout with "vs ideal" on and off;
`seamTip`; and `same`: which of the Laps table's cells, bars and hovers, the CORNERS / STRAIGHTS / BRAKING / COASTING reports and the
coaching rows a loaded reference leaves as they are (every one: the web then reads no reference there).
`seam`: CompareController._set_seam over seeded gaps; `own`: the seam's words for a pair of one recording; `atPass`: the big
readout's words at a pass.

Run from the repo root, jailed (UTC, as dump_report.py):
  QT_QPA_PLATFORM=offscreen PACER_APP_SUPPORT_JAIL=1 .pixi/envs/default/bin/python web/src/analysis/dump_cross.py [out.json]
"""
import json
import math
import os
import sys
import tempfile
import time
from types import MethodType, SimpleNamespace

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_chart_ink as di  # noqa: E402
import dump_fullscreen as df  # noqa: E402
import dump_oracle as do  # noqa: E402  (puts the repo root on sys.path, asserts the jail)
import dump_parity as dp  # noqa: E402
import dump_tiles as dt  # noqa: E402

from studio import (  # noqa: E402
    central_view,
    coaching,
    cross_reference,
    data_quality,
    ingest,
    library,
    load,
)
from studio.lap_table import DELTA_BAR_ROLE, CornerTable, LapTable  # noqa: E402
from studio.session import REFERENCE_ID, Session  # noqa: E402

os.environ["TZ"] = "UTC"
time.tzset()

DAY = 86_400_000
FIT_SCALES = (-1.0, 0.0, 0.5, 0.909, 0.9091, 1.0, 1.0999, 1.1, 1.1001, 2.0)   # beside each RMS: may the line be drawn
LINE = [45.99994585, -30.998516]   # the middle of the demo circuit's start line: a trace resized about it still crosses it
RECORDINGS = {
    "known": ("known", []), "cut": ("cut", []), "damaged": ("damaged", []), "unknown": ("unknown", []),
    "unknown, another day": ("unknown", [["day", DAY], ["wander", 1.5]]),
    "cut, driven backwards": ("cut", [["reverse"]]),
    "cut, copied": ("cut", []),
    "cut, half a lap": ("cut", [["cut", 300]]),
    "cut, a fifth larger": ("cut", [["scale", 1.2, 1.0, *LINE]]),
    "cut, a tenth larger": ("cut", [["scale", 1.0985, 1.0, *LINE]]),
    "cut, squashed": ("cut", [["scale", 1.3, 0.55, *LINE]]),
    "cut, at Sandown": ("cut", [["move", 51.37603659615385 - 45.9989659, -0.36095558076923084 + 30.9991256]]),
    "unknown, twice the size": ("unknown", [["day", DAY], ["scale", 2.2, 1.0, 45.0, -30.0]]),
    "no GPS": ("cut", [["none"]]),
}
# (primary, reference, a reference already loaded: its refusal then says what it keeps)
PAIRS = [
    ("known", "cut", None), ("cut", "known", None), ("known", "damaged", None), ("damaged", "cut", None),
    ("unknown", "unknown, another day", None), ("unknown, another day", "unknown", None),
    ("known", "cut, squashed", None),
    ("known", "unknown", None), ("known", "unknown", "cut"), ("unknown", "unknown, twice the size", None),
    ("cut", "cut, copied", None), ("known", "cut, driven backwards", None), ("cut, driven backwards", "known", None),
    ("known", "cut, half a lap", None), ("known", "cut, a fifth larger", None), ("known", "cut, a fifth larger", "cut"),
    ("cut, half a lap", "known", None), ("known", "cut, a tenth larger", None),
    ("known", "cut, at Sandown", None), ("known", "no GPS", None), ("no GPS", "known", None),
]


def edit(got, ops):
    """`ingest.read_recording`'s answer with `ops` applied to its fixes."""
    import pacer
    samples, spans, naive, *rest = got
    keys = ("lat", "lon", "altitude", "full_speed", "ground_speed", "timestamp_ms", "dop", "fix")
    c = {k: [getattr(s, k) for s in samples] for k in keys}
    for op, *a in ops:
        n = len(c["lat"])
        if op == "reverse":
            for k in keys[:5]:
                c[k] = c[k][::-1]
        elif op == "day":
            c["timestamp_ms"] = [t + a[0] for t in c["timestamp_ms"]]
        elif op == "wander":
            c["lat"] = [v + a[0] / 111_200.0 * math.sin(i / 97.0) for i, v in enumerate(c["lat"])]
            c["lon"] = [v + a[0] / 77_000.0 * math.sin(i / 61.0) for i, v in enumerate(c["lon"])]
        elif op == "scale":
            y0, x0 = a[2:]
            c["lat"] = [y0 + a[0] * (v - y0) for v in c["lat"]]
            c["lon"] = [x0 + a[0] * a[1] * (v - x0) for v in c["lon"]]
        elif op == "move":
            c["lat"] = [v + a[0] for v in c["lat"]]
            c["lon"] = [v + a[1] for v in c["lon"]]
        else:
            n = a[0] if op == "cut" else 0
            c = {k: v[:n] for k, v in c.items()}
            spans, naive = spans[:n], naive[:n]
    return ([pacer.GPSSample(**{k: c[k][i] for k in keys}) for i in range(len(c["lat"]))], spans, naive, *rest)


def loads(tmp):
    """{name: Session}, each from files of its own path (a copy is a copy, not the same file)."""
    out = {}

    def one(base, s):
        read, paths = ingest.read_recording, [c.path for c in s.chapters.chapters]
        for name, (b, ops) in RECORDINGS.items():
            if b != base:
                continue
            ingest.read_recording = load.read_recording = lambda p, ops=ops: edit(read(p), ops)
            folder = os.path.join(tmp, f"r{len(out)}")
            os.makedirs(folder)
            mine = [os.path.join(folder, os.path.basename(p)) for p in paths]
            for p, q in zip(paths, mine, strict=True):
                os.link(p, q)
            out[name] = Session.load(mine)
        ingest.read_recording = load.read_recording = read
    dt.load_sessions(tmp, one)
    return out


def captions(s, ref, a, b, cross=True):
    """CompareController's own words for lap `a` beside the reference's lap `b` (not `cross`: beside lap `b` of its own)."""
    from studio.compare_controller import CompareController as CC
    seam = {}
    win = SimpleNamespace(session=s, _session_b=ref, _compare_a=a, _compare_b=b, _ref_lap_b=b if cross else None, _cross=cross, _anchor=None,
                          transport_sentence=lambda: "playing",
                          video=SimpleNamespace(set_seam_shown=lambda on: seam.update(on=on),
                                                set_seam_pair=lambda caption, tip: seam.update(caption=caption, tip=tip)))
    for name in ("_cross_caption_b", "_ref_choice_label", "_sync_seam_pair", "_gap_flagged", "pair_is_flagged"):
        setattr(win, name, MethodType(getattr(CC, name), win))
    win._sync_seam_pair()
    tip = seam["tip"].split("\n", 1)[1]   # the first line is the transport's
    if not cross:
        return [seam["caption"], tip, win.pair_is_flagged()]
    return {"tip": tip, "b": win._cross_caption_b(ref, b), "item": win._ref_choice_label(ref, b), "seam": seam["caption"] if seam["on"] else None,
            "neutral": [win.pair_is_flagged(), win._gap_flagged(b)]}


def corner_cells(s, laps):
    """dump_parity.corner_tables' cells for `laps` alone, and the Δ column's head."""
    class Some:
        def __getattr__(self, name):
            return getattr(s, name)

        def valid_lap_ids(self):
            return laps
    view = CornerTable(s)
    head = view.table.horizontalHeaderItem(2).text()
    view.deleteLater()
    return {"head": head, **dp.corner_tables(Some())}


def laps_grid(s):
    """Every cell of the Laps table as it is drawn: text, bar, hover; and its heads."""
    view = LapTable(s)
    view.refresh()
    t = view.table
    out = [[(i.text(), repr(i.data(DELTA_BAR_ROLE)), i.toolTip()) for i in (t.item(r, c) for c in range(t.columnCount())) if i]
           for r in range(t.rowCount())]
    heads = [(t.horizontalHeaderItem(c).text(), t.horizontalHeaderItem(c).toolTip()) for c in range(t.columnCount())]
    view.deleteLater()
    return out, heads


def untouched(s):
    """What the Laps table, Stats and the coaching page say, to be asked with and without a reference."""
    return {"laps": repr(laps_grid(s)), "corners": repr(s.corner_report()), "phases": repr(s.phase_report()), "coasting": repr(s.coast_report()),
            "braking": repr(s.brake_report()), "straights": repr(s.straights_report()),
            "consistency": repr(s.corner_consistency()), "coaching": repr(coaching.shown_rows(s.coaching_opportunities()))}


def shading(s, laps):
    """Per lap the shaded runs [sign, from, to] of the 400 places along the reference lap, and the legend's words."""
    from studio.plots_view import PlotsView
    pv, out = PlotsView(s), []
    for lap in laps:
        pv.set_laps([lap])
        assert pv.gain_pair([lap, REFERENCE_ID]) == (lap, REFERENCE_ID)
        sign = pv._gain_sign
        rows = [label.text for sample, label in pv._speed_legend.items if sample.item in pv._gain_samples]
        out.append([lap + 1, di.runs(sign) if sign is not None else [], rows])
    pv.deleteLater()
    return out


def hero(s, laps):
    """[lap, s into it, [Δ run, tone] with "vs ideal" on, and with it off]"""
    stand, _said = df.stand_for(s)
    on = SimpleNamespace(v=True)
    stand.ideal_readout_btn = SimpleNamespace(isChecked=lambda: on.v)
    out = []
    for lap in laps:
        t0 = s.lap_window(lap)[0]
        for t in [f * s.lap_time(lap) for f in (0.0031, 0.21, 0.5, 0.83, 0.97)] + [s.lap_time(lap) - 5e-7]:
            both = []
            for on.v in (True, False):
                stand._update_diff_box(t0 + t, 0.0, lap)
                text, colour, _tail = stand.video._live_delta
                both.append([text, df.tone_of(colour)])
            out.append([lap + 1, t, *both])
    return out


def seams():
    """[Δ, neutral, the seam's text, its tone]"""
    from studio.compare_controller import CompareController as CC
    out = []
    win = SimpleNamespace(_anchor=None, video=SimpleNamespace(set_seam_delta=lambda t, c: out[-1].extend([t, df.tone_of(c)])))
    for d in (None, 0.0, 0.004, -0.0049, 0.0051, -0.03, 0.0649, -0.065, 0.0651, 0.0699, -0.07, 0.0751, -0.31, 1.205, -12.3449):
        for neutral in (False, True):
            out.append([d, neutral])
            CC._set_seam(win, d, neutral=neutral)
    return out


def at_pass(s):
    """[stretch, Δ, neutral, typical, the big readout's Δ, its tone, what follows it] (CentralView._corner_readout's answer given)"""
    stand, _said = df.stand_for(s)
    lap, out = s.best_lap_id(), []
    stand.compare = SimpleNamespace(lap_b=0)
    for label in ("C4", "S2"):
        for d in (None, 0.0, 0.03, -0.0649, 0.0651, -0.07, 0.31, -10.14):
            for neutral in (False, True):
                for typical in (False, True):
                    stand._corner_readout = lambda _t, r=(label, d, neutral, typical): r
                    stand._update_diff_box(s.lap_window(lap)[0] + 5.0, 9.0, lap)
                    text, colour, tail = stand.video._live_delta
                    out.append([label, d, neutral, typical, text, df.tone_of(colour), tail])
    return out


def instants(lap_s):
    return [-1.0, 0.0, *(lap_s * f for f in (0.07, 0.21, 0.38, 0.5, 0.66, 0.83, 0.97)), lap_s - 1e-3, lap_s - 5e-7, lap_s, lap_s + 2.0]


def picks(s, first, most):
    """`first`, then a clean lap and a ⚠ one, then others: up to `most` valid laps."""
    rest = [i for i in s.valid_lap_ids() if i != first]
    clean, bad = [i for i in rest if not s.lap_out_of_bests(i)], [i for i in rest if s.lap_out_of_bests(i)]
    return [first, *clean[:1], *bad[:1], *clean[1:], *bad[1:]][:most]


def accepted(s, ref):
    adopted = s.reference_lap_id()
    laps_b = [i for i in picks(ref, adopted, 3) if i in s.reference_lap_choices()]
    best_d, view = s.best_lap_total_distance(), s._ref
    warp = s._best_to_reference()
    out = {"label": s.reference_label(), "geometric": s.reference_match_is_geometric(), "adopted": adopted + 1,
           "choices": [i + 1 for i in s.reference_lap_choices()], "rms": view.map_fit_rms, "scale": view.map_fit_scale,
           "drawn": view.overlay_xy is not None, "knots": warp and [list(map(float, w)) for w in warp],
           "own": s.reference_is_own_recording(), "a": [], "b": [], "curves": [], "says": []}
    for a in picks(s, s.best_lap_id(), 3) if s.valid_lap_ids() else []:
        t0 = s.lap_window(a)[0]
        rows = []
        for t in instants(s.lap_time(a)):
            x = s.plot_x_at_media_time(a, t0 + t, "distance", best_distance=best_d)
            rows.append([t, s.delta_at_lap(a, t0 + t), float(s.lap_delta_shown(a, t0 + t)),
                         [ref.media_time_at_plot_x(b, x, "distance", best_distance=best_d) - ref.lap_window(b)[0] for b in laps_b]])
        out["a"].append([a + 1, rows])
        _base, speed, delta = s.delta([a], "distance")
        out["curves"].append([a + 1, do.b64(delta[a][0]), do.b64(delta[a][1]), do.b64(speed[a][1])])
        for b in laps_b:
            r0, rows = ref.lap_window(b)[0], []
            for t in instants(ref.lap_time(b)):
                run = s.reference_delta_vs_lap(a, r0 + t, b)
                rows.append([t, run, float(s.reference_delta_shown(a, r0 + t, b))])
            out["b"].append([a + 1, b + 1, rows])
            out["says"].append([a + 1, b + 1, captions(s, ref, a, b)])
    laps = [n - 1 for n, _rows in out["a"]]
    out["corners"], out["hero"], out["shading"] = corner_cells(s, laps), hero(s, laps), shading(s, laps)
    out["refSpeed"] = do.b64(speed[REFERENCE_ID][1]) if out["curves"] else None
    out["ghosts"] = []
    for b in laps_b:
        xy, r0, rows = s.reference_overlay_xy(b), ref.lap_window(b)[0], []
        for t in instants(ref.lap_time(b)):
            i = s.reference_overlay_index_at_progress(r0 + t, b)
            rows.append([t, None if i is None or xy is None else [float(xy[i, 0]), float(xy[i, 1])]])
        out["ghosts"].append([b + 1, rows])
    return out


ROW = {"stem": "x", "track": "Kart Planet", "lap_count": 5, "rotation": 1}


def rows(tmp):
    """library.reference_refusal over what a row can know: [row, open row or null, sentence or null]."""
    here = os.path.join(tmp, "row.mp4")
    open(here, "w").close()
    out = []
    for theirs, mine in [
        ({}, None), ({}, {}), ({"same": True}, {}), ({"missing": True}, {}), ({"same": True, "missing": True}, {}),
        ({"track": "Lonato"}, {}), ({"track": "Lonato", "missing": True}, {}), ({"track": None}, {}), ({"track": None, "rotation": -1}, {}),
        ({"lap_count": 0}, {}), ({"lap_count": 0, "rotation": -1}, {}), ({"rotation": -1}, {}), ({}, {"rotation": -1}),
        ({"rotation": 0}, {}), ({"rotation": -1}, {"rotation": 0}), ({"rotation": -1}, {"track": None}),
    ]:
        def entry(over, fp):
            e = {**ROW, **over}
            return {**e, "fingerprint": "open" if e.pop("same", False) else fp,
                    "paths": [os.path.join(tmp, "gone.mp4") if e.pop("missing", False) else here if fp == "row" else here + "x"]}
        said = library.reference_refusal(entry(theirs, "row"), None if mine is None else entry(mine, "open"))
        facts = [{"track": e["track"], "lapCount": e["lap_count"], "way": e["rotation"]} for e in ({**ROW, **theirs}, {**ROW, **(mine or {})})]
        out.append([{**facts[0], "same": bool(theirs.get("same")), "missing": bool(theirs.get("missing"))},
                    None if mine is None else facts[1], said])
    return out


def main(out_path):
    from studio.dev._jail import divert_app_support
    divert_app_support("pacer-web-cross-")
    from PySide6.QtWidgets import QApplication
    _app = QApplication.instance() or QApplication([])  # noqa: F841
    pairs = []
    with tempfile.TemporaryDirectory(prefix="pacer-web-cross-") as tmp:
        got = loads(tmp)
        said = rows(tmp)
        for mine, theirs, kept in PAIRS:
            s, ref = got[mine], got[theirs]
            for x in got.values():   # the other recording is read with no reference of its own, as the loader hands it
                x.clear_reference()
            if kept:
                assert s.set_reference_session(got[kept]) is None, (mine, kept)
            label = s.reference_label()
            before = untouched(s) if mine != "no GPS" else None
            why = s.set_reference_session(ref)
            case = {"primary": mine, "ref": theirs, "kept": label, "refused": why}
            if why is None:
                case |= accepted(s, ref)
                now = untouched(s)
                case["same"] = {k: now[k] == before[k] for k in now}
            pairs.append(case)
            print(f"{mine} <- {theirs}: {why or (case['label'], case['choices'], case['rms'], case['scale'], case['drawn'], len((case['knots'] or [[]])[0]))}")
        own = [[name, a + 1, b + 1, *captions(got[name], got[name], a, b, cross=False)]
               for name in ("known", "damaged") for a, b in [picks(got[name], got[name].best_lap_id(), 3)[:2], picks(got[name], got[name].best_lap_id(), 3)[::2]]]
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump({"generator": "web/src/analysis/dump_cross.py",
                   "recordings": {k: {"base": b, "ops": ops} for k, (b, ops) in RECORDINGS.items()},
                   "noGps": data_quality.NO_GPS_NO_REFERENCE, "pairs": pairs, "rows": said,
                   "seam": seams(), "leadTips": [central_view._IDEAL_CHIP_TIP, central_view._IDEAL_ONE_LAP_REASON, central_view._IDEAL_NONE_REASON],
                   "atPass": at_pass(got["known"]), "own": own,
                   "drawable": [[r, k, cross_reference.fit_is_drawable(r, k)] for r in (0.0, 11.99, 12.0, 12.01) for k in FIT_SCALES]}, f,
                  separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): {len(pairs)} pairs, {len(said)} rows")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "cross.json"))
