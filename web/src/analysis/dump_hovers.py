"""WEB-76: the Stats page's hovers oracle — fixtures/hovers.json, read by check.mjs.

Each hover is read off the REAL desktop widget after its own refresh, as dump_tiles.py reads the
real `StatsView`: here the DATA TRUST card's tooltip (`stats_trust.TrustSection.card.toolTip()`).

`trust.sessions`: every synthetic session (dump_oracle.CASES and its cut case, loaded with
dump_tiles.load_sessions' readers, the g-meter rebuilt without the IMU first as the gate's web
sessions have it) — the tooltip as the page shows it (`tip`) and with no rotation cross-check
(`noGyro`), for a fixture whose gyro was not dumped (WEB-73.1).

`trust.cases`: the branches those sessions do not reach, on the "known" session's real card with
the accessors the card reads patched — a degraded / estimated / whole-drive clock
(dump_timing.verdict), a refused accelerometer (both refusals: no direction, misaligned), the
partial-GPS coverage, the IMU↔GPS cross-check in each word (agree, loose fit, unweighed,
disagree, reflected), and the rotation cross-check (agrees, disagrees, path off, no offset
measured, an offset under 0.01 s, no camera name) — beside the inputs statsPace.trustTips reads.

`tables`: the tables' and sections' explanations (WEB-76 area 2), off the real `StatsView` after
its own `refresh()` (km/h) on the same sessions — PACE's heading, the STINTS, IDEAL LAP, CORNERS,
BRAKING, COASTING, STRAIGHTS (and its note), PER LAP, CORNERS BY LAP and SPLITS tables — and
`tables.perLapCases`: the PER LAP hover's provenance forms the GPS-derived sessions do not reach
(no g-meter, an IMU meter, a refused accelerometer, one not shown on partial GPS), the real
`_refresh_g_provenance` on the "known" session's view with the meter's accessors patched.

Run from the repo root, jailed:
  QT_QPA_PLATFORM=offscreen PACER_APP_SUPPORT_JAIL=1 .pixi/envs/default/bin/python \
      web/src/analysis/dump_hovers.py [out.json]
"""

import json
import math
import os
import sys
import tempfile
from contextlib import contextmanager
from dataclasses import replace

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_oracle as do  # noqa: E402,F401  (puts the repo root on sys.path, asserts the jail)
import dump_tiles as dt  # noqa: E402
import dump_timing as dtm  # noqa: E402

from studio import gmeter  # noqa: E402
from studio.rotation import RotationCheck  # noqa: E402


def trust_tip(s):
    """The real DATA TRUST card's tooltip on `s`."""
    from studio.stats_trust import TrustSection
    sec = TrustSection()
    sec.refresh(s)
    return sec.card.toolTip()


def card_rows(s):
    from studio.stats_trust import TrustSection
    sec = TrustSection()
    sec.refresh(s)
    return [t for t, _v, _c in sec.card.rows()]


@contextmanager
def patched(s, **acc):
    """`s` with each named accessor answering the given value: a method gets a lambda on the
    instance, a property (timing_quality) a class-level property, put back after."""
    cls, saved = type(s), {}
    try:
        for k, v in acc.items():
            if isinstance(getattr(cls, k, None), property):
                saved[k] = getattr(cls, k)
                setattr(cls, k, property(lambda _s, v=v: v))
            else:
                setattr(s, k, lambda v=v: v)
        yield s
    finally:
        for k, p in saved.items():
            setattr(cls, k, p)
        for k in acc:
            if k not in saved:
                s.__dict__.pop(k, None)


def num(v):
    return None if isinstance(v, float) and not math.isfinite(v) else v


def rot_dict(rc):
    from dataclasses import asdict
    return None if rc is None else {k: num(v) for k, v in asdict(rc).items()}


def rot_of(d):
    return RotationCheck(**{k: (math.nan if v is None and k != "gps_lag_s" else v) for k, v in d.items()})


def axis_dict(a):
    return {"n": a.n, "tiltDeg": num(a.tilt_deg), "measurable": a.measurable, "ok": a.ok, "hasDirection": a.has_direction}


