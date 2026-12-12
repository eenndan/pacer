"""A write that fails never leaves the file worse than it found it — and a destructive Library act
whose backup failed does not go ahead (`_jsonstore.write_bytes` / `copy_file` / `back_up`).

WHY THESE TESTS. Measured on 0.47.0 with the disk "filling" part-way through a write (injected
here by making the write call fail after a few bytes — no disk is filled):

  * Clear library copies the index, the session records and the marks to their `.bak` slots FIRST,
    in place: the existing `.bak` (the copy a previous Clear left) became a stump, Library ▸
    Restore… disappeared, and the Clear still wiped all three. The same in-place copy guards a
    single delete (`.delete.bak`) and a Restore's swap: the delete and the restore went ahead with
    no copy, and a failed swap copy left a `.swap` stump beside the store.
  * A backup slot LINKED TO THE STORE ITSELF made `shutil.copy2` refuse (SameFileError), and the
    Clear went on to wipe the store — whose only "copy" was itself.
  * The CSV / HTML exports (#823's atomic writer) replaced a SYMLINK at the destination with a
    regular file (the real file stayed stale) and refused to save into a read-only folder holding a
    writable file, which an in-place save had always done.

W41 (#823) built one atomic writer for all of these and reverted it for four regressions, ruling
section 47 (c). Each of those four is a test here, for exports and backups alike (the PNG cards'
are in test_a_failed_save_says_so, which needs Qt): a symlink is written THROUGH; a read-only folder
holding a writable file still saves (in place, the old bytes put back if that write fails); the
backup keeps its source's mode whatever the umask, and an export keeps W41's umask rule; a copy onto
its own source is refused before anything is opened. And a successful write is byte-identical to
what main wrote.

The review of #837 added: a read-only `.bak` stays refused as `copy2` refused it on main (an export
over a read-only file is still replaced, as on main); Clear's three stores are one act, and a
rename that fails after another succeeded puts back what it had changed — or names what it could
not; a save refused because its copy failed says the file was written by a newer version, not
"check permissions".

Qt-free. Every store points at its own temp folder (the modules' `_app_support_dir` seam).
Run: python tests/test_a_failed_write_loses_nothing.py
"""
import contextlib
import errno
import io
import json
import logging
import os
import shutil
import stat
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ["PACER_NO_MEDIA"] = "1"

from test_data_safety import _entry  # noqa: E402
from test_export_data import PNG_1PX, make_session  # noqa: E402
from test_marks import _mark  # noqa: E402

from studio import _jsonstore, export_data, library, marks, session_record  # noqa: E402

OLD = b'{"an older copy": true}\n'


# ------------------------------------------------------------------ the injected failure
@contextlib.contextmanager
def _disk_fills_after(n: int, times: int | None = None, text: bool = False):
    """Every BINARY write handle (`os.fdopen(fd, "wb")`, what the writer uses) and `shutil`'s
    kernel copy (`_fastcopy_fcopyfile`, what `copy2` used) writes `n` bytes and then fails with
    ENOSPC, as a disk that fills mid-write does. Text handles — the stores' own atomic saves — are
    untouched, so what this measures is the backup failing while the act after it could succeed.
    `times`: only that many handles fail (None: every one). `text`: text write handles fail too
    (`os.fdopen(fd, "w")`, what main's exports wrote through), so a guard bites both writers."""
    real_fdopen, real_fcopy = os.fdopen, getattr(shutil, "_fastcopy_fcopyfile", None)
    left = [times]

    class _Filling:
        def __init__(self, f):
            self._f, self._left = f, n

        def write(self, data):
            self._f.write(data[:self._left])
            self._f.flush()
            raise OSError(errno.ENOSPC, os.strerror(errno.ENOSPC))

        def __getattr__(self, name):
            return getattr(self._f, name)

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return self._f.__exit__(*exc)

    def fdopen(fd, mode="r", *a, **kw):
        f = real_fdopen(fd, mode, *a, **kw)
        if mode not in (("wb", "w") if text else ("wb",)) or left[0] == 0:
            return f
        if left[0] is not None:
            left[0] -= 1
        return _Filling(f)

    def fcopy(fsrc, fdst, _flags):
        fdst.write(fsrc.read()[:n])
        fdst.flush()
        raise OSError(errno.ENOSPC, os.strerror(errno.ENOSPC))

    os.fdopen = fdopen
    if real_fcopy is not None:
        shutil._fastcopy_fcopyfile = fcopy
    try:
        yield
    finally:
        os.fdopen = real_fdopen
        if real_fcopy is not None:
            shutil._fastcopy_fcopyfile = real_fcopy


