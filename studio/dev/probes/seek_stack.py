"""seek_stack: do quick ←/→ presses pile seeks up in the decoder, and would a seek gate help?
(cool/one-seek-at-a-time; the fact `docs/DECISIONS.md` section 34 left open.)

WHY. Only a slider DRAG keeps one seek in flight (`PlayerPane.seek_dragged`). A plain seek is sent
at once, so three quick ← / → presses send three seeks back to back. If the decoder finished each
one before starting the next, the last press's picture would arrive N seeks late on footage whose
paused seek takes 136-693 ms, and a gate (one seek in flight, the latest target held behind it)
would pay. If the decoder drops a seek superseded by a newer one, stacking costs nothing and a gate
only adds the in-flight seek's wait in front of the last one. The verdict and its numbers are
`studio/docs/refused-2026-09.md` §46.

WHAT IT DOES. A real `VideoView` over a real offscreen `QMediaPlayer` on the two-chapter synthetic
GoPro (`synth_gopro`, 59.94 fps, 320x180 H.264, no real footage), paused and shown. For N in
(1, 3, 5, 10) presses, forward and back, at a GAP of 0 ms (one `processEvents` between presses: a
burst), 5 ms (shorter than one seek here) and 60 ms (a key's auto-repeat): the time from the LAST
press to the frame of the last target reaching the video sink, the frames presented before it, the
seeks sent, and frames presented after it (none may be). The picture is read where it goes, the
sink's own `startTime`, never the player's claim about its position.

  main  each press is `VideoView.step(±1 s)`, the arrows' road on main: a plain seek per press;
  gate  each press is `PlayerPane.seek_dragged(heading ± 1 s)`: the drag's gate standing in for a
        general one (one seek in flight, the newest target held, sent when the in-flight frame
        presents) — what the gate would cost without building it.

Run each mode in both decode worlds (CI has no VideoToolbox):

    pixi run python -m studio.dev.probes.seek_stack main
    QT_FFMPEG_DECODING_HW_DEVICE_TYPES=none pixi run python -m studio.dev.probes.seek_stack main
    pixi run python -m studio.dev.probes.seek_stack gate
    pixi run python -m studio.dev.probes.seek_stack main RECORDING     # real footage, read only

ARGV CONTRACT: a mode, then optionally RECORDING, and nothing that names an output. Without
RECORDING the synthetic recording is written into ONE `TemporaryDirectory` under $TMPDIR and removed
on exit. RECORDING (a GoPro chapter-1 file) is an INPUT and only ever opened for reading: it is never
loaded as a Session (no timing-line sidecar, no library row, no cache), its one chapter-2 sibling is
found by NAME (GX01xxxx -> GX02xxxx in the same folder, stat-ed, never a directory listing), the
chapter durations come from `ffprobe` (reads), and the picture from the QMediaPlayer (reads). Both
files are tripwired on (size, mtime) and the probe fails if either moved. With no fitted clock the
pane's own map is the identity, as it is here. App-support is jailed before anything loads. One
player, closed at the end; 24 measurements per run.
"""
from __future__ import annotations

import os
import subprocess
import sys
import tempfile
import time

os.environ.pop("PACER_NO_MEDIA", None)          # the question is the real decoder's
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from studio.dev._jail import divert_app_support  # noqa: E402

_JAIL = divert_app_support("seek_stack_")

from PySide6.QtWidgets import QApplication  # noqa: E402

_APP = QApplication.instance() or QApplication([])

from studio import chapters, media_clock  # noqa: E402
from studio.dev import synth_gopro as sg  # noqa: E402
from studio.session import Session  # noqa: E402
from studio.video_view import VideoView  # noqa: E402

PRESSES = (1, 3, 5, 10)
GAPS_MS = (0, 5, 60)
GUARD_S = 10.0          # a hang guard only: every figure is a timestamp, never this bound
USAGE = "usage: python -m studio.dev.probes.seek_stack main|gate [RECORDING]"


def _pump(pred, guard_s: float) -> bool:
    end = time.monotonic() + guard_s
    while time.monotonic() < end:
        _APP.processEvents()
        if pred():
            return True
        time.sleep(0.002)
    return bool(pred())


