"""⌥⇧← / ⌥⇧→ step the video ONE FRAME, on a real decoder (cool/step-one-frame).

WHY. Reviewing a turn-in on video, ← / → moved one second — 14-17 m of track at corner speed,
measured on the rendered demo — and nothing moved less. The step is one frame of the clip's own
frame rate, read from the media (`PlayerPane.frame_period_s`): 29.97 fps on the demo, 59.94 on a
HERO13, so a step is 33 ms or 17 ms of picture, never an assumed 1/30 s.

THE KEYS. `,` / `.` were taken (they walk the marks), ⌥← / ⌥→ walk the corners, ⇧ + arrow steps
5 s. ⌥⇧ + arrow was bound to nothing: it fell through to the 5 s step only because the handler
tested for ⇧ alone. In a text field it selects a word, so the field keeps it, and the window also
refuses it while one has focus.

WHAT IS PINNED, through REAL key events (`QTest.keyClick` on the window, so the press takes the
production road through `StudioWindow.keyPressEvent`) and the picture itself (each pane's video sink,
`startTime` of the frame shown, never the player's claim about its position):
  * one press moves the picture exactly one frame forward, one press back moves it one frame back;
  * in a compare, both panes stay on the same place on track after every step (the step's
    distance lock, pane B sought to pane A's place);
  * at lap A's end in a compare the step stops: nothing moves, nothing wraps;
  * not while a text field has focus; a Tab-reached button keeps Return, and its arrows are
    what they were (#739);
  * ONE FRAME-STEP SEEK IN FLIGHT, A PRESS MEANWHILE IGNORED — what the product promises: holding
    the key steps as fast as the footage decodes. Forced, not timed: the pane's frame signal is
    held back, so the step stays in flight on any decoder; ten presses send one seek, and after a
    frame presents the next press sends one more. A step whose frame never comes blocks presses
    for the drag's release period only (the step's clock is moved on, nothing sleeps);
  * an exact seek, a drag, a lap pick into another chapter, ▶ and leaving a compare clear the flag,
    and nothing is sought during play;
  * the reviewer's P1 / P2 repros of a general seek gate tried and withdrawn here still show
    main's behaviour;
  * the period is the clip's own: a 59.94 fps recording steps 1/59.94 s.

Run: QT_QPA_PLATFORM=offscreen python tests/test_frame_step.py
"""
from __future__ import annotations

import os
import sys
import tempfile
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.pop("PACER_NO_MEDIA", None)          # these tests are about the decoded picture
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from PySide6.QtCore import QEvent, Qt  # noqa: E402
from PySide6.QtGui import QKeyEvent  # noqa: E402
from PySide6.QtTest import QTest  # noqa: E402
from PySide6.QtWidgets import QApplication, QLineEdit, QMessageBox, QPushButton  # noqa: E402

_APP = QApplication.instance() or QApplication([])

from studio import theme  # noqa: E402

theme.apply_theme(_APP)
for _name in ("critical", "warning", "information"):
    setattr(QMessageBox, _name, staticmethod(lambda *a, **k: QMessageBox.Ok))

ALT_SHIFT = Qt.AltModifier | Qt.ShiftModifier
_TMP = tempfile.TemporaryDirectory(prefix="pacer-frame-step-")


def _pump_until(pred, timeout_s: float) -> bool:
    end = time.monotonic() + timeout_s
    while time.monotonic() < end:
        _APP.processEvents()
        if pred():
            return True
        time.sleep(0.003)
    return bool(pred())


def _recording(name: str, frames_per_payload: int) -> list[str]:
    from studio.dev import synth_gopro as sg
    rec = sg.generate(os.path.join(_TMP.name, name), laps=3, chapters=1,
                      frames_per_payload=frames_per_payload)
    return rec.paths


def _recording2(name: str) -> list[str]:
    from studio.dev import synth_gopro as sg
    rec = sg.generate(os.path.join(_TMP.name, name), laps=3, chapters=2, frames_per_payload=30)
    return rec.paths


def _frame_s(pane) -> float | None:
    """The media start time (s, chapter-local) of the frame pane's sink shows, or None."""
    frame = pane.video.videoSink().videoFrame()
    return frame.startTime() / 1e6 if frame.isValid() else None


def _index(pane) -> int:
    return round(_frame_s(pane) / pane.frame_period_s())


