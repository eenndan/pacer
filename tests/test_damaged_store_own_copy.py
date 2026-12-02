"""A damaged store file keeps a copy of its own, never the ``.bak`` that Restore… reads.

When a store file could not be read as that store at all (not JSON, not an object, no schema
number, the wrong shape: what ``load`` reads as EMPTY), the next save copied its bytes into
``<file>.bak`` — the slot Clear library (and a saved-tracks delete/rename) fills with the GOOD copy
and Library ▸ Restore… / Saved tracks ▸ Restore… read. Two losses followed, both measured on the
real store functions before this change:

  1. Clear → a damaged ``marks.json`` → the next mark: the damaged bytes overwrote Clear's copy, the
     two cleared marks were in no file, and Restore… brought back only the mark added after.
  2. Three Library rows → a truncated ``library.json`` → the next open: the index was rewritten with
     one row and the three rows survived only as damaged bytes in ``library.json.bak``, which
     Restore… refuses.

Now (library, marks, session records, tracks only — the four whose ``.bak`` a user gesture also
writes) damaged bytes go to ``<file>.damaged.bak``, then ``.damaged.2.bak``, ``.damaged.3.bak``; at
the cap the LAST slot is replaced, so the first copy is never overwritten, and bytes an existing
slot already holds are not copied again. A newer-version file (and the library's copy before a
row-merging migration, and a tracks file with one bad entry) is good bytes and still goes to
``.bak``, as before. Clear library removes every damaged copy of the three stores it clears once its
own copy is written: a damaged copy can hold the very records the user asked to wipe. Restore… is
unchanged and reads only ``.bak``; ``*.bak`` files from older versions are left as they are.

Every test points each store at its own temp folder (the modules' ``_app_support_dir`` seam), on
top of the jail every registration runs under.

Run: QT_QPA_PLATFORM=offscreen python tests/test_damaged_store_own_copy.py
"""
import contextlib
import glob
import json
import os
import sys
import tempfile
from types import SimpleNamespace

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
from PySide6.QtWidgets import QApplication  # noqa: E402

_APP = QApplication.instance() or QApplication([])

from studio import focus, library, marks, session_record, track_db  # noqa: E402
from studio.library_controller import LibraryController  # noqa: E402

_MODS = (library, marks, session_record, focus, track_db)


@contextlib.contextmanager
def _own_stores():
    """Every store in a directory of this test's own; the seams are put back afterwards."""
    saved = [m._app_support_dir for m in _MODS]
    with tempfile.TemporaryDirectory() as d:
        for m in _MODS:
            m._app_support_dir = lambda d=d: d
        try:
            yield d
        finally:
            for m, fn in zip(_MODS, saved, strict=True):
                m._app_support_dir = fn


def _entry(fp: str) -> dict:
    return {"fingerprint": fp, "stem": "GX01" + fp[-4:], "track": "Synthetic circuit",
            "date": "2026-06-01", "lap_count": 12, "best": 47.1, "theoretical": 46.5,
            "verified": True, "degraded": False, "dropout": False, "paths": []}


def _record(notes: str) -> dict:
    rec = session_record.blank_record()
    rec.update({"conditions": "dry", "notes": notes})
    return session_record.stamp_context(rec, _entry("GX0000"))


def _track(name: str, lat: float) -> dict:
    return {"name": name, "centroid": [lat, -0.78], "bbox": None,
            "start": [[lat + 0.001, -0.781], [lat + 0.002, -0.779]], "sectors": []}


def _notes(store: dict) -> list[str]:
    return sorted(m["note"] for fp in store.get("recordings", {}) for m in marks.get(store, fp))


