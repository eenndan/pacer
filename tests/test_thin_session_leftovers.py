"""The thin-session gaps v0.35.0 left, in the real window on synthetic recordings
(cool/thin-session-leftovers).

WHY. #786 stopped the hero and the Δ chart comparing a one-lap session's lap with itself, and #785
gave a recording with no complete lap the cause its lap account shows. Some surfaces did not
follow:

  A. WITHOUT TWO CLEAN LAPS IN A ROW, Stats PACE: "best rolling · level" printed the best lap's
     own time beside it (a start-anywhere loop is built only across two clean laps back to back),
     and the HTML report and laps.csv's "Best rolling" trailer printed the same figure. Now a
     dash, "best rolling · needs 2 clean laps in a row", on the page and in the report, with the
     sentence in the tooltip and the report's note, and an empty trailer cell.
  B. NO COMPLETE LAP, the hero's hover and its `vs ideal` chip: "Pacer found no corners" where the
     truth is no complete lap. Now the zero-lap headline and body every other surface states.
  C. NO COMPLETE LAP, the messages: the four dead chart controls ended on "Drag the start/finish
     line…" whatever the cause, and a line the user had dragged got no drag advice while its
     handles stood ready. Now every zero-lap message states the body's cause and advises the drag
     exactly where the body does: a line the user placed, and a detected track's line the trace
     never crosses (another layout at the same venue). The map's handles and its key's
     "Drag = start / sector line" row stay as they always were in every state — an earlier
     version of this change hid them, which took away the only way to move a wrong saved-track
     line; not advising a drag is not forbidding one.

Pinned in ONE window, jailed: a one-lap recording at the built-in demo circuit (A), then four
zero-lap states of the bundled hero6 clip — S1 its auto-fitted line, S2 that line dragged 1 m by
hand, S3 reopened at a track saved from its own line (crossed once), S4 reopened at a track saved
with the line moved off the trace (never crossed) — then the demo (14 clean laps: the rolling tile,
the trailer, the key and the handles' rest state as before).

Run: python tests/test_thin_session_leftovers.py
"""
import csv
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
_CHART_CONTROLS = ("x_mode_combo", "brake_throttle_btn", "stat_combo", "ideal_btn")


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


def _trailer(session, folder):
    """laps.csv's "Best rolling" trailer row as written to disk."""
    path = os.path.join(folder, "laps.csv")
    export_data.write_laps_csv(path, session)
    with open(path, newline="") as fh:
        rows = list(csv.reader(fh))
    return next(r for r in rows if r[:1] == [f"{export_data.SUMMARY_MARKER}: Best rolling"])


def _map_state(v):
    """(handles lit at rest, the key's painted rows)."""
    key = v.map._map_key
    rows = [label for _kind, label in getattr(key, "_rows", lambda: key._ROWS)()]
    return v.map._start.handles_visible, rows


def _check_rolling_one_lap(win, path, folder):
    _open(win, path)
    s = win.session
    assert len(s.valid_lap_ids()) == 1, s.valid_lap_ids()
    page = _view(win)._stats
    page.refresh()
    tile = page.t_rolling
    assert tile.value.text() != page.t_best.value.text(), (
        f"best rolling repeats the best lap: {tile.caption.text()!r} {tile.value.text()!r}")
    assert tile.caption.text() == "best rolling · needs 2 clean laps in a row", tile.caption.text()
    assert tile.toolTip().startswith(
        "Best rolling needs 2 clean laps in a row; this session has 1."), tile.toolTip()
    (label, value), note = _pace_row(s, "best rolling")
    assert (label, value) == ("best rolling · needs 2 clean laps in a row", ""), (label, value)
    assert "Best rolling needs 2 clean laps in a row; this session has 1." in note, note
    row = _trailer(s, folder)
    assert row[1] == "", f"laps.csv prints the best lap as the rolling best: {row}"


