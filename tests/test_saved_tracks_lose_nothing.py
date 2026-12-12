"""The saved tracks get #837's care: an act whose copy fails does not happen, a damaged copy never
leaves a stump, and a rescue says it replaced an earlier copy when it did.

WHY THESE TESTS. #837 made the Library's copies unable to lose what was there and left the saved
tracks (`studio/track_db.py`) alone. Measured on its merge (a41c083d) with the disk "filling"
part-way through a write (injected, as in test_a_failed_write_loses_nothing — no disk is filled):

  * DELETE, RENAME, RESTORE and a SAVE over a partly readable `tracks.json` copied the file first
    with `shutil.copy2`, in place, and went ahead whatever happened: the `.bak` (the copy an
    earlier delete left, Restore…'s only source) became a 16-byte stump, or — the `.bak` read-only,
    or a hard link of the store — stayed as it was while the circuit was deleted, so Restore…
    brought back an OLDER list. A failed restore left a `.swap` stump and replaced the list anyway.
  * A save over an UNREADABLE `tracks.json` whose damaged copy failed wrote stumps into the damaged
    slot AND the `.bak`, then saved over the damaged file: its bytes in no file whole.
  * `_jsonstore.keep_damaged` (every store's damaged copy) wrote with `copy2` in place too: from
    the fourth damaged file on, a failing copy left a stump over the third slot's earlier copy; its
    fallback (no slot writable) left one over the `.bak` a Clear or a delete filled.
  * From the fourth damaged file on the rescue REPLACES the third slot's copy, and the warning
    still said "Nothing was thrown away". The helper now returns whether it displaced a copy
    (`_jsonstore.Kept`), and the words follow it (`track_db.rescue_words`).

Kept from #837, per door: a read-only copy slot refuses (as `copy2` did); a symlinked one is
written through; a copy keeps its source's mode and times; a copy onto the store itself refuses;
no fsync. A successful act is byte-, mode- and rotation-identical to a41c083d.

Qt-free. Every store points at its own temp folder.
Run: python tests/test_saved_tracks_lose_nothing.py
"""
import errno
import json
import os
import shutil
import stat
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ["PACER_NO_MEDIA"] = "1"

from test_a_failed_write_loses_nothing import _disk_fills_after, _umask  # noqa: E402

from studio import _jsonstore, library, track_db  # noqa: E402


def _entry(name: str, lat: float) -> dict:
    return track_db.make_entry(name, (lat, -0.78), [[lat, -0.781], [lat + 0.0001, -0.78]], [])


def _db(*names: str) -> bytes:
    return _jsonstore.json_bytes({"version": track_db.VERSION,
                                  "tracks": [_entry(n, 50 + i) for i, n in enumerate(names)]})


OLD = _db("Zulu")           # the good copy an earlier delete left: Restore…'s only source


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


def _raises(fn, *args):
    try:
        fn(*args)
    except OSError as exc:
        return exc
    return None


def _partly_readable(path: str, *names: str) -> None:
    """A tracks file with one entry this build cannot read: the save copies it to `.bak` first."""
    raw = json.loads(_db(*names))
    raw["tracks"].append({"name": 5})
    _write(path, (json.dumps(raw) + "\n").encode())


# The four acts that copy the file before they change it: (name, set up, act, copy slot, the words).
def _acts():
    def plain(p):
        _write(p, _db("Alpha", "Bravo"))
        _write(p + ".bak", OLD)

    return [
        ("delete", plain, lambda p: track_db.remove_track("Alpha", p), ".bak", "nothing was deleted"),
        ("rename", plain, lambda p: track_db.rename_track("Alpha", "Charlie", p), ".bak",
         "nothing was renamed"),
        ("restore", plain, track_db.restore, ".swap", "nothing was restored"),
        ("save over a partly readable file",
         lambda p: (_partly_readable(p, "Alpha"), _write(p + ".bak", OLD)),
         lambda p: track_db.save_track(_entry("Delta", 60.0), p), ".bak",
         "so the track was not saved"),
    ]