@contextlib.contextmanager
def _umask(mask: int):
    old = os.umask(mask)
    try:
        yield
    finally:
        os.umask(old)


def _read(path: str) -> bytes:
    with open(path, "rb") as f:
        return f.read()


def _write(path: str, data: bytes) -> None:
    with open(path, "wb") as f:
        f.write(data)


def _mode(path: str) -> int:
    return stat.S_IMODE(os.stat(path).st_mode)


def _litter(folder: str) -> list[str]:
    return sorted(f for f in os.listdir(folder) if f.endswith((".part", ".tmp", ".swap")))


# ------------------------------------------------------------------ three seeded stores
_STORES = {
    "library": (library, "library.json"),
    "session records": (session_record, "session_records.json"),
    "marks": (marks, "marks.json"),
}


def _seed(folder: str, tag: str = "0") -> dict[str, str]:
    """Each of the three Clear-library stores, with rows, in `folder`; its path by store. `tag`
    makes a second seeding's rows differ from the first's."""
    lib = os.path.join(folder, "library.json")
    library.save({"version": library.VERSION,
                  "entries": [_entry(f"GX{tag}1{i:04d}") for i in range(6)]}, lib)
    rec = os.path.join(folder, "session_records.json")
    mk = os.path.join(folder, "marks.json")
    for i in range(6):
        session_record.put_and_save(f"GX{tag}{i:04d}", {"tyre_set": "MG Red", "notes": "dry"}, rec)
        marks.put_and_save(f"GX{tag}{i:04d}", _mark(note="baulked at 4"), mk)
    return {"library": lib, "session records": rec, "marks": mk}


def _clear(store: str, path: str):
    return {"library": library.clear, "session records": session_record.clear,
            "marks": marks.clear}[store](path)


def _raises(fn, *args) -> OSError | None:
    try:
        fn(*args)
    except OSError as exc:
        return exc
    return None


# ================================================================ (a) the backup before a wipe
def test_a_clear_whose_backup_fails_keeps_the_old_backup_and_wipes_nothing():
    """The disk fills while Clear copies a store to `.bak`: the `.bak` already there is byte-identical
    (Restore… is still offered), the store is not wiped, and the Clear raises an OSError naming the
    reason. ON MAIN the `.bak` is a 16-byte stump and the store is wiped."""
    for store in _STORES:
        with tempfile.TemporaryDirectory() as tmp:
            path = _seed(tmp)[store]
            bak = path + ".bak"
            _write(bak, OLD)
            live = _read(path)
            with _disk_fills_after(16):
                exc = _raises(_clear, store, path)
            assert _read(bak) == OLD, f"{store}: the old .bak is now {len(_read(bak))} B"
            assert _read(path) == live, f"{store}: the Clear wiped the store with no copy kept"
            assert exc is not None and exc.errno == errno.ENOSPC, (store, exc)
            assert "nothing was cleared" in getattr(exc, "sentence", ""), (store, exc)
            assert _litter(tmp) == [], (store, _litter(tmp))
    print("test_a_clear_whose_backup_fails_keeps_the_old_backup_and_wipes_nothing OK")


def test_a_single_delete_whose_backup_fails_deletes_nothing():
    """The same for the copy a single delete takes (`.delete.bak`): forgetting a recording's record
    or marks, or deleting one mark. ON MAIN the copy is a stump and the row is deleted anyway."""
    acts = [
        ("record", "session records", lambda p: session_record.remove_and_save("GX00003", p)),
        ("one mark", "marks", lambda p: marks.remove_and_save(
            "GX00003", marks.get(marks.load(p), "GX00003")[0]["id"], p)),
        ("a recording's marks", "marks", lambda p: marks.forget_and_save("GX00003", p)),
    ]
    for name, store, act in acts:
        with tempfile.TemporaryDirectory() as tmp:
            path = _seed(tmp)[store]
            bak = path + ".delete.bak"
            _write(bak, OLD)
            live = _read(path)
            with _disk_fills_after(16):
                exc = _raises(act, path)
            assert _read(bak) == OLD, f"{name}: the old .delete.bak is now {len(_read(bak))} B"
            assert _read(path) == live, f"{name}: deleted with no copy kept"
            assert exc is not None and "nothing was deleted" in getattr(exc, "sentence", ""), \
                (name, exc)
            assert _litter(tmp) == [], (name, _litter(tmp))
    print("test_a_single_delete_whose_backup_fails_deletes_nothing OK")


