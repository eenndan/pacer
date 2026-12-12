"""Every ffprobe / ffmpeg an export starts before its first frame is bounded and obeys Cancel
(`export_video.export_probes`, run around `VideoExportWorker.run`).

WHY. On 0.50.0 the free-space check before the first frame asked ffprobe for the source's frame
with no time limit, the renderer asked again the same way, and neither read the cancel flag. With
an ffprobe that never answers (a stalled network volume, a wedged process) the export sat on
"Preparing lap N…" for as long as it hung: Cancel hid the dialog and stopped nothing (the export
ended 20.02 s after the click, when a 20 s stand-in gave up by itself), and closing the window
waited out the 60 s drain and aborted the process. Now each ask is polled for the flag and killed
at a Cancel; the check's asks run under `HINT_PROBE_TIMEOUT_S` and ask each source once, the
renderer's under the far longer `RENDER_PROBE_TIMEOUT_S` (a slow source that rendered on 0.50.0
still renders); a killed child is waited for at most `_PROBE_KILL_WAIT_S`; and an ask that timed
out says so in the failure box, not "the encoder stopped".

The stand-in ffprobe is a shell script that only sleeps, and gives up by itself after
`_GIVE_UP_S`, so on a tree without the fix each hung-probe test fails by its own bounded wait, by
name, rather than hanging. Limits are patched small (tenths of a second) for the same reason.
Zero encodes: every renderer here is a stand-in, or the real one, which fails at its first ask
before anything else; the encoder is pinned wherever an estimate needs one.

Offscreen Qt, one window (closed after each use). Run:
python tests/test_the_export_check_obeys_cancel.py
"""
import logging
import os
import signal
import subprocess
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
from PySide6.QtCore import QEventLoop, Qt, QTimer  # noqa: E402
from PySide6.QtWidgets import QApplication, QMessageBox, QProgressDialog, QPushButton  # noqa: E402
from test_export_gates import FakeSession, _window  # noqa: E402

from studio import export_video as ev  # noqa: E402
from studio import workers  # noqa: E402

#: How long every stand-in ffprobe sleeps before it gives up by itself.
_GIVE_UP_S = 3.0
#: Cancel to the export's end, with the probe still hung. Measured 0.01-0.06 s here (the 50 ms
#: poll and the kill); ten times that, for a runner about three times slower.
_CANCEL_BOUND_S = 0.6
#: The limits, patched this small so a regression fails by its own bounded wait.
_CHECK_S, _RENDER_S = 0.2, 0.5
EARLIER = b"the earlier export of this lap"
_LAP = "lap1.mp4"
_PATCHED = ("FFPROBE", "FFMPEG", "free_bytes", "resolve_encoder", "HINT_PROBE_TIMEOUT_S",
            "RENDER_PROBE_TIMEOUT_S", "_LISTING_TIMEOUT_S", "_PROBE_KILL_WAIT_S")
_MISSING = object()
_WINDOW = []


def _the_window():
    """The one window this file opens; each dialog test closes it, and a closed StudioWindow runs
    the next export as before."""
    if not _WINDOW:
        _WINDOW.append(_window(FakeSession()))
    return _WINDOW[0]