# ================================================================ (a) a copy that fails
def test_a_track_act_whose_copy_fails_part_way_does_nothing():
    """The disk fills while the act copies the file: the copy already in that slot is
    byte-identical, the store is not changed, and the act raises `BackupFailed` whose words say
    nothing was done. ON a41c083d the `.bak` is a 16-byte stump (a restore leaves a `.swap` one)
    and every act goes ahead."""
    for name, setup, act, slot, words in _acts():
        with tempfile.TemporaryDirectory() as tmp:
            p = os.path.join(tmp, "tracks.json")
            setup(p)
            if slot == ".swap":
                _write(p + slot, OLD)            # a swap left by a crash: still never a stump
            live, held = _read(p), _read(p + slot)
            with _disk_fills_after(16):
                exc = _raises(act, p)
            assert _read(p + slot) == held, f"{name}: the copy in {slot} is now {len(_read(p + slot))} B"
            assert _read(p) == live, f"{name}: went ahead with no copy kept"
            assert isinstance(exc, _jsonstore.BackupFailed), (name, exc)
            assert exc.errno == errno.ENOSPC and words in exc.sentence, (name, exc.sentence)
            # The file that could not be written, its folder, and the way out.
            assert exc.sentence.startswith(f"tracks.json{slot} in {tmp} could not be written "
                                           "(No space left on device), so "), exc.sentence
            assert exc.sentence.endswith("Free some disk space and try again."), exc.sentence
            assert _litter(tmp) == ([] if slot == ".bak" else ["tracks.json.swap"]), _litter(tmp)
    print("test_a_track_act_whose_copy_fails_part_way_does_nothing OK")


def test_a_read_only_or_self_linked_copy_slot_refuses_the_act():
    """A `.bak` its owner made read-only (0444) is refused as `copy2` refused it — but the act now
    stops: ON a41c083d the circuit was deleted and the `.bak` kept the older list, so Restore…
    brought that back without the deleted circuit. A `.bak` that is a hard link of the store is
    the copy's own source: refused before anything is opened (ON a41c083d: logged, and the act
    went ahead)."""
    for name, setup, act, slot, words in _acts():
        if slot != ".bak":
            continue
        with tempfile.TemporaryDirectory() as tmp:
            p = os.path.join(tmp, "tracks.json")
            setup(p)
            os.chmod(p + ".bak", 0o444)
            live = _read(p)
            exc = _raises(act, p)
            assert isinstance(exc, _jsonstore.BackupFailed) and exc.errno == errno.EACCES, \
                (name, exc)
            assert words in exc.sentence, (name, exc.sentence)
            assert exc.sentence.startswith(f"tracks.json.bak in {tmp} could not be written "
                                           "(Permission denied)"), exc.sentence
            assert exc.sentence.endswith("Make that file writable, or move it out of that "
                                         "folder, and try again."), exc.sentence
            assert _read(p) == live and _read(p + ".bak") == OLD and _mode(p + ".bak") == 0o444
            os.chmod(p + ".bak", 0o644)
            os.remove(p + ".bak")
            os.link(p, p + ".bak")
            exc = _raises(act, p)
            assert isinstance(exc, _jsonstore.BackupFailed), (name, exc)
            assert isinstance(exc.__cause__, shutil.SameFileError), (name, exc.__cause__)
            assert "its backup slot is the file itself" in exc.sentence, exc.sentence
            assert exc.sentence.endswith("That file is another name for the saved-tracks file "
                                         "itself: move it out of that folder and try "
                                         "again."), exc.sentence
            assert _read(p) == live, name
    print("test_a_read_only_or_self_linked_copy_slot_refuses_the_act OK")


def test_a_track_copy_writes_through_a_symlink_and_keeps_its_sources_mode():
    """A `.bak` that is a symlink is written through (the link stays, its target gets the copy);
    the copy has the store's mode and mtime whatever the umask, as `copy2` gave it. (Passes on
    a41c083d: the guard that the shared writer keeps both.)"""
    with tempfile.TemporaryDirectory() as tmp:
        p = os.path.join(tmp, "tracks.json")
        _write(p, _db("Alpha", "Bravo"))
        elsewhere = os.path.join(tmp, "elsewhere.json")
        _write(elsewhere, OLD)
        os.symlink(elsewhere, p + ".bak")
        live = _read(p)
        track_db.remove_track("Alpha", p)
        assert os.path.islink(p + ".bak") and _read(elsewhere) == live
    for mask, mode in ((0o022, 0o600), (0o077, 0o644)):
        with _umask(mask), tempfile.TemporaryDirectory() as tmp:
            p = os.path.join(tmp, "tracks.json")
            _write(p, _db("Alpha", "Bravo"))
            os.chmod(p, mode)
            os.utime(p, ns=(1_600_000_000_000_000_000, 1_600_000_000_000_000_000))
            track_db.rename_track("Alpha", "Charlie", p)
            assert _mode(p + ".bak") == mode, (oct(mask), oct(_mode(p + ".bak")))
            assert os.stat(p + ".bak").st_mtime_ns == 1_600_000_000_000_000_000
    print("test_a_track_copy_writes_through_a_symlink_and_keeps_its_sources_mode OK")


