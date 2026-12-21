"""WEB-91: the desktop's HTML session report oracle — fixtures/report_html.json, read by check.mjs.

The desktop's File ▸ Export ▸ "Session report (HTML)…" (export_controller.export_report) writes
`export_data.write_report_html(path, session, source_label=window._loaded_label(), images=[map,
chart], unit=window._speed_unit, lapstrip=…, card=…, tokens=report_tokens())`. This drives the REAL
writer with no figures (images=(), card=None, lapstrip=None: the four PNGs are widget pixels the
web cannot reproduce, WEB-91.k) into a `tempfile.mkdtemp()` directory of its own — never next to a
recording, never into app-support (jailed) — reads the page back and dumps it whole. check.mjs cuts
it into its blocks (the head, the meta header, COACHING, each Stats group, MOMENTS, CORNERS, SLOW
LAPS, the Laps table) and compares the ones the web builds, string-equal.

`sessions`: every synthetic session (dump_tiles.py's loads, the GPS-derived meter), the title off
the loaded chapters' own file names (chapters.recording_label), the display unit km/h (prefs'
default), the app's dark tokens (export_controller.report_tokens, off theme).

`seeded`: stand-ins over a session (dump_tiles._Proxy) with the timing verdict, the track, the day
and the unread chapters patched — provisional, the video clock (estimated), GPS low, a chapter not
read, no track, no day; check.mjs compares their meta header and SLOW LAPS (the blocks those
patches reach without a re-analysis: the slow-lap notes are the base session's own, only their
trust caveat moves).

WEB-95 adds the branches no session above reaches, every one the real writer's page:
  `recordings`  whole pages of three more recordings, every block compared. "brake": dump_oracle's
                graded braking habit (fixtures/brake.bin): the braking lines under two COACHING rows,
                the one-off clause's level form. "excluded" and "unmatched": the synthetic "cut"
                recording with fixes edited before the load (`edit_excluded`, `edit_unmatched`), so the
                laps are left out, and the corners missed, by the desktop's own analysis. The fixture
                keeps only the edited runs of the raw columns (`raw_diff`); check.mjs lays them over
                the "cut" raw and runs analyze().
  `sectors`     whole pages with sector lines placed (Session.set_timing_lines, then taken off): the
                Laps table's splits, provisional and verified, with a collapsed line and beside ⊘ rows.
  `coaching`    the COACHING block over rankings the REAL coaching.summarize made from seeded lap ×
                corner times (`COACH`): every abstain sentence, both one-off forms, one braking line, no
                corner ranked. The inputs go into the fixture; the web runs its own summarize on them.

The generator <meta> names the desktop's version; check.mjs compares the page with that one
attribute value set aside (the web names its own build). Runs in UTC (the date), as dump_report.py.
Run from the repo root, jailed:
  QT_QPA_PLATFORM=offscreen PACER_APP_SUPPORT_JAIL=1 .pixi/envs/default/bin/python \
      web/src/analysis/dump_report_html.py [out.json]
"""

import json
import math
import os
import shutil
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_oracle as do  # noqa: E402  (puts the repo root on sys.path, asserts the jail)
import dump_report as dr  # noqa: E402
import dump_sectors as ds  # noqa: E402
import dump_tiles as dt  # noqa: E402
import numpy as np  # noqa: E402

from studio import chapters, coaching, data_quality, export_data, ingest, load  # noqa: E402
from studio.dev import make_demo, synth_gopro  # noqa: E402
from studio.session import Session  # noqa: E402

os.environ["TZ"] = "UTC"
time.tzset()

UNIT = "kmh"


def page(session, names, tokens, synthetic=False):
    """The page the desktop writes for `session` (no figures), or None where it writes none (no
    valid lap: export_controller._no_laps_to_export)."""
    if not list(session.valid_lap_ids()):
        return None
    out = tempfile.mkdtemp(prefix="pacer-web-report-html-")
    try:
        path = os.path.join(out, "session_report.html")
        export_data.write_report_html(path, session, source_label=chapters.recording_label(list(names)),
                                      images=(), unit=UNIT, lapstrip=None, card=None, tokens=tokens,
                                      synthetic=synthetic)
        with open(path, encoding="utf-8") as f:
            return f.read()
    finally:
        shutil.rmtree(out, ignore_errors=True)


