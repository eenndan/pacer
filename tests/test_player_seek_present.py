"""Every seek the player takes must land AND put its frame on screen — at open, in compare, across a
chapter, and while dragging (QA 2026-09-25, VIEW-1..4).

WHAT THE OWNER SAW (v0.4.1, his four recordings): the video was black on every open, and the first ▶
played from 0:00 of chapter 1 — the paddock — while the table, map and charts showed the ★ best lap;
the UI then fell to "no lap". Compare's pane "LAP B" played the start of the recording. A paused jump
across a chapter left the picture black until ▶, and on the two recordings whose best lap is in
chapter 2 the chip read "loading next chapter…" for 7.5 s after a 0.2 s load. A 1 s scrub drag showed
ONE frame.

WHY — measured on Qt 6.11's FFmpeg backend with a bare QMediaPlayer (the rules `_FFmpegLikePlayer`
below copies, each one observed, not assumed):
  * `setPosition` while the source is LoadingMedia is DROPPED. The open's poster seek and pane B's
    lap-start seek are both issued into a source that has not loaded, so both players sat at 0.
  * a seek in StoppedState moves the position but presents NO frame; `pause()` presents it. Every
    fresh source is StoppedState, so a seek that lands after a load shows nothing until ▶.
  * `setSource` re-emits the OLD source's LoadedMedia from inside the call, source() still naming the
    old file; a switch made while the previous source is itself still loading emits no LoadingMedia
    at all (the backend de-duplicates it) — so a seam gate waiting for LoadingMedia waits for the
    8 s watchdog.
  * the historical premise "pause() on a never-played pane makes the next play() restart from 0" is
    false here: pause-then-seek-then-play started at the seek (`CompareController._reset_pair_to_start`).
  * a file that will not open — missing, zero bytes, cut short before its index — loads to NOTHING:
    LoadingMedia inside setSource, then, after it returns, errorOccurred (ResourceError for the
    missing file, FormatError for the others, "Could not open file" for all) and InvalidMedia. Never
    a LoadedMedia, so a seam waiting for one waited for the 8 s watchdog; play() and setPosition()
    then do nothing, and setSource with the same URL again is a no-op (an empty source first
    reloads it). From InvalidMedia, setSource re-emits no old status. The fake: `fail_load`.
  * a paused seek takes 136-410 ms to present on his 4K HEVC (VIEW p9), so a drag that re-seeks every
    ~33 ms tick supersedes each seek before its frame exists.
  * presenting paused builds the FFmpeg engine at LOAD, audio-renderer thread included when an audio
    output is attached, so a muted pane attaches none (_AUDIO_ATTACH below). That thread's
    asynchronous teardown, and why it is safe, is tests/test_player_audio.py's.

TWO HALVES. The fake-player tests pin the state machine exactly, fast, and fail on the unfixed pane
with the defect named. The real-player tests drive the production widgets over a REAL offscreen
QMediaPlayer on the synthetic GoPro (`studio/dev/synth_gopro.py`: 2 chapters, 59.94 fps, a GoPro
`tmcd` track, the owner's MK timecode) and read the picture where it really goes: the QVideoWidget's
video sink (`videoSink().videoFrameChanged`, each frame's `startTime`). `QWidget.grab()` cannot see a
QVideoWidget's native surface — it shows black whatever is playing — so it would pass or fail blind.
"""

from __future__ import annotations

import contextlib
import os
import re
import sys
import tempfile
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.pop("PACER_NO_MEDIA", None)          # these tests are about the media player
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from PySide6.QtCore import QObject, QPoint, QSize, Qt, QUrl, Signal  # noqa: E402
from PySide6.QtMultimedia import (  # noqa: E402
    QMediaPlayer,
    QVideoFrame,
    QVideoFrameFormat,
)
from PySide6.QtTest import QTest  # noqa: E402
from PySide6.QtWidgets import (  # noqa: E402
    QApplication,
    QProxyStyle,
    QSlider,
    QStyle,
    QStyleFactory,
)

_APP = QApplication.instance() or QApplication([])

from studio import chapters, player_pane, theme  # noqa: E402
from studio.player_pane import PlayerPane  # noqa: E402

_S = QMediaPlayer.MediaStatus
_P = QMediaPlayer.PlaybackState


# ================================================================== the fake: Qt 6.11 FFmpeg, as measured
class _FFmpegLikePlayer(QObject):
    """A QMediaPlayer double with the FFmpeg backend's MEASURED behaviour (see the module docstring).
    Asynchrony is explicit: `finish_load()` is the backend's async load landing, `present()` the
    decoder finishing a frame, which it pushes into the pane's REAL QVideoSink — so the pane observes
    presentation exactly as it does in production."""

    positionChanged = Signal("qlonglong")
    playbackStateChanged = Signal(object)
    mediaStatusChanged = Signal(object)
    durationChanged = Signal("qlonglong")
    errorOccurred = Signal(object, str)
    hasAudioChanged = Signal(bool)                  # never fires: these files have no sound track
    hasVideoChanged = Signal(bool)
    PlaybackState = QMediaPlayer.PlaybackState      # player_pane names its enums through the class
    MediaStatus = QMediaPlayer.MediaStatus
    # The real player reports position 0 from INSIDE setSource (wave 44, logged call order). Off by
    # default so every test written before it keeps its double; `_ffmpeg_like_backend(echo=True)`.
    ECHO_ZERO_IN_SET_SOURCE = False
    # File names whose video track is missing (telemetry only). Measured on the real player,
    # software decode: through a switch's LoadingMedia `hasVideo()` still answers for the OLD file;
    # hasVideoChanged(new answer) fires while still loading, then LoadedMedia — and the leftover
    # LoadedMedia re-emitted inside setSource names the old file with the old answer.
    NO_VIDEO: frozenset = frozenset()
    # File names WITH a sound track (`hasAudio()` once loaded); none by default.
    SOUND: frozenset = frozenset()
    # What `duration()` reports once a file has loaded (ms): every chapter of `_pane` is 100 s.
    DURATION_MS = 100_000

    def __init__(self):
        super().__init__()
        self._source = QUrl()
        self._status = _S.NoMedia
        self._state = _P.StoppedState
        self._pos = 0
        self._requested = None       # play/pause asked for while loading: applied after the load
        self._decoding = None        # the position of a frame on its way to the screen
        self._sink = None
        self._has_video = False
        self._audio_out = False      # an audio output attached (the pane's first un-mute)
        self.landed = []             # every setPosition that LANDED (a dropped one is not here)

    # ---- wiring the pane does
    def setVideoOutput(self, out):
        self._sink = out.videoSink() if out is not None and hasattr(out, "videoSink") else None

    def setAudioOutput(self, out):
        self._audio_out = out is not None

    def setPlaybackRate(self, rate):
        self._rate = rate

    def playbackRate(self):
        return getattr(self, "_rate", 1.0)

    def hasAudio(self):
        # Read by the pane at every genuine load (`PlayerPane.has_sound`): no sound track unless
        # the test names the file in SOUND.
        return self._source.fileName() in self.SOUND and self._status not in (
            _S.NoMedia, _S.LoadingMedia, _S.InvalidMedia)

    def duration(self):
        return 0 if self._status in (_S.NoMedia, _S.LoadingMedia, _S.InvalidMedia) else self.DURATION_MS

    def hasVideo(self):
        return self._has_video

    def _set_has_video(self, has: bool):
        if has != self._has_video:
            self._has_video = has
            self.hasVideoChanged.emit(has)

    def source(self):
        return self._source

    def mediaStatus(self):
        return self._status

    def playbackState(self):
        return self._state

    def position(self):
        return self._pos

    # ---- status/state changes are de-duplicated, as QPlatformMediaPlayer does
    def _set_status(self, status):
        if status != self._status:
            self._status = status
            self.mediaStatusChanged.emit(status)

    def _set_state(self, state):
        if state != self._state:
            self._state = state
            self.playbackStateChanged.emit(state)

    # ---- transport
    def setSource(self, url):
        if url == self._source:
            return                                   # the URL it already holds: a no-op (measured)
        if not url.isValid():                        # emptied: NoMedia, nothing loads
            self._source, self._pos, self._decoding, self._requested = url, 0, None, None
            self._set_state(_P.StoppedState)
            self._set_status(_S.NoMedia)
            return
        if self._status not in (_S.NoMedia, _S.LoadingMedia, _S.InvalidMedia):
            # stop() first: StoppedState + a LoadedMedia while source() still names the OLD file
            self._set_state(_P.StoppedState)
            self._set_status(_S.LoadedMedia)
        self._source = url
        self._pos, self._decoding, self._requested = 0, None, None
        if self._sink is not None:
            self._sink.setVideoFrame(QVideoFrame())  # the old picture goes: the black VIEW saw
        self._set_status(_S.LoadingMedia)            # none at all if the old source was loading
        if self.ECHO_ZERO_IN_SET_SOURCE:
            self.positionChanged.emit(0)             # still inside setSource, as the real one

    def finish_load(self):
        assert self._status == _S.LoadingMedia, "nothing is loading"
        self._set_has_video(self._source.fileName() not in self.NO_VIDEO)   # still LoadingMedia
        self._set_status(_S.LoadedMedia)
        requested, self._requested = self._requested, None
        if requested is not None:
            requested()

    def fail_load(self, error=QMediaPlayer.Error.ResourceError):
        """The load ending in a file that would not open, as the real player reports a missing
        (ResourceError), empty or truncated (FormatError) file: errorOccurred, then InvalidMedia,
        both after setSource returned, with nothing presented and no position (measured)."""
        assert self._status == _S.LoadingMedia, "nothing is loading"
        self._requested = None
        self.errorOccurred.emit(error, "Could not open file")
        self._set_status(_S.InvalidMedia)

    def setPosition(self, ms):
        if self._status in (_S.LoadingMedia, _S.InvalidMedia):
            return                                   # dropped (InvalidMedia: no media to seek)
        self._pos = int(ms)
        self.landed.append(self._pos)
        self.positionChanged.emit(self._pos)
        self._set_status(_S.LoadedMedia)
        if self._state != _P.StoppedState:
            self._decoding = self._pos               # a Stopped seek decodes and presents nothing

    def pause(self):
        if self._status == _S.LoadingMedia:
            self._requested = self.pause
            return
        if self._status == _S.InvalidMedia:
            return                                   # nothing to pause: stays Stopped, as play()
        self._set_state(_P.PausedState)
        self._decoding = self._pos                   # pause() presents the frame at the position

    def play(self):
        if self._status == _S.LoadingMedia:
            self._requested = self.play
            return
        if self._status == _S.InvalidMedia:
            return                                   # nothing to play: stays Stopped (measured)
        if self._status == _S.EndOfMedia:
            # play() on an ended source replays THAT file from its own 0 (measured, wave 56)
            self._pos = 0
            self.positionChanged.emit(0)
            self._set_status(_S.LoadedMedia)
        self._set_state(_P.PlayingState)
        self._decoding = self._pos

    def stop(self):
        self._set_state(_P.StoppedState)

    def run_to_end(self, duration_ms: int):
        """Playback reaching the end of the loaded file: its last position, then StoppedState at
        EndOfMedia, where the real player sits after a recording plays out (wave 56) — emitted
        AFTER that position, so they land on whatever the pane did with it (a late EndOfMedia of
        the old file, when the pane has switched on that report already).

        Unless NOTHING renders the file: no video track, and no sound track reaching an attached
        audio output. Then (measured, software decode) the status is BufferingMedia, the position
        reaches the duration, and that is all: no StoppedState, no EndOfMedia, ever."""
        renders = self._has_video or (self._audio_out and self.hasAudio())
        if not renders:
            self._set_status(_S.BufferingMedia)
        source = self._source
        # The real player reports about every 50 ms (measured 42-65 ms apart), with the event loop
        # turning between two reports, so the last reports before the end arrive inside any reach
        # of it a pane might use, and anything the pane queued runs before the next one. Playing
        # on only while the pane leaves it playing, unmoved, in the same file.
        playing, last = self._state == _P.PlayingState, self._pos
        for ms in range(max(self._pos + 1, int(duration_ms) - 200), int(duration_ms), 50):
            if self._source != source or self._state != _P.PlayingState or self._pos != last:
                break
            self._pos = last = ms
            self.positionChanged.emit(ms)
            _APP.processEvents()
        if self._source == source and (self._pos != last or (
                playing and self._state != _P.PlayingState)):
            return              # the pane seeked or paused before the end
        if self._source == source:
            self._pos = int(duration_ms)
            self.positionChanged.emit(self._pos)
        if not renders:
            return
        if self._source != source:
            self.mediaStatusChanged.emit(_S.EndOfMedia)   # the old file's, late: the new one loads on
            return
        self._set_state(_P.StoppedState)
        self._set_status(_S.EndOfMedia)

    # ---- what reaches the screen
    def present(self) -> bool:
        if self._decoding is None or self._sink is None:
            return False
        frame = QVideoFrame(QVideoFrameFormat(QSize(4, 4), QVideoFrameFormat.PixelFormat.Format_BGRA8888))
        frame.setStartTime(self._decoding * 1000)    # µs, local to the source, as the backend's
        self._decoding = None
        self._sink.setVideoFrame(frame)
        return True

    def shown_ms(self):
        frame = self._sink.videoFrame()
        return frame.startTime() // 1000 if frame.isValid() else None