class _Probes:
    """Stand-in ffprobe scripts in `td`, and every `subprocess.Popen` made of one while active
    (`subprocess.run` makes its child through the same name, so both are seen). `unkillable`: a
    child that ignores the kill, as one stuck in uninterruptible I/O does. Kills and reaps whatever
    is still running on the way out, whatever the test asserted, and restores every patched name."""

    def __init__(self, td: str, unkillable: bool = False):
        self.td = td
        self.procs: list = []
        self.unkillable = unkillable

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

    def answering(self, after: float = 0.0) -> str:
        """An ffprobe that answers a 4K 59.94 frame after `after` s, recording the argv it got."""
        wait = f"sleep {after}\n" if after else ""
        return self.script("ffprobe_ok", f"{wait}printf '%s\\n' \"$*\" >> {self.td}/argv\n"
                                         "printf '3840\\n2160\\n60000/1001\\n'\n")

    def argv(self) -> list[str]:
        try:
            with open(os.path.join(self.td, "argv")) as f:
                return f.read().splitlines()
        except FileNotFoundError:
            return []

    def started(self) -> bool:
        return os.path.exists(os.path.join(self.td, "started")) and bool(self.procs)

    def reset(self) -> None:
        for p in self.procs:
            if p.poll() is None:
                p._really_kill()
                p.wait()
        self.procs.clear()
        try:
            os.remove(os.path.join(self.td, "started"))
        except FileNotFoundError:
            pass

    def __enter__(self):
        real = self._real = subprocess.Popen
        procs, td, unkillable = self.procs, self.td, self.unkillable

        class _Seen(real):
            def __init__(self, args, *a, **k):
                super().__init__(args, *a, **k)
                if str(args[0]).startswith(td):
                    procs.append(self)

            def _really_kill(self):
                real.kill(self)

            def kill(self):
                if not (unkillable and self in procs):
                    real.kill(self)
        subprocess.Popen = _Seen
        self._saved = {n: getattr(ev, n, _MISSING) for n in _PATCHED}
        # The H.264 encoder an estimate names, pinned: its probe is a real encode.
        ev.resolve_encoder = lambda _choice: ev.SW_H264
        return self

    def __exit__(self, *_exc):
        subprocess.Popen = self._real
        for name, value in self._saved.items():
            if value is _MISSING:
                if hasattr(ev, name):
                    delattr(ev, name)
            else:
                setattr(ev, name, value)
        for p in self.procs:
            if p.poll() is None:
                p._really_kill()
                p.wait()


def _spec(td: str, earlier: bool = True, lap: int = 1, name: str = "GX010001.MP4"):
    out = os.path.join(td, "out", f"lap{lap}.mp4")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    if earlier:
        with open(out, "wb") as f:
            f.write(EARLIER)
    src = os.path.join(td, name)
    if not os.path.exists(src):
        open(src, "wb").close()
    return ev.ExportSpec(out_path=out, lap_id=lap, t0=60.0 * (lap - 1), t1=60.0 * lap,
                         src_path=src)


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


def _the_check(spec_list):
    def preflight():
        ev.guard_free_space(spec_list)        # raises InsufficientSpaceError on a refusal
        preflight.outcome = "refused nothing"
    preflight.outcome = None
    return preflight


def test_a_hung_probe_in_the_space_check_ends_at_cancel_and_is_reaped():
    """The free-space check's ffprobe hangs; Cancel ends the export within `_CANCEL_BOUND_S`,
    the ffprobe killed and reaped, no renderer built, the earlier file kept, no temp left.
    FAILS ON 0.50.0: the flag is never read there, so the export ends only when the stand-in
    gives up by itself (3.0 s after the click), and then builds the renderer."""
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


def test_the_check_asks_a_hung_source_once_however_many_laps_are_queued():
    """Five laps of one recording, its ffprobe hung: the check asks it ONCE, gives up at its own
    limit, and refuses nothing. FAILS ON THE PREVIOUS HEAD (447d5301): only answers were kept,
    so the source was asked again for every lap — 5 asks, 5 limits (150 s at the real 30 s)."""
    with tempfile.TemporaryDirectory() as td, _Probes(td) as probes:
        ev.FFPROBE = probes.hung()
        ev.HINT_PROBE_TIMEOUT_S = _CHECK_S
        ev.free_bytes = lambda _p, purgeable=True: 0          # anything known would be refused
        specs = [_spec(td, earlier=False, lap=k) for k in range(1, 6)]
        check = _the_check(specs)
        t0 = time.monotonic()
        with ev.export_probes(lambda: False):
            check()
        took = time.monotonic() - t0
        assert check.outcome == "refused nothing", check.outcome
        assert len(probes.procs) == 1, f"the check asked the one source {len(probes.procs)} times"
        assert _reaped_by_kill(probes.procs[0])
        assert took < _CHECK_S + _CANCEL_BOUND_S, f"the check took {took:.2f} s"
    print(f"ok five laps of a hung source: one ask, refused nothing ({took:.2f} s)")


