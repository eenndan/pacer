"""In a compare, every door that moves pane A inside lap A moves pane B to the same place on track
(wave 43, "one playhead, every surface").

WHY. The slider, ←/→, the frame step and the chart-cursor drag seek pane B to pane A's place on
track (`CompareController.fanout_seek_b`: pane A's time → the shared distance axis → pane B's
time), and a pause seeks it there once (`keep_pair_together`). Three doors moved pane A alone, and
paused nothing put pane B back, while the seam's tooltip said the two pictures were at the same
place. Measured on the real window, paused, lap 6 against lap 13 of the demo circuit:
  * a map-marker drag (`ScrubController.drain_marker_seek`): 171 m apart on track, the badges
    +4.26 / −0.85 s;
  * the `.` mark key and a Marks-row click into lap A (`CentralView.follow_jump`): 297 m / 53 m;
  * in a cross compare on the best lap (the one compare a Coaching Jump or a Stats MOMENTS Jump
    stays in), the Jump moved pane A to the corner and left the reference pane at the line:
    359 m and 585 m.

Pinned here, on the real StudioWindow (offscreen, jailed, one window), with PACER_NO_MEDIA's
player made just stateful enough to play, pause and report each seek: after each door pane B is
within 0.05 m of pane A on track and the two badges print the same gap; a marker drag sends pane
B at most one drag seek per tick (the slider sends one per mouse-move), and 2 s of play send pane
B no seek at all — playing stays real time (refused-2026-09: no distance lock while playing).

LEAVING IS A DOOR TOO (wave 51). Entry parks pane A on lap A's start, and compare off left the
playhead there: parked 40 % into a lap, C, C, and the readout went 5:02.963 → 4:42.400, the hero's
Δ and speed with it (and the same after a cross compare's "Clear reference"). Now the user's own
toggle, and clearing the reference, put the playhead back where it was, paused, by one seek of
pane A — only if the user never moved pane A inside compare (`CompareController._watch_place`):
a frame step, a short play, a slider drag away and back to the line, lap A picked away and back,
each is a place the user chose, and compare off leaves it. A lap pick, a Lap race and a timing
edit's forced exit are not a way back either.

All the tests share ONE window (`_shared`, closed by `teardown_module`): each starts from compare
off (`_fresh`), so they run in any order; a window build is ~3 s here.

Run: python tests/test_compare_follows_the_playhead.py   (~25 s)
"""
import contextlib
import os
import re
import sys

os.environ["PACER_NO_MEDIA"] = "1"
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import pyqtgraph as pg  # noqa: E402
from _qtwait import pump_until  # noqa: E402
from PySide6.QtMultimedia import QMediaPlayer  # noqa: E402
from test_debrief_landing import (  # noqa: E402
    _APP,
    _fresh_app_support,
    _open,
    _settle,
    _two_recordings,
)

_PLAYING = QMediaPlayer.PlaybackState.PlayingState
_PAUSED = QMediaPlayer.PlaybackState.PausedState
_STOPPED = QMediaPlayer.PlaybackState.StoppedState
SAME_PLACE_M = 0.05


def _stateful_null_player():
    """PACER_NO_MEDIA's player, made to hold a play state and report each seek as a real
    QMediaPlayer does (positionChanged after setPosition), counting them. Every pane of the
    process gets it, pane B included."""
    from studio import player_pane
    null = player_pane._NullMediaPlayer

    def set_position(self, ms):
        self.__dict__.setdefault("seeks", []).append(int(ms))
        self.positionChanged.emit(int(ms))
    null.setPosition = set_position
    null.play = lambda self: setattr(self, "_state", _PLAYING)
    null.pause = lambda self: setattr(self, "_state", _PAUSED)
    null.playbackState = lambda self: getattr(self, "_state", _STOPPED)


_stateful_null_player()


