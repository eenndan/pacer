"""The primary pane's audio: un-muting must not leave an FFmpeg engine thread waiting for the GIL, and
an un-mute lasts until the app quits (QA 2026-09-26, LIFE-1 and LIFE-4).

WHAT WAS MEASURED (LIFE-1). Un-muted, the primary pane's QAudioOutput is connected to by the engine's
AudioRenderer. An ASYNCHRONOUS teardown — stop(), the dispose() of a reload, setAudioOutput(None) —
destroys that renderer on its own thread, and ~QObject calls the output's disconnectNotify while
holding one of Qt's pooled signal-slot mutexes. For an output PySide constructed, that virtual is the
generated wrapper, which the FIRST time takes the GIL to look for a Python override (and caches the
answer per object). On the owner's MK, with the GIL held for 5 s right after the first stop() or
dispose() of an un-muted pane, the QFFmpeg::AudioRenderer thread sat in take_gil under
QAudioOutputWrapper::disconnectNotify in 4 of 4 runs: a thread waiting for the GIL with a Qt mutex
held. That is the precondition of the hang sampled once on 2026-09-25 (leaving compare), which also
needs the GUI thread, holding the GIL, to want that same mutex from inside C++.

WHAT THIS DOES NOT CLAIM. The hang itself never reproduced on demand: 0 of 300 realistic cycles
(seams, lap clicks, compare, reloads, quits) and 0 of 12 amplified ones on v0.4.2. What the guard
changes is the precondition, measured: 4 of 4 runs parked before, 0 of 4 after.

THE GUARD. PlayerPane runs both override lookups on the GUI thread when it builds the output
(player_pane._resolve_notify_overrides), so the renderer's later call is answered from the cache.
The first test pins that call: the pane's own output sees a connect and a disconnect ON THE GUI
THREAD before the constructor returns, while it is still muted and detached. It pins the call, not
shiboken's cache (measured on PySide 6.11.1); if an upgrade drops the cache, a C++-made output (a
QML AudioOutput, LIFE candidate iii) is the structural fallback.

LIFE-4. Every open rebuilds the view, and with it a fresh, muted pane, so an un-mute reset on every
open. It now carries to the next recording in the same run (VideoView._audio_on), never across a
relaunch: a launch starts muted on purpose, and nothing is persisted.

THE STAND-INS' SIGNALS (PROCESS-6). Wherever a _Null* stand-in replaces the real player or output —
every PACER_NO_MEDIA=1 build (CI's smoke, the inert-triplet tests), and the tests that swap one in
for the real class (test_player_seek_present builds the real pane over _NullAudioOutput) — a
studio connect to a signal it lacks raises AttributeError there and nowhere else. The LIFE-1
priming's `audio.volumeChanged.connect` did exactly that before 8fbaf2a gave _NullAudioOutput the
real output's signals (test-fast caught it). The last test holds every such connect in studio/ to
a signal the stand-in declares. It does not ask for full parity (_NullMediaPlayer lacks 18 of
QMediaPlayer's 22 signals, none connected) and it does not emulate CI's missing audio device.
"""

from __future__ import annotations

import glob
import os
import re
import sys
import threading

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.pop("PACER_NO_MEDIA", None)       # the first test is about the REAL QAudioOutput
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from PySide6.QtMultimedia import QAudioOutput  # noqa: E402
from PySide6.QtWidgets import QApplication  # noqa: E402

_APP = QApplication.instance() or QApplication([])

from studio import player_pane  # noqa: E402
from studio.video_view import VideoView  # noqa: E402


class _SpyOutput(QAudioOutput):
    """Records each connect/disconnect notification and whether it ran on the GUI thread."""

    def __init__(self):
        super().__init__()
        self.seen: list[tuple[str, bool]] = []

    def connectNotify(self, signal):  # noqa: N802 — Qt's virtual
        self.seen.append(("connect", threading.current_thread() is threading.main_thread()))
        super().connectNotify(signal)

    def disconnectNotify(self, signal):  # noqa: N802 — Qt's virtual
        self.seen.append(("disconnect", threading.current_thread() is threading.main_thread()))
        super().disconnectNotify(signal)


