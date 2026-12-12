"""Exporting over an earlier export, through the REAL progress dialog: a failure or a Cancel keeps
the earlier file and says so; a complete render replaces it (`VideoExportWorker.keeps_earlier`).

WHY. On 0.48.0 an overlay export over the previous export of the same lap that failed, or was
cancelled, removed the earlier file — and the box ("…couldn't finish the overlay video. The encoder
stopped partway through.") and the status ("video export cancelled") said nothing about it.

WHAT THE OLD CANCEL TESTS COVERED. Every cancel test before this file stood a fake in for the
worker (`_FakeVideoWorker`, which only counts `cancel()` calls) and pressed Cancel by calling
`QProgressDialog.cancel()` — which hides the dialog but does NOT emit `canceled`, so each also
emitted `canceled` by hand. None ran the real worker's cancel path or looked at the disk.
Here the real `ExportController._run_video_export` runs a real `VideoExportWorker` on its own
thread behind the real `dlg.exec()`, and Cancel is the dialog's own button, clicked: the render
stops only because that click reached the worker's flag. Only the render itself (a stand-in that
writes part of a file, as ffmpeg does) and the result boxes' `exec` are stood in for.

Offscreen Qt, one window. Run: python tests/test_export_overwrite_window.py
"""
import errno
import os
import sys
import tempfile
import time
from types import SimpleNamespace

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ["PACER_NO_MEDIA"] = "1"

# test_export_gates diverts every store into a temp tree on import, before any window exists.
from PySide6.QtCore import QEventLoop, QTimer  # noqa: E402
from PySide6.QtWidgets import QApplication, QMessageBox, QProgressDialog, QPushButton  # noqa: E402
from test_export_gates import FakeSession, _window  # noqa: E402

from studio import _jsonstore  # noqa: E402
from studio import export_video as ev  # noqa: E402
from studio.app import APP_NAME  # noqa: E402

EARLIER = b"the earlier export of this lap" * 100
NEW = b"the complete new render" * 50


def _renderer(ends: dict):
    """A render that writes part of its file as ffmpeg does, then ends as `ends[out]` says:
    "fail", "ok", or "cancel" — which reports a frame and then runs until the worker's cancel
    flag is up (the flag only the dialog's button sets), giving up after 10 s."""

    class _Render:
        def __init__(self, _session, spec):
            self._spec = spec
            # The destination this temp stands for: the worker hands the render a sibling temp.
            name = os.path.basename(spec.out_path)
            self._end = next(e for dest, e in ends.items()
                             if name == os.path.basename(dest)
                             or name.startswith(f".{os.path.basename(dest)}."))

        def run(self, progress=None, cancel=None):
            with open(self._spec.out_path, "wb") as f:
                f.write(NEW if self._end == "ok" else NEW[:40])
            if self._end == "fail":
                raise RuntimeError("ffmpeg encode failed (libx264, rc=228): File too large")
            if self._end == "cancel":
                progress(1, 100)
                for _ in range(1000):
                    if cancel():
                        raise ev.CancelledError("export cancelled")
                    time.sleep(0.01)
                raise RuntimeError("the Cancel click never reached the worker")
            progress(100, 100)
            return SimpleNamespace(path=self._spec.out_path, frames=100, sync=None, notes=())

    return _Render


