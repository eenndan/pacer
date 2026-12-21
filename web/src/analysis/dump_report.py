"""WEB-88: the desktop's copied stats summary oracle — fixtures/report.json, read by check.mjs.

The desktop's File ▸ Export ▸ "Copy stats summary" puts `export_data.stats_summary_text(session,
unit, title=window._loaded_label())` on the clipboard (export_controller.copy_stats_summary), and
copies nothing on a recording with no valid lap (`_no_laps_to_export`). This drives that builder
in memory — never the clipboard, never a file — and dumps the text.

`sessions`: every synthetic session (dump_oracle.CASES and its cut case, loaded as dump_tiles.py
loads them, the g-meter rebuilt from the GPS fixes as the gate's web sessions have it), with the
loaded chapters' file names the title is built from (`chapters.loaded_label`): the names are the
synthetic files' own, so the title is the same wherever the dump runs; their directory is not
part of it.

`seeded`: the branches they do not reach, on a stand-in over the "known" session whose `stats` is
a REAL `stats.SessionStats` over dump_tiles.py's seeded primitives (dump_tiles.seeded_stats), with
the timing verdict, the ⚠ kinds, the excluded laps' reasons, the skipped chapters, the track, the
day, the rolling loop and the brake threshold patched: provisional timing, the video clock, GPS
low by share and by the lap vote, a chapter not read (between, at the start), no g-meter, no wall
clock, no clean lap, one lap, a non-GoPro file, no valid lap (null: nothing is copied).

The date and "on track" are the machine's LOCAL day and clock: the dump runs in UTC, and so does
check.mjs. Run from the repo root, jailed:
  QT_QPA_PLATFORM=offscreen PACER_APP_SUPPORT_JAIL=1 .pixi/envs/default/bin/python \
      web/src/analysis/dump_report.py [out.json]
"""

import datetime
import json
import os
import sys
import tempfile
import time
from types import SimpleNamespace

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_oracle  # noqa: E402, F401  (puts the repo root on sys.path, asserts the jail)
import dump_tiles as dt  # noqa: E402

from studio import chapters, data_quality, driving, export_data  # noqa: E402

os.environ["TZ"] = "UTC"
time.tzset()


def copied(session, names):
    """What the desktop copies for `session`, its loaded chapters named `names`: None where it
    copies nothing (no valid lap, export_controller._no_laps_to_export)."""
    if not list(session.valid_lap_ids()):
        return None
    title = chapters.recording_label(list(names))
    return export_data.stats_summary_text(session, None, title=title)


def loaded_names(s):
    return [os.path.basename(c.path) for c in s.chapters.chapters]


def real_of(s, paths):
    """For `dump_oracle.py --real` only: the text for the recording you name (its ACCL meter)."""
    names = loaded_names(s)
    return {"sessions": {"real": {"chapters": names, "want": copied(s, names)}}, "seeded": []}


# The timing verdicts the seeded cases take: (data_quality.TimingQuality kwargs, the web's fields).
_Q0 = {"media": False, "moving": 0, "rejected": 0, "spacingS": 0.1, "droppedFraction": 0.0, "inLaps": None,
       "movingFraction": 0.0, "outsideS": 0.0, "lapDropouts": [0, 0], "dropoutWhere": [0, 0]}
TIMING = {
    "clean": ({}, _Q0),
    "video clock": ({"clock": data_quality.MEDIA_CLOCK_FALLBACK}, {**_Q0, "media": True}),
    "share low": ({"dropped_fraction": 0.12}, {**_Q0, "droppedFraction": 0.12}),
    "lap vote": ({"_lap_dropouts": (2, 2), "_dropout_where": (2, 0)}, {**_Q0, "lapDropouts": [2, 2], "dropoutWhere": [2, 0]}),
}
KIND = {"dropout": data_quality.WARN_DROPOUT, "offLine": data_quality.WARN_OFF_LINE, "gap": data_quality.WARN_CHAPTER_GAP}


