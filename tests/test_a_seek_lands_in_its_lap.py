"""A seek aimed at the instant something begins lands inside it, on every surface (wave 45).

WHY. `PlayerPane.seek` sent the player its target TRUNCATED to whole milliseconds, so a seek aimed
exactly at a lap's first instant landed up to 1 ms BEFORE it — in the lap before, lap windows being
half-open (`Timeline.lap_at_time`). Measured on the real window below, the stand-in player
reporting each seek back as a decoder does: the app's own automatic "lap left out" mark sits
exactly on the excluded lap's start, and jumping to it from the Marks list, with `.` or with `,`
put the pane 0.216 ms early, the hero, the Laps table's ▶ row and the map highlight all on the lap
before; a mark placed by hand exactly on a lap's start, 0.656 ms early, the same. #832 had fixed
this inside a compare's lap window only (`PlayerPane._kept_in_window`). Now every seek's
millisecond is `media_clock.landing_ms`'s: the first at or after its aim as the pane reads it
back, never past the window it was aimed into (the chapter file's end, a compare's lap end).

Pinned here, one window (offscreen, jailed, PACER_NO_MEDIA's player made to report each seek):
  * the Marks row, `.` and `,` to an automatic "lap left out" mark, and the Marks row to a mark
    placed by hand on a lap's start, land at or after the lap's start (under 1 ms), and the hero,
    ▶ row and map highlight name that lap;
  * a pass's own start (a Quickest passes row) lands at or after it;
  * in a compare, lap A's start doors still land +0.030 ms in and its end door still a hair
    inside (#834's read-backs), pane B paired with pane A on track;
  * a seek to the recording's very start and end still lands where it did, never past the end;
  * a frame step still moves exactly one frame: 30 steps forward and 30 back return to the frame
    it started on (the real-player frame-step test, tests/test_frame_step.py, runs in CI).
The generator drives no stop, so the excluded lap is the session's word for it: lap 7 is left out
"with a stop" (`Session._excluded_cache`), and the auto mark is built by the app's own path.

Run: python tests/test_a_seek_lands_in_its_lap.py   (~15 s)
"""
import os
import sys

os.environ["PACER_NO_MEDIA"] = "1"
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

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

from studio.timeline import LAP_END_INSIDE_S  # noqa: E402

_stateful_null_player()
FRAME_S = 1001 / 30000


def _settled(win) -> float:
    v = win.view
    v.tick()
    _settle(0.15)
    v.tick()
    return v.video.pane.current_global_time()


def _in_lap(win, aim: float, lap_id: int, door: str) -> str:
    """Pane A landed at or after `aim` (a lap's first instant) by under a millisecond, and the
    hero, the ▶ row and the map highlight name that lap."""
    s, v = win.session, win.view
    t = _settled(win)
    want = lap_id + 1
    assert 0.0 <= t - aim < 1e-3, f"{door}: landed {1e3 * (t - aim):+.3f} ms from lap {want}'s start"
    assert s.lap_at_time(v._playback.applied_t) == lap_id, (door, s.lap_at_time(t))
    assert _hero_lap(win) == want, f"{door}: hero {v.diff_box.lap_prefix()!r}, lap {want} wanted"
    assert _table_current_lap(win) == want, f"{door}: ▶ on lap {_table_current_lap(win)}"
    assert _map_highlight_is(win, lap_id), f"{door}: the map highlight is not lap {want}"
    return f"{1e3 * (t - aim):+.3f} ms, hero/▶/map lap {want}"


def _park(win, t: float) -> None:
    win.view.video.seek(t)
    _settled(win)


def _frame(pane) -> int:
    """The frame (of its chapter's grid) pane A is on, as `frame_step_target` counts it."""
    media = float(pane._clock().to_media(pane.current_global_time()))
    _index, local = pane._chapters.to_local(media)
    return int(local / FRAME_S + 1e-3)


