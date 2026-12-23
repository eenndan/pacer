"""WEB-170: what the desktop's export scopes, its comparison at one pass and its lap channels file say —
fixtures/export_scopes.json, read by check.mjs (its export scopes block).

Everything is the REAL desktop code, on the synthetic sessions dump_oracle.py cuts, with nothing rendered:
  session   build_session_spec's window; per sampled frame, `overlay_values_at` and `_frame_strip_runs`: the label, the Δ's text and
            tone; per lap the Δ bar's half-range (broadcast.delta_scale over every frame's printed Δ)
  laps      All laps: which, each one's window; per sampled frame of a ⚠ lap's, the same strings
  passes    per valid lap and corner, build_pass_spec's window with the corner's edges inside, and the label before and at the exit
  compare   per pair dump_typical.py enters (coaching's Compare, "with my typical pass"), build_pass_compare_spec, lock_to_clips and
            build_pass_frames: both windows, the frame count, and per sampled frame pane B's frame and every string
  channels  write_channels_csv of the best lap, a ⚠ one and the last one closed: the header, how many rows, every 97th row with the
            first two and last two
  words     the picker's rows, the file names

Run from the repo root, jailed:
  QT_QPA_PLATFORM=offscreen PACER_APP_SUPPORT_JAIL=1 .pixi/envs/default/bin/python web/src/analysis/dump_export_scopes.py [out.json]
"""

import json
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_oracle as do  # noqa: E402  (puts the repo root on sys.path, asserts the jail)
import dump_typical as dt  # noqa: E402

from studio import data_quality, export_data, ingest, load  # noqa: E402
from studio import export_compare as ec  # noqa: E402
from studio import export_video as ev  # noqa: E402
from studio.compare_controller import PassAnchor  # noqa: E402
from studio.dev import synth_gopro as sg  # noqa: E402
from studio.export_controller import ExportController  # noqa: E402
from studio.export_palette import EXPORT  # noqa: E402
from studio.overlay.broadcast import delta_scale, printed_delta  # noqa: E402
from studio.session import Session  # noqa: E402

FPS = 30000 / 1001


def tone(c):
    return {EXPORT.ahead: "ahead", EXPORT.behind: "behind"}.get(c, "level")


def strip(s, spec, t):
    vals = ev.overlay_values_at(s, float(t), spec)
    runs = ev._frame_strip_runs(s, vals, spec, "default")
    d = None if vals.delta_s is None or spec.is_best_at(vals.lap_id) else round(float(vals.delta_s), 6)
    return [float(t), None if runs is None else [runs[0], runs[1], tone(runs[2]) if d is not None else ""], d]


def scales(s, spec):
    top = {}
    for t in ev.frame_times(spec.t0, spec.t1, FPS):
        v = ev.overlay_values_at(s, float(t), spec)
        if v.lap_started and v.delta_s is not None:
            top[v.lap_id] = max(top.get(v.lap_id, 0.0), abs(printed_delta(v.delta_s)))
    return {k + 1: delta_scale(v) for k, v in top.items()}


def compare(s):
    out, seen, m = [], set(), s.corner_matrix()
    for lap, cid in [(lap, cid) for lap in m.lap_ids for cid in m.cids] if m else []:
        said = {}
        v = dt.view(s, said)
        if cid in seen or v.typical_compare_refusal(lap, cid) is not None or not v.compare_pass_with_typical(lap, cid):
            continue
        seen.add(cid)
        a, b = said["pair"]
        anchor = PassAnchor.between(s, a, b, said["label"], said["caption"], *said["sides"], **said["kw"])
        spec = ec.build_pass_compare_spec(s, "", a, b, anchor, config=ec.CompareConfig(fps=FPS), label_a=f"LAP {a + 1}", label_b=f"LAP {b + 1}")
        n = max(ec.pass_frame_counts(spec, FPS))
        track = ec.lock_to_clips(s, spec, spec.t0 + ev.np.arange(n) / FPS, FPS)
        frames = ec.build_pass_frames(s, spec, track)
        rows = []
        for i in sorted({0, 1, *range(2, n, 7), n - 2, n - 1}):
            f = frames[i]
            rows.append([i, round((float(track.t_b_media[i]) - spec.t_b0) * FPS), f.caption_a, f.caption_b, f.speed_a, f.speed_b, f.delta_run,
                         "level" if f.neutral else tone(ev.burned_delta_colour(f.delta, "default"))])
        out.append({"a": a + 1, "b": b + 1, "key": anchor.key, "times": list(anchor.pass_s), "levelS": anchor.level_s, "n": n,
                    "clips": [[spec.t0, spec.t1], [spec.t_b0, spec.t_b1]], "rows": rows})
        spec.cleanup()
    return out


