"""One Library row per recording, even when two recordings share a GoPro name (cool/one-row-per-recording).

WHY. `library.identity` took two files with the same GoPro name as ONE recording whenever their first
GPS fixes were within 12 h, on any track. Measured on the real window with two synthetic
`GX019001.MP4` recordings 5 h apart: the second open overwrote the first's row — its 44.963 left the
Library and the PB chart and the header said 1 session; a faster second recording's "New personal
best" was never announced; on another circuit the first track was left with no rows; and the first
recording's mark and session record were shown on the second. The 12 h window exists for one
reason only: a LATER chapter opened alone starts up to a whole recording after chapter 1.

RULING (CTO default, reversible by the owner): one Library row per recording, by CHAPTER ORDER —
one recording's chapter N never starts before its chapter M < N. Comparing the chapter this open's
first kept fix lies in with the one the stored row's paths start with: an open that is not a later
chapter cannot be preceded by the row (beyond `_START_SLACK_MS`, 60 s), and an open that is not an
earlier chapter cannot be followed by it (beyond its last fix + `_END_SLACK_MS`, 10 min); otherwise
the open is another outing and gets its own `@date` key, as a >12 h one always has. Entries that
cannot say what they measured, names with no chapter order, and rows with no clock behave as
before. No key format changes; no stored key is rewritten.

Pinned here (synthetic entries shaped like `Session.library_entry`, plus one measured synthetic
recording through the real loader):
  a. same track, +5 h, slower: two rows, both bests in the PB chart;
  b. another circuit, +5 h: the first track keeps its row;
  c. +13 h: two rows (unchanged);
  d. the same file re-opened: one row;
  e. chapters 1–2 then 1–3: one row;
  f. +5 h, faster: a first open under its own key, standing "beat" over the first;
  - a later chapter opened alone within 12 h: one row — and, after a split, its own recording's,
    even a 3 h recording's last chapter that starts nearer the other recording (review of #805);
  - the mirror: a row from chapter 2 alone, then a chapter-1 open that starts after it: two rows;
  - the slacks: 60 s before the row's start, 10 min after the open's last fix;
  - a chapter 1 that is not video (skipped), either before or after the row was written: one row;
  - a third same-name outing on the same day: `@date~2`, and each re-open finds its own row;
  - the upgrade: a row an older build merged stays with the recording it last measured.

Run: python tests/test_one_row_per_recording.py
"""
import datetime as dt
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")

from studio import library  # noqa: E402

DAY = "2026-06-01"
T0 = 1780308025700           # X's first kept fix (the synthetic demo recording, 1 Jun 2026)
H, MIN = 3600 * 1000, 60 * 1000
SPAN = 694 * 1000            # how long one 14-lap synthetic recording measures, first to last fix
TRACK = "Synthetic demo circuit"


def _open(start, best=44.963, chapters=("GX019001.MP4",), first=None, folder="/x", track=TRACK,
          date=DAY, span=SPAN, fp="GX9001", laps=14):
    """An entry as `Session.library_entry` builds it: `first` is the chapter file its first KEPT fix
    lies in (default: the first one opened), `end_ms` its last fix."""
    return {"fingerprint": fp, "stem": chapters[0][:-4], "track": track, "date": date,
            "start_ms": start, "end_ms": start + span, "start_chapter": first or chapters[0],
            "lap_count": laps, "best": best, "theoretical": best - 1.0, "verified": True,
            "degraded": False, "dropout": False, "paths": [f"{folder}/{c}" for c in chapters]}


def _store(index, entry):
    """What the load-time upsert does: key it (`identity`), then upsert. Returns the key."""
    keyed = library.keyed(entry, index)
    library.upsert(index, keyed)
    return keyed["fingerprint"]


def _index(*entries):
    index = library.empty_index()
    keys = [_store(index, e) for e in entries]
    return index, keys


def test_a_same_track_later_recording_gets_its_own_row():
    x, y = _open(T0, 44.963), _open(T0 + 5 * H, 45.100, folder="/y")
    index, keys = _index(x, y)
    assert keys == ["GX9001", "GX9001@2026-06-01"], keys
    assert [p[2] for p in library.pb_points(index, TRACK)] == [44.963, 45.100]
    assert library.track_summary(index, TRACK)["sessions"] == 2
    # Y's first open, against the index before it (as the load does), stands 0.14 s off X's PB —
    # the line the merge never showed.
    before, _ = _index(x)
    standing = library.pb_standing_for(True, before, TRACK, 45.100, fingerprint_key=keys[1],
                                       date=DAY, start_ms=T0 + 5 * H)
    assert standing["kind"] == "behind" and standing["prior"] == 44.963, standing
    print("ok a: +5 h same track: two rows, Y stands behind X's PB")


