"""What a file the user exports looks like from OUTSIDE the app: its permissions, and what a failed
write says and leaves (studio/export_data.write_file).

WHY THESE TESTS. Measured through the real export actions: the CSVs and the HTML report came out
`-rw-------` while the PNG cards beside them were `-rw-r--r--`. The writer's temp was made by
`tempfile.mkstemp` (0o600 whatever the umask) and `os.replace` carried that mode onto the export,
so a report saved to a shared folder or a web root could be read by nobody else. And exporting
into a read-only folder said "Permission denied: '…/ro/.x.csv.m9ec4nlf.part'" in the warning box
and the status bar: a hidden temp the user never chose and cannot find.

The rule pinned here: a NEW export gets what a plain `open(path, "w")` would give it (0o666 less
the umask — checked under two umasks, 022 and 077); a file ALREADY at the target keeps its mode
(also how a user keeps an export private); a failed write leaves the old file byte-identical and
no `.part` beside it; and the failure names the path the user chose, with the system's reason.
The words must be TRUE for what happened: advice only where a look at the disk confirms the cause
(a read-only folder is not a locked file in a writable one), "Nothing was written." only where the
writer knows the old file is intact.

The app's own stores are not touched by any of this (test_jsonstore pins their mode). The PNG cards
and the library backup now share the exports' writer (wave 45, test_a_failed_write_loses_nothing);
the last tests still guard that they write THROUGH a symlink and that a backup onto the index
itself is refused.

Qt-free except the PNG/backup guard and the real-window check at the end, which run offscreen.
Run: QT_QPA_PLATFORM=offscreen python tests/test_export_permissions.py
"""
import contextlib
import errno
import os
import stat
import sys
import tempfile
from types import SimpleNamespace

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ["PACER_NO_MEDIA"] = "1"

from test_export_data import PNG_1PX, make_session  # noqa: E402

from studio import export_data  # noqa: E402


@contextlib.contextmanager
def _umask(mask: int):
    """Run the block under `mask`, and put the caller's umask back whatever happens."""
    old = os.umask(mask)
    try:
        yield
    finally:
        os.umask(old)


def _mode(path: str) -> int:
    return stat.S_IMODE(os.stat(path).st_mode)


def _writers(session):
    """(name, write(path)) for every text export the File ▸ Export menu writes."""
    return [
        ("laps.csv", lambda p: export_data.write_laps_csv(p, session)),
        ("channels.csv", lambda p: export_data.write_channels_csv(p, session, 1)),
        ("report.html", lambda p: export_data.write_report_html(p, session, images=[("m", PNG_1PX)])),
    ]


# ================================================================== the mode of a NEW export
def test_a_new_export_gets_what_a_plain_open_would_give_it():
    """Under umask 022 every export must be 0o644, as `open(path, "w")` makes it; under 077, 0o600.
    ON MAIN the 022 case reads 0o600 for all three — mkstemp's mode carried onto the export."""
    s = make_session()
    for mask in (0o022, 0o077):
        with _umask(mask), tempfile.TemporaryDirectory() as tmp:
            ref = os.path.join(tmp, "reference.txt")
            with open(ref, "w", encoding="utf-8") as f:
                f.write("x")
            want = 0o666 & ~mask
            assert _mode(ref) == want, (oct(_mode(ref)), oct(want))
            for name, write in _writers(s):
                path = os.path.join(tmp, name)
                write(path)
                assert _mode(path) == want, (
                    f"umask {mask:03o}: {name} is {oct(_mode(path))}, a plain open() gives {oct(want)}")
    print("test_a_new_export_gets_what_a_plain_open_would_give_it OK")


