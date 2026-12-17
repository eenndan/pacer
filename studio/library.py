"""Session library: a local index of analyzed recordings (F8) with PB progression.

Every successful load upserts the opened recording into one JSON index in the macOS app-support
dir; the dialog lists every analyzed recording, re-opens any, and draws a per-track PB chart.
PACER-FREE: pure path resolution, schema validation and atomic JSON I/O (the analyzed values
arrive as a plain dict from ``Session.library_entry()``).

fingerprint = (GoPro prefix, recording number) so every chapter of a recording maps to one
entry — neither the path list nor the media duration is stable across a single-chapter vs a full
chaptered open of the SAME recording. Because every chapter subset of a recording upserts that one
row, a row is kept by the chapters its measurement COVERED: an open of fewer of them never
displaces it (``upsert``).

Schema (version 4) — one JSON object::

    {"version": 4,
     "entries": [
       {"fingerprint": "GX0062",            # the chapter-invariant identity key (see above);
                                            #   "GX0062@<date>" for another camera's (``identity``)
        "stem":        "GX010062",          # first-chapter stem, for display
        "track":       <registry track name or null>,
        "date":        "YYYY-MM-DD" | null,  # GPS9 wall-clock date (Session.session_date)
        "start_ms":    <int epoch ms>,       # OPTIONAL: the first fix's UTC clock; absent on rows
                                             #   written before it (see ``identity``)
        "rotation":    -1 | 1,               # OPTIONAL: which way round the laps ran
                                             #   (`focus.lap_rotation`); absent when unknown or
                                             #   written before it (see "THE OTHER WAY ROUND")
        "lap_count":   <int>,                # VALID lap count, ⚠ laps included; both time
                                             #   columns below are minima over the CLEAN laps
                                             #   (no GPS dropout, never off the line; when every
                                             #   lap is flagged the best falls back to the
                                             #   dropout-only ones: bests.best_candidate_ids),
                                             #   so it can exceed their sample by the ⚠ count
        "best":        <float seconds> | null,    # best lap time
        "theoretical": <float seconds> | null,    # Session.theoretical_best — the IDEAL lap
                                             #   (v3 meaning; see the v2→v3 note below)
        "ideal_version": <int> | null,       # corner_model.IDEAL_VERSION that measured
                                             #   `theoretical`; null = written before rows were
                                             #   stamped (see "A ROW IS A MEASUREMENT" below)
        "verified":    <bool>,               # session.timing_verified — a TRUSTED start/finish line
        "degraded":    <bool>,               # session.timing_quality.degraded — ESTIMATED absolute timing
        "dropout":     <bool>,               # the BEST lap itself had a GPS dropout (Session.library_entry);
                                             #   other laps' dropouts do not set it, and it is
                                             #   normally false: the best is taken over clean laps
        "paths":       ["/abs/GX010062.MP4", ...]}, # the chapter file path(s) as opened (absolute)
       ...]}

``theoretical`` CHANGED MEANING at v3, which is why the schema moved. Up to v2 it was the sum of
the session-best sector splits — and since sector lines default to none, and a lap with no sector
line is one sub-sector whose split is its lap time, every entry any user has on disk holds a value
byte-identical to its own ``best``. From v3 it is ``Session.theoretical_best``, the corner/straight
partition composite: a real target, faster than the best lap by 1.37 s on D24 one chapter and
1.49 s on three. A stored v2 number cannot be reinterpreted as a v3 one, and showing the two in one
column would silently mix definitions, so the v2→v3 migration NULLS the field (see ``_migrate``) —
every entry is kept, only that one value is retired, and it returns for real the next time the
recording is opened.

``lap_count`` IS PART OF THE ANSWER, NOT METADATA. Both ``best`` and ``theoretical`` are MINIMA
over the session's laps, so both fall as a session gets longer, and a table that ranks either
without showing the count ranks session length as much as pace. Measured over random subsets of
the clean laps of the owner's five working-set recordings, per doubling of lap count:
``theoretical`` falls 0.742 / 0.273 / 0.169 / 0.178 / 0.490 s and ``best`` falls 0.785 / 0.093 /
0.087 / 0.082 / 0.194 s, recording for recording (the Sandown 3h and SD_30_08 figures as measured
before the corner split; corner_model.IdealSample marks them) — the ideal is the more sample-dependent of the
two on four of the five, and on the fifth (Sandown 3h's first chapter, the first hour of a 3-hour session)
the best lap moves MORE, which is why the dialog shows the count for the ROW rather than qualifying
one column. The sharpest real instance is in this index, as
stored before #300: Sandown chapter 1 (23 laps) stores 47.941 and Sandown chapters 1–3 (59 laps)
stores 47.375 — 0.57 s apart, same driver, same day, same track, and nothing between them but how
many laps were loaded. ``studio/library_dialog.py`` renders it as the ``Laps`` column; see ``studio/corner_model.py IdealSample`` for the full table.
It is the count of VALID laps, while the best and the ideal are both minimised over the CLEAN ones
(valid, no GPS dropout, not off the line the other laps drive: `bests.best_candidate_ids`, which
falls back to the dropout-only laps when every lap is flagged) — the same number on all five of the
owner's recordings, and an over-statement by the ⚠ count on a recording that has one (the synthetic
dropout recording, `tests/_synthetic.write_dropout_gopro`: 6 laps stored, best and ideal from 4).

A ROW IS A MEASUREMENT, taken by whichever build last opened the recording, and it is re-taken only
when the recording is opened again: rows without their footage (a disconnected drive) are never
recomputed. So ``ideal_version`` records which ideal-lap maths measured ``theoretical``, and the
dialog mutes a row from any other version (``ideal_stale``). It is an optional field, not a schema
bump: an absent or unusable stamp reads as "older", which is what every row written before it is
(QA NEW-8 / LOOK-4: Sandown 19 Sep's row said 0:46.063 while its Stats page said 0:46.196). The
BEST lap needs no stamp: re-measured on the owner's four present recordings under one build, every
stored ``best`` and ``lap_count`` came back bit-identical while three ideals moved 0.004-0.133 s,
because lap timing is held bit-identical across builds by the golden equivalence gate. A PB
comparison across rows written by different builds is therefore sound, and one across ideals is not.

The three TRUST flags (``verified``/``degraded``/``dropout``, schema v2) let the PB progression
EXCLUDE an untrustworthy "best": a PROVISIONAL start line (``not verified``) or a data-quality-
DEGRADED clock (``degraded``) references its lap number to something arbitrary/estimated, so it
must never set or beat a personal best; a GPS-``dropout`` best is less reliable, so it is kept but
also excluded from the PB set (a dropout lap's time can't be trusted to set a PB either). The
library TABLE still shows every session (with a trust indicator); only the PB CHART + PB logic use
the trustworthy subset (each entry filtered by ``is_trustworthy``). See ``_TRUST_UNKNOWN`` for the
v1→v2 back-compat
default that keeps a pre-existing (flag-less) PB history included.

Load self-heals WITHOUT destroying durable history:
  * a single bad entry is dropped (count logged), the rest kept (so the next ``save``, which
    rewrites only the survivors, doesn't lose all history);
  * an OLDER on-disk ``version`` is MIGRATED forward (``_migrate``) — never discarded — so the
    first run after a future schema bump preserves every analyzed recording;
  * a NEWER on-disk ``version`` (a downgrade) is loaded BEST-EFFORT (keep the entries it can, ignore
    unknown fields) and the newer file is NOT destructively rewritten in place;
  * an OLDER file whose migration re-keys or merges rows (v3 → v4, the one step that can drop a
    row) is copied to ``library.json.bak`` before the first save rewrites it;
  * only genuine FILE-level corruption (unreadable / not JSON / not a dict / missing-or-bad version /
    non-list ``entries``) falls back to an empty index — and even then, before any write would
    overwrite it, ``save`` first copies the damaged file to ``library.json.damaged.bak`` (numbered
    slots, ``_jsonstore.keep_damaged``; the ``.bak`` a Clear fills only when no slot can be
    written) and a NEWER file to ``library.json.bak``. A failed damaged copy is logged, not fatal;
    a failed ``.bak`` copy stops the save (``_copy_to_backup``); and at the third slot a newer damage replaces the previous newest copy (the oldest always stays).

The DELIBERATE wipe is held to the same rule: ``clear`` copies the index to that same
``library.json.bak`` sidecar BEFORE emptying it, and ``restore`` puts the backup back (swapping the
replaced index into the sidecar, so a restore is itself reversible). ``backup_summary`` reports what
the sidecar holds, for a confirm that can name both sides of the swap.
"""

from __future__ import annotations

import copy
import datetime
import enum
import logging
import math
import os
import re
from collections.abc import Callable

from . import _jsonstore, app_support
from ._signal import PrintedGap, fmt_unsigned, printed_gap_ms

_log = logging.getLogger(__name__)

#: The store as a sentence about a refused act names it (`_jsonstore.BackupFailed`).
NOUN = "the library index"

#: What a backup of the index holds AND what it does not: it is library.json alone, so a reader who
#: took "Back up…" for the whole library would believe his records and marks safe. ONE string for
#: both places the action is offered — the Library dialog's "Back up…" button and File ▸ "Back up
#: library…" — so the two hovers cannot drift apart again (the menu's once named only the index).
BACKUP_TIP = (
    "Save a copy of your library index (library.json), the list of recordings and their lap times, "
    "to a location you choose. \"Back up…\" does not copy your session records "
    "(session_records.json), your marks (marks.json), your focus list (focus.json) or your saved "
    "tracks (tracks.json)")

VERSION = 4

# v1→v2 back-compat default for the three trust flags on a LEGACY (pre-flags) entry. A schema-v1
# library was written before per-entry trust existed, so its bests must NOT be retroactively
# discarded from the PB history — we treat a legacy entry as "trusted-unknown": verified (its best
# stays a candidate PB), not degraded, no dropout. This is the honest choice for pre-existing data
# (we have no per-entry signal to say otherwise) and is the whole point of the migration: every
# legacy best stays in the chart. New v2 saves overwrite these with the real session flags.
_TRUST_UNKNOWN = {"verified": True, "degraded": False, "dropout": False}

# GoPro stem G[XHPL]<CC><NNNN>; the CC chapter index is stripped so every chapter shares one key.
_GOPRO_STEM_RE = re.compile(r"^(G[XHPL])\d{2}(\d{4})$", re.IGNORECASE)

# The key 8caab68 (2026-06-18) retired: "<first-chapter stem>|<total media duration, 0.1 s>".
_LEGACY_KEY_RE = re.compile(r"^(?P<stem>.*)\|\d+\.\d$")

_FILENAME = "library.json"


def _app_support_dir() -> str:
    """macOS app-support dir for pacer (~/Library/Application Support/pacer). The single seam
    tests monkeypatch so the suite never touches the real library — and a test that forgets to is
    still jailed, because the seam resolves through ``app_support.resolve`` (see that module)."""
    return app_support.resolve()


def library_path() -> str:
    """Absolute path to the library index (``<app-support>/pacer/library.json``). Resolves the
    app-support dir through ``_app_support_dir`` so tests that patch that seam are honoured. Does
    NOT create the directory — that happens lazily on the first ``save`` (only a write needs it;
    a read of a missing file already returns the safe empty index)."""
    return os.path.join(_app_support_dir(), _FILENAME)


def empty_index() -> dict:
    """A fresh, valid, empty index — the safe default every corruption path returns to, and the
    starting point before the first recording is added."""
    return {"version": VERSION, "entries": []}


def fingerprint(stem: str) -> str:
    """Chapter-invariant identity key from a first-chapter stem: GoPro ``G[XHPL]<CC><NNNN>`` drops
    ``CC`` -> prefix+NNNN (``"GX010062"`` -> ``"GX0062"``); a non-GoPro stem keys on itself."""
    m = _GOPRO_STEM_RE.match(stem or "")
    if m is None:
        return stem
    return f"{m.group(1).upper()}{m.group(2)}"


def _legacy_stem(entry: dict) -> str | None:
    """The stem a row keyed by the RETIRED scheme was keyed on, or None for any other key.

    Until 8caab68 (2026-06-18) the key was ``"<first-chapter stem>|<total duration, 0.1 s>"``, and
    the duration splits one recording into a row per chapter set (one chapter ~1730 s, the full
    chain ~4655 s). It matches only when the part before the bar IS the row's own ``stem`` — the
    shape that scheme always wrote — so a clip whose own name contains a bar keeps its key."""
    fp, stem = entry.get("fingerprint"), entry.get("stem")
    if not isinstance(fp, str) or not isinstance(stem, str) or not stem:
        return None
    m = _LEGACY_KEY_RE.match(fp)
    return stem if m is not None and m.group("stem") == stem else None


def _chapters(entry: dict, never: frozenset[str] = frozenset()) -> frozenset[str]:
    """The chapter FILES a measurement covered, by name: ``paths`` are absolute, and a recording
    whose folder moved between two opens still covers the same chapters.

    A row lists every chapter its load was handed (as every version wrote it), so the ones it did
    NOT read come off: those its own ``unread`` names (wave 42), and `never` — the names the
    measurement being compared with found are not video at all, which no version ever read. A row
    with no ``unread`` makes no other claim, so the rest of its paths stand as read."""
    unread = set(unread_of(entry))
    return frozenset(name for name in (os.path.basename(p).casefold()
                                       for p in entry.get("paths") or [])
                     if name not in never and _chapter_no(name) not in unread)


def never_read(entry: dict) -> frozenset[str]:
    """The chapter names `entry`'s load found are NOT VIDEO (``Session.library_entry``'s transient
    ``never_read``, never stored): files no version of the app ever read, so never coverage on
    either side of ``_keeps``."""
    raw = entry.get("never_read")
    return frozenset(str(n).casefold() for n in raw) if isinstance(raw, list) else frozenset()


def _covered_more(stored: dict, new: dict) -> bool:
    """Whether `stored` shows, in what a row keeps, that it covered MORE of the outing than `new`.

    The evidence, most stable first. A row stores no duration or end, so its first-fix clock
    (`start_ms`) is the one span fact it has: earlier than this load's by more than
    `_START_SLACK_MS` and it read a leading chapter this load did not. It cannot see a trailing
    chapter, so the valid-lap count (`lap_count`) is the fallback: more laps stored than measured
    now. A start-line or sector edit can move that count, so its residual: on a row v0.44.0 wrote
    with the same stub, a line edit that LOWERS the valid-lap count is held back once (the next
    open that measures at least as many laps replaces it)."""
    a, b = _start_ms(stored), _start_ms(new)
    if a is not None and b is not None and a < b - _START_SLACK_MS:
        return True
    return int(stored.get("lap_count") or 0) > int(new.get("lap_count") or 0)


def _keeps(stored: dict, new: dict, never: frozenset[str] = frozenset()) -> bool:
    """True when `stored` must survive an upsert of `new` under the same fingerprint, i.e. `new`
    measured LESS of that outing. Coverage decides, never the numbers measured — see ``upsert``.

    `never` (the chapters `new`'s load found are not video) exists only so that a row v0.44.0
    wrote WITH THE SAME STUB — it lists every chapter it was handed and says nothing of which it
    read — can still be updated. It never discounts a chapter the stored row actually read: when
    it is the only reason `new` would win, `new` wins only if the stored row shows no sign of having
    covered more (`_covered_more`). Wave 42 review: a whole recording filed first, then re-opened
    with chapter 3 replaced by a 0-byte file, lost its 6-lap row and its 0:44.874 best to 4 laps."""
    have, got = _chapters(stored, never), _chapters(new, never)
    if got >= have:
        if never and not _chapters(new) >= _chapters(stored) and _covered_more(stored, new):
            return True       # only the discount said "new wins", and the row read more
        return False          # the same chapters (a re-measurement) or more of them: new wins
    if got < have:
        return True           # a strict part of what is stored never displaces it
    # Two partials that don't contain each other: the one covering more, then with more laps.
    return ((len(have), int(stored.get("lap_count") or 0))
            > (len(got), int(new.get("lap_count") or 0)))


def _keeps_its_circuit(stored: dict, new: dict) -> dict:
    """`new`, carrying `stored`'s circuit name when `new` detected none — what `upsert` writes over
    a row of the same recording.

    THE PROMISE `track_db.remove_track` MAKES: deleting a circuit removes future auto-detection
    "and nothing else… every analysed session keeps the name it was driven under". A re-open is a
    re-measurement of the same outing, and at a circuit that is no longer in the database it
    detects none, so before this the row's `track` became None on each recording's next open and
    the circuit's PB history lost a row per open (synthetic study: both rows of a deleted circuit
    gone after one open each). Owner ruling (W53, reversible): the name stays; every figure is the
    new measurement's, trust flags included. (At a LOAD, a VERIFIED stored row never gets here from
    an unverified measurement: `_verified_row_outlives` keeps it whole. A timing edit does.)

    A DETECTED name still replaces it — a circuit saved anew there, a built-in that now matches:
    the newer measurement names the place. A rename never reaches here; it re-keys the rows
    (`rename_track`). No schema change: `track` is the field it always was."""
    if new.get("track") is None and _named(stored):
        return {**new, "track": stored["track"]}
    return new