def test_the_pane_resolves_its_audio_outputs_notify_overrides_on_the_gui_thread():
    made: list[_SpyOutput] = []

    def factory():
        made.append(_SpyOutput())
        return made[-1]

    real = player_pane.QAudioOutput
    player_pane.QAudioOutput = factory
    try:
        pane = player_pane.PlayerPane(None)
    finally:
        player_pane.QAudioOutput = real
    try:
        assert len(made) == 1 and pane.audio is made[0], "the pane must build its own QAudioOutput"
        seen = made[0].seen
        assert ("connect", True) in seen and ("disconnect", True) in seen, (
            f"the pane's QAudioOutput saw {seen}: its connectNotify/disconnectNotify override lookups "
            "are left for the first engine thread that disconnects from it, which then waits for the "
            "GIL under a Qt signal-slot mutex (LIFE-1)")
        assert seen.index(("connect", True)) < seen.index(("disconnect", True)), seen
        # still muted, still detached: priming must not attach the output (a muted pane never needs
        # the engine's audio renderer)
        assert pane.is_muted() and pane.player.audioOutput() is None
    finally:
        pane.dispose()
    print("test_the_pane_resolves_its_audio_outputs_notify_overrides_on_the_gui_thread OK")


def test_an_unmute_carries_to_the_next_recording_opened_in_this_run():
    """LIFE-4: un-mute, open another recording (a fresh VideoView, as _build_ui makes one): it must
    come up un-muted, its output attached and its button saying so; a mute carries the same way."""
    assert getattr(VideoView, "_audio_on", False) is False, (
        "a launch must start muted: nothing may carry into a new run")
    os.environ["PACER_NO_MEDIA"] = "1"             # the inert triplet: no device is ever opened
    views = []
    try:
        views.append(VideoView(None))
        first = views[-1]
        assert first.pane.is_muted(), "a fresh run's first recording must open muted"
        first.toggle_mute()                        # the mute button / M
        assert not first.pane.is_muted()
        views.append(VideoView(None))              # he opens another recording
        second = views[-1]
        assert not second.pane.is_muted(), (
            "the un-mute reset when another recording was opened in the same window (LIFE-4)")
        assert second.pane._audio_attached, "un-muted but its audio output never attached"
        assert second.mute_btn.toolTip() == "Audio on — click to mute (M)", second.mute_btn.toolTip()
        second.toggle_mute()
        views.append(VideoView(None))
        third = views[-1]
        assert third.pane.is_muted() and not third.pane._audio_attached
        assert third.mute_btn.toolTip() == "Audio muted — click to unmute (M)", third.mute_btn.toolTip()
    finally:
        VideoView._audio_on = False
        os.environ.pop("PACER_NO_MEDIA", None)
        for v in views:
            v.stop_all()
            v.deleteLater()
        _APP.processEvents()
    print("test_an_unmute_carries_to_the_next_recording_opened_in_this_run OK")


