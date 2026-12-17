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

A BATCH THAT ENDS EARLY (`studio/export_outcome.py`). On 0.49.0 a Cancel that reached file 1 of 3
while it was being written finished file 1 and said "exported lap 1 as an overlay video", nothing
about files 2 and 3; a failure at file 2 of 3 named only file 2. The tests below drive both through
the same real dialog, and pin that a single file and a Cancel at the LAST file's write keep main's
words.

Offscreen Qt, one window. Run: python tests/test_export_overwrite_window.py
"""
import errno
import os
import sys
import tempfile
import threading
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
from studio import export_outcome as eo  # noqa: E402
from studio import export_video as ev  # noqa: E402
from studio.app import APP_NAME  # noqa: E402
from studio.export_controller import ExportController  # noqa: E402

EARLIER = b"the earlier export of this lap" * 100
NEW = b"the complete new render" * 50
# Set by the stand-in render once it waits for the Cancel click, so the click lands on the file it
# is meant for and never in another file's gap between its 100 % and its done signal.
_WAITING = threading.Event()
_NOTE = "Corner cards were left out: the frame is too small for them."


def _renderer(ends: dict):
    """A render that writes part of its file as ffmpeg does, then ends as `ends[out]` says:
    "fail", "ok", "note" (ok, with `_NOTE` in its result), or "cancel" — which reports a frame and then runs until the worker's cancel
    flag is up (the flag only the dialog's button sets), giving up after 10 s — or "write", the
    real renderer's last moment: every frame reported (the dialog reads "all 100 frames rendered ·
    writing the file") and the Cancel arriving while the file is written, which a real render does
    not cut short (`Renderer._finish` sets `_done` first): it waits for the flag, then completes."""

    class _Render:
        def __init__(self, _session, spec):
            self._spec = spec
            # The destination this temp stands for: the worker hands the render a sibling temp.
            name = os.path.basename(spec.out_path)
            self._end = next(e for dest, e in ends.items()
                             if name == os.path.basename(dest)
                             or name.startswith(f".{os.path.basename(dest)}."))

        def run(self, progress=None, cancel=None):
            # A PNG sequence's path is a (staged) folder its frames go into.
            png = getattr(self._spec, "is_png_sequence", False)
            path = (os.path.join(self._spec.out_path, "overlay_000001.png") if png
                    else self._spec.out_path)
            with open(path, "wb") as f:
                f.write(NEW if self._end in ("ok", "note", "write") else NEW[:40])
            if self._end == "fail":
                raise RuntimeError("ffmpeg encode failed (libx264, rc=228): File too large")
            if self._end in ("cancel", "write"):
                progress(100 if self._end == "write" else 1, 100)
                _WAITING.set()
                for _ in range(1000):
                    if cancel():
                        if self._end == "cancel":
                            raise ev.CancelledError("export cancelled")
                        break
                    time.sleep(0.01)
                else:
                    raise RuntimeError("the Cancel click never reached the worker")
            progress(100, 100)
            # "note": an asked-for extra that sat this render out, as `RenderResult.notes` says it.
            return SimpleNamespace(path=self._spec.out_path, frames=100, sync=None,
                                   notes=(_NOTE,) if self._end == "note" else ())

    return _Render


def _export(win, outs: list[str], ends: dict, config=None) -> dict:
    """`outs` through the real `_run_video_export`; returns the boxes and the status line.
    `config`: every spec's `OverlayConfig` (a PNG sequence's), else the default."""
    boxes, clicked = [], []
    _WAITING.clear()

    def _click_cancel():
        dlg = QApplication.activeModalWidget()
        if (isinstance(dlg, QProgressDialog) and dlg.isVisible() and _WAITING.is_set()
                and not clicked):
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
    if {"cancel", "write"} & set(ends.values()):
        poll.start(10)
    try:
        extra = {} if config is None else {"config": config}
        specs = [ev.ExportSpec(out_path=o, lap_id=i, t0=0.0, t1=1.0, **extra,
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


# ====================== a batch that ends early says what finished, what it was on, what never began
_LAP = "GX010099_lap{}_overlay.mp4"


def _batch(td: str, n: int = 3, earlier: bool = False) -> list[str]:
    outs = [os.path.join(td, _LAP.format(k)) for k in range(1, n + 1)]
    for o in outs if earlier else ():
        _plant(o)
    return outs


def test_cancel_while_file_one_of_three_is_written_is_a_stopped_batch():
    """Cancel at file 1's 100 % ("writing the file"): the write is not cut short, so file 1 is
    complete — and the batch stopped. FAILS ON MAIN: the done box, "exported lap 1 as an overlay
    video", and the status "exported GX010099_lap1_overlay.mp4", nothing about files 2 and 3."""
    win = _the_window()
    for earlier, rest in ((False, "2 files were not started."),
                          (True, "2 files were not started; the earlier files under those names "
                                 "are unchanged.")):
        with tempfile.TemporaryDirectory() as td:
            outs = _batch(td, earlier=earlier)
            seen = _export(win, outs, {outs[0]: "write", outs[1]: "ok", outs[2]: "ok"})
            assert seen["clicked"], "the dialog's Cancel button was never clicked"
            # On disk: file 1 new and whole, files 2 and 3 never begun (main's disk, unchanged).
            assert [_read(o) if os.path.exists(o) else None for o in outs] == (
                [NEW, EARLIER, EARLIER] if earlier else [NEW, None, None])
            assert seen["boxes"] == [
                f"{APP_NAME} stopped the export after 1 of 3 files. The finished file was kept:"
                f"\n\n{_LAP.format(1)}\n\n{td}\n\n"
                f"{_LAP.format(1)} was finished before the stop reached it.\n\n{rest}"], seen
            assert seen["status"] == "video export cancelled — kept 1 finished file", seen
    print("ok Cancel while file 1 of 3 is written: a stopped batch, its rest not started")


