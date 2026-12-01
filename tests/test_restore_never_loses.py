"""A restore never brings back less than the gesture it undoes.

Three ways a Restore… or a save lost what the user had been told was kept, each measured on the
real store functions driven through the controller callbacks the Library and saved-tracks dialogs
are handed (and, for the record form, the real ``SessionRecordDialog`` offscreen):

A. CLEAR, THEN ONE SINGLE DELETE, THEN RESTORE. Clear library copies the index, the session records
   and the marks to their ``.bak`` slots; deleting one mark (or one record, or forgetting one
   recording) afterwards copied ITS store to the same slot, so Library ▸ Restore… brought back the
   one item just deleted and the cleared ones were gone for good (the swap then made the empty
   store the backup). A single delete now writes its own ``*.delete.bak`` slot; ``*.bak`` is
   Clear's, and a Clear removes the ``*.delete.bak`` copies once its own is written, so nothing
   deleted or forgotten before it survives on disk (its confirm says everything goes). Also held: a second Restore… still undoes the first, the single delete's own copy still
   restores, and an older version's ``*.bak`` is read, and never rewritten, by the new code.

B. RENAME, THEN SAVED-TRACKS RESTORE. A rename re-keys the library, the focus list and the session
   records; its Restore… put back only ``tracks.json``, so one circuit had two names. A restore
   that is provably a rename's undo — one circuit's name differs at the same place AND nothing
   anywhere still sits under the name coming back — now re-keys the other stores through the
   rename's own function, and the open session's name follows. A delete followed by the same
   lines saved under a new name looks the same in the track list but leaves rows under the old
   name, so it re-keys nothing (two Restores return the start state, as on main).

C. SAVING AN EMPTIED RECORD deleted it with no backup, while the Delete button takes one first and
   says so. It now goes through the same ``remove_and_save`` and says the same thing.

Every test points each store at its own temp folder (the modules' ``_app_support_dir`` seam), on
top of the jail every registration runs under.

Run: QT_QPA_PLATFORM=offscreen python tests/test_restore_never_loses.py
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
from PySide6.QtWidgets import QApplication, QComboBox, QLineEdit, QMainWindow  # noqa: E402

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


def _entry(fp: str, track: str = "Synthetic circuit") -> dict:
    return {"fingerprint": fp, "stem": "GX01" + fp[-4:], "track": track, "date": "2026-06-01",
            "lap_count": 12, "best": 47.1, "theoretical": 46.5, "verified": True,
            "degraded": False, "dropout": False, "paths": []}


def _record(notes: str, track: str = "Synthetic circuit") -> dict:
    rec = session_record.blank_record()
    rec.update({"conditions": "dry", "notes": notes})
    return session_record.stamp_context(rec, _entry("GX0000", track))


def _notes(store: dict) -> list[str]:
    """Every mark's note across the marks store, sorted — what the user would see come back."""
    return sorted(m["note"] for fp in store.get("recordings", {})
                  for m in marks.get(store, fp))


def _seed_two_of_each():
    for fp in ("GX9001", "GX9002"):
        library.upsert_and_save(_entry(fp))
        marks.put_and_save(fp, marks.new_mark("GX01" + fp[-4:], 10.0, note=f"cleared-{fp}"))
        session_record.put_and_save(fp, _record(f"record-{fp}"))


def _ctl(win=None) -> LibraryController:
    return LibraryController(win if win is not None else SimpleNamespace(), 0)


# ============================================================ A. Clear's set survives single deletes
def test_restore_after_clear_brings_back_the_cleared_marks_not_a_later_deleted_one():
    """The measured case: 2 marks → Clear library → add 1 mark and delete it → Restore…"""
    with _own_stores():
        _seed_two_of_each()
        ctl = _ctl()
        ctl._clear_library()
        later = marks.new_mark("GX019002", 20.0, note="added-after-clear")
        marks.put_and_save("GX9002", later)
        marks.remove_and_save("GX9002", later["id"])     # the app's single mark delete
        ctl._restore_library()
        got = _notes(marks.load())
        assert got == ["cleared-GX9001", "cleared-GX9002"], \
            f"Restore… did not bring back what Clear removed: {got}"
    print("test_restore_after_clear_brings_back_the_cleared_marks_not_a_later_deleted_one OK")


