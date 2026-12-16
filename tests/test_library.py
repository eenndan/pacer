"""Tests for the session library (studio.library + studio.library_dialog, F8).

The library is a local index of analyzed recordings — one entry per recording fingerprint
(the CHAPTER-INVARIANT recording identity: GoPro prefix + recording number) with track / date /
lap count / best / theoretical / paths — stored in the macOS app-support dir and surfaced by the
File ▸ Library… dialog with a per-track PB-progression mini-chart.

CRITICAL: every test here points the index at a TEMP directory by monkeypatching
``library._app_support_dir`` (the single seam) — the suite NEVER touches the user's real
``~/Library/Application Support/pacer/``.

Covered:
  * pure index (no Qt): schema round-trip + float-repr bit-exactness; the fingerprint identity
    + upsert-replaces-not-duplicates rule, and its one exception — a measurement that covered
    fewer of a recording's chapters never displaces a fuller row (UX-4); the v4 migration that
    re-keys and merges the retired stem|duration rows; corrupt/invalid index → a safe empty index (self-heal),
    then a clean write heals it; atomic write creates the app-support dir; pb_series extraction
    (per-track, dated bests, sorted) and its drop-undated/no-best filtering;
  * the dialog (offscreen Qt, synthetic index dicts — the dialog is pacer-free): lists every
    entry sorted; selecting a row enables Open and routes through the injected open callback (a
    spy); a missing-file row is greyed + disabled + not openable; double-click opens; and the PB
    mini-chart plots best-vs-date for the selected row's track;
  * the dialog's honesty/consistency surfaces: the chart's axis renders lap times (not decimal
    seconds) through the same fmt_time the table uses; a filter matching nothing says so, counts
    what is on screen and drops the de-selected row's axis range; the Unknown-track filter bucket
    reaches null-track rows; a Track cell's tooltip carries its own elided label + the filename;
    and the header/clear-confirm plurals come from the module's own _plural;
  * the other way round (cool/pb-per-direction): a row stores which way round its laps ran, a PB is
    compared only with rows run the same way (or that do not know, compared exactly as before),
    the Library names each way on a track driven both ways and charts one way at a time, and the
    field is additive: an old file re-saves byte for byte and an older build ignores the key.

Run: python tests/test_library.py   (no pacer, no telemetry file)
"""
import contextlib
import datetime
import json
import os
import sys
import tempfile
import time
from types import SimpleNamespace

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# The dialog half needs a QApplication (QTableWidget / pyqtgraph); create one offscreen so the
# whole file runs headless. The pure-index half doesn't touch Qt.
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
from PySide6.QtCore import Qt  # noqa: E402
from PySide6.QtWidgets import QApplication  # noqa: E402

_APP = QApplication.instance() or QApplication([])

from studio import library, prefs, theme  # noqa: E402
from studio._signal import fmt_time  # noqa: E402
from studio.corner_model import IDEAL_VERSION  # noqa: E402

# The dialog's SIZE tests measure a wrapped paragraph's height and a table's row height, and both
# are functions of the FONT — so measure against the app's real theme rather than Qt's default
# stack, or every number below describes a dialog that never ships. (At the dialog's own minimum
# the untuned stack shows 2.3 table rows where the shipped one shows 0.97.) Same reason
# tests/test_help_dialog.py registers the fonts before it measures a wrapped paragraph.
theme.register_fonts()
theme.apply_theme(_APP)

# The dialog now READS its remembered size from studio.prefs on construction and WRITES it back on
# close, so redirect that seam too, module-wide and before any dialog exists — same rule as the
# library index above: the suite never reads or writes the user's real app-support dir. (The
# TemporaryDirectory object is held at module scope so its finalizer removes the dir at exit.)
_PREFS_TMP = tempfile.TemporaryDirectory(prefix="pacer-test-prefs-")
prefs._app_support_dir = lambda: _PREFS_TMP.name

from studio.library_dialog import (  # noqa: E402
    _ALL_TRACKS,
    _COL_BEST,
    _COL_DATE,
    _COL_LAPS,
    _COL_THEO,
    _COL_TRACK,
    _DEFAULT_SIZE,
    _MIN_BROWSABLE_H,
    _PB_PLOT_MAX_H,
    _SCREEN_MARGIN,
    _UNKNOWN_TRACK,
    FP_ROLE,
    MISSING_ROLE,
    NUM_ROLE,
    PRIVACY_NOTE,
    TRACK_ROLE,
    LibraryDialog,
    _entry_junk,
    _fit_to_screen,
)


# ------------------------------------------------------------------ helpers
@contextlib.contextmanager
def _local_tz(name: str):
    """Run the block with the process's LOCAL timezone set to `name` (and put it back): a row's
    start time prints in local time, as its date was read, so a test pins the zone rather than
    depend on the machine's (the golden's TZ-dependence lesson, tests/test_golden_synthetic.py)."""
    old = os.environ.get("TZ")
    os.environ["TZ"] = name
    time.tzset()
    try:
        yield
    finally:
        if old is None:
            os.environ.pop("TZ", None)
        else:
            os.environ["TZ"] = old
        time.tzset()


def _utc_at(y, mo, d, h, mi) -> int:
    """Epoch ms of a UTC wall-clock instant — a row's `start_ms`."""
    return int(datetime.datetime(y, mo, d, h, mi, tzinfo=datetime.UTC).timestamp() * 1000)


def _entry(stem, *, track="Daytona MK", date="2024-05-01", laps=12,
           best=68.4, theo=67.9, paths=None,
           verified=True, degraded=False, dropout=False, ideal_version=IDEAL_VERSION):
    """Build a valid library entry with a fingerprint derived from the (chapter-invariant) stem.
    (The signature dropped the old per-recording duration arg — the fingerprint no longer uses
    it; tests that need DISTINCT recordings pass distinct stems.) The v2 trust flags default to
    TRUSTWORTHY (verified, not degraded, no dropout) so most tests get a PB-eligible entry; a test
    that wants an EXCLUDED entry flips one flag. `ideal_version` defaults to THIS build's ideal
    maths (a row measured today); a test of a row an older Pacer wrote passes None or a lower one."""
    return {
        "fingerprint": library.fingerprint(stem),
        "stem": stem,
        "track": track,
        "date": date,
        "lap_count": laps,
        "best": best,
        "theoretical": theo,
        "ideal_version": ideal_version,
        "verified": verified,
        "degraded": degraded,
        "dropout": dropout,
        "paths": paths if paths is not None else [f"/media/{stem}.MP4"],
    }


# ============================================================ pure index (no Qt)

def test_fingerprint_is_chapter_invariant_recording_identity():
    """The fingerprint is the recording's CHAPTER-INVARIANT identity (GoPro prefix + recording
    number): the per-chapter index is stripped so any chapter of one recording fingerprints the
    same, and the media duration is NOT in the key (it differs between a single-chapter and a full
    chaptered open of the SAME recording, the bug this fixes)."""
    # Every chapter of recording 0062 → the SAME key.
    assert library.fingerprint("GX010062") == "GX0062"
    assert library.fingerprint("GX020062") == "GX0062"
    assert library.fingerprint("GX030062") == "GX0062"
    # Prefix is upper-cased / honoured; a different recording number is a different recording.
    assert library.fingerprint("gx010062") == "GX0062"
    assert library.fingerprint("GH010062") == "GH0062"
    assert library.fingerprint("GX010060") != library.fingerprint("GX010062")
    # A non-GoPro stem (e.g. the bundled sample) keys on itself — never collides with a recording.
    assert library.fingerprint("hero6") == "hero6"
    assert library.fingerprint("") == ""


def test_fingerprint_single_vs_full_chaptered_open_collapse():
    """The CORE dedup contract: opening recording 0060 as a single chapter (GX010060) and as its
    full chaptered chain (first chapter GX010060) produce the SAME fingerprint — so one recording
    is ONE library row, not two (the duration-in-key splitting bug)."""
    single = library.fingerprint("GX010060")            # first stem of a 1-chapter open
    full = library.fingerprint("GX010060")              # first stem of the full chain open
    assert single == full == "GX0060"


def test_save_load_roundtrip_bit_exact():
    """json floats are written with repr (the shortest EXACT double string), so best/theoretical
    survive save→load bit-identically, and a re-save of the loaded index is byte-identical."""
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "library.json")
        idx = library.empty_index()
        library.upsert(idx, _entry("GX010060", best=68.408, theo=67.901))
        library.save(idx, p)
        back = library.load(p)
        assert back["version"] == library.VERSION
        assert len(back["entries"]) == 1
        e = back["entries"][0]
        assert e["best"] == 68.408 and e["theoretical"] == 67.901   # exact float equality
        assert e["fingerprint"] == "GX0060"
        assert e["paths"] == ["/media/GX010060.MP4"]
        # A second save of the loaded index is byte-identical on disk (fully stable).
        p2 = os.path.join(d, "again.json")
        library.save(back, p2)
        with open(p) as f1, open(p2) as f2:
            assert f1.read() == f2.read()


def test_save_creates_app_support_dir():
    """save() creates a missing app-support directory (lazily, only on a write)."""
    with tempfile.TemporaryDirectory() as d:
        nested = os.path.join(d, "Library", "Application Support", "pacer", "library.json")
        assert not os.path.exists(os.path.dirname(nested))
        library.save(library.empty_index(), nested)
        assert os.path.exists(nested)


def test_upsert_replaces_same_fingerprint_in_place():
    """The NO-DUPLICATE rule: re-opening the same recording (same fingerprint) UPDATES its entry
    in place — count stays 1, position is kept, values are replaced. A different fingerprint
    appends."""
    idx = library.empty_index()
    # First open: single chapter (first stem GX010062).
    library.upsert(idx, _entry("GX010062", laps=10, best=70.0,
                               paths=["/m/GX010062.MP4"]))
    assert len(idx["entries"]) == 1
    # Re-open the SAME recording as the FULL chaptered chain: the first chapter's stem is still
    # GX010062 → SAME fingerprint, different paths + better best → updates in place, NO duplicate.
    library.upsert(idx, _entry("GX010062", laps=10, best=68.1,
                               paths=["/m/GX010062.MP4", "/m/GX020062.MP4"]))
    assert len(idx["entries"]) == 1, idx["entries"]
    e = idx["entries"][0]
    assert e["best"] == 68.1
    assert e["paths"] == ["/m/GX010062.MP4", "/m/GX020062.MP4"]
    # A genuinely different recording appends.
    library.upsert(idx, _entry("GX010060"))
    assert len(idx["entries"]) == 2
    # And the re-open of the FIRST keeps its position (index 0), not reshuffled to the end.
    library.upsert(idx, _entry("GX010062", best=67.5,
                               paths=["/m/GX010062.MP4", "/m/GX020062.MP4"]))
    assert len(idx["entries"]) == 2
    assert idx["entries"][0]["fingerprint"] == "GX0062"
    assert idx["entries"][0]["best"] == 67.5


def test_upsert_and_save_no_duplicate_across_loads():
    """End-to-end through the file: two upsert_and_save of the same fingerprint leave ONE entry
    on disk (the app's per-load call is idempotent for a re-opened recording)."""
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "library.json")
        library.upsert_and_save(_entry("GX010060", best=70.0), p)
        library.upsert_and_save(_entry("GX010060", best=68.0), p)
        idx = library.load(p)
        assert len(idx["entries"]) == 1
        assert idx["entries"][0]["best"] == 68.0


# SD_19_09_26 (GX0068), measured per load: the full chain and each chapter alone, as the app opens
# them (Session.load + the recording's sidecar). The best lap is in chapter 2; chapter 1 alone is
# slower; the one seam lap is in neither chapter alone.
_FULL_68 = dict(laps=36, best=46.808, theo=46.196, paths=["/m/GX010068.MP4", "/m/GX020068.MP4"])
_CH1_68 = dict(laps=26, best=46.862, theo=46.224, paths=["/m/GX010068.MP4"])
_CH2_68 = dict(laps=9, best=46.808, theo=46.426, paths=["/m/GX020068.MP4"])


def test_upsert_keeps_the_fuller_measurement_of_one_outing():
    """UX-4. The fingerprint is chapter-invariant on purpose (one outing, one row), so opening any
    subset of a recording's chapters upserts that SAME row — and upsert used to replace it
    unconditionally, so whichever chapter was opened last became the outing. The row is now kept by
    what a measurement COVERED, never by what it measured:

      * a strict subset of the stored chapters never displaces them (the owner's case);
      * the SAME chapter set replaces, whatever its lap count — that is a re-measurement (a
        re-open, a start-line drag, Save as track), and the latest timing is the truth. Lap count
        cannot stand in for coverage: Sandown 3h's chapter 1 alone counts four ~85 s laps valid
        that the full chain's band rejects, so a part can out-count its own share of the whole;
      * a superset replaces (Load full recording after a chapter);
      * (both but for one case: a provisional measurement that detected no circuit leaves a
        verified named row whole — tests/test_a_verified_best_survives_an_unverified_reopen.py);
      * two partials that don't contain each other (chapter 1 alone, chapter 2 alone): more
        chapters, then more laps; a tie goes to the newer."""
    def row(**kw):
        return library._norm_entry(_entry("GX010068", track="Sandown Park", **kw))

    idx = library.empty_index()
    for step in (_FULL_68, _CH2_68, _CH1_68):           # the board review's sequence
        library.upsert(idx, _entry("GX010068", track="Sandown Park", **step))
    assert idx["entries"] == [row(**_FULL_68)], idx["entries"]

    # The same chapters, re-measured with a lap fewer after a start-line drag, from a moved folder:
    # a re-measurement, so it replaces — by chapter NAME, not by absolute path.
    moved = dict(_FULL_68, laps=35, best=46.9,
                 paths=["/elsewhere/GX010068.MP4", "/elsewhere/GX020068.MP4"])
    library.upsert(idx, _entry("GX010068", track="Sandown Park", **moved))
    assert idx["entries"] == [row(**moved)], idx["entries"]

    # Partials that don't contain each other: more laps wins, and a later equal one replaces.
    idx = library.empty_index()
    library.upsert(idx, _entry("GX010068", track="Sandown Park", **_CH2_68))
    library.upsert(idx, _entry("GX010068", track="Sandown Park", **_CH1_68))
    assert idx["entries"] == [row(**_CH1_68)], "chapter 1's 26 laps outrank chapter 2's 9"
    library.upsert(idx, _entry("GX010068", track="Sandown Park", **_CH2_68))
    assert idx["entries"] == [row(**_CH1_68)], "…and chapter 2 opened again does not undo that"
    same_size = dict(_CH2_68, laps=26)
    library.upsert(idx, _entry("GX010068", track="Sandown Park", **same_size))
    assert idx["entries"] == [row(**same_size)], "a tie goes to the newer measurement"

    # A superset replaces; and a stored row that names no chapter at all never blocks anything.
    library.upsert(idx, _entry("GX010068", track="Sandown Park", **_FULL_68))
    assert idx["entries"] == [row(**_FULL_68)]
    idx = {"version": library.VERSION,
           "entries": [row(**dict(_FULL_68, paths=[]))]}
    library.upsert(idx, _entry("GX010068", track="Sandown Park", **_CH2_68))
    assert idx["entries"] == [row(**_CH2_68)], "unknown coverage must not outrank a real one"
    print("ok upsert: a partial keeps out, a re-measure and a superset replace, partials rank")


def test_load_missing_is_empty_index():
    """A missing file → a fresh empty index (NOT an error) — a first-ever run shows an empty
    library."""
    idx = library.load("/nonexistent/dir/library.json")
    assert idx == {"version": library.VERSION, "entries": []}


def test_load_corrupt_returns_empty_then_heals():
    """Every malformed shape → a safe EMPTY index (self-heal, same philosophy as the sidecar's
    revert guard); a fresh write over the garbage then heals it to a real index."""
    good = _entry("GX010060")
    fp = good["fingerprint"]
    bad_bodies = [
        "{ not json",                                            # not JSON at all
        "[]",                                                     # not an object
        '{"entries": []}',                                       # missing version (untrustworthy)
        '{"version": "one", "entries": []}',                     # non-int version (untrustworthy)
        '{"version": 1}',                                        # no entries list
        '{"version": 1, "entries": 3}',                          # entries not a list
        '{"version": 1, "entries": [{"stem": "x"}]}',            # entry has no fingerprint
        '{"version": 1, "entries": [{"fingerprint": "", "stem": "x", "lap_count": 1,'
        ' "paths": []}]}',                                       # empty fingerprint
        '{"version": 1, "entries": [{"fingerprint": "x", "stem": 7, "lap_count": 1,'
        ' "paths": []}]}',                                       # stem not a string
        '{"version": 1, "entries": [{"fingerprint": "x", "stem": "x", "lap_count": -1,'
        ' "paths": []}]}',                                       # negative lap count
        '{"version": 1, "entries": [{"fingerprint": "x", "stem": "x", "lap_count": true,'
        ' "paths": []}]}',                                       # bool lap count
        '{"version": 1, "entries": [{"fingerprint": "x", "stem": "x", "lap_count": 1,'
        ' "best": "fast", "paths": []}]}',                       # best not numeric
        '{"version": 1, "entries": [{"fingerprint": "x", "stem": "x", "lap_count": 1,'
        ' "best": NaN, "paths": []}]}',                          # best non-finite
        '{"version": 1, "entries": [{"fingerprint": "x", "stem": "x", "lap_count": 1,'
        ' "track": 7, "paths": []}]}',                           # track not str/null
        '{"version": 1, "entries": [{"fingerprint": "x", "stem": "x", "lap_count": 1,'
        ' "paths": "/m/x.MP4"}]}',                               # paths not a list
        '{"version": 1, "entries": [{"fingerprint": "x", "stem": "x", "lap_count": 1,'
        ' "paths": [7]}]}',                                      # path not a string
    ]
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "library.json")
        for body in bad_bodies:
            with open(p, "w") as f:
                f.write(body)
            assert library.load(p) == {"version": library.VERSION, "entries": []}, body
        # Heal: a fresh upsert+save over the (last) garbage yields a clean, loadable index.
        library.upsert_and_save(good, p)
        idx = library.load(p)
        assert len(idx["entries"]) == 1 and idx["entries"][0]["fingerprint"] == fp
        # And the on-disk file is valid JSON with exactly the schema keys.
        with open(p) as f:
            raw = json.load(f)
        assert set(raw) == {"version", "entries"}
        assert set(raw["entries"][0]) == {
            "fingerprint", "stem", "track", "date", "lap_count", "best", "theoretical",
            "ideal_version", "verified", "degraded", "dropout", "paths"}


def test_load_drops_only_malformed_entries_keeps_valid_history():
    """ENTRY-tolerant load (E4): one malformed entry must NOT discard the whole index — the
    valid recordings' history SURVIVES and only the bad row is dropped. Regression for the
    data-loss bug where one corrupt entry reset the file to empty and the next save persisted
    that loss permanently. (FILE-level garbage still resets to empty — covered separately.)"""
    good_a = _entry("GX010060", track="Daytona MK", best=68.4)
    good_b = _entry("GX010061", track="Sonoma", best=71.2)
    good_c = _entry("GX010062", track="Buttonwillow", best=99.9)
    fps = {e["fingerprint"] for e in (good_a, good_b, good_c)}
    # A wire-shaped index with the three valid entries plus ONE structurally-broken row
    # (negative lap_count) sandwiched in the middle.
    bad = {"fingerprint": "GX9999", "stem": "GX019999", "track": "x",
           "date": None, "lap_count": -1, "best": None, "theoretical": None, "paths": []}
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "library.json")
        with open(p, "w") as f:
            json.dump({"version": 1, "entries": [good_a, bad, good_b, good_c]}, f)
        idx = library.load(p)
        survivors = {e["fingerprint"] for e in idx["entries"]}
        # The three valid recordings survive; ONLY the malformed row is dropped.
        assert survivors == fps, survivors
        assert "GX9999" not in survivors
        assert len(idx["entries"]) == 3
        # And a re-save of the healed index keeps exactly the survivors (no resurrection of
        # the bad row, no loss of the good ones) — the loss is NOT persisted.
        library.save(idx, p)
        assert {e["fingerprint"] for e in library.load(p)["entries"]} == fps


def test_load_drops_all_when_every_entry_malformed():
    """The boundary of the entry-tolerant load: if EVERY entry is malformed, the survivors set
    is empty — but this is the empty-entries outcome, NOT a file-level reset. The file stayed a
    valid version-1 dict, so the contract is 'keep the (zero) valid entries', not 'reject file'."""
    bad1 = {"fingerprint": "", "stem": "x", "lap_count": 1, "paths": []}   # empty fingerprint
    bad2 = {"fingerprint": "x", "stem": 7, "lap_count": 1, "paths": []}    # stem not str
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "library.json")
        with open(p, "w") as f:
            json.dump({"version": 1, "entries": [bad1, bad2]}, f)
        assert library.load(p) == {"version": library.VERSION, "entries": []}


def test_load_file_level_garbage_still_resets_to_empty():
    """FILE-level corruption (not a dict / missing-or-non-int version / non-list entries) still
    resets the WHOLE index to empty — the entry-tolerant change is scoped to individual entries
    only; an untrustworthy top-level shape can't be partially salvaged. (A version MISMATCH is a
    DIFFERENT case — migrated / best-effort, NOT wiped — covered in the migration tests below.)"""
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "library.json")
        for body in ("{ not json", "[]", '{"entries": []}',
                     '{"version": true, "entries": []}',
                     '{"version": 1, "entries": 3}'):
            with open(p, "w") as f:
                f.write(body)
            assert library.load(p) == {"version": library.VERSION, "entries": []}, body


# ------------------------------------------------------- version-safe migration + backup (data loss)
def test_older_version_is_migrated_not_wiped():
    """THE LANDMINE: an OLDER on-disk version must NOT be treated as corruption. Its analyzed
    history is MIGRATED forward (entries preserved) and re-stamped to the current VERSION — not
    silently discarded behind a warning no one sees."""
    good_a = _entry("GX010060", track="Daytona MK", best=68.4)
    good_b = _entry("GX010061", track="Sonoma", best=71.2)
    fps = {e["fingerprint"] for e in (good_a, good_b)}
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "library.json")
        with open(p, "w") as f:
            json.dump({"version": 0, "entries": [good_a, good_b]}, f)  # an older schema
        idx = library.load(p)
        # Every entry survived and the index is re-stamped to the current version.
        assert idx["version"] == library.VERSION
        assert {e["fingerprint"] for e in idx["entries"]} == fps
        # And a subsequent save writes the migrated (current-version) file back — no data lost.
        library.save(idx, p)
        assert {e["fingerprint"] for e in library.load(p)["entries"]} == fps


def test_newer_version_is_loaded_best_effort_and_backed_up_before_overwrite():
    """A NEWER on-disk version (a downgrade) is loaded BEST-EFFORT (keep valid entries, ignore
    unknown fields) rather than wiped, AND the original newer bytes are copied to a .bak sidecar
    BEFORE any save would overwrite them — a downgrade can never silently destroy history."""
    good = _entry("GX010060", track="Daytona MK", best=68.4)
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "library.json")
        # A future schema (version 99) with an unknown extra field the current build ignores.
        newer = {"version": 99, "entries": [good], "future_field": {"a": 1}}
        original_bytes = json.dumps(newer, indent=2).encode("utf-8")
        with open(p, "wb") as f:
            f.write(original_bytes)
        # Best-effort load: the valid entry survives, re-stamped down to the current version.
        idx = library.load(p)
        assert idx["version"] == library.VERSION
        assert [e["fingerprint"] for e in idx["entries"]] == [good["fingerprint"]]
        # Now a save (as the app would do post-load) must BACK UP the newer file first.
        library.save(idx, p)
        bak = p + ".bak"
        assert os.path.exists(bak), "the newer file must be backed up before overwrite"
        with open(bak, "rb") as f:
            assert f.read() == original_bytes  # the .bak holds the ORIGINAL newer bytes verbatim


def test_unparseable_file_is_backed_up_before_overwrite():
    """Genuine corruption (unparseable JSON) still resets to empty on load, but the corrupt bytes
    are preserved to a .bak sidecar before the next save overwrites them — nothing is silently
    lost even in the true-corruption path."""
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "library.json")
        corrupt = b"{ this is not valid json at all "
        with open(p, "wb") as f:
            f.write(corrupt)
        assert library.load(p) == {"version": library.VERSION, "entries": []}  # corruption -> empty
        library.upsert_and_save(_entry("GX010060"), p)           # the heal write
        # In a slot of its own, never the .bak Clear fills and Restore… reads
        # (tests/test_damaged_store_own_copy.py).
        bak = p + ".damaged.bak"
        assert os.path.exists(bak)
        assert not os.path.exists(p + ".bak"), "the damaged bytes took Restore…'s .bak"
        with open(bak, "rb") as f:
            assert f.read() == corrupt  # the corrupt original is preserved verbatim


def test_healthy_save_does_not_create_a_backup():
    """A normal save over a healthy current-version file must NOT churn out a .bak (backup is only
    for the un-round-trippable corrupt/newer cases) — the everyday upsert stays backup-free."""
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "library.json")
        library.upsert_and_save(_entry("GX010060"), p)  # first write (no prior file)
        library.upsert_and_save(_entry("GX010061"), p)  # overwrite a healthy file
        assert not os.path.exists(p + ".bak")


def test_clear_backs_up_the_index_before_wiping_it():
    """QA W7-04: "Clear library" is the ONE destructive act a user can reach from the UI, and it was
    the one write path with no copy — save()'s backup hook fires only for an unparseable/newer file,
    which a deliberate wipe of a healthy index is not. clear() must copy the index to library.json.bak
    FIRST, so a mis-click is recoverable."""
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "library.json")
        library.upsert_and_save(_entry("GX010060", track="MK", best=68.4), p)
        library.upsert_and_save(_entry("GX010061", track="MK", best=69.1), p)
        before = library.load(p)["entries"]
        assert len(before) == 2

        library.clear(p)

        assert library.load(p)["entries"] == []                  # the wipe still happens
        bak = library.backup_path(p)
        assert os.path.exists(bak), "the wipe kept no copy of the index"
        assert library.load(bak)["entries"] == before            # …and the copy is the whole history


def test_clear_with_no_index_yet_is_a_clean_no_op():
    """Clearing a library that was never written must not crash and must not manufacture an empty
    .bak (a backup of nothing would make the Restore control offer to restore nothing)."""
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "library.json")
        library.clear(p)
        assert library.load(p)["entries"] == []
        assert not os.path.exists(library.backup_path(p))
        assert library.backup_summary(p) is None


def test_restore_brings_back_a_cleared_library():
    """The other half of "Back up…": restore() puts the .bak back, so the whole analyzed history
    survives a mis-clicked Clear library. Also proves the everyday upsert AFTER a clear does not
    clobber the backup — the way back stays open once the user carries on working."""
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "library.json")
        for stem in ("GX010060", "GX010061", "GX010062"):
            library.upsert_and_save(_entry(stem, track="MK"), p)
        original = library.load(p)["entries"]
        library.clear(p)
        library.upsert_and_save(_entry("GX010070", track="MK"), p)   # a healthy save must not churn
        assert library.load(library.backup_path(p))["entries"] == original

        restored = library.restore(p)

        assert [e["fingerprint"] for e in restored["entries"]] == \
               [e["fingerprint"] for e in original]
        assert library.load(p)["entries"] == original            # …and it is on disk, not just returned


def test_restore_swaps_so_it_can_itself_be_taken_back():
    """A restore is destructive in the other direction, so it SWAPS: the index it replaces becomes
    the new backup. Restoring twice therefore returns to where you started — the control can't strand
    a user who clicked it by mistake."""
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "library.json")
        library.upsert_and_save(_entry("GX010060", track="MK"), p)
        library.clear(p)
        library.upsert_and_save(_entry("GX010099", track="MK"), p)   # a NEW, different library
        current = library.load(p)["entries"]

        library.restore(p)                                       # -> the old one-entry library
        assert [e["fingerprint"] for e in library.load(p)["entries"]] == ["GX0060"]
        assert library.load(library.backup_path(p))["entries"] == current   # the replaced one is kept

        library.restore(p)                                       # …and swapping back works
        assert [e["fingerprint"] for e in library.load(p)["entries"]] == ["GX0099"]


def test_restore_refuses_when_there_is_nothing_to_restore():
    """restore() must never replace a live library with nothing — that would BE the data loss it
    exists to undo. A missing backup, and an empty one, both leave the current index untouched."""
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "library.json")
        library.upsert_and_save(_entry("GX010060", track="MK"), p)
        kept = library.load(p)["entries"]

        assert library.restore(p)["entries"] == kept             # no .bak at all
        library.save(library.empty_index(), library.backup_path(p))
        assert library.restore(p)["entries"] == kept             # an EMPTY .bak
        assert library.load(p)["entries"] == kept


def test_backup_summary_reports_what_the_backup_holds():
    """The read half of the backup slot, for a confirm that can name both sides of a restore: the
    entry COUNT and a raw mtime (no formatting — this module stays display-agnostic), or None when
    there is nothing restorable."""
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "library.json")
        assert library.backup_summary(p) is None                 # nothing yet
        library.upsert_and_save(_entry("GX010060", track="MK"), p)
        library.upsert_and_save(_entry("GX010061", track="MK"), p)
        assert library.backup_summary(p) is None                 # a healthy save writes no backup
        library.clear(p)
        info = library.backup_summary(p)
        assert info is not None
        assert info["entries"] == 2
        assert info["path"] == library.backup_path(p) == p + ".bak"
        assert isinstance(info["mtime"], float) and info["mtime"] > 0


def test_migrate_hook_preserves_entries_and_backfills_trust_flags():
    """The _migrate hook (the PR #55 framework) must PRESERVE every entry AND, for the v1→v2 bump,
    back-fill the three trust flags with the trusted-unknown default so a pre-existing (flag-less)
    PB history is not discarded. Same count, same fingerprints, flags defaulted."""
    data = {"version": 1, "entries": [_entry("GX010060"), _entry("GX010061")]}
    out = library._migrate(data, 1)
    assert len(out["entries"]) == 2                               # nothing dropped
    assert [e["fingerprint"] for e in out["entries"]] == ["GX0060", "GX0061"]
    for e in out["entries"]:
        assert e["verified"] is True and e["degraded"] is False and e["dropout"] is False