def test_cancel_during_file_two_adds_what_was_never_begun():
    """EXP-9's box, unchanged up to what it already said, gains the file it never began. FAILS ON
    MAIN: the box stopped at the kept file and said nothing about file 3."""
    win = _the_window()
    with tempfile.TemporaryDirectory() as td:
        outs = _batch(td, earlier=True)
        seen = _export(win, outs, {outs[0]: "ok", outs[1]: "cancel", outs[2]: "ok"})
        assert [_read(o) for o in outs] == [NEW, EARLIER, EARLIER]
        assert seen["boxes"] == [
            f"{APP_NAME} stopped the export after 1 of 3 files. The finished file was kept:\n\n"
            f"{_LAP.format(1)}\n\n{td}\n\nThe earlier {_LAP.format(2)} was kept as it was.\n\n"
            "1 file was not started; the earlier file under that name is unchanged."], seen
        assert seen["status"] == "video export cancelled — kept 1 finished file", seen
    print("ok Cancel during file 2 of 3 names what it kept and what it never began")


def test_a_batch_failing_at_file_two_says_what_finished_and_what_was_not_started():
    """File 2 of 3 fails: the box keeps a single file's first sentence and reason, then says where
    the batch stopped, the finished file and the one never begun; the status line says it too.
    FAILS ON MAIN: the box named only file 2's kept copy (with no earlier file, no file at all),
    and the status line was empty."""
    win = _the_window()
    reason = win.exports._export_failure_message(
        "ffmpeg encode failed (libx264, rc=228): File too large", "x.mp4")
    for earlier, kept, rest in (
            (True, f" The earlier {_LAP.format(2)} was kept as it was.",
             "1 file was not started; the earlier file under that name is unchanged."),
            (False, "", "1 file was not started.")):
        with tempfile.TemporaryDirectory() as td:
            outs = _batch(td, earlier=earlier)
            seen = _export(win, outs, {outs[0]: "ok", outs[1]: "fail", outs[2]: "ok"})
            assert seen["boxes"] == [
                f"{APP_NAME} couldn't finish the overlay video.{kept}\n\n{reason}\n\n"
                f"The export stopped at file 2 of 3. The finished file was kept:\n\n"
                f"{_LAP.format(1)}\n\n{td}\n\n{rest}"], seen
            assert seen["status"] == ("video export stopped at file 2 of 3 — kept 1 finished "
                                      "file"), seen["status"]
    print("ok a batch failing at file 2 of 3 says what finished and what was not started")