def _shows_its_position(pane) -> bool:
    """The pane's picture is the frame of where it IS (its last seek's position), not one left
    over from before that seek: the frame starting at or before the position, within a period."""
    shown = _frame_s(pane)
    if shown is None:
        return False
    media = float(pane._clock().to_media(pane.current_global_time()))
    return 0 <= media - pane._offset() - shown < pane.frame_period_s() + 1e-3


def _where(pane) -> str:
    """What a failed step assertion needs: the frame shown, the pane's position (ms on both clocks)
    and anything still in flight, so a red run explains itself."""
    media = float(pane._clock().to_media(pane.current_global_time()))
    return (f"shown {_index(pane)} ({_frame_s(pane) * 1000:.1f} ms), position "
            f"{pane.current_global_time() * 1000:.1f} ms telemetry / {media * 1000:.1f} ms media "
            f"(player {pane.player.position()} ms), shows its position {_shows_its_position(pane)}, "
            f"pending {pane._pending}, switching {pane._switching}, "
            f"step in flight {pane.frame_step_in_flight()}, heading {pane._fs_heading}")


def _landed(*panes) -> bool:
    """Every pane's step seek has reached its sink (nothing in flight, nothing held behind it)."""
    return all(p is None or not (p.frame_step_in_flight() or p._drag_inflight
                                 or p._drag_held is not None) for p in panes)


def _press(win, key, video, settle_s: float = 5.0):
    QTest.keyClick(win, key, ALT_SHIFT)
    _wait_for(lambda: _landed(video.pane, video.secondary), "a step never landed")
    _pump_until(lambda: False, 0.05)          # the frame's own report after the sink's frame


def _tab_to(win, target, limit=160) -> bool:
    """Real Tab presses from the map canvas until `target` has the focus: the only road on which
    the keyboard counts as having put it there (`widgets.KeyboardPress`; test_focus_cues')."""
    win.activateWindow()
    win.view.map.widget.setFocus(Qt.MouseFocusReason)
    _pump_until(lambda: False, 0.1)
    for _ in range(limit):
        if _APP.focusWidget() is target:
            return True
        QTest.keyClick(_APP.focusWidget() or win, Qt.Key_Tab)
    return _APP.focusWidget() is target


class _StaleSink:
    """A pane's video sink frozen on one frame: the state a software decoder leaves a paused pane
    in between a seek's position report and its frame — the interleaving CI hit, forced here
    rather than left to decode speed."""

    def __init__(self, frame, real):
        self._frame = frame
        self.videoFrameChanged = real.videoFrameChanged   # a seek still listens to the real one

    def videoFrame(self):  # noqa: N802 (QVideoSink's name)
        return self._frame


def _track_x(session, lap: int, t: float) -> float:
    return session.plot_x_at_media_time(lap, t, "distance",
                                        best_distance=session.best_lap_total_distance())


