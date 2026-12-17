"""Marks: what the DRIVER concluded, against what the app measured.

WHY THIS EXISTS. Every other surface in this app measures. The map, the charts, the lap grid, the
corner model, the coaching page, the quality strip — all of them are artifacts of measurement, and
not one of them can hold the sentence a driver says out loud while watching his own footage: *"I
was baulked there"*, *"that kerb is why the rear stepped out"*, *"that one was the lap"*. A lap
time says the lap was 68.31 s. Nothing in pacer could say WHY, in the driver's own words, at the
second it happened. A mark is that: a moment or a range on the recording, with a type, a colour and
a note.

The reference implementation is Foxglove's Events — a bookmark dropped at the playhead, drawn above
the playback bar, carrying TYPED properties rather than free text alone, and searchable. The types
here are the six things a kart driver actually distinguishes (see `MANUAL_TYPES`); the note is
where everything finer goes.

TWO KINDS, AND ONLY ONE OF THEM IS EVER WRITTEN TO DISK.

  * MANUAL marks are hand-authored and are the whole content of the store. They cannot be
    re-derived from the footage — nothing in a GPS stream records that the kart in front braked
    early — so they get the session-record's persistence discipline, not the old prefs one.
  * AUTO marks are DERIVED, every load, from the detectors the app already ships, and are never
    persisted. That is not a simplification, it is the honesty rule made structural: an auto-mark
    asserts "the app detected something", and a STORED auto-mark could outlive, contradict or
    silently disagree with the detector that produced it. Two surfaces disagreeing about whether a
    lap had a dropout is the class of defect this codebase has fixed repeatedly. Here it cannot
    arise, because `auto_marks` reads the same `gapfill.find_gaps`, the same
    `Session.excluded_lap_ids` and the same `QualityTimeline` the lap table, the excluded strip and
    the quality strip read, and there is no second copy to drift.

WHICH CLOCK A MARK ANCHORS TO — and it is NOT a bare media time.

A mark is authored at the PLAYHEAD, which is a global TELEMETRY (GPS9 true-clock) second — the
clock `lap_window`, `lap_at_time` and every other Session time speak. `PlayerPane._on_position`
converts the media position back through `MediaClock` before it leaves the video layer, so by the
time a mark is authored the number is already on the telemetry axis. So the AUTHORING clock is
settled — but NOT, as this file used to claim, because there is only one clock. There are two:

  * the TELEMETRY axis (the playhead, lap windows, every per-sample series), and
  * the MEDIA clock (the chapter offset table below, the quality strip, the IMU streams),

running ~27 ppm apart — up to 0.097 s (0060) and 0.167 s (0062) over the owner's two recordings.
`anchor_from_global` is where the one meets the other, and what that costs is measured there.

The STORAGE clock is not the same question, and storing the global media second would have been
wrong twice over:

  1. The store is keyed by the LIBRARY FINGERPRINT, which strips the chapter index
     (`library.fingerprint`: "GX010062" -> "GX0062") so that a single-chapter open and a full
     chaptered open of one recording share one key — exactly as they share one library row and one
     session record. But global t=0 is wherever the OPEN began: the same instant of GX020062 is
     global 5.0 s when that chapter is opened alone and global 1735.0 s when the trio is chained.
     One key, two meanings, and a note typed on Sunday would land three-quarters of an hour away on
     Monday.
  2. The global offsets are cumulative VIDEO DURATIONS. This wave has already moved them once (the
     chapter-seam fix). A stored global time silently relocates under any build that re-measures a
     duration; nothing would say so, and a hand-typed note cannot be recovered from the footage.

So a mark stores a CHAPTER-RELATIVE anchor: the chapter's own file STEM plus seconds into that
chapter's own media (`anchor_from_global` / `global_from_anchor`, both pure arithmetic over
`chapters.ChapterMap`). That anchor means the same instant in every open, survives a re-measured
duration, and is legible in a text editor a year later. A mark whose chapter is simply not part of
this open resolves to `placed=False` and is LISTED but never drawn — it is not relocated, not
clamped and not dropped.

Schema (version 1) — one JSON object, recordings keyed by the library fingerprint::

    {"version": 1,
     "recordings": {
       "GX0062": {"marks": [
         {"id":      "9f2c1ab07e41",            # unique within the recording
          "kind":    "manual",                  # every mark in this file is hand-authored
          "chapter": "GX010062",                # the chapter STEM the anchor is relative to
          "t":       842.31,                    # seconds into THAT chapter's own media
          "t_end":   null,                      # a moment; a float makes it a range
          "type":    "traffic",                 # MANUAL_TYPES
          "colour":  "coral",                   # COLOURS — a NAME, never a hex
          "note":    "baulked out of 4",
          "created": "2026-09-11T14:03:22"},
         ...]}}}

The colour is stored as a NAME and resolved by `theme.mark_colour` at paint. A frozen hex would
opt every mark out of the colour-blind palette the rest of the app switches with one menu item.

PERSISTENCE DISCIPLINE — `studio/session_record.py`'s, item for item, because the same argument
applies with more force: a tyre pressure at least existed on a gauge once, while "that was the one"
existed only in the driver's head.

  * `VERSION` is READ, not merely written — an older/unstamped file is MIGRATED forward
    (`_migrate`) with every mark preserved;
  * a NEWER file is read BEST-EFFORT and unknown per-mark FIELDS SURVIVE THE ROUND-TRIP
    (`_norm_mark` carries them through verbatim), so a v1 build opening a v2 file is never the
    reason a v2 field is destroyed;
  * a single malformed mark is dropped (count logged) and the rest are kept, so one bad row cannot
    cost a season of notes;
  * only genuine FILE-level corruption falls back to an empty store — and before any write would
    overwrite bytes this build could not round-trip, `save` copies them aside (`_backup_unsafe`):
    a damaged file to `marks.json.damaged.bak` (`_jsonstore.keep_damaged`), a newer one to
    `marks.json.bak`;
  * every write is atomic (temp file + `os.replace`);
  * the destructive acts reachable from the UI take a copy FIRST, and `restore` puts it back as a
    reversible SWAP: clearing the store copies to that `.bak` (the slot Library ▸ Restore…
    reads), a SINGLE delete — one mark, or forgetting one recording — to its own `.delete.bak`, so
    no single delete can overwrite the copy a Clear left.

PACER-FREE AND QT-FREE by contract (`tests/test_layering.py`): JSON I/O, validation, the anchor
arithmetic and the auto-mark derivation. The band that draws them is `video_view._MarksBand` and
the list is `studio/marks_panel.py`.
"""