def test_cancel_at_the_last_files_write_is_simply_too_late():
    """Cancel while the LAST file is written: everything asked for exists, so the done box is the
    truth — main's words, pinned (this passes on main)."""
    win = _the_window()
    with tempfile.TemporaryDirectory() as td:
        outs = _batch(td, n=2)
        seen = _export(win, outs, {outs[0]: "ok", outs[1]: "write"})
        assert seen["clicked"] and [_read(o) for o in outs] == [NEW, NEW]
        assert seen["boxes"] == [f"{APP_NAME} exported 2 overlay videos.\n\n{td}"], seen
        assert seen["status"] == "exported 2 overlay videos", seen["status"]
    print("ok Cancel at the last file's write: the done box, as on main")


def test_a_single_file_keeps_mains_words_in_every_outcome():
    """One file never reaches the batch words: finished (also when the Cancel came while it was
    written), failed with and without an earlier file, cancelled with and without one — main's
    box and status, byte for byte (this passes on main)."""
    win = _the_window()
    reason = win.exports._export_failure_message(
        "ffmpeg encode failed (libx264, rc=228): File too large", "x.mp4")
    with tempfile.TemporaryDirectory() as td:
        out = os.path.join(td, _LAP.format(1))
        done = (f"{APP_NAME} exported lap 1 as an overlay video.\n\n{_LAP.format(1)}\n{td}",
                f"exported {_LAP.format(1)}")
        for end in ("ok", "write"):
            seen = _export(win, [out], {out: end})
            assert (seen["boxes"], seen["status"]) == ([done[0]], done[1]), (end, seen)
        seen = _export(win, [out], {out: "fail"})              # an earlier file (the one above)
        assert seen["boxes"] == [f"{APP_NAME} couldn't finish the overlay video. The earlier "
                                 f"{_LAP.format(1)} was kept as it was.\n\n{reason}"], seen
        assert seen["status"] == "", seen["status"]
        seen = _export(win, [out], {out: "cancel"})
        assert seen["boxes"] == [] and seen["status"] == (
            f"video export cancelled — the earlier {_LAP.format(1)} was kept as it was"), seen
        os.remove(out)
        seen = _export(win, [out], {out: "fail"})
        assert seen["boxes"] == [f"{APP_NAME} couldn't finish the overlay video.\n\n{reason}"]
        assert seen["status"] == "", seen["status"]
        seen = _export(win, [out], {out: "cancel"})
        assert seen["boxes"] == [] and seen["status"] == "video export cancelled", seen
    print("ok a single file keeps main's words in every outcome")


def test_declining_the_provisional_question_says_nothing_was_started():
    """No at the provisional-timing question, on the overlay door and the comparison door: nothing
    was rendered and nothing replaced, and the status says so — "cancelled" is kept for a render
    that was stopped. FAILS ON MAIN: both said "video export cancelled"."""
    win = _the_window()
    with tempfile.TemporaryDirectory() as td:
        src = os.path.join(td, "GX010099.MP4")
        open(src, "wb").close()
        saved = (win._paths, ev.ffmpeg_available, ExportController.compare_pair)
        win._paths = [src]
        win._share_card_blocked = lambda: True
        win._confirm_provisional_video = lambda: False
        ev.ffmpeg_available = lambda: True
        ExportController.compare_pair = lambda _self: (0, 1, None, False)
        try:
            for door in (win.exports.export_overlay_video, win.exports.export_compare_video):
                win.statusBar().clearMessage()
                door()
                assert win.statusBar().currentMessage() == (
                    "video export not started — nothing was replaced"), (door, win.statusBar()
                                                                         .currentMessage())
        finally:
            win._paths, ev.ffmpeg_available, ExportController.compare_pair = saved
            del win._share_card_blocked, win._confirm_provisional_video
    print("ok declining the provisional question: not started, nothing replaced")