def test_a_restore_whose_swap_copy_fails_replaces_nothing():
    """Restore keeps a copy of the store it replaces (`.swap`, then moved into `.bak`). The disk
    fills during that copy: the live store and the backup are untouched and no `.swap` is left.
    ON MAIN the live store is replaced with no copy of it anywhere, and a `.swap` stump stays."""
    for store, (mod, _name) in _STORES.items():
        with tempfile.TemporaryDirectory() as tmp:
            path = _seed(tmp)[store]
            _clear(store, path)                     # .bak holds the six rows
            _seed(tmp, tag="9")                     # live: six other rows, written later
            live, bak = _read(path), _read(path + ".bak")
            assert live != bak
            with _disk_fills_after(16):
                exc = _raises(mod.restore, path)
            assert _read(path) == live, f"{store}: restored over a store it kept no copy of"
            assert _read(path + ".bak") == bak, store
            assert exc is not None and "nothing was restored" in getattr(exc, "sentence", ""), \
                (store, exc)
            assert _litter(tmp) == [], (store, _litter(tmp))
    print("test_a_restore_whose_swap_copy_fails_replaces_nothing OK")


def test_a_backup_onto_the_store_itself_or_a_folder_is_refused_and_wipes_nothing():
    """W41 case 4. A `.bak` that is a link to the store makes the copy its own source: refused
    before anything is opened, and the Clear stops. A folder where the `.bak` belongs: refused,
    and the Clear stops. ON MAIN both Clears wipe the store — the first leaving no copy anywhere
    (the "backup" was the store), the second leaving it inside a folder Restore… cannot read."""
    for store in _STORES:
        with tempfile.TemporaryDirectory() as tmp:
            path = _seed(tmp)[store]
            live = _read(path)
            os.symlink(path, path + ".bak")
            exc = _raises(_clear, store, path)
            assert _read(path) == live, f"{store}: wiped with the backup linked to itself"
            assert exc is not None and isinstance(exc.__cause__, shutil.SameFileError), (store, exc)
            os.remove(path + ".bak")
            os.mkdir(path + ".bak")
            exc = _raises(_clear, store, path)
            assert _read(path) == live, f"{store}: wiped with a folder in the backup's place"
            assert exc is not None and exc.errno == errno.EISDIR, (store, exc)
            assert os.listdir(path + ".bak") == [], store
    print("test_a_backup_onto_the_store_itself_or_a_folder_is_refused_and_wipes_nothing OK")


def test_a_backup_writes_through_a_symlink_and_keeps_its_sources_mode():
    """W41 cases 1 and 3, for the backup. A `.bak` that is a symlink is written through (the link
    stays, its target gets the copy), as `copy2` did. The copy has its SOURCE's mode and mtime
    whatever the umask, as `copy2` gave it: a 0o600 store's copy stays 0o600 under umask 022 and a
    0o644 one stays 0o644 under 077 — a temp made under the umask and renamed would get neither.
    (Passes on main: the guard that the new writer keeps both.)"""
    with tempfile.TemporaryDirectory() as tmp:
        path = _seed(tmp)["library"]
        elsewhere = os.path.join(tmp, "elsewhere.json")
        _write(elsewhere, OLD)
        os.symlink(elsewhere, path + ".bak")
        live = _read(path)
        library.clear(path)
        assert os.path.islink(path + ".bak"), "the backup replaced its symlink"
        assert _read(elsewhere) == live, "the backup did not reach the link's target"
    for mask, mode in ((0o022, 0o600), (0o077, 0o644)):
        with _umask(mask), tempfile.TemporaryDirectory() as tmp:
            path = _seed(tmp)["session records"]
            os.chmod(path, mode)
            os.utime(path, ns=(1_600_000_000_000_000_000, 1_600_000_000_000_000_000))
            session_record.clear(path)
            bak = path + ".bak"
            assert _mode(bak) == mode, f"umask {mask:03o}: a {oct(mode)} store's copy is {oct(_mode(bak))}"
            assert os.stat(bak).st_mtime_ns == 1_600_000_000_000_000_000, "mtime not kept"
    print("test_a_backup_writes_through_a_symlink_and_keeps_its_sources_mode OK")


