"""Load / reference LIFECYCLE tests — the five riskiest untested user-facing paths, the
success-path strand, and the reference-load guards that only existed in a docstring.

Every test here drives a REAL StudioWindow through its PRODUCTION slots. That is the whole point:
the paths below are the ones where "the code obviously does X" and the code did not, and a mirror
test (one that re-implements the body next to the body) would have agreed with the bug.

WHAT EACH PINS, AND HOW IT USED TO FAIL

  * the load-SUCCESS strand (§3.4) — `_on_session_loaded` commits `self.session`, then calls
    `_build_ui()` inside try/**finally** with no except. A raising `CentralView.__init__` left the
    session committed, `self.view` None, the control-less "Loading telemetry…" card up forever and
    `loadFinished` never emitted; and because the slot runs on a QUEUED connection, PySide prints
    the traceback and returns, so nothing else in the app learns the load ended. This is the exact
    shape of the #164 brick, on the one door that was never shut. The FAILURE path was hardened
    against it explicitly — its twin was not. Same for the two other unguarded `_build_ui()` calls
    (`_cancel_load`, `_on_load_failed`), where the rebuild IS the recovery.

  * the reference-load guards (§3.5) — `_start_reference_load`'s docstring promised single-flight
    and supersede; the body bumped a token and started a worker unconditionally, so N rapid picks
    ran N concurrent full `Session.load`s. And `_apply_reference_change` dereferenced `self.view`
    unguarded, so a reference landing during a primary RELOAD (view already disposed by the loading
    card) raised inside a queued slot. Zero tests referenced `_load_reference_file` /
    `_on_reference_load_failed` / `_clear_reference` / `_enter_cross_compare`.

  * closeEvent mid-load and mid-EXPORT (§3.7.1) — `_video_worker` was held on an attribute and
    NOWHERE else, so `closeEvent`'s drain (which exists precisely so no QThread is destroyed
    mid-run) walked past the one worker that can still be running minutes later.

  * `_load_full_recording` (§3.7.2) — zero references anywhere; it is a reload-while-loaded, the
    #164 shape.

  * `_forget_recording` (§3.7.3) — the existing tests in test_data_safety.py re-implement the body
    beside it. This one EXECUTES the real method and asserts the ORDERING that makes it safe
    (remove → save → _disable_sidecar_if_open → os.remove) plus the invariant that the media file
    is never touched.

  * `_on_worker_finished`'s queued restart (§3.7.4) — "open B while A is loading" silently dropping
    B would ship green.

  * `stats_ideal.IdealSection._on_row_selected` (§3.7.5) — the newest interactive surface; its content was
    exhaustively tested and its row selection never once driven.

  * the loading card's determinism (§3.8) — see
    `test_the_loading_card_is_deterministic_while_the_event_loop_runs` for the probe verdict.

Real Qt + real worker QThreads, so run offscreen:
    QT_QPA_PLATFORM=offscreen PACER_NO_MEDIA=1 python tests/test_load_lifecycle.py
"""
import faulthandler
import os
import sys
import tempfile
import threading
import time
from types import SimpleNamespace

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

# The inert media triplet (no decoder/audio device) — set BEFORE importing the studio widgets.
os.environ["PACER_NO_MEDIA"] = "1"
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from PySide6.QtCore import QEvent, QObject, Qt, Signal  # noqa: E402
from PySide6.QtTest import QTest  # noqa: E402
from PySide6.QtWidgets import QApplication, QLayout, QMessageBox, QWidget  # noqa: E402

_APP = QApplication.instance() or QApplication([])

from studio import library, prefs  # noqa: E402

# ------------------------------------------------------------------ user-data quarantine
# NOTHING in this file may touch the real ~/Library/Application Support/pacer. Both stores are
# diverted for the whole module BEFORE any window is built: `_on_session_loaded` upserts into the
# library on every successful load, and a window's __init__ reads prefs. The temp dir is held open
# for the process lifetime on purpose — a window built in one test can still write during another's
# teardown.
_SANDBOX = tempfile.TemporaryDirectory(prefix="pacer-lifecycle-")
library._app_support_dir = lambda: _SANDBOX.name
prefs._app_support_dir = lambda: _SANDBOX.name

import test_central_view_realqt as _realqt  # noqa: E402

import pacer  # noqa: E402
from studio import app as app_mod
from studio import export_controller, ingest  # noqa: E402
from studio import sidecar as sidecar_mod  # noqa: E402
from studio import workers as workers_mod  # noqa: E402
from studio.overlays import WelcomeView  # noqa: E402

# Every dialog raised, as (title, text). BOTH shapes have to be intercepted or the suite blocks
# forever on a real modal: the load/build failures build a QMessageBox INSTANCE and call exec() on
# it (so the instance method is the seam), while the reference paths call the STATIC helpers, which
# construct and exec entirely in C++ where a patched instance method is never reached.
#
# The instance dialogs record no title on purpose: macOS DROPS a QMessageBox's window title, so
# windowTitle() is '' for all of them — which is exactly why those dialogs carry the product name in
# their BODY (see _on_load_failed), and why the body is what the assertions read.
DIALOGS = []


def _capture_exec(self, *_a, **_k):
    DIALOGS.append((self.windowTitle(), self.text()))
    return QMessageBox.StandardButton.Ok


QMessageBox.exec = _capture_exec
QMessageBox.exec_ = _capture_exec
for _name in ("information", "warning", "critical", "question"):
    setattr(QMessageBox, _name,
            staticmethod(lambda _parent, title, text, *_a, **_k:
                         (DIALOGS.append((title, text)), QMessageBox.StandardButton.Ok)[1]))


# ------------------------------------------------------------------ fixtures
def _window(build_menu: bool = False):
    """A REAL StudioWindow over the synthetic 2-lap session (real `_build_ui`, real CentralView,
    real tick timer) plus the async-load bookkeeping the real `__init__` installs — the shared
    fixture builds the window through `__new__`, so those attributes have to be seeded here.

    `build_menu` adds the real menu bar, for the tests that assert on action enablement."""
    win, view = _realqt._studiowindow_with_view(build_menu=build_menu)
    win._load_token = 0
    win._load_worker = None
    win._load_workers = set()
    win._pending_load = None
    win._loading_token = None
    win._placeholder_timer = None
    win._demo_worker = None
    win._drop_notice = None
    win._timing_restore_failed = False
    win._timing_restore_unreadable = False
    win._tracks_unreadable = False
    win._notice = None
    win._ref_load_token = 0
    win._ref_load_worker = None
    win._pending_reference_load = None
    win._loading_card = None
    win._loading_headline = None
    return win, view


def _stub_session(**extra):
    """A plain object satisfying everything `_on_session_loaded` reads off a freshly loaded Session
    (nothing here is under test — the LIFECYCLE is)."""
    s = SimpleNamespace(
        chapters=None,
        point_count=lambda: 1234,
        lap_count=lambda: 2,
        restore_saved_timing_lines=lambda _p: None,
        adopt_timing_history=lambda _prev: None,
        valid_lap_ids=lambda: set(),        # keeps it out of the library (a 0-lap recording)
    )
    for k, v in extra.items():
        setattr(s, k, v)
    return s


class _RaisingView:
    """A CentralView stand-in whose construction fails — the "partially-valid session / a panel
    tripping on a degenerate channel" case, which is the only way this ever happens in the wild and
    the only way to drive it deterministically here."""

    def __init__(self, *_a, **_k):
        raise ValueError("central-view-blew-up")


class _StubMarksPanel(QWidget):
    """The Marks page's stand-in: the five intents `_build_ui` connects, and nothing else. The page
    itself owns no store (the window does), so a stub really is just its signals."""

    markActivated = Signal(str)
    addRequested = Signal()
    editRequested = Signal(str)
    deleteRequested = Signal(str)
    extendRequested = Signal(str)


class _StubView(QWidget):
    """A CentralView stand-in that BUILDS: a real QWidget (so `setCentralWidget` is the production
    one) carrying the four signals `_build_ui` connects — and the Marks page whose five it connects
    too. `set_marks` is deliberately ABSENT: `_refresh_marks` gates on `hasattr(view, "set_marks")`,
    so leaving it off keeps this stub out of the marks surface entirely while still proving the
    wiring does not raise."""

    timingEdited = Signal()
    lapTabChanged = Signal(int)
    gridSizesChanged = Signal(object)
    videoFocusChanged = Signal(bool)
    statusNotice = Signal(str)  # U2: the panel-to-status-bar notice channel _build_ui connects

    def __init__(self, session, paths, sidecar_path, parent=None, **_kw):
        super().__init__()
        self.session = session
        self._sidecar_path = sidecar_path
        self.paths = list(paths)
        self.disposed = False
        self.marks_panel = _StubMarksPanel(self)

    def dispose(self):
        self.disposed = True

    def tick(self):
        """The window's ~30 Hz timer drives whatever view is current — including this one."""


def _pump(deadline_s, until):
    end = time.time() + deadline_s
    while time.time() < end and not until():
        _APP.processEvents()
        time.sleep(0.004)
    return until()


class _StubLoad:
    """Context manager swapping `workers.Session` for a stub whose `load` takes `delay_s` and then
    returns `result(paths)` (or raises it). Records every call's paths, and the peak number of
    concurrent loads — which is what makes "single-flight" a falsifiable claim rather than a
    docstring.

    `delay_s` may be a callable of `paths`, for the tests that need one load to overtake another."""

    def __init__(self, result, delay_s=0.0):
        self._result, self._delay = result, delay_s
        self.calls, self.peak, self._live = [], 0, 0

    def __enter__(self):
        self._orig = workers_mod.Session
        outer = self

        class _Stub:
            @staticmethod
            def load(paths, *_a, **_k):
                outer.calls.append(list(paths))
                outer._live += 1
                outer.peak = max(outer.peak, outer._live)
                try:
                    delay = outer._delay
                    time.sleep(delay(list(paths)) if callable(delay) else delay)
                    out = outer._result(list(paths))
                finally:
                    outer._live -= 1
                if isinstance(out, BaseException):
                    raise out
                return out
        workers_mod.Session = _Stub
        return self

    def __exit__(self, *_exc):
        workers_mod.Session = self._orig
        return False


class _SwapView:
    """Context manager swapping `app.CentralView` for `cls`."""

    def __init__(self, cls):
        self._cls = cls

    def __enter__(self):
        self._orig = app_mod.CentralView
        app_mod.CentralView = self._cls
        return self

    def __exit__(self, *_exc):
        app_mod.CentralView = self._orig
        return False


def _teardown(win):
    win._drain_load_workers()
    win.close()
    _APP.processEvents()
    win.deleteLater()
    _APP.processEvents()