def test_null_track_date_best_roundtrip():
    """An unknown-track / GPS5 (no date) / no-valid-lap recording stores nulls and round-trips —
    the entry is still valid and listable."""
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "library.json")
        e = _entry("hero6", track=None, date=None, laps=0, best=None, theo=None)
        library.upsert_and_save(e, p)
        back = library.load(p)["entries"][0]
        assert back["track"] is None and back["date"] is None
        assert back["best"] is None and back["theoretical"] is None
        assert back["lap_count"] == 0


def test_pb_series_per_track_sorted_and_filtered():
    """pb_series returns (date, best) for ONE track, sorted ascending by date, dropping entries
    with no date or no best, and excluding other tracks."""
    idx = library.empty_index()
    library.upsert(idx, _entry("A", track="MK", date="2024-06-01", best=69.0))
    library.upsert(idx, _entry("B", track="MK", date="2024-05-01", best=70.0))
    library.upsert(idx, _entry("C", track="MK", date="2024-07-01", best=68.0))
    library.upsert(idx, _entry("D", track="MK", date=None, best=60.0))     # no date → drop
    library.upsert(idx, _entry("E", track="MK", date="2024-08-01", best=None))  # no best
    library.upsert(idx, _entry("F", track="OtherTrack", date="2024-06-01", best=50.0))
    series = library.pb_series(idx, "MK")
    assert series == [("2024-05-01", 70.0), ("2024-06-01", 69.0), ("2024-07-01", 68.0)]
    assert library.pb_series(idx, "Unknown") == []


# --------------------------------------------------------- v2 trust: PB exclusion + migration + summary

def test_is_trustworthy_gate():
    """is_trustworthy: a verified, non-degraded, non-dropout entry (incl. a legacy flag-less one)
    is trustworthy; flipping ANY of verified→False / degraded→True / dropout→True excludes it."""
    assert library.is_trustworthy(_entry("A"))                              # all clean
    assert library.is_trustworthy({"best": 68.0})                           # legacy flag-less → in
    assert not library.is_trustworthy(_entry("A", verified=False))          # provisional → out
    assert not library.is_trustworthy(_entry("A", degraded=True))           # estimated → out
    assert not library.is_trustworthy(_entry("A", dropout=True))            # dropout → out


def test_pb_series_excludes_untrustworthy_keeps_legacy_and_verified():
    """THE PB-TRUST RULE: pb_series (and the PB floor) must EXCLUDE a provisional / degraded /
    dropout best, INCLUDE a legacy trusted-unknown best and a verified one. A meaningless "best"
    never appears in the progression or sets the bar a real lap must beat."""
    idx = library.empty_index()
    library.upsert(idx, _entry("V", track="MK", date="2024-05-01", best=70.0))    # verified → in
    # A LEGACY (flag-less) entry: upserted raw so _norm_entry back-fills the trusted-unknown default.
    library.upsert(idx, {"fingerprint": "GX0061", "stem": "GX010061", "track": "MK",
                         "date": "2024-05-02", "lap_count": 5, "best": 69.5,
                         "theoretical": None, "paths": []})                        # legacy → in
    library.upsert(idx, _entry("P", track="MK", date="2024-05-03", best=60.0,     # provisional
                               verified=False))                                    #   (fastest!) → OUT
    library.upsert(idx, _entry("D", track="MK", date="2024-05-04", best=61.0,     # degraded → OUT
                               degraded=True))
    library.upsert(idx, _entry("R", track="MK", date="2024-05-05", best=62.0,     # dropout → OUT
                               dropout=True))
    series = library.pb_series(idx, "MK")
    # Only the verified + legacy bests appear; the three untrustworthy (and FASTER) bests are gone.
    assert series == [("2024-05-01", 70.0), ("2024-05-02", 69.5)]
    # And the PB floor is the verified/legacy min (69.5), NOT the provisional 60.0.
    assert library.prior_best(idx, "MK") == 69.5


def test_trust_label_reasons_and_priority():
    """trust_label: None for trustworthy (incl. legacy), else the most-significant reason —
    provisional > estimated > dropout — so exactly one tag renders."""
    assert library.trust_label(_entry("A")) is None
    assert library.trust_label({"best": 1.0}) is None                       # legacy → trustworthy
    assert library.trust_label(_entry("A", verified=False)) == "provisional"
    assert library.trust_label(_entry("A", degraded=True)) == "estimated"
    assert library.trust_label(_entry("A", dropout=True)) == "dropout"
    # Priority: an entry that is BOTH provisional and dropout reads as "provisional" (the worst).
    assert library.trust_label(_entry("A", verified=False, dropout=True)) == "provisional"


def test_recent_rows_are_the_newest_recordings_in_the_librarys_words():
    """The welcome screen's list (cool/welcome-screen): newest RECORDING date first (the index has
    no "last opened"), then the newest START within a date, an untimed row after its day's timed
    ones and undated rows last — the Library window's own Date sort — at most RECENT_LIMIT, no no-laps row (nothing to open), a
    missing-footage row KEPT with the Library's missing sentence (said once: its Track label drops
    the dialog's "(file missing)"), and every other label the Library window's (`track_text`): the
    trust tag on an untrustworthy row, the way on a track driven both ways, the placeholder."""
    with tempfile.TemporaryDirectory() as d:
        here = os.path.join(d, "GX010003.MP4")
        with open(here, "wb") as f:
            f.write(b"\0")
        rows = [_entry("GX010001", date="2026-01-01", paths=[os.path.join(d, "GX010001.MP4")]),
                _entry("GX010002", date=None, paths=[here]),
                _entry("GX010003", date="2026-05-01", paths=[here], verified=False),
                {**_entry("GX010004", date="2026-05-01", paths=[here]),
                 "start_ms": _utc_at(2026, 5, 1, 9, 5)},
                {**_entry("GX010005", date="2026-05-01", paths=[here]),
                 "start_ms": _utc_at(2026, 5, 1, 14, 30)},
                _entry("GX010006", date="2026-12-01", laps=0, paths=[here]),
                {**_entry("GX010007", date="2026-04-01", paths=[here], track=None)},
                {**_entry("GX010008", date="2026-03-01", paths=[here]), "rotation": 1},
                {**_entry("GX010009", date="2026-02-01", paths=[here]), "rotation": -1}]
        index = {"version": library.VERSION, "entries": rows}
        with _local_tz("UTC"):
            got = library.recent_rows(index, limit=99)
        assert len(got) == 8, [r["name"] for r in got]                      # the no-laps row is not offered
        assert [r["date"] for r in got] == ["2026-05-01 14:30", "2026-05-01 09:05", "2026-05-01",
                                            "2026-04-01", "2026-03-01", "2026-02-01", "2026-01-01",
                                            None], got
        stems = [e["stem"] for e in library.recent_entries(index, 99)]
        # The later start first; the untimed row after its day's timed ones (it was FIRST in the
        # index, and the date alone left a race day in the order it was opened).
        assert stems[:3] == ["GX010005", "GX010004", "GX010003"], stems
        assert got[2]["track"] == "Daytona MK  · provisional" and got[2]["trust"] == "provisional"
        assert got[0]["track"] == "Daytona MK" and got[1]["track"] == "Daytona MK"
        assert got[3]["track"] == library.UNKNOWN_TRACK
        assert got[4]["track"] == "Daytona MK, anticlockwise" and got[4]["way"] == ", anticlockwise"
        assert got[5]["track"] == "Daytona MK, clockwise"
        gone = got[6]
        assert gone["missing"] == library.missing_footage_text(rows[0]) and gone["trust"] is None
        assert gone["missing"].startswith(f"{library.MISSING_FOOTAGE}: GX010001.MP4 was in")
        assert gone["track"] == "Daytona MK" and gone["tag"] == ""
        both = library.tracks_both_ways(index)
        assert library.track_text(rows[0], both, missing=True)[0] == "Daytona MK  (file missing)"
        assert len(library.recent_rows(index)) == library.RECENT_LIMIT == 5


def test_real_v1_file_migrates_forward_all_entries_preserved():
    """THE #55 VALIDATION: a real on-disk schema-v1 file (no trust flags) round-trips to the
    CURRENT version with EVERY legacy entry preserved and back-filled to trusted-unknown — a
    pre-existing PB history is NOT retroactively discarded (all legacy bests stay eligible for the
    PB chart)."""
    # Two v1-shaped entries WITHOUT any trust flags (the pre-#55-user file on disk).
    v1_a = {"fingerprint": "GX0060", "stem": "GX010060", "track": "MK", "date": "2024-05-01",
            "lap_count": 8, "best": 68.4, "theoretical": 67.9, "paths": []}
    v1_b = {"fingerprint": "GX0061", "stem": "GX010061", "track": "MK", "date": "2024-06-01",
            "lap_count": 9, "best": 67.1, "theoretical": 66.8, "paths": []}
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "library.json")
        with open(p, "w") as f:
            json.dump({"version": 1, "entries": [v1_a, v1_b]}, f)
        idx = library.load(p)
        # Re-stamped forward, both entries survived, each back-filled trusted-unknown.
        assert idx["version"] == library.VERSION
        assert {e["fingerprint"] for e in idx["entries"]} == {"GX0060", "GX0061"}
        for e in idx["entries"]:
            assert e["verified"] is True and e["degraded"] is False and e["dropout"] is False
        # The legacy bests are trustworthy → still charted (back-compat: history is not discarded).
        assert library.pb_series(idx, "MK") == [("2024-05-01", 68.4), ("2024-06-01", 67.1)]
        # A save writes the migrated file back with no data loss.
        library.save(idx, p)
        back = library.load(p)
        assert back["version"] == library.VERSION
        assert {e["fingerprint"] for e in back["entries"]} == {"GX0060", "GX0061"}


def test_v2_theoretical_is_retired_not_reinterpreted():
    """v2 → v3. ``theoretical`` CHANGED MEANING, so the stored number is retired rather than
    carried across a definition change.

    Up to v2 it was the sum of the session-best SECTOR splits. Sector lines default to none, and a
    lap with no sector line is one sub-sector whose split is its lap time, so on every recording
    measured the stored value was byte-identical to that entry's own ``best`` — the Library's
    fourth column was a copy of its third. From v3 it is the corner/straight partition composite,
    a real target, faster than the best lap by 1.37 s on D24 one chapter and 1.49 s on three.
    Nothing on the entry carries the segment times needed to convert one into the other, and a
    column that prints both definitions at once is the exact dishonesty this fixes, so the
    migration nulls it: the value comes back for real the next time that recording is opened.

    THE CONSTRAINT THAT MATTERS: it is the only field that moves. Every entry survives, and
    ``best`` — the field the whole PB history runs on — is untouched."""
    v2 = [{"fingerprint": "GX0060", "stem": "GX010060", "track": "MK", "date": "2024-05-01",
           "lap_count": 8, "best": 68.4, "theoretical": 68.4, "verified": True,
           "degraded": False, "dropout": False, "paths": []},
          {"fingerprint": "GX0061", "stem": "GX010061", "track": "MK", "date": "2024-06-01",
           "lap_count": 9, "best": 67.1, "theoretical": None, "verified": False,
           "degraded": True, "dropout": True, "paths": []}]
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "library.json")
        with open(p, "w") as f:
            json.dump({"version": 2, "entries": [dict(e) for e in v2]}, f)
        idx = library.load(p)

        assert idx["version"] == library.VERSION == 4
        assert len(idx["entries"]) == 2, "a migration may never lose an entry"
        for before, after in zip(v2, idx["entries"], strict=True):
            assert after["theoretical"] is None, after
            # ...and NOTHING else moved.
            moved = {k for k in before if k != "theoretical" and before[k] != after[k]}
            assert not moved, moved
        # The PB history is unaffected: it reads `best`, which the migration did not touch.
        assert library.pb_series(idx, "MK") == [("2024-05-01", 68.4)]
        # A save + reload keeps the retirement (it is not re-derived from anything).
        library.save(idx, p)
        assert [e["theoretical"] for e in library.load(p)["entries"]] == [None, None]

    # A v1 file crosses BOTH migrations in one load: trust flags back-filled, theoretical retired.
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "library.json")
        with open(p, "w") as f:
            json.dump({"version": 1, "entries": [
                {"fingerprint": "GX0062", "stem": "GX010062", "track": "MK", "date": "2024-07-01",
                 "lap_count": 8, "best": 68.4, "theoretical": 68.4, "paths": []}]}, f)
        e = library.load(p)["entries"][0]
        assert e["theoretical"] is None and e["verified"] is True and e["best"] == 68.4


def _v3_row(fp, stem, laps, best, theo, chapters, track="MK", date="2026-05-23"):
    return {"fingerprint": fp, "stem": stem, "track": track, "date": date, "lap_count": laps,
            "best": best, "theoretical": theo, "verified": True, "degraded": False,
            "dropout": False, "paths": [f"/media/{c}.MP4" for c in chapters]}


# The owner's index, as it stands (2026-09-23), with neutral track names and paths: ONE D24 outing
# as three rows — two keyed by the retired "<stem>|<duration>" scheme, one by today's key after a
# chapter-2-alone open — beside five recordings that were only ever written under today's key.
_OWNER_SHAPED_V3 = [
    _v3_row("GX010060|4654.7", "GX010060", 57, 68.228, None, ["GX010060", "GX020060", "GX030060"]),
    _v3_row("GX010060|1729.7", "GX010060", 18, 68.44, None, ["GX010060"]),
    _v3_row("GX0060", "GX010060", 24, 68.228, 66.102, ["GX020060"]),
    _v3_row("GX0059", "GX010059", 59, 48.552, 47.365, ["GX010059", "GX020059", "GX030059"],
            track="Sandown Park", date="2026-05-09"),
    _v3_row("GX0064", "GX010064", 62, 47.076, 45.805, ["GX010064", "GX020064", "GX030064"],
            track="Sandown Park", date="2026-07-19"),
    _v3_row("GX0065", "GX010065", 37, 46.912, 46.201, ["GX010065", "GX020065"],
            track="Sandown Park", date="2026-08-30"),
    _v3_row("GX0067", "GX010067", 19, 67.479, 66.058, ["GX010067", "GX020067"],
            date="2026-09-18"),
    _v3_row("GX0068", "GX010068", 36, 46.808, 46.063, ["GX010068", "GX020068"],
            track="Sandown Park", date="2026-09-19"),
]


def test_v4_rekeys_the_retired_stem_duration_rows_and_keeps_the_fullest():
    """UX-4 (b). Until 8caab68 (2026-06-18) a row was keyed "<first-chapter stem>|<total duration
    to 0.1 s>", so a one-chapter open and a full open of one recording were two rows. The key was
    fixed; the rows it had already written were never re-keyed, so the owner's index still holds
    one D24 afternoon three times and the track's PB chart plots it three times on one date.

    v4 re-keys each retired row with ``fingerprint(stem)`` and folds rows that share a key through
    the rule ``upsert`` applies, in file order: the 3-chapter row wins, and it is kept WHOLE — its
    own lap count, best and (retired) ideal together. The 24-lap chapter-2 row's ideal is a minimum
    over 24 laps; printing it beside 57 would mislabel the sample, so it is not borrowed. Every
    other row, its position and its every field, is untouched. The rewrite drops rows, so the
    older file is copied to ``library.json.bak`` before the first save replaces it — once."""
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "library.json")
        original = json.dumps({"version": 3, "entries": _OWNER_SHAPED_V3}, indent=2).encode()
        with open(p, "wb") as f:
            f.write(original)
        assert library.pb_series({"entries": _OWNER_SHAPED_V3}, "MK")[:3] == [
            ("2026-05-23", 68.228), ("2026-05-23", 68.228), ("2026-05-23", 68.44)], \
            "the fixture must reproduce the symptom: one afternoon, three chart points"

        idx = library.load(p)
        d24 = [e for e in idx["entries"] if e["stem"] == "GX010060"]
        assert len(d24) == 1, f"one outing, one row — got {[e['fingerprint'] for e in d24]}"
        assert d24[0] == library._norm_entry({**_OWNER_SHAPED_V3[0], "fingerprint": "GX0060"}), \
            d24[0]
        assert idx["entries"][0] is d24[0], "the merged row keeps the outing's first position"
        assert idx["entries"][1:] == [library._norm_entry(e) for e in _OWNER_SHAPED_V3[3:]], \
            "every other row must come through untouched and in order"
        assert idx["version"] == library.VERSION == 4
        assert library.pb_series(idx, "MK") == [("2026-05-23", 68.228), ("2026-09-18", 67.479)]

        library.save(idx, p)                                   # the first write after upgrading
        with open(p + ".bak", "rb") as f:
            assert f.read() == original, "the pre-migration index must be kept, verbatim"
        assert library.load(p)["entries"] == idx["entries"]
        mtime = os.path.getmtime(p + ".bak")
        library.save(library.load(p), p)                        # …and never again
        assert os.path.getmtime(p + ".bak") == mtime
    print("ok v4: 3 D24 rows -> 1 (57 laps, 3 chapters), 5 rows untouched, v3 file kept as .bak")


def test_v4_leaves_current_keys_alone_and_backs_up_nothing_it_does_not_change():
    """The retired key is recognised exactly: ``"<the row's own stem>|<digits>.<digit>"`` — so a
    clip whose OWN name contains a bar keeps its key. A legacy row and a today's-key row of the
    same chapters are one re-measurement: the later one in the file (written after the key
    changed) wins, as a re-open would. And a v3 index the migration does not change is rewritten
    without taking the backup slot, which may be holding a cleared library."""
    rows = [_v3_row("GX010062|4654.7", "GX010062", 57, 68.3, None,
                    ["GX010062", "GX020062", "GX030062"]),
            {**_v3_row("lap|12.5", "lap|12.5", 3, 40.0, None, []), "track": None},
            _v3_row("hero6|123.4", "hero6", 2, 50.0, None, ["hero6"]),
            _v3_row("GX0062", "GX010062", 58, 68.2, 67.0, ["GX010062", "GX020062", "GX030062"])]
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "library.json")
        with open(p, "w") as f:
            json.dump({"version": 3, "entries": rows}, f)
        got = {e["fingerprint"]: e for e in library.load(p)["entries"]}
        assert sorted(got) == ["GX0062", "hero6", "lap|12.5"], sorted(got)
        assert got["GX0062"]["lap_count"] == 58 and got["GX0062"]["theoretical"] == 67.0

        q = os.path.join(d, "clean.json")
        with open(q, "w") as f:
            json.dump({"version": 3, "entries": _OWNER_SHAPED_V3[3:]}, f)
        library.save(library.load(q), q)
        assert not os.path.exists(q + ".bak"), "a lossless migration must not spend the .bak"
    print("ok v4: a bar in a clip's own name is not a legacy key; a no-op migration keeps no copy")


def test_upsert_writes_v2_trust_flags():
    """A new upsert stores the entry's verified/degraded/dropout flags verbatim (the app sources
    them from the live Session), and they survive save→load."""
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "library.json")
        library.upsert_and_save(
            _entry("GX010060", verified=False, degraded=True, dropout=True), p)
        e = library.load(p)["entries"][0]
        assert e["verified"] is False and e["degraded"] is True and e["dropout"] is True


def test_track_summary_counts_best_pbs_and_trend():
    """track_summary is a light honest read from the TRUSTWORTHY dated series: sessions counts every
    row, best/best_date/pb_count/trend come from pb_series only (a provisional/degraded/dropout best
    never inflates them)."""
    idx = library.empty_index()
    library.upsert(idx, _entry("A", track="MK", date="2024-05-01", best=70.0))
    library.upsert(idx, _entry("B", track="MK", date="2024-06-01", best=69.0))   # new PB
    library.upsert(idx, _entry("C", track="MK", date="2024-07-01", best=68.0))   # new PB
    # A provisional FASTER "best" — counted as a session, but never the best / a PB.
    library.upsert(idx, _entry("P", track="MK", date="2024-08-01", best=50.0, verified=False))
    s = library.track_summary(idx, "MK")
    assert s["sessions"] == 4                       # every row counts
    assert s["best"] == 68.0 and s["best_date"] == "2024-07-01"   # trustworthy best, NOT 50.0
    # 70 → 69 → 68: TWO sessions beat the running best. The first seeds it (nothing to beat yet) —
    # library.pb_moment calls that same session "first", not a PB (QA L11-03).
    assert s["pb_count"] == 2
    assert s["trend"] == "improving"                 # latest trustworthy session holds the record
    # A stalled track: the latest session is off the earlier PB, so nothing was ever beaten.
    idx2 = library.empty_index()
    library.upsert(idx2, _entry("A", track="MK", date="2024-05-01", best=68.0))
    library.upsert(idx2, _entry("B", track="MK", date="2024-06-01", best=70.0))  # slower → stalled
    s2 = library.track_summary(idx2, "MK")
    assert s2["best"] == 68.0 and s2["pb_count"] == 0 and s2["trend"] == "stalled"
    # A brand-new track: one session, no prior best to beat → 0 PBs (it used to report "1 PB").
    idx4 = library.empty_index()
    library.upsert(idx4, _entry("A", track="MK", date="2024-05-01", best=68.0))
    s4 = library.track_summary(idx4, "MK")
    assert s4["sessions"] == 1 and s4["pb_count"] == 0 and s4["trend"] == "single"
    # A track with no trustworthy dated best → sessions counted, best None, trend "none".
    idx3 = library.empty_index()
    library.upsert(idx3, _entry("X", track="MK", date="2024-05-01", best=60.0, verified=False))
    s3 = library.track_summary(idx3, "MK")
    assert s3["sessions"] == 1 and s3["best"] is None and s3["trend"] == "none"
    assert library.track_summary(idx, None) is None


def test_a_pb_inside_timing_precision_reads_level_not_0_00_s_faster():
    """DOMAIN-6 (next-level review, 2026-09-28). A PB beaten by 0.001 s or 0.004 s read "New
    personal best! … 0.00 s faster than your previous best": a celebration of a gap the timing
    cannot resolve, printed to a precision the sentence rounded away. Inside ``PB_PRECISION_S``
    (2√2 × ACCURACY row C's σ, re-derived in test_measured_figures) the toast and the debrief line
    say LEVEL, in both directions, and never print the sub-floor gap in milliseconds; the kinds are
    untouched (still a "beat": the row is the track's best, the compare offer stands). The owner's
    four real PB steps — Sandown 1.476 / 0.164 / 0.104 s and MK 0.749 s — still celebrate."""
    def beat(prior, new, track="Sandown Park"):
        m = library.pb_moment({"entries": [_entry("OLD", track=track, best=prior)]}, track, new,
                              fingerprint_key=library.fingerprint("NEW"))
        assert m is not None and m["kind"] == "beat", (prior, new, m)   # the verdict is unchanged
        return m

    for new in (46.807, 46.804, 46.760):                # 0.001 / 0.004 / 0.048 s under 46.808
        m = beat(46.808, new)
        title, body = library.pb_moment_text(m, fmt_time)
        line = library.pb_standing_text(m, fmt_time)
        assert title == "Level with your personal best", (new, title)
        for text in (title, body, line):
            assert "0.00 s faster" not in text and "New personal best" not in text, (new, text)
            assert "faster" not in text, (new, text)
        assert body == (f"Sandown Park — {fmt_time(new)}, level with your previous best (0:46.808) "
                        f"within timing precision (under 0.07 s apart)."), body
        assert line == (f"Best lap {fmt_time(new)} at Sandown Park, level with your personal best "
                        f"there, within timing precision (under 0.07 s apart)."), line
    for prior, new, track in ((48.552, 47.076, "Sandown Park"), (47.076, 46.912, "Sandown Park"),
                              (46.912, 46.808, "Sandown Park"), (68.228, 67.479, "Daytona MK"),
                              (46.808, 46.700, "Sandown Park")):
        m = beat(prior, new, track)
        title, body = library.pb_moment_text(m, fmt_time)
        assert title == "New personal best!", (prior, new, title)
        assert f"{prior - new:.2f} s faster than your previous best" in body, body
        assert library.pb_standing_text(m, fmt_time).startswith("New personal best at "), m
    # The debrief line's behind branch applies the same floor: a 0.03 s deficit is level, the
    # floor itself is not, and a gap that prints as the same millisecond keeps the tie sentence
    # the debrief has always printed (tests/test_debrief_landing.py pins it for a gap of 0).
    idx = {"entries": [_entry("OLD", track="Sandown Park", best=46.808)]}

    def behind(best):
        s = library.pb_standing_for(True, idx, "Sandown Park", best,
                                    fingerprint_key=library.fingerprint("NEW"))
        assert s is not None and s["kind"] == "behind", s
        return library.pb_standing_text(s, fmt_time)
    assert behind(46.838) == ("Best lap 0:46.838 at Sandown Park, level with your personal best "
                              "there, within timing precision (under 0.07 s apart)."), behind(46.838)
    assert behind(46.8083) == "Best lap 0:46.808 at Sandown Park, level with your personal best " \
                              "there.", behind(46.8083)
    assert behind(46.878) == ("Best lap 0:46.878 at Sandown Park, 0.07 s off your personal best "
                              "there (0:46.808)."), behind(46.878)
    assert library.within_timing_precision(-0.069) and not library.within_timing_precision(0.07)


def test_the_pb_verdict_runs_forward_in_time_only():
    """REG2-GAP-1 (FIRST-OPEN-LOOP-13). The PB verdict partitioned the index by identity only, never
    by date: the FIRST open of an OLDER recording (1 Jun, 46.700) against a LATER row (19 Sep,
    46.808) read "New personal best! … 0.11 s faster than your previous best (0:46.808)", and its
    "previous PB" was the 19 Sep row — forward in time. A row dated strictly after this session is
    not a prior: a faster back-catalogue session is the track's FASTEST, not a new PB, and nothing
    is offered as a "previous" one. These rows carry only the calendar day, so a same-day row and an
    undated one (either side) stay priors, as `focus.recorded_before` keeps them: no guessed order
    (a same-day pair that both carry ``start_ms`` is ordered by it: the test below)."""
    T = "Sandown Park"
    later = _entry("GX010068", track=T, date="2026-09-19", best=46.808)
    idx = {"entries": [later]}
    old = library.fingerprint("GX010050")
    m = library.pb_moment(idx, T, 46.700, fingerprint_key=old, date="2026-06-01")
    assert m is not None and m["kind"] == "fastest", m
    assert library.previous_pb(idx, T, old, date="2026-06-01") is None
    s = library.pb_standing_for(True, idx, T, 46.700, fingerprint_key=old, date="2026-06-01")
    assert s is not None and s["kind"] == "fastest", s
    title, body = library.pb_moment_text(m, fmt_time)
    line = library.pb_standing_text(s, fmt_time)
    for text in (title, body, line):
        assert "First session" not in text and "New personal best" not in text, text
        assert "previous best" not in text, text
    assert title == "Your fastest session logged here", title
    assert body == ("Sandown Park — best lap 0:46.700, recorded 1 Jun, before your later "
                    "sessions here."), body
    assert line == ("Your fastest session logged at Sandown Park: best lap 0:46.700, recorded "
                    "1 Jun, before your later sessions there."), line
    # Inside timing precision of the later best it is level, not "fastest" by 0.005 s.
    lv = library.pb_standing_for(True, idx, T, 46.803, fingerprint_key=old, date="2026-06-01")
    assert lv["kind"] == "fastest" and "level with your personal best" in \
        library.pb_standing_text(lv, fmt_time), lv
    assert "level with your personal best (0:46.808)" in library.pb_moment_text(lv, fmt_time)[1]
    # Older and SLOWER: behind today's PB, as before.
    b = library.pb_standing_for(True, idx, T, 47.2, fingerprint_key=old, date="2026-06-01")
    assert b is not None and b["kind"] == "behind" and b["prior"] == 46.808, b
    # Only TRUSTED later rows end the "first"/"beat" story: a provisional later row is no bar.
    prov = {"entries": [_entry("GX010068", track=T, date="2026-09-19", best=46.0, verified=False)]}
    assert library.pb_moment(prov, T, 46.7, fingerprint_key=old, date="2026-06-01")["kind"] == "first"
    # An earlier prior AND a later row: still no beat over the earlier one.
    mixed = {"entries": [_entry("GX010040", track=T, date="2026-05-01", best=48.0), later]}
    assert library.pb_moment(mixed, T, 47.0, fingerprint_key=old, date="2026-06-01") is None
    assert library.previous_pb(mixed, T, old, date="2026-06-01")["date"] == "2026-05-01"
    assert library.pb_standing_for(True, mixed, T, 47.0, fingerprint_key=old,
                                   date="2026-06-01")["kind"] == "behind"
    # Same day, or an undated side: compared as before (a beat over the other row).
    for row_date, mine in (("2026-06-01", "2026-06-01"), (None, "2026-06-01"),
                           ("2026-09-19", None)):
        ix = {"entries": [_entry("GX010068", track=T, date=row_date, best=46.808)]}
        got = library.pb_moment(ix, T, 46.700, fingerprint_key=old, date=mine)
        assert got is not None and got["kind"] == "beat", (row_date, mine, got)
        assert library.previous_pb(ix, T, old, date=mine)["fingerprint"] == later["fingerprint"]
    # His forward sequence still celebrates three beats, each over the row before it.
    seq = library.empty_index()
    kinds = []
    for i, (date, best) in enumerate((("2026-07-19", 48.552), ("2026-08-30", 47.076),
                                      ("2026-09-05", 46.912), ("2026-09-19", 46.808))):
        e = _entry(f"GX01{i:04d}", track=T, date=date, best=best)
        kinds.append((library.pb_moment(seq, T, best, fingerprint_key=e["fingerprint"],
                                        date=date) or {}).get("kind"))
        library.upsert(seq, e)
    assert kinds == ["first", "beat", "beat", "beat"], kinds