def _basenames(row: dict) -> frozenset[str]:
    return frozenset(os.path.basename(p).casefold() for p in row.get("paths") or [])


def _named(row: dict) -> bool:
    return isinstance(row.get("track"), str) and bool(row["track"])


def _verified_row_outlives(stored: dict, new: dict) -> bool:
    """True when `new` — a measurement of the same recording that `_keeps` would let replace
    `stored` — must NOT: it is UNVERIFIED and detected NO circuit, while `stored` is VERIFIED and
    carries a circuit name. Then the whole stored row stays (name, best, trust, laps — never a mix).

    WHY (coordinator ruling, W53, reversible). The track manager promises "your analysed recordings
    and their personal-best history are kept either way" when a circuit is deleted. A recording
    timed on the deleted circuit's own line is re-timed on an AUTO-FITTED line at its next open;
    replacing its row then swapped a verified best for a provisional one (synthetic: 0:45.082
    verified → 0:45.103 provisional), and a row holding the circuit's PB took that PB off the
    chart and handed it to another session. Nothing measured that afternoon changed; only the line
    the app could find did.

    Everything else replaces as before: a VERIFIED re-measurement (the user places the line again),
    one that DETECTS a circuit, and any stored row that was itself unverified or unnamed — there is
    no trusted figure to protect.

    ONLY A LOAD ASKS (`upsert(..., reopen=True)`: the load-time `update_library` and Library ▸
    Update). A timing edit in the open session (`refresh_library_entry`) always writes what the
    session now measures: measured on a real window, drag → Revert start/finish line left the row
    at the drag's verified 0:45.204 while the window was back on 0:45.103 provisional, through every
    later reopen — a line the user disowned kept as a verified PB point."""
    return (not new.get("verified", _TRUST_UNKNOWN["verified"]) and new.get("track") is None
            and bool(stored.get("verified", _TRUST_UNKNOWN["verified"])) and _named(stored))


def _valid_entry(e) -> bool:
    """True iff `e` is a structurally valid library entry; load() drops invalid rows (keeps the
    rest)."""
    if not isinstance(e, dict):
        return False
    fp, stem = e.get("fingerprint"), e.get("stem")
    if not isinstance(fp, str) or not fp or not isinstance(stem, str):
        return False
    track, date = e.get("track"), e.get("date")
    if track is not None and not isinstance(track, str):
        return False
    if date is not None and not isinstance(date, str):
        return False
    lap_count = e.get("lap_count")
    # bool is an int subclass; lap counts are real ints, so reject bool explicitly.
    if isinstance(lap_count, bool) or not isinstance(lap_count, int) or lap_count < 0:
        return False
    for key in ("best", "theoretical"):
        v = e.get(key)
        if v is not None and (
            isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v)
        ):
            return False
    # Trust flags (schema v2). ABSENT is allowed (a legacy v1 entry lacks them — the migration
    # defaults them to trusted-unknown); PRESENT must be a real bool, never a stray non-bool.
    for key in ("verified", "degraded", "dropout"):
        v = e.get(key)
        if v is not None and not isinstance(v, bool):
            return False
    paths = e.get("paths")
    if not isinstance(paths, list) or not all(isinstance(p, str) for p in paths):
        return False
    return True


def _norm_entry(e: dict) -> dict:
    """Canonicalize a validated entry to the stored shape + key order. A MISSING trust flag (a
    legacy v1 entry that never had one) is filled with its trusted-unknown default so a normalized
    entry always carries all three v2 flags as real bools — the PB filter reads them directly."""
    best = e.get("best")
    theo = e.get("theoretical")
    stamp = e.get("ideal_version")
    start = _start_ms(e)
    return {
        "fingerprint": str(e["fingerprint"]),
        "stem": str(e["stem"]),
        "track": e.get("track"),
        "date": e.get("date"),
        # ADDITIVE, like `ideal_version` but absent rather than null: a row written before it (or
        # without a wall clock) keeps exactly the keys it had, so it re-saves byte for byte, and an
        # unusable value costs the row only its start (`identity` then falls back to the date).
        **({"start_ms": start} if start is not None else {}),
        # The same rule as `start_ms`: absent unless the row knows its direction, and a value that
        # is not -1 or +1 costs the row only that (see `other_way`).
        **({"rotation": way} if (way := rotation_of(e)) else {}),
        "lap_count": int(e["lap_count"]),
        "best": None if best is None else float(best),
        "theoretical": None if theo is None else float(theo),
        # A stamp that is not a plain int reads as none ("older"): it may cost the row its
        # current status, never the row — unlike the fields above, which validate or drop it.
        "ideal_version": stamp if isinstance(stamp, int) and not isinstance(stamp, bool) else None,
        "verified": bool(e.get("verified", _TRUST_UNKNOWN["verified"])),
        "degraded": bool(e.get("degraded", _TRUST_UNKNOWN["degraded"])),
        "dropout": bool(e.get("dropout", _TRUST_UNKNOWN["dropout"])),
        "paths": [str(p) for p in e.get("paths", [])],
        # ADDITIVE, like `start_ms` (wave 42): the chapter numbers this row's load COULD NOT READ
        # (`Session.skipped_chapters`), absent on a row that read every chapter it was handed. It
        # is what makes every sentence about this row's best say it is the best among the laps that
        # could be read (`unread_qualifier`), across re-opens and in the Library. A whole load later
        # writes a row without it, which replaces this one (`_keeps`). A build from before it reads
        # the row through this function too and simply drops the key: nothing else changes.
        **({"unread": nums} if (nums := unread_of(e)) else {}),
    }


def unread_of(e: dict) -> list[int]:
    """A row's `unread` chapter numbers, validated (positive ints, ascending, once each); [] for a
    row that read every chapter, or one whose value is not a list of chapter numbers."""
    raw = e.get("unread")
    if not isinstance(raw, list):
        return []
    return sorted({n for n in raw if isinstance(n, int) and not isinstance(n, bool) and n > 0})


def unread_which(numbers) -> str:
    """"chapter 3" / "chapters 1 and 3" / "chapters 1, 2 and 4"."""
    nums = [str(n) for n in numbers]
    if len(nums) == 1:
        return f"chapter {nums[0]}"
    return f"chapters {', '.join(nums[:-1])} and {nums[-1]}"


def unread_qualifier(result: dict) -> str:
    """", among the laps that could be read — chapter 3 could not be" for a PB moment, standing or
    row carrying `unread` (`unread_of`), else "". THE QUALIFIER every personal-best sentence about a
    session that could not read a chapter carries (the coordinator's ruling, wave 42, which the
    owner can reverse): its row and verdict are kept — the laps read are real and a truncated
    chapter can never be re-read — but the best is only the best of what was read. Measured: prior
    PB 0:45.000, chapter 3 truncated, the app said "0.28 s off your personal best" while the unread
    chapter held 0:44.874, a new one."""
    nums = unread_of(result)
    if not nums:
        return ""
    return f", among the laps that could be read — {unread_which(nums)} could not be"


def unread_short(result: dict) -> str:
    """"chapter 3 not read" for a result carrying `unread`, else "" — the qualifier's SHORT form,
    for the surfaces that clip or have no room for a sentence (the status line, the share card's
    PB mark, a Library row's tag)."""
    nums = unread_of(result)
    return f"{unread_which(nums)} not read" if nums else ""


def _and_unread(sentence: str, result: dict) -> str:
    """`sentence` with `unread_qualifier` before its full stop."""
    tail = unread_qualifier(result)
    return f"{sentence.removesuffix('.')}{tail}." if tail else sentence


def _migrate(data: dict, from_version: int) -> dict:
    """Forward-migrate an OLDER on-disk index (``from_version`` < ``VERSION``) to the current
    schema, PRESERVING every entry. This is the hook PR #55 built precisely so a schema bump keeps
    the user's analyzed history — a version bump must MIGRATE, never wipe. Per-version transforms
    run in ascending order; each MUST keep every entry. Returns ``data`` (mutated in place); the
    caller re-stamps the version and re-validates entries after this runs.

    v1 → v2 (trust flags): a v1 entry predates ``verified``/``degraded``/``dropout``, so it has none
    of them. We do NOT drop those legacy bests from the PB history — they're back-filled with the
    trusted-unknown default (``_TRUST_UNKNOWN``: verified, not degraded, no dropout) so a pre-
    existing PB stays in the chart. ``_norm_entry`` fills the same default for any that slip through
    absent, so this back-fill is belt-and-suspenders; doing it here keeps the migration explicit and
    self-documenting (the point of #55: the transform lives in one hook).

    v2 → v3 (``theoretical`` changed meaning): a v2 value is the sum of the session-best SECTOR
    splits, which on a track with no sector lines — the default, and every recording measured — is
    the entry's own ``best``, to the last bit. v3's value is the corner/straight composite. The
    number is not convertible: nothing in the entry carries the segment times a composite needs.
    The honest move is therefore to RETIRE that one field rather than let one column print two
    definitions, so it is set to None; the dialog shows an em dash and says why on hover, and the
    real value is written back the next time that recording is opened. It drops the value BECAUSE
    keeping it would be a lie — every entry, and every other field on it (including ``best``, which
    the PB history runs on), survives untouched.

    v3 → v4 (one row per outing): 8caab68 retired the ``"<stem>|<duration>"`` key but never
    re-keyed the rows it had written, so a recording opened both ways before 2026-06-18 is still
    two rows — three with a later partial open under today's key; the owner's index holds one D24
    afternoon three times, and its PB chart plots it three times on one date. Each such row is
    re-keyed with ``fingerprint(stem)`` and rows that now share a key are folded through ``upsert``'s
    own rule (``_rekey_and_merge``): the row that covered the most chapters survives WHOLE. This is
    the one step that drops ROWS, so ``save`` keeps the older file as ``.bak`` first
    (``_backup_unsafe``).
    """
    if from_version < 2:
        # entries may be a non-list here (a corrupt shape load() rejects AFTER migration); guard so
        # the back-fill is a no-op on a bad shape rather than crashing.
        entries = data.get("entries")
        if isinstance(entries, list):
            for e in entries:
                if isinstance(e, dict):
                    for key, default in _TRUST_UNKNOWN.items():
                        e.setdefault(key, default)
    if from_version < 3:
        entries = data.get("entries")
        if isinstance(entries, list):
            for e in entries:
                if isinstance(e, dict) and e.get("theoretical") is not None:
                    e["theoretical"] = None
    if from_version < 4:
        entries = data.get("entries")
        if isinstance(entries, list):
            data["entries"] = _rekey_and_merge(entries)
            if len(data["entries"]) < len(entries):
                _log.warning("library: merged %d row(s) that were one recording under the "
                             "retired stem|duration key", len(entries) - len(data["entries"]))
    return data


def _rekey_and_merge(entries: list) -> list:
    """The v3 → v4 step: re-key every row the retired scheme wrote, then fold rows sharing a key
    through ``_keeps`` in file order — as if each had been upserted in turn — the merged row taking
    the first one's position. A row that fails validation passes through untouched, for ``load`` to
    drop and count as it always has."""
    out: list = []
    at: dict[str, int] = {}
    for e in entries:
        if not _valid_entry(e):
            out.append(e)
            continue
        stem = _legacy_stem(e)
        if stem is not None:
            e["fingerprint"] = fingerprint(stem)
        key = e["fingerprint"]
        if key not in at:
            at[key] = len(out)
            out.append(e)
        elif not _keeps(out[at[key]], e):
            out[at[key]] = e
    return out


def _migration_rewrites_rows(data: dict) -> bool:
    """Whether migrating this OLDER on-disk index re-keys or merges rows — the v3 → v4 step, the one
    that can drop a row rather than fill or retire a field, and so the one whose input is kept."""
    entries = data.get("entries")
    if not isinstance(entries, list):
        return False
    before = [e["fingerprint"] for e in entries if _valid_entry(e)]
    after = [e["fingerprint"] for e in _rekey_and_merge(copy.deepcopy(entries))
             if _valid_entry(e)]
    return before != after


def load(path: str | None = None) -> dict:
    """Load + validate the library index, returning the normalized dict. NEVER wipes durable
    history on a version mismatch:

      * an OLDER ``version`` is MIGRATED forward (``_migrate``) and re-stamped — entries preserved;
      * a NEWER ``version`` (a downgrade) is loaded BEST-EFFORT (keep valid entries, ignore unknown
        fields); the on-disk newer file is left for ``save`` to back up rather than clobber;
      * a single malformed entry is dropped (count logged), the rest kept.

    Only genuine FILE-level corruption (absent / unreadable / not JSON / not a dict / missing or
    non-int ``version`` / non-list ``entries``) -> ``empty_index()``. `path` defaults to
    ``library_path()``.

    ONE PARSE PER FILE STATE (QA HEALTH-6). A launch called this four times — the Open Recent
    seed, the Library action's gate, the load-time verdict and its upsert — and every menu sync
    since, so an older index was migrated, and its migration logged, on each; a launch that saved
    nothing did it all again next time. The result is kept per path under the file's IDENTITY
    (``_identity``: inode, size, mtime and ctime), taken BEFORE the read, and handed out as a copy
    so no caller's mutation reaches it. Every writer here replaces the file with a new inode
    (``_jsonstore.write_json``), so a save by any process misses; ``save`` records the state it
    wrote itself. Inside ``locked`` the identity is read under the lock, so a read-modify-write
    still sees the other writers' rows (#380)."""
    if path is None:
        path = library_path()
    key = os.path.abspath(path)
    ident = _identity(path)
    kept = _parsed.get(key)
    if ident is not None and kept is not None and kept[0] == ident:
        return copy.deepcopy(kept[1])
    index, safe = _parse(path)
    if ident is not None:
        _parsed[key] = (ident, copy.deepcopy(index), safe)
    return index


def unreadable(path: str | None = None) -> bool:
    """True when the index FILE EXISTS and ``load`` can keep no row of it: the file-level shapes it
    answers with ``empty_index()`` (not a JSON object, no schema number, ``entries`` not a list).
    Absent is False (every user starts that way), and so is a newer or partly damaged index, which
    ``load`` keeps what it can of. ``track_db.unreadable``'s question, asked of the Library.

    WHY (wave 36, "the second launch"): truncated between two launches, the index read as empty and
    the next open said "First session logged at <track>: best lap …, the time to beat next time"
    beside a debrief, about the third session there, with nothing anywhere saying the file was
    damaged; only the log knew. `path` defaults to ``library_path()``."""
    if path is None:
        path = library_path()
    if not os.path.exists(path):
        return False
    ok, data = _jsonstore.read_object(path)
    if not ok or data is None:
        return True
    version = data.get("version")
    if isinstance(version, bool) or not isinstance(version, int):
        return True
    return not isinstance(data.get("entries"), list)


# abspath -> (file identity when read, the index load() returned, whether save may overwrite that
# state without a backup). What `load` read; what `save` wrote.
_parsed: dict[str, tuple[tuple, dict, bool]] = {}


def _identity(path: str) -> tuple | None:
    """What tells one state of the file at `path` from any other, or None when there is no file.
    The inode moves on every atomic replace, and ctime on any in-place write — even one that keeps
    the size and copies an old mtime back, as ``shutil.copy2`` onto the ``.bak`` does."""
    try:
        st = os.stat(path)
    except OSError:
        return None
    return (st.st_dev, st.st_ino, st.st_size, st.st_mtime_ns, st.st_ctime_ns)


def _unsafe_reason(ok: bool, data: dict | None) -> str | None:
    """Why ``save`` must copy this on-disk state aside before overwriting it, or None when it may
    simply be rewritten: see ``_backup_unsafe``. Takes the raw ``read_object`` result, before any
    migration."""
    version = data.get("version") if ok and data is not None else None
    if (not ok or data is None or not isinstance(version, int) or isinstance(version, bool)
            or version > VERSION or not isinstance(data.get("entries"), list)):
        return "an unreadable/newer index"
    if version < VERSION and _migration_rewrites_rows(data):
        return f"the version-{version} index its migration merges rows of"
    return None