def test_one_press_is_one_frame_on_the_window_and_in_a_compare():
    from studio.app import StudioWindow
    paths = _recording("rec29", 30)
    win = StudioWindow(paths)
    win.resize(1280, 800)
    win.show()
    try:
        _wait_for(lambda: getattr(win, "view", None) is not None, "no load")
        video, s = win.view.video, win.session
        _wait_for(lambda: _frame_s(video.pane) is not None, "nothing on screen")
        _pump_until(lambda: False, 0.3)
        period = video.pane.frame_period_s()
        assert period is not None and abs(1 / period - 30000 / 1001) < 0.01, period

        # ---- one view: +1, +1, +1, -1 frames, read off the picture
        seen = []
        _wait_for(lambda: _shows_its_position(video.pane), "the poster's frame never showed")
        for key, want in ((Qt.Key_Right, 1), (Qt.Key_Right, 1), (Qt.Key_Right, 1),
                          (Qt.Key_Left, -1)):
            before, was = _index(video.pane), _where(video.pane)
            _press(win, key, video)
            seen.append(_index(video.pane) - before)
            assert seen[-1] == want, (f"one press moved the picture {seen[-1]} frames ({seen}); "
                                      f"before: {was}; after: {_where(video.pane)}")

        # ---- a text field with focus: nothing moves (the window's guard, the field's own keys)
        win.show_marks_tab()
        _pump_until(lambda: False, 0.2)
        field = [e for e in win.view.findChildren(QLineEdit) if e.isVisible()][0]
        field.setFocus(Qt.TabFocusReason)
        _pump_until(lambda: field.hasFocus(), 2)
        before = _index(video.pane)
        QTest.keyClick(win, Qt.Key_Right, ALT_SHIFT)
        QTest.keyClick(field, Qt.Key_Right, ALT_SHIFT)
        _pump_until(lambda: False, 0.4)
        assert _index(video.pane) == before and not video.pane.frame_step_in_flight(), (
            "stepped in a field")

        # ---- a Tab-reached button (#739): Return still presses IT, and its arrows are what they
        # were — Qt's button arrows walk the focus along the bar, which is why ← / → do not step
        # from there either. The frame step is one more arrow and takes nothing from the button.
        button = [b for b in win.view.findChildren(QPushButton)
                  if b.isVisible() and b.isEnabled() and b.isCheckable()
                  and b.text() == "Brake/Throttle"][0]
        assert _tab_to(win, button), "Tab never reached the Brake/Throttle button"
        was = button.isChecked()
        before = _index(video.pane)
        QTest.keyClick(button, Qt.Key_Return)
        _pump_until(lambda: False, 0.3)
        assert button.isChecked() != was, "Return no longer presses the Tab-reached button"
        assert _index(video.pane) == before, "Return on a focused button stepped the video"
        QTest.keyClick(button, Qt.Key_Return)              # put the band back as it was
        _pump_until(lambda: False, 0.2)
        stepped_from = {}
        for name, mods in (("→", Qt.NoModifier), ("⌥⇧→", ALT_SHIFT)):
            assert _tab_to(win, button)
            before = _index(video.pane)
            QTest.keyClick(button, Qt.Key_Right, mods)
            _pump_until(lambda: _landed(video.pane), 5)
            _pump_until(lambda: False, 0.4)
            stepped_from[name] = _index(video.pane) != before
        assert stepped_from["⌥⇧→"] == stepped_from["→"], (
            f"from a Tab-focused button the frame step and the 1 s step disagree: {stepped_from}")
        win.view.setFocus()

        # ---- a compare: both panes on the same place on track after every step
        win.toggle_compare()
        cmp_ = win.view.compare
        _wait_for(lambda: video.secondary is not None
                           and _frame_s(video.secondary) is not None, "pane B shows nothing")
        # Entering the compare seeks pane A back to lap A's start; until that seek's frame is on
        # screen the sink still shows the frame from before it, and `before` read off that frame
        # is not where the step counts from (the pane's position is: `frame_step_target`). CI's
        # software decoder pressed in that gap: (4344, 4343) — shown 4344, sent back to 4342, one
        # step to 4343. Wait for the picture itself, not a fixed time.
        _wait_for(lambda: _shows_its_position(video.pane), "pane A's lap-start frame never showed")
        _pump_until(lambda: False, 0.5)
        a, b = cmp_.lap_a, cmp_.lap_b
        gaps = []
        for _ in range(3):
            before, was = _index(video.pane), _where(video.pane)
            _press(win, Qt.Key_Right, video)
            assert _index(video.pane) == before + 1, (
                f"one press in a compare moved {before} -> {_index(video.pane)}; before: {was}; "
                f"after: {_where(video.pane)}")
            ta, tb = video.current_pane_time(0), video.current_pane_time(1)
            gaps.append(abs(_track_x(s, a, ta) - _track_x(s, b, tb)))
            assert gaps[-1] <= 0.5, f"after a step the panes are {gaps[-1]:.2f} m apart on track"

        # ---- lap A's end: the step stops there, nothing moves and nothing wraps — decided from
        # where the pane IS, not from the frame on screen. Checked in BOTH interleavings, forced:
        # (a) the instant pane A reports lap A's end, while the frame from before the seek is
        # still on its sink (a software decoder's state for a while; CI sent a step from it), and
        # (b) once the end's own frame is shown. A send is counted at the seek, not on screen.
        sent = []
        for pane in (video.pane, video.secondary):
            pane.player.setPosition = (lambda ms, _p=pane, _real=pane.player.setPosition:
                                       (sent.append((_p, ms)), _real(ms)))
        real_sink = video.pane._sink
        stale = real_sink.videoFrame()                  # mid-lap: the frame before the seek
        try:
            video._on_slider_moved(video.slider.maximum())
            end_ms = video.slider.maximum()
            _wait_for(lambda: abs(video.current_pane_time(0) * 1000 - end_ms) < 2, "the pane to settle")
            video.pane._sink = _StaleSink(stale, real_sink)   # (a): that frame still shown
            sent.clear()                            # the slider's own seeks are not steps
            assert not video.step_frame(1), (
                f"a step past lap A's end was sent, counted from the stale frame at "
                f"{stale.startTime() / 1e6:.3f} s")
            QTest.keyClick(win, Qt.Key_Right, ALT_SHIFT)
            assert sent == [], f"a step past lap A's end was sent: {sent}"
            video.pane._sink = real_sink
            m_end = float(s.media_clock.to_media(end_ms / 1000.0))
            period = video.pane.frame_period_s()
            _wait_for(lambda: _frame_s(video.pane) is not None and abs(
                video.pane._offset() + _frame_s(video.pane) - m_end) <= period + 1e-3, (
                "lap A's end never reached the screen"))
            end_frame = _index(video.pane)          # (b): the end's own frame on screen
            assert not video.step_frame(1)
            QTest.keyClick(win, Qt.Key_Right, ALT_SHIFT)
            _pump_until(lambda: False, 0.2)
            assert sent == [] and _index(video.pane) == end_frame, (sent, end_frame)
            # ...and one frame back from the end is still a step: the bound is not a wall.
            assert video.step_frame(-1), "a step back from lap A's end was refused"
        finally:
            video.pane._sink = real_sink
            for pane in (video.pane, video.secondary):
                del pane.player.setPosition
        _wait_for(lambda: _landed(video.pane, video.secondary), "the pane to settle")
        # ---- (d) leaving the compare clears the step's flag: the step was the PAIR's
        sink = video.pane.video.videoSink()
        before_t = video.current_pane_time(0)
        sink.blockSignals(True)
        try:
            for _ in range(3):
                QTest.keyClick(win, Qt.Key_Left, ALT_SHIFT)
            _pump_until(lambda: False, 0.2)         # its position report; its frame is held
            first = video.current_pane_time(0)
            win.toggle_compare()
            assert not video.pane.frame_step_in_flight(), "leaving the compare kept the flag"
        finally:
            sink.blockSignals(False)
        sink.videoFrameChanged.emit(sink.videoFrame())
        _pump_until(lambda: video.secondary is None, 5)
        _pump_until(lambda: False, 0.3)
        assert abs(video.current_pane_time(0) - first) < 1e-6 and first < before_t, (
            before_t, first, video.current_pane_time(0))
        print(f"test_one_press_is_one_frame_on_the_window_and_in_a_compare OK: steps {seen}, "
              f"compare gaps {[round(g, 3) for g in gaps]} m")

        # ---- (a) a slow decoder, forced: presses while a step decodes are ignored
        _presses_while_a_step_decodes_are_ignored(win, video)
        # ---- (c) a step whose frame never comes stops blocking after the drag's period
        _a_step_that_never_presents_stops_blocking(win, video)
        # ---- (d) any other seek, or ▶, clears the flag
        _other_moves_clear_the_flag(win, video)
        # ---- (e) a step during play never becomes the next step's starting point
        _a_step_during_play_does_not_anchor_the_next(win, video)
    finally:
        win.close()
        win.deleteLater()
        _pump_until(lambda: False, 0.3)