# ==================================================== §3.4 · the load-SUCCESS path can strand
def test_a_raising_view_build_on_a_first_load_lands_on_the_welcome_state():
    """FIRST load, view build raises: the window must end on the welcome empty state with an honest
    message, must NOT keep a session no surface can render, and must still emit `loadFinished`.

    Before the guard this left the loading card up forever: `_on_session_loaded` had committed the
    session, `_build_ui` raised past the try/finally, and the queued-slot machinery swallowed it."""
    win, _view = _window()
    # Start from "nothing loaded": drop the fixture's session + view, exactly as a cold launch.
    win._dispose_view()
    del win.session
    win._show_welcome()
    DIALOGS.clear()
    finished = []
    win.loadFinished.connect(lambda: finished.append(True))

    with _StubLoad(lambda paths: _stub_session()), _SwapView(_RaisingView):
        win._load(["/tmp/pacer-lifecycle-first.MP4"])
        assert _pump(30.0, lambda: bool(finished)), "the load never reported finished"

    try:
        assert isinstance(win.centralWidget(), WelcomeView), type(win.centralWidget()).__name__
        assert win.view is None, "a failed build must not leave a half-view behind"
        assert not hasattr(win, "session"), \
            "a session no surface can render must not stay committed (the menus would go live on it)"
        assert win._sidecar_path is None, "the sidecar link outlived the session it belonged to"
        assert finished == [True], finished
        # The dialog blames the app, not the file: Session.load SUCCEEDED here.
        assert DIALOGS, "the strand raised no dialog at all"
        assert "couldn't build its session view" in DIALOGS[-1][1], DIALOGS[-1][1]
        assert "bug in Pacer" in DIALOGS[-1][1], DIALOGS[-1][1]
        assert "unchanged" not in DIALOGS[-1][1], "there was no previous session to keep"
    finally:
        _teardown(win)
    print("test_a_raising_view_build_on_a_first_load_lands_on_the_welcome_state OK")


def test_a_raising_view_build_on_a_reload_rolls_back_to_the_working_session():
    """RELOAD, view build raises: the working session comes BACK — and WHOLE, which is a stronger
    claim than it looks and was not free.

    `_on_session_loaded` commits far more than `self.session` before it builds the view: `_paths`,
    the sidecar path, the WINDOW TITLE, and the four flags `_session_notice` derives the untimed
    status line from. A rollback that restores only session/paths/sidecar leaves the good session
    titled after the recording that FAILED, under that recording's notices — and because the status
    line is derived state rather than a message, a false "saved timing lines couldn't be read" is
    then re-derived forever, on every timing edit, for the rest of the session.

    So the doomed load below flips EVERY one of those, and the assertions read them all back. A
    rollback, not a retry: the incoming session is the thing that could not be shown, so re-running
    `_build_ui` on it would raise again."""
    win, view = _window()
    good_session, good_paths = win.session, list(win._paths)
    win._sidecar_path = "/tmp/pacer-lifecycle-good.pacer.json"
    good_sidecar = win._sidecar_path
    win.setWindowTitle(f"{app_mod.APP_NAME} — GOOD-RECORDING")
    good_title = win.windowTitle()
    win._timing_restore_failed = False
    win._timing_restore_unreadable = False
    win._tracks_unreadable = False
    win._drop_notice = None
    DIALOGS.clear()
    finished = []
    win.loadFinished.connect(lambda: finished.append(True))

    # The doomed session trips EVERY notice flag on its way in: an unreadable sidecar, an unreadable
    # track DB, and a multi-drop notice. None of them describe the session that survives.
    doomed = _stub_session(
        restore_saved_timing_lines=lambda _p: sidecar_mod.UNREADABLE)

    class _RaiseForDoomed(_StubView):
        def __init__(self, session, *a, **k):
            if session is doomed:
                raise ValueError("central-view-blew-up")
            super().__init__(session, *a, **k)

    orig_unreadable = app_mod.track_db.unreadable
    app_mod.track_db.unreadable = lambda: True
    try:
        with _StubLoad(lambda paths: doomed), _SwapView(_RaiseForDoomed):
            win._load(["/tmp/pacer-lifecycle-doomed-GX010077.MP4"],
                      drop_notice="Dropped 2 recordings — opened the doomed one.")
            assert _pump(30.0, lambda: bool(finished)), "the load never reported finished"

        assert win.session is good_session, "the doomed session was left committed"
        assert list(win._paths) == good_paths, win._paths
        assert win._sidecar_path == good_sidecar, win._sidecar_path
        assert win.view is not None and win.centralWidget() is win.view, \
            "the rollback never put a view back on screen"
        assert win.view is not view, "the rollback must build a FRESH view, not resurrect the old one"
        assert finished == [True], finished
        assert DIALOGS and "unchanged" in DIALOGS[-1][1], DIALOGS

        # (1) The title is part of the commit, so it is part of the rollback. It used to read
        #     "Pacer Studio — doomed-GX010077.MP4" over the good session.
        assert win.windowTitle() == good_title, (
            f"the window is titled after the recording that FAILED: {win.windowTitle()!r}")
        assert "GX010077" not in win.windowTitle(), win.windowTitle()

        # (2) ...and so are the notice flags. Asserted at the flags AND at the sentence they derive,
        #     because the sentence is what the user actually reads.
        assert win._timing_restore_unreadable is False, "the failed load's sidecar flag stuck"
        assert win._tracks_unreadable is False, "the failed load's track-DB flag stuck"
        assert win._timing_restore_failed is False
        assert win._drop_notice is None, "the failed load's drop notice stuck"
        notice = win._session_notice() or ""
        for wrong in (app_mod.SIDECAR_UNREADABLE_NOTICE, app_mod.TRACKS_UNREADABLE_NOTICE,
                      "Dropped 2 recordings"):
            assert wrong not in notice, f"the restored session carries the failed load's notice: {notice!r}"
    finally:
        app_mod.track_db.unreadable = orig_unreadable
        _teardown(win)
    print("test_a_raising_view_build_on_a_reload_rolls_back_to_the_working_session OK")


def test_the_recovered_welcome_screen_stops_advertising_the_session_only_menus():
    """The recovery paths reach the welcome screen FROM a loaded session, which no other caller
    does — so they were the first to leave Session statistics, the excluded-laps toggle,
    Opportunities and the reference picker enabled over a window with no session at all.

    The handlers all early-return, so this is advertising rather than a crash — EXCEPT that a
    disabled QAction's shortcut is inert too, which is the entire reason ⌘⇧S is gated on the action
    (L1-06). Enabled, it stays a live keystroke that silently does nothing.

    Driven through the worst branch: the build raises AND the rollback build raises too, so the
    window ends on the welcome state with the session dropped."""
    win, _view = _window(build_menu=True)
    actions = ("_stats_action", "_excluded_action", "_opportunities_action", "_ref_action")
    for name in actions:
        assert getattr(win, name).isEnabled(), f"{name} should start enabled (a session is loaded)"
    finished = []
    win.loadFinished.connect(lambda: finished.append(True))

    # _RaisingView raises for EVERY session, so the rollback rebuild fails too.
    with _StubLoad(lambda paths: _stub_session()), _SwapView(_RaisingView):
        win._load(["/tmp/pacer-lifecycle-menus.MP4"])
        assert _pump(30.0, lambda: bool(finished)), "the load never reported finished"

    try:
        assert isinstance(win.centralWidget(), WelcomeView), type(win.centralWidget()).__name__
        assert not hasattr(win, "session")
        for name in actions:
            assert not getattr(win, name).isEnabled(), \
                f"{name} is still enabled (and its shortcut still live) on the welcome screen"
        assert not win._full_action.isEnabled(), "Load full recording stayed enabled"
    finally:
        _teardown(win)
    print("test_the_recovered_welcome_screen_stops_advertising_the_session_only_menus OK")


def test_cancel_on_the_loading_card_with_a_raising_rebuild_still_hands_a_window_back():
    """`_cancel_load`'s `_build_ui()` IS the hand-back. Unguarded, a raise there left the card up
    with a Cancel button that had just been clicked and done nothing — the precise state the method
    exists to prevent. The consolation is the welcome screen; the requirement is that it is
    reachable."""
    win, _view = _window()
    win._show_loading_placeholder(["/tmp/pacer-lifecycle-slow.MP4"], on_cancel=lambda: None)
    assert win.view is None, "the loading card is supposed to dispose the view it replaces"
    token = win._load_token

    with _SwapView(_RaisingView):
        win._cancel_load(token)

    try:
        assert isinstance(win.centralWidget(), WelcomeView), type(win.centralWidget()).__name__
        assert not hasattr(win, "session"), "an unshowable session stayed committed after a cancel"
        assert "couldn't restore" in win.statusBar().currentMessage(), \
            win.statusBar().currentMessage()
    finally:
        _teardown(win)
    print("test_cancel_on_the_loading_card_with_a_raising_rebuild_still_hands_a_window_back OK")


def test_a_failed_reload_whose_rebuild_raises_stops_promising_the_session_is_unchanged():
    """`_on_load_failed`'s rebuild is the same hand-back, and the dialog beside it PROMISES "your
    loaded session is unchanged". If the rebuild raises, that promise is false and the card is
    still up — so the promise is withdrawn and the welcome state goes on screen."""
    win, _view = _window()
    win._show_loading_placeholder(["/tmp/pacer-lifecycle-bad.MP4"], on_cancel=lambda: None)
    DIALOGS.clear()

    with _SwapView(_RaisingView):
        win._on_load_failed(["/tmp/pacer-lifecycle-bad.MP4"], RuntimeError("Failed to open file: x"))

    try:
        assert DIALOGS, "the load failure raised no dialog at all"
        assert "unchanged" not in DIALOGS[0][1], \
            "the dialog promised an unchanged session the window could not show"
        assert isinstance(win.centralWidget(), WelcomeView), type(win.centralWidget()).__name__
        assert not hasattr(win, "session")
    finally:
        _teardown(win)
    print("test_a_failed_reload_whose_rebuild_raises_stops_promising_the_session_is_unchanged OK")


# ==================================================== §3.5 · the reference-load lifecycle
def test_reference_loads_are_single_flight_and_the_supersede_is_queued_not_concurrent():
    """The docstring's promise, made falsifiable: three rapid picks must never run two full
    `Session.load`s at once, and the one that is finally adopted must be the LAST one picked."""
    win, _view = _window()
    adopted = []
    win.session.set_reference_session = lambda ref, source_label="": (adopted.append(ref), None)[1]
    win._apply_reference_change = lambda: None

    refs = {p: _stub_session() for p in ("/tmp/ref-A.MP4", "/tmp/ref-B.MP4", "/tmp/ref-C.MP4")}
    with _StubLoad(lambda paths: refs[paths[0]], delay_s=0.30) as stub:
        win._start_reference_load(["/tmp/ref-A.MP4"])
        first_worker = win._ref_load_worker
        win._start_reference_load(["/tmp/ref-B.MP4"])
        win._start_reference_load(["/tmp/ref-C.MP4"])
        # B was overtaken by C before either ran: only the LATEST request is ever queued.
        assert win._pending_reference_load is not None, "the supersede was not queued"
        assert win._pending_reference_load[1] == ["/tmp/ref-C.MP4"], win._pending_reference_load
        assert win._ref_load_worker is first_worker, \
            "a second reference worker was started while the first was still running"
        assert _pump(60.0, lambda: bool(adopted) and win._ref_load_worker is None), \
            f"the queued reference load never ran (calls={stub.calls})"

    try:
        assert stub.peak == 1, f"{stub.peak} concurrent reference Session.loads ran; single-flight is 1"
        assert stub.calls == [["/tmp/ref-A.MP4"], ["/tmp/ref-C.MP4"]], stub.calls
        assert adopted == [refs["/tmp/ref-C.MP4"]], "the adopted reference is not the last one picked"
        assert win._pending_reference_load is None, "the queue was not drained"
    finally:
        _teardown(win)
    print("test_reference_loads_are_single_flight_and_the_supersede_is_queued_not_concurrent OK")