def test_the_words_table():
    """`export_outcome`, Qt-free: (N, finished, the file in flight, not started, earlier present)
    → the box and the status line, every row of the table."""
    folder = "/f"
    one, two = ["a.mp4"], ["a.mp4", "b.mp4"]
    five = [f"{c}.mp4" for c in "abcde"]
    rows = [
        # (total, finished, outcome, in flight, not started, earlier) -> body
        ((3, one, eo.FINISHED, "a.mp4", 2, 0),
         "P stopped the export after 1 of 3 files. The finished file was kept:\n\na.mp4\n\n/f\n\n"
         "a.mp4 was finished before the stop reached it.\n\n2 files were not started."),
        ((3, one, eo.KEPT, "b.mp4", 1, 1),
         "P stopped the export after 1 of 3 files. The finished file was kept:\n\na.mp4\n\n/f\n\n"
         "The earlier b.mp4 was kept as it was.\n\n"
         "1 file was not started; the earlier file under that name is unchanged."),
        ((3, two, eo.NOTHING, "c.mp4", 0, 0),
         "P stopped the export after 2 of 3 files. The finished files were kept:\n\na.mp4\nb.mp4"
         "\n\n/f"),
        ((9, five, eo.NOTHING, "f.mp4", 3, 2),
         "P stopped the export after 5 of 9 files. The finished files were kept:\n\na.mp4\nb.mp4\n"
         "c.mp4\n… and 2 more\n\n/f\n\n"
         "3 files were not started; the earlier files under 2 of those names are unchanged."),
        ((5, two, eo.NOTHING, "c.mp4", 2, 1),
         "P stopped the export after 2 of 5 files. The finished files were kept:\n\na.mp4\nb.mp4"
         "\n\n/f\n\n2 files were not started; the earlier file under 1 of those names is "
         "unchanged."),
    ]
    for (total, fin, outcome, flight, rest, earlier), body in rows:
        got = eo.stopped_batch("P", total, fin, folder, outcome, flight, False, rest, earlier)
        assert got == (body, f"video export cancelled — kept {len(fin)} finished "
                             f"{'file' if len(fin) == 1 else 'files'}"), got
    assert eo.in_flight_sentence(eo.KEPT, "lap1_png", png=True) == (
        "The earlier frames in lap1_png were kept as they were.")
    assert eo.failed_batch(1, 3, [], folder, 2, 2) == (
        "The export stopped at file 1 of 3.\n\n2 files were not started; the earlier files under "
        "those names are unchanged.", "video export stopped at file 1 of 3")
    assert eo.failed_batch(3, 3, two, folder, 0, 0) == (
        "The export stopped at file 3 of 3. The finished files were kept:\n\na.mp4\nb.mp4\n\n/f",
        "video export stopped at file 3 of 3 — kept 2 finished files")
    # A PNG batch says "frame folder" throughout, the Replace question's noun.
    assert eo.stopped_batch("P", 3, ["a_png"], folder, eo.KEPT, "b_png", True, 1, 1) == (
        "P stopped the export after 1 of 3 frame folders. The finished frame folder was kept:\n\n"
        "a_png\n\n/f\n\nThe earlier frames in b_png were kept as they were.\n\n1 frame folder was "
        "not started; the earlier frame folder under that name is unchanged.",
        "video export cancelled — kept 1 finished frame folder")
    assert eo.failed_batch(2, 3, ["a_png", "b_png"][:1], folder, 1, 0, png=True) == (
        "The export stopped at frame folder 2 of 3. The finished frame folder was kept:\n\na_png"
        "\n\n/f\n\n1 frame folder was not started.",
        "video export stopped at frame folder 2 of 3 — kept 1 finished frame folder")
    # The finished files' notes, after the finished files, each once.
    assert eo.failed_batch(3, 3, two, folder, 0, 0, notes=("N1.", "N2.", "N1.")) == (
        "The export stopped at file 3 of 3. The finished files were kept:\n\na.mp4\nb.mp4\n\n/f"
        "\n\nN1. N2.", "video export stopped at file 3 of 3 — kept 2 finished files")
    # Cancelled before any file finished: main's words, then what a queue never began.
    assert eo.cancelled_status("") == "video export cancelled"
    assert eo.cancelled_status("The earlier a.mp4 was kept as it was.") == (
        "video export cancelled — the earlier a.mp4 was kept as it was")
    assert eo.cancelled_status("", 1) == "video export cancelled — 1 file was not started"
    assert eo.cancelled_status("The earlier a.mp4 was kept as it was.", 2) == (
        "video export cancelled — the earlier a.mp4 was kept as it was; 2 files were not started")
    assert eo.cancelled_status("", 2, png=True) == (
        "video export cancelled — 2 frame folders were not started")
    print("ok the words table")


