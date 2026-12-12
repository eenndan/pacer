"""A QUIT NEVER ENDS IN A CRASH — the real `studio.app.main()` in a child process, stand-in workers.

WHY. Measured on 0.50.0 inside a real `app.exec()`: when a worker could not stop — a recording load
stuck inside one blocked read, where its cancel check between GPS payloads cannot reach it; an export
past its last frame, writing the file, which a cancel never cuts short — `win.close()` took the
drain's full 60.0 s with the window still on screen, showing its last state and saying nothing; then
interpreter shutdown destroyed the still-running QThread ("QThread: Destroyed while thread '' is
still running") and the process ended by SIGABRT, exit 134.

Now (`StudioWindow.stop_workers_for_quit`, `main`, `_leave_without_destroying`):
  * each worker kind gets its own grace after it is asked to stop — a reader (load, Library ▸
    Update's re-measure, the demo fetch) loses nothing when abandoned and gets ~2 s; a writer (the
    export) keeps the long wait, because finishing the user's file is the point;
  * the window hides the moment a close finds a worker still running;
  * past the grace, `main` — and only `main`, after the close and `aboutToQuit` have persisted
    everything — ends the process with `os._exit` instead of letting a running QThread be destroyed:
    one log line naming the worker KINDS, flushed, the UI temp dir removed; exit 0 when only
    readers were left, 1 when a writer was — and the stop-and-wait runs ONCE per quit (a second
    would double the grace: 4 s and 120 s in production);
  * the grid layout a drag left in its 400 ms debounce is written on close (on main it was lost on
    every close that came that soon, clean or not), and the prefs a hard exit leaves are what a
    clean close leaves: the drag saved exactly as dragged, the window geometry the same. (Checked
    against each child's OWN splitters: two children dragging on an unsettled layout once saved
    different sizes on a slower runner — the child now also waits for the layout to settle.)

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
_GRACE_READER_S = 1.0       # the children's shortened graces (production: 2 s and 60 s)
_GRACE_WRITER_S = 2.5
# A close may take at most this many graces: room for a 3x slower runner's overhead (measured
# ~0.05 s here), well under the 2x a doubled wait costs.
_GRACE_RATIO_MAX = 1.6
_CHILD_TIMEOUT_S = 25.0     # the parent kills a child after this: well under main's 60 s drain
_CHILD_GIVEUP_S = 22.0      # ...and the child leaves by itself just before
# How long a stand-in blocks and a child lives. `--real-grace` (by hand only, never by this file's
# own tests) keeps the production graces and holds past main's 60 s drain, for measuring a close.
_HOLD_S = 85.0 if "--real-grace" in sys.argv else _CHILD_GIVEUP_S
_EARLIER = b"the earlier export of this lap\n"
_DESTROYED = "QThread: Destroyed"


# ------------------------------------------------------------------------------- the child side
def _grid(view) -> list:
    """The [main, left, right] grid-splitter sizes, as the view persists them."""
    return [view._main_splitter.sizes(), view._left_splitter.sizes(),
            view._right_splitter.sizes()]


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
        # What the drag left, read back from the splitters: the grid layout prefs.json must hold.
        print(f"child: dragged to {json.dumps(_grid(view))}", flush=True)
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

        # THE DRAG WAITS FOR A SETTLED LAYOUT. The view is installed after the load and laid out
        # at the window's size over the next event-loop turns: dragged on the first poll, its
        # splitters still held a pre-layout split (main [508, 553] where the settled window has
        # [508, 924]), and how far the layout had got by then was the runner's speed — two
        # children saved different sizes on CI. So: the window exposed and the three splitters
        # unchanged over three polls (≥ 40 ms of event-loop turns), bounded at 5 s.
        # `--no-settle` / `--drive-delay-ms N` (by hand only) reproduce the race.
        settle = {"last": None, "stable": 0, "t0": None}
        delay_s = (float(sys.argv[sys.argv.index("--drive-delay-ms") + 1]) / 1000.0
                   if "--drive-delay-ms" in sys.argv else 0.0)

        def ready():
            if done or getattr(self, "view", None) is None or self._load_worker is not None:
                return
            if settle["t0"] is None:
                settle["t0"] = time.monotonic()     # the first poll that sees the loaded view
            if time.monotonic() - settle["t0"] < delay_s:
                return
            if "--no-settle" not in sys.argv:
                handle = self.windowHandle()
                sizes = _grid(self.view)
                exposed = handle is not None and handle.isExposed()
                settle["stable"] = (settle["stable"] + 1
                                    if exposed and sizes == settle["last"] else 0)
                settle["last"] = sizes
                if settle["stable"] < 3:
                    if time.monotonic() - settle["t0"] < 5.0:
                        return
                    print("child: the layout never settled", flush=True)
            done.append(True)
            poll.stop()
            drive(self)
        poll.timeout.connect(ready)
        poll.start(20)

    app_mod.StudioWindow.show = show
    real_stop = app_mod.StudioWindow.stop_workers_for_quit

    def stop_workers_for_quit(self):
        print("child: stop-and-wait ran", flush=True)       # counted by the parent
        return real_stop(self)

    app_mod.StudioWindow.stop_workers_for_quit = stop_workers_for_quit
    rc = app_mod.main([_SAMPLE])
    print(f"child: main returned {rc}", flush=True)
    sys.exit(rc)


# ------------------------------------------------------------------------------ the parent side
def _run(mode: str):
    """One child. Returns (exit code, stdout, stderr, close→exit seconds, its app-support dir,
    its output dir); the caller removes the two dirs. The child's TMPDIR is a folder of this
    test's, removed here — after recording, in the returned stdout, any `pacer-ui-*` temp the
    child left (`child: left pacer-ui-…`)."""
    support = tempfile.mkdtemp(prefix="pacer-test-quit-support-")
    out_dir = tempfile.mkdtemp(prefix="pacer-test-quit-out-")
    child_tmp = tempfile.mkdtemp(prefix="pacer-test-quit-tmp-")
    with open(os.path.join(out_dir, "lap1.mp4"), "wb") as f:
        f.write(_EARLIER)
    env = dict(os.environ, QT_QPA_PLATFORM="offscreen", PACER_NO_MEDIA="1",
               PACER_APP_SUPPORT_JAIL="1", PACER_APP_SUPPORT_DIR=support, TMPDIR=child_tmp)
    try:
        rc, out, err, took = _run_child(mode, env, out_dir)
        left = [n for n in os.listdir(child_tmp) if n.startswith("pacer-ui-")]
        out += "".join(f"\nchild: left {n}" for n in left)
    finally:
        _cleanup(child_tmp)
    return rc, out, err, took, support, out_dir


def _waits(out: str) -> int:
    """How many times the child's quit ran its stop-and-wait."""
    return out.count("child: stop-and-wait ran")