def test_b_another_circuit_leaves_the_first_track_its_row():
    x, y = _open(T0, 44.963), _open(T0 + 5 * H, 44.925, folder="/y", track="Elsewhere")
    index, keys = _index(x, y)
    assert keys == ["GX9001", "GX9001@2026-06-01"], keys
    assert [p[2] for p in library.pb_points(index, TRACK)] == [44.963]
    print("ok b: +5 h another circuit: the first track keeps its row")


def test_c_thirteen_hours_apart_is_two_rows_as_before():
    _, keys = _index(_open(T0), _open(T0 + 13 * H, 45.1, folder="/y", date="2026-06-02"))
    assert keys == ["GX9001", "GX9001@2026-06-02"], keys
    print("ok c: +13 h: two rows")


def test_d_the_same_file_reopened_is_one_row():
    index, keys = _index(_open(T0), _open(T0))
    assert keys == ["GX9001", "GX9001"] and len(index["entries"]) == 1, keys
    # Moved to another folder: the same chapters, the same clock — still its row.
    assert _store(index, _open(T0, folder="/moved")) == "GX9001" and len(index["entries"]) == 1
    print("ok d: re-open (and a moved folder) is one row")


def test_e_chapters_one_two_then_one_three_is_one_row():
    c12 = _open(T0, chapters=("GX019001.MP4", "GX029001.MP4"), laps=9, span=470 * 1000)
    c123 = _open(T0, chapters=("GX019001.MP4", "GX029001.MP4", "GX039001.MP4"))
    index, keys = _index(c12, c123)
    assert keys == ["GX9001", "GX9001"] and len(index["entries"]) == 1, keys
    print("ok e: chapters 1-2 then 1-3: one row")


def test_f_a_faster_later_recording_is_a_first_open_and_a_pb():
    x, y = _open(T0, 44.963), _open(T0 + 5 * H, 44.887, folder="/y")
    index, _ = _index(x)
    key = library.identity(y, index)
    assert key == "GX9001@2026-06-01", key        # not X's row: a first open, so it is announced
    standing = library.pb_standing_for(True, index, TRACK, 44.887, fingerprint_key=key, date=DAY,
                                       start_ms=T0 + 5 * H)
    assert standing["kind"] == "beat" and standing["prior"] == 44.963, standing
    print("ok f: +5 h faster: its own key, a PB over X")


def test_a_later_chapter_alone_within_twelve_hours_stays_one_row():
    whole = _open(T0, chapters=("GX019001.MP4", "GX029001.MP4", "GX039001.MP4"))
    index, _ = _index(whole)
    for n, late in ((2, 219100), (3, 463300), (3, 11 * H)):   # synthetic offsets; a long stint's
        alone = _open(T0 + late, chapters=(f"GX0{n}9001.MP4",), span=230 * 1000)
        assert library.identity(alone, index) == "GX9001", (n, late)
    # After X and Y have split, Y's chapter 2 alone is in reach of both and belongs to Y.
    index, _ = _index(_open(T0), _open(T0 + 5 * H, 45.1, folder="/y"))
    y2 = _open(T0 + 5 * H + 219100, chapters=("GX029001.MP4",), folder="/y")
    assert library.identity(y2, index) == "GX9001@2026-06-01"
    x2 = _open(T0 + 219100, chapters=("GX029001.MP4",))
    assert library.identity(x2, index) == "GX9001"
    print("ok later chapter alone: one row; after a split, the nearer recording's")


def test_a_long_recordings_last_chapter_alone_never_goes_to_a_later_recording():
    """Review of #805: X is 3 h in 18 ten-minute chapters, Y a same-name recording 5 h after X
    started. X's chapter 18 alone starts 170 min in — nearer Y's start than X's — and went to Y's
    row, replacing Y's best. A chapter 18 cannot belong to a row that starts after it."""
    chain = tuple(f"GX{i:02d}9001.MP4" for i in range(1, 19))
    x = _open(T0, 44.0, chapters=chain, span=3 * H, laps=150)
    y = _open(T0 + 5 * H, 46.0, folder="/y")
    index, keys = _index(x, y)
    assert keys == ["GX9001", "GX9001@2026-06-01"], keys
    for n in (10, 14, 16, 18):
        late = _open(T0 + (n - 1) * 10 * MIN, 44.5, chapters=(chain[n - 1],), span=10 * MIN,
                     laps=20)
        assert library.identity(late, index) == "GX9001", n
    _store(index, _open(T0 + 170 * MIN, 44.5, chapters=(chain[17],), span=10 * MIN, laps=20))
    assert [e["best"] for e in index["entries"] if e["fingerprint"] == "GX9001@2026-06-01"] == [46.0]
    print("ok a long recording's late chapter alone stays its own recording's")