def _park(video):
    """A still picture whose frame on screen is its position's: one exact seek, then wait for it."""
    pane = video.pane
    period = pane.frame_period_s()
    video.seek(video.current_pane_time(0))
    m = lambda: float(pane._clock().to_media(pane.current_global_time()))  # noqa: E731
    _wait_for(lambda: _frame_s(pane) is not None and 0 <= m() - pane._offset()
                       - _frame_s(pane) < period + 1e-3, "the parked frame never showed")
    _pump_until(lambda: False, 0.1)


class _Sends:
    """Every position sent to pane A's decoder while in use, with the play state at the time."""

    def __init__(self, pane):
        self.pane, self.real, self.got = pane, pane.player.setPosition, []

    def __enter__(self):
        self.pane.player.setPosition = lambda ms: (
            self.got.append((int(ms), self.pane.is_playing())), self.real(ms))
        return self

    def __exit__(self, *_exc):
        self.pane.player.setPosition = self.real


def _wait_for(state, what: str, guard_s: float = 120.0) -> None:
    """Pump until `state()` holds. The bound is only a hang guard, far above any decode, never the
    thing a test asserts on: the assertions are on counts and on the frames sent."""
    if not _pump_until(state, guard_s):
        raise AssertionError(f"never reached: {what}")


def _sent_frames(pane, sends) -> list[int]:
    """The frame index each position sent to pane A's decoder aims at (the chapter's own grid)."""
    period = pane.frame_period_s()
    return [int(ms / 1000.0 / period) for ms, _playing in sends.got]