@contextlib.contextmanager
def _window():
    """The real window on one recording of the demo circuit; the other is its reference."""
    import tempfile

    from PySide6.QtWidgets import QMessageBox

    from studio.app import StudioWindow
    boxes = {k: getattr(QMessageBox, k) for k in ("critical", "warning", "information", "question")}
    for k in boxes:
        setattr(QMessageBox, k, staticmethod(lambda *a, **_kw: QMessageBox.Ok))
    with tempfile.TemporaryDirectory(prefix="compare_follows_") as folder, _fresh_app_support():
        a, b = _two_recordings(folder)
        win = StudioWindow([])
        win.resize(1440, 900)
        win.show()
        try:
            _open(win, a)
            win._escape_out()
            _settle(0.3)
            yield win, b
        finally:
            win.close()
            win.deleteLater()
            _APP.processEvents()
            for k, fn in boxes.items():
                setattr(QMessageBox, k, fn)


_SHARED: dict = {}


def _shared():
    """The file's one window (and its reference recording), built by the first test to ask."""
    if "win" not in _SHARED:
        stack = contextlib.ExitStack()
        _SHARED["win"] = stack.enter_context(_window())
        _SHARED["stack"] = stack
    return _SHARED["win"]


def teardown_module(module=None):
    stack = _SHARED.pop("stack", None)
    _SHARED.clear()
    if stack is not None:
        stack.close()


def _now(win):
    """The posted events, then one frame of the window's tick (deterministic, no wall-clock
    wait: the stand-in player reports each seek at once)."""
    _APP.processEvents()
    win.view.tick()


def _fresh(win):
    """Compare off (no sticky cross), paused."""
    v = win.view
    if v.compare.active:
        v.video.compare_btn.click()
    v.compare.clear_prefer_cross()
    if v.video.is_playing():
        win.toggle_playback()
    _now(win)


def _seeks_b(win) -> int:
    return len(win.view.video.secondary.player.__dict__.get("seeks", []))


def _seeks_a(win) -> int:
    return len(win.view.video.pane.player.__dict__.get("seeks", []))


def _place(win) -> tuple[str, str, float]:
    """Where the window says the playhead is: the readout, the hero (Δ and speed), the time."""
    v = win.view
    return v.video.readout.text(), v.diff_box.text(), v._playback.applied_t


def _park(win, lap: int, frac: float) -> tuple[str, str, float]:
    w = win.session.lap_window(lap)
    win.view.video.seek(w[0] + frac * (w[1] - w[0]))
    _now(win)
    return _place(win)


def _toggle(win):
    win.view.video.compare_btn.click()
    _now(win)


def _reference(win, ref) -> None:
    """The other recording loaded as the reference (once per window: it stays loaded)."""
    s = win.session
    if s.reference_session() is None:
        win._start_reference_load([ref])
        # A wait on the load itself, with the 30 x 0.2 s the poll it replaces allowed.
        pump_until(lambda: s.reference_session() is not None, 6.0, "the reference to load")
        assert s.reference_session() is not None, "the reference did not load"
        _settle(0.3)


def _same_place(got, want, what: str, hero: bool = True) -> None:
    assert got[0] == want[0] and abs(got[2] - want[2]) < 0.001 and (not hero or got[1] == want[1]), \
        f"{what}: the playhead was {want}, now {got}"


def _not_back(got, parked, what: str) -> None:
    assert abs(got[2] - parked[2]) > 1.0, f"{what}: put back at {parked[0]}, a place left behind"


def _badge_s(text: str) -> float:
    m = re.search(r"([+−-]?)(\d+\.\d+) s", text)
    assert m, text
    return float(m.group(2)) * (-1.0 if m.group(1) in ("−", "-") else 1.0)


def _paired(win, door: str) -> str:
    """Pane B within SAME_PLACE_M of pane A on track, and the badges and seam saying so."""
    s, v = win.session, win.view
    c, video = v.compare, v.video
    assert c.active, f"{door}: compare ended"
    t_a, t_b = video.current_pane_time(0), video.current_pane_time(1)
    best_d = s.best_lap_total_distance()
    x_a = s.plot_x_at_media_time(c.lap_a, t_a, "distance", best_distance=best_d)
    x_b = c.session_b.plot_x_at_media_time(c.lap_b, t_b, "distance", best_distance=best_d)
    assert s.lap_at_time(t_a) == c.lap_a, f"{door}: pane A left lap A"
    assert abs(x_a - x_b) <= SAME_PLACE_M, (
        f"{door}: pane A at {x_a:.2f} m, pane B at {x_b:.2f} m on track "
        f"({x_a - x_b:+.2f} m apart, paused)")
    badge_a, badge_b = video._cell_a.badge.text(), video._cell_b.badge.text()
    if c.cross:     # the reference here is this lap's own telemetry: its badges say "same lap"
        return f"A {x_a:.2f} m, B {x_b:.2f} m (reference)"
    assert abs(_badge_s(badge_a) + _badge_s(badge_b)) < 0.015, (door, badge_a, badge_b)
    assert video.seam._text.split()[1] == badge_a.split()[1], (door, video.seam._text, badge_a)
    return f"A {x_a:.2f} m, B {x_b:.2f} m, badges {badge_a!r} / {badge_b!r}"