def _export(win, outs: list[str], ends: dict) -> dict:
    """`outs` through the real `_run_video_export`; returns the boxes and the status line."""
    boxes, clicked = [], []

    def _click_cancel():
        dlg = QApplication.activeModalWidget()
        if isinstance(dlg, QProgressDialog) and dlg.isVisible() and dlg.value() >= 1 and not clicked:
            button = next(b for b in dlg.findChildren(QPushButton) if b.text() == "Cancel")
            clicked.append(True)
            button.click()                          # the user's click: emits canceled()

    saved = (QMessageBox.exec, ev.probe_video_size, ev.free_bytes)
    QMessageBox.exec = lambda box, *_a, **_k: boxes.append(box.text()) or 0
    ev.probe_video_size = lambda _p: (320, 180, 30.0)
    ev.free_bytes = lambda _p, purgeable=True: None          # a volume that cannot be asked
    # The Cancel click is the user's, so it is made only where a render is MEANT to be cancelled.
    # It used to poll in every call, clicking Cancel on any progress dialog at 1 % or more: in a
    # batch the dialog shows 100 % for file 1 until the worker's done signal arrives, and on a slow
    # runner the poll landed in that gap — the batch was cancelled after file 1, file 2's failure
    # never ran, and only lap 1's done box was seen (CI on #843; reproduced on main by holding the
    # stand-in render 0.3 s at 100 %).
    poll = QTimer()
    poll.timeout.connect(_click_cancel)
    if "cancel" in ends.values():
        poll.start(10)
    try:
        specs = [ev.ExportSpec(out_path=o, lap_id=i, t0=0.0, t1=1.0,
                               src_path="/nonexistent/GX010099.MP4") for i, o in enumerate(outs)]
        win.statusBar().clearMessage()
        win.exports._run_video_export(specs, 0, make_renderer=_renderer(ends))
        # A Cancel hides the dialog and returns from exec() while the worker is still stopping:
        # spin events until its completion has run, as the app's own loop does.
        loop = QEventLoop()
        until = QTimer()
        until.timeout.connect(lambda: win._video_worker is None and loop.quit())
        until.start(10)
        QTimer.singleShot(15_000, loop.quit)
        loop.exec()
        until.stop()
    finally:
        poll.stop()
        QMessageBox.exec, ev.probe_video_size, ev.free_bytes = saved
    assert win._video_worker is None, "the export never finished"
    return {"boxes": boxes, "status": win.statusBar().currentMessage(), "clicked": bool(clicked)}


_WINDOW = []


def _the_window():
    """The one window this file opens (one window per process), reused by every test."""
    if not _WINDOW:
        _WINDOW.append(_window(FakeSession()))
    return _WINDOW[0]


def _plant(path: str) -> bytes:
    with open(path, "wb") as f:
        f.write(EARLIER)
    return EARLIER


def _read(path: str) -> bytes:
    with open(path, "rb") as f:
        return f.read()


def test_a_failed_export_over_an_earlier_one_keeps_it_and_says_so():
    """FAILS ON MAIN: the earlier file was removed and the box said nothing about it."""
    win = _the_window()
    with tempfile.TemporaryDirectory() as td:
        out = os.path.join(td, "GX010099_lap1_overlay.mp4")
        _plant(out)
        seen = _export(win, [out], {out: "fail"})
        assert _read(out) == EARLIER and os.listdir(td) == ["GX010099_lap1_overlay.mp4"]
        assert len(seen["boxes"]) == 1, seen
        assert seen["boxes"][0].startswith(
            f"{APP_NAME} couldn't finish the overlay video. The earlier GX010099_lap1_overlay.mp4 "
            "was kept as it was.\n\nThe encoder stopped partway through."), seen["boxes"]
    print("ok a failed export keeps the earlier file and says so")


def test_cancel_clicked_over_an_earlier_export_keeps_it_and_the_status_says_so():
    """FAILS ON MAIN: the earlier file was removed and the status read "video export cancelled"."""
    win = _the_window()
    with tempfile.TemporaryDirectory() as td:
        out = os.path.join(td, "GX010099_lap1_overlay.mp4")
        _plant(out)
        seen = _export(win, [out], {out: "cancel"})
        assert seen["clicked"], "the dialog's Cancel button was never clicked"
        assert _read(out) == EARLIER and os.listdir(td) == ["GX010099_lap1_overlay.mp4"]
        assert seen["boxes"] == [], seen
        assert seen["status"] == ("video export cancelled — the earlier "
                                  "GX010099_lap1_overlay.mp4 was kept as it was"), seen["status"]
        # With nothing there before, the wording is today's.
        fresh = os.path.join(td, "GX010099_lap2_overlay.mp4")
        seen = _export(win, [fresh], {fresh: "cancel"})
        assert seen["status"] == "video export cancelled", seen["status"]
        assert os.listdir(td) == ["GX010099_lap1_overlay.mp4"], os.listdir(td)
    print("ok Cancel clicked keeps the earlier file, and the status says so")


def test_a_complete_export_over_an_earlier_one_replaces_it():
    """Success is unchanged: the new file at the chosen path, the finished box, "exported …"."""
    win = _the_window()
    with tempfile.TemporaryDirectory() as td:
        out = os.path.join(td, "GX010099_lap1_overlay.mp4")
        _plant(out)
        seen = _export(win, [out], {out: "ok"})
        assert _read(out) == NEW and os.listdir(td) == ["GX010099_lap1_overlay.mp4"]
        assert len(seen["boxes"]) == 1 and "GX010099_lap1_overlay.mp4" in seen["boxes"][0], seen
        assert seen["status"] == "exported GX010099_lap1_overlay.mp4", seen["status"]
    print("ok a complete export replaces the earlier file")