def test_a_reference_landing_during_a_primary_reload_does_not_raise_in_its_queued_slot():
    """A reference finishing while the primary is RELOADING arrives with the loading card up and
    `self.view` already None (installing the card is what disposes the view). `_apply_reference_change`
    dereferenced it unguarded, so the apply raised inside a queued slot — printed to stderr and
    otherwise invisible. The apply is now view-guarded; the window chrome still updates, and the
    reference is on the SESSION, so the view the reload is about to build carries it anyway."""
    win, _view = _window()
    win._update_reference_status = lambda: None  # the fixture's chip stub; restore a real recorder
    chrome = []
    win._update_reference_status = lambda: chrome.append(True)
    win.session.set_reference_session = lambda ref, source_label="": None

    win._show_loading_placeholder(["/tmp/pacer-lifecycle-reload.MP4"], on_cancel=lambda: None)
    assert win.view is None, "the loading card is supposed to dispose the view it replaces"

    try:
        win._on_reference_loaded(win._ref_load_token, ["/tmp/ref.MP4"], _stub_session())
        assert chrome, "the window chrome must still be updated with no view on screen"
        # The other two view-dereferencing reference paths, in the same state.
        win.session.has_reference = lambda: True
        win.session.clear_reference = lambda: None
        win._clear_reference()
        win.session.reference_session = lambda: _stub_session()
        DIALOGS.clear()
        win._enter_cross_compare()
        assert DIALOGS and "compare unavailable" in DIALOGS[-1][0], DIALOGS
    finally:
        _teardown(win)
    print("test_a_reference_landing_during_a_primary_reload_does_not_raise_in_its_queued_slot OK")


def test_compare_vs_reference_with_none_loaded_names_the_real_menu():
    """cool/reference-reasons-and-wording: the notice named "File ▸ Load reference recording…";
    the item is the Coaching menu's. It names the menu the item really lives in, read off the real
    menu bar, and the Library's route."""
    win, _view = _window(build_menu=True)
    try:
        win.session.reference_session = lambda: None
        DIALOGS.clear()
        win._enter_cross_compare()
        coaching = next(a.menu() for a in win.menuBar().actions()
                        if a.menu() is not None and win._ref_action in a.menu().actions())
        said = DIALOGS[-1][1]
        assert f"{coaching.title().replace('&', '')} ▸ {win._ref_action.text()}" in said, said
        assert "Use as reference on a Library row" in said and "File ▸" not in said, said
    finally:
        _teardown(win)


def test_a_reference_that_lands_while_a_new_recording_is_opening_waits_then_is_dropped_quietly():
    """A reference belongs to the session it was picked for, so one that lands while a PRIMARY load
    is in flight cannot know yet whether that session survives: a load that lands replaces it.

    Measured before the first guard: the reference was adopted, the chip appeared, and both vanished
    the instant the new session was committed — the user's pick simply gone, with nothing said. The
    guard that followed refused it on the spot with a dialog, which also threw the pick away when the
    reload then FAILED or was cancelled. It is now HELD until the primary settles (the keep-working
    half is pinned by `test_a_reference_held_over_a_cancelled_or_failed_open_lands_on_the_original`)
    and, when the open lands, dropped with one status-bar line and no dialog.

    Driven end to end: a 0.8 s primary load overtaken by a 0.05 s reference load."""
    win, _view = _window()
    adopted = []
    win.session.set_reference_session = lambda ref, source_label="": (adopted.append(ref), None)[1]
    DIALOGS.clear()
    finished = []
    win.loadFinished.connect(lambda: finished.append(True))
    primary, ref = "/tmp/lifecycle-primary.MP4", "/tmp/lifecycle-ref.MP4"

    with _StubLoad(lambda paths: _stub_session(),
                   delay_s=lambda p: 0.8 if p[0] == primary else 0.05), _SwapView(_StubView):
        # Picked on the recording on screen, THEN another opened (a pick made after the open
        # started belongs to the incoming recording: see the ruling-2 test below).
        win._start_reference_load([ref])
        win._load([primary])
        assert _pump(30.0, lambda: getattr(win, "_held_reference", None) is not None
                     or bool(finished) or bool(DIALOGS)), "the reference never reported back"
        # It lands WHILE the primary is still reading — that is the whole scenario.
        assert win._loading_token is not None, "the primary load had already settled; race not driven"
        assert _pump(30.0, lambda: bool(finished)), "the primary load never settled"

    try:
        assert adopted == [], "the reference was attached to a session about to be replaced"
        assert DIALOGS == [], f"a dialog about a pick for the replaced recording: {DIALOGS}"
        assert win.statusBar().currentMessage() == app_mod.REFERENCE_FOR_ANOTHER_RECORDING, \
            win.statusBar().currentMessage()
        assert win._held_reference is None, "the held reference outlived the load it waited for"
        # And the primary load landed normally: this must cost the OPEN nothing.
        assert win.view is not None and win.centralWidget() is win.view
        assert list(win._paths) == [primary], win._paths
    finally:
        _teardown(win)
    print("test_a_reference_that_lands_while_a_new_recording_is_opening_waits_then_is_dropped_quietly OK")


# ------------------------------------- a reference belongs to the recording it was picked for
_REF = "/tmp/lifecycle-ref.MP4"


def _pick_then_open_another(win, new_session, other="/tmp/lifecycle-other.MP4", pb=False):
    """The defect's interleaving, forced by hand with no thread and no clock: a reference pick is
    made on the window's session (as "Compare with your previous PB" records it, with `pb`), then
    another recording is opened and ITS load lands first. Both workers are replaced by no-ops and
    their results delivered through the production slots in that order. Returns the pick's token."""
    win._start_reference_worker = lambda _token, _paths: None
    win._start_load_worker = lambda _token, _paths: None
    win._start_reference_load([_REF])
    ref_token = win._ref_load_token
    if pb:
        win._pb_compare_token = ref_token      # what _compare_with_previous_pb records
    paths = list(other) if isinstance(other, list) else [other]   # one file, or a recording's chapters
    win._load(paths)
    with _SwapView(_StubView):
        win._on_session_loaded(win._load_token, paths, new_session)
    assert win.session is new_session and win._loading_token is None, "the open did not land"
    return ref_token


def _reference_dialogs():
    return [d for d in DIALOGS if "reference" in d[0] or "compare" in d[0]]


def test_a_reference_picked_on_one_recording_never_lands_on_the_next():
    """(a) Measured on main: a reference picked on A, overtaken by opening A3 of the same circuit,
    was ADOPTED onto A3 with nothing said — the chip named it. The window's session is no longer
    the one it was picked for, so it is dropped, said once on the status bar. A FAILED reference
    for the replaced recording is no business of the new one either: no dialog."""
    win, _view = _window()
    win._apply_reference_change = lambda: None
    adopted = []
    landed = _stub_session(
        set_reference_session=lambda ref, source_label="": (adopted.append(ref), None)[1])
    DIALOGS.clear()
    try:
        token = _pick_then_open_another(win, landed)
        win._on_reference_loaded(token, [_REF], _stub_session())
        assert adopted == [], "a reference picked for the previous recording was adopted onto this one"
        assert _reference_dialogs() == [], DIALOGS
        assert win.statusBar().currentMessage() == app_mod.REFERENCE_FOR_ANOTHER_RECORDING, \
            win.statusBar().currentMessage()
        # The failure half, on a second pick made on the session now open.
        token = _pick_then_open_another(win, _stub_session(), other="/tmp/lifecycle-third.MP4")
        win.statusBar().clearMessage()
        win._on_reference_load_failed(token, [_REF], RuntimeError("Failed to open file: /tmp/x"))
        assert _reference_dialogs() == [], f"a failed pick for a closed recording raised: {DIALOGS}"
        assert win.statusBar().currentMessage() == app_mod.REFERENCE_FOR_ANOTHER_RECORDING
    finally:
        _teardown(win)
    print("test_a_reference_picked_on_one_recording_never_lands_on_the_next OK")


def test_a_previous_pb_compare_never_opens_on_the_next_recording():
    """(b) Measured on main: "Compare with your previous PB" on A, overtaken by opening A3, opened a
    cross compare on A3 by itself. Dropped with the pick, and the gesture's intent ends with it."""
    win, _view = _window()
    win._apply_reference_change = lambda: None
    entered = []
    win._enter_pb_compare = lambda: entered.append(True)
    landed = _stub_session(set_reference_session=lambda ref, source_label="": None)
    DIALOGS.clear()
    try:
        token = _pick_then_open_another(win, landed, pb=True)
        win._on_reference_loaded(token, [_REF], _stub_session())
        assert entered == [], "the previous-PB compare opened on a recording it was not asked for"
        assert win._pb_compare_token is None, "the previous-PB intent outlived its pick"
        assert _reference_dialogs() == [], DIALOGS
    finally:
        _teardown(win)
    print("test_a_previous_pb_compare_never_opens_on_the_next_recording OK")


def test_a_reference_for_one_circuit_raises_no_dialog_over_another():
    """(c) Measured on main: with a recording of ANOTHER circuit opened instead, the guard refusal
    "these don't look like the same track" popped up as a modal over it — about a pick made for the
    earlier recording. The guard is never asked: the result is dropped before it."""
    win, _view = _window()
    asked = []
    landed = _stub_session(set_reference_session=lambda ref, source_label="": (
        asked.append(ref), "these don't look like the same track")[1])
    DIALOGS.clear()
    try:
        token = _pick_then_open_another(win, landed)
        win._on_reference_loaded(token, [_REF], _stub_session())
        assert _reference_dialogs() == [], f"a modal about the previous recording's pick: {DIALOGS}"
        assert asked == [], "the new recording's guard judged a pick made for another"
        assert win.statusBar().currentMessage() == app_mod.REFERENCE_FOR_ANOTHER_RECORDING
    finally:
        _teardown(win)
    print("test_a_reference_for_one_circuit_raises_no_dialog_over_another OK")