def test_a_successful_track_act_is_byte_identical_and_its_rotation_unchanged():
    """A delete leaves `.bak` = the file before it; a rename the same; a restore swaps (the list it
    replaced becomes `.bak`, no `.swap` left); a save over a partly readable file keeps it in
    `.bak`. (Passes on a41c083d: success is what it was.)"""
    with tempfile.TemporaryDirectory() as tmp:
        p = os.path.join(tmp, "tracks.json")
        _write(p, _db("Alpha", "Bravo", "Croft"))
        before = _read(p)
        track_db.remove_track("Alpha", p)
        assert _read(p + ".bak") == before
        after_delete = _read(p)
        track_db.rename_track("Bravo", "Brands", p)
        assert _read(p + ".bak") == after_delete
        renamed = _read(p)
        track_db.restore(p)
        assert _read(p + ".bak") == renamed and [e["name"] for e in track_db.load(p)["tracks"]] \
            == ["Bravo", "Croft"]
        _partly_readable(p, "Alpha")
        partly = _read(p)
        track_db.save_track(_entry("Delta", 60.0), p)
        assert _read(p + ".bak") == partly
        assert _litter(tmp) == [], _litter(tmp)
    print("test_a_successful_track_act_is_byte_identical_and_its_rotation_unchanged OK")


# ================================================================ damaged copies
def _fill_slots(p: str, tags: str) -> None:
    """Save over one damaged file per tag, so the damaged slots fill in order."""
    for tag in tags:
        _write(p, b"{ damaged " + tag.encode())
        track_db.save_track(_entry(f"T{tag}", 51.0), p)


def test_a_damaged_copy_that_fails_part_way_leaves_every_copy_and_saves_nothing():
    """Three damaged files kept (A, B, C); the fourth (D) is copied over the third slot as the
    disk fills: C's copy is byte-identical, the `.bak` too, and the save is refused — the damaged
    file is not saved over. ON a41c083d the third slot and the `.bak` are 16-byte stumps and the
    save goes ahead, so D's bytes are in no file whole."""
    with tempfile.TemporaryDirectory() as tmp:
        p = os.path.join(tmp, "tracks.json")
        _fill_slots(p, "ABC")
        _write(p + ".bak", OLD)
        slots = _jsonstore.damaged_paths(p)
        held = [_read(s) for s in slots]
        _write(p, b"{ damaged D")
        with _disk_fills_after(16):
            exc = _raises(track_db.save_track, _entry("TD", 51.0), p)
        assert [_read(s) for s in slots] == held, "an earlier damaged copy is now a stump"
        assert _read(p + ".bak") == OLD, f"the .bak is now {len(_read(p + '.bak'))} B"
        assert _read(p) == b"{ damaged D", "saved over a damaged file kept in no file"
        assert isinstance(exc, _jsonstore.BackupFailed), exc
        # Every copy failed; the last one tried — the fallback, tracks.json.bak — is the one named.
        assert exc.sentence == (f"tracks.json.bak in {tmp} could not be written (No space left on "
                                "device), so the track was not saved: tracks.json could not be "
                                "read, and Pacer copies it there before saving over it. Free some "
                                "disk space and try again."), exc.sentence
        assert _litter(tmp) == [], _litter(tmp)
    print("test_a_damaged_copy_that_fails_part_way_leaves_every_copy_and_saves_nothing OK")


def test_keep_damaged_fallback_never_leaves_a_stump_over_the_bak():
    """No damaged slot can take the bytes (the first two full, a folder in the third), so
    `keep_damaged` falls back to the `.bak` a Clear filled — and the disk fills during that copy.
    The `.bak` is byte-identical and the helper says nothing was kept (None); the Library's save
    stays best-effort and goes on, as before. ON a41c083d the `.bak` — the Clear's copy, Restore…'s
    only source — is a 16-byte stump."""
    with tempfile.TemporaryDirectory() as tmp:
        p = os.path.join(tmp, "library.json")
        slots = _jsonstore.damaged_paths(p)
        _write(slots[0], b"{ one")
        _write(slots[1], b"{ two")
        os.mkdir(slots[2])
        good = _jsonstore.json_bytes({"version": library.VERSION, "entries": []})
        _write(p + ".bak", good)
        _write(p, b"{ damaged library")
        with _disk_fills_after(16):
            kept = _jsonstore.keep_damaged(p, "library")
        assert kept is None, kept
        assert _read(p + ".bak") == good, f"the .bak is now {len(_read(p + '.bak'))} B"
        with _disk_fills_after(16):
            library.save(library.empty_index(), p)
        assert _read(p + ".bak") == good, "library.save left a stump over the Clear's copy"
        assert _litter(tmp) == [], _litter(tmp)
    print("test_keep_damaged_fallback_never_leaves_a_stump_over_the_bak OK")