def test_a_failed_first_export_leaves_nothing_and_claims_nothing_was_kept():
    """A new file that fails leaves an empty folder, and the box keeps today's words."""
    win = _the_window()
    with tempfile.TemporaryDirectory() as td:
        out = os.path.join(td, "GX010099_lap1_overlay.mp4")
        seen = _export(win, [out], {out: "fail"})
        assert os.listdir(td) == [], os.listdir(td)
        assert seen["boxes"][0].startswith(
            f"{APP_NAME} couldn't finish the overlay video.\n\nThe encoder stopped"), seen["boxes"]
    print("ok a failed first export leaves nothing")


def test_a_batch_failing_at_file_two_replaced_file_one_and_kept_the_rest():
    """N files, file k fails: the files before k are complete and replaced, file k's earlier export
    is kept (and named), the files after it are never started and stay as they were. FAILS ON
    MAIN: file 2's earlier export was removed."""
    win = _the_window()
    with tempfile.TemporaryDirectory() as td:
        outs = [os.path.join(td, f"GX010099_lap{n}_overlay.mp4") for n in (1, 2, 3)]
        for o in outs:
            _plant(o)
        seen = _export(win, outs, {outs[0]: "ok", outs[1]: "fail", outs[2]: "ok"})
        assert not seen["clicked"], "Cancel was clicked in a batch no one cancelled"
        assert [_read(o) for o in outs] == [NEW, EARLIER, EARLIER]
        assert sorted(os.listdir(td)) == sorted(os.path.basename(o) for o in outs)
        assert len(seen["boxes"]) == 1 and \
            "The earlier GX010099_lap2_overlay.mp4 was kept as it was." in seen["boxes"][0], seen
    print("ok a batch failing at file 2: file 1 replaced, files 2 and 3 kept")


def test_a_finished_render_that_cannot_be_placed_says_where_it_is():
    """The rename refused (a folder that lets a file be written but not replaced) and the in-place
    write then stopping part-way: the box says the render FINISHED, could not be saved, the earlier
    file is gone, and where the finished render is — not "the encoder stopped", and no "kept"."""
    win = _the_window()
    real_replace, real_copy = os.replace, _jsonstore.shutil.copyfileobj

    def replace(src, dst):
        if ".part" in os.path.basename(src):
            raise PermissionError(errno.EACCES, "Permission denied")
        return real_replace(src, dst)

    def half(src, dst, *_a):
        dst.write(src.read(10))
        raise OSError(errno.ENOSPC, "No space left on device")

    with tempfile.TemporaryDirectory() as td:
        out = os.path.join(td, "GX010099_lap1_overlay.mp4")
        _plant(out)
        os.replace, _jsonstore.shutil.copyfileobj = replace, half
        try:
            seen = _export(win, [out], {out: "ok"})
        finally:
            os.replace, _jsonstore.shutil.copyfileobj = real_replace, real_copy
        temps = [n for n in os.listdir(td) if n.startswith(".GX010099_lap1_overlay.mp4.")]
        assert len(temps) == 1 and _read(os.path.join(td, temps[0])) == NEW, os.listdir(td)
        body = seen["boxes"][0]
        assert body.startswith(f"{APP_NAME} couldn't save the overlay video.\n\nThe render "
                               "finished, but writing it into GX010099_lap1_overlay.mp4 stopped "
                               "part-way"), body
        assert temps[0] in body and "kept" not in body and "encoder" not in body, body
    print("ok a finished render that cannot be placed says where it is")


if __name__ == "__main__":
    test_a_failed_export_over_an_earlier_one_keeps_it_and_says_so()
    test_cancel_clicked_over_an_earlier_export_keeps_it_and_the_status_says_so()
    test_a_complete_export_over_an_earlier_one_replaces_it()
    test_a_failed_first_export_leaves_nothing_and_claims_nothing_was_kept()
    test_a_batch_failing_at_file_two_replaced_file_one_and_kept_the_rest()
    test_a_finished_render_that_cannot_be_placed_says_where_it_is()
    print("ALL OK")