def test_a_stopped_batch_says_what_the_finished_box_said_of_its_file():
    """All laps × 3 over an earlier lap 1 whose swap is refused, so it is written in place and its
    hidden temp cannot be removed; Cancel while file 1 is written. The finished box says "A hidden
    copy of it, … could not be removed"; the stopped box says it too. FAILS ON THE PR'S FIRST HEAD
    (22d17b18): the note was dropped (the reviewer's case)."""
    win = _the_window()
    real_replace, real_remove = os.replace, os.remove

    def replace(src, dst):
        if ".part" in os.path.basename(src):
            raise PermissionError(errno.EACCES, "Permission denied")
        return real_replace(src, dst)

    def remove(p, *a, **k):
        if ".part" in os.path.basename(p):
            raise PermissionError(errno.EACCES, "Permission denied")
        return real_remove(p, *a, **k)

    with tempfile.TemporaryDirectory() as td:
        outs = _batch(td)
        _plant(outs[0])
        os.replace, os.remove = replace, remove
        try:
            seen = _export(win, outs, {outs[0]: "write", outs[1]: "ok", outs[2]: "ok"})
        finally:
            os.replace, os.remove = real_replace, real_remove
        temps = [n for n in os.listdir(td) if n.startswith(f".{_LAP.format(1)}.")]
        assert len(temps) == 1 and _read(outs[0]) == NEW, os.listdir(td)
        assert seen["boxes"] == [
            f"{APP_NAME} stopped the export after 1 of 3 files. The finished file was kept:\n\n"
            f"{_LAP.format(1)}\n\n{td}\n\nA hidden copy of it, {temps[0]}, could not be removed "
            f"from the folder.\n\n{_LAP.format(1)} was finished before the stop reached it.\n\n"
            "2 files were not started."], seen
    print("ok a stopped batch says what the finished box said of its file")


def test_a_failed_batch_says_what_its_finished_files_renders_said():
    """Files 1 and 2 finish, each saying an extra sat out; file 3 fails. The box names them and
    says the note once. FAILS ON THE PR'S FIRST HEAD (22d17b18): the note was dropped (main too, and
    main did not name the finished files)."""
    win = _the_window()
    with tempfile.TemporaryDirectory() as td:
        outs = _batch(td)
        seen = _export(win, outs, {outs[0]: "note", outs[1]: "note", outs[2]: "fail"})
        assert len(seen["boxes"]) == 1 and seen["boxes"][0].endswith(
            f"\n\nThe export stopped at file 3 of 3. The finished files were kept:\n\n"
            f"{_LAP.format(1)}\n{_LAP.format(2)}\n\n{td}\n\n{_NOTE}"), seen
        assert seen["boxes"][0].count(_NOTE) == 1, seen
    print("ok a failed batch says what its finished files' renders said, once")