def _parse(path: str) -> tuple[dict, bool]:
    """``load``'s uncached read: (the normalized index, whether ``save`` may overwrite this file
    state without a backup)."""
    ok, data = _jsonstore.read_object(path)
    safe = _unsafe_reason(ok, data) is None
    if not ok or data is None:
        return empty_index(), safe
    version = data.get("version")
    # A missing / non-int version is untrustworthy shape (not a real schema number) -> corruption.
    if isinstance(version, bool) or not isinstance(version, int):
        _jsonstore.report_unreadable(path, f"version {version!r} is not a schema number")
        return empty_index(), safe
    if version < VERSION:
        # OLDER file: migrate forward, preserving every entry, then re-validate below.
        _log.warning("library: migrating index from version %d to %d (%s)", version, VERSION, path)
        data = _migrate(data, version)
    elif version > VERSION:
        # NEWER file (a downgrade): load best-effort — keep what validates, ignore unknown fields.
        # save() backs the newer file up before it would ever be overwritten (see _backup_unsafe).
        _log.warning("library: index is version %d, newer than this build's %d — loading "
                     "best-effort (%s)", version, VERSION, path)
    raw = data.get("entries")
    if not isinstance(raw, list):
        _jsonstore.report_unreadable(path, "its entries are not a list")
        return empty_index(), safe
    entries = [e for e in raw if _valid_entry(e)]
    dropped = len(raw) - len(entries)
    if dropped:
        # A later save rewrites only the survivors, healing the file.
        _log.warning("library: dropped %d malformed entr%s of %d from %s",
                     dropped, "y" if dropped == 1 else "ies", len(raw), path)
    return {"version": VERSION, "entries": [_norm_entry(e) for e in entries]}, safe


def backup_path(path: str | None = None) -> str:
    """Absolute path of the index's backup sidecar (``<library.json>.bak``) — the slot
    ``restore`` reads and every backup here writes, except a damaged file's own copy.
    `path` defaults to ``library_path()``."""
    if path is None:
        path = library_path()
    return path + ".bak"


def _backup_unsafe(path: str) -> None:
    """Before ``save`` would OVERWRITE an existing on-disk library it could not safely round-trip
    (genuine corruption, a NEWER un-migratable file, or an OLDER one whose migration re-keys or
    merges rows), copy it aside — to ``<path>.bak``, or, when no row can be read (``unreadable``),
    to its own ``_jsonstore.keep_damaged`` slot — so the user's original bytes are never
    silently lost. Called only for the un-round-trippable cases: a healthy current file, or an older
    one ``load`` migrated without touching a row, is rewritten normally (no backup churn — the one
    slot may be holding a cleared library), and a healthy file being WIPED is ``clear``'s business,
    not this hook's. An older file is backed up at most once: the save it precedes re-stamps it. The
    ``.bak`` copy is ``_copy_to_backup``, which stops the save when it cannot be written (the newer
    file or the rows a merge would drop stay on disk); the damaged copy stays best-effort.

    "Unreadable" is everything ``load`` reads as EMPTY, not only what fails to parse: a string
    ``version`` or a non-list ``entries`` is valid JSON too, and such a file used to be overwritten
    with no copy at all (``marks._backup_unsafe`` names the same trap).

    A file state ``load`` already parsed, or ``save`` wrote, carries its verdict (``_parsed``), so
    the common save does not read the file a second time to learn it is healthy."""
    if not os.path.exists(path):
        return
    kept = _parsed.get(os.path.abspath(path))
    if kept is not None and kept[2] and kept[0] == _identity(path):
        return
    reason = _unsafe_reason(*_jsonstore.read_object(path))
    if reason is None:
        return
    # A file no row can be read from goes to its own slot, never to the .bak a Clear filled and
    # Restore… reads; a newer or row-merging older one is good bytes and stays restorable there.
    if unreadable(path):
        _jsonstore.keep_damaged(path, "library")
    else:
        # What a refused save says (wave 45 review): the file is fine and the folder may be too —
        # it is the copy that failed, of a file this build must not overwrite without one.
        why = ("was written by a newer version of Pacer" if reason.startswith("an unreadable")
               else "was written by an older version and needs its rows merged")
        _copy_to_backup(path, reason, "rewritten",
                        f"{os.path.basename(path)} there {why}, and a copy of it could not be "
                        "made first ({reason}), so nothing was saved over it")


def _copy_to_backup(path: str, what: str, action: str, sentence: str | None = None) -> None:
    """Copy `path` to its ``.bak`` sidecar before an act that cannot be undone without it. Shared by
    the two reasons a backup is taken — an un-round-trippable file about to be overwritten
    (``_backup_unsafe``) and a deliberate wipe (``clear``) — so both land in the same slot with the
    same guarantees: the bytes, mode and mtime ``shutil.copy2`` gave, the ``.bak`` overwritten rather
    than accumulating.

    IT RAISES ``_jsonstore.BackupFailed`` WHEN THE COPY CANNOT BE WRITTEN, and the act stops there.
    It used to log and let the act go ahead ("a backup must never be the reason a write the user
    asked for doesn't happen"), and the copy was written in place: measured on 0.47.0 with the disk
    filling part-way, the existing ``.bak`` (the copy of a library cleared earlier) went to a stump,
    Restore… disappeared, and Clear library still wiped the index — the user's only undo lost by
    the act of renewing it. Now the copy goes through ``_jsonstore.copy_file`` (the old ``.bak``
    stays whole unless the new one is complete) and a failed copy leaves the store untouched."""
    _jsonstore.back_up(path, backup_path(path), "library", what, NOUN, action, sentence)


def _out(index: dict) -> dict:
    """What ``save`` writes for `index`: only the schema fields, in canonical shape and order."""
    return {"version": VERSION, "entries": [_norm_entry(e) for e in index.get("entries", [])]}


def save(index: dict, path: str | None = None) -> None:
    """Write the index atomically (a unique temp file + ``os.replace``, ``_jsonstore.write_json``)
    under the store lock, so neither a crash nor a second writer can leave a truncated or
    interleaved library. Creates the app-support dir if missing. `path` defaults to
    ``library_path()``. Raises OSError on an unwritable destination.

    DATA-SAFETY: before overwriting an existing file that could not be parsed/migrated (genuine
    corruption or a NEWER downgrade-incompatible file), the original is first copied to a
    ``library.json.bak`` sidecar (``_backup_unsafe``) — a schema bump or a downgrade can never
    silently destroy the user's analyzed history."""
    if path is None:
        path = library_path()
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with _jsonstore.locked(path):
        _backup_unsafe(path)
        # Re-normalize on the way out: store only the schema fields, in canonical shape/order.
        out = _out(index)
        st = _jsonstore.write_json(path, out)
        # What a `load` of these bytes returns, under the identity of the inode WE wrote (fstat of
        # our own descriptor, so another writer landing after the replace cannot be mistaken for
        # us): a launch that saves reads its own save back from here, not from disk.
        _parsed[os.path.abspath(path)] = (
            (st.st_dev, st.st_ino, st.st_size, st.st_mtime_ns, st.st_ctime_ns),
            {"version": VERSION, "entries": [_norm_entry(e) for e in out["entries"]
                                             if _valid_entry(e)]},
            True)


def upsert(index: dict, entry: dict, *, reopen: bool = False) -> dict:
    """Insert `entry`, or REPLACE the existing entry with the same fingerprint — the no-duplicate
    rule — unless `entry` measured LESS of that outing than the stored row did. Mutates and returns
    `index` (entries list). The replacement keeps the entry's POSITION so a re-open doesn't
    reshuffle the library order; a new fingerprint appends. `entry` must be a valid entry dict
    (built by ``Session.library_entry`` / a test); it is normalized on store.

    KEPT BY WHAT IT COVERED. The key is chapter-invariant on purpose, so every open of any subset of
    a recording's chapters upserts this one row, and the command line can load a single chapter.
    Replacing unconditionally made whichever chapter was opened LAST the outing — board review
    UX-4, on SD_19_09: a full load (36 laps · 0:46.808), then chapter 2 alone, then chapter 1 alone
    left "26 laps · 0:46.862", and the owner's Sandown PB was gone from the Library and its PB
    chart. So (``_keeps``):

      * a strict SUBSET of the stored chapters never displaces them;
      * the SAME chapters replace, whatever the lap count: a re-open, a start-line drag or Save as
        track is a re-measurement, and the latest timing is the truth — EXCEPT the one below;
      * a SUPERSET replaces (Load full recording after a chapter), with the same exception;
      * two partials that don't contain each other: more chapters, then more valid laps; a tie
        goes to the newer.

    Chapters, not laps, measure coverage because the valid-lap count is per load: Sandown 3h's
    chapter 1 alone counts four ~85 s laps valid that the full 3-hour chain's band rejects. And a
    WHOLE row survives, never a min across two: ``best`` and ``theoretical`` are minima over the
    row's own laps (``lap_count`` is part of the answer, above), and a partial load's band can admit
    a lap the full one rejects — the short-lap-crowned-best failure. Measured on all nine chapters of
    the working set, no chapter alone beat its full chain's best or ideal; the full best sat inside
    one chapter on the three Sandown recordings, and on MK it is the seam lap no chapter alone has.

    The cost is deliberate: a drag or Save as track on a partial open leaves a fuller stored row as
    it was, until the next open that covers at least its chapters rewrites it.

    A REPLACEMENT THAT DETECTED NO CIRCUIT KEEPS THE ROW'S (`_keeps_its_circuit`): the figures are
    the new measurement's, the name the one the session was analysed under. And an UNVERIFIED one
    that detected no circuit does not displace a VERIFIED, NAMED row at all
    (`_verified_row_outlives`): the whole stored row stays — but only when `reopen` says the entry
    is a LOAD's measurement (the load-time write, Library ▸ Update). A timing edit in the open
    session leaves it False and writes what the session now measures."""
    norm = _norm_entry(entry)
    never = never_read(entry)       # transient: `_norm_entry` does not keep it
    entries = index.setdefault("entries", [])
    for i, e in enumerate(entries):
        if e.get("fingerprint") == norm["fingerprint"]:
            if _keeps(e, norm, never):
                _log.info("library: kept %s's %d-chapter row over a %d-chapter measurement",
                          norm["fingerprint"], len(_chapters(e)), len(_chapters(norm)))
            elif reopen and _verified_row_outlives(e, norm):
                _log.info("library: kept %s's verified row at %r over an unverified measurement "
                          "that detected no circuit", norm["fingerprint"], e.get("track"))
                # WHERE the recording is, not what it measured: a recording moved to another
                # folder is reopened from there, and the kept row must point at it, or the Library
                # says "Footage not found" for the file just opened (VIEW-6's re-point promise).
                # Only the SAME chapter files, moved: a row's paths are also its coverage
                # (`_chapters`), and a superset's would claim chapters its figures never read.
                if (norm.get("paths") and norm["paths"] != e.get("paths")
                        and _basenames(norm) == _basenames(e)):
                    entries[i] = {**e, "paths": list(norm["paths"])}
            else:
                entries[i] = _keeps_its_circuit(e, norm)
            return index
    entries.append(norm)
    return index


# TWO CAMERAS, ONE GOPRO NUMBER (LEFT-27). The fingerprint is the camera's recording counter, so a
# second camera — or the same one after a card format — files its GX010064 under the GX0064 that a
# July recording already holds. Before this, that open was not a first open, and its upsert
# replaced July's row (same chapter names, so `_keeps` said no): July's PB left the Library. Keys
# stay the fingerprint unless a stored row under it is ANOTHER OUTING; only then does the new
# recording key ``f"{fp}@{date}"`` — no migration, and an index without such a pair is matched,
# written and re-saved byte for byte as before.
#
# Another outing is decided on the first GPS fix's UTC epoch, ``start_ms``, which every row written
# since carries: the local ``date`` is the ANALYSING machine's calendar day (Session.session_date),
# so the same recording re-opened in another timezone near midnight changes its date and must not
# change its key. Two starts further apart than `_OTHER_OUTING_MS` are two outings; closer ones are
# one — a chapter opened alone starts up to a whole recording later than chapter 1 (a three-hour
# stint's last chapter), and a GoPro chain this side of half a day is still one recording, unless
# chapter order says otherwise (`_START_SLACK_MS`, below). A legacy
# row has no start, so it falls back to its date, which a timezone moves by at most one day: two
# days apart or more is another outing. A row or entry with neither is never told apart.
_OTHER_OUTING_MS = 12 * 3600 * 1000
_OTHER_OUTING_DAYS = 2

# ONE ROW PER RECORDING (S1). The 12 h window exists only because a LATER chapter opened alone
# starts later than the row's. CHAPTER ORDER takes that excuse away wherever it can be read: one
# recording's chapter N never starts before its chapter M < N. Comparing the chapter this open's
# first kept fix lies in with the one the row's ``paths`` start with (GoPro chapter numbers, or one
# file name), a row is ANOTHER recording when
#   * this open is not a later chapter than the row's, and the row starts before this open's first
#     fix (less `_START_SLACK_MS`); or
#   * this open is not an earlier chapter than the row's, and the row starts after this open's LAST
#     fix (plus `_END_SLACK_MS`).
# The same chapter gets both bounds; a later chapter alone keeps the 12 h window below its start,
# an earlier one above it. The upper bound is the span's END, not its start, because a row's
# ``paths`` name what it was HANDED: a chapter 1 that was not video then (skipped) or all stationary
# (trimmed) started the row's clock in chapter 2, after this open's chapter-1 measurement ends.
# START: one recording's first kept fix agreed to the millisecond across every re-open and chapter
# set starting at one chapter (42 ordered real-loader pairs, the review of #805); the most a cleaner
# change could move it is the lead-in it trims (0-13 s on the bundled clips, 25.7 s on the
# synthetic): 60 s. END: a stop across a chapter boundary is trimmed from both sides of it, which
# no footage here measures: 10 min. Two cameras on one heat start together: one row (one driver).
_START_SLACK_MS = 60 * 1000
_END_SLACK_MS = 10 * 60 * 1000


def _start_ms(e: dict) -> int | None:
    """The row's first-fix UTC epoch ms, or None when it has none (a legacy row, no wall clock)."""
    v = e.get("start_ms")
    return v if isinstance(v, int) and not isinstance(v, bool) and v > 0 else None


row_start_ms = _start_ms   # the public name the Library window's Date sort key reads


def _chapter_no(name: str) -> int | None:
    """A GoPro chapter file's chapter number (``"gx029001.mp4"`` -> 2), else None."""
    m = _GOPRO_STEM_RE.match(os.path.splitext(name)[0])
    return int(m.group(0)[2:4]) if m else None


def _other_outing(stored: dict, entry: dict) -> bool:
    """True only when `stored` and `entry`, under one fingerprint, are KNOWN to be two recordings."""
    a, b = _start_ms(stored), _start_ms(entry)
    if a is not None and b is not None:
        if abs(a - b) > _OTHER_OUTING_MS:
            return True
        first, end = entry.get("start_chapter"), _start_ms({"start_ms": entry.get("end_ms")})
        paths = stored.get("paths") or []
        if not first or end is None or not paths:
            return False      # an entry that can't say what it measured: as before
        theirs, mine = os.path.basename(paths[0]).casefold(), str(first).casefold()
        rc, ec = (0, 0) if theirs == mine else (_chapter_no(theirs), _chapter_no(mine))
        if rc is None or ec is None:
            return False      # two names with no chapter order between them: as before
        return (ec <= rc and a < b - _START_SLACK_MS) or (ec >= rc and a > end + _END_SLACK_MS)
    da, db = _iso_day(stored.get("date")), _iso_day(entry.get("date"))
    if da is None or db is None:
        return False
    try:
        gap = abs((datetime.date.fromisoformat(da) - datetime.date.fromisoformat(db)).days)
    except ValueError:        # "2026-02-31" passes _iso_day's range check, not the calendar's
        return False
    return gap >= _OTHER_OUTING_DAYS


def identity(entry: dict, index: dict) -> str:
    """The key `entry` (built with its plain ``fingerprint``) is stored under in `index`: the key of
    the stored row that is the SAME outing, else the fingerprint itself while it is free, else
    ``f"{fp}@{date}"`` (made unique). See ``_OTHER_OUTING_MS`` and ``_START_SLACK_MS``. The one
    rule every caller that keys on a recording — the load-time upsert, the refresh, the session
    record, focus and marks — goes through, so all of them follow the second camera's recording to
    its own row."""
    fp = str(entry.get("fingerprint") or "")
    rows = [e for e in index.get("entries", []) if isinstance(e.get("fingerprint"), str)
            and (e["fingerprint"] == fp or e["fingerprint"].startswith(fp + "@"))]
    # Nearest clock first, when chapter order leaves two split recordings both in reach.
    b = _start_ms(entry)
    rows.sort(key=lambda e: math.inf if b is None or _start_ms(e) is None
              else abs((_start_ms(e) or 0) - b))
    for e in rows:
        if not _other_outing(e, entry):
            return e["fingerprint"]
    taken = {e["fingerprint"] for e in rows}
    if fp not in taken:
        return fp
    day = _iso_day(entry.get("date")) or str(_start_ms(entry) or "undated")
    key, n = f"{fp}@{day}", 2
    while key in taken:
        key, n = f"{fp}@{day}~{n}", n + 1
    return key


