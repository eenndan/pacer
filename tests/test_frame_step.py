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
  * not while a text field has focus; a Tab-reached button keeps only Space / Return (#739), so
    the arrows still step from there;
  * ONE SEEK IN FLIGHT PER PANE, forced on a slow decoder (the pane's frame signal held back):
    ten held repeats or three taps over one seek send exactly one follow-up that carries them all,
    and ←/→ (1 s) takes the same gate;
  * a held key at the decoder's own pace moves one frame per press, with at most one seek
    outstanding;
  * the period is the clip's own: a 59.94 fps recording steps 1/59.94 s.

Run: QT_QPA_PLATFORM=offscreen python tests/test_frame_step.py
"""
from __future__ import annotations

import os
import statistics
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


def _frame_s(pane) -> float | None:
    """The media start time (s, chapter-local) of the frame pane's sink shows, or None."""
    frame = pane.video.videoSink().videoFrame()
    return frame.startTime() / 1e6 if frame.isValid() else None


def _index(pane) -> int:
    return round(_frame_s(pane) / pane.frame_period_s())


def _landed(*panes) -> bool:
    """Every pane's step seek has reached its sink (nothing in flight, nothing held behind it)."""
    return all(p is None or not p.seek_in_flight() for p in panes)


def _press(win, key, video, settle_s: float = 5.0):
    QTest.keyClick(win, key, ALT_SHIFT)
    assert _pump_until(lambda: _landed(video.pane, video.secondary), settle_s), "a step never landed"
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
        assert _pump_until(lambda: getattr(win, "view", None) is not None, 90), "no load"
        video, s = win.view.video, win.session
        assert _pump_until(lambda: _frame_s(video.pane) is not None, 15), "nothing on screen"
        _pump_until(lambda: False, 0.3)
        period = video.pane.frame_period_s()
        assert period is not None and abs(1 / period - 30000 / 1001) < 0.01, period

        # ---- one view: +1, +1, +1, -1 frames, read off the picture
        seen = []
        for key, want in ((Qt.Key_Right, 1), (Qt.Key_Right, 1), (Qt.Key_Right, 1),
                          (Qt.Key_Left, -1)):
            before = _index(video.pane)
            _press(win, key, video)
            seen.append(_index(video.pane) - before)
            assert seen[-1] == want, f"one press moved the picture {seen[-1]} frames ({seen})"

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
        assert _index(video.pane) == before and not video.pane.seek_in_flight(), "stepped in a field"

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
        assert _pump_until(lambda: video.secondary is not None
                           and _frame_s(video.secondary) is not None, 15), "pane B shows nothing"
        _pump_until(lambda: False, 0.5)
        a, b = cmp_.lap_a, cmp_.lap_b
        gaps = []
        for _ in range(3):
            before = _index(video.pane)
            _press(win, Qt.Key_Right, video)
            assert _index(video.pane) == before + 1, (before, _index(video.pane))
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
            pane.seek_dragged = (lambda t, _p=pane, _real=pane.seek_dragged:
                                 (sent.append((_p, t)), _real(t)))
        real_sink = video.pane._sink
        stale = real_sink.videoFrame()                  # mid-lap: the frame before the seek
        try:
            video._on_slider_moved(video.slider.maximum())
            end_ms = video.slider.maximum()
            assert _pump_until(lambda: abs(video.current_pane_time(0) * 1000 - end_ms) < 2, 5)
            video.pane._sink = _StaleSink(stale, real_sink)   # (a): that frame still shown
            assert not video.step_frame(1), (
                f"a step past lap A's end was sent, counted from the stale frame at "
                f"{stale.startTime() / 1e6:.3f} s")
            QTest.keyClick(win, Qt.Key_Right, ALT_SHIFT)
            assert sent == [], f"a step past lap A's end was sent: {sent}"
            video.pane._sink = real_sink
            m_end = float(s.media_clock.to_media(end_ms / 1000.0))
            period = video.pane.frame_period_s()
            assert _pump_until(lambda: _frame_s(video.pane) is not None and abs(
                video.pane._offset() + _frame_s(video.pane) - m_end) <= period + 1e-3, 10), (
                "lap A's end never reached the screen")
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
                del pane.seek_dragged
        assert _pump_until(lambda: _landed(video.pane, video.secondary), 5)
        win.toggle_compare()
        _pump_until(lambda: video.secondary is None, 5)
        print(f"test_one_press_is_one_frame_on_the_window_and_in_a_compare OK: steps {seen}, "
              f"compare gaps {[round(g, 3) for g in gaps]} m")

        # ---- a SLOW decoder, forced: the in-flight seek's frame is held back from the gate
        _one_seek_in_flight_whatever_the_decoder(win, video)
        # ---- a HELD key at the real decoder's own pace (measured, then pinned)
        _held_key(win, video)
    finally:
        win.close()
        win.deleteLater()
        _pump_until(lambda: False, 0.3)


def _over_one_slow_seek(win, video, key, mods, n: int, held: bool):
    """`n` presses of `key` while pane A's first seek has NOT landed: its sink's frame signal — the
    one thing the seek gate listens to — is blocked, so the first seek stays in flight however fast
    this machine decodes (CI's software decoder took long enough to stack a second one). Then the
    first seek lands (its frame signal, re-sent), and the follow-up goes. Returns the positions sent
    to the decoder while the first was in flight, all of them, and the starting index and time."""
    pane = video.pane
    sink = pane.video.videoSink()
    sent = []
    real = pane.player.setPosition
    pane.player.setPosition = lambda ms, _real=real: (sent.append(int(ms)), _real(ms))
    try:
        start, start_t = _index(pane), video.current_pane_time(0)
        sink.blockSignals(True)
        for i in range(n):
            QApplication.sendEvent(win, QKeyEvent(QEvent.KeyPress, key, mods, "", held and i > 0))
            _APP.processEvents()            # its position reports arrive; its frame does not
        during = list(sent)
        sink.blockSignals(False)
        sink.videoFrameChanged.emit(sink.videoFrame())     # the first seek lands
        assert _pump_until(lambda: _landed(pane), 5), "the follow-up seek never landed"
        _pump_until(lambda: False, 0.1)
    finally:
        sink.blockSignals(False)
        pane.player.setPosition = real
    return during, sent, start, start_t


def _one_seek_in_flight_whatever_the_decoder(win, video):
    """At most ONE seek in flight per pane, for every source of seeks, and no press lost: the
    presses made over a slow seek coalesce into one follow-up seek that carries them all."""
    for name, held, n in (("ten held repeats", True, 10), ("three taps", False, 3)):
        during, sent, start, _t = _over_one_slow_seek(win, video, Qt.Key_Right, ALT_SHIFT, n, held)
        assert len(during) == 1, f"{name}: {len(during)} seeks sent over one in flight: {during}"
        assert len(sent) == 2, f"{name}: not exactly one follow-up seek: {sent}"
        assert _index(video.pane) == start + n, (
            f"{name}: the picture moved {_index(video.pane) - start} frames for {n} presses")
    # ...and ←/→ (1 s) through the same gate. On main three quick presses over one slow seek sent
    # three seeks at once, and counted from the reported position landed one second, not three.
    during, sent, _start, start_t = _over_one_slow_seek(win, video, Qt.Key_Right, Qt.NoModifier,
                                                        3, False)
    assert len(during) == 1 and len(sent) == 2, (during, sent)
    moved = video.current_pane_time(0) - start_t
    assert abs(moved - 3.0) < 0.05, f"three 1 s presses over a slow seek moved {moved:.3f} s"
    print("  forced slow decoder: 10 held repeats -> 1 seek + 1 follow-up, +10 frames; 3 taps -> "
          "+3 frames; 3 x 1 s -> +3 s; never 2 in flight")


def _held_key(win, video):
    """30 key events 66 ms apart (2 s, a fast macOS key repeat), the first a press and the rest
    auto-repeats, as a held key arrives. Counts the steps the picture shows, the most seeks one
    pane had outstanding at once, and the time from a key to the next new frame."""
    pane = video.pane
    outstanding = {"now": 0, "max": 0}
    real_set = pane.player.setPosition
    frames, keys = [], []

    def counted(ms, _real=real_set):
        outstanding["now"] += 1
        outstanding["max"] = max(outstanding["max"], outstanding["now"])
        _real(ms)

    def on_frame(frame):
        if frame.isValid():
            outstanding["now"] = 0
            frames.append((time.monotonic(), frame.startTime() / 1e6))

    pane.player.setPosition = counted
    sink = pane.video.videoSink()
    sink.videoFrameChanged.connect(on_frame)
    try:
        start = _index(pane)
        for i in range(30):
            keys.append(time.monotonic())
            ev = QKeyEvent(QEvent.KeyPress, Qt.Key_Right, ALT_SHIFT, "", i > 0)
            QApplication.sendEvent(win, ev)
            _pump_until(lambda: False, 0.066)
        _pump_until(lambda: _landed(pane), 5)
        _pump_until(lambda: False, 0.1)
    finally:
        sink.videoFrameChanged.disconnect(on_frame)
        pane.player.setPosition = real_set
    period = pane.frame_period_s()
    shown = [round(f / period) for _t, f in frames]
    steps = [b - a for a, b in zip(shown, shown[1:], strict=False) if b != a]
    lat = []
    for k in keys:
        nxt = [t for t, _f in frames if t > k]
        if nxt:
            lat.append(1000 * (nxt[0] - k))
    advanced = _index(pane) - start
    print(f"  held key, 30 events over 2 s: {advanced} frames advanced, max outstanding seeks "
          f"{outstanding['max']}, key->new frame median {statistics.median(lat):.0f} ms, "
          f"max {max(lat):.0f} ms")
    assert outstanding["max"] <= 1, f"{outstanding['max']} seeks outstanding at once"
    assert advanced == 30, f"a held key's 30 presses moved {advanced} frames ({steps})"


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
        assert _pump_until(lambda: _frame_s(pane) is not None and pane.frame_period_s(), 15)
        _pump_until(lambda: False, 0.3)
        period = pane.frame_period_s()
        assert abs(1 / period - 60000 / 1001) < 0.01, 1 / period
        before = _frame_s(pane)
        assert view.step_frame(1)
        assert _pump_until(lambda: _landed(pane) and _frame_s(pane) != before, 5)
        moved = _frame_s(pane) - before
        assert abs(moved - period) < 0.002, f"one step moved {moved * 1000:.1f} ms of picture"
    finally:
        view.stop_all()
        view.deleteLater()
        _pump_until(lambda: False, 0.2)
    print(f"test_the_step_is_the_clips_own_frame_at_59_94 OK: {moved * 1000:.1f} ms per step")


if __name__ == "__main__":
    test_one_press_is_one_frame_on_the_window_and_in_a_compare()
    test_the_step_is_the_clips_own_frame_at_59_94()
