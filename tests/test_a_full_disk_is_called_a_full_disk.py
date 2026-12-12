"""A store save that fails says the cause the disk gave — never "check permissions" for a full disk.

WHY THESE TESTS. Measured on 0.50.0 with every store write made to raise the errno a full disk
raises (ENOSPC), a read-only disk (EROFS), a refused folder (EACCES) and an I/O error (EIO) — a
stand-in at the writer's fsync and at its rename, no disk filled: six save-failure sites gave the
SAME words for all four. The Library notice ("this session couldn't be added to your library —
check permissions on ~/Library/Application Support/pacer; the Library and PB history won't include
it"), the timing-line notice ("… check permissions on that folder …"), a mark saved or deleted and
a session record (or several, the focus block's Dry button) saved ("could not save the mark — check
permissions on ~/Library/Application Support/pacer"). A full disk sent the user to fix permissions
that were fine. And a RE-OPEN whose write failed said the Library "won't include it" — while the row
an earlier open wrote was still in the index, untouched. Save as track gave the raw exception
("[Errno 28] No space left on device: '<path>'").

What is pinned: the one helper's table (`_jsonstore.why_not_written`: errno → words, none for an
errno that names no cause, or for no errno); every site × {ENOSPC, EROFS, EACCES, EIO}: the exact
words on screen, the store byte-identical and no temp left behind; the writer itself, for ENOSPC
raised at the temp write, at the fsync and at the rename (the store byte-identical, no temp, the
errno reaching the caller), and its healthy path unchanged (the same bytes, one fsync, one rename);
and, by behaviour, that no site says "permission" for a full disk — the copy-first refusals
(`_jsonstore.BackupFailed`, DECISIONS §51 (b)) included, whose own sentences are left as they were.

One real window on the bundled sample, offscreen; every store in this file's own temp folder.
Run: QT_QPA_PLATFORM=offscreen python tests/test_a_full_disk_is_called_a_full_disk.py
"""
import contextlib
import errno
import json
import os
import shutil
import sys
import tempfile
import time
from types import SimpleNamespace

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ["PACER_NO_MEDIA"] = "1"

from PySide6.QtWidgets import QApplication, QMessageBox, QWidget  # noqa: E402

_APP = QApplication.instance() or QApplication([])

import _samples  # noqa: E402

from studio import (  # noqa: E402
    _jsonstore,
    demo,
    focus,
    library,
    library_controller,
    logsetup,
    marks,
    prefs,
    session_record,
    track_db,
)
from studio import app as studio_app  # noqa: E402
from studio.corner_model import IDEAL_VERSION  # noqa: E402

_SEAMS = (demo, focus, library, logsetup, marks, prefs, session_record, track_db)
ERRNOS = {"ENOSPC": errno.ENOSPC, "EROFS": errno.EROFS, "EACCES": errno.EACCES,
          "EIO": errno.EIO}
PATHS = ["/nowhere/GX010001.MP4"]
ENTRY = {"fingerprint": library.fingerprint("GX010001"), "stem": "GX010001", "track": "T",
         "date": "2024-05-01", "lap_count": 2, "best": 60.0, "theoretical": 59.5,
         "ideal_version": IDEAL_VERSION, "verified": True, "degraded": False,
         "dropout": False, "paths": PATHS}
FP = ENTRY["fingerprint"]
# The stores folder as the sites name it: the app's own constant, never typed here.
WHERE = _jsonstore.STORES_SHOWN


# ================================================================ the helper (Qt-free)

