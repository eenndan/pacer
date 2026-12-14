"""Waiting on the app's own work instead of the wall clock: `settle` and `pump_until`.

WHY. The window tests waited with fixed steps — `processEvents(); time.sleep(0.01)` until a fixed
time had passed — after every load (0.4 s), Esc (0.3 s), tab switch and click (0.1 s). Profiled on
2026-12-12, tests/test_lap_column_width.py slept 84 s of its 181 s in those loops, and
tests/test_quickest_passes.py 48 s: most of that time nothing was left to run.

WHAT `settle(seconds)` WAITS FOR. Exactly what the fixed wait let happen, and no more: it returns
as soon as nothing that the old wait would have run is still due, and at the old deadline at the
latest. Due means any of
  * an active single-shot QTimer owned by a SHOWN top-level widget or the application (the app
    puts its deferred passes on owned timers, `CentralView.showEvent` says why: the grid restores
    at 0 and 120 ms, the 400 ms debounced grid save, a toast's delay) whose remaining time ends
    BEFORE the old deadline — so
    a debounce still fires inside the wait that was there to let it fire, and one due after the
    deadline is left alone, as the fixed wait left it;
  * a static `QTimer.singleShot` (four call sites in studio/), tracked here, not yet run and due
    before the deadline;
  * a `studio.motion` transition still running;
  * a running QThread (a load, reference load, re-measure, demo fetch or export worker: every one
    goes through `QThread.start`, tracked here, because the app's workers are parentless and no
    window lists them), or a live Python thread of the app's (export pumps and probes, the demo
    fetch). A finished worker's queued `loaded` / `finished` slots run in the pass that sees it
    finished, and the wait ends only after one more quiet pass;
  * the window's ~30 Hz tick with pending work (`_tick_work`: a playback position not applied, a
    drag to drain).
And it falls back to the old fixed wait, to the full deadline, while anything is live that it
cannot see the end of: a repeating QTimer of the app's due inside the window (other than an idle
tick), a running Lap Race or compare (both act on every tick), or a QMediaPlayer with a source
(its decoding and seeks finish on the backend's own threads; players are parentless too, so
the ones given a source are tracked through `QMediaPlayer.setSource`, and one counts while the
window showing its video is shown). A timer due only after the old
deadline never ran inside the fixed wait and is not waited for. The test infrastructure's own
polls (the modal watchdog) are not the app's and are ignored.

WHAT IT DOES NOT SEE: a timer parented to no shown window (a closed window's, or an orphan
QObject's). Every app timer but the four static singleShots (tracked above) is owned by its
widget, so that is a closed window's work. Nor that work is ABOUT to start: a settle before a
worker's `start` has nothing to see, so a wait for a load is a wait on the load (`pump_until` on
its result or its signal), never a loop of settles.

CI, 2026-12-12: the first cut saw only QThreads that were children of a shown window. The app's
workers are parentless, so a settle during a reference load returned at once, a test's 30 x 0.2 s
poll for the reference ended in well under its 6 s on CI's slower runner, and
test_compare_follows_the_playhead failed. Every started QThread and every player is now tracked.

`pump_until(pred, timeout, what)` processes events until `pred()` holds (a signal's flag, a
condition), failing with `what` after `timeout` s: the same overall timeout the old loops had.
"""
import os
import sys
import threading
import time
import weakref

from PySide6.QtCore import QThread, QTimer
from PySide6.QtGui import QGuiApplication
from PySide6.QtWidgets import QApplication, QWidget

_STEP_S = 0.002
# Test infrastructure's own repeating timers and threads: never the app's work.
_INFRA = frozenset({"pacer-modal-watchdog", "pacer-hang-dump"})
_FULL = "full"          # something live whose end this cannot see: wait the whole old duration

# id -> (deadline, fired) of every static QTimer.singleShot since this module was imported.
_STATIC: dict[int, list] = {}
_ORIGINAL_SINGLE_SHOT = QTimer.singleShot


def _single_shot(msec, *rest):
    """QTimer.singleShot, unchanged, but for noting when it is due and when it has run."""
    entry = [time.monotonic() + max(0, int(msec)) / 1000.0, False]
    _STATIC[id(entry)] = entry
    if rest and callable(rest[-1]):
        fn = rest[-1]

        def run(*a):
            _STATIC.pop(id(entry), None)
            return fn(*a)
        rest = (*rest[:-1], run)
    else:
        entry[1] = True          # a receiver/SLOT form: assume run once it is due
    return _ORIGINAL_SINGLE_SHOT(msec, *rest)


