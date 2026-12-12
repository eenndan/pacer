"""Closing the window part-way through a video export is a stop: the batch starts no further file,
the file in flight ends exactly as the Cancel button ends it, and nothing modal is raised on the
closing window (`ExportController.stop_for_close`).

WHY. On 0.49.0 `StudioWindow.closeEvent` cancelled the WORKER but never the batch's own
`cancelled` flag, so when the file in flight ended, `on_done` went on to the next file. Measured with
the stand-in render: All laps x 3, the window closed while file 1 was at 100 % "writing the file"
(a write is never cut short), files 2 and 3 were then rendered and "exported 3 overlay videos" was
raised over the closed window; inside a real `app.exec()` file 2's worker was still running when
the event loop had already returned. A close while a file was written, or while file 2 rendered,
raised the finished or the stopped box after the window had gone.

The same apparatus as `test_export_overwrite_window.py`: the real `_run_video_export`, a real
`VideoExportWorker` on its own thread behind the real `dlg.exec()`, and the stand-in render that
waits for the worker's cancel flag. Only the close differs: `win.close()` (the window's own
closeEvent and drain) instead of the dialog's Cancel button, made once the stand-in says it is
waiting, so it lands on the file it is meant for; and Cancel clicked, then the window closed before
the worker has ended. Zero encodes.

Offscreen Qt, one window (closed and reused by each test). Run:
python tests/test_closing_the_window_stops_the_export.py
"""
import logging
import os
import sys
import tempfile
import threading
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ["PACER_NO_MEDIA"] = "1"

# test_export_overwrite_window imports test_export_gates, which diverts every store into a temp
# tree on import, before any window exists.
from PySide6.QtCore import QEventLoop, QTimer  # noqa: E402
from PySide6.QtWidgets import (  # noqa: E402
    QApplication,
    QMessageBox,
    QProgressDialog,
    QPushButton,
)
from test_export_gates import FakeSession, _window  # noqa: E402
from test_export_overwrite_window import (  # noqa: E402
    _LAP,
    _WAITING,
    EARLIER,
    NEW,
    _plant,
    _read,
    _renderer,
)

from studio import export_video as ev  # noqa: E402
from studio.app import APP_NAME  # noqa: E402

_WINDOW = []


def _the_window():
    """The one window this file opens (one window per process): each test closes it, and a closed,
    never-deleted StudioWindow runs the next export as before."""
    if not _WINDOW:
        _WINDOW.append(_window(FakeSession()))
    return _WINDOW[0]


class _Log(logging.Handler):
    """The export controller's session-log lines, as the log file would get them."""

    def __init__(self):
        super().__init__()
        self.lines = []

    def emit(self, record):
        self.lines.append(record.getMessage())


def _close_during(win, outs: list[str], ends: dict, cancel_first: bool = False) -> dict:
    """`outs` through the real `_run_video_export`, the window closed once the stand-in render
    waits (`ends` as `_renderer` reads it). `cancel_first`: the dialog's Cancel button is clicked
    first, and the window closed before the worker has ended (the stand-in holds the cancelled
    render until the close is under way, so its end is handled during or after the close, never
    before). Returns the boxes raised, how many renders began, how long the close took, the status
    line, and the export controller's log lines."""
    boxes, starts, closed, clicked = [], [], {}, []
    _WAITING.clear()
    release = threading.Event()
    base = _renderer(ends)

    class _Counted(base):
        def __init__(self, session, spec):
            starts.append(os.path.basename(spec.out_path))
            super().__init__(session, spec)

        def run(self, progress=None, cancel=None):
            if not cancel_first:
                return super().run(progress, cancel)
            # The cancel reaches the render only once the close has begun.
            return super().run(progress, lambda: cancel() and release.is_set())

    def _close():
        if not _WAITING.is_set() or closed:
            return
        if cancel_first and not clicked:
            dlg = QApplication.activeModalWidget()
            if isinstance(dlg, QProgressDialog) and dlg.isVisible():
                clicked.append(True)
                next(b for b in dlg.findChildren(QPushButton) if b.text() == "Cancel").click()
            return
        t0 = time.monotonic()
        closed["at"] = t0
        # Released and closed in one GUI-thread step: the worker's end is queued to this thread,
        # so it cannot be handled before the close below begins.
        release.set()
        win.close()                       # the window's own closeEvent, drain and all
        closed["took"] = time.monotonic() - t0

    log = _Log()
    logger = logging.getLogger("studio.export_controller")
    logger.addHandler(log)
    saved = (QMessageBox.exec, ev.probe_video_size, ev.free_bytes, logger.level)
    logger.setLevel(logging.INFO)
    QMessageBox.exec = lambda box, *_a, **_k: boxes.append(box.text()) or 0
    ev.probe_video_size = lambda _p: (320, 180, 30.0)
    ev.free_bytes = lambda _p, purgeable=True: None          # a volume that cannot be asked
    poll = QTimer()
    poll.timeout.connect(_close)
    if ends:
        poll.start(10)
    try:
        specs = [ev.ExportSpec(out_path=o, lap_id=i, t0=0.0, t1=1.0,
                               src_path="/nonexistent/GX010099.MP4") for i, o in enumerate(outs)]
        win.statusBar().clearMessage()
        win.exports._run_video_export(specs, 0, make_renderer=_Counted)
        # Whatever is still queued after the dialog came down runs here, as the dialog's own loop
        # would run it on main (where a next file then began on the closed window).
        loop = QEventLoop()
        until = QTimer()
        until.timeout.connect(lambda: win._video_worker is None and loop.quit())
        until.start(10)
        QTimer.singleShot(15_000, loop.quit)
        loop.exec()
        until.stop()
    finally:
        poll.stop()
        release.set()
        logger.removeHandler(log)
        QMessageBox.exec, ev.probe_video_size, ev.free_bytes, level = saved
        logger.setLevel(level)
    assert closed, "the window was never closed"
    assert not cancel_first or clicked, "the dialog's Cancel button was never clicked"
    assert win._video_worker is None, "the export never finished"
    return {"boxes": boxes, "starts": len(starts), "took": closed["took"],
            "status": win.statusBar().currentMessage(), "log": log.lines}