def test_a_seek_to_a_start_lands_inside_what_it_starts_on_every_surface():
    from studio import _signal
    with _session_window() as win:
        s, v = win.session, win.view
        valid = s.valid_lap_ids()
        out = valid[6]                                   # lap 7, left out "with a stop"
        s._excluded_cache = [out]
        s._excluded_reasons_cache = {out: _signal.EXCLUDED_STOPPED}
        win._refresh_marks()
        mark = next(m for m in win._marks if m["id"] == f"auto:excluded:{out}")
        w = s.lap_window(out)
        assert mark["t"] == w[0], (mark["t"], w[0])     # the mark IS the lap's first instant

        _park(win, w[0] - 5.0)
        win._on_mark_activated(mark["id"])
        print(f"ok Marks row to the lap left out: {_in_lap(win, w[0], out, 'Marks row')}")
        _park(win, w[0] - 5.0)
        win._jump_to_mark(+1)
        print(f"ok '.' to it: {_in_lap(win, w[0], out, chr(46))}")
        _park(win, w[0] + 5.0)
        win._jump_to_mark(-1)
        print(f"ok ',' to it: {_in_lap(win, w[0], out, chr(44))}")

        by_hand = valid[9]
        start = s.lap_window(by_hand)[0]
        mid = _add_mark(win, start)
        assert win._mark_by_id(mid)["t"] == start
        win._on_mark_activated(mid)
        print(f"ok Marks row to a mark on lap {by_hand + 1}'s start: "
              f"{_in_lap(win, start, by_hand, 'hand mark')}")

        # A pass's start: the clip a Quickest passes row plays begins inside the pass.
        p0, p1 = s.lap_window(valid[4])[0] + 12.3456789, s.lap_window(valid[4])[0] + 18.0
        v.video.play_pass(p0, p1)
        t = v.video.pane.current_global_time()
        v.video.pause()
        assert 0.0 <= t - p0 < 1e-3, f"a pass's start: {1e3 * (t - p0):+.3f} ms"
        print(f"ok a pass's start: {1e3 * (t - p0):+.3f} ms")

        # The recording's ends: the start where it was, the end never past the file's end.
        pane = v.video.pane
        _park(win, 0.0)
        assert pane.player.seeks[-1] == 0, pane.player.seeks[-1]
        end = pane._media_end()
        at_end = []
        for aim in (end, end - 0.0004):                  # its end, and inside its last millisecond
            _park(win, aim)
            t = pane.current_global_time()
            assert t <= end and end - t < 1.5e-3, (aim, t, end)
            at_end.append(f"{1e3 * (t - end):+.3f}")
        print(f"ok the recording's ends: 0 s -> ms 0; its end and 0.4 ms before it -> "
              f"{' / '.join(at_end)} ms from the end")

        # Frame steps: one frame each, 30 forward and 30 back to the frame it started on.
        _park(win, s.lap_window(valid[2])[0] + 3.0)
        pane.frame_period_s = lambda: FRAME_S             # the inert player knows no frame rate
        try:
            first = _frame(pane)
            for direction in (+1, -1):
                for _ in range(30):
                    before = _frame(pane)
                    assert v.video.step_frame(direction)
                    assert _frame(pane) == before + direction, (direction, before, _frame(pane))
            assert _frame(pane) == first, (first, _frame(pane))
        finally:
            del pane.frame_period_s
        print("ok 30 frame steps forward and 30 back: one frame each, back on its first frame")

        # A compare: lap A's start and end doors land where #834 measured, pane B paired.
        best = s.best_lap_id()
        lap_a = max((i for i in valid if i != best), key=s.lap_time)
        _pick(win, [lap_a])
        v.video.compare_btn.click()
        _settle(0.4)
        assert v.compare.active and v.compare.lap_a == lap_a
        wa = s.lap_window(lap_a)
        v.video._on_slider_moved(int(wa[0] * 1000))
        print(f"ok compare, slider to lap A's start: {_in_lap(win, wa[0], lap_a, 'start')}, "
              f"{_paired(win, 'start')}")
        v.video._on_slider_moved(int(wa[1] * 1000) + 5)
        t = _settled(win)
        assert wa[1] - 2e-3 <= t < wa[1] and s.lap_at_time(t) == lap_a, (t, wa[1])
        print(f"ok compare, slider to lap A's end: {1e3 * (t - wa[1]):+.3f} ms, "
              f"{_paired(win, 'end')}")
        v.video.seek(wa[1] - LAP_END_INSIDE_S)               # parked at its end, then Space
        _settled(win)
        win.toggle_playback()
        print(f"ok compare, Space at lap A's parked end: {_in_lap(win, wa[0], lap_a, 'Space')}")
        win.toggle_playback()


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} SEEK-LANDING TESTS PASSED")