QTimer.singleShot = staticmethod(_single_shot)

# Every QThread started since this module was imported, and every QMediaPlayer given a source:
# both are parentless in the app (studio/workers.py, studio/player_pane.py), so no window's
# findChildren reaches them. Weak: a released worker or a deleted pane drops out by itself.
_THREADS: weakref.WeakSet = weakref.WeakSet()
_PLAYERS: weakref.WeakSet = weakref.WeakSet()
_ORIGINAL_START = QThread.start


def _start(self, *a):
    _THREADS.add(self)
    return _ORIGINAL_START(self, *a)


QThread.start = _start

try:
    from PySide6.QtMultimedia import QMediaPlayer as _QMediaPlayer
except ImportError:          # a Qt without its multimedia module: the app cannot play either
    pass
else:
    _ORIGINAL_SET_SOURCE = _QMediaPlayer.setSource

    def _set_source(self, *a):
        _PLAYERS.add(self)
        return _ORIGINAL_SET_SOURCE(self, *a)

    _QMediaPlayer.setSource = _set_source


def _live_thread() -> bool:
    for th in list(_THREADS):
        try:
            if th.isRunning():
                return True
        except RuntimeError:       # its C++ side is gone: finished and released
            pass
    return False


def _live_player() -> bool:
    """A player with a source whose video is in a shown window (or that shows no video)."""
    for p in list(_PLAYERS):
        try:
            if p.source().isEmpty():
                continue
            out = p.videoOutput()
            if not hasattr(out, "window") or out.window().isVisible():
                return True
        except RuntimeError:
            pass
    return False

# PACER_QTWAIT_TRACE=1: count, per reason, the passes a settle waited, printed at exit — to see
# what a slow settle is waiting on.
_TRACE: dict | None = None
_SETTLE_WHY: list | None = None     # PACER_WAIT_LOG=sites: what the current settle waited on
if os.environ.get("PACER_QTWAIT_TRACE"):
    import atexit
    _TRACE = {}
    atexit.register(lambda: print(f"_qtwait waited on: {_TRACE}", file=sys.stderr))


def _app():
    return QApplication.instance()


def _owners():
    """The shown top-level widgets, and the application. Not the closed ones: a test file's
    closed windows linger until a deferred delete that a bare processEvents loop may never run,
    and walking them on every pass made the waits quadratic in the file's length. Found through
    the platform windows (`topLevelWindows`: only widgets ever shown have one), not
    `topLevelWidgets`, which also lists every menu and popup ever built: measured on
    test_quickest_passes, ~1,700 widgets by its end, and 120 s of a 255 s profile spent listing
    them, slower than the fixed waits this replaces."""
    out = [QWidget.find(w.winId()) for w in QGuiApplication.topLevelWindows() if w.isVisible()]
    return [*(w for w in out if w is not None), _app()]


# THE WINDOW'S ~30 Hz TICK (StudioWindow._tick_timer -> CentralView.tick) repeats for the window's
# whole life, so a wait that treated every repeating timer as unknowable would never end early. It
# is a poll: each branch of `CentralView.tick` acts only on pending state (a race running, a scrub
# or a map-marker drag to drain, a playback position not yet applied, a just-paused g-meter to
# re-feed, a compare's per-tick badges and pair upkeep), and with none of it pending a tick changes
# nothing. That list is read from the source of the methods below — the two ticks, the compare's
# two per-tick methods and the helpers whose answers `_compare_work` re-reads or whose effects it
# assumes (`pass_clips`, `pair_parked`, `_slider_held`, and the pause seek `_settle` with the
# `fanout_seek_b` it makes, which sets the park the next tick compares against); if any changes,
# the hashes stop matching and every wait falls back to the full fixed duration (slower, never
# wrong) until this predicate is re-read against the new code and the hashes re-recorded.
# `PARK_MOVED_S` is read live (`_PARK_MOVED_S`), so a new value needs no re-read.
# `CompareController._watch_place` (every compare tick, before the early-out) needs no branch of
# its own: it reads only pane A's time, and is idempotent for an unchanged one — one run marks
# entry's seek seen or drops the place, a second with the same time changes nothing. Pane A's time
# unchanged since the last tick is exactly what "tick: compare badges" waits for, so a pair the
# predicate calls still has had its watch run already. An entry seek not yet reported is the
# player's pending work, not the tick's (the stand-in reports at once; a real player is `_FULL`).
_TICK_SOURCES = {"StudioWindow._tick": "0f8cbd376d9c", "CentralView.tick": "826925463d7b",
                 "CompareController.tick": "761e69569a0f",
                 "CompareController._watch_place": "65f56a4de654",
                 "CompareController.keep_pair_together": "07baed806670",
                 "CompareController.pass_clips": "04c423020a14",
                 "CompareController.pair_parked": "4590180fca8f",
                 "CompareController._slider_held": "f61a45aad9d9",
                 "CompareController._settle": "a41e6e0895ce",
                 "CompareController.fanout_seek_b": "b321cf4ee654"}