def test_a_slow_source_past_the_checks_limit_still_renders():
    """A source that answers after 0.6 s: past the check's limit (0.2 s here: the check shrugs and
    refuses nothing), within the renderer's (1.5 s here): the renderer gets the frame and the
    export completes, as it did on 0.50.0 for a source slower than 30 s. FAILS ON THE PREVIOUS
    HEAD: the renderer's ask ran under the check's limit and the export failed as a timeout."""
    with tempfile.TemporaryDirectory() as td, _Probes(td) as probes:
        ev.FFPROBE = probes.answering(after=0.6)
        ev.HINT_PROBE_TIMEOUT_S, ev.RENDER_PROBE_TIMEOUT_S = _CHECK_S, 1.5
        spec = _spec(td)
        inside = []

        class _Asks(_StandIn):
            def __init__(self, session, s):
                inside.append(ev.probe_video_size(s.source.probe_path))
                super().__init__(session, s)

            def run(self, progress=None, cancel=None):
                with open(self._out, "wb") as f:
                    f.write(b"the new render")
                return SimpleNamespace(out_path=self._out, frames=1, notes=())

        def build(session, s):
            r = _Asks(session, s)
            r._out = s.out_path
            return r
        check = _the_check([spec])
        (ok, msg), took, _w = _run_worker(spec, build, check)
        assert check.outcome == "refused nothing", check.outcome
        assert (ok, msg) == (True, ""), msg
        assert inside == [(3840, 2160, 60000 / 1001)], inside
        assert [p.returncode for p in probes.procs] == [-signal.SIGKILL, 0], \
            [p.returncode for p in probes.procs]
        assert _content(spec) == b"the new render" and _left(spec) == [_LAP], _left(spec)
    print(f"ok a source slower than the check's limit still renders ({took:.2f} s)")


def test_a_hung_probe_with_no_cancel_ends_at_the_limits_and_says_so():
    """No Cancel: the check's ask ends at its limit and refuses nothing; the REAL renderer, which
    cannot render without the frame, fails at its own (longer) limit with a `ProbeTimeoutError`,
    whose words say the video file did not answer. Both ffprobes killed and reaped; the earlier
    file kept. FAILS ON 0.50.0: no limit, so each ask lasts until the stand-in gives up (3 s,
    twice) and the renderer fails as "could not read video stream size"; on the previous head the
    renderer's ask ran under the check's limit and its words were subprocess's alone."""
    with tempfile.TemporaryDirectory() as td, _Probes(td) as probes:
        ev.FFPROBE = probes.hung()
        ev.HINT_PROBE_TIMEOUT_S, ev.RENDER_PROBE_TIMEOUT_S = _CHECK_S, _RENDER_S
        spec = _spec(td)
        check = _the_check([spec])
        (ok, msg), took, worker = _run_worker(spec, ev.Renderer, check)
        assert check.outcome == "refused nothing", check.outcome
        assert not ok and ev.is_probe_timeout(msg), msg
        assert f"timed out after {_RENDER_S} seconds" in msg, msg
        assert took < _CHECK_S + _RENDER_S + 2 * _CANCEL_BOUND_S, f"the two asks took {took:.2f} s"
        assert len(probes.procs) == 2 and all(map(_reaped_by_kill, probes.procs)), \
            [p.returncode for p in probes.procs]
        assert _content(spec) == EARLIER and _left(spec) == [_LAP], _left(spec)
        assert worker.keeps_earlier
    print(f"ok a hung probe with no Cancel: check refused nothing, render failed as a timeout "
          f"({took:.2f} s)")