def test_a_reference_held_over_a_cancelled_or_failed_open_lands_on_the_original():
    """The keep-working half: the reference lands while another recording is LOADING, and that open
    is then cancelled (the loading card's Cancel) or fails. The session it was picked for is still
    the one on screen, so it lands on it — on main it was refused with a dialog the moment it
    arrived, a pick thrown away on an open that never happened."""
    win, _view = _window()
    win._apply_reference_change = lambda: None
    original = win.session
    adopted = []
    original.set_reference_session = lambda ref, source_label="": (adopted.append(ref), None)[1]
    win._start_reference_worker = lambda _token, _paths: None
    win._start_load_worker = lambda _token, _paths: None
    DIALOGS.clear()
    try:
        for settle in ("cancel", "fail", "rollback"):
            win._start_reference_load([_REF])
            token = win._ref_load_token
            win._load(["/tmp/lifecycle-doomed.MP4"])
            ref = _stub_session()
            win._on_reference_loaded(token, [_REF], ref)     # lands while the open is in flight
            assert adopted == [] and _reference_dialogs() == [], (settle, adopted, DIALOGS)
            if settle == "cancel":
                win._cancel_load(win._load_token)
            elif settle == "fail":
                win._on_load_failed_async(win._load_token, ["/tmp/lifecycle-doomed.MP4"],
                                          RuntimeError("Failed to open file: /tmp/x"))
            else:   # the open LANDS, its view build raises, and the commit is rolled back
                doomed = _stub_session()

                class _RaiseForDoomed(_StubView):
                    def __init__(self, session, *a, _doomed=doomed, **k):
                        if session is _doomed:
                            raise ValueError("central-view-blew-up")
                        super().__init__(session, *a, **k)

                with _SwapView(_RaiseForDoomed):
                    win._on_session_loaded(win._load_token, ["/tmp/lifecycle-doomed.MP4"], doomed)
            assert win.session is original, f"{settle}: the original session was not kept"
            assert adopted == [ref], f"{settle}: the reference did not land on the original session"
            assert _reference_dialogs() == [], (settle, DIALOGS)
            adopted.clear()
    finally:
        _teardown(win)
    print("test_a_reference_held_over_a_cancelled_or_failed_open_lands_on_the_original OK")


def test_a_reference_arriving_during_the_view_build_waits_for_a_rollback():
    """`_announce_stage` pumps events while the landed session's view is built: `_loading_token` is
    already None and the window holds the INCOMING session, yet the build can still raise and roll
    back. A result arriving there was judged against the half-committed session — dropped with a
    false line, and the rollback then left the pick gone. It is held until the load has settled.
    The arrival is forced by delivering it from inside `_announce_stage` itself."""
    win, _view = _window()
    win._apply_reference_change = lambda: None
    original = win.session
    adopted = []
    original.set_reference_session = lambda ref, source_label="": (adopted.append(ref), None)[1]
    win._start_reference_worker = lambda _token, _paths: None
    win._start_load_worker = lambda _token, _paths: None
    doomed, ref = _stub_session(), _stub_session()

    class _RaiseForDoomed(_StubView):
        def __init__(self, session, *a, **k):
            if session is doomed:
                raise ValueError("central-view-blew-up")
            super().__init__(session, *a, **k)

    try:
        win._start_reference_load([_REF])
        token = win._ref_load_token
        win._load(["/tmp/lifecycle-doomed.MP4"])
        win._announce_stage = lambda _text: win._on_reference_loaded(token, [_REF], ref)
        with _SwapView(_RaiseForDoomed):
            win._on_session_loaded(win._load_token, ["/tmp/lifecycle-doomed.MP4"], doomed)
        assert win.session is original, "the rollback did not restore the original session"
        assert adopted == [ref], "a result arriving mid-build was not handed to the rolled-back session"
        assert win.statusBar().currentMessage() != app_mod.REFERENCE_FOR_ANOTHER_RECORDING
    finally:
        _teardown(win)
    print("test_a_reference_arriving_during_the_view_build_waits_for_a_rollback OK")


def test_a_failed_reference_held_mid_load_raises_nothing_over_the_recording_that_lands():
    """A FAILURE result is held like a success: arriving while another recording loads, its
    "reference not loaded" modal used to pop over the loading recording, about a pick for the one
    being replaced. It waits, and once that open lands it is dropped with the status line."""
    win, _view = _window()
    win._start_reference_worker = lambda _token, _paths: None
    win._start_load_worker = lambda _token, _paths: None
    DIALOGS.clear()
    try:
        win._start_reference_load([_REF])
        token = win._ref_load_token
        win._load(["/tmp/lifecycle-other.MP4"])
        win._on_reference_load_failed(token, [_REF], RuntimeError("Failed to open file: /tmp/x"))
        assert _reference_dialogs() == [], f"a modal popped over the loading recording: {DIALOGS}"
        with _SwapView(_StubView):
            win._on_session_loaded(win._load_token, ["/tmp/lifecycle-other.MP4"], _stub_session())
        assert _reference_dialogs() == [], DIALOGS
        assert win.statusBar().currentMessage() == app_mod.REFERENCE_FOR_ANOTHER_RECORDING
    finally:
        _teardown(win)
    print("test_a_failed_reference_held_mid_load_raises_nothing_over_the_recording_that_lands OK")


def test_a_reopen_of_the_same_recording_keeps_its_reference_pick():
    """Ruling 1: the same RECORDING is not "another recording". Measured on the first cut of this
    fix (keyed on the Session object): reopening A, or Load full recording over a one-chapter
    subset of A, dropped the pick with "you opened another recording". Identity is the sidecar
    path, the reopen test `_on_session_loaded` already uses, which every chapter maps to chapter
    1's — so chapter 2 alone and the whole recording are one recording."""
    folder = tempfile.mkdtemp(prefix="pacer-ref-same-")
    ch1, ch2 = (os.path.join(folder, n) for n in ("GX010042.MP4", "GX020042.MP4"))
    for p in (ch1, ch2):
        open(p, "wb").close()
    win, _view = _window()
    win._apply_reference_change = lambda: None
    try:
        for opened_as, reopened_as in (([ch1, ch2], [ch1, ch2]), ([ch2], [ch1, ch2])):
            win._sidecar_path = sidecar_mod.sidecar_path(opened_as[0])
            adopted = []
            landed = _stub_session(set_reference_session=lambda ref, source_label="", _a=adopted: (
                _a.append(ref), None)[1])
            token = _pick_then_open_another(win, landed, other=reopened_as)
            ref = _stub_session()
            win._on_reference_loaded(token, [_REF], ref)
            assert adopted == [ref], f"{opened_as} -> {reopened_as}: the pick was dropped on a reopen"
            assert win.statusBar().currentMessage() != app_mod.REFERENCE_FOR_ANOTHER_RECORDING
    finally:
        _teardown(win)
    print("test_a_reopen_of_the_same_recording_keeps_its_reference_pick OK")


def test_a_pick_made_while_a_recording_loads_belongs_to_the_one_it_leaves_open():
    """Ruling 2: with the loading card up the reference doors stay enabled and the window still
    holds the OUTGOING session. A pick made then is for whatever is open once the load settles —
    the incoming recording if it lands, the kept one if it is cancelled. Measured on the first cut:
    recorded against the outgoing session, then dropped with "you opened another recording" — the
    reverse of what happened."""
    win, _view = _window()
    win._apply_reference_change = lambda: None
    original = win.session
    win._start_reference_worker = lambda _token, _paths: None
    win._start_load_worker = lambda _token, _paths: None
    adopted = []
    record = lambda ref, source_label="": (adopted.append(ref), None)[1]   # noqa: E731
    original.set_reference_session = record
    try:
        # cancelled: the kept recording takes it
        win._load(["/tmp/lifecycle-doomed.MP4"])
        win._start_reference_load([_REF])
        token, ref = win._ref_load_token, _stub_session()
        win._cancel_load(win._load_token)
        win._on_reference_loaded(token, [_REF], ref)
        assert adopted == [ref], "cancelled: the pick did not land on the recording kept open"
        # landed: the incoming recording takes it, whichever result arrives first
        adopted.clear()
        win._load(["/tmp/lifecycle-incoming.MP4"])
        win._start_reference_load([_REF])
        token, ref = win._ref_load_token, _stub_session()
        with _SwapView(_StubView):
            win._on_session_loaded(win._load_token, ["/tmp/lifecycle-incoming.MP4"],
                                   _stub_session(set_reference_session=record))
        win._on_reference_loaded(token, [_REF], ref)
        assert adopted == [ref], "landed: the pick made during the load was not adopted onto it"
        assert win.statusBar().currentMessage() != app_mod.REFERENCE_FOR_ANOTHER_RECORDING
    finally:
        _teardown(win)
    print("test_a_pick_made_while_a_recording_loads_belongs_to_the_one_it_leaves_open OK")


def test_a_pick_awaiting_an_open_that_is_superseded_drops_instead_of_binding_to_the_next():
    """A pick made while A3 loads awaits A3. If the user then opens B (another circuit) on top,
    A3 never opens: measured on the second cut, the pick bound to whichever load settled next —
    B — and B's guard raised "these don't look like the same track" over it (case (c) again). It
    is tied to the load token in flight at the pick, so B's landing drops it with the line."""
    win, _view = _window()
    win._apply_reference_change = lambda: None
    win._start_reference_worker = lambda _token, _paths: None
    win._start_load_worker = lambda _token, _paths: None
    asked = []
    landed_b = _stub_session(set_reference_session=lambda ref, source_label="": (
        asked.append(ref), "these don't look like the same track")[1])
    DIALOGS.clear()
    try:
        win._load(["/tmp/lifecycle-a3.MP4"])
        win._start_reference_load([_REF])           # awaits A3's load
        token = win._ref_load_token
        win._load(["/tmp/lifecycle-b.MP4"])         # ...which B supersedes
        with _SwapView(_StubView):
            win._on_session_loaded(win._load_token, ["/tmp/lifecycle-b.MP4"], landed_b)
        win._on_reference_loaded(token, [_REF], _stub_session())
        assert _reference_dialogs() == [], f"a modal over B about a pick for A3: {DIALOGS}"
        assert asked == [], "B's guard judged a pick that awaited A3"
        assert win.statusBar().currentMessage() == app_mod.REFERENCE_FOR_ANOTHER_RECORDING
    finally:
        _teardown(win)
    print("test_a_pick_awaiting_an_open_that_is_superseded_drops_instead_of_binding_to_the_next OK")


def test_a_landing_that_raises_still_lets_later_references_land():
    """The reference hold opened when a load lands was closed only at the end of the commit: a step
    raising in between (here the library update) left it open for good, and every later reference
    pick sat on "Loading reference…", never delivered until another load settled. The exception
    still propagates exactly as before; the hold is closed anyway."""
    win, _view = _window()
    win._apply_reference_change = lambda: None
    win._start_reference_worker = lambda _token, _paths: None
    win._start_load_worker = lambda _token, _paths: None
    adopted = []
    landed = _stub_session(
        set_reference_session=lambda ref, source_label="": (adopted.append(ref), None)[1])

    def _boom(_paths):
        raise OSError("library-write-blew-up")

    real_update = win.library_ctl.update_library
    win.library_ctl.update_library = _boom
    try:
        win._load(["/tmp/lifecycle-other.MP4"])
        raised = None
        try:
            with _SwapView(_StubView):
                win._on_session_loaded(win._load_token, ["/tmp/lifecycle-other.MP4"], landed)
        except OSError as exc:
            raised = exc
        assert raised is not None, "the commit's exception no longer propagates"
        win.library_ctl.update_library = real_update
        win._start_reference_load([_REF])
        token, ref = win._ref_load_token, _stub_session()
        win._on_reference_loaded(token, [_REF], ref)
        assert adopted == [ref], "a reference picked after a raising landing was never delivered"
    finally:
        win.library_ctl.update_library = real_update
        _teardown(win)
    print("test_a_landing_that_raises_still_lets_later_references_land OK")


