"""The three thin-session gaps v0.35.0 left, in the real window on synthetic recordings
(cool/thin-session-leftovers).

WHY. #786 stopped the hero and the Δ chart comparing a one-lap session's lap with itself, and #785
gave a recording with no complete lap the cause its lap account shows. Three surfaces did not
follow:

  A. ONE LAP, Stats PACE: "best rolling · level" printed the best lap's own time beside it (a
     start-anywhere loop needs two clean laps in a row to start anywhere but the line), and the
     HTML report printed the same row. Now a dash, "best rolling · needs 2 clean laps in a row",
     page and report, with the sentence in the tooltip and the report's note.
  B. NO COMPLETE LAP, the hero's hover and its `vs ideal` chip: "Pacer found no corners" where the
     truth is no complete lap. Now the zero-lap headline and body every other surface states.
  C. NO COMPLETE LAP, the map: start-line handles lit and the key's "Drag = start / sector line"
     row over a body that offers no drag (a detected track's line the trace passes once). Now the
     handles and the row appear exactly when the body offers the drag. A line the USER dragged
     reads verified too, and hiding its handles would strand it (no undo snapshot with no lap):
     there the body offers the drag (test_state_surfaces pins the wording) and the handles stay.

Pinned in ONE window, jailed: a one-lap recording at the built-in demo circuit (A), the bundled
hero6 clip (zero laps on an auto-fitted line: drag offered), the same clip after a 1 m drag of its
line (hand-placed: drag offered), the same clip reopened at a track saved from its own line
(detected: no drag), and the demo (14 clean laps: the rolling tile, the key and the handles'
rest state as before).

Run: python tests/test_thin_session_leftovers.py
"""
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ["PACER_NO_MEDIA"] = "1"
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from _qtapp import themed_app  # noqa: E402

_APP = themed_app()

from test_debrief_landing import _fresh_app_support, _open, _settle  # noqa: E402

from studio import data_quality, export_data  # noqa: E402

_REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_HERO6 = os.path.join(_REPO, "3rdparty", "gpmf-parser", "samples", "hero6.mp4")
_DRAG_ROW = "Drag = start / sector line"


def _one_lap_recording(folder):
    """One flying lap at the built-in demo circuit (verified timing), as test_one_lap_no_self_delta
    builds it, under a recording number of its own."""
    from studio.dev import make_demo as md
    from studio.dev import synth_gopro as sg
    keep = sg.RECORDING_NUMBER
    sg.RECORDING_NUMBER = 9331
    try:
        rec = sg.generate(os.path.join(folder, "gen"), seed=5, laps=1, chapters=1,
                          origin=md.DEMO_ORIGIN)
    finally:
        sg.RECORDING_NUMBER = keep
    return rec.paths[0]


def _view(win):
    v = win.view
    if v.is_debrief():
        v._end_debrief(restore_tab=False)
    _settle(0.3)
    return v


def _pace_row(session, label_start):
    sec = next(s for s in export_data.stats_summary(session) if s.title == "PACE")
    return next(r for r in sec.rows if r[0].startswith(label_start)), sec.note


def _map_state(v):
    """(handles lit, key rows, handles lit while the pointer is ON the line)."""
    mv = v.map
    lit = mv._start.handles_visible
    key = mv._map_key
    rows = [label for _kind, label in getattr(key, "_rows", lambda: key._ROWS)()]  # as painted
    mv._timing_hover = True              # the pointer over the line, as `_on_mouse_moved` sets it
    mv._sync_timing_chrome()
    hovered = mv._start.handles_visible
    mv._timing_hover = False
    mv._sync_timing_chrome()
    return lit, rows, hovered


def _check_rolling_one_lap(win, path):
    _open(win, path)
    s = win.session
    assert len(s.valid_lap_ids()) == 1, s.valid_lap_ids()
    page = _view(win)._stats
    page.refresh()
    tile = page.t_rolling
    assert tile.value.text() != page.t_best.value.text(), (
        f"best rolling repeats the best lap: {tile.caption.text()!r} {tile.value.text()!r}")
    assert tile.caption.text() == "best rolling · needs 2 clean laps in a row", tile.caption.text()
    assert "level" not in tile.caption.text()
    assert tile.toolTip().startswith(
        "Best rolling needs 2 clean laps in a row; this session has 1."), tile.toolTip()
    (label, value), note = _pace_row(s, "best rolling")
    assert (label, value) == ("best rolling · needs 2 clean laps in a row", ""), (label, value)
    assert "Best rolling needs 2 clean laps in a row; this session has 1." in note, note