def _presses_while_a_step_decodes_are_ignored(win, video):
    """(a) The slowest decoder, forced: pane A's frame signal AND its position reports are held back,
    so its step stays in flight and the pane has not even said where it went. Ten presses (a press,
    then nine auto-repeats) send exactly ONE seek. A frame then presents — the stale one still on
    the sink, as a loaded software decoder can deliver — and the next press sends exactly one more,
    aimed one frame past the FIRST step's target: counted from where the step sent the pane, not
    from a report or a picture that had not caught up (CI landed both steps on one frame)."""
    _park(video)
    pane = video.pane
    sink = pane.video.videoSink()
    start = _index(pane)
    with _Sends(pane) as sends:
        sink.blockSignals(True)
        pane.player.blockSignals(True)
        try:
            for i in range(10):
                QApplication.sendEvent(win, QKeyEvent(QEvent.KeyPress, Qt.Key_Right, ALT_SHIFT,
                                                      "", i > 0))
                _APP.processEvents()
            assert len(sends.got) == 1, f"{len(sends.got)} seeks for 10 presses over one in flight"
            assert pane.frame_step_in_flight()
            sink.blockSignals(False)
            sink.videoFrameChanged.emit(sink.videoFrame())     # a frame presents (a stale one)
            assert not pane.frame_step_in_flight(), "a presented frame did not clear the step"
            _APP.processEvents()
            assert len(sends.got) == 1, f"a press made while a step decoded went late: {sends.got}"
            QTest.keyClick(win, Qt.Key_Right, ALT_SHIFT)
            assert len(sends.got) == 2, sends.got
            assert _sent_frames(pane, sends) == [start + 1, start + 2], (
                f"from frame {start} the two steps aimed at {_sent_frames(pane, sends)}")
        finally:
            sink.blockSignals(False)
            pane.player.blockSignals(False)
    sink.videoFrameChanged.emit(sink.videoFrame())
    _wait_for(lambda: _landed(pane) and _frame_s(pane) is not None and _index(pane) == start + 2,
              f"frame {start + 2} on screen")
    print("  (a) frame signal and reports held back: 10 presses -> 1 seek; after a frame, the next "
          "press -> 1 more, aimed at the next frame")


def _a_step_that_never_presents_stops_blocking(win, video):
    """(c) A step whose frame never comes blocks presses for the drag's release period, and no
    longer: the step's clock is moved past it, nothing sleeps."""
    from studio import player_pane
    _park(video)
    pane = video.pane
    sink = pane.video.videoSink()
    real_now = player_pane._now
    with _Sends(pane) as sends:
        sink.blockSignals(True)
        try:
            QTest.keyClick(win, Qt.Key_Right, ALT_SHIFT)
            QTest.keyClick(win, Qt.Key_Right, ALT_SHIFT)
            assert len(sends.got) == 1, sends.got
            later = real_now() + player_pane._DRAG_SEEK_RELEASE_MS / 1e3 + 0.05
            player_pane._now = lambda: later
            QTest.keyClick(win, Qt.Key_Right, ALT_SHIFT)
            assert len(sends.got) == 2, f"a press after the period was still ignored: {sends.got}"
        finally:
            player_pane._now = real_now
            sink.blockSignals(False)
    sink.videoFrameChanged.emit(sink.videoFrame())
    _wait_for(lambda: _landed(pane), "the pane to settle")
    print("  (c) a step that never presents blocks for the release period, then a press goes")


def _cleared_by(win, video, name, other):
    """One step in flight (its frame held back), then `other`: the flag must be clear after it, and
    nothing the frame step pressed may be sent after it. Returns what was sent after `other`."""
    pane = video.pane
    sink = pane.video.videoSink()
    sink.blockSignals(True)
    try:
        QTest.keyClick(win, Qt.Key_Right, ALT_SHIFT)
        assert pane.frame_step_in_flight(), name
        with _Sends(pane) as sends:
            other()
            assert not pane.frame_step_in_flight(), f"{name} left the step's flag set"
            sink.blockSignals(False)
            sink.videoFrameChanged.emit(sink.videoFrame())
            _pump_until(lambda: False, 0.3)
    finally:
        sink.blockSignals(False)
    return sends.got


