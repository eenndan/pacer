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

The generator <meta> names the desktop's version; check.mjs compares the page with that one
attribute value set aside (the web names its own build). Runs in UTC (the date), as dump_report.py.
Run from the repo root, jailed:
  QT_QPA_PLATFORM=offscreen PACER_APP_SUPPORT_JAIL=1 .pixi/envs/default/bin/python \
      web/src/analysis/dump_report_html.py [out.json]
"""

import json
import os
import shutil
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_oracle  # noqa: E402, F401  (puts the repo root on sys.path, asserts the jail)
import dump_report as dr  # noqa: E402
import dump_tiles as dt  # noqa: E402

from studio import chapters, data_quality, export_data  # noqa: E402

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
    """For `dump_oracle.py --real` only: the page for the recording you name (no seeded cases)."""
    names = dr.loaded_names(s)
    return {"tokens": tokens_of(), "sessions": {"real": {"chapters": names, "want": page(s, names, tokens_of())}},
            "seeded": []}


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
    bases = {}

    def one(name, s):
        s._build_gmeter(None, None, None)   # the GPS-derived meter, as dump_tiles.py
        s.driving.invalidate()
        s.stats.invalidate()
        bases[name] = s
        names = dr.loaded_names(s)
        return {"chapters": names, "want": page(s, names, tokens)}

    with tempfile.TemporaryDirectory() as tmp:
        sessions = dt.load_sessions(tmp, one)
        seeded = [{"name": name, "base": base, "extra": {**ex, "timing": dr.TIMING[ex["timing"]][1]},
                   "want": seeded_page(bases[base], ex, tokens)} for name, base, ex in SEEDED]
    with open(out_path, "w") as f:
        json.dump({"generator": "web/src/analysis/dump_report_html.py", "unit": UNIT, "tokens": tokens,
                   "sessions": sessions, "seeded": seeded}, f, indent=1, ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): {len(sessions)} sessions, {len(seeded)} seeded")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "report_html.json"))
