"""A map-marker drag moves along the drive, and a seek to a lap's start lands in that lap (wave 43,
"one playhead, every surface").

WHY. Measured on the real window (offscreen, PACER_NO_MEDIA's player made to report each seek):
  * dragging the marker past lap 5's finish in 15 steps landed the video at lap 5's START, 45.9 s
    back, 0.5 m from the aimed spot: the drag searched the current lap alone, and the next lap's
    first metres are this lap's first metres;
  * dragging it 6 s along the out-lap landed in a racing lap, hundreds of seconds away: with no
    current lap the drag took the nearest sample of the whole trace;
  * `PlayerPane.seek` truncates to the millisecond, so a seek aimed exactly at a lap's first
    instant landed up to 1 ms BEFORE it: a Marks row on lap A's start in a compare put pane A
    0.97 ms into the lap before, and the hero named that lap under the seam's "lap A vs …";
    Space at lap A's parked end rewound to the same place.
Now a drag step lands on the pass of the pointer's spot nearest in time to the marker
(`Timeline.drag_time`), and a seek aimed inside a compare's lap window never lands before its
start (`PlayerPane._kept_in_window`). Pinned here, one window, asserting what the surfaces SAY:
after the drag past the finish the video is in the next lap within 0.2 s of the aim and the
hero, ▶ and map name it; after the out-lap drag it is in the out-lap and nothing names a lap; the
Marks row and Space leave pane A at or after lap A's start and every surface on lap A; in the
compare a drag past lap A's end holds at its end and one back past its start at its start, pane B
paired, where it wrapped 48 s to the other end of lap A. One seek per tick.

Run: python tests/test_the_marker_stays_in_its_lap.py   (~10 s)
"""
import os
import sys

os.environ["PACER_NO_MEDIA"] = "1"
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import numpy as np  # noqa: E402
import pyqtgraph as pg  # noqa: E402
from test_change_of_mind import _pick, _session_window  # noqa: E402
from test_compare_follows_the_playhead import (  # noqa: E402
    _add_mark,
    _paired,
    _stateful_null_player,
)
from test_debrief_landing import _settle  # noqa: E402
from test_recut_follows_the_playhead import (  # noqa: E402
    _hero_lap,
    _map_highlight_is,
    _table_current_lap,
)

from studio.timeline import LAP_END_INSIDE_S, trace_point_at  # noqa: E402

_stateful_null_player()
NEAR_AIM_S = 0.2


def _seeks(win) -> int:
    return len(win.view.video.pane.player.__dict__.get("seeks", []))


def _park(win, t: float) -> None:
    """The video paused at `t`, every surface told."""
    win.view.video.seek(t)
    _settle(0.2)
    win.view.tick()
    _settle(0.1)


def _drag(win, aims) -> list[int]:
    """The user's drag of the marker through the drive's positions at `aims`, one mouse-move per
    30 Hz tick; returns the primary pane's seeks per tick."""
    s, v = win.session, win.view
    tt, tx, ty = np.asarray(s.tt), np.asarray(s.tx), np.asarray(s.ty)
    per_tick = []
    for aim in aims:
        x, y, _ = trace_point_at(tt, tx, ty, aim)
        v.map.marker.setPos(pg.Point(x, y))
        before = _seeks(win)
        v.tick()
        per_tick.append(_seeks(win) - before)
    _settle(1.2)            # the drag's in-flight seek is released (no frame comes headless)
    v.tick()
    _settle(0.2)
    return per_tick


def _surfaces(win, lap_id: int | None, where: str) -> str:
    v = win.view
    want = None if lap_id is None else lap_id + 1
    assert win.session.lap_at_time(v._playback.applied_t) == lap_id, (
        f"{where}: the playhead is in lap {win.session.lap_at_time(v._playback.applied_t)}")
    assert _hero_lap(win) == want, f"{where}: hero {v.diff_box.lap_prefix()!r}, lap {want} wanted"
    assert _table_current_lap(win) == want, f"{where}: ▶ on lap {_table_current_lap(win)}"
    if lap_id is not None:
        assert _map_highlight_is(win, lap_id), f"{where}: the map highlight is not lap {want}"
    return f"hero {v.diff_box.lap_prefix()!r}, ▶ {want}, map {want}"