def test_a_successful_backup_is_byte_identical_and_its_rotation_unchanged():
    """A Clear that succeeds leaves exactly what main left: `.bak` = the store's bytes, the single
    delete's `.delete.bak` gone, no temp beside them; a single delete fills `.delete.bak` and never
    touches `.bak`; a restore swaps."""
    with tempfile.TemporaryDirectory() as tmp:
        paths = _seed(tmp)
        rec = paths["session records"]
        session_record.remove_and_save("GX00001", rec)
        assert os.path.exists(rec + ".delete.bak")
        before = {s: _read(p) for s, p in paths.items()}
        for store, path in paths.items():
            _clear(store, path)
            assert _read(path + ".bak") == before[store], store
        assert not os.path.exists(rec + ".delete.bak")
        cleared = _read(rec)
        session_record.restore(rec)
        assert _read(rec + ".bak") == cleared and _read(rec) == before["session records"]
        assert _litter(tmp) == [], _litter(tmp)
    print("test_a_successful_backup_is_byte_identical_and_its_rotation_unchanged OK")


# ================================================================ (c) the CSV / HTML exports
def _writers(session):
    return [
        ("laps.csv", lambda p: export_data.write_laps_csv(p, session)),
        ("channels.csv", lambda p: export_data.write_channels_csv(p, session, 1)),
        ("report.html", lambda p: export_data.write_report_html(
            p, session, images=[("m", PNG_1PX)])),
    ]


def test_an_export_that_fails_part_way_leaves_the_previous_one_whole():
    """The disk fills 16 bytes into an export over an older one: the older file is byte-identical,
    the error names the chosen path and knows nothing was written, no temp is left. (Passes on main:
    #823 made these atomic; the guard that the shared writer keeps it.)"""
    s = make_session()
    with tempfile.TemporaryDirectory() as tmp:
        for name, write in _writers(s):
            path = os.path.join(tmp, name)
            _write(path, OLD)
            with _disk_fills_after(16, text=True):
                exc = _raises(write, path)
            assert exc is not None and exc.errno == errno.ENOSPC and exc.filename == path, exc
            assert getattr(exc, "nothing_written", None) is True, (name, exc)
            assert _read(path) == OLD, f"{name}: the older export is now {len(_read(path))} B"
        assert _litter(tmp) == [], _litter(tmp)
    print("test_an_export_that_fails_part_way_leaves_the_previous_one_whole OK")


def test_an_export_writes_through_a_symlink():
    """W41 case 1, for exports. An export over a symlink updates the file the link points at and
    keeps the link. ON MAIN the link is replaced by a regular file and the real file stays stale."""
    s = make_session()
    with tempfile.TemporaryDirectory() as tmp:
        for name, write in _writers(s):
            real, link = os.path.join(tmp, "real-" + name), os.path.join(tmp, name)
            _write(real, OLD)
            os.symlink(real, link)
            write(link)
            assert os.path.islink(link), f"{name}: the export replaced the symlink"
            assert _read(real) != OLD, f"{name}: the link's target was left stale"
        assert _litter(tmp) == [], _litter(tmp)
    print("test_an_export_writes_through_a_symlink OK")


def test_an_export_into_a_read_only_folder_holding_a_writable_file_saves_in_place():
    """W41 case 2. A folder the app cannot create a file in, holding the user's writable file: no
    sibling temp can be made, so the file is rewritten in place — the new bytes, its own mode, no
    litter. ON MAIN it fails with "Permission denied" (the temp could not be created)."""
    s = make_session()
    with tempfile.TemporaryDirectory() as tmp:
        ref = os.path.join(tmp, "ref")
        os.mkdir(ref)
        ro = os.path.join(tmp, "ro")
        os.mkdir(ro)
        for name, write in _writers(s):
            write(os.path.join(ref, name))
            _write(os.path.join(ro, name), OLD)
            os.chmod(os.path.join(ro, name), 0o640)
        os.chmod(ro, 0o555)
        try:
            for name, write in _writers(s):
                path = os.path.join(ro, name)
                write(path)
                if name != "report.html":       # the report stamps the time it was written
                    assert _read(path) == _read(os.path.join(ref, name)), name
                else:
                    assert _read(path) != OLD, name
                assert _mode(path) == 0o640, (name, oct(_mode(path)))
            assert sorted(os.listdir(ro)) == sorted(n for n, _ in _writers(s)), os.listdir(ro)
        finally:
            os.chmod(ro, 0o755)
    print("test_an_export_into_a_read_only_folder_holding_a_writable_file_saves_in_place OK")