def test_a_png_batch_says_one_noun_and_counts_only_frames_as_earlier():
    """A PNG batch of 3, file 2 fails. Lap 3's folder holds only a `.DS_Store`: no earlier export,
    so none is claimed; with a frame in it, one is. Every count says "frame folder". FAILS ON THE
    PR'S FIRST HEAD (22d17b18): "The finished file was kept", "1 file was not started; the earlier
    file under that name is unchanged" for a folder holding no frames."""
    win = _the_window()
    cfg = ev.OverlayConfig(overlay_only=True, alpha_codec=ev.ALPHA_PNG)
    for frame, rest in ((False, "1 frame folder was not started."),
                        (True, "1 frame folder was not started; the earlier frame folder under "
                               "that name is unchanged.")):
        with tempfile.TemporaryDirectory() as td:
            outs = [os.path.join(td, f"GX010099_lap{k}_overlay_png") for k in (1, 2, 3)]
            os.makedirs(outs[2])
            open(os.path.join(outs[2], ".DS_Store"), "wb").close()
            if frame:
                open(os.path.join(outs[2], "overlay_000001.png"), "wb").close()
            seen = _export(win, outs, {outs[0]: "ok", outs[1]: "fail", outs[2]: "ok"}, cfg)
            assert os.listdir(outs[0]) == ["overlay_000001.png"], os.listdir(td)
            assert len(seen["boxes"]) == 1 and seen["boxes"][0].endswith(
                "\n\nThe export stopped at frame folder 2 of 3. The finished frame folder was "
                f"kept:\n\nGX010099_lap1_overlay_png\n\n{td}\n\n{rest}"), seen
            assert seen["status"] == ("video export stopped at frame folder 2 of 3 — kept 1 "
                                      "finished frame folder"), seen["status"]
    print("ok a PNG batch says one noun, and only frames count as an earlier export")


def test_cancel_during_file_one_of_a_batch_says_what_was_not_started():
    """Cancel during file 1 of 3: nothing finished, so no box (main's ruling), and the status line
    gains how many files were never begun. FAILS ON THE PR'S FIRST HEAD (22d17b18) and on main:
    "video export cancelled" and no more."""
    win = _the_window()
    with tempfile.TemporaryDirectory() as td:
        outs = _batch(td)
        seen = _export(win, outs, {outs[0]: "cancel", outs[1]: "ok", outs[2]: "ok"})
        assert seen["clicked"] and seen["boxes"] == [] and os.listdir(td) == [], seen
        assert seen["status"] == "video export cancelled — 2 files were not started", seen
        _plant(outs[0])
        seen = _export(win, outs, {outs[0]: "cancel", outs[1]: "ok", outs[2]: "ok"})
        assert seen["boxes"] == [] and _read(outs[0]) == EARLIER, seen
        assert seen["status"] == (f"video export cancelled — the earlier {_LAP.format(1)} was "
                                  "kept as it was; 2 files were not started"), seen
    print("ok Cancel during file 1 of 3: no box, and the status says what was not started")