def channels(s, tmp):
    warned = [i for i in s.valid_lap_ids() if i in data_quality.not_counted_ids(s)]
    out = []
    for lap in dict.fromkeys([s.best_lap_id(), *warned[:1], *sorted(s.excluded_lap_ids())[:1], s.valid_lap_ids()[-1]]):
        path = os.path.join(tmp, "channels.csv")
        export_data.write_channels_csv(path, s, lap)
        with open(path, newline="") as f:
            lines = f.read().split("\r\n")
        assert lines.pop() == ""
        k = len(lines)
        out.append({"lap": lap + 1, "lines": k, "rows": [[i, lines[i]] for i in sorted({0, 1, 2, *range(3, k, 97), k - 2, k - 1})]})
    return out


def session_case(s, tmp):
    whole = ev.build_scope_specs(s, "x.mp4", ev.SCOPE_SESSION)[0]
    times = ev.frame_times(whole.t0, whole.t1, FPS)
    out = {"session": {"window": [whole.t0, whole.t1], "rows": [strip(s, whole, t) for t in times[::59]], "scales": scales(s, whole)},
           "laps": [], "passes": [], "compare": compare(s), "channels": channels(s, tmp)}
    warned = data_quality.not_counted_ids(s)
    for spec in ev.build_scope_specs(s, "x.mp4", ev.SCOPE_ALL_LAPS):
        rows = [strip(s, spec, t) for t in ev.frame_times(spec.t0, spec.t1, FPS)[::211]] if spec.lap_id in warned else []
        out["laps"].append([spec.lap_id + 1, spec.t0, spec.t1, rows])
    for lap in s.valid_lap_ids():
        for c in s.corners.corner_list() if s.corner_matrix() else []:
            try:
                spec = ev.build_scope_specs(s, "x.mp4", ev.SCOPE_PASS, lap, cid=c.cid)[0]
            except ValueError:
                out["passes"].append([lap + 1, c.cid, None])
                continue
            out["passes"].append([lap + 1, c.cid, [spec.t0, spec.lap_t0, spec.lap_t1, spec.t1],
                                  [strip(s, spec, t)[1][0] for t in (spec.t0, spec.lap_t1 - 0.01, spec.lap_t1)]])
    return out


def main(out_path):
    from studio.dev._jail import divert_app_support
    divert_app_support("pacer-web-export-scopes-")
    from PySide6.QtWidgets import QApplication
    app = QApplication.instance() or QApplication([])  # noqa: F841
    sessions = {}
    with tempfile.TemporaryDirectory() as tmp:
        for name, args in do.CASES:
            rec = sg.generate(os.path.join(tmp, name), **args)
            ingest.read_recording = load.read_recording = (lambda p: do.damage(do.READ(p))) if name == "damaged" else do.READ
            s = Session.load(list(rec.paths))
            s._build_gmeter(None, None, None)   # the GPS-derived meter, as the gate's web sessions have (dump_tiles.py)
            sessions[name] = session_case(s, tmp)
        ingest.read_recording = load.read_recording = do.READ
    names = [[None if lap is None else lap + 1, c, ev.overlay_output_name("GX010067", lap, None, c)] for lap, c in ((None, None), (12, None), (12, "C3"), (0, "S2"))]
    words = [t for t, _v in ExportController._EXPORT_SCOPE_OPTIONS]
    with open(out_path, "w") as f:
        json.dump({"generator": "web/src/analysis/dump_export_scopes.py", "sessions": sessions, "names": names, "words": words}, f,
                  separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): " + ", ".join(
        f"{k} {len(v['session']['rows'])} frames, {len(v['laps'])} laps, {len(v['passes'])} passes, {len(v['compare'])} pairs, "
        f"{[(c['lap'], c['lines']) for c in v['channels']]}" for k, v in sessions.items()) + f"; {names}; {words}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "export_scopes.json"))