class _EchoingPlayer(_FFmpegLikePlayer):
    ECHO_ZERO_IN_SET_SOURCE = True


@contextlib.contextmanager
def _ffmpeg_like_backend(echo: bool = False):
    real = player_pane.QMediaPlayer, player_pane.QAudioOutput
    player_pane.QMediaPlayer = _EchoingPlayer if echo else _FFmpegLikePlayer
    player_pane.QAudioOutput = player_pane._NullAudioOutput
    try:
        yield
    finally:
        player_pane.QMediaPlayer, player_pane.QAudioOutput = real


def _pane():
    """A freshly-built pane over a two-chapter recording (100 s each, no fitted clock, so global ==
    media) — its first chapter still LOADING, as it is when CentralView posters it."""
    cmap = chapters.ChapterMap(["/nonexistent/GX010000.MP4", "/nonexistent/GX020000.MP4"], [100.0, 100.0])
    with _ffmpeg_like_backend():
        pane = PlayerPane(cmap)
    return pane, pane.player


# ================================================================== the fake-player tests
def test_a_seek_made_while_the_source_loads_lands_on_the_load_and_is_shown():
    """VIEW-1 (MK, SD30): the open's poster seek is issued into a source that is still loading."""
    pane, fake = _pane()
    assert fake.mediaStatus() == _S.LoadingMedia
    pane.seek(30.0)
    fake.finish_load()
    fake.present()
    assert fake.position() == 30_000, (
        f"the seek made while the source loaded was dropped: the player sits at {fake.position()} ms, "
        "so the first ▶ plays from 0:00 (VIEW-1)")
    assert fake.shown_ms() == 30_000, (
        f"the player is at the target but shows {fake.shown_ms()}: a seek in StoppedState presents "
        "nothing — the black video at open (VIEW-1)")
    assert fake.playbackState() == _P.PausedState
    print("test_a_seek_made_while_the_source_loads_lands_on_the_load_and_is_shown OK")


def test_play_after_the_open_starts_at_the_poster_not_at_zero():
    """VIEW-1: the first ▶ after the open plays the best lap the UI is showing."""
    pane, fake = _pane()
    pane.seek(30.0)
    fake.finish_load()
    fake.present()
    pane.play()
    fake.present()
    assert fake.playbackState() == _P.PlayingState
    assert fake.shown_ms() == 30_000, f"▶ started at {fake.shown_ms()} ms, not at the poster (30 000)"
    print("test_play_after_the_open_starts_at_the_poster_not_at_zero OK")


def test_play_pressed_before_the_load_plays_from_the_queued_target():
    """An impatient ▶ during the open's load: it must play from the poster, once the media exists."""
    pane, fake = _pane()
    pane.seek(30.0)
    pane.play()
    fake.finish_load()
    fake.present()
    assert fake.playbackState() == _P.PlayingState, "the ▶ pressed during the load was lost"
    assert fake.shown_ms() == 30_000, f"playing from {fake.shown_ms()} ms, not the poster (30 000)"
    print("test_play_pressed_before_the_load_plays_from_the_queued_target OK")


def test_an_open_seek_into_chapter_two_lands_on_the_load_not_the_watchdog():
    """VIEW-3 (SD19, Sandown 3h): the best lap is in chapter 2, so the open's poster seek switches the
    source while chapter 1 is still loading — and the backend emits no LoadingMedia for that switch."""
    pane, fake = _pane()
    chip = []
    pane.seamLoading.connect(chip.append)
    pane.seek(150.0)                     # chapter 2, 50 s in
    assert chip == [True]
    fake.finish_load()                   # chapter 2's genuine load, with no LoadingMedia before it
    fake.present()
    assert pane._pending is None, (
        "the seam gate ignored chapter 2's genuine LoadedMedia (it waits for a LoadingMedia that never "
        "comes), so only the 8 s watchdog would apply the seek — 7.5 s of 'loading next chapter…' (VIEW-3)")
    assert chip == [True, False], f"the chip must clear on the load, got {chip}"
    assert not pane._seam_watchdog.isActive()
    assert (fake.position(), fake.shown_ms()) == (50_000, 50_000), (fake.position(), fake.shown_ms())
    print("test_an_open_seek_into_chapter_two_lands_on_the_load_not_the_watchdog OK")


def test_a_paused_jump_across_a_chapter_shows_its_frame():
    """VIEW-3: paused in chapter 1, a lap click / scrub lands in chapter 2 — the old source's leftover
    LoadedMedia must not apply it, and the frame must be shown once the new source loads."""
    pane, fake = _pane()
    fake.finish_load()
    fake.pause()                         # he has played and paused once: a Paused, loaded chapter 1
    pane.seek(10.0)
    fake.present()
    assert fake.shown_ms() == 10_000
    pane.seek(150.0)                     # into chapter 2, paused
    assert pane._pending == (1, 50.0, False), (
        f"the OLD source's LoadedMedia (re-emitted inside setSource) consumed the seek: {pane._pending}")
    fake.finish_load()
    fake.present()
    assert fake.position() == 50_000
    assert fake.shown_ms() == 50_000, (
        f"chapter 2 loaded at the target but shows {fake.shown_ms()}: the switch left the player in "
        "StoppedState and nothing paused it (VIEW-3)")
    assert fake.playbackState() == _P.PausedState, "a paused jump must stay paused"
    print("test_a_paused_jump_across_a_chapter_shows_its_frame OK")