def test_a_same_day_pb_is_ordered_by_the_first_fix_clock():
    """QA W4 REG-1. Two sessions on one day, the 15:00 one (45.475) opened first, then the faster
    09:00 one (44.963): its debrief read "New personal best … 0.51 s faster than your previous best
    (0:45.475)" and offered the 15:00 row as its "previous PB", while the focus block on the same
    page called it older (`focus.recorded_before` orders a same-day pair by ``start_ms``). The PB
    order is now that one rule (`library.recorded_after`): both rows carry the clock, so the later
    afternoon row is no prior — the morning is the track's fastest, with no compare offer."""
    T, day = "Synthetic demo circuit", "2026-09-05"
    am_ms, pm_ms = 1788598800000, 1788620400000          # 09:00 and 15:00 UTC, 5 Sep 2026
    pm = {**_entry("GX019302", track=T, date=day, best=45.475), "start_ms": pm_ms}
    idx = {"entries": [pm]}
    am = library.fingerprint("GX019301")
    m = library.pb_moment(idx, T, 44.963, fingerprint_key=am, date=day, start_ms=am_ms)
    assert m is not None and m["kind"] == "fastest", m
    assert library.previous_pb(idx, T, am, date=day, start_ms=am_ms) is None
    s = library.pb_standing_for(True, idx, T, 44.963, fingerprint_key=am, date=day, start_ms=am_ms)
    assert s is not None and s["kind"] == "fastest", s
    assert "New personal best" not in library.pb_standing_text(s, fmt_time)
    # Forward in time is untouched: the afternoon opened after the morning row beats it.
    amrow = {**_entry("GX019301", track=T, date=day, best=45.475), "start_ms": am_ms}
    pmfp = library.fingerprint("GX019302")
    beat = library.pb_moment({"entries": [amrow]}, T, 44.963, pmfp, date=day, start_ms=pm_ms)
    assert beat is not None and beat["kind"] == "beat", beat
    assert library.previous_pb({"entries": [amrow]}, T, pmfp, day, pm_ms)["stem"] == "GX019301"
    # A legacy same-day row (no clock) cannot be ordered: still a prior, as the focus list keeps it.
    legacy = {"entries": [_entry("GX019302", track=T, date=day, best=45.475)]}
    assert library.pb_moment(legacy, T, 44.963, am, date=day, start_ms=am_ms)["kind"] == "beat"


def test_the_first_open_verdict_is_one_state_in_one_priority_order():
    """QA r4 CODE-3/CODE-6 (FIRST-OPEN-LOOP-6). The first-open verdict was six flags reset and set in
    turn, read back by name nine times, so a renamed one read False in silence. It is one
    `library.Verdict` now, decided by a pure function in the r4 review's priority order (S0-S9),
    and the old names are views of it. Every row of that table, then the view table: which flags
    each state raises (they are NOT exclusive: a first open at an unnamed circuit is both opened_new
    and waiting_for_name), and which states the next timing gesture decides again."""
    V = library.Verdict
    base = dict(demo=False, excluded=False, new=True, partial=False, verified=True, degraded=False,
                track="Sandown Park")
    rows = [  # (what differs from a whole, new, verified, named, clean first open) -> verdict
        ({"excluded": True}, V.EXCLUDED),                        # S0: the sample, or no valid lap
        ({"excluded": True, "demo": True}, V.EXCLUDED),          # S0: the demo with no lap
        ({"demo": True}, V.DEMO),                                # S1
        ({"demo": True, "new": False, "partial": True}, V.DEMO),  # the demo outranks the rest
        ({"partial": True}, V.WAIT_WHOLE),                       # S2
        ({"partial": True, "verified": False}, V.WAIT_WHOLE),    # the whole is asked for first
        ({"partial": True, "new": False}, V.PART_KNOWN),         # S3
        ({"verified": False}, V.WAIT_LINE),                      # S4
        ({"verified": False, "degraded": True, "track": None}, V.WAIT_LINE),
        ({}, V.DECIDED),                                         # S5
        ({"track": None}, V.WAIT_NAME),                          # S6
        ({"degraded": True}, V.DEGRADED),                        # S7
        ({"degraded": True, "track": None}, V.DEGRADED),         # S8 folds into S7 (CODE-2)
        ({"new": False}, V.REOPEN),                              # S9
        ({"new": False, "verified": False, "degraded": True}, V.REOPEN),
    ]
    for diff, want in rows:
        got = library.first_open_verdict(**{**base, **diff})
        assert got is want, (diff, got, want)
    # S10 is the write's outcome, never decided before it.
    decided = {library.first_open_verdict(**{**base, **d}) for d, _ in rows}
    assert decided == set(V) - {V.WRITE_FAILED}, set(V) - decided
    assert library.FIRST_OPENS == {V.DECIDED, V.WAIT_NAME, V.DEGRADED}
    # The views: opened_new, waiting_for_whole, waiting_for_line, waiting_for_name,
    # degraded_first_open, retries. 1 = raised.
    views = {
        V.EXCLUDED:     (0, 0, 0, 0, 0, 0),
        V.DEMO:         (1, 0, 0, 0, 0, 0),
        V.WAIT_WHOLE:   (0, 1, 0, 0, 0, 0),
        V.PART_KNOWN:   (0, 0, 0, 0, 0, 0),
        V.WAIT_LINE:    (0, 0, 1, 0, 0, 1),
        V.DECIDED:      (1, 0, 0, 0, 0, 0),
        V.WAIT_NAME:    (1, 0, 0, 1, 0, 0),
        V.DEGRADED:     (1, 0, 0, 0, 1, 0),
        V.REOPEN:       (0, 0, 0, 0, 0, 0),
        V.WRITE_FAILED: (0, 0, 0, 0, 0, 1),
    }
    assert set(views) == set(V), set(V) - set(views)
    for v, want in views.items():
        got = (v.opened_new, v.waiting_for_whole, v.waiting_for_line, v.waiting_for_name,
               v.degraded_first_open, v.retries)
        assert got == tuple(map(bool, want)), (v, got, want)


def _verdict_ctl(verdict, *, degraded=False, cids=(4, 7)):
    """A controller over a stub window (no Qt, no pacer, no disk) holding `verdict`, for the notice
    and landing tables below. Its session has valid laps on a verified line unless the row says."""
    from studio import library_controller
    shown = []
    session = SimpleNamespace(
        valid_lap_ids=lambda: [0, 1], timing_verified=True,
        timing_quality=SimpleNamespace(degraded=degraded, untrusted=lambda: "GPS fix lost"))
    view = SimpleNamespace(opportunities=SimpleNamespace(shortlist_cids=lambda: list(cids)),
                           show_debrief=lambda *a, **k: shown.append((a, k)))
    ctl = library_controller.LibraryController(SimpleNamespace(session=session, view=view), 0)
    ctl.verdict = verdict
    promoted = []
    ctl.pre_promote_focus = lambda c: promoted.append(list(c)) or list(c)[:1]
    return ctl, promoted


def test_the_session_notice_reads_each_verdicts_clauses_from_the_controller():
    """FIRST-OPEN-LOOP-7 (QA r4 CODE-3 R3). The notice re-derived the verdict from four flag reads
    in app.py, so every verdict PR edited both files. Its first-open wording is the controller's
    now, one `VerdictNotice` per Verdict: the tail the unknown-track clause gets while the verdict
    waits for the line, the clause of its own (a name wait, or too-uncertain timing), and the tail
    the "N of M chapters" clause gets while it waits for the whole recording. Wording verbatim."""
    from studio.library_controller import VerdictNotice
    V = library.Verdict
    line = "; your PB and debrief wait for it"
    whole = "; your PB and focus list wait for it"
    name = ("unnamed circuit — File ▸ Save as track… names it; your PB and focus list wait for "
            "that")
    unsure = "GPS fix lost: too uncertain to judge a PB or set a focus list, so no debrief"
    rows = {  # verdict -> (on clean timing, on degraded timing)
        V.EXCLUDED: (VerdictNotice(), VerdictNotice()),
        V.DEMO: (VerdictNotice(), VerdictNotice()),
        V.WAIT_WHOLE: (VerdictNotice(whole_wait=whole), VerdictNotice(whole_wait=whole)),
        V.PART_KNOWN: (VerdictNotice(), VerdictNotice()),
        V.WAIT_LINE: (VerdictNotice(line_wait=line), VerdictNotice(clause=unsure)),
        V.DECIDED: (VerdictNotice(), VerdictNotice()),
        V.WAIT_NAME: (VerdictNotice(clause=name), VerdictNotice(clause=name)),
        V.DEGRADED: (VerdictNotice(clause=unsure), VerdictNotice(clause=unsure)),
        V.REOPEN: (VerdictNotice(), VerdictNotice()),
        V.WRITE_FAILED: (VerdictNotice(), VerdictNotice()),
    }
    assert set(rows) == set(V), set(V) - set(rows)
    for v, (clean, rough) in rows.items():
        assert _verdict_ctl(v)[0].verdict_notice() == clean, (v, "clean")
        assert _verdict_ctl(v, degraded=True)[0].verdict_notice() == rough, (v, "degraded")
    # The name wait stands only where the app put it: valid laps on the trusted line.
    ctl, _ = _verdict_ctl(V.WAIT_NAME)
    ctl.win.session.timing_verified = False
    assert ctl.verdict_notice() == VerdictNotice()


def test_the_debrief_landing_is_the_controllers_decision():
    """FIRST-OPEN-LOOP-7: `_land_on_debrief` re-read opened_new and degraded_first_open and
    assembled the debrief's four arguments from four controller calls; `landing()` decides it now,
    a frozen `Landing` or None. Nothing is promoted on a load that does not land."""
    from studio.library_controller import DEMO_DEBRIEF_LINE, NAME_WAIT_LINE, Landing
    V = library.Verdict
    for v in (V.EXCLUDED, V.WAIT_WHOLE, V.PART_KNOWN, V.WAIT_LINE, V.DEGRADED, V.REOPEN,
              V.WRITE_FAILED):
        ctl, promoted = _verdict_ctl(v)
        assert ctl.landing() is None and promoted == [], v
    ctl, promoted = _verdict_ctl(V.DECIDED, cids=())
    assert ctl.landing() is None and promoted == [], "nothing ranked: no debrief"
    ctl, promoted = _verdict_ctl(V.DECIDED)
    assert ctl.landing() == Landing(pb_line=None, promoted=[4], compare=False, saved=True)
    assert promoted == [[4, 7]], promoted
    ctl, _ = _verdict_ctl(V.WAIT_NAME)
    assert ctl.landing() == Landing(pb_line=NAME_WAIT_LINE, promoted=[4], compare=False,
                                    saved=True)
    ctl, _ = _verdict_ctl(V.DEMO)
    ctl.demo_preview = True
    assert ctl.landing() == Landing(pb_line=DEMO_DEBRIEF_LINE, promoted=[4], compare=False,
                                    saved=False)


def test_a_refused_row_keeps_the_first_open_verdict_and_a_reopen_stays_one(monkeypatch):
    """CODE-6 at the load: a first open whose row the disk refused is WRITE_FAILED (the drag or the
    next open decides it again: tests/test_debrief_lands_right.py walks the drag), not a load that
    decided nothing; and a refused re-open is still a re-open, which no later gesture re-decides.
    The demo rider: any file under <app-support>/demo/ is the demo, the orphaned v1 cache too."""
    if not _pacer_available():
        print("skip test_a_refused_row_keeps_the_first_open_verdict_and_a_reopen_stays_one (no pacer)")
        return
    from studio import app as studio_app
    from studio import demo, library_controller
    from studio.library import Verdict

    def refuse(*_a, **_k):
        raise OSError(13, "Permission denied")
    with tempfile.TemporaryDirectory() as d:
        monkeypatch.setattr(library, "_app_support_dir", lambda: d)
        monkeypatch.setattr(demo, "_app_support_dir", lambda: d)
        monkeypatch.setattr(library, "upsert_and_save", refuse)
        win = studio_app.StudioWindow.__new__(studio_app.StudioWindow)
        ctl = library_controller.LibraryController(win, studio_app.STATUS_MS)
        assert ctl.verdict is Verdict.EXCLUDED and not ctl.opened_new   # before any load
        win.session = SimpleNamespace(
            valid_lap_ids=lambda: [0, 1], timing_verified=True,
            timing_quality=SimpleNamespace(degraded=False),
            library_entry=lambda paths: _entry("GX010060", track="MK", laps=2))
        ctl.update_library(["/m/GX010060.MP4"])
        assert ctl.verdict is Verdict.WRITE_FAILED and win._library_unwritable, ctl.verdict
        assert not ctl.opened_new and not ctl.waiting_for_name and ctl.pb_standing is None
        library.save({**library.empty_index(), "entries": [_entry("GX010060", track="MK")]})
        ctl.update_library(["/m/GX010060.MP4"])
        assert ctl.verdict is Verdict.REOPEN, ctl.verdict
        old = os.path.join(d, "demo", "demo-data-v1", "pacer-synthetic-demo.mp4")
        assert library_controller.LibraryController._is_demo([old]), "the v1 cache is not the demo"
        assert library_controller.LibraryController._is_demo([demo.demo_cache_path()])
        assert not library_controller.LibraryController._is_demo(
            [os.path.join(d, "demo-elsewhere.mp4"), os.path.join(d, "GX010060.MP4")])


def test_app_support_path_uses_patched_seam(monkeypatch):
    """library_path() resolves through _app_support_dir — patching that seam (the test idiom)
    fully diverts reads/writes away from the user's real ~/Library."""
    with tempfile.TemporaryDirectory() as d:
        monkeypatch.setattr(library, "_app_support_dir", lambda: d)
        assert library.library_path() == os.path.join(d, "library.json")
        library.upsert_and_save(_entry("GX010060"))   # no explicit path → patched dir
        assert os.path.exists(os.path.join(d, "library.json"))
        assert len(library.load()["entries"]) == 1            # default-path load sees it


# ============================================================ dialog (offscreen Qt)

class _OpenSpy:
    """Records the paths passed to the dialog's open callback (the app's _load)."""

    def __init__(self):
        self.calls = []

    def __call__(self, paths):
        self.calls.append(list(paths))


def _two_entry_index(tmp_present_paths):
    """An index with two entries: one PRESENT (paths exist on disk) and one MISSING. Returns
    (index, present_fingerprint, missing_fingerprint)."""
    idx = library.empty_index()
    present = _entry("GX010060", track="MK", date="2024-05-01", best=70.0,
                     paths=tmp_present_paths)
    missing = _entry("GX010062", track="MK", date="2024-06-01", best=68.0,
                     paths=["/definitely/missing/GX010062.MP4"])
    library.upsert(idx, present)
    library.upsert(idx, missing)
    return idx, present["fingerprint"], missing["fingerprint"]


def _row_with_date(dlg, date_text):
    """The table row index whose DATE cell renders `date_text` (the table is sorted, so insertion
    order ≠ row order — find by value)."""
    return next(r for r in range(dlg.table.rowCount())
               if dlg.table.item(r, _COL_DATE).text() == date_text)


def test_dialog_lists_both_entries_sorted():
    """The dialog lists every entry; sorted DESCENDING by date (newest first) the missing
    (2024-06-01) row is above the present (2024-05-01) row."""
    with tempfile.NamedTemporaryFile(suffix=".MP4") as real:
        idx, _, _ = _two_entry_index([real.name])
        dlg = LibraryDialog(idx, _OpenSpy())
        assert dlg.table.rowCount() == 2
        # Row 0 under the default newest-first date sort is the LATER date.
        assert dlg.table.item(0, _COL_DATE).text() == "2024-06-01"
        assert dlg.table.item(1, _COL_DATE).text() == "2024-05-01"
        # Best column carries the numeric sort key (seconds), so it orders by value.
        assert dlg.table.item(1, _COL_BEST).data(NUM_ROLE) == 70.0
        dlg.deleteLater()


def test_dialog_ideal_column_never_reprints_the_best_lap_cell():
    """The fourth column is the IDEAL lap, and it must never be a copy of the third.

    It was headed "Theoretical" and printed the sum of the session-best SECTOR splits. Sector lines
    default to none, and a lap with no sector line is one sub-sector whose split is its lap time —
    so on every recording the owner has, the two columns rendered the same string, and unlike the
    Stats tile and the CSV trailer this column was never gated. Three states, three behaviours:

      * a real stitched ideal  → the time, right there;
      * a pre-v3 entry whose value the migration retired → em dash + "open it again";
      * no ideal from THIS build (its own stamp: no corners found) → em dash + "re-opening will
        not change it" — the case the row's `ideal_version` now tells apart from the one above;
      * an ideal equal to the best lap (one lap won every segment) → em dash + why.

    The two em-dash cases are told apart on HOVER, because "—" alone reads as missing data and one
    of the two has an action attached to it."""
    from studio.library_dialog import (
        _HEADERS,
        _IDEAL_NO_CORNERS_TIP,
        _IDEAL_ONE_DONOR_TIP,
        _IDEAL_STALE_TIP,
    )

    assert _HEADERS[_COL_THEO] == "Ideal lap", _HEADERS
    idx = {"version": library.VERSION, "entries": [
        _entry("GX010060", date="2024-05-01", best=68.400, theo=67.312),   # stitched
        _entry("GX010061", date="2024-05-02", best=68.400, theo=None,      # retired by migration
               ideal_version=None),
        _entry("GX010064", date="2024-05-05", best=68.400, theo=None),     # no corners, today
        _entry("GX010062", date="2024-05-03", best=68.400, theo=68.400),   # one donor
        # ...and a tie that is only a tie once rendered: `fmt_time` prints milliseconds, so a
        # 0.3 ms "gain" is two identical cells, which is the thing being prevented.
        _entry("GX010063", date="2024-05-04", best=68.400, theo=68.4003),
    ]}
    dlg = LibraryDialog(idx, _OpenSpy())
    want = {
        "2024-05-01": ("1:07.312", None),
        "2024-05-02": ("—", _IDEAL_STALE_TIP),
        "2024-05-03": ("—", _IDEAL_ONE_DONOR_TIP),
        "2024-05-04": ("—", _IDEAL_ONE_DONOR_TIP),
        "2024-05-05": ("—", _IDEAL_NO_CORNERS_TIP),
    }
    for date, (text, reason) in want.items():
        row = _row_with_date(dlg, date)
        cell = dlg.table.item(row, _COL_THEO)
        best_cell = dlg.table.item(row, _COL_BEST)
        assert cell.text() == text, (date, cell.text())
        assert cell.text() != best_cell.text() or text == "—", (date, cell.text())
        if reason is None:
            assert not cell.toolTip().startswith("Ideal lap:"), (date, cell.toolTip())
        else:
            assert cell.toolTip().startswith(reason), (date, cell.toolTip())
            # the row's file identity is APPENDED, never replaced — every cell keeps it
            assert dlg.table.item(row, _COL_DATE).toolTip() in cell.toolTip(), date
        # A withheld value must not sort as a lap time either (blank key, not 0.0).
        assert cell.data(NUM_ROLE) == (None if text == "—" else 67.312), date
    dlg.deleteLater()


def test_the_table_shows_the_sample_its_two_time_columns_are_minima_over():
    """BOTH TIME COLUMNS RANK AN ORDER STATISTIC, so the row carries the sample.

    `Best lap` is the minimum of the session's lap times and `Ideal lap` is a sum of per-segment
    minima over the same laps; both therefore fall as a session gets longer, and a cross-session
    ranking of either is partly a ranking of session length. The demonstration is in the owner's
    own library: Sandown chapter 1 (23 laps) stores 48.983 / 47.941 and Sandown chapters 1-3
    (59 laps) — the SAME driving, one recording a superset of the other — stores 48.515 / 47.375.
    0.47 s and 0.57 s apart, entirely on lap count. Those are the two rows this test builds.

    WHY A COLUMN AND NOT A SORT REFUSAL on `Ideal lap`, which was the obvious alternative:
    measured over random subsets of the clean laps, the ideal falls 0.169-0.742 s per doubling of
    lap count and the BEST LAP falls 0.082-0.785 s — the same order of magnitude on all five of
    the owner's working-set recordings, and on Sandown 3h's first chapter the best lap falls the
    faster of the two (corner_model.IdealSample, T16b). Un-sorting one
    column while the other kept its sort would advertise a distinction the numbers do not support,
    so BOTH sorts stay and the confound is named for the row. This test pins that decision: it
    fails if either time column loses its sort, and it fails if the sample stops being shown."""
    from studio.library_dialog import _HEADERS
    idx = {"version": library.VERSION, "entries": [
        _entry("GX010059", track="Sandown", date="2026-05-09", laps=23,
               best=48.9826803911227, theo=47.940671969822304),
        _entry("GX020059", track="Sandown", date="2026-05-10", laps=59,
               best=48.51475683761055, theo=47.37510283251338),
    ]}
    dlg = LibraryDialog(idx, _OpenSpy())
    t = dlg.table
    assert _HEADERS[_COL_LAPS] == "Laps", _HEADERS
    # 7 since the session record landed: the five time/identity columns plus Conditions and Tyres,
    # which say whether two rows of the two time columns are comparable at all
    # (tests/test_session_record.py owns those two; this file owns the five below them).
    assert t.columnCount() == len(_HEADERS) == 7

    short = _row_with_date(dlg, "2026-05-09")
    long_ = _row_with_date(dlg, "2026-05-10")
    assert t.item(short, _COL_LAPS).text() == "23"
    assert t.item(long_, _COL_LAPS).text() == "59"
    # The measured confound, on the rendered strings: the longer session wins BOTH columns.
    assert t.item(long_, _COL_THEO).text() < t.item(short, _COL_THEO).text()
    assert t.item(long_, _COL_BEST).text() < t.item(short, _COL_BEST).text()

    # It sorts as a NUMBER, like the three columns it sits among — "9" must not sort above "23".
    assert t.item(short, _COL_LAPS).data(NUM_ROLE) == 23.0
    assert t.item(long_, _COL_LAPS).data(NUM_ROLE) == 59.0
    t.sortItems(_COL_LAPS, Qt.AscendingOrder)
    assert [t.item(r, _COL_LAPS).text() for r in range(t.rowCount())] == ["23", "59"]
    t.sortItems(_COL_LAPS, Qt.DescendingOrder)
    assert [t.item(r, _COL_LAPS).text() for r in range(t.rowCount())] == ["59", "23"]

    # BOTH time columns keep their sort — the decision above, asserted rather than described.
    for col in (_COL_BEST, _COL_THEO):
        t.sortItems(col, Qt.AscendingOrder)
        assert [t.item(r, _COL_LAPS).text() for r in range(t.rowCount())] == ["59", "23"], col
    assert t.isSortingEnabled()

    # The MECHANISM is on the three headers it is about, and nowhere else: the cell hovers are
    # spoken for by the row's file identity (the only thing telling two same-day sessions apart),
    # which the sample must not have displaced.
    tips = [t.horizontalHeaderItem(c).toolTip() for c in range(t.columnCount())]
    assert tips[_COL_DATE] == "" and tips[_COL_TRACK] == "", tips
    # The Laps header says what the count IS FOR; the two time headers carry the measured rate,
    # each for its own column, so neither can be read as the only sampled one.
    assert "the sample the two time columns are a minimum over" in tips[_COL_LAPS]
    for col in (_COL_BEST, _COL_THEO):
        assert "per doubling of lap count" in tips[col], (col, tips[col])
        assert "Laps column" in tips[col] or "their Laps" in tips[col], (col, tips[col])
    for col in range(t.columnCount()):
        cell = t.item(0, col)
        assert dlg.table.item(0, _COL_DATE).toolTip().split("\n")[0] in cell.toolTip(), col

    # A no-laps row prints its true 0 rather than a dash: it is the count, and it is why the row
    # is quarantined (_entry_junk reads the same field).
    idx2 = {"version": library.VERSION,
            "entries": [_entry("GX010099", date="2026-01-01", laps=0, best=None, theo=None)]}
    dlg2 = LibraryDialog(idx2, _OpenSpy())
    assert _entry_junk(idx2["entries"][0])
    assert dlg2.table.item(0, _COL_LAPS).text() == "0"
    dlg2.deleteLater()
    dlg.deleteLater()
    print("test_the_table_shows_the_sample_its_two_time_columns_are_minima_over OK")


def test_dialog_pb_chart_hides_pyqtgraph_chrome():
    """P3: the PB-progression mini-chart is a read-only display, so it must not sprout pyqtgraph's
    developer chrome — the little "A" auto-range button that appears under the cursor, or the
    right-click plot menu."""
    with tempfile.NamedTemporaryFile(suffix=".MP4") as real:
        idx, _, _ = _two_entry_index([real.name])
        dlg = LibraryDialog(idx, _OpenSpy())
        assert dlg.pb_plot.getPlotItem().buttonsHidden, "PB chart still shows the 'A' button"
        assert not dlg.pb_plot.getPlotItem().menuEnabled(), "PB chart still has the plot menu"
        dlg.deleteLater()


def _pb_pens(dlg):
    """The PB chart's cosmetic pyqtgraph pens as {name: (width, colour)} — a cosmetic pen's width
    IS device px, so these numbers are what the chart actually draws on the screen it is on."""
    pens = {
        "left axis": dlg.pb_plot.getAxis("left").pen(),
        "bottom axis": dlg.pb_plot.getAxis("bottom").pen(),
        "PB line": dlg._pb_curve.opts["pen"],
        "marker outline": dlg._pb_curve.opts["symbolPen"],
    }
    return {k: (p.widthF(), p.color().name()) for k, p in pens.items()}


def test_pb_chart_line_weights_are_logical_pixels_not_device_pixels():
    """QA W11-03. The PB progression chart built its pens as MODULE CONSTANTS (`_PB_PEN =
    pg.mkPen(C.accent, width=2)`) and penned its axes from a bare colour. A pyqtgraph pen is
    cosmetic, so its width is in DEVICE pixels: those are 2 and 1 device px at every ratio, i.e.
    half weight on a Retina panel — while the charts and the map, converted by #175, scale. The
    guard that was supposed to catch this walked a hard-coded list of two other file names.

    A module constant cannot be right on both screens whatever it is set to, which is why the pens
    are accessors and the dialog re-issues them when it is shown and when its ratio changes."""
    from PySide6.QtCore import QEvent

    from studio import theme
    try:
        dlg = _wired_dialog(_many_entries())
        dlg.show()
        _settle()
        at_1 = _pb_pens(dlg)
        assert {w for w, _c in at_1.values()} == {1.0, 2.0}, at_1
        assert at_1["PB line"][0] == 2.0, at_1

        dlg.devicePixelRatioF = lambda: 2.0          # dragged onto the Retina panel
        dlg.event(QEvent(QEvent.Type.DevicePixelRatioChange))
        _settle()
        at_2 = _pb_pens(dlg)
        assert {k: w for k, (w, _c) in at_2.items()} == {
            k: w * 2 for k, (w, _c) in at_1.items()}, (
            f"on a DPR-2 screen (theme.pen_scale()={theme.pen_scale()}) the PB chart still draws "
            f"{at_2} device px, i.e. half its design weight: was {at_1}")
        assert theme.pen_scale() == 2.0
        assert ({c for _w, c in at_2.values()} == {c for _w, c in at_1.values()}), (at_1, at_2)

        dlg.devicePixelRatioF = lambda: 1.0          # …and back to the external monitor
        dlg.event(QEvent(QEvent.Type.DevicePixelRatioChange))
        _settle()
        assert _pb_pens(dlg) == at_1, (at_1, _pb_pens(dlg))
        dlg.hide()
        dlg.deleteLater()
    finally:
        theme.set_pen_scale(1.0)


def test_dialog_sort_by_best_orders_numerically():
    """Sorting the Best column ascending puts the fastest lap first (68.0 < 70.0) — numeric, not
    lexical."""
    with tempfile.NamedTemporaryFile(suffix=".MP4") as real:
        idx, _, _ = _two_entry_index([real.name])
        dlg = LibraryDialog(idx, _OpenSpy())
        dlg.table.sortItems(_COL_BEST, Qt.AscendingOrder)
        assert dlg.table.item(0, _COL_BEST).data(NUM_ROLE) == 68.0
        assert dlg.table.item(1, _COL_BEST).data(NUM_ROLE) == 70.0
        dlg.deleteLater()


def test_dialog_open_routes_through_callback():
    """Selecting a PRESENT row enables Open; clicking it calls the injected open callback with
    that recording's paths (the app passes _load → re-loads the recording)."""
    with tempfile.NamedTemporaryFile(suffix=".MP4") as real:
        idx, _, _ = _two_entry_index([real.name])
        spy = _OpenSpy()
        dlg = LibraryDialog(idx, spy)
        # Select the present row (the 2024-05-01 one — found by value, not a fixed row index).
        dlg.table.selectRow(_row_with_date(dlg, "2024-05-01"))
        assert dlg.open_btn.isEnabled()
        dlg.open_btn.click()
        assert spy.calls == [[real.name]], spy.calls
        dlg.deleteLater()


def test_dialog_missing_file_row_greyed_and_not_openable():
    """A missing-file row is greyed and never opens — but it IS selectable (QA VIEW-6: a click on
    it used to leave the selection, and an enabled Open, on another recording). Selecting it is
    what disables Open and brings up the line that says where the footage was
    (tests/test_library_truth.py)."""
    with tempfile.NamedTemporaryFile(suffix=".MP4") as real:
        idx, _, _ = _two_entry_index([real.name])
        spy = _OpenSpy()
        dlg = LibraryDialog(idx, spy)
        # Find the MISSING row (its date cell carries MISSING_ROLE True).
        missing_row = next(
            r for r in range(dlg.table.rowCount())
            if dlg.table.item(r, _COL_DATE).data(MISSING_ROLE))
        date_item = dlg.table.item(missing_row, _COL_DATE)
        # Greyed, but enabled + selectable, across the row.
        assert date_item.flags() & Qt.ItemIsEnabled
        assert date_item.flags() & Qt.ItemIsSelectable
        assert "(file missing)" in dlg.table.item(missing_row, _COL_TRACK).text()
        # Selecting it disables Open, and the open path is a no-op on it (guard in _open_selected).
        dlg.table.clearSelection()
        dlg.table.selectRow(missing_row)
        assert dlg.table.selectionModel().selectedRows()[0].row() == missing_row
        assert not dlg.open_btn.isEnabled()
        dlg._open_selected()
        assert spy.calls == []
        dlg.deleteLater()


def test_dialog_double_click_opens_present_row():
    """Double-clicking a present row opens it (same path as the Open button)."""
    with tempfile.NamedTemporaryFile(suffix=".MP4") as real:
        idx, _, _ = _two_entry_index([real.name])
        spy = _OpenSpy()
        dlg = LibraryDialog(idx, spy)
        present_row = _row_with_date(dlg, "2024-05-01")   # the present row (found by value)
        dlg.table.selectRow(present_row)
        dlg.table.itemDoubleClicked.emit(dlg.table.item(present_row, _COL_DATE))
        assert spy.calls == [[real.name]]
        dlg.deleteLater()