def test_an_existing_target_keeps_its_own_mode():
    """Overwriting keeps the file's mode, as `open(path, "w")` truncating it in place would: a
    0o644 report stays shareable under a strict umask, and a 0o600 one the user made private stays
    private under a loose one. ON MAIN the 0o644 file comes back 0o600 (and a fix that only applied
    the umask would turn the private 0o600 file 0o644)."""
    s = make_session()
    for mask, existing in ((0o077, 0o644), (0o022, 0o600)):
        with _umask(mask), tempfile.TemporaryDirectory() as tmp:
            for name, write in _writers(s):
                path = os.path.join(tmp, name)
                with open(path, "w", encoding="utf-8") as f:
                    f.write("an older export\n")
                os.chmod(path, existing)
                write(path)
                assert _mode(path) == existing, (
                    f"umask {mask:03o}: {name} was {oct(existing)}, is now {oct(_mode(path))}")
                assert "an older export" not in open(path, encoding="utf-8").read(), name
    print("test_an_existing_target_keeps_its_own_mode OK")


# ======================================================================= a write that fails
def _fail_with(code: int):
    """An `os.fdopen` whose write handles raise `OSError(code)` on the first write, as the kernel
    reports ENOSPC: an errno and a reason, no file name."""
    real = os.fdopen

    class _Dying:
        def __init__(self, f):
            self._f = f

        def write(self, _data):
            raise OSError(code, os.strerror(code))

        def __getattr__(self, name):
            return getattr(self._f, name)

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return self._f.__exit__(*exc)

    def opener(fd, mode="r", *a, **kw):
        f = real(fd, mode, *a, **kw)
        return _Dying(f) if "w" in mode else f

    return opener


def _failure(write, path):
    try:
        write(path)
    except OSError as exc:
        return exc
    raise AssertionError(f"writing {path} did not fail")


def test_each_failure_names_the_chosen_path_and_leaves_nothing_behind():
    """Read-only folder, a folder at the target, a full disk, a folder that vanished: each raises
    with the errno and reason the system gave, about the path the user CHOSE — never the hidden
    temp — and leaves the folder as it was (an older export byte-identical, no `.part`).
    ON MAIN the read-only, directory and vanished cases name `.<file>.<random>.part`, and the full
    disk names no file at all."""
    s = make_session()
    write = _writers(s)[0][1]
    with tempfile.TemporaryDirectory() as tmp:
        ro = os.path.join(tmp, "ro")
        os.mkdir(ro)
        os.chmod(ro, 0o555)
        try:
            chosen = os.path.join(ro, "x.csv")
            exc = _failure(write, chosen)
            assert exc.errno == errno.EACCES, exc
            assert exc.filename == chosen, str(exc)   # the chosen path, not the temp
            assert os.listdir(ro) == [], os.listdir(ro)
        finally:
            os.chmod(ro, 0o755)

        folder = os.path.join(tmp, "is_a_folder.csv")
        os.mkdir(folder)
        exc = _failure(write, folder)
        assert exc.errno == errno.EISDIR, exc
        assert exc.filename == folder, str(exc)   # the chosen path, not the temp
        assert os.path.isdir(folder) and os.listdir(folder) == [], os.listdir(folder)
        assert sorted(os.listdir(tmp)) == ["is_a_folder.csv", "ro"], os.listdir(tmp)

        gone = os.path.join(tmp, "unplugged", "x.csv")
        exc = _failure(write, gone)
        assert exc.errno == errno.ENOENT, exc
        assert exc.filename == gone, str(exc)   # the chosen path, not the temp

        full = os.path.join(tmp, "full")
        os.mkdir(full)
        chosen = os.path.join(full, "laps.csv")
        write(chosen)
        good = open(chosen, "rb").read()
        real = os.fdopen
        os.fdopen = _fail_with(errno.ENOSPC)
        try:
            exc = _failure(write, chosen)
        finally:
            os.fdopen = real
        assert exc.errno == errno.ENOSPC, exc
        assert exc.filename == chosen, f"the full-disk error names no file: {exc!r}"
        assert open(chosen, "rb").read() == good, "a failed write damaged the older export"
        assert os.listdir(full) == ["laps.csv"], os.listdir(full)
    print("test_each_failure_names_the_chosen_path_and_leaves_nothing_behind OK")