def cross_dict(c):
    return {"n": c.n, "latCorr": c.lat_corr, "longCorr": c.long_corr, "latRmsAccl": c.lat_rms_accl,
            "latRmsGps": c.lat_rms_gps, "longRmsAccl": c.long_rms_accl, "longRmsGps": c.long_rms_gps,
            "alignYawDeg": c.align_yaw_deg, "alignReflect": c.align_reflect, "ok": c.ok}


def cov_dict(c):
    return {"footageS": c.footage_s, "noFixShare": c.no_fix_share, "movingS": c.moving_s, "judged": c.judged,
            "explainsSource": c.explains_source}


def trust_cases(known):
    rows = card_rows(known)
    base_rot = known.rotation_cross()
    fx = json.load(open(os.path.join(HERE, "fixtures", "rotation.json")))
    seeded_rot = {c["name"]: c["check"] for c in fx["fields"] if c.get("check")}
    rot_names = list(seeded_rot)

    def cov(moving, judged, explains, share=0.625, footage=299.5):
        return gmeter.GpsCoverage(footage_s=footage, no_fix_share=share, moving_s=moving, judged=judged,
                                  explains_source=explains)

    def cc(r, gain, ok, gps_rms=0.4, n=46_600, yaw=12.0, reflect=False):
        return gmeter.CrossCheck(n=n, lat_corr=r, long_corr=-0.512, lat_rms_accl=gps_rms * gain, lat_rms_gps=gps_rms,
                                 long_rms_accl=0.3, long_rms_gps=0.2, align_yaw_deg=yaw, align_reflect=reflect, ok=ok)

    def ax(n, tilt, measurable, ok, direction=True):
        return gmeter.AxisCheck(n=n, tilt_deg=tilt, measurable=measurable, ok=ok, has_direction=direction)

    def q(name):
        t = next(x for x in dtm.TEXT if x[0] == name)
        return dtm.verdict(*t[1:])

    lag0 = replace(base_rot, gps_lag_s=0.003) if base_rot is not None else None
    specs = [
        *[(f"clock: {t[0]}", dict(timing_quality=q(t[0]))) for t in dtm.TEXT[1:6]],
        ("refused: no direction", dict(gmeter_axis=ax(0, math.nan, False, False, direction=False))),
        ("refused: misaligned", dict(gmeter_axis=ax(812, 31.46, True, False))),
        ("axis aligned (no hover line)", dict(gmeter_axis=ax(812, 4.2, True, True))),
        ("cross: agree", dict(gmeter_cross=cc(0.853, 1.1335, True))),
        ("cross: loose fit, reflected", dict(gmeter_cross=cc(0.62, 1.0, True, yaw=-171.6, reflect=True))),
        ("cross: unweighed", dict(gmeter_cross=cc(0.8, 1.6, True, gps_rms=0.1))),
        ("cross: disagree", dict(gmeter_cross=cc(0.31, 1.42, False, n=812))),
        ("partial GPS, agree", dict(gmeter_coverage=cov(191.3, True, False), gmeter_cross=cc(0.853, 1.1335, True))),
        ("partial GPS, not checked", dict(gmeter_coverage=cov(34.97, False, True, share=0.5), gmeter_cross=None)),
        *[(f"rotation: {n}", dict(rotation_cross=rot_of(seeded_rot[n]), rotation_device="HERO11 Black"))
          for n in rot_names[:5]],
        ("rotation: offset under 0.01 s", dict(rotation_cross=lag0)),
        ("rotation: no camera name", dict(rotation_cross=base_rot, rotation_device="")),
    ]
    out = []
    for name, acc in specs:
        with patched(known, **acc) as s:
            tip = trust_tip(s)
            qq, axis = s.timing_quality, s.gmeter_axis()
            cov_, cross, rot = s.gmeter_coverage(), s.gmeter_cross(), s.rotation_cross()
            inp = {"quality": dtm.fields(qq) if qq is not None else None,
                   "sync": "Video sync" in rows, "strip": "GPS quality over time" in rows,
                   "axis": axis_dict(axis) if axis is not None else None,
                   "coverage": cov_dict(cov_) if cov_ is not None else None,
                   "cross": cross_dict(cross) if cross is not None else None,
                   "rotation": rot_dict(rot), "device": s.rotation_device()}
        out.append({"name": name, "input": inp, "want": tip})
    return out