_TICK_CHECKED: list = []


def _tick_sources() -> dict[str, str]:
    """{name: the first 12 hex of the sha256 of its source} for every method `_TICK_SOURCES` names."""
    import hashlib
    import inspect

    from studio.app import StudioWindow
    from studio.central_view import CentralView
    from studio.compare_controller import CompareController
    owners = {"StudioWindow": StudioWindow, "CentralView": CentralView,
              "CompareController": CompareController}
    out = {}
    for name in _TICK_SOURCES:
        owner, attr = name.split(".")
        fn = getattr(owners[owner], attr)
        out[name] = hashlib.sha256(inspect.getsource(fn).encode()).hexdigest()[:12]
    return out


def _tick_source_ok() -> bool:
    if not _TICK_CHECKED:
        got = _tick_sources()
        _TICK_CHECKED.append(got == _TICK_SOURCES)
        if got != _TICK_SOURCES:
            print(f"tests/_qtwait.py: the tick changed ({got}); settle waits the full time",
                  file=sys.stderr)
    return _TICK_CHECKED[0]


def _tick_work(win) -> str | None:
    """What the window's next tick would act on (`CentralView.tick`'s branches), or None."""
    if not _tick_source_ok():
        return f"{_FULL}: the tick changed"
    view = getattr(win, "view", None)
    if view is None or not hasattr(view, "tick"):
        return None                               # StudioWindow._tick: no view, no-op
    race = getattr(view, "race", None)
    if race is not None and race.active:
        return f"{_FULL}: a race"                 # the race runs on its own clock
    if view.scrub.is_active:
        return "tick: scrub"
    if getattr(view.map, "_marker_seek_target", None) is not None:
        return "tick: marker seek"
    pb = view._playback
    if pb.latest_t != pb.applied_t:
        return "tick: playback position"
    if (not getattr(view, "_gmeter_settled", True) and view.video.is_gmeter_visible()
            and not view.video.is_playing() and pb.applied_t is not None):
        return "tick: g-meter"
    if view.compare.active:
        return _compare_work(view)
    return None


def _compare_work(view) -> str | None:
    """What a compare's per-tick upkeep (`CompareController.tick`, `keep_pair_together`) would act
    on, or None. Both early-out on a still pair: `tick` when neither pane's time moved since its
    last run (`_compare_last_t`), `keep_pair_together` when nothing is playing and last tick's
    reads (`_was_playing`, `_pane_was_playing`, `_last_t_a`) still hold, no pause's seek is due
    and no correction or park is pending. A pane that plays moves on the wall clock: the full
    wait, as before. Measured 2026-12-13 on 37 window files: the full fallback for a compare was
    10 s of their 220 s of waits, nearly all of it a still pair."""
    c, video = view.compare, view.video
    panes = (video.pane, video.secondary)
    if any(p is not None and p.is_playing() for p in panes):
        return f"{_FULL}: a compare playing"
    if c._compare_a is not None and c._compare_b is not None and c._compare_last_t != (
            video.current_pane_time(0), video.current_pane_time(1)):
        return "tick: compare badges"
    if not c._compare or panes[1] is None:
        return None
    t_a = panes[0].current_global_time()
    if c.pass_clips() is not None:
        if any(c._pane_was_playing):
            return "tick: compare park"
        for p, parked in zip(panes, c._parked, strict=True):
            if parked is not None and abs(p.current_global_time() - parked) > _PARK_MOVED_S():
                return "tick: compare park"
    if c._pair_loop and c.pair_parked():
        return "tick: compare loop"
    if c._was_playing or c._shown_playing or c._settle_due:
        return "tick: compare pause"
    if c._correction is not None and t_a != c._correction:
        return "tick: compare correction"
    if c._last_t_a != t_a:
        return "tick: compare pane A"
    return None


def _PARK_MOVED_S() -> float:  # noqa: N802 — the app's constant, read where it lives
    from studio.compare_controller import PARK_MOVED_S
    return PARK_MOVED_S