def test_a_seek_on_a_loaded_never_played_pane_shows_its_frame():
    """VIEW-1/3: a lap click before the first ▶ — the loaded source is still StoppedState."""
    pane, fake = _pane()
    fake.finish_load()
    pane.seek(20.0)
    fake.present()
    assert fake.shown_ms() == 20_000, (
        f"shows {fake.shown_ms()} after a seek on a never-played pane: StoppedState presents nothing")
    print("test_a_seek_on_a_loaded_never_played_pane_shows_its_frame OK")


def test_a_drag_keeps_one_seek_in_flight_and_the_latest_target_wins():
    """VIEW-4: while a drag's seek decodes, newer targets wait; the newest goes when its frame is
    shown — or when the release timer fires, so a seek that never presents cannot freeze the drag.
    A deliberate seek (the scrub's release, a lap click) drops a target still waiting."""
    pane, fake = _pane()
    fake.finish_load()
    fake.pause()
    fake.present()
    fake.landed.clear()
    pane.seek_dragged(10.0)
    pane.seek_dragged(11.0)
    pane.seek_dragged(12.0)
    assert fake.landed == [10_000], f"a drag seek superseded the one still decoding: {fake.landed}"
    fake.present()                       # 10 s is on screen: the NEWEST held target goes, 11 s never
    assert fake.landed == [10_000, 12_000], fake.landed
    fake.present()
    assert fake.landed == [10_000, 12_000], "nothing was held, so nothing more may be issued"
    assert not pane._frames_watched, (
        "the drag is over, but the pane still takes every presented frame into Python on the GUI "
        "thread — playback's present path (studio/README.md, perf invariant 4)")

    pane.seek_dragged(13.0)              # a seek that presents nothing...
    pane.seek_dragged(14.0)
    deadline = time.monotonic() + 3 * player_pane._DRAG_SEEK_RELEASE_MS / 1000
    while fake.landed[-1] != 14_000 and time.monotonic() < deadline:
        _APP.processEvents()
        time.sleep(0.005)
    assert fake.landed[-2:] == [13_000, 14_000], f"...must not hold the drag forever: {fake.landed}"

    pane.seek_dragged(15.0)              # held behind 14 s
    pane.seek(20.0)                      # the release's final, deliberate seek
    fake.present()
    assert fake.landed[-1] == 20_000 and 15_000 not in fake.landed, (
        f"a stale drag target landed after the deliberate seek: {fake.landed}")
    print("test_a_drag_keeps_one_seek_in_flight_and_the_latest_target_wins OK")


def _compare_view():
    """A real VideoView in compare over the fake backend, both panes' first chapters loaded, paused
    and shown. Pane B gets the fan-out the app wires, CompareController.fanout_seek_b's routing
    without its distance mapping: B's target is A's + 30 s, so the two panes' seeks tell apart."""
    from studio.video_view import PaneSpec, VideoView
    cmap = chapters.ChapterMap(["/nonexistent/GX010000.MP4", "/nonexistent/GX020000.MP4"], [100.0, 100.0])
    with _ffmpeg_like_backend():
        view = VideoView(cmap)
        view.set_compare(PaneSpec(0, (5.0, 60.0), "A", choices=[0, 1]),
                         PaneSpec(1, (5.0, 60.0), "B", choices=[0, 1]))
    view.set_compare_seek_fanout(
        lambda t, dragged=False: (view.seek_pane_dragged if dragged else view.seek_pane)(1, t + 30.0))
    fakes = view.pane.player, view.secondary.player
    for fake in fakes:
        fake.finish_load()
        fake.pause()
        fake.present()
        fake.landed.clear()
    return view, *fakes


def test_a_slider_handle_drag_keeps_one_seek_in_flight_per_pane_and_its_release_lands_the_last():
    """LIFE-2 (QA 2026-09-26): dragging the transport slider's HANDLE showed no picture until the
    release — 0 frames in a 2.6 s, 120-move drag on MK's 4K footage, both panes in compare. Every
    move seeked each pane directly, and twice (sliderMoved AND triggerAction(SliderMove)), each seek
    superseded before its frame existed. The handle drag now takes seek_dragged on both panes, one
    call per move; the release lands a held target at once; clicks and wheel steps stay exact."""
    view, fa, fb = _compare_view()
    calls = []
    real_dragged = view.pane.seek_dragged
    view.pane.seek_dragged = lambda t: (calls.append(t), real_dragged(t))
    sl = view.slider
    sl.setSliderDown(True)                     # what QSlider's mouse press on the handle does...
    for s in (10, 11, 12, 13):
        sl.setSliderPosition(s * 1000)         # ...and each mouse move
    assert fa.landed == [10_000], (
        f"a handle drag sent pane A {fa.landed}: each move superseded the seek still decoding, so the "
        "picture sat still for the whole drag (LIFE-2)")
    assert fb.landed == [40_000], f"...and pane B, through the compare fan-out, {fb.landed} (LIFE-2)"
    assert calls == [10.0, 11.0, 12.0, 13.0], f"one drag seek per move, not two: {calls} (LIFE-5)"
    fa.present()
    fb.present()                               # the in-flight frames reach the screen...
    assert (fa.landed, fb.landed) == ([10_000, 13_000], [40_000, 43_000]), (fa.landed, fb.landed)
    sl.setSliderPosition(14_000)               # ...14 s is held behind 13 s...
    sl.setSliderDown(False)                    # ...and the release sends it now
    assert (fa.landed[-1], fb.landed[-1]) == (14_000, 44_000), (
        f"the release left the last target waiting for a frame it only replaces: {fa.landed}, "
        f"{fb.landed}")
    fa.present()
    fb.present()
    assert (fa.shown_ms(), fb.shown_ms()) == (14_000, 44_000), (fa.shown_ms(), fb.shown_ms())

    fa.landed.clear()
    fb.landed.clear()
    sl.setSliderDown(True)                     # a drag whose last target is the one in flight:
    sl.setSliderPosition(30_000)
    sl.setSliderDown(False)                    # the release adds nothing
    assert (fa.landed, fb.landed) == ([30_000], [60_000]), (fa.landed, fb.landed)
    fa.present()
    fb.present()

    fa.landed.clear()
    fb.landed.clear()
    sl.triggerAction(QSlider.SliderAction.SliderPageStepAdd)   # a groove click: +5 s, exact
    sl.triggerAction(QSlider.SliderAction.SliderSingleStepSub)  # a step: -1 s, exact
    sl.setSliderPosition(20_000)               # a wheel step: SliderMove with the handle UP, exact
    assert (fa.landed, fb.landed) == ([35_000, 34_000, 20_000], [65_000, 64_000, 50_000]), (
        fa.landed, fb.landed)
    view.stop_all()
    print("test_a_slider_handle_drag_keeps_one_seek_in_flight_per_pane_and_its_release_lands_the_last OK")


# ================================================================== a groove click across a chapter seam
# WAVE 44 (A1), measured with a real software-decode player on a 2-chapter recording: a click on the
# slider's groove at a point in the OTHER chapter lost its target, 5 of 5, both directions, paused
# and playing — back across the seam it landed at chapter 1's start (0.399 s, the out-lap: hero "no
# lap"), forward on the seam, 30-70 s short. QSlider's click branch sends TWO move actions in one
# press. The first seek switched the source, the player reported position 0 from inside setSource,
# the pane turned that into 0.399 s and the view wrote it into the slider (the handle is not down
# yet); the second action read 0.399 s back from the slider and the pane folded it into the pending
# seek, replacing the click's target. The same echo flashed "no lap" on the readouts for 29 ms after
# a cross-chapter Marks-row jump. A position reported while a chapter switch is in flight now
# reaches nothing (`PlayerPane._reopening`).
_ONE_FRAME_S = 1 / 59.94 + 1e-3     # the synthetic GoPro's frame, and a millisecond of truncation


class _MacSliderClicks(QProxyStyle):
    """The macOS style's slider hint on the offscreen Fusion style: a LEFT click on the groove jumps
    the handle to the click (SH_Slider_AbsoluteSetButtons = Left|Middle, as QStyleFactory's "macOS"
    reports; Fusion sets it for the middle button only). The macOS style cannot draw offscreen."""

    def styleHint(self, hint, opt=None, widget=None, ret=None):  # noqa: N802 (Qt override)
        if hint == QStyle.StyleHint.SH_Slider_AbsoluteSetButtons:
            return int(Qt.MouseButton.LeftButton.value | Qt.MouseButton.MiddleButton.value)
        if hint == QStyle.StyleHint.SH_Slider_PageSetButtons:
            return 0
        return super().styleHint(hint, opt, widget, ret)


def _mac_clicks(view) -> None:
    style = _MacSliderClicks(QStyleFactory.create("Fusion"))
    view._test_slider_style = style          # Python owns the proxy: keep it alive with the view
    view.video.slider.setStyle(style)
    hint = view.video.slider.style().styleHint(QStyle.StyleHint.SH_Slider_AbsoluteSetButtons)
    assert hint & Qt.MouseButton.LeftButton.value, f"the slider's click hint is {hint}, not macOS's"