def test_restore_after_clear_survives_a_record_delete_and_a_forget():
    """Session records and marks share the hazard through the record's Delete and the Library's
    Forget: both are single deletes, and neither may spend the slot Clear filled."""
    with _own_stores():
        _seed_two_of_each()
        ctl = _ctl()
        ctl._clear_library()
        session_record.put_and_save("GX9003", _record("record-after-clear"))
        session_record.remove_and_save("GX9003")          # the form's Delete record
        library.upsert_and_save(_entry("GX9004"))
        session_record.put_and_save("GX9004", _record("forgotten"))
        marks.put_and_save("GX9004", marks.new_mark("GX019004", 5.0, note="forgotten"))
        ctl._forget_recording(_entry("GX9004"))
        ctl._restore_library()
        recs = sorted(session_record.load()["records"])
        assert recs == ["GX9001", "GX9002"], f"Restore… brought back the wrong records: {recs}"
        got = _notes(marks.load())
        assert got == ["cleared-GX9001", "cleared-GX9002"], f"wrong marks came back: {got}"
        rows = sorted(e["fingerprint"] for e in library.load()["entries"])
        assert rows == ["GX9001", "GX9002"], f"wrong library rows came back: {rows}"
    print("test_restore_after_clear_survives_a_record_delete_and_a_forget OK")


def test_a_second_restore_still_undoes_the_first():
    """Restore… is a swap, so pressing it twice puts back exactly what the first one replaced."""
    with _own_stores():
        _seed_two_of_each()
        ctl = _ctl()
        ctl._clear_library()
        keep = marks.new_mark("GX019002", 30.0, note="kept-after-clear")
        marks.put_and_save("GX9002", keep)
        gone = marks.new_mark("GX019002", 31.0, note="deleted-after-clear")
        marks.put_and_save("GX9002", gone)
        marks.remove_and_save("GX9002", gone["id"])
        before = _notes(marks.load())
        ctl._restore_library()
        assert _notes(marks.load()) == ["cleared-GX9001", "cleared-GX9002"]
        ctl._restore_library()
        assert _notes(marks.load()) == before == ["kept-after-clear"], _notes(marks.load())
    print("test_a_second_restore_still_undoes_the_first OK")


def test_a_single_delete_keeps_its_own_copy_and_it_still_restores():
    """The single delete's own backup works as before, in its own slot: the copy holds the store as
    it was before the delete, and ``restore`` on that slot puts the mark back (and is a swap)."""
    with _own_stores():
        _seed_two_of_each()
        m = marks.get(marks.load(), "GX9001")[0]
        marks.remove_and_save("GX9001", m["id"])
        slot = marks.delete_backup_path()
        assert marks.backup_summary(bak=slot)["marks"] == 2
        assert not os.path.exists(marks.backup_path()), "a single delete wrote Clear's slot"
        marks.restore(bak=slot)
        assert _notes(marks.load()) == ["cleared-GX9001", "cleared-GX9002"]
        assert marks.backup_summary(bak=slot)["marks"] == 1, "the restore was not a swap"

        session_record.remove_and_save("GX9001")
        rslot = session_record.delete_backup_path()
        assert sorted(session_record.load(rslot)["records"]) == ["GX9001", "GX9002"]
        assert not os.path.exists(session_record.backup_path())
        session_record.restore(bak=rslot)
        assert sorted(session_record.load()["records"]) == ["GX9001", "GX9002"]
    print("test_a_single_delete_keeps_its_own_copy_and_it_still_restores OK")


def test_an_older_versions_backup_still_restores_and_is_never_rewritten_by_a_delete():
    """Upgrade: a ``marks.json.bak`` / ``session_records.json.bak`` an older build's Clear left is
    read by Restore… exactly as before, and a single delete under the new build leaves its bytes
    alone (it used to overwrite them)."""
    with _own_stores():
        _seed_two_of_each()
        # What an older build's Clear left on disk: the stores copied to *.bak, the live ones empty.
        for mod in (marks, session_record):
            live = mod.marks_path() if mod is marks else mod.records_path()
            with open(live, "rb") as src, open(mod.backup_path(), "wb") as dst:
                dst.write(src.read())
        marks.save(marks.empty_store())
        session_record.save(session_record.empty_store())
        old = {p: open(p, "rb").read() for p in (marks.backup_path(), session_record.backup_path())}

        later = marks.new_mark("GX019002", 20.0, note="added-after-upgrade")
        marks.put_and_save("GX9002", later)
        marks.remove_and_save("GX9002", later["id"])
        session_record.put_and_save("GX9003", _record("after-upgrade"))
        session_record.remove_and_save("GX9003")
        for p, data in old.items():
            assert open(p, "rb").read() == data, f"a single delete rewrote {os.path.basename(p)}"

        _ctl()._restore_library()
        assert _notes(marks.load()) == ["cleared-GX9001", "cleared-GX9002"], _notes(marks.load())
        assert sorted(session_record.load()["records"]) == ["GX9001", "GX9002"]
    print("test_an_older_versions_backup_still_restores_and_is_never_rewritten_by_a_delete OK")


