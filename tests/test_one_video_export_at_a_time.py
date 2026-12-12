"""One video export at a time: while one runs, every door that would start another does nothing to
it and says so, and the video items are greyed until it ends, whichever way it ends
(`ExportController.video_export_running`, `_end_video_export`).

WHY. On 0.50.0 nothing refused a second video export while one ran. Measured with stand-in
renders: with batch A's progress dialog up, batch B started through the real `_run_video_export`
took `_video_batch` and `_video_worker` from A and both rendered at once; a window close then
cancelled only B, A rendered on through the close's 60 s drain and the process aborted (a QThread
destroyed while still running, exit 134), leaving a hidden `.part` temp. Whether File ▸ Export
overlay video… is reachable under the window-modal progress sheet in the macOS menu bar is not
verified; the doors refuse either way, and the items are greyed for the ⌘K palette and the menu.

The apparatus of `test_export_overwrite_window.py`: the real `_run_video_export`, a real
`VideoExportWorker` on its own thread behind the real `dlg.exec()`, and a stand-in render that
holds until the test lets it end. The doors are called while it holds, from inside the dialog's
own event loop, as a menu click would arrive. Zero encodes.

Offscreen Qt, one window. Run: python tests/test_one_video_export_at_a_time.py
"""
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
from PySide6.QtWidgets import (  # noqa: E402
    QApplication,
    QDialog,
    QFileDialog,
    QMessageBox,
    QProgressDialog,
    QPushButton,
)
from test_export_gates import FakeSession, _window  # noqa: E402

from studio import export_data, prefs  # noqa: E402
from studio import export_video as ev  # noqa: E402
from studio.app import APP_NAME  # noqa: E402
from studio.export_controller import ExportController  # noqa: E402

# The words, pinned here rather than read off the class, so the file runs (and fails for its
# stated reasons) on a tree without them.
RUNNING = "a video export is already running — wait for it or cancel it first"
CHOOSING = "a video export is already being set up — finish or cancel that first"
STOPPING = "the last video export is still stopping — wait a moment"
GREYED = " — another video export is open"
_TMP = tempfile.TemporaryDirectory(prefix="pacer-test-one-video-export-")
# A source file that exists, so on main the overlay door goes on to its picker.
_SRC = os.path.join(_TMP.name, "GX010099.MP4")
with open(_SRC, "wb") as _f:
    _f.write(b"\0")
_WINDOW = []
_ITEMS = ("_export_video_action", "_export_compare_action")


def _the_window():
    """The one window this file opens (one window per process), reused by every test."""
    if not _WINDOW:
        _WINDOW.append(_window(FakeSession(), paths=(_SRC,)))
    return _WINDOW[0]


class _Doors:
    """Every seam a door could open a question or write through, recorded rather than shown, and
    the comparison door given a pair to export (so its item is ENABLED when nothing runs)."""

    def __init__(self):
        self.opened: list[str] = []

    def __enter__(self):
        self._saved = (ExportController._ask_export_options, ExportController._ask_compare_options,
                       ExportController.compare_pair, QFileDialog.getSaveFileName,
                       QFileDialog.getExistingDirectory, QMessageBox.exec, ev.ffmpeg_available,
                       ev.probe_video_size, ev.free_bytes)
        opened = self.opened
        ExportController._ask_export_options = (
            lambda _s, *_a, **_k: opened.append("overlay picker"))
        ExportController._ask_compare_options = lambda _s: opened.append("compare picker")
        ExportController.compare_pair = lambda _s: (0, 1, None, False)
        QFileDialog.getSaveFileName = staticmethod(
            lambda *_a, **_k: opened.append("save panel") or ("", ""))
        QFileDialog.getExistingDirectory = staticmethod(
            lambda *_a, **_k: opened.append("folder panel") or "")
        QMessageBox.exec = lambda box, *_a, **_k: opened.append(f"box: {box.text()}") or 0
        ev.ffmpeg_available = lambda: True
        ev.probe_video_size = lambda _p: (320, 180, 30.0)
        ev.free_bytes = lambda _p, purgeable=True: None       # a volume that cannot be asked
        return self

    def __exit__(self, *_exc):
        (ExportController._ask_export_options, ExportController._ask_compare_options,
         ExportController.compare_pair, QFileDialog.getSaveFileName,
         QFileDialog.getExistingDirectory, QMessageBox.exec, ev.ffmpeg_available,
         ev.probe_video_size, ev.free_bytes) = self._saved