def test_dialog_pb_chart_plots_best_vs_date():
    """The PB mini-chart plots best-vs-date for the selected row's track. Two MK sessions →
    two points, x ascending by date, y the best laps."""
    idx = library.empty_index()
    library.upsert(idx, _entry("A", track="MK", date="2024-05-01", best=70.0,
                               paths=[]))
    library.upsert(idx, _entry("B", track="MK", date="2024-06-01", best=68.0,
                               paths=[]))
    dlg = LibraryDialog(idx, _OpenSpy())
    # Force the PB chart to the MK track and read the plotted series back.
    dlg._show_pb("MK")
    xs, ys = dlg._pb_curve.getData()
    assert list(ys) == [70.0, 68.0]                  # best laps in date order
    assert xs[0] < xs[1]                             # dates ascending on the time axis
    assert len(xs) == 2
    dlg.deleteLater()


def _utc_ms(date, hour):
    import datetime
    y, m, d = (int(x) for x in date.split("-"))
    return int(datetime.datetime(y, m, d, hour, tzinfo=datetime.UTC).timestamp() * 1000)


def _pb_chart(rows):
    """The dialog's PB chart over `rows` ((stem, date, best, start hour or None[, rotation])):
    (x positions in days from the range's start, range in days, [(spacing, labels)] the bottom
    axis prints). Laid out at the dialog's opening size."""
    idx = library.empty_index()
    for stem, date, best, hour, *rot in rows:
        e = _entry(stem, track="MK", date=date, best=best, paths=[])
        if hour is not None:
            e["start_ms"] = _utc_ms(date, hour)
        if rot:
            e["rotation"] = rot[0]
        library.upsert(idx, e)
    dlg = LibraryDialog(idx, _OpenSpy())
    dlg.resize(880, 740)
    dlg.show()
    _APP.processEvents()
    dlg._show_pb("MK", rows[0][4] if len(rows[0]) > 4 else 0)
    _APP.processEvents()
    axis = dlg.pb_plot.getPlotItem().getAxis("bottom")
    (lo, hi), _ = dlg.pb_plot.getPlotItem().getViewBox().viewRange()
    levels = axis.tickValues(lo, hi, axis.width())
    labels = [(sp, axis.tickStrings(v, axis.scale, sp)) for sp, v in levels]
    xs, ys = dlg._pb_curve.getData()
    out = ([(x - lo) / 86400.0 for x in xs], list(ys), (hi - lo) / 86400.0, labels)
    dlg.close()
    dlg.deleteLater()
    return out


def test_the_pb_chart_reads_sessions_on_one_day():
    """cool/library-same-day (discovery6 B-workflow P2). A race day is several heats — several
    recordings — on one date, and each sat at its date's midnight: two stacked on ONE vertical
    line and the axis zoomed into that zero-width span, ticking "59.600 … 01:00:00". A lone session
    had a 48-hour window ticked in hours ("06:00 … Mon 01 … 18:00"). Now a date's sessions spread
    across their day in the order they were driven, the window is whole days, and the axis never
    ticks finer than a day: ISO dates up to two weeks, pyqtgraph's month/day levels beyond."""
    day = 86400.0

    def check(rows, n_days_min, ticks=None):
        xs, ys, span, labels = _pb_chart(rows)
        assert span >= n_days_min, (rows, span)
        assert len(set(round(x, 6) for x in xs)) == len(xs), ("two points on one line", xs)
        assert all(sp >= day for sp, _l in labels), ("a tick finer than a day", labels)
        printed = [t for _sp, lab in labels for t in lab]
        assert not any(":" in t or t[:2].isdigit() and "." in t for t in printed), printed
        if ticks is not None:
            assert printed == ticks, printed
        return xs, ys

    # One session: its day in the middle of a ~2-day window, ticked once, with its date.
    xs, _ = check([("A", "2026-06-01", 44.95, 10)], 1.5, ["2026-06-01"])
    assert 0.8 < xs[0] < 1.1, xs
    # Two and three heats on one day: apart, in driven order (the earlier start first, whatever
    # its time), inside that day, the axis a single date.
    xs, ys = check([("A", "2026-06-01", 44.95, 14), ("B", "2026-06-01", 45.30, 10)], 1.5,
                   ["2026-06-01"])
    assert ys == [45.30, 44.95] and xs[0] < xs[1] and xs[1] - xs[0] > 0.25, (xs, ys)
    xs, _ = check([("A", "2026-06-01", 45.1, 9), ("B", "2026-06-01", 44.9, 11),
                   ("C", "2026-06-01", 44.8, 15)], 1.5, ["2026-06-01"])
    assert xs == sorted(xs) and xs[-1] - xs[0] > 0.4, xs
    # Two days apart, and a race day plus another day: each day labelled once, by its date.
    check([("A", "2026-06-01", 45.1, 10), ("B", "2026-06-03", 44.9, 10)], 3,
          ["2026-06-01", "2026-06-02", "2026-06-03"])
    xs, _ = check([("A", "2026-06-01", 45.1, 9), ("B", "2026-06-01", 44.9, 13),
                   ("C", "2026-06-08", 44.7, 10)], 8)
    assert xs[1] - xs[0] < 1 and xs[2] - xs[1] > 6, xs
    # A year apart: pyqtgraph's own levels (months), still nothing under a day.
    check([("A", "2025-06-01", 46.1, 10), ("B", "2026-06-01", 44.9, 10)], 365)
    # A row with no stored start (written before start_ms) still gets its own place on its day.
    xs, _ = check([("A", "2026-06-01", 44.95, None), ("B", "2026-06-01", 45.3, None)], 1.5)
    print("ok PB chart: 1 / 2 / 3 same-day / 2 days / same day + another / a year — "
          "every point apart, whole days, no tick under a day")


def test_the_pb_chart_same_day_keeps_one_direction():
    """#608 (cool/pb-per-direction) with a race day: two heats each way round on one date chart
    only the selected way's two, spread across the day."""
    xs, ys, _span, _labels = _pb_chart([("A", "2026-06-01", 44.95, 9, 1),
                                        ("B", "2026-06-01", 46.10, 10, -1),
                                        ("C", "2026-06-01", 44.80, 13, 1),
                                        ("D", "2026-06-01", 46.00, 15, -1)])
    assert ys == [44.95, 44.80] and xs[0] < xs[1], (xs, ys)
    print("ok PB chart: one way round on a race day")


def test_the_pb_chart_labels_its_own_dates_when_it_thins():
    """Review of cool/library-same-day (P2). A span with more days than room for ISO labels thins
    them — and thinning from the range's first day (with a padding that pulled in the empty day
    before the first session) labelled 05-31, 06-02 … and neither 06-01 nor 06-08 on a chart of
    06-01, 06-08, 06-10. The days that HAVE a session are kept first (the first one always), the
    labels never touch, and a whole-day count decides the switch: 13 and 14 days tick ISO dates,
    15 days pyqtgraph's levels."""
    from studio.library_dialog import _DAY_TICKS_MAX_DAYS

    _xs, _ys, span, labels = _pb_chart([("A", "2026-06-01", 45.1, 10),
                                        ("B", "2026-06-08", 44.9, 10),
                                        ("C", "2026-06-10", 44.8, 10)])
    # Under half a day of padding while dates are ticked: no empty day pulled in at either end.
    assert span <= 10 + 2 * 0.45 + 1e-6, span
    printed = labels[0][1]
    assert "2026-06-01" in printed and "2026-06-08" in printed, printed
    assert "2026-05-31" not in printed, printed
    # A span that cannot label every day: 13 whole days at the dialog's size.
    _xs, _ys, _span, labels = _pb_chart([("A", "2026-06-01", 45.1, 10),
                                         ("B", "2026-06-13", 44.9, 10)])
    ((_spacing, printed),) = labels
    assert printed[0] == "2026-06-01" and "2026-06-13" in printed, printed
    assert len(printed) < 13, ("every day labelled: no thinning was needed", printed)
    # ...and the kept labels keep their distance (never two neighbouring days).
    days = sorted(int(p[-2:]) for p in printed)
    gaps = [b - a for a, b in zip(days, days[1:], strict=False)]
    assert min(gaps) >= 2, printed
    for n_days, iso in ((13, True), (_DAY_TICKS_MAX_DAYS, True), (15, False)):
        last = f"2026-06-{n_days:02d}"
        _xs, _ys, _span, labels = _pb_chart([("A", "2026-06-01", 45.1, 10),
                                             ("B", last, 44.9, 10)])
        flat = [t for _sp, lab in labels for t in lab]
        assert all(t.startswith("2026-") for t in flat) == iso and flat, (n_days, flat)
    print("ok PB chart: the chart's own dates labelled when thinning; 13/14 ISO, 15 levels")


def test_the_pb_chart_y_range_is_one_continuous_rule():
    """Review (P3): ±1 s around a flat series (0.09 s between two heats is not a cliff), else
    ±0.55 of the spread — continuous at a 2 s spread, so 1.9 s and 2.1 s look alike and no marker
    sits on the frame."""
    from studio.library_dialog import _pb_y_range
    lo, hi = _pb_y_range([44.95, 45.04])
    assert abs((hi - lo) - 2.0) < 1e-9 and lo < 44.95 and hi > 45.04, (lo, hi)
    for spread in (1.9, 2.0, 2.1, 6.0):
        lo, hi = _pb_y_range([44.0, 44.0 + spread])
        assert hi - lo >= 1.1 * spread - 1e-9 and hi - lo >= 2.0, (spread, lo, hi)
        assert lo <= 44.0 - 0.05 * spread + 1e-9 and hi >= 44.0 + 1.05 * spread - 1e-9
    a, b = (_pb_y_range([44.0, 44.0 + s]) for s in (1.9, 2.1))
    assert (a[1] - a[0]) < (b[1] - b[0]) < 1.2 * (a[1] - a[0]), (a, b)
    # Through the dialog: two heats 0.09 s apart on a 2 s window, not a full-height cliff.
    _xs, ys, _span, _labels = _pb_chart([("A", "2026-06-01", 45.04, 9),
                                         ("B", "2026-06-01", 44.95, 14)])
    assert ys == [45.04, 44.95], ys


def test_the_race_day_summary_reads_in_driven_order():
    """Review (P2): the summary beside the chart (`track_summary`) read `pb_series`, ordered by
    best within a date, so heats driven 45.30 then 44.95 on one day said "off your PB" beside a
    chart drawing them improving. It reads the driven order now: the later heat beat the running
    best (1 PB) and holds it (improving). Its only consumer is the dialog's summary line; the
    Library table keeps its own order."""
    idx = library.empty_index()
    for stem, best, hour in (("A", 45.30, 9), ("B", 44.95, 14)):
        e = _entry(stem, track="MK", date="2026-06-01", best=best, paths=[])
        e["start_ms"] = _utc_ms("2026-06-01", hour)
        library.upsert(idx, e)
    s = library.track_summary(idx, "MK")
    assert (s["trend"], s["pb_count"], s["best"], s["best_date"]) == (
        "improving", 1, 44.95, "2026-06-01"), s
    dlg = LibraryDialog(idx, _OpenSpy())
    dlg._show_summary("MK")
    line = dlg._summary.text()
    dlg.deleteLater()
    assert "improving" in line and "off your PB" not in line and "1 PB" in line, line
    # Driven the other way round (the faster heat first), the day is "off your PB".
    idx = library.empty_index()
    for stem, best, hour in (("A", 44.95, 9), ("B", 45.30, 14)):
        e = _entry(stem, track="MK", date="2026-06-01", best=best, paths=[])
        e["start_ms"] = _utc_ms("2026-06-01", hour)
        library.upsert(idx, e)
    s = library.track_summary(idx, "MK")
    assert (s["trend"], s["pb_count"]) == ("stalled", 0), s


def test_the_library_summary_reads_a_level_day_as_the_debrief_does():
    """cool/library-level-pb (disc9). The debrief said "level with your personal best … (under 0.07
    s apart)" while the Library's summary line said "1 PB · improving" for the SAME session:
    `track_summary` counted any faster best as a PB. It now follows the debrief's PB-line rule
    (`library.within_timing_precision`) for the PB count and the trend word, in both directions."""
    def summary(bests):
        idx = library.empty_index()
        for i, best in enumerate(bests):
            library.upsert(idx, _entry(f"S{i}", track="MK", date=f"2026-06-{i + 1:02d}",
                                       best=best, paths=[]))
        return idx, library.track_summary(idx, "MK")

    step = library.PB_PRECISION_S
    # 0.05 s under the earlier best: the debrief's "level" — no PB, and "level with your PB".
    idx, s = summary([44.868, 44.818])
    assert (s["pb_count"], s["trend"], s["best"]) == (0, "level", 44.818), s
    # …which is what the PB toast says of that session against the earlier day alone.
    moment = library.pb_moment(summary([44.868])[0], "MK", 44.818)
    assert library.pb_moment_text(moment, str)[0] == "Level with your personal best", moment
    dlg = LibraryDialog(idx, _OpenSpy())
    dlg._show_summary("MK")
    line = dlg._summary.text()
    dlg.deleteLater()
    assert "level with your PB" in line and "1 PB" not in line and "improving" not in line, line
    # A few hundredths SLOWER is level too, not "off your PB" (the debrief's other direction).
    assert summary([44.818, 44.86])[1]["trend"] == "level"
    # Clear of the step either way, the words are unchanged.
    s = summary([45.0, 45.0 - step - 0.01])[1]
    assert (s["pb_count"], s["trend"]) == (1, "improving"), s
    assert summary([45.0, 45.0 + step + 0.01])[1]["trend"] == "stalled"
    # A season: a real PB (0.60 s), a slower day, then a day 0.03 s under the PB → 1 PB, level.
    s = summary([45.62, 45.02, 45.41, 44.99])[1]
    assert (s["pb_count"], s["trend"]) == (1, "level"), s
    # Level steps never add up to a PB on their own, but the bar is the fastest earlier best.
    assert library.pb_steps([45.00, 44.95, 44.90, 44.85]) == []
    assert library.pb_steps([45.00, 44.95, 44.80]) == [2]
    assert library.pb_steps([45.00]) == []


def test_the_best_lap_chart_is_named_for_what_it_draws_and_rings_the_pbs():
    """cool/library-chart-name (disc9). The chart titled "PB progression" draws every session's
    best lap, so a slower day drew the line UP under a title saying the PB progressed there. It is
    "Best lap by session" now, the line unchanged, and the sessions that set a PB — by the rule the
    summary line counts "N PBs" by (`library.pb_steps`) — ringed, the title naming the rings."""
    idx = library.empty_index()
    for i, best in enumerate([45.62, 45.02, 45.41, 44.99]):     # PB, slower day, level day
        library.upsert(idx, _entry(f"S{i}", track="MK", date=f"2026-06-{i + 1:02d}", best=best,
                                   paths=[]))
    dlg = LibraryDialog(idx, _OpenSpy())
    dlg._show_pb("MK")
    dlg._show_summary("MK")
    title, summary = dlg._pb_title.text(), dlg._summary.text()
    _xs, ys = dlg._pb_curve.getData()
    rx, ry = dlg._pb_rings.getData()
    assert list(ys) == [45.62, 45.02, 45.41, 44.99], ys            # every session's best, as before
    assert list(ry) == [45.02] and len(rx) == 1, (rx, ry)          # only the 0.60 s step is a PB
    assert title.startswith("Best lap by session — MK  (0:44.990 best over 4 sessions)"), title
    assert "PB progression" not in title and title.endswith(" · 1 PB ringed"), title
    assert "1 PB" in summary, summary                              # one number, two places
    # No PB set: no ring, and the title explains none.
    dlg._show_pb(None)
    assert dlg._pb_title.text() == "Best lap by session"
    assert len(dlg._pb_rings.getData()[0]) == 0
    dlg.deleteLater()


def test_a_wet_session_is_hollow_on_the_best_lap_chart_and_hovers_wet():
    """cool/wet-day-mark. A wet day's best lap is seconds off the dry ones and drew as an
    unexplained hump: nothing on the chart said the session was wet, though its record did. Its
    point is drawn hollow over its marker and hovers "Wet"; the title names the hollow marks only
    when one is plotted; the line, the PB rings and the counts are unchanged. Damp is not wet."""
    from studio import session_record as sr
    bests = [45.40, 47.90, 47.60, 45.00, 44.70]
    conds = ["dry", "wet", "wet", "damp", ""]
    idx = library.empty_index()
    records = sr.empty_store()
    # The two wet sessions are two heats of ONE day: only their start times tell their hovers apart.
    heats = {1: 1780400000000, 2: 1780407200000}                   # two hours apart
    for i, (best, cond) in enumerate(zip(bests, conds, strict=True)):
        e = _entry(f"W{i}", track="MK", date="2026-06-02" if i in heats else f"2026-06-{i + 1:02d}",
                   best=best, paths=[])
        if i in heats:
            e["start_ms"] = heats[i]
        library.upsert(idx, e)
        if cond:
            sr.put(records, e["fingerprint"],
                   sr._norm_record({**sr.blank_record(), "conditions": cond}))
    assert library.pb_fingerprints(idx, "MK") == [library.fingerprint(f"W{i}") for i in range(5)]
    dlg = LibraryDialog(idx, _OpenSpy(), records=records)
    dlg._show_pb("MK")
    _xs, ys = dlg._pb_curve.getData()
    assert list(ys) == bests, ys                                   # the line is unchanged
    assert list(dlg._pb_rings.getData()[1]) == [45.0, 44.7], dlg._pb_rings.getData()
    wet_x, wet_y = dlg._pb_wet.getData()
    assert list(wet_y) == [47.90, 47.60], wet_y                    # only the two wet sessions
    assert list(wet_x) == [list(_xs)[1], list(_xs)[2]], (wet_x, _xs)  # on their own points
    tips = [dlg._pb_wet.opts["tip"](x=p.pos().x(), y=p.pos().y(), data=p.data())
            for p in dlg._pb_wet.points()]
    at = [library.clock_hhmm(heats[i]) for i in (1, 2)]           # local, as the Library rows
    assert at[0] != at[1], at
    assert tips == [f"2026-06-02 {at[0]} · best 0:47.900 · Wet",
                    f"2026-06-02 {at[1]} · best 0:47.600 · Wet"], tips
    title = dlg._pb_title.text()
    assert title == ("Best lap by session — MK  (0:44.700 best over 5 sessions) · 2 PBs ringed"
                     " · ○ wet"), title
    # No wet session plotted: no hollow mark and no legend for one.
    for e in idx["entries"]:
        sr.put(records, e["fingerprint"], sr._norm_record({**sr.blank_record(),
                                                           "conditions": "dry"}))
    dlg._show_pb("MK")
    assert len(dlg._pb_wet.getData()[0]) == 0 and "wet" not in dlg._pb_title.text()
    dlg._show_pb(None)
    assert len(dlg._pb_wet.getData()[0]) == 0
    dlg.deleteLater()


def test_pb_points_are_in_driven_order():
    """`library.pb_points`: by date, then by the first fix's clock within a date (rows with none
    after, by best); `pb_series` keeps its own (date, best) order for the summary's PB count."""
    idx = library.empty_index()
    for stem, best, hour in (("A", 44.8, 15), ("B", 45.3, 9), ("C", 45.0, None)):
        e = _entry(stem, track="MK", date="2026-06-01", best=best, paths=[])
        if hour is not None:
            e["start_ms"] = _utc_ms("2026-06-01", hour)
        library.upsert(idx, e)
    assert [p[2] for p in library.pb_points(idx, "MK")] == [45.3, 44.8, 45.0]
    assert library.pb_series(idx, "MK") == [("2026-06-01", 44.8), ("2026-06-01", 45.0),
                                            ("2026-06-01", 45.3)]


def test_dialog_empty_index_shows_empty_library():
    """A missing/empty index → an empty dialog (no rows, Open disabled, PB chart empty) — the
    dormant/safe default. The PB chart shows its empty-state message rather than bare axes."""
    dlg = LibraryDialog(library.empty_index(), _OpenSpy())
    assert dlg.table.rowCount() == 0
    assert not dlg.open_btn.isEnabled()
    xs, ys = dlg._pb_curve.getData()
    assert (xs is None or len(xs) == 0)
    assert dlg._pb_empty.isVisible()                 # empty-state shown, not bare placeholder axes
    dlg.deleteLater()


# --------------------------------------------------- junk-row quarantine + auto-select + empty-state

def test_entry_junk_classification():
    """A row is JUNK (quarantined) iff it has no valid laps. An UNKNOWN TRACK is NOT junk — the
    track registry ships with ~one circuit, so an unrecognised track is the common case and that
    recording still has real laps, a real best and a real file to re-open."""
    assert _entry_junk(_entry("hero6", track=None, laps=0))          # no track AND no laps
    assert _entry_junk(_entry("GX010060", laps=0))                   # no laps
    assert not _entry_junk(_entry("GX010060", track=None))           # unknown track, but 12 laps
    assert not _entry_junk(_entry("GX010060", track="MK", laps=5))   # a real recording


def test_dialog_unknown_track_row_with_laps_stays_openable():
    """QA L11-01: an unknown-track recording WITH valid laps is a first-class row — enabled,
    selectable, current-able and openable, tagged "provisional" (its start line is auto-fitted)
    rather than quarantined as "(no laps)" while the same row prints its best lap."""
    with tempfile.NamedTemporaryFile(suffix=".MP4") as real:
        idx = library.empty_index()
        # The F.D shape: no registry track, 25 valid laps, provisional (auto-fitted) start line.
        library.upsert(idx, _entry("GX010065", track=None, date="2026-08-30", best=13.073,
                                   theo=13.073, laps=25, verified=False, paths=[real.name]))
        dlg = LibraryDialog(idx, _OpenSpy())
        row = _row_with_date(dlg, "2026-08-30")
        date_item = dlg.table.item(row, _COL_DATE)
        assert date_item.flags() & Qt.ItemIsEnabled
        assert date_item.flags() & Qt.ItemIsSelectable
        assert not bool(date_item.data(MISSING_ROLE))          # not quarantined
        track_text = dlg.table.item(row, _COL_TRACK).text()
        assert "(no laps)" not in track_text                   # it HAS laps — 25 of them
        assert track_text == "unknown track  · provisional"    # named + trust-tagged, not blocked
        # It is what the dialog auto-selects (the only row), Open is live, and it routes to _load.
        assert dlg._selected_date_item() is date_item
        assert dlg.open_btn.isEnabled()
        spy = _OpenSpy()
        dlg._open_recording = spy
        dlg._open_selected()
        assert spy.calls == [[real.name]]
        dlg.deleteLater()


def test_dialog_pb_empty_state_separates_no_selection_from_unknown_track():
    """A selectable unknown-track row (QA L11-01) must not leave the chart telling the user to
    "select a recording" they have already selected: no selection and a selected-but-unknown track
    are different states and get different sentences."""
    with tempfile.NamedTemporaryFile(suffix=".MP4") as real:
        idx = library.empty_index()
        library.upsert(idx, _entry("GX010065", track=None, date="2026-08-30", best=13.073,
                                   theo=13.073, laps=25, verified=False, paths=[real.name]))
        dlg = LibraryDialog(idx, _OpenSpy())
        assert dlg._selected_date_item() is not None       # the unknown-track row IS selected
        assert "isn't in your database" in dlg._pb_empty.toPlainText()
        dlg.table.clearSelection()
        dlg._on_selection()
        assert "Select a recording" in dlg._pb_empty.toPlainText()
        dlg.deleteLater()


def test_dialog_quarantines_junk_row_and_does_not_select_it():
    """A user's existing library.json may carry a JUNK row (no valid laps — e.g. the legacy
    bundled-sample row). The dialog greys + disables it, never auto-selects it, and the auto-selected
    row is instead the real recording — so the dialog renders cleanly without manual cleanup."""
    with tempfile.NamedTemporaryFile(suffix=".MP4") as real:
        idx = library.empty_index()
        # A real recording (present file) + a junk row (0 laps).
        library.upsert(idx, _entry("GX010060", track="MK", date="2024-05-01", best=70.0,
                                   laps=8, paths=[real.name]))
        library.upsert(idx, _entry("hero6", track=None, date=None, best=None, theo=None,
                                   laps=0, paths=[real.name]))   # present file, but no track/laps
        dlg = LibraryDialog(idx, _OpenSpy())
        junk_row = next(r for r in range(dlg.table.rowCount())
                        if dlg.table.item(r, _COL_TRACK).text().startswith("unknown track"))
        junk_date = dlg.table.item(junk_row, _COL_DATE)
        # Quarantined: greyed + not selectable/enabled, labelled "(no laps)", flagged MISSING_ROLE.
        assert not (junk_date.flags() & Qt.ItemIsEnabled)
        assert not (junk_date.flags() & Qt.ItemIsSelectable)
        assert bool(junk_date.data(MISSING_ROLE))
        assert "(no laps)" in dlg.table.item(junk_row, _COL_TRACK).text()
        # Auto-selection landed on the REAL recording (track MK), NOT the junk row.
        sel = dlg._selected_date_item()
        assert sel is not None and sel.data(TRACK_ROLE) == "MK"
        assert dlg.open_btn.isEnabled()                     # the selected row is openable
        dlg.deleteLater()


def test_a_race_day_reads_and_sorts_by_its_start_times():
    """cool/race-day-rows: four recordings of one day read "2026-11-15" four times and kept the
    order they were OPENED (the Date sort was on the date alone). Each row now says its LOCAL start
    time after its date — read on the clock its date was read on, so the zone is pinned here and a
    second zone moves the time — and the Date column sorts on date then start, an untimed row of
    the day after its timed ones (descending) and before them ascending; typing the date still
    finds the whole day, and typing a time the one row. Open Recent uses the same key and words."""
    from studio.library_controller import LibraryController

    day = "2026-11-15"
    with tempfile.NamedTemporaryFile(suffix=".MP4") as real:
        rows = [{**_entry("GX010101", date=day, paths=[real.name]),
                 "start_ms": _utc_at(2026, 11, 15, 16, 0)},
                {**_entry("GX010098", date=day, paths=[real.name]),
                 "start_ms": _utc_at(2026, 11, 15, 10, 30)},
                _entry("GX010097", date=day, paths=[real.name]),
                {**_entry("GX010100", date=day, paths=[real.name]),
                 "start_ms": _utc_at(2026, 11, 15, 14, 0)},
                {**_entry("GX010096", date="2026-11-14", paths=[real.name]),
                 "start_ms": _utc_at(2026, 11, 14, 18, 0)}]
        idx = {"version": library.VERSION, "entries": rows}
        with _local_tz("UTC"):
            dlg = LibraryDialog(idx, _OpenSpy())
            col = [dlg.table.item(r, _COL_DATE).text() for r in range(dlg.table.rowCount())]
            assert col == ["2026-11-15 16:00", "2026-11-15 14:00", "2026-11-15 10:30",
                           "2026-11-15", "2026-11-14 18:00"], col
            dlg.table.sortItems(_COL_DATE, Qt.AscendingOrder)
            col = [dlg.table.item(r, _COL_DATE).text() for r in range(dlg.table.rowCount())]
            assert col == ["2026-11-14 18:00", "2026-11-15", "2026-11-15 10:30",
                           "2026-11-15 14:00", "2026-11-15 16:00"], col
            dlg.search.setText(day)
            seen = [dlg.table.item(r, _COL_DATE).text() for r in range(dlg.table.rowCount())
                    if not dlg.table.isRowHidden(r)]
            assert len(seen) == 4 and all(t.startswith(day) for t in seen), seen
            dlg.search.setText("14:00")
            seen = [dlg.table.item(r, _COL_DATE).text() for r in range(dlg.table.rowCount())
                    if not dlg.table.isRowHidden(r)]
            assert seen == ["2026-11-15 14:00"], seen
            dlg.deleteLater()
            # Open Recent: the same order and the same words.
            ctl = LibraryController.__new__(LibraryController)
            assert [ctl._recent_label(e).rsplit("(", 1)[1] for e in
                    sorted(rows, key=library.recency_key, reverse=True)][:2] == [
                "2026-11-15 16:00)", "2026-11-15 14:00)"]
        with _local_tz("America/New_York"):      # 16:00 UTC is 11:00 there (EST)
            assert library.when_text(rows[0]) == "2026-11-15 11:00"
        assert library.when_text(rows[2]) == day                      # no start: the date alone
        assert library.when_text({"date": None, "start_ms": 5}) is None


def test_dialog_autoselects_most_recent_usable_row():
    """Auto-selection picks the most recent USABLE recording (newest-first sort, first non-junk
    present row) — so the PB chart opens with data, never on the earliest/legacy junk row."""
    with tempfile.NamedTemporaryFile(suffix=".MP4") as real:
        idx = library.empty_index()
        library.upsert(idx, _entry("GX010060", track="MK", date="2024-05-01", best=71.0,
                                   paths=[real.name]))
        library.upsert(idx, _entry("GX010062", track="MK", date="2024-07-01", best=68.0,
                                   paths=[real.name]))   # the LATER session
        dlg = LibraryDialog(idx, _OpenSpy())
        sel = dlg._selected_date_item()
        assert sel is not None and sel.text() == "2024-07-01"   # newest usable row selected
        dlg.deleteLater()


def test_dialog_all_junk_selects_nothing_and_shows_empty_state():
    """If EVERY row is junk/quarantined, nothing is auto-selected, Open stays disabled, and the PB
    chart shows its empty-state (not bare placeholder axes)."""
    idx = library.empty_index()
    library.upsert(idx, _entry("hero6", track=None, date=None, best=None, theo=None,
                               laps=0, paths=["/definitely/missing.MP4"]))
    dlg = LibraryDialog(idx, _OpenSpy())
    assert dlg._selected_date_item() is None
    assert not dlg.open_btn.isEnabled()
    assert dlg._pb_empty.isVisible()
    dlg.deleteLater()