def _run_child(mode: str, env: dict, out_dir: str):
    argv = [sys.executable, os.path.abspath(__file__), "--child", mode, out_dir]
    # By hand only, to reproduce the layout race: PACER_TEST_QUIT_NO_SETTLE=1 drags on the first
    # poll; PACER_TEST_QUIT_SLOW_MODE=<mode> drags 300 ms later in that mode's child only.
    if os.environ.get("PACER_TEST_QUIT_NO_SETTLE"):
        argv.append("--no-settle")
    if os.environ.get("PACER_TEST_QUIT_SLOW_MODE") == mode:
        argv += ["--drive-delay-ms", "300"]
    proc = subprocess.Popen(argv,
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
    return proc.returncode, out, err, took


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


_CLEAN = {}


def _saved_prefs(support: str) -> dict:
    path = os.path.join(support, "prefs.json")
    return json.loads(_prefs(support)) if os.path.isfile(path) else {}


def _check_drag_saved(out: str, prefs: dict, how: str) -> None:
    """The grid layout on disk is EXACTLY what this child's drag left on its splitters (read back
    right after the drag) — compared within one process, so no runner's layout speed enters."""
    assert "child: the layout never settled" not in out, out[-600:]
    dragged = [ln for ln in out.splitlines() if ln.startswith("child: dragged to ")]
    assert dragged, f"[{how}] the child never dragged:\n{out[-600:]}"
    expected = json.loads(dragged[0].split("dragged to ", 1)[1])
    assert prefs.get("grid_sizes") == expected, (
        f"[{how}] the drag 0 ms before the close was not saved as dragged (its debounce never "
        f"fired?): saved {prefs.get('grid_sizes')}, dragged to {expected}")


def _clean_close():
    """The healthy close (no worker): (exit code, stdout, stderr, close→exit s, saved prefs).
    Run once per process and shared, so whichever test asks first produces it — the prefs
    comparison below can never be skipped by running that test alone."""
    if not _CLEAN:
        rc, out, err, took, support, out_dir = _run("none")
        try:
            prefs = _saved_prefs(support)
        finally:
            _cleanup(support, out_dir)
        _CLEAN["run"] = (rc, out, err, took, prefs)
    return _CLEAN["run"]


def test_a_healthy_close_is_unchanged():
    """No worker: the close runs the same teardown ONCE, `main` returns 0 itself (no hard exit),
    no thread is destroyed, no UI temp is left — and the drag left pending in its debounce is on
    disk."""
    rc, out, err, took, prefs = _clean_close()
    assert rc == 0, (rc, err[-1500:])
    assert "child: main returned 0" in out, ("main did not return: a hard exit on a healthy "
                                             f"close?\n{out[-600:]}")
    assert _DESTROYED not in err, err[-1500:]
    assert "still running when its wait ended" not in err
    assert _waits(out) == 1, f"the quit ran its stop-and-wait {_waits(out)} times, not once"
    assert "child: left pacer-ui-" not in out, out[-400:]
    _check_drag_saved(out, prefs, "clean close")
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
        assert _waits(out) == 1, f"the quit ran its stop-and-wait {_waits(out)} times, not once"
        assert took < _GRACE_READER_S, f"a prompt stop held the close {took:.2f} s"
    finally:
        _cleanup(support, out_dir)
    print(f"test_a_worker_that_stops_promptly_is_joined_not_abandoned OK (close→exit {took:.2f} s)")


def test_stuck_readers_are_left_after_their_short_grace_without_an_abort():
    """A load, a re-measure and a demo fetch, each stuck inside one read: the window hides at
    once, the process ends within the READER grace plus a margin with exit 0 (nothing of the
    user's was lost), no QThread is destroyed, one flushed log line names the three kinds — and
    the prefs on disk are what a clean close writes: the pending drag saved exactly as dragged
    (each child against its own splitters), everything else equal to the clean close's."""
    clean_prefs = _clean_close()[4]
    rc, out, err, took, support, out_dir = _run("load+remeasure+demo")
    try:
        assert _DESTROYED not in err, f"a running QThread was destroyed (exit {rc}):\n{err[-1500:]}"
        assert rc == 0, (f"a quit that left only readers exited {rc}"
                         + (" — an abort" if rc in (134, -6) else ""), err[-1500:])
        assert "child: main returned" not in out, "main returned past a running worker"
        assert _waits(out) == 1, f"the quit ran its stop-and-wait {_waits(out)} times, not once"
        assert "child: during the wait visible=False" in out, (
            f"the window stayed on screen through the wait:\n{out}")
        assert "child: left pacer-ui-" not in out, f"the hard exit left its UI temp:\n{out[-400:]}"
        log = _session_log(support)
        line = [ln for ln in log.splitlines() if "still running when its wait ended" in ln]
        assert line, f"no log line for the abandoned workers in the session log:\n{log[-1500:]}"
        for kind in ("SessionLoadWorker", "RemeasureWorker", "DemoResolveWorker"):
            assert kind in line[0], (kind, line[0])
        assert "(exit 0)" in line[0], line[0]
        assert support not in line[0] and _SAMPLE not in line[0], f"a path in the line: {line[0]}"
        assert _GRACE_READER_S <= took < _GRACE_RATIO_MAX * _GRACE_READER_S, (
            f"the close took {took:.2f} s against a {_GRACE_READER_S} s reader grace")
        prefs = _saved_prefs(support)
        _check_drag_saved(_CLEAN["run"][1], clean_prefs, "clean close")
        _check_drag_saved(out, prefs, "hard exit")
        rest = {k: v for k, v in prefs.items() if k != "grid_sizes"}
        clean_rest = {k: v for k, v in clean_prefs.items() if k != "grid_sizes"}
        assert "window_geometry" in rest and rest == clean_rest, (
            f"the prefs a hard exit left differ from a clean close's: {rest} vs {clean_rest}")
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
        assert _waits(out) == 1, f"the quit ran its stop-and-wait {_waits(out)} times, not once"
        assert "child: left pacer-ui-" not in out, f"the hard exit left its UI temp:\n{out[-400:]}"
        line = [ln for ln in _session_log(support).splitlines()
                if "still running when its wait ended" in ln]
        assert line and "VideoExportWorker" in line[0] and "(exit 1)" in line[0], line
        assert took >= _GRACE_WRITER_S, (
            f"the close left a WRITING export after {took:.2f} s, inside its {_GRACE_WRITER_S} s "
            "grace — it was given a reader's wait")
        assert took < _GRACE_RATIO_MAX * _GRACE_WRITER_S, (
            f"the close took {took:.2f} s against a {_GRACE_WRITER_S} s writer grace")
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


def test_a_quit_with_no_close_event_still_stops_the_workers_once():
    """`main`'s backstop for a quit that delivered no close event (`QApplication.quit()` may not
    send one; PySide6 6.11.2 does, so the child cases never reach it): `workers_left_at_quit` on
    a window whose close never ran asks the workers to stop and waits for them itself — a load
    honouring its cancel ends, nothing is left — and asked again it does not wait a second time."""
    from PySide6.QtWidgets import QApplication

    import studio.app as app_mod
    from studio import ingest, workers

    app = QApplication.instance() or QApplication(sys.argv)
    support = tempfile.mkdtemp(prefix="pacer-test-quit-backstop-")
    was = os.environ.get("PACER_APP_SUPPORT_DIR")
    os.environ["PACER_APP_SUPPORT_DIR"] = support
    entered, cancelled = threading.Event(), threading.Event()

    def prompt_load(_paths):
        entered.set()
        end = time.monotonic() + 10
        while not ingest._cancel.check() and time.monotonic() < end:
            time.sleep(0.005)
        if ingest._cancel.check():
            cancelled.set()
        raise OSError("stand-in read ended")

    saved = workers.Session.load
    workers.Session.load = staticmethod(prompt_load)
    win = app_mod.StudioWindow([])
    try:
        win._load_token += 1
        win._start_load_worker(win._load_token, [_SAMPLE])
        assert entered.wait(5), "the stand-in load never started"
        assert not getattr(win, "_quit_drained", False), "the close path ran — not this case"
        assert win.workers_left_at_quit() == [], "the backstop left a worker running"
        assert cancelled.is_set(), "the backstop never asked the load to stop"
        runs = []
        win.stop_workers_for_quit = lambda: runs.append(1) or []
        win.workers_left_at_quit()
        assert runs == [], "asked again, the quit ran its stop-and-wait a second time"
    finally:
        win._drain_load_workers()
        workers.Session.load = saved
        win.deleteLater()
        app.processEvents()
        if was is None:
            os.environ.pop("PACER_APP_SUPPORT_DIR", None)
        else:
            os.environ["PACER_APP_SUPPORT_DIR"] = was
        _cleanup(support)
    print("test_a_quit_with_no_close_event_still_stops_the_workers_once OK")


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
    test_a_quit_with_no_close_event_still_stops_the_workers_once()
    print(f"\n6 quit tests passed in {time.monotonic() - t0:.1f} s")