def _groove_click(slider, ms: float) -> None:
    """A LEFT click on the groove at `ms` (press and release, as a hand makes it)."""
    pos = QPoint(slider._x_for(int(ms)), slider._groove_rect().center().y())
    QTest.mousePress(slider, Qt.MouseButton.LeftButton, Qt.KeyboardModifier.NoModifier, pos)
    QTest.mouseRelease(slider, Qt.MouseButton.LeftButton, Qt.KeyboardModifier.NoModifier, pos)


def _sent(pane) -> list[float]:
    """Every seek the pane is asked for from now on (its own `seek`, logged; `del pane.seek` ends it)."""
    log: list[float] = []
    real = pane.seek
    pane.seek = lambda t: (log.append(float(t)), real(t))[1]
    return log


def _lap_inside_chapter(s, index: int) -> int:
    ch = s.chapters.chapters[index]
    lo = float(s.media_clock.to_telemetry(ch.offset))
    hi = float(s.media_clock.to_telemetry(ch.offset + ch.duration))
    laps = [i for i in s.valid_lap_ids() if lo < s.lap_window(i)[0] and s.lap_window(i)[1] < hi]
    assert laps, f"the synthetic recording has no lap wholly inside chapter {index + 1}"
    return laps[0]


def _mid(s, lap_id: int, frac: float = 0.5) -> float:
    w = s.lap_window(lap_id)
    return w[0] + frac * (w[1] - w[0])


def _laps_named(view) -> dict:
    """The lap each surface names (1-based; None for none): the hero, the Laps table's ▶ row and
    the map's current-lap highlight."""
    from studio.lap_table import CURRENT_PREFIX
    m = re.match(r"lap (\d+)", view.diff_box.lap_prefix())
    tv = view.table.table
    rows = [tv.item(r, 0).text() for r in range(tv.rowCount()) if tv.item(r, 0) is not None]
    marked = [t for t in rows if t.startswith(CURRENT_PREFIX)]
    items = view.map._current_overlay._items
    on_map = None
    if items:
        xs, ys = items[0].getData()
        for lap_id in view.session.valid_lap_ids():
            segs = list(view.session.lap_trace_segments(lap_id))
            if segs and abs(xs[0] - segs[0].xs[0]) < 1e-6 and abs(ys[0] - segs[0].ys[0]) < 1e-6:
                on_map = lap_id + 1
    return {"hero": int(m.group(1)) if m else None,
            "table": int(re.search(r"\d+", marked[0]).group(0)) if marked else None,
            "map": on_map}


def _drive(view) -> None:
    """Let the fake players finish what is on its way — each load lands, each frame presents — and
    the view tick, as the event loop would."""
    for _ in range(40):
        busy = False
        for pane in view.video._panes():
            if pane.player.mediaStatus() == _S.LoadingMedia:
                pane.player.finish_load()
                busy = True
            busy = pane.player.present() or busy
        _APP.processEvents()
        view.tick()
        if not busy:
            return
    raise AssertionError("the panes never settled")


@contextlib.contextmanager
def _echoing_view():
    """CentralView over the 2-chapter synthetic GoPro, its panes the FFmpeg-like double that reports
    position 0 inside setSource as the real player does, the slider taking macOS's left click."""
    from studio.central_view import CentralView
    fx = _real_fixture()
    with _ffmpeg_like_backend(echo=True):
        view = CentralView(fx["session"], fx["paths"], sidecar_path=None)
    view.resize(1280, 800)
    view.show()
    try:
        _drive(view)
        _mac_clicks(view)
        applied: list[float] = []
        real_apply = view._apply_position
        view._apply_position = lambda t: (applied.append(float(t)), real_apply(t))[1]
        yield view, applied
    finally:
        view.video.stop_all()
        view.deleteLater()
        _APP.processEvents()


def test_a_groove_click_across_the_seam_lands_where_it_was_put():
    """A1 on the double: back and forward across the seam, paused and playing — the pane lands on
    the clicked instant, every surface names its lap, and no tick on the way names another."""
    with _echoing_view() as (view, applied):
        s = view.session
        pane, slider = view.video.pane, view.video.slider
        in_1, in_2 = _lap_inside_chapter(s, 0), _lap_inside_chapter(s, 1)
        lost = []
        for playing in (False, True):
            for park, aim in ((_mid(s, in_2), _mid(s, in_1, 0.4)), (_mid(s, in_1), _mid(s, in_2, 0.6))):
                view.video.seek(park)
                _drive(view)
                if playing:
                    view.video.play()
                    _drive(view)
                sent = _sent(pane)
                writes = len(pane.player.landed)
                applied.clear()
                _groove_click(slider, aim * 1000)
                _drive(view)
                del pane.seek
                clicked = sent[0]
                want = s.lap_at_time(clicked) + 1
                got = pane.current_global_time()
                how = (f"{'playing' if playing else 'paused'}, chapter {2 if park > aim else 1} -> "
                       f"{1 if park > aim else 2}: clicked {clicked:.3f} s (lap {want})")
                if abs(got - clicked) > _ONE_FRAME_S:
                    lost.append(f"{how}, landed at {got:.3f} s; seeks {[round(t, 3) for t in sent]}")
                named = _laps_named(view)
                if set(named.values()) != {want}:
                    lost.append(f"{how}: the surfaces name {named}")
                stray = sorted({s.lap_at_time(t) for t in applied} - {want - 1}, key=str)
                if stray:
                    lost.append(f"{how}: a tick named lap(s) {stray} on the way, at "
                                f"{[round(t, 3) for t in applied]}")
                print(f"  {how}: landed {got:.3f} s, {len(sent)} pane seeks, "
                      f"{len(pane.player.landed) - writes} player seek(s), "
                      f"{'playing' if view.video.is_playing() else 'paused'} after")
                if playing != view.video.is_playing():
                    lost.append(f"{how}: {'paused' if playing else 'playing'} after the click")
                if view.video.is_playing():
                    view.video.pause()
                    _drive(view)
        assert not lost, "a groove click across the seam lost its target (wave 44, A1):\n  " + (
            "\n  ".join(lost))
    print("test_a_groove_click_across_the_seam_lands_where_it_was_put OK")


def test_a_marks_row_jump_across_the_seam_names_no_other_lap_on_the_way():
    """A1's other face: a Marks-row jump into the other chapter (the seek + `follow_jump`, as
    StudioWindow._on_mark_activated makes it), a tick landing while the chapter loads. The readouts
    flashed "0.399 s · no lap" for one tick on the real player."""
    with _echoing_view() as (view, applied):
        s = view.session
        pane = view.video.pane
        in_1, in_2 = _lap_inside_chapter(s, 0), _lap_inside_chapter(s, 1)
        view.video.seek(_mid(s, in_2))
        _drive(view)
        applied.clear()
        t = _mid(s, in_1, 0.3)
        view.video.seek(t)
        view.follow_jump(t)
        view.tick()                          # a tick while chapter 1 is still loading
        _drive(view)
        stray = [round(a, 3) for a in applied if s.lap_at_time(a) != in_1]
        assert not stray, (
            f"a Marks-row jump to {t:.3f} s (lap {in_1 + 1}) put {stray} on the readouts on the way: "
            f"laps {[s.lap_at_time(a) for a in applied]} (wave 44, A1)")
        assert abs(pane.current_global_time() - t) <= _ONE_FRAME_S
        assert set(_laps_named(view).values()) == {in_1 + 1}, _laps_named(view)
    print("test_a_marks_row_jump_across_the_seam_names_no_other_lap_on_the_way OK")


def test_a_switch_whose_load_never_comes_reopens_on_the_watchdog():
    """The reopen gate shuts for a chapter switch's load; a load that never comes must not leave it
    shut: the seam watchdog applies the seek, and the pane reports again from there."""
    pane, fake = _pane()
    fake.finish_load()
    fake.pause()
    pane.seek(150.0)                         # chapter 2: the switch's load never lands
    assert pane._reopening
    fake.positionChanged.emit(0)             # anything reported meanwhile reaches nothing
    assert pane.current_global_time() == 0.0
    pane._seam_watchdog.timeout.emit()       # the 8 s bound
    assert not pane._reopening and pane._pending is None
    fake.finish_load()
    fake.positionChanged.emit(50_000)
    assert pane.current_global_time() == 150.0, pane.current_global_time()
    print("test_a_switch_whose_load_never_comes_reopens_on_the_watchdog OK")


def test_play_after_the_end_starts_the_recording_over_from_chapter_one():
    """Wave 56: a two-chapter recording played to its end, then ▶. Qt replays the LOADED file from its
    own 0, so ▶ restarted at chapter 2's start — the middle of the session — while a one-file
    recording restarted at its top. Both now start over from the first chapter's first frame."""
    pane, fake = _pane()
    fake.finish_load()
    pane.seek(150.0)                         # chapter 2, then played out to its end
    fake.finish_load()
    fake.play()
    fake.run_to_end(100_000)
    assert pane._pending is None and pane.current_chapter() == 1, "the last chapter's end switches nothing"
    assert pane.current_global_time() == 200.0 and not pane.is_playing()
    pane.play()
    assert fake.source().fileName() == "GX010000.MP4" and pane.current_chapter() == 0, (
        f"▶ after the end replayed {fake.source().fileName()} from {fake.position()} ms: Qt restarts "
        "the loaded LAST chapter from its own 0, the middle of the session (wave 56)")
    fake.finish_load()
    assert (fake.position(), fake.playbackState()) == (0, _P.PlayingState), (
        fake.position(), fake.playbackState())
    assert pane._pending is None

    # one file: the same top, and the same answer
    with _ffmpeg_like_backend():
        one = PlayerPane(chapters.ChapterMap(["/nonexistent/GX010001.MP4"], [100.0]))
    solo = one.player
    solo.finish_load()
    one.seek(60.0)
    solo.play()
    solo.run_to_end(100_000)
    one.play()
    assert (solo.position(), solo.playbackState()) == (0, _P.PlayingState), (
        solo.position(), solo.playbackState())
    assert one.current_global_time() == 0.0, one.current_global_time()
    print("test_play_after_the_end_starts_the_recording_over_from_chapter_one OK")