from __future__ import annotations

import datetime
import logging
import math
import os
import uuid
from collections.abc import Callable

from . import _jsonstore, app_support, data_quality
from ._signal import fmt_clock

_log = logging.getLogger(__name__)

#: The store as a sentence about a refused act names it (`_jsonstore.BackupFailed`).
NOUN = "your marks"

VERSION = 1

_FILENAME = "marks.json"

# ---------------------------------------------------------------- the vocabulary
#: The two kinds. `KIND_AUTO` never reaches the file — see the module docstring.
KIND_MANUAL = "manual"
KIND_AUTO = "auto"

# The MANUAL types. Six, because six is what a kart driver actually distinguishes while watching
# his own footage, and because a seventh would be a synonym of one of these. Anything finer belongs
# in the note, which is free text and has no length limit. `note` is the catch-all and the default:
# a driver who has just pressed the key wants to type, not to classify, so the type he does not
# choose is the one that claims nothing.
TYPE_NOTE = "note"
TYPE_GOOD = "good"
TYPE_MISTAKE = "mistake"
TYPE_TRAFFIC = "traffic"
TYPE_TRACK = "track"
TYPE_KART = "kart"
MANUAL_TYPES = (TYPE_NOTE, TYPE_GOOD, TYPE_MISTAKE, TYPE_TRAFFIC, TYPE_TRACK, TYPE_KART)

# The AUTO types — one per detector the app already ships, and each one names the surface it agrees
# with. They are types rather than a single "auto" type because the list filters on type and
# "show me the dropouts" is a different question from "show me the laps that were thrown out".
TYPE_DROPOUT = "dropout"
TYPE_EXCLUDED = "excluded"
TYPE_DEGRADED = "degraded"
AUTO_TYPES = (TYPE_DROPOUT, TYPE_EXCLUDED, TYPE_DEGRADED)

TYPES = (*MANUAL_TYPES, *AUTO_TYPES)

TYPE_LABEL = {
    TYPE_NOTE: "Note",
    TYPE_GOOD: "Good",
    TYPE_MISTAKE: "Mistake",
    TYPE_TRAFFIC: "Traffic",
    TYPE_TRACK: "Track",
    TYPE_KART: "Kart",
    TYPE_DROPOUT: "GPS dropout",
    TYPE_EXCLUDED: "Excluded lap",
    TYPE_DEGRADED: "GPS degraded",
}

#: The colour vocabulary a mark may be stored with — NAMES, resolved by `theme.mark_colour` so a
#: mark follows the colour-blind palette like every other coloured surface. Five identity names
#: (the app's categorical `theme.CHART_SERIES` slots, which already carry the measured deuteranopia
#: separation work), one NEUTRAL, and two SEMANTIC hues reserved for the derived marks so a mark
#: that reports a detector wears the colour the surfaces reporting it already wear.
#:
#: THE APP ACCENT (amber) IS DELIBERATELY ABSENT, and the omission was found by measurement rather
#: than chosen: the first cut of this vocabulary offered `amber` (CHART_SERIES slot 0) beside
#: `warn`, and `theme.mark_colour` resolved both to #F5A623 in the standard palette — one colour
#: wearing two labels, so a plain note and a degraded-GPS mark painted the same pixel on the same
#: band. `warn` keeps the hue because it has to agree with the quality strip a sub-step below; the
#: identity slot goes, and with it the second problem it had, which is that the scrub bar 10 px
#: under this one already paints the CURRENT LAP's bracket in that exact accent.
COLOURS = ("grey", "cyan", "purple", "blue", "coral", "lime", "warn", "bad")
DEFAULT_COLOUR = "grey"

#: The colour each type opens with. A driver may change it (the mark stores its own), but the
#: default has to mean something on its own: `note` — the type you get for NOT choosing one — takes
#: the neutral, because a catch-all that claims nothing should not arrive wearing a hue that does;
#: good is the lime, a mistake and traffic the two warm identity hues, track and kart the two cool
#: ones; and the three derived types take the semantic pair rather than an identity slot.
TYPE_COLOUR = {
    TYPE_NOTE: "grey",
    TYPE_GOOD: "lime",
    TYPE_MISTAKE: "coral",
    TYPE_TRAFFIC: "purple",
    TYPE_TRACK: "cyan",
    TYPE_KART: "blue",
    TYPE_DROPOUT: "bad",
    TYPE_EXCLUDED: "bad",
    TYPE_DEGRADED: "warn",   # the MODERATE hue; a POOR / no-fix run is `bad` (DEGRADED_COLOUR)
}

# A degraded stretch becomes a MARK only at this length, and the number is measured rather than
# chosen. Counted over every way the owner's two recordings can be opened (both full chains, all
# five single chapters, and the bundled sample), the maximal runs of not-GOOD quality cells are:
#
#     0060 full  23 runs — lengths 1,1,1,1,1,1,2,2,2,2,2,2,2,2,2,3,3,3,4,4 …  max 4 s
#     0062 full   6 runs — 49 s (POOR, the receiver acquiring its lock), then 1,1,2,2 s
#     0062 ch3    1 run  — 1 s, and it is the LAST cell: the video track outruns the GPMF track
#
# There is not one run between 5 s and 49 s anywhere in eight opens: the population is a handful of
# one-and-two-second DOP flecks plus, on one recording, a real block. The flecks are already drawn
# — at the same x, in the same row, by the quality strip a sub-step under the groove — so a mark on
# top of one asserts nothing the strip does not already assert, and twenty rows reading "GPS
# degraded · 2 s" would bury the four notes a driver actually wrote. 5 s is the bottom of the empty
# band between the two populations, i.e. the least aggressive cut that separates them, and it is
# also the shortest stretch there is anything to LOOK at when the jump key lands you on it.
#
# Suppression is never silent: `auto_marks` returns the count it held back and the marks panel says
# so in one line, pointing at the strip that does draw them. A surface that quietly showed fewer
# degraded stretches than the strip would be the very disagreement this feature must not create.
MIN_DEGRADED_S = 5.0


# ---------------------------------------------------------------- app-support paths
def _app_support_dir() -> str:
    """macOS app-support dir for pacer (~/Library/Application Support/pacer). The single seam the
    tests monkeypatch, so the suite never touches the user's real marks (mirrors
    ``session_record._app_support_dir`` / ``library._app_support_dir``, resolved through
    ``app_support.resolve``)."""
    return app_support.resolve()