def test_clear_leaves_nothing_of_a_forgotten_or_deleted_item_on_disk():
    """Clear's confirm says every record and mark goes. The single-delete copies go with it once
    Clear's own copy is written: a recording forgotten (or a mark deleted) BEFORE the Clear is in
    no file afterwards, and Restore… still brings back exactly what was live at the Clear."""
    with _own_stores() as d:
        _seed_two_of_each()
        ctl = _ctl()
        ctl._forget_recording(_entry("GX9001"))
        m = marks.get(marks.load(), "GX9002")[0]
        marks.put_and_save("GX9002", marks.new_mark("GX019002", 12.0, note="deleted-before-clear"))
        gone = [x for x in marks.get(marks.load(), "GX9002") if x["note"] == "deleted-before-clear"]
        marks.remove_and_save("GX9002", gone[0]["id"])
        ctl._clear_library()
        holding = {os.path.basename(p) for p in glob.glob(os.path.join(d, "*"))
                   for word in ("GX9001", "deleted-before-clear") if word in open(p).read()}
        assert holding == set(), f"a Clear left forgotten/deleted items on disk in {holding}"
        assert not glob.glob(os.path.join(d, "*.delete.bak")), os.listdir(d)
        ctl._restore_library()
        assert [x["id"] for x in marks.get(marks.load(), "GX9002")] == [m["id"]]
        assert _notes(marks.load()) == ["cleared-GX9002"]
        assert sorted(session_record.load()["records"]) == ["GX9002"]
    print("test_clear_leaves_nothing_of_a_forgotten_or_deleted_item_on_disk OK")


# ============================================================ B. a track restore puts the name back
def _user_track(name: str) -> dict:
    return track_db.make_entry(name, (52.0, -0.78), [[52.001, -0.781], [52.002, -0.779]], [])


def _seed_named(name: str):
    track_db.save_track(_user_track(name))
    library.upsert_and_save(_entry("GX9001", name))
    session_record.put_and_save("GX9001", _record("a record", name))
    item = {"cid": 1, "direction": -1, "enter_frac": 0.10, "exit_frac": 0.16, "median_s": 3.4,
            "iqr_s": 0.4, "n_laps": 12, "time_lost": 0.39, "reason": "apex", "reach": "repeat",
            "fingerprint": "GX9001", "date": "2026-06-01", "lap_total": 560.0, "verified": True,
            "degraded": False, "n_of": 12, "method": "matched", "start_ms": 1780308025700,
            "rotation": -1}
    focus.save({"version": focus.VERSION, "lists": [{"track": name, "items": [item]}]})


def _names_everywhere(win) -> dict:
    return {"tracks": [t["name"] for t in track_db.load()["tracks"]],
            "library": [e["track"] for e in library.load()["entries"]],
            "records": [r.get("track") for r in session_record.load()["records"].values()],
            "focus": [lst["track"] for lst in focus.load().get("lists", [])],
            "session": win.session.track_name}


def test_a_tracks_restore_after_a_rename_puts_the_name_back_everywhere():
    """Rename "My circuit" → "Renamed circuit", then Saved tracks ▸ Restore…: every store and the
    open session say "My circuit" again; a second Restore… re-applies the rename everywhere."""
    with _own_stores():
        _seed_named("My circuit")
        win = SimpleNamespace(session=SimpleNamespace(track_name="My circuit"))
        ctl = _ctl(win)
        ctl._rename_track("My circuit", "Renamed circuit")
        renamed = _names_everywhere(win)
        assert set(sum((v if isinstance(v, list) else [v] for v in renamed.values()), [])) == \
            {"Renamed circuit"}, renamed
        ctl._restore_tracks()
        back = _names_everywhere(win)
        assert back == {"tracks": ["My circuit"], "library": ["My circuit"],
                        "records": ["My circuit"], "focus": ["My circuit"],
                        "session": "My circuit"}, f"the restore split the circuit's name: {back}"
        ctl._restore_tracks()
        assert _names_everywhere(win) == renamed, _names_everywhere(win)
    print("test_a_tracks_restore_after_a_rename_puts_the_name_back_everywhere OK")


