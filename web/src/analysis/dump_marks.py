"""WEB-113: the desktop's derived marks, the band that draws them and the , / . jumps —
fixtures/marks.json, replayed by check.mjs through ./marks.ts and ../video/marksBand.ts.

    PACER_APP_SUPPORT_JAIL=1 QT_QPA_PLATFORM=offscreen <main checkout env python> \
        web/src/analysis/dump_marks.py [OUT.json]

Everything is the REAL desktop code: `Session.auto_marks` (on the synthetic sessions dump_oracle.py
cuts, and unbound on stand-ins for the seeded ones), `marks.merge`, `video_view._MarksBand.runs`,
`.describe_at` and `._refresh_tooltip`, `marks_panel.MarksPanel._sync_suppressed_note` and
`app.StudioWindow._jump_to_mark` with its status line, on stand-ins for the widgets.

ONE STEP IS THE WEB'S (WEB-113.21): its bar runs the picture's clock, so a lap-derived mark's telemetry
times are put through `MediaClock.to_media` before the band and the jump see them, and a degraded run
keeps its cells' own media seconds. The words (a dropout's length, a reason) are made before that.
No wall clock is read: the output does not depend on the time zone. `real_of` is the same read off a
loaded Session (dump_oracle.py --real).
"""
import json
import os
import sys
import tempfile
from types import SimpleNamespace

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_oracle as do  # noqa: E402  (jailed; puts the repository on the path)

from studio import data_quality as dq  # noqa: E402
from studio import ingest, load, marks  # noqa: E402
from studio.dev import synth_gopro as sg  # noqa: E402
from studio.session import Session  # noqa: E402

WIDTHS = (300, 101, 1385)


def on_bar(auto, to_media):
    """The merged list on the bar's clock."""
    out = []
    for m in auto:
        if m["type"] != marks.TYPE_DEGRADED:
            m = {**m, "t": float(to_media(m["t"])), "t_end": float(to_media(m["t_end"]))}
        out.append(m)
    return marks.merge(out, [])


def band(ms, t0, t1):
    """`_MarksBand` over a bar spanning [t0, t1]: its runs at each width, the hover at the first."""
    from studio.video_view import _MarksBand
    out = {"t0": t0, "t1": t1, "widths": {}}
    for span in WIDTHS:
        f = SimpleNamespace(_marks=ms, _PIN_W=_MarksBand._PIN_W, _span_s=lambda: (t0, t1),
                            _slider=SimpleNamespace(_travel=lambda span=span: (0, span, 0)))
        f.runs = lambda f=f: _MarksBand.runs(f)
        runs = f.runs()
        px = sorted({0, span - 1, *range(0, span, 23), *(x + d for x, w, _m in runs for d in (-1, 0, w - 1, w))} - {-1, span})
        out["widths"][str(span)] = {"runs": [[x, w, ms.index(m)] for x, w, m in runs],
                                    "hover": [[x, _MarksBand.describe_at(f, x)] for x in px] if span == WIDTHS[0] else []}
    return out


def jumps(ms, hi):
    """`_jump_to_mark` from beside, just before and just after every mark and from both ends: where the
    picture is sent (None: nowhere) and the status line."""
    from studio.app import StudioWindow
    out = []
    at = sorted({0.0, hi, hi / 2, *(max(m["t"] + d, 0.0) for m in ms for d in (-1.0, -0.06, -0.04, 0.0, 0.04, 0.06, 1.0))})
    for t in at:
        for direction in (1, -1):
            sent, said = [], []
            view = SimpleNamespace(_comparing=lambda: False, leave_compare_for_seek=lambda _t: None, follow_jump=lambda _t: None,
                                   video=SimpleNamespace(seek=sent.append))
            win = SimpleNamespace(view=view, _marks=ms, _playhead_time=lambda t=t: t,
                                  statusBar=lambda said=said: SimpleNamespace(showMessage=lambda text, _ms: said.append(text)))
            StudioWindow._jump_to_mark(win, direction)
            out.append([t, direction, sent[0] if sent else None, said[0]])
    return out


def case_of(auto, short, to_media, hi, window):
    from studio import marks_panel
    from studio.video_view import _MarksBand
    ms = on_bar(auto, to_media)
    tips, notes = [], []
    _MarksBand._refresh_tooltip(SimpleNamespace(_marks=ms, setToolTip=tips.append, setAccessibleDescription=lambda _t: None))
    marks_panel.MarksPanel._sync_suppressed_note(SimpleNamespace(
        _suppressed=short, suppressed_note=SimpleNamespace(setVisible=lambda _v: None, setText=notes.append)))
    return {"short": short, "rest": tips[-1], "shortNote": notes[-1] if notes else "",
            "marks": [[m["type"], m["t"], m["t_end"], m["colour"], f"{marks.TYPE_LABEL[m['type']]} — {marks.summary(m)}"] for m in ms],
            "bands": [band(ms, 0.0, hi), band(ms, *window)], "jumps": jumps(ms, hi)}