def marks_path() -> str:
    """Absolute path to the store (``<app-support>/pacer/marks.json``). Resolves the app-support
    dir through ``_app_support_dir`` so a patched seam is honoured. Does NOT create the directory —
    that happens lazily on the first ``save``."""
    return os.path.join(_app_support_dir(), _FILENAME)


def empty_store() -> dict:
    """A fresh, valid, empty store — the safe default every corruption path returns to."""
    return {"version": VERSION, "recordings": {}}


# ---------------------------------------------------------------- value normalizers
def _text(v) -> str:
    """A free-text field: a stripped string, or "" for anything that isn't one. Numbers are NOT
    coerced — a note that came back as `12` is a corrupt field, not the note "12"."""
    return v.strip() if isinstance(v, str) else ""


def _time(v) -> float | None:
    """A stored time as a finite, non-negative float, or None. Rejects bool (an int subclass), NaN,
    ±inf and negatives: a chapter-relative second before the chapter started is not a time, and a
    NaN would sort as a hole and paint at x=0."""
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        return None
    v = float(v)
    return v if math.isfinite(v) and v >= 0.0 else None


def _type(v) -> str:
    """The mark type, held to `MANUAL_TYPES`; anything else is a plain note. The vocabulary is
    CLOSED for the same reason the session record's conditions tag is — it is what the list filters
    on, and "traffic", "Traffic" and "traffic?" are three buckets nobody wants.

    Only the MANUAL types are admitted here, even though `TYPES` is wider: an auto type in the file
    would claim a detector produced a mark that no detector has seen (see `_kind`)."""
    v = v.strip().lower() if isinstance(v, str) else ""
    return v if v in MANUAL_TYPES else TYPE_NOTE


def _colour(v) -> str:
    """The colour name, held to `COLOURS`; anything else falls back to the default. A garbage
    colour must never make a stored note unreadable — it just paints amber."""
    v = v.strip().lower() if isinstance(v, str) else ""
    return v if v in COLOURS else DEFAULT_COLOUR


def _kind(_v) -> str:
    """Always `KIND_MANUAL`, and the argument is ignored ON PURPOSE.

    The file holds hand-authored marks only. Honouring a `kind` read off disk would let a
    hand-edited (or a future-schema) file present a mark as DERIVED — drawn in the warning hue,
    listed as "GPS dropout", asserting that a detector found something — when no detector has run.
    That is precisely the two-surfaces-disagreeing defect the auto/manual split exists to make
    impossible, so the field is written for a reader's benefit and forced on the way back in. A
    schema that genuinely wants to persist a derived mark bumps `VERSION` and relaxes this."""
    return KIND_MANUAL


def _norm_mark(m: dict) -> dict:
    """Canonicalize one mark to the stored shape + key order, PRESERVING UNKNOWN KEYS.

    The preservation is deliberate and is `session_record._norm_record`'s rule, for the same
    reason: a library entry is re-derivable by re-opening the recording and a hand-typed note is
    not, so a v1 build that opens a file written by a later schema round-trips that schema's fields
    untouched instead of quietly deleting them on the next save. Unknown keys sort after the known
    ones so the file stays readable; a key colliding with a known field is the known field.

    `t_end` is dropped to None unless it is strictly AFTER `t` — a range that ends where it starts
    is a moment, and one that ends before it started is corrupt. Both are drawn as moments rather
    than refused, because the note is the irreplaceable half."""
    t = _time(m.get("t"))
    t_end = _time(m.get("t_end"))
    if t is None or t_end is None or t_end <= t:
        t_end = None
    out: dict = {
        "id": _text(m.get("id")),
        "kind": _kind(m.get("kind")),
        "chapter": _text(m.get("chapter")),
        "t": t,
        "t_end": t_end,
        "type": _type(m.get("type")),
        "colour": _colour(m.get("colour")),
        "note": _text(m.get("note")),
        "created": _text(m.get("created")) or None,
    }
    for key in sorted(m):
        if key not in out and isinstance(key, str):
            out[key] = m[key]
    return out


def _valid_mark(m) -> bool:
    """True iff `m` is a structurally usable mark: a dict with an id, a chapter and a real time.
    A mark missing any of the three cannot be placed, listed or edited — it is not a mark whose
    fields are wrong, it is not a mark — so `load` drops it and keeps the rest."""
    return (isinstance(m, dict) and bool(_text(m.get("id")))
            and bool(_text(m.get("chapter"))) and _time(m.get("t")) is not None)


def new_mark(chapter: str, t: float, *, t_end: float | None = None, type: str = TYPE_NOTE,
             colour: str | None = None, note: str = "") -> dict:
    """A fresh mark in canonical shape, with a new id and a `created` stamp.

    `chapter` / `t` are the ANCHOR (see `anchor_from_global`), never a global media time. The
    colour defaults to the type's own, so the common path — press the key, type a word, hit Enter —
    produces a mark that already means something on the bar."""
    return _norm_mark({
        "id": uuid.uuid4().hex[:12],
        "kind": KIND_MANUAL,
        "chapter": chapter,
        "t": t,
        "t_end": t_end,
        "type": type,
        "colour": colour or TYPE_COLOUR.get(type, DEFAULT_COLOUR),
        "note": note,
        "created": datetime.datetime.now().replace(microsecond=0).isoformat(),
    })


# ---------------------------------------------------------------- file I/O
def _migrate(data: dict, from_version: int) -> dict:
    """Forward-migrate an OLDER on-disk store (`from_version` < ``VERSION``) to the current schema,
    PRESERVING EVERY MARK. Per-version transforms run in ascending order and each MUST keep every
    mark it does not explicitly retire.

    There is no transform yet and that is not the same as there being no hook: v1 is the first
    schema, and `from_version` is 0 only for an unstamped file (a hand-edit is the only way to
    produce one), whose marks are already v1-shaped — so the identity IS the correct v0->v1
    migration. The point of writing it now is that the FIRST real bump adds its
    ``if from_version < 2:`` block HERE, beside the load path that calls it, instead of the schema
    change arriving with nowhere to put its transform and a choice between reinterpreting a stale
    value and wiping a season of notes. ``studio/prefs.py`` shipped without this hook and PR #222
    is what that cost."""
    return data