def test_a_chapter_with_no_sound_offers_no_unmute_and_keeps_the_choice():
    """A recording with no sound track let the mute control "unmute" it, its tooltip then saying
    "Audio on — click to mute (M)" over silence, and that click overwrote the run's choice
    (`_audio_on`) the next recording with sound opened with. Measured with a real player, software
    decode, on synthetic chapters with and without a sound track: `QMediaPlayer.hasAudio()` is the
    file's answer once it has LOADED, and the old file's before that (`PlayerPane.has_sound`).

    On the stand-in player, which answers `hasAudio()` as the test sets it and gets the load
    statuses a real one emits: a two-chapter recording whose chapter 2 has no sound, opened after
    an un-mute earlier in the run. The control follows the chapter on screen and comes back in the
    state the user left it; the refused toggle changes nothing; and a one-chapter silent recording
    says "recording" and leaves the choice for the next one."""
    from PySide6.QtMultimedia import QMediaPlayer

    from studio import chapters
    loading, loaded = (QMediaPlayer.MediaStatus.LoadingMedia, QMediaPlayer.MediaStatus.LoadedMedia)

    def load(view, has_audio, chapter=None):
        if chapter is not None:
            view.pane.seek(chapter * 100.0 + 5.0)       # into that chapter: a real switch
            view.pane.player.mediaStatusChanged.emit(loading)
        view.pane.player._has_audio = has_audio
        view.pane.player.mediaStatusChanged.emit(loaded)
        btn = view.mute_btn
        return btn.isEnabled(), btn.toolTip()

    on = (True, "Audio on — click to mute (M)")
    os.environ["PACER_NO_MEDIA"] = "1"
    VideoView._audio_on = True                      # un-muted on an earlier recording this run
    views = []
    try:
        views.append(VideoView(chapters.ChapterMap(
            ["/nonexistent/GX019001.MP4", "/nonexistent/GX029001.MP4"], [100.0, 100.0])))
        two = views[-1]
        assert (two.mute_btn.isEnabled(), two.pane.has_sound()) == (True, None), \
            "nothing loaded yet: no claim about its sound"
        assert load(two, True) == on
        assert load(two, False, chapter=1) == (False, "This chapter has no sound"), \
            "chapter 2 has no sound and the control still offered it"
        two.toggle_mute()                           # the button is disabled; M reaches this too
        assert VideoView._audio_on is True and not two.pane.is_muted(), \
            "a chapter with no sound changed the choice"
        assert load(two, True, chapter=0) == on, "chapter 1's sound did not give the control back"

        views.append(VideoView(chapters.ChapterMap(["/nonexistent/GX019002.MP4"], [100.0])))
        assert load(views[-1], False) == (False, "This recording has no sound")
        views[-1].toggle_mute()
        assert VideoView._audio_on is True, "a silent recording overwrote the choice"
        views.append(VideoView(chapters.ChapterMap(["/nonexistent/GX019003.MP4"], [100.0])))
        assert not views[-1].pane.is_muted() and load(views[-1], True) == on, \
            "the next recording with sound did not open as the user left it"
    finally:
        VideoView._audio_on = False
        os.environ.pop("PACER_NO_MEDIA", None)
        for v in views:
            v.stop_all()
            v.deleteLater()
        _APP.processEvents()
    print("test_a_chapter_with_no_sound_offers_no_unmute_and_keeps_the_choice OK")


def _sourced_view(paths):
    """A VideoView over the stand-in player, which is given the `source()` the real one has, so
    the pane's file checks (`_source_is_chapter`, strict at InvalidMedia) see the file asked for."""
    from PySide6.QtCore import QUrl

    from studio import chapters
    view = VideoView(chapters.ChapterMap(paths, [100.0] * len(paths)))
    player = view.pane.player
    player._url = QUrl.fromLocalFile(os.path.abspath(paths[0]))
    player.source = lambda: player._url
    return view


def _status(view, status, chapter=None, has_audio=None):
    """Into `chapter` (a real switch: the pane's own setSource, its file then named by the player),
    then the player's `status`; returns the control as the user sees it."""
    from PySide6.QtCore import QUrl
    player = view.pane.player
    if chapter is not None:
        view.pane.seek(chapter * 100.0 + 5.0)
        player._url = QUrl.fromLocalFile(os.path.abspath(view.pane._chapters.chapters[chapter].path))
    if has_audio is not None:
        player._has_audio = has_audio
    if status is not None:
        player.mediaStatusChanged.emit(status)
    return view.mute_btn.isEnabled(), view.mute_btn.toolTip()