def _check_zero_laps(v, offers_drag):
    s = v.session
    assert not s.valid_lap_ids()
    body = data_quality.no_laps_body_for(s)
    assert (data_quality.NO_LAPS_NEXT_ACTION in body) is offers_drag, body
    # B: the hero's hover and its chip say what every zero-lap surface says, never "no corners".
    said = f"{data_quality.NO_LAPS_HEADLINE} {body}"
    hover, chip = v.diff_box.toolTip(), v.ideal_readout_btn.toolTip()
    assert hover.startswith(said), f"the hero's hover: {hover!r}"
    assert chip.endswith(said), f"the vs-ideal chip: {chip!r}"
    for text in (hover, chip):
        assert "no corners" not in text, text
    # C: the handles and the key's drag row exactly when the body offers the drag.
    lit, rows, hovered = _map_state(v)
    assert lit is offers_drag and hovered is offers_drag, (lit, hovered, body)
    assert (_DRAG_ROW in rows) is offers_drag, (rows, body)


def test_the_real_window_one_lap_then_three_zero_lap_lines_then_the_demo():
    from studio import track_db
    from studio.app import StudioWindow
    from studio.dev import make_demo as md
    from studio.session import Seg
    with tempfile.TemporaryDirectory(prefix="thin_") as folder, _fresh_app_support():
        path = _one_lap_recording(folder)
        win = StudioWindow([])
        win.resize(1280, 800)
        win.show()
        try:
            # A. one lap: no rolling loop to print beside the best lap, page and report.
            _check_rolling_one_lap(win, path)

            # B + C. hero6 on its auto-fitted line: the drag is offered, the handles lit.
            _open(win, _HERO6)
            assert not win.session.timing_verified
            _check_zero_laps(_view(win), offers_drag=True)

            # ...after a 1 m drag of that line: the user's own line, so still theirs to move.
            v = _view(win)
            st, secs = v.map._current()
            v._on_lines(Seg(st.x1 + 1.0, st.y1, st.x2 + 1.0, st.y2), secs)
            _settle(0.3)
            assert win.session.timing_verified and win.session.timing_user_confirmed
            _check_zero_laps(_view(win), offers_drag=True)

            # ...reopened at a track saved from its own line: a detected line the trace passes
            # once, so no drag — and no handles, and no drag row in the key.
            _open(win, _HERO6)
            s = win.session
            centroid, bbox = s.track_location()
            start, sectors = s.timing_lines_latlon()
            track_db.save_track(track_db.make_entry("Thin circuit", centroid, start, sectors,
                                                    bbox=bbox))
            _open(win, _HERO6)
            s = win.session
            assert s.timing_verified and not s.timing_user_confirmed, s.track_name
            _check_zero_laps(_view(win), offers_drag=False)

            # The demo in the same window: the rolling tile, the key and the handles as before.
            demo = os.path.join(folder, "demo", "GX019001.MP4")
            md.make(demo, render=False)
            _open(win, demo)
            v = _view(win)
            v._stats.refresh()
            tile = v._stats.t_rolling
            assert (tile.caption.text(), tile.value.text()) == ("best rolling · level", "0:44.945")
            assert _pace_row(win.session, "best rolling")[0] == ("best rolling · level",
                                                                  "0:44.945")
            lit, rows, hovered = _map_state(v)
            assert not lit and hovered and _DRAG_ROW in rows, (lit, hovered, rows)
        finally:
            win.close()
            win.deleteLater()
            _settle(0.1)
    print("test_the_real_window_one_lap_then_three_zero_lap_lines_then_the_demo OK")


if __name__ == "__main__":
    test_the_real_window_one_lap_then_three_zero_lap_lines_then_the_demo()
    print("\nAll thin-session leftover tests passed.")
