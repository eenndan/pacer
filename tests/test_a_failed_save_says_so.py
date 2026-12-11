"""The Qt half of "a failed write loses nothing": the PNG card savers and the Library's Clear,
Restore, Forget and Back up… — what the DISK holds after a failure, and what the window SAYS.

WHY THESE TESTS. Measured on 0.47.0 (the Qt-free half, with the why, is
test_a_failed_write_loses_nothing):

  * A card saved over an older one with the disk filling part-way (a real kernel failure here:
    RLIMIT_FSIZE, the file-size limit, with SIGXFSZ ignored — no disk is filled) left a 4,096-byte
    stump where the older card was: `QImage.save(path)` opens the file truncated before it encodes.
  * Clear library whose first copy (`library.json.bak`) could not be written still wiped the index,
    the session records and the marks, and the window said nothing — the dialog just showed an
    empty library, and the Restore… that could have undone it was gone with the old copy.

What is pinned: the older card is byte-identical after a failed save; a failed encode
(`QImage.save` returning False) reaches the export's own warning box with the older file intact
(it already did on main: the premise that it "reports nothing" was measured wrong); W41's cases for
the cards — a read-only folder holding a writable card still saves, a successful save is
byte-identical to `QImage.save(path)`; a Clear, Restore or Forget whose copy fails changes nothing
past the store that refused and says so on the status bar in plain words; Back up… keeps a backup
already at the chosen path whole when the copy fails, writes through a symlink and into a read-only
folder holding a writable file, and refuses `library.json` itself.

One bare window (the stand-in idiom of test_export_permissions: no player, no media), offscreen.
Run: QT_QPA_PLATFORM=offscreen python tests/test_a_failed_save_says_so.py
"""
import contextlib
import os
import resource
import signal
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ["PACER_NO_MEDIA"] = "1"

from PySide6.QtGui import QColor, QImage  # noqa: E402
from PySide6.QtWidgets import QApplication, QFileDialog, QMainWindow, QMessageBox  # noqa: E402
from test_a_failed_write_loses_nothing import _disk_fills_after, _seed  # noqa: E402
from test_export_data import make_session  # noqa: E402

from studio import library, marks, session_record, share_lapstrip  # noqa: E402
from studio.app import STATUS_MS, StudioWindow  # noqa: E402
from studio.export_controller import ExportController  # noqa: E402
from studio.library_controller import LibraryController  # noqa: E402

APP = QApplication.instance() or QApplication([])
OLD = b"an older card, kept\n"
_MODS = (library, session_record, marks)


def _card() -> QImage:
    """A card-sized image whose PNG is well over 4 KiB (so a 4,096-byte limit cuts it part-way)."""
    img = QImage(300, 200, QImage.Format_ARGB32)
    for y in range(200):
        for x in range(300):
            img.setPixelColor(x, y, QColor((x * 7 + y * 13) % 256, (x * y) % 256, (x ^ y) % 256))
    return img


IMG = _card()
SAVERS = (("lap card", StudioWindow._save_card_png),
          ("lap-strip card", share_lapstrip.save_lapstrip_png))


def _read(path: str) -> bytes:
    with open(path, "rb") as f:
        return f.read()


def _write(path: str, data: bytes) -> None:
    with open(path, "wb") as f:
        f.write(data)


@contextlib.contextmanager
def _file_size_limit(limit: int):
    """Every write past `limit` bytes of one file fails (EFBIG), as a disk that fills does."""
    soft, hard = resource.getrlimit(resource.RLIMIT_FSIZE)
    handler = signal.signal(signal.SIGXFSZ, signal.SIG_IGN)
    resource.setrlimit(resource.RLIMIT_FSIZE, (limit, hard))
    try:
        yield
    finally:
        resource.setrlimit(resource.RLIMIT_FSIZE, (soft, hard))
        signal.signal(signal.SIGXFSZ, handler)


@contextlib.contextmanager
def _stores_in(folder: str):
    saved = [m._app_support_dir for m in _MODS]
    for m in _MODS:
        m._app_support_dir = lambda d=folder: d
    try:
        yield
    finally:
        for m, fn in zip(_MODS, saved, strict=True):
            m._app_support_dir = fn


