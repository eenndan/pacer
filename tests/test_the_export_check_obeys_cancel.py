"""Every ffprobe / ffmpeg an export starts before its first frame is bounded and obeys Cancel
(`export_video.export_probes`, run around `VideoExportWorker.run`).

WHY. On 0.50.0 the free-space check before the first frame asked ffprobe for the source's frame
with no time limit, the renderer asked again the same way, and neither read the cancel flag. With
an ffprobe that never answers (a stalled network volume, a wedged process) the export sat on
"Preparing lap N…" for as long as it hung: Cancel hid the dialog and stopped nothing (the export
ended 20.02 s after the click, when a 20 s stand-in gave up by itself), and closing the window
waited out the 60 s drain and aborted the process. Now each ask is polled for the flag, killed and
reaped at a Cancel, and the frame and duration asks run under `HINT_PROBE_TIMEOUT_S`.

The stand-in ffprobe is a shell script that only sleeps, and gives up by itself after
`_GIVE_UP_S`, so on a tree without the fix each hung-probe test fails by its own bounded wait, by
name, rather than hanging. Zero encodes: every renderer here is a stand-in, or the real one, which
fails at its first ask before anything else; the encoder is pinned wherever an estimate needs one.

Offscreen Qt, one window (closed at the end). Run: python tests/test_the_export_check_obeys_cancel.py
"""
import os
import signal
import subprocess
import sys
import tempfile
import threading
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ["PACER_NO_MEDIA"] = "1"

# test_export_gates diverts every store into a temp tree on import, before any window exists.
from PySide6.QtCore import QEventLoop, Qt, QTimer  # noqa: E402
from PySide6.QtWidgets import QApplication, QMessageBox, QProgressDialog, QPushButton  # noqa: E402
from test_export_gates import FakeSession, _window  # noqa: E402

from studio import export_video as ev  # noqa: E402
from studio import workers  # noqa: E402

#: How long every stand-in ffprobe sleeps before it gives up by itself.
_GIVE_UP_S = 3.0
#: Cancel to the export's end, with the probe still hung. Measured 0.03-0.06 s here (the 50 ms
#: poll, the kill and the reap); ten times that, for a runner about three times slower.
_CANCEL_BOUND_S = 0.6
EARLIER = b"the earlier export of this lap"
_LAP = "lap1.mp4"


class _Probes:
    """Stand-in ffprobe scripts in `td`, and every `subprocess.Popen` made of one while active
    (`subprocess.run` makes its child through the same name, so both are seen). Kills and reaps
    whatever is still running on the way out, whatever the test asserted."""

    def __init__(self, td: str):
        self.td = td
        self.procs: list = []

    def script(self, name: str, body: str) -> str:
        path = os.path.join(self.td, name)
        with open(path, "w") as f:
            f.write("#!/bin/sh\n" + body)
        os.chmod(path, 0o755)
        return path

    def hung(self) -> str:
        """An ffprobe that never answers: it marks its start, then sleeps (`exec`, so the pid
        Popen holds IS the sleep) until it gives up by itself."""
        return self.script("ffprobe_hung", f"touch {self.td}/started\nexec sleep {_GIVE_UP_S}\n")

    def answering(self) -> str:
        """An ffprobe that answers a 4K 59.94 frame at once, and records the argv it was given."""
        return self.script("ffprobe_ok", f"printf '%s\\n' \"$*\" >> {self.td}/argv\n"
                                         "printf '3840\\n2160\\n60000/1001\\n'\n")

    def argv(self) -> list[str]:
        try:
            with open(os.path.join(self.td, "argv")) as f:
                return f.read().splitlines()
        except FileNotFoundError:
            return []

    def started(self) -> bool:
        return os.path.exists(os.path.join(self.td, "started")) and bool(self.procs)

    def __enter__(self):
        real = self._real = subprocess.Popen
        procs, td = self.procs, self.td

        class _Seen(real):
            def __init__(self, args, *a, **k):
                super().__init__(args, *a, **k)
                if str(args[0]).startswith(td):
                    procs.append(self)
        subprocess.Popen = _Seen
        self._saved = (ev.FFPROBE, ev.free_bytes, ev.resolve_encoder, ev.HINT_PROBE_TIMEOUT_S)
        # The H.264 encoder an estimate names, pinned: its probe is a real encode.
        ev.resolve_encoder = lambda _choice: ev.SW_H264
        return self

    def __exit__(self, *_exc):
        subprocess.Popen = self._real
        ev.FFPROBE, ev.free_bytes, ev.resolve_encoder, ev.HINT_PROBE_TIMEOUT_S = self._saved
        for p in self.procs:
            if p.poll() is None:
                p.kill()
                p.wait()


