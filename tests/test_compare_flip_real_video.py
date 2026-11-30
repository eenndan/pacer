"""A compare's flip between side by side and stacked, under REAL decoders (cool/compare-flip-real-video).

WHY. v0.33.0 (#775) lays a compare's two videos side by side or stacked, whichever gives the bigger
picture, and flips on resize (`studio/compare_layout.py`, `VideoView._choose_orientation`). Every
check of the flip until then ran on the inert media stand-in (PACER_NO_MEDIA), which has no
picture, no decoder and no clock, and this app's crashes have clustered around compare and the
video surface's lifetime. A flip re-orients the splitter and moves the seam into or out of pane A's
cell while both QVideoWidgets keep decoding; what could go wrong is a pane left with no frame, a
decoder rebuilt by the move, or the pair falling out of step.

WHAT IS PINNED, on two real offscreen QMediaPlayers decoding the synthetic GoPro (the placeholder
picture, a flat 0x1d2330 that no decoder failure produces), the window resized across the flip:
  * PAUSED, 3 flips: after each, both panes' video sinks hold a valid, non-black frame of the
    footage's size, and each surface's fitted picture is the one `compare_layout.choose` predicted
    for that orientation (within 3 px: the odd pixel of a split).
  * PLAYING, 3 flips: after each, both panes present 10 new frames, no source is set again and no
    LoadingMedia is seen (the decoder is not rebuilt), and the two panes' offset (A's position
    minus B's, on the session clock) moves by at most `STEP_TOL_S`. Measured on the demo (960x540,
    29.97 fps, software decode): an un-flipped playing pair's offset spread over 3 s was 34 ms (one
    frame; positions are frame-quantized), and across six flips it moved 0, -33, 0, +33, 0, 0 ms.

WHAT IT CANNOT SEE. `QWidget.grab()` does not capture a QVideoWidget's surface (it is black whatever
plays: tests/test_player_seek_present.py), so the picture is read where it goes, the video sink, and
the surface's rectangle is read off the widget. A native drag of the window's edge cannot be driven
offscreen: the flip here is a programmatic resize, as on the stand-in.

Run: QT_QPA_PLATFORM=offscreen python tests/test_compare_flip_real_video.py
"""

from __future__ import annotations

import os
import sys
import tempfile
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.pop("PACER_NO_MEDIA", None)          # this test is about the real media player
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

import numpy as np  # noqa: E402
from PySide6.QtGui import QImage  # noqa: E402
from PySide6.QtWidgets import QApplication  # noqa: E402

_APP = QApplication.instance() or QApplication([])

from studio import compare_layout as CL  # noqa: E402
from studio import theme  # noqa: E402

SIDE_SZ, STACK_SZ = (1440, 900), (1100, 1300)
#: How far a flip may move the playing pair's offset: two frames at 29.97 fps (the measured move
#: was at most one frame, the quantum of the positions), with room for a loaded CI runner.
STEP_TOL_S = 0.07
#: The placeholder picture's mean luma is ~33; a cleared or black surface reads under this.
BLACK_LUMA = 10


def _pump_until(pred, timeout_s: float) -> bool:
    end = time.monotonic() + timeout_s
    while time.monotonic() < end:
        _APP.processEvents()
        if pred():
            return True
        time.sleep(0.005)
    return bool(pred())


def _settle_layout() -> None:
    """The deferred re-split a flip posts (`QTimer.singleShot(0, _resplit)`) and the re-layout."""
    for _ in range(5):
        _APP.processEvents()


def _luma(frame) -> float:
    g = frame.toImage().convertToFormat(QImage.Format_Grayscale8)
    h, w, bpl = g.height(), g.width(), g.bytesPerLine()
    return float(np.frombuffer(g.constBits(), np.uint8, count=h * bpl).reshape(h, bpl)[:, :w].mean())


class _Pane:
    """What one pane's player and sink do across the flips: frames presented, sources set, and the
    media statuses it passed through."""

    def __init__(self, pane):
        self.pane = pane
        self.frames = 0
        self.sources = 0
        self.status: list[str] = []
        pane._sink.videoFrameChanged.connect(self._on_frame)
        pane.player.sourceChanged.connect(self._on_source)
        pane.player.mediaStatusChanged.connect(lambda s: self.status.append(s.name))

    def _on_frame(self, frame):
        if frame.isValid():
            self.frames += 1

    def _on_source(self, *_a):
        self.sources += 1


def _check_pictures(vv, tag: str) -> None:
    o = vv.compare_orientation()
    stage = (vv._stage.width(), vv._stage.height())
    want = CL.choose(*stage, vv.video_aspect(0), vv.compare_chrome(), current=o,
                     aspect_b=vv.video_aspect(1)).picture
    for name, pane in (("A", vv.pane), ("B", vv.secondary)):
        sink = pane._sink
        frame = sink.videoFrame()
        size = sink.videoSize()
        assert frame.isValid() and size.width() > 0, f"{tag}: pane {name}'s sink holds no frame"
        luma = _luma(frame)
        assert luma > BLACK_LUMA, f"{tag}: pane {name}'s frame is black (mean luma {luma:.1f})"
        v = pane.video
        assert v.isVisible() and v.width() > 0 and v.height() > 0, (
            f"{tag}: pane {name}'s surface is hidden or empty ({v.width()}x{v.height()})")
        fit = CL.fit(v.width(), v.height(), size.width() / size.height())
        assert max(abs(fit[0] - want[0]), abs(fit[1] - want[1])) <= 3, (
            f"{tag}: pane {name}'s picture {fit} in a {v.width()}x{v.height()} surface, where "
            f"compare_layout predicted {want} for {o} in a {stage} stage")


