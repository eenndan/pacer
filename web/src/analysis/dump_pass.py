"""WEB-113: a played pass as the desktop clips, frames and names it, and the N walk's losses —
fixtures/pass.json, replayed by check.mjs through ./pass.ts (and the clips the worker puts on the
Quickest passes' rows, ./quickest.ts withClips).

    PACER_APP_SUPPORT_JAIL=1 QT_QPA_PLATFORM=offscreen <main checkout env python> \
        web/src/analysis/dump_pass.py [OUT.json]

Everything is the REAL desktop code, on the synthetic sessions dump_oracle.py cuts, with no sector line
and with two of dump_sectors.line_sets:
  rows     per Quickest passes row (Session.quickest_passes / quickest_sectors): its window on the best
           lap's odometer (`Session.stretch_plot_window`), framed as `PlotsView.hold_frame` frames it in
           `CentralView._zoom_to_pass`, and per play-order pass the lap, its clip (`Session.stretch_clip`,
           seconds from that lap's start), the square `MapView.zoom_to_pass` puts in view and the
           status line (`lap_table.quickest_status`)
  laps     per lap with a grid row, `CentralView.play_lap_pass`'s line through each corner
  losses   per valid lap, `N` pressed on a real `PlotsView` until the walk is back on the whole lap: the
           x-range as fractions of the axis, and the readout's head
  lengths  `map_view._nice_length`
No wall clock is read: the output does not depend on the time zone. `real_of` is the same read off a
loaded Session (dump_oracle.py --real).
"""
import json
import os
import sys
import tempfile
from types import SimpleNamespace

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_oracle as do  # noqa: E402  (jailed; puts the repository on the path)
import dump_sectors as ds  # noqa: E402

from studio import ingest, load, stats  # noqa: E402
from studio.dev import synth_gopro as sg  # noqa: E402
from studio.session import Session  # noqa: E402

LENGTHS = (0.7, 1, 1.99, 2, 4.9, 5, 9.99, 10, 37, 96, 260, 512.5, 1000)