def test_a_tracks_restore_that_is_not_a_rename_touches_only_the_track_list():
    """A delete's Restore… brings the circuit back and re-keys nothing: the other stores never
    moved when it was deleted (deletes are deliberately not cascaded)."""
    with _own_stores():
        _seed_named("My circuit")
        track_db.save_track(_user_track("Other circuit") | {"centroid": [10.0, 10.0],
                                                              "start": [[10.0, 10.0],
                                                                        [10.001, 10.001]]})
        win = SimpleNamespace(session=SimpleNamespace(track_name="My circuit"))
        ctl = _ctl(win)
        ctl._delete_track("Other circuit")
        before = _names_everywhere(win)
        ctl._restore_tracks()
        after = _names_everywhere(win)
        assert after["tracks"] == ["My circuit", "Other circuit"], after
        assert {k: v for k, v in after.items() if k != "tracks"} == \
            {k: v for k, v in before.items() if k != "tracks"}, (before, after)
    print("test_a_tracks_restore_that_is_not_a_rename_touches_only_the_track_list OK")


def test_a_restore_after_delete_and_resave_under_a_new_name_re_keys_nothing():
    """Not a rename: circuit P (row GX9001) is deleted, the same lines saved as Q (row GX9002),
    then Restore… twice. The lists differ by one name at one place, as after a rename — but
    GX9001 still sits under P, which a rename would have moved. Two Restores return the start."""
    with _own_stores():
        track_db.save_track(_user_track("P"))
        library.upsert_and_save(_entry("GX9001", "P"))
        win = SimpleNamespace(session=SimpleNamespace(track_name="P"))
        ctl = _ctl(win)
        ctl._delete_track("P")
        track_db.save_track(_user_track("Q"))
        library.upsert_and_save(_entry("GX9002", "Q"))
        start = _names_everywhere(win)
        ctl._restore_tracks()
        once = _names_everywhere(win)
        assert once["library"] == ["P", "Q"] and once["tracks"] == ["P"], \
            f"the restore relabelled another circuit's session: {once}"
        ctl._restore_tracks()
        assert _names_everywhere(win) == start, (start, _names_everywhere(win))
    print("test_a_restore_after_delete_and_resave_under_a_new_name_re_keys_nothing OK")


# ============================================================ C. an emptied save is a delete
class _Win(QMainWindow):
    """The record editor's parent: a real widget (the dialog is parented to it) with a status bar."""


def _empty_every_field_and_save(dlg):
    for w in dlg.findChildren(QLineEdit):
        w.clear()
    dlg.notes.clear()
    dlg.conditions.setCurrentIndex(max(0, dlg.conditions.findData("")))
    for w in dlg.findChildren(QComboBox):
        assert w is dlg.conditions or w is dlg.unit, f"an unexpected field: {w!r}"
    dlg.save_btn.click()
    return dlg.result()


def test_saving_an_emptied_record_takes_the_same_backup_as_delete():
    from studio import session_record_dialog as srd
    with _own_stores() as d:
        session_record.put_and_save("GX9001", _record("typed by hand"))
        win = _Win()
        ctl = _ctl(win)
        orig = srd.SessionRecordDialog.exec
        srd.SessionRecordDialog.exec = _empty_every_field_and_save
        try:
            ctl._edit_session_record(_entry("GX9001"))
        finally:
            srd.SessionRecordDialog.exec = orig
        assert session_record.load()["records"] == {}, "the emptied record was not removed"
        kept = {os.path.basename(p): sorted(json.load(open(p)).get("records", {}))
                for p in glob.glob(os.path.join(d, "session_records.json*.bak"))}
        assert "GX9001" in sum(kept.values(), []), f"the emptied save took no backup: {kept}"
        assert kept == {"session_records.json.delete.bak": ["GX9001"]}, kept
        said = win.statusBar().currentMessage()
        assert said == ctl._RECORD_DELETED, f"the save did not say what Delete says: {said!r}"
        win.deleteLater()
        _APP.processEvents()
    print("test_saving_an_emptied_record_takes_the_same_backup_as_delete OK")


def _run_all():
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()


if __name__ == "__main__":
    _run_all()
    print("\nall restore-never-loses tests passed")
