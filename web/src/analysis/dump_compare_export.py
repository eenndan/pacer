"""WEB-97: the comparison video's oracle — fixtures/compare_export.json, read by check.mjs (its last block).

`sessions`: what the REAL desktop renderer would draw, with nothing rendered: per synthetic session
(dump_oracle.CASES and its cut case, loaded as dump_slowlaps.py loads them) and per pair of laps
(the best against the slowest and back, two that are not the best, one with a ⚠ lap where the
session has one), `export_compare.build_compare_spec`, `with_finish_frame`, `frame_times`,
`lock_to_track`, `build_frames` and `_PaneStream.index_for`. Per pair: the frame count and, for the
first and last frames and every 41st between, [i, pane A's media time, pane B's frame index, the
track fraction, the two captions, the two speeds, the Δ run, its burned colour as level / ahead /
behind]. The frame rate is the source's (WEB-8), as the web renders: 30000/1001, and 60000/1001 too.

`geometry`: `compare_geometry` at the desktop picker's defaults (stacked, 1080p panes) and
`vt_target_bitrate` at "high", for the frames cameras record and for panes past the 4K-frame cap.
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


def pair_case(s, a, b, fps):
    cfg = ec.CompareConfig(fps=fps)
    spec = ec.build_compare_spec(s, "", a, b, config=cfg)
    try:
        spec = ev.with_finish_frame(spec, fps)
        times = ev.frame_times(spec.t0, spec.t1, fps)
        lock = ec.lock_to_track(s, a, s, b, times)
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


def geometry():
    out = []
    for w, h in SOURCES:
        g = ec.compare_geometry((w, h), (w, h), ec.CompareConfig())
        out.append({"src": [w, h], "out": [g.out_w, g.out_h], "pane": [g.pane_w, g.pane_h],
                    "bitrate": [ev.vt_target_bitrate(g.out_w, g.out_h, r, ev.quality_params("high")[0]) for r in RATES]})
    return out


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
                   "geometry": geometry(), "names": names}, f, separators=(",", ":"), ensure_ascii=False)
    tones = {}
    for cs in sessions.values():
        for c in cs:
            for r in c["rows"]:
                tones[r[-1]] = tones.get(r[-1], 0) + 1
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): "
          + ", ".join(f"{k} {[(c['a'], c['b'], c['n']) for c in v]}" for k, v in sessions.items()) + f"; tones {tones}; names {names}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "compare_export.json"))
