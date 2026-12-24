"""WEB-181: the lap race's oracle — fixtures/race.json, read by check.mjs.

The real `Session.race_tracks` (which laps are raced, in what order, which are not and why), `lap_race.race_state` at a grid of race
times, and the card's words over it (`race_controller.pack_rows` / `excluded_line` / `readout_text`, `race_ladder.interval_text` /
`spread_text`), on the synthetic sessions of dump_oracle.CASES and its cut case (ten laps, one off the line).

Each session as it is, then `ranked` (its trust set to a confirmed line) and `estimated` (the same with the media clock's wider ties):
the unknown track's line is provisional, so as it is it has dots and no rows. The selected lap is the slowest of the field on even ticks
and the best on odd ones, and `short` is the first four laps' own list with one row shown, for the row of a lap below the shown ones.

Each finish is read a microsecond past it: at the lap time itself the last bit of the double decides whether the lap has finished.

Run from the repo root, jailed:
  QT_QPA_PLATFORM=offscreen PACER_APP_SUPPORT_JAIL=1 .pixi/envs/default/bin/python web/src/analysis/dump_race.py [out.json]
"""

import dataclasses
import json
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_oracle as do  # noqa: E402  (puts the repo root on sys.path, asserts the jail)
import numpy as np  # noqa: E402

from studio import _signal, ingest, lap_race, load, race_controller, race_ladder  # noqa: E402
from studio.dev import synth_gopro as sg  # noqa: E402
from studio.session import Session  # noqa: E402

TICKS = 40


class _Null:
    """A map, a card: the controller's own model is what is read."""

    followToggled = None

    def __getattr__(self, _name):
        return lambda *a, **k: None


def states(session, tracks):
    session.race_tracks = lambda: tracks
    rc = race_controller.RaceController(session, _Null(), _Null(), pause_video=lambda: None, clock=lambda: 0.0)
    rc.enter()
    times = {int(i): float(t) for i, t in zip(tracks.ids, tracks.lap_times, strict=True)}
    out = []
    for k, t in enumerate([*np.linspace(0.0, tracks.duration - 1e-3, TICKS), *(v + 1e-6 for v in sorted(times.values())), tracks.duration + 1.0]):
        rc.t = float(t)
        rc.selected = int(tracks.ids[-1] if k % 2 == 0 else tracks.best.lap_id)
        st = rc.state()
        m = rc.model(st)
        few, hidden = race_controller.pack_rows(st, tracks.coloured, rc.selected, 1)
        out.append({
            "t": float(t), "sel": rc.selected + 1, "over": st.over, "x": st.x.tolist(), "y": st.y.tolist(),
            "toBest": None if st.to_best is None else st.to_best.tolist(),
            "packs": [[[i + 1 for i in p.laps], p.position, p.interval_s, p.spread_s] for p in st.packs],
            "rows": [[r.position, [i + 1 for i in r.chips], r.more, race_ladder.interval_text(r, m.over, times), race_ladder.spread_text(r),
                      r.selected] for r in m.rows],
            "hidden": m.hidden_packs, "short": [[r.position for r in few], hidden], "readout": race_controller.readout_text(m)})
    return out


def follow(mv):
    """`map_view._FollowCam` over a made-up field of 9, 4 and 1 dots: run at 30 Hz and at 3, a scrub back, a jump ahead, a pause, the finish, one
    lap alone far off, a dot that is nowhere; with motion and without, on a wide and a tall map."""
    out = []
    rng = np.random.default_rng(186)
    for n, (vw, vh), moves, sel in [(9, (640.0, 420.0), True, 3), (9, (353.0, 341.0), False, 8), (4, (360.0, 300.0), True, -1), (1, (640.0, 420.0), True, 0)]:
        cam, steps = mv._FollowCam(), []
        pace = 1 + 0.12 * rng.random(n)
        ts = [*np.arange(0, 5, 1 / 30), 3.0, *np.arange(3 + 1 / 30, 4, 1 / 30), 4.0, 4.0, 7.5, *np.arange(7.7, 25, 1 / 3), 25.0]
        for k, t in enumerate(ts):
            a = 0.14 * t * pace
            x, y = np.round(210 * np.cos(a), 3), np.round(90 * np.sin(a) + 30 * np.sin(3 * a), 3)
            if k % 50 == 7:
                x[0] = np.nan
            held = k == len(ts) - 1
            cam.step(float(t), x, y, vw, vh, vw, moves, held=held, keep=(float(x[sel]), float(y[sel])) if sel >= 0 else None)
            steps.append([float(t), [None if np.isnan(v) else float(v) for v in x], y.tolist(), held, cam.cx, cam.cy, cam.w])
        out.append({"vw": vw, "vh": vh, "moves": moves, "sel": sel, "steps": steps})
    return out


