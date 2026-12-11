"""A compare played to lap A's end is still comparing lap A (wave 43, "one playhead, every surface").

WHY. Pane A parks at the end of its lap window and reported exactly the window's end — the
instant `Timeline.lap_at_time` gives to the NEXT lap, since lap windows are half-open. Measured
on the real window, lap 6 against lap 13 of the demo circuit, played to the end: the hero said
"lap 7 · Δbest 0.00 s", the Laps table's ▶ row and the map highlight were on lap 7, while the
badges and the seam said +6.18 s, the seam named "lap 6 vs lap 13" and the charts and the Corners
tab stayed on lap 6. It persisted, and C off then left the hero, ▶ row and map on lap 7 under
charts of lap 6. The chart cursor dragged to its right edge did the same while held. Pane A now
reports a microsecond inside its window (`timeline.LAP_END_INSIDE_S`), and the compare scrub's
target is held there too.

Pinned here, on the real StudioWindow (offscreen, jailed, one window), PACER_NO_MEDIA's player
made stateful: played to lap A's end (lap A longer than pane B's lap, so pane B stops first) and
with the chart cursor held at its right edge, every surface that names a lap names lap A — hero
(with lap A's own finish Δ), ▶ row, map highlight, charts, Corners tab, seam — and C off then
leaves them all on lap A. Outside compare the half-open rule is unchanged: a hair before a lap's
end the surfaces name that lap, exactly at its end the next one.

Run: python tests/test_compare_lap_end_names_lap_a.py   (~15 s)
"""
import os
import sys

os.environ["PACER_NO_MEDIA"] = "1"
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from test_change_of_mind import _pick, _session_window  # noqa: E402
from test_compare_follows_the_playhead import _stateful_null_player  # noqa: E402
from test_debrief_landing import _settle  # noqa: E402
from test_recut_follows_the_playhead import (  # noqa: E402
    _hero_lap,
    _map_highlight_is,
    _table_current_lap,
)

_stateful_null_player()


def _names(win, lap_id: int, where: str, comparing: bool) -> str:
    """Every surface that names a lap names `lap_id` (the hero with that lap's own Δ)."""
    s, v = win.session, win.view
    want = lap_id + 1
    t = v._playback.applied_t
    assert v.compare.active == comparing, f"{where}: compare active {v.compare.active}"
    assert _hero_lap(win) == want, f"{where}: hero {v.diff_box.lap_prefix()!r}, lap {want} wanted"
    assert _table_current_lap(win) == want, f"{where}: ▶ on lap {_table_current_lap(win)}"
    assert _map_highlight_is(win, lap_id), f"{where}: the map highlight is not lap {want}"
    assert v.plots.selected_lap_ids()[:1] == [lap_id], (where, v.plots.selected_lap_ids())
    assert v.tab_bar.tabText(1) == f"Corners · L{want}", (where, v.tab_bar.tabText(1))
    # The hero's Δ in a compare is against the best lap; outside it, against the ideal lap.
    d = s.delta_at_lap(lap_id, t) if comparing else s.delta_to_ideal_at(lap_id, t)
    assert d is not None and f"{abs(d):.2f}" in v.diff_box.text(), (where, d, v.diff_box.text())
    if comparing:
        assert v.video.seam.caption.text().startswith(f"lap {want} vs "), (
            where, v.video.seam.caption.text())
    return f"hero {v.diff_box.lap_prefix()!r}{v.diff_box.text()[:14]!r}, ▶ {want}, map {want}"


def _report(pane, t: float) -> None:
    pane._on_position(int(round(pane._clock().to_media(t) * 1000)))


def test_lap_a_end_names_lap_a_and_the_boundary_rule_outside_compare_holds():
    with _session_window() as win:
        s, v = win.session, win.view
        best = s.best_lap_id()
        lap_a = max((i for i in s.valid_lap_ids() if i != best), key=s.lap_time)
        _pick(win, [lap_a])
        v.video.compare_btn.click()
        _settle(0.4)
        c = v.compare
        assert c.active and c.lap_a == lap_a and c.lap_b == best, (c.lap_a, c.lap_b)
        assert s.lap_time(lap_a) > s.lap_time(best)
        w = s.lap_window(lap_a)

        # Played to lap A's end: 1.5 s out, in 0.1 s frames; pane B (the shorter lap) is paired
        # by the slider's seek first.
        v.video._on_slider_moved(int((w[1] - 1.5) * 1000))
        _settle(0.2)
        win.toggle_playback()
        panes = (v.video.pane, v.video.secondary)
        for _ in range(25):
            if not any(p.is_playing() for p in panes):
                break
            for p in panes:
                if p.is_playing():
                    _report(p, p.current_global_time() + 0.1)
            v.tick()
        assert not v.video.pane.is_playing(), "pane A did not stop at its lap's end"
        _settle(0.3)
        assert abs(v.video.pane.current_global_time() - w[1]) < 1e-3
        print(f"ok played to lap {lap_a + 1}'s end: {_names(win, lap_a, 'lap end', True)}")

        # The chart cursor held at its right edge, then let go.
        line = v.plots.cur_speed
        x0, x1 = v.plots.p_speed.viewRange()[0]
        for f in (0.9, 1.0):
            line.setValue(x0 + (x1 - x0) * f)
            line.sigDragged.emit(line)
            v.tick()
        print(f"ok chart cursor held at the right edge: "
              f"{_names(win, lap_a, 'chart edge held', True)}")
        line.sigPositionChangeFinished.emit(line)
        _settle(0.3)
        _names(win, lap_a, "chart edge let go", True)

        # C off at lap A's finish: the playhead stays in lap A, and so does every surface.
        v.video.compare_btn.click()
        _settle(0.4)
        print(f"ok C off at the finish: {_names(win, lap_a, 'C off', False)}")

        # Outside compare the half-open boundary rule is what it was.
        nxt = s.valid_lap_ids()[s.valid_lap_ids().index(lap_a) + 1]
        v._on_position(w[1] - 0.02)
        _settle(0.3)
        _names(win, lap_a, "no compare, 20 ms before the end", False)
        v._on_position(w[1])
        _settle(0.3)
        assert _hero_lap(win) == nxt + 1 and _table_current_lap(win) == nxt + 1, (
            v.diff_box.lap_prefix(), _table_current_lap(win))
        assert _map_highlight_is(win, nxt)
        print(f"ok no compare: {s.lap_time(lap_a):.2f} s lap's end instant names lap {nxt + 1}")