def test_search_finds_a_row_by_the_name_the_dialog_shows_it_under():
    """§6.3b: the search box matched TRACK and DATE only, while every row's tooltip and the
    forget-confirmation name the recording by its filename — "GX010060.MP4". So typing the one
    identifier the dialog had just shown the user HID the row it names.

    Two same-day sessions on the same unknown track are indistinguishable by track+date, which is
    exactly why the filename is the identifier those surfaces lead with."""
    idx = library.empty_index()
    library.upsert(idx, _entry("GX010060", track="MK", date="2024-05-01", best=70.0, paths=[]))
    library.upsert(idx, _entry("GX010062", track="MK", date="2024-05-01", best=71.0, paths=[]))
    dlg = LibraryDialog(idx, _OpenSpy())
    _APP.processEvents()

    def _visible_rows():
        return [r for r in range(dlg.table.rowCount()) if not dlg.table.isRowHidden(r)]

    assert len(_visible_rows()) == 2, "fixture must start with both rows on screen"
    dlg.search.setText("0060")
    _APP.processEvents()
    rows = _visible_rows()
    assert len(rows) == 1, (
        "searching the filename the dialog itself shows hid the row it names", rows)
    # ...and the track/date search it always had still works.
    dlg.search.setText("MK")
    _APP.processEvents()
    assert len(_visible_rows()) == 2, "the track search regressed"
    dlg.deleteLater()
    print("ok library-search: a filename finds its row, and track/date still do")


def test_dialog_pb_empty_state_and_data_layer_are_mutually_exclusive():
    """The PB chart shows an in-chart empty-state (NOT bare axes) when it has NOTHING to chart, and
    never over something it has drawn.

    §6.3a — found independently by three review lanes, and this test used to PIN the defect: with
    exactly one dated best it asserted the lone amber marker was drawn AND that "Not enough
    sessions on this track yet…" was visible, i.e. the sentence was painted through the datum it
    was denying. One session is data. The count and the time live in the title
    ("PB progression — MK  (1 session: 1:10.000)"), which states the same fact without overlapping
    the mark."""
    idx = library.empty_index()
    library.upsert(idx, _entry("A", track="MK", date="2024-05-01", best=70.0, paths=[]))
    dlg = LibraryDialog(idx, _OpenSpy())
    dlg._show_pb("MK")                       # exactly 1 dated best → the point, and NO sentence
    xs, _ = dlg._pb_curve.getData()
    assert len(xs) == 1                      # the lone marker IS drawn (framed), not cleared
    assert not dlg._pb_empty.isVisible(), (
        "the empty state is painted over a point that was just drawn")
    assert "1 session" in dlg._pb_title.text(), dlg._pb_title.text()
    # A null track also shows the empty-state.
    dlg._show_pb(None)
    assert dlg._pb_empty.isVisible()
    # Add a second MK session → the empty-state hides and the line draws.
    library.upsert(idx, _entry("B", track="MK", date="2024-06-01", best=68.0, paths=[]))
    dlg._show_pb("MK")
    assert not dlg._pb_empty.isVisible()
    xs2, _ = dlg._pb_curve.getData()
    assert len(xs2) == 2
    dlg.deleteLater()


def test_dialog_pb_empty_state_label_stays_centred_in_the_plot_across_a_resize():
    """QA L11-02: the empty-state label is a CHILD of the ViewBox, so it is positioned in the box's
    PIXEL space — a data-space viewRect() centre put it ~1.8e9 px off-screen on the date axis (the
    sentence was never seen). It must also re-centre on resize (a one-shot position drifts 150 px)."""
    with tempfile.NamedTemporaryFile(suffix=".MP4") as real:
        idx = library.empty_index()
        # NO DATE on the entry, so the track has ZERO dated best laps and the explanatory message
        # is the only thing in the plot. It used to be a 1-session fixture, but a single session is
        # DATA: §6.3a stopped that branch painting "Not enough sessions…" through the amber point
        # it had just drawn, so the empty state and the data layer are now mutually exclusive and
        # this test needs a case that is genuinely empty. What it is testing — that the label sits
        # at the ViewBox's PIXEL centre and re-centres on resize — is unchanged.
        library.upsert(idx, _entry("GX010060", track="MK", date=None, best=68.0,
                                   laps=8, paths=[real.name]))
        dlg = LibraryDialog(idx, _OpenSpy())
        dlg.resize(900, 700)
        dlg.show()
        _APP.processEvents()
        dlg._show_pb("MK")                       # 0 dated bests → the explanatory message shows
        assert dlg._pb_empty.isVisible(), "the fixture must actually reach an empty state"

        def _assert_centred(where):
            """Assert the label sits at the ViewBox's pixel centre, fully inside the plot; returns
            that centre so the caller can prove the box really did change size."""
            box = dlg.pb_plot.getPlotItem().getViewBox().boundingRect()
            assert box.width() > 0 and box.height() > 0, where
            off = dlg._pb_empty.pos() - box.center()
            assert abs(off.x()) < 1.0 and abs(off.y()) < 1.0, (where, off)
            # …and the whole label lands inside the plot, not half off its edge.
            assert dlg.pb_plot.sceneRect().contains(dlg._pb_empty.sceneBoundingRect()), where
            return box.center()

        before = _assert_centred("at the opening size")
        dlg.resize(1200, 820)
        _APP.processEvents()
        after = _assert_centred("after a resize")
        assert after.x() - before.x() > 10.0         # the box really grew — the re-centre is load-bearing
        dlg.hide()
        dlg.deleteLater()


# ------------------------------------------------ v2 dialog: search / filter / trust tag / summary

def _visible_rows(dlg) -> set[str]:
    """The DATE-cell text of every VISIBLE (non-hidden) table row — the on-screen filtered set."""
    return {dlg.table.item(r, _COL_DATE).text()
            for r in range(dlg.table.rowCount()) if not dlg.table.isRowHidden(r)}


def test_dialog_search_filters_rows_by_track_and_date():
    """The search box filters rows live by a track OR date substring (case-insensitive); clearing
    it restores every row."""
    idx = library.empty_index()
    library.upsert(idx, _entry("A", track="Sonoma", date="2024-05-01", best=70.0, paths=[]))
    library.upsert(idx, _entry("B", track="Buttonwillow", date="2024-06-15", best=68.0, paths=[]))
    dlg = LibraryDialog(idx, _OpenSpy())
    # Track substring (case-insensitive) → only the Sonoma row.
    dlg.search.setText("sonoma")
    assert _visible_rows(dlg) == {"2024-05-01"}
    # Date substring → only the June row.
    dlg.search.setText("06-15")
    assert _visible_rows(dlg) == {"2024-06-15"}
    # Cleared → both rows back.
    dlg.search.setText("")
    assert _visible_rows(dlg) == {"2024-05-01", "2024-06-15"}
    dlg.deleteLater()


def test_dialog_track_filter_combo_scopes_to_one_track():
    """The track-filter combo lists the distinct tracks and, when set, hides other tracks' rows;
    'All tracks' shows everything."""
    idx = library.empty_index()
    library.upsert(idx, _entry("A", track="Sonoma", date="2024-05-01", best=70.0, paths=[]))
    library.upsert(idx, _entry("B", track="Buttonwillow", date="2024-06-15", best=68.0, paths=[]))
    dlg = LibraryDialog(idx, _OpenSpy())
    # Combo carries the sentinel + the two distinct tracks (sorted).
    items = [dlg.track_filter.itemText(i) for i in range(dlg.track_filter.count())]
    assert items == [_ALL_TRACKS, "Buttonwillow", "Sonoma"]
    dlg.track_filter.setCurrentText("Sonoma")
    assert _visible_rows(dlg) == {"2024-05-01"}
    dlg.track_filter.setCurrentText(_ALL_TRACKS)
    assert _visible_rows(dlg) == {"2024-05-01", "2024-06-15"}
    dlg.deleteLater()


def test_dialog_trust_tag_shows_on_untrustworthy_row():
    """An untrustworthy (provisional/estimated/dropout) recording renders a muted trust tag in its
    Track cell; a trustworthy row does not."""
    with tempfile.NamedTemporaryFile(suffix=".MP4") as real:
        idx = library.empty_index()
        library.upsert(idx, _entry("GX010060", track="MK", date="2024-05-01", best=70.0,
                                   laps=8, paths=[real.name]))                    # trustworthy
        library.upsert(idx, _entry("GX010062", track="MK", date="2024-06-01", best=68.0,
                                   laps=8, verified=False, paths=[real.name]))    # provisional
        dlg = LibraryDialog(idx, _OpenSpy())
        prov_row = _row_with_date(dlg, "2024-06-01")
        good_row = _row_with_date(dlg, "2024-05-01")
        prov_text = dlg.table.item(prov_row, _COL_TRACK).text()
        good_text = dlg.table.item(good_row, _COL_TRACK).text()
        assert "provisional" in prov_text                # the untrustworthy row is tagged
        assert "provisional" not in good_text            # the trustworthy row is not
        # The tag is muted+italic (the theme's trust tier), but the row stays openable (not disabled).
        assert dlg.table.item(prov_row, _COL_TRACK).font().italic()
        assert not bool(dlg.table.item(prov_row, _COL_DATE).data(MISSING_ROLE))
        dlg.deleteLater()


def test_dialog_row_tooltip_and_forget_confirm_name_the_recording_file():
    """QA L11-04: no column names a FILE, so two same-day sessions on an unknown track read as the
    same row. Every cell hovers to the recording's filename + full path (+ its extra chapters), and
    the destructive forget confirm — which deletes that recording's sidecar — leads with the name."""
    from PySide6.QtWidgets import QMessageBox
    with tempfile.NamedTemporaryFile(suffix=".MP4") as real:
        idx = library.empty_index()
        library.upsert(idx, _entry("GX010065", track=None, date="2026-08-30", best=13.073,
                                   theo=13.073, laps=25, verified=False,
                                   paths=[real.name, "/media/GX020065.MP4"]))
        dlg = LibraryDialog(idx, _OpenSpy())
        name = os.path.basename(real.name)
        row = _row_with_date(dlg, "2026-08-30")
        for col in range(dlg.table.columnCount()):
            tip = dlg.table.item(row, col).toolTip()
            assert name in tip and real.name in tip, (col, tip)
        assert "1 more chapter" in dlg.table.item(row, _COL_DATE).toolTip()
        # The confirm: capture its text and answer No (nothing is forgotten by this test).
        seen = []
        orig = QMessageBox.question
        QMessageBox.question = staticmethod(
            lambda *a, **k: (seen.append(a[2]), QMessageBox.No)[1])
        try:
            dlg._forget_row(dlg.table.item(row, _COL_DATE))
        finally:
            QMessageBox.question = orig
        assert seen and name in seen[0] and "unknown track" in seen[0]
        dlg.deleteLater()


def test_dialog_pb_axis_renders_lap_times_not_decimal_seconds():
    """QA L11-05: the PB chart's left axis printed decimal seconds ("69", "70.5", label "best lap
    (s)") while the Best lap column and the summary in the SAME frame read "1:09.905". It must use
    the app's one time formatter, and then the label must not still claim "(s)"."""
    idx = library.empty_index()
    library.upsert(idx, _entry("A", track="MK", date="2024-05-01", best=70.5, paths=[]))
    dlg = LibraryDialog(idx, _OpenSpy())
    ax = dlg.pb_plot.getAxis("left")
    assert ax.tickStrings([68.5, 69.0, 70.5], 1.0, 0.5) == ["1:08.500", "1:09.000", "1:10.500"]
    assert ax.labelText == "best lap" and "(s)" not in ax.labelText
    # …and that IS the formatter the table cell beside it uses.
    assert ax.tickStrings([70.5], 1.0, 0.5)[0] == fmt_time(70.5)
    dlg.deleteLater()


def test_dialog_empty_filter_says_so_and_counts_what_is_on_screen():
    """QA L11-06: a filter matching nothing left the dialog wholly blank — no "no matches" message
    and a header still asserting "2 analyzed recordings" over 0 visible rows. Both must describe
    what is on screen, and clearing the filter must restore both."""
    idx = library.empty_index()
    library.upsert(idx, _entry("A", track="Sonoma", date="2024-05-01", best=70.0, paths=[]))
    library.upsert(idx, _entry("B", track="Buttonwillow", date="2024-06-15", best=68.0, paths=[]))
    dlg = LibraryDialog(idx, _OpenSpy())
    assert dlg._title.text() == "2 analyzed recordings"
    assert dlg._empty_note.isHidden()
    dlg.search.setText("zzzz-no-such-recording")
    assert _visible_rows(dlg) == set()
    assert dlg._title.text() == "0 of 2 analyzed recordings"
    assert not dlg._empty_note.isHidden()
    assert "No recordings match" in dlg._empty_note.text()
    assert "zzzz-no-such-recording" in dlg._empty_note.text()   # it names the term that matched none
    # …and the empty grid goes with the rows: the sentence stands where they would be (QA D2-03).
    assert dlg.table.isHidden()
    # Cleared → both back to the whole library.
    dlg.search.setText("")
    assert dlg._title.text() == "2 analyzed recordings"
    assert dlg._empty_note.isHidden()
    assert not dlg.table.isHidden()
    dlg.deleteLater()


def test_dialog_empty_library_says_what_the_library_is_for():
    """QA D2-03 / D4-07: a genuinely fresh index used to open a 900x520 dialog with a blank
    four-column table body and no empty-state copy of any kind.

    It gets one now — and it is NOT the "no matches" sentence, which belongs to a FILTERED empty
    table: an empty library is a different state (nothing indexed yet) and must never be told its
    search matched nothing, however hard the user searches."""
    dlg = LibraryDialog(library.empty_index(), _OpenSpy())
    assert dlg._title.text() == "0 analyzed recordings"
    assert not dlg._empty_note.isHidden()
    assert "No recordings analysed yet." in dlg._empty_note.text()
    assert "No recordings match" not in dlg._empty_note.text()
    # It names the gesture that fills the list, and the blank grid is gone.
    assert ".MP4" in dlg._empty_note.text()
    assert dlg.table.isHidden()
    dlg.search.setText("anything")
    assert "No recordings match" not in dlg._empty_note.text()
    # …and the PB pane stops asking for a selection that cannot be made (QA D2-15).
    assert "Select a recording" not in dlg._pb_empty.toPlainText()
    assert "Analyse two sessions" in dlg._pb_empty.toPlainText()
    dlg.deleteLater()


def test_dialog_empty_filter_drops_the_de_selected_rows_axis():
    """QA L11-06: de-selecting the charted row cleared the curve but LEFT its axis range — an empty
    grid still ticking 67.771–69.771 s, i.e. numbers about a recording no longer on screen."""
    with tempfile.NamedTemporaryFile(suffix=".MP4") as real:
        idx = library.empty_index()
        library.upsert(idx, _entry("A", track="MK", date="2024-05-01", best=70.0,
                                   laps=8, paths=[real.name]))
        library.upsert(idx, _entry("B", track="MK", date="2024-06-01", best=68.0,
                                   laps=8, paths=[real.name]))
        dlg = LibraryDialog(idx, _OpenSpy())
        vb = dlg.pb_plot.getPlotItem().getViewBox()
        charted = vb.viewRect()
        assert charted.y() > 60.0, charted        # framed on the two ~68-70 s bests
        assert dlg.pb_plot.getAxis("left").style["showValues"]
        # Filter everything away: the selection clears, so nothing is plotted any more.
        dlg.search.setText("zzzz-no-such-recording")
        assert _visible_rows(dlg) == set()
        empty = vb.viewRect()
        assert (empty.y(), empty.height()) == (0.0, 1.0), empty   # the stale range is gone
        assert not dlg.pb_plot.getAxis("left").style["showValues"]
        # Re-selecting a row re-frames it — the reset is not a one-way door.
        dlg.search.setText("")
        assert dlg.pb_plot.getPlotItem().getViewBox().viewRect().y() > 60.0
        assert dlg.pb_plot.getAxis("left").style["showValues"]
        dlg.deleteLater()


def test_dialog_unknown_track_bucket_reaches_the_rows_the_combo_could_not():
    """QA L11-06: the track combo listed only NAMED tracks, so an unknown-track recording — the
    common case, since the registry ships with about one circuit — could not be filtered to at all
    (2 of the 3 rows on the QA index). An "Unknown track" bucket collects them, and the search box
    matches the label they actually show."""
    with tempfile.NamedTemporaryFile(suffix=".MP4") as real:
        idx = library.empty_index()
        library.upsert(idx, _entry("GX010062", track="MK", date="2024-05-01", best=68.0,
                                   laps=8, paths=[real.name]))
        library.upsert(idx, _entry("GX010065", track=None, date="2024-06-01", best=13.0,
                                   laps=25, verified=False, paths=[real.name]))
        library.upsert(idx, _entry("GX010059", track=None, date="2024-07-01", best=23.0,
                                   laps=4, verified=False, paths=[real.name]))
        dlg = LibraryDialog(idx, _OpenSpy())
        items = [dlg.track_filter.itemText(i) for i in range(dlg.track_filter.count())]
        assert items == [_ALL_TRACKS, "MK", _UNKNOWN_TRACK], items
        dlg.track_filter.setCurrentText(_UNKNOWN_TRACK)
        assert _visible_rows(dlg) == {"2024-06-01", "2024-07-01"}
        dlg.track_filter.setCurrentText("MK")
        assert _visible_rows(dlg) == {"2024-05-01"}
        # The search box reaches them too, by the label the cell shows.
        dlg.track_filter.setCurrentText(_ALL_TRACKS)
        dlg.search.setText("unknown")
        assert _visible_rows(dlg) == {"2024-06-01", "2024-07-01"}
        dlg.deleteLater()


def test_dialog_track_cell_tooltip_leads_with_its_own_full_label():
    """QA L11-07: Track is the one STRETCH column, so at the dialog's own 489 px minimum width it
    elides ("unknown track  · provi…" — 172 px of text in a 141 px content box) with a tooltip that
    named only the FILE. The tooltip must lead with the cell's own full label, and still carry the
    recording's filename + path (QA L11-04)."""
    with tempfile.NamedTemporaryFile(suffix=".MP4") as real:
        idx = library.empty_index()
        library.upsert(idx, _entry("GX010065", track=None, date="2026-08-30", best=13.073,
                                   laps=25, verified=False, paths=[real.name]))
        library.upsert(idx, _entry("GX010062", track="Daytona Milton Keynes", date="2026-05-24",
                                   best=68.771, laps=21, paths=[real.name]))
        dlg = LibraryDialog(idx, _OpenSpy())
        dlg.resize(dlg.minimumSizeHint())        # the narrowest width Qt will let the dialog reach
        name = os.path.basename(real.name)
        for r in range(dlg.table.rowCount()):
            it = dlg.table.item(r, _COL_TRACK)
            tip = it.toolTip()
            assert tip.startswith(it.text()), (it.text(), tip)   # the elided tail is recoverable
            assert name in tip and real.name in tip, tip         # …and it still names the file
        # The other columns keep the plain file identity (they size to their contents, so they
        # never elide — repeating their own text would be noise).
        assert dlg.table.item(0, _COL_DATE).toolTip().startswith(name)
        dlg.deleteLater()


def test_dialog_header_and_clear_confirm_use_the_module_pluralizer():
    """QA L11-09: the header and the Clear-library confirm used the "(s)" placeholder plural two
    lines above the same module's own correct _plural helper."""
    from PySide6.QtWidgets import QMessageBox
    one = library.empty_index()
    library.upsert(one, _entry("A", track="MK", date="2024-05-01", best=70.0, paths=[]))
    dlg1 = LibraryDialog(one, _OpenSpy())
    assert dlg1._title.text() == "1 analyzed recording"       # singular, not "1 recording(s)"
    dlg1.deleteLater()

    idx = library.empty_index()
    for i, stem in enumerate(("A", "B", "C")):
        library.upsert(idx, _entry(stem, track="MK", date=f"2024-05-0{i + 1}", best=70.0, paths=[]))
    seen = []
    orig = QMessageBox.question
    QMessageBox.question = staticmethod(lambda *a, **k: (seen.append(a[2]), QMessageBox.No)[1])
    try:
        dlg = LibraryDialog(idx, _OpenSpy(), clear_library=library.empty_index)
        assert dlg._title.text() == "3 analyzed recordings"
        dlg._on_clear_library()
    finally:
        QMessageBox.question = orig
    assert seen and "Forget all 3 recordings from the library?" in seen[0], seen
    assert "(s)" not in seen[0]
    dlg.deleteLater()


def _keyboard_library(clip, opened, cleared):
    """The Library with every control it can build (a session open, so Use as reference shows):
    two present rows, open + clear recorded, nothing else ever pressed."""
    idx = library.empty_index()
    for stem, date in (("GX010001", "2024-05-01"), ("GX010002", "2024-05-02")):
        library.upsert(idx, _entry(stem, track="MK", date=date, best=70.0, paths=[clip]))
    return LibraryDialog(
        idx, lambda p: opened.append(list(p)), forget_recording=lambda e: idx,
        clear_library=lambda: cleared.append(1) or library.empty_index(),
        reveal_library=lambda: None, backup_library=lambda: None, restore_library=lambda: idx,
        backup_info=lambda: {"entries": 2, "mtime": 0.0, "path": clip},
        edit_record=lambda e: None, manage_tracks=lambda *_a: None, show_privacy=lambda: None,
        use_as_reference=lambda e: None, reference_refusal=lambda e: None)


def _with_keys(dlg, keys):
    """Run `keys(dlg)` from inside the dialog's real `exec()` (where a user's keys land), then
    close it if the keys did not.

    The keys wait for the dialog to be the ACTIVE window first. `exec()` only queues its
    activation; a loaded runner can spend longer than the timer showing the dialog, and then the
    timer fires on the loop's first pass, ahead of that queued event. Until it lands
    `QApplication.focusWidget()` is None, and `QTest.keyClick(None, …)` resolves to the QWindow
    overload with no focus window, whose `Q_ASSERT(window)` aborts the whole file."""
    from PySide6.QtCore import QTimer
    from PySide6.QtTest import QTest

    def go():
        try:
            assert QTest.qWaitForWindowActive(dlg), "the Library never became the active window"
            keys(dlg)
        finally:
            if dlg.isVisible():
                dlg.reject()
    QTimer.singleShot(50, go)
    return dlg.exec()


def test_return_in_the_library_opens_the_recording_and_never_offers_to_clear_it():
    """Real keys. The Library named no default button, so Qt made the first auto-default one its
    default — "Clear library" — and Return in the search box or on a selected row opened the
    "Forget all N recordings?" confirmation. Return now opens the selected recording; no other
    button ever answers it."""
    from PySide6.QtTest import QTest
    from PySide6.QtWidgets import QMessageBox, QPushButton

    asked = []
    orig = QMessageBox.question
    QMessageBox.question = staticmethod(lambda *a, **k: (asked.append(a[1]), QMessageBox.No)[1])
    try:
        with tempfile.NamedTemporaryFile(suffix=".MP4") as real:
            # (a) a filter typed in the search box, then Return
            opened, cleared = [], []
            dlg = _keyboard_library(real.name, opened, cleared)

            def search_then_return(d):
                d.search.setFocus()
                QTest.keyClicks(d.search, "05-01")
                QTest.keyClick(d.search, Qt.Key_Return)
            _with_keys(dlg, search_then_return)
            assert asked == [] and cleared == [], f"Return offered to clear the library: {asked}"
            assert opened == [[real.name]], opened
            assert [b.text() for b in dlg.findChildren(QPushButton) if b.isDefault()] == ["Open"]
            assert [b.text() for b in dlg.findChildren(QPushButton) if b.autoDefault()] == []
            dlg.deleteLater()

            # (b) a row chosen with the arrows, then Return
            opened, cleared = [], []
            dlg = _keyboard_library(real.name, opened, cleared)

            def row_then_return(d):
                d.table.setFocus()
                QTest.keyClick(d.table, Qt.Key_Down)
                QTest.keyClick(d.table, Qt.Key_Return)
            _with_keys(dlg, row_then_return)
            assert asked == [] and cleared == [], asked
            assert opened == [[real.name]], opened
            dlg.deleteLater()

            # (c) a search matching nothing: Open is greyed, and Return does nothing at all
            opened, cleared = [], []
            dlg = _keyboard_library(real.name, opened, cleared)
            still = []

            def nothing_then_return(d):
                d.search.setFocus()
                QTest.keyClicks(d.search, "no such track")
                QTest.keyClick(d.search, Qt.Key_Return)
                still.append(d.isVisible() and not d.open_btn.isEnabled())
            _with_keys(dlg, nothing_then_return)
            assert still == [True] and asked == [] and cleared == [] and opened == []
            dlg.deleteLater()
    finally:
        QMessageBox.question = orig


def test_tab_walks_the_library_in_the_order_it_is_drawn_and_esc_closes_it():
    """The table kept every Tab (40 presses, Shift+Tab too), so the buttons under it were out of
    the keyboard's reach. Tab now leaves it and walks the dialog as it reads — search, filters,
    table, chart, then the bottom row left to right — back to the search box; Shift+Tab walks it
    backwards; Esc closes it without opening anything."""
    from PySide6.QtTest import QTest
    from PySide6.QtWidgets import QApplication, QComboBox, QDialog, QLineEdit, QTableWidget

    def name(w):
        return w.text() if hasattr(w, "text") and not isinstance(w, QLineEdit) else type(w).__name__

    with tempfile.NamedTemporaryFile(suffix=".MP4") as real:
        opened = []
        dlg = _keyboard_library(real.name, opened, [])
        got = {}

        def walk(d):
            start = QApplication.focusWidget()
            got["start"] = start
            fwd, cur = [], start
            for _ in range(40):
                QTest.keyClick(cur, Qt.Key_Tab)
                cur = QApplication.focusWidget()
                fwd.append(cur)
                if cur is start:
                    break
            back, cur = [], start
            for _ in range(40):
                QTest.keyClick(cur, Qt.Key_Backtab, Qt.ShiftModifier)
                cur = QApplication.focusWidget()
                back.append(cur)
                if cur is start:
                    break
            got["fwd"], got["back"] = fwd, back
            QTest.keyClick(QApplication.focusWidget(), Qt.Key_Escape)
        result = _with_keys(dlg, walk)
        assert got["start"] is dlg.search
        fwd = [name(w) for w in got["fwd"]]
        # The track filter is library_dialog's capped, eliding QComboBox (a long track name).
        assert fwd == ["_TrackFilterCombo", "QComboBox", "QTableWidget", "PlotWidget",
                       "Your data && privacy…", "Clear library", "Restore…", "Reveal in Finder",
                       "Back up…", "Saved tracks…", "Session record…", "Use as reference", "Open",
                       "Close", "QLineEdit"], fwd
        assert isinstance(got["fwd"][0], QComboBox) and isinstance(got["fwd"][2], QTableWidget)
        assert got["back"][:-1] == list(reversed(got["fwd"][:-1])), [name(w) for w in got["back"]]
        assert result == QDialog.Rejected and opened == []
        dlg.deleteLater()


def test_the_clear_confirmation_answers_no_to_return_and_to_esc():
    """The wipe's own confirmation, its real box: No is the default (Return), and Esc answers No
    too. Neither clears anything."""
    from PySide6.QtCore import QTimer
    from PySide6.QtTest import QTest
    from PySide6.QtWidgets import QApplication, QMessageBox
    from shiboken6 import isValid

    with tempfile.NamedTemporaryFile(suffix=".MP4") as real:
        for key in (Qt.Key_Return, Qt.Key_Escape):
            cleared = []
            dlg = _keyboard_library(real.name, [], cleared)
            seen = {}

            def answer(key=key, seen=seen):
                box = QApplication.activeModalWidget()
                if not isinstance(box, QMessageBox):
                    QTimer.singleShot(20, lambda: answer(key, seen))
                    return
                seen["default"] = box.defaultButton().text().replace("&", "")
                QTest.keyClick(QApplication.focusWidget() or box, key)
                # (macOS answers Esc with an animated click; a key that did nothing at all is
                # recorded and the box closed, so the failure is an assertion, not a hang)
                QTimer.singleShot(1000, lambda: isValid(box) and box.isVisible() and (
                    seen.setdefault("stuck", True), box.done(QMessageBox.No)))
            QTimer.singleShot(20, answer)
            dlg._on_clear_library()
            assert seen["default"] == "No" and "stuck" not in seen, seen
            assert cleared == [], f"{key} cleared the library"
            dlg.deleteLater()


def test_dialog_progress_summary_line_for_selected_track():
    """Selecting a track shows the compact progress summary (session count + trustworthy best +
    PB count) — and a provisional 'best' never inflates it."""
    with tempfile.NamedTemporaryFile(suffix=".MP4") as real:
        idx = library.empty_index()
        library.upsert(idx, _entry("GX010060", track="MK", date="2024-05-01", best=70.0,
                                   laps=8, paths=[real.name]))
        library.upsert(idx, _entry("GX010062", track="MK", date="2024-06-01", best=68.0,
                                   laps=8, paths=[real.name]))
        # A provisional faster best — a session, but not the best / a PB.
        library.upsert(idx, _entry("GX010064", track="MK", date="2024-07-01", best=50.0,
                                   laps=8, verified=False, paths=[real.name]))
        dlg = LibraryDialog(idx, _OpenSpy())
        dlg._show_summary("MK")
        text = dlg._summary.text()
        assert "3 sessions" in text                      # every row counts
        assert "50" not in text                          # the provisional 50.0 never shows as best
        assert fmt_time(68.0) in text                    # the trustworthy best does
        assert "1 PB" in text                            # 70 → 68 = one session beat the running best
        # No track selected → blank line.
        dlg._show_summary(None)
        assert dlg._summary.text() == ""
        dlg.deleteLater()


def test_dialog_summary_omits_the_pb_clause_on_a_first_session():
    """QA L11-03: a track's FIRST session has beaten nothing, so the summary says "1 session ·
    best …" and drops the PB clause entirely rather than claiming "1 PB" (or reading "0 PBs")."""
    with tempfile.NamedTemporaryFile(suffix=".MP4") as real:
        idx = library.empty_index()
        library.upsert(idx, _entry("GX010060", track="MK", date="2024-05-01", best=68.0,
                                   laps=8, paths=[real.name]))
        dlg = LibraryDialog(idx, _OpenSpy())
        dlg._show_summary("MK")
        text = dlg._summary.text()
        assert "1 session" in text and fmt_time(68.0) in text
        assert "PB" not in text
        dlg.deleteLater()