def _hold(starts: list, waiting: threading.Event, release: threading.Event, end: str):
    """A render that reports a frame, says it is waiting, and holds until `release` or the
    worker's cancel flag; then ends as `end` says ("ok", "fail") — or cancelled, if cancel came."""

    class _Render:
        def __init__(self, _session, spec):
            starts.append(os.path.basename(spec.out_path))
            self._spec = spec

        def run(self, progress=None, cancel=None):
            progress(1, 100)
            waiting.set()
            for _ in range(1000):
                if cancel():
                    raise ev.CancelledError("export cancelled")
                if release.is_set():
                    break
                time.sleep(0.01)
            else:
                raise RuntimeError("the test never let the render end")
            if end == "fail":
                raise RuntimeError("ffmpeg encode failed (libx264, rc=228): File too large")
            with open(self._spec.out_path, "wb") as f:
                f.write(b"new render")
            progress(100, 100)
            return SimpleNamespace(path=self._spec.out_path, frames=100, sync=None, notes=())

    return _Render


def _running(win) -> bool:
    """`video_export_running`, or on a tree without it, whether a batch is held."""
    ask = getattr(win.exports, "video_export_running", None)
    return ask() if ask is not None else win.exports._video_batch is not None


def _items(win) -> dict:
    return {n: (getattr(win, n).isEnabled(), getattr(win, n).text()) for n in _ITEMS}


def _prefs_bytes() -> dict:
    """Every file in the (diverted) prefs folder and what it holds."""
    root = prefs._app_support_dir()
    out = {}
    for name in sorted(os.listdir(root)) if os.path.isdir(root) else ():
        with open(os.path.join(root, name), "rb") as f:
            out[name] = f.read()
    return out


def _run_a(win, end: str, during, td: str) -> dict:
    """Export A (one file) through the real `_run_video_export`; once its render (or, for "space",
    its pre-render space check) holds, `during(win, a)` runs inside the dialog's loop and the
    export then ends as `end` says: "ok", "fail", "cancel" (the dialog's own button), "close" (the
    window's close), "space" (refused for space by the real guard), "raise" (ok, and the finished
    handling raises), "stopping" (Cancel clicked FIRST, `during` run while the cancelled worker
    still winds down, then let go). Returns A's facts and whatever `during` recorded."""
    starts, waiting, release = [], threading.Event(), threading.Event()
    a: dict = {"starts": starts}
    out = os.path.join(td, "GX010099_lap1_overlay.mp4")
    renderer = _hold(starts, waiting, release, "fail" if end == "fail" else "ok")
    if end == "stopping":
        held = renderer

        class renderer(held):  # noqa: N801 — stands in for the renderer class
            def run(self, progress=None, cancel=None):
                # The Cancel reaches the render only once `release` is set.
                return super().run(progress, lambda: cancel() and release.is_set())
    saved = (ev.guard_free_space, ev.free_bytes, ExportController._video_export_finished)
    if end == "space":
        real_guard = ev.guard_free_space

        def _held_guard(specs, probe=None):
            waiting.set()
            release.wait(10)
            ev.free_bytes = lambda _p, purgeable=True: 1_000
            return real_guard(specs, probe=lambda _p: (1920, 1080, 30.0))
        ev.guard_free_space = _held_guard
    if end == "raise":
        def _raises(_self, *_a, **_k):
            raise RuntimeError("the finished handling raised")
        ExportController._video_export_finished = _raises

    def _click_cancel():
        dlg = QApplication.activeModalWidget()
        assert isinstance(dlg, QProgressDialog), dlg
        next(b for b in dlg.findChildren(QPushButton) if b.text() == "Cancel").click()

    def _poll():
        if not waiting.is_set() or "during" in a:
            return
        if end == "stopping" and "clicked" not in a:
            a["clicked"] = True
            _click_cancel()
            return
        a["during"] = during(win, a)
        if end == "cancel":
            _click_cancel()
        elif end == "close":
            win.close()                    # the window's own closeEvent: stop_for_close, drain
        else:
            release.set()

    poll = QTimer()
    poll.timeout.connect(_poll)
    poll.start(10)
    try:
        spec = ev.ExportSpec(out_path=out, lap_id=0, t0=0.0, t1=1.0, src_path=_SRC)
        win.statusBar().clearMessage()
        win.exports._run_video_export([spec], 0, make_renderer=renderer)
        loop = QEventLoop()
        until = QTimer()
        until.timeout.connect(lambda: win._video_worker is None
                              and not _running(win) and loop.quit())
        until.start(10)
        QTimer.singleShot(15_000, loop.quit)
        loop.exec()
        until.stop()
    finally:
        poll.stop()
        release.set()
        ev.guard_free_space, ev.free_bytes, ExportController._video_export_finished = saved
    assert "during" in a, "A never reached its hold"
    assert not _running(win), "A never ended"
    a["files"] = sorted(os.listdir(td))
    return a