def load(path: str | None = None) -> dict:
    """Load + validate the store, returning the normalized dict. NEVER wipes marks on a version
    mismatch:

      * an OLDER ``version`` is MIGRATED forward (``_migrate``) and re-stamped — marks preserved;
      * a NEWER ``version`` (a downgrade) is read BEST-EFFORT, and each mark's unknown fields
        survive (``_norm_mark``), so a round-trip through this build does not destroy them;
      * a single malformed mark is dropped (count logged), the rest kept.

    Only genuine FILE-level corruption (absent / unreadable / not JSON / not an object / missing or
    non-int ``version`` / non-object ``recordings``) -> ``empty_store()``; ``save`` backs those
    bytes up before overwriting them. `path` defaults to ``marks_path()``."""
    if path is None:
        path = marks_path()
    ok, data = _jsonstore.read_object(path)
    if not ok or data is None:
        return empty_store()
    version = data.get("version")
    if isinstance(version, bool) or not isinstance(version, int):
        # A missing / non-int version is untrustworthy SHAPE (the marks under it have a schema to
        # be wrong about), so — unlike the flat prefs store — it is corruption, not a legacy file.
        _jsonstore.report_unreadable(path, f"version {version!r} is not a schema number")
        return empty_store()
    if version < VERSION:
        _log.warning("marks: migrating store from version %d to %d (%s)", version, VERSION, path)
        data = _migrate(data, version)
    elif version > VERSION:
        _log.warning("marks: store is version %d, newer than this build's %d — reading "
                     "best-effort, unknown fields preserved (%s)", version, VERSION, path)
    raw = data.get("recordings")
    if not isinstance(raw, dict):
        _jsonstore.report_unreadable(path, "its recordings are not an object")
        return empty_store()
    recordings, dropped = {}, 0
    for key, rec in raw.items():
        if not (isinstance(key, str) and key and isinstance(rec, dict)):
            dropped += 1
            continue
        raw_marks = rec.get("marks")
        kept = []
        if isinstance(raw_marks, list):
            for m in raw_marks:
                if _valid_mark(m):
                    kept.append(_norm_mark(m))
                else:
                    dropped += 1
        elif raw_marks is not None:
            dropped += 1
        entry = {k: v for k, v in rec.items() if k != "marks"}   # a later schema's own fields
        entry["marks"] = kept
        recordings[key] = entry
    if dropped:
        # A later save rewrites only the survivors, healing the file.
        _log.warning("marks: dropped %d malformed record%s from %s",
                     dropped, "" if dropped == 1 else "s", path)
    return {"version": VERSION, "recordings": recordings}


def backup_path(path: str | None = None) -> str:
    """Absolute path of the store's backup sidecar (``<marks.json>.bak``) — the slot a Clear (and
    an un-round-trippable file) writes and ``restore`` reads by default, so Library ▸ Restore…
    puts back what the last Clear removed. `path` defaults to ``marks_path()``."""
    if path is None:
        path = marks_path()
    return path + ".bak"


def delete_backup_path(path: str | None = None) -> str:
    """Absolute path of the SINGLE-delete slot (``<marks.json>.delete.bak``). A file of its own
    because a delete after a Clear used to overwrite the Clear's ``.bak``: Restore… then brought
    back the one mark just deleted, and the cleared marks were gone for good."""
    if path is None:
        path = marks_path()
    return path + ".delete.bak"


def _copy_to_backup(path: str, what: str, action: str, bak: str | None = None,
                    sentence: str | None = None) -> None:
    """Copy `path` to the backup sidecar `bak` (default ``backup_path``) before an act that cannot be
    undone without it. Shared by every reason a backup is taken — an un-round-trippable file about
    to be overwritten (``_backup_unsafe``), a deliberate wipe (``clear``) and a single delete
    (into ``delete_backup_path``) — with the same guarantees: the bytes, mode and mtime
    ``shutil.copy2`` gave, each slot overwritten rather than accumulating.

    RAISES ``_jsonstore.BackupFailed`` WHEN THE COPY CANNOT BE WRITTEN, and the act stops there
    (wave 45). It used to log and let the act go ahead, with the copy written in place, so a disk
    filling part-way turned the previous copy into a stump AND the notes it was guarding went: the
    one copy of hand-typed data lost by the act of renewing it. ``_jsonstore.copy_file`` keeps the
    old copy whole unless the new one is complete."""
    _jsonstore.back_up(path, bak or backup_path(path), "marks", what, NOUN, action,
                       sentence)


def _backup_unsafe(path: str) -> None:
    """Before ``save`` would OVERWRITE an existing store this build could not round-trip, copy it to
    the ``.bak`` sidecar so the user's original bytes are never silently lost. A healthy
    current/older file that ``load`` migrated is rewritten normally (no backup churn); a healthy
    store being WIPED is ``clear``'s business.

    THE CONDITION IS "``load`` WOULD HAVE THROWN THIS FILE AWAY", enumerated against ``load``'s own
    fall-backs, and it is deliberately wider than the obvious "unreadable or newer" pair. Written
    that narrow way — the shape ``session_record._backup_unsafe`` still has — a file whose
    ``version`` is a STRING, or whose ``recordings`` is a list, parses as a JSON object, fails
    ``load``'s validation, comes back as an EMPTY store, and is then overwritten by the very next
    write with no copy taken: every mark in it gone, and the one mechanism that exists to prevent
    exactly that standing down because the bytes happened to be valid JSON. Measured while writing
    ``tests/test_marks.py``, which asserts the ``.bak`` for all five corrupt payloads."""
    if not os.path.exists(path):
        return
    ok, data = _jsonstore.read_object(path)
    version = data.get("version") if ok and data is not None else None
    if (data is None or not isinstance(version, int) or isinstance(version, bool)
            or not isinstance(data.get("recordings"), dict)):
        # What `load` reads as EMPTY: its own slot, never the .bak a Clear filled.
        _jsonstore.keep_damaged(path, "marks")
    elif version > VERSION:
        # What a refused save says: the copy failed, of a file this build must not overwrite
        # without one — not "check permissions" (wave 45 review).
        _copy_to_backup(path, "a marks store newer than this build", "rewritten",
                        sentence=f"{os.path.basename(path)} there was written by a newer version "
                                 "of Pacer, and a copy of it could not be made first ({reason}), "
                                 "so nothing was saved over it")


def _out(store: dict) -> dict:
    """What ``save`` writes for `store`: each recording's marks normalized and in time order, a
    recording with none left dropped."""
    out_recordings = {}
    for key, rec in sorted((store or {}).get("recordings", {}).items()):
        marks = [_norm_mark(m) for m in rec.get("marks", []) if isinstance(m, dict)]
        if not marks:
            continue
        entry = {k: v for k, v in rec.items() if k != "marks"}
        entry["marks"] = sorted(marks, key=lambda m: (m["chapter"], m["t"], m["id"]))
        out_recordings[key] = entry
    return {"version": VERSION, "recordings": out_recordings}