def test_the_drop_line_gives_the_bar_back_to_the_session_notice():
    """Ruling 3: the drop line replaced the new recording's own untimed notice ("unknown track —
    start/finish line was auto-fitted…"), and when it expired the bar was EMPTY. Its expiry puts
    the notice back. The bar's own expiry is fired by hand: no clock (since W52 the line is an
    ordinary timed one, given back by `_give_the_bar_back` like every other)."""
    win, _view = _window()
    win._apply_reference_change = lambda: None
    notice = "unknown track — start/finish line was auto-fitted"
    try:
        token = _pick_then_open_another(win, _stub_session(
            set_reference_session=lambda ref, source_label="": None))
        win._session_notice = lambda: notice
        win._on_reference_loaded(token, [_REF], _stub_session())
        assert win.statusBar().currentMessage() == app_mod.REFERENCE_FOR_ANOTHER_RECORDING
        assert _expire_status(win), "the drop line is not timed"
        assert win.statusBar().currentMessage() == notice, win.statusBar().currentMessage()
    finally:
        _teardown(win)
    print("test_the_drop_line_gives_the_bar_back_to_the_session_notice OK")


def _expire_status(win) -> int:
    """Fire the status bar's own expiry timer (QStatusBar keeps a QTimer child for a timed
    message): what STATUS_MS of wall clock would do, with no clock. The number fired."""
    from PySide6.QtCore import QTimer
    bar = win.statusBar()
    timers = [t for t in bar.findChildren(QTimer) if t.isActive()]
    for t in timers:
        t.timeout.emit()
    return len(timers)


def test_a_timed_line_gives_the_bar_back_to_the_session_notice():
    """W52 (found in review of #897): a recording with an untimed notice is open; opening another
    and pressing Cancel said "Load cancelled — kept the recording already open." for STATUS_MS and
    then left the bar EMPTY — the kept recording's notice never came back. #897 fixed its own drop
    line with a timer of its own; every timed line that replaces the notice now gives it back
    through one mechanism (`StudioWindow._give_the_bar_back`), hung on the bar itself.

    Measured on the real window too (synthetic recording at a circuit Pacer does not know): load
    cancelled, an undo summary and "no verified lap to make a shareable card for" each left '' on
    main and leave the notice now. A FAILED open already kept it on main (the dialog path re-applies
    the notice and says nothing timed) — pinned here so it stays so. A line still on the bar is
    left alone, and so is a newer one; with no notice the bar stays empty."""
    win, _view = _window()
    win._start_load_worker = lambda _token, _paths: None
    notice = "unknown track — start/finish line was auto-fitted"
    win._session_notice = lambda: notice
    bar = win.statusBar()
    try:
        win._apply_session_notice()
        assert bar.currentMessage() == notice
        # 1. Cancel on the loading card: the kept recording's notice comes back at the expiry.
        win._load(["/tmp/lifecycle-cancelled.MP4"])
        win._cancel_load(win._load_token)
        assert bar.currentMessage().startswith("Load cancelled — kept"), bar.currentMessage()
        assert _expire_status(win) == 1
        assert bar.currentMessage() == notice, (
            f"after 'Load cancelled' expired the bar says {bar.currentMessage()!r}, not the kept "
            f"recording's notice")
        # 2. A failed open of another recording keeps it too (the dialog is captured).
        win._load(["/tmp/lifecycle-doomed.MP4"])
        win._on_load_failed_async(win._load_token, ["/tmp/lifecycle-doomed.MP4"],
                                  ValueError("none of these files is a readable video"))
        _expire_status(win)
        assert bar.currentMessage() == notice, (
            f"after a failed open the bar says {bar.currentMessage()!r}")
        # 3. Any other timed line, a controller's included: given back at its expiry...
        for line in ("lap card copied — paste it into a chat", "stats summary copied"):
            bar.showMessage(line, app_mod.STATUS_MS)
            assert _expire_status(win) == 1 and bar.currentMessage() == notice, (
                line, bar.currentMessage())
        # ...never while it is still up, and not over a newer line said since.
        bar.showMessage("first", app_mod.STATUS_MS)
        bar.showMessage("second", app_mod.STATUS_MS)
        assert bar.currentMessage() == "second"
        assert _expire_status(win) == 1 and bar.currentMessage() == notice
        # 3b. However the bar was emptied (the ruling: an emptied bar over a mounted session view
        #     shows that session's notice): a line retracted before its expiry gives it back too.
        bar.showMessage("pass compare left", app_mod.STATUS_MS)
        win._retract_status("pass compare left")
        assert bar.currentMessage() == notice, (
            f"after a retracted line the bar says {bar.currentMessage()!r}")
        # 4. No notice, nothing to give back: the bar stays empty.
        win._session_notice = lambda: None
        win._apply_session_notice()
        bar.showMessage("mark deleted", app_mod.STATUS_MS)
        _expire_status(win)
        assert bar.currentMessage() == "", bar.currentMessage()
    finally:
        _teardown(win)
    print("test_a_timed_line_gives_the_bar_back_to_the_session_notice OK")


def test_the_loading_card_takes_the_outgoing_recordings_line_down_and_cancel_gives_it_back():
    """W57: the outgoing recording's untimed notice ("unknown track — start/finish line was
    auto-fitted…") stayed on the bar under "Loading telemetry…", about a recording no longer on
    screen. The card takes it down as it goes up; the recording it belongs to brings it back when
    it is on screen again — Cancel (at the expiry of "Load cancelled — kept…", #902's give-back)
    and a failed load (its rebuild re-applies it) — and never on a load that LANDS: the new
    recording shows its own notice or none. A timed line said before the card is not the notice
    and is left to its own clock; the drop notice the load holds is untouched."""
    win, _view = _window()
    win._start_load_worker = lambda _token, _paths: None
    notice = "unknown track — start/finish line was auto-fitted"
    win._session_notice = lambda: notice
    bar = win.statusBar()

    def card_up(path, drop_notice=None):
        win._load([path], drop_notice=drop_notice)
        win._on_placeholder_due(win._load_token, [path])   # LOAD_PLACEHOLDER_MS, with no clock
        assert win.centralWidget() is win._loading_card, "the loading card never went up"

    try:
        win._apply_session_notice()
        assert bar.currentMessage() == notice
        # 1. Card up over the session: its line is gone. Cancel hands the recording back, and its
        #    line with it once "Load cancelled — kept…" expires.
        card_up("/tmp/lifecycle-card-cancelled.MP4", drop_notice="Dropped 2 recordings")
        assert bar.currentMessage() == "", (
            f"under the loading card the bar still says {bar.currentMessage()!r}")
        assert win._pending_notice == (win._load_token, "Dropped 2 recordings"), win._pending_notice
        win._cancel_load(win._load_token)
        assert bar.currentMessage().startswith("Load cancelled — kept"), bar.currentMessage()
        assert _expire_status(win) == 1
        assert bar.currentMessage() == notice, (
            f"after Cancel the kept recording's line did not come back: {bar.currentMessage()!r}")
        # 2. A timed line said before the card stays up over it; a failed load gives the line back.
        win._load(["/tmp/lifecycle-card-doomed.MP4"])
        bar.showMessage("lap card copied — paste it into a chat", app_mod.STATUS_MS)
        win._on_placeholder_due(win._load_token, ["/tmp/lifecycle-card-doomed.MP4"])
        assert bar.currentMessage() == "lap card copied — paste it into a chat", bar.currentMessage()
        win._on_load_failed_async(win._load_token, ["/tmp/lifecycle-card-doomed.MP4"],
                                  ValueError("none of these files is a readable video"))
        _expire_status(win)
        assert bar.currentMessage() == notice, (
            f"after a failed load the kept recording's line is {bar.currentMessage()!r}")
        # 3. The load SUCCEEDS: nothing of the outgoing recording comes back on the NEW one — an
        #    empty bar when the incoming recording has no notice of its own, its own when it has.
        with _SwapView(_StubView):
            for incoming in (None, "the incoming recording's own notice"):
                win._session_notice = lambda: notice
                win._apply_session_notice()
                card_up("/tmp/lifecycle-card-lands.MP4")
                assert bar.currentMessage() == "", bar.currentMessage()
                win._session_notice = lambda incoming=incoming: incoming
                win._on_session_loaded(win._load_token, ["/tmp/lifecycle-card-lands.MP4"],
                                       _stub_session())
                assert win.centralWidget() is win.view, "the landed recording is not on screen"
                _expire_status(win)
                assert bar.currentMessage() == (incoming or ""), (
                    f"over the landed recording the bar says {bar.currentMessage()!r}")
    finally:
        _teardown(win)
    print("test_the_loading_card_takes_the_outgoing_recordings_line_down_and_cancel_gives_it_back OK")


def test_no_notice_comes_back_where_no_session_view_is_on_screen():
    """The give-back's guard (W52 review of #902): the notice describes the session VIEW on screen,
    so a timed line expiring over the loading card, or over the welcome with no session, leaves the
    bar empty — never a notice about a recording the window is not showing."""
    win, _view = _window()
    win._start_load_worker = lambda _token, _paths: None
    notice = "unknown track — start/finish line was auto-fitted"
    win._session_notice = lambda: notice
    bar = win.statusBar()
    try:
        win._apply_session_notice()
        # 1. The loading card up (the outgoing session is still held): an expiry gives nothing back.
        win._show_loading_placeholder(["/tmp/lifecycle-loading.MP4"])
        bar.showMessage("lap card copied — paste it into a chat", app_mod.STATUS_MS)
        assert _expire_status(win) == 1
        assert bar.currentMessage() == "", (
            f"over the loading card the bar says {bar.currentMessage()!r}")
        # 2. The welcome page with no session: the same.
        win.session = None
        win._show_welcome()
        bar.showMessage("Demo download cancelled.", app_mod.STATUS_MS)
        assert _expire_status(win) == 1
        assert bar.currentMessage() == "", (
            f"over the welcome page the bar says {bar.currentMessage()!r}")
    finally:
        _teardown(win)
    print("test_no_notice_comes_back_where_no_session_view_is_on_screen OK")


def test_a_reference_load_failure_surfaces_the_reason_and_keeps_the_local_best_lap():
    """The reference feature is ADDITIVE: a reference that fails to load must cost the user nothing.
    Driven through the real worker, so the failure travels the real queued `failed` signal."""
    win, view = _window()
    adopted = []
    win.session.set_reference_session = lambda ref, source_label="": (adopted.append(ref), None)[1]
    DIALOGS.clear()

    with _StubLoad(lambda paths: RuntimeError("Failed to open file: /tmp/ref-bad.MP4")):
        win._start_reference_load(["/tmp/ref-bad.MP4"])
        assert _pump(30.0, lambda: bool(DIALOGS)), "the reference failure never surfaced"

    try:
        assert "reference not loaded" in DIALOGS[-1][0], DIALOGS
        assert adopted == [], "a failed reference must not be adopted"
        assert win.view is view and win.centralWidget() is view, "the session's view was disturbed"
        # A STALE failure (an older, superseded pick) is dropped in silence.
        DIALOGS.clear()
        win._on_reference_load_failed(win._ref_load_token - 1, ["/tmp/ref-old.MP4"], RuntimeError("x"))
        assert DIALOGS == [], "a superseded reference failure raised a dialog"
    finally:
        _teardown(win)
    print("test_a_reference_load_failure_surfaces_the_reason_and_keeps_the_local_best_lap OK")