def test_keep_damaged_returns_whether_it_displaced_a_copy():
    """The helper RETURNS whether an earlier copy went (`Kept.displaced`), so no sentence has to
    re-derive it: the first three damaged files displace nothing; the fourth and fifth replace the
    third slot's copy; the same bytes again replace nothing; the fallback replaces the `.bak`'s
    copy when it held other bytes and nothing when it held none. A read-only third slot is not
    written (`copy_file` refuses it), so `damaged_slot` and `backup_pending` name the `.bak` the
    copy really goes to. ON a41c083d `keep_damaged` returns a bare path (no `.displaced`)."""
    with tempfile.TemporaryDirectory() as tmp:
        p = os.path.join(tmp, "marks.json")
        slots = _jsonstore.damaged_paths(p)
        seen = []
        for tag in "ABCDE":
            _write(p, b"{ damaged " + tag.encode())
            seen.append(_jsonstore.keep_damaged(p, "marks"))
        assert [(os.path.basename(k.path), k.displaced) for k in seen] == [
            ("marks.json.damaged.bak", False), ("marks.json.damaged.2.bak", False),
            ("marks.json.damaged.3.bak", False), ("marks.json.damaged.3.bak", True),
            ("marks.json.damaged.3.bak", True)], seen
        assert [_read(s)[-1:] for s in slots] == [b"A", b"B", b"E"]
        assert _jsonstore.keep_damaged(p, "marks") == _jsonstore.Kept(slots[2], False)
        os.remove(slots[2])
        os.mkdir(slots[2])
        _write(p, b"{ damaged F")
        assert _jsonstore.keep_damaged(p, "marks") == _jsonstore.Kept(p + ".bak", False)
        _write(p, b"{ damaged G")
        assert _jsonstore.keep_damaged(p, "marks") == _jsonstore.Kept(p + ".bak", True)
    with tempfile.TemporaryDirectory() as tmp:
        p = os.path.join(tmp, "tracks.json")
        _fill_slots(p, "ABC")
        os.chmod(_jsonstore.damaged_paths(p)[2], 0o444)
        _write(p, b"{ damaged D")
        assert _jsonstore.damaged_slot(p) is None
        assert track_db.backup_pending(p) == p + ".bak"
        rescued = []
        track_db.save_track(_entry("TD", 51.0), p, rescued=rescued)
        assert rescued == [_jsonstore.Kept(p + ".bak", False)], rescued
        assert _read(p + ".bak") == b"{ damaged D"
        assert _read(_jsonstore.damaged_paths(p)[2]) == b"{ damaged C"
    print("test_keep_damaged_returns_whether_it_displaced_a_copy OK")


# ================================================================ (c) the words
def test_the_rescue_words_are_true_from_the_fourth_damaged_file_on():
    """Five damaged files saved over in a row: the first three rescues displace nothing and say
    "Nothing was thrown away"; the fourth and fifth replace the third slot's copy and say so — the
    earlier copy in that file replaced by this one, the two oldest kept — and never claim nothing
    was thrown away. ON a41c083d there is no way to know (the save hands back nothing, and the
    warning's words were fixed): tests/test_saved_tracks_say_so.py shows the false sentence."""
    with tempfile.TemporaryDirectory() as tmp:
        p = os.path.join(tmp, "tracks.json")
        said = []
        for tag in "ABCDE":
            _write(p, b"{ damaged " + tag.encode())
            rescued = []
            track_db.save_track(_entry(f"T{tag}", 51.0), p, rescued=rescued)
            assert len(rescued) == 1, rescued
            said.append((os.path.basename(rescued[0].path), rescued[0].displaced,
                         track_db.rescue_words(rescued[0])))
        nothing = "Nothing was thrown away: the file as it was before this save is kept beside it."
        replaced = ("The file as it was before this save is kept beside it, and the earlier copy "
                    "in that file was replaced by this one; the two oldest copies are kept.")
        assert said == [("tracks.json.damaged.bak", False, nothing),
                        ("tracks.json.damaged.2.bak", False, nothing),
                        ("tracks.json.damaged.3.bak", False, nothing),
                        ("tracks.json.damaged.3.bak", True, replaced),
                        ("tracks.json.damaged.3.bak", True, replaced)], said
    print("test_the_rescue_words_are_true_from_the_fourth_damaged_file_on OK")