def test_a_drag_moves_on_along_the_drive_and_a_lap_start_seek_lands_in_the_lap():
    with _session_window() as win:
        s, v = win.session, win.view
        valid = s.valid_lap_ids()
        lap = valid[4]
        start, end = s.lap_window(lap)

        # Past the finish, 15 steps: on into the next lap, never back to this lap's start.
        _park(win, end - 3.0)
        aims = list(np.linspace(end - 3.0, end + 3.0, 16)[1:])
        per_tick = _drag(win, aims)
        t = v._playback.applied_t
        assert abs(t - aims[-1]) < NEAR_AIM_S, (
            f"the drag past lap {lap + 1}'s finish landed {t - aims[-1]:+.2f} s from the aim")
        assert max(per_tick) == 1, f"seeks per tick: {per_tick}"
        print(f"ok past the finish: {t - aims[-1]:+.3f} s from the aim, "
              f"{_surfaces(win, valid[5], 'past the finish')}; seeks/tick {max(per_tick)}")

        # The out-lap, 6 s in 15 steps: it stays in the out-lap.
        out = s.tt[0] + 0.3 * (s.lap_window(valid[0])[0] - s.tt[0])
        _park(win, out)
        aims = list(np.linspace(out, out + 6.0, 16)[1:])
        _drag(win, aims)
        t = v._playback.applied_t
        assert abs(t - aims[-1]) < NEAR_AIM_S, f"the out-lap drag landed {t - aims[-1]:+.2f} s away"
        print(f"ok out-lap: {t - aims[-1]:+.3f} s from the aim, {_surfaces(win, None, 'out-lap')}")

        # A Marks row exactly on lap A's start, in a compare: pane A at or after it, on lap A.
        lap_a = valid[5]
        _pick(win, [lap_a])
        v.video.compare_btn.click()
        _settle(0.4)
        assert v.compare.active and v.compare.lap_a == lap_a, (v.compare.lap_a, lap_a)
        w = s.lap_window(lap_a)
        _park(win, w[0] + 0.5 * (w[1] - w[0]))
        mark = _add_mark(win, w[0])
        v.marks_panel.markActivated.emit(mark)
        _settle(0.3)
        v.tick()
        t = v.video.current_pane_time(0)
        assert v.compare.active, "the Marks row on lap A's start ended the compare"
        assert w[0] <= t < w[0] + 0.002, f"pane A {1e3 * (t - w[0]):+.3f} ms from lap A's start"
        print(f"ok Marks row on lap A's start: pane A {1e3 * (t - w[0]):+.3f} ms, "
              f"{_surfaces(win, lap_a, 'Marks row on the start')}")

        # Space at lap A's parked end rewinds to its start, and still names lap A.
        v.video.pane._on_position(int(round(v.video.pane._clock().to_media(w[1]) * 1000)))
        v.tick()
        win.toggle_playback()
        v.tick()
        t = v.video.current_pane_time(0)
        assert w[0] <= t < w[0] + 0.002, f"Space at the end: pane A {1e3 * (t - w[0]):+.3f} ms"
        print(f"ok Space at lap A's end: pane A {1e3 * (t - w[0]):+.3f} ms from its start, "
              f"{_surfaces(win, lap_a, 'Space at the end')}")
        win.toggle_playback()
        _settle(0.2)

        # In the compare the drag stays in lap A: past its end it holds at the end (where a
        # compare played to the end parks), back past its start at the start — it never wraps,
        # and pane B stays paired. It wrapped to lap A's start / end, 48.4 s from the aim.
        _park(win, w[1] - 3.0)
        per_tick = _drag(win, list(np.linspace(w[1] - 3.0, w[1] + 3.0, 16)[1:]))
        t = v.video.current_pane_time(0)
        assert abs(t - (w[1] - LAP_END_INSIDE_S)) < 0.002, (
            f"dragged past lap A's end, pane A is {t - w[1]:+.3f} s from it (the wrap: −48 s)")
        assert max(per_tick) == 1, f"seeks per tick: {per_tick}"
        print(f"ok compare, past lap A's end: {1e3 * (t - w[1]):+.3f} ms, "
              f"{_paired(win, 'past the end')}, {_surfaces(win, lap_a, 'compare past the end')}")
        _park(win, w[0] + 3.0)
        _drag(win, list(np.linspace(w[0] + 3.0, w[0] - 3.0, 16)[1:]))
        t = v.video.current_pane_time(0)
        assert w[0] <= t < w[0] + 0.002, (
            f"dragged back past lap A's start, pane A is {t - w[0]:+.3f} s from it (the wrap: +48 s)")
        print(f"ok compare, back past lap A's start: {1e3 * (t - w[0]):+.3f} ms, "
              f"{_paired(win, 'back past the start')}, "
              f"{_surfaces(win, lap_a, 'compare back past the start')}")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} MARKER-STAYS TESTS PASSED")