def _truncate(path: str) -> bytes:
    """Cut a store file in half by hand (a crash mid-write, a bad sync) and return the bytes."""
    raw = open(path, "rb").read()
    with open(path, "wb") as f:
        f.write(raw[: len(raw) // 2])
    return raw[: len(raw) // 2]


def _bytes(path: str) -> bytes | None:
    return open(path, "rb").read() if os.path.exists(path) else None


def _damaged(d: str) -> list[str]:
    return sorted(os.path.basename(p) for p in glob.glob(os.path.join(d, "*.damaged*.bak")))


def _ctl() -> LibraryController:
    return LibraryController(SimpleNamespace(), 0)


def test_clear_then_damage_then_restore_brings_back_what_clear_removed():
    """Problem 1: Clear → a damaged marks.json and session_records.json → the next write →
    Restore… On the old code the damaged bytes took Clear's .bak and Restore… brought back only
    what was added after the damage."""
    with _own_stores():
        for fp in ("GX9001", "GX9002"):
            library.upsert_and_save(_entry(fp))
            marks.put_and_save(fp, marks.new_mark("GX01" + fp[-4:], 10.0, note=f"cleared-{fp}"))
            session_record.put_and_save(fp, _record(f"record-{fp}"))
        ctl = _ctl()
        ctl._clear_library()
        cleared = {p: _bytes(p) for p in (marks.backup_path(), session_record.backup_path())}
        bad_marks = _truncate(marks.marks_path())    # the empty store Clear wrote, cut in half
        bad_records = b'{"version": 1, "records": {"GX9003": {"no'
        open(session_record.records_path(), "wb").write(bad_records)
        marks.put_and_save("GX9003", marks.new_mark("GX019003", 5.0, note="after-damage"))
        session_record.put_and_save("GX9003", _record("record-after-damage"))
        for p, before in cleared.items():
            assert _bytes(p) == before, f"the damaged bytes overwrote Clear's copy {p}"
        assert _bytes(marks.marks_path() + ".damaged.bak") == bad_marks
        assert _bytes(session_record.records_path() + ".damaged.bak") == bad_records
        ctl._restore_library()
        got = _notes(marks.load())
        assert got == ["cleared-GX9001", "cleared-GX9002"], \
            f"Restore… did not bring back what Clear removed: {got}"
        recs = sorted(session_record.load()["records"])
        assert recs == ["GX9001", "GX9002"], f"Restore… brought back the wrong records: {recs}"
    print("test_clear_then_damage_then_restore_brings_back_what_clear_removed OK")


def test_a_damaged_library_keeps_its_rows_in_a_file_of_its_own():
    """Problem 2: three rows → library.json truncated → the next open. The damaged bytes (which
    still name the three rows) sit in library.json.damaged.bak; library.json.bak is not written,
    and Restore… with no .bak still refuses, as before."""
    with _own_stores() as d:
        for fp in ("GX9101", "GX9102", "GX9103"):
            library.upsert_and_save(_entry(fp))
        bad = _truncate(library.library_path())
        assert library.unreadable()
        library.upsert_and_save(_entry("GX9104"))                 # what the next open writes
        assert [e["fingerprint"] for e in library.load()["entries"]] == ["GX9104"]
        assert _bytes(library.library_path() + ".damaged.bak") == bad, _damaged(d)
        assert not os.path.exists(library.backup_path()), "the damaged bytes took Restore…'s .bak"
        assert b"GX9101" in bad, "the probe's truncation kept no row to look for"
        assert library.backup_summary() is None
        assert [e["fingerprint"] for e in library.restore()["entries"]] == ["GX9104"]

        # …and with a Clear's copy already in .bak, that copy survives the damage and restores.
        ctl = _ctl()
        ctl._clear_library()
        library.upsert_and_save(_entry("GX9105"))
        _truncate(library.library_path())
        library.upsert_and_save(_entry("GX9106"))
        assert library.backup_summary()["entries"] == 1, "Clear's copy of GX9104 was lost"
        assert [e["fingerprint"] for e in ctl._restore_library()["entries"]] == ["GX9104"]
    print("test_a_damaged_library_keeps_its_rows_in_a_file_of_its_own OK")


def test_two_damage_events_keep_two_numbered_copies_and_the_first_is_never_overwritten():
    """Each damage takes the next slot; identical bytes are not copied twice; at the cap the last
    slot is replaced and the first, oldest copy stays."""
    with _own_stores() as d:
        path = marks.marks_path()
        payloads = [b'{"version": 2, "recor', b"{ not json", b"[]", b'{"version": "x"}']
        slots = [path + ".damaged.bak", path + ".damaged.2.bak", path + ".damaged.3.bak"]
        for n, bad in enumerate(payloads):
            open(path, "wb").write(bad)
            marks.put_and_save("GX9001", marks.new_mark("GX019001", float(n), note=f"n{n}"))
            if n == 1:
                assert _damaged(d) == ["marks.json.damaged.2.bak", "marks.json.damaged.bak"]
                assert [_bytes(s) for s in slots[:2]] == payloads[:2]
                # The same damaged bytes again take no new slot.
                open(path, "wb").write(payloads[1])
                marks.put_and_save("GX9001", marks.new_mark("GX019001", 9.0, note="again"))
                assert len(_damaged(d)) == 2, _damaged(d)
        assert [_bytes(s) for s in slots] == [payloads[0], payloads[1], payloads[3]], \
            "at the cap only the last slot may be replaced"
        assert not os.path.exists(marks.backup_path()), "a damaged store took Restore…'s .bak"
    print("test_two_damage_events_keep_two_numbered_copies_and_the_first_is_never_overwritten OK")


def test_a_newer_version_file_still_goes_to_bak():
    """A file from a newer build is good bytes: it keeps today's slot, still restorable."""
    with _own_stores() as d:
        newer_marks = json.dumps({"version": marks.VERSION + 1, "recordings": {
            "GX9001": {"marks": [marks.new_mark("GX019001", 1.0, note="from-newer")]}}}).encode()
        open(marks.marks_path(), "wb").write(newer_marks)
        marks.put_and_save("GX9002", marks.new_mark("GX019002", 2.0, note="this-build"))
        newer_lib = json.dumps({"version": library.VERSION + 1,
                                "entries": [_entry("GX9001")]}).encode()
        open(library.library_path(), "wb").write(newer_lib)
        library.upsert_and_save(_entry("GX9002"))
        assert _bytes(marks.backup_path()) == newer_marks
        assert _bytes(library.backup_path()) == newer_lib
        assert _damaged(d) == [], _damaged(d)
        # A tracks file with ONE bad entry is mostly good bytes: .bak, and the modal is told so.
        good = {"version": track_db.VERSION, "tracks": [_track("Alpha", 52.0), {"name": 5}]}
        open(track_db.db_path(), "w").write(json.dumps(good))
        assert track_db.backup_pending() == track_db.backup_path()
        track_db.save_track(_track("Bravo", 53.0))
        assert os.path.exists(track_db.backup_path()) and _damaged(d) == []
    print("test_a_newer_version_file_still_goes_to_bak OK")


def test_clear_removes_every_damaged_copy_of_the_three_stores_and_tracks_keep_theirs():
    """After a Clear nothing its confirm does not name survives: a damaged copy may hold the very
    rows, marks and records it wipes. A saved-tracks delete/rename leaves tracks' damaged copy."""
    with _own_stores() as d:
        for p in (library.library_path(), marks.marks_path(), session_record.records_path()):
            for bad in (b"{ one", b"{ two"):
                open(p, "wb").write(bad)
                if p == library.library_path():
                    library.upsert_and_save(_entry("GX9001"))
                elif p == marks.marks_path():
                    marks.put_and_save("GX9001", marks.new_mark("GX019001", 1.0, note="x"))
                else:
                    session_record.put_and_save("GX9001", _record("x"))
        open(track_db.db_path(), "wb").write(b"{ tracks")
        track_db.save_track(_track("Alpha", 52.0))
        track_db.save_track(_track("Bravo", 53.0))
        assert len(_damaged(d)) == 7, _damaged(d)
        _ctl()._clear_library()
        assert _damaged(d) == ["tracks.json.damaged.bak"], _damaged(d)
        for p in (library.backup_path(), marks.backup_path(), session_record.backup_path()):
            assert os.path.exists(p), f"Clear wrote no copy {p}"
        track_db.rename_track("Alpha", "Charlie")
        track_db.remove_track("Bravo")
        assert _damaged(d) == ["tracks.json.damaged.bak"], _damaged(d)
    print("test_clear_removes_every_damaged_copy_of_the_three_stores_and_tracks_keep_theirs OK")


def test_an_older_versions_bak_holding_damaged_bytes_is_left_alone():
    """A .bak an older build's guard filled with damaged bytes is not moved, renamed or rewritten
    by a later damage; Restore… still refuses it, as before."""
    with _own_stores() as d:
        old = b'{"version": 2, "recordings": {"GX90'
        open(marks.backup_path(), "wb").write(old)
        os.utime(marks.backup_path(), (1_700_000_000, 1_700_000_000))
        marks.put_and_save("GX9001", marks.new_mark("GX019001", 1.0, note="live"))
        open(marks.marks_path(), "wb").write(b"{ damaged now")
        marks.put_and_save("GX9002", marks.new_mark("GX019002", 2.0, note="after"))
        assert _bytes(marks.backup_path()) == old
        assert os.path.getmtime(marks.backup_path()) == 1_700_000_000
        assert _damaged(d) == ["marks.json.damaged.bak"]
        assert _notes(marks.restore()) == ["after"], "Restore… took the old damaged .bak"
    print("test_an_older_versions_bak_holding_damaged_bytes_is_left_alone OK")


def test_when_no_damaged_slot_can_be_written_the_bytes_go_to_bak():
    """Review of #804: a directory in the last slot (the first two full) or in all three made the
    copy fail, and the save then overwrote the damaged file — its bytes in no file at all. Such a
    save now keeps them in .bak, as before the slots existed, and ``backup_pending`` says so."""
    with _own_stores():
        path = marks.marks_path()
        for case in ("slot 3 a directory", "all three directories"):
            for p in glob.glob(path + "*"):
                (os.rmdir if os.path.isdir(p) else os.remove)(p)
            slots = _damaged_paths(path)
            if case == "slot 3 a directory":
                open(slots[0], "wb").write(b"{ old one")
                open(slots[1], "wb").write(b"{ old two")
                os.mkdir(slots[2])
            else:
                for s in slots:
                    os.mkdir(s)
            bad = b'{"version": 2, "recordings": {"GXPRECIOUS": {"marks": ['
            open(path, "wb").write(bad)
            marks.save(marks.empty_store(), path)
            assert _bytes(marks.backup_path()) == bad, f"{case}: the damaged bytes are in no file"
            if case == "slot 3 a directory":
                assert [_bytes(s) for s in slots[:2]] == [b"{ old one", b"{ old two"]
        # tracks: the warning names the file really written.
        for s in _damaged_paths(track_db.db_path()):
            os.mkdir(s)
        open(track_db.db_path(), "wb").write(b"{ tracks")
        assert track_db.backup_pending() == track_db.backup_path()
        track_db.save_track(_track("Alpha", 52.0))
        assert _bytes(track_db.backup_path()) == b"{ tracks"
    print("test_when_no_damaged_slot_can_be_written_the_bytes_go_to_bak OK")


def test_a_clear_that_wrote_no_copy_leaves_the_damaged_copies():
    """Review of #804: with the live file gone, Clear writes no .bak, yet it removed the damaged
    copies — the only place those bytes were. Now only a Clear whose own .bak was written does."""
    with _own_stores() as d:
        for p, write in ((marks.marks_path(), lambda: marks.save(marks.empty_store())),
                         (session_record.records_path(),
                          lambda: session_record.save(session_record.empty_store())),
                         (library.library_path(), lambda: library.save(library.empty_index()))):
            open(p, "wb").write(b"{ damaged")
            write()
            os.remove(p)                                       # gone by hand
        before = _damaged(d)
        assert len(before) == 3, before
        _ctl()._clear_library()
        assert _damaged(d) == before, f"a Clear with no copy of its own removed {before}"
    print("test_a_clear_that_wrote_no_copy_leaves_the_damaged_copies OK")


def _damaged_paths(path: str) -> list[str]:
    return [path + ".damaged.bak", path + ".damaged.2.bak", path + ".damaged.3.bak"]


def _run_all():
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()


if __name__ == "__main__":
    _run_all()
    print("\nall damaged-store-own-copy tests passed")