_WIN = None


def _window():
    """The file's one window: a bare StudioWindow with its export and library controllers."""
    global _WIN
    if _WIN is None:
        w = StudioWindow.__new__(StudioWindow)
        QMainWindow.__init__(w)
        w.session = make_session()
        w._paths = ["/nonexistent/rec/GX010067.MP4"]
        w._speed_unit = "kmh"
        w.view = None
        w.exports = ExportController(w, STATUS_MS)
        w.library_ctl = LibraryController(w, STATUS_MS)
        w._records_changed = lambda *_a: None
        _WIN = w
    return _WIN


# ================================================================ the PNG cards
def test_a_card_save_that_fails_part_way_leaves_the_older_card_whole():
    """Both savers, the disk "full" after 4,096 bytes: an OSError, the older file byte-identical
    and nothing beside it. ON MAIN the older card is a 4,096-byte stump."""
    with tempfile.TemporaryDirectory() as tmp:
        for name, save in SAVERS:
            path = os.path.join(tmp, name.replace(" ", "_") + ".png")
            _write(path, OLD)
            failed = None
            with _file_size_limit(4096):
                try:
                    save(IMG, path)
                except OSError as exc:
                    failed = exc
            assert failed is not None, f"{name}: the save over a full disk did not fail"
            assert _read(path) == OLD, f"{name}: the older card is now {len(_read(path))} B"
        assert sorted(os.listdir(tmp)) == ["lap-strip_card.png", "lap_card.png"], os.listdir(tmp)
    print("test_a_card_save_that_fails_part_way_leaves_the_older_card_whole OK")


def test_a_card_that_cannot_be_encoded_says_so_and_keeps_the_older_file():
    """`QImage.save` returns False (it never raises): File ▸ Export ▸ Lap card shows the export's
    own warning box and status line, and the older file is intact. (Passes on main too: both
    savers already raised, and an encode that never opened the file left it alone.)"""
    w = _window()
    warnings = []
    orig = (QFileDialog.getSaveFileName, QMessageBox.warning, QImage.save, w._build_share_card)
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "GX010067_lap3_card.png")
        _write(path, OLD)
        QFileDialog.getSaveFileName = staticmethod(lambda *a, **k: (path, ""))
        QMessageBox.warning = staticmethod(
            lambda _p, title, text, *_a, **_k: warnings.append((title, text)) or QMessageBox.Ok)
        QImage.save = lambda *_a, **_k: False
        w._build_share_card = lambda: IMG
        try:
            w.exports.export_share_card()
        finally:
            (QFileDialog.getSaveFileName, QMessageBox.warning, QImage.save,
             w._build_share_card) = orig
        assert _read(path) == OLD, "the older card was touched by a save that never encoded"
        assert os.listdir(tmp) == [os.path.basename(path)], os.listdir(tmp)
    assert [t for t, _ in warnings] == ["Export failed"], warnings
    assert os.path.basename(path) in warnings[0][1], warnings
    assert w.statusBar().currentMessage().startswith("export failed:"), \
        w.statusBar().currentMessage()
    print("test_a_card_that_cannot_be_encoded_says_so_and_keeps_the_older_file OK")


def test_a_card_saves_into_a_read_only_folder_and_is_byte_identical():
    """W41 case 2 for the cards: a read-only folder holding a writable card still saves (in place,
    its mode kept). And a successful save is byte for byte what `QImage.save(path, "PNG")` writes.
    (Passes on main: the guard that the new writer keeps both.)"""
    with tempfile.TemporaryDirectory() as tmp:
        ref = os.path.join(tmp, "ref.png")
        assert IMG.save(ref, "PNG")
        ro = os.path.join(tmp, "ro")
        os.mkdir(ro)
        for name, save in SAVERS:
            path = os.path.join(tmp, name.replace(" ", "_") + ".png")
            save(IMG, path)
            assert _read(path) == _read(ref), f"{name}: not the bytes QImage.save writes"
            _write(os.path.join(ro, name + ".png"), OLD)
            os.chmod(os.path.join(ro, name + ".png"), 0o640)
        os.chmod(ro, 0o555)
        try:
            for name, save in SAVERS:
                path = os.path.join(ro, name + ".png")
                save(IMG, path)
                assert _read(path) == _read(ref), f"{name}: the read-only folder's card not saved"
                assert os.stat(path).st_mode & 0o777 == 0o640, name
            assert len(os.listdir(ro)) == 2, os.listdir(ro)
        finally:
            os.chmod(ro, 0o755)
    print("test_a_card_saves_into_a_read_only_folder_and_is_byte_identical OK")