def _texts(path, exc):
    return export_data.write_failure_text(path, exc), export_data.write_failure_status(path, exc)


def test_the_failure_sentences_say_only_what_is_known():
    """Through the real writer, one row per cause. Each box names the chosen path and the system's
    reason; the advice appears only where the disk confirms the cause; "Nothing was written." only
    where the writer knows the old file is intact. A LOCKED file in a writable folder must not be
    told it is in a read-only folder, and a path through a FILE must not be told its folder moved.
    The status line leads with the file name and reason (a status bar clips its end)."""
    s = make_session()
    write = _writers(s)[0][1]
    rows = []

    def add(case, chosen, exc, advice):
        # The texts are taken AT the failure, as the app takes them: the box looks at the disk.
        rows.append((case, chosen, exc, advice, _texts(chosen, exc)))

    with tempfile.TemporaryDirectory() as tmp:
        locked = os.path.join(tmp, "locked.csv")
        with open(locked, "w", encoding="utf-8") as f:
            f.write("an older export\n")
        os.chflags(locked, stat.UF_IMMUTABLE)
        try:
            exc = _failure(write, locked)
            add("locked file", locked, exc, "The file already there is locked")
            assert open(locked, encoding="utf-8").read() == "an older export\n"
        finally:
            os.chflags(locked, 0)

        ro = os.path.join(tmp, "ro")
        os.mkdir(ro)
        os.chmod(ro, 0o555)
        try:
            chosen = os.path.join(ro, "x.csv")
            add("read-only folder", chosen, _failure(write, chosen),
                "isn't allowed to write in the folder “ro”")
            assert os.listdir(ro) == [], os.listdir(ro)
        finally:
            os.chmod(ro, 0o755)

        folder = os.path.join(tmp, "is_a_folder.csv")
        os.mkdir(folder)
        add("folder at the target", folder, _failure(write, folder),
            "A folder already has that name")

        full = os.path.join(tmp, "full.csv")
        write(full)
        good = open(full, "rb").read()
        real = os.fdopen
        os.fdopen = _fail_with(errno.ENOSPC)
        try:
            add("full disk", full, _failure(write, full), "Free some space")
        finally:
            os.fdopen = real
        assert open(full, "rb").read() == good

        gone = os.path.join(tmp, "unplugged", "x.csv")
        add("vanished folder", gone, _failure(write, gone),
            "The folder “unplugged” isn't there")

        through_a_file = os.path.join(full, "x.csv")      # full.csv is a FILE
        add("path through a file", through_a_file, _failure(write, through_a_file), None)

        for case, chosen, exc, advice, (box, line) in rows:
            reason = os.strerror(exc.errno)
            # Every word check reads the SENTENCES after the path line, never the whole box: the
            # chosen path is wherever the temp folder lives (CI's is /var/folders/…), so it may
            # itself contain "folder", "locked", "gone" or any other word asserted on below.
            head = f"Could not write {chosen}\n\n"
            assert box.startswith(head), (case, box)
            words = box[len(head):]
            assert words.startswith(f"{reason}.") and ".part" not in words, (case, words)
            if advice:
                assert advice in words, (case, words)
            else:
                assert "Choose" not in words, (case, words)
            assert "moved" not in words, (case, words)
            if case == "locked file":
                assert "folder" not in words, (case, words)
            assert words.endswith("Nothing was written."), (case, words)
            folder = os.path.dirname(os.path.abspath(chosen))
            name = os.path.basename(chosen)
            assert line == f"export failed: {name} — {reason} — in {folder}", (case, line)
        assert sorted(os.listdir(tmp)) == ["full.csv", "is_a_folder.csv", "locked.csv", "ro"], \
            os.listdir(tmp)

    # Not from the writer: no knowledge that nothing was written, and no advice it cannot back up.
    box, _ = _texts("/srv/share/r.html", OSError(errno.EIO, os.strerror(errno.EIO), "/x/.t.part"))
    assert box == f"Could not write /srv/share/r.html\n\n{os.strerror(errno.EIO)}.", box
    # A writer's own errno-less sentence (the PNG savers') reads exactly as on main.
    own = OSError("could not write /srv/share/card.png")
    assert export_data.write_failure_text("/srv/share/card.png", own) == \
        "Could not write card.png:\ncould not write /srv/share/card.png"
    assert export_data.write_failure_status("/srv/share/card.png", own) == \
        "export failed: could not write /srv/share/card.png"
    print("test_the_failure_sentences_say_only_what_is_known OK")