def test_a_reference_load_failure_is_said_in_the_main_opens_words():
    """Discovery: a bad reference printed its exception — "could not load the reference recording
    (TelemetryUnreadable: Failed to open file: /…/GX019201.MP4)", "(ValueError: none of these files
    is a readable video…)". The main open already maps the same failures to plain sentences
    (`_load_failure_message`); the reference door now says the same, ends with what stays the
    baseline as every guard refusal does, and keeps the class and the path for the log."""
    win, _view = _window()
    folder = tempfile.mkdtemp(prefix="pacer-ref-fail-")
    empty = os.path.join(folder, "GX019202.MP4")
    open(empty, "wb").close()
    cut = os.path.join(folder, "GX019201.MP4")
    with open(cut, "wb") as f:
        f.write(b"\x00\x00\x00\x18ftypmp41" + b"\x00" * 64)   # an MP4 header, no telemetry
    cases = (
        ([empty], ValueError(f"none of these files is a readable video: {os.path.basename(empty)}"),
         "That file is empty (0 bytes)"),
        ([cut], ingest.TelemetryUnreadable(f"Failed to open file: {cut}"),
         "This is a GoPro file, but its telemetry track couldn't be read"),
        (["/tmp/pacer-ref-gone/GX019203.MP4"], RuntimeError("Failed to open file: /tmp/x"),
         "Couldn't find that file"),
    )
    try:
        for paths, exc, lead in cases:
            DIALOGS.clear()
            win._on_reference_load_failed(win._ref_load_token, paths, exc)
            assert len(DIALOGS) == 1 and "reference not loaded" in DIALOGS[0][0], DIALOGS
            text = DIALOGS[0][1]
            assert text.startswith(lead), text
            # …and names the file it is about, by its name only (wave 42): no folder reaches it.
            assert text == (f"{win._load_failure_message(paths, exc)}\n\n"
                            f"{os.path.basename(paths[0])}\n\nKeeping the local best lap."), text
            for leak in (type(exc).__name__, "Failed to open", folder, "/tmp/"):
                assert leak not in text, f"{leak!r} reached the user: {text!r}"
    finally:
        _teardown(win)
    print("test_a_reference_load_failure_is_said_in_the_main_opens_words OK")


# ==================================================== §3.7.1 · closeEvent mid-load and mid-export
def test_closing_the_window_mid_load_joins_the_worker_instead_of_destroying_it():
    """`closeEvent` drains so no QThread is destroyed while it runs. Zero assertions existed on it."""
    win, _view = _window()
    with _StubLoad(lambda paths: _stub_session(), delay_s=0.6), _SwapView(_StubView):
        win._load(["/tmp/pacer-lifecycle-closing.MP4"])
        worker = win._load_worker
        assert worker is not None and worker.isRunning(), "the load worker never started"
        win.close()                       # mid-load, exactly as ⌘Q during an open
        assert not worker.isRunning(), "closeEvent returned with the load QThread still running"
        assert worker.isFinished(), "the worker was abandoned rather than joined"
    _APP.processEvents()
    win.deleteLater()
    _APP.processEvents()
    print("test_closing_the_window_mid_load_joins_the_worker_instead_of_destroying_it OK")


def test_closing_the_window_mid_export_cancels_and_joins_the_render_thread():
    """§3.7.1's SUSPECTED item, driven. `_video_worker` was held on an attribute and nowhere else,
    so the drain never saw it and quitting mid-render destroyed a live QThread. It is in the drained
    set now — and cancelled FIRST, so joining a render costs about a frame instead of the minutes a
    full export takes."""
    win, _view = _window()
    frames = {"n": 0}

    class _SlowRenderer:
        def __init__(self, _session, _spec):
            pass

        def run(self, progress=None, cancel=None):
            for i in range(2000):
                if cancel is not None and cancel():
                    raise workers_mod.export_video.CancelledError()
                frames["n"] = i
                if progress is not None:
                    progress(i, 2000)
                time.sleep(0.005)

    with tempfile.TemporaryDirectory() as d:
        out = os.path.join(d, "lap.mp4")
        spec = SimpleNamespace(out_path=out, source=SimpleNamespace(cleanup=lambda: None))
        orig_renderer = workers_mod.export_video.Renderer
        orig_exec = export_controller.QProgressDialog.exec
        workers_mod.export_video.Renderer = _SlowRenderer
        # The real modal would spin a nested loop; return immediately so the render runs on with the
        # dialog up, which is exactly the state a ⌘Q lands in.
        export_controller.QProgressDialog.exec = lambda self: 0
        try:
            win.exports._run_video_export(spec, lap=1)
            worker = win._video_worker
            assert worker is not None and worker.isRunning(), "the render worker never started"
            assert worker in win._load_workers, \
                "the render QThread is not in the set closeEvent drains — quitting destroys it live"
            assert _pump(10.0, lambda: frames["n"] > 2), "the render never got going"
            t0 = time.monotonic()
            win.close()
            elapsed = time.monotonic() - t0
            assert not worker.isRunning(), "closeEvent returned with the render QThread still running"
            assert worker.isFinished(), "the render thread was abandoned rather than joined"
            # Cancelled, not waited out: the full 2000-frame render is ~10 s.
            assert elapsed < 5.0, f"closeEvent waited {elapsed:.1f} s — it did not cancel the render"
            assert not os.path.exists(out), "a cancelled render left its partial MP4 behind"
        finally:
            workers_mod.export_video.Renderer = orig_renderer
            export_controller.QProgressDialog.exec = orig_exec
    _APP.processEvents()
    win.deleteLater()
    _APP.processEvents()
    print("test_closing_the_window_mid_export_cancels_and_joins_the_render_thread OK")


# ==================================================== §3.7.2 · Load full recording
def test_load_full_recording_reloads_the_whole_recording_over_a_loaded_session():
    """The status bar's own "Load full recording" is a RELOAD-WHILE-LOADED — the #164 shape — and
    had zero references anywhere in the suite. Driven end to end: the chapters are discovered, the
    reload runs off-thread, and the window ends on the full set."""
    win, view = _window()
    win._paths = ["/tmp/GX010099.MP4"]
    sibs = ["/tmp/GX010099.MP4", "/tmp/GX020099.MP4"]
    orig_discover = app_mod.chapters.discover_siblings
    app_mod.chapters.discover_siblings = lambda _p: list(sibs)
    finished = []
    win.loadFinished.connect(lambda: finished.append(True))

    try:
        with _StubLoad(lambda paths: _stub_session()) as stub, _SwapView(_StubView):
            win._load_full_recording()
            assert _pump(30.0, lambda: bool(finished)), "the full-recording reload never settled"
        assert stub.calls == [sibs], stub.calls
        assert list(win._paths) == sibs, win._paths
        assert win.view is not None and win.view is not view, "the reload never swapped the view"
        assert win.centralWidget() is win.view
        assert view.disposed if hasattr(view, "disposed") else True
    finally:
        app_mod.chapters.discover_siblings = orig_discover
        _teardown(win)
    print("test_load_full_recording_reloads_the_whole_recording_over_a_loaded_session OK")


def test_load_full_recording_is_a_no_op_when_the_whole_recording_is_already_open():
    """The gate: `_chapter_subset()` is the ONE source of "you are looking at part of a recording",
    read both by the notice that says so and by the item that fixes it. Nothing to chain, no load."""
    win, _view = _window()
    win._paths = ["/tmp/GX010099.MP4"]
    orig_discover = app_mod.chapters.discover_siblings
    app_mod.chapters.discover_siblings = lambda _p: ["/tmp/GX010099.MP4"]
    try:
        with _StubLoad(lambda paths: _stub_session()) as stub:
            win._load_full_recording()
            _APP.processEvents()
        assert stub.calls == [], stub.calls
    finally:
        app_mod.chapters.discover_siblings = orig_discover
        _teardown(win)
    print("test_load_full_recording_is_a_no_op_when_the_whole_recording_is_already_open OK")


# ==================================================== §3.7.3 · the REAL forget ordering
def test_forget_recording_executes_the_real_remove_save_disable_delete_ordering():
    """The existing coverage re-implements this body next to the body; this EXECUTES it.

    The ordering is the safety property. `_disable_sidecar_if_open` must run while the sidecar is
    still on disk (so the live session stops pointing at it BEFORE the unlink, and a passive timing
    nudge cannot re-create the file mid-delete), and the index write must already have landed. Both
    are asserted from inside the real call, not inferred from the end state — and the media file is
    asserted untouched, which is the promise the whole feature rests on."""
    with tempfile.TemporaryDirectory() as d:
        media = os.path.join(d, "GX010042.MP4")
        with open(media, "w") as f:
            f.write("not really a video, but it must survive")
        side = sidecar_mod.sidecar_path(media)
        with open(side, "w") as f:
            f.write("{}")

        def _entry(stem, paths):
            return {"fingerprint": library.fingerprint(stem), "stem": stem, "track": "Stadium",
                    "date": "2026-01-01", "lap_count": 3, "best": 60.0, "theoretical": 59.0,
                    "paths": paths}

        stem = os.path.splitext(os.path.basename(media))[0]
        fp = library.fingerprint(stem)
        keep_fp = library.fingerprint("GX010099")
        library.save({"version": library.VERSION,
                      "entries": [_entry(stem, [media]),
                                  _entry("GX010099", [os.path.join(d, "GX010099.MP4")])]})

        win, _view = _window()
        win._sidecar_path = side
        win.view._sidecar_path = side
        seen = {}
        # The spy goes on the LIBRARY CONTROLLER, which is what _forget_recording calls through
        # (§7.1). Left on the window it would patch nothing — and fail below, loudly, because the
        # spy is what records the ordering.
        ctl = win.library_ctl
        real_disable = ctl._disable_sidecar_if_open

        def _spy_disable(path):
            # Snapshot the world AT the disable, which is the point the ordering claim is about.
            seen["sidecar_still_on_disk"] = os.path.exists(path)
            seen["index_on_disk"] = [e["fingerprint"] for e in library.load()["entries"]]
            real_disable(path)
        ctl._disable_sidecar_if_open = _spy_disable

        try:
            index = ctl._forget_recording({"fingerprint": fp, "paths": [media]})

            assert seen.get("sidecar_still_on_disk") is True, \
                "the sidecar was unlinked BEFORE the live session was de-linked from it"
            assert fp not in seen["index_on_disk"], \
                "the index removal had not been saved by the time the sidecar was touched"
            assert [e["fingerprint"] for e in index["entries"]] == [keep_fp], index
            assert not os.path.exists(side), "the sidecar was not deleted"
            assert os.path.exists(media), "THE MEDIA FILE WAS TOUCHED — it never may be"
            assert win._sidecar_path is None and win.view._sidecar_path is None, \
                "the open session still points at the deleted sidecar"
            # Idempotent: forgetting it again (sidecar already gone) must not raise.
            ctl._forget_recording({"fingerprint": fp, "paths": [media]})
        finally:
            _teardown(win)
    print("test_forget_recording_executes_the_real_remove_save_disable_delete_ordering OK")