def square(s, clip):
    """`zoom_to_pass`'s own box: [centre x, centre y, half side]."""
    from studio.map_view import MapView
    f = SimpleNamespace(session=s, _race=None, _follow=None, _pass_box=None, _view_fitted=True,
                        PASS_MIN_SIDE_M=MapView.PASS_MIN_SIDE_M, PASS_MARGIN=MapView.PASS_MARGIN,
                        plot=SimpleNamespace(getViewBox=lambda: SimpleNamespace(viewRange=lambda: None)),
                        _fold_key=lambda _on: None, _sync_fit_btn=lambda: None, _pass_apply=lambda: None)
    if not MapView.zoom_to_pass(f, *clip):
        return None
    x0, x1, y0, y1 = f._pass_box
    return [(x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2]


def framing(s, key, clip):
    """`_zoom_to_pass`'s x-range: the window through `hold_frame`."""
    from studio.central_view import CentralView
    from studio.plots_view import PlotsView
    got = []
    plots = SimpleNamespace(p_speed=SimpleNamespace(setXRange=lambda a, b, padding: got.append([a, b])), axis_mode=lambda: "distance",
                            _place_speed_legend=lambda: None, _update_readouts=lambda: None)
    plots.frame_span = lambda *a: PlotsView.frame_span(plots, *a)
    plots.hold_frame = lambda *a: PlotsView.hold_frame(plots, *a)
    CentralView._zoom_to_pass(SimpleNamespace(session=s, plots=plots, _SECTOR_FRAME_CONTEXT=CentralView._SECTOR_FRAME_CONTEXT,
                                              map=SimpleNamespace(zoom_to_pass=lambda *_a: True, pass_zoomed=lambda: True)), 0, key, clip)
    return [float(v) for v in got[0]] if got else None


def state(s, label, lines):
    from studio import lap_table as lt
    rows = []
    for q in (s.quickest_passes(), s.quickest_sectors()):
        for qp in q.passes if q is not None else []:
            passes = []
            name = f"C{qp.cid}" if stats.sector_col(qp.cid) is None else f"S{stats.sector_col(qp.cid) + 1}"
            for k, lap in enumerate(qp.play_order()):
                clip = s.stretch_clip(lap, qp.cid)
                t0 = float(s._lap_columns(lap)[0][0])
                passes.append({"lap": lap + 1, "clip": clip and [float(v) - t0 for v in clip], "box": clip and square(s, clip),
                               "say": lt.quickest_status(name, qp, k)})
            w = s.stretch_plot_window(qp.cid, "distance")
            rows.append({"key": qp.cid, "window": w and [float(v) for v in w],
                         "frame": framing(s, qp.cid, (0.0, 1.0)), "passes": passes})
    return {"label": label, "lines": [[x.x1, x.y1, x.x2, x.y2] for x in lines], "rows": rows}


def lap_lines(s):
    from studio.central_view import CentralView
    m = s.corner_matrix()
    out = []
    for lap in m.lap_ids if m is not None else []:
        for cid in m.cids:
            why = CentralView.lap_pass_refusal(SimpleNamespace(session=s, _corner_label=lambda c: f"C{c}", _uncounted_why=None), lap, cid)
            if why is not None:   # nothing plays: the line says why
                out.append([lap + 1, cid, why])
                continue
            said = []
            CentralView.play_lap_pass(SimpleNamespace(lap_pass_refusal=lambda *_a: None, session=s, _corner_label=lambda c: f"C{c}",
                                                      play_corner_pass=lambda _l, _c, text, export_hint, said=said: said.append(text)), lap, cid)
            out.append([lap + 1, cid, said[0]])
    return out


def walks(s):
    from studio.plots_view import PlotsView
    out = []
    pv = PlotsView(s)
    try:
        for lap in s.valid_lap_ids():
            pv.set_laps([lap])
            t = s._lap_columns(lap)[0]
            pv._place(float(t[len(t) // 2]))   # the playhead in it: the readout then has its interval
            total = float(pv._delta_curves[0][1][-1]) if pv._delta_curves else 0.0
            steps = []
            # the fastest lap alone is drawn against the ideal, which the web's chart has not
            while lap != s.best_lap_id() and len(steps) < 9:
                pv.jump_to_next_loss()
                k = pv.loss_index()
                if k < 0:
                    break
                span = pv.loss_spans()[k]
                pad = span.x1 - span.x0
                lo, hi = pv.p_speed.getViewBox().viewRange()[0]
                assert abs(lo - (span.x0 - pad)) < 1e-6 and abs(hi - (span.x1 + pad)) < 1e-6
                steps.append([lo / total, hi / total, pv.datum_label.text().split("   ")[0]])
            out.append([lap + 1, steps])
    finally:
        pv.deleteLater()
    return out


def session_case(s, sets=("even 3", "short")):
    out = {"states": [state(s, "no lines", [])], "laps": lap_lines(s), "losses": walks(s)}
    start = s.start_line
    for label, lines in ds.line_sets(s):
        if label in sets:
            s.set_timing_lines(start, lines, user_confirm=False)
            out["states"].append(state(s, label, lines))
    s.set_timing_lines(start, [], user_confirm=False)
    return out


def real_of(s):
    """For `dump_oracle.py --real` only: the same on the recording you name."""
    return {"sessions": {"real": session_case(s)}, "lengths": lengths()}


def lengths():
    from studio.map_view import _nice_length
    return [[v, _nice_length(v)] for v in LENGTHS]


def main(out_path):
    from studio.dev._jail import divert_app_support
    divert_app_support("pacer-web-pass-")
    from PySide6.QtWidgets import QApplication
    _app = QApplication.instance() or QApplication([])  # noqa: F841  (PlotsView is a widget)
    sessions = {}
    with tempfile.TemporaryDirectory() as tmp:
        for name, args in do.CASES:
            rec = sg.generate(os.path.join(tmp, name), **args)
            ingest.read_recording = load.read_recording = (lambda p: do.damage(do.READ(p))) if name == "damaged" else do.READ
            sessions[name] = session_case(Session.load(list(rec.paths)))
        ingest.read_recording = load.read_recording = do.READ
    with open(out_path, "w") as f:
        json.dump({"generator": "web/src/analysis/dump_pass.py", "sessions": sessions, "lengths": lengths()}, f,
                  separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): " + ", ".join(
        f"{k} {sum(len(r['passes']) for t in v['states'] for r in t['rows'])} passes, {sum(len(w[1]) for w in v['losses'])} losses"
        for k, v in sessions.items()))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "pass.json"))