def _check_zero_laps(v, drag_action):
    """`drag_action`: the drag sentence the body offers, or None where it advises none."""
    s = v.session
    assert not s.valid_lap_ids()
    body = data_quality.no_laps_body_for(s)
    offered = [a for a in (data_quality.NO_LAPS_NEXT_ACTION, data_quality.NO_LAPS_LAYOUT_ACTION)
               if a in body]
    assert offered == ([drag_action] if drag_action else []), body
    # B: the hero's hover and its chip say what every zero-lap surface says, never "no corners".
    said = f"{data_quality.NO_LAPS_HEADLINE} {body}"
    hover, chip = v.diff_box.toolTip(), v.ideal_readout_btn.toolTip()
    assert hover.startswith(said), f"the hero's hover: {hover!r}"
    assert chip.endswith(said), f"the vs-ideal chip: {chip!r}"
    for text in (hover, chip):
        assert "no corners" not in text, text
    # C: the dead chart controls state the same body — the drag only where it is offered.
    for name in _CHART_CONTROLS:
        tip = getattr(v.plots, name).toolTip()
        assert tip.endswith(body), f"{name}: {tip!r}"
        assert ("drag the start/finish line" in tip.lower()) is bool(drag_action), (name, tip)
    # ...and the map keeps its handles and its key's drag row in every state.
    lit, rows = _map_state(v)
    assert lit and _DRAG_ROW in rows, (lit, rows)


def _save_track(s, name, shift_m=0.0):
    """Save the session's lines as a track (the start line moved `shift_m` metres off first)."""
    from studio import track_db
    from studio.session import Seg
    if shift_m:
        st = s.start_line
        s.set_timing_lines(Seg(st.x1 + shift_m, st.y1 + shift_m, st.x2 + shift_m, st.y2 + shift_m),
                           list(s.sector_lines), user_confirm=False)
    centroid, bbox = s.track_location()
    start, sectors = s.timing_lines_latlon()
    track_db.save_track(track_db.make_entry(name, centroid, start, sectors, bbox=bbox),
                        replace=True)


def test_the_real_window_one_lap_then_four_zero_lap_lines_then_the_demo():
    from studio.app import StudioWindow
    from studio.dev import make_demo as md
    from studio.session import Seg
    with tempfile.TemporaryDirectory(prefix="thin_") as folder, _fresh_app_support():
        path = _one_lap_recording(folder)
        win = StudioWindow([])
        win.resize(1280, 800)
        win.show()
        try:
            # A. one lap: no rolling loop beside the best lap, on the page, the report, the CSV.
            _check_rolling_one_lap(win, path, folder)

            # S1. hero6 on its auto-fitted line, crossed once: the drag is offered.
            _open(win, _HERO6)
            assert not win.session.timing_verified and win.session.lap_count() == 1
            _check_zero_laps(_view(win), data_quality.NO_LAPS_NEXT_ACTION)

            # S2. that line dragged 1 m by hand: the user's own line, still theirs to move.
            v = _view(win)
            st, secs = v.map._current()
            v._on_lines(Seg(st.x1 + 1.0, st.y1, st.x2 + 1.0, st.y2), secs)
            _settle(0.3)
            assert win.session.timing_verified and win.session.timing_user_confirmed
            _check_zero_laps(_view(win), data_quality.NO_LAPS_NEXT_ACTION)

            # S3. reopened at a track saved from its own line: a detected line the trace passes
            # once. The message advises no drag (#785) — and the handles stay.
            _open(win, _HERO6)
            _save_track(win.session, "Thin circuit")
            _open(win, _HERO6)
            s = win.session
            assert s.timing_verified and not s.timing_user_confirmed and s.lap_count() == 1
            _check_zero_laps(_view(win), None)

            # S4. reopened at a track saved with its line off the trace: a detected line the trace
            # never crosses (another layout at that venue): the drag, in that case's words.
            _save_track(win.session, "Thin circuit", shift_m=400.0)
            _open(win, _HERO6)
            s = win.session
            assert s.timing_verified and not s.timing_user_confirmed and s.lap_count() == 0, (
                s.track_name, s.lap_count())
            _check_zero_laps(_view(win), data_quality.NO_LAPS_LAYOUT_ACTION)

            # The demo in the same window: the rolling tile, the trailer and the map as before.
            demo = os.path.join(folder, "demo", "GX019001.MP4")
            md.make(demo, render=False)
            _open(win, demo)
            v = _view(win)
            v._stats.refresh()
            tile = v._stats.t_rolling
            assert (tile.caption.text(), tile.value.text()) == ("best rolling · level", "0:44.945")
            assert _pace_row(win.session, "best rolling")[0] == ("best rolling · level",
                                                                  "0:44.945")
            assert _trailer(win.session, folder)[1] == "44.945", _trailer(win.session, folder)
            lit, rows = _map_state(v)
            assert not lit and _DRAG_ROW in rows, (lit, rows)
        finally:
            win.close()
            win.deleteLater()
            _settle(0.1)
    print("test_the_real_window_one_lap_then_four_zero_lap_lines_then_the_demo OK")


if __name__ == "__main__":
    test_the_real_window_one_lap_then_four_zero_lap_lines_then_the_demo()
    print("\nAll thin-session leftover tests passed.")