def test_an_export_box_names_its_folder_from_home():
    """The leftovers #927 listed: the Replace question's folder line, the finished box's, the kept
    files of a stopped or failed batch (`export_outcome`) and a failed CSV/report write's box and
    status line each printed the full "/Users/<name>/…". Each now writes home as "~", as the app's
    other notices do (`_jsonstore.shown`), and Reveal in Finder still opens the FULL path.

    Nothing is created: the folder under the real home is only named (as #927's test does), every
    box's `exec` is a stand-in, and so is the reveal."""
    from pathlib import Path

    from studio import export_data
    home = str(Path.home())
    folder = os.path.join(home, "Movies", "pacer-shown-probe")
    outs = [os.path.join(folder, f"GX010001_lap{i}_overlay.mp4") for i in (1, 2)]
    win = _the_window()
    ctl = win.exports
    boxes, revealed = [], []
    saved = (QMessageBox.exec, QMessageBox.clickedButton, ev.png_frames_in_the_way)
    QMessageBox.exec = lambda box, *_a, **_k: boxes.append(box.text()) or 0
    # Reveal is the button "clicked", so the finished box's reveal is driven too.
    QMessageBox.clickedButton = lambda box: next(
        (b for b in box.buttons() if b.text() == "Reveal in Finder"), None)
    ev.png_frames_in_the_way = lambda _path: ["overlay_000001.png", "overlay_000002.png"]
    # On the instances, and deleted after, so the class's own methods are never replaced.
    assert "_holds_earlier" not in vars(ctl) and "_reveal_in_finder" not in vars(win)
    ctl._holds_earlier = lambda _spec, _png: True
    win._reveal_in_finder = lambda d: revealed.append(d) or True
    try:
        specs = [SimpleNamespace(out_path=p) for p in outs]
        ctl._confirm_replace(specs, False, False)                       # a batch over files
        ctl._confirm_replace(specs[:1], False, False)                   # one file, unasked
        ctl._confirm_replace([SimpleNamespace(out_path=os.path.join(folder, "lap1_png"))], True,
                             False)                                     # one frames folder
        ctl._video_export_finished(outs[:1])
        ctl._video_export_finished(outs)
    finally:
        QMessageBox.exec, QMessageBox.clickedButton, ev.png_frames_in_the_way = saved
        del ctl._holds_earlier, win._reveal_in_finder
    said = list(boxes)
    said += [eo.stopped_batch(APP_NAME, 3, ["a.mp4"], folder, eo.NOTHING, "b.mp4", False, 1, 0)[0],
             eo.failed_batch(2, 3, ["a.mp4"], folder, 1, 0)[0]]
    exc = OSError(errno.ENOSPC, "No space left on device")
    said += [export_data.write_failure_text(os.path.join(folder, "laps.csv"), exc),
             export_data.write_failure_status(os.path.join(folder, "laps.csv"), exc)]
    assert len(said) == 9, said
    leaked = [m for m in said if home in m]
    assert not leaked, f"{len(leaked)} of {len(said)} messages print the home folder: {leaked}"
    # Built from its parts: a "~/…" literal in a test reads as a hard-coded footage path
    # (tests/test_footage_checks.py).
    shown = os.path.join("~", "Movies", "pacer-shown-probe")
    assert all(shown in m for m in said), said
    assert said[-2].startswith(f"Could not write {shown}/laps.csv\n"), said[-2]
    assert revealed == [folder, folder], f"Reveal must open the full path: {revealed}"
    print("ok every export box names its folder from home; Reveal opens the full path")


if __name__ == "__main__":
    test_a_failed_export_over_an_earlier_one_keeps_it_and_says_so()
    test_cancel_clicked_over_an_earlier_export_keeps_it_and_the_status_says_so()
    test_a_complete_export_over_an_earlier_one_replaces_it()
    test_a_failed_first_export_leaves_nothing_and_claims_nothing_was_kept()
    test_a_batch_failing_at_file_two_replaced_file_one_and_kept_the_rest()
    test_a_finished_render_that_cannot_be_placed_says_where_it_is()
    test_cancel_while_file_one_of_three_is_written_is_a_stopped_batch()
    test_cancel_during_file_two_adds_what_was_never_begun()
    test_a_batch_failing_at_file_two_says_what_finished_and_what_was_not_started()
    test_cancel_at_the_last_files_write_is_simply_too_late()
    test_a_single_file_keeps_mains_words_in_every_outcome()
    test_declining_the_provisional_question_says_nothing_was_started()
    test_the_words_table()
    test_a_stopped_batch_says_what_the_finished_box_said_of_its_file()
    test_a_failed_batch_says_what_its_finished_files_renders_said()
    test_a_png_batch_says_one_noun_and_counts_only_frames_as_earlier()
    test_cancel_during_file_one_of_a_batch_says_what_was_not_started()
    test_an_export_box_names_its_folder_from_home()
    print("ALL OK")
