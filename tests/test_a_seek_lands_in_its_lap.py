"""A seek aimed at the instant something begins lands inside it, and a lap's chart scrubbed to its
right edge stays in that lap, on every surface (wave 45).

WHY. `PlayerPane.seek` sent the player its target TRUNCATED to whole milliseconds, so a seek aimed
exactly at a lap's first instant landed up to 1 ms BEFORE it — in the lap before, lap windows being
half-open (`Timeline.lap_at_time`). The app's own automatic "lap left out" mark sits exactly on the
excluded lap's start: on a recording with a real stop (the kart standing 6 s at C5 on the third
lap, `test_brief_crossings._write_stopped_gopro`), jumping to it from the Marks list, with `.` or
with `,` put the pane under a millisecond early, and the hero, the Laps table's ▶ row and the map
highlight named the lap BEFORE the one left out; a mark placed by hand exactly on a lap's start,
the same. #832 had fixed this inside a compare's lap window only (`PlayerPane._kept_in_window`).
Now every seek's millisecond is `media_clock.landing_ms`'s: the first at or after its aim as the
pane reads it back, never past the window it was aimed into (the chapter file's end, a compare's
lap end, a scrubbed lap's end).

The rule's other side: a chart cursor dragged to its lap's right edge aims at the lap's END
instant, which the half-open rule gives to the next lap. Truncation used to land it a hair before
(by luck); rounded up it landed in the next lap. The chart scrub now holds its target
`LAP_END_INSIDE_S` inside the lap's end outside a compare too (#831 did it in one), and its seek
lands before that end (`PlayerPane.seek`'s `end`).

Pinned here, one window on the stopped recording (offscreen, jailed, PACER_NO_MEDIA's player made
to report each seek back):
  * the Marks row, `.` and `,` to the automatic "lap left out" mark land at or after the excluded
    lap's start (under 1 ms) and no surface names the lap before it — nor any lap: an excluded
    lap is named nowhere;
  * the Marks row to a mark placed by hand on a counted lap's start lands in it, and the hero, ▶
    row and map highlight name it;
  * the speed and Δ chart cursors dragged to the right edge and past it, on a one-lap and a
    two-lap pick, land inside the scrubbed lap (under 1 ms before its end) and the hero, ▶ row,
    map highlight and Corners tab name it; dragged past the left edge, at or after its start;
  * a pass's own start (a Quickest passes row) lands at or after it;
  * in a compare, lap A's start doors land in lap A, its end door a hair inside, pane B paired;
  * a seek to the recording's very start and end still lands where it did, never past the end;
  * a frame step still moves exactly one frame: 30 steps forward and 30 back return to the frame
    it started on (the real-player frame-step test, tests/test_frame_step.py, runs in CI).

Run: python tests/test_a_seek_lands_in_its_lap.py   (~20 s)
"""
import os
import sys
import tempfile

os.environ["PACER_NO_MEDIA"] = "1"
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from test_compare_follows_the_playhead import (  # noqa: E402
    _add_mark,
    _paired,
    _stateful_null_player,
)
from test_debrief_landing import _APP, _fresh_app_support, _settle  # noqa: E402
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


def _named(win) -> list[int]:
    """The 1-based laps the map highlight draws (every lap the recording has)."""
    s = win.session
    return [i + 1 for i in range(s.lap_count()) if _map_highlight_is(win, i)]


def _names(win, lap_id: int, door: str, corners: bool = False) -> str:
    """The hero, the ▶ row and the map highlight (and the Corners tab) name `lap_id`."""
    s, v = win.session, win.view
    want = lap_id + 1
    assert s.lap_at_time(v._playback.applied_t) == lap_id, (door, s.lap_at_time(v._playback.applied_t))
    assert _hero_lap(win) == want, f"{door}: hero {v.diff_box.lap_prefix()!r}, lap {want} wanted"
    assert _table_current_lap(win) == want, f"{door}: ▶ on lap {_table_current_lap(win)}"
    assert _map_highlight_is(win, lap_id), f"{door}: the map highlight draws laps {_named(win)}"
    if corners:
        assert v.tab_bar.tabText(1) == f"Corners · L{want}", (door, v.tab_bar.tabText(1))
    return f"hero/▶/map{'/Corners' if corners else ''} lap {want}"


def _in_lap(win, aim: float, lap_id: int, door: str) -> str:
    """Pane A landed at or after `aim` (a lap's first instant) by under a millisecond, and every
    surface names that lap."""
    t = _settled(win)
    assert 0.0 <= t - aim < 1e-3, f"{door}: landed {1e3 * (t - aim):+.3f} ms from lap {lap_id + 1}'s start"
    return f"{1e3 * (t - aim):+.3f} ms, {_names(win, lap_id, door)}"


def _park(win, t: float) -> None:
    win.view.video.seek(t)
    _settled(win)


def _pick(win, ids) -> None:
    win.view.table.select(ids)
    win.view._on_user_select(ids)
    _settle(0.2)
    win.view.tick()


def _frame(pane) -> int:
    """The frame (of its chapter's grid) pane A is on, as `frame_step_target` counts it."""
    media = float(pane._clock().to_media(pane.current_global_time()))
    _index, local = pane._chapters.to_local(media)
    return int(local / FRAME_S + 1e-3)


def _scrub(win, line, x: float) -> None:
    """The user's drag of a chart cursor to plot-x `x` and its release, one tick per move."""
    v = win.view
    x0 = line.value()
    for f in (0.5, 1.0):
        line.setValue(x0 + (x - x0) * f)
        line.sigDragged.emit(line)
        v.tick()
    line.sigPositionChangeFinished.emit(line)
    _settle(0.2)


