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
import json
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

from studio import (  # noqa: E402
    _jsonstore,
    focus,
    library,
    marks,
    session_record,
    track_db,
    track_dialog,
)
from studio import app as studio_app  # noqa: E402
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


def test_a_save_whose_copy_fails_is_refused_and_says_which_file_until_dismissed():
    """Two refusals of Save as track, each with no rescue warning and the file not saved over:
    the damaged file's copy fails part-way (disk full), and a partly readable store's copy meets a
    `tracks.json.bak` the user locked (0444) — which refuses EVERY save until it is freed. Both
    say it on the status line AND in a box that stays until dismissed (the rescue warning's own
    surface), naming the file that could not be written, its folder, the reason and the way out.
    ON a41c083d the first showed the "Nothing was thrown away" warning over 16-byte stumps and
    saved over the damaged bytes; ON THE FIRST HEAD OF #839 both said only, on a status line that
    fades, "tracks.json there could not be read …, and a copy of it could not be made first"."""
    with _own_stores() as d, _captured() as seen:
        p = track_db.db_path()
        _write(p, b"{ damaged and precious")
        with _disk_fills_after(16):
            _save_as_track()
        assert _read(p) == b"{ damaged and precious", "saved over bytes kept in no file"
        disk = (f"tracks.json.bak in {d} could not be written (No space left on device), so the "
                "track was not saved: tracks.json could not be read, and Pacer copies it there "
                "before saving over it. Free some disk space and try again.")
        assert _window().statusBar().currentMessage() == "could not save track: " + disk
        assert seen.boxes == [(disk, "")], seen.boxes

        raw = json.loads(_jsonstore.json_bytes({"version": 1,
                                                "tracks": [_entry("Croft", 54.4)]}))
        raw["tracks"].append({"name": 5})
        _write(p, json.dumps(raw).encode())
        _write(p + ".bak", b"{}")
        os.chmod(p + ".bak", 0o444)
        partly = _read(p)
        _save_as_track()
        assert _read(p) == partly
        locked = (f"tracks.json.bak in {d} could not be written (Permission denied), so the track "
                  "was not saved: tracks.json could not be read in full, and Pacer copies it there "
                  "before saving over it. Make that file writable, or move it out of that folder, "
                  "and try again.")
        assert _window().statusBar().currentMessage() == "could not save track: " + locked
        assert seen.boxes[1:] == [(locked, "")], seen.boxes
    print("test_a_save_whose_copy_fails_is_refused_and_says_which_file_until_dismissed OK")


def test_the_track_manager_says_a_refused_delete_rename_and_restore():
    """The real manager over the real controller: each act whose copy fails part-way stops, the
    list keeps its circuit, and the manager's failure box shows the store's sentence. ON a41c083d
    Delete…, Rename… and Restore… all went ahead with no copy and no word (and a restore's own
    error, when one came, was only logged)."""
    with _own_stores() as d, _captured() as seen:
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
            undo = "Pacer copies your saved tracks there first, so Restore… can undo it"
            assert [w[1] for w in seen.warnings] == [
                f"tracks.json.bak in {d} could not be written (No space left on device), so "
                f"nothing was deleted: {undo}. Free some disk space and try again.",
                f"tracks.json.bak in {d} could not be written (No space left on device), so "
                f"nothing was renamed: {undo}. Free some disk space and try again.",
                f"tracks.json.swap in {d} could not be written (No space left on device), so "
                "nothing was restored: Pacer keeps the list it replaces there first, so Restore… "
                "can swap back. Free some disk space and try again.",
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
    test_a_save_whose_copy_fails_is_refused_and_says_which_file_until_dismissed()
    test_the_track_manager_says_a_refused_delete_rename_and_restore()
    print("ALL OK")