def test_a_chapter_whose_file_will_not_open_is_said_and_the_pane_does_not_pretend():
    """The next chapter's file is gone when playback reaches the seam (its drive went away, it was
    moved). The player says InvalidMedia and never loads; the pane used to wait the 8 s watchdog
    under "loading next chapter…", then sat at the seam with a black picture, a ▶ that did nothing
    and a seek into that chapter dropped without a word."""
    pane, fake = _pane()
    said, loading = [], []
    pane.unopenedChanged.connect(said.append)
    pane.seamLoading.connect(loading.append)
    fake.finish_load()
    pane.seek(90.0)
    pane.play()
    fake.run_to_end(100_000)                 # the seam: chapter 2's file will not open
    assert loading == [True] and fake.source().fileName() == "GX020000.MP4", (loading, fake.source())
    fake.fail_load()
    assert said and "GX020000.MP4" in said[-1] and "this chapter" in said[-1], (
        f"the file that would not open was never said: {said}")
    assert "/" not in said[-1], f"the notice prints a path, not the file's name: {said[-1]!r}"
    assert loading == [True, False] and not pane._seam_watchdog.isActive(), (
        f"the failure is known at once, yet the seam still waits for the watchdog: {loading}")
    assert pane._pending is None and not pane.is_playing(), "the pane claims to play a file it has not"
    assert (pane.current_chapter(), pane.current_global_time()) == (1, 100.0), (
        pane.current_chapter(), pane.current_global_time())

    # a seek into the dead chapter tries the file again and says so again; it goes where it was sent
    pane.seek(150.0)
    assert fake.mediaStatus() == _S.LoadingMedia, (
        f"a seek into the chapter whose file would not open was dropped ({fake.mediaStatus().name})")
    fake.fail_load()
    assert len(said) == 2 and said[1] == said[0], said
    assert pane.current_global_time() == 150.0, pane.current_global_time()
    fake.positionChanged.emit(0)             # a player with no media has no position to tell
    assert pane.current_global_time() == 150.0, pane.current_global_time()
    # ...and so does ▶
    pane.play()
    fake.fail_load()
    assert len(said) == 3 and not pane.is_playing(), (said, fake.playbackState())
    # ...from where it stands, press after press: the retry re-sent through `_landing` used to
    # move the position on by a fraction of a millisecond each time
    pane.seek(150.0004)
    fake.fail_load()
    stood = pane.current_global_time()
    for _ in range(5):
        pane.play()
        fake.fail_load()
    assert pane.current_global_time() == stood, (
        f"five ▶ on a dead chapter moved the position {stood} -> {pane.current_global_time()}")
    del said[3:]

    # a healthy chapter recovers, and the notice is taken back
    pane.seek(30.0)
    fake.finish_load()
    fake.present()
    assert said[-1] == "", f"the picture is back but the notice stands: {said}"
    assert (pane.current_chapter(), fake.shown_ms(), pane.current_global_time()) == (0, 30_000, 30.0)

    # the file came back: the next seek into its chapter opens it
    pane.seek(160.0)
    fake.fail_load()
    pane.seek(170.0)
    fake.finish_load()
    fake.present()
    assert said[-1] == "" and fake.shown_ms() == 70_000, (said, fake.shown_ms())
    assert pane.current_global_time() == 170.0, pane.current_global_time()
    print("test_a_chapter_whose_file_will_not_open_is_said_and_the_pane_does_not_pretend OK")


def test_the_shell_says_a_file_that_will_not_open_and_takes_it_back():
    """CentralView's half: the sentence goes on the status line, the chip says "no video" while the
    primary's chapter has none, and the sentence comes off once its picture is back (lap B's too)."""
    from types import SimpleNamespace

    from PySide6.QtWidgets import QLabel

    from studio.central_view import CentralView
    shown, taken = [], []
    # A recording opened from its 2nd and 3rd files: the chip counts by position ("chapter 1 of
    # 2"), the camera by name (GX02). The message must not name a second, different number.
    paths = ["/r/GX029001.MP4", "/r/GX039001.MP4"]
    shell = SimpleNamespace(
        _unopened_said={}, statusNotice=SimpleNamespace(emit=shown.append),
        statusRetracted=SimpleNamespace(emit=taken.append), chapter_label=QLabel(),
        session=SimpleNamespace(chapters=SimpleNamespace(
            chapters=[SimpleNamespace(path=p) for p in paths]), skipped_chapters=[]),
        video=SimpleNamespace(current_chapter=lambda: 0, is_multi=True))
    shell._update_chapter_label = lambda i: CentralView._update_chapter_label(shell, i)
    text = chapters.unopened_notice(paths, 0)
    assert text.startswith("Couldn't open GX029001.MP4, so this chapter has no video"), text
    assert "/r" not in text, text
    assert not re.search(r"chapter \d", text), f"a chapter number the chip may contradict: {text!r}"
    CentralView._on_video_unopened(shell, 0, text)
    CentralView._on_video_unopened(shell, 1, text)
    assert shown == [text, text], shown
    assert shell.chapter_label.text() == "chapter 1 of 2 · no video", shell.chapter_label.text()
    CentralView._on_video_unopened(shell, 0, "")
    assert taken == [text] and shell.chapter_label.text() == "chapter 1 of 2", (
        taken, shell.chapter_label.text())
    CentralView._on_video_unopened(shell, 1, "")
    assert taken == [text, text], taken
    print("test_the_shell_says_a_file_that_will_not_open_and_takes_it_back OK")


def test_a_chapter_with_no_video_track_is_said_and_plays_within_itself():
    """A chapter whose file has telemetry but NO video track played a black pane in silence: the
    real player (software decode, measured) loads it — LoadedMedia, its full duration, no error —
    with `hasVideo()` False and no video tracks, and ▶ plays within it: the clock, the map and
    the charts move on (across its end too: the next test). Nothing said why the picture was
    black. Now the pane says it the way it says a file
    that will not open (the same sentence voice, the chip's "· no video"), plays on in it, and takes
    it back once a chapter with a picture has LOADED — never for a healthy file, at open or at a
    seam, where the player's answer during LoadingMedia is still the old file's, and never on a
    `hasVideoChanged` argument the player's own `hasVideo()` does not back."""
    from types import SimpleNamespace

    from PySide6.QtWidgets import QLabel

    from studio.central_view import CentralView
    from studio.video_view import PRIMARY
    pane, fake = _pane()
    fake.NO_VIDEO = frozenset({"GX020000.MP4"})     # chapter 2: telemetry, no picture
    paths = [c.path for c in pane._chapters.chapters]
    said, shown, taken = [], [], []
    shell = SimpleNamespace(
        _unopened_said={}, statusNotice=SimpleNamespace(emit=shown.append),
        statusRetracted=SimpleNamespace(emit=taken.append), chapter_label=QLabel(),
        session=SimpleNamespace(chapters=pane._chapters, skipped_chapters=[]),
        video=SimpleNamespace(current_chapter=pane.current_chapter, is_multi=True))
    shell._update_chapter_label = lambda i: CentralView._update_chapter_label(shell, i)
    pane.unopenedChanged.connect(said.append)
    pane.unopenedChanged.connect(lambda t: CentralView._on_video_unopened(shell, PRIMARY, t))
    want = chapters.no_video_notice(paths, 1)
    assert want == ("GX020000.MP4 has no video track, so this chapter has no video; the map, "
                    "charts and laps still work"), want

    # the open: a healthy chapter, its pre-load answer False (a fresh player's), says nothing
    fake.hasVideoChanged.emit(False)                 # a stale report before any load
    fake.finish_load()
    pane.seek(90.0)
    fake.present()
    fake.hasVideoChanged.emit(True)
    assert said == [] and shell.chapter_label.text() == "", said
    # the seam into the chapter with no video track: nothing while it loads...
    pane.play()
    fake.run_to_end(100_000)
    fake.hasVideoChanged.emit(False)                 # the switch's report, ahead of the load
    assert said == [] and fake.mediaStatus() == _S.LoadingMedia, (said, fake.mediaStatus())
    # ...said once it has loaded, and it plays on: nothing is stopped as for a file that won't open
    fake.finish_load()
    assert said == [want] and shown == [want], (said, shown)
    assert shell.chapter_label.text() == "chapter 2 of 2 · no video", shell.chapter_label.text()
    assert pane.is_playing() and pane._unopened is None, (fake.playbackState(), pane._unopened)
    fake.positionChanged.emit(5_000)
    assert pane.current_global_time() == 105.0, pane.current_global_time()
    # a stale True does not take it back (the player is asked), and a seek inside it says no more
    fake.hasVideoChanged.emit(True)
    pane.seek(150.0)
    assert said == [want], said
    # back to the chapter with a picture: still said while it loads, taken back once it has
    pane.seek(30.0)
    assert said == [want] and shell.chapter_label.text() != "chapter 1 of 2", said
    fake.finish_load()
    fake.present()
    assert said == [want, ""] and taken == [want], (said, taken)
    assert shell.chapter_label.text() == "chapter 1 of 2", shell.chapter_label.text()
    # ...and the chapter with no video track, loaded again, is said again
    pane.seek(160.0)
    fake.finish_load()
    assert said == [want, "", want], said
    print("test_a_chapter_with_no_video_track_is_said_and_plays_within_itself OK")