def _spec(td: str, earlier: bool = True):
    out = os.path.join(td, "out", _LAP)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    if earlier:
        with open(out, "wb") as f:
            f.write(EARLIER)
    src = os.path.join(td, "GX010001.MP4")
    open(src, "wb").close()
    return ev.ExportSpec(out_path=out, lap_id=1, t0=0.0, t1=60.0, src_path=src)


class _StandIn:
    """A renderer that builds and then waits for the cancel flag, never encoding anything."""
    built: list = []

    def __init__(self, _session, spec):
        _StandIn.built.append(spec.out_path)

    def run(self, progress=None, cancel=None):
        until = time.monotonic() + _GIVE_UP_S
        while not cancel() and time.monotonic() < until:
            time.sleep(0.01)
        raise ev.CancelledError("export cancelled")


def _run_worker(spec, make_renderer, preflight, cancel_when=None, wait_s: float = 2.5 * _GIVE_UP_S):
    """The real `VideoExportWorker.run` on a plain thread, its `preflight` the controller's (the
    free-space check over the queue). `cancel_when()` true → `cancel()`, as the dialog's button.
    Returns (ok, message), the seconds from the cancel (or the start) to the end, the worker."""
    worker = workers.VideoExportWorker(object(), spec, make_renderer)
    worker.preflight = preflight
    ended, seen = threading.Event(), []
    worker.finished_export.connect(lambda ok, msg: (seen.append((ok, msg)), ended.set()),
                                   Qt.DirectConnection)
    thread = threading.Thread(target=worker.run, daemon=True, name="test-export-worker")
    t0 = time.monotonic()
    thread.start()
    if cancel_when is not None:
        until = time.monotonic() + _GIVE_UP_S
        while not cancel_when() and time.monotonic() < until:
            time.sleep(0.005)
        assert cancel_when(), "the stand-in ffprobe never started"
        t0 = time.monotonic()
        worker.cancel()
    ended.wait(wait_s)
    took = time.monotonic() - t0
    thread.join(wait_s)
    assert seen, f"the worker never ended within {wait_s:.1f} s"
    return seen[0], took, worker


def _left(spec) -> list[str]:
    return sorted(os.listdir(os.path.dirname(spec.out_path)))


def _content(spec) -> bytes:
    with open(spec.out_path, "rb") as f:
        return f.read()


def _reaped_by_kill(proc) -> bool:
    return proc.returncode == -signal.SIGKILL


def test_a_hung_probe_in_the_space_check_ends_at_cancel_and_is_reaped():
    """The free-space check's ffprobe hangs; Cancel ends the export within `_CANCEL_BOUND_S`,
    the ffprobe killed and reaped, no renderer built, the earlier file kept, no temp left.
    FAILS ON MAIN: the flag is never read there, so the export ends only when the stand-in gives
    up by itself (3.0 s after the click), and then builds the renderer."""
    _StandIn.built = []
    with tempfile.TemporaryDirectory() as td, _Probes(td) as probes:
        ev.FFPROBE = probes.hung()
        spec = _spec(td)
        (ok, msg), took, worker = _run_worker(
            spec, _StandIn, lambda: ev.guard_free_space([spec]), cancel_when=probes.started)
        assert (ok, msg) == (False, "cancelled"), (ok, msg)
        assert took < _CANCEL_BOUND_S, f"the export ended {took:.2f} s after Cancel"
        assert len(probes.procs) == 1 and _reaped_by_kill(probes.procs[0]), \
            [p.returncode for p in probes.procs]
        assert _StandIn.built == [], "a renderer was built after the Cancel"
        assert _content(spec) == EARLIER and _left(spec) == [_LAP], _left(spec)
        assert worker.keeps_earlier, "the earlier file was kept but not said to be"
    print(f"ok a hung space-check probe ends {took:.3f} s after Cancel, killed and reaped")


