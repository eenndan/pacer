"""WEB-97: the comparison video's oracle — fixtures/compare_export.json, read by check.mjs (its last block).

`sessions`: what the REAL desktop renderer would draw, with nothing rendered: per synthetic session
(dump_oracle.CASES and its cut case, loaded as dump_slowlaps.py loads them) and per pair of laps
(the best against the slowest and back, two that are not the best, one with a ⚠ lap where the
session has one), `export_compare.build_compare_spec`, `with_finish_frame`, `frame_times`,
`lock_to_track`, `build_frames` and `_PaneStream.index_for`. Per pair: the frame count and, for the
first and last frames and every 41st between, [i, pane A's media time, pane B's frame index, the
track fraction, the two captions, the two speeds, the Δ run, its burned colour as level / ahead /
behind]. The frame rate is the source's (WEB-8), as the web renders: 30000/1001, and 60000/1001 too.

`geometry`: `compare_geometry` in both layouts at every resolution the desktop's picker offers and
`vt_target_bitrate` at both qualities, for the frames cameras record and for panes past the 4K cap.
`boxes` (WEB-113.10): where the real `ComparePainter` puts each pill, the seam and the progress bar
in both layouts, given stand-in pill widths (the browser's font is its own); `choices`: the picker's
rows, their words and which answer each opens on, read off the real dialog's combos.
`names`: the save panel's default name, from the real `ExportController._compare_door` and
`_export_default` on a stand-in window that cancels the panel.

Run from the repo root, jailed:
  QT_QPA_PLATFORM=offscreen PACER_APP_SUPPORT_JAIL=1 .pixi/envs/default/bin/python \
      web/src/analysis/dump_compare_export.py [out.json]
"""

import json
import os
import sys
import tempfile
from contextlib import nullcontext
from types import SimpleNamespace

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_oracle as do  # noqa: E402  (puts the repo root on sys.path, asserts the jail)
import numpy as np  # noqa: E402

from studio import data_quality, ingest, load  # noqa: E402
from studio import export_compare as ec
from studio import export_video as ev
from studio.dev import synth_gopro as sg  # noqa: E402
from studio.export_controller import ExportController  # noqa: E402
from studio.export_palette import EXPORT  # noqa: E402
from studio.session import Session  # noqa: E402

RATES = (30000 / 1001, 60000 / 1001)
SOURCES = [(1920, 1080), (3840, 2160), (5312, 2988), (2704, 1520), (1280, 720), (320, 180), (5312, 4648),
           (1080, 1920), (2160, 3840), (1920, 1440), (4000, 3000), (853, 481), (3840, 1080), (5120, 1440), (1233, 1080)]


def pairs_of(s):
    ids = s.valid_lap_ids()
    best = s.best_lap_id()
    warned = data_quality.not_counted_ids(s)
    clean = [i for i in ids if i not in warned]
    others = sorted((i for i in clean if i != best), key=s.lap_time)
    out = [(best, others[-1]), (others[-1], best)] if others else []
    out += [(others[0], others[1])] if len(others) > 1 else []
    out += [(i, best) for i in sorted(warned) if i in ids][:1] + [(best, i) for i in sorted(warned) if i in ids][1:2]
    return out