# ================================================================ the Library's gestures
def test_a_clear_whose_backup_fails_wipes_nothing_and_says_so():
    """Library ▸ Clear library with the disk filling during the index's copy: the index, the
    session records and the marks are untouched, the older `library.json.bak` is whole (Restore…
    is still offered), and the status bar says what happened. ON MAIN all three stores are wiped,
    the `.bak` is a stump, Restore… is gone, and nothing is said."""
    w = _window()
    with tempfile.TemporaryDirectory() as tmp, _stores_in(tmp):
        paths = _seed(tmp)
        library.clear(paths["library"])                       # an older Clear's copy …
        _seed(tmp, tag="9")                                   # … and a library built since
        before = {k: _read(p) for k, p in paths.items()}
        old_bak = _read(paths["library"] + ".bak")
        w.statusBar().clearMessage()
        with _disk_fills_after(16):
            index = w.library_ctl._clear_library()
        assert {k: _read(p) for k, p in paths.items()} == before, "a store was wiped"
        assert _read(paths["library"] + ".bak") == old_bak, "the older copy was damaged"
        assert library.backup_summary(paths["library"]) is not None, "Restore… is gone"
        assert len(index["entries"]) == 6, index
        said = w.statusBar().currentMessage()
        assert said == ("Clear library stopped: a copy of the library index could not be written "
                        "first (No space left on device), so nothing was cleared."), said
    print("test_a_clear_whose_backup_fails_wipes_nothing_and_says_so OK")


def test_a_clear_that_stops_part_way_says_what_was_and_was_not_cleared():
    """The index's copy is written and the index cleared; the session records' copy cannot be (a
    folder sits where it goes): the records AND the marks are left as they were — never a marks
    store wiped behind a records store that refused — and the status bar names both halves."""
    w = _window()
    with tempfile.TemporaryDirectory() as tmp, _stores_in(tmp):
        paths = _seed(tmp)
        rec, mk = _read(paths["session records"]), _read(paths["marks"])
        os.mkdir(paths["session records"] + ".bak")
        w.statusBar().clearMessage()
        w.library_ctl._clear_library()
        assert library.load(paths["library"])["entries"] == [], "the index was not cleared"
        assert _read(paths["session records"]) == rec and _read(paths["marks"]) == mk
        said = w.statusBar().currentMessage()
        assert said == ("Clear library stopped: a copy of your session records could not be "
                        "written first (Is a directory). The library index was cleared, with a "
                        "copy kept first; your session records and your marks were not."), said
    print("test_a_clear_that_stops_part_way_says_what_was_and_was_not_cleared OK")