def test_a_legal_name_near_the_limit_is_not_refused_for_the_temps_sake():
    """The temp adds 19 characters to the name. A 250-character name is legal (the limit is 255),
    so the export must land; ON MAIN mkstemp's temp name is too long and it fails with "File name
    too long" about a file the user never named. A name that is itself too long is reported as
    one, about the chosen path."""
    s = make_session()
    with tempfile.TemporaryDirectory() as tmp:
        name = "a" * 246 + ".csv"
        path = os.path.join(tmp, name)
        export_data.write_laps_csv(path, s)
        assert os.listdir(tmp) == [name], os.listdir(tmp)
        too_long = os.path.join(tmp, "b" * 300 + ".csv")
        exc = _failure(lambda p: export_data.write_laps_csv(p, s), too_long)
        assert exc.errno == errno.ENAMETOOLONG and exc.filename == too_long, exc
        assert os.listdir(tmp) == [name], os.listdir(tmp)
    print("test_a_legal_name_near_the_limit_is_not_refused_for_the_temps_sake OK")


# ===================================================== PNG cards and the backup: unchanged (Qt)
def _app():
    from PySide6.QtWidgets import QApplication
    return QApplication.instance() or QApplication([])


def test_png_cards_and_the_backup_still_write_through_a_symlink_and_refuse_the_index():
    """GUARD for a later attempt at making these atomic (it passes on main). A rename-based
    writer replaced a symlinked target with a regular file — the real file went stale while the
    status bar said "saved" — and let a backup land on library.json itself, outside the store lock,
    where `shutil.copy2` refuses (SameFileError)."""
    _app()
    from PySide6.QtGui import QColor, QImage
    from PySide6.QtWidgets import QFileDialog

    from studio import library, share_lapstrip
    from studio.app import StudioWindow
    from studio.library_controller import LibraryController

    img = QImage(40, 20, QImage.Format_ARGB32)
    img.fill(QColor("#3366cc"))
    with tempfile.TemporaryDirectory() as tmp:
        for i, save in enumerate((share_lapstrip.save_lapstrip_png, StudioWindow._save_card_png)):
            real, link = os.path.join(tmp, f"real{i}.png"), os.path.join(tmp, f"link{i}.png")
            with open(real, "wb") as f:
                f.write(b"old")
            os.symlink(real, link)
            save(img, link)
            assert os.path.islink(link), f"{save.__name__} replaced the symlink"
            assert QImage(real).size() == img.size(), f"{save.__name__} left the real file stale"

        store = os.path.join(tmp, "support")
        os.mkdir(store)
        orig_dir, orig_dialog = library._app_support_dir, QFileDialog.getSaveFileName
        library._app_support_dir = lambda: store
        messages = []
        win = SimpleNamespace(statusBar=lambda: SimpleNamespace(
            showMessage=lambda m, *_a: messages.append(m)))
        try:
            library.save({"version": library.VERSION, "entries": []})
            index = library.library_path()
            before = open(index, "rb").read()
            real, link = os.path.join(tmp, "real.json"), os.path.join(tmp, "backup.json")
            with open(real, "w", encoding="utf-8") as f:
                f.write("an older backup\n")
            os.symlink(real, link)
            ctl = LibraryController(win, 1000)
            QFileDialog.getSaveFileName = staticmethod(lambda *a, **k: (link, ""))
            ctl.backup_library()
            assert os.path.islink(link) and open(real, "rb").read() == before, messages

            QFileDialog.getSaveFileName = staticmethod(lambda *a, **k: (index, ""))
            ctl.backup_library()
            assert messages[-1].startswith("could not back up the library"), messages
            assert open(index, "rb").read() == before
        finally:
            QFileDialog.getSaveFileName = orig_dialog
            library._app_support_dir = orig_dir
    print("test_png_cards_and_the_backup_still_write_through_a_symlink_and_refuse_the_index OK")