def test_the_helper_names_only_the_cause_the_errno_gives():
    """errno → words, from the errno alone: a full disk (or quota), a read-only disk, a refusal
    (naming where, when the caller knows); nothing for an I/O error, an unknown errno, an error
    with no errno, or no error at all — so no sentence claims a cause nobody measured."""
    why = _jsonstore.why_not_written
    assert why(OSError(errno.ENOSPC, "x")) == "no space left on the disk"
    assert why(OSError(errno.EDQUOT, "x")) == "no space left on the disk"
    assert why(errno.ENOSPC) == "no space left on the disk"                    # an errno as it was kept
    assert why(OSError(errno.EROFS, "x")) == "the disk is read-only"
    assert why(PermissionError(errno.EACCES, "x"), WHERE) == \
        f"permission denied on {WHERE}"
    assert why(OSError(errno.EPERM, "x")) == "permission denied"
    for nothing in (OSError(errno.EIO, "x"), OSError(errno.ENOENT, "x"), OSError(9999, "x"),
                    OSError("a writer's own words"), ValueError("not an OSError"), None, 0):
        assert why(nothing) is None, nothing
    assert _jsonstore.not_written("could not save it", OSError(errno.ENOSPC, "x")) == \
        "could not save it — no space left on the disk"
    assert _jsonstore.not_written("could not save it", OSError(errno.EIO, "x")) == \
        "could not save it"
    # The sites that always showed the system's reason: the cause, else the reason — no path.
    leak = OSError(errno.EIO, os.strerror(errno.EIO), _PRIVATE)
    assert _jsonstore.with_reason("could not back it up", leak) == \
        "could not back it up (Input/output error)"
    assert _jsonstore.with_reason("could not back it up", OSError(errno.ENOSPC, "x", _PRIVATE)) \
        == "could not back it up — no space left on the disk"
    assert _jsonstore.with_reason("could not save track", ValueError("a name is taken")) == \
        "could not save track (a name is taken)"
    # `shown` against a HOME of this test's own: a folder inside it is written from "~", one
    # outside it is left whole.
    with tempfile.TemporaryDirectory(prefix="fulldisk_home_") as home, \
            tempfile.TemporaryDirectory(prefix="fulldisk_elsewhere_") as elsewhere:
        real_home = os.environ.get("HOME")
        os.environ["HOME"] = home
        try:
            assert _jsonstore.shown(os.path.join(home, "Backups")) == os.path.join("~", "Backups")
            assert _jsonstore.shown(home) == "~"
            assert _jsonstore.shown(os.path.join(elsewhere, "b")) == os.path.join(elsewhere, "b")
        finally:
            if real_home is None:
                del os.environ["HOME"]
            else:
                os.environ["HOME"] = real_home
    print("ok the helper's table")


# ================================================================ the writer (Qt-free)

#: The filename every stand-in failure carries: a store's hidden temp under the home folder.
_PRIVATE = os.path.join(os.path.expanduser("~"), "Library", "Application Support", "pacer",
                        ".tracks.json.0123456789ab.tmp")


def _no_path(words: str) -> bool:
    return _PRIVATE not in words and ".0123456789ab.tmp" not in words and "[Errno" not in words


class _Partial:
    """`json` as `write_json` sees it, whose dump writes part of the file and then hits a full disk."""
    def __init__(self):
        self.dumps = json.dumps

    def dump(self, obj, f, **kw):
        f.write(json.dumps(obj, **kw)[:7])
        f.flush()
        raise OSError(errno.ENOSPC, os.strerror(errno.ENOSPC))


@contextlib.contextmanager
def _fails(code: int, stage: str = "fsync"):
    """Every store write raises `code` at `stage`: "fsync" (the writer's fsync), "rename" (its
    replace of a hidden temp; a non-hidden rename passes) or "write" (its temp write, part-way)."""
    real_fsync, real_replace, real_json = os.fsync, os.replace, _jsonstore.json

    def boom(*_a, **_k):
        # With a filename, as a real `os.open` / rename failure carries one: a hidden temp under
        # the home folder, which no message may show.
        raise (PermissionError if code == errno.EACCES else OSError)(code, os.strerror(code),
                                                                     _PRIVATE)
    if stage == "fsync":
        os.fsync = boom
    elif stage == "rename":
        os.replace = (lambda s, d, *a, **k: boom() if os.path.basename(str(s)).startswith(".")
                      else real_replace(s, d, *a, **k))
    else:
        _jsonstore.json = _Partial()
    try:
        yield
    finally:
        os.fsync, os.replace, _jsonstore.json = real_fsync, real_replace, real_json


def _snap(*folders: str) -> dict:
    """Every file in `folders` (lock files aside: created once, never removed, by design) and its
    bytes."""
    out = {}
    for d in folders:
        for n in sorted(os.listdir(d)):
            p = os.path.join(d, n)
            if os.path.isfile(p) and not n.endswith(".lock"):
                with open(p, "rb") as f:
                    out[p] = f.read()
    return out