def seeded_extras():
    """Per dump_tiles seeded case (by name): what the summary reads beyond the tiles' primitives."""
    return [
        ("provisional, video clock, a chapter not read between two, excluded and ⚠ by kind",
         "stop, runs, three-way top speed",
         {"verified": False, "timing": "video clock", "kinds": {"2": "dropout", "3": "offLine"},
          "reasons": ["open", "band"], "skipped": [["GX020042.MP4", "incomplete"]],
          "chapters": ["GX010042.MP4", "GX030042.MP4"], "track": "Lonato", "rolling": 59.8, "thetaB": 0.25}),
        ("no g-meter, no wall clock, GPS low by share, a non-GoPro file",
         "broken trace, no g, two-way top speed",
         {"verified": True, "timing": "share low", "kinds": {}, "reasons": [], "skipped": [],
          "chapters": ["clip.mp4"], "track": None, "rolling": 50.2, "thetaB": None}),
        ("no clean lap, GPS low by the lap vote, ⚠ dropout and missing chapter",
         "no clean lap",
         {"verified": True, "timing": "lap vote", "kinds": {"0": "dropout", "1": "gap"}, "reasons": ["stopped"],
          "skipped": [], "chapters": ["GX010009.MP4"], "track": "Kart Planet", "rolling": 54.0, "thetaB": 0.31}),
        ("one lap on one fix", "one fix",
         {"verified": True, "timing": "clean", "kinds": {}, "reasons": [], "skipped": [],
          "chapters": ["GX010003.MP4"], "track": "Kart Planet", "rolling": 40.0, "thetaB": 0.3}),
        ("an hour, a chapter not read at the start", "an hour, no coasting",
         {"verified": True, "timing": "clean", "kinds": {}, "reasons": [], "skipped": [["GX010007.MP4", "not_video"]],
          "chapters": ["GX020007.MP4", "GX030007.MP4"], "track": "  Kart Planet  ", "rolling": 69.7, "thetaB": 0.28}),
        ("no valid lap", "no valid lap",
         {"verified": True, "timing": "clean", "kinds": {}, "reasons": ["open", "open", "band"], "skipped": [],
          "chapters": ["GX010001.MP4"], "track": None, "rolling": None, "thetaB": None}),
    ]


def seeded_text(base, prim, ex):
    """The desktop's text for one seeded case, on a stand-in over `base`."""
    st = dt.seeded_stats(prim)
    kwargs, _web = TIMING[ex["timing"]]
    quality = data_quality.TimingQuality(**kwargs)
    by_kind = {k: [] for k in data_quality.WARN_REASON}
    for i, kind in ex["kinds"].items():
        by_kind[KIND[kind]].append(int(i))
    excluded = list(range(1000, 1000 + prim["excluded"]))
    reasons = dict(zip(excluded, ex["reasons"], strict=True))
    th = ex["thetaB"]
    drv = SimpleNamespace(brake_time_instrument=lambda: None if th is None else driving.brake_time_instrument(th),
                          coast_instrument=lambda: None if th is None else driving.coast_instrument(th))
    wall = int(prim["wallMs"][0])
    day = datetime.datetime.fromtimestamp(wall / 1000.0).strftime("%Y-%m-%d") if wall > 0 else None
    names = ex["chapters"]
    sess = dt._Proxy(
        base, stats=st, valid_lap_ids=lambda: list(prim["valid"]), excluded_lap_ids=lambda: excluded,
        excluded_lap_reasons=lambda: reasons, best_rolling_lap=lambda: ex["rolling"], timing_quality=quality,
        timing_verified=ex["verified"], ideal_segment_bests=lambda: None, driving=drv, track_name=ex["track"],
        session_date=lambda: day, skipped_chapters=[n for n, _r in ex["skipped"]],
        skip_reasons=dict((n, r) for n, r in ex["skipped"]),
        chapters=SimpleNamespace(chapters=[SimpleNamespace(path=n) for n in names]))
    real = data_quality.laps_by_kind
    data_quality.laps_by_kind = lambda _s: by_kind
    try:
        return copied(sess, names)
    finally:
        data_quality.laps_by_kind = real


def main(out_path):
    from studio.dev._jail import divert_app_support
    divert_app_support("pacer-web-report-")
    bases, names = {}, {}

    def one(name, s):
        s._build_gmeter(None, None, None)   # the GPS-derived meter, as dump_tiles.py
        s.driving.invalidate()
        s.stats.invalidate()
        bases[name] = s
        names[name] = loaded_names(s)
        return {"chapters": names[name], "want": copied(s, names[name])}

    prims = {c["name"]: c["input"] for c in dt.seeded_cases()}
    with tempfile.TemporaryDirectory() as tmp:
        sessions = dt.load_sessions(tmp, one)
        seeded = []
        for name, tiles_case, ex in seeded_extras():
            prim = prims[tiles_case]
            seeded.append({"name": name, "tiles": tiles_case, "extra": {**ex, "timing": TIMING[ex["timing"]][1]},
                           "want": seeded_text(bases["known"], prim, ex)})
    with open(out_path, "w") as f:
        json.dump({"generator": "web/src/analysis/dump_report.py", "sessions": sessions, "seeded": seeded}, f,
                  indent=1, ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): {len(sessions)} sessions, {len(seeded)} seeded")
    for k, v in [*sessions.items(), *((c["name"], c) for c in seeded)]:
        print(f"--- {k}\n{v['want']}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "report.json"))