# ===================================== Session.library_entry + app skip (pacer; skipped without it)
# These exercise the REAL Session.library_entry (absolute paths) and the app's _update_library skip
# (0-lap / bundled-sample rows are NOT indexed). They import the pacer-backed studio.session /
# studio.app, so they run under CTest (pacer on PYTHONPATH) and no-op in the standalone, pacer-free
# runner — keeping the pure-index + dialog tests above importable anywhere.
def _pacer_available() -> bool:
    try:
        import pacer  # noqa: F401
        return True
    except Exception:  # noqa: BLE001 — any import failure means "no built bindings here"
        return False


def test_library_entry_stores_absolute_paths():
    """Session.library_entry stores ABSOLUTE chapter paths (os.path.abspath), so the dialog's
    file-exists check is independent of the process cwd. A 0062 recording fingerprints to GX0062."""
    if not _pacer_available():
        print("skip test_library_entry_stores_absolute_paths (no pacer)")
        return
    from studio.session import Session
    s = Session.__new__(Session)        # bare; seed only what library_entry reads
    s._valid_cache = [0, 1, 2]
    s._best_cache = 1
    s.track_name = "Daytona MK"
    s.laps = type("L", (), {"lap_time": staticmethod(lambda i: 68.4)})()
    s.session_date = lambda: "2024-05-01"
    s.theoretical_best = lambda: 67.9
    s._lap_rotation = lambda: 0          # no corners on a bare session: way round unknown
    # Trust-flag accessors (library schema v2). timing_verified reads track_name (set → Verified)
    # and timing_quality is getattr-guarded to high-quality on a bare Session; dropout_lap_ids walks
    # real lap columns absent here, so stub it (this recording has no dropout lap).
    s.dropout_lap_ids = lambda: set()
    # A relative path → the entry must store it absolute.
    rel = os.path.join("subdir", "GX010062.MP4")
    entry = Session.library_entry(s, [rel])
    assert entry["fingerprint"] == "GX0062"          # chapter-invariant identity
    assert entry["paths"] == [os.path.abspath(rel)]  # absolute, cwd-independent
    assert os.path.isabs(entry["paths"][0])
    assert entry["track"] == "Daytona MK" and entry["best"] == 68.4
    # v2 trust flags sourced from the live Session: a detected-track recording is Verified, its
    # default timing_quality is not degraded, and no dropout lap was flagged.
    assert entry["verified"] is True
    assert entry["degraded"] is False
    assert entry["dropout"] is False


def test_library_entry_dropout_flag_describes_the_BEST_lap_only():
    """UI-scrutiny C5: the `dropout` flag is read by library.is_trustworthy as "a GPS dropout
    BEST", so the writer must mean exactly that. It used to be "ANY valid lap has a dropout",
    which excluded a perfectly clean best from the PB history the moment any OTHER lap dropped
    a fix — the app then celebrated a PB toast the library simultaneously rejected (empty
    progression chart, and a slower clean session could later be crowned track PB)."""
    if not _pacer_available():
        print("skip test_library_entry_dropout_flag_describes_the_BEST_lap_only (no pacer)")
        return
    from studio.session import Session

    def _bare(best_id, dropouts):
        s = Session.__new__(Session)
        s._valid_cache = [0, 1, 2]
        s._best_cache = best_id
        s.track_name = "Daytona MK"
        s.laps = type("L", (), {"lap_time": staticmethod(lambda i: 68.4)})()
        s.session_date = lambda: "2024-05-01"
        s.theoretical_best = lambda: 67.9
        s._lap_rotation = lambda: 0          # no corners on a bare session: way round unknown
        s.dropout_lap_ids = lambda: set(dropouts)
        return s

    # OTHER laps dropped fixes; the best (lap 1) is clean → trustworthy, stays in the PB set.
    entry = Session.library_entry(_bare(1, {0, 2}), ["GX010062.MP4"])
    assert entry["dropout"] is False
    assert library.is_trustworthy(entry), "a clean best must stay PB-eligible"
    # The BEST lap itself dropped fixes → flagged, and correctly excluded from the PB set.
    entry = Session.library_entry(_bare(1, {1}), ["GX010062.MP4"])
    assert entry["dropout"] is True
    assert not library.is_trustworthy(entry)
    assert library.trust_label(entry) == "dropout"
    # No best at all (no valid lap) → nothing to flag.
    assert Session.library_entry(_bare(None, {0}), ["GX010062.MP4"])["dropout"] is False
    print("test_library_entry_dropout_flag_describes_the_BEST_lap_only OK")


def test_update_library_skips_zero_lap_and_bundled_sample(monkeypatch):
    """The app's update_library does NOT index a 0-lap open or the bundled DEFAULT_SAMPLE — so a
    no-file launch (or an unsegmented recording) can't leave a permanent junk row in the library."""
    if not _pacer_available():
        print("skip test_update_library_skips_zero_lap_and_bundled_sample (no pacer)")
        return
    from studio import app as studio_app
    from studio import library_controller
    with tempfile.TemporaryDirectory() as d:
        monkeypatch.setattr(library, "_app_support_dir", lambda: d)
        upserts = []
        monkeypatch.setattr(library, "upsert_and_save",
                            lambda entry, *a, **k: upserts.append(entry))
        win = studio_app.StudioWindow.__new__(studio_app.StudioWindow)
        ctl = library_controller.LibraryController(win, studio_app.STATUS_MS)

        # A 0-lap session → skipped (no valid laps).
        win.session = type("S", (), {"valid_lap_ids": staticmethod(lambda: [])})()
        ctl.update_library(["/m/GX010060.MP4"])
        assert upserts == []

        # The bundled sample → skipped even with laps (it's not a real analysis recording).
        win.session = type("S", (), {
            "valid_lap_ids": staticmethod(lambda: [0, 1]),
            "library_entry": staticmethod(lambda paths: _entry("hero6", track=None, laps=0)),
        })()
        ctl.update_library([library_controller.DEFAULT_SAMPLE])
        assert upserts == []

        # A real recording WITH laps → indexed. Both timing axes are read by update_library for the
        # PB-moment gate (a provisional/unverified start line OR a data-quality-degraded clock never
        # celebrates); Verified + not-degraded here so the index path runs normally.
        win.session = type("S", (), {
            "valid_lap_ids": staticmethod(lambda: [0, 1]),
            "timing_verified": True,
            "timing_quality": SimpleNamespace(degraded=False),
            "library_entry": staticmethod(
                lambda paths: _entry("GX010060", track="MK", laps=2)),
        })()
        ctl.update_library(["/m/GX010060.MP4"])
        assert len(upserts) == 1 and upserts[0]["fingerprint"] == "GX0060"


def test_partial_opens_never_displace_the_full_recordings_row(monkeypatch):
    """UX-4, the board review's sequence through the app's own load-time path: SD_19_09 opened in
    full (36 laps · 0:46.808), then File ▸ Open on chapter 2 alone (9 laps), then on chapter 1
    alone (26 laps · 0:46.862). Each open runs the REAL `LibraryController.update_library` over the
    REAL `Session.library_entry` (chapter files on disk, so the fingerprint is derived exactly as
    shipped). It used to end with the Library reading "Sandown Park · best 0:46.862": the owner's
    track PB gone from the only season surface, by opening one file."""
    if not _pacer_available():
        print("skip test_partial_opens_never_displace_the_full_recordings_row (no pacer)")
        return
    from studio import app as studio_app
    from studio.library_controller import LibraryController
    from studio.session import Session

    def _open(paths, laps, best, theo, rotation=0):
        s = Session.__new__(Session)          # bare; seed only what library_entry reads
        s._valid_cache = list(range(laps))
        s._best_cache = 0
        s.track_name = "Sandown Park"
        s.laps = type("L", (), {"lap_time": staticmethod(lambda i: best)})()
        s.session_date = lambda: "2026-09-19"
        s.theoretical_best = lambda: theo
        s._lap_rotation = lambda: rotation   # 0: the way round unknown, as a row written before
        s.dropout_lap_ids = lambda: set()
        win = studio_app.StudioWindow.__new__(studio_app.StudioWindow)
        win.session = SimpleNamespace(
            valid_lap_ids=lambda: list(range(laps)), timing_verified=True,
            timing_quality=SimpleNamespace(degraded=False),
            library_entry=lambda p: Session.library_entry(s, p))
        LibraryController(win, studio_app.STATUS_MS).update_library(paths)

    with tempfile.TemporaryDirectory() as d:
        monkeypatch.setattr(library, "_app_support_dir", lambda: d)
        ch1, ch2 = (os.path.join(d, f"GX0{i}0068.MP4") for i in (1, 2))
        for c in (ch1, ch2):
            with open(c, "wb"):
                pass
        _open([ch1, ch2], 36, 46.808, 46.196)                # the full drop-load
        # The partials know their way round, the full row (written as before) does not: a partial
        # open does not displace the fuller row, so it does not add its direction to it either
        # (cool/pb-per-direction) — the row is the full measurement's, field for field.
        _open([ch2], 9, 46.808, 46.426, rotation=-1)         # chapter 2 alone (the CLI)
        _open([ch1], 26, 46.862, 46.224, rotation=-1)        # chapter 1 alone (the CLI)
        idx = library.load()
        assert len(idx["entries"]) == 1, idx["entries"]
        e = idx["entries"][0]
        assert (e["lap_count"], e["best"], e["theoretical"], len(e["paths"])) == \
            (36, 46.808, 46.196, 2), f"a partial open displaced the full recording's row: {e}"
        assert "rotation" not in e, f"a partial open gave the kept full row a direction: {e}"
        summary = library.track_summary(idx, "Sandown Park")
        assert summary["best"] == 46.808, summary
        _open([ch1, ch2], 36, 46.808, 46.196, rotation=-1)  # the full recording, re-opened
        assert library.load()["entries"][0].get("rotation") == -1, "a covering open re-measures"
    print("ok app path: full -> ch2 -> ch1 leaves 36 laps · 0:46.808 · ideal 0:46.196")


# ------------------------------------------- two cameras, one GoPro number (LEFT-27, FOL-16)
_H = 3600 * 1000
_A_START = 1_784_455_200_000      # 2026-07-19 10:00 UTC — camera A's GX010064
_B_START = 1_791_108_000_000      # 2026-10-04 10:00 UTC — camera B's GX010064


def _camera_open(monkeypatch, paths, *, date, start_ms, best, laps=20):
    """One load's library half through the REAL `LibraryController.update_library`, over a stub
    session whose entry is `_entry`'s plus the first fix's clock. Returns the controller."""
    from studio import app as studio_app
    from studio.library_controller import LibraryController
    entry = {**_entry(os.path.splitext(os.path.basename(paths[0]))[0], track="Sandown Park",
                      date=date, laps=laps, best=best, theo=best - 0.5, paths=paths),
             "start_ms": start_ms}
    win = studio_app.StudioWindow.__new__(studio_app.StudioWindow)
    win.session = SimpleNamespace(
        valid_lap_ids=lambda: list(range(laps)), timing_verified=True,
        timing_quality=SimpleNamespace(degraded=False), library_entry=lambda p: dict(entry))
    win._paths = paths
    ctl = LibraryController(win, studio_app.STATUS_MS)
    ctl.update_library(paths)
    return ctl


def test_second_camera_with_the_same_gopro_number_gets_its_own_row(monkeypatch):
    """LEFT-27 (probe fol_pb_order_and_key.py): GX010064 from camera A (19 Jul, 47.0) and camera B
    (4 Oct, 48.0) both fingerprint GX0064. B's open was NOT a first open, and its upsert REPLACED
    A's row (same chapter names), so A's 47.0 PB left the Library. Now B keys GX0064@2026-10-04: two
    rows, B is a first open, A's PB stays; a re-open and a chapter of A keep A's key."""
    if not _pacer_available():
        print("skip test_second_camera_with_the_same_gopro_number_gets_its_own_row (no pacer)")
        return
    with tempfile.TemporaryDirectory() as d:
        monkeypatch.setattr(library, "_app_support_dir", lambda: d)
        a = _camera_open(monkeypatch, ["/camA/GX010064.MP4"], date="2026-07-19",
                         start_ms=_A_START, best=47.0)
        assert a.opened_new
        b = _camera_open(monkeypatch, ["/camB/GX010064.MP4"], date="2026-10-04",
                         start_ms=_B_START, best=48.0)
        idx = library.load()
        keys = [e["fingerprint"] for e in idx["entries"]]
        assert keys == ["GX0064", "GX0064@2026-10-04"], f"B displaced or merged into A: {keys}"
        assert b.opened_new, "camera B's recording is a first open, not a re-open of A's row"
        assert [e["best"] for e in idx["entries"]] == [47.0, 48.0]
        assert library.track_summary(idx, "Sandown Park")["best"] == 47.0
        # Re-opening each keeps its own key and is no first open; nothing is added.
        again = _camera_open(monkeypatch, ["/camA/GX010064.MP4"], date="2026-07-19",
                             start_ms=_A_START, best=47.0)
        again_b = _camera_open(monkeypatch, ["/camB/GX010064.MP4"], date="2026-10-04",
                               start_ms=_B_START, best=48.0)
        assert not again.opened_new and not again_b.opened_new
        # A's chapter 2 alone starts 1.5 h after chapter 1: the same outing, A's key.
        part = _camera_open(monkeypatch, ["/camA/GX020064.MP4"], date="2026-07-19",
                            start_ms=_A_START + 90 * 60 * 1000, best=47.3, laps=8)
        assert part.verdict is not library.Verdict.DECIDED
        idx = library.load()
        assert [e["fingerprint"] for e in idx["entries"]] == ["GX0064", "GX0064@2026-10-04"]
        assert [e["best"] for e in idx["entries"]] == [47.0, 48.0], idx["entries"]
    print("ok two cameras: GX0064 + GX0064@2026-10-04, A's 47.0 kept, re-open/chapter keep keys")


def test_identity_tells_outings_apart_only_on_a_tz_independent_discriminator():
    """`library.identity`: two starts more than 12 h apart are two outings, closer ones one when
    the open starts at a LATER chapter (a chapter opened alone starts up to a recording later; the
    same chapter is held to its clock, tests/test_one_row_per_recording.py); a LEGACY row (no
    start_ms) falls back to its date, which a timezone moves by at most one day — so the same
    recording whose date shifted a day is the same key, and only two days apart or more is another
    outing. No discriminator on either side never splits a row."""
    a = {**_entry("GX010064", date="2026-07-19"), "start_ms": _A_START}
    idx = {"version": library.VERSION, "entries": [library._norm_entry(a)]}

    def key(date, start=None, chapter=None):
        e = _entry("GX010064", date=date)
        if chapter:   # measured from a later chapter file, as `Session.library_entry` says
            e = {**e, "paths": [f"/media/{chapter}"], "start_chapter": chapter,
                 "end_ms": start + _H}
        return library.identity({**e, "start_ms": start} if start else e, idx)

    assert key("2026-07-20", _A_START + 6 * _H, "GX030064.MP4") == "GX0064"   # TZ: local day moved
    assert key("2026-07-19", _A_START + 11 * _H, "GX070064.MP4") == "GX0064"  # a long chain's last chapter
    assert key("2026-07-19", _A_START + 11 * _H, "GX010064.MP4") == "GX0064@2026-07-19"  # same chapter
    assert key("2026-07-19", _A_START + 13 * _H) == "GX0064@2026-07-19"   # another camera, same day
    assert key("2026-10-04", _B_START) == "GX0064@2026-10-04"
    # The legacy fallback: A's row written before start_ms existed.
    idx["entries"][0].pop("start_ms")
    assert key("2026-07-20", _A_START) == "GX0064"                   # TZ shifted it one day
    assert key("2026-07-18") == "GX0064"
    assert key("2026-07-21", _A_START) == "GX0064@2026-07-21"        # two days apart: another
    assert key(None) == "GX0064" and key("not a date") == "GX0064"   # nothing to tell them by
    # A key already taken by a third outing on that day is made unique, never shared.
    idx["entries"].append(library._norm_entry(
        {**_entry("GX010064", date="2026-10-04"), "fingerprint": "GX0064@2026-10-04",
         "start_ms": _B_START}))
    assert key("2026-10-04", _B_START + 13 * _H) == "GX0064@2026-10-04~2"
    assert key("2026-10-04", _B_START + _H, "GX020064.MP4") == "GX0064@2026-10-04"
    print("ok identity: start_ms 12 h, legacy dates >= 2 days, TZ shift keeps the key")


def test_a_legacy_library_without_start_ms_loads_matches_and_resaves_as_before(monkeypatch):
    """THE OWNER'S FILE: a library.json written before `start_ms` existed (synthetic, in the jail)
    loads and re-saves byte for byte, and re-opening each of its recordings — now WITH a start —
    matches its own row exactly as before: same key, same position, no new row. The start is
    added to the re-measured row only; every other row keeps the exact keys it had."""
    if not _pacer_available():
        print("skip test_a_legacy_library_without_start_ms_loads_matches_and_resaves_as_before (no pacer)")
        return
    legacy = {"version": library.VERSION, "entries": [
        library._norm_entry(_entry("GX010062", date="2026-09-19", best=46.808,
                                   track="Sandown Park", paths=["/v/GX010062.MP4"])),
        library._norm_entry(_entry("GX010064", date="2026-07-19", best=47.0, theo=46.5,
                                   laps=20, track="Sandown Park", paths=["/v/GX010064.MP4"])),
        library._norm_entry(_entry("GX010070", date=None, best=50.1, track=None,
                                   verified=False, paths=["/v/GX010070.MP4"])),
    ]}
    with tempfile.TemporaryDirectory() as d:
        monkeypatch.setattr(library, "_app_support_dir", lambda: d)
        p = library.library_path()
        library.save(legacy, p)
        with open(p) as f:
            before = f.read()
        assert "start_ms" not in before
        library.save(library.load(p), p)
        with open(p) as f:
            assert f.read() == before, "a load + save of a legacy index changed its bytes"
        # Re-open GX0064, analysed in another timezone (its local day moved by one).
        _camera_open(monkeypatch, ["/v/GX010064.MP4"], date="2026-07-20",
                     start_ms=_A_START, best=47.0)
        after = library.load(p)["entries"]
        assert [e["fingerprint"] for e in after] == ["GX0062", "GX0064", "GX0070"]
        assert after[0] == legacy["entries"][0] and after[2] == legacy["entries"][2]
        assert after[1]["start_ms"] == _A_START
        assert {k: v for k, v in after[1].items() if k not in ("start_ms", "date")} == \
            {k: v for k, v in legacy["entries"][1].items() if k != "date"}
    print("ok legacy index: byte-identical re-save; a re-open matches its row, adds only start_ms")


def test_start_ms_is_additive_on_the_stored_row():
    """`start_ms` is stored when it is a real epoch and ABSENT otherwise (a legacy row, no wall
    clock, a junk value) — never a null that would change a re-saved legacy row's bytes, and a bad
    value costs the row only its start."""
    norm = library._norm_entry
    assert norm({**_entry("GX010060"), "start_ms": _A_START})["start_ms"] == _A_START
    for junk in (0, -5, True, "1784455200000", 1.5e12, None):
        row = {**_entry("GX010060"), "start_ms": junk}
        assert library._valid_entry(row) and "start_ms" not in norm(row), junk
    assert "start_ms" not in norm(_entry("GX010060"))
    print("ok start_ms: stored when real, absent otherwise")


def test_marks_follow_the_second_cameras_recording_only_on_a_collision(monkeypatch):
    """The marks store keys on the file name (`StudioWindow._marks_key`) — also for a zero-lap
    recording the library never indexes — and keeps doing so unless a library row under that
    fingerprint is ANOTHER outing: then camera B's marks key on B's own identity, not into A's."""
    if not _pacer_available():
        print("skip test_marks_follow_the_second_cameras_recording_only_on_a_collision (no pacer)")
        return
    from studio import app as studio_app
    from studio.library_controller import LibraryController
    with tempfile.TemporaryDirectory() as d:
        monkeypatch.setattr(library, "_app_support_dir", lambda: d)
        win = studio_app.StudioWindow.__new__(studio_app.StudioWindow)
        win._paths = [os.path.join(d, "GX010064.MP4")]
        b = {**_entry("GX010064", date="2026-10-04"), "start_ms": _B_START}
        win.session = SimpleNamespace(library_entry=lambda p: dict(b))
        win.library_ctl = LibraryController(win, studio_app.STATUS_MS)
        assert win._marks_key() == "GX0064"                       # empty library: the file name
        library.upsert_and_save({**_entry("GX010064", date="2026-07-19"), "start_ms": _A_START})
        assert win._marks_key() == "GX0064@2026-10-04"            # A holds GX0064: B is its own
        b.update(date="2026-07-19", start_ms=_A_START + _H)
        assert win._marks_key() == "GX0064"                       # A itself: unchanged
        del win.library_ctl
        assert win._marks_key() == "GX0064"                       # a half-built window
    print("ok marks key: file name unless another outing holds it")


# ---------------------------------------------------- the entry must not freeze at load time (W7-02)
class _TrustSession:
    """The slice of Session that File ▸ Save as track… and the library upsert actually read, with
    the REAL trust rule: a named track IS a trusted start line (Session.timing_verified), and
    library_entry sources its track/verified fields from the live session — so an entry built after
    the save differs from one built before it."""

    def __init__(self):
        self.track_name = None
        self.confirmed = False

    @property
    def timing_verified(self):
        return self.track_name is not None or self.confirmed

    def valid_lap_ids(self):
        return [0, 1]

    def point_count(self):
        return 500

    def track_location(self):
        return ((-37.95, 145.10), (-37.96, 145.09, -37.94, 145.11))

    def timing_lines_latlon(self):
        return (((-37.95, 145.10), (-37.95, 145.11)), [])

    def adopt_track(self, name):
        """The seam File ▸ Save as track… actually goes through (Session.adopt_track): attaching
        the name also records WHICH LINES it certifies, so the name can't outlive them."""
        self.track_name = name
        self.track_lines = self.timing_lines_latlon()

    def library_entry(self, paths):
        return _entry("GX030059", track=self.track_name, laps=2, best=23.231,
                      verified=self.timing_verified, paths=list(paths))


def _save_track_window(monkeypatch, upserts):
    """A fabricated StudioWindow wired for _save_as_track — the same __new__ idiom the
    update_library test above uses, plus the three collaborators that gesture touches: a stubbed
    track_db (no DB write), a spy library.upsert_and_save, and a status bar / view double. The
    library controller is attached as the real __init__ attaches it: the save ENDS by asking it to
    refresh this recording's row (§7.1)."""
    from studio import app as studio_app
    from studio.library_controller import LibraryController
    monkeypatch.setattr(library, "upsert_and_save", lambda entry, *a, **k: upserts.append(entry))
    monkeypatch.setattr(studio_app.track_db, "make_entry",
                        lambda name, *a, **k: {"name": name})
    monkeypatch.setattr(studio_app.track_db, "replaces", lambda entry: None)
    monkeypatch.setattr(studio_app.track_db, "save_track",
                        lambda entry, replace=False, rescued=None: None)
    monkeypatch.setattr(studio_app.QInputDialog, "getText",
                        staticmethod(lambda *a, **k: ("Sandown Park", True)))

    win = studio_app.StudioWindow.__new__(studio_app.StudioWindow)
    win.library_ctl = LibraryController(win, studio_app.STATUS_MS)
    win.session = _TrustSession()
    win._paths = ["/media/GX030059.MP4"]
    win.view = SimpleNamespace(refreshed=0)
    win.view.refresh_timing_trust = lambda: setattr(win.view, "refreshed",
                                                    win.view.refreshed + 1)
    # Instance attributes shadow the QMainWindow methods (never __init__'d, so no C++ status bar).
    bar = SimpleNamespace(messages=[], current="")
    bar.showMessage = lambda m, *a: (bar.messages.append(m), setattr(bar, "current", m))[0]
    bar.currentMessage = lambda: bar.current
    bar.clearMessage = lambda: setattr(bar, "current", "")
    win.statusBar = lambda: bar
    return win, bar


def test_save_as_track_rewrites_the_library_entry(monkeypatch):
    """QA W7-02: File ▸ Save as track… names the circuit and makes the session Verified, but the
    library entry was written ONLY on the load path — so it froze at load time. The row kept reading
    "unknown track · provisional", is_trustworthy stayed False, and the lap was silently ABSENT from
    the PB progression of the track it had just created (prior_best/pb_series empty) until the user
    happened to re-open the file. The save must re-upsert from the session as it now stands."""
    if not _pacer_available():
        print("skip test_save_as_track_rewrites_the_library_entry (no pacer)")
        return
    from studio import app as studio_app
    with tempfile.TemporaryDirectory() as d:
        monkeypatch.setattr(library, "_app_support_dir", lambda: d)
        upserts = []
        win, bar = _save_track_window(monkeypatch, upserts)

        # Pre-condition: this is exactly the state the QA repro starts from.
        assert win.session.timing_verified is False
        before = win.session.library_entry(win._paths)
        assert before["track"] is None and before["verified"] is False
        assert library.trust_label(before) == "provisional"
        assert not library.is_trustworthy(before)

        studio_app.StudioWindow._save_as_track(win)

        # The gesture verified the session AND wrote the track…
        assert win.session.track_name == "Sandown Park"
        assert win.session.timing_verified is True
        assert win.view.refreshed == 1, "the views must be refreshed off the trust flip"
        assert "Sandown Park" in bar.current
        # …and it must have carried BOTH facts into the index, in one upsert.
        assert len(upserts) == 1, f"the save must re-upsert the library entry, got {upserts!r}"
        after = upserts[0]
        assert after["track"] == "Sandown Park", after
        assert after["verified"] is True, after
        assert library.trust_label(after) is None and library.is_trustworthy(after)
        # The consequence the user sees: the lap is now IN that track's PB progression.
        idx = library.empty_index()
        library.upsert(idx, after)
        assert library.prior_best(idx, "Sandown Park") == 23.231
        assert library.pb_series(idx, "Sandown Park") == [(after["date"], 23.231)]


def test_save_as_track_survives_a_library_write_failure(monkeypatch):
    """Saving a track must never become a way to crash: the index is additive, so a library-write
    failure logs and is swallowed, exactly as on the load path. The new upsert must be REACHED (or
    this pins nothing — a save that never touches the library trivially survives one that fails),
    the exception must not escape, and the track + trust flip must still stand."""
    if not _pacer_available():
        print("skip test_save_as_track_survives_a_library_write_failure (no pacer)")
        return
    from studio import app as studio_app
    with tempfile.TemporaryDirectory() as d:
        monkeypatch.setattr(library, "_app_support_dir", lambda: d)
        win, bar = _save_track_window(monkeypatch, [])
        attempts = []

        def _boom(entry, *a, **k):
            attempts.append(entry)
            raise OSError("read-only volume")

        monkeypatch.setattr(library, "upsert_and_save", _boom)
        studio_app.StudioWindow._save_as_track(win)  # must not raise
        assert len(attempts) == 1, f"the save must attempt the library write, got {attempts!r}"
        assert win.session.track_name == "Sandown Park"
        assert win.session.timing_verified is True
        assert "Sandown Park" in bar.current, "the save is still confirmed to the user"


def test_refresh_library_entry_keeps_the_load_path_exclusions(monkeypatch):
    """The later refreshes admit exactly what the load-time upsert admits (_library_excludes is
    shared): a 0-lap session and the bundled DEFAULT_SAMPLE are still never indexed, so a drag on an
    unsegmentable recording can't leave a permanent junk row the load path refused to create."""
    if not _pacer_available():
        print("skip test_refresh_library_entry_keeps_the_load_path_exclusions (no pacer)")
        return
    from studio import app as studio_app
    from studio import library_controller
    with tempfile.TemporaryDirectory() as d:
        monkeypatch.setattr(library, "_app_support_dir", lambda: d)
        upserts = []
        monkeypatch.setattr(library, "upsert_and_save", lambda e, *a, **k: upserts.append(e))
        win = studio_app.StudioWindow.__new__(studio_app.StudioWindow)
        ctl = library_controller.LibraryController(win, studio_app.STATUS_MS)

        # No loaded recording at all → nothing to refresh.
        win.session = _TrustSession()
        win._paths = []
        ctl.refresh_library_entry()
        assert upserts == []

        # 0 valid laps → skipped, same as the load path.
        win._paths = ["/media/GX030059.MP4"]
        win.session.valid_lap_ids = lambda: []
        ctl.refresh_library_entry()
        assert upserts == []

        # The bundled sample → skipped even with laps.
        win.session = _TrustSession()
        win._paths = [library_controller.DEFAULT_SAMPLE]
        ctl.refresh_library_entry()
        assert upserts == []

        # A real recording with laps → indexed, carrying the session's CURRENT trust state.
        win._paths = ["/media/GX030059.MP4"]
        win.session.confirmed = True          # what a start/finish drag does
        ctl.refresh_library_entry()
        assert len(upserts) == 1 and upserts[0]["verified"] is True


def test_recent_entries_include_an_unknown_track_recording(monkeypatch):
    """QA L11-01, the Open Recent half: a recording is a recent candidate when it has valid laps and
    a present file — an UNKNOWN track is fine (it re-opens identically and _recent_label already
    names it "unknown track"). Requiring a registry track dropped a whole track day from the menu."""
    if not _pacer_available():
        print("skip test_recent_entries_include_an_unknown_track_recording (no pacer)")
        return
    from studio import app as studio_app
    from studio.library_controller import LibraryController
    with tempfile.TemporaryDirectory() as d, tempfile.NamedTemporaryFile(suffix=".MP4") as real:
        monkeypatch.setattr(library, "_app_support_dir", lambda: d)
        idx = library.empty_index()
        library.upsert(idx, _entry("GX010065", track=None, date="2026-08-30", best=13.073,
                                   theo=13.073, laps=25, verified=False, paths=[real.name]))
        library.upsert(idx, _entry("GX010062", track="MK", date="2026-05-24", best=68.771,
                                   laps=21, paths=[real.name]))
        # 0 laps → still NOT a candidate, and neither is a recording whose file has gone.
        library.upsert(idx, _entry("hero6", track=None, date="2026-08-31", best=None, theo=None,
                                   laps=0, paths=[real.name]))
        library.upsert(idx, _entry("GX010099", track="MK", date="2026-09-01", best=70.0,
                                   laps=4, paths=["/definitely/missing/GX010099.MP4"]))
        library.save(idx)
        win = studio_app.StudioWindow.__new__(studio_app.StudioWindow)
        ctl = LibraryController(win, studio_app.STATUS_MS)
        got = ctl._recent_entries()
        assert [e["fingerprint"] for e in got] == ["GX0065", "GX0062"]   # newest first
        assert ctl._recent_label(got[0]).startswith("unknown track")