def _temps(*folders: str) -> list[str]:
    return [n for d in folders for n in os.listdir(d) if n.endswith((".tmp", ".part"))]


def test_a_failed_write_leaves_the_store_as_it_was_and_no_temp():
    """The premise every sentence below rests on: ENOSPC at the temp write, at the fsync and at the
    rename leaves the store byte-identical and no temp, and the errno reaches the caller. The
    healthy path: the bytes `json_bytes` gives, one fsync, one rename. (A pin, passing on main:
    the writer was already right; the words about it were not.)"""
    with tempfile.TemporaryDirectory(prefix="fulldisk_w_") as d:
        path = os.path.join(d, "store.json")
        _jsonstore.write_json(path, {"rows": [1, 2, 3]})
        with open(path, "rb") as f:
            before = f.read()
        for stage in ("write", "fsync", "rename"):
            with _fails(errno.ENOSPC, stage):
                try:
                    _jsonstore.write_json(path, {"rows": [4, 5, 6, 7]})
                except OSError as exc:
                    assert exc.errno == errno.ENOSPC, (stage, exc)
                else:
                    raise AssertionError(f"ENOSPC at the {stage} did not reach the caller")
            assert _snap(d) == {path: before}, (stage, _snap(d))
            assert _temps(d) == [] and sorted(os.listdir(d)) == ["store.json"], os.listdir(d)
        counts = {"fsync": 0, "replace": 0}
        real_fsync, real_replace = os.fsync, os.replace

        def fsync(fd):
            counts["fsync"] += 1
            return real_fsync(fd)

        def replace(s, t, *a, **k):
            counts["replace"] += 1
            return real_replace(s, t, *a, **k)
        os.fsync, os.replace = fsync, replace
        try:
            _jsonstore.write_json(path, {"rows": [4, 5, 6, 7]})
        finally:
            os.fsync, os.replace = real_fsync, real_replace
        with open(path, "rb") as f:
            assert f.read() == _jsonstore.json_bytes({"rows": [4, 5, 6, 7]})
        assert counts == {"fsync": 1, "replace": 1}, counts
    print("ok the writer: ENOSPC at write/fsync/rename leaves the store whole and no temp")


# ================================================================ every site, on screen

_STATE = SimpleNamespace(win=None, stores=None, rec=None, saved=None)


def setup_module(_module=None):
    _STATE.stores = tempfile.mkdtemp(prefix="fulldisk_stores_")
    _STATE.rec = tempfile.mkdtemp(prefix="fulldisk_rec_")
    _STATE.saved = [m._app_support_dir for m in _SEAMS]
    for m in _SEAMS:
        m._app_support_dir = lambda d=_STATE.stores: d


def teardown_module(_module=None):
    win = _STATE.win
    if win is not None:
        win.close()
        win.deleteLater()
        _APP.processEvents()
        _STATE.win = None
    if _STATE.saved is not None:
        for m, fn in zip(_SEAMS, _STATE.saved, strict=True):
            m._app_support_dir = fn
        _STATE.saved = None
    for d in (_STATE.stores, _STATE.rec):
        if d:
            shutil.rmtree(d, ignore_errors=True)


def _window():
    """The file's one window, on the bundled sample (library-excluded, so each library site runs
    against `_Known`, a recording the index can hold)."""
    if _STATE.win is None:
        if _STATE.stores is None:
            setup_module()
        win = studio_app.StudioWindow([_samples.require("hero6.mp4")])
        win.resize(1280, 800)
        win.show()
        deadline = time.monotonic() + 60
        while win.view is None and time.monotonic() < deadline:
            _APP.processEvents()
            time.sleep(0.01)
        assert win.view is not None, "the sample never loaded"
        win._marks_key = lambda: FP
        _STATE.win = win
    return _STATE.win


class _Known:
    """The loaded session, as a recording with two valid laps on a verified line whose library row
    is `ENTRY` — every other read goes to the real session."""
    timing_verified = True
    timing_quality = SimpleNamespace(degraded=False)
    track_name = "Fresh Circuit"

    def __init__(self, real):
        self._real = real

    def __getattr__(self, name):
        return getattr(self._real, name)

    def library_entry(self, _paths):
        return dict(ENTRY)

    def valid_lap_ids(self):
        return [0, 1]

    def track_location(self):
        return (52.0, -0.78), None

    def timing_lines_latlon(self):
        return [[52.0, -0.781], [52.0001, -0.78]], []