def test_a_chapter_one_open_after_a_chapter_two_row_is_another_recording():
    """The mirror: a row written from X's chapter 2 alone; a chapter-1 open that starts AFTER that
    row's clock is not X (chapter 1 never starts after chapter 2) — while X opened whole, starting
    before it, is X."""
    index, _ = _index(_open(T0 + 10 * MIN, 44.0, chapters=("GX029001.MP4",), span=10 * MIN))
    assert library.identity(_open(T0 + 5 * H, 46.0, folder="/y"), index) == "GX9001@2026-06-01"
    whole = _open(T0, 44.0, chapters=("GX019001.MP4", "GX029001.MP4"), span=20 * MIN)
    assert library.identity(whole, index) == "GX9001"
    print("ok mirror: chapter 1 after a chapter-2 row is another recording")


def test_the_start_and_end_slacks():
    """Same chapter: a row up to 60 s before this open's first fix (a cleaner change moving the
    first kept fix) is this recording; 2 min before is another. A row written while chapter 1 was
    skipped starts in chapter 2; re-opened as chapter 1 ALONE, whose stationary tail is trimmed,
    that row starts after this open's last fix: within 10 min it is this recording."""
    index, _ = _index(_open(T0))
    assert library.identity(_open(T0 + 30 * 1000), index) == "GX9001"
    assert library.identity(_open(T0 + 2 * MIN, folder="/y"), index) == "GX9001@2026-06-01"
    chain = ("GX019001.MP4", "GX029001.MP4", "GX039001.MP4")
    skipped = _open(T0 + 12 * MIN, chapters=chain, first="GX029001.MP4", span=20 * MIN)
    index, _ = _index(skipped)
    for tail in (0, 3 * MIN, 9 * MIN):    # chapter 1 ends `tail` before chapter 2's first kept fix
        alone = _open(T0, chapters=chain[:1], span=12 * MIN - tail)
        assert library.identity(alone, index) == "GX9001", tail
    print("ok slacks: 60 s before the start, 10 min after the end")


def test_an_unreadable_chapter_one_never_splits_a_recording_from_itself():
    chain = ("GX019001.MP4", "GX029001.MP4", "GX039001.MP4")
    # Row written with chapter 1 readable; chapter 1 is later not video (skipped): this open's
    # first kept fix is in chapter 2, 219 s later.
    index, _ = _index(_open(T0, chapters=chain))
    junk = _open(T0 + 219100, chapters=chain, first="GX029001.MP4", span=SPAN - 219100)
    assert library.identity(junk, index) == "GX9001"
    # The other way: the row was written while chapter 1 was not video (its clock is chapter 2's,
    # its paths still start at chapter 1); chapter 1 is video again.
    index, _ = _index(_open(T0 + 219100, chapters=chain, first="GX029001.MP4", span=SPAN - 219100))
    assert library.identity(_open(T0, chapters=chain), index) == "GX9001"
    print("ok unreadable chapter 1: one row, either way round")


def test_same_day_outings_each_get_a_key_of_their_own():
    x, y, z = _open(T0), _open(T0 + 4 * H, 45.1, folder="/y"), _open(T0 + 8 * H, 45.2, folder="/z")
    index, keys = _index(x, y, z)
    assert keys == ["GX9001", "GX9001@2026-06-01", "GX9001@2026-06-01~2"], keys
    assert [_store(index, e) for e in (z, x, y)] == ["GX9001@2026-06-01~2", "GX9001",
                                                      "GX9001@2026-06-01"]
    assert len(index["entries"]) == 3
    print("ok same day: GX9001, @2026-06-01, @2026-06-01~2; each re-open finds its own")


def test_what_cannot_say_its_first_chapter_keeps_the_twelve_hour_window():
    index, _ = _index(_open(T0))
    bare = {k: v for k, v in _open(T0 + 5 * H, folder="/y").items()
            if k not in ("start_chapter", "end_ms")}
    assert library.identity(bare, index) == "GX9001"          # an older caller: as before
    # A row with no clock (written before start_ms) falls back to its date, as before.
    index["entries"][0].pop("start_ms")
    assert library.identity(_open(T0 + 5 * H, folder="/y"), index) == "GX9001"
    # Two cameras on one heat with one file name overlap in time: still one row.
    index, _ = _index(_open(T0))
    assert library.identity(_open(T0 + 20 * 1000, 45.0, folder="/cam2"), index) == "GX9001"
    print("ok no first chapter / no clock / one heat: the old window")


