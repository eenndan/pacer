"""The synthetic demo is not given a real-looking day or a camera; a pass export says it is a pass.

WHY. A stranger's walk through the demo, measured on the real window (jailed, fake player): the
debrief said "Pacer put C1, from 1 Jun's top corner, on the focus list", the lap card, the lap-strip
card, the HTML report's Date row, the copied summary and the exported clip's track/date line all
printed "2026-06-01", and both cards' footer said "timed on the camera's GPS clock". The demo is
generated: its GPS clock starts at `make_demo`'s constant, so no one drove on that day and no camera
recorded it. Separately, on ANY recording, a corner-pass export's progress box said "Rendering Lap
13…" and the finished box "exported lap 13 as an overlay video" over `…_lap13_C1_overlay.mp4`.

What is pinned, in ONE window (the demo, then the same telemetry as an ordinary recording of the
user's own, `GX019007.MP4`):
  * on the demo: no date anywhere a day is named (`Session.session_date` is None, the
    no-wall-clock answer every surface already prints nothing for), "this session's top corner"
    in the debrief, the report's Date a dash, both cards' footer "synthetic demo · timed on its
    generated GPS track" drawn whole, never "camera";
  * on the ordinary recording, every one of those strings exactly as before (its date, "1 Jun's",
    "timed on the camera's GPS clock");
  * a pass export is described as "C1 of lap 13", a lap export still as "lap 13".

Jailed (a fresh app-support folder, `PACER_APP_SUPPORT_DIR`), fake player (PACER_NO_MEDIA).
Run: QT_QPA_PLATFORM=offscreen python tests/test_the_demo_has_no_day.py
"""

import contextlib
import os
import re
import shutil
import sys
import tempfile
from types import SimpleNamespace

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ["PACER_NO_MEDIA"] = "1"
_REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, _REPO)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from _qtapp import themed_app  # noqa: E402
from _qtwait import pump_until, settle  # noqa: E402

from studio import app_support, demo, export_data, share_card, share_lapstrip  # noqa: E402

_APP = themed_app()
_DAY = "2026-06-01"            # `make_demo`'s generator constant, as a calendar day
_DEMO_FOOT = "verified start line · synthetic demo · timed on its generated GPS track"
_OWN_FOOT = "verified start line · timed on the camera's GPS clock"


@contextlib.contextmanager
def _app_support():
    """A fresh app-support folder with a generated demo in its cache (the CACHE is the demo)."""
    from studio.dev import make_demo
    saved = {k: os.environ.get(k) for k in (app_support.DIR_ENV, "PACER_DEMO_MP4")}
    with tempfile.TemporaryDirectory(prefix="demo_day_as_") as d:
        os.environ[app_support.DIR_ENV] = d
        os.environ.pop("PACER_DEMO_MP4", None)
        try:
            os.makedirs(os.path.dirname(demo.demo_cache_path()))
            make_demo.make(demo.demo_cache_path(), render=False)
            yield d
        finally:
            for k, v in saved.items():
                if v is None:
                    os.environ.pop(k, None)
                else:
                    os.environ[k] = v


def _open_in(win, path: str) -> None:
    done = {"v": False}
    conn = win.loadFinished.connect(lambda: done.__setitem__("v", True))
    win._open_recordings([path])
    try:
        pump_until(lambda: done["v"], 120, f"{path} to load")
    finally:
        win.loadFinished.disconnect(conn)
    settle(0.3)


def _drawn(render) -> list[str]:
    """Every string a card render draws (both cards draw through `share_card._draw_text`)."""
    seen: list[str] = []
    keep = share_card._draw_text, share_lapstrip._draw_text

    def spy(p, x, y, text, *a, **k):
        seen.append(text)
        return keep[0](p, x, y, text, *a, **k)
    share_card._draw_text = share_lapstrip._draw_text = spy
    try:
        render()
    finally:
        share_card._draw_text, share_lapstrip._draw_text = keep
    return seen


_CLOCK_RANGE = re.compile(r"\d\d:\d\d–\d\d:\d\d")    # "on track 11:00–11:12"


def _stats_clock(win) -> tuple[bool, str]:
    """The Stats page's "on track" tile, rebuilt now: (shown, its value)."""
    page = win.view._stats
    page.refresh()
    return not page.t_clock.isHidden(), page.t_clock.value.text()