def _pending(deadline: float) -> str | None:
    """Why the old fixed wait would still have had something to run before `deadline`, `_FULL`
    when that cannot be known, or None."""
    now = time.monotonic()
    left_ms = (deadline - now) * 1000.0
    for owner in _owners():
        for t in owner.findChildren(QTimer):
            if not t.isActive() or t.objectName() in _INFRA or t.remainingTime() > left_ms:
                continue                     # not due before the old deadline: it never ran in it
            if not t.isSingleShot():
                if t is getattr(owner, "_tick_timer", None):
                    why = _tick_work(owner)
                    if why is None:
                        continue
                    return why
                return f"{_FULL}: repeating {t.parent().metaObject().className()} {t.interval()} ms"
            return f"timer {t.objectName() or t.interval()}"
        for th in owner.findChildren(QThread):
            if th.isRunning():
                return "worker thread"
    if _live_thread():
        return "worker thread"
    for key, (due, assume_run) in list(_STATIC.items()):
        if due > deadline or (assume_run and due < now - 0.05) or due < now - 5.0:
            _STATIC.pop(key, None)     # past the window, assumed run, or its context died
        else:
            return "static single-shot"
    for th in threading.enumerate():
        if th is threading.main_thread() or th.name in _INFRA or isinstance(th, threading._DummyThread):
            continue
        return f"thread {th.name}"
    motion = sys.modules.get("studio.motion")
    if motion is not None and motion.active_count():
        return "transition"
    if _live_player():
        return f"{_FULL}: a player"
    return None


def settle(seconds: float = 0.1) -> None:
    """Process events until nothing a fixed `seconds` wait would have run is still due (module
    docstring), and for `seconds` at most."""
    app = _app()
    start = time.monotonic()
    deadline = start + seconds
    app.processEvents()
    quiet = 0
    why = None
    while time.monotonic() < deadline:
        why = _pending(deadline)
        if _TRACE is not None and why is not None:
            _TRACE[why] = _TRACE.get(why, 0) + 1
        if _SETTLE_WHY is not None and why is not None:
            _SETTLE_WHY.append(why)
        if why is not None and why.startswith(_FULL):
            while time.monotonic() < deadline:
                app.processEvents()
                time.sleep(_STEP_S)
            break
        if why is None:
            quiet += 1
            if quiet >= 2:      # quiet across one more pass: nothing the last pass posted is due
                app.processEvents()
                break
        else:
            quiet = 0
            # A timer due soon is polled finely; a thread is waited on at the old loops' 10 ms,
            # each wake-up taking the GIL from it (a session load runs in Python on its worker).
            time.sleep(_STEP_S if why.startswith("timer") else 0.01)
        app.processEvents()
    if _WAIT_LOG is not None and why is not None:      # ran to its deadline: say on what
        _log_wait("settle", why if why.startswith(_FULL) else f"deadline, {why}", start)


def pump_until(pred, timeout: float, what: str) -> None:
    """Process events until `pred()` holds; fail naming `what` after `timeout` seconds."""
    app = _app()
    start = time.monotonic()
    deadline = start + timeout
    while not pred():
        if time.monotonic() >= deadline:
            if _WAIT_LOG is not None:
                _log_wait("pump_until", f"TIMEOUT {timeout:g} s: {what}", start)
            raise AssertionError(f"waited {timeout:.0f} s for {what}")
        app.processEvents()
        if not pred():
            # Longer than settle's step: what this waits on is usually a worker thread, and each
            # wake-up takes the GIL from it.
            time.sleep(0.005)
    if _WAIT_LOG is not None and time.monotonic() - start >= _WAIT_LOG_MIN_S:
        _log_wait("pump_until", f"met: {what}", start)


# PACER_WAIT_LOG=1: every wait that ran to its deadline (a settle that fell back to the fixed wait,
# or one that ended with work still pending; a pump_until that timed out), and every pump_until
# that took 1 s or more, summed per caller and printed at exit, slowest first. A wait that runs to
# its deadline on one machine only (CI's software decode, no audio device) is a test that is not
# waiting on what it needs: this is how to find it (tests/README.md).
_WAIT_LOG: dict | None = None
_WAIT_LOG_MIN_S = 1.0


