"""A recording with no picture says so for as long as it lasts, and frame-step says why it can't.

WHY. #941 made a chapter with no video track say why its pane is black: a status line ("<file>
has no video track, so … the map, charts and laps still work") and, on a MULTI-chapter recording,
the chip "chapter 2 of 2 · no video" for as long as the state lasts. A ONE-chapter recording has no
chapter chip, so measured on the real player (software decode, a one-chapter synthetic recording
with its video track removed) the status line went after six seconds and the black pane said
nothing more; and ⌥⇧→ / ⌥⇧← did nothing and said nothing — the pane has no frame rate to step by
(`PlayerPane.frame_period_s` is None: no video track, no rate), while ← / → still moved the
playhead.

What is pinned, on the real window (fake player, PACER_NO_MEDIA; the pane told what the real
player reports for such a file: `hasVideo()` False at its load):
  * the chip shows "no video" on a one-chapter recording while the state lasts, with the status
    line's sentence on its tooltip — still there once the timed status line is gone — and is
    hidden again once the picture is back; the sentence never says "this chapter" there;
  * the chip fits its room at 1440x900 and 1125x720;
  * a frame step there says "no frames to step: …" (the keys' road and ⌘K's both), and a frame
    step with a picture says nothing new.

Run: QT_QPA_PLATFORM=offscreen python tests/test_no_video_says_why.py
"""

import os
import sys
import tempfile

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ["PACER_NO_MEDIA"] = "1"
_REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, _REPO)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from _qtapp import themed_app  # noqa: E402
from _qtwait import pump_until, settle  # noqa: E402

_APP = themed_app()
_GEN: dict = {}


def _recording() -> str:
    """A one-chapter recording of the user's own (the demo's telemetry, under a GoPro name)."""
    if "path" not in _GEN:
        from studio.dev import make_demo
        _GEN["dir"] = tempfile.TemporaryDirectory(prefix="no_video_says_")
        _GEN["path"] = os.path.join(_GEN["dir"].name, "GX019008.MP4")
        make_demo.make(_GEN["path"], render=False)
    return _GEN["path"]


def _window():
    from studio.app import StudioWindow
    win = StudioWindow([])
    win.resize(1440, 900)
    win.show()
    done = {"v": False}
    win.loadFinished.connect(lambda: done.__setitem__("v", True))
    win._open_recordings([_recording()])
    pump_until(lambda: done["v"], 120, "the recording to load")
    settle(0.3)
    return win


def _loaded(win, has_video: bool) -> None:
    """What the real player reports when the chapter on screen has LOADED: `hasVideo()` its answer
    (`PlayerPane._on_has_video_changed` asks the player, never the signal's argument)."""
    pane = win.view.video.pane
    pane.player._has_video = has_video
    pane._sound_loaded = pane._current_chapter      # the genuine load of the chapter on screen
    pane.player.hasVideoChanged.emit(has_video)
    settle(0.05)


def _alt_shift_right(win) -> None:
    from PySide6.QtCore import Qt
    from PySide6.QtTest import QTest
    win.setFocus()
    QTest.keyClick(win, Qt.Key_Right, Qt.AltModifier | Qt.ShiftModifier)
    settle(0.05)


