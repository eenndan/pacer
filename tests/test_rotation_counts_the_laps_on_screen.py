"""Stats ▸ DATA TRUST's rotation cross-check is measured over the laps ON SCREEN.

WHY THIS FILE EXISTS. `Session._build_rotation` took the check once, in the load, over the laps
the LOADER's lines cut — before the window restored a saved line over them — and nothing took it
again. A synthetic study found the row saying "…within 0.6 % over 7 closed laps" after a
start-line drag left 6 laps in the table, still so after a quit and reopen (the saved line is
restored after the load computed it); and the same saved line printed 0.6 % or 0.7 % depending on
which line the loader had fitted first. The ruling: the lap count and percentage are measured over
the laps currently on screen; only the check is re-taken (`rotation.recheck`), never the GPS lag
the load installed on the picture map — the overlay and the golden figures rest on that.

One synthetic recording (`synth_gopro`, 7 laps, one chapter), loaded once through the real
`Session.load` and read through the real DATA TRUST card. Each test puts the loader's line back.

Run: QT_QPA_PLATFORM=offscreen python tests/test_rotation_counts_the_laps_on_screen.py
"""
import datetime as dt
import os
import sys
import tempfile

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")
_HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(_HERE))
sys.path.insert(0, _HERE)

from _qtapp import themed_app  # noqa: E402

_APP = themed_app()

from studio import rotation  # noqa: E402
from studio.stats_trust import TrustSection  # noqa: E402

ROT = "Rotation cross-check"
_TMP = tempfile.TemporaryDirectory(prefix="rotation_on_screen_")
_S: dict = {}
DROPS_A_LAP = 0.55      # a start line here leaves 6 of the 7 laps valid (measured)
MOVES_THE_FIGURE = 0.15  # here all 7 stay, and the printed percentage moves 0.6 → 0.7 (measured)


def _session():
    if "s" not in _S:
        from studio.dev import make_demo
        from studio.dev import synth_gopro as sg
        from studio.session import Session
        saved = (sg.RECORDING_NUMBER, sg.START_UTC)
        try:
            sg.RECORDING_NUMBER = 7653
            sg.START_UTC = dt.datetime(2026, 10, 23, 10, 0, tzinfo=dt.UTC)
            paths = sg.generate(os.path.join(_TMP.name, "rec"), 603, 7, chapters=1,
                                origin=make_demo.DEMO_ORIGIN).paths
        finally:
            sg.RECORDING_NUMBER, sg.START_UTC = saved
        s = Session.load_whole(paths)
        _S["s"], _S["fitted"] = s, s.start_line
    s = _S["s"]
    if s.start_line != _S["fitted"]:
        s.set_timing_lines(_S["fitted"], list(s.sector_lines), user_confirm=False)
    return s


def _row(session, **stand_in) -> str:
    for k, v in stand_in.items():
        setattr(session, k, lambda v=v: v)
    try:
        sec = TrustSection()
        sec.refresh(session)
    finally:
        for k in stand_in:
            delattr(session, k)
    return next(v for t, v, _ in sec.card.rows() if t == ROT)


def _taken_by_the_loader(s):
    """The check a load whose loader had cut THESE laps would have taken (`_build_rotation`'s
    own call, the clock offset measured over them too)."""
    rot = s._rotation
    traces = [s._lap_columns(i) for i in s.valid_lap_ids()]
    return rotation._cross_check(rot.times, rot.yaw_rate, traces,
                                 s.media_clock.without_gps_lag().to_media)


def test_a_line_that_drops_a_lap_is_counted():
    s = _session()
    lag, at_load, row_at_load = s.gps_lag_applied_s, s.rotation_cross(), _row(s)
    assert at_load.loop_n == len(s.valid_lap_ids()) == 7, (at_load.loop_n, s.valid_lap_ids())
    assert "over 7 closed laps" in row_at_load, row_at_load
    # On the loader's own laps it is the load's object itself (what the golden dump fingerprints).
    assert at_load is s._rotation.cross
    s.push_timing_history()
    s.set_timing_lines(s._sector_seg_at(DROPS_A_LAP), list(s.sector_lines))
    assert len(s.valid_lap_ids()) == 6, s.valid_lap_ids()
    cross = s.rotation_cross()
    # main: loop_n stayed 7 ("…within 0.6 % over 7 closed laps" beside a 6-lap table)
    assert cross.loop_n == len(s.valid_lap_ids()), (cross.loop_n, s.valid_lap_ids())
    assert "over 6 closed laps" in _row(s), _row(s)
    # …and Undo gives the seventh lap back to the count.
    assert s.undo_timing_lines()
    assert s.rotation_cross().loop_n == len(s.valid_lap_ids()) == 7
    # The undone line comes back through lat/lon, ~1e-10 s off the load's windows: the same laps,
    # so the load's own check, untouched, and its row word for word.
    assert s.rotation_cross() is at_load
    assert _row(s) == row_at_load, (_row(s), row_at_load)
    # The picture map never moved: the lag the load installed is the one in place, and the
    # re-taken check quotes the load's measurement of it, not a new sweep.
    assert s.gps_lag_applied_s == lag and lag is not None
    assert cross.gps_lag_s == at_load.gps_lag_s, (cross.gps_lag_s, at_load.gps_lag_s)
    print("test_a_line_that_drops_a_lap_is_counted OK")


def test_the_saved_line_prints_one_figure_whichever_line_was_fitted_first():
    s = _session()
    # The restore path (`apply_timing_lines_latlon`, what a reopen does with the sidecar's line).
    start, sectors = s.timing_lines_latlon()
    s.set_timing_lines(s._sector_seg_at(MOVES_THE_FIGURE), list(s.sector_lines))
    saved = s.timing_lines_latlon()
    s.set_timing_lines(_S["fitted"], list(s.sector_lines), user_confirm=False)
    assert s.apply_timing_lines_latlon(*saved, confirmed=True)
    restored = _row(s)
    # What the same line prints when the loader fitted it first: the check taken in the load.
    fitted_first = _row(s, rotation_cross=_taken_by_the_loader(s))
    # main: "…within 0.6 % over 7 closed laps" restored against "…within 0.7 %" fitted first.
    assert restored == fitted_first, (restored, fitted_first)
    assert s.apply_timing_lines_latlon(start, sectors, confirmed=False)
    print(f"  {restored}")
    print("test_the_saved_line_prints_one_figure_whichever_line_was_fitted_first OK")


def test_no_lap_left_is_no_check():
    """`recheck` on a channel with no laps to close returns None, as the load does — and the
    load's offset survives a re-take that has laps."""
    s = _session()
    rot = s._rotation
    assert rotation.recheck(rot, []) is None
    assert rotation.recheck(rotation._empty(), [s._lap_columns(0)]) is None
    again = rotation.recheck(rot, [s._lap_columns(i) for i in s.valid_lap_ids()])
    assert again == rot.cross, (again, rot.cross)
    print("test_no_lap_left_is_no_check OK")


def _run_all():
    fns = [v for k, v in sorted(globals().items()) if k.startswith("test_") and callable(v)]
    for fn in fns:
        fn()
    print(f"\n{len(fns)} rotation-on-screen tests passed")


if __name__ == "__main__":
    _run_all()