def test_the_real_export_action_into_a_read_only_folder_says_where_and_why():
    """File ▸ Export ▸ Lap times (CSV) on a window, the save dialog pointed into a read-only folder:
    the warning names the file the user chose and says "Permission denied", the status bar leads
    with the file name and the reason, and the folder is still empty. ON MAIN both read
    "Permission denied: '…/ro/.x.csv.<random>.part'"."""
    _app()
    from PySide6.QtWidgets import QFileDialog, QMainWindow, QMessageBox

    from studio.app import STATUS_MS, StudioWindow
    from studio.export_controller import ExportController

    w = StudioWindow.__new__(StudioWindow)
    QMainWindow.__init__(w)
    w.session = make_session()
    w._paths = ["/nonexistent/rec/GX010067.MP4"]
    w.view = SimpleNamespace()
    w.exports = ExportController(w, STATUS_MS)
    warnings = []
    orig_dialog, orig_warning = QFileDialog.getSaveFileName, QMessageBox.warning
    with tempfile.TemporaryDirectory() as tmp:
        ro = os.path.join(tmp, "a folder with a long enough name to be elided", "ro")
        os.makedirs(ro)
        chosen = os.path.join(ro, "x.csv")
        os.chmod(ro, 0o555)
        QFileDialog.getSaveFileName = staticmethod(lambda *a, **k: (chosen, ""))
        QMessageBox.warning = staticmethod(
            lambda _p, title, text, *_a, **_k: warnings.append((title, text)) or QMessageBox.Ok)
        try:
            w.exports.export_laps_csv()
            status = w.statusBar().currentMessage()
            left = os.listdir(ro)
        finally:
            QFileDialog.getSaveFileName = orig_dialog
            QMessageBox.warning = orig_warning
            os.chmod(ro, 0o755)
            w.hide()           # a bare window: its closeEvent expects the full __init__
    assert len(warnings) == 1, warnings
    text = warnings[0][1]
    # The words after the path line, not the whole box: the temp path may hold any word.
    head = f"Could not write {chosen}\n\n"
    assert text.startswith(head), text
    words = text[len(head):]
    assert words.startswith("Permission denied.") and ".part" not in words, words
    assert "isn't allowed to write in the folder “ro”" in words, words
    # Name and reason lead; the folder after them is elided, so only its prefix is pinned here.
    lead = "export failed: x.csv — Permission denied — in "
    assert status.startswith(lead), status
    assert left == [], f"left {left} in the read-only folder"
    print("test_the_real_export_action_into_a_read_only_folder_says_where_and_why OK")


if __name__ == "__main__":
    test_a_new_export_gets_what_a_plain_open_would_give_it()
    test_an_existing_target_keeps_its_own_mode()
    test_each_failure_names_the_chosen_path_and_leaves_nothing_behind()
    test_the_failure_sentences_say_only_what_is_known()
    test_a_legal_name_near_the_limit_is_not_refused_for_the_temps_sake()
    test_png_cards_and_the_backup_still_write_through_a_symlink_and_refuse_the_index()
    test_the_real_export_action_into_a_read_only_folder_says_where_and_why()
    print("ALL OK")