def test_a_one_chapter_recording_with_no_video_keeps_saying_so_and_frame_step_says_why():
    win = _window()
    try:
        chip, bar = win.view.chapter_label, win.statusBar()
        assert not win.view.video.is_multi
        assert not chip.isVisible(), "a one-chapter recording with a picture shows a chip"

        # A frame step WITH a picture: whatever it does, it does not claim there is none.
        bar.clearMessage()
        _alt_shift_right(win)
        assert "no frames" not in bar.currentMessage(), bar.currentMessage()

        _loaded(win, False)
        said = bar.currentMessage()
        assert said.startswith("GX019008.MP4 has no video track"), said
        assert "this chapter" not in said, f"a one-chapter recording called a chapter: {said!r}"
        assert chip.isVisible() and chip.text() == "no video", (chip.isVisible(), chip.text())
        assert chip.toolTip() == said, chip.toolTip()
        bar.clearMessage()                          # the timed line goes (6 s on the real one)...
        settle(0.05)
        assert chip.isVisible() and chip.text() == "no video", "the reason went with the line"

        # ...and frame-step says why it does nothing, on both its doors.
        before = win.view.video.pane.current_global_time()
        _alt_shift_right(win)
        assert bar.currentMessage() == f"no frames to step: {said}", bar.currentMessage()
        assert win.view.video.pane.current_global_time() == before
        bar.clearMessage()
        win.step_frame_back()                       # ⌘K's road
        assert bar.currentMessage() == f"no frames to step: {said}", bar.currentMessage()

        # The chip fits its room at both window sizes the layout is held to, in the usual layout
        # (Esc leaves the first open's debrief, which has the Coaching page full-window).
        from PySide6.QtCore import Qt
        from PySide6.QtTest import QTest
        win.setFocus()
        QTest.keyClick(win, Qt.Key_Escape)
        max_btn = win.view._video_max_btn
        for w, h in ((1440, 900), (1125, 720)):
            win.resize(w, h)
            settle(0.2)
            right = chip.mapTo(win, chip.rect().topRight()).x()
            assert chip.isVisible() and chip.width() >= chip.sizeHint().width(), (
                (w, h), chip.width(), chip.sizeHint().width())
            assert 0 < right < max_btn.mapTo(win, max_btn.rect().topLeft()).x(), ((w, h), right)
        win.resize(1440, 900)

        # The picture back: the chip goes, its sentence with it.
        _loaded(win, True)
        assert not chip.isVisible() and chip.toolTip() == "", (chip.isVisible(), chip.toolTip())
        bar.clearMessage()
        _alt_shift_right(win)
        assert "no frames" not in bar.currentMessage(), bar.currentMessage()
    finally:
        win.close()
        win.deleteLater()
        _APP.processEvents()
    print("ok one chapter, no video: the chip keeps saying so; frame-step says why")


def test_a_multi_chapter_recording_keeps_its_chapter_chip_and_adds_no_video_to_it():
    """The chip's MULTI-chapter half, which the one-chapter visibility rule must not touch: with
    pictures it names the chapter ("chapter 2 of 3") and stays shown; on a chapter with no picture
    it reads "chapter 2 of 3 · no video" as ONE chip; and it stays shown when the picture is back.
    Through `CentralView._update_chapter_label` and `_on_video_unopened` on a shell of their own
    (a review planted "always `setVisible(bool(said))`", which hid the chapter chip of every
    multi-chapter recording with a picture, and the one-chapter test above could not see it)."""
    from types import SimpleNamespace

    from PySide6.QtWidgets import QLabel

    from studio import chapters
    from studio.central_view import CentralView
    from studio.video_view import PRIMARY
    paths = [f"/r/GX0{i}9001.MP4" for i in (1, 2, 3)]
    at = {"i": 1}
    shell = SimpleNamespace(
        _unopened_said={}, chapter_label=QLabel(),
        statusNotice=SimpleNamespace(emit=lambda _t: None),
        statusRetracted=SimpleNamespace(emit=lambda _t: None),
        session=SimpleNamespace(chapters=SimpleNamespace(
            chapters=[SimpleNamespace(path=p) for p in paths]), skipped_chapters=[]),
        video=SimpleNamespace(current_chapter=lambda: at["i"], is_multi=True))
    shell._update_chapter_label = lambda i: CentralView._update_chapter_label(shell, i)
    chip = shell.chapter_label
    chip.setVisible(True)          # as CentralView builds it for a multi-chapter recording

    CentralView._update_chapter_label(shell, 1)       # chapter 2, with a picture
    assert not chip.isHidden() and chip.text() == "chapter 2 of 3", (chip.isHidden(), chip.text())
    assert chip.toolTip() == "", chip.toolTip()

    said = chapters.no_video_notice(paths, 1)         # chapter 2 has no video track
    CentralView._on_video_unopened(shell, PRIMARY, said)
    assert not chip.isHidden() and chip.text() == "chapter 2 of 3 · no video", (
        chip.isHidden(), chip.text())
    assert chip.toolTip() == said, chip.toolTip()

    CentralView._on_video_unopened(shell, PRIMARY, "")   # its picture is back
    at["i"] = 2
    CentralView._update_chapter_label(shell, 2)
    assert not chip.isHidden() and chip.text() == "chapter 3 of 3", (chip.isHidden(), chip.text())
    print("ok several chapters: the chapter chip stays, 'no video' joins it as one chip")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} NO-VIDEO TESTS PASSED")