def test_a_hung_probe_with_no_cancel_ends_at_the_time_limit():
    """No Cancel: the check's ask ends at `HINT_PROBE_TIMEOUT_S` (0.3 s here) and refuses
    nothing; the export goes on as it does when the probe fails outright, and the REAL renderer,
    which cannot render without the frame, fails at its own ask with subprocess's timeout words
    — the existing failure path. Both ffprobes killed and reaped; the earlier file kept.
    FAILS ON MAIN: no limit, so each ask lasts until the stand-in gives up (3 s, twice), and the
    renderer fails as "could not read video stream size" instead."""
    with tempfile.TemporaryDirectory() as td, _Probes(td) as probes:
        ev.FFPROBE = probes.hung()
        ev.HINT_PROBE_TIMEOUT_S = 0.3
        spec = _spec(td)
        checked = []

        def preflight():
            ev.guard_free_space([spec])          # raises InsufficientSpaceError on a refusal
            checked.append("refused nothing")
        (ok, msg), took, worker = _run_worker(spec, ev.Renderer, preflight)
        assert checked == ["refused nothing"], checked
        assert not ok and "timed out after 0.3 seconds" in msg, msg
        assert took < 2.5, f"the two asks took {took:.2f} s"
        assert len(probes.procs) == 2 and all(map(_reaped_by_kill, probes.procs)), \
            [p.returncode for p in probes.procs]
        assert _content(spec) == EARLIER and _left(spec) == [_LAP], _left(spec)
        assert worker.keeps_earlier
    print(f"ok a hung probe with no Cancel ends at the limit: check refused nothing, render "
          f"failed as a timeout ({took:.2f} s)")


def test_a_probe_that_answers_gives_the_same_frame_and_the_same_refusal_in_the_worker():
    """The healthy path is main's: inside the worker the ask gets the same argv, one child per
    ask, the same parsed frame, and the free-space check the same refusal sentence one byte under
    its floor and none at it, as the same calls made outside any worker (main's plain
    `subprocess.run`). A pin of unchanged behaviour: it passes on main too."""
    with tempfile.TemporaryDirectory() as td, _Probes(td) as probes:
        ev.FFPROBE = probes.answering()
        spec = _spec(td, earlier=False)
        outside = ev.probe_video_size(spec.source.probe_path)
        assert outside == (3840, 2160, 60000 / 1001), outside
        need = int(ev.estimate_spec_bytes(spec) * ev.FREE_SPACE_FLOOR_FRACTION[ev.SW_H264])
        ev.free_bytes = lambda _p, purgeable=True: need - 1
        try:
            ev.guard_free_space([spec])
        except ev.InsufficientSpaceError as exc:
            refusal = str(exc)
        else:
            raise AssertionError("one byte under the floor was not refused outside the worker")
        argv_out, kids_out = probes.argv(), len(probes.procs)
        assert kids_out == len(argv_out) == 3, (kids_out, argv_out)

        (ok, msg), _took, _w = _run_worker(spec, _StandIn, lambda: ev.guard_free_space([spec]))
        assert (ok, msg) == (False, refusal), msg
        inside = []

        class _Asks(_StandIn):
            def __init__(self, session, s):
                inside.append(ev.probe_video_size(s.source.probe_path))
                raise RuntimeError("the stand-in stops here")
        ev.free_bytes = lambda _p, purgeable=True: need
        (ok, msg), _took, _w = _run_worker(spec, _Asks, lambda: ev.guard_free_space([spec]))
        assert (ok, msg) == (False, "the stand-in stops here"), msg   # the check let it through
        assert inside == [outside], inside
        argv_in = probes.argv()[len(argv_out):]
        assert argv_in == [argv_out[0]] * 3, (argv_in, argv_out)
        assert len(probes.procs) - kids_out == 3, "an ask in the worker started an extra child"
    print("ok an answering probe: same argv, frame and refusal in the worker as outside it")