# ==================================================== §3.7.4 · the queued second load
def test_opening_b_while_a_is_loading_actually_loads_b():
    """Single-flight QUEUES the second open and `_on_worker_finished` restarts it. A regression that
    silently dropped B would ship green: the window would still hold a coherent session (A's), the
    token guard would still be honoured, and nothing would look wrong except that the recording the
    user asked for last never opened."""
    win, _view = _window()
    finished = []
    win.loadFinished.connect(lambda: finished.append(True))
    sessions = {"/tmp/lifecycle-A.MP4": _stub_session(), "/tmp/lifecycle-B.MP4": _stub_session()}

    with _StubLoad(lambda paths: sessions[paths[0]], delay_s=0.35) as stub, _SwapView(_StubView):
        win._load(["/tmp/lifecycle-A.MP4"])
        assert win._load_worker is not None and win._load_worker.isRunning()
        win._load(["/tmp/lifecycle-B.MP4"])      # while A is still reading
        assert win._pending_load is not None, "B was not queued"
        assert _pump(60.0, lambda: list(win._paths) == ["/tmp/lifecycle-B.MP4"]), \
            f"B never loaded (calls={stub.calls}, paths={win._paths})"

    try:
        assert stub.peak == 1, f"{stub.peak} concurrent primary loads ran; single-flight is 1"
        assert stub.calls == [["/tmp/lifecycle-A.MP4"], ["/tmp/lifecycle-B.MP4"]], stub.calls
        assert win.session is sessions["/tmp/lifecycle-B.MP4"], "A's result was applied over B's"
        assert win._pending_load is None
        # A's result was DROPPED by the token guard, so only B's load reached the UI.
        assert finished == [True], f"a superseded load was applied too: {finished}"
    finally:
        _teardown(win)
    print("test_opening_b_while_a_is_loading_actually_loads_b OK")


class _EndlessHead(pacer.RawGPSSource):
    """A GPS payload cursor that never ends: the walk a damaged moov produced (a metadata track
    claiming 10^9 s, ~800k empty payloads a second) before the C++ cursor was bounded by its
    payload count, and the shape of any read that is merely very slow. It gives up by itself after
    `give_up_s`, so a regression FAILS the assertions below instead of hanging the suite."""

    def __init__(self, give_up_s):
        super().__init__()
        self._deadline = time.monotonic() + give_up_s
        self.payloads = 0

    def seek(self, _target):
        return 0

    def next(self):
        self.payloads += 1

    def is_end(self):
        return time.monotonic() > self._deadline

    def current_time_span(self):
        return (float(self.payloads), float(self.payloads + 1))

    def read_samples(self, _on_sample):
        return 1  # nothing at this index, like every payload past the damaged file's last

    def get_total_duration(self):
        return 1e9


def test_a_stuck_read_is_cancelled_by_the_next_open_and_by_quit():
    """One damaged recording (the board review's mutant: a moov whose metadata track claims ~10^9 s)
    kept its GPS walk going for hours, and the window around it wedged: single-flight QUEUED every
    later open behind it for good, and closing waited the drain's full 60 s and then destroyed the
    still-running QThread (exit 134). The C++ cursor now stops at the payload count; this pins the
    other half — no read, however slow, holds the window. The next open and quit CANCEL it.

    The stuck read is the REAL pipeline — SessionLoadWorker, Session.load, load_recording,
    read_recording and its payload walk — over a head that never ends; only `chain_sources`, which
    opens the file, hands that head over, and `chapter_refusal`, which opens it first to ask whether
    it can be chained (wave 42), answers that it can. The recording opened after it loads a stub
    session."""
    stuck, after = "/tmp/pacer-lifecycle-stuck.MP4", "/tmp/pacer-lifecycle-after-stuck.MP4"
    heads = []
    real_chain, real_session = ingest.chain_sources, workers_mod.Session
    real_refusal = ingest.chapter_refusal

    def chain(paths):
        if paths != [stuck]:
            return real_chain(paths)
        heads.append(_EndlessHead(give_up_s=30.0))
        return heads[-1], [heads[-1]], [12.6], [1e9]

    class _Route:
        @staticmethod
        def load(paths, *a, **k):
            return real_session.load(paths, *a, **k) if paths == [stuck] else _stub_session()

    def walking(n):
        return lambda: len(heads) == n and heads[-1].payloads > 1000

    win, _view = _window()
    ingest.chain_sources, workers_mod.Session = chain, _Route
    ingest.chapter_refusal = lambda p: None if p == stuck else real_refusal(p)
    ended = []   # which stuck reads have finished — read off `finished`, not the released QThread
    try:
        with _SwapView(_StubView):
            win._load([stuck])
            win._load_worker.finished.connect(lambda: ended.append("first"))
            assert _pump(10.0, walking(1)), "the stuck read never started its walk"
            opened = time.monotonic()
            win._load([after])
            assert _pump(10.0, lambda: list(win._paths) == [after]), (
                f"the open after a stuck read never loaded: pending={win._pending_load}, "
                f"finished={ended}, {heads[0].payloads} payloads walked")
            took = time.monotonic() - opened
            assert ended == ["first"], "the superseded read was never stopped"

            win._load([stuck])                 # stuck again, then quit mid-read
            win._load_worker.finished.connect(lambda: ended.append("second"))
            assert _pump(10.0, walking(2)), "the second stuck read never started its walk"
            quitting = time.monotonic()
            win.close()
            closing = time.monotonic() - quitting
            assert closing < 5.0, f"close() waited {closing:.1f} s on a stuck read"
            # `finished` is queued to this thread, so let it land before reading the record.
            assert _pump(2.0, lambda: ended == ["first", "second"]), \
                f"close() left the stuck read running: finished={ended}"
    finally:
        ingest.chain_sources, workers_mod.Session = real_chain, real_session
        ingest.chapter_refusal = real_refusal
        win.close()                            # a no-op once closed; joins a leftover read
        _APP.processEvents()
        win.deleteLater()
        _APP.processEvents()
    print(f"test_a_stuck_read_is_cancelled_by_the_next_open_and_by_quit OK (next open loaded in "
          f"{took:.2f} s, close took {closing:.2f} s)")


# ==================================================== §3.7.5 · the ideal-lap row selection
def test_selecting_an_ideal_decomposition_row_rings_the_corner_it_names():
    """The IDEAL LAP decomposition table's rows are clickable — the same `corner_clicked` pathway the
    other three tables use — and the click had never been driven. Content-only coverage cannot catch
    a broken selection model, an unset RING_ROLE, or a handler reading the wrong column."""
    from studio import stats_common

    view, _s, _t0, _t1 = _realqt._real_central_view()
    try:
        table = view.stats_view.ideal.table
        assert table.rowCount() > 0, "the stadium fixture must yield an ideal-lap decomposition"
        seen = []
        view.stats_view.corner_clicked.connect(seen.append)

        table.selectRow(0)
        _APP.processEvents()
        expected = table.item(0, 0).data(stats_common.RING_ROLE)
        assert seen == [expected], (seen, expected)
        assert expected is not None, "the row names no corner to ring"

        # Clearing the selection is the other half of the handler, and it must not raise.
        table.clearSelection()
        _APP.processEvents()
        assert seen[-1] is None, seen
    finally:
        view.hide()
        view.deleteLater()
        _APP.processEvents()
    print("test_selecting_an_ideal_decomposition_row_rings_the_corner_it_names OK")


# ==================================================== video focus belongs to its recording
class _CardDelay:
    """Context manager: the loading card arms at once (LOAD_PLACEHOLDER_MS → 0, or → an hour with
    `card=False`), and a stubbed load waits until the card IS on screen before it returns. Both
    branches of a reload are then forced by events, never by how long a load happens to take: the
    card's branch disposes the outgoing view when the card goes up, the card-less one only in
    `_build_ui` (or, on a failure, never)."""

    def __init__(self, win, card: bool):
        self._win, self._card = win, card
        self.shown = threading.Event()

    def __enter__(self):
        self._orig_ms = app_mod.LOAD_PLACEHOLDER_MS
        app_mod.LOAD_PLACEHOLDER_MS = 0 if self._card else 3_600_000
        win, real = self._win, self._win._show_loading_placeholder
        self._real = real

        def show(*a, **k):
            real(*a, **k)
            self.shown.set()
        win._show_loading_placeholder = show
        return self

    def delay(self, _paths) -> float:
        """For `_StubLoad(delay_s=...)`: hold the worker until the card is up (card branch only)."""
        if self._card:
            assert self.shown.wait(30.0), "the loading card never went up"
        return 0.0

    def __exit__(self, *_exc):
        app_mod.LOAD_PLACEHOLDER_MS = self._orig_ms
        self._win._show_loading_placeholder = self._real
        return False


def _focus_state(win) -> dict:
    """What the user sees of video focus: the window's full-screen state, the View menu's Enter /
    Exit Full Screen item, and whether the view on screen is the one in focus.

    Full screen is the widget's flag AND the platform window's state, and they must agree: on the
    bare offscreen screen they parted (see `_shown_window`), and a test reading the flag alone
    passed on the very defect it pins.

    Takes the window, or a `_snapshot` a `loadFinished` slot recorded: an assertion raised INSIDE
    a slot is swallowed by Qt, and the test then waited out its pump to say "never landed"."""
    snap = win if isinstance(win, dict) else _snapshot(win)
    flag, platform = snap["flag"], snap["platform"]
    assert flag == platform, f"isFullScreen() {flag} but the platform window says {platform}"
    return {"full_screen": flag, "menu": snap["menu"], "view_focused": snap["view_focused"]}


def _snapshot(win) -> dict:
    """The raw readings `_focus_state` judges, taken without asserting (safe inside a slot)."""
    view = win.view
    return {"flag": win.isFullScreen(),
            "platform": bool(win.windowHandle().windowStates() & Qt.WindowFullScreen),
            "menu": win._fullscreen_action.text(),
            "view_focused": bool(view is not None and getattr(view, "is_video_focused",
                                                               lambda: False)())}


def _second_session():
    """A second synthetic session the real CentralView can be built over (the shared fixture's own
    view is deleted: only the session is wanted)."""
    from shiboken6 import Shiboken
    view, s, _t0, _t1 = _realqt._real_central_view()
    view.dispose()
    Shiboken.delete(view)
    return s