def _log_wait(kind: str, why: str, start: float) -> None:
    assert _WAIT_LOG is not None
    f = sys._getframe(2)
    while f is not None and f.f_code.co_filename == __file__:
        f = f.f_back
    # The caller and ITS caller: a file's own `_settle()` helper alone would name every site alike.
    where = " <- ".join(f"{os.path.basename(g.f_code.co_filename)}:{g.f_lineno}"
                        for g in (f, f and f.f_back) if g is not None) or "?"
    entry = _WAIT_LOG.setdefault((where, kind, why), [0, 0.0])
    entry[0] += 1
    entry[1] += time.monotonic() - start


def _print_wait_log() -> None:
    assert _WAIT_LOG is not None
    rows = sorted(_WAIT_LOG.items(), key=lambda kv: -kv[1][1])
    total = sum(v[1] for v in _WAIT_LOG.values())
    print(f"_qtwait PACER_WAIT_LOG: {total:.1f} s in {len(rows)} logged wait sites", file=sys.stderr)
    for (where, kind, why), (n, s) in rows:
        print(f"  {s:7.2f} s  {n:4d}x  {kind:10s} {where}  {why}", file=sys.stderr)


if os.environ.get("PACER_WAIT_LOG"):
    import atexit
    _WAIT_LOG = {}
    atexit.register(_print_wait_log)


# PACER_WAIT_LOG=sites: EVERY wait, summed per call site, whether or not it ran to its deadline —
# where a file's waiting seconds go. Besides `settle` and `pump_until` it times, on the main thread,
# each `time.sleep`, `processEvents`, `QTest.qWait` and `QEventLoop.exec` a test makes outside this
# module (a hand-rolled `processEvents(); time.sleep(...)` loop shows as its two lines). The site is
# the innermost tests/ frame and its caller. A diagnostic: it slows nothing it does not time, and
# conftest.py imports this module under it so a Qt-free file's sleeps are counted too.
_SITES = os.environ.get("PACER_WAIT_LOG") == "sites"
_TESTS_DIR = os.path.dirname(os.path.abspath(__file__))


def _site_of(f) -> str | None:
    """'file:line <- file:line' of the innermost tests/ frame (not this module) at or above `f`."""
    while f is not None:
        fn = f.f_code.co_filename
        if fn != __file__ and os.path.dirname(os.path.abspath(fn)) == _TESTS_DIR:
            break
        f = f.f_back
    if f is None:
        return None
    up = f.f_back
    while up is not None and up.f_code.co_filename == __file__:
        up = up.f_back
    return " <- ".join(f"{os.path.basename(g.f_code.co_filename)}:{g.f_lineno}"
                       for g in (f, up) if g is not None)


def _timed(kind: str, original):
    def wrapper(*a, **kw):
        caller = sys._getframe(1)
        if (_WAIT_LOG is None or caller.f_code.co_filename == __file__
                or threading.current_thread() is not threading.main_thread()):
            return original(*a, **kw)
        start = time.monotonic()
        try:
            return original(*a, **kw)
        finally:
            where = _site_of(caller)
            if where is not None:
                entry = _WAIT_LOG.setdefault((where, kind, "every call"), [0, 0.0])
                entry[0] += 1
                entry[1] += time.monotonic() - start
    return wrapper


if _SITES:
    _SETTLE_WHY = []
    _orig_settle, _orig_pump_until = settle, pump_until

    def settle(seconds: float = 0.1) -> None:          # noqa: F811 — the timed wrapper
        start = time.monotonic()
        _SETTLE_WHY.clear()
        _orig_settle(seconds)
        why = max(set(_SETTLE_WHY), key=_SETTLE_WHY.count) if _SETTLE_WHY else "quiet"
        where = _site_of(sys._getframe(1)) or "?"
        entry = _WAIT_LOG.setdefault((where, "settle", f"{seconds:g} s: {why}"), [0, 0.0])
        entry[0] += 1
        entry[1] += time.monotonic() - start

    def pump_until(pred, timeout: float, what: str) -> None:     # noqa: F811
        start = time.monotonic()
        try:
            _orig_pump_until(pred, timeout, what)
        finally:
            where = _site_of(sys._getframe(1)) or "?"
            entry = _WAIT_LOG.setdefault((where, "pump_until", what[:40]), [0, 0.0])
            entry[0] += 1
            entry[1] += time.monotonic() - start

    from PySide6.QtCore import QCoreApplication, QEventLoop
    from PySide6.QtTest import QTest
    time.sleep = _timed("sleep", time.sleep)
    QCoreApplication.processEvents = staticmethod(_timed("processEvents", QCoreApplication.processEvents))
    QTest.qWait = staticmethod(_timed("qWait", QTest.qWait))
    QEventLoop.exec = _timed("QEventLoop.exec", QEventLoop.exec)