def save(store: dict, path: str | None = None) -> None:
    """Write the store atomically (a unique temp file + ``os.replace``, ``_jsonstore.write_json``)
    under the store lock, so neither a crash nor a second writer can leave a truncated or
    interleaved notebook. Creates the app-support dir if missing. `path` defaults to
    ``marks_path()``. Raises OSError on an unwritable destination.

    A recording whose mark list has gone EMPTY is dropped from the file rather than written as an
    empty shell — an empty list is the same fact as no entry, and one of the two would then have to
    be explained to every reader.

    DATA-SAFETY: before overwriting an existing file that could not be parsed or migrated (genuine
    corruption or a NEWER downgrade-incompatible file), the original is first copied to a
    ``marks.json.bak`` sidecar (``_backup_unsafe``)."""
    if path is None:
        path = marks_path()
    os.makedirs(os.path.dirname(path), exist_ok=True)
    out = _out(store)
    with _jsonstore.locked(path):
        _backup_unsafe(path)
        _jsonstore.write_json(path, out)


# ---------------------------------------------------------------- record access
def get(store: dict, fingerprint: str) -> list[dict]:
    """This recording's stored (hand-authored) marks, normalized and ordered — [] when it has
    none. The EMPTY STATE every surface renders as a sentence rather than as a blank grid."""
    rec = (store or {}).get("recordings", {}).get(fingerprint)
    if not isinstance(rec, dict):
        return []
    return sorted((_norm_mark(m) for m in rec.get("marks", []) if isinstance(m, dict)),
                  key=lambda m: (m["chapter"], m["t"], m["id"]))


def put(store: dict, fingerprint: str, mark: dict) -> dict:
    """Insert or REPLACE `mark` under `fingerprint`, matched on its id (mutates and returns
    `store`). Replacing on the id is what makes editing a mark an edit rather than a duplicate."""
    rec = store.setdefault("recordings", {}).setdefault(fingerprint, {})
    marks = [m for m in rec.get("marks", []) if isinstance(m, dict)]
    norm = _norm_mark(mark)
    marks = [m for m in marks if _text(m.get("id")) != norm["id"]]
    marks.append(norm)
    rec["marks"] = marks
    return store


def remove(store: dict, fingerprint: str, mark_id: str) -> bool:
    """Drop one mark by id (mutates the store). True if one was removed."""
    rec = (store or {}).get("recordings", {}).get(fingerprint)
    if not isinstance(rec, dict):
        return False
    marks = [m for m in rec.get("marks", []) if isinstance(m, dict)]
    kept = [m for m in marks if _text(m.get("id")) != mark_id]
    rec["marks"] = kept
    return len(kept) != len(marks)


def put_and_save(fingerprint: str, mark: dict, path: str | None = None) -> dict:
    """Load, insert-or-replace, write back atomically, and return the new store — under the store
    lock, so another writer's mark cannot be lost in between. The one call the mark editor's OK
    button makes. Any OSError from the write propagates to the caller."""
    if path is None:
        path = marks_path()
    with _jsonstore.locked(path):
        store = load(path)
        put(store, fingerprint, mark)
        save(store, path)
    return store


def remove_and_save(fingerprint: str, mark_id: str, path: str | None = None) -> dict:
    """Delete one mark and write the store back, KEEPING A COPY.

    Deleting a mark destroys a sentence that exists nowhere else, so — exactly like ``clear`` — the
    whole store is copied aside FIRST — into the single-delete slot (``delete_backup_path``), never
    the ``.bak`` a Clear left — and ``restore(bak=delete_backup_path())`` puts it back. A no-op (no
    such mark) writes nothing and takes no backup, so clicking Delete on an already-gone row cannot
    churn that slot out from under the marks that are still there."""
    if path is None:
        path = marks_path()
    with _jsonstore.locked(path):
        store = load(path)
        if not any(m.get("id") == mark_id for m in get(store, fingerprint)):
            return store
        if os.path.exists(path):
            _copy_to_backup(path, "the marks before deleting one", "deleted",
                            delete_backup_path(path))
        remove(store, fingerprint, mark_id)
        save(store, path)
    return store


def forget_and_save(fingerprint: str, path: str | None = None) -> dict:
    """Forget one RECORDING's marks entirely and write the store back, KEEPING A COPY. The privacy
    "forget this recording" gesture reaches this, beside the library row and the session record it
    already drops. A single delete, so its copy goes to ``delete_backup_path``."""
    if path is None:
        path = marks_path()
    with _jsonstore.locked(path):
        store = load(path)
        if not get(store, fingerprint):
            return store
        if os.path.exists(path):
            _copy_to_backup(path, "the marks before forgetting one recording", "deleted",
                            delete_backup_path(path))
        store.get("recordings", {}).pop(fingerprint, None)
        save(store, path)
    return store


def clear(path: str | None = None) -> dict:
    """Wipe every mark and write the store back atomically, KEEPING A COPY in the ``.bak`` sidecar
    first (``restore`` puts it back). Returns the fresh empty store. The copy and the empty store
    are written as one act (``clear_plan``, ``_jsonstore.replace_all``): when either cannot be,
    neither changes and it raises ``_jsonstore.ActRefused``.

    Once that copy is safely written, the single-delete copy (``delete_backup_path``) and every
    damaged copy (``_jsonstore.remove_damaged``) go too: a Clear says it wipes every mark, and a
    mark deleted, forgotten or kept in damaged bytes earlier must not outlive it."""
    if path is None:
        path = marks_path()
    with _jsonstore.locked(path):
        writes, after = clear_plan(path)
        _jsonstore.replace_all(writes, "cleared")
        after()
        return load(path)


def _read_bytes(path: str) -> bytes:
    with open(path, "rb") as f:
        return f.read()