def _drag_marker(win, fracs) -> list[int]:
    """The user's marker drag, two mouse-moves per 30 Hz tick; pane B's drag seeks per tick."""
    s, v = win.session, win.view
    w = s.lap_window(v.compare.lap_a)
    pane_b = v.video.secondary
    sent = []
    real = pane_b.seek_dragged
    pane_b.seek_dragged = lambda t: (sent.append(t), real(t))[1]
    per_tick = []
    try:
        for k, f in enumerate(fracs):
            i = s.index_at_time(w[0] + f * (w[1] - w[0]))
            v.map.marker.setPos(pg.Point(float(s.tx[i]), float(s.ty[i])))
            if k % 2:
                before = len(sent)
                v.tick()
                per_tick.append(len(sent) - before)
    finally:
        del pane_b.seek_dragged
    _settle(1.2)            # the drag's in-flight seek is released (no frame comes headless)
    v.tick()
    _settle(0.2)
    return per_tick


def _add_mark(win, t: float) -> str:
    from studio import marks as marks_model
    anchor = marks_model.anchor_from_global(win.session.chapters, t)
    mark = marks_model.new_mark(anchor[0], anchor[1])
    win._save_mark(mark, "mark added")
    _settle(0.2)
    return mark["id"]


def test_compare_off_puts_the_playhead_back_when_entry_reports_late():
    """The real player reports entry's seek of pane A a turn or more after it was sent, and a
    few frames can run first, reading pane A still at the old place. Those frames are not a move
    (`CompareController._place_seen`): held back one event-loop turn here, with two frames in
    between, the no-movement open/close still puts the playhead back."""
    from PySide6.QtCore import QTimer
    win, _ref = _shared()
    s, v = win.session, win.view
    lap_a = s.valid_lap_ids()[5]
    _fresh(win)
    parked = _park(win, lap_a, 0.4)
    player = v.video.pane.player
    late = type(player).setPosition

    def report_late(ms):
        QTimer.singleShot(0, lambda: late(player, ms))
    player.setPosition = report_late
    try:
        v.video.compare_btn.click()
        v.tick()                                         # two frames before the report lands
        v.tick()
        assert abs(v.video.current_pane_time(0) - parked[2]) < 0.001, "the report was not late"
    finally:
        del player.setPosition
    _now(win)                                            # the report lands, the next frame
    _toggle(win)
    _same_place(_place(win), parked, "compare on (late report), compare off")
    print(f"ok entry's seek reported late: compare off still back at {parked[0]}")


def test_compare_off_puts_the_playhead_back_where_it_was():
    win, _ref = _shared()
    s, v = win.session, win.view
    lap_a = s.valid_lap_ids()[5]
    _fresh(win)
    parked = _park(win, lap_a, 0.4)
    _toggle(win)
    assert _place(win)[2] < parked[2] - 1.0, "entry no longer parks pane A at its lap start"
    seeks = _seeks_a(win)
    _toggle(win)
    _same_place(_place(win), parked, "compare on, compare off")
    assert _seeks_a(win) - seeks == 1, f"{_seeks_a(win) - seeks} pane-A seeks on the way out"
    assert not v.video.is_playing(), "compare off started playback"
    print(f"ok compare on, off: back at {parked[0]}, {parked[1]!r}, paused, one seek")