def test_a_restore_and_a_forget_whose_copy_fails_change_nothing_and_say_so():
    """Restore… keeps a copy of the library it replaces first; Forget keeps a copy of the record
    and the marks it drops. Each copy failing: that store unchanged, the status bar says so. ON
    MAIN the restore replaced the index with no copy of it, the forget dropped both, silently."""
    w = _window()
    with tempfile.TemporaryDirectory() as tmp, _stores_in(tmp):
        paths = _seed(tmp)
        for store, path in paths.items():
            {"library": library.clear, "session records": session_record.clear,
             "marks": marks.clear}[store](path)
        _seed(tmp, tag="9")
        live = {k: _read(p) for k, p in paths.items()}
        with _disk_fills_after(16):
            w.library_ctl._restore_library()
        assert {k: _read(p) for k, p in paths.items()} == live, "restored with no copy kept"
        said = w.statusBar().currentMessage()
        assert said == ("Restore library stopped: a copy of the library index could not be "
                        "written first (No space left on device), so nothing was restored."), said
        entry = library.load(paths["library"])["entries"][0]
        fp = "GX90000"
        assert session_record.load(paths["session records"])["records"].get(fp)
        with _disk_fills_after(16):
            w.library_ctl._forget_recording({**entry, "fingerprint": fp, "paths": []})
        assert session_record.load(paths["session records"])["records"].get(fp), "record dropped"
        assert marks.get(marks.load(paths["marks"]), fp), "marks dropped"
        said = w.statusBar().currentMessage()
        assert said.startswith("Recording forgotten, but the session record was kept: a copy of "
                               "your session records could not be written first"), said
        assert "its marks were kept" in said, said
    print("test_a_restore_and_a_forget_whose_copy_fails_change_nothing_and_say_so OK")


def test_back_up_keeps_an_older_backup_whole_and_writes_where_it_always_did():
    """Library ▸ Back up… to a chosen path. The disk filling part-way: the backup already there is
    whole and the status bar says it could not back up (ON MAIN: a 16-byte stump). A symlink is
    written through, a read-only folder holding a writable backup still takes it, and the index
    itself is refused (W41 cases 1, 2 and 4)."""
    w = _window()
    orig = QFileDialog.getSaveFileName
    with tempfile.TemporaryDirectory() as tmp:
        store = os.path.join(tmp, "support")
        os.mkdir(store)
        with _stores_in(store):
            index = _seed(store)["library"]
            live = _read(index)

            def back_up_to(dest):
                QFileDialog.getSaveFileName = staticmethod(lambda *a, **k: (dest, ""))
                w.library_ctl.backup_library()
                return w.statusBar().currentMessage()
            try:
                older = os.path.join(tmp, "library.json")
                _write(older, OLD)
                with _disk_fills_after(16):
                    said = back_up_to(older)
                assert _read(older) == OLD, f"the older backup is now {len(_read(older))} B"
                assert said.startswith("could not back up the library"), said
                real, link = os.path.join(tmp, "real.json"), os.path.join(tmp, "link.json")
                _write(real, OLD)
                os.symlink(real, link)
                assert back_up_to(link).startswith("library backed up"), "symlink"
                assert os.path.islink(link) and _read(real) == live
                ro = os.path.join(tmp, "ro")
                os.mkdir(ro)
                kept = os.path.join(ro, "library.json")
                _write(kept, OLD)
                os.chmod(ro, 0o555)
                try:
                    said = back_up_to(kept)
                finally:
                    os.chmod(ro, 0o755)
                assert said.startswith("library backed up") and _read(kept) == live, said
                assert back_up_to(index).startswith("could not back up the library")
                assert _read(index) == live
                assert not [f for f in os.listdir(tmp) if f.endswith(".tmp")], os.listdir(tmp)
            finally:
                QFileDialog.getSaveFileName = orig
    print("test_back_up_keeps_an_older_backup_whole_and_writes_where_it_always_did OK")


def _close():
    global _WIN
    if _WIN is not None:
        _WIN.hide()          # a bare window: its closeEvent expects the full __init__
        _WIN.deleteLater()
        _WIN = None


def teardown_module(_module=None):
    _close()


if __name__ == "__main__":
    test_a_card_save_that_fails_part_way_leaves_the_older_card_whole()
    test_a_card_that_cannot_be_encoded_says_so_and_keeps_the_older_file()
    test_a_card_saves_into_a_read_only_folder_and_is_byte_identical()
    test_a_clear_whose_backup_fails_wipes_nothing_and_says_so()
    test_a_clear_that_stops_part_way_says_what_was_and_was_not_cleared()
    test_a_restore_and_a_forget_whose_copy_fails_change_nothing_and_say_so()
    test_back_up_keeps_an_older_backup_whole_and_writes_where_it_always_did()
    teardown_module()
    print("ALL OK")