def tokens_of():
    from studio.export_controller import report_tokens
    return report_tokens()


def real_of(s, paths):
    """For `dump_oracle.py --real` only: the page for the recording you name (no seeded cases), and
    (WEB-95) the same page with three even sector lines placed, in memory, then taken off."""
    names, tokens = dr.loaded_names(s), tokens_of()
    want = page(s, names, tokens)
    return {"tokens": tokens, "sessions": {"real": {"chapters": names, "want": want}}, "seeded": [],
            "sectors": [sector_page("real", s, "even 3", s.suggest_sectors(3), tokens)] if want else []}


def sector_page(base, s, label, lines, tokens):
    """The page with `lines` placed, the lines taken off again (dump_sectors.case_of's calls: they
    never save; only CentralView writes the sidecar)."""
    start, names = s.start_line, dr.loaded_names(s)
    s.set_timing_lines(start, lines, user_confirm=False)
    try:
        return {"name": f"{base}, {label}", "base": base, "chapters": names,
                "lines": [[x.x1, x.y1, x.x2, x.y2] for x in lines], "want": page(s, names, tokens)}
    finally:
        s.set_timing_lines(start, [], user_confirm=False)


# ---- WEB-95: recordings edited before the load -------------------------------------------------
def _moved(sample, **over):
    import pacer
    d = {k: getattr(sample, k) for k in ("lat", "lon", "altitude", "full_speed", "ground_speed",
                                         "timestamp_ms", "dop", "fix")}
    return pacer.GPSSample(**{**d, **over})


def _shift(samples, i, east=0.0, north=0.0):
    lat = samples[i].lat
    samples[i] = _moved(samples[i], lat=lat + north / 111_200.0,
                        lon=samples[i].lon + east / (111_200.0 * math.cos(math.radians(lat))))


def _sideways(samples, src, at, half, metres):
    """The fixes `at` ± `half` pushed `metres` to the left of travel, tapered to 0 at the ends."""
    for i in range(at - half + 1, at + half):
        a, b = src[i - 2], src[i + 2]
        de, dn = (b.lon - a.lon) * math.cos(math.radians(a.lat)), b.lat - a.lat
        n = math.hypot(de, dn) or 1.0
        f = min(1.0, 2.0 * (1.0 - abs(i - at) / half)) * metres
        _shift(samples, i, east=-dn / n * f, north=de / n * f)


def edit_excluded(first, samples, naive):
    """Five ⊘ laps of all three kinds: the kart stopped in lap 2 (its speeds 0 for 4.5 s); lap 4 cut
    in two by a run back over the start line (each piece ends where it started, heading the other
    way); laps 6 and 7 joined by a crossing that misses the line (twice the median); the last lap
    from one side of the line to the other (it ends metres from its start, the same way round)."""
    c, src = crossings(first, naive), list(samples)
    for i in range(c[1] + 150, c[1] + 195):
        samples[i] = _moved(samples[i], full_speed=0.0, ground_speed=0.0)
    for k in range(30):
        q = src[c[3] + 15 - k]
        samples[c[3] + 200 + k] = _moved(samples[c[3] + 200 + k], lat=q.lat, lon=q.lon)
    _sideways(samples, src, c[6], 25, 60.0)
    _sideways(samples, src, c[9], 14, 9.0)
    _sideways(samples, src, c[10], 14, -9.0)