# Within how much two first-fix clocks are the same recording's, for `same_recording`: the clock is
# the first fix's own UTC stamp, a property of the file, so a re-measurement reads it again to the
# millisecond; 1 s covers a fix the cleaner keeps on one load and drops on another (10 Hz fixes).
SAME_RECORDING_MS = 1000


def same_recording(row: dict, entry: dict) -> bool:
    """Whether Library `row` was measured on the very recording `entry` describes, from what the
    row stores: the first fix's clock within ``SAME_RECORDING_MS``, AND the same valid-lap count
    and best lap to the millisecond. `entry` must be measured with the lines the row was (the
    caller applies the row's sidecar first). A row with no clock or no best proves nothing.

    WHY BOTH (wave 36 re-review): ``identity`` takes two rows with one GoPro name as one outing
    when their clocks are within 12 h and chapter order cannot tell them apart, which is
    right for a Library key and wrong for timing lines:
    a recording of 15:00 named like one of 10:00 got the 10:00 recording's hand-placed line. A
    different recording would need a first fix in the same second AND, over the same lines, the
    same lap count and a best lap within 0.5 ms; only a second camera on the same kart, the same
    driving, comes near that."""
    a, b = _start_ms(row), _start_ms(entry)
    best_then, best_now = row.get("best"), entry.get("best")
    if a is None or b is None or best_then is None or best_now is None:
        return False
    return (abs(a - b) <= SAME_RECORDING_MS
            and int(row.get("lap_count") or -1) == int(entry.get("lap_count") or -2)
            and abs(float(best_then) - float(best_now)) < 5e-4)


def keyed(entry: dict, index: dict) -> dict:
    """`entry` with its ``fingerprint`` replaced by its ``identity`` in `index` (a copy)."""
    return {**entry, "fingerprint": identity(entry, index)}


def upsert_and_save(entry: dict, path: str | None = None, *, reopen: bool = False) -> dict:
    """Load the current index, upsert `entry`, write it back atomically, and return the new
    index — all under the store lock, so a second writer's row can't be lost in between. The one
    call the app makes post-load. Any OSError from the write propagates to the caller, which guards
    it (a library write must never disrupt the app). `reopen`: as ``upsert``'s."""
    if path is None:
        path = library_path()
    with _jsonstore.locked(path):
        index = load(path)
        upsert(index, entry, reopen=reopen)
        save(index, path)
    return index


def remove_and_save(fingerprint_key: str, path: str | None = None) -> dict:
    """Drop `fingerprint_key`'s row under the store lock and write the index back, returning it —
    the index half of "forget this recording". A no-op (no such row) writes nothing. Any OSError
    from the write propagates to the caller, which guards it."""
    if path is None:
        path = library_path()
    with _jsonstore.locked(path):
        index = load(path)
        if remove(index, fingerprint_key):
            save(index, path)
    return index


def remove(index: dict, fingerprint_key: str) -> bool:
    """Drop the entry with fingerprint `fingerprint_key` from `index` (mutates the entries list).
    Returns True if an entry was removed, False if none matched. The privacy "forget this recording"
    control's index half — the sidecar-file deletion is a separate, guarded os call in the app."""
    entries = index.setdefault("entries", [])
    for i, e in enumerate(entries):
        if e.get("fingerprint") == fingerprint_key:
            del entries[i]
            return True
    return False


def rename_track(index: dict, old: str, new: str) -> int:
    """Re-key every entry recorded under track `old` to `new` (mutates), returning how many moved.

    THE INDEX KEYS A CIRCUIT'S HISTORY BY NAME. ``prior_best`` / ``best_entry`` / ``pb_series`` /
    ``track_summary`` all select on ``e.get("track") == track``, so renaming a circuit in the track
    database WITHOUT this leaves every past session filed under the old name while the next
    recording at that location auto-detects the new one — ONE circuit with TWO personal-best
    histories, neither of them complete, and a PB chart that starts over. Entries of any other track
    are untouched.

    The caller owns the write (``rename_track_and_save``) and the multi-store gesture: the per-track
    focus list and the session record's provenance stamp key on the same name and move with it."""
    moved = 0
    for e in index.get("entries", []):
        if e.get("track") == old:
            e["track"] = new
            moved += 1
    return moved


def rename_track_and_save(old: str, new: str, path: str | None = None) -> tuple[dict, int]:
    """Load, re-key `old` → `new`, write back atomically; returns (index, entries moved).

    Writes NOTHING when no entry carried the old name, so renaming a circuit this library has no
    history for cannot churn the file. No ``.bak`` is taken either, deliberately: a re-key is
    reversible by renaming back, while the one backup slot holds the copy ``clear`` leaves — a
    whole wiped library — and spending it on a reversible rename would be the worse trade. Any
    OSError from the write propagates to the caller, which guards it."""
    if path is None:
        path = library_path()
    with _jsonstore.locked(path):
        index = load(path)
        moved = rename_track(index, old, new)
        if moved:
            save(index, path)
    return index, moved


def clear(path: str | None = None) -> None:
    """Wipe the whole library index to an empty one and write it back atomically, KEEPING A COPY.
    Removes ONLY the app-support index (the personal history of what/where you recorded) — the
    actual media files and their per-video ``.pacer.json`` sidecars are left untouched. `path`
    defaults to ``library_path()``; raises OSError on an unwritable destination.

    DATA-SAFETY: this is the one destructive act a user can reach from the UI, and it used to be the
    one write path with NO copy — ``save``'s backup hook (``_backup_unsafe``) fires only for an
    unparseable or newer-version file, which a deliberate wipe of a perfectly healthy index is not.
    So the index is copied to its ``library.json.bak`` sidecar FIRST: a mis-clicked "Clear library"
    is recoverable, by ``restore`` or by hand from the folder "Reveal in Finder" opens. The copy and
    the empty index are written as one act (``clear_plan``, ``_jsonstore.replace_all``): when either
    cannot be, neither changes and it raises ``_jsonstore.ActRefused`` (wave 45). The old reason
    for wiping anyway — "a slot too unwritable to copy into is one the wipe itself is about to
    fail on" — did not hold, because the wipe writes an empty index a few bytes long where the copy needs
    the whole file, and a failed copy onto the index itself (a ``.bak`` linked to it) left the wipe
    nothing to fail on at all."""
    if path is None:
        path = library_path()
    with _jsonstore.locked(path):
        writes, after = clear_plan(path)
        _jsonstore.replace_all(writes, "cleared")
        after()


def _read_bytes(path: str) -> bytes:
    with open(path, "rb") as f:
        return f.read()