def test_a_chapter_whose_file_will_not_open_offers_no_unmute_and_keeps_the_choice():
    """#926's "no video" chapter: the player says InvalidMedia and nothing of the file plays. The
    control used to stay enabled saying "Audio on — click to mute (M)", and a toggle there wrote
    the run's choice over nothing. It now reads as a chapter with no sound, and comes back when a
    healthy chapter loads or a retry of the same file does."""
    from PySide6.QtMultimedia import QMediaPlayer
    s = QMediaPlayer.MediaStatus
    on, dead = (True, "Audio on — click to mute (M)"), (False, "This chapter has no sound")
    os.environ["PACER_NO_MEDIA"] = "1"
    VideoView._audio_on = True                      # un-muted on an earlier recording this run
    views = []
    try:
        views.append(_sourced_view(["/nonexistent/GX019011.MP4", "/nonexistent/GX029011.MP4"]))
        view = views[-1]
        assert _status(view, s.LoadedMedia, has_audio=True) == on
        _status(view, s.LoadingMedia, chapter=1)
        assert _status(view, s.InvalidMedia) == dead, \
            "a chapter whose file would not open still offers its sound"
        view.toggle_mute()                          # M reaches this with the button disabled
        assert VideoView._audio_on is True and not view.pane.is_muted(), \
            "a chapter whose file would not open changed the choice"
        _status(view, s.LoadingMedia, chapter=0)
        assert _status(view, s.LoadedMedia) == on, "a healthy chapter did not give the control back"
        _status(view, s.LoadingMedia, chapter=1)
        assert _status(view, s.InvalidMedia) == dead
        _status(view, s.LoadingMedia, chapter=1)    # the retry: a seek into it opens it again
        assert _status(view, s.LoadedMedia, has_audio=True) == on, \
            "the file came back and the control did not"

        views.append(_sourced_view(["/nonexistent/GX019012.MP4"]))
        _status(views[-1], s.LoadingMedia)
        assert _status(views[-1], s.InvalidMedia) == (False, "This recording has no sound")
        views[-1].toggle_mute()
        assert VideoView._audio_on is True, "a recording that would not open overwrote the choice"
    finally:
        VideoView._audio_on = False
        os.environ.pop("PACER_NO_MEDIA", None)
        for v in views:
            v.stop_all()
            v.deleteLater()
        _APP.processEvents()
    print("test_a_chapter_whose_file_will_not_open_offers_no_unmute_and_keeps_the_choice OK")


def test_the_control_follows_a_sound_track_reported_after_the_load():
    """The real player (software decode, measured for #936) reports `hasAudioChanged(True)` just
    BEFORE LoadedMedia. A backend that reports it AFTER left the control disabled until the next
    BufferedMedia; the pane now follows the change at once. Both orders, and a report made before
    the new file's load (the old file's, inside a switch) is not taken for the new one."""
    from PySide6.QtMultimedia import QMediaPlayer
    s = QMediaPlayer.MediaStatus
    on, silent = (True, "Audio on — click to mute (M)"), (False, "This chapter has no sound")
    os.environ["PACER_NO_MEDIA"] = "1"
    VideoView._audio_on = True
    views = []
    try:
        views.append(_sourced_view(["/nonexistent/GX019013.MP4", "/nonexistent/GX029013.MP4"]))
        view, player = views[-1], views[-1].pane.player
        # after: loaded without a track, then the track is found
        assert _status(view, s.LoadedMedia, has_audio=False) == silent
        player._has_audio = True
        player.hasAudioChanged.emit(True)
        assert _status(view, None) == on, "the sound found after the load left the control disabled"
        # before: inside a switch to chapter 2, the old file's False and the new file's True
        # arrive before its load; only the load's answer stands
        _status(view, None, chapter=1)
        player._has_audio = False
        player.hasAudioChanged.emit(False)
        assert _status(view, None) == on, "a report made before the load answered for the new file"
        _status(view, s.LoadingMedia)
        player._has_audio = True
        player.hasAudioChanged.emit(True)
        assert _status(view, s.LoadedMedia) == on
        player._has_audio = False
        player.hasAudioChanged.emit(False)          # the loaded file loses its track
        assert _status(view, None) == silent
        view.toggle_mute()
        assert VideoView._audio_on is True and not view.pane.is_muted(), \
            "a chapter with no sound changed the choice"
        # a True queued from an earlier file, delivered over this silent one: the player is asked
        player.hasAudioChanged.emit(True)
        assert _status(view, None) == silent, "a stale report turned the control on over silence"
        # chapter 2 -> 1 -> 2 again, 1 never loaded: chapter 2's reload has not landed, so a
        # report made meanwhile is not chapter 2's answer
        _status(view, None, chapter=0)
        _status(view, None, chapter=1)
        player._has_audio = True
        player.hasAudioChanged.emit(True)
        assert _status(view, None) == silent, "a report made during a reload answered for it"
        _status(view, s.LoadingMedia)
        assert _status(view, s.LoadedMedia) == on
    finally:
        VideoView._audio_on = False
        os.environ.pop("PACER_NO_MEDIA", None)
        for v in views:
            v.stop_all()
            v.deleteLater()
        _APP.processEvents()
    print("test_the_control_follows_a_sound_track_reported_after_the_load OK")


