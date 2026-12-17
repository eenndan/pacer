"""The transport timecode under the video is the footage's own clock: what `_transport_readout`'s
docstring always said it was ("the media position, and only that").

WHY. The readout printed the playhead's `t`, a TELEMETRY time. Those were the same clock when the
readout was written (June 2026), but since the GPS-lag correction (#320) the media position and the
telemetry time differ by the measured lag plus the two clocks' drift. Measured on the published demo
with the real software-decode player: the first frame read 0:00.411, the frame whose burned-in clock
says 00:12:16.336 (player 736 351 ms) read 12:16.740, offsets ran +399 to +417 ms, and the end of
the 12:19.739 file read 12:20.128. Now it prints `Session.media_time(t)` (the picture map every seek
takes), so it reads 0:00.000, 12:16.351 and 12:19.739 on those frames, within one frame of the
burned clock at all five positions measured.

What is pinned, on a THREE-chapter synthetic recording (lag measured and installed, as on a
HERO13), driving the real window's own position path (`PlayerPane._on_position`, fake player):
  * the first frame reads 0:00.000, not the lag;
  * every position reads its media position, the chapter offset plus the local one, and across
    each seam it runs on with no step: the last frame of one chapter, then the first of the next;
  * the last frame of the recording reads the recording's total length (the chapters' summed
    durations);
  * only the PRINTED text moved: the playhead's own time (`applied_t`) stays the telemetry time,
    the lag ahead of the footage.

Run: QT_QPA_PLATFORM=offscreen python tests/test_transport_reads_the_footage_clock.py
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

from studio._signal import fmt_time  # noqa: E402

_APP = themed_app()
_FRAME_S = 1001 / 30000          # the synthetic picture's 29.97 fps


def _seconds(text: str) -> float:
    """A printed `fmt_time` ("12:16.351", "1:02:03.000") back to seconds."""
    total = 0.0
    for part in text.split(":"):
        total = total * 60 + float(part)
    return total


def _reads(win, chapter: int, local_s: float) -> tuple[str, float]:
    """Report the frame at `local_s` into `chapter` through the pane's own position slot, let the
    window's tick apply it, and return (the transport text, the playhead's applied time)."""
    pane = win.view.video.pane
    # The fake player never finishes a chapter switch, so its gates are opened by hand: this pane
    # IS showing `chapter`, as the real player would be once its file had loaded.
    pane._current_chapter, pane._reopening, pane._unopened = chapter, False, None
    pane._on_position(round(local_s * 1000))
    settle(0.08)
    return win.view.video.readout.text(), float(win.view._playback.applied_t)


def test_the_timecode_is_the_footage_position_across_seams_to_the_end():
    from studio.app import StudioWindow
    from studio.dev import synth_gopro as sg
    with tempfile.TemporaryDirectory(prefix="transport_clock_") as d:
        rec = sg.generate(os.path.join(d, "rec"), laps=6, chapters=3)
        win = StudioWindow([])
        win.resize(1440, 900)
        win.show()
        done = {"v": False}
        win.loadFinished.connect(lambda: done.__setitem__("v", True))
        win._open_recordings([rec.paths[0]])
        try:
            pump_until(lambda: done["v"], 120, "the synthetic recording to load")
            settle(0.3)
            s = win.session
            lag = s.media_clock.gps_lag
            assert lag > 0.3, f"no GPS lag installed ({s.media_clock}): nothing to tell apart"
            chs = s.chapters.chapters
            assert len(chs) == 3, chs
            text, applied = _reads(win, 0, 0.0)
            assert text == "0:00.000", f"the first frame reads {text}"
            assert applied > 0.3, ("the playhead itself must stay on the telemetry clock", applied)
            seen = []
            for i, ch in enumerate(chs):
                # the first frame, the middle, and the last frame of every chapter
                for local in (0.0, round(ch.duration / 2, 3), round(ch.duration - _FRAME_S, 3)):
                    text, applied = _reads(win, i, local)
                    want = fmt_time(ch.offset + local)
                    assert text == want, (i, local, text, want)
                    seen.append(_seconds(text))
            # Across each seam the clock runs on by one frame: chapter i's last, i+1's first.
            for i in range(len(chs) - 1):
                step = seen[3 * i + 3] - seen[3 * i + 2]
                assert abs(step - _FRAME_S) < 0.002, (f"seam {i + 1}", step)
            total = chs[-1].offset + chs[-1].duration
            text, _ = _reads(win, len(chs) - 1, chs[-1].duration)
            assert text == fmt_time(total), (text, fmt_time(total))
        finally:
            win.close()
            win.deleteLater()
            _APP.processEvents()
    print(f"ok the transport timecode: 0:00.000 on the first frame, on across "
          f"{len(chs) - 1} seams, {fmt_time(total)} at the end (lag {lag:.3f} s left on the "
          f"playhead)")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} TRANSPORT CLOCK TESTS PASSED")