def test_a_failed_in_place_save_puts_the_old_bytes_back_and_says_only_what_is_true():
    """The in-place path fails part-way (the disk fills): the old bytes are put back, the error
    names the chosen path and says "Nothing was written." When putting them back ALSO fails, the
    error must NOT say nothing was written. ON MAIN the read-only folder refused before writing."""
    s = make_session()
    write = _writers(s)[0][1]
    with tempfile.TemporaryDirectory() as tmp:
        ro = os.path.join(tmp, "ro")
        os.mkdir(ro)
        path = os.path.join(ro, "laps.csv")
        _write(path, OLD * 50)
        os.chmod(ro, 0o555)
        try:
            with _disk_fills_after(16, times=1):
                exc = _raises(write, path)
            assert exc is not None and exc.errno == errno.ENOSPC, exc
            assert exc.filename == path, exc
            assert _read(path) == OLD * 50, f"the old file is now {len(_read(path))} B"
            assert export_data.write_failure_text(path, exc).endswith("Nothing was written."), exc
            # Every write fails, the put-back too: the file is changed, and the words say so.
            real = os.fdopen

            def dying(fd, mode="r", *a, **kw):
                f = real(fd, mode, *a, **kw)
                if mode == "wb":
                    f.write(b"x" * 64)
                    f.flush()
                    raise OSError(errno.ENOSPC, os.strerror(errno.ENOSPC))
                return f
            os.fdopen = dying
            try:
                exc = _raises(write, path)
            finally:
                os.fdopen = real
            assert exc is not None and exc.errno == errno.ENOSPC, exc
            assert getattr(exc, "nothing_written", None) is False, exc
            assert "Nothing was written" not in export_data.write_failure_text(path, exc)
        finally:
            os.chmod(ro, 0o755)
        assert os.listdir(ro) == ["laps.csv"], os.listdir(ro)
    print("test_a_failed_in_place_save_puts_the_old_bytes_back_and_says_only_what_is_true OK")


def test_an_export_over_a_hard_linked_file_reaches_every_name():
    """A file with two names (a hard link) is rewritten in place, so both names see the export, as
    an in-place save gave. ON MAIN the rename gives one name a new file and leaves the other stale."""
    s = make_session()
    with tempfile.TemporaryDirectory() as tmp:
        a, b = os.path.join(tmp, "laps.csv"), os.path.join(tmp, "laps-also.csv")
        _write(a, OLD)
        os.link(a, b)
        export_data.write_laps_csv(a, s)
        assert _read(a) == _read(b) != OLD, "the hard link's other name was left stale"
        assert os.stat(a).st_ino == os.stat(b).st_ino
    print("test_an_export_over_a_hard_linked_file_reaches_every_name OK")


def test_a_successful_export_is_byte_identical_to_a_plain_file_write():
    """The document is built in memory before it is written; the bytes must be what `body` writing
    straight into `open(path, "w", newline=…, encoding="utf-8")` gives, for both newline modes
    (the CSVs pass "", the report the default) and for text with non-ASCII and CR/LF in it."""
    text = "lap,time\r\n1,0:41.2 — ü\n2,\"a\nb\"\n"
    with tempfile.TemporaryDirectory() as tmp:
        for newline in ("", None):
            ref, out = os.path.join(tmp, "ref"), os.path.join(tmp, "out")
            with open(ref, "w", newline=newline, encoding="utf-8") as f:
                f.write(text)
            export_data.write_file(out, lambda f: f.write(text), newline=newline)
            assert _read(out) == _read(ref), newline
    print("test_a_successful_export_is_byte_identical_to_a_plain_file_write OK")


def test_an_export_whose_body_fails_touches_nothing():
    """A document that cannot be built (the reduction raises) leaves the old file and the folder
    exactly as they were — the body runs before any file is opened."""
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "r.html")
        _write(path, OLD)

        def body(f: io.TextIOBase):
            f.write("half a report")
            raise ValueError("a degenerate reduction")
        try:
            export_data.write_file(path, body)
        except ValueError:
            pass
        else:
            raise AssertionError("the body's error was swallowed")
        assert _read(path) == OLD and os.listdir(tmp) == ["r.html"], os.listdir(tmp)
    print("test_an_export_whose_body_fails_touches_nothing OK")