def test_every_paused_door_into_lap_a_takes_pane_b_to_the_same_place():
    from test_change_of_mind import _pick
    with contextlib.nullcontext(_shared()) as (win, ref):
        s, v = win.session, win.view
        lap_a = s.valid_lap_ids()[5]
        _fresh(win)
        _pick(win, [lap_a])
        v.video.compare_btn.click()
        _settle(0.4)
        assert v.compare.active and v.compare.lap_a == lap_a, (v.compare.lap_a, lap_a)
        w = s.lap_window(lap_a)

        per_tick = _drag_marker(win, (0.55, 0.58, 0.61, 0.64, 0.67, 0.70))
        assert per_tick and max(per_tick) <= 1, f"pane B drag seeks per tick: {per_tick}"
        print(f"ok marker drag: {_paired(win, 'marker drag')}; pane B drag seeks/tick {per_tick}")

        mark_far = _add_mark(win, w[0] + 0.85 * (w[1] - w[0]))
        win._jump_to_mark(+1)
        _settle(0.3)
        print(f"ok '.' into lap A: {_paired(win, 'the . mark key')}")

        v.video.step(-3.0)                       # ←: paired, by the slider's own path
        _settle(0.3)
        v.marks_panel.markActivated.emit(mark_far)
        _settle(0.3)
        print(f"ok Marks row into lap A: {_paired(win, 'a Marks row')}")

        # Playing is real time, as it was: 2 s of play seek pane B nowhere.
        before = _seeks_b(win)
        win.toggle_playback()
        assert v.video.pane.is_playing() and v.video.secondary.is_playing()
        for _ in range(20):
            for pane in (v.video.pane, v.video.secondary):
                t = pane.current_global_time() + 0.1
                pane._on_position(int(round(pane._clock().to_media(t) * 1000)))
            v.tick()
        assert _seeks_b(win) == before, f"{_seeks_b(win) - before} pane-B seeks in 2 s of play"
        win.toggle_playback()
        _settle(0.3)
        print("ok 2 s of play: no pane-B seek")

        # A cross compare on the best lap: the Coaching Jump and a Stats MOMENTS Jump keep it.
        v.video.compare_btn.click()
        _settle(0.3)
        _reference(win, ref)
        best = s.best_lap_id()
        win._enter_pb_compare()                  # "Compare with your previous PB"
        assert v.compare.active and v.compare.cross and v.compare.lap_a == best
        _settle(0.3)
        cids = list(v.corner_table._cids)
        win._jump_to_opportunity(cids[2], 0.0)
        _settle(0.3)
        assert v.compare.active and v.compare.cross, "the Jump left the cross compare"
        print(f"ok Coaching Jump C{cids[2]}: {_paired(win, 'a Coaching Jump')}")
        v._on_stats_moment_jump(best, cids[4])
        _settle(0.3)
        assert v.compare.active and v.compare.cross, "the moment Jump left the cross compare"
        print(f"ok Stats moment Jump C{cids[4]}: {_paired(win, 'a Stats moment Jump')}")


def test_leaving_compare_any_other_way_is_not_a_way_back():
    win, _ref = _shared()
    s, v = win.session, win.view
    lap_a, other = s.valid_lap_ids()[5], s.valid_lap_ids()[7]
    _fresh(win)
    parked = _park(win, lap_a, 0.4)
    _toggle(win)
    v.table.select([other])                              # a lap pick (a click's path): its lap
    v._on_user_select([other])
    _now(win)
    assert not v.compare.active and s.lap_at_time(v._playback.applied_t) == other, \
        (v.compare.active, s.lap_at_time(v._playback.applied_t), other)
    print("ok a lap pick out of compare lands on its lap")

    _fresh(win)
    parked = _park(win, lap_a, 0.4)
    _toggle(win)
    assert v.start_lap_race(), "no Lap race"             # the race ends compare
    _now(win)
    v.end_lap_race()
    _now(win)
    assert not v.compare.active
    _not_back(_place(win), parked, "a Lap race from compare")
    print("ok a Lap race out of compare: the playhead is not put back")