def edit_unmatched(first, samples, naive):
    """Corners that laps drove 5 m wide of the best lap (past the 3 m a match needs, inside the
    corridor), so their times are interpolated: C2 on all but one other lap (too few to call), C4 on
    one. And C6's exit reached later by a different amount on every other lap: the loss is inside
    the lap-to-lap spread."""
    src, best = list(samples), first.best_lap_id()
    corner = {x.cid: x for x in first.corners.corner_list()}
    others = [i for i in first.valid_lap_ids() if i != best]

    def at(lap, cid, frac):
        t, d, _e = first._lap_time_dist_elapsed(lap)
        x = corner[cid].enter + frac * (corner[cid].exit - corner[cid].enter)
        x *= float(d[-1]) / first.corners.basis()[1]
        return int(np.searchsorted(naive, stamps(first).to_media(float(np.interp(x, d, t)))))
    for k, lap in enumerate(others[1:]):   # either side in turn: the corners are found on the laps' median
        _sideways(samples, src, at(lap, 2, 0.0), 16, 5.0 if k % 2 else -5.0)
    _sideways(samples, src, at(others[0], 4, 1.0), 12, 5.0)
    late = [0.0, 0.4, 1.3, 1.6, 1.8, 2.0, 4.4, 5.0, 5.6]   # fixes (0.1 s)
    for lap, delay in zip(others, late, strict=True):
        m = at(lap, 6, 1.0)
        for i in range(m - 11, m + 12):
            u = i - delay * min(1.0, 2.0 * (1.0 - abs(i - m) / 12))
            k = math.floor(u)
            a, b = src[k], src[k + 1]
            samples[i] = _moved(samples[i], lat=a.lat + (u - k) * (b.lat - a.lat), lon=a.lon + (u - k) * (b.lon - a.lon))


def stamps(s):
    return s.media_clock.without_gps_lag()


def crossings(s, naive):
    """The raw index of the first fix past each start/finish crossing."""
    return [int(np.searchsorted(naive, stamps(s).to_media(s.laps.start_timestamp(i)))) for i in range(s.laps.laps_count())]


def raw_diff(a, b):
    """The runs of `b`'s raw columns that differ from `a`'s (dump_oracle.raw_of): [column, first
    index, base64]. Every other raw field must be the same."""
    out = []
    for k, v in b.items():
        if v == a[k]:
            continue
        x, y = (np.frombuffer(do.base64.b64decode(r[k]), "<f8") for r in (a, b))
        assert x.shape == y.shape, k
        idx = np.flatnonzero(x != y)
        for run in np.split(idx, np.flatnonzero(np.diff(idx) > 1) + 1):
            out.append([k, int(run[0]), do.b64(y[run[0]:run[-1] + 1])])
    return out


EDITS = [("excluded", edit_excluded), ("unmatched", edit_unmatched)]


def edited_sessions(paths):
    """(name, its raw runs over the "cut" fixture raw, the desktop's load) per EDITS entry; called
    while the "cut" reader is installed (dump_tiles.load_sessions)."""
    base, first = ingest.read_recording, Session.load(paths)
    raw = do.raw_of(paths)
    try:
        for name, edit in EDITS:
            def read(p, edit=edit):
                got = base(p)
                samples = list(got[0])
                edit(first, samples, np.asarray(got[2], float))
                return (samples, *got[1:])
            ingest.read_recording = load.read_recording = read
            yield name, raw_diff(raw, do.raw_of(paths)), Session.load(paths)
    finally:
        ingest.read_recording = load.read_recording = base


# ---- WEB-95: rankings from seeded times ----------------------------------------------------------
# Per corner: the best lap's time and the eight candidate laps' (the best lap first), and, where the
# corner was not matched on some laps, the laps it was matched on.
def _corner(best, others, on=None, lost=(0.0, 0.0, 0.0, 0.0), sigma=0.0, phases=(0.0, 0.0, 0.0)):
    """`lost`: every other lap's (brake s, coast s, apex km/h, exit km/h) cell off the best lap's."""
    return {"best": best, "times": [best, *others], "on": on, "lost": list(lost), "sigma": sigma, "phases": list(phases)}


