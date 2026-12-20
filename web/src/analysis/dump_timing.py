"""WEB-68: the desktop's GPS timing QUALITY, for web/src/analysis/timing.ts — fixtures/timing.json.

  * `sessions` — per synthetic session (dump_oracle's four, the damaged reader and the cut chord
    applied as there): Session.timing_quality's fields (the clock, the share and whether it is the
    timed laps', the whole drive's share, the seconds rejected outside the laps, the laps' dropout
    vote and where), the census counts behind them (load_recording's FixCensus: moving raw fixes,
    rejected ones, the same inside the timed window), and what the surfaces print off it
    (detail(), cost_parts(), low_gps_quality, degraded).
  * `overLaps` — seeded FixCensus + window cases through TimingQuality.over_laps: the edge guard
    either side, no window, a rejection just past the band, an empty window.
  * `text` — seeded verdicts (clock × share × the lap vote × where) through detail, cost_parts and
    the real DATA TRUST card's Timing row (stats_trust.TrustSection on the "known" session with its
    timing_quality replaced), and the MOMENTS caveat (stats_moments.caveat_lines) and the IDEAL LAP
    tiles' mute (`degraded`, set_target_tile's).
  * `noLaps` — data_quality.no_laps_body_for on stand-in sessions: crossings 0-3, the line verified
    or not, the GPS low or not, laps left out (open / band) or slivers.

Run: QT_QPA_PLATFORM=offscreen PACER_APP_SUPPORT_JAIL=1 python web/src/analysis/dump_timing.py
"""
from __future__ import annotations

import json
import os
import sys
import tempfile
from types import SimpleNamespace

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_oracle as do  # noqa: E402  (puts the repo root on sys.path)
import numpy as np  # noqa: E402

from studio import data_quality as dq  # noqa: E402
from studio import ingest, load  # noqa: E402
from studio.dev import synth_gopro as sg  # noqa: E402
from studio.session import Session  # noqa: E402


def fields(q):
    return {"media": q.media_clock, "droppedFraction": q.dropped_fraction, "inLaps": q.in_laps,
            "movingFraction": q._moving_fraction, "outsideS": q._outside_s,
            "lapDropouts": list(q._lap_dropouts), "dropoutWhere": list(q._dropout_where or (0, 0))}


def words(q):
    return {"detail": q.detail(), "costParts": list(q.cost_parts()), "low": q.low_gps_quality,
            "degraded": q.degraded, "lineSentence": q.line_sentence(), "pct": q.dropped_pct()}


def session_of(s):
    """Session.timing_quality on a loaded session, with its census counts."""
    q = s.timing_quality
    census = s._timing_quality._census
    out = {**fields(q), **words(q)}
    if census is not None:
        n, r = census.counts()
        out.update(moving=n, rejected=r, spacingS=census.spacing_s)
        w = load.timed_window(s.laps)
        out["window"] = None if w is None else list(census.counts(*w)) if q.in_laps else None
    return out


def over_laps_cases():
    rng = np.random.default_rng(20261220)
    out = []

    def add(name, t, rejected, window, spacing=0.1):
        q = dq.TimingQuality(_census=dq.FixCensus(t=np.asarray(t, float), rejected=np.asarray(rejected, bool),
                                                  spacing_s=spacing)).over_laps(window)
        out.append({"name": name, "t": [float(v) for v in t], "rejected": [int(v) for v in rejected],
                    "spacingS": spacing, "window": None if window is None else list(window),
                    "want": {"droppedFraction": q.dropped_fraction, "inLaps": q.in_laps,
                             "movingFraction": q._moving_fraction, "outsideS": q._outside_s}})
    t = np.round(np.arange(1000) * 0.1, 10)
    band = dq.EDGE_GUARD_FIXES * 0.1
    rej = np.zeros(1000, bool)
    rej[:50] = True                                  # a lead-in well clear of the first crossing
    rej[400:420] = True                              # inside the laps
    add("lead-in clear, rejections inside", t, rej, (20.0, 90.0))
    r2 = rej.copy()
    r2[int(round((20.0 - band + 0.1) * 10))] = True  # inside the guard band before the first crossing
    add("rejection in the guard band before", t, r2, (20.0, 90.0))
    r3 = rej.copy()
    r3[int(round((90.0 + band - 0.1) * 10))] = True  # inside the band after the last
    add("rejection in the guard band after", t, r3, (20.0, 90.0))
    r4 = rej.copy()
    r4[int(round((20.0 - band - 0.2) * 10))] = True  # just outside the band
    add("rejection just past the band", t, r4, (20.0, 90.0))
    add("no window", t, rej, None)
    add("an empty window", t, rej, (200.0, 300.0))
    rs = rng.random(1000) < 0.12
    rs[150:260] = False
    rs[870:960] = False
    add("12 % at random, edges clear", t, rs, (26.0, 87.0), spacing=0.1001)
    add("no fixes", [], [], (1.0, 2.0))
    return out