def clear_plan(path: str) -> tuple[list[_jsonstore.Write], Callable[[], None]]:
    """This store's half of a Clear as files to write (`_jsonstore.replace_all`) — the copy
    (``.bak``: the store's bytes, mode and mtime) and the empty store — and what to tidy once they
    are all written. Call under the store lock. Shared by ``clear`` and the Library's Clear, which
    writes the three stores' halves as one act: all of them or none."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    existed = os.path.exists(path)
    writes = []
    if existed:
        writes.append(_jsonstore.Write(backup_path(path), _read_bytes(path), path,
                                       f"a copy of {NOUN}"))
    writes.append(_jsonstore.Write(path, _jsonstore.json_bytes(_out(empty_store())), None, NOUN, plural=True))

    def after() -> None:
        # Reached only once THIS Clear's copy is written (every write landed), or with no store.
        if existed:
            _jsonstore.log_backed_up("marks", "the marks before clearing them", backup_path(path))
        _jsonstore.remove_quietly(delete_backup_path(path), "marks")
        if existed:
            # Only once THIS Clear's .bak holds a copy: a damaged copy may be the only one left.
            _jsonstore.remove_damaged(path, "marks")
    return writes, after


def restore_plan(path: str, bak: str | None = None) -> tuple[list[_jsonstore.Write],
                                                              Callable[[], None]]:
    """This store's half of a Restore… as files to write: the backup `bak`'s contents (default
    ``backup_path``) as the live store, and the store they replace as the new `bak` (the swap).
    No writes when the backup is missing, unreadable or holds no marks — a restore
    must never replace the live store with nothing. Call under the store lock."""
    bak = bak or backup_path(path)
    store = load(bak)
    if not count(store):
        return [], lambda: None
    writes = []
    if os.path.exists(path):
        writes.append(_jsonstore.Write(bak, _read_bytes(path), path, f"a copy of {NOUN}"))
    writes.append(_jsonstore.Write(path, _jsonstore.json_bytes(_out(store)), None, NOUN, plural=True))
    return writes, lambda: None


def count(store: dict) -> int:
    """How many hand-authored marks the whole store holds, across every recording."""
    return sum(len(get(store, fp)) for fp in (store or {}).get("recordings", {}))


def backup_summary(path: str | None = None, bak: str | None = None) -> dict | None:
    """What the backup sidecar `bak` (default ``backup_path``) holds, or None when there is nothing
    worth restoring (no backup, an unreadable one, or one with zero marks)::

        {"path": <the .bak path>, "marks": <int >= 1>, "mtime": <float POSIX seconds | None>}

    Kept format-free (a raw mtime, not a date string) so this module stays display-agnostic."""
    bak = bak or backup_path(path)
    if not os.path.exists(bak):
        return None
    n = count(load(bak))
    if not n:
        return None
    try:
        mtime = os.path.getmtime(bak)
    except OSError:
        mtime = None
    return {"path": bak, "marks": n, "mtime": mtime}


def restore(path: str | None = None, bak: str | None = None) -> dict:
    """Put the backup `bak` (default ``backup_path``, Clear's slot) back as the live store, and
    return the result.

    A restore is a SWAP: the store it replaces becomes the new `bak`, so restoring is itself
    reversible. REFUSES to act — returns the current store unchanged — when the backup is missing,
    unreadable or holds no marks: replacing live notes with nothing would be the very data loss this
    exists to undo. `path` defaults to ``marks_path()``; raises OSError on an unwritable
    destination. The swap's two files (the live store, the new backup) are written as one
    act (``_jsonstore.replace_all``): when either cannot be, neither changes and it raises
    ``_jsonstore.ActRefused``."""
    if path is None:
        path = marks_path()
    with _jsonstore.locked(path):
        writes, after = restore_plan(path, bak)
        if writes:
            _jsonstore.replace_all(writes, "restored")
            after()
        return load(path)


# ---------------------------------------------------------------- the anchor
def chapter_stem(path: str) -> str:
    """The anchor's chapter key: a file's basename without its extension ("GX010062"). The STEM
    rather than the whole path because a recording that moves folders is the same recording — the
    timing-line sidecar and the library index both key on the stem for the same reason."""
    return os.path.splitext(os.path.basename(str(path or "")))[0]


def anchor_from_global(chapter_map, t: float) -> tuple[str, float] | None:
    """(chapter stem, seconds into that chapter) for a GLOBAL playhead time — the conversion a
    mark is AUTHORED through. None when there is no chapter map to convert against.

    THIS IS THE ONE PLACE THE TWO CLOCKS MEET, and it crosses them by label: `t` arrives on the
    TELEMETRY axis (see the module doc) and `chapter_map.to_local` subtracts offsets that are
    cumulative VIDEO durations, i.e. media seconds. Measured on both D24 recordings, that costs
    nothing where it is read and one thing where it is not:

      * the authoring -> storage -> resolve ROUND TRIP is EXACT (0.0e+00 s over nine playheads on
        each recording): `global_from_anchor` adds back the same offset this subtracted, so a
        mark reopens on the instant it was typed at, in every open of the same chapter set;
      * within 0.405 s (0060) and 0.374 / 0.327 s (0062) of a chapter SEAM — the gap between the
        playhead's number and the chapter table's at that seam, which is the two clocks'
        divergence (0.072 / 0.085 / 0.132 s) against the measured GPS lag `MediaClock` now carries
        the other way — a playhead is anchored to the neighbouring chapter. Harmless
        while that chapter is open (the round trip still lands on the same global instant), and
        only visible if the OTHER chapter is later opened alone, where the mark then reads as
        placed just past that chapter's own end.

    Converting here would trade an exact round trip for an approximate one, so it is deliberately
    not done; the cost is written down instead.

    Duck-typed on `chapters.ChapterMap` (`.to_local`, `.chapters`), like `chapters.desync_notice`,
    so a test can hand in a stand-in without building one."""
    if chapter_map is None or not getattr(chapter_map, "chapters", None):
        return None
    index, local = chapter_map.to_local(float(t))
    return chapter_stem(chapter_map.chapters[index].path), float(local)


def global_from_anchor(chapter_map, chapter: str, t: float) -> float | None:
    """The GLOBAL time of an anchor — the exact inverse of `anchor_from_global`, so it lands back
    on the playhead's TELEMETRY axis — or None when that chapter is not part of THIS open.

    None is the honest answer and the callers treat it as one: a mark typed against chapter 3 while
    only chapter 1 is loaded is still the driver's note, so it is listed (greyed, naming its
    chapter) and simply not drawn. Clamping it into the loaded span would put a sentence about turn
    4 on the start/finish straight, and dropping it would lose it."""
    if chapter_map is None:
        return None
    for c in getattr(chapter_map, "chapters", ()):
        if chapter_stem(c.path) == chapter:
            return float(c.offset) + float(t)
    return None


def resolve(stored: list[dict], chapter_map) -> list[dict]:
    """Stored marks -> RUNTIME marks: the same fields plus the resolved global media times and a
    `placed` flag. The one shape every view consumes, so the band, the list and the jump keys can
    never disagree about where a mark is.

    An unplaceable mark (its chapter is not in this open) keeps `t=None` and `placed=False`."""
    out = []
    for m in stored:
        t = global_from_anchor(chapter_map, m["chapter"], m["t"])
        t_end = (None if t is None or m["t_end"] is None
                 else t + (m["t_end"] - m["t"]))
        out.append({**m, "t": t, "t_end": t_end, "placed": t is not None,
                    "anchor_t": m["t"], "anchor_end": m["t_end"]})
    return sorted(out, key=lambda m: (not m["placed"], m["t"] if m["placed"] else 0.0, m["id"]))


# ---------------------------------------------------------------- the derived half
#: A degraded mark's colour, by the WORST class of its run — the class its own words name ("GPS
#: poor for 26 s") and the one the strip's pixels fold that run to. It used to be `warn` for every
#: run, i.e. the strip's MODERATE hue: on MK_18_09_26, 5 of the 7 degraded marks named a POOR run
#: and sat in yellow over a strip painted red, which is the disagreement the semantic pair exists
#: to prevent. NO_FIX is a hole in the strip, not a colour, so it takes the dropout marks' `bad`.
DEGRADED_COLOUR = {data_quality.NO_FIX: "bad", data_quality.POOR: "bad",
                   data_quality.MODERATE: "warn"}


def _auto(mark_id: str, type: str, t: float, t_end: float | None, note: str,
          lap: int | None = None, colour: str | None = None) -> dict:
    """One derived mark, in the same runtime shape `resolve` produces. It carries no anchor: an
    auto mark is re-derived on every load and never written, so it has nothing to survive.
    `colour` overrides the type's default (see DEGRADED_COLOUR)."""
    return {"id": mark_id, "kind": KIND_AUTO, "chapter": "", "t": float(t),
            "t_end": None if t_end is None else float(t_end), "type": type,
            "colour": colour or TYPE_COLOUR[type], "note": note, "created": None, "placed": True,
            "anchor_t": None, "anchor_end": None, "lap": lap}


