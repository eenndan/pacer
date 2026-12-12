"""The saved tracks' real surfaces say what happened: the rescue warning stops claiming "Nothing
was thrown away" when an earlier copy was replaced, and a refused act says why in the box or the
status line the act already used.

WHY THESE TESTS. Measured on #837's merge (a41c083d), driving the real `StudioWindow._save_as_track`
and the real `TrackManagerDialog` over the real `LibraryController` callbacks:

  * From the FOURTH damaged `tracks.json` on, the save's copy replaces the third damaged slot's
    copy (the slot policy: the two oldest are kept), and the warning still said "Nothing was thrown
    away: the file as it was before this save is kept beside it." It now says the earlier copy in
    that file was replaced by this one, from what the save really did (`save_track`'s `rescued`).
  * A save whose copy fails part-way showed that same warning and saved over the damaged file; it
    is now refused, and the status line it already used for a failed save says why.
  * Delete…, Rename… and Restore… in the saved-tracks manager went ahead without their copy, with
    no word (a failed restore's error was swallowed and logged). Each now stops, and the manager's
    own failure box shows the store's sentence.

ONE window for the file: a bare StudioWindow (never shown) that every dialog is parented to.
Failures are injected as in test_a_failed_write_loses_nothing; no disk is filled. Every store
points at the test's own temp folder.
Run: QT_QPA_PLATFORM=offscreen python tests/test_saved_tracks_say_so.py
"""
import contextlib
import os
import sys
import tempfile
from types import SimpleNamespace

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ["PACER_NO_MEDIA"] = "1"

from PySide6.QtWidgets import QApplication, QMainWindow, QMessageBox  # noqa: E402

_APP = QApplication.instance() or QApplication([])

from test_a_failed_write_loses_nothing import _disk_fills_after  # noqa: E402

from studio import app as studio_app  # noqa: E402
from studio import focus, library, marks, session_record, track_db, track_dialog  # noqa: E402
from studio.library_controller import LibraryController  # noqa: E402

_MODS = (track_db, library, focus, session_record, marks)
_WIN = []


def _entry(name: str, lat: float) -> dict:
    return track_db.make_entry(name, (lat, -0.78), [[lat, -0.781], [lat + 0.0001, -0.78]], [])


def _write(path: str, data: bytes) -> None:
    with open(path, "wb") as f:
        f.write(data)


def _read(path: str) -> bytes:
    with open(path, "rb") as f:
        return f.read()


@contextlib.contextmanager
def _own_stores():
    saved = [m._app_support_dir for m in _MODS]
    with tempfile.TemporaryDirectory() as d:
        for m in _MODS:
            m._app_support_dir = lambda d=d: d
        try:
            yield d
        finally:
            for m, fn in zip(_MODS, saved, strict=True):
                m._app_support_dir = fn


@contextlib.contextmanager
def _captured():
    """Every box the code under test raises, by kind: `exec`-ed boxes (text, detailed text),
    `warning`s (title, text); every `question` answered Yes."""
    seen = SimpleNamespace(boxes=[], warnings=[])
    real = QMessageBox.exec, QMessageBox.warning, QMessageBox.question
    QMessageBox.exec = lambda box, *a, **k: seen.boxes.append((box.text(), box.detailedText())) or 0
    QMessageBox.warning = staticmethod(lambda parent, title, text, *a, **k:
                                       seen.warnings.append((title, text)))
    QMessageBox.question = staticmethod(lambda *a, **k: QMessageBox.Yes)
    try:
        yield seen
    finally:
        QMessageBox.exec, QMessageBox.warning, QMessageBox.question = real


def _window():
    """The file's one window: a bare StudioWindow wired for `_save_as_track` (the __new__ idiom
    test_library's `_save_track_window` uses), never shown."""
    if not _WIN:
        win = studio_app.StudioWindow.__new__(studio_app.StudioWindow)
        QMainWindow.__init__(win)
        win._can_save_track = lambda: True
        win.session = SimpleNamespace(
            track_name="Whilton Mill", timing_verified=True,
            track_location=lambda: ((52.0, -0.78), None),
            timing_lines_latlon=lambda: ([[52.0, -0.781], [52.0001, -0.78]], []),
            adopt_track=lambda name: None)
        win.view = None
        win.library_ctl = SimpleNamespace(refresh_library_entry=lambda: None)
        win._apply_session_notice = lambda: None
        _WIN.append(win)
    return _WIN[0]


def _save_as_track(name: str = "Whilton Mill"):
    real = studio_app.QInputDialog.getText
    studio_app.QInputDialog.getText = staticmethod(lambda *a, **k: (name, True))
    try:
        _window()._save_as_track()
    finally:
        studio_app.QInputDialog.getText = real


