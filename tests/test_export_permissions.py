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
The app's own stores are not touched by any of this (test_jsonstore pins their mode).

Qt-free except the PNG-card and real-window checks at the end, which run offscreen.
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
            assert exc.filename == chosen and ".part" not in str(exc), str(exc)
            assert os.listdir(ro) == [], os.listdir(ro)
        finally:
            os.chmod(ro, 0o755)

        folder = os.path.join(tmp, "is_a_folder.csv")
        os.mkdir(folder)
        exc = _failure(write, folder)
        assert exc.errno == errno.EISDIR, exc
        assert exc.filename == folder and ".part" not in str(exc), str(exc)
        assert os.path.isdir(folder) and os.listdir(folder) == [], os.listdir(folder)
        assert sorted(os.listdir(tmp)) == ["is_a_folder.csv", "ro"], os.listdir(tmp)

        gone = os.path.join(tmp, "unplugged", "x.csv")
        exc = _failure(write, gone)
        assert exc.errno == errno.ENOENT, exc
        assert exc.filename == gone and ".part" not in str(exc), str(exc)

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


def test_the_failure_sentences_name_the_chosen_path_and_the_reason():
    """The warning box and status bar are built from the chosen path and `strerror`, never from
    `str(exc)` — so even an error that still carried a temp's name could not show it."""
    chosen = "/srv/share/report.html"
    cases = {
        errno.EACCES: "isn't allowed to write in that folder",
        errno.EISDIR: "A folder already has that name",
        errno.ENOSPC: "The disk is full",
        errno.ENOENT: "isn't there any more",
        errno.EIO: "Input/output error",
    }
    for code, words in cases.items():
        exc = OSError(code, os.strerror(code), "/srv/share/.report.html.abc123.part")
        box = export_data.write_failure_text(chosen, exc)
        line = export_data.write_failure_status(chosen, exc)
        for text in (box, line):
            assert chosen in text and ".part" not in text, text
            assert os.strerror(code) in text, (code, text)
        assert words in box, (code, box)
        assert "Nothing was written." in box, box
    print("test_the_failure_sentences_name_the_chosen_path_and_the_reason OK")


# ============================================================ the PNG cards and the backup (Qt)
def _app():
    from PySide6.QtWidgets import QApplication
    return QApplication.instance() or QApplication([])


def test_png_cards_and_the_library_backup_follow_the_same_rule():
    """The lap-strip PNG and the library backup: a new file gets the umask default, an existing one
    keeps its mode, and a failed write leaves it byte-identical. ON MAIN the backup (shutil.copy2)
    stamps the INDEX's mode onto a 0o600 backup already there, and truncates it before a failure."""
    _app()
    from PySide6.QtGui import QColor, QImage

    from studio import library, share_lapstrip
    from studio.library_controller import LibraryController

    img = QImage(40, 20, QImage.Format_ARGB32)
    img.fill(QColor("#3366cc"))
    with _umask(0o022), tempfile.TemporaryDirectory() as tmp:
        png = os.path.join(tmp, "strip.png")
        share_lapstrip.save_lapstrip_png(img, png)
        assert _mode(png) == 0o644, oct(_mode(png))
        os.chmod(png, 0o600)
        share_lapstrip.save_lapstrip_png(img, png)
        assert _mode(png) == 0o600 and QImage(png).size() == img.size(), oct(_mode(png))
        assert os.listdir(tmp) == ["strip.png"], os.listdir(tmp)

        store = os.path.join(tmp, "support")
        os.mkdir(store)
        orig_dir = library._app_support_dir
        library._app_support_dir = lambda: store
        dest = os.path.join(tmp, "backup.json")
        messages = []
        win = SimpleNamespace(statusBar=lambda: SimpleNamespace(
            showMessage=lambda m, *_a: messages.append(m)))
        from PySide6.QtWidgets import QFileDialog
        orig_dialog = QFileDialog.getSaveFileName
        QFileDialog.getSaveFileName = staticmethod(lambda *a, **k: (dest, ""))
        try:
            library.save({"version": library.VERSION, "entries": []})
            os.chmod(library.library_path(), 0o644)
            with open(dest, "w", encoding="utf-8") as f:
                f.write("an older backup\n")
            os.chmod(dest, 0o600)
            ctl = LibraryController(win, 1000)
            ctl.backup_library()
            assert _mode(dest) == 0o600, f"the backup became {oct(_mode(dest))}"
            good = open(dest, "rb").read()
            assert good == open(library.library_path(), "rb").read()

            real = os.fdopen
            os.fdopen = _fail_with(errno.ENOSPC)
            try:
                ctl.backup_library()
            finally:
                os.fdopen = real
            assert open(dest, "rb").read() == good, "a failed backup damaged the older one"
            assert dest in messages[-1] and "No space left on device" in messages[-1], messages
            assert sorted(os.listdir(tmp)) == ["backup.json", "strip.png", "support"], os.listdir(tmp)
        finally:
            QFileDialog.getSaveFileName = orig_dialog
            library._app_support_dir = orig_dir
    print("test_png_cards_and_the_library_backup_follow_the_same_rule OK")


def test_the_real_export_action_into_a_read_only_folder_says_where_and_why():
    """File ▸ Export ▸ Lap times (CSV) on a window, the save dialog pointed into a read-only folder:
    the warning and the status bar name the file the user chose and say "Permission denied", and
    the folder is still empty. ON MAIN both read "Permission denied: '…/ro/.x.csv.<random>.part'"."""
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
        ro = os.path.join(tmp, "ro")
        os.mkdir(ro)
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
    for said in (text, status):
        assert chosen in said and "Permission denied" in said, said
        assert ".part" not in said, f"names the hidden temp: {said!r}"
    assert left == [], f"left {left} in the read-only folder"
    print("test_the_real_export_action_into_a_read_only_folder_says_where_and_why OK")


if __name__ == "__main__":
    test_a_new_export_gets_what_a_plain_open_would_give_it()
    test_an_existing_target_keeps_its_own_mode()
    test_each_failure_names_the_chosen_path_and_leaves_nothing_behind()
    test_the_failure_sentences_name_the_chosen_path_and_the_reason()
    test_png_cards_and_the_library_backup_follow_the_same_rule()
    test_the_real_export_action_into_a_read_only_folder_says_where_and_why()
    print("ALL OK")