def _other_moves_clear_the_flag(win, video):
    """(d) An exact seek, a drag and Space clear the step's flag; nothing is sought during play.
    (Leaving a compare and a lap pick into another chapter: their own checks.)"""
    _park(video)
    t_x = video.current_pane_time(0) + 3.0
    got = _cleared_by(win, video, "an exact seek", lambda: video.seek(t_x))
    assert len(got) == 1 and abs(video.current_pane_time(0) - t_x) < 0.05, ("exact seek", got)
    _park(video)
    t_y = video.current_pane_time(0) - 2.0
    got = _cleared_by(win, video, "a drag", lambda: video.seek_dragged(t_y))
    assert len(got) == 1 and abs(video.current_pane_time(0) - t_y) < 0.05, ("drag", got)
    _pump_until(lambda: _landed(video.pane), 5)
    _park(video)
    got = _cleared_by(win, video, "Space", win.toggle_playback)
    assert [ms for ms, playing in got if playing] == [], f"sought during play: {got}"
    win.toggle_playback()
    _pump_until(lambda: not video.is_playing(), 3)
    print("  (d) cleared by an exact seek, a drag and Space; nothing sought during play")


def _a_step_during_play_does_not_anchor_the_next(win, video):
    """(e) A step pressed WHILE PLAYING, then Space, then a step: the last step is one frame from
    the paused picture. Release QA 0.31.0 on the rendered demo: the during-play step's target was
    kept as "where the last step sent the pane", play ran on 0.9 s, and the first step after the
    pause was counted from that stale target: one press moved the picture 14 frames BACK. Waited
    on states (the pane's own position and frame), never on the clock."""
    _park(video)
    pane = video.pane
    period = pane.frame_period_s()
    QTest.keyClick(win, Qt.Key_Space)
    _wait_for(lambda: video.is_playing(), "play")
    QTest.keyClick(win, Qt.Key_Right, ALT_SHIFT)          # the step pressed during play
    _wait_for(lambda: _landed(pane), "the step during play to land")
    t_step = pane.current_global_time()
    _wait_for(lambda: pane.current_global_time() > t_step + 10 * period, "play past the step")
    QTest.keyClick(win, Qt.Key_Space)
    _wait_for(lambda: not video.is_playing(), "the pause")
    # Where the pane says it stopped (a pause's last report can run a frame or so ahead of its
    # last picture; the step counts from the position, `frame_step_target`).
    m = lambda: float(pane._clock().to_media(pane.current_global_time()))  # noqa: E731
    _wait_for(lambda: _frame_s(pane) is not None, "the paused frame")
    start = int((m() - pane._offset()) / period + 1e-3)
    with _Sends(pane) as sends:
        QTest.keyClick(win, Qt.Key_Right, ALT_SHIFT)
    sent = _sent_frames(pane, sends)
    assert len(sent) == 1 and start <= sent[0] <= start + 2, (
        f"paused at frame {start} after a step during play, one press aimed at {sent}")
    _wait_for(lambda: _landed(pane), "the pane to settle")
    print("  (e) a step during play, then a pause: the next press is one frame from the picture")