TEXT = [
    # (name, media, dropped, in_laps, lap_dropouts, dropout_where)
    ("clean GPS9", False, 0.0, True, (0, 6), (0, 0)),
    ("clean GPS9, whole drive", False, 0.012, False, (0, 6), (0, 0)),
    ("media clock", True, 0.0, True, (0, 6), (0, 0)),
    ("share low, in laps", False, 0.125, True, (0, 9), (0, 0)),
    ("share low, whole drive", False, 0.08, False, (1, 9), (1, 0)),
    ("share just under", False, 0.0799, True, (0, 9), (0, 0)),
    ("share low on the media clock", True, 0.2, True, (0, 9), (0, 0)),
    ("vote, all at the line", False, 0.01, True, (6, 7), (6, 0)),
    ("vote, all inside", False, 0.0028, True, (5, 7), (0, 5)),
    ("vote, both", False, 0.0, True, (13, 14), (5, 13)),
    ("vote on the media clock", True, 0.0, False, (4, 5), (4, 1)),
    ("vote and share", False, 0.3, True, (5, 7), (2, 5)),
    ("half is no majority", False, 0.0, True, (3, 6), (3, 0)),
    ("one lap, one flagged", False, 0.0, True, (1, 1), (0, 1)),
    ("a half-percent share", False, 0.005, True, (0, 4), (0, 0)),
    ("a 2.5 % share", False, 0.025, False, (0, 4), (0, 0)),
]


def verdict(media, dropped, in_laps, lap_dropouts, where):
    q = dq.TimingQuality(clock=dq.MEDIA_CLOCK_FALLBACK if media else dq.GPS9_TRUECLOCK,
                         dropped_fraction=dropped, _in_laps=in_laps)
    return q.with_lap_dropouts(lap_dropouts[0], lap_dropouts[1], at_line=where[0], inside=where[1])


def text_cases(known):
    import dump_gmeter as dg

    from studio import stats_moments, story
    out = []
    cls = type(known)
    prop = cls.timing_quality
    try:
        for name, media, dropped, in_laps, lap_dropouts, where in TEXT:
            q = verdict(media, dropped, in_laps, lap_dropouts, where)
            cls.timing_quality = property(lambda _s, q=q: q)
            row = next(r for r in dg.trust_rows(known) if r[0] == "Timing")
            out.append({"name": name, "q": fields(q), **words(q), "row": row,
                        "caveat": stats_moments.caveat_lines((story.CAVEAT_ESTIMATED,), q)})
    finally:
        cls.timing_quality = prop
    return out


def no_laps_cases():
    out = []
    low = verdict(False, 0.2, True, (0, 0), (0, 0))
    ok = verdict(False, 0.0, True, (0, 0), (0, 0))
    for crossings in (0, 1, 2, 3):
        for verified in (True, False):
            for q, qname in ((ok, "GPS held"), (low, "GPS low")):
                for reasons in ({}, {0: "open"}, {0: "band", 1: "stopped"}):
                    if crossings < 2 and reasons:
                        continue
                    s = SimpleNamespace(lap_count=lambda n=crossings: n, laps=object(), timing_quality=q,
                                        timing_verified=verified, timing_user_confirmed=False,
                                        excluded_lap_reasons=lambda r=reasons: dict(r))
                    from studio._signal import exclusion_summary
                    out.append({"name": f"{crossings} crossings, {'verified' if verified else 'auto-fitted'}, {qname}"
                                + (f", left out {sorted(reasons.values())}" if reasons else ""),
                                "low": qname == "GPS low", "verified": verified, "crossings": crossings,
                                "why": exclusion_summary(reasons),
                                "reasons": {str(k): v for k, v in reasons.items()}, "open": "open" in reasons.values(),
                                "want": dq.no_laps_body_for(s)})
    return out


def main(out_path):
    from studio.dev._jail import divert_app_support
    divert_app_support("pacer-web-timing-")
    from PySide6.QtWidgets import QApplication
    _app = QApplication.instance() or QApplication([])  # noqa: F841
    sessions, known = {}, None
    with tempfile.TemporaryDirectory() as tmp:
        for name, args in [*do.CASES, do.CUT_CASE]:
            rec = sg.generate(os.path.join(tmp, name), **args)
            paths = list(rec.paths)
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
            s = Session.load(paths)
            sessions[name] = session_of(s)
            if name == "known":
                known = s
        ingest.read_recording = load.read_recording = do.READ
        text = text_cases(known)
    out = {"generator": "web/src/analysis/dump_timing.py", "sessions": sessions, "overLaps": over_laps_cases(),
           "text": text, "noLaps": no_laps_cases()}
    with open(out_path, "w") as f:
        json.dump(out, f, separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): "
          + ", ".join(f"{k} {v['droppedFraction']:.4f}{' low' if v['low'] else ''}" for k, v in sessions.items())
          + f"; {len(out['overLaps'])} over_laps, {len(text)} text, {len(out['noLaps'])} no-laps cases")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "timing.json"))