@contextlib.contextmanager
def _known(win):
    real, paths = win.session, getattr(win, "_paths", None)
    win.session, win._paths = _Known(real), PATHS
    try:
        yield
    finally:
        win.session, win._paths = real, paths


def _library_clause(win) -> str:
    """The library clause of the session notice, as the status bar shows it."""
    win._apply_session_notice()
    shown = win.statusBar().currentMessage() or ""
    (clause,) = [c for c in (win._session_notice() or "").split(" · ")
                 if "ibrary" in c and "couldn't" in c]
    assert clause in shown, (clause, shown)
    return clause


def _fresh_library(win, row: bool) -> None:
    """The index with no row for `ENTRY` (a first open) or with one (a re-open), and no notice."""
    with contextlib.suppress(FileNotFoundError):
        os.remove(library.library_path())
    if row:
        with _known(win):
            win.library_ctl.update_library(PATHS)
        assert any(e["fingerprint"] == FP for e in library.load()["entries"])
    win._library_unwritable = False


# Each site: (seed the store, run the act under the failure → the words on screen).

def _site_library_first(win, fail):
    _fresh_library(win, row=False)
    with _known(win), fail:
        win.library_ctl.update_library(PATHS)
    return _library_clause(win)


def _site_library_reopen(win, fail):
    _fresh_library(win, row=True)
    with _known(win), fail:
        win.library_ctl.update_library(PATHS)
    assert win.library_ctl.verdict is library.Verdict.REOPEN, win.library_ctl.verdict
    return _library_clause(win)


def _site_library_drag(win, fail):
    """`refresh_library_entry`: a line drag or Save as track re-writes the row."""
    _fresh_library(win, row=True)
    ctl = win.library_ctl
    ctl.update_focus_list = lambda *a, **k: None
    try:
        with _known(win), fail:
            ctl.refresh_library_entry()
    finally:
        del ctl.update_focus_list
    return _library_clause(win)


def _site_sidecar(win, fail):
    view = win.view
    view._sidecar_path = os.path.join(_STATE.rec, "GX010001.pacer.json")
    view.session.valid_lap_ids = lambda: [0]          # the sample has no complete lap
    try:
        view._save_sidecar()
        assert view.sidecar_write_failed is False and os.path.exists(view._sidecar_path)
        with fail:
            view._save_sidecar()
    finally:
        del view.session.valid_lap_ids
    assert view.sidecar_write_failed is True
    (clause,) = [c for c in (win._session_notice() or "").split(" · ") if "timing lines" in c]
    view.sidecar_write_failed, view.sidecar_write_errno = False, None
    return clause


def _seed_mark() -> dict:
    mark = marks.new_mark("GX010001.MP4", 10.0)
    store = marks.put_and_save(FP, mark)
    _window()._marks = marks.get(store, FP)
    return mark


def _site_mark_save(win, fail):
    _seed_mark()
    with fail:
        win._save_mark(marks.new_mark("GX010001.MP4", 20.0), "mark added")
    return win.statusBar().currentMessage()


def _site_mark_delete(win, fail):
    mark = _seed_mark()
    with fail:
        win._on_mark_delete(mark["id"])
    return win.statusBar().currentMessage()


class _RecordDialog:
    """The session-record editor, accepted with the conditions set to Wet."""
    Accepted = 1

    def __init__(self, *_a, **_k):
        pass

    def exec(self):
        return 1

    def deleted(self):
        return False

    def result_record(self):
        return {**session_record.blank_record(), "conditions": "wet"}


def _seed_record() -> None:
    session_record.put_and_save("someone-else", {**session_record.blank_record(),
                                                 "conditions": "dry"})


def _site_record_save(win, fail):
    _seed_record()
    real = library_controller.SessionRecordDialog
    library_controller.SessionRecordDialog = _RecordDialog
    try:
        with fail:
            win.library_ctl._edit_session_record(dict(ENTRY))
    finally:
        library_controller.SessionRecordDialog = real
    return win.statusBar().currentMessage()


def _site_records_dry(win, fail):
    _seed_record()
    with fail:
        win.library_ctl.mark_sessions_dry([FP])
    return win.statusBar().currentMessage()