def _surfaces(win, out_dir: str) -> dict:
    """What each surface says, read through the paths the app itself uses."""
    from PySide6.QtWidgets import QLabel

    from studio.export_controller import report_card_png, report_lapstrip_png
    s, unit, synthetic = win.session, win._speed_unit, win._demo_open()
    debrief = [lb.text() for lb in win.findChildren(QLabel) if lb.text().startswith("Pacer put")]
    strip = share_lapstrip.lapstrip_data(s, unit=unit, synthetic=synthetic)
    report = os.path.join(out_dir, "report.html")
    export_data.write_report_html(report, s, source_label=win._loaded_label() or "", unit=unit,
                                  lapstrip=report_lapstrip_png(s, unit, synthetic),
                                  card=report_card_png(win), synthetic=synthetic)
    with open(report, encoding="utf-8") as f:
        html = f.read()
    return {
        "debrief": debrief,
        "card": _drawn(win._build_share_card),
        "strip": _drawn(lambda: share_lapstrip.render_lapstrip(strip)),
        "strip_footer": share_card.card_footer(strip.provenance, strip.synthetic),
        "html": html,
        "clipboard": export_data.stats_summary_text(s, unit, title=win._loaded_label() or ""),
        "clip_line": export_data.track_date_line(s),
        "clip_note": win.exports._track_date_note(s),
        "stats_clock": _stats_clock(win),
    }


def test_the_demo_names_no_day_and_no_camera_and_an_own_recording_is_unchanged():
    from studio.app import StudioWindow

    with _app_support(), tempfile.TemporaryDirectory(prefix="demo_day_own_") as own:
        mine = os.path.join(own, "GX019007.MP4")
        shutil.copyfile(demo.demo_cache_path(), mine)
        win = StudioWindow([])
        win.resize(1440, 900)
        win.show()
        try:
            _open_in(win, demo.demo_cache_path())
            assert win.session.session_date() is None, win.session.session_date()
            got = _surfaces(win, own)
            assert any("from this session's top corner" in t for t in got["debrief"]), got["debrief"]
            for name in ("card", "strip"):
                drawn = " | ".join(got[name])
                assert _DAY not in drawn and "camera" not in drawn, (name, drawn)
                assert _DEMO_FOOT in got[name], (name, got[name])   # drawn whole, not elided
            assert got["strip_footer"] == _DEMO_FOOT
            assert _DAY not in got["html"] and "camera" not in got["html"]
            assert "<tr><th>Date</th><td>synthetic demo</td></tr>" in got["html"], "no Date word"
            # No time of day either: its clock is the generator's constant (durations stay).
            for name in ("clipboard", "html"):
                assert not _CLOCK_RANGE.search(got[name]), (name, _CLOCK_RANGE.search(got[name]))
            assert got["stats_clock"][0] is False, got["stats_clock"]
            assert _DAY not in got["clipboard"], got["clipboard"].splitlines()[:3]
            assert got["clip_line"] == "Synthetic demo circuit", got["clip_line"]
            assert got["clip_note"] == " Every frame also names the track.", got["clip_note"]

            # The same telemetry, as an ordinary recording: every sentence as it was.
            _open_in(win, mine)
            assert win.session.session_date() == _DAY
            got = _surfaces(win, own)
            assert any("from 1 Jun's top corner" in t for t in got["debrief"]), got["debrief"]
            for name in ("card", "strip"):
                assert _OWN_FOOT in got[name], (name, got[name])
                assert any(_DAY in t for t in got[name]), (name, got[name])
            assert got["strip_footer"] == _OWN_FOOT
            assert _DAY in got["html"]
            assert f"Synthetic demo circuit · {_DAY}" in got["clipboard"]
            assert got["clip_line"] == f"Synthetic demo circuit · {_DAY}", got["clip_line"]
            assert got["clip_note"] == " Every frame also names the track and the date."
            for name in ("html", "clipboard"):
                assert _CLOCK_RANGE.search(got[name]), (name, "no on-track clock range")
            shown, value = got["stats_clock"]
            assert shown and _CLOCK_RANGE.fullmatch(value), got["stats_clock"]
        finally:
            win.close()
            win.deleteLater()
            _APP.processEvents()
    print("ok demo: no day, no camera; own recording: its day and its camera, as before")


def test_a_pass_export_is_described_as_the_corner_of_its_lap():
    """The progress box ("Rendering C1 of lap 13…", `_title` capitalises) and the finished box
    ("exported C1 of lap 13 as an overlay video") both read `_describe_spec`."""
    from studio.export_controller import ExportController
    from studio.export_video import PassSubject
    describe = ExportController._describe_spec
    corner = SimpleNamespace(lap_id=12, pass_subject=PassSubject(1, "C1", 3.38))
    sector = SimpleNamespace(lap_id=12, pass_subject=PassSubject(-2, "S2", 9.1))
    lap = SimpleNamespace(lap_id=12)
    assert describe(corner) == "C1 of lap 13", describe(corner)
    assert describe(corner).capitalize() == "C1 of lap 13"
    assert describe(sector) == "S2 of lap 13", describe(sector)
    assert describe(lap) == "lap 13" and describe(lap).capitalize() == "Lap 13"
    print("ok a pass is 'C1 of lap 13', a lap still 'lap 13'")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} DEMO-HAS-NO-DAY TESTS PASSED")