def table_tips(v):
    """The explanations on a refreshed StatsView `v`, by the web's data-hover key."""
    w = {"pace": v._pace_section, "stints": v.stints_table, "ideal": v.ideal.table, "corners": v.corners.table,
         "braking": v.braking.table, "coasting": v.coasting.table, "straights": v.straights.table,
         "straightsNote": v.straights.note, "perlap": v.lap_table, "bylap": v.corner_grid_table,
         "splits": v.splits_table}
    return {k: x.toolTip() for k, x in w.items()}


class _Axis:
    def __init__(self, why):
        self.why = why

    def refusal(self):
        return self.why


def per_lap_cases(known):
    from studio.stats_panel import StatsView
    v = StatsView(known)
    v.refresh()
    refused = "its gravity reading points 31.5° away from its own accelerometer (the limit is 20°), so its axes cannot be trusted"
    cov = gmeter.GpsCoverage(footage_s=4000.0, no_fix_share=0.875, moving_s=39.96, judged=True, explains_source=True)
    specs = [
        ("no g-meter", dict(has_gmeter=False), None),
        ("IMU meter", dict(gmeter_source="accl"), {"source": "accl"}),
        ("GPS: refused accelerometer", dict(gmeter_source="gps", gmeter_axis=_Axis(refused)),
         {"source": "gps", "refusal": refused}),
        ("GPS: not shown on partial GPS", dict(gmeter_source="gps", gmeter_axis=None, gmeter_coverage=cov),
         {"source": "gps", "notShown": cov.refusal()}),
        ("GPS: no usable accelerometer", dict(gmeter_source="gps", gmeter_axis=None, gmeter_coverage=None),
         {"source": "gps"}),
    ]
    out = []
    for name, acc, g in specs:
        has = acc.pop("has_gmeter", True)
        cls = type(known)
        prop = cls.__dict__.get("has_gmeter")
        try:
            if not has:
                cls.has_gmeter = property(lambda _s: False)
            with patched(known, **acc) as s:
                v._refresh_g_provenance(s)
                out.append({"name": name, "g": g, "want": v.lap_table.toolTip()})
        finally:
            if prop is not None:
                cls.has_gmeter = prop
    return out


def main(out_path):
    from studio.dev._jail import divert_app_support
    divert_app_support("pacer-web-hovers-")
    from PySide6.QtWidgets import QApplication
    _app = QApplication.instance() or QApplication([])  # noqa: F841  (the card is a widget)
    bases, tables = {}, {}

    def one(name, s):
        # the GPS-derived meter, as the gate's web sessions have (dump_gmeter.per_lap_cells)
        s._build_gmeter(None, None, None)
        s.driving.invalidate()
        s.stats.invalidate()
        bases[name] = s
        tip = trust_tip(s)
        with patched(s, rotation_cross=None):
            no_gyro = trust_tip(s)
        from studio.stats_panel import StatsView
        v = StatsView(s)
        v.refresh()
        tables[name] = table_tips(v)
        return {"tip": tip, "noGyro": no_gyro}

    with tempfile.TemporaryDirectory() as tmp:
        sessions = dt.load_sessions(tmp, one)
        cases = trust_cases(bases["known"])
        plc = per_lap_cases(bases["known"])
    with open(out_path, "w") as f:
        json.dump({"generator": "web/src/analysis/dump_hovers.py", "trust": {"sessions": sessions, "cases": cases},
                   "tables": {"sessions": tables, "perLapCases": plc}},
                  f, separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): {len(sessions)} sessions, {len(cases)} trust cases")


def real_of(s):
    """For `dump_oracle.py --real` only: the hovers on the recording you name, as loaded."""
    from studio.stats_panel import StatsView
    v = StatsView(s)
    v.refresh()
    return {"trust": trust_tip(s), "tables": table_tips(v)}


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "hovers.json"))