_SPREAD = _corner(4.0, [4.0, 4.0, 4.1, 4.12, 4.14, 4.5, 4.6])
_FEW2 = _corner(3.0, [3.3] * 7, on=[0, 4])
_FEW1 = _corner(3.5, [3.9] * 7, on=[3])
_LEVEL = _corner(5.0, [5.02, 5.03, 5.04, 5.05, 5.06, 5.05, 5.04])
_ONE_OFF = _corner(3.2, [3.29, 3.3, 3.3, 3.31, 3.32, 3.31, 3.3])
COACH = [
    ("every abstain beside three ranked, both one-off forms", [
        _corner(4.0, [4.31, 4.5, 4.55, 4.6, 4.62, 4.65, 4.7], lost=(0.0, 0.0, -4.2, 0.0), phases=(0.05, 0.2, 0.05)),
        _corner(6.0, [6.05, 6.2, 6.21, 6.22, 6.24, 6.25, 6.26], lost=(0.35, 0.0, 0.0, 0.0), phases=(0.15, 0.0, 0.02)),
        _FEW2, _SPREAD, _FEW1, _LEVEL, _ONE_OFF], {1: -0.95, 2: 0.9, 3: -0.95, 4: 0.9}),
    ("one ranked, one braking line", [
        _corner(4.0, [4.0, 3.99, 4.3, 4.31, 4.32, 4.33, 4.34], lost=(0.0, 0.5, 0.0, 0.0), sigma=0.1), _SPREAD, _FEW1],
     {1: 0.8, 2: -0.9}),
    ("four ranked, the reasons no session gives", [
        _corner(4.0, [4.0, 4.1, 4.1, 4.1, 4.11, 4.11, 4.12], sigma=0.1),
        _corner(5.0, [5.0, 5.3, 5.31, 5.32, 5.33, 5.34, 5.35], lost=(0.0, 0.0, 2.0, -2.5), phases=(0.0, 0.05, 0.2)),
        _corner(6.0, [6.0, 6.2, 6.21, 6.22, 6.23, 6.24, 6.25], lost=(0.0, 0.0, -3.0, 0.0), phases=(0.0, 0.02, 0.15)),
        _corner(3.0, [3.0, 3.4, 3.41, 3.42, 3.43, 3.44, 3.45])], {2: -0.9}),
    ("no corner ranked: spread and too few", [_SPREAD, _FEW2, _LEVEL], {1: -0.9}),
    ("no corner ranked: too few only", [_FEW1, _FEW2], {}),
]


def coach_case(name, corners, rhos, base, tokens):
    """The page over a REAL summarize of the seeded corners, and what the web's needs to do the same."""
    from types import SimpleNamespace
    n = len(corners[0]["times"])
    enter = [100.0 * (k + 1) for k in range(len(corners))]
    cell = [[[0.0 if i == 0 else c["lost"][q] for c in corners] for i in range(n)] for q in range(4)]
    on = [[c["on"] is None or i in c["on"] for c in corners] for i in range(n)]
    times = [[c["times"][i] for c in corners] for i in range(n)]
    best = [c["best"] for c in corners]
    zero = [0.0] * len(corners)
    opps = coaching.summarize(
        [SimpleNamespace(cid=k + 1, enter=e, direction=1) for k, e in enumerate(enter)], list(range(n)), [60.0 + i for i in range(n)],
        times, best, {k + 1: c["sigma"] for k, c in enumerate(corners)},
        brake_time_by_lap=cell[0], coast_time_by_lap=cell[1], apex_by_lap=cell[2], best_brake_time=zero,
        best_coast_time=zero, best_apex=zero, exit_by_lap=cell[3], best_exit=zero,
        phases_by_cid={k + 1: tuple(c["phases"]) for k, c in enumerate(corners)},
        resolved_by_lap=on, best_resolved=[True] * len(corners))
    dirs = {c: coaching.BrakeDirection(cid=c, n_laps=8, rho=r, p=0.001, family=4, p_holm=0.004) for c, r in rhos.items()}
    sess = dt._Proxy(base, coaching_opportunities=lambda: opps, coaching_brake_direction=lambda: dirs)
    return {"name": name, "base": "known", "enter": enter, "times": times, "on": on, "best": best, "cells": cell,
            "sigmas": [c["sigma"] for c in corners], "phases": [c["phases"] for c in corners], "rhos": list(rhos.items()),
            "want": page(sess, dr.loaded_names(base), tokens)}