def auto_marks(dropouts=(), excluded=(), timeline=None,
               min_degraded_s: float = MIN_DEGRADED_S) -> tuple[list[dict], int]:
    """Derive this recording's auto marks from what the app has ALREADY detected. Returns
    ``(marks, suppressed)`` — the marks on the global clock, and how many degraded stretches were
    held back as too short to mark (see `MIN_DEGRADED_S`).

    THE THREE SOURCES ARE NOT ALL ON ONE AXIS, and the honest statement is worth more than a tidy
    one: `dropouts` and `excluded` are lap-derived, so they carry the TELEMETRY (GPS9 true-clock)
    axis, while the `timeline` runs the MEDIA seconds the strip was built on. The two differ by at
    most 0.097 s (0060) / 0.167 s (0062) against a 1.00 s cell, which cannot move a degraded run's
    cell boundary by a whole cell — and measured on both recordings the question is moot in
    practice: there are ZERO dropout and ZERO excluded marks, and the single degraded mark (0062's
    49 s lock acquisition) has no lap-derived neighbour to disagree with.

    That verdict is about THIS use, not the crossing. A degraded run is graded on the strip's own
    axis in whole cells, at least `MIN_DEGRADED_S` of them, and only PLACED on the telemetry bar
    — 0062's mark sits 0.038 s off. Grading a SHORT telemetry window by the strip is a different
    case, measured in `studio/dev/probes/p5_clock_crossing_scale.py` and stated in
    `Session.quality_timeline`: under ~10 s it should cross `media_clock.without_gps_lag()` first,
    never `media_time`.

      * `dropouts` — ``(lap_id, t0, t1)`` per GPS dropout span, straight from the very
        `Session.lap_dropout_spans` call behind `Session.lap_has_dropout`. Passed IN rather than
        re-derived here so the mark set and the lap table's dropout flag cannot be two different
        answers: every span behind a `lap_has_dropout` lap is marked, and nothing else. A hole two
        laps share (a hole at the crossing between them: two or more fixes missing in a row within
        `_signal.LINE_HOLE_REACH_FIXES` periods of it) arrives ONCE, under the lap that
        holds it (`Session.auto_marks`).
      * `excluded` — ``(lap_id, t0, t1[, why])`` per lap in `Session.excluded_lap_ids`, over that
        lap's own window, with the reason in words when known. Same rule: the strip that says a lap
        was left out and the mark that says so are the same list, and give the same reason.
      * `timeline` — the `data_quality.QualityTimeline` the quality strip paints, folded into its
        maximal runs of not-GOOD cells with the same `CONCERN_CLASSES` the strip uses.

    UNREPORTED is not a concern class and so is never marked — a GPS5-era camera writes no
    per-sample quality at all, and a mark saying "GPS degraded" over a stream that carries nothing
    to be degraded about would be a claim the app cannot support."""
    out: list[dict] = []
    for lap_id, t0, t1 in dropouts:
        # The note only: every surface that shows a mark puts its TYPE_LABEL ("GPS dropout") in
        # front of it, and a note that repeated it read "GPS dropout — GPS dropout — 0.3 s …".
        out.append(_auto(f"auto:dropout:{lap_id}:{t0:.3f}", TYPE_DROPOUT, t0, t1,
                         f"{t1 - t0:.1f} s with no fix", lap=lap_id))
    for lap_id, t0, t1, *why in excluded:
        # The reason travels with the lap (`Session.excluded_lap_rows`' `why`). It used to be one
        # fixed sentence — "its length is off the session median" — on every excluded lap,
        # including a lap with a stop and a piece that does not end where it started.
        note = f"lap left out of the times — {why[0]}" if why and why[0] else \
            "lap left out of the times"
        out.append(_auto(f"auto:excluded:{lap_id}", TYPE_EXCLUDED, t0, t1, note, lap=lap_id))
    suppressed = 0
    for t0, t1, cls, make_up in _concern_runs(timeline):
        if t1 - t0 < float(min_degraded_s):
            suppressed += 1
            continue
        # The run's own length, rounded as the one-class sentence has always printed it.
        total = int(f"{t1 - t0:.0f}")
        parts = [(c, s) for c, s in _whole_seconds(make_up, total) if s > 0]
        if len(parts) > 1:
            # A MIXED run keeps its worst class's colour (the strip folds it to that hue) but is
            # worded by its make-up: naming it by the worst class with that class's sentence said
            # "every fix here was rejected" of 15 s on the demo, 7 s of which DATA TRUST counts as
            # moderate — fixes kept. The seconds are `make_up`'s count (DATA TRUST's), spread over
            # the run's printed length so the parts always add up to it. The note carries no "GPS
            # degraded" of its own: every surface prints the TYPE_LABEL in front of it, so it
            # reads "GPS degraded — 15 s: 8 s poor, 7 s moderate" (the dropout note's rule).
            note = f"{total} s: " + ", ".join(
                f"{s} s {data_quality.QUALITY_LABEL[c].lower()}" for c, s in parts)
        else:
            word = parts[0][0] if parts else cls
            note = (f"GPS {data_quality.QUALITY_LABEL[word].lower()} for {t1 - t0:.0f} s — "
                    f"{data_quality.QUALITY_MEANING[word]}")
        out.append(_auto(f"auto:degraded:{t0:.3f}", TYPE_DEGRADED, t0, t1, note,
                         colour=DEGRADED_COLOUR[cls]))
    out.sort(key=lambda m: (m["t"], m["id"]))
    return out, suppressed