def _settle():
    """Let the pane's zero-delay timers run (`PlayerPane._ran_out_check`), as the event loop
    does between two of the player's reports."""
    for _ in range(3):
        _APP.processEvents()


def _pane_with_unseen_chapters():
    """Four 100 s chapters, the 2nd and the 4th (the last) with NO video track, the first loaded
    and shown. `changes` collects every chapter the pane switches to."""
    cmap = chapters.ChapterMap([f"/nonexistent/GX0{i}0000.MP4" for i in (1, 2, 3, 4)],
                               [100.0] * 4)
    with _ffmpeg_like_backend():
        pane = PlayerPane(cmap)
    fake = pane.player
    fake.NO_VIDEO = frozenset({"GX020000.MP4", "GX040000.MP4"})
    fake.finish_load()
    changes = []
    pane.chapterChanged.connect(changes.append)
    return pane, fake, changes


def test_play_moves_on_across_the_end_of_a_chapter_with_no_video_track():
    """Played into the end of a chapter with no video track, the clock froze: the real player
    (software decode, measured; muted, so no audio output attached) reaches the file's duration and
    then reports nothing — the status stays BufferingMedia, the state PlayingState, EndOfMedia never
    comes — so the next chapter never loaded while ▶ said playing. The fake now does the same
    (`run_to_end`). The end of such a chapter moves on as a healthy seam does; the recording's
    last chapter ends paused, and ▶ starts the recording over (wave 56). A paused seek that lands
    at the end is not playback reaching it, and a chapter whose file will not open never ends so."""
    pane, fake, changes = _pane_with_unseen_chapters()
    pane.seek(190.0)                                 # chapter 2: no video track
    fake.finish_load()
    assert pane._no_video == 1 and fake.playbackState() == _P.PausedState
    pane.seek(199.9999)                              # paused, landed in its last millisecond
    assert fake.position() >= 99_950 and (pane.current_chapter(), changes) == (1, [1]), (
        f"a paused seek to the end moved on: chapter {pane.current_chapter()}, {changes}")
    assert not pane._at_recording_end()
    pane.seek(195.0)
    pane.play()
    fake.run_to_end(100_000)
    _settle()
    assert fake.mediaStatus() == _S.LoadingMedia and fake.source().fileName() == "GX030000.MP4", (
        f"the end of the chapter with no video track left the player {fake.playbackState().name} "
        f"at {fake.position()} ms of {fake.source().fileName()} ({fake.mediaStatus().name}): the "
        "next chapter never loads and the clock freezes while ▶ says playing")
    assert changes == [1, 2] and pane._pending == (2, 0.0, True), (changes, pane._pending)
    fake.finish_load()
    assert (fake.position(), fake.playbackState()) == (0, _P.PlayingState)
    assert pane.current_global_time() == 200.0, pane.current_global_time()

    # the last chapter, with no video track: it ends paused at the end, and ▶ starts over
    pane.seek(395.0)
    fake.finish_load()
    fake.run_to_end(100_000)
    _settle()
    assert pane.current_chapter() == 3 and pane.current_global_time() >= 400.0 - 0.050, (
        pane.current_global_time())                  # paused on its last report (real: 43-46 ms)
    assert not pane.is_playing() and pane._pending is None, (
        f"the recording's end left ▶ claiming to play ({fake.playbackState().name})")
    assert pane._at_recording_end()
    pane.play()
    assert fake.source().fileName() == "GX010000.MP4" and pane.current_chapter() == 0, (
        f"▶ after the end replayed {fake.source().fileName()} from {fake.position()} ms")
    fake.finish_load()
    assert (fake.position(), fake.playbackState()) == (0, _P.PlayingState)

    # a chapter whose file would not open is not one with no video track: it never "ends"
    pane.seek(150.0)
    fake.fail_load()
    fake._pos = 100_000
    assert pane._no_video is None and not pane._ran_out_unseen()
    print("test_play_moves_on_across_the_end_of_a_chapter_with_no_video_track OK")


def test_a_seek_to_the_end_while_playing_moves_on_after_it_has_landed():
    """While PLAYING, a seek 10 or 30 ms before the end of a chapter with no video track: the real
    player reports that position synchronously, inside our own setPosition. Acted on in there, the
    switch to the next chapter ran under the seek still landing, whose `_present_paused` then met
    the next file loading — the pane ended in the next chapter stopped, with no frame until ▶ was
    pressed again (and said for a moment that the healthy file had no video track). Now nothing
    moves on inside the seek; a turn of the event loop later it does, still playing."""
    pane, fake, changes = _pane_with_unseen_chapters()
    said = []
    pane.unopenedChanged.connect(said.append)
    pane.seek(150.0)
    fake.finish_load()
    pane.play()
    for back in (0.010, 0.030):
        if pane.current_chapter() != 1:
            pane.seek(150.0)
            fake.finish_load()
            fake.present()
            pane.play()
        del changes[:], said[:]
        pane.seek(200.0 - back)
        assert (pane.current_chapter(), changes) == (1, []), (
            f"a seek {back * 1000:.0f} ms before the end moved on inside the seek: {changes}")
        _settle()
        assert changes == [2] and fake.mediaStatus() == _S.LoadingMedia, (changes, fake.mediaStatus())
        fake.finish_load()
        assert (fake.source().fileName(), fake.playbackState(), fake.position()) == (
            "GX030000.MP4", _P.PlayingState, 0), (
            f"a seek {back * 1000:.0f} ms before the end left the next chapter "
            f"{fake.playbackState().name} at {fake.position()} ms")
        assert said == [""], f"the healthy file was said to have no video track: {said}"

    # what happens between the report and the turn of the loop that acts on it decides
    pane.seek(150.0)
    fake.finish_load()
    pane.play()
    del changes[:]
    for then in (pane.pause, lambda: pane.seek(190.0)):
        pane.play()
        fake._pos = 99_960
        fake.positionChanged.emit(99_960)            # at the end: armed
        then()                                       # ...then paused, or sought away, at once
        _settle()
        assert (pane.current_chapter(), changes) == (1, []), (
            f"moved on from a chapter end left behind before it was acted on: {changes}")
    print("test_a_seek_to_the_end_while_playing_moves_on_after_it_has_landed OK")


def test_a_chapter_end_moves_on_once_whichever_report_comes():
    """Two reports can say a chapter ended: the position at the duration and EndOfMedia. A
    healthy chapter's position sits at its duration before its EndOfMedia (measured: the same
    event batch), and must wait for it; a chapter with no video track whose sound reaches an
    attached output gets both (measured), and the late EndOfMedia of the file it left must not
    move on a second time and skip a chapter."""
    pane, fake, changes = _pane_with_unseen_chapters()
    pane.play()
    fake._pos = 100_000
    fake.positionChanged.emit(100_000)              # healthy: at the duration, EndOfMedia to come
    _settle()
    assert (pane.current_chapter(), changes) == (0, []), (
        f"a healthy chapter moved on before its EndOfMedia: {changes}")
    fake._set_state(_P.StoppedState)
    fake._set_status(_S.EndOfMedia)
    assert changes == [1], changes
    fake.finish_load()                              # chapter 2: no picture, but sound to play
    assert pane._no_video == 1 and fake.playbackState() == _P.PlayingState
    fake.SOUND = frozenset({"GX020000.MP4"})
    pane.set_muted(False)                           # the first un-mute attaches the output
    fake.run_to_end(100_000)                        # the position, then the file's EndOfMedia
    _settle()                                       # ...and the ran-out check armed before it
    assert changes == [1, 2] and fake.source().fileName() == "GX030000.MP4", (
        f"one chapter end moved on twice: {changes}, {fake.source().fileName()}")
    fake.finish_load()
    assert (fake.position(), fake.playbackState(), pane.current_chapter()) == (
        0, _P.PlayingState, 2)
    print("test_a_chapter_end_moves_on_once_whichever_report_comes OK")