def _window(folder):
    from PySide6.QtWidgets import QMessageBox
    from test_brief_crossings import _open, _write_stopped_gopro

    from studio.app import StudioWindow

    def _no_modal(*args, **_kwargs):
        raise AssertionError(f"a modal opened: {args[1:3]}")
    for k in ("critical", "warning", "information", "question"):
        setattr(QMessageBox, k, staticmethod(_no_modal))
    paths = _write_stopped_gopro(os.path.join(folder, "stopped"))
    win = StudioWindow([])
    win.resize(1440, 900)
    win.show()
    _open(_APP, win, paths)
    win._escape_out()
    _settle(0.3)
    return win


def test_a_seek_to_a_start_lands_inside_what_it_starts_on_every_surface():
    with tempfile.TemporaryDirectory(prefix="seek_lands_") as folder, _fresh_app_support():
        win = _window(folder)
        try:
            _every_door(win)
        finally:
            win.close()
            win.deleteLater()
            _APP.processEvents()


def _every_door(win):
    s, v = win.session, win.view
    assert s.excluded_lap_reasons() == {2: "stopped"}, s.excluded_lap_reasons()
    out, valid = 2, s.valid_lap_ids()
    assert out not in valid and out - 1 in valid, valid
    mark = next(m for m in win._marks if m["id"] == f"auto:excluded:{out}")
    w = s.lap_window(out)
    assert mark["t"] == w[0], (mark["t"], w[0])     # the mark IS the left-out lap's first instant

    # --- the automatic "lap left out" mark: in the lap left out, which nothing names
    for door, before, act in (("Marks row", -5.0, lambda: win._on_mark_activated(mark["id"])),
                              ("'.'", -5.0, lambda: win._jump_to_mark(+1)),
                              ("','", +5.0, lambda: win._jump_to_mark(-1))):
        _park(win, w[0] + before)
        act()
        t = _settled(win)
        assert 0.0 <= t - w[0] < 1e-3, f"{door}: landed {1e3 * (t - w[0]):+.3f} ms from its start"
        assert s.lap_at_time(v._playback.applied_t) is None, (door, s.lap_at_time(t))
        assert (_hero_lap(win), _table_current_lap(win), _named(win)) == (None, None, []), (
            f"{door}: hero {v.diff_box.lap_prefix()!r}, ▶ {_table_current_lap(win)}, "
            f"map {_named(win)} — lap {out} (left out) wanted named nowhere, never lap {out}")
        print(f"ok {door} to the lap left out: {1e3 * (t - w[0]):+.3f} ms from its start, "
              f"no surface names a lap")

    # --- a mark placed by hand on a counted lap's start
    by_hand = valid[-2]
    start = s.lap_window(by_hand)[0]
    mid = _add_mark(win, start)
    assert win._mark_by_id(mid)["t"] == start
    _park(win, start - 5.0)
    win._on_mark_activated(mid)
    print(f"ok Marks row to a mark on lap {by_hand + 1}'s start: "
          f"{_in_lap(win, start, by_hand, 'hand mark')}")

    # --- a lap's chart scrubbed to its edges stays in the lap (one-lap and two-lap picks)
    for ids in ([valid[0]], [valid[2], valid[3]]):
        lap = min(ids)
        wl = s.lap_window(lap)
        for name, line in (("speed", v.plots.cur_speed), ("Δ", v.plots.cur_delta)):
            for edge, x in (("right edge", None), ("past the right edge", 1e6),
                            ("past the left edge", -1e6)):
                _pick(win, ids)
                _park(win, 0.5 * (wl[0] + wl[1]))
                if x is None:                      # exactly the lap's last plot-x
                    x = s.plot_x_at_media_time(lap, wl[1], v.plots.axis_mode(),
                                               best_distance=s.active_baseline_total_distance())
                _scrub(win, line, x)
                t = _settled(win)
                door = f"{name} cursor {edge}, pick {[i + 1 for i in ids]}"
                if "left" in edge:
                    assert 0.0 <= t - wl[0] < 1e-3, f"{door}: {1e3 * (t - wl[0]):+.3f} ms from its start"
                else:
                    assert wl[1] - 1e-3 <= t < wl[1], f"{door}: {1e3 * (t - wl[1]):+.3f} ms from its end"
                named = _names(win, lap, door, corners=True)
                ref = wl[0] if "left" in edge else wl[1]
                print(f"ok {door}: {1e3 * (t - ref):+.3f} ms from its {'start' if 'left' in edge else 'end'}, "
                      f"{named}")

    # --- a pass's start: the clip a Quickest passes row plays begins inside the pass
    p0, p1 = s.lap_window(valid[1])[0] + 12.3456789, s.lap_window(valid[1])[0] + 18.0
    v.video.play_pass(p0, p1)
    t = v.video.pane.current_global_time()
    v.video.pause()
    assert 0.0 <= t - p0 < 1e-3, f"a pass's start: {1e3 * (t - p0):+.3f} ms"
    print(f"ok a pass's start: {1e3 * (t - p0):+.3f} ms")

    # --- the recording's ends: the start where it was, the end never past the file's end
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

    # --- frame steps: one frame each, 30 forward and 30 back to the frame it started on
    _park(win, s.lap_window(valid[1])[0] + 3.0)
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

    # --- a compare: lap A's start and end doors land in lap A, pane B paired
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
    print(f"ok compare, slider to lap A's end: {1e3 * (t - wa[1]):+.3f} ms, {_paired(win, 'end')}")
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