def test_a_child_that_will_not_die_does_not_hold_the_cancel():
    """The killed ffprobe does not die (as one stuck in uninterruptible I/O on a dead share
    would): the ask waits for it only `_PROBE_KILL_WAIT_S` (0.2 s here), logs one line, closes its
    pipe ends and ends as cancelled. FAILS ON THE PREVIOUS HEAD: `proc.wait()` and the context
    manager's exit waited with no limit, until the stand-in gave up by itself (3 s)."""
    lines = []

    class _Log(logging.Handler):
        def emit(self, record):
            lines.append(record.getMessage())
    log, logger = _Log(), logging.getLogger("studio.export_video")
    logger.addHandler(log)
    try:
        with tempfile.TemporaryDirectory() as td, _Probes(td, unkillable=True) as probes:
            ev.FFPROBE = probes.hung()
            ev._PROBE_KILL_WAIT_S = 0.2
            spec = _spec(td)
            (ok, msg), took, _w = _run_worker(
                spec, _StandIn, lambda: ev.guard_free_space([spec]), cancel_when=probes.started)
            assert (ok, msg) == (False, "cancelled"), (ok, msg)
            assert took < 0.2 + _CANCEL_BOUND_S, f"the export ended {took:.2f} s after Cancel"
            proc = probes.procs[0]
            assert proc.poll() is None, "the stand-in was meant to outlive the kill"
            assert proc.stdout.closed and proc.stderr.closed, "our pipe ends were left open"
            assert any("has not exited" in m for m in lines), lines
    finally:
        logger.removeHandler(log)
    print(f"ok a child that ignores the kill: cancelled {took:.3f} s after the click")


# Every ask an export can make before its first frame, and what it returns when it gives up on
# its own (a timeout): the size raises, the rest are best-effort and answer "unknown".
_ASKS = {
    "size": lambda src: ev.probe_video_size(src),
    "duration": lambda src: ev.probe_source_duration(ev.single_file_source(src)),
    "clock": lambda src: ev.probe_source_clock(src),
    "time base": lambda src: ev.source_tick(src),
    "encoder listing": lambda _src: ev.videotoolbox_encoder_available(),
    "hwaccel listing": lambda _src: ev.videotoolbox_decode_available(),
}
_LISTINGS = (ev.videotoolbox_encoder_available, ev.videotoolbox_decode_available)


def _ask_in_a_run(ask, src, cancel) -> tuple:
    """`ask(src)` on its own thread inside `export_probes(cancel)`: (returned, raised, seconds)."""
    got = {}

    def go():
        t0 = time.monotonic()
        with ev.export_probes(cancel):
            try:
                got["value"] = ask(src)
            except BaseException as exc:  # noqa: BLE001 — the outcome under test
                got["raised"] = exc
        got["took"] = time.monotonic() - t0
    thread = threading.Thread(target=go, daemon=True, name="test-ask")
    thread.start()
    return thread, got