def test_a_partly_readable_save_after_a_delete_says_it_replaced_the_bak():
    """The partly readable case writes `tracks.json.bak`, overwritten each time: after a delete
    that `.bak` holds the deleted circuit — its only copy — and the save replaces it (the slot
    policy, unchanged here). The words say the earlier copy in that file was replaced, never
    "Nothing was thrown away"; a `.bak` already holding these very bytes is displaced by nothing.
    ON a41c083d the warning said "Nothing was thrown away" and Alpha was in no file."""
    with tempfile.TemporaryDirectory() as tmp:
        p = os.path.join(tmp, "tracks.json")
        track_db.save({"version": 1, "tracks": [_entry("Alpha", 51), _entry("Bravo", 52)]}, p)
        track_db.remove_track("Alpha", p)
        _partly_readable(p, "Bravo")
        rescued = []
        track_db.save_track(_entry("Charlie", 53), p, rescued=rescued)
        assert rescued == [_jsonstore.Kept(p + ".bak", True)], rescued
        assert track_db.rescue_words(rescued[0]) == (
            "The file as it was before this save is kept beside it, and the earlier copy in that "
            "file was replaced by this one."), track_db.rescue_words(rescued[0])
        _partly_readable(p, "Bravo")
        _write(p + ".bak", _read(p))
        rescued = []
        track_db.save_track(_entry("Delta", 54), p, rescued=rescued)
        assert rescued == [_jsonstore.Kept(p + ".bak", False)], rescued
        rescued = []
        track_db.save_track(_entry("Echo", 55), p, rescued=rescued)
        assert rescued == [], "a healthy file reported a rescue"
    print("test_a_partly_readable_save_after_a_delete_says_it_replaced_the_bak OK")


# ================================================================ review of #839
def _all_bytes(folder: str) -> set[bytes]:
    return {_read(os.path.join(folder, f)) for f in os.listdir(folder)
            if os.path.isfile(os.path.join(folder, f)) and not f.startswith(".")}


def test_restore_is_the_way_out_of_a_damaged_store_even_with_a_locked_bak():
    """Restore… copies the live file to `.swap` first; that IS the copy, so the save it performs
    must not demand a second one into the very `.bak` it is about to replace. Three shapes from
    the review — a partly readable store with a read-only `.bak`; a partly readable store whose
    `.bak` is a hard link of it; an unreadable store with a read-only `.bak` and no usable damaged
    slot: each restore goes ahead, the restored list is the store, the old live bytes are the
    `.bak` (through `.swap`), no `.swap` is left, and every byte that existed before is in some
    file after — as on a41c083d. ON THE FIRST HEAD OF #839 each was refused ("…so nothing was
    saved over it"), and Restore…, the way out of a damaged store, was blocked."""
    for case in ("partly readable, .bak 0444", "partly readable, .bak a hard link",
                 "unreadable, .bak 0444, no damaged slot"):
        with tempfile.TemporaryDirectory() as tmp:
            p = os.path.join(tmp, "tracks.json")
            if case.startswith("partly"):
                _partly_readable(p, "Alpha")
            else:
                _write(p, b'{"version": 1, "tracks": [ broken')
                for s in _jsonstore.damaged_paths(p):
                    os.mkdir(s)
            if case.endswith("hard link"):
                os.link(p, p + ".bak")
                restored = track_db.load(p)
            else:
                _write(p + ".bak", OLD)
                os.chmod(p + ".bak", 0o444)
                restored = track_db.load(p + ".bak")
            live = _read(p)
            before = _all_bytes(tmp)
            try:
                track_db.restore(p)
            except OSError as exc:
                raise AssertionError(f"{case}: Restore… was refused: "
                                     f"{getattr(exc, 'sentence', exc)}") from exc
            assert track_db.load(p) == restored, case
            assert _read(p + ".bak") == live, f"{case}: the replaced list is not the .bak"
            assert not os.path.exists(p + ".swap"), case
            after = _all_bytes(tmp)
            lost = [b[:40] for b in before if b not in after]
            assert lost == [], f"{case}: bytes in no file after the restore: {lost}"
    print("test_restore_is_the_way_out_of_a_damaged_store_even_with_a_locked_bak OK")