def test_a_read_only_backup_stays_refused_and_a_read_only_export_is_still_replaced():
    """A `.bak` its owner made read-only (0444) in a writable folder: Clear, and a single delete,
    refuse as `copy2` refused on main (EACCES) — the store and the `.bak` untouched. An export over
    a read-only file is replaced, as #823's rename always did on main. ON THE FIRST HEAD OF #837
    the `.bak` was replaced without a word."""
    with tempfile.TemporaryDirectory() as tmp:
        paths = _seed(tmp)
        for store, path in paths.items():
            bak = path + ".bak"
            _write(bak, OLD)
            os.chmod(bak, 0o444)
            live = _read(path)
            exc = _raises(_clear, store, path)
            assert exc is not None and exc.errno == errno.EACCES, (store, exc)
            assert _read(path) == live and _read(bak) == OLD and _mode(bak) == 0o444, store
        dele = session_record.delete_backup_path(paths["session records"])
        _write(dele, OLD)
        os.chmod(dele, 0o444)
        exc = _raises(session_record.remove_and_save, "GX00000", paths["session records"])
        assert exc is not None and exc.errno == errno.EACCES, exc
        assert session_record.load(paths["session records"])["records"].get("GX00000")
        assert _litter(tmp) == [], _litter(tmp)
        s = make_session()
        for name, write in _writers(s):
            path = os.path.join(tmp, name)
            _write(path, OLD)
            os.chmod(path, 0o444)
            write(path)
            assert _read(path) != OLD, f"{name}: a read-only export was refused (main replaced it)"
    print("test_a_read_only_backup_stays_refused_and_a_read_only_export_is_still_replaced OK")


def _three_clears(folder: str):
    """The Library's Clear as `_run_stores` writes it: the three stores' plans, as one act."""
    writes, afters = [], []
    for mod, fname in _STORES.values():
        w, after = mod.clear_plan(os.path.join(folder, fname))
        writes += w
        afters.append(after)
    return writes, afters


def test_a_clear_whose_last_rename_fails_puts_back_what_it_had_changed():
    """THE ONE STEP LEFT THAT CAN FAIL after another has succeeded is a rename (it allocates
    nothing, so a full disk does not fail it). The marks store's rename fails after the index's and
    the records' files (and every `.bak`) were renamed in: each is put back — bytes, mode and mtime
    — and the sentence says nothing was cleared. If a put-back fails too (the residual window), the
    sentence names the file left changed instead of claiming nothing was."""
    for put_back_fails in (False, True):
        with tempfile.TemporaryDirectory() as tmp:
            paths = _seed(tmp)
            for path in paths.values():
                _clear_bak = path + ".bak"
                _write(_clear_bak, OLD)
                os.chmod(_clear_bak, 0o640)
            before = {f: (_read(os.path.join(tmp, f)), _mode(os.path.join(tmp, f)),
                          os.stat(os.path.join(tmp, f)).st_mtime_ns)
                      for f in os.listdir(tmp) if f.endswith((".json", ".bak"))}
            real, calls = os.replace, []

            def replace(src, dst, _real=real, _calls=calls, _fails=put_back_fails):
                name = os.path.basename(dst)
                _calls.append(name)
                if name == "marks.json" and _calls.count(name) == 1:
                    raise OSError(errno.EBUSY, os.strerror(errno.EBUSY), dst)
                if _fails and name == "library.json" and _calls.count(name) == 2:
                    raise OSError(errno.EROFS, os.strerror(errno.EROFS), dst)
                return _real(src, dst)
            writes, _afters = _three_clears(tmp)
            os.replace = replace
            try:
                exc = _raises(_jsonstore.replace_all, writes, "cleared")
            finally:
                os.replace = real
            assert isinstance(exc, _jsonstore.ActRefused), exc
            after = {f: (_read(os.path.join(tmp, f)), _mode(os.path.join(tmp, f)),
                         os.stat(os.path.join(tmp, f)).st_mtime_ns)
                     for f in os.listdir(tmp) if f.endswith((".json", ".bak"))}
            changed = sorted(f for f in before if after.get(f) != before[f])
            if not put_back_fails:
                assert changed == [], changed
                assert exc.sentence == ("your marks could not be put in place (Resource busy); "
                                        "everything already changed was put back, so nothing "
                                        "was cleared"), exc.sentence
            else:
                assert changed == ["library.json"], changed
                assert exc.sentence == ("your marks could not be put in place (Resource busy), "
                                        "and the library index could not be put back as it "
                                        "was"), exc.sentence
            assert _litter(tmp) == [], _litter(tmp)
    print("test_a_clear_whose_last_rename_fails_puts_back_what_it_had_changed OK")


