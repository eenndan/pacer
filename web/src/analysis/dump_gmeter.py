"""Dump the DESKTOP g-meter's answers on the demux fixtures, for web/src/analysis/gmeter_check.ts (WEB-36).

    PACER_APP_SUPPORT_JAIL=1 QT_QPA_PLATFORM=offscreen <main checkout env python> \
        web/src/analysis/dump_gmeter.py [web/src/analysis/fixtures/gmeter.json]

The input is the committed synthetic two-chapter GoPro the demux gate already reads
(web/src/demux/fixtures/GX0*9001.MP4, video stripped; its ACCL / GRAV / CORI are synth_gopro's), so
no IMU sample is stored here: the web side reads the same files through its own demux. Five cases,
each `gmeter.compute` on that recording's own trace (Session.tt / tx / ty / tv / 3.6):

  loaded   — Session.load's own meter (two chapters, one fit each).
  onespan  — the same with segment_bounds=None: one 233 s fit, so the CORI yaw-drift windows run
             (a 116 s chapter holds two windows, under _YAW_MIN_WINDOWS).
  axis     — GRAV's elements permuted (2, 0, 1), as tests/test_gmeter.py's axis-check test does:
             REFUSED by the axis check, the meter falls back to the GPS-derived g.
  cross    — ACCL's rows reversed in time (stamps kept): the axis check passes (gravity points the
             same way throughout) and the cross-check refuses a lateral that no longer tracks the GPS.
  noimu    — accl=None: an older GoPro, the GPS-derived g.

Per case: source, the refusal clause (AxisCheck.refusal), the note a GPS meter shows (the tail of
gmeter_overlay.source_sentence), the axis and cross-check figures, the brake threshold measured on
the meter's grid (DrivingChannels.thresholds), and the series the dial reads — lateral g and the
longitudinal it shows (long_g_gps, else long_g) — every STRIDE-th sample stored as float64 plus
the sum and sum of squares of all of them. A series is not stored whole (fixture size), and its
hash would not do: the web port is not bit-exact (gmeter.ts says why), so the gate is a tolerance.
"""
import base64
import glob
import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, ROOT)
assert os.environ.get("PACER_APP_SUPPORT_JAIL") == "1", "run jailed: PACER_APP_SUPPORT_JAIL=1"

from studio import driving, gmeter, gmeter_overlay, ingest  # noqa: E402
from studio._signal import speed_long_g  # noqa: E402
from studio.session import Session  # noqa: E402

STRIDE = 10


def b64(a):
    return base64.b64encode(np.ascontiguousarray(a, dtype="<f8").tobytes()).decode()


def case_of(gm, s):
    long_shown = gm.long_g_gps if gm.long_g_gps is not None else gm.long_g
    refusal = gm.axis.refusal() if gm.axis is not None else None
    note = None
    if gm.source == "gps":
        note = gmeter_overlay.source_sentence("gps", "gps", refusal).split("\n", 1)[1]
    kmh = np.interp(gm.times, s.tt, s.tv)
    theta = driving.derive_thresholds(speed_long_g(kmh, gm.times), kmh).theta_b
    ax, cr = gm.axis, gm.cross
    return {
        "source": gm.source, "refusal": refusal, "note": note, "theta_b": float(theta),
        "axis": None if ax is None else {"n": ax.n, "tilt_deg": None if np.isnan(ax.tilt_deg) else ax.tilt_deg,
                                         "measurable": ax.measurable, "ok": ax.ok,
                                         "has_direction": ax.has_direction},
        "cross": None if cr is None else {
            "n": cr.n, "lat_corr": cr.lat_corr, "long_corr": cr.long_corr,
            "lat_rms_accl": cr.lat_rms_accl, "lat_rms_gps": cr.lat_rms_gps,
            "long_rms_accl": cr.long_rms_accl, "long_rms_gps": cr.long_rms_gps,
            "align_yaw_deg": cr.align_yaw_deg, "align_reflect": cr.align_reflect, "ok": cr.ok},
        "n": len(gm.times), "t0": float(gm.times[0]), "t1": float(gm.times[-1]),
        "t": b64(gm.times[::STRIDE]), "lat": b64(gm.lat_g[::STRIDE]), "long": b64(long_shown[::STRIDE]),
        "sums": [float(np.sum(gm.lat_g)), float(np.sum(gm.lat_g ** 2)),
                 float(np.sum(long_shown)), float(np.sum(long_shown ** 2))],
    }


def main(out_path):
    fixtures = os.path.join(ROOT, "web", "src", "demux", "fixtures")
    paths = sorted(glob.glob(os.path.join(fixtures, "*.MP4")))
    s = Session.load(paths)
    r = ingest.read_recording(paths)
    accl, grav, cori = (np.asarray(a, float) for a in (r[5], r[6], r[7]))
    chs = s.chapters.chapters
    bounds = [(c.offset, chs[i + 1].offset if i + 1 < len(chs) else c.offset + 1e9)
              for i, c in enumerate(chs)]
    trace = {"gps_t": s.tt, "gps_x": s.tx, "gps_y": s.ty, "gps_speed": s.tv / 3.6, "no_fix_share": 0.0}
    grav_bad = grav.copy()
    grav_bad[:, 1:4] = grav[:, [1 + p for p in (2, 0, 1)]]
    accl_rev = accl.copy()
    accl_rev[:, 1:4] = accl[::-1, 1:4]
    cases = {
        "loaded": s._gmeter,
        "onespan": gmeter.compute(accl, grav, cori, segment_bounds=None, **trace),
        "axis": gmeter.compute(accl, grav_bad, cori, segment_bounds=bounds, **trace),
        "cross": gmeter.compute(accl_rev, grav, cori, segment_bounds=bounds, **trace),
        "noimu": gmeter.compute(None, None, None, segment_bounds=bounds, **trace),
    }
    out = {"generator": "web/src/analysis/dump_gmeter.py", "stride": STRIDE,
           "files": [os.path.basename(p) for p in paths], "bounds": bounds,
           "cases": {k: case_of(gm, s) for k, gm in cases.items()}}
    for k, c in out["cases"].items():
        print(f"{k}: {c['source']}, {c['n']} samples, refusal={c['refusal']!r}")
    with open(out_path, "w") as f:
        json.dump(out, f, separators=(",", ":"))
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes)")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "gmeter.json"))