def pair_case(s, a, b, fps, other=None):
    """`other`: lap `b` is that session's, labelled as `_compare_door` does (WEB-192)."""
    sb = other or s
    cfg = ec.CompareConfig(fps=fps)
    spec = ec.build_compare_spec(s, "", a, b, config=cfg, **({"session_b": other, "label_a": f"LAP {a + 1}", "label_b": f"REF LAP {b + 1}"} if other else {}))
    try:
        spec = ev.with_finish_frame(spec, fps)
        times = ev.frame_times(spec.t0, spec.t1, fps)
        lock = ec.lock_to_track(s, a, sb, b, times)
        frames = ec.build_frames(spec, lock)
        stream = ec._PaneStream(spec.spec_b(), 2, 2, fps, False, "")
        n = len(times)
        rows = []
        for i in sorted({0, 1, *range(2, n, 41), n - 3, n - 2, n - 1}):
            f = frames[i]
            colour = EXPORT.neutral if f.neutral else ev.burned_delta_colour(f.delta, "default")
            tone = {EXPORT.neutral: "level", EXPORT.ahead: "ahead", EXPORT.behind: "behind"}[colour]
            rows.append([i, float(times[i]), stream.index_for(float(lock.t_b_media[i])), f.fraction,
                         f.caption_a, f.caption_b, f.speed_a, f.speed_b, f.delta_run, tone])
        return {"a": a + 1, "b": b + 1, "fps": fps, "n": n, "prefix": f"{spec.label_a} vs {spec.label_b}", "rows": rows}
    finally:
        spec.cleanup()


def session_case(s):
    return [pair_case(s, a, b, fps) for a, b in pairs_of(s) for fps in RATES]


SHORTS = [v for _t, v in ExportController._COMPARE_RES_OPTIONS]
QUALITIES = [v for _t, v in ExportController._EXPORT_QUALITY_OPTIONS]


def geometry():
    out = []
    for w, h in SOURCES:
        for layout in ec.LAYOUT_CHOICES:
            for short in SHORTS:
                g = ec.compare_geometry((w, h), (w, h), ec.CompareConfig(layout=layout, out_height=short))
                out.append({"src": [w, h], "layout": layout, "short": short, "out": [g.out_w, g.out_h], "pane": [g.pane_w, g.pane_h],
                            "bitrate": {q: [ev.vt_target_bitrate(g.out_w, g.out_h, r, ev.quality_params(q)[0]) for r in RATES]
                                        for q in QUALITIES}})
    return out


class Strokes:
    """A stand-in QPainter: the pen widths, lines and rectangles _paint_seam / _paint_progress ask for."""

    def __init__(self):
        self.w, self.got = 0.0, []

    def setPen(self, pen):
        self.w = pen.widthF() if hasattr(pen, "widthF") else 0.0

    def setBrush(self, _b):
        pass

    def drawLine(self, a, b):
        self.got.append([a.x() - (self.w / 2 if a.x() == b.x() else 0), a.y() - (self.w / 2 if a.y() == b.y() else 0),
                         (b.x() - a.x()) or self.w, (b.y() - a.y()) or self.w])

    def drawRect(self, r):
        self.got.append(rect(r))


def rect(r):
    return [r.x(), r.y(), r.width(), r.height()]


def boxes():
    out = []
    for w, h in ((1920, 1080), (1080, 1920), (320, 180)):
        for layout in ec.LAYOUT_CHOICES:
            cfg = ec.CompareConfig(layout=layout)
            g = ec.compare_geometry((w, h), (w, h), cfg)
            p = ec.ComparePainter(g, cfg, [], "")
            u = p._unit
            p._caption_w, p._readout_w, p._delta_w = widths = u * 0.31, u * 0.17, u * 0.42
            seam, bar = Strokes(), Strokes()
            p._paint_seam(seam)
            p._paint_progress(bar, 1.0)
            out.append({"src": [w, h], "layout": layout, "widths": widths,
                        "captions": [rect(p._corner(g.pane_rect(k), k, widths[0], p._caption_h, True)) for k in (0, 1)],
                        "speeds": [rect(p._corner(g.pane_rect(k), k, widths[1], p._readout_h, False)) for k in (0, 1)],
                        "delta": rect(p.delta_box()), "halo": seam.got[0], "seam": seam.got[1], "bar": bar.got[1]})
    return out