def real_of(s):
    ids = s.valid_lap_ids()
    a, b = s.lap_window(ids[len(ids) // 2]) if ids else (0.0, 60.0)
    return case_of(*s.auto_marks(), s.media_clock.to_media, float(sum(c.duration for c in s.chapters.chapters)),
                   (float(s.media_clock.to_media(a)), float(s.media_clock.to_media(b))))


def seeded(name, cls, laps=(), excluded=(), cell=1.0, reports=True, lag=0.0, hi=None, window=None):
    """`laps`: (lap id, start, end, its dropout spans); `excluded`: (lap id, start, end, why or None)."""
    cls = np.asarray(cls, np.int8)
    n = len(cls)
    tl = dq.QualityTimeline(cell_s=cell, cls=cls, n=np.full(n, 10, np.int32), dropped=np.zeros(n, np.int32),
                            dop=np.ones(n), reports_quality=reports)
    win = {i: (a, b) for i, a, b, *_ in [*laps, *excluded]}
    why = {i: w for i, _a, _b, w in excluded}
    s = SimpleNamespace(valid_lap_ids=lambda: [x[0] for x in laps], lap_window=win.get,
                        lap_dropout_spans=lambda i: next(x[3] for x in laps if x[0] == i),
                        excluded_lap_ids=lambda: [x[0] for x in excluded], excluded_lap_reasons=lambda: why,
                        _exclusion_why=lambda _i, r: r, _graded_timeline=lambda: tl)
    hi = hi or n * cell
    return {"name": name, "input": {"cls": cls.tolist(), "cellS": cell, "lag": lag, "laps": [list(x) for x in laps],
                                    "excluded": [list(x) for x in excluded]},
            "want": case_of(*Session.auto_marks(s), lambda t: t + lag, hi, window or (hi * 0.3, hi * 0.5))}


def seeds():
    G, M, P, N, U = dq.GOOD, dq.MODERATE, dq.POOR, dq.NO_FIX, dq.UNREPORTED
    why = "ends 22 m from its start, heading the other way"
    return [
        seeded("nothing", [G] * 120),
        seeded("GPS5: not reported", [U] * 120),
        seeded("only short runs", [G] * 20 + [P] * 4 + [G] * 20 + [M] * 1 + [G] * 60),
        seeded("one short run", [G] * 20 + [P] * 4 + [G] * 60),
        seeded("one class each, 5 s to the bar's end", [N] * 5 + [G] * 40 + [P] * 5 + [G] * 40 + [M] * 5 + [G] * 40 + [N] * 6),
        seeded("mixed classes", [G] * 10 + [P] * 8 + [M] * 7 + [G] * 30 + [M] * 3 + [N] * 1 + [P] * 1 + [G] * 40),
        seeded("1.5 s cells: a half second to round", [G] * 20 + [N, P, M, M, M, M, M] + [G] * 20 + [P] * 3 + [G] * 9, cell=1.5),
        seeded("1.25 s cells over two hours", ([G] * 900 + [M] * 20 + [P] * 3 + [G] * 277) * 6, cell=1.25, hi=8990.0),
        seeded("a hole two laps share, either way round", [G] * 300, lag=0.13, laps=[
            (1, 20.0, 90.0, [(33.1, 33.75), (89.7, 90.9)]), (2, 90.0, 160.0, [(89.7, 90.9), (159.4, 160.2)]),
            (3, 160.0, 230.0, [(159.4, 160.2), (200.0, 206.05)])]),
        seeded("excluded laps", [G] * 300, lag=-0.2, laps=[(2, 100.0, 170.0, [])], excluded=[
            (1, 20.0, 100.0, why), (3, 170.0, 200.5, "off the session median"), (4, 200.5, 290.0, "the kart stopped during it")]),
        seeded("all three over one second", [G] * 60 + [P] * 10 + [M] * 2 + [G] * 128, laps=[(1, 20.0, 90.0, [(61.0, 69.0), (64.0, 64.4)])],
               excluded=[(2, 60.0, 130.0, "off the session median")], window=(60.0, 72.0)),
        seeded("a mark at a window's edges", [G] * 50 + [P] * 10 + [G] * 40, window=(60.0, 80.0)),
        seeded("a window inside a mark", [G] * 10 + [P] * 80 + [G] * 10, window=(40.0, 55.0)),
        seeded("pins at both ends", [G] * 7000, laps=[(1, 0.0, 7000.0, [(0.0, 0.4), (3500.0, 3500.5), (6999.4, 7000.0)])]),
    ]


def main(out_path):
    from studio.dev._jail import divert_app_support
    divert_app_support("pacer-web-marks-")
    sessions = {}
    with tempfile.TemporaryDirectory() as tmp:
        for name, args in [*do.CASES, do.CUT_CASE]:
            paths = list(sg.generate(os.path.join(tmp, name), **args).paths)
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
            sessions[name] = real_of(Session.load(paths))
        ingest.read_recording = load.read_recording = do.READ
    with open(out_path, "w") as f:
        json.dump({"generator": "web/src/analysis/dump_marks.py", "sessions": sessions, "seeded": seeds()}, f,
                  separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): " + ", ".join(
        f"{k} {[m[0] for m in v['marks']]} +{v['short']}" for k, v in sessions.items()))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "marks.json"))