def test_an_encoder_probe_the_render_waits_on_is_left_at_cancel():
    """The renderer waits on an encoder probe (`_ask_probe`) that hangs: Cancel ends the wait
    within `_CANCEL_BOUND_S`. The probe itself runs on its own thread, shared with the dialog's
    warm-up, and its own ffmpeg timeouts end it; only the wait is cancelled.
    FAILS ON MAIN: the wait runs until the probe ends (3.0 s here)."""
    probe = ev._EncoderProbe(wait_s=2 * _GIVE_UP_S)
    release, asked = threading.Event(), threading.Event()

    def run():
        asked.set()
        release.wait(_GIVE_UP_S)
        return True

    class _Waits(_StandIn):
        def __init__(self, session, s):
            ev._ask_probe(probe, run)
            super().__init__(session, s)
    _StandIn.built = []
    try:
        with tempfile.TemporaryDirectory() as td:
            spec = _spec(td)
            (ok, msg), took, _w = _run_worker(spec, _Waits, None, cancel_when=asked.is_set)
            assert (ok, msg) == (False, "cancelled"), (ok, msg)
            assert took < _CANCEL_BOUND_S, f"the wait ended {took:.2f} s after Cancel"
            assert _StandIn.built == [] and _content(spec) == EARLIER and _left(spec) == [_LAP]
    finally:
        release.set()
    print(f"ok an encoder probe's wait ends {took:.3f} s after Cancel")


def test_cancel_on_the_real_dialog_during_preparing_says_video_export_cancelled():
    """The real `_run_video_export`: Cancel clicked on "Preparing…" while the check's ffprobe
    hangs ends the export within `_CANCEL_BOUND_S` with the existing words — "video export
    cancelled", the earlier file said kept — and no box; the ffprobe killed and reaped, no temp
    left. FAILS ON MAIN: the dialog hid, and the export ended only when the stand-in gave up."""
    app = QApplication.instance() or QApplication([])
    win = _window(FakeSession())
    win.show()
    boxes, st = [], {}
    saved_exec = QMessageBox.exec
    QMessageBox.exec = lambda box, *_a, **_k: boxes.append(box.text()) or 0
    _StandIn.built = []
    try:
        with tempfile.TemporaryDirectory() as td, _Probes(td) as probes:
            ev.FFPROBE = probes.hung()
            spec = _spec(td)

            def poll():
                dlg = QApplication.activeModalWidget()
                if "clicked" not in st and probes.started() and isinstance(dlg, QProgressDialog):
                    st["label"] = dlg.labelText()
                    st["clicked"] = time.monotonic()
                    next(b for b in dlg.findChildren(QPushButton) if b.text() == "Cancel").click()
                if "clicked" in st and "ended" not in st and win._video_worker is None:
                    st["ended"] = time.monotonic() - st["clicked"]
            timer = QTimer()
            timer.timeout.connect(poll)
            timer.start(5)
            try:
                win.statusBar().clearMessage()
                win.exports._run_video_export([spec], 0, make_renderer=_StandIn)
                loop = QEventLoop()
                until = QTimer()
                until.timeout.connect(lambda: "ended" in st and loop.quit())
                until.start(5)
                QTimer.singleShot(int(2.5 * _GIVE_UP_S * 1000), loop.quit)
                loop.exec()
                until.stop()
            finally:
                timer.stop()
            assert "clicked" in st, "Cancel was never clicked on the Preparing dialog"
            assert st["label"].startswith("Preparing"), st["label"]
            assert "ended" in st, "the export never ended"
            assert st["ended"] < _CANCEL_BOUND_S, f"the export ended {st['ended']:.2f} s after Cancel"
            status = win.statusBar().currentMessage()
            assert status.startswith("video export cancelled") and "kept" in status, status
            assert boxes == [], boxes
            assert len(probes.procs) == 1 and _reaped_by_kill(probes.procs[0])
            assert _StandIn.built == [] and _content(spec) == EARLIER and _left(spec) == [_LAP]
    finally:
        QMessageBox.exec = saved_exec
        win.close()
        app.processEvents()
    print(f"ok Cancel on Preparing ends the export {st['ended']:.3f} s later: {status!r}")


if __name__ == "__main__":
    test_a_hung_probe_in_the_space_check_ends_at_cancel_and_is_reaped()
    test_a_hung_probe_with_no_cancel_ends_at_the_time_limit()
    test_a_probe_that_answers_gives_the_same_frame_and_the_same_refusal_in_the_worker()
    test_an_encoder_probe_the_render_waits_on_is_left_at_cancel()
    test_cancel_on_the_real_dialog_during_preparing_says_video_export_cancelled()
    print("ALL OK")
