"""A QUIT NEVER ENDS IN A CRASH — the real `studio.app.main()` in a child process, stand-in workers.

WHY. Measured on 0.50.0 inside a real `app.exec()`: when a worker could not stop — a recording load
stuck inside one blocked read, where its cancel check between GPS payloads cannot reach it; an export
past its last frame, writing the file, which a cancel never cuts short — `win.close()` took the
drain's full 60.0 s with the window still on screen, showing its last state and saying nothing; then
interpreter shutdown destroyed the still-running QThread ("QThread: Destroyed while thread '' is
still running") and the process ABORTED, exit 134 — on a Mac, a crash report.

Now (`StudioWindow.stop_workers_for_quit`, `main`, `_leave_without_destroying`):
  * each worker kind gets its own grace after it is asked to stop — a reader (load, Library ▸
    Update's re-measure, the demo fetch) loses nothing when abandoned and gets ~2 s; a writer (the
    export) keeps the long wait, because finishing the user's file is the point;
  * the window hides the moment a close finds a worker still running;
  * past the grace, `main` — and only `main`, after the close and `aboutToQuit` have persisted
    everything — ends the process with `os._exit` instead of letting a running QThread be destroyed:
    one log line naming the worker KINDS, flushed; exit 0 when only readers were left, 1 when a
    writer was;
  * the grid layout a drag left in its 400 ms debounce is written on close (on main it was lost on
    every close that came that soon, clean or not), and the prefs a hard exit leaves are byte for
    byte the prefs a clean close leaves.

Each child runs `main()` on the bundled sample with the graces shortened by the CHILD ITSELF
(`app.QUIT_GRACE_*` set before `main` — nothing in production reads an env var for them; the
production values are pinned in-process below). Stand-ins block on an Event; no encode, no network.
Every child gives up by itself (`_CHILD_GIVEUP_S`) and is killed by the parent's timeout below main's
60 s, so on main a stuck case fails as "still running after N s", by name.
Run: python tests/test_a_quit_never_ends_in_a_crash.py
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from types import SimpleNamespace

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ["PACER_NO_MEDIA"] = "1"

_REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_SAMPLE = os.path.join(_REPO, "3rdparty", "gpmf-parser", "samples", "hero6.mp4")
_GRACE_READER_S = 0.5       # the children's shortened graces (production: 2 s and 60 s)
_GRACE_WRITER_S = 2.0
_CHILD_TIMEOUT_S = 25.0     # the parent kills a child after this: well under main's 60 s drain
_CHILD_GIVEUP_S = 22.0      # ...and the child leaves by itself just before
# How long a stand-in blocks and a child lives. `--real-grace` (by hand only, never by this file's
# own tests) keeps the production graces and holds past main's 60 s drain, for measuring a close.
_HOLD_S = 85.0 if "--real-grace" in sys.argv else _CHILD_GIVEUP_S
_EARLIER = b"the earlier export of this lap\n"
_DESTROYED = "QThread: Destroyed"


# ------------------------------------------------------------------------------- the child side
def _child(mode: str, out_dir: str) -> None:
    """`main()` on the sample; once its view is up: a grid drag (left pending in its debounce),
    the stand-in workers `mode` names, then the close — the button the user presses."""
    giveup = threading.Timer(_HOLD_S, lambda: os._exit(97))
    giveup.daemon = True
    giveup.start()
    from PySide6.QtCore import QTimer

    import studio.app as app_mod
    from studio import ingest, workers

    if "--real-grace" not in sys.argv:
        app_mod.QUIT_GRACE_READER_S = _GRACE_READER_S
        app_mod.QUIT_GRACE_WRITER_S = _GRACE_WRITER_S
    never = threading.Event()
    entered = threading.Semaphore(0)

    def stuck_load(_paths):
        entered.release()
        never.wait(_HOLD_S)            # inside "one read": no cancel check reaches it
        raise OSError("stand-in read ended")

    def prompt_load(_paths):
        entered.release()
        while not ingest._cancel.check():       # the per-payload cancel check, honoured at once
            time.sleep(0.005)
        raise OSError("stand-in read cancelled")

    def stuck_demo(cancel=None):
        entered.release()
        never.wait(_HOLD_S)
        return None

    class _WritingRender:
        """Past its last frame, writing the file: it has written the temp and ignores a cancel."""

        def __init__(self, _session, spec, stuck):
            self.spec, self.stuck = spec, stuck

        def run(self, progress=None, cancel=None):
            with open(self.spec.out_path, "wb") as f:
                f.write(b"half of the new export")
            entered.release()
            if not self.stuck:
                while not cancel():             # mid-render: the per-frame cancel check
                    time.sleep(0.005)
                from studio import export_video
                raise export_video.CancelledError("export cancelled")
            never.wait(_HOLD_S)
            return None

    def start(win, worker, attr=None):
        win._load_workers.add(worker)
        if attr:
            setattr(win, attr, worker)
        worker.start()

    def drive(win):
        view = win.view
        main = view._main_splitter
        main.moveSplitter(main.sizes()[0] - 40, 1)     # a drag; its save waits 400 ms
        wanted = 0
        kinds = mode.split("+") if mode != "none" else []
        for kind in kinds:
            if kind in ("load", "prompt"):
                workers.Session.load = staticmethod(stuck_load if kind == "load" else prompt_load)
                win._load_token += 1
                win._start_load_worker(win._load_token, [_SAMPLE])
            elif kind == "remeasure":
                workers.Session.load = staticmethod(stuck_load)
                start(win, workers.RemeasureWorker(0, "fp", [_SAMPLE]))
            elif kind == "demo":
                workers.demo.resolve_demo_recording = stuck_demo
                start(win, workers.DemoResolveWorker(win._load_token), "_demo_worker")
            elif kind in ("write", "render"):
                out = os.path.join(out_dir, "lap1.mp4")
                spec = SimpleNamespace(out_path=out, is_png_sequence=False)
                start(win, workers.VideoExportWorker(
                    None, spec, make_renderer=lambda s, sp, st=(kind == "write"):
                    _WritingRender(s, sp, st)), "_video_worker")
            wanted += 1
        for _ in range(wanted):
            assert entered.acquire(timeout=10), "a stand-in worker never started"
        # Fires DURING the close's wait (the drain pumps events): is the window still on screen?
        QTimer.singleShot(150, lambda: print(f"child: during the wait visible={win.isVisible()}",
                                             flush=True))
        print(f"child: closing at {time.time():.3f}", flush=True)
        win.close()
        print(f"child: close returned at {time.time():.3f}; visible={win.isVisible()}", flush=True)

    # `main` builds the real StudioWindow and calls its show(): the drive is armed there. (Not a
    # subclass bound over the module's name: the window's own `super(StudioWindow, self)` calls
    # would then recurse.)
    real_show = app_mod.StudioWindow.show
    done = []          # once per process: the window is shown more than once on its way up

    def show(self):
        real_show(self)
        if done:
            return
        poll = QTimer(self)

        def ready():
            if done or getattr(self, "view", None) is None or self._load_worker is not None:
                return
            done.append(True)
            poll.stop()
            drive(self)
        poll.timeout.connect(ready)
        poll.start(20)

    app_mod.StudioWindow.show = show
    rc = app_mod.main([_SAMPLE])
    print(f"child: main returned {rc}", flush=True)
    sys.exit(rc)


# ------------------------------------------------------------------------------ the parent side
def _run(mode: str):
    """One child; returns (exit code, stdout, stderr, close→exit seconds, its app-support dir,
    its output dir). The caller removes the two dirs."""
    support = tempfile.mkdtemp(prefix="pacer-test-quit-support-")
    out_dir = tempfile.mkdtemp(prefix="pacer-test-quit-out-")
    with open(os.path.join(out_dir, "lap1.mp4"), "wb") as f:
        f.write(_EARLIER)
    env = dict(os.environ, QT_QPA_PLATFORM="offscreen", PACER_NO_MEDIA="1",
               PACER_APP_SUPPORT_JAIL="1", PACER_APP_SUPPORT_DIR=support)
    proc = subprocess.Popen([sys.executable, os.path.abspath(__file__), "--child", mode, out_dir],
                            env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    try:
        try:
            out, err = proc.communicate(timeout=_CHILD_TIMEOUT_S)
        except subprocess.TimeoutExpired:
            proc.kill()
            out, err = proc.communicate()
            raise AssertionError(f"[{mode}] the process was still running {_CHILD_TIMEOUT_S:.0f} s "
                                 f"after it started (the close never ended it):\n{out[-600:]}"
                                 ) from None
        ended = time.time()
        if proc.returncode == 97:
            raise AssertionError(f"[{mode}] the process was still running {_CHILD_GIVEUP_S:.0f} s "
                                 "after it started and gave up by itself (exit 97): the close "
                                 f"never ended it:\n{out[-600:]}")
    finally:
        if proc.poll() is None:
            proc.kill()
            proc.wait()
    closing = [ln for ln in out.splitlines() if ln.startswith("child: closing at ")]
    assert closing, f"[{mode}] the child never reached its close (exit {proc.returncode}):\n" \
                    f"{out[-600:]}\n{err[-1500:]}"
    took = ended - float(closing[0].rsplit(" ", 1)[1])
    return proc.returncode, out, err, took, support, out_dir


def _prefs(support: str) -> bytes:
    with open(os.path.join(support, "prefs.json"), "rb") as f:
        return f.read()


def _session_log(support: str) -> str:
    path = os.path.join(support, "logs", "pacer.log")
    with open(path, encoding="utf-8") as f:
        return f.read()


def _cleanup(*dirs):
    for d in dirs:
        shutil.rmtree(d, ignore_errors=True)


_CLEAN_PREFS = {}


def test_a_healthy_close_is_unchanged():
    """No worker: the close runs the same teardown, `main` returns 0 itself (no hard exit), no
    thread is destroyed — and the drag left pending in its debounce is on disk."""
    rc, out, err, took, support, out_dir = _run("none")
    try:
        assert rc == 0, (rc, err[-1500:])
        assert "child: main returned 0" in out, ("main did not return: a hard exit on a healthy "
                                                 f"close?\n{out[-600:]}")
        assert _DESTROYED not in err, err[-1500:]
        assert "still running when its wait ended" not in err
        prefs = json.loads(_prefs(support))
        assert "grid_sizes" in json.dumps(prefs), (
            f"the drag 0 ms before the close was not saved — its debounce never fired: {prefs}")
        _CLEAN_PREFS["bytes"] = _prefs(support)
    finally:
        _cleanup(support, out_dir)
    print(f"test_a_healthy_close_is_unchanged OK (close→exit {took:.2f} s)")


def test_a_worker_that_stops_promptly_is_joined_not_abandoned():
    """A load and an export mid-render, both honouring their cancel: joined, `main` returns 0."""
    rc, out, err, took, support, out_dir = _run("prompt+render")
    try:
        assert rc == 0, (rc, err[-1500:])
        assert "child: main returned 0" in out, out[-600:]
        assert _DESTROYED not in err, err[-1500:]
        assert "still running when its wait ended" not in err
        with open(os.path.join(out_dir, "lap1.mp4"), "rb") as f:
            assert f.read() == _EARLIER, "a cancelled render touched the earlier file"
        assert sorted(os.listdir(out_dir)) == ["lap1.mp4"], os.listdir(out_dir)
        assert took < _GRACE_READER_S + 3.0, f"a prompt stop held the close {took:.2f} s"
    finally:
        _cleanup(support, out_dir)
    print(f"test_a_worker_that_stops_promptly_is_joined_not_abandoned OK (close→exit {took:.2f} s)")


def test_stuck_readers_are_left_after_their_short_grace_without_an_abort():
    """A load, a re-measure and a demo fetch, each stuck inside one read: the window hides at
    once, the process ends within the READER grace plus a margin with exit 0 (nothing of the
    user's was lost), no QThread is destroyed, one flushed log line names the three kinds — and
    the prefs on disk are byte for byte a clean close's, the pending drag included."""
    rc, out, err, took, support, out_dir = _run("load+remeasure+demo")
    try:
        assert _DESTROYED not in err, f"a running QThread was destroyed (exit {rc}):\n{err[-1500:]}"
        assert rc == 0, (f"a quit that left only readers exited {rc}"
                         + (" — an abort" if rc in (134, -6) else ""), err[-1500:])
        assert "child: main returned" not in out, "main returned past a running worker"
        assert "child: during the wait visible=False" in out, f"the window stayed on screen through the wait:\n{out}"
        log = _session_log(support)
        line = [ln for ln in log.splitlines() if "still running when its wait ended" in ln]
        assert line, f"no log line for the abandoned workers in the session log:\n{log[-1500:]}"
        for kind in ("SessionLoadWorker", "RemeasureWorker", "DemoResolveWorker"):
            assert kind in line[0], (kind, line[0])
        assert "(exit 0)" in line[0], line[0]
        assert support not in line[0] and _SAMPLE not in line[0], f"a path in the line: {line[0]}"
        assert took < _GRACE_READER_S + 4.0, (
            f"the close took {took:.2f} s against a {_GRACE_READER_S} s reader grace")
        if "bytes" in _CLEAN_PREFS:
            assert _prefs(support) == _CLEAN_PREFS["bytes"], (
                "the prefs a hard exit left differ from a clean close's:\n"
                f"{_prefs(support)!r}\n{_CLEAN_PREFS['bytes']!r}")
    finally:
        _cleanup(support, out_dir)
    print(f"test_stuck_readers_are_left_after_their_short_grace_without_an_abort OK "
          f"(close→exit {took:.2f} s)")


def test_an_export_stuck_writing_gets_the_long_wait_then_leaves_without_an_abort():
    """An export past its last frame, writing (it ignores the cancel), never ends: the close waits
    the WRITER grace, not the reader's, then leaves without destroying the thread — exit 1, the
    log line names the export, and the earlier file at the destination is intact."""
    rc, out, err, took, support, out_dir = _run("write")
    try:
        assert _DESTROYED not in err, f"a running QThread was destroyed (exit {rc}):\n{err[-1500:]}"
        assert rc == 1, (f"a quit that abandoned a writer exited {rc}", err[-1500:])
        assert "child: during the wait visible=False" in out, f"on screen through the wait:\n{out}"
        line = [ln for ln in _session_log(support).splitlines()
                if "still running when its wait ended" in ln]
        assert line and "VideoExportWorker" in line[0] and "(exit 1)" in line[0], line
        assert took >= _GRACE_WRITER_S, (
            f"the close left a WRITING export after {took:.2f} s, inside its {_GRACE_WRITER_S} s "
            "grace — it was given a reader's wait")
        assert took < _GRACE_WRITER_S + 4.0, f"the close took {took:.2f} s"
        with open(os.path.join(out_dir, "lap1.mp4"), "rb") as f:
            assert f.read() == _EARLIER, "the earlier export did not survive the abandoned write"
        # The hidden temp the abandoned render was writing stays for the stale sweep (> 1 h, at
        # the next export of this file): only the worker knows its name.
        others = [n for n in os.listdir(out_dir) if n != "lap1.mp4"]
        assert len(others) == 1 and ".part" in others[0], others
    finally:
        _cleanup(support, out_dir)
    print(f"test_an_export_stuck_writing_gets_the_long_wait_then_leaves_without_an_abort OK "
          f"(close→exit {took:.2f} s)")


def test_the_production_graces_and_the_in_process_close_never_exits():
    """The production graces, per kind — and an in-process window (every harness) closed over a
    stuck worker is NOT ended: the hard exit lives in `main` alone, so the close just returns the
    worker it gave up on."""
    from PySide6.QtWidgets import QApplication

    import studio.app as app_mod
    from studio import workers

    app = QApplication.instance() or QApplication(sys.argv)
    assert (app_mod.QUIT_GRACE_READER_S, app_mod.QUIT_GRACE_WRITER_S) == (2.0, 60.0)
    assert app_mod.EXIT_LEFT_A_WRITER == 1
    grace = app_mod._quit_grace_s
    assert grace(workers.SessionLoadWorker(0, [])) == 2.0
    assert grace(workers.RemeasureWorker(0, "fp", [])) == 2.0
    assert grace(workers.DemoResolveWorker(0)) == 2.0
    assert grace(workers.VideoExportWorker(None, SimpleNamespace(out_path="x.mp4"))) == 60.0

    support = tempfile.mkdtemp(prefix="pacer-test-quit-inproc-")
    was = os.environ.get("PACER_APP_SUPPORT_DIR")
    os.environ["PACER_APP_SUPPORT_DIR"] = support
    release = threading.Event()
    saved = (workers.Session.load, app_mod.QUIT_GRACE_READER_S)
    workers.Session.load = staticmethod(lambda _p: release.wait(10) and None)
    app_mod.QUIT_GRACE_READER_S = 0.2
    win = app_mod.StudioWindow([])
    try:
        win._load_token += 1
        win._start_load_worker(win._load_token, [_SAMPLE])
        win.show()
        app.processEvents()
        assert win.isVisible()
        win.close()                         # would os._exit here if the close held the exit
        assert not win.isVisible()
        assert [type(w).__name__ for w in win.workers_left_at_quit()] == ["SessionLoadWorker"]
    finally:
        release.set()
        win._drain_load_workers()
        workers.Session.load, app_mod.QUIT_GRACE_READER_S = saved
        win.deleteLater()
        app.processEvents()
        if was is None:
            os.environ.pop("PACER_APP_SUPPORT_DIR", None)
        else:
            os.environ["PACER_APP_SUPPORT_DIR"] = was
        _cleanup(support)
    print("test_the_production_graces_and_the_in_process_close_never_exits OK")


if __name__ == "__main__":
    if "--child" in sys.argv:
        i = sys.argv.index("--child")
        _child(sys.argv[i + 1], sys.argv[i + 2])
        sys.exit(0)
    t0 = time.monotonic()
    test_a_healthy_close_is_unchanged()
    test_a_worker_that_stops_promptly_is_joined_not_abandoned()
    test_stuck_readers_are_left_after_their_short_grace_without_an_abort()
    test_an_export_stuck_writing_gets_the_long_wait_then_leaves_without_an_abort()
    test_the_production_graces_and_the_in_process_close_never_exits()
    print(f"\n5 quit tests passed in {time.monotonic() - t0:.1f} s")