def _site_track_save(win, fail):
    track_db.save_track(track_db.make_entry("Another Circuit", (40.0, 10.0),
                                            [[40.0, 10.0], [40.0001, 10.0001]], []))
    real_ask, real_can = studio_app.QInputDialog.getText, win._can_save_track
    studio_app.QInputDialog.getText = staticmethod(lambda *a, **k: ("Fresh Circuit", True))
    win._can_save_track = lambda: True
    try:
        with _known(win), fail:
            win._save_as_track()
    finally:
        studio_app.QInputDialog.getText, win._can_save_track = real_ask, real_can
    return win.statusBar().currentMessage()


_FULL, _RO = "no space left on the disk", "the disk is read-only"
_NO = f"permission denied on {WHERE}"
_LIB_NEW = "; the Library and PB history won't include it"
_LIB_KEPT = "; the Library keeps it as last saved"
_LINES = "your timing lines couldn't be saved next to the recording"
_HOLDS = "; the placement holds for now but won't be there next time"


def _plain(head: str) -> dict:
    return {"ENOSPC": f"{head} — {_FULL}", "EROFS": f"{head} — {_RO}",
            "EACCES": f"{head} — {_NO}", "EIO": head}


def _with_tail(head: str, tail: str, where: str = WHERE) -> dict:
    return {"ENOSPC": f"{head} — {_FULL}{tail}", "EROFS": f"{head} — {_RO}{tail}",
            "EACCES": f"{head} — permission denied on {where}{tail}",
            "EIO": f"{head}{tail}"}


SITES = {
    "library, first open": (_site_library_first, _with_tail(
        "this session couldn't be added to your library", _LIB_NEW)),
    "library, re-open": (_site_library_reopen, _with_tail(
        "this session's Library row couldn't be updated", _LIB_KEPT)),
    "library, line drag": (_site_library_drag, _with_tail(
        "this session's Library row couldn't be updated", _LIB_KEPT)),
    "timing lines": (_site_sidecar, _with_tail(_LINES, _HOLDS, "that folder")),
    "mark saved": (_site_mark_save, _plain("could not save the mark")),
    "mark deleted": (_site_mark_delete, _plain("could not delete the mark")),
    "session record": (_site_record_save, _plain("could not save the session record")),
    "session records (Dry)": (_site_records_dry, _plain("could not save the session records")),
    "Save as track": (_site_track_save, {
        "ENOSPC": f"could not save track — {_FULL}", "EROFS": f"could not save track — {_RO}",
        "EACCES": f"could not save track — {_NO}",
        # An errno that names no cause keeps the system's reason, without "[Errno 5]" or a path.
        "EIO": "could not save track (Input/output error)"}),
}


# What each site said on main, whatever the errno (Save as track: the raw exception).
_MAIN_LIBRARY = ("this session couldn't be added to your library — check permissions on "
                 f"{WHERE}; the Library and PB history won't include it")
_MAIN = {"library, first open": _MAIN_LIBRARY, "library, re-open": _MAIN_LIBRARY,
         "library, line drag": _MAIN_LIBRARY,
         "timing lines": f"{_LINES} — check permissions on that folder{_HOLDS}",
         **{site: f"{head} — check permissions on {WHERE}" for site, head in (
             ("mark saved", "could not save the mark"),
             ("mark deleted", "could not delete the mark"),
             ("session record", "could not save the session record"),
             ("session records (Dry)", "could not save the session records"))}}


@contextlib.contextmanager
def _no_boxes():
    real = QMessageBox.exec
    QMessageBox.exec = lambda box, *a, **k: (_ for _ in ()).throw(
        AssertionError(f"a box opened: {box.text()}"))
    try:
        yield
    finally:
        QMessageBox.exec = real