def test_moving_inside_compare_is_a_choice_that_stands():
    """Any move of pane A inside compare stands, even one frame, and even a move back to the
    line: the slider dragged away and back to its left end, lap A picked away and back."""
    win, _ref = _shared()
    s, v = win.session, win.view
    lap_a = s.valid_lap_ids()[5]

    def inside(move, what, frame_after=True):
        _fresh(win)
        parked = _park(win, lap_a, 0.4)
        _toggle(win)
        move()
        if frame_after:          # else compare off comes before any frame saw the move
            _now(win)
        _toggle(win)
        _not_back(_place(win), parked, what)
        print(f"ok {what}: compare off leaves it at {_place(win)[0]}")

    def one_frame():
        # One frame on, by the ← / → path (the stand-in player has no frame rate, so
        # `step_frame` itself refuses here: tests/test_frame_step.py covers that door).
        t0 = v.video.current_pane_time(0)
        v.video.step(1 / 29.97)
        assert 0.017 < v.video.current_pane_time(0) - t0 < 0.05, "not a one-frame move"
    inside(one_frame, "a one-frame move")
    inside(one_frame, "a one-frame move no frame saw", frame_after=False)

    def play():
        win.toggle_playback()
        pane = v.video.pane
        for _ in range(8):                               # 0.8 s of play, a report per 0.1 s
            t = pane.current_global_time() + 0.1
            pane._on_position(int(round(pane._clock().to_media(t) * 1000)))
            v.tick()
        win.toggle_playback()
    inside(play, "a 0.8 s play")

    def slider_away_and_back():
        sl = v.video.slider
        sl.setSliderDown(True)
        sl.setValue((sl.minimum() + sl.maximum()) // 2)
        _now(win)
        sl.setValue(sl.minimum())
        _now(win)
        sl.setSliderDown(False)
        _now(win)
        target = s.lap_window(lap_a)[0]
        assert abs(v.video.current_pane_time(0) - target) < 0.017, "the drag did not come back"
    inside(slider_away_and_back, "the slider dragged away and back to the line")

    def lap_a_away_and_back():
        away = [x for x in s.valid_lap_ids() if x not in (v.compare.lap_a, v.compare.lap_b)][0]
        v.compare.on_pane_repoint(0, away)
        v.compare.on_pane_repoint(0, lap_a)
    # No frame between or after the two picks: the pick's own drop is what is pinned here (the
    # per-frame watch is the slider's case above).
    inside(lap_a_away_and_back, "lap A picked away and back", frame_after=False)

    # A pass compare puts pane A at the pass: dragged back to the line after, it still stands.
    tp = next(iter(s.typical_passes().values()))
    _fresh(win)
    parked = _park(win, tp.lap_id, 0.4)
    assert v.compare_at_corner(tp, "+0.1 s"), "no pass compare"
    _now(win)
    sl = v.video.slider
    sl.setSliderDown(True)
    sl.setValue(sl.minimum())
    _now(win)
    sl.setSliderDown(False)
    _now(win)
    _toggle(win)
    _not_back(_place(win), parked, "a pass compare dragged back to the line")
    print("ok a pass compare dragged back to the line: compare off leaves it")


def test_the_reference_cleared_puts_the_playhead_back():
    win, ref = _shared()
    s, v = win.session, win.view
    other = s.valid_lap_ids()[7]
    _fresh(win)
    _reference(win, ref)
    parked = _park(win, other, 0.6)
    win._enter_pb_compare()                              # a cross compare on the best lap
    _now(win)
    assert v.compare.cross and abs(_place(win)[2] - parked[2]) > 1.0
    win._clear_reference()
    _now(win)
    assert not v.compare.active
    # The hero's baseline is the session's own again (no reference): the readout and time.
    _same_place(_place(win), parked, "the reference cleared", hero=False)
    print(f"ok the reference cleared from a cross compare: back at {parked[0]}")


def test_with_a_timing_edit_the_exit_restores_nothing():
    """Last by name: it adds a sector line to the shared window."""
    win, _ref = _shared()
    s, v = win.session, win.view
    lap_a = s.valid_lap_ids()[5]
    _fresh(win)
    parked = _park(win, lap_a, 0.4)
    _toggle(win)
    v.map._add_sector()                                  # a timing edit force-exits compare
    _now(win)
    assert not v.compare.active
    _not_back(_place(win), parked, "a timing edit's forced exit")
    print("ok a timing edit's forced exit: the playhead is not put back")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    try:
        for t in tests:
            t()
    finally:
        teardown_module()
    print(f"\nALL {len(tests)} COMPARE-FOLLOWS TESTS PASSED")