def _closed_quietly(seen: dict, td: str) -> None:
    """No box, no status line, and the session log's ONE close line, naming no path (the worker's
    own lines already name the file)."""
    assert seen["boxes"] == [] and seen["status"] == "", seen
    lines = [m for m in seen["log"] if "stopped by closing the window" in m]
    assert len(lines) == 1 and td not in lines[0] and os.sep not in lines[0], seen["log"]


def _disk(td: str) -> dict:
    """Every name in the folder, hidden temps included, and what each holds."""
    return {n: ("NEW" if _read(os.path.join(td, n)) == NEW
                else "EARLIER" if _read(os.path.join(td, n)) == EARLIER else "partial")
            for n in sorted(os.listdir(td))}


def test_closing_while_file_one_of_three_is_written_starts_nothing_more():
    """Closed at file 1's 100 % ("writing the file"): file 1 completes, as with Cancel, and is
    kept; files 2 and 3 never begin; no box; no temp left. FAILS ON MAIN: 3 renders began and
    "exported 3 overlay videos" was raised on the closed window."""
    win = _the_window()
    with tempfile.TemporaryDirectory() as td:
        outs = [os.path.join(td, _LAP.format(k)) for k in (1, 2, 3)]
        seen = _close_during(win, outs, {outs[0]: "write", outs[1]: "ok", outs[2]: "ok"})
        assert seen["starts"] == 1, seen
        _closed_quietly(seen, td)
        assert _disk(td) == {_LAP.format(1): "NEW"}, _disk(td)
        assert seen["took"] < 5.0, seen
    print(f"ok closed while file 1 of 3 is written: only lap 1, no box ({seen['took']:.3f} s)")


def test_closing_during_file_two_keeps_lap_one_and_lap_twos_earlier_copy():
    """Closed while file 2 renders, over an earlier export at every path and over none: lap 1 is
    the new file, lap 2 is its earlier copy (or absent), lap 3 never begins; no box. FAILS ON MAIN:
    the stopped box ("… stopped the export after 1 of 3 files …") came up on the closed window."""
    win = _the_window()
    for earlier in (True, False):
        with tempfile.TemporaryDirectory() as td:
            outs = [os.path.join(td, _LAP.format(k)) for k in (1, 2, 3)]
            for o in outs if earlier else ():
                _plant(o)
            seen = _close_during(win, outs, {outs[0]: "ok", outs[1]: "cancel", outs[2]: "ok"})
            assert seen["starts"] == 2, (earlier, seen)
            _closed_quietly(seen, td)
            want = ({_LAP.format(1): "NEW", _LAP.format(2): "EARLIER", _LAP.format(3): "EARLIER"}
                    if earlier else {_LAP.format(1): "NEW"})
            assert _disk(td) == want, (earlier, _disk(td))
            assert seen["took"] < 5.0, seen
    print(f"ok closed during file 2 of 3: lap 1 kept, lap 2 as it was ({seen['took']:.3f} s)")