def clear_plan(path: str) -> tuple[list[_jsonstore.Write], Callable[[], None]]:
    """The index's half of a Clear as files to write (`_jsonstore.replace_all`), and what to tidy
    once they are all written: the copy (``.bak``, the index's bytes, mode and mtime) and the
    empty index. Call under the store lock. Shared by ``clear`` and the Library's Clear, which
    writes the three stores' halves as one act — all of them or none."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    existed = os.path.exists(path)
    writes = []
    if existed:
        writes.append(_jsonstore.Write(backup_path(path), _read_bytes(path), path,
                                       f"a copy of {NOUN}"))
    writes.append(_jsonstore.Write(path, _jsonstore.json_bytes(_out(empty_index())), None, NOUN))

    def after() -> None:
        if existed:
            _jsonstore.log_backed_up("library", "the library index before clearing it", backup_path(path))
            # A damaged copy can hold the very rows this wipes; the confirm names only the .bak.
            # Only once THIS Clear's .bak holds a copy (it does: every write above landed).
            _jsonstore.remove_damaged(path, "library")
    return writes, after


def restore_plan(path: str) -> tuple[list[_jsonstore.Write], Callable[[], None]]:
    """The index's half of a Restore… as files to write: the ``.bak``'s rows as the live index, and
    the index they replace as the new ``.bak`` (the swap). No writes when the backup is missing,
    unreadable or holds no entries — a restore must never replace a library with nothing. Call
    under the store lock."""
    index = load(backup_path(path))
    if not index["entries"]:
        return [], lambda: None
    writes = []
    if os.path.exists(path):
        writes.append(_jsonstore.Write(backup_path(path), _read_bytes(path), path,
                                       f"a copy of {NOUN}"))
    writes.append(_jsonstore.Write(path, _jsonstore.json_bytes(_out(index)), None, NOUN))
    return writes, lambda: None


def backup_summary(path: str | None = None) -> dict | None:
    """What the ``.bak`` backup sidecar holds, or None when there is nothing worth restoring (no
    backup, an unreadable one, or one with zero entries). Returns::

        {"path": <the .bak path>, "entries": <int >= 1>, "mtime": <float POSIX seconds | None>}

    The read half of the backup slot: a caller shows this in its confirm so the user sees BOTH sides
    of a restore before it happens. Kept format-free (a raw mtime, not a date string) so this module
    stays display-agnostic — the dialog formats it."""
    bak = backup_path(path)
    if not os.path.exists(bak):
        return None
    entries = load(bak).get("entries", [])
    if not entries:
        return None
    try:
        mtime = os.path.getmtime(bak)
    except OSError:
        mtime = None
    return {"path": bak, "entries": len(entries), "mtime": mtime}


def restore(path: str | None = None) -> dict:
    """Put the ``.bak`` backup back as the live index, and return the resulting index.

    The missing inverse: the app could WRITE a backup ("Back up…") and ``clear`` now leaves one, but
    nothing could READ one — a backup you cannot restore is half a feature, and the one destructive
    control had no way back.

    A restore is a SWAP: the index it replaces becomes the new ``.bak``, so restoring is itself
    reversible and a restore fired at the wrong moment can be taken back exactly the way it was
    made. (It also keeps the invariant that the sidecar always holds "the library as it was before
    the last destructive act".)

    REFUSES to act — returns the current index unchanged — when the backup is missing, unreadable or
    holds no entries: replacing a live library with nothing would be the very data loss this
    function exists to undo. Callers show ``backup_summary`` in their confirm so the user sees both
    counts first. `path` defaults to ``library_path()``; raises OSError on an unwritable
    destination. The swap's two files (the live index, the new backup) are written as one act
    (``_jsonstore.replace_all``): when either cannot be, neither changes and it raises
    ``_jsonstore.ActRefused``."""
    if path is None:
        path = library_path()
    with _jsonstore.locked(path):
        writes, after = restore_plan(path)
        if writes:
            _jsonstore.replace_all(writes, "restored")
            after()
        return load(path)


# THE ONE REFERENCE LEVEL (cool/one-reference-level). Every step under which two of the app's
# timings read "level" is referenced to ONE published recording: REFERENCE_RECORDING, docs/ACCURACY.md
# row C (the MK sprint on a GPS9 Hero 13 against Club Speed timing — the GPS9-generation camera's
# row, and the cleanest of the three measured), whose per-lap σ against official timing is
# REFERENCE_LAP_SIGMA_S. PB_PRECISION_S below is the house rule on that σ; every other step
# (`focus.CROSS_SESSION_LEVEL_S`, `stats.REFERENCE_CORNER_LEVEL_S`, `stats.SECTOR_LEVEL_S`) is
# measured at the synthetic GPS noise whose per-lap σ matches this one (`stats.PUBLISHED_NOISE_SIGMAS`)
# and none names another recording. What that covers, and what a noisier recording would need, is
# said where the driver reads "level" (`stats.step_covers_note`) and on docs/ACCURACY.md.
REFERENCE_RECORDING = "C"
REFERENCE_LAP_SIGMA_S = 0.0247

# TWO BEST LAPS CLOSER THAN THE TIMING CAN TELL APART ARE LEVEL, IN WORDS (DOMAIN-6). A PB beaten by
# 0.001 s or 0.004 s read "New personal best! … 0.00 s faster than your previous best", and the lap
# card said "NEW PB · 0.00 s": a celebration of a difference the instrument cannot resolve, printed
# to a precision the sentence itself rounded away. The floor is the difference of two laps timed by
# the BEST instrument measured, at 2σ: 2 × √2 × σ, with σ = REFERENCE_LAP_SIGMA_S, 0.0247 s from
# docs/ACCURACY.md row C → 0.0699 s, rounded to 0.07 (tests/test_measured_figures.py
# re-derives it from that row, so a re-measured row C fails loudly here). FLAT on purpose: a floor
# scaled by each recording's own σ class was measured against the owner's real steps and rejected as
# the default — at D24-A's class (2√2 × 0.087 = 0.246 s) his real 0.164 s and 0.104 s Sandown PBs
# would have read "level". His four real steps (Sandown 1.476 / 0.164 / 0.104 s, MK 0.749 s) all
# clear 0.07. WORDS ONLY: `pb_moment` and its kinds do not read this, so the row still becomes the
# track's best, the compare offer and the PB progression are unchanged, and only what the toast,
# the debrief line and the card say about a sub-floor gap changes.
PB_PRECISION_S = 0.07
# A gap below half a millisecond is the same printed time: "level" needs no precision clause then,
# and the tie sentence the debrief has always printed for it stays exactly as it was.
_SAME_MS_S = 5e-4


def pb_gap(slower_s: float, quicker_s: float) -> PrintedGap:
    """The gap between two best laps as every PB sentence and the card's mark state it: the
    difference of their PRINTED times (`printed_gap_ms`), beside which the sentence prints both.
    The raw doubles' difference printed "0.89 s faster" between 0:45.845 and 0:44.950."""
    return PrintedGap.of_ms(printed_gap_ms(slower_s, quicker_s))


def within_timing_precision(gap_s: float) -> bool:
    """Whether two best laps `gap_s` apart (either sign) are level as far as the timing can tell —
    closer than ``PB_PRECISION_S``. The one rule every PB sentence and the card's mark apply, in
    both directions (a beat by less, a best lap behind by less)."""
    return abs(gap_s) < PB_PRECISION_S


def _precision_clause(gap_s: float) -> str:
    """The words a level PB sentence carries after "level with …": nothing for a gap that prints as
    the same millisecond, otherwise the floor it is inside. The FLOOR, never the gap: a sub-floor gap
    printed to the millisecond ("0.004 s apart") would re-assert the precision the sentence denies."""
    if abs(gap_s) < _SAME_MS_S:
        return ""
    return f"within timing precision (under {PB_PRECISION_S:.2f} s apart)"


# THE PB VERDICT RUNS FORWARD IN TIME ONLY (REG2-GAP-1). A row is a PRIOR of this session unless it
# was recorded on a LATER calendar day: the first open of a 1 Jun recording at 46.700 against a
# 19 Sep row at 46.808 used to read "New personal best! … 0.11 s faster than your previous best"
# and offered the 19 Sep footage as its "previous PB". Rows carry only the day (no start stamp), so
# a same-day row is not ordered and stays a prior, and so does any pair with an unreadable or
# missing date — compared as before rather than refused on a guess, as `focus.recorded_before` does.
_ISO_DAY = re.compile(r"\d{4}-(\d{2})-(\d{2})")
_MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")


def _iso_day(date) -> str | None:
    """The "YYYY-MM-DD" day of a stored date, or None when it is not one (ISO days order as text)."""
    m = _ISO_DAY.match(date) if isinstance(date, str) else None
    if m is None or not (1 <= int(m.group(1)) <= 12 and 1 <= int(m.group(2)) <= 31):
        return None
    return m.group(0)


def recorded_after(then_date: str | None, then_ms, now_date: str | None, now_ms) -> bool:
    """Whether the recording (`then_date`, `then_ms`) was made strictly AFTER (`now_date`,
    `now_ms`): THE one order of two sessions, shared by the PB line (``_recorded_after``) and the
    focus list (``focus.recorded_before``), so one page never calls a session both the newer PB and
    the older session (QA W4 REG-1: a 09:00 session opened after the same day's 15:00 one read "New
    personal best" over it while its focus block called it older).

    The first GPS fix's UTC instant (``start_ms``) when BOTH sides carry one, which orders two
    sessions of one day; else the calendar day. An order that cannot be told (a side with neither,
    or a same-day pair with a legacy row) is False: no order is guessed."""
    a, b = _start_ms({"start_ms": then_ms}), _start_ms({"start_ms": now_ms})
    if a is not None and b is not None:
        return a > b
    theirs, mine = _iso_day(then_date), _iso_day(now_date)
    return mine is not None and theirs is not None and theirs > mine


def _recorded_after(entry: dict, date: str | None, start_ms: int | None = None) -> bool:
    """Whether the library row `entry` was recorded AFTER the session (`date`, `start_ms`)
    (``recorded_after``)."""
    return recorded_after(entry.get("date"), entry.get("start_ms"), date, start_ms)


def _short_day(date: str | None) -> str:
    """"1 Jun" from a stored ISO day, the form the focus verdicts use (`focus._when`); the raw
    string when it is not one."""
    day = _iso_day(date)
    if day is None:
        return str(date or "")
    return f"{int(day[8:10])} {_MONTHS[int(day[5:7]) - 1]}"


# THE OTHER WAY ROUND (cool/pb-per-direction). A kart track is often run both ways: the same name,
# the same start line, the same lap length, every corner reversed — and a different lap. Keyed by
# track alone, the PB compared the two: on the demo's circuit, a forward session (clockwise, best
# 0:44.929) then the same circuit driven in reverse (0:45.105) read "0.18 s off your personal best
# there (0:44.929)", and the other order read "New personal best … 0.16 s faster than your previous
# best", with a NEW PB mark on the lap card and a Compare that loaded the other layout's lap.
#
# So a row carries ``rotation`` — `focus.lap_rotation`, the definition the focus list's layout
# check uses: +1 anticlockwise, −1 clockwise — and a row KNOWN to have run the other way round from
# today is never a prior, a previous PB, nor on the PB chart beside today's. Whatever does not know
# its direction is compared exactly as before: a row written before the field (it is absent, never
# guessed, and is filled only when its own recording is opened again and re-measured — the way
# every field of a row is refreshed, see "A ROW IS A MEASUREMENT"), and a session whose corners do
# not add up to a loop (0).
ROTATION_WORDS = {1: "anticlockwise", -1: "clockwise"}


def rotation_of(e: dict) -> int:
    """The row's stored ``rotation``, −1 or +1, else 0 (absent, written before it, or unusable)."""
    v = e.get("rotation")
    # An int, exactly: `1.0 in (-1, 1)` is true, and a float or a bool is not what this build writes.
    return v if type(v) is int and v in (-1, 1) else 0


def other_way(entry: dict, rotation: int | None) -> bool:
    """True only when `entry` and a session running `rotation` are KNOWN to run opposite ways."""
    mine = rotation if rotation in (-1, 1) else 0
    theirs = rotation_of(entry)
    return bool(mine and theirs and mine != theirs)


def one_way(index: dict, rotation: int | None) -> dict:
    """`index` without the rows known to run the other way round from `rotation` (``other_way``):
    the rows a session running `rotation` may be compared with. Everything, for a `rotation` of 0."""
    return {**index, "entries": [e for e in index.get("entries", [])
                                 if not other_way(e, rotation)]}


def both_ways(index: dict, track: str | None) -> bool:
    """Whether `track` has rows stored running each way round — the only case in which a surface
    names the direction (a track driven one way reads exactly as it always has)."""
    seen = {rotation_of(e) for e in index.get("entries", []) if track and e.get("track") == track}
    return {1, -1} <= seen


def _a_best_at(e: dict, track: str) -> bool:
    """Whether `e` holds a trustworthy best at `track` — a row ``prior_best`` would compare."""
    return e.get("track") == track and e.get("best") is not None and is_trustworthy(e)


def _this_way(entries: list, track: str, rotation: int | None) -> dict:
    """``{"this_way": True}`` when a PB sentence may say "this way round": a trustworthy best at
    `track` was left out for running the other way round (so a first in a new direction does not
    read as the track's first session), AND every best still compared is KNOWN to have run
    `rotation`. A compared row that does not know its way (written before the field) keeps the
    sentence direction-free: its figure may be a lap the other way round, and "this way round"
    beside it would name a direction it does not have. Otherwise ``{}``."""
    if not any(_a_best_at(e, track) and other_way(e, rotation) for e in entries):
        return {}
    kept = [e for e in entries if _a_best_at(e, track) and not other_way(e, rotation)]
    return {"this_way": True} if all(rotation_of(e) == rotation for e in kept) else {}


def _at(track: str, moment: dict) -> str:
    """The place a PB sentence names: the track, "this way round" when rows the other way round were
    left out of it and every row it was compared with ran this way (``_this_way``)."""
    return f"{track} this way round" if moment.get("this_way") else track


def pb_moment(index: dict, track: str | None, best: float | None,
              fingerprint_key: str | None = None, date: str | None = None,
              start_ms: int | None = None, rotation: int | None = None) -> dict | None:
    """Decide the "new personal best" moment for a freshly-analysed session, comparing its `best`
    lap (seconds) against `track`'s ``prior_best`` in the CURRENT index (BEFORE this session is
    upserted). Pacer-free — the caller (app) supplies the values from Session accessors and owns the
    timing-trust gate (never celebrate PROVISIONAL timing). Returns:

      * ``{"kind": "beat", "track", "best", "prior", "improvement"}`` when there IS a prior best and
        this session beats it (``best < prior``) — the real celebration; ``improvement`` = prior−best (>0);
      * ``{"kind": "first", "track", "best"}`` when the track has NO prior best (first session logged
        here) — a gentler acknowledgement, not a "PB beaten";
      * ``None`` when there's nothing to celebrate: no track, no valid best, a session that ties /
        is slower than the existing PB — or a session whose improvement was already announced
        (below).

    A RECORDING CANNOT BE ITS OWN PREVIOUS BEST, and `fingerprint_key` is what makes that true. The
    comparison is by TRACK, so every entry of the same track is a candidate prior — including THIS
    recording's own entry, which is in the index the moment it has been analysed once. Opening one
    chapter and then clicking "Load full recording" therefore celebrated the SAME outing beating
    itself: 22 laps at 1:08.771 upserted under fingerprint GX0062, then 66 laps of the same
    recording at 1:08.201 read that entry as the "previous best" and minted a shareable "0.57 s
    faster than your previous best" — as did opening a second chapter of one outing (both fingerprint
    to GX0062; the key strips the chapter index by construction, see ``fingerprint``).

    So the index is PARTITIONED by that identity and the prior is taken from the OTHER recordings
    only. Everything else follows from that one split:

      * no other recording has a trustworthy best here → there is no bar. A recording already in
        the index is not a new session (it is a re-open, a second chapter, or the full chain of one
        already logged), so it gets nothing; a genuinely new one gets its "first". This deliberately
        covers the case where the track's ONLY entry is this recording's own and it is not in the PB
        set at all — a track-less row, or a PROVISIONAL/degraded/dropout one — which the pre-fix code
        greeted with "first lap logged here" because ``prior_best`` had filtered that row out. Those
        laps are in the library; being unable to compare against them is not the same as never having
        seen them, and "your first session on this track" about a recording the library already holds
        is the same re-announcement in a friendlier voice.
      * this recording's OWN stored best already beats that prior → the improvement is not news:
        it was the story when that number was logged, and re-announcing it every time the same
        outing is re-opened with one more chapter is the defect above wearing a different hat.
        Only a TRUSTWORTHY own entry can silence a celebration, matching what ``prior_best`` will
        admit — a provisional/degraded/dropout "best" is not in the PB set and must not act like it.
      * otherwise the ordinary comparison against the other recordings' best decides.

    Suppressing on mere PRESENCE would be wrong, and measurably so: with a previous day's recording
    at 68.500 on the track, a chapter at 68.771 (correctly silent, it is slower) followed by the
    full 66-lap chain at 68.201 is a GENUINE 0.299 s personal best over that other recording, and a
    presence check swallows it on the very gesture this fix is about. It is also what makes the plain
    re-open silent honestly rather than by coincidence (it used to report None only because the same
    laps produce the same best — re-analyse with a start line dragged since and the recording's own
    older number became a "previous best" to beat).

    Callers with no identity to offer pass nothing: the partition is then empty and the behaviour is
    exactly what it always was.

    `date` is this session's own recorded day, and it splits the OTHER recordings once more: a row
    recorded LATER is not a prior (see ``_recorded_after``: `start_ms`, the session's first-fix
    clock, orders two sessions of one day against rows that carry one). While any trusted later row
    exists this session can be neither the track's "first" nor a "beat" — it is back-catalogue — so
    the only moment left is ``{"kind": "fastest", "track", "best", "date", "prior",
    "improvement"}`` when its best is under EVERY other recording's (``prior`` = the fastest of
    them, today's PB), with the same own-best rule as a beat. A slower one gets None here and its
    debrief line reads "behind" today's PB (``pb_standing_for``). No `date` → no split.

    `rotation` is which way round this session's laps ran: an OTHER recording known to run the
    other way round is not one of its priors at all (see "THE OTHER WAY ROUND"), and a moment
    decided without one, and only against rows known to run its way, carries ``"this_way": True``
    so its words say so (``_this_way``). No `rotation` → no split."""
    if not track or best is None or not math.isfinite(best):
        return None
    # One heat celebrates once: a twin already in the Library as good as this file said it (R1).
    if heat_already_said(index, track, best, fingerprint_key, start_ms, rotation):
        return None
    # The other camera's recording of this heat is not a prior, nor a later session (`heat_rows`).
    index = other_heats(index, track, fingerprint_key, start_ms, rotation)
    # Split by identity — by POSITION, never by value: two entries can compare equal.
    mine, others = [], []
    for e in index.get("entries", []):
        target = mine if fingerprint_key and e.get("fingerprint") == fingerprint_key else others
        target.append(e)
    way = _this_way(others, track, rotation)
    others = [e for e in others if not other_way(e, rotation)]
    later = [e for e in others if _recorded_after(e, date, start_ms)]
    if prior_best({"entries": later}, track) is not None:
        bar = prior_best({"entries": others}, track)
        own = [float(e["best"]) for e in mine if e.get("best") is not None and is_trustworthy(e)]
        if bar is None or (own and min(own) < bar) or not best < bar:
            return None
        return {"kind": "fastest", "track": track, "best": float(best), "date": date,
                "prior": float(bar), "improvement": pb_gap(bar, best), **way}
    prior = prior_best({"entries": others}, track)
    if prior is None:
        return None if mine else {"kind": "first", "track": track, "best": float(best), **way}
    own = [float(e["best"]) for e in mine if e.get("best") is not None and is_trustworthy(e)]
    if own and min(own) < prior:
        return None
    if best < prior:
        return {"kind": "beat", "track": track, "best": float(best),
                "prior": float(prior), "improvement": pb_gap(prior, best), **way}
    return None


def previous_pb(index: dict, track: str | None, fingerprint_key: str | None = None,
                date: str | None = None, start_ms: int | None = None,
                rotation: int | None = None) -> dict | None:
    """The library ROW a new personal best beat — the entry holding `track`'s fastest trustworthy
    best among the OTHER recordings (board review PS-B4: "compare with your previous PB").

    ``pb_moment`` answers with the number (its ``prior``); this answers with the row, because the
    row is what carries the footage's paths. Same partition by `fingerprint_key` and the same
    trustworthy subset (``best_entry``), so the row and the number the PB line quotes are one
    fact: a recording can no more be its own previous PB here than there. None when there is no
    such row (no track, or no other trustworthy best). `date` and `start_ms` are this session's
    day and first-fix clock: a row recorded LATER is never its "previous" PB (``_recorded_after``),
    nor one run the other way round from `rotation` (``other_way``)."""
    if not track:
        return None
    twins = {id(e) for e in heat_rows(index, track, fingerprint_key, start_ms, rotation)}
    others = [e for e in index.get("entries", [])
              if not (fingerprint_key and e.get("fingerprint") == fingerprint_key)
              and not _recorded_after(e, date, start_ms) and not other_way(e, rotation)
              and id(e) not in twins]
    return best_entry({"entries": others}, track)


# THAN LAST HEAT (cool/quicker-than-last-heat). Between heats the second question is "was I
# quicker than last time?", and the PB line answered only "than my best": a 12:00 heat 0.21 s
# quicker than the 11:20 one read "0.13 s off your personal best" and nothing else. So the PB
# sentence carries a second clause when the session that STARTED last before this one, at this
# track, run this way round, holds a trustworthy best that is not the PB itself (the PB half
# already names that one): the same best-lap-against-best-lap comparison, the same 0.07 s level
# rule and the same trust as the PB comparison. "Previous" is by recording start
# (`recorded_after`), never the last row opened: heats opened out of order are still ordered by
# the clock they were driven on. Best laps only — the session-median comparison stays refused
# (studio/docs/refused-2026-09.md §8).
# Two recordings starting closer than this on one day are ONE heat (two cameras on it): neither is
# the other's previous session (review F4), nor its previous best or a best to be behind
# (cool/two-cameras-one-heat). `same_heat` is the one test both read.
SAME_HEAT_MS = 60_000


def same_heat(entry: dict, track: str | None, start_ms: int | None,
              rotation: int | None = None) -> bool:
    """Whether Library row `entry` could be the same heat as a recording starting at `start_ms`:
    at `track`, not known to run the other way round from `rotation` (``other_way``), and starting
    within ``SAME_HEAT_MS`` of it. A row or a session without a start clock is never one: nothing
    says they were the same heat. This is the pairwise test; WHICH rows form one heat is
    ``_heats``' anchored rule (three cameras 50 s apart are two heats, not a chain of one), and
    every reader goes through that: ``heat_rows`` for a session, ``pb_heats`` for the chart.

    TWO CAMERAS, ONE HEAT (coordinator's ruling, wave 28). Such a row is neither the previous
    session (``previous_session``) nor the previous best to beat nor a best to be behind
    (``pb_moment``, ``pb_standing_for``, ``previous_pb``): the standing is computed against the
    best of the OTHER heats, and the sentence never mentions the twin. Before, opening the second
    camera's file read "level with your previous best" (its twin's lap) or "New personal best!"
    over it by a few hundredths, and a twin switched on a few seconds later made the first camera's
    file back-catalogue ("before your later sessions here")."""
    mine, theirs = _start_ms({"start_ms": start_ms}), _start_ms(entry)
    return (bool(track) and entry.get("track") == track and not other_way(entry, rotation)
            and mine is not None and theirs is not None and abs(theirs - mine) <= SAME_HEAT_MS)


def _heats(items: list[tuple[int, int]]) -> list[list[int]]:
    """Group `items` — (start_ms, rotation) pairs, in any order — into heats, by position: a heat is
    every item within ``SAME_HEAT_MS`` of its EARLIEST start (the anchor), not known to run the
    other way round from it; the next item past that minute anchors the next heat. ANCHORED, never
    chained (review L4): starts at T, T+50 s and T+100 s are the heats {T, T+50 s} and {T+100 s},
    for the chart and for the debrief alike."""
    order = sorted(range(len(items)), key=lambda i: items[i][0])
    groups: list[list[int]] = []
    for i in order:
        start, way = items[i]
        for g in groups:
            a_start, a_way = items[g[0]]
            if start - a_start <= SAME_HEAT_MS and not (way and a_way and way != a_way):
                g.append(i)
                break
        else:
            groups.append([i])
    return groups


def heat_rows(index: dict, track: str | None, fingerprint_key: str | None,
              start_ms: int | None, rotation: int | None = None) -> list[dict]:
    """The Library rows filmed on THIS session's heat by another camera (``_heats`` over this
    session and every clocked row at `track` it may be compared with), never this recording's
    own. Empty without a track or a start clock."""
    mine = _start_ms({"start_ms": start_ms})
    if not track or mine is None:
        return []
    rows = [e for e in index.get("entries", [])
            if e.get("track") == track and _start_ms(e) is not None
            and not other_way(e, rotation)
            and not (fingerprint_key and e.get("fingerprint") == fingerprint_key)]
    items = [(mine, rotation if rotation in (-1, 1) else 0)] + [
        (_start_ms(e) or 0, rotation_of(e)) for e in rows]
    group = next(g for g in _heats(items) if 0 in g)
    return [rows[i - 1] for i in group if i]


def other_heats(index: dict, track: str | None, fingerprint_key: str | None,
                start_ms: int | None, rotation: int | None = None) -> dict:
    """`index` without this session's twins (``heat_rows``): the rows its PB standing is decided
    against. This recording's OWN rows stay (``pb_moment`` reads them to stay silent on a re-open)."""
    twins = {id(e) for e in heat_rows(index, track, fingerprint_key, start_ms, rotation)}
    return {**index, "entries": [e for e in index.get("entries", []) if id(e) not in twins]}


def heat_already_said(index: dict, track: str | None, best: float | None,
                      fingerprint_key: str | None, start_ms: int | None,
                      rotation: int | None = None) -> bool:
    """ONE HEAT CELEBRATES ONCE (coordinator's ruling R1, wave 28 review). Whether a twin of this
    heat (``heat_rows``) is already in the Library with a trustworthy best lap as good as `best`:
    quicker, or within the timing step. Then the heat's standing was said when that file was
    opened, and opening this one says nothing (no card, no "first session", no standing, no
    last-session clause), as a re-open says nothing. A file quicker than every such twin by more
    than the step IS the heat's best, and says it again. Before, the slower camera (45.10 after
    45.00) raised "New personal best! … 0.40 s faster" over a Library whose best was 45.00."""
    if not track or best is None or not math.isfinite(best):
        return False
    twins = [float(e["best"]) for e in heat_rows(index, track, fingerprint_key, start_ms, rotation)
             if _a_best_at(e, track)]
    return any(t <= best or within_timing_precision(best - t) for t in twins)


def previous_session(index: dict, track: str | None, fingerprint_key: str | None = None,
                     date: str | None = None, start_ms: int | None = None,
                     rotation: int | None = None) -> dict | None:
    """The library ROW of the latest session at `track` recorded BEFORE this one (`date`,
    `start_ms`, ``recorded_after``) whose best the PB comparison would admit (``_a_best_at``:
    trustworthy, a best, this track), never this recording's own row (`fingerprint_key`), one
    known to run the other way round (``other_way``), nor one starting within ``SAME_HEAT_MS`` of
    this one (the same heat, filmed twice). None when there is none, or when which one came last
    cannot be told.

    ORDERED BY THE START CLOCK (review F2): two rows that both carry one are ordered by it, never
    by their stored day, which is the LOCAL day of wherever the row was written — a 13:00 UTC start
    stored "06-02" is still earlier than a 13:30 UTC one stored "06-01". The day orders only a row
    without a clock, and a row without a clock on the day that would hold the answer makes it
    unknowable (review F3): a row of THIS session's day with no clock may be the heat just before,
    so no clause is better than naming an older one."""
    if not track:
        return None
    rows = [e for e in index.get("entries", [])
            if _a_best_at(e, track)
            and not (fingerprint_key and e.get("fingerprint") == fingerprint_key)
            and not other_way(e, rotation)]
    my_day = _iso_day(date)
    if my_day is not None and any(_iso_day(e.get("date")) == my_day and _start_ms(e) is None
                                  for e in rows):
        return None
    twins = {id(e) for e in heat_rows(index, track, fingerprint_key, start_ms, rotation)}
    rows = [e for e in rows if id(e) not in twins]
    rows = [e for e in rows if recorded_after(date, start_ms, e.get("date"), e.get("start_ms"))]
    clocked = [e for e in rows if _start_ms(e) is not None]
    bare = [e for e in rows if _start_ms(e) is None]
    latest = max(clocked, key=lambda e: _start_ms(e) or 0) if clocked else None
    if bare:
        bare_day = max(_iso_day(e.get("date")) or "" for e in bare)
        on_it = [e for e in bare if (_iso_day(e.get("date")) or "") == bare_day]
        clock_day = (_iso_day(latest.get("date")) or "") if latest is not None else ""
        if latest is None or bare_day > clock_day:
            return on_it[0] if len(on_it) == 1 else None
        if bare_day == clock_day:
            return None
    return latest


def _with_previous(result: dict | None, index: dict, track: str | None,
                   fingerprint_key: str | None, date: str | None, start_ms: int | None,
                   rotation: int | None) -> dict | None:
    """`result` (a ``pb_moment`` or ``pb_standing_for`` dict) with ``"previous"`` — the best,
    day, clock and whether it is this session's day, of ``previous_session`` — when that session
    is not the PB the sentence already quotes; `result` unchanged otherwise."""
    if not result or result.get("kind") == "first":
        return result
    row = previous_session(index, track, fingerprint_key, date, start_ms, rotation)
    if row is None:
        return result
    prior = result.get("prior")
    if prior is not None and abs(float(row["best"]) - float(prior)) < 1e-9:
        return result
    mine, theirs = _iso_day(date), _iso_day(row.get("date"))
    return {**result, "previous": {"best": float(row["best"]), "date": row.get("date"),
                                   "start_ms": _start_ms(row),
                                   "same_day": mine is not None and mine == theirs}}


def previous_clause(result: dict, fmt_time) -> str:
    """"0.21 s quicker than your 12:20 session (0:45.395)" / "… slower than …" / "level with your
    12:20 session (0:45.395)" for a result carrying ``"previous"`` (``_with_previous``), else "".
    The session is named by its start clock on this session's day, by its day otherwise."""
    prev = result.get("previous")
    if not prev:
        return ""
    clock = clock_hhmm(prev["start_ms"]) if prev.get("same_day") and prev.get("start_ms") else None
    name = f"your {clock or _short_day(prev.get('date'))} session"
    then = fmt_time(prev["best"])
    gap = pb_gap(float(result["best"]), float(prev["best"]))
    if within_timing_precision(gap):
        return f"level with {name} ({then})"
    return f"{fmt_unsigned(gap, 2)} s {'quicker' if gap < 0 else 'slower'} than {name} ({then})"


def _and_previous(sentence: str, result: dict, fmt_time) -> str:
    """`sentence` with ``previous_clause`` before its full stop, after " · "."""
    clause = previous_clause(result, fmt_time)
    if not clause:
        return sentence
    return f"{sentence.removesuffix('.')} · {clause}."


def pb_moment_for(verified: bool, index: dict, track: str | None, best: float | None,
                  degraded: bool = False, fingerprint_key: str | None = None,
                  date: str | None = None, start_ms: int | None = None,
                  rotation: int | None = None) -> dict | None:
    """``pb_moment`` gated on BOTH timing axes: returns None (never celebrates) when either

      * `verified` is False (TIMING TRUST) — a lap number referenced to an arbitrary provisional
        start line is meaningless; or
      * `degraded` is True (DATA QUALITY — ``session.timing_quality.degraded``) — the app itself
        calls the absolute timing ESTIMATED (media-clock fallback / low GPS quality), so don't
        celebrate a PB whose time it won't fully stand behind.

    The one place every half of the celebration decision (both trust gates + the PB comparison)
    lives, so the app just passes ``session.timing_verified`` / ``session.timing_quality.degraded``
    + the entry's track/best/fingerprint and the gate stays tested in one spot. `degraded` defaults
    False so the common high-quality path is unchanged; `fingerprint_key` is the entry's identity
    key, forwarded to ``pb_moment``, which partitions the index on it so a recording is compared
    against the OTHER recordings rather than against itself (see there), and `date` the session's
    recorded day and `start_ms` its first-fix clock, which keep a later row from being one of its
    priors (see there too), and `rotation` which way round its laps ran (see there as well)."""
    if not verified or degraded:
        return None
    return _with_previous(pb_moment(index, track, best, fingerprint_key, date, start_ms,
                                    rotation),
                          index, track, fingerprint_key, date, start_ms, rotation)


def pb_moment_text(moment: dict, fmt_time) -> tuple[str, str]:
    """(title, body) for a ``pb_moment`` result (``_pb_moment_words``), the body carrying the
    previous session's clause when there is one (``previous_clause``)."""
    title, body = _pb_moment_words(moment, fmt_time)
    return title, _and_previous(_and_unread(body, moment), moment, fmt_time)


def _pb_moment_words(moment: dict, fmt_time) -> tuple[str, str]:
    """(title, body) copy for a ``pb_moment`` result, formatting lap times through the injected
    `fmt_time` (studio._signal.fmt_time — kept out of this pacer-free module so it stays Qt/format-
    agnostic and testable). A "beat" leads with the celebration + the gap to the old PB — unless the
    gap is inside timing precision, when it says the two are level instead (``PB_PRECISION_S``); a
    "first" is a gentler acknowledgement. The one place the celebration wording lives. A moment
    decided without the sessions run the other way round names the track "this way round"."""
    track = _at(moment["track"], moment)
    best = fmt_time(moment["best"])
    if moment["kind"] == "fastest":
        # Back-catalogue, not news: the prior is a LATER session's, so neither "previous" nor
        # "first" is true of it (REG2-GAP-1). Level inside timing precision, as a beat is.
        if within_timing_precision(moment["improvement"]):
            clause = _precision_clause(moment["improvement"])
            return (
                "Level with your personal best",
                f"{track} — {best}, level with your personal best ({fmt_time(moment['prior'])})"
                f"{' ' + clause if clause else ''}.",
            )
        return (
            "Your fastest session logged here",
            f"{track} — best lap {best}, recorded {_short_day(moment.get('date'))}, before your "
            f"later sessions here.",
        )
    if moment["kind"] == "beat" and within_timing_precision(moment["improvement"]):
        clause = _precision_clause(moment["improvement"])
        return (
            "Level with your personal best",
            f"{track} — {best}, level with your previous best ({fmt_time(moment['prior'])})"
            f"{' ' + clause if clause else ''}.",
        )
    if moment["kind"] == "beat":
        gap = moment["improvement"]
        # NO EMOJI (D1-07). The 🏁 that shipped here was the app's ONLY colour glyph: U+1F3C1
        # resolves to .Apple Color Emoji UI — a 19 px advance in a 13 px line, in full colour, on
        # the one surface the app designs as a peak moment, inside a UI whose every other mark is a
        # monochrome Phosphor or Inter glyph. There is no like-for-like replacement: Phosphor 1.4.2
        # ships 4,470 names and none of them is a chequered flag (flag / flag-banner / flag-fill /
        # flag-thin, no flag-checkered). So this is a copy decision, and the sentence already
        # celebrates — the exclamation mark was doing the work the emoji was decorating.
        return (
            "New personal best!",
            f"{track} — {best}, {fmt_unsigned(gap, 2)} s faster than your previous best "
            f"({fmt_time(moment['prior'])}).",
        )
    # A SESSION, not a lap: the title said "First lap logged here" over a body that said "your
    # first session on this track" (board review UX-9a). The words are the debrief's own first-open
    # line (pb_standing_text), so the card and the debrief say one thing one way.
    return (
        "First session logged this way round" if moment.get("this_way")
        else "First session logged here",
        f"{track} — best lap {best}, the time to beat next time.",
    )


def pb_standing_for(verified: bool, index: dict, track: str | None, best: float | None,
                    degraded: bool = False, fingerprint_key: str | None = None,
                    date: str | None = None, start_ms: int | None = None,
                    rotation: int | None = None) -> dict | None:
    """Where a session's best lap stands against its track's personal best — the debrief's one
    PB line (board review PS-B1). ``pb_moment_for``'s answer when there is one (``beat`` /
    ``first``), and otherwise, for a recording the index does NOT hold yet, ``{"kind": "behind",
    "track", "best", "prior", "gap"}`` against the fastest trustworthy best of the OTHER
    recordings. Same trust gates, so an unverified or ESTIMATED session gets no PB line at all.

    A best lap against the best lap, never a median against the last session: that comparison
    was measured and refused (studio/docs/refused-2026-09.md §8). A recording already in the index
    gets only its moment — its own row may be the PB, and "behind" would then be false. A session
    recorded before a later trusted row (`date`, `start_ms`) gets ``fastest`` or "behind" today's PB, never
    ``first`` or ``beat`` (``pb_moment``). "Behind" is measured only against the rows that ran the
    way `rotation` did, or do not know (``one_way``), and never against this heat's other camera
    (``same_heat``: the standing is decided against the OTHER heats)."""
    moment = pb_moment_for(verified, index, track, best, degraded, fingerprint_key, date,
                           start_ms, rotation)
    if moment is not None or not verified or degraded or not track:
        return moment
    if best is None or not math.isfinite(best):
        return None
    entries = index.get("entries", [])
    if fingerprint_key and any(e.get("fingerprint") == fingerprint_key for e in entries):
        return None
    if heat_already_said(index, track, best, fingerprint_key, start_ms, rotation):
        return None      # one heat says its standing once (R1), the last-session clause with it
    heats = other_heats(index, track, fingerprint_key, start_ms, rotation)
    entries = heats["entries"]
    prior = prior_best(one_way(heats, rotation), track)
    if prior is None or best < prior:
        return None
    way = _this_way(entries, track, rotation)
    return _with_previous({"kind": "behind", "track": track, "best": float(best),
                           "prior": float(prior), "gap": pb_gap(best, prior), **way},
                          index, track, fingerprint_key, date, start_ms, rotation)


def pb_standing_text(standing: dict, fmt_time) -> str:
    """The debrief's PB sentence (``_pb_standing_words``) with the previous session's clause
    when there is one (``previous_clause``): the one function the card, the debrief and the
    session notice all read it through."""
    return _and_previous(_and_unread(_pb_standing_words(standing, fmt_time), standing),
                         standing, fmt_time)


def _pb_standing_words(standing: dict, fmt_time) -> str:
    """The debrief's PB sentence for a ``pb_standing_for`` result — ``pb_moment_text``'s facts in
    one line, since the debrief replaces the card rather than repeating it. A best lap within timing
    precision of the PB, either side of it, is "level with your personal best there": one rule in
    both directions, so a 0.004 s beat is not "0.00 s faster" and a 0.03 s deficit not "0.03 s off"."""
    track, best = _at(standing["track"], standing), fmt_time(standing["best"])
    if standing["kind"] in ("beat", "fastest", "behind"):
        gap = standing["gap" if standing["kind"] == "behind" else "improvement"]
        if within_timing_precision(gap):
            clause = _precision_clause(gap)
            return (f"Best lap {best} at {track}, level with your personal best there"
                    f"{', ' + clause if clause else ''}.")
    if standing["kind"] == "beat":
        return (f"New personal best at {track}: {best}, "
                f"{fmt_unsigned(standing['improvement'], 2)} s faster "
                f"than your previous best ({fmt_time(standing['prior'])}).")
    if standing["kind"] == "behind":
        return (f"Best lap {best} at {track}, {fmt_unsigned(standing['gap'], 2)} s off your "
                f"personal best there ({fmt_time(standing['prior'])}).")
    if standing["kind"] == "fastest":
        return (f"Your fastest session logged at {track}: best lap {best}, recorded "
                f"{_short_day(standing.get('date'))}, before your later sessions there.")
    return f"First session logged at {track}: best lap {best}, the time to beat next time."


# EVERY FIRST OPEN SAYS WHERE IT STANDS (cool/every-session-says-where-it-stands). The standing was
# decided on every first open, but only a debrief or a celebration card ever said it: a heat 0.34 s
# slower than the PB with nothing ranked raised neither, and landed on the Laps grid with no word
# of the one question a driver asks between heats. The session notice says it then — the debrief's
# own sentence, so the three surfaces say one thing one way; a clause of a line joined by " · ",
# so it carries no full stop of its own.
def pb_standing_notice(standing: dict, fmt_time) -> str:
    """The session notice's clause for a ``pb_standing_for`` result no debrief or card states:
    ``pb_standing_text``'s sentence, without its full stop — with the SHORT qualifier right after
    the figure (`unread_short`) on a session that could not read a chapter: the status line clips,
    and the long one put "…chapter 3 could not be" past its edge at 1280 wide (wave 42 review)."""
    short = unread_short(standing)
    if not short:
        return pb_standing_text(standing, fmt_time).rstrip(".")
    words = _pb_standing_words(standing, fmt_time).removesuffix(".")
    return _and_previous(f"{words} — {short}.", standing, fmt_time).rstrip(".")


class Verdict(enum.Enum):
    """THE FIRST-OPEN VERDICT, one state per load (QA r4 CODE-3). `LibraryController.update_library`
    used to decide it as six flags reset and set in turn, and every consumer read a flag back, so a
    renamed flag read False in silence. It is one value now, decided by ``first_open_verdict`` in
    the priority order below (the r4 CODE review's section 2, S0-S9), and the old flag names are
    read-only views of it (``opened_new`` and the rest below), so their readers are unchanged.

    WRITE_FAILED is the tenth, and the one the flags could not say (QA r4 CODE-6): a first open
    whose verdict was decided but whose row the disk refused. With the flags reset and none set, the
    next drag took the plain refresh and wrote the row with no verdict, so the recording was "known"
    from then on and its debrief was lost for good. It is set only in place of DECIDED, WAIT_NAME or
    DEGRADED, and it clears only on a written row."""

    EXCLUDED = "excluded"          # S0: the bundled sample, no valid lap, or nothing decided
    DEMO = "demo"                  # S1: the synthetic demo with a valid lap: lands, keeps nothing
    WAIT_WHOLE = "wait-whole"      # S2: part of a new recording: no row, waits for the whole one
    PART_KNOWN = "part-known"      # S3: part of a known recording: upserted, decides nothing
    WAIT_LINE = "wait-line"        # S4: whole, new, on the loader's own line: no row, waits for it
    DECIDED = "decided"            # S5: whole, new, trusted line, named, not degraded
    WAIT_NAME = "wait-name"        # S6: as S5 at an unnamed circuit: PB and focus wait for a name
    DEGRADED = "degraded"          # S7: as S5 or S6 on degraded timing: written, no debrief
    REOPEN = "reopen"              # S9: a whole recording the index already holds
    WRITE_FAILED = "write-failed"  # S10: S5-S7 decided, but the row was not written

    @property
    def opened_new(self) -> bool:
        """A first-open verdict was decided AND kept: the row is written (DECIDED, WAIT_NAME,
        DEGRADED), or it is the demo, which is never indexed and lands on every open."""
        return self in _OPENED_NEW

    @property
    def waiting_for_whole(self) -> bool:
        return self is Verdict.WAIT_WHOLE

    @property
    def waiting_for_line(self) -> bool:
        return self is Verdict.WAIT_LINE

    @property
    def waiting_for_name(self) -> bool:
        return self is Verdict.WAIT_NAME

    @property
    def degraded_first_open(self) -> bool:
        return self is Verdict.DEGRADED

    @property
    def retries(self) -> bool:
        """Whether the next gesture that trusts the timing (a line drag, Save as track) decides the
        verdict again instead of writing a plain row: it waits for the line, or its row was refused."""
        return self in (Verdict.WAIT_LINE, Verdict.WRITE_FAILED)


_OPENED_NEW = frozenset({Verdict.DECIDED, Verdict.WAIT_NAME, Verdict.DEGRADED, Verdict.DEMO})
# The verdicts whose row carries the first open: a refused write turns any of them into WRITE_FAILED.
FIRST_OPENS = frozenset({Verdict.DECIDED, Verdict.WAIT_NAME, Verdict.DEGRADED})


def first_open_verdict(*, demo: bool, excluded: bool, new: bool = False, partial: bool = False,
                       verified: bool = False, degraded: bool = False,
                       track: str | None = None) -> Verdict:
    """The load's verdict, before any write (WRITE_FAILED is the write's outcome, not decided here).
    `excluded`: the bundled sample or no valid lap (the demo with no lap included); `new`: the index
    holds no row of this recording's fingerprint; `partial`: `chapters.part_of_recording`, a strict
    subset of its chapters on disk or a chapter missing between two on disk (a recording that only
    lacks its FIRST chapters is whole for this: every lap in it is timed right); `verified`: a trusted start line; `degraded`: the row's ESTIMATED-timing flag; `track`:
    the circuit's name. The arguments after `excluded` are read only for a load that is neither the
    demo nor excluded. Degraded timing outranks a missing name: a name brings no PB and no focus
    list to it, so none is waited for (QA r4 CODE-2)."""
    if excluded:
        return Verdict.EXCLUDED
    if demo:
        return Verdict.DEMO
    if partial:
        return Verdict.WAIT_WHOLE if new else Verdict.PART_KNOWN
    if not new:
        return Verdict.REOPEN
    if not verified:
        return Verdict.WAIT_LINE
    if degraded:
        return Verdict.DEGRADED
    return Verdict.DECIDED if track else Verdict.WAIT_NAME


def is_trustworthy(entry: dict) -> bool:
    """Whether an entry's ``best`` may set / beat a personal best. False (EXCLUDED from the PB set)
    when the entry is:

      * NOT verified (``verified`` is False) — a PROVISIONAL start line, so the lap number is
        referenced to an arbitrary point and is meaningless as a PB; or
      * degraded (``degraded`` is True) — the app itself calls the absolute timing ESTIMATED
        (media-clock fallback / low GPS quality), so we won't stand behind it as a PB; or
      * a GPS ``dropout`` best (``dropout`` is True) — a dropout lap's time/distance are less
        reliable, so it must not silently set a PB either.

    A LEGACY (v1-migrated) entry carries the trusted-unknown default (verified, not degraded, no
    dropout — see ``_TRUST_UNKNOWN``), so it stays INCLUDED: a pre-existing PB history is honoured.
    Reads the normalized flags directly (``_norm_entry`` fills any absent one with its default), so
    the gate matches the app's ``pb_moment_for(verified, degraded)`` decision — dropout adds the one
    axis a per-entry index can carry that the live gate can't."""
    return (bool(entry.get("verified", _TRUST_UNKNOWN["verified"]))
            and not bool(entry.get("degraded", _TRUST_UNKNOWN["degraded"]))
            and not bool(entry.get("dropout", _TRUST_UNKNOWN["dropout"])))


def trust_label(entry: dict) -> str | None:
    """A short, muted trust tag for an UNTRUSTWORTHY entry (for the library table indicator), or
    None for a trustworthy one (verified, not degraded, no dropout — including legacy trusted-
    unknown). The most-significant reason wins so one tag renders: ``"provisional"`` (unverified
    start line — the lap number is meaningless), else ``"estimated"`` (degraded / media-clock
    absolute timing), else ``"dropout"`` (a GPS-dropout best). Pure classification, reused by the
    dialog so its indicator wording stays in one place and matches ``is_trustworthy``."""
    if not bool(entry.get("verified", _TRUST_UNKNOWN["verified"])):
        return "provisional"
    if bool(entry.get("degraded", _TRUST_UNKNOWN["degraded"])):
        return "estimated"
    if bool(entry.get("dropout", _TRUST_UNKNOWN["dropout"])):
        return "dropout"
    return None


# WHAT A ROW SAYS, for the two surfaces that list rows: the Library window and the welcome screen's
# recent sessions (cool/welcome-screen). One set of words, so a row reads the same in both — moved
# here out of the dialog, which is a Qt view the welcome screen must not have to import.
UNKNOWN_TRACK = "unknown track"
# The first words of the missing-footage line; the welcome row says them beside the file's name.
MISSING_FOOTAGE = "Footage not found"
# How many rows the welcome screen lists. "Recent" is the newest RECORDING date: the index stores
# no "last opened".
RECENT_LIMIT = 5


def clock_hhmm(epoch_ms) -> str | None:
    """LOCAL wall-clock "HH:MM" for an epoch-ms timestamp, or None for the no-wall-clock
    sentinel (<= 0 — the same one session_date() checks). Local for the same reason as
    session_date: the time of day the driver actually experienced. (It lives here, not in stats,
    so the Library rows and the welcome screen print a start time without importing numpy.)

    THE SENTINEL IS NOT THE GPS5 ERA. This used to say "GPS5 reports 0"; measured over the ten
    bundled clips, all nine GPS5-era ones stamp every fix from the payload's GPSU and render a
    real time here (hero6 reads 19:28). Only a recording with no wall clock on its fixes at all
    (`karma.mp4`, no GPS stream) reaches the sentinel."""
    ms = int(epoch_ms)
    if ms <= 0:
        return None
    return datetime.datetime.fromtimestamp(ms / 1000.0).strftime("%H:%M")


# A RACE DAY IS SEVERAL ROWS ON ONE DATE (practice, qualifying, heats, final), and the date alone
# neither tells them apart nor orders them: four rows read "2026-11-15 · <track>" and stayed in
# the order they were OPENED. Every row written since `start_ms` existed carries its first fix's
# clock, so a row says its local start time after its date, and the lists sort on date THEN start.
def when_text(entry: dict) -> str | None:
    """A row's date as the Library and the welcome screen print it: ``"2026-11-15 16:00"`` — the
    stored date, then the first fix's LOCAL start time (the clock `date` itself was read on). A
    row with no start (a legacy row, no wall clock) prints its date alone; an undated row None."""
    date = entry.get("date")
    if not date:
        return None
    start = _start_ms(entry)
    clock = clock_hhmm(start) if start is not None else None
    return f"{date} {clock}" if clock else str(date)


# A LOADED REFERENCE IS NAMED BY ITS DAY AND ITS LAP, not by its file. "recording 7111 · 2
# chapters" on the chip and the chart legends asked the driver to remember which GoPro number was
# which day; "2026-11-15 16:00 · best lap 0:46.808" is the row the Library lists it under, and the
# lap the reference adopts IS its best. `Session.reference_name` builds it from the reference
# session's OWN data, so a file-picker reference and a Library-row reference read the same.
BEST_LAP_WORDS = "best lap"


def reference_name(entry: dict, fmt_time) -> str | None:
    """``"2026-11-15 16:00 · best lap 0:46.808"`` for a recording's ``date`` / ``start_ms`` /
    ``best`` (``when_text``'s words, then its best lap), the date alone when it has no best lap, or
    None when the date is unknown — the caller then keeps the file's name."""
    when = when_text(entry)
    if not when:
        return None
    best = entry.get("best")
    if isinstance(best, bool) or not isinstance(best, (int, float)) or not math.isfinite(best):
        return when
    return f"{when} · {BEST_LAP_WORDS} {fmt_time(float(best))}"


# WHY A LIBRARY ROW CANNOT BE THE OPEN SESSION'S REFERENCE, in the Library's one-line words. Each
# shared reason is a phrase out of the reference loader's own refusal (`Session.set_reference_session`;
# tests/test_cross_reference.py holds the two to the same words), so the row's greyed entry and the
# notice a picked file gets never disagree. The loader still decides — lap length, a direction
# measured on load, a geometry match for an unnamed track are its alone — and a row it refuses shows
# its notice as any pick does.
REFERENCE_NO_SESSION = "open a session first"
REFERENCE_SAME = "this is the recording you already have open"
REFERENCE_MISSING = "footage not found"
REFERENCE_OTHER_TRACK = "a different track"
REFERENCE_OTHER_WAY = "driven the other way round"
REFERENCE_NO_LAPS = "no valid laps"


def reference_refusal(entry: dict, open_entry: dict | None) -> str | None:
    """Why the Library row `entry` can't be the reference of the session whose own entry is
    `open_entry` (None: no session open), or None when it may be offered. Only what a ROW can know:
    the same outing (by fingerprint, or by a shared chapter file), its footage gone, a different
    NAMED track, no laps, a way round KNOWN to differ (``other_way``) on the SAME named track —
    the loader's own order (`Session.set_reference_session`), so a row never shows a reason the
    loader would not give for that recording.

    AN UNNAMED TRACK ON EITHER SIDE IS NEVER REFUSED FOR ITS WAY ROUND. The loader decides that
    pair by location before direction (`Session._track_admits_reference`), and a row stores no
    location to repeat the test with — so a new circuit's other-way row could be the same tarmac
    (refused for direction) or a circuit 160 km away (refused for location), and only the loader can
    tell which (w19 QA: an unnamed other-circuit row was greyed as "driven the other way round" and
    the loader refused it as "different location"). It is offered, and the loader says why."""
    if open_entry is None:
        return REFERENCE_NO_SESSION
    fp = entry.get("fingerprint")
    mine = {os.path.realpath(p) for p in open_entry.get("paths") or [] if p}
    theirs = {os.path.realpath(p) for p in entry.get("paths") or [] if p}
    if (fp and fp == open_entry.get("fingerprint")) or (mine & theirs):
        return REFERENCE_SAME
    # ANY chapter gone, not all of them (`entry_missing`): the row's own paths load as one
    # recording, and one missing file fails that load as surely as all of them.
    paths = [p for p in entry.get("paths") or [] if p]
    if not paths or not all(os.path.exists(p) for p in paths):
        return REFERENCE_MISSING
    track, open_track = entry.get("track"), open_entry.get("track")
    if track and open_track and track != open_track:
        return f"{REFERENCE_OTHER_TRACK} ({track})"
    if not entry.get("lap_count"):
        return REFERENCE_NO_LAPS
    rotation = rotation_of(open_entry)
    if track and track == open_track and other_way(entry, rotation):
        return (f"{REFERENCE_OTHER_WAY} ({ROTATION_WORDS[rotation_of(entry)]}; the open session "
                f"runs {ROTATION_WORDS[rotation]})")
    return None


def recency_key(entry: dict) -> tuple:
    """The sort key that puts a row where a newest-first list (``reverse=True``) wants it: by
    date, then by start within the date; a row without a start sorts after the timed rows of its
    day, and an undated row after every dated one. Ties keep their order (Python's sort is
    stable), which is the index order."""
    start = _start_ms(entry)
    return (entry.get("date") or "", start is not None, start or 0)


def entry_name(entry: dict) -> str:
    """The recording's FILENAME — its first chapter's basename, i.e. what the user sees in Finder.
    Falls back to the stored first-chapter stem when the entry recorded no paths."""
    paths = entry.get("paths") or []
    if paths:
        return os.path.basename(paths[0])
    return entry.get("stem") or "this recording"


def entry_missing(entry: dict) -> bool:
    """True iff none of the recording's path(s) exist on disk (any one surviving chapter is enough
    to re-open); no recorded paths counts as missing."""
    paths = entry.get("paths") or []
    return not any(os.path.exists(p) for p in paths)


def missing_footage_text(entry: dict) -> str:
    """The one line a missing row gets (QA VIEW-6): which file, the folder Pacer last saw it in,
    and the way back. The way back is real: File ▸ Open… loads the whole recording from wherever it
    is now, and the same chapters are a re-measurement that replaces the row with its new paths
    (``_keeps``, pinned by tests/test_library_truth.py) — under the same name only: a renamed file
    keys a row of its own, so the text promises no update to THIS row."""
    paths = entry.get("paths") or []
    if not paths:
        return "No footage is on record for this recording, so there is nothing to open."
    folder, home = os.path.dirname(paths[0]), os.path.expanduser("~")
    if folder == home or folder.startswith(home + os.sep):
        folder = "~" + folder[len(home):]
    return (f"{MISSING_FOOTAGE}: {os.path.basename(paths[0])} was in {folder}. Reconnect its "
            "drive (or find where it went) and open it with File ▸ Open…")


def tracks_both_ways(index: dict) -> set[str]:
    """The tracks with rows stored running each way round (``both_ways``) — the only ones whose
    rows name their way."""
    return {t for t in {e.get("track") for e in index.get("entries", [])}
            if t and both_ways(index, t)}


def track_text(entry: dict, both: set[str], *, missing: bool = False,
               junk: bool = False) -> tuple[str, str, str]:
    """(label, way, tag) for a row's Track: "Track A, clockwise  · provisional". `way` (", <way>"
    or "") and `tag` are returned too, so a surface that elides the label can keep both and shorten
    the NAME instead (cool/pb-per-direction). A track driven both ways round (`both`, from
    ``tracks_both_ways``) names the row's way; a row that does not know says nothing. A no-laps or
    missing row says so instead of its trust tag; an untrustworthy openable one carries
    ``trust_label`` — the mark that keeps a provisional best from reading as a plain one."""
    trust = None if (missing or junk) else trust_label(entry)
    tag = ("  (no laps)" if junk else "  (file missing)" if missing
           else f"  · {trust}" if trust else "")
    # A row whose load could not read a chapter says so beside its best, every time it is listed
    # (wave 42): its best is the best of the chapters read (`unread_qualifier`). Not a trust tag —
    # the row still counts toward the PB — so it is said after one, never instead.
    short = "" if (missing or junk) else unread_short(entry)
    if short:
        tag += f"  · {short}"
    track = entry.get("track")
    way = ROTATION_WORDS.get(rotation_of(entry), "") if track in both else ""
    way = f", {way}" if way else ""
    return f"{track or UNKNOWN_TRACK}{way}{tag}", way, tag


def recent_entries(index: dict, limit: int = RECENT_LIMIT) -> list[dict]:
    """The welcome screen's recent sessions: newest recording first — by date, then by start time
    within a date (``recency_key``) — undated rows last, at most `limit`; ordered as the Library
    window orders them (its Date column, descending, ties kept in index order), so the two screens
    agree. A no-laps row is left out — the Library quarantines
    it and Open Recent skips it, so there is nothing for one click to open. A row whose footage is
    missing is KEPT: it is still the recording, and the welcome greys it as the Library does."""
    rows = [e for e in index.get("entries", []) if e.get("lap_count")]
    rows.sort(key=recency_key, reverse=True)   # stable: ties keep index order
    return rows[:limit]


def recent_rows(index: dict, limit: int = RECENT_LIMIT) -> list[dict]:
    """What the welcome screen lists for ``recent_entries``, in the Library's own words: the
    reopen `paths`, the Track label with its `way` and `tag` (``track_text``), the `date` with
    its start time (``when_text``, as the Library's Date cell prints it), `best` (seconds, formatted by the view as the Library formats it) and valid-lap count `laps`,
    the `trust` tag, the file's `name`, and `missing` — the Library's missing-footage sentence, or
    None while the footage is there. One ``os.path.exists`` per listed path, never per index row."""
    both = tracks_both_ways(index)
    out = []
    for e in recent_entries(index, limit):
        gone = entry_missing(e)
        label, way, tag = track_text(e, both, missing=gone)
        if gone:
            # The welcome says it ONCE, in its own "Footage not found: <file>" cell; the Library
            # window's Track cell keeps its "(file missing)".
            label, tag = label[:len(label) - len(tag)], ""
        out.append({"paths": list(e.get("paths") or []), "track": label, "way": way, "tag": tag,
                    "date": when_text(e), "best": e.get("best"), "laps": e["lap_count"],
                    "trust": None if gone else trust_label(e), "name": entry_name(e),
                    "missing": missing_footage_text(e) if gone else None})
    return out


def ideal_stale(entry: dict, current: int) -> str | None:
    """None when `entry`'s ideal lap was measured by the ideal-lap maths `current` names
    (``corner_model.IDEAL_VERSION``, passed in so this module stays numpy-free); otherwise
    ``"older"`` — a lower stamp, or none at all, which is every row written before rows were
    stamped — or ``"newer"``, a row a later build wrote before this one was run again. Either way
    its ``theoretical`` is not comparable with the rows measured today (see "A ROW IS A
    MEASUREMENT" above)."""
    stamp = entry.get("ideal_version")
    if stamp == current:
        return None
    return "newer" if isinstance(stamp, int) and stamp > current else "older"


# LIBRARY ▸ UPDATE (cool/library-update-ideals): the rows an older ideal-lap maths measured, re-taken
# one after another by the same load a re-open runs (`LibraryController.IdealUpdater`). Only an
# "older" row with laps whose EVERY chapter is on disk is offered: a row missing a chapter would be
# measured on less of its outing, and `_keeps` would then keep the stored row anyway. A "newer" row
# is left alone: this build re-measuring it would put an older maths' number back.
def ideal_update_rows(index: dict, current: int) -> tuple[list[dict], list[dict]]:
    """(present, absent): the rows whose ideal lap an older Pacer measured (``ideal_stale``), split
    by whether all their files are on this Mac. Rows with no laps are neither: a re-open of one
    finds none and writes nothing."""
    present, absent = [], []
    for e in index.get("entries", []):
        if ideal_stale(e, current) != "older" or not e.get("lap_count"):
            continue
        paths = e.get("paths") or []
        (present if paths and all(os.path.exists(p) for p in paths) else absent).append(e)
    return present, absent


REMEASURE_GONE = "its row was forgotten or replaced meanwhile"
REMEASURE_OTHER = "the file at that path is now a different recording"
# `_verified_row_outlives` kept the row: Update says so rather than counting it "updated".
REMEASURE_KEPT = ("its circuit is no longer saved, so it measured only provisional times; its "
                  "verified row was kept")


def remeasure_and_save(fingerprint_key: str, entry: dict,
                       path: str | None = None) -> tuple[dict, dict] | str:
    """Write `entry`, a fresh measurement of the row `fingerprint_key`, exactly as a re-open writes
    one (``keyed`` against the index, then ``upsert``), but only while that row is still there and
    `entry` keys to it: a row forgotten, cleared or restored away meanwhile is not written back
    (``REMEASURE_GONE``), and a measurement that keys elsewhere — another camera's recording, or
    another outing, now at that path — is not this row's (``REMEASURE_OTHER``), and a provisional
    measurement a verified named row outlives writes nothing (``REMEASURE_KEPT``). One lock round the
    read and the write. Returns (before, after) — the stored row and what it is now — or the reason
    nothing was written. Any OSError from the write propagates to the caller, which guards it."""
    if path is None:
        path = library_path()
    with _jsonstore.locked(path):
        index = load(path)
        rows = {e.get("fingerprint"): e for e in index.get("entries", [])}
        before = rows.get(fingerprint_key)
        if before is None:
            return REMEASURE_GONE
        keyed_entry = keyed(entry, index)
        if keyed_entry["fingerprint"] != fingerprint_key:
            return REMEASURE_OTHER
        # The re-open's rule, so Update moves a row exactly as a re-open would — and says when
        # that was "not at all" instead of listing the row as updated with nothing new in it.
        if (not _keeps(before, _norm_entry(keyed_entry), never_read(keyed_entry))
                and _verified_row_outlives(before, _norm_entry(keyed_entry))):
            return REMEASURE_KEPT
        before = copy.deepcopy(before)
        upsert(index, keyed_entry, reopen=True)
        save(index, path)
        after = next(e for e in index["entries"] if e.get("fingerprint") == fingerprint_key)
    return before, after


def remeasure_changes(before: dict, after: dict) -> dict:
    """What a re-measurement changed BEYOND the ideal lap — the facts a PB reads: the best lap
    (to the millisecond the Library prints), the lap count and the trust tag (``trust_label``).
    Empty when only the ideal (and its stamp) moved."""
    out = {}
    b0, b1 = before.get("best"), after.get("best")
    if b0 is None or b1 is None:
        if (b0 is None) != (b1 is None):
            out["best"] = (b0, b1)
    elif abs(float(b0) - float(b1)) >= 5e-4:
        out["best"] = (b0, b1)
    if before.get("lap_count") != after.get("lap_count"):
        out["lap_count"] = (before.get("lap_count"), after.get("lap_count"))
    if trust_label(before) != trust_label(after):
        out["trust"] = (trust_label(before), trust_label(after))
    return out


def pb_changes(before: dict, after: dict, rows: list[dict]) -> list[tuple[str, int, float]]:
    """The personal bests that a re-measurement of `rows` moved, read from the index `before` and
    `after` it the way the Library's summary line reads them (``track_summary``'s trustworthy best;
    per direction where a track has rows both ways round, as the Library names it): a list of
    (track, rotation — 0 when the track is driven one way —, the best now). A best that did not
    move by the millisecond the Library prints, or that no longer exists, is not listed."""
    out = []
    for track in sorted({t for e in rows for t in (e.get("track"),) if t}):
        ways = (1, -1) if both_ways(after, track) else (0,)
        for way in ways:
            old = (track_summary(one_way(before, way), track) or {}).get("best")
            new = (track_summary(one_way(after, way), track) or {}).get("best")
            if new is not None and (old is None or abs(float(new) - float(old)) >= 5e-4):
                out.append((track, way, float(new)))
    return out


def prior_best(index: dict, track: str) -> float | None:
    """The fastest TRUSTWORTHY recorded best lap for `track` across the CURRENT index (seconds), or
    None when the track has no trustworthy prior best yet. Used to decide the "new personal best"
    moment: the caller compares a freshly-analysed session's best against this BEFORE upserting the
    session, so a genuine improvement is a PB beat and the first-ever session on a track has no prior
    to beat. EXCLUDES untrustworthy entries (provisional / degraded / dropout — see
    ``is_trustworthy``) so a meaningless "best" never becomes the bar a real lap has to beat. Unlike
    pb_series this does NOT require a date (a PB is a PB even on a GPS5 no-date recording)."""
    bests = [
        float(e["best"])
        for e in index.get("entries", [])
        if e.get("track") == track and e.get("best") is not None and is_trustworthy(e)
    ]
    return min(bests) if bests else None


def best_entry(index: dict, track: str) -> dict | None:
    """The ENTRY holding `track`'s fastest trustworthy best lap, or None when it has none.

    ``prior_best`` answers "what is the bar?" with a number; this answers "which session set it?"
    with the row, and the row is what carries an identity. That identity is what a caller needs to
    reach anything stored ALONGSIDE the index under the same fingerprint — the session record
    (``studio/session_record.py``: conditions, tyres, setup) being the first such thing, so the
    Library can say whether the row you are looking at and the row that holds the PB were even
    comparable. Ties go to the EARLIEST date (then the first row), so the answer is stable across
    re-renders rather than dependent on index order.

    Uses the same trustworthy subset as ``prior_best`` / ``pb_series``: a provisional, degraded or
    dropout "best" is not the track's best and must not be what another session is measured
    against."""
    candidates = [e for e in index.get("entries", [])
                  if e.get("track") == track and e.get("best") is not None and is_trustworthy(e)]
    if not candidates:
        return None
    return min(candidates, key=lambda e: (float(e["best"]), e.get("date") or ""))


def pb_series(index: dict, track: str) -> list[tuple[str, float]]:
    """The PB-progression series for one `track`: ``[(date, best), ...]`` over every TRUSTWORTHY
    entry of that track that has BOTH a date and a best lap, sorted ascending by date (then by best,
    so two sessions on the same day order by lap time). The mini-chart plots best-vs-date from this.
    Entries with no date or no best are dropped (nothing to place on the time axis); UNTRUSTWORTHY
    entries (provisional / degraded / dropout — see ``is_trustworthy``) are dropped too, so a
    meaningless "best" never appears in the progression or sets its floor. Legacy trusted-unknown
    entries stay in (back-compat)."""
    return sorted(((d, best) for d, _start, best in pb_points(index, track)),
                  key=lambda p: (p[0], p[1]))


def pb_points(index: dict, track: str) -> list[tuple[str, int | None, float]]:
    """``pb_series``'s rows with each row's first-fix clock: ``[(date, start_ms, best), ...]``,
    in the order the sessions were driven — by date, then by ``start_ms`` within a date (a race
    day is several heats on one date), rows with no stored start after those with one, by best.
    The PB chart places a day's sessions in this order (``library_dialog``)."""
    return [(e["date"], _start_ms(e), float(e["best"])) for e in _pb_rows(index, track)]


def pb_fingerprints(index: dict, track: str) -> list[str | None]:
    """The fingerprint of each of ``pb_points(index, track)``'s rows, position for position: what
    the PB chart joins a point's session record on (a wet day is drawn hollow, cool/wet-day-mark)."""
    return [e.get("fingerprint") for e in _pb_rows(index, track)]


def pb_heats(index: dict, track: str) -> list[int]:
    """The heat of each of ``pb_points(index, track)``'s rows, position for position: rows filmed on
    one heat by two cameras share a number (``_heats``, the anchored rule ``heat_rows`` uses too; a
    row with no start clock is a heat of its own). ``pb_steps`` counts a heat once, on its best
    row, and ``track_summary``'s trend does not measure a heat against its own twin."""
    rows = _pb_rows(index, track)
    clocked = [i for i, e in enumerate(rows) if _start_ms(e) is not None]
    heats = list(range(len(rows)))
    for g in _heats([(_start_ms(rows[i]) or 0, rotation_of(rows[i])) for i in clocked]):
        members = sorted(clocked[j] for j in g)
        for i in members:
            heats[i] = members[0]
    return heats


def _pb_rows(index: dict, track: str) -> list[dict]:
    """The entries behind ``pb_points``, in its order (one sort, so the two lists line up)."""
    rows = [e for e in index.get("entries", [])
            if e.get("track") == track and e.get("date") and e.get("best") is not None
            and is_trustworthy(e)]
    rows.sort(key=lambda e: (e["date"], _start_ms(e) is None, _start_ms(e) or 0,
                             float(e["best"])))
    return rows


def pb_steps(bests: list[float], heats: list[int] | None = None) -> list[int]:
    """The positions in `bests` (one track's best laps, in the order the sessions were driven:
    ``pb_points``) that set a personal best: each one faster than every earlier best by at least
    timing precision. The first seeds the bar and is not a step (it had nothing to beat).

    THE DEBRIEF'S RULE, NOT A STRICTER ONE (cool/library-level-pb). The debrief's PB line reads a
    best within ``PB_PRECISION_S`` of the earlier PB, either side, as "level with your personal
    best"; the Library counted any faster best as a PB, so one session read "level" in the debrief
    and "1 PB · improving" in the Library. The bar a later session is held to is still the fastest
    earlier best, level steps included — the PB the debrief compares against (``prior_best``).

    `heats` (``pb_heats``, position for position) makes two cameras on one heat ONE heat, as the
    debrief reads them (``heat_rows``): a heat is held to the best of the heats driven before it,
    sets a PB once, and the step is the row holding the HEAT's best (review L2: the ring sat on the
    camera that started first, 45.30, beside its twin's 45.10). Without it, the second camera's best
    0.10 s under the first's was a second PB for the same heat (two rings, "2 PBs")."""
    heats = heats if heats is not None else list(range(len(bests)))
    members: dict[int, list[int]] = {}
    for i, h in enumerate(heats):
        members.setdefault(h, []).append(i)
    steps = []
    for rows in members.values():
        first = rows[0]
        earlier = [bests[j] for j in range(first) if heats[j] != heats[first]]
        if not earlier:
            continue
        top = min(rows, key=lambda j: (bests[j], j))
        prior = min(earlier)
        if bests[top] < prior and not within_timing_precision(prior - bests[top]):
            steps.append(top)
    steps.sort()
    return steps


def track_summary(index: dict, track: str) -> dict | None:
    """A compact cross-session progress read for one `track`, for the library header line. Reuses
    the index + ``pb_points`` (no new cross-session corner analytics). Returns None when `track` is
    falsy; otherwise::

        {"track", "sessions",     # total library rows for this track (all, trustworthy or not)
         "best", "best_date",     # the fastest TRUSTWORTHY dated best + its date (None if none)
         "pb_count",              # count of LATER sessions that set a PB (``pb_steps``)
         "trend"}                 # "improving" | "level" | "stalled" | "single" | "none"

    ``best``/``pb_count``/``trend`` come from the TRUSTWORTHY dated series only (``pb_points``), so a
    provisional/degraded/dropout "best" never inflates the read; ``sessions`` counts every row so the
    header is honest about the whole library ("12 sessions · best … · 3 PBs"). ``pb_count`` is the
    number of times a LATER session beat the running best by at least timing precision — the FIRST
    session seeds the baseline and is not itself a PB (there was no prior best to beat), the same
    first/beat split ``pb_moment`` makes — and ``trend`` is a light "improving" / "level" /
    "stalled" read of the latest session against the earlier best, by the debrief's PB-line rule
    (``within_timing_precision``) — the 2nd/3rd-visit hook, not an analytics engine."""
    if not track:
        return None
    sessions = sum(1 for e in index.get("entries", []) if e.get("track") == track)
    # Trustworthy, dated, in the order the sessions were DRIVEN (`pb_points`: by date, then by the
    # first fix's clock): on a race day "a later session beat the running best" and "the latest
    # session holds the best" are questions about the heats' order, not their lap times — the
    # (date, best) order of `pb_series` called heats driven 45.30 then 44.95 "off your PB" beside
    # a chart drawing them improving (cool/library-same-day review).
    series = [(d, b) for d, _start, b in pb_points(index, track)]
    if not series:
        return {"track": track, "sessions": sessions, "best": None, "best_date": None,
                "pb_count": 0, "trend": "none"}
    # Fastest trustworthy dated best + the date it was set (earliest date on a tie).
    best_date, best = min(series, key=lambda p: (p[1], p[0]))
    # Count the sessions that set a PB (`pb_steps`): beat every earlier best by at least timing
    # precision. The first session SEEDS the bar rather than counting — it had nothing to beat, so
    # calling it a PB would report "1 session · 1 PB" on a brand-new track.
    bests = [b for _date, b in series]
    heats = pb_heats(index, track)
    pb_count = len(pb_steps(bests, heats))
    # The latest heat against the fastest best of the heats before it (never its own twin, which
    # read a 0.45 s improvement as "level"; `same_heat`).
    earlier = [b for b, h in zip(bests, heats, strict=True) if h != heats[-1]]
    if not earlier:
        trend = "single"
    else:
        # The latest session against the fastest EARLIER best, by the debrief's one rule: inside
        # timing precision either side it is "level", faster by more is "improving", slower by
        # more "stalled" — so the Library and the debrief say the same thing of the same session.
        gap = min(b for b, h in zip(bests, heats, strict=True) if h == heats[-1]) - min(earlier)
        trend = ("level" if within_timing_precision(gap)
                 else "improving" if gap < 0 else "stalled")
    return {"track": track, "sessions": sessions, "best": float(best), "best_date": best_date,
            "pb_count": pb_count, "trend": trend}


# The reasons a track's library row is NOT on its PB chart, in the order `pb_left_out` classifies
# them (first match wins, so each row is counted once). The three trust tags are `trust_label`'s
# own words — the ones the library table prints on those rows.
PB_LEFT_OUT_REASONS = ("no laps", "provisional", "estimated", "dropout", "undated")


def pb_left_out(index: dict, track: str) -> dict[str, int]:
    """How many of `track`'s rows are left OFF the PB chart, and why: ``{"sessions": N,
    <reason>: count, ...}`` over ``PB_LEFT_OUT_REASONS``. Every row lands in exactly one bucket or
    is charted, so ``sessions - sum(reasons)`` is ``len(pb_series(index, track))``.

    U2: the chart's empty state used to say "Not enough sessions on this track yet" for ANY empty
    series — including a track with dated sessions whose every best was provisional, estimated or a
    dropout, where the count was not the reason at all."""
    out = {"sessions": 0, **dict.fromkeys(PB_LEFT_OUT_REASONS, 0)}
    for e in index.get("entries", []):
        if e.get("track") != track:
            continue
        out["sessions"] += 1
        if e.get("best") is None:
            out["no laps"] += 1
        elif (tag := trust_label(e)) is not None:
            out[tag] += 1
        elif not e.get("date"):
            out["undated"] += 1
    return out
