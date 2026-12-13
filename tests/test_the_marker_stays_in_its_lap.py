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
start (`PlayerPane._kept_in_window`; since wave 45 every seek's rule, `media_clock.landing_ms`).
Pinned here, one window, asserting what the surfaces SAY:
after the drag past the finish the video is in the next lap within 0.2 s of the aim and the
hero, ▶ and map name it; after the out-lap drag it is in the out-lap and nothing names a lap; the
Marks row and Space leave pane A at or after lap A's start and every surface on lap A; in the
compare a drag past lap A's end holds at its end and one back past its start at its start, pane B
paired, where it wrapped 48 s to the other end of lap A. Every drag goes through pyqtgraph's own
`TargetItem.mouseDragEvent` (press, moves, release), and a new drag never starts from the last
one: after a seek, after play, in two drags in a row, after compare on and after a drag whose
release never came (the grab lost mid-drag), it lands at its aim
(review of #832: a drag's memory outlived its release, and a drag after a seek to lap 10 landed in
the last drag's lap, 233 s away). Half a lap in ONE mouse-move ends under the pointer. One seek
per tick.

Run: python tests/test_the_marker_stays_in_its_lap.py   (~10 s)
"""
import os
import sys

os.environ["PACER_NO_MEDIA"] = "1"
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import numpy as np  # noqa: E402
from PySide6.QtCore import QPointF, Qt  # noqa: E402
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


class _DragEvent:
    """The slice of pyqtgraph's MouseDragEvent that `TargetItem.mouseDragEvent` reads, so a drag
    goes through the item's OWN handler — which sets `marker.moving` from press to release, as a
    pointer does, and emits `sigPositionChangeFinished` at the release. A `setPos` sets neither."""

    def __init__(self, marker, down, xy, start=False, finish=False):
        self._down = marker.mapFromView(QPointF(*down))
        self._pos = marker.mapFromView(QPointF(*xy))
        self._start, self._finish = start, finish

    def isStart(self):
        return self._start

    def isFinish(self):
        return self._finish

    def button(self):
        return Qt.MouseButton.LeftButton

    def accept(self):
        pass

    def buttonDownPos(self):
        return self._down

    def pos(self):
        return self._pos


def _point(win, t: float) -> tuple[float, float]:
    s = win.session
    x, y, _ = trace_point_at(np.asarray(s.tt), np.asarray(s.tx), np.asarray(s.ty), t)
    return float(x), float(y)


def _release_in_flight_seeks(win) -> None:
    """The drag over and nothing of it left in flight, as no frame comes headless: each pane's own
    release timer (`PlayerPane._drag_release`, `_DRAG_SEEK_RELEASE_MS`) fired until none runs — a
    release sends the target held behind the in-flight seek, which restarts it once. A fixed
    1.2 s wait stood for this, 1 s of every drag spent asleep until the timer went off (12 s of
    the file), and the restarted one went off somewhere in the fixed waits before the next drag:
    with those waits ending once the app is idle it was still in flight there, and the next
    drag's first move sent nothing. Only these timers were due inside the wait (listed per drag:
    the panes' releases and the idle tick), and `_release_drag` reads no clock, so firing one
    early is its expiry."""
    video = win.view.video
    panes = [p for p in (video.pane, video.secondary) if p is not None]
    assert any(p._drag_release.isActive() for p in panes), (
        "no drag seek was in flight: nothing for the release to let go")
    for _ in range(4):          # a release restarts it at most once: the held target is the last
        due = [p._drag_release for p in panes if p._drag_release.isActive()]
        if not due:
            return
        for timer in due:
            timer.stop()
            timer.timeout.emit()
        _settle(0.02)
    raise AssertionError("a drag's release never let its last seek go")


def _drag(win, aims, release: bool = True) -> list[int]:
    """The user's drag of the marker: a press on it, one mouse-move per 30 Hz tick to the drive's
    position at each of `aims`, the release on the last (none when `release` is False: the
    pointer grab lost to an app switch or a modal); returns the primary pane's seeks per tick."""
    v = win.view
    m = v.map.marker
    down = (float(m.pos().x()), float(m.pos().y()))
    m.mouseDragEvent(_DragEvent(m, down, down, start=True))
    v.tick()
    per_tick = []
    for k, aim in enumerate(aims):
        before = _seeks(win)
        last = release and k == len(aims) - 1
        m.mouseDragEvent(_DragEvent(m, down, _point(win, aim), finish=last))
        v.tick()
        per_tick.append(_seeks(win) - before)
    assert m.moving != release, "the drag's release is not what was asked"
    _release_in_flight_seeks(win)
    _settle(0.2)
    v.tick()
    _settle(0.2)
    return per_tick


def _lands(win, aim: float, lap_id: int | None, where: str) -> str:
    """The video within NEAR_AIM_S of the aim, in `lap_id`, and every surface naming it."""
    t = win.view._playback.applied_t
    assert abs(t - aim) < NEAR_AIM_S, f"{where}: landed {t - aim:+.2f} s from the aim"
    return f"{t - aim:+.3f} s from the aim, {_surfaces(win, lap_id, where)}"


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
        print(f"ok out-lap: {_lands(win, aims[-1], None, 'out-lap')}")

        # A NEW drag starts from the playhead, never from the last drag: the drag in the out-lap
        # just released, the slider takes the video to lap 10, and a 0.9 s drag stays in lap 10.
        # (It landed in the last drag's lap when the drag's memory outlived its release.)
        t10 = s.lap_window(valid[9])[0] + 20.0
        _park(win, t10)
        _drag(win, [t10 + 0.3, t10 + 0.6, t10 + 0.9])
        print(f"ok seek, then a new drag: {_lands(win, t10 + 0.9, valid[9], 'after a seek')}")
        # ...two drags in a row in different laps (the second pressed where the first left off,
        # then carried two laps on by the slider)...
        t3 = s.lap_window(valid[2])[0] + 10.0
        _park(win, t3)
        _drag(win, [t3 + 0.5, t3 + 1.0])
        _drag(win, [t3 + 1.5, t3 + 2.0])
        print(f"ok two drags in a row: {_lands(win, t3 + 2.0, valid[2], 'two drags')}")
        # ...drag, play 2 s, drag.
        win.toggle_playback()
        for _ in range(20):
            p = v.video.pane
            p._on_position(int(round(p._clock().to_media(p.current_global_time() + 0.1) * 1000)))
            v.tick()
        win.toggle_playback()
        _settle(0.2)
        v.tick()
        t = v._playback.applied_t
        _drag(win, [t + 0.4, t + 0.8])
        print(f"ok drag, play 2 s, drag: {_lands(win, t + 0.8, valid[2], 'after play')}")
        # A drag whose release never comes (the grab lost mid-drag), a seek to lap 12, a new drag:
        # the press starts it from the playhead. (The lost drag's memory sent it back to lap 3.)
        _drag(win, [t + 1.2, t + 1.6], release=False)
        t12 = s.lap_window(valid[11])[0] + 20.0
        _park(win, t12)
        _drag(win, [t12 + 0.3, t12 + 0.6, t12 + 0.9])
        print(f"ok a lost release, a seek, a new drag: "
              f"{_lands(win, t12 + 0.9, valid[11], 'after a lost release')}")

        # One mouse-move across half a lap (Qt merges moves on a busy GUI thread): the marker ends
        # under the pointer, in this lap, as the lap-scoped drag did at once.
        a7, b7 = s.lap_window(valid[6])
        _park(win, a7 + 5.0)
        _drag(win, [a7 + 5.0 + 0.5 * (b7 - a7)])
        print(f"ok half a lap in one move: "
              f"{_lands(win, a7 + 5.0 + 0.5 * (b7 - a7), valid[6], 'one-move flick')}")

        # A Marks row exactly on lap A's start, in a compare: pane A at or after it, on lap A.
        lap_a = valid[5]
        _pick(win, [lap_a])
        v.video.compare_btn.click()
        _settle(0.4)
        assert v.compare.active and v.compare.lap_a == lap_a, (v.compare.lap_a, lap_a)
        w = s.lap_window(lap_a)

        # Drag (the flick above, in lap 7), compare on, drag: the compare's drag starts in lap A.
        tm = w[0] + 20.0
        _park(win, tm)
        _drag(win, [tm + 0.3, tm + 0.6, tm + 0.9])
        print(f"ok compare on, then a drag: {_lands(win, tm + 0.9, lap_a, 'compare drag')}, "
              f"{_paired(win, 'compare drag')}")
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