def _run(site: str, name: str, stage: str = "fsync") -> str:
    """Run `site` with every store write raising errno `name` at `stage`; the words it showed,
    after checking that every store and the sidecar are byte-identical and no temp is left."""
    win = _window()
    act, _expected = SITES[site]
    folders = (_STATE.stores, _STATE.rec)
    snapped = {}
    real_fails = _fails(ERRNOS[name], stage)

    @contextlib.contextmanager
    def fail():
        snapped.update(_snap(*folders))
        with real_fails:
            yield
    words = act(win, fail())
    assert _snap(*folders) == snapped or site == "mark deleted", (
        site, name, sorted(set(_snap(*folders).items()) ^ set(snapped.items())))
    if site == "mark deleted":
        # Its copy-first step (`marks.remove_and_save`) wrote the single-delete slot before the
        # store's own write failed: that slot now holds the store as it still is. The store itself
        # is unchanged.
        now = _snap(*folders)
        assert {p: b for p, b in now.items() if not p.endswith(".delete.bak")} == \
            {p: b for p, b in snapped.items() if not p.endswith(".delete.bak")}, (site, name)
    assert _temps(*folders) == [], (site, name, _temps(*folders))
    assert _no_path(words), (site, name, words)
    return words


def test_every_save_failure_says_the_cause_the_disk_gave():
    """Each site × {ENOSPC, EROFS, EACCES, EIO}: the exact words, the stores and the sidecar as
    they were, no temp — and no message wider on the status bar than the one it replaces. ON MAIN
    32 of the 36 said "check permissions" (Save as track's four: the raw exception), and the
    re-open and the drag said the Library "won't include it" beside a row it still holds."""
    bar = _window().statusBar()
    metrics = bar.fontMetrics()
    room = bar.width() - 12 - sum(c.width() for c in bar.findChildren(QWidget)
                                  if c.parent() is bar and c.isVisible())
    with _no_boxes():
        for site, (_act, expected) in SITES.items():
            for name in ERRNOS:
                words = _run(site, name)
                assert words == expected[name], (site, name, words, expected[name])
                was = _MAIN.get(site) or (f"could not save track: [Errno {ERRNOS[name]}] "
                                          f"{os.strerror(ERRNOS[name])}")
                # No wider than main's words, or — Save as track, which names its folder where
                # main's raw exception did not — still whole in the bar's room at 1280.
                assert metrics.horizontalAdvance(words) <= max(metrics.horizontalAdvance(was),
                                                               room), (site, name, words, was)
    print("ok every site × every errno says what is true")


def test_no_site_calls_a_full_disk_a_permission_problem():
    """By behaviour, not by reading the source: every site run with the disk full — at the fsync
    and at the rename, where the copy-first steps fail first and answer with their own sentence
    (`_jsonstore.BackupFailed`, DECISIONS §51 (b), left as it was) — names a full disk or the
    system's own "No space left on device", and never says "permission"."""
    with _no_boxes():
        for stage in ("fsync", "rename"):
            for site in SITES:
                words = _run(site, "ENOSPC", stage)
                assert "permission" not in words.lower(), (site, stage, words)
                assert _FULL in words or "No space left on device" in words, (site, stage, words)
    print("ok no site says 'permission' for a full disk")


def test_the_track_box_and_back_up_say_no_path():
    """The two writes outside the nine sites that showed `str(exc)` — ON MAIN, for a real failure,
    "[Errno 5] Input/output error: '<home>/Library/Application Support/pacer/.tracks.json.….tmp'":
    the saved-tracks Rename/Delete/Restore box (`TrackManagerDialog._failed`) and Library ▸ Back
    up…. Each now names the cause its errno gives, else the system's reason alone."""
    from studio import track_dialog
    seen = []
    real_warning = QMessageBox.warning
    QMessageBox.warning = staticmethod(lambda _p, title, text, *a, **k: seen.append((title, text)))
    try:
        for code in ERRNOS.values():
            exc = (PermissionError if code == errno.EACCES else OSError)(
                code, os.strerror(code), _PRIVATE)
            track_dialog.TrackManagerDialog._failed(None, "Rename track", exc)
        # A store's own refusal keeps its words.
        track_dialog.TrackManagerDialog._failed(None, "Rename track", ValueError("taken"))
    finally:
        QMessageBox.warning = real_warning
    head = "your saved tracks could not be written"
    assert [t for _title, t in seen] == [
        f"{head} — {_FULL}", f"{head} — {_RO}", f"{head} — {_NO}",
        f"{head} (Input/output error)", "taken"], seen

    win = _window()
    dest = os.path.join(_STATE.rec, "backup.json")
    if not os.path.exists(library.library_path()):
        library.save(library.empty_index())
    real_ask = library_controller.QFileDialog.getSaveFileName
    library_controller.QFileDialog.getSaveFileName = staticmethod(lambda *a, **k: (dest, ""))
    said = {}
    try:
        for name, code in ERRNOS.items():
            with _fails(code, "rename"):
                win.library_ctl.backup_library()
            said[name] = win.statusBar().currentMessage()
            assert not os.path.exists(dest) and _temps(_STATE.rec) == [], (
                name, os.listdir(_STATE.rec))
    finally:
        library_controller.QFileDialog.getSaveFileName = real_ask
    head = "could not back up the library"
    assert said == {"ENOSPC": f"{head} — {_FULL}", "EROFS": f"{head} — {_RO}",
                    "EACCES": f"{head} — permission denied on {os.path.abspath(_STATE.rec)}",
                    "EIO": f"{head} (Input/output error)"}, said
    print("ok the track box and Back up… say the cause or the reason, never a path")