def test_a_loop_or_a_lap_window_owns_the_end_of_a_chapter_with_no_video_track():
    """A looping pass and a compare's lap window decide what happens at THEIR end (a rewind, a
    pause), also when it falls on the end of a chapter with no video track: that report must not
    move on as well. And where the recording runs out inside a looping pass (the player's duration
    short of the chapter table's, so the clip end was clamped to the table), it comes round, as
    the EndOfMedia it stands for would, instead of pausing."""
    pane, fake, changes = _pane_with_unseen_chapters()
    pane.seek(150.0)
    fake.finish_load()
    pane.play()
    pane.set_clip(150.0, 200.0)
    assert pane.set_loop(True)
    sent = []
    fake.setPosition = sent.append                  # the rewind still on its way: position() lags
    fake.run_to_end(100_000)
    _settle()
    assert sent == [50_000] and (pane.current_chapter(), changes) == (1, [1]), (
        f"the loop's rewind and a move to the next chapter both ran: {sent}, {changes}")
    del fake.setPosition
    fake.setPosition(50_000)                        # ...and it lands
    _settle()
    assert (pane.current_chapter(), changes, pane.is_playing()) == (1, [1], True)
    fake.run_to_end(100_000)                        # a loop ending ON the chapter's end: the
    _settle()                                       # reports inside the reach come before it
    assert fake.landed[-1] == 50_000 and (pane.current_chapter(), changes) == (1, [1]), (
        f"the loop's end on the chapter's end moved on to the next chapter: {changes}")
    pane.set_loop(False)

    pane.set_lap_window(150.0, 200.0)               # compare: lap A ends at the chapter's end
    pane.seek(195.0)
    pane.play()
    fake.run_to_end(100_000)
    _settle()
    assert not pane.is_playing() and (pane.current_chapter(), changes) == (1, [1]), (
        f"the lap window ending at the chapter's end left the pane in chapter "
        f"{pane.current_chapter() + 1} ({changes})")
    assert pane.current_global_time() == 200.0 - player_pane.LAP_END_INSIDE_S
    pane.clear_lap_window()

    fake.DURATION_MS = 99_900                       # the last chapter's file runs out early...
    pane.seek(350.0)
    pane.play()
    pane.set_clip(350.0, 399.99)                    # ...which the clip, set while it loads, misses
    assert pane.set_loop(True)
    fake.finish_load()
    assert pane.is_playing() and pane.clip_end() == 399.99, pane.clip_end()
    states = []
    fake.playbackStateChanged.connect(states.append)
    fake.run_to_end(99_900)
    _settle()
    assert states == [] and pane.is_playing() and fake.landed[-1] == 50_000, (
        f"the recording ran out inside a looping pass and it did not come round: "
        f"{fake.playbackState().name}, last seek {fake.landed[-1]}")
    print("test_a_loop_or_a_lap_window_owns_the_end_of_a_chapter_with_no_video_track OK")

# ================================================================== the real player (synthetic GoPro)
_REAL: dict = {}
_FRAME_TOL_S = 0.05          # one 59.94 fps frame is 16.7 ms; the frame shown for a seek starts at/before it


def _real_fixture() -> dict:
    """A 2-chapter synthetic GoPro (59.94 fps, GoPro timecode) and its Session — built once."""
    if _REAL:
        return _REAL
    from studio.dev import synth_gopro as sg
    from studio.session import Session
    tmp = tempfile.TemporaryDirectory(prefix="pacer-seek-present-")
    rec = sg.generate(os.path.join(tmp.name, "rec"), laps=3, chapters=2, frames_per_payload=60,
                      timecode="10:51:06:25")
    paths = chapters.discover_siblings(rec.paths[0])
    assert paths == rec.paths, (paths, rec.paths)
    session = Session.load(paths)
    assert len(session.chapters) == 2 and len(session.valid_lap_ids()) >= 2, (
        len(session.chapters), session.valid_lap_ids())
    _REAL.update(tmp=tmp, paths=paths, session=session)
    return _REAL


def _pump_until(pred, timeout_s: float) -> bool:
    end = time.monotonic() + timeout_s
    while time.monotonic() < end:
        _APP.processEvents()
        if pred():
            return True
        time.sleep(0.005)
    return bool(pred())


class _Picture:
    """Every frame a pane's video sink receives, as GLOBAL media seconds (chapter offset + the frame's
    own start time) — the picture itself, not the player's claim about its position.

    It starts from the frame ALREADY on the sink, because that is on screen too. A software decoder
    shows a fresh pane's paused frame ~40 ms after its load — compare's pane B had shown lap B's
    start (media 53.971 for 53.983) 44 ms after the click, inside the one processEvents() before the
    test could hook that brand-new pane, and a recorder counting only LATER frames failed CI, which
    has no VideoToolbox, with "pane B never showed lap 1's start". VideoToolbox took 361 ms."""

    def __init__(self, pane):
        self.pane = pane
        self.frames: list[float] = []
        sink = pane.video.videoSink()
        sink.videoFrameChanged.connect(self._on_frame)
        self._on_frame(sink.videoFrame())   # invalid (nothing shown yet) is ignored

    def _on_frame(self, frame):
        if frame.isValid():
            self.frames.append(self.pane._offset() + frame.startTime() / 1e6)

    def shows(self, media_s: float) -> bool:
        return any(abs(f - media_s) <= _FRAME_TOL_S for f in self.frames)


def _media(session, t: float) -> float:
    return float(session.media_clock.to_media(t))


def test_real_player_open_shows_the_best_lap_and_play_starts_there():
    """The whole owner-visible flow on a real decoder: open (CentralView's best-lap poster), ▶, compare
    (pane B at lap B), then a paused jump into the other chapter."""
    from studio.central_view import CentralView
    fx = _real_fixture()
    s = fx["session"]
    view = CentralView(s, fx["paths"], sidecar_path=None)
    view.resize(1280, 800)
    view.show()
    try:
        pane = view.video.pane
        picture = _Picture(pane)
        best = s.best_lap_id()
        target = s.lap_window(best)[0] + theme.LAP_SEEK_NUDGE_S
        m_best = _media(s, target)
        t0 = time.monotonic()
        shown = _pump_until(lambda: picture.shows(m_best), 10.0)
        assert shown, (
            f"open: the best lap's frame (media {m_best:.3f} s, chapter "
            f"{s.chapters.to_local(m_best)[0] + 1}) never reached the screen — frames {picture.frames[:5]}, "
            f"player {pane.player.position()} ms {pane.player.playbackState()} (VIEW-1/3)")
        print(f"  open: best lap {best + 1} (chapter {pane.current_chapter() + 1}) shown after "
              f"{1e3 * (time.monotonic() - t0):.0f} ms")
        assert view.chapter_label.text() != "loading next chapter…", "the seam chip outlived the load"

        picture.frames.clear()
        view.video.play()
        _pump_until(lambda: len(picture.frames) >= 10, 5.0)
        view.video.pause()
        view.tick()
        assert picture.frames, "▶ presented nothing"
        assert abs(picture.frames[0] - m_best) <= 0.1, (
            f"▶ started at media {picture.frames[0]:.3f} s, not at the best lap ({m_best:.3f} s) (VIEW-1)")
        assert s.lap_at_time(view._playback.applied_t) == best, (
            f"after ▶ the UI is in lap {s.lap_at_time(view._playback.applied_t)}, not the best {best}")

        # ---- compare: pane B is a NEW player whose lap-start seek is issued while it loads (VIEW-2)
        view.video.compare_btn.click()
        _APP.processEvents()
        sec = view.video.secondary
        assert view.compare.active and sec is not None
        assert sec.player.audioOutput() is None, (
            "pane B (always muted) has an audio output: an FFmpeg audio-renderer thread it never "
            "uses (see _AUDIO_ATTACH below)")
        picture_b = _Picture(sec)
        lap_b = view.compare.lap_b
        m_b = _media(s, s.lap_window(lap_b)[0] + theme.LAP_SEEK_NUDGE_S)
        assert _pump_until(lambda: picture_b.shows(m_b), 10.0), (
            f"compare: pane B never showed lap {lap_b + 1}'s start (media {m_b:.3f} s) — frames "
            f"{picture_b.frames[:5]}, player {sec.player.position()} ms (VIEW-2)")
        picture_b.frames.clear()
        view.video.play()
        _pump_until(lambda: len(picture_b.frames) >= 10, 5.0)
        view.video.pause()
        assert picture_b.frames and abs(picture_b.frames[0] - m_b) <= 0.1, (
            f"compare ▶: pane B started at {picture_b.frames[:1]}, not lap B ({m_b:.3f} s) (VIEW-2)")
        view.video.compare_btn.click()
        _APP.processEvents()
        assert not view.compare.active

        # ---- a paused jump into the OTHER chapter (VIEW-3)
        here = pane.current_chapter()
        other = 1 - here
        ch = s.chapters.chapters[other]
        m_jump = ch.offset + 0.5 * ch.duration
        t_jump = float(s.media_clock.to_telemetry(m_jump))
        assert not view.video.is_playing()
        picture.frames.clear()
        view.video.seek(t_jump)
        assert _pump_until(lambda: picture.shows(m_jump), 10.0), (
            f"a paused jump from chapter {here + 1} into chapter {other + 1} showed nothing — frames "
            f"{picture.frames[:5]}, {pane.player.playbackState()} (VIEW-3)")
        assert not view.video.is_playing(), "a paused jump must stay paused"
    finally:
        view.video.stop_all()
        view.deleteLater()
        _APP.processEvents()
    print("test_real_player_open_shows_the_best_lap_and_play_starts_there OK")