def test_open_recent_says_what_the_library_row_says(monkeypatch):
    """File ▸ Open Recent printed "Track B  — 0:46.456  (2026-11-15)" for a provisional best, the
    form a verified one has, and dropped a two-way track's direction, while the Library window and
    the welcome rows say both (`library.track_text`). Through the real menu fill
    (`sync_recent_menu`) its items now take their track part from the same label; a verified
    one-way row is byte-identical, and a `&` survives the menu's mnemonic rule."""
    from types import SimpleNamespace

    from PySide6.QtWidgets import QApplication, QMenu

    from studio.library_controller import LibraryController

    QApplication.instance() or QApplication([])
    with tempfile.TemporaryDirectory() as d, tempfile.NamedTemporaryFile(suffix=".MP4") as real:
        monkeypatch.setattr(library, "_app_support_dir", lambda: d)
        idx = library.empty_index()
        rows = [("GX010001", dict(track="Track A", date="2026-11-20", best=45.123)),
                ("GX010002", dict(track="Track B", date="2026-11-19", best=46.456,
                                  verified=False)),
                ("GX010003", dict(track="Track C", date="2026-11-18", best=47.1)),
                ("GX010004", dict(track="Track C", date="2026-11-17", best=47.9,
                                  verified=False)),
                ("GX010005", dict(track=None, date="2026-11-16", best=48.4, verified=False)),
                ("GX010006", dict(track="Kart & Co", date="2026-11-15", best=None))]
        for stem, kw in rows:
            e = _entry(stem, paths=[real.name], **kw)
            if stem in ("GX010003", "GX010004"):
                e["rotation"] = -1 if stem == "GX010003" else 1
            library.upsert(idx, e)
        library.save(idx)
        win = SimpleNamespace(_recent_menu=QMenu(), _load=lambda p: None)
        ctl = LibraryController.__new__(LibraryController)
        ctl.win = win
        ctl.sync_recent_menu()
        got = [a.text() for a in win._recent_menu.actions()]
        assert got == ["Track A  — 0:45.123  (2026-11-20)",            # unchanged
                       "Track B  · provisional  — 0:46.456  (2026-11-19)",
                       "Track C, clockwise  — 0:47.100  (2026-11-18)",
                       "Track C, anticlockwise  · provisional  — 0:47.900  (2026-11-17)",
                       "unknown track  · provisional  — 0:48.400  (2026-11-16)",
                       "Kart && Co  (2026-11-15)"], got
        assert win._recent_menu.actions()[-1].iconText() == "Kart & Co  (2026-11-15)"
        win._recent_menu.deleteLater()


# ------------------------------------------------ v2 dialog: size / density (QA W7-06) + restore

def _rows_visible(dlg) -> float:
    """How many recordings the table can actually SHOW at its current size — the measure the
    density finding is about (a 201-row library is worth nothing behind a 4-row viewport)."""
    return dlg.table.viewport().height() / dlg.table.rowHeight(0)


def _settle():
    """Let the layout apply. Offscreen Qt still needs an event pass before geometry is real."""
    for _ in range(4):
        _APP.processEvents()


def _many_entries(n=30):
    """An index of `n` dated, openable-looking recordings — enough rows that the table has more to
    show than it can fit at any sane dialog size."""
    idx = library.empty_index()
    for i in range(n):
        library.upsert(idx, _entry(f"GX01{4000 + i:04d}", track="MK",
                                   date=f"2024-{1 + i % 12:02d}-{1 + i % 28:02d}",
                                   best=68.0 + i * 0.1, paths=[]))
    return idx


def test_fit_to_screen_clamps_a_dialog_size_to_the_display():
    """The size clamp is pure so it can be tested without a display. A big screen leaves the wanted
    size alone; a small one (an old 1280x800 panel) gets the dialog cut down to fit rather than
    opening taller than the screen; and a bogus/zero screen never collapses it below the floor."""
    assert _fit_to_screen(880, 860, 1512, 944) == (880, 860)       # 14" MBP — unclamped
    assert _fit_to_screen(880, 860, 1470, 931) == (880, 860)       # 13" Air — the tightest fit
    assert _fit_to_screen(880, 860, 1280, 775) == (880, 715)       # small panel — height cut
    assert _fit_to_screen(1600, 1200, 800, 800) == (740, 740)      # both axes cut
    assert _fit_to_screen(880, 860, 0, 0) == (880, 860)            # no screen reported — left alone
    assert _fit_to_screen(880, 860, 100, 100) == (480, 420)        # never below the floor


def test_dialog_opens_tall_enough_to_browse_and_holds_the_pb_chart_to_its_band():
    """QA W7-06: at its own default size the library showed 4.6 of 201 recordings — the table got a
    139 px viewport while the PB chart sat on its 150 px floor, and every pixel the dialog gained
    went to the chart as much as to the list. The dialog now opens at a size meant for browsing
    (clamped to the screen), and the chart is held to a band so the list takes the rest."""
    from PySide6.QtGui import QGuiApplication
    assert _DEFAULT_SIZE[1] > 600, "the default is no taller than the one that showed 4.6 rows"
    dlg = LibraryDialog(_many_entries(), _OpenSpy())
    avail = QGuiApplication.primaryScreen().availableGeometry()
    assert (dlg.width(), dlg.height()) == _fit_to_screen(
        *_DEFAULT_SIZE, avail.width(), avail.height())
    # Measured at FIXED sizes so nothing depends on the test machine's screen. The chart is the
    # thing that has to stop growing: at 880x860 it is 260 px on main (13.9 rows of table here
    # vs 12.3 there), and it kept taking a share of every pixel the dialog gained.
    dlg.show()
    _settle()
    dlg.resize(880, 860)
    _settle()
    roomy, tall_rows = dlg.pb_plot.height(), _rows_visible(dlg)
    table_at_860 = dlg.table.viewport().height()
    assert roomy <= _PB_PLOT_MAX_H, (roomy, tall_rows)
    # Every further pixel the dialog gains belongs to the LIST once the chart is at its ceiling:
    # growing the dialog by 120 px must grow the table by 120 px less whatever the chart still had
    # left of its band — not the 72 px (60%) it grew by on main, where the chart had no ceiling.
    # (Stated against the chart's REMAINING room rather than as a flat 114: since the privacy note
    # was set at the app's prose measure (U5) it is 84 px taller, so at 880x860 the chart sits at
    # 181 px of its band rather than on the ceiling, and takes its last 19 px on the way up.)
    dlg.resize(880, 980)
    _settle()
    gained = dlg.table.viewport().height() - table_at_860
    chart_gain = dlg.pb_plot.height() - roomy
    assert dlg.pb_plot.height() <= _PB_PLOT_MAX_H, dlg.pb_plot.height()
    assert chart_gain <= _PB_PLOT_MAX_H - roomy, (chart_gain, roomy)
    assert gained >= 120 - chart_gain - 6, (gained, chart_gain, _rows_visible(dlg))
    # …and the chart still yields FIRST when the dialog is small, back down toward its 150 px floor.
    dlg.resize(880, 600)
    _settle()
    assert dlg.pb_plot.height() < roomy, (dlg.pb_plot.height(), roomy)
    assert dlg.pb_plot.height() <= 160, dlg.pb_plot.height()
    dlg.hide()
    dlg.deleteLater()


def test_dialog_remembers_a_size_the_user_changed_but_never_pins_its_own_default():
    """QA W7-06 (second half): resizing the library and re-opening it used to hand back 720x600.
    The size is persisted through studio.prefs now — but ONLY when the user actually changed it, so
    a dialog that stores its own default on first close can't freeze that default for everyone."""
    from PySide6.QtGui import QGuiApplication
    avail = QGuiApplication.primaryScreen().availableGeometry()
    path = prefs.prefs_path()
    if os.path.exists(path):
        os.remove(path)
    try:
        opened = LibraryDialog(_many_entries(), _OpenSpy())
        opened.show()
        _settle()
        opened.done(0)                                   # closed without touching the size
        assert prefs.library_size() is None, prefs.library_size()

        resized = LibraryDialog(_many_entries(), _OpenSpy())
        resized.show()
        _settle()
        resized.resize(700, 640)
        _settle()
        resized.done(0)                                  # Close/Escape and Open both route here
        assert prefs.library_size() == (700, 640), prefs.library_size()

        again = LibraryDialog(_many_entries(), _OpenSpy())
        # 640 is below the browsable floor, so what OPENS is floored — while what was STORED stays
        # 640 (asserted above). That split is the contract: the pref records the size the user
        # asked for, and each open applies the constraints of the moment (the floor, then the
        # screen), so neither one silently rewrites the other.
        assert (again.width(), again.height()) == _fit_to_screen(
            700, max(640, _MIN_BROWSABLE_H), avail.width(), avail.height())
        for dlg in (opened, resized, again):
            dlg.deleteLater()
    finally:
        if os.path.exists(path):
            os.remove(path)                              # leave no size for the next test to inherit


def _wired_dialog(index):
    """The dialog exactly as ``LibraryController.open_library`` builds it — all six file-op
    callbacks injected. Not decoration: the button row those callbacks build is what sets the dialog's
    minimum WIDTH (581 px wired, 184 px bare), and the width is what decides how tall the privacy
    paragraph wraps. A size measured on an unwired dialog is a measurement of a dialog that never
    ships."""
    return LibraryDialog(index, _OpenSpy(),
                         forget_recording=lambda e: index, clear_library=lambda: index,
                         reveal_library=lambda: None, backup_library=lambda: None,
                         restore_library=lambda: index, backup_info=lambda: None)


def _privacy_note(dlg):
    """The dialog's privacy paragraph label."""
    from PySide6.QtWidgets import QLabel
    for label in dlg.findChildren(QLabel):
        if label.text() == PRIVACY_NOTE:
            return label
    raise AssertionError("the privacy note is not in the dialog")


def test_the_privacy_note_is_set_at_the_apps_prose_measure():
    """U5. The note is ~1,000 characters of prose, and it had no maximum width: at the 880 px
    default it ran 856 px wide — a median 166 characters to the line, more than twice the ~45-75 a
    reader's eye tracks back across — and wider still on a wider dialog. It is capped at the app's
    one prose measure (theme.EMPTY_MEASURE_PX, the same step the empty states and the Stats page's
    notes use), at every dialog width, and it stays on the dialog's LEFT edge with the list above
    it rather than floating centred under it (an un-aligned item narrower than its cell is centred).

    Measured on the real, fully wired dialog at the default size and at a wide one."""
    from PySide6.QtCore import QPoint
    for size in (_DEFAULT_SIZE, (1600, _DEFAULT_SIZE[1])):
        dlg = _wired_dialog(_many_entries())
        dlg.show()
        _settle()
        dlg.resize(*size)
        _settle()
        note = _privacy_note(dlg)
        assert note.width() <= theme.EMPTY_MEASURE_PX, (
            f"at {dlg.width()}x{dlg.height()} the privacy note is {note.width()} px wide — past the "
            f"app's {theme.EMPTY_MEASURE_PX} px prose measure")
        # ...and it USES the measure rather than shrink-wrapping to some narrower hint.
        assert note.width() == theme.EMPTY_MEASURE_PX, (note.width(), dlg.width())
        note_x = note.mapTo(dlg, QPoint(0, 0)).x()
        table_x = dlg.table.mapTo(dlg, QPoint(0, 0)).x()
        assert note_x == table_x, (
            f"the capped note starts at x={note_x}, the list above it at x={table_x}")
        dlg.hide()
        dlg.deleteLater()
    print("test_the_privacy_note_is_set_at_the_apps_prose_measure OK")


def test_dialog_privacy_note_fits_inside_the_dialog_at_its_own_minimum():
    """QA W9-02: the privacy note is a WRAPPED label, and a layout builds its minimum from each
    item's minimumSizeHint — one LINE for a wrapping label. So lengthening the note to name
    tracks.json did not raise the dialog's minimum at all: at the smallest size a drag can reach,
    the note needed 128 px in the 83 px it was given and painted 45 px past its box, straight
    through the button row, and the two sentences about tracks.json never rendered.

    Measured at the dialog's OWN minimum (resize(1, 1); Qt clamps), because that is both the worst
    case and — since the size is remembered — a state the app can open in."""
    from PySide6.QtWidgets import QPushButton
    dlg = _wired_dialog(_many_entries())
    dlg.show()
    _settle()
    dlg.resize(1, 1)                     # Qt clamps at the layout's own minimum
    _settle()
    note = _privacy_note(dlg)
    needs = note.heightForWidth(note.width())
    assert note.height() >= needs > 0, (
        f"the privacy note has {note.height()} px and needs {needs} px at {note.width()} px wide "
        f"(dialog {dlg.width()}x{dlg.height()}) — {needs - note.height()} px of it, including the "
        f"tracks.json sentences, paints outside its box")
    # The button row under the note: Update (cool/library-update-ideals) sits ABOVE the table.
    buttons_top = min(b.y() for b in dlg.findChildren(QPushButton) if b is not dlg.update_btn)
    assert note.y() + needs <= buttons_top, (
        f"the note runs {note.y() + needs - buttons_top} px into the button row "
        f"(note y={note.y()} + {needs} px vs buttons at y={buttons_top})")
    dlg.hide()
    dlg.deleteLater()


def test_dialog_minimum_stays_within_the_smallest_supported_screen():
    """The guard on the fix above. Making the note's wrapped height part of the layout's minimum is
    correct, but it hands PRIVACY_NOTE a lever on a number nobody looks at: every sentence added to
    that paragraph raises the height below which the library cannot be opened at all. Pin it to the
    smallest Mac this app targets — a 13" Air reports ~869 px of available height, and
    _SCREEN_MARGIN leaves 809 of it — so a note that grew past what that screen can show fails here
    instead of shipping. Measured at the narrowest width, where the note wraps tallest."""
    dlg = _wired_dialog(_many_entries())
    dlg.show()
    _settle()
    dlg.resize(1, 1)
    _settle()
    need = dlg.minimumSizeHint().height()
    room = 869 - _SCREEN_MARGIN
    assert need <= room, (
        f"the library's minimum height is now {need} px, more than the {room} px a 13\" Air can "
        f"give it — PRIVACY_NOTE has outgrown the smallest screen this app targets")
    dlg.hide()
    dlg.deleteLater()


def test_dialog_never_reopens_too_small_to_show_the_list():
    """QA W9-03: the remembered size had no floor. One drag to the corner stored the layout's own
    minimum, where the table shows 0.97 of ONE row of the library — and every future open came
    back that way, with nothing in the dialog to undo it.

    The floor is applied to what OPENS, not to what is STORED: the pref still records the size the
    user asked for (asserted below), so the app is never caught silently forgetting a resize, and
    the open is where the size is made usable again — the same contract _fit_to_screen already has
    for a size remembered on a bigger display."""
    from PySide6.QtGui import QGuiApplication
    path = prefs.prefs_path()
    if os.path.exists(path):
        os.remove(path)
    try:
        shrunk = _wired_dialog(_many_entries())
        shrunk.show()
        _settle()
        shrunk.resize(1, 1)                          # the user drags the corner all the way in
        _settle()
        tiny = (shrunk.width(), shrunk.height())
        assert _rows_visible(shrunk) < 1.5, _rows_visible(shrunk)
        shrunk.done(0)
        assert prefs.library_size() == tiny, (prefs.library_size(), tiny)

        again = _wired_dialog(_many_entries())
        again.show()
        _settle()
        # A display too small to grant the floor is the screen's call, not this dialog's (the
        # clamp is _fit_to_screen's job and has its own test), so only assert where there is room.
        avail = QGuiApplication.primaryScreen().availableGeometry()
        room = _fit_to_screen(again.width(), 10_000, avail.width(), avail.height())[1]
        # READ FROM THE CONSTANT, not from a literal beside it: this guard asks "did the screen
        # grant the floor?", and a hard-coded 700 answered yes for a 710 px floor on a screen that
        # had not — asserting the floor's guarantee where the floor was never applied.
        if room >= _MIN_BROWSABLE_H:
            assert _rows_visible(again) >= 5, (
                f"re-opened at {again.width()}x{again.height()} showing "
                f"{_rows_visible(again):.2f} rows of the library — a size remembered from one "
                f"stray drag still cannot show the list it exists to show")
            assert again.height() > tiny[1], (
                f"re-opened at the stored {again.height()} px, the same height the drag left it "
                f"at — the floor was not applied")
        for dlg in (shrunk, again):
            dlg.hide()
            dlg.deleteLater()
    finally:
        if os.path.exists(path):
            os.remove(path)


def test_the_browsable_height_floor_still_gets_the_width_it_assumes():
    """QA W11-02, corrected. The finding was that #172's floor is on the wrong axis: it bounds only
    the HEIGHT, "on the stated argument that the width minimum is 581 px — it is 234 px", so one
    corner drag leaves a 234-px-wide dialog showing 0.63 of one row for ever.

    234 px is the minimum of a dialog built with only `open_recording` — two buttons. The app never
    builds that one: ``LibraryController.open_library`` wires all six file-op callbacks, and that
    button row's minimum is 581 px. Measured on the shipping wiring, the finding's own gesture gives
    581x522 stored -> 581x680 re-opened -> 6.23 rows, i.e. the floor doing exactly what #172 said.
    (The unwired dialog reaches 234x662 -> 234x680 -> 1.23 rows, which is the number the finding
    reports.) So there is no width floor here: at every size the app can actually reach, the height
    floor is enough.

    What was missing is this test. The 680 px was derived AT a width no code guarantees — it is a
    side effect of how many buttons the row has — so the premise could rot silently, exactly the way
    the guard in test_charts_panel.py rotted. It is asserted now, at both halves: the width the
    button row grants, and the rows the floor buys after the worst drag a user can perform.

    The gesture is `minimumSizeHint()` re-read until it converges, not `resize(1, 1)`: the privacy
    note is a WrapLabel that re-asserts its wrapped height AFTER each resize, so the layout minimum
    grows under the drag and a single resize stops short of where a real drag ends up."""
    from PySide6.QtGui import QGuiApplication

    from studio.library_dialog import _BROWSABLE_H_MEASURED_AT_W
    path = prefs.prefs_path()
    if os.path.exists(path):
        os.remove(path)
    try:
        shrunk = _wired_dialog(_many_entries())
        shrunk.show()
        _settle()
        for _ in range(4):                           # the WrapLabel feedback loop; settles in 2
            hint = shrunk.minimumSizeHint()
            shrunk.resize(hint.width(), hint.height())
            _settle()
        tiny = (shrunk.width(), shrunk.height())
        assert tiny[0] >= _BROWSABLE_H_MEASURED_AT_W, (
            f"the layout's minimum width is now {tiny[0]} px, under the "
            f"{_BROWSABLE_H_MEASURED_AT_W} px _MIN_BROWSABLE_H was measured at — the button row no "
            f"longer grants the width the HEIGHT floor needs to buy 5 rows, so the floor is a "
            f"number derived at a width the dialog can no longer be relied on to have")
        shrunk.done(0)
        assert prefs.library_size() == tiny, (prefs.library_size(), tiny)

        again = _wired_dialog(_many_entries())
        again.show()
        _settle()
        avail = QGuiApplication.primaryScreen().availableGeometry()
        room = _fit_to_screen(again.width(), 10_000, avail.width(), avail.height())[1]
        if room >= _MIN_BROWSABLE_H:                 # a screen too small to grant it is its call
            assert _rows_visible(again) >= 5, (
                f"re-opened at {again.width()}x{again.height()} showing "
                f"{_rows_visible(again):.2f} rows — the drag a user can actually perform still "
                f"leaves the library unable to show a library")
        for dlg in (shrunk, again):
            dlg.hide()
            dlg.deleteLater()
    finally:
        if os.path.exists(path):
            os.remove(path)


def test_dialog_clear_confirm_names_the_copy_it_keeps_and_the_way_back():
    """QA W7-04: the confirm named what SURVIVES a wipe (videos, sidecars) and never said whether
    the index itself could come back — it could not. It must now name the copy AND the route back,
    which differs by what is wired: Restore… when the app injects it, else the .bak file that
    "Reveal in Finder" opens the folder for."""
    from PySide6.QtWidgets import QMessageBox
    idx = _many_entries(3)
    seen = []
    orig = QMessageBox.question
    QMessageBox.question = staticmethod(lambda *a, **k: (seen.append(a[2]), QMessageBox.No)[1])
    try:
        bare = LibraryDialog(idx, _OpenSpy(), clear_library=library.empty_index)
        bare._on_clear_library()
        assert "library.json.bak" in seen[-1], seen[-1]
        assert "Reveal in Finder" in seen[-1], seen[-1]

        with_restore = LibraryDialog(idx, _OpenSpy(), clear_library=library.empty_index,
                                     restore_library=lambda: idx,
                                     backup_info=lambda: {"entries": 3, "mtime": None})
        with_restore._on_clear_library()
        assert "library.json.bak" in seen[-1], seen[-1]
        assert "Restore" in seen[-1], seen[-1]
    finally:
        QMessageBox.question = orig
    bare.deleteLater()
    with_restore.deleteLater()


def test_dialog_restore_confirm_names_both_sides_and_routes_through_the_callback():
    """The dialog had a "Back up…" and no way to read one back. Restore… is dependency-injected like
    every other file op: it confirms naming BOTH sides of the swap (a restore replaces a live index,
    so the count it is about to replace has to be on screen), fires the callback, and re-renders from
    the index it returns."""
    from PySide6.QtWidgets import QMessageBox
    idx = _many_entries(2)
    restored_to = library.empty_index()
    for stem in ("GX010080", "GX010081", "GX010082"):
        library.upsert(restored_to, _entry(stem, track="MK", paths=[]))
    calls, seen = [], []
    orig = QMessageBox.question
    QMessageBox.question = staticmethod(lambda *a, **k: (seen.append(a[2]), QMessageBox.Yes)[1])
    try:
        dlg = LibraryDialog(idx, _OpenSpy(), clear_library=library.empty_index,
                            restore_library=lambda: (calls.append(True), restored_to)[1],
                            backup_info=lambda: {"entries": 3, "mtime": 1_700_000_000.0})
        assert dlg.restore_btn.isEnabled()
        assert dlg.table.rowCount() == 2
        dlg._on_restore_library()
    finally:
        QMessageBox.question = orig
    assert calls == [True]
    assert "2 recordings" in seen[-1] and "3 recordings" in seen[-1], seen[-1]
    assert dlg.table.rowCount() == 3                     # re-rendered from the returned index
    dlg.deleteLater()


def test_dialog_restore_button_is_shown_disabled_before_there_is_a_backup():
    """The way back is visible BEFORE it is needed: with no backup yet the button is present but
    disabled and says why, rather than appearing out of nowhere once history is already gone. With
    no callbacks wired at all it isn't built (the browse-only DI contract)."""
    idx = _many_entries(2)
    empty = LibraryDialog(idx, _OpenSpy(), restore_library=lambda: idx, backup_info=lambda: None)
    assert empty.restore_btn.isEnabled() is False
    assert "No library backup yet" in empty.restore_btn.toolTip()
    # A query that raises must degrade to "no restore offered", never break the dialog.
    def _boom():
        raise OSError("app-support unreadable")
    broken = LibraryDialog(idx, _OpenSpy(), restore_library=lambda: idx, backup_info=_boom)
    assert broken.restore_btn.isEnabled() is False
    assert getattr(LibraryDialog(idx, _OpenSpy()), "restore_btn", None) is None
    empty.deleteLater()
    broken.deleteLater()


def test_prefs_library_size_roundtrips_and_rejects_garbage():
    """The persisted Library size is shape-guarded on read (two positive real ints; bool is an int
    subclass, so it is rejected explicitly) and its writer is fully guarded — remembering a window
    size must never disrupt the UI."""
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "prefs.json")
        assert prefs.library_size(p) is None                       # unset
        prefs.set_library_size(900, 780, p)
        assert prefs.library_size(p) == (900, 780)
        for bad in ([900], [900, 780, 1], ["900", "780"], [True, 780], [900, 0], [-1, 780], 900):
            prefs.set(prefs.LIBRARY_SIZE, bad, p)
            assert prefs.library_size(p) is None, bad
        prefs.set_library_size(900, 780, p)
        prefs.set_library_size("wide", 780, p)                     # non-numeric → ignored, not fatal
        assert prefs.library_size(p) == (900, 780)


# ------------------------------------------- U2: the PB chart says what left a session off it
def test_u2_pb_chart_names_trust_exclusions_instead_of_a_session_count():
    """Two dated sessions on the track, both EXCLUDED from PBs (one provisional start line, one
    estimated timing). The chart used to say "(no dated best laps)" / "Not enough sessions on this
    track yet…" — both false: the sessions exist, they are dated, and they have best laps. It names
    the count and the same trust tags the table rows carry."""
    idx = library.empty_index()
    library.upsert(idx, _entry("A", track="MK", date="2024-05-01", best=70.0, paths=[],
                               verified=False))
    library.upsert(idx, _entry("B", track="MK", date="2024-06-01", best=69.0, paths=[],
                               degraded=True))
    dlg = LibraryDialog(idx, _OpenSpy())
    dlg._show_pb("MK")
    assert dlg._pb_empty.isVisible()
    msg = dlg._pb_empty.toPlainText()
    title = dlg._pb_title.text()
    assert "Not enough sessions" not in msg, msg
    assert "no dated best laps" not in title, title
    assert "2 sessions" in msg and "1 provisional" in msg and "1 estimated" in msg, msg
    dlg.deleteLater()


def test_u2_pb_chart_undated_sessions_say_the_date_is_what_is_missing():
    """A trusted best with no recording date (a GPS5 camera) cannot be placed on a date axis — that
    is the reason, not the number of sessions."""
    idx = library.empty_index()
    library.upsert(idx, _entry("A", track="MK", date=None, best=68.0, paths=[]))
    dlg = LibraryDialog(idx, _OpenSpy())
    dlg._show_pb("MK")
    msg = dlg._pb_empty.toPlainText()
    assert dlg._pb_empty.isVisible() and "Not enough sessions" not in msg, msg
    assert "date" in msg, msg
    dlg.deleteLater()


def test_u2_pb_title_total_agrees_with_the_summary_when_sessions_are_left_out():
    """Two surfaces, one track: the summary line counts EVERY row ("3 sessions") while the chart
    title counted only the charted ones ("best over 2 sessions") — two totals for one state. The
    title now states both numbers, so the two reconcile on screen."""
    idx = library.empty_index()
    library.upsert(idx, _entry("A", track="MK", date="2024-05-01", best=70.0, paths=[]))
    library.upsert(idx, _entry("B", track="MK", date="2024-06-01", best=68.0, paths=[]))
    library.upsert(idx, _entry("C", track="MK", date="2024-07-01", best=67.0, paths=[],
                               dropout=True))
    dlg = LibraryDialog(idx, _OpenSpy())
    dlg._show_pb("MK")
    dlg._show_summary("MK")
    assert "3 sessions" in dlg._summary.text(), dlg._summary.text()
    assert "best over 2 of 3 sessions" in dlg._pb_title.text(), dlg._pb_title.text()
    dlg.deleteLater()

    one = library.empty_index()
    library.upsert(one, _entry("A", track="MK", date="2024-05-01", best=70.0, paths=[]))
    library.upsert(one, _entry("C", track="MK", date="2024-07-01", best=67.0, paths=[],
                               dropout=True))
    dlg1 = LibraryDialog(one, _OpenSpy())
    dlg1._show_pb("MK")
    assert "(1 of 2 sessions: 1:10.000)" in dlg1._pb_title.text(), dlg1._pb_title.text()
    dlg1.deleteLater()


# ------------------------------- the other way round is another lap (cool/pb-per-direction)
_DEMO = "Synthetic demo circuit"


def _way(stem, best, rotation, *, date="2026-06-01", **kw):
    """A row of the demo's circuit run `rotation` round (+1 anticlockwise, −1 clockwise, None for a
    row written before rows knew)."""
    e = _entry(stem, track=_DEMO, date=date, best=best, **kw)
    if rotation is not None:
        e["rotation"] = rotation
    return e


def _index(*rows):
    idx = library.empty_index()
    for r in rows:
        library.upsert(idx, r)
    return idx


def test_a_lap_the_other_way_round_is_never_a_personal_best_to_compare_with():
    """Measured on the real window over the demo's circuit (seed 1 forward, seed 2 in reverse): the
    reverse session read "0.18 s off your personal best there (0:44.929)" — a forward lap — and the
    other order read "New personal best … 0.16 s faster than your previous best", with a NEW PB
    mark on its lap card and a Compare that loaded the other layout's lap. Every PB surface reads
    these four functions, so each is held here: the first session in a new direction is a FIRST,
    said "this way round"; a slower or a faster one is neither behind nor a beat; no previous PB."""
    fwd = _index(_way("GX019101", 44.929, -1))
    key, std = "GX9112", {"fingerprint_key": "GX9112", "date": "2026-06-02"}
    for best in (45.105, 44.500):          # slower than the forward lap, and faster
        standing = library.pb_standing_for(True, fwd, _DEMO, best, rotation=1, **std)
        assert standing == {"kind": "first", "track": _DEMO, "best": best, "this_way": True}, \
            standing
        assert library.pb_moment_for(True, fwd, _DEMO, best, rotation=1, **std) == standing
        assert library.previous_pb(fwd, _DEMO, key, "2026-06-02", rotation=1) is None
    line = library.pb_standing_text(
        library.pb_standing_for(True, fwd, _DEMO, 45.105, rotation=1, **std), fmt_time)
    assert line == (f"First session logged at {_DEMO} this way round: best lap 0:45.105, the time "
                    "to beat next time."), line
    title, body = library.pb_moment_text(
        library.pb_moment(fwd, _DEMO, 44.5, key, "2026-06-02", rotation=1), fmt_time)
    assert (title, body) == ("First session logged this way round",
                             f"{_DEMO} this way round — best lap 0:44.500, the time to beat next "
                             "time."), (title, body)
    assert "personal best" not in line and "faster" not in body
    # A later session the other way round is not what makes an older one back-catalogue either.
    later_fwd = _index(_way("GX019101", 44.929, -1, date="2026-07-01"))
    assert library.pb_moment(later_fwd, _DEMO, 45.0, key, "2026-06-02", rotation=1)["kind"] == \
        "first"
    print("ok other way: a forward record is no PB for a reverse lap, slower or faster")