# (name, base session, patches): `timing` keys dump_report.TIMING (its web half rides the fixture).
SEEDED = [
    ("provisional, video clock, no track, a chapter not read between two", "known",
     {"verified": False, "timing": "video clock", "track": None,
      "skipped": [["GX020042.MP4", "incomplete"]], "chapters": ["GX010042.MP4", "GX030042.MP4"], "day": "2026-06-01"}),
    ("GPS low by share, no day, a non-GoPro file", "cut",
     {"verified": True, "timing": "share low", "track": "  Kart Planet  ", "skipped": [], "chapters": ["clip.mp4"],
      "day": None}),
    ("verified on the video clock, a chapter not read at the start", "unknown",
     {"verified": True, "timing": "video clock", "track": "Lonato", "skipped": [["GX010007.MP4", "not_video"]],
      "chapters": ["GX020007.MP4", "GX030007.MP4"], "day": "2026-06-01"}),
]


def seeded_page(base, ex, tokens):
    kwargs, _web = dr.TIMING[ex["timing"]]
    names = ex["chapters"]
    from types import SimpleNamespace
    sess = dt._Proxy(
        base, timing_quality=data_quality.TimingQuality(**kwargs), timing_verified=ex["verified"],
        track_name=ex["track"], session_date=lambda: ex["day"], skipped_chapters=[n for n, _r in ex["skipped"]],
        skip_reasons=dict((n, r) for n, r in ex["skipped"]),
        chapters=SimpleNamespace(chapters=[SimpleNamespace(path=n) for n in names]))
    return page(sess, names, tokens)


def main(out_path):
    from studio.dev._jail import divert_app_support
    divert_app_support("pacer-web-report-html-")
    from PySide6.QtWidgets import QApplication
    _app = QApplication.instance() or QApplication([])  # noqa: F841  (theme reads the palette)
    tokens = tokens_of()
    bases, recordings, sectors = {}, {}, []

    def gps_only(name, s):
        s._build_gmeter(None, None, None)   # the GPS-derived meter, as dump_tiles.py
        s.driving.invalidate()
        s.stats.invalidate()
        bases[name] = s
        names = dr.loaded_names(s)
        return {"chapters": names, "want": page(s, names, tokens)}

    def one(name, s):
        out = gps_only(name, s)
        if name == "cut":   # its reader is still installed
            for key, runs, e in edited_sessions([c.path for c in s.chapters.chapters]):
                recordings[key] = {"base": "cut", "edits": runs, **gps_only(key, e)}
        return out

    with tempfile.TemporaryDirectory() as tmp:
        sessions = dt.load_sessions(tmp, one)
        seeded = [{"name": name, "base": base, "extra": {**ex, "timing": dr.TIMING[ex["timing"]][1]},
                   "want": seeded_page(bases[base], ex, tokens)} for name, base, ex in SEEDED]
        rec = synth_gopro.generate(os.path.join(tmp, "brake"), do.BRAKE_SEED, do.BRAKE_LAPS, chapters=1,
                                   origin=make_demo.DEMO_ORIGIN, habit=do.BRAKE_HABIT)
        s = Session.load(list(rec.paths))
        # its first fix's stamp: brake.bin, in the demo's format, carries none
        recordings["brake"] = {**gps_only("brake", s), "wall": s._wall_clock_ms()[0]}
        for base, label in (("known", "even 3"), ("unknown", "even 1"), ("cut", "collapse"), ("excluded", "even 3")):
            lines = dict(ds.line_sets(bases[base]))[label]
            sectors.append(sector_page(base, bases[base], label, lines, tokens))
        coach = [coach_case(name, corners, rhos, bases["known"], tokens) for name, corners, rhos in COACH]
    with open(out_path, "w") as f:
        json.dump({"generator": "web/src/analysis/dump_report_html.py", "unit": UNIT, "tokens": tokens,
                   "sessions": sessions, "seeded": seeded, "recordings": recordings, "sectors": sectors,
                   "coaching": coach}, f, indent=1, ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): {len(sessions)} sessions, {len(seeded)} seeded, "
          f"{len(recordings)} recordings, {len(sectors)} with sectors, {len(coach)} seeded rankings")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "report_html.json"))