def test_a_save_refused_for_its_copy_says_what_the_file_is():
    """A store file written by a NEWER version must be copied before this build saves over it;
    when that copy cannot be made the save is refused, and the sentence every notice shows says
    so — not "check permissions" (the folder is writable, the file is fine). ON THE FIRST HEAD OF
    #837: "a copy of your marks could not be written first (…), so nothing was rewritten"."""
    with tempfile.TemporaryDirectory() as tmp:
        cases = (("library.json", library, {"version": library.VERSION + 1, "entries": []},
                  lambda p: library.save(library.empty_index(), p)),
                 ("session_records.json", session_record,
                  {"version": session_record.VERSION + 1, "records": {}},
                  lambda p: session_record.save(session_record.empty_store(), p)),
                 ("marks.json", marks, {"version": marks.VERSION + 1, "recordings": {}},
                  lambda p: marks.save(marks.empty_store(), p)))
        for fname, _mod, newer, save in cases:
            path = os.path.join(tmp, fname)
            _write(path, (json.dumps(newer) + "\n").encode())
            os.mkdir(path + ".bak")                  # where the copy goes, a folder: it fails
            exc = _raises(save, path)
            assert isinstance(exc, _jsonstore.BackupFailed), (fname, exc)
            assert exc.sentence == (f"{fname} there was written by a newer version of Pacer, and "
                                    "a copy of it could not be made first (Is a directory), so "
                                    "nothing was saved over it"), exc.sentence
            assert json.loads(_read(path)) == newer, fname
    print("test_a_save_refused_for_its_copy_says_what_the_file_is OK")


def _three_stores(folder: str):
    """The (path, plan) pairs the Library's Clear hands `replace_stores`, in its order."""
    return [(os.path.join(folder, fname), mod.clear_plan) for mod, fname in _STORES.values()]


def _snapshot(folder: str) -> dict:
    return {f: (_read(os.path.join(folder, f)), _mode(os.path.join(folder, f)),
                os.stat(os.path.join(folder, f)).st_mtime_ns)
            for f in os.listdir(folder) if f.endswith((".json", ".bak"))}


def test_the_three_stores_are_locked_in_order_while_the_act_writes():
    """`replace_stores` (what Library ▸ Clear and Restore… run) takes the three store locks in the
    order given and holds every one while `replace_all` stages and commits — so no other writer
    (another window's mark save, a record form) lands between a store's plan and its write. Without
    the locks the act still passes every other test here; this one sees them from inside."""
    with tempfile.TemporaryDirectory() as tmp:
        _seed(tmp)
        stores = _three_stores(tmp)
        locks = [_jsonstore.lock_path(path) for path, _plan in stores]
        acquired, held = [], []
        real_acquire, real_replace_all = _jsonstore._acquire, _jsonstore.replace_all

        def acquire(lock):
            acquired.append(lock)
            return real_acquire(lock)

        def replace_all(writes, action):
            held.append(set(_jsonstore._held.__dict__.get("locks", set())))
            return real_replace_all(writes, action)
        lines = []
        handler = logging.Handler(logging.WARNING)
        handler.emit = lambda record: lines.append(record.getMessage())
        _jsonstore._log.addHandler(handler)
        _jsonstore._acquire, _jsonstore.replace_all = acquire, replace_all
        try:
            _jsonstore.replace_stores(stores, "cleared")
        finally:
            _jsonstore._acquire, _jsonstore.replace_all = real_acquire, real_replace_all
            _jsonstore._log.removeHandler(handler)
        # …and a successful Clear logs each copy as main's did, at WARNING.
        for line in ("library: backed up the library index before clearing it to library.json.bak",
                     "session records: backed up the session records before clearing them to "
                     "session_records.json.bak",
                     "marks: backed up the marks before clearing them to marks.json.bak"):
            assert line in lines, (line, lines)
        assert acquired == locks, acquired
        assert len(held) == 1 and set(locks) <= held[0], held
        assert not _jsonstore._held.__dict__.get("locks"), "a lock outlived the act"
        assert library.load(stores[0][0])["entries"] == [], "the act did not run"
    print("test_the_three_stores_are_locked_in_order_while_the_act_writes OK")