class _PlatformEcho(QObject):
    """Counts the platform's own (spontaneous) WindowStateChange events on a window's QWindow.

    A window-state request is answered twice: `showFullScreen` sets the state at once, and the
    platform confirms it later, after resizing the window to the screen, with a spontaneous event
    that carries the state it confirms. One still queued when the reload starts lands in the
    middle of it and can put back a state the reload has just left. So a test waits for the echo,
    an event, never a sleep, before it opens anything."""

    def __init__(self, win):
        super().__init__()
        self.count = 0
        self._handle = win.windowHandle()
        self._handle.installEventFilter(self)

    def remove(self):
        self._handle.removeEventFilter(self)

    def eventFilter(self, _obj, event):
        if event.type() == QEvent.WindowStateChange and event.spontaneous():
            self.count += 1
        return False


def _settled_state(win, change):
    """Run `change()` (a window-state request) and pump until the platform has confirmed it."""
    echo = _PlatformEcho(win)
    change()
    assert _pump(10.0, lambda: echo.count > 0), "the platform never confirmed the window state"
    echo.remove()


def _shown_window():
    """A shown real window (real menu, real CentralView) that FITS the offscreen screen.

    The offscreen screen is 800 px wide and this window's minimum is 1119, so the first layout pass
    after it goes full screen (the status line `_load` writes is one) resized it back to its minimum,
    and Qt clears a window's full-screen flag on a resize, with no state-change event: measured,
    `isFullScreen()` False while the platform window stayed full screen and the menu said "Exit". The
    window's own `_on_video_focus_changed` reads that flag, so offscreen it skipped the very
    `showNormal` under test. Every real display is wider than the minimum, so the layout's minimum
    stops being enforced here — the one difference from a real screen, and it is the screen's."""
    win, view = _window(build_menu=True)
    try:
        win.layout().setSizeConstraint(QLayout.SizeConstraint.SetNoConstraint)
        win.setMinimumSize(0, 0)
        win.show()
        assert QTest.qWaitForWindowExposed(win), "the window was never exposed"
    except BaseException:
        _teardown(win)
        raise
    return win, view


def _focused_window():
    """`_shown_window` with video focus ON, as F leaves it, and the platform settled in full
    screen."""
    win, view = _shown_window()
    try:
        assert _focus_state(win) == {"full_screen": False, "menu": "Enter Full Screen",
                                     "view_focused": False}
        _settled_state(win, view.toggle_video_focus)    # F, ⤢ and a double-click all land here
        assert _focus_state(win) == {"full_screen": True, "menu": "Exit Full Screen",
                                     "view_focused": True}
    except BaseException:
        _teardown(win)
        raise
    return win, view


def test_video_focus_ends_with_the_recording_that_entered_it():
    """F fills the screen with the video; opening another recording replaces the view that did it.
    The window was left full screen over a new view that was NOT in focus and had nothing
    maximized (W52 study): the full-screen state is video focus's (`_on_video_focus_changed`), and
    `CentralView.dispose` ended the lap race but not the focus. Now the disposed view leaves focus
    exactly as F or Esc would, so the window is back to normal and the menu says Enter.

    Read AT the landing, in a `loadFinished` slot, not after a wait: what the window says the
    moment the new recording is on screen is the claim (judged after the pump, see `_focus_state`). Both reload branches: the card-less one
    (the view disposed in `_build_ui`) and the card's (the view disposed when the card goes up)."""
    for card in (False, True):
        _reload_in_focus(card)
    print("test_video_focus_ends_with_the_recording_that_entered_it OK")


def _reload_in_focus(card: bool):
    """One reload over a video-focused window, through the branch `card` names."""
    win = None
    try:
        win, old_view = _focused_window()
        landed = []
        win.loadFinished.connect(lambda: landed.append(_snapshot(win)))
        incoming = _second_session()
        with _CardDelay(win, card=card) as gate, \
                _StubLoad(lambda _p: incoming, delay_s=gate.delay):
            win._load(["/tmp/pacer-lifecycle-focus-B.MP4"])
            assert _pump(60.0, lambda: bool(landed)), f"card={card}: the reload never landed"
        assert gate.shown.is_set() is card, f"card={card}: the wrong reload branch ran"
        assert win.session is incoming and win.view is not old_view
        at_landing = _focus_state(landed[0])
        assert at_landing == {"full_screen": False, "menu": "Enter Full Screen",
                              "view_focused": False}, (
            f"card={card}: at the landing the window is {at_landing} — the focus of a view that "
            f"is gone still owns the screen")
    finally:
        if win is not None:
            _teardown(win)


def test_a_failed_open_that_never_left_the_recording_keeps_its_focus():
    """A failure that beats the loading card never disposes the view (`_on_load_failed`: "a fast
    failure never disturbs the view at all"), so the recording on screen is still the one that
    entered focus, and it keeps it: still full screen, menu Exit, the same view focused.

    Once the card IS up the outgoing view has already been disposed, and the failure rebuilds the
    session's UI as a NEW view: that one was never in focus, so the window returns to normal with
    it — the same rule as a successful reload, and the half the old code got wrong."""
    win = None
    try:
        win, view = _focused_window()
        done = []
        win.loadFinished.connect(lambda: done.append(_snapshot(win)))
        with _CardDelay(win, card=False) as gate, \
                _StubLoad(lambda _p: RuntimeError("Failed to open file: x"), delay_s=gate.delay):
            win._load(["/tmp/pacer-lifecycle-focus-bad.MP4"])
            assert _pump(30.0, lambda: bool(done)), "the failed open never reported finished"
        assert not gate.shown.is_set(), "the card went up: this is the other branch"
        assert win.view is view, "a failure that beat the card replaced the view"
        assert _focus_state(done[0]) == {"full_screen": True, "menu": "Exit Full Screen",
                           "view_focused": True}, done[0]
    finally:
        if win is not None:
            _teardown(win)

    win = None
    try:
        win, view = _focused_window()
        done = []
        win.loadFinished.connect(lambda: done.append(_snapshot(win)))
        with _CardDelay(win, card=True) as gate, \
                _StubLoad(lambda _p: RuntimeError("Failed to open file: x"), delay_s=gate.delay):
            win._load(["/tmp/pacer-lifecycle-focus-bad.MP4"])
            assert _pump(30.0, lambda: bool(done)), "the failed open never reported finished"
        assert gate.shown.is_set() and win.view is not None and win.view is not view
        assert _focus_state(done[0]) == {"full_screen": False, "menu": "Enter Full Screen",
                           "view_focused": False}, done[0]
    finally:
        if win is not None:
            _teardown(win)
    print("test_a_failed_open_that_never_left_the_recording_keeps_its_focus OK")


def test_a_full_screen_the_user_chose_outlives_a_reload():
    """View ▸ Enter Full Screen (⌘⌃F, the green button) is the window's own state, entered with no
    video focus: a reload has no focus to end, so it leaves that full screen alone. (They are ONE
    window state: F over a window already full screen adds only the maximized video, and leaving F
    — by F, Esc, or now by its view going away — returns the window to normal either way.)"""
    win = None
    try:
        win, _view = _shown_window()
        _settled_state(win, win._fullscreen_action.trigger)
        assert _focus_state(win) == {"full_screen": True, "menu": "Exit Full Screen",
                                     "view_focused": False}
        landed = []
        win.loadFinished.connect(lambda: landed.append(_snapshot(win)))
        incoming = _second_session()
        with _CardDelay(win, card=True) as gate, _StubLoad(lambda _p: incoming, delay_s=gate.delay):
            win._load(["/tmp/pacer-lifecycle-own-fullscreen.MP4"])
            assert _pump(60.0, lambda: bool(landed)), "the reload never landed"
        assert _focus_state(landed[0]) == {"full_screen": True, "menu": "Exit Full Screen",
                                           "view_focused": False}, landed[0]
    finally:
        if win is not None:
            _teardown(win)
    print("test_a_full_screen_the_user_chose_outlives_a_reload OK")


# ==================================================== §3.8 · the loading card's determinism
def test_the_loading_card_is_deterministic_while_the_event_loop_runs():
    """§3.8 reported the card appearing on 6 of 8 instrumented reloads and never on 2, all of them
    3x past the 400 ms arm. PROBED, and the mechanism is the DRIVER, not the app.

    The card is armed by a 400 ms single-shot QTimer and cancelled by `_on_session_loaded`. Both the
    timeout and the worker's `loaded` signal are delivered by the event loop — and within ONE
    `processEvents()` pass, the posted queued signal is delivered BEFORE the expired timer's timeout.
    So a driver whose next pump lands after the load has already completed cancels a card it was
    owed, and one that pumps at any point between 400 ms and completion shows it. Measured over 8
    reloads of a 1.3 s stubbed load: tight pumping 8/8, 100 ms slices 8/8, 500 ms slices 8/8,
    1.45 s slices 0/8, one sleep past the load 0/8 — and in every skipped run the timer was already
    past its deadline when `_on_session_loaded` cancelled it.

    A running app pumps continuously — `QApplication.exec()` IS the loop, so it dispatches whenever
    there is anything to dispatch — and the deferred card is deterministic there, which is what this
    pins. (On a RELOAD, which is the only case with a deferred card at all, the window's own ~30 Hz
    tick timer is also live and forces a pass every 33 ms. That is a second guarantee, not the one
    the argument rests on: the tick timer is created in `_build_ui`, so it does not exist during a
    FIRST load — where `_arm_loading_placeholder` shows the card immediately and there is no timer
    to lose.) Nothing in `_arm_loading_placeholder` was changed: the 0/8 case needs a UI thread that
    is not running its event loop, and a card cannot paint on one of those either.

    HARNESS NOTE for the next lane: a driver that waits on a load with coarse sleeps will see no
    loading card. Pump in slices well under the load duration."""
    load_s = 0.8
    win, _view = _window()
    installed, done = [], []
    real_show = win._show_loading_placeholder
    win._show_loading_placeholder = lambda *a, **k: (installed.append(True), real_show(*a, **k))[1]
    win.loadFinished.connect(lambda: done.append(True))

    try:
        with _StubLoad(lambda paths: _stub_session(), delay_s=load_s), _SwapView(_StubView):
            for i in range(3):
                installed.clear()
                done.clear()
                assert win.centralWidget() is win.view, "the reload branch needs a live view on screen"
                win._load([f"/tmp/pacer-lifecycle-card-{i}.MP4"])
                # Tight pumping — a running event loop, not a sleeping driver.
                assert _pump(30.0, lambda: bool(done)), f"reload {i} never settled"
                assert installed == [True], (
                    f"reload {i}: a {load_s:.1f} s load, {app_mod.LOAD_PLACEHOLDER_MS} ms arm, "
                    f"and no loading card")
    finally:
        win._show_loading_placeholder = real_show
        _teardown(win)
    print("test_the_loading_card_is_deterministic_while_the_event_loop_runs OK")


def _run_all():
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        print(f"START {t.__name__}", flush=True)
        t()
    print(f"\nALL {len(tests)} LOAD-LIFECYCLE TESTS PASSED", flush=True)


if __name__ == "__main__":
    # Hang watchdog (the house pattern for the Qt/event-loop suites): ctest buffers stdout until a
    # test ENDS, so a hang otherwise surfaces nothing. Dump every thread's stack at 180 s.
    faulthandler.enable()
    faulthandler.dump_traceback_later(180, repeat=True, exit=False)
    _run_all()