def test_the_rescue_warning_says_when_a_copy_was_replaced():
    """The first damaged file's rescue says "Nothing was thrown away" (true: nothing was); the
    fourth's says the earlier copy in that file was replaced by this one and the two oldest are
    kept, and names the slot. ON a41c083d the fourth said "Nothing was thrown away" while the
    third damaged file's copy was replaced."""
    with _own_stores(), _captured() as seen:
        p = track_db.db_path()
        for tag in "ABCD":
            _write(p, b"{ damaged " + tag.encode())
            _save_as_track(f"Track {tag}")
        assert len(seen.boxes) == 4, seen.boxes
        first, fourth = seen.boxes[0], seen.boxes[3]
        assert first[0].endswith("Nothing was thrown away: the file as it was before this save "
                                 "is kept beside it."), first[0]
        assert "Nothing was thrown away" not in fourth[0], fourth[0]
        assert fourth[0].endswith("The file as it was before this save is kept beside it, and "
                                  "the earlier copy in that file was replaced by this one; the "
                                  "two oldest copies are kept."), fourth[0]
        assert fourth[1] == p + ".damaged.3.bak", fourth[1]
        assert _read(p + ".damaged.3.bak") == b"{ damaged D"
    print("test_the_rescue_warning_says_when_a_copy_was_replaced OK")


def test_a_save_whose_copy_fails_is_refused_and_the_status_line_says_why():
    """The damaged file's copy fails part-way: no rescue warning, the damaged file is not saved
    over, and the status line names the refusal. ON a41c083d the warning said "Nothing was thrown
    away" over 16-byte stumps and the damaged bytes were saved over."""
    with _own_stores(), _captured() as seen:
        p = track_db.db_path()
        _write(p, b"{ damaged and precious")
        with _disk_fills_after(16):
            _save_as_track()
        assert seen.boxes == [], seen.boxes
        assert _read(p) == b"{ damaged and precious", "saved over bytes kept in no file"
        said = _window().statusBar().currentMessage()
        assert said == ("could not save track: tracks.json there could not be read, and a copy of "
                        "it could not be made first (No space left on device), so nothing was "
                        "saved over it"), said
    print("test_a_save_whose_copy_fails_is_refused_and_the_status_line_says_why OK")


def test_the_track_manager_says_a_refused_delete_rename_and_restore():
    """The real manager over the real controller: each act whose copy fails part-way stops, the
    list keeps its circuit, and the manager's failure box shows the store's sentence. ON a41c083d
    Delete…, Rename… and Restore… all went ahead with no copy and no word (and a restore's own
    error, when one came, was only logged)."""
    with _own_stores(), _captured() as seen:
        p = track_db.db_path()
        track_db.save({"version": 1, "tracks": [_entry("Whilton Mill", 52.3)]}, p)
        track_db.save({"version": 1, "tracks": [_entry("Whilton Mill", 52.3),
                                                _entry("Croft", 54.4)]}, p)
        _write(p + ".bak", _read(p))
        track_db.save({"version": 1, "tracks": [_entry("Whilton Mill", 52.3)]}, p)
        ctl = LibraryController(_window(), studio_app.STATUS_MS)
        dlg = track_dialog.TrackManagerDialog(
            ctl._track_rows(), parent=_window(), rename_track=ctl._rename_track,
            delete_track=ctl._delete_track, restore_tracks=ctl._restore_tracks,
            backup_info=track_db.backup_summary, reverts_to_builtin=track_db.reverts_to_builtin)
        try:
            live = _read(p)
            real = track_dialog.QInputDialog.getText
            track_dialog.QInputDialog.getText = staticmethod(lambda *a, **k: ("Whilton", True))
            try:
                for i, (name, act) in enumerate((("delete", dlg._delete_selected),
                                                 ("rename", dlg._rename_selected),
                                                 ("restore", dlg._restore))):
                    with _disk_fills_after(16):
                        act()
                    assert len(seen.warnings) == i + 1, f"the {name} went ahead with no word"
                    assert _read(p) == live, f"the {name} went ahead with no copy kept"
            finally:
                track_dialog.QInputDialog.getText = real
            assert [w[1] for w in seen.warnings] == [
                f"a copy of your saved tracks could not be written first (No space left on "
                f"device), so nothing was {done}" for done in ("deleted", "renamed", "restored")
            ], seen.warnings
            assert [w[0] for w in seen.warnings] == ["Delete track", "Rename track",
                                                    "Restore saved tracks"], seen.warnings
            assert _read(p) == live, "an act went ahead with no copy kept"
            assert [r["name"] for r in dlg._rows if r["editable"]] == ["Whilton Mill"]
        finally:
            dlg.close()
            dlg.deleteLater()
            _APP.processEvents()
    print("test_the_track_manager_says_a_refused_delete_rename_and_restore OK")


if __name__ == "__main__":
    test_the_rescue_warning_says_when_a_copy_was_replaced()
    test_a_save_whose_copy_fails_is_refused_and_the_status_line_says_why()
    test_the_track_manager_says_a_refused_delete_rename_and_restore()
    print("ALL OK")