def test_a_faster_lap_the_same_way_round_is_a_personal_best():
    """Reverse, then a faster reverse (seeds 4 and 6: 0:45.142 then 0:45.044), with the forward
    record still on file: the beat is against the reverse lap, and says which way round."""
    idx = _index(_way("GX019101", 44.929, -1), _way("GX019104", 45.142, 1))
    std = {"fingerprint_key": "GX9116", "date": "2026-06-03", "rotation": 1}
    moment = library.pb_moment_for(True, idx, _DEMO, 45.044, **std)
    assert moment["kind"] == "beat" and moment["prior"] == 45.142 and moment["this_way"], moment
    assert library.previous_pb(idx, _DEMO, "GX9116", "2026-06-03", rotation=1)["fingerprint"] == \
        "GX9104"
    assert library.pb_standing_text(moment, fmt_time) == (
        f"New personal best at {_DEMO} this way round: 0:45.044, 0.10 s faster than your previous "
        "best (0:45.142)."), library.pb_standing_text(moment, fmt_time)
    assert library.pb_moment_text(moment, fmt_time)[0] == "New personal best!"
    behind = library.pb_standing_for(True, idx, _DEMO, 45.30, **std)
    assert behind["kind"] == "behind" and behind["prior"] == 45.142, behind
    assert library.pb_standing_text(behind, fmt_time) == (
        f"Best lap 0:45.300 at {_DEMO} this way round, 0.16 s off your personal best there "
        "(0:45.142)."), library.pb_standing_text(behind, fmt_time)
    # With no record the other way round on file, the words are exactly what they always were.
    alone = _index(_way("GX019104", 45.142, 1))
    m = library.pb_moment_for(True, alone, _DEMO, 45.044, **std)
    assert "this_way" not in m and library.pb_standing_text(m, fmt_time).startswith(
        f"New personal best at {_DEMO}: 0:45.044"), m
    print("ok same way: a faster reverse beats the reverse record, not the forward one")


def test_a_row_or_a_session_that_does_not_know_its_way_round_is_compared_as_before():
    """An old row has no ``rotation`` (it is never guessed), and a session whose corners do not add
    up to a loop reads 0: either way every answer is byte-identical to the build before."""
    old = [_way("GX019101", 44.929, None), _way("GX019102", 45.3, None, date="2026-06-02")]
    known = [_way("GX019101", 44.929, -1), _way("GX019102", 45.3, -1, date="2026-06-02")]
    cases = [(old, 1), (old, -1), (known, 0), (known, None)]
    for rows, rotation in cases:
        idx = _index(*rows)
        for best in (44.5, 44.95, 45.1):
            for fn in (library.pb_moment_for, library.pb_standing_for):
                before = fn(True, idx, _DEMO, best, fingerprint_key="GX9200", date="2026-06-03")
                after = fn(True, idx, _DEMO, best, fingerprint_key="GX9200", date="2026-06-03",
                           rotation=rotation)
                assert after == before and "this_way" not in (after or {}), (rotation, after)
                if after:
                    assert library.pb_standing_text(after, fmt_time) == \
                        library.pb_standing_text(before, fmt_time)
            assert library.previous_pb(idx, _DEMO, "GX9200", "2026-06-03", rotation=rotation) == \
                library.previous_pb(idx, _DEMO, "GX9200", "2026-06-03")
        assert library.one_way(idx, rotation)["entries"] == idx["entries"]
        assert not library.both_ways(idx, _DEMO)
    print("ok unknown: no rotation on either side compares exactly as before")


def test_rotation_is_stored_only_when_known_and_an_old_file_resaves_byte_for_byte():
    """The field is ADDITIVE, like ``start_ms``: absent unless the row knows its way round, so an
    index written before it loads and re-saves to the same bytes; a value that is not −1 or +1
    costs the row only its direction, never the row."""
    with tempfile.TemporaryDirectory(prefix="pacer-way-") as d:
        path = os.path.join(d, "library.json")
        old = {"version": 4, "entries": [library._norm_entry(_way("GX019101", 44.929, None))]}
        with open(path, "w") as f:
            json.dump(old, f)
        library.save(library.load(path), path)
        with open(path) as f:
            first = f.read()
        library.save(library.load(path), path)
        with open(path) as f:
            assert f.read() == first and "rotation" not in first
        assert json.loads(first) == old
        rows = [_way("GX019102", 45.1, 1), _way("GX019103", 45.2, -1)] + [
            _way(f"GX01910{i}", 45.3, bad) for i, bad in ((4, 0), (5, "x"), (6, True), (7, 2))]
        library.save(_index(*rows), path)
        got = {e["fingerprint"]: e.get("rotation", "absent") for e in library.load(path)["entries"]}
        assert got == {"GX9102": 1, "GX9103": -1, "GX9104": "absent", "GX9105": "absent",
                       "GX9106": "absent", "GX9107": "absent"}, got
    print("ok stored: ±1 kept, anything else absent, an old file re-saves byte for byte")


def test_an_older_build_reads_a_row_that_carries_a_rotation():
    """What v0.14.0 does with a file this build writes, through the two rules it relies on (its
    library.py is this one minus the field): the schema VERSION is unchanged, so an older build
    never takes the newer-file path (best-effort load and a .bak before its first save); and an
    entry is validated on the fields it knows, so a key it does not know costs nothing — the row
    loads, and the key is dropped on its next save. The row then reads as "does not know its way",
    which compares exactly as before (above), until this build re-opens that recording."""
    assert library.VERSION == 4, "a bump sends v0.14.0 down its newer-file path: say so in the PR"
    with tempfile.TemporaryDirectory(prefix="pacer-way-") as d:
        path = os.path.join(d, "library.json")
        row = {**library._norm_entry(_way("GX019101", 44.929, 1)), "from_a_later_build": [1, 2]}
        with open(path, "w") as f:
            json.dump({"version": library.VERSION, "entries": [row]}, f)
        (got,) = library.load(path)["entries"]
        assert "from_a_later_build" not in got and got["best"] == 44.929, got
        assert not os.path.exists(library.backup_path(path))
    print("ok older build: an unknown key is ignored, the row and its best kept")


def test_the_library_charts_a_track_driven_both_ways_one_way_at_a_time():
    """The Library on a track with rows each way round, every one knowing its way: each row names
    its way, and the summary, the PB chart and the like-for-like line read only the selected row's
    way. A track driven one way reads exactly as before. (A row that does not know its way: the
    mixed-library test below.)"""
    from studio import session_record as sr
    rows = [_way("GX019101", 44.929, -1), _way("GX019112", 45.105, 1, date="2026-06-02"),
            _way("GX019100", 45.5, -1, date="2026-05-01"),
            _way("GX019113", 45.6, 1, date="2026-05-02"),
            _entry("GX019200", track="Daytona MK", best=68.0, paths=[])]
    rows[4]["rotation"] = 1
    records = sr.empty_store()
    for e in rows:
        e["paths"] = [os.path.abspath(__file__)]       # present footage: an openable row
        sr.put(records, library.fingerprint(e["stem"]), sr._norm_record(
            {**sr.blank_record(), "conditions": "dry"}))
    dlg = LibraryDialog(_index(*rows), _OpenSpy(), records=records)
    cells = {dlg.table.item(r, _COL_DATE).data(FP_ROLE): dlg.table.item(r, _COL_TRACK).text()
             for r in range(dlg.table.rowCount())}
    assert cells == {"GX9101": f"{_DEMO}, clockwise", "GX9112": f"{_DEMO}, anticlockwise",
                     "GX9100": f"{_DEMO}, clockwise", "GX9113": f"{_DEMO}, anticlockwise",
                     "GX9200": "Daytona MK"}, cells
    for r in range(dlg.table.rowCount()):
        dlg.table.selectRow(r)
        fp = dlg.table.item(r, _COL_DATE).data(FP_ROLE)
        summary, title, like = (dlg._summary.text(), dlg._pb_title.text(),
                                dlg._compare_line.text())
        if fp in ("GX9112", "GX9113"):
            assert summary.startswith(f"{_DEMO}, anticlockwise  ·  2 sessions  ·  best 0:45.105"), \
                summary
            assert title == (f"Best lap by session — {_DEMO}, anticlockwise  (0:45.105 best "
                             "over 2 sessions) · 1 PB ringed"), title
            if fp == "GX9112":
                assert like == "", like        # it IS the best this way round
            else:
                assert like.startswith("Comparable with your best here (2026-06-02)"), like
        elif fp in ("GX9101", "GX9100"):
            assert summary.startswith(f"{_DEMO}, clockwise  ·  2 sessions  ·  best 0:44.929"), \
                summary
            assert "clockwise  (0:44.929 best over 2 sessions)" in title, title
            if fp == "GX9100":
                assert like.startswith("Comparable with your best here (2026-06-01)"), like
        else:
            assert summary.startswith("Daytona MK  ·  1 session"), summary
            assert title == "Best lap by session — Daytona MK  (1 session: 1:08.000)", title
    dlg.deleteLater()
    print("ok library: two ways, two PB lines; one way, as before")


def _mixed():
    """The review's mixed library: two forward rows written before rows knew their way (f1 0:44.929,
    f2 0:44.978), a forward row that knows it (clockwise), and the circuit in reverse."""
    return [_way("GX019101", 44.929, None), _way("GX019102", 44.978, None, date="2026-05-31"),
            _way("GX019103", 45.0, -1, date="2026-06-02"),
            _way("GX019104", 45.094, 1, date="2026-06-03")]


def test_a_mixed_library_never_says_this_way_round_beside_an_unknown_rows_figure():
    """cool/pb-per-direction's review (P2): with old rows of unknown direction still compared — as
    designed — "this way round" named a direction the quoted figure did not have: the reverse
    session read "Best lap 0:45.094 at Synthetic demo circuit this way round, 0.16 s off your
    personal best there (0:44.929)", the 0:44.929 a forward lap whose row predates the field. The
    words now say the way only when every row compared is known to have run it."""
    f1, f2, f3, r1 = _mixed()
    std = {"fingerprint_key": "GX9104", "date": "2026-06-03", "rotation": 1}
    idx = _index(f1, f2, f3)
    behind = library.pb_standing_for(True, idx, _DEMO, 45.094, **std)
    assert behind == {"kind": "behind", "track": _DEMO, "best": 45.094, "prior": 44.929,
                      "gap": behind["gap"]}, behind            # no "this_way"
    # 0.17, not the 0.16 quoted above: 0:45.094 − 0:44.929 is 0.165 printed, and a printed gap
    # rounds its integer milliseconds half away from zero (`_signal.ms_text`, wave 49).
    assert library.pb_standing_text(behind, fmt_time) == (
        f"Best lap 0:45.094 at {_DEMO}, 0.17 s off your personal best there (0:44.929)."), \
        library.pb_standing_text(behind, fmt_time)
    assert library.previous_pb(idx, _DEMO, "GX9104", "2026-06-03", rotation=1)["fingerprint"] == \
        "GX9101"                                              # the comparison is unchanged
    beat = library.pb_moment_for(True, idx, _DEMO, 44.5, **std)
    assert beat["kind"] == "beat" and beat["prior"] == 44.929 and "this_way" not in beat, beat
    assert library.pb_standing_text(beat, fmt_time).startswith(
        f"New personal best at {_DEMO}: 0:44.500"), library.pb_standing_text(beat, fmt_time)
    # Back-catalogue too: a later forward row of unknown way is still compared, so no "this way".
    later = _index(_way("GX019101", 44.929, None, date="2026-07-01"), f3)
    fastest = library.pb_moment(later, _DEMO, 44.8, "GX9104", "2026-06-03", rotation=1)
    assert fastest["kind"] == "fastest" and "this_way" not in fastest, fastest
    # An unknown row that is NOT compared (untrustworthy) does not take the words away.
    shaky = _index({**f1, "verified": False}, f3, _way("GX019105", 45.2, 1))
    m = library.pb_moment_for(True, shaky, _DEMO, 45.1, **std)
    assert m["kind"] == "beat" and m.get("this_way") is True, m
    print("ok mixed: an unknown row compared → the line names no way")


def test_a_mixed_library_dialog_names_no_way_over_rows_that_do_not_know_it():
    """The same mixed library in the Library dialog: selecting the reverse row read "Synthetic demo
    circuit, anticlockwise · 3 sessions · best 0:44.929" (and its chart title the same), the best a
    forward lap of unknown way. The selected way's rows are still the ones read; the NAME drops the
    way unless every one of them is known to have run it. Each row's own Track cell still names a
    way it knows."""
    rows = _mixed()
    for e in rows:
        e["paths"] = [os.path.abspath(__file__)]
    dlg = LibraryDialog(_index(*rows), _OpenSpy())
    cells = {dlg.table.item(r, _COL_DATE).data(FP_ROLE): dlg.table.item(r, _COL_TRACK).text()
             for r in range(dlg.table.rowCount())}
    assert cells == {"GX9101": _DEMO, "GX9102": _DEMO, "GX9103": f"{_DEMO}, clockwise",
                     "GX9104": f"{_DEMO}, anticlockwise"}, cells
    seen = {}
    for r in range(dlg.table.rowCount()):
        dlg.table.selectRow(r)
        seen[dlg.table.item(r, _COL_DATE).data(FP_ROLE)] = (dlg._summary.text(),
                                                            dlg._pb_title.text())
    assert seen["GX9104"][0].startswith(f"{_DEMO}  ·  3 sessions  ·  best 0:44.929"), seen
    assert seen["GX9104"][1].startswith(
        f"Best lap by session — {_DEMO}  (0:44.929 best over 3"), seen
    assert seen["GX9103"][0].startswith(f"{_DEMO}  ·  3 sessions  ·  best 0:44.929"), seen
    assert not any("clockwise" in t for pair in seen.values() for t in pair), seen
    dlg.deleteLater()
    print("ok mixed dialog: no way named over rows that do not know it")


def test_the_way_round_survives_eliding_at_the_default_size():
    """Review P3: at the dialog's default 740×740 the Track column is ~160 px, and Qt's right-elide
    drew "Synthetic demo …" on both rows — hiding the one word that tells them apart. The cell now
    elides the NAME and keeps the way ("Synth…, anticlockwise"); when even that is too wide the
    trust tag after the way gives. Every tooltip still leads with the full label."""
    from PySide6.QtWidgets import QStyleOptionViewItem
    rows = [_way("GX019301", 44.929, -1), _way("GX019302", 45.105, 1, date="2026-06-02"),
            _way("GX019304", 45.3, -1, date="2026-06-04", verified=False)]
    for e in rows:
        e["paths"] = [os.path.abspath(__file__)]
    dlg = LibraryDialog(_index(*rows), _OpenSpy())
    dlg.resize(740, 740)
    dlg.show()
    _APP.processEvents()
    width = dlg.table.columnWidth(_COL_TRACK)
    assert width < 200, f"the case needs a narrow Track column: {width}"
    shown = {}
    for r in range(dlg.table.rowCount()):
        it = dlg.table.item(r, _COL_TRACK)
        assert it.toolTip().startswith(it.text()), it.toolTip()
        index = dlg.table.model().index(r, _COL_TRACK)
        opt = QStyleOptionViewItem()
        opt.initFrom(dlg.table.viewport())
        opt.rect, opt.widget = dlg.table.visualRect(index), dlg.table
        delegate = dlg.table.itemDelegateForColumn(_COL_TRACK) or dlg.table.itemDelegate()
        delegate.initStyleOption(opt, index)       # the text the cell is painted with
        assert opt.fontMetrics.horizontalAdvance(opt.text) < width, (opt.text, width)
        shown[it.text()] = opt.text
    for full, text in shown.items():
        way = ", anticlockwise" if "anticlockwise" in full else ", clockwise"
        assert way in text and text.startswith("Synt") and "…" in text, (full, text)
    dlg.deleteLater()
    print(f"ok eliding: {sorted(shown.values())}")


def test_a_rotation_must_be_an_int():
    """`1.0 in (-1, 1)` is true in Python, so a float passed the old check: only an int that is
    not a bool is a direction; anything else costs the row its direction and keeps the row."""
    for v in (1.0, -1.0, True, False, "1", None, 0, 2):
        assert library.rotation_of({"rotation": v}) == 0, v
        assert "rotation" not in library._norm_entry(_way("GX019101", 44.9, v)), v
    assert library.rotation_of({"rotation": 1}) == 1 and library.rotation_of({"rotation": -1}) == -1
    idx = _index(_way("GX019101", 44.929, 1.0))
    assert len(idx["entries"]) == 1 and idx["entries"][0]["best"] == 44.929
    # ...so a float row is compared as one that does not know: no "this way round" against it.
    m = library.pb_moment_for(True, idx, _DEMO, 45.0, fingerprint_key="GX9104",
                              date="2026-06-03", rotation=-1)
    assert m is None, m
    st = library.pb_standing_for(True, idx, _DEMO, 45.0, fingerprint_key="GX9104",
                                 date="2026-06-03", rotation=-1)
    assert st["kind"] == "behind" and "this_way" not in st, st
    print("ok rotation: an int, never a float or a bool")


# ------------------------------------------------------- a row as the open session's reference
# cool/library-reference: "my best lap of the season next to today's" was Coaching ▸ Load
# reference recording… and an OS picker that names files by GoPro number. The Library already
# knows every row's day, track, way round and best lap, so the row menu's first entry — and a
# button for whoever never right-clicks — loads it through the window's one reference loader.
def test_a_row_is_offered_as_the_reference_only_when_it_can_be_one():
    """The enablement matrix, in the Library's one-line words (`library.reference_refusal`)."""
    with tempfile.TemporaryDirectory() as d:
        def clip(name):
            p = os.path.join(d, name)
            open(p, "wb").close()
            return p
        today = _entry("GX017115", track="Demo", paths=[clip("GX017115.MP4")])
        today["rotation"] = -1
        open_entry = dict(today)
        ok = _entry("GX017103", track="Demo", paths=[clip("GX017103.MP4")])
        ok["rotation"] = -1
        unknown_way = _entry("GX017100", track="Demo", paths=[clip("GX017100.MP4")])
        unnamed = _entry("GX017090", track=None, paths=[clip("GX017090.MP4")])
        rev = _entry("GX017111", track="Demo", paths=[clip("GX017111.MP4")])
        rev["rotation"] = 1
        other = _entry("GX017116", track="Track B", paths=[clip("GX017116.MP4")])
        gone = _entry("GX017104", track="Demo", paths=["/definitely/missing/GX017104.MP4"])
        half = _entry("GX017105", track="Demo", paths=[clip("GX017105.MP4"),
                                                       "/definitely/missing/GX027105.MP4"])
        copy = _entry("GX017199", track="Demo", paths=list(today["paths"]))
        junk = _entry("GX017120", track="Demo", laps=0, best=None,
                      paths=[clip("GX017120.MP4")])
        why = library.reference_refusal
        assert why(ok, None) == library.REFERENCE_NO_SESSION == "open a session first"
        assert why(ok, open_entry) is None
        assert why(unknown_way, open_entry) is None, "a row that doesn't know its way is offered"
        assert why(unnamed, open_entry) is None, "an unnamed track is the loader's to match"
        assert why(today, open_entry) == library.REFERENCE_SAME
        assert why(copy, open_entry) == library.REFERENCE_SAME, "a shared chapter file is the same"
        assert why(gone, open_entry) == library.REFERENCE_MISSING == "footage not found"
        assert why(half, open_entry) == library.REFERENCE_MISSING, "one missing chapter fails it"
        assert why(other, open_entry) == "a different track (Track B)"
        assert why(rev, open_entry) == (
            "driven the other way round (anticlockwise; the open session runs clockwise)")
        assert why(junk, open_entry) == library.REFERENCE_NO_LAPS
        # A session that does not know its own way round refuses nothing for direction.
        assert why(rev, {**open_entry, "rotation": 0}) is None
        # The loader's order: no laps before the way round (`Session.set_reference_session`).
        assert why({**junk, "rotation": 1}, open_entry) == library.REFERENCE_NO_LAPS

        # cool/reference-reasons-and-wording: named/unnamed x same/other way. The way round is a
        # reason only on the SAME named track: with an unnamed track on either side the loader
        # decides by location first, and a row stores no location (w19 QA: a circuit 160 km away
        # was greyed as "driven the other way round"; the loader refused it as "different
        # location"). The location axis is the loader's, so it is not in a row's words — both
        # places give the row the same answer; tests/test_cross_reference.py runs the real
        # loader on the whole matrix.
        def row(stem, track, rotation):
            e = _entry(stem, track=track, paths=[clip(f"{stem}.MP4")])
            e["rotation"] = rotation
            return e
        open_unnamed = row("GX017130", None, -1)
        the_other_way = ("driven the other way round (anticlockwise; the open session runs "
                         "clockwise)")
        matrix = [  # (open session, row, the Library's reason)
            (open_entry, row("GX017131", "Demo", -1), None),
            (open_entry, row("GX017132", "Demo", 1), the_other_way),
            (open_entry, row("GX017133", "Track B", -1), "a different track (Track B)"),
            (open_entry, row("GX017134", "Track B", 1), "a different track (Track B)"),
            (open_entry, row("GX017135", None, -1), None),
            (open_entry, row("GX017136", None, 1), None),
            (open_unnamed, row("GX017137", "Demo", -1), None),
            (open_unnamed, row("GX017138", "Demo", 1), None),
            (open_unnamed, row("GX017139", None, -1), None),
            (open_unnamed, row("GX017140", None, 1), None),
        ]
        for opened, e, want in matrix:
            assert why(e, opened) == want, (opened.get("track"), e["track"], e["rotation"])
    print("ok use as reference: the enablement matrix")


def test_a_reference_is_named_by_the_rows_own_words():
    """`library.reference_name` — the Library's `when_text`, then the best lap; undated: None."""
    e = {"date": "2026-11-15", "start_ms": _utc_at(2026, 11, 15, 15, 0), "best": 44.933}
    with _local_tz("UTC"):
        assert library.reference_name(e, fmt_time) == "2026-11-15 15:00 · best lap 0:44.933"
        assert library.reference_name({**e, "best": None}, fmt_time) == "2026-11-15 15:00"
    assert library.reference_name({"date": "2026-11-15", "best": 44.9}, fmt_time) == (
        "2026-11-15 · best lap 0:44.900")
    assert library.reference_name({"date": None, "best": 44.9}, fmt_time) is None


def _reference_dialog(index, open_entry, used):
    """The dialog as `open_library` wires the reference half: the rule over `open_entry` and a spy
    for the act."""
    return LibraryDialog(index, _OpenSpy(), forget_recording=lambda e: index,
                         edit_record=lambda e: None,
                         use_as_reference=used.append,
                         reference_refusal=lambda e: library.reference_refusal(e, open_entry))


def _select_stem(dlg, stem):
    for r in range(dlg.table.rowCount()):
        dlg.table.selectRow(r)
        if (dlg._selected_entry() or {}).get("stem") == stem:
            return r
    raise AssertionError(stem)


def test_the_reference_button_repeats_the_row_menu_and_closes_the_library():
    """The button: shown only with a session open, greyed with the reason on its hover, and a click
    on an offered row closes the Library through its real exec() and hands the row over."""
    from PySide6.QtCore import QTimer
    from PySide6.QtWidgets import QDialog

    from studio.library_dialog import (
        USE_AS_REFERENCE_BUTTON,
        USE_AS_REFERENCE_REFUSED,
        USE_AS_REFERENCE_TIP,
    )
    with tempfile.TemporaryDirectory() as d:
        paths = {}
        for stem in ("GX017115", "GX017103", "GX017116"):
            paths[stem] = os.path.join(d, f"{stem}.MP4")
            open(paths[stem], "wb").close()
        today = _entry("GX017115", track="Demo", date="2026-11-15", paths=[paths["GX017115"]])
        ok = _entry("GX017103", track="Demo", date="2026-09-13", paths=[paths["GX017103"]])
        other = _entry("GX017116", track="Track B", date="2026-10-11",
                       paths=[paths["GX017116"]])
        idx = _index(today, ok, other)

        # No session open (the welcome screen's Library): no button at all.
        used: list = []
        bare = _reference_dialog(idx, None, used)
        assert bare.reference_btn.text() == USE_AS_REFERENCE_BUTTON
        assert bare.reference_btn.isHidden()
        bare.deleteLater()

        dlg = _reference_dialog(idx, today, used)
        _select_stem(dlg, "GX017115")
        assert not dlg.reference_btn.isHidden() and not dlg.reference_btn.isEnabled()
        assert dlg.reference_btn.toolTip() == USE_AS_REFERENCE_REFUSED.format(
            reason=library.REFERENCE_SAME)
        _select_stem(dlg, "GX017116")
        assert dlg.reference_btn.toolTip() == "Not available: a different track (Track B)"
        dlg.reference_btn.click()
        assert used == [], "a greyed button handed the row over"
        # No row selected — the button's state for a no-laps row, which can't be selected: greyed
        # with a reason, never an empty hover (w19 QA), and the reason names what the row menu's
        # "no valid laps" names.
        dlg.table.clearSelection()
        assert not dlg.reference_btn.isEnabled()
        assert dlg.reference_btn.toolTip() == (
            "Not available: select a recording with valid laps"), dlg.reference_btn.toolTip()
        assert library.REFERENCE_NO_LAPS.removeprefix("no ") in dlg.reference_btn.toolTip()
        _select_stem(dlg, "GX017103")
        assert dlg.reference_btn.isEnabled() and dlg.reference_btn.toolTip() == USE_AS_REFERENCE_TIP
        # Button order: the everyday acts on the row, then Open, then Close last.
        row = [w.text() for w in dlg.findChildren(type(dlg.open_btn)) if w.isVisibleTo(dlg)]
        assert row.index("Session record…") < row.index(USE_AS_REFERENCE_BUTTON) \
            < row.index("Open") < row.index("Close"), row
        QTimer.singleShot(50, dlg.reference_btn.click)
        result = dlg.exec()
        assert result == QDialog.Accepted and not dlg.isVisible()
        assert [e["stem"] for e in used] == ["GX017103"], used
        dlg.deleteLater()
    print("ok use as reference: the button")


def test_the_row_menu_leads_with_use_as_reference():
    """Right-click: the first entry, greyed with its reason on a row that can't be one; triggered
    on one that can, it closes the Library (real exec()) and hands that row over — even when the
    selection is elsewhere."""
    from PySide6.QtCore import QTimer
    from PySide6.QtTest import QTest
    from PySide6.QtWidgets import QDialog, QMenu

    from studio.library_dialog import USE_AS_REFERENCE_ACTION
    with tempfile.TemporaryDirectory() as d:
        paths = {}
        for stem in ("GX017115", "GX017103", "GX017111"):
            paths[stem] = os.path.join(d, f"{stem}.MP4")
            open(paths[stem], "wb").close()
        today = _entry("GX017115", track="Demo", date="2026-11-15", paths=[paths["GX017115"]])
        today["rotation"] = -1
        ok = _entry("GX017103", track="Demo", date="2026-09-13", paths=[paths["GX017103"]])
        rev = _entry("GX017111", track="Demo", date="2026-10-25", paths=[paths["GX017111"]])
        rev["rotation"] = 1
        used: list = []
        dlg = _reference_dialog(_index(today, ok, rev), today, used)
        dlg.show()
        seen = {}

        def at(stem):
            r = next(r for r in range(dlg.table.rowCount())
                     if dlg.table.item(r, _COL_DATE).data(FP_ROLE) == library.fingerprint(stem))
            return dlg.table.visualItemRect(dlg.table.item(r, _COL_TRACK)).center()

        def read_menu(trigger: bool):
            menu = next((m for m in dlg.findChildren(QMenu) if m.isVisible()), None)
            if menu is None:
                QTimer.singleShot(20, lambda: read_menu(trigger))
                return
            first = menu.actions()[0]
            seen.setdefault("menus", []).append(
                (first.text(), first.isEnabled(), first.toolTip(), menu.toolTipsVisible()))
            if not trigger:
                menu.close()
                return
            # Chosen the way a user chooses it: the entry highlighted, then Return.
            menu.setActiveAction(first)
            QTest.keyClick(menu, Qt.Key_Return)

        QTimer.singleShot(20, lambda: read_menu(False))
        dlg._on_context_menu(at("GX017111"))
        text, enabled, tip, tips_shown = seen["menus"][0]
        assert text == USE_AS_REFERENCE_ACTION and not enabled and tips_shown
        assert tip == ("Not available: driven the other way round (anticlockwise; the open "
                       "session runs clockwise)"), tip
        assert used == [] and dlg.isVisible()
        dlg.hide()

        _select_stem(dlg, "GX017115")             # the selection is NOT the row right-clicked

        def drive():
            QTimer.singleShot(20, lambda: read_menu(True))
            dlg._on_context_menu(at("GX017103"))
        QTimer.singleShot(50, drive)
        assert dlg.exec() == QDialog.Accepted
        assert seen["menus"][1][1], seen
        assert [e["stem"] for e in used] == ["GX017103"], used
        dlg.deleteLater()
    print("ok use as reference: the row menu")


# ------------------------------------------------------------------ runner
def _run_all():
    import inspect
    fns = [v for k, v in sorted(globals().items())
           if k.startswith("test_") and callable(v)]
    for fn in fns:
        sig = inspect.signature(fn)
        if "monkeypatch" in sig.parameters:
            _run_with_monkeypatch(fn)
        else:
            fn()
        print(f"ok  {fn.__name__}")
    print(f"\n{len(fns)} library tests passed")


def _run_with_monkeypatch(fn):
    """Minimal monkeypatch shim so the file runs standalone (no pytest needed) — sets attrs and
    restores them after, matching pytest's monkeypatch.setattr for the one test that uses it."""
    saved = []

    class _MP:
        def setattr(self, obj, name, value):
            saved.append((obj, name, getattr(obj, name)))
            setattr(obj, name, value)

    try:
        fn(_MP())
    finally:
        for obj, name, old in reversed(saved):
            setattr(obj, name, old)


if __name__ == "__main__":
    _run_all()
