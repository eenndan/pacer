"""WEB-192: exports with a lap of another recording, the desktop's answers — fixtures/cross_export.json, read by check.mjs.

The recordings and the accepted pairs are dump_cross.py's own (its fixture names the edits). Per pair:
`pairs`: `export_compare.build_compare_spec` with `session_b`, its plan as dump_compare_export.py samples one: this recording's best
lap and one more against the reference's best lap and another of its laps, "REF LAP n" as `_compare_door` labels it, at the
rate of pane A's footage (29.97 and 59.94: pane B's own rate plays no part in the plan);
`strips`: `export_video._frame_strip_runs` of up to three of this recording's laps with the reference loaded ("Δref +0.41";
the best lap still "★ BEST"), and the finish frame's; and the Δ bar's scale.
`lags`: each recording's GPS lag, by which its fixes are laid on its film: each pane's times are on its own.

Run from the repo root, jailed (UTC, as dump_cross.py):
  QT_QPA_PLATFORM=offscreen PACER_APP_SUPPORT_JAIL=1 .pixi/envs/default/bin/python web/src/analysis/dump_cross_export.py [out.json]
"""
import json
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_compare_export as dc  # noqa: E402  (puts the repo root on sys.path, asserts the jail)
import dump_cross as dx  # noqa: E402
import dump_export_scopes as ds  # noqa: E402

from studio import export_video as ev  # noqa: E402

RATES = (30000 / 1001, 60000 / 1001)


def pairs(s, ref):
    adopted = s.reference_lap_id()
    mine = dx.picks(s, s.best_lap_id(), 3)
    theirs = [i for i in dx.picks(ref, adopted, 3) if i in s.reference_lap_choices()]
    want = [(a, adopted) for a in mine] + [(mine[0], b) for b in theirs[1:]]
    return [dc.pair_case(s, a, b, RATES[k % 2], ref) for k, (a, b) in enumerate(want)]


def strips(s):
    out = []
    for lap in dx.picks(s, s.best_lap_id(), 3):
        spec = ev.build_lap_spec(s, "x.mp4", lap)
        spec = ev.with_finish_frame(spec, ds.FPS)
        times = ev.frame_times(spec.t0, spec.t1, ds.FPS)
        out.append([lap + 1, [ds.strip(s, spec, t) for t in [*times[:-1:97], times[-1]]], ds.scales(s, spec).get(lap + 1)])
        spec.source.cleanup()
    return out


def main(out_path):
    from studio.dev._jail import divert_app_support
    divert_app_support("pacer-web-cross-export-")
    from PySide6.QtWidgets import QApplication
    _app = QApplication.instance() or QApplication([])  # noqa: F841
    out, lags = [], {}
    with tempfile.TemporaryDirectory(prefix="pacer-web-cross-export-") as tmp:
        got = dx.loads(tmp)
        for mine, theirs, kept in dx.PAIRS:
            s, ref = got[mine], got[theirs]
            for x in got.values():
                x.clear_reference()
            if kept or s.set_reference_session(ref) is not None or not s.valid_lap_ids():
                continue
            lags |= {mine: s.media_clock.gps_lag, theirs: ref.media_clock.gps_lag}
            out.append({"primary": mine, "ref": theirs, "pairs": pairs(s, ref), "strips": strips(s)})
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump({"generator": "web/src/analysis/dump_cross_export.py", "lags": lags, "cases": out}, f, separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): " + "; ".join(
        f"{c['primary']} <- {c['ref']}: {[(p['a'], p['b'], p['n']) for p in c['pairs']]}, strips {[(n, len(r), k) for n, r, k in c['strips']]}" for c in out))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "cross_export.json"))