def _key(win, key, mods=None) -> None:
    from PySide6.QtCore import QEvent, Qt
    from PySide6.QtGui import QKeyEvent
    from PySide6.QtWidgets import QApplication
    mods = Qt.KeyboardModifier.NoModifier if mods is None else mods
    for typ in (QEvent.Type.KeyPress, QEvent.Type.KeyRelease):
        QApplication.sendEvent(win, QKeyEvent(typ, key, mods))


def test_lap_a_start_is_the_lowest_place_every_slider_door_goes():
    """Wave 44 (A2). The slider's range in a compare is lap A's window FLOORED to whole
    milliseconds, and the slider doors clamped to it: ← near lap A's start and the handle dragged
    past its left end sent pane A up to 1 ms before lap A's start — measured on the real player,
    1.08 ms early: the hero "lap 1 · Δbest +0.64 s ▼", ▶ and the map on the lap before, under a seam
    saying "lap 2 vs lap 5". Every slider door now stops at lap A's exact start (`VideoView.
    _slider_ends`), pane B paired with it; the right end stays #831's, a hair inside lap A's end."""
    from PySide6.QtCore import Qt
    from test_compare_follows_the_playhead import _paired
    with _session_window() as win:
        s, v = win.session, win.view
        best = s.best_lap_id()
        lap_a = max((i for i in s.valid_lap_ids() if i != best), key=s.lap_time)
        _pick(win, [lap_a])
        v.video.compare_btn.click()
        _settle(0.4)
        assert v.compare.active and v.compare.lap_a == lap_a
        w = s.lap_window(lap_a)
        video, sl = v.video, v.video.slider
        pane = video.pane

        def from_(t: float) -> None:
            video._on_slider_moved(int(t * 1000))
            _settle(0.15)

        def drag_to(ms: int) -> None:
            sl.setSliderDown(True)
            sl.setSliderPosition((sl.minimum() + sl.maximum()) // 2)
            sl.setSliderPosition(ms)
            sl.setSliderDown(False)
            _settle(0.2)

        def frame_back() -> None:
            pane.frame_period_s = lambda: 1 / 59.94      # the inert player knows no frame rate
            try:
                video.step_frame(-1)
            finally:
                del pane.frame_period_s
            _settle(0.15)

        doors = (
            ("← 0.4 s after lap A's start", lambda: (from_(w[0] + 0.4), _key(win, Qt.Key.Key_Left))),
            ("⇧← 2 s after lap A's start", lambda: (from_(w[0] + 2.0),
                                                     _key(win, Qt.Key.Key_Left, Qt.KeyboardModifier.ShiftModifier))),
            ("the handle dragged past the left end", lambda: drag_to(sl.minimum())),
            ("a frame step back at lap A's start", lambda: (video.seek(w[0]), frame_back())),
        )
        wrong = []
        for door, act in doors:
            act()
            v.tick()
            t_a = video.current_pane_time(0)
            if not w[0] <= t_a < w[0] + 0.002:
                wrong.append(f"{door}: pane A at {t_a:.6f} s, lap A starts at {w[0]:.6f} s "
                             f"({1e3 * (t_a - w[0]):+.3f} ms)")
                continue
            try:
                named = _names(win, lap_a, door, True)
                print(f"ok {door}: pane A {1e3 * (t_a - w[0]):+.3f} ms from lap A's start, {named}, "
                      f"{_paired(win, door)}")
            except AssertionError as e:
                wrong.append(f"{door}: {e}")
        assert not wrong, "a slider door sent pane A out of lap A's start (wave 44, A2):\n  " + (
            "\n  ".join(wrong))

        # The right end is #831's: a hair inside lap A's end, named lap A.
        drag_to(sl.maximum())
        v.tick()
        t_a = video.current_pane_time(0)
        assert w[1] - 0.002 <= t_a < w[1], (t_a, w[1])
        print(f"ok the handle dragged past the right end: pane A {1e3 * (t_a - w[1]):+.4f} ms from "
              f"lap A's end, {_names(win, lap_a, 'right end', True)}")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} LAP-END TESTS PASSED")