def test_closing_during_a_single_file_is_its_cancel_and_raises_nothing():
    """One file (the overlay door, and the comparison door, which runs the same one-file queue
    with its own renderer): closed mid-render, nothing new on disk and the earlier file kept;
    closed while it is written, it completes and is kept. No box either way. FAILS ON MAIN: the
    close during the write raised "… exported lap 1 as an overlay video." on the closed window."""
    win = _the_window()
    with tempfile.TemporaryDirectory() as td:
        out = os.path.join(td, _LAP.format(1))
        _plant(out)
        seen = _close_during(win, [out], {out: "cancel"})
        assert seen["starts"] == 1, seen
        _closed_quietly(seen, td)
        assert _disk(td) == {_LAP.format(1): "EARLIER"}, _disk(td)
        seen = _close_during(win, [out], {out: "write"})
        assert seen["starts"] == 1, seen
        _closed_quietly(seen, td)
        assert _disk(td) == {_LAP.format(1): "NEW"}, _disk(td)
        assert seen["took"] < 5.0, seen
    print(f"ok a single file closed mid-render or mid-write: Cancel's disk, no box "
          f"({seen['took']:.3f} s)")


def test_cancel_then_close_before_the_worker_ends_leaves_cancels_files_and_no_box():
    """Cancel clicked, then the window closed before the worker has ended (the path a user can
    certainly reach: after Cancel the dialog is down and the window is no longer blocked). At file
    1's write of 3, and during file 2 of 3 over earlier exports: the same files as Cancel alone
    (`test_export_overwrite_window`), no box, no status line. FAILS ON MAIN: the stopped box ("…
    stopped the export after 1 of 3 files …") came up after the close."""
    win = _the_window()
    with tempfile.TemporaryDirectory() as td:
        outs = [os.path.join(td, _LAP.format(k)) for k in (1, 2, 3)]
        seen = _close_during(win, outs, {outs[0]: "write", outs[1]: "ok", outs[2]: "ok"},
                             cancel_first=True)
        assert seen["starts"] == 1, seen
        _closed_quietly(seen, td)
        assert _disk(td) == {_LAP.format(1): "NEW"}, _disk(td)
    with tempfile.TemporaryDirectory() as td:
        outs = [os.path.join(td, _LAP.format(k)) for k in (1, 2, 3)]
        for o in outs:
            _plant(o)
        seen = _close_during(win, outs, {outs[0]: "ok", outs[1]: "cancel", outs[2]: "ok"},
                             cancel_first=True)
        assert seen["starts"] == 2, seen
        _closed_quietly(seen, td)
        assert _disk(td) == {_LAP.format(1): "NEW", _LAP.format(2): "EARLIER",
                             _LAP.format(3): "EARLIER"}, _disk(td)
    print(f"ok Cancel, then the window closed: Cancel's files, no box ({seen['took']:.3f} s)")


def test_closing_with_no_export_running_is_unchanged():
    """No export running: the close stops nothing and an export after it runs and says it finished
    as before (this passes on main)."""
    win = _the_window()
    assert getattr(win.exports, "_video_batch", None) is None
    win.close()
    assert getattr(win, "_video_worker", None) is None
    assert getattr(win.exports, "_video_batch", None) is None
    with tempfile.TemporaryDirectory() as td:
        out = os.path.join(td, _LAP.format(1))
        boxes = []
        saved = (QMessageBox.exec, ev.probe_video_size, ev.free_bytes)
        QMessageBox.exec = lambda box, *_a, **_k: boxes.append(box.text()) or 0
        ev.probe_video_size = lambda _p: (320, 180, 30.0)
        ev.free_bytes = lambda _p, purgeable=True: None
        try:
            win.exports._run_video_export(
                [ev.ExportSpec(out_path=out, lap_id=0, t0=0.0, t1=1.0,
                               src_path="/nonexistent/GX010099.MP4")], 0,
                make_renderer=_renderer({out: "ok"}))
            loop = QEventLoop()
            until = QTimer()
            until.timeout.connect(lambda: win._video_worker is None and loop.quit())
            until.start(10)
            QTimer.singleShot(15_000, loop.quit)
            loop.exec()
            until.stop()
        finally:
            QMessageBox.exec, ev.probe_video_size, ev.free_bytes = saved
        assert len(boxes) == 1 and boxes[0].startswith(f"{APP_NAME} exported lap 1"), boxes
        assert _disk(td) == {_LAP.format(1): "NEW"}
        assert getattr(win.exports, "_video_batch", None) is None
    print("ok a close with no export running stops nothing; the next export is as before")


if __name__ == "__main__":
    test_closing_while_file_one_of_three_is_written_starts_nothing_more()
    test_closing_during_file_two_keeps_lap_one_and_lap_twos_earlier_copy()
    test_closing_during_a_single_file_is_its_cancel_and_raises_nothing()
    test_cancel_then_close_before_the_worker_ends_leaves_cancels_files_and_no_box()
    test_closing_with_no_export_running_is_unchanged()
    print("ALL OK")