def test_every_ask_before_frame_0_obeys_cancel_and_ends_by_itself():
    """For each kind of ask (`_ASKS`), its ffprobe / ffmpeg hung: a Cancel raises `CancelledError`
    within `_CANCEL_BOUND_S`, the child reaped; and with no Cancel it ends at its own limit
    (patched to `_CHECK_S`), the child reaped. FAILS on a duration ask with its limit removed (it
    runs until the stand-in gives up) or swallowing `CancelledError` (it returns "unknown")."""
    cached = [getattr(f, "_cached", None) for f in _LISTINGS]
    try:
        with tempfile.TemporaryDirectory() as td, _Probes(td) as probes:
            ev.FFPROBE = ev.FFMPEG = probes.hung()
            for n, (kind, ask) in enumerate(_ASKS.items()):
                for cancelled in (True, False):
                    # A Cancel case gets a limit past the stand-in's own end, so only the Cancel
                    # can end it in time; the other, the small one it must end at by itself.
                    limit = 2 * _GIVE_UP_S if cancelled else _CHECK_S
                    ev.RENDER_PROBE_TIMEOUT_S = ev._LISTING_TIMEOUT_S = limit
                    for f in _LISTINGS:
                        f._cached = None                       # asked again, not remembered
                    probes.reset()
                    src = os.path.join(td, f"GX01{n}{int(cancelled)}01.MP4")   # its own caches
                    open(src, "wb").close()
                    flag = threading.Event()
                    thread, got = _ask_in_a_run(ask, src, flag.is_set)
                    if cancelled:
                        until = time.monotonic() + _GIVE_UP_S
                        while not probes.started() and time.monotonic() < until:
                            time.sleep(0.005)
                        assert probes.started(), f"{kind}: the stand-in never started ({got})"
                        t0 = time.monotonic()
                        flag.set()
                    else:
                        t0 = time.monotonic()
                    thread.join(2 * _GIVE_UP_S)
                    took = time.monotonic() - t0
                    assert len(probes.procs) == 1 and _reaped_by_kill(probes.procs[0]), \
                        (kind, cancelled, [p.returncode for p in probes.procs])
                    if cancelled:
                        assert isinstance(got.get("raised"), ev.CancelledError), (kind, got)
                        assert took < _CANCEL_BOUND_S, f"{kind}: ended {took:.2f} s after Cancel"
                    else:
                        timeout = getattr(ev, "ProbeTimeoutError", subprocess.TimeoutExpired)
                        assert (isinstance(got.get("raised"), timeout)
                                or ("raised" not in got and not got.get("value"))), (kind, got)
                        assert took < _CHECK_S + _CANCEL_BOUND_S, \
                            f"{kind}: no Cancel, ended after {took:.2f} s"
    finally:
        for f, value in zip(_LISTINGS, cached, strict=True):
            f._cached = value
    print(f"ok every ask ({', '.join(_ASKS)}): Cancel and its own limit both end it")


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
    FAILS ON 0.50.0: the wait runs until the probe ends (3.0 s here)."""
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


def _export_on_the_dialog(spec, make_renderer, probes, click_cancel: bool) -> dict:
    """`spec` through the real `_run_video_export` on the one window; `click_cancel`: Cancel is
    clicked on "Preparing…" once the stand-in ffprobe runs. Returns the boxes raised (body and
    details), the label at the click, seconds from the click (or the start) to the end, status."""
    app = QApplication.instance() or QApplication([])
    win = _the_window()
    win.show()
    boxes, st = [], {}
    saved_exec = QMessageBox.exec
    QMessageBox.exec = lambda box, *_a, **_k: boxes.append(
        {"body": box.text(), "details": box.detailedText()}) or 0
    st["t0"] = time.monotonic()

    def poll():
        dlg = QApplication.activeModalWidget()
        if (click_cancel and "clicked" not in st and probes.started()
                and isinstance(dlg, QProgressDialog)):
            st["label"] = dlg.labelText()
            st["clicked"] = st["t0"] = time.monotonic()
            next(b for b in dlg.findChildren(QPushButton) if b.text() == "Cancel").click()
        if (not click_cancel or "clicked" in st) and "ended" not in st and \
                win._video_worker is None and win.exports._video_batch is None:
            st["ended"] = time.monotonic() - st["t0"]
    timer = QTimer()
    timer.timeout.connect(poll)
    timer.start(5)
    try:
        win.statusBar().clearMessage()
        win.exports._run_video_export([spec], 0, make_renderer=make_renderer)
        loop = QEventLoop()
        until = QTimer()
        until.timeout.connect(lambda: "ended" in st and loop.quit())
        until.start(5)
        QTimer.singleShot(int(2.5 * _GIVE_UP_S * 1000), loop.quit)
        loop.exec()
        until.stop()
    finally:
        timer.stop()
        QMessageBox.exec = saved_exec
        win.close()
        app.processEvents()
    st.update(boxes=boxes, status=win.statusBar().currentMessage())
    return st


def test_cancel_on_the_real_dialog_during_preparing_says_video_export_cancelled():
    """The real `_run_video_export`: Cancel clicked on "Preparing…" while the check's ffprobe
    hangs ends the export within `_CANCEL_BOUND_S` with the existing words — "video export
    cancelled", the earlier file said kept — and no box; the ffprobe killed and reaped, no temp
    left. FAILS ON 0.50.0: the dialog hid, and the export ended only when the stand-in gave up."""
    _StandIn.built = []
    with tempfile.TemporaryDirectory() as td, _Probes(td) as probes:
        ev.FFPROBE = probes.hung()
        spec = _spec(td)
        st = _export_on_the_dialog(spec, _StandIn, probes, click_cancel=True)
        assert "clicked" in st, "Cancel was never clicked on the Preparing dialog"
        assert st["label"].startswith("Preparing"), st["label"]
        assert "ended" in st, "the export never ended"
        assert st["ended"] < _CANCEL_BOUND_S, f"the export ended {st['ended']:.2f} s after Cancel"
        assert st["status"].startswith("video export cancelled") and "kept" in st["status"], st
        assert st["boxes"] == [], st["boxes"]
        assert len(probes.procs) == 1 and _reaped_by_kill(probes.procs[0])
        assert _StandIn.built == [] and _content(spec) == EARLIER and _left(spec) == [_LAP]
    print(f"ok Cancel on Preparing ends the export {st['ended']:.3f} s later: {st['status']!r}")


def test_a_probe_that_times_out_says_the_video_file_did_not_answer():
    """The real dialog, the real renderer, the source's ffprobe hung and no Cancel: the failure
    box says the video file did not answer in time and that the earlier file was kept, with
    subprocess's words behind Details — never "the encoder stopped partway through": the encoder
    never started. FAILS ON THE PREVIOUS HEAD: the box said "The encoder stopped partway through."
    """
    with tempfile.TemporaryDirectory() as td, _Probes(td) as probes:
        ev.FFPROBE = probes.hung()
        ev.HINT_PROBE_TIMEOUT_S, ev.RENDER_PROBE_TIMEOUT_S = _CHECK_S, _RENDER_S
        spec = _spec(td)
        st = _export_on_the_dialog(spec, ev.Renderer, probes, click_cancel=False)
        assert "ended" in st and len(st["boxes"]) == 1, st
        body, details = st["boxes"][0]["body"], st["boxes"][0]["details"]
        assert ("The video file did not answer in time — the disk or network share holding it "
                "may be slow or disconnected. Nothing was changed.") in body, body
        assert "encoder stopped" not in body, body
        assert "lap1.mp4" in body and "kept" in body, body
        assert f"timed out after {_RENDER_S} seconds" in details, details
        assert all(map(_reaped_by_kill, probes.procs)) and len(probes.procs) == 2
        assert _content(spec) == EARLIER and _left(spec) == [_LAP], _left(spec)
    print("ok a timed-out probe's box: the video file did not answer, the earlier file kept")


if __name__ == "__main__":
    test_a_hung_probe_in_the_space_check_ends_at_cancel_and_is_reaped()
    test_the_check_asks_a_hung_source_once_however_many_laps_are_queued()
    test_a_slow_source_past_the_checks_limit_still_renders()
    test_a_hung_probe_with_no_cancel_ends_at_the_limits_and_says_so()
    test_a_child_that_will_not_die_does_not_hold_the_cancel()
    test_every_ask_before_frame_0_obeys_cancel_and_ends_by_itself()
    test_a_probe_that_answers_gives_the_same_frame_and_the_same_refusal_in_the_worker()
    test_an_encoder_probe_the_render_waits_on_is_left_at_cancel()
    test_cancel_on_the_real_dialog_during_preparing_says_video_export_cancelled()
    test_a_probe_that_times_out_says_the_video_file_did_not_answer()
    print("ALL OK")