def _door_calls(win, starts: list) -> dict:
    """Every door that would start a video export, keyed by what it is. The menu items' and
    ⌘K's own rows connect to these methods (the ⌘K pass row and a pass's right-click "Export
    this pass…" to `export_pass_video`). A render any of them began is counted in `starts`."""
    def _direct():
        ended = threading.Event()
        ended.set()                          # on main this second render ends at once
        spec = ev.ExportSpec(out_path=os.path.join(_TMP.name, "second.mp4"), lap_id=1, t0=0.0,
                             t1=1.0, src_path=_SRC)
        win.exports._run_video_export([spec], 1, make_renderer=_hold(
            starts, threading.Event(), ended, "ok"))
    return {
        "File ▸ Export overlay video… (lap, best lap, All laps, full session)":
            win.exports.export_overlay_video,
        "Export this pass… / ⌘K Export the C1 pass": lambda: win.exports.export_pass_video(
            0, 1, "C1"),
        "File ▸ Export comparison video…": win.exports.export_compare_video,
        "_run_video_export, reached without a door": _direct,
    }


def test_every_video_door_refuses_while_one_runs_and_the_first_finishes_as_before():
    """Each door called while A renders: no second render begins, `_video_batch` and
    `_video_worker` are still A's, the status line says why, no question opened, no pref written.
    A then finishes with its usual box. FAILS ON MAIN: the overlay door opened its picker, the
    comparison door its picker, and `_run_video_export` began a second render that took
    `_video_batch` from A."""
    win = _the_window()
    with _Doors() as doors, tempfile.TemporaryDirectory() as td:
        def during(w, a):
            seen = {}
            batch, worker = w.exports._video_batch, w._video_worker
            for name, call in _door_calls(w, a["starts"]).items():
                before = (len(a["starts"]), len(doors.opened), _prefs_bytes())
                w.statusBar().clearMessage()
                call()
                seen[name] = {
                    "starts": len(a["starts"]) - before[0],
                    "still A's": (w.exports._video_batch is batch and w._video_worker is worker),
                    "status": w.statusBar().currentMessage(),
                    "opened": doors.opened[before[1]:],
                    "prefs unchanged": _prefs_bytes() == before[2],
                    "dialogs": [d for d in QApplication.topLevelWidgets()
                                if isinstance(d, QDialog) and d.isVisible()
                                and not isinstance(d, QProgressDialog)],
                }
            return seen

        a = _run_a(win, "ok", during, td)
        refused = {"starts": 0, "still A's": True, "status": RUNNING, "opened": [],
                   "prefs unchanged": True, "dialogs": []}
        wrong = {name: seen for name, seen in a["during"].items() if seen != refused}
        assert len(a["during"]) == 4 and not wrong, wrong
        assert len(a["starts"]) == 1, a["starts"]
        boxes = [o for o in doors.opened if o.startswith("box: ")]
        assert len(boxes) == 1 and boxes[0].startswith(f"box: {APP_NAME} exported lap 1"), boxes
        assert a["files"] == ["GX010099_lap1_overlay.mp4"], a["files"]
    print(f"ok {len(a['during'])} video doors refused while one runs; it finished as before")


def test_the_video_items_grey_while_it_runs_and_come_back_however_it_ends():
    """For each ending — finished, failed, cancelled (and read while it winds down), refused for
    space, its finished handling raising, and the window closing — the two video items are greyed
    with the stage-neutral reason while A runs
    and are exactly as before once it has ended, with no menu sync between. FAILS ON MAIN: both
    items stayed enabled while A ran."""
    win = _the_window()
    with _Doors():
        win.exports.sync_menu()
        idle = _items(win)
        assert all(on for on, _text in idle.values()), idle
        for end in ("ok", "fail", "cancel", "stopping", "space", "raise", "close"):
            with tempfile.TemporaryDirectory() as td:
                a = _run_a(win, end, lambda w, _a: _items(w), td)
                for name, (on, text) in a["during"].items():
                    assert not on and text.endswith(GREYED), (
                        end, name, on, text)
                assert _items(win) == idle, (end, _items(win), idle)
                win.exports.sync_menu()
                assert _items(win) == idle, (end, _items(win), idle)
    print("ok the video items grey while it runs and come back after all seven endings")