def _offset(vv) -> float:
    """A's position minus B's on the session clock, the median of five reads (frame-quantized)."""
    reads = []
    for _ in range(5):
        _APP.processEvents()
        reads.append(vv.pane.current_global_time() - vv.secondary.current_global_time())
    return float(np.median(reads))


def test_the_flip_keeps_both_real_pictures_paused_and_playing():
    from studio import chapters
    from studio.central_view import CentralView
    from studio.dev import synth_gopro as sg
    from studio.session import Session

    theme.apply_theme(_APP)       # the stage's chrome, and so the flip's sizes, are the theme's
    tmp =tempfile.TemporaryDirectory(prefix="pacer-compare-flip-")
    rec = sg.generate(os.path.join(tmp.name, "rec"), laps=3, chapters=1, frames_per_payload=30)
    paths = chapters.discover_siblings(rec.paths[0])
    session = Session.load(paths)
    assert len(session.valid_lap_ids()) >= 2, session.valid_lap_ids()
    view = CentralView(session, paths, sidecar_path=None)
    view.resize(*SIDE_SZ)
    view.show()
    try:
        vv = view.video
        _pump_until(lambda: vv.pane._sink.videoFrame().isValid(), 10.0)
        vv.compare_btn.click()
        assert _pump_until(lambda: view.compare.active and vv.secondary is not None, 5.0)
        a, b = _Pane(vv.pane), _Pane(vv.secondary)
        assert _pump_until(lambda: all(p._sink.videoFrame().isValid()
                                       for p in (vv.pane, vv.secondary)), 10.0), (
            "the compare's panes never decoded a frame")
        _settle_layout()
        assert vv.compare_orientation() == CL.SIDE_BY_SIDE, vv.compare_orientation()
        _check_pictures(vv, "opened")
        flips = [(STACK_SZ, CL.STACKED), (SIDE_SZ, CL.SIDE_BY_SIDE), (STACK_SZ, CL.STACKED)]

        # ---- paused: every flip leaves both pictures on their sinks at the predicted size
        for k, (size, want) in enumerate(flips, 1):
            view.resize(*size)
            assert _pump_until(lambda w=want: vv.compare_orientation() == w, 3.0), (
                f"paused flip {k}: still {vv.compare_orientation()}, not {want}, at {size}")
            _settle_layout()
            _check_pictures(vv, f"paused flip {k} ({want})")

        # ---- playing: frames keep coming, no decoder rebuilt, the pair stays in step
        vv.play()
        assert _pump_until(lambda: vv.pane.is_playing() and vv.secondary.is_playing(), 5.0)
        n0 = (a.frames, b.frames)
        assert _pump_until(lambda: a.frames >= n0[0] + 10 and b.frames >= n0[1] + 10, 5.0), (
            "the pair does not play before any flip")
        sources0, loads0 = (a.sources, b.sources), (a.status.count("LoadingMedia"),
                                                    b.status.count("LoadingMedia"))
        moves = []
        # From stacked, where the paused flips left it.
        playing = [(SIDE_SZ, CL.SIDE_BY_SIDE), (STACK_SZ, CL.STACKED), (SIDE_SZ, CL.SIDE_BY_SIDE)]
        for k, (size, want) in enumerate(playing, 1):
            before = _offset(vv)
            n = (a.frames, b.frames)
            view.resize(*size)
            assert _pump_until(lambda w=want: vv.compare_orientation() == w, 3.0), (
                f"playing flip {k}: still {vv.compare_orientation()}, not {want}")
            assert _pump_until(lambda n=n: a.frames >= n[0] + 10 and b.frames >= n[1] + 10, 5.0), (
                f"playing flip {k} ({want}): playback stalled, frames A +{a.frames - n[0]} "
                f"B +{b.frames - n[1]}")
            _settle_layout()
            after = _offset(vv)
            moves.append(after - before)
            assert abs(after - before) <= STEP_TOL_S, (
                f"playing flip {k} ({want}): the pair's offset moved {1e3 * (after - before):+.0f} ms "
                f"({before:.3f} -> {after:.3f} s)")
            assert vv.pane.is_playing() and vv.secondary.is_playing(), f"flip {k} paused a pane"
            _check_pictures(vv, f"playing flip {k} ({want})")
        assert (a.sources, b.sources) == sources0, (
            f"a flip set a source again: {sources0} -> {(a.sources, b.sources)}")
        loads = (a.status.count("LoadingMedia"), b.status.count("LoadingMedia"))
        assert loads == loads0, f"a flip reloaded a decoder: LoadingMedia {loads0} -> {loads}"
        vv.pause()
        print("test_the_flip_keeps_both_real_pictures_paused_and_playing OK: 6 flips, offset moves "
              f"{[round(1e3 * m) for m in moves]} ms, frames A {a.frames} B {b.frames}")
    finally:
        vv.stop_all()
        view.close()
        view.deleteLater()
        _APP.processEvents()
        tmp.cleanup()


if __name__ == "__main__":
    test_the_flip_keeps_both_real_pictures_paused_and_playing()
    print("test_compare_flip_real_video: all OK")