def test_an_interrupt_between_two_renames_puts_back_what_it_had_changed():
    """An interrupt (here KeyboardInterrupt) lands before the k-th of Clear's six renames, k = 1..5:
    the interrupt propagates, and every store and `.bak` is as it was (bytes, mode, mtime) with no
    temp left beside them. Only a hard crash of the process in that window is not covered."""
    for k in range(1, 6):
        with tempfile.TemporaryDirectory() as tmp:
            paths = _seed(tmp)
            for path in paths.values():
                _write(path + ".bak", OLD)
            before = _snapshot(tmp)
            real, calls = os.replace, [0]

            def replace(src, dst, _real=real, _calls=calls, _k=k):
                _calls[0] += 1
                if _calls[0] == _k:
                    raise KeyboardInterrupt
                return _real(src, dst)
            os.replace = replace
            try:
                _jsonstore.replace_stores(_three_stores(tmp), "cleared")
            except KeyboardInterrupt:
                interrupted = True
            else:
                interrupted = False
            finally:
                os.replace = real
            assert interrupted, f"rename {k}: the interrupt was swallowed"
            after = _snapshot(tmp)
            changed = sorted(f for f in before if after.get(f) != before[f])
            assert changed == [], f"interrupt before rename {k}: {changed} left changed"
            assert _litter(tmp) == [], f"interrupt before rename {k}: {_litter(tmp)}"
    print("test_an_interrupt_between_two_renames_puts_back_what_it_had_changed OK")


def test_a_put_back_that_fails_says_they_were_for_a_plural_store():
    """The residual sentence agrees with the store it names: "your session records could not be
    put back as they were", never "as it was"."""
    with tempfile.TemporaryDirectory() as tmp:
        paths = _seed(tmp)
        real, calls = os.replace, []

        def replace(src, dst, _real=real, _calls=calls):
            name = os.path.basename(dst)
            _calls.append(name)
            if name == "marks.json" and _calls.count(name) == 1:
                raise OSError(errno.EBUSY, os.strerror(errno.EBUSY), dst)
            if name == "session_records.json" and _calls.count(name) == 2:
                raise OSError(errno.EROFS, os.strerror(errno.EROFS), dst)
            return _real(src, dst)
        os.replace = replace
        try:
            exc = _raises(_jsonstore.replace_stores, _three_stores(tmp), "cleared")
        finally:
            os.replace = real
        assert isinstance(exc, _jsonstore.ActRefused), exc
        assert exc.sentence == ("your marks could not be put in place (Resource busy), and your "
                                "session records could not be put back as they were"), exc.sentence
        assert session_record.load(paths["session records"])["records"] == {}, \
            "the records were not left changed: the residual case did not happen"
    print("test_a_put_back_that_fails_says_they_were_for_a_plural_store OK")


if __name__ == "__main__":
    test_a_clear_whose_backup_fails_keeps_the_old_backup_and_wipes_nothing()
    test_a_single_delete_whose_backup_fails_deletes_nothing()
    test_a_restore_whose_swap_copy_fails_replaces_nothing()
    test_a_backup_onto_the_store_itself_or_a_folder_is_refused_and_wipes_nothing()
    test_a_backup_writes_through_a_symlink_and_keeps_its_sources_mode()
    test_a_successful_backup_is_byte_identical_and_its_rotation_unchanged()
    test_an_export_that_fails_part_way_leaves_the_previous_one_whole()
    test_an_export_writes_through_a_symlink()
    test_an_export_into_a_read_only_folder_holding_a_writable_file_saves_in_place()
    test_a_failed_in_place_save_puts_the_old_bytes_back_and_says_only_what_is_true()
    test_an_export_over_a_hard_linked_file_reaches_every_name()
    test_a_successful_export_is_byte_identical_to_a_plain_file_write()
    test_an_export_whose_body_fails_touches_nothing()
    test_a_read_only_backup_stays_refused_and_a_read_only_export_is_still_replaced()
    test_a_clear_whose_last_rename_fails_puts_back_what_it_had_changed()
    test_a_save_refused_for_its_copy_says_what_the_file_is()
    test_the_three_stores_are_locked_in_order_while_the_act_writes()
    test_an_interrupt_between_two_renames_puts_back_what_it_had_changed()
    test_a_put_back_that_fails_says_they_were_for_a_plural_store()
    print("ALL OK")