def _whole_seconds(make_up, total: int) -> list[tuple[int, int]]:
    """`make_up`'s unrounded ``(class, seconds)`` as whole seconds that add up to `total`, by
    largest remainder (ties to the worse class, which comes first). Rounding each part on its own
    printed "12 s: 2 s no fix, 2 s poor, 8 s moderate" for a 10.5 s run of 1.5 s cells, two
    seconds more than the run the tooltip spans; this prints "10 s: 2 s no fix, 1 s poor, 7 s
    moderate". At 1 s cells every part is already whole and comes back unchanged."""
    floors = [(c, int(s // 1)) for c, s in make_up]
    spare = total - sum(f for _c, f in floors)
    order = sorted(range(len(make_up)), key=lambda k: -(make_up[k][1] % 1))
    bump = set(order[:max(spare, 0)])
    return [(c, f + (k in bump)) for k, (c, f) in enumerate(floors)]


def _concern_runs(timeline) -> list[tuple[float, float, int, list[tuple[int, float]]]]:
    """`timeline`'s maximal contiguous runs of not-GOOD cells as ``(t0, t1, worst class,
    make-up)``, on the same media clock the strip paints. Empty for no timeline.

    Worst-wins within a run for its CLASS (its colour), which is the rule
    `QualityTimeline.worst_between` and the strip's own pixel folding both use — a run holding one
    POOR second among MODERATE ones is a POOR run. Its make-up is `QualityTimeline.make_up` over
    the same cells: what its words say."""
    if timeline is None or not len(timeline):
        return []
    cls = timeline.cls
    cell = timeline.cell_s
    runs: list[tuple[float, float, int, list[tuple[int, float]]]] = []
    i, n = 0, len(cls)
    while i < n:
        if int(cls[i]) not in data_quality.CONCERN_CLASSES:
            i += 1
            continue
        j = i
        while j < n and int(cls[j]) in data_quality.CONCERN_CLASSES:
            j += 1
        runs.append((i * cell, j * cell, int(cls[i:j].min()), timeline.make_up(i, j)))
        i = j
    return runs


# ---------------------------------------------------------------- display-agnostic helpers
def merge(auto: list[dict], manual: list[dict]) -> list[dict]:
    """The one ordered list every surface reads: the derived marks and the driver's own, in time
    order, with the unplaceable ones last. Ties go to the MANUAL mark — if a note was typed at the
    same instant a detector fired, the sentence a human wrote is the one to read first."""
    return sorted([*auto, *manual],
                  key=lambda m: (not m.get("placed", True),
                                 m["t"] if m.get("placed", True) else 0.0,
                                 0 if m["kind"] == KIND_MANUAL else 1,
                                 m["id"]))


def neighbour(marks: list[dict], t: float, direction: int, *,
              eps: float = 0.05) -> dict | None:
    """The next mark after `t` (direction +1) or the previous one before it (-1), or None at the
    end of the run. Only PLACED marks are reachable — a jump key must never seek to a mark this
    open cannot show.

    `eps` keeps a jump from landing on the mark you are already standing on: seeking is not exact
    (the player rounds to a frame), so "the next mark after here" has to mean "strictly later by
    more than a frame or two" or the key stops working at every mark it reaches."""
    placed = [m for m in marks if m.get("placed", True) and m.get("t") is not None]
    if not placed:
        return None
    if direction >= 0:
        later = [m for m in placed if m["t"] > t + eps]
        return min(later, key=lambda m: m["t"]) if later else None
    earlier = [m for m in placed if m["t"] < t - eps]
    return max(earlier, key=lambda m: m["t"]) if earlier else None


def is_range(mark: dict) -> bool:
    """True when a mark covers a SPAN rather than an instant."""
    return mark.get("t_end") is not None and mark.get("t") is not None


def duration(mark: dict) -> float | None:
    """A range mark's length in seconds, or None for a moment."""
    return (mark["t_end"] - mark["t"]) if is_range(mark) else None


def with_footage_times(mark: dict, to_footage: Callable[[float], float]) -> dict:
    """`mark` (a runtime one, never a stored one) plus where it sits IN THE FOOTAGE:
    `shown_t`, `to_footage` of its telemetry `t`, and `shown_t_end`, that plus the range's own
    length. The end is the start plus the length, not a second conversion, so a range reads as
    long as the length its note states: `to_footage` clamps at the first frame, and a 15 s run
    from the recording's start read "0:00–0:14" beside "15 s" when its end was converted alone.
    PRINTED ONLY
    (`when_text`): the transport timecode beside every mark surface is the footage's clock
    (`CentralView._transport_readout`), and a mark printed on the telemetry clock read the second
    after it ~40 % of the time. What a mark stores, sorts by and seeks to stays `t`."""
    if not mark.get("placed", True) or mark.get("t") is None:
        return mark
    out = {**mark, "shown_t": float(to_footage(float(mark["t"])))}
    if mark.get("t_end") is not None:
        out["shown_t_end"] = out["shown_t"] + (float(mark["t_end"]) - float(mark["t"]))
    return out


def when_text(mark: dict, start_only: bool = False) -> str:
    """A placed mark's WHEN as every surface prints it: the footage second (`fmt_clock`) of its
    `shown_t` — its telemetry `t` when nothing converted it — and of its end for a range."""
    text = fmt_clock(mark.get("shown_t", mark["t"]))
    if not start_only and mark.get("t_end") is not None:
        text = f"{text}–{fmt_clock(mark.get('shown_t_end', mark['t_end']))}"
    return text


def summary(mark: dict) -> str:
    """One line for a mark: its note if it has one, else the type's own label. A hand-authored mark
    with no note yet is not an error — the key drops the mark first and the words come after — so it
    reads as its type rather than as an empty row."""
    return mark.get("note") or TYPE_LABEL.get(mark.get("type", ""), "Mark")