class Asked(ExportController):
    """The real _ask_compare_options on nothing: no window, no remembered answer, no probe."""

    def __init__(self):
        from PySide6.QtWidgets import QDialog, QVBoxLayout
        self.win = SimpleNamespace(_paths=[], session=None, _speed_unit="kmh")
        self._export_dialog = lambda _title: (lambda d: (d, QVBoxLayout(d)))(QDialog())
        self.compare_pair = self.compare_pass = lambda: None
        self._redraw_once_probed = lambda *_a: None
        self._export_pref_index = lambda _key, default, _n: default


def choices():
    """The real dialog's three rows as it first opens: label, answers, which one is preselected."""
    from PySide6.QtWidgets import QComboBox, QDialog, QFormLayout
    got = []

    def read(dlg):
        form = dlg.findChild(QFormLayout)
        for c in dlg.findChildren(QComboBox):
            got.append([form.labelForField(c).text(), [c.itemText(i) for i in range(c.count())], c.currentIndex()])
        return QDialog.Rejected

    real, QDialog.exec = QDialog.exec, read
    try:
        Asked()._ask_compare_options()
    finally:
        QDialog.exec = real
    assert len(got) == 3, got
    return [[*row, vals] for row, vals in zip(got, (list(ec.LAYOUT_CHOICES), SHORTS, QUALITIES), strict=True)]


def name_of(first, a, b):
    got = []
    stand = SimpleNamespace(
        win=SimpleNamespace(_paths=[first], _share_card_blocked=lambda: False, session=None),
        compare_pair=lambda: (a, b, None, False), _ask_compare_options=lambda: ec.CompareConfig(),
        _demo_open=lambda: False, _video_door=lambda: nullcontext(True))
    stand._export_save_path = lambda _title, suffix, _filt: got.append(
        os.path.basename(ExportController._export_default(stand, suffix, True)))   # and cancels
    ev.ffmpeg_available = lambda: True
    ExportController._compare_door(stand)
    return got[0]


def main(out_path):
    from studio.dev._jail import divert_app_support
    divert_app_support("pacer-web-compare-export-")
    from PySide6.QtWidgets import QApplication
    app = QApplication.instance() or QApplication([])  # noqa: F841 — the painter measures text, the dialog is a widget
    sessions = {}
    with tempfile.TemporaryDirectory() as tmp:
        for name, args in [*do.CASES, do.CUT_CASE]:
            paths = list(sg.generate(os.path.join(tmp, name), **args).paths)
            reader = do.READ
            if name == "damaged":
                reader = lambda p: do.damage(do.READ(p))  # noqa: E731
            elif name == "cut":
                ingest.read_recording = load.read_recording = do.READ
                first = Session.load(paths)
                k = min(first.valid_lap_ids(), key=first.lap_time)
                c = max(first.corners.corner_list(), key=lambda c: c.turn_deg)
                t, d, _e = first._lap_time_dist_elapsed(k)
                reader = do.cut(tuple(first.media_clock.to_media(float(np.interp(x, d, t))) for x in (c.enter, c.exit)))
            ingest.read_recording = load.read_recording = reader
            sessions[name] = session_case(Session.load(paths))
        ingest.read_recording = load.read_recording = do.READ
    names = [{"file": f, "a": a + 1, "b": b + 1, "want": name_of(f, a, b)}
             for f, a, b in (("GX010067.MP4", 13, 14), ("a.b.mov", 0, 9))]
    with open(out_path, "w") as f:
        json.dump({"generator": "web/src/analysis/dump_compare_export.py", "sessions": sessions,
                   "geometry": geometry(), "boxes": boxes(), "choices": choices(), "names": names}, f, separators=(",", ":"), ensure_ascii=False)
    tones = {}
    for cs in sessions.values():
        for c in cs:
            for r in c["rows"]:
                tones[r[-1]] = tones.get(r[-1], 0) + 1
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): "
          + ", ".join(f"{k} {[(c['a'], c['b'], c['n']) for c in v]}" for k, v in sessions.items()) + f"; tones {tones}; names {names}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "compare_export.json"))