def test_a_door_whose_questions_are_open_holds_the_others_off():
    """From the click through its picker (and so its save panel and Replace question), a door
    holds the others off, saying it is being set up (nothing renders yet); it lets go when it
    ends, so the next door opens its picker again. FAILS ON MAIN: the comparison door opened its
    picker inside the overlay picker. FAILED ON #850's FIRST HEAD with the words: "a video export
    is already running — wait for it or cancel it first", with nothing running."""
    win = _the_window()
    with _Doors() as doors:
        inside = {}

        def _picker(_s, *_a, **_k):
            doors.opened.append("overlay picker")
            win.statusBar().clearMessage()
            win.exports.export_compare_video()
            inside.update(opened=list(doors.opened), status=win.statusBar().currentMessage())
            return None                                          # the user cancels the picker
        ExportController._ask_export_options = _picker
        win.exports.export_overlay_video()
        assert inside == {"opened": ["overlay picker"], "status": CHOOSING}, inside
        assert not _running(win)
        win.exports.export_compare_video()
        assert doors.opened == ["overlay picker", "compare picker"], doors.opened
    print("ok a door's open questions hold the other doors off, and it lets go")


def test_the_data_exports_still_run_beside_a_video_export():
    """Lap times (CSV) and Copy stats summary are single, instant writes that touch nothing the
    render reads, so they stay open while a video export runs (this passes on main). The CSV's
    writer is stood in for (the fake session has no sector table); its door, save panel and status
    are the real ones."""
    win = _the_window()
    saved = export_data.write_laps_csv
    with (_Doors(), tempfile.TemporaryDirectory() as td,
          tempfile.TemporaryDirectory() as data):
        csv = os.path.join(data, "laps.csv")

        def _write(path, _session):
            with open(path, "w") as f:
                f.write("lap\n")
        export_data.write_laps_csv = _write

        def during(w, _a):
            QFileDialog.getSaveFileName = staticmethod(lambda *_x, **_k: (csv, ""))
            on = {n: getattr(w, n).isEnabled() for n in ("_export_laps_action",
                                                         "_copy_stats_action")}
            QApplication.clipboard().clear()
            w.exports.export_laps_csv()
            w.exports.copy_stats_summary()
            return {"on": on, "csv": os.path.exists(csv),
                    "clipboard": bool(QApplication.clipboard().text())}

        try:
            a = _run_a(win, "ok", during, td)
        finally:
            export_data.write_laps_csv = saved
        assert a["during"] == {"on": {"_export_laps_action": True, "_copy_stats_action": True},
                               "csv": True, "clipboard": True}, a["during"]
    print("ok the CSV and the stats summary still run beside a video export")


def test_a_stopping_export_says_so_and_an_ended_one_lets_go_inside_its_box():
    """After Cancel, while the worker winds down, a door says the last export is still stopping
    (not "cancel it first": it is cancelled) and opens nothing. Inside A's finished box A has
    ended, so a door opens its picker as on main. FAILED ON #850's FIRST HEAD: "a video export is
    already running — wait for it or cancel it first" after Cancel, and the door refused inside
    the finished box."""
    win = _the_window()
    with _Doors() as doors, tempfile.TemporaryDirectory() as td:
        def during(w, _a):
            w.statusBar().clearMessage()
            before = len(doors.opened)
            w.exports.export_overlay_video()
            return {"status": w.statusBar().currentMessage(), "opened": doors.opened[before:]}

        a = _run_a(win, "stopping", during, td)
        assert a["during"] == {"status": STOPPING, "opened": []}, a["during"]

        inside = {}

        def _box(box, *_a, **_k):
            if "exported lap 1" in box.text() and not inside:
                win.statusBar().clearMessage()
                win.exports.export_overlay_video()
                inside.update(opened=list(doors.opened), status=win.statusBar().currentMessage())
            return 0
        QMessageBox.exec = _box
        _run_a(win, "ok", lambda _w, _a: None, td)
        assert inside == {"opened": ["overlay picker"], "status": ""}, inside
    print("ok a stopping export says so; inside an ended export's box a door opens")