def drags(session):
    """Timeline.drag_time (WEB-193): [the place's instant, metres off it east and north, the marker's instant, where it lands]. Every
    lap's two ends from both sides, and places and instants anywhere in the drive."""
    tt = np.asarray(session.tt, float)
    rng = np.random.default_rng(193)
    asks = [(e + a, 0.0, 0.0, e + b) for lap in session.valid_lap_ids() for e in session.lap_window(lap) for a, b in ((-0.4, 0.5), (0.5, -0.4), (0.6, 0.2), (3.0, -2.0), (0.4, -14.0))]
    asks += [(float(rng.uniform(tt[0], tt[-1])), *(float(v) for v in rng.normal(0, 6, 2)), float(rng.uniform(tt[0], tt[-1]))) for _ in range(150)]
    out = []
    for at, dx, dy, t in asks:
        got = session.drag_time(float(np.interp(at, tt, session.tx)) + dx, float(np.interp(at, tt, session.ty)) + dy, t)
        out.append([round(at, 6), round(dx, 6), round(dy, 6), round(t, 6), got])
    return out


def case(session):
    tracks = session.race_tracks()
    if tracks is None:
        return None
    ranked = dataclasses.replace(tracks, ranked=True, unranked_reason=None)
    wide = lap_race.ESTIMATED_CLOCK_TIE_S
    est = dataclasses.replace(ranked, clock_estimated=True, race_tie_s=wide, finish_tie_s=wide)
    listed = set(session.valid_lap_ids()) | set(session.excluded_lap_ids())
    return {"ids": [i + 1 for i in tracks.ids], "ranked": tracks.ranked, "best": tracks.best.lap_id + 1,
            "out": race_controller.excluded_line(tracks.excluded, listed),
            "drag": drags(session), "asIs": states(session, tracks), "ranked_": states(session, ranked), "estimated": states(session, est)}


def main(out_path):
    from studio.dev._jail import divert_app_support
    divert_app_support("pacer-web-race-")
    from PySide6.QtWidgets import QApplication
    _app = QApplication.instance() or QApplication([])  # noqa: F841  (race_ladder is a widget's module)
    sessions = {}
    with tempfile.TemporaryDirectory() as tmp:
        for name, args in [*do.CASES, do.CUT_CASE]:
            paths = list(sg.generate(os.path.join(tmp, name), **args).paths)
            read = do.READ
            if name == "damaged":
                def read(p):
                    return do.damage(do.READ(p))
            elif name == "cut":
                ingest.read_recording = load.read_recording = do.READ
                first = Session.load(paths)
                k = min(first.valid_lap_ids(), key=first.lap_time)
                c = max(first.corners.corner_list(), key=lambda c: c.turn_deg)
                t, d, _e = first._lap_time_dist_elapsed(k)
                read = do.cut(tuple(first.media_clock.to_media(float(np.interp(x, d, t))) for x in (c.enter, c.exit)))
            ingest.read_recording = load.read_recording = read
            sessions[name] = case(Session.load(paths))
        ingest.read_recording = load.read_recording = do.READ
    from studio import map_view
    halves = [(51.124, 45.239), (45.405, 45.28), (45.239, 45.244), (45.239, 45.243), (45.244, 45.239), (45.239, 45.264)]
    words = {"halves": [[a, b, _signal.fmt_signed(_signal.PrintedGap.of_ms(_signal.printed_gap_ms(a, b)), 2)] for a, b in halves], "caption": race_controller.CAPTION, "noRace": race_controller.NO_RACE_REASON, "unranked": lap_race.UNRANKED_PROVISIONAL,
             "excluded": race_controller.excluded_line({1: lap_race.EXCLUDED_DROPOUT, 2: lap_race.EXCLUDED_NOT_CLEAN, 3: lap_race.EXCLUDED_NOT_CLEAN,
                                                        4: lap_race.EXCLUDED_NOT_CLEAN, 6: lap_race.EXCLUDED_NOT_CLEAN, 7: lap_race.EXCLUDED_UNMATCHED,
                                                        8: lap_race.EXCLUDED_OFF_LINE, 9: lap_race.EXCLUDED_CHAPTER_GAP, 11: lap_race.EXCLUDED_NOT_CLEAN,
                                                        12: lap_race.EXCLUDED_NOT_CLEAN}, set(range(11)))}
    with open(out_path, "w") as f:
        json.dump({"generator": "web/src/analysis/dump_race.py", "sessions": sessions, "words": words, "follow": follow(map_view)}, f, separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): "
          + ", ".join(f"{k} {len(v['ids']) if v else 0} laps, out {v and v['out']}" for k, v in sessions.items()))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "race.json"))