def test_a_lap_pick_into_another_chapter_clears_the_step():
    """Two chapters, a real decoder: a frame step in flight (its frame held back), then a lap pick in
    the OTHER chapter. The lap pick clears the step's flag and is the last word — final chapter and
    position are its — and nothing switches the source back. Then the reviewer's P1 repro of the general gate
    tried here (seek, seek held, pick in chapter 2: it landed back in chapter 1) on main's plain
    seeks, which must land the pick."""
    from studio import chapters
    from studio.player_pane import PlayerPane
    from studio.session import Session
    paths = _recording2("rec2ch")
    s = Session.load(paths)
    pane = PlayerPane(s.chapters)
    pane.resize(320, 180)
    pane.show()
    try:
        ch0, ch1 = s.chapters.chapters[0], s.chapters.chapters[1]
        t = float(s.media_clock.to_telemetry(ch0.offset + 0.4 * ch0.duration))
        t2 = float(s.media_clock.to_telemetry(ch1.offset + 0.3 * ch1.duration))
        pane.seek(t)
        _wait_for(lambda: _frame_s(pane) is not None and pane.frame_period_s(), "the pane to settle")
        _pump_until(lambda: False, 0.3)
        sink = pane.video.videoSink()
        sink.blockSignals(True)
        try:
            assert pane.step_frames(1, 0.0, 1e9)
            assert not pane.step_frames(1, 0.0, 1e9), "a press over a step in flight was sent"
            assert pane.frame_step_in_flight()
            pane.seek(t2)                                # the lap pick, in chapter 2
            assert not pane.frame_step_in_flight()
        finally:
            sink.blockSignals(False)
        sink.videoFrameChanged.emit(sink.videoFrame())
        _wait_for(lambda: pane.current_chapter() == 1 and pane._pending is None
                           and abs(pane.current_global_time() - t2) < 0.05, (
            pane.current_chapter(), pane.current_global_time(), t2))
        _pump_until(lambda: False, 0.5)
        assert pane.current_chapter() == 1 and abs(pane.current_global_time() - t2) < 0.05, (
            "the source switched back after the lap pick", pane.current_chapter(),
            pane.current_global_time(), t2)
        # P1 on main's plain seeks: seek, seek, pick in chapter 2 — the pick lands.
        pane.seek(t)
        _wait_for(lambda: pane.current_chapter() == 0 and pane._pending is None, "the pane to settle")
        _pump_until(lambda: False, 0.3)
        pane.seek(t + 4.0)
        pane.seek(t + 5.0)
        pane.seek(t2)
        _pump_until(lambda: False, 1.5)
        assert pane.current_chapter() == 1 and abs(pane.current_global_time() - t2) < 0.05, (
            "P1: FINAL chapter", pane.current_chapter(), pane.current_global_time(), t2)
    finally:
        pane.dispose()
        pane.deleteLater()
        _pump_until(lambda: False, 0.2)
    assert chapters is not None
    print("test_a_lap_pick_into_another_chapter_clears_the_step OK")


def test_main_seeks_nothing_during_play_after_a_drag():
    """The reviewer's P2 repro of the general gate tried here, on main's drag path: a drag's last
    target, then its release, then ▶ — nothing is sent once the pane plays."""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from test_player_seek_present import _ffmpeg_like_backend, _pane
    pane, fake = _pane()
    with _ffmpeg_like_backend():
        fake.finish_load()
        fake.pause()
        fake.present()
        sent = []
        real = fake.setPosition
        fake.setPosition = lambda ms: (sent.append((int(ms), pane.is_playing())), real(ms))
        pane.seek_dragged(20.0)
        pane.seek_dragged(22.0)
        pane.finish_drag()
        pane.play()
        fake.present()
        _pump_until(lambda: False, 0.1)
    assert [ms for ms, playing in sent if playing] == [], f"P2: sought during play: {sent}"
    assert [ms for ms, _p in sent] == [20_000, 22_000], sent
    pane.dispose()
    print("test_main_seeks_nothing_during_play_after_a_drag OK")


def test_the_step_is_the_clips_own_frame_at_59_94():
    """The period comes from the media: a 59.94 fps recording steps 1/59.94 s, not 1/30."""
    from studio import chapters
    from studio.video_view import VideoView
    paths = _recording("rec60", 60)
    view = VideoView(chapters.ChapterMap(paths, [0.0]))
    view.resize(640, 400)
    view.show()
    try:
        pane = view.pane
        view.seek(20.0)
        _wait_for(lambda: _frame_s(pane) is not None and pane.frame_period_s(), "the pane to settle")
        _pump_until(lambda: False, 0.3)
        period = pane.frame_period_s()
        assert abs(1 / period - 60000 / 1001) < 0.01, 1 / period
        before = _frame_s(pane)
        assert view.step_frame(1)
        _wait_for(lambda: _landed(pane) and _frame_s(pane) != before, "the pane to settle")
        moved = _frame_s(pane) - before
        assert abs(moved - period) < 0.002, f"one step moved {moved * 1000:.1f} ms of picture"
    finally:
        view.stop_all()
        view.deleteLater()
        _pump_until(lambda: False, 0.2)
    print(f"test_the_step_is_the_clips_own_frame_at_59_94 OK: {moved * 1000:.1f} ms per step")


if __name__ == "__main__":
    test_one_press_is_one_frame_on_the_window_and_in_a_compare()
    test_a_lap_pick_into_another_chapter_clears_the_step()
    test_main_seeks_nothing_during_play_after_a_drag()
    test_the_step_is_the_clips_own_frame_at_59_94()