def test_a_worker_that_ends_without_its_signal_still_ends_the_export():
    """The worker's thread ends without emitting `finished_export` (planted: `run` returns
    nothing). The batch ends as a failure through the same completion: the failure box, the hold
    released, the items back, the next door admitted. FAILED ON #850's FIRST HEAD: after Cancel,
    `video_export_running()` stayed True for good (main had no hold, so its Cancel freed
    everything)."""
    from studio import workers
    win = _the_window()
    with _Doors() as doors, tempfile.TemporaryDirectory() as td:
        win.exports.sync_menu()
        idle = _items(win)
        saved = workers.VideoExportWorker.run
        workers.VideoExportWorker.run = lambda _self: None

        def _cancel_if_up():
            dlg = QApplication.activeModalWidget()
            if isinstance(dlg, QProgressDialog) and dlg.isVisible():
                next(b for b in dlg.findChildren(QPushButton) if b.text() == "Cancel").click()

        poll = QTimer()
        poll.timeout.connect(_cancel_if_up)
        poll.start(20)
        try:
            spec = ev.ExportSpec(out_path=os.path.join(td, "GX010099_lap1_overlay.mp4"),
                                 lap_id=0, t0=0.0, t1=1.0, src_path=_SRC)
            win.exports._run_video_export([spec], 0, make_renderer=_hold(
                [], threading.Event(), threading.Event(), "ok"))
            loop = QEventLoop()
            until = QTimer()
            until.timeout.connect(lambda: not _running(win) and loop.quit())
            until.start(10)
            QTimer.singleShot(3_000, loop.quit)
            loop.exec()
            until.stop()
        finally:
            poll.stop()
            workers.VideoExportWorker.run = saved
        assert not _running(win), "the hold outlived a worker that ended without its signal"
        boxes = [o for o in doors.opened if o.startswith("box: ")]
        assert len(boxes) == 1 and boxes[0].startswith(
            f"box: {APP_NAME} couldn't finish the overlay video."), boxes
        assert win._video_worker is None and _items(win) == idle, _items(win)
        win.exports.export_overlay_video()
        assert doors.opened[-1] == "overlay picker", doors.opened
    print("ok a worker that ends without its signal still ends the export")


def test_a_first_file_that_cannot_start_lets_go():
    """`_start(0)` raises (the worker cannot even be built): the raise reaches the caller, and the
    hold is released at once: the items are back without a menu sync, and the next door opens its
    picker. Pins the release in `_run_video_export`'s `except`."""
    from studio import export_controller
    win = _the_window()
    with _Doors() as doors:
        win.exports.sync_menu()
        idle = _items(win)
        saved = export_controller.VideoExportWorker

        class _Unbuildable:
            def __init__(self, *_a, **_k):
                raise RuntimeError("the worker could not be built")
        export_controller.VideoExportWorker = _Unbuildable
        try:
            spec = ev.ExportSpec(out_path=os.path.join(_TMP.name, "never.mp4"), lap_id=0,
                                 t0=0.0, t1=1.0, src_path=_SRC)
            try:
                win.exports._run_video_export([spec], 0)
            except RuntimeError as exc:
                raised = str(exc)
            else:
                raised = ""
        finally:
            export_controller.VideoExportWorker = saved
        assert raised == "the worker could not be built", raised
        assert not _running(win) and _items(win) == idle, _items(win)
        win.exports.export_overlay_video()
        assert doors.opened == ["overlay picker"], doors.opened
    print("ok a first file that cannot start lets go of the hold")


def test_the_busy_words_table():
    """`export_outcome.busy_status`, Qt-free: one sentence per stage, each true at its stage only,
    and the greyed reason's menu clause, true at all three."""
    from studio import export_outcome as eo
    from studio.app import reason_head
    assert {stage: eo.busy_status(stage) for stage in (eo.CHOOSING, eo.RUNNING, eo.STOPPING)} == {
        eo.CHOOSING: CHOOSING, eo.RUNNING: RUNNING, eo.STOPPING: STOPPING}
    assert f" — {reason_head(eo.BUSY_REASON)}" == GREYED, reason_head(eo.BUSY_REASON)
    print("ok the busy words, one per stage")


if __name__ == "__main__":
    test_every_video_door_refuses_while_one_runs_and_the_first_finishes_as_before()
    test_the_video_items_grey_while_it_runs_and_come_back_however_it_ends()
    test_a_door_whose_questions_are_open_holds_the_others_off()
    test_the_data_exports_still_run_beside_a_video_export()
    test_a_stopping_export_says_so_and_an_ended_one_lets_go_inside_its_box()
    test_a_worker_that_ends_without_its_signal_still_ends_the_export()
    test_a_first_file_that_cannot_start_lets_go()
    test_the_busy_words_table()
    print("ALL OK")