def _footage(recording: str) -> chapters.ChapterMap:
    """RECORDING and its chapter-2 sibling (by name only) as a ChapterMap, read only."""
    first = os.path.abspath(recording)
    folder, name = os.path.split(first)
    paths = [first]
    if name[:4].upper() == "GX01":
        second = os.path.join(folder, name[:2] + "02" + name[4:])
        if os.path.isfile(second):
            paths.append(second)
    durations = [float(subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", p],
        check=True, capture_output=True, text=True).stdout.strip()) for p in paths]
    return chapters.ChapterMap(paths, durations)


def _stamps(paths) -> list[tuple[str, int, int]]:
    return [(p, os.stat(p).st_size, os.stat(p).st_mtime_ns) for p in paths]


def main(mode: str, recording: str | None = None) -> None:
    with tempfile.TemporaryDirectory(prefix="seek_stack_") as tmp:
        if recording is None:
            rec = sg.generate(os.path.join(tmp, "rec"), laps=3, chapters=2, frames_per_payload=60)
            cmap = Session.load_whole(rec.paths).chapters
            inputs: list[tuple[str, int, int]] = []
        else:
            cmap = _footage(recording)
            inputs = _stamps([c.path for c in cmap.chapters])
        clock = media_clock.clock_of(cmap)        # the pane's own map (PlayerPane._clock)
        view = VideoView(cmap)
        view.resize(640, 400)
        view.show()
        pane = view.pane
        frames: list[tuple[float, float]] = []      # (wall clock, global media s) per frame shown
        sink = pane.video.videoSink()
        sink.videoFrameChanged.connect(lambda f: f.isValid() and frames.append(
            (time.monotonic(), pane._offset() + f.startTime() / 1e6)))
        sent: list[int] = []
        real_set = pane.player.setPosition
        pane.player.setPosition = lambda ms: (sent.append(int(ms)), real_set(ms))
        ch0 = cmap.chapters[0]
        base = float(clock.to_telemetry(ch0.offset + 0.2 * ch0.duration))
        try:
            for gap in GAPS_MS:
                for n in PRESSES:
                    for sign in (1, -1):
                        start = base + (0.0 if sign > 0 else 12.0)
                        view.seek(start)
                        m0 = float(clock.to_media(start))
                        if not _pump(lambda m0=m0: frames and abs(frames[-1][1] - m0) < 0.05
                                     and pane._pending is None, GUARD_S):
                            raise SystemExit(f"the park at {start:.3f} s never showed")
                        _pump(lambda: False, 0.3)
                        period = pane.frame_period_s() or 1 / 59.94
                        frames.clear()
                        sent.clear()
                        t_last = 0.0
                        for i in range(n):
                            if mode == "gate":
                                pane.seek_dragged(start + sign * (i + 1))
                            else:
                                view.step(sign * 1.0)
                            t_last = time.monotonic()
                            if gap:
                                _pump(lambda: False, gap / 1000)
                            else:
                                _APP.processEvents()
                        # main: the last seek it SENT (a step counts from the reported position);
                        # gate: the last target, which may still be held behind the in-flight one.
                        m_want = (pane._offset() + sent[-1] / 1000.0 if mode == "main"
                                  else float(clock.to_media(start + sign * n)))

                        def final(m_want=m_want, period=period):
                            return next((i for i, (_w, m) in enumerate(frames)
                                         if abs(m - m_want) <= period + 1e-3), None)

                        _pump(lambda: final() is not None, GUARD_S)
                        _pump(lambda: False, 0.5)            # anything still to come?
                        k = final()
                        row = dict(mode=mode, gap_ms=gap, presses=n, dir=sign, seeks=len(sent),
                                   last_press_to_final_ms=(None if k is None else
                                                           round(1e3 * (frames[k][0] - t_last))),
                                   frames_before=len(frames) if k is None else k,
                                   frames_after=0 if k is None else len(frames) - k - 1)
                        print(row, flush=True)
        finally:
            pane.player.setPosition = real_set
            view.stop_all()
            view.close()
            view.deleteLater()
            _pump(lambda: False, 0.3)
            if inputs and _stamps([p for p, _s, _m in inputs]) != inputs:
                raise SystemExit("an input recording changed under the probe")
    world = ("software" if os.environ.get("QT_FFMPEG_DECODING_HW_DEVICE_TYPES") == "none"
             else "default")
    print(f"decode world: {world}, frame period {period * 1e3:.2f} ms")


if __name__ == "__main__":
    if len(sys.argv) not in (2, 3) or sys.argv[1] not in ("main", "gate"):
        raise SystemExit(USAGE)
    main(sys.argv[1], sys.argv[2] if len(sys.argv) == 3 else None)