#: `self.player.positionChanged.connect(` (player_pane.py) and the bare `audio.volumeChanged.connect(`
#: of the LIFE-1 priming: the media objects the pane owns, by the names it gives them.
_CONNECT = re.compile(r"\b(player|audio)\.(\w+)\.connect\(")
_STAND_INS = {"player": player_pane._NullMediaPlayer, "audio": player_pane._NullAudioOutput}


def _signal_names(cls) -> set[str]:
    from PySide6.QtCore import QMetaMethod

    mo = cls.staticMetaObject
    return {bytes(mo.method(i).name().data()).decode() for i in range(mo.methodCount())
            if mo.method(i).methodType() == QMetaMethod.MethodType.Signal}


def _undeclared(source: str) -> list[str]:
    return [f"{obj}.{sig}" for obj, sig in _CONNECT.findall(source)
            if sig not in _signal_names(_STAND_INS[obj])]


def test_the_stand_ins_declare_every_signal_studio_connects():
    """Every `player.<sig>.connect` / `audio.<sig>.connect` in the top-level studio/*.py names a
    signal _NullMediaPlayer / _NullAudioOutput declares. Top level only: studio/dev/ holds probes
    that build their own QMediaPlayer (spike_video_sync connects errorOccurred), never a pane's.
    The plant: a connect to a signal no stand-in has is reported, a real one is not."""
    assert _undeclared("self.audio.bogusChanged.connect(self._x)\n") == ["audio.bogusChanged"]
    assert _undeclared("self.player.positionChanged.connect(self._on_position)\n") == []
    studio = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "studio")
    connects, missing = 0, []
    for path in sorted(glob.glob(os.path.join(studio, "*.py"))):
        with open(path, encoding="utf-8") as f:
            source = f.read()
        connects += len(_CONNECT.findall(source))
        missing += [f"{os.path.basename(path)}: {m}" for m in _undeclared(source)]
    # four player signals and the priming's one audio signal on 2026-09-29: fewer means the pattern
    # stopped seeing the pane's connects, and the check would pass by reading nothing
    assert connects >= 5, f"the scan found {connects} player/audio connects in studio/, expected >= 5"
    assert not missing, (
        "studio connects to a signal its _Null* stand-in does not declare, so wherever the stand-in "
        "replaces the real object (PACER_NO_MEDIA=1, CI's smoke, a test that swaps it in) that "
        "connect raises AttributeError — declare it on the _Null* class in studio/player_pane.py "
        "(it never fires):\n  " + "\n  ".join(missing))
    print(f"test_the_stand_ins_declare_every_signal_studio_connects OK ({connects} connects)")


if __name__ == "__main__":
    test_the_pane_resolves_its_audio_outputs_notify_overrides_on_the_gui_thread()
    test_an_unmute_carries_to_the_next_recording_opened_in_this_run()
    test_a_chapter_with_no_sound_offers_no_unmute_and_keeps_the_choice()
    test_a_chapter_whose_file_will_not_open_offers_no_unmute_and_keeps_the_choice()
    test_the_control_follows_a_sound_track_reported_after_the_load()
    test_the_stand_ins_declare_every_signal_studio_connects()
    print("test_player_audio: all OK")