def test_upgrade_a_merged_row_stays_with_the_recording_it_last_measured():
    """An older build left ONE row holding Y's numbers (X's history overwritten). The first open of
    Y keeps it; the first open of X is a first open under its own key."""
    stored = {k: v for k, v in _open(T0 + 5 * H, 45.100, folder="/y").items()
              if k not in ("start_chapter", "end_ms")}
    index = {"version": library.VERSION, "entries": [library._norm_entry(stored)]}
    assert library.identity(_open(T0 + 5 * H, 45.100, folder="/y"), index) == "GX9001"
    assert _store(index, _open(T0, 44.963)) == "GX9001@2026-06-01"
    assert [e["best"] for e in index["entries"]] == [45.100, 44.963]
    print("ok upgrade: the merged row stays Y's; X gets its own")


def test_a_measured_open_names_the_chapter_its_first_kept_fix_is_in():
    """Through the real loader on a synthetic three-chapter recording: the whole chain, chapter 2
    alone, and the chain with a chapter 1 that is not video all key to the one row."""
    try:
        import pacer  # noqa: F401
    except ImportError:
        print("skip test_a_measured_open_names_the_chapter_its_first_kept_fix_is_in (no pacer)")
        return
    from studio.dev import synth_gopro as sg
    from studio.session import Session

    with tempfile.TemporaryDirectory(prefix="pacer-one-row-") as tmp:
        keep = sg.START_UTC, sg.RECORDING_NUMBER
        sg.START_UTC, sg.RECORDING_NUMBER = dt.datetime(2026, 6, 2, 10, tzinfo=dt.UTC), 9003
        try:
            rec = sg.generate(os.path.join(tmp, "rec"), 31, 14, chapters=3)
        finally:
            sg.START_UTC, sg.RECORDING_NUMBER = keep
        paths = sorted(rec.paths)
        whole = Session.load(paths).library_entry(paths)
        alone = Session.load(paths[1:2]).library_entry(paths[1:2])
        assert whole["start_chapter"] == "GX019003.MP4", whole["start_chapter"]
        assert alone["start_chapter"] == "GX029003.MP4", alone["start_chapter"]
        assert whole["start_ms"] < alone["start_ms"] <= whole["end_ms"]
        index, keys = _index(whole, alone)
        assert keys == ["GX9003", "GX9003"] and len(index["entries"]) == 1, keys
        with open(paths[0], "wb") as fh:
            fh.write(b'{"base": {"valid_lap_ids": [0, 1, 2]}}' * 40)
        junk = Session.load(paths)
        assert junk.skipped_chapters == [paths[0]]
        e = junk.library_entry(paths)
        assert e["start_chapter"] == "GX029003.MP4" and e["start_ms"] > whole["start_ms"]
        assert _store(index, e) == "GX9003" and len(index["entries"]) == 1
    print("ok measured: whole / chapter 2 alone / chapter 1 not video: one row")


# The first kept fix of the seeded synthetic recording (`synth_gopro`, default seed, one chapter),
# measured from its first WRITTEN fix (`START_UTC`): the stationary lead-in `load._clean` trims.
FIRST_KEPT_OFFSET_MS = 25700
FIRST_KEPT_DRIFT_MS = 5000


def test_the_first_kept_fix_does_not_move():
    """`library._START_SLACK_MS` (60 s) holds a re-open of a row's chapter to the row's first kept
    fix, so the cleaner (`load._clean`, `_gate_quality`) is part of Library identity: moving that fix
    more than 60 s later would split every stored row from its own recording on its next re-open
    (simulated at 61 s: two rows). Pinned here on a fixed synthetic recording."""
    try:
        import pacer  # noqa: F401
    except ImportError:
        print("skip test_the_first_kept_fix_does_not_move (no pacer)")
        return
    from studio.dev import synth_gopro as sg
    from studio.session import Session

    with tempfile.TemporaryDirectory(prefix="pacer-one-row-fix-") as tmp:
        rec = sg.generate(os.path.join(tmp, "rec"), chapters=1)
        e = Session.load(rec.paths).library_entry(rec.paths)
    offset = e["start_ms"] - int(sg.START_UTC.timestamp() * 1000)
    assert abs(offset - FIRST_KEPT_OFFSET_MS) <= FIRST_KEPT_DRIFT_MS, (
        f"the first kept fix moved: {offset} ms after the first written fix, pinned at "
        f"{FIRST_KEPT_OFFSET_MS} ms. It is every Library row's start_ms: a move this size needs a "
        "Library migration or a wider library._START_SLACK_MS, or re-opens split rows (see "
        "load._clean); re-pin only once one of those is in.")
    print(f"ok first kept fix: {offset} ms after the first written fix")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} ONE-ROW-PER-RECORDING TESTS PASSED")