def test_a_restore_whose_store_write_fails_leaves_no_swap_and_the_store_as_it_was():
    """The `.swap` copy is made, then the store's own write fails: the restore raises, the store
    and the `.bak` are byte-identical, and the `.swap` — a copy of a store that never changed — is
    removed. (The review's surviving mutant: dropping that removal left `tracks.json.swap`.)"""
    with tempfile.TemporaryDirectory() as tmp:
        p = os.path.join(tmp, "tracks.json")
        _write(p, _db("Alpha", "Bravo"))
        _write(p + ".bak", OLD)
        live = _read(p)
        real = _jsonstore.write_json

        def full(path, obj):
            raise OSError(errno.ENOSPC, os.strerror(errno.ENOSPC), path)
        _jsonstore.write_json = full
        try:
            exc = _raises(track_db.restore, p)
        finally:
            _jsonstore.write_json = real
        assert exc is not None and exc.errno == errno.ENOSPC, exc
        assert _read(p) == live and _read(p + ".bak") == OLD
        assert _litter(tmp) == [], f"the restore's copy was left behind: {_litter(tmp)}"
    print("test_a_restore_whose_store_write_fails_leaves_no_swap_and_the_store_as_it_was OK")


def test_the_words_name_only_the_older_copies_that_are_there():
    """The fourth damaged file replaces the third slot's copy; the words count the earlier slots
    that really hold a readable copy (`Kept.older`): two → "the two oldest copies are kept", one
    (a folder in the first slot, or an unreadable file) → "the older copy is kept", none → nothing
    about older copies. ON THE FIRST HEAD OF #839 every case said "the two oldest copies are
    kept"."""
    nothing_older = ("The file as it was before this save is kept beside it, and the earlier copy "
                     "in that file was replaced by this one.")
    for case, older, ending in (("both readable", 2, "; the two oldest copies are kept."),
                                ("a folder in slot 1", 1, "; the older copy is kept."),
                                ("slot 1 unreadable", 1, "; the older copy is kept."),
                                ("folders in slots 1 and 2", 0, ".")):
        with tempfile.TemporaryDirectory() as tmp:
            p = os.path.join(tmp, "tracks.json")
            one, two, three = _jsonstore.damaged_paths(p)
            if case == "both readable" or case == "slot 1 unreadable":
                _write(one, b"{ one")
            else:
                os.mkdir(one)
            if case == "folders in slots 1 and 2":
                os.mkdir(two)
            else:
                _write(two, b"{ two")
            _write(three, b"{ three")
            if case == "slot 1 unreadable":
                os.chmod(one, 0o000)
            _write(p, b"{ damaged four")
            rescued = []
            try:
                track_db.save_track(_entry("T4", 51.0), p, rescued=rescued)
            finally:
                if os.path.isfile(one):
                    os.chmod(one, 0o644)
            assert rescued == [_jsonstore.Kept(three, True, older)], (case, rescued)
            words = track_db.rescue_words(rescued[0])
            assert words == nothing_older[:-1] + ending, (case, words)
            assert _read(three) == b"{ damaged four", case
    print("test_the_words_name_only_the_older_copies_that_are_there OK")


if __name__ == "__main__":
    test_a_track_act_whose_copy_fails_part_way_does_nothing()
    test_a_read_only_or_self_linked_copy_slot_refuses_the_act()
    test_a_track_copy_writes_through_a_symlink_and_keeps_its_sources_mode()
    test_a_successful_track_act_is_byte_identical_and_its_rotation_unchanged()
    test_a_damaged_copy_that_fails_part_way_leaves_every_copy_and_saves_nothing()
    test_keep_damaged_fallback_never_leaves_a_stump_over_the_bak()
    test_keep_damaged_returns_whether_it_displaced_a_copy()
    test_the_rescue_words_are_true_from_the_fourth_damaged_file_on()
    test_a_partly_readable_save_after_a_delete_says_it_replaced_the_bak()
    test_restore_is_the_way_out_of_a_damaged_store_even_with_a_locked_bak()
    test_a_restore_whose_store_write_fails_leaves_no_swap_and_the_store_as_it_was()
    test_the_words_name_only_the_older_copies_that_are_there()
    print("ALL OK")