def test_real_player_fresh_pane_seeks_land_in_either_chapter():
    """The two open shapes on a real decoder, whichever chapter the synthetic best lap falls in: a
    seek into the loading chapter (MK, SD30), and into the OTHER chapter while the first still loads
    (SD19, Sandown 3h) — shown, and the seam chip cleared by the load, not by the 8 s watchdog."""
    s = _real_fixture()["session"]
    for chapter in (0, 1):
        ch = s.chapters.chapters[chapter]
        m = ch.offset + 0.4 * ch.duration
        pane = PlayerPane(s.chapters)
        pane.resize(320, 180)
        pane.show()
        try:
            picture = _Picture(pane)
            chip = []
            pane.seamLoading.connect(chip.append)
            t0 = time.monotonic()
            pane.seek(float(s.media_clock.to_telemetry(m)))
            assert _pump_until(lambda p=picture, m=m: p.shows(m), 10.0), (
                f"a seek into chapter {chapter + 1} made while the pane loaded never showed its frame "
                f"(media {m:.3f} s): frames {picture.frames[:5]}, player {pane.player.position()} ms "
                f"{pane.player.playbackState()}")
            took = time.monotonic() - t0
            if chapter == 1:
                assert chip[:1] == [True] and chip[-1] is False, chip
                assert took < 4.0, f"chapter 2 took {took:.1f} s: the seam gate waited for the watchdog"
            print(f"  fresh pane, chapter {chapter + 1}: shown after {1e3 * took:.0f} ms")
            if chapter == 0:
                # _AUDIO_ATTACH. Presenting paused builds the FFmpeg engine at load, so an attached
                # QAudioOutput would give every pane an audio-renderer thread from the open, which a
                # muted pane never uses. So a muted pane carries no audio output; un-muting attaches
                # it and playback goes on. (The renderer's asynchronous teardown, and why it is safe
                # to have one at all: tests/test_player_audio.py.)
                assert pane.player.audioOutput() is None, "a muted pane must not attach its audio"
                pane.set_muted(False)
                assert pane.player.audioOutput() is pane.audio and not pane.is_muted()
                n = len(picture.frames)
                pane.play()
                assert _pump_until(lambda p=picture, n=n: len(p.frames) >= n + 5, 5.0), (
                    "playback stalled after the first un-mute attached the audio output")
                pane.pause()
        finally:
            pane.dispose()
            pane.deleteLater()
            _APP.processEvents()
    print("test_real_player_fresh_pane_seeks_land_in_either_chapter OK")


def test_real_player_a_groove_click_back_across_the_seam_lands_where_it_was_put():
    """A1 on a real software-decode player: parked in chapter 2, a LEFT click on the groove at a
    point in chapter 1 (macOS's click hint) lands on the clicked instant — not chapter 1's start.
    Waits on the settled state (no deferred seek, the clicked frame on the sink), never a sleep."""
    from studio.central_view import CentralView
    fx = _real_fixture()
    s = fx["session"]
    view = CentralView(s, fx["paths"], sidecar_path=None)
    view.resize(1280, 800)
    view.show()
    try:
        pane = view.video.pane
        picture = _Picture(pane)
        _mac_clicks(view)
        ch1, ch2 = s.chapters.chapters
        m_park = ch2.offset + 0.5 * ch2.duration
        view.video.seek(float(s.media_clock.to_telemetry(m_park)))
        assert _pump_until(lambda: pane._pending is None and picture.shows(m_park), 20.0), (
            f"never parked in chapter 2 (media {m_park:.3f} s): frames {picture.frames[-3:]}")
        aim = float(s.media_clock.to_telemetry(ch1.offset + 0.6 * ch1.duration))
        sent = _sent(pane)
        _groove_click(view.video.slider, aim * 1000)
        clicked = sent[0]
        m_clicked = _media(s, clicked)
        landed = _pump_until(lambda: pane._pending is None and picture.shows(m_clicked), 20.0)
        del pane.seek
        got = pane.current_global_time()
        assert landed and abs(got - clicked) <= _ONE_FRAME_S, (
            f"a groove click at {clicked:.3f} s (chapter 1) from chapter 2 landed at {got:.3f} s; "
            f"seeks {[round(t, 3) for t in sent]}, last frames {picture.frames[-3:]} (wave 44, A1)")
        print(f"  real player: clicked {clicked:.3f} s, landed {got:.3f} s, {len(sent)} pane seeks")
    finally:
        view.video.stop_all()
        view.deleteLater()
        _APP.processEvents()
    print("test_real_player_a_groove_click_back_across_the_seam_lands_where_it_was_put OK")


def test_real_player_play_after_the_end_starts_the_recording_over():
    """Wave 56 on a real software-decode player: chapter 2 played out to the end of the recording,
    then ▶ plays chapter 1's first frames — not chapter 2's, which is where Qt alone restarts."""
    fx = _real_fixture()
    s = fx["session"]
    pane = PlayerPane(s.chapters)
    pane.resize(320, 180)
    pane.show()
    try:
        picture = _Picture(pane)
        ch2 = s.chapters.chapters[-1]
        m_near = ch2.offset + ch2.duration - 0.25
        pane.seek(float(s.media_clock.to_telemetry(m_near)))
        assert _pump_until(lambda: pane._pending is None and picture.shows(m_near), 10.0), (
            f"never parked before the end (media {m_near:.3f} s): frames {picture.frames[-3:]}")
        t0 = time.monotonic()
        pane.play()
        assert _pump_until(lambda: pane.player.mediaStatus() == _S.EndOfMedia, 5.0), (
            pane.player.mediaStatus())
        n = len(picture.frames)
        pane.play()
        assert _pump_until(lambda: pane._pending is None and len(picture.frames) >= n + 3, 5.0), (
            f"▶ after the end played nothing: frames {picture.frames[n:]}")
        restarted = picture.frames[n:]
        assert pane.current_chapter() == 0 and restarted[0] < 0.2, (
            f"▶ after the end restarted at media {restarted[0]:.3f} s (chapter "
            f"{pane.current_chapter() + 1}): Qt replays the LAST chapter's file from its own 0")
        print(f"  real player: restarted at media {restarted[0]:.3f} s, "
              f"{1e3 * (time.monotonic() - t0):.0f} ms from the first ▶")
    finally:
        pane.dispose()
        pane.deleteLater()
        _APP.processEvents()
    print("test_real_player_play_after_the_end_starts_the_recording_over OK")


def test_real_player_a_chapter_whose_file_is_gone_is_said_at_once():
    """The fake's `fail_load` on a real software-decode player: a seek into a chapter whose file
    is not there is said within a load's time, not after the 8 s watchdog, and the pane stands
    where it was sent, not playing."""
    fx = _real_fixture()
    s = fx["session"]
    cm = s.chapters
    gone = os.path.join(fx["tmp"].name, "gone", os.path.basename(cm.chapters[1].path))
    pane = PlayerPane(chapters.ChapterMap([cm.chapters[0].path, gone],
                                          [c.duration for c in cm.chapters],
                                          media_clock=s.media_clock))
    said = []
    pane.unopenedChanged.connect(said.append)
    try:
        target = float(s.media_clock.to_telemetry(cm.chapters[1].offset + 2.0))
        t0 = time.monotonic()
        pane.seek(target)
        assert _pump_until(lambda: bool(said), 3.0), "the missing chapter's file was never said"
        ms = 1e3 * (time.monotonic() - t0)
        assert os.path.basename(gone) in said[0] and "gone" not in said[0], said
        assert pane._pending is None and not pane._seam_watchdog.isActive() and not pane.is_playing()
        assert abs(pane.current_global_time() - target) < 0.002, (pane.current_global_time(), target)
        print(f"  real player: the missing chapter said {ms:.0f} ms after the seek")
    finally:
        pane.dispose()
        pane.deleteLater()
        _APP.processEvents()
    print("test_real_player_a_chapter_whose_file_is_gone_is_said_at_once OK")


if __name__ == "__main__":
    test_a_seek_made_while_the_source_loads_lands_on_the_load_and_is_shown()
    test_play_after_the_open_starts_at_the_poster_not_at_zero()
    test_play_pressed_before_the_load_plays_from_the_queued_target()
    test_an_open_seek_into_chapter_two_lands_on_the_load_not_the_watchdog()
    test_a_paused_jump_across_a_chapter_shows_its_frame()
    test_a_seek_on_a_loaded_never_played_pane_shows_its_frame()
    test_a_drag_keeps_one_seek_in_flight_and_the_latest_target_wins()
    test_a_slider_handle_drag_keeps_one_seek_in_flight_per_pane_and_its_release_lands_the_last()
    test_a_groove_click_across_the_seam_lands_where_it_was_put()
    test_a_marks_row_jump_across_the_seam_names_no_other_lap_on_the_way()
    test_a_switch_whose_load_never_comes_reopens_on_the_watchdog()
    test_play_after_the_end_starts_the_recording_over_from_chapter_one()
    test_a_chapter_whose_file_will_not_open_is_said_and_the_pane_does_not_pretend()
    test_the_shell_says_a_file_that_will_not_open_and_takes_it_back()
    test_a_chapter_with_no_video_track_is_said_and_plays_within_itself()
    test_play_moves_on_across_the_end_of_a_chapter_with_no_video_track()
    test_a_seek_to_the_end_while_playing_moves_on_after_it_has_landed()
    test_a_chapter_end_moves_on_once_whichever_report_comes()
    test_a_loop_or_a_lap_window_owns_the_end_of_a_chapter_with_no_video_track()
    test_real_player_open_shows_the_best_lap_and_play_starts_there()
    test_real_player_fresh_pane_seeks_land_in_either_chapter()
    test_real_player_a_groove_click_back_across_the_seam_lands_where_it_was_put()
    test_real_player_play_after_the_end_starts_the_recording_over()
    test_real_player_a_chapter_whose_file_is_gone_is_said_at_once()
    print("test_player_seek_present: all OK")