# Every string literal under studio/ (docstrings aside) that says "permission", and why it may.
# A new save-failure site that hard-codes "check permissions" is not here, and fails by name.
_PERMISSION_WORDS = {
    ("studio/_jsonstore.py", "permission denied"):
        "the helper itself: said only for EACCES/EPERM (`why_not_written`)",
    ("studio/chapters.py", "no_permission"): "a skip reason's key, never shown",
    ("studio/chapters.py", "no permission to read"):
        "a recording that cannot be READ, decided by its PermissionError (`chapters`)",
    ("studio/app.py", "you have permission to open it"):
        "a recording that cannot be OPENED (reading, not saving), copying named first",
    ("studio/export_controller.py", "permission denied"):
        "matched against ffmpeg's own text, not shown",
    ("studio/dev/golden_session_dump.py", "permissions, a directory"):
        "a dev tool's console line about an unreadable file, not the app",
}


def _literals_saying_permission() -> list[tuple[str, int, str]]:
    import ast
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    found = []
    for dirpath, _dirs, files in os.walk(os.path.join(root, "studio")):
        for name in sorted(files):
            if not name.endswith(".py"):
                continue
            path = os.path.join(dirpath, name)
            with open(path, encoding="utf-8") as f:
                tree = ast.parse(f.read())
            docs = {id(n.body[0].value) for n in ast.walk(tree)
                    if isinstance(n, (ast.Module, ast.FunctionDef, ast.AsyncFunctionDef,
                                      ast.ClassDef))
                    and n.body and isinstance(n.body[0], ast.Expr)
                    and isinstance(n.body[0].value, ast.Constant)}
            rel = os.path.relpath(path, root).replace(os.sep, "/")
            found += [(rel, n.lineno, n.value) for n in ast.walk(tree)
                      if isinstance(n, ast.Constant) and isinstance(n.value, str)
                      and id(n) not in docs and "permission" in n.value.lower()]
    return found


def test_no_new_site_hard_codes_a_permissions_cause():
    """Structural, not the nine-site list: every string literal in studio/ that says "permission"
    (the AST's constants — f-string parts and implicit concatenations included, comments and
    docstrings not) is the helper's or has its reason above. ON MAIN the "check permissions on …"
    literals of the six sites fail here by file and line."""
    found = _literals_saying_permission()
    stray = [(rel, line, text) for rel, line, text in found
             if not any(rel == f and frag in text for f, frag in _PERMISSION_WORDS)]
    assert not stray, "a string says 'permission' with no reason here: " + "; ".join(
        f"{rel}:{line} {text!r}" for rel, line, text in stray)
    unused = [k for k in _PERMISSION_WORDS
              if not any(rel == k[0] and k[1] in text for rel, _l, text in found)]
    assert not unused, f"stale allow-list entries: {unused}"
    print(f"ok {len(found)} 'permission' literals, each with its reason")


if __name__ == "__main__":
    setup_module()
    try:
        test_the_helper_names_only_the_cause_the_errno_gives()
        test_a_failed_write_leaves_the_store_as_it_was_and_no_temp()
        test_every_save_failure_says_the_cause_the_disk_gave()
        test_no_site_calls_a_full_disk_a_permission_problem()
        test_the_track_box_and_back_up_say_no_path()
        test_no_new_site_hard_codes_a_permissions_cause()
    finally:
        teardown_module()
    print("ALL OK")
