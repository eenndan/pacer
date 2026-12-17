"""Persisted track database: multiple named tracks, each carrying its start/finish line (and
any sector lines) as ABSOLUTE lat/lon, keyed/detected by GPS location.

This is the persistence + lookup layer behind ``studio.tracks`` (which stays the pacer-touching
geometry layer). It mirrors ``studio.library``: one JSON index in the macOS app-support dir,
atomic write, file-level corruption -> safe empty + one bad entry dropped (the rest kept).
PACER-FREE BY CONTRACT — pure path resolution, schema validation, lat/lon math and JSON I/O;
the lat/lon <-> local-metre conversion lives in session.py / tracks.py.

A circuit here is DURABLE HISTORY — a start/finish line the user placed by hand, that every
future recording at that location inherits — so a read fallback must never become a WRITE that
destroys it. Two guarantees, both borrowed from ``studio.library`` (which grew them first) after
one ordinary ``Save as track…`` over a half-written file emptied a three-circuit DB:

  * a ``version`` that is not this build's is read BEST-EFFORT (every entry that still validates
    is kept), NOT treated as corruption — a file from a newer build survives a downgrade;
  * before ``save`` overwrites a file this build could not round-trip in full — unreadable, a
    different schema version, or holding an entry that failed validation — the original bytes are
    copied aside (``_backup_unsafe``): to ``tracks.json.damaged.bak`` when not one circuit can be
    read (``unreadable``, ``_jsonstore.keep_damaged``), else to ``tracks.json.bak``. Ask
    ``backup_pending()`` BEFORE the write to also TELL the user it happened.

The two DELIBERATE destructive acts — ``rename_track`` and ``remove_track``, the editing half of
``Save as track…`` — are held to the same rule and then some: each copies the file to that same
``tracks.json.bak`` FIRST (``_copy_to_backup``, and the act stops when that copy cannot be
written — wave 45), and ``restore`` puts it back as a reversible swap,
exactly as ``library.clear``/``restore`` and ``session_record.remove_and_save``/``restore`` do for
their own stores. Both REFUSE rather than write a silently wrong answer: a blank name (which would
make the circuit vanish on the next read), a name already in use (the merged view is name-keyed, so
one entry would swallow another), and a BUILT-IN — the seed is layered under that file, so
"deleting" one the file does not hold would drop nothing and report success while the circuit came
back on the next launch, and "renaming" one, refined or not, would fork one place into two circuits.

WHAT A DELETE DOES NOT TOUCH: the recordings. A track NAME is an identity key in three other stores
— the library index files a circuit's personal-best history under it, the focus list is keyed by it,
and a session record stamps it as provenance — but all three match on the string they already hold
rather than looking a circuit up here, so a deleted name is a dangling NAME and never a dangling
pointer. Every analysed session keeps the name it was driven under; a delete removes future
auto-detection and nothing else. A RENAME is the opposite case and the dangerous one: it must be
carried into all three, or the next recording auto-detects the new name and one circuit ends up with
two half-histories. Each of those stores has its own ``rename_track``, and the app composes the four
(``LibraryController._rename_track``).

A track entry is location-anchored: its timing lines are stored in lat/lon so they map onto ANY
recording of that circuit (via the recording's own CoordinateSystem), and it carries a detection
centroid + bbox so a fresh recording auto-detects the track on load.

The Daytona Milton Keynes and Sandown Park lines are BUILT-IN SEEDS (``SEED``), so a first-ever run
already auto-detects either circuit with its line — MK's timing is identical to the old hardcoded
entry, and Sandown Park's line is the owner's own saved one (Q2). A third seed is FICTIONAL: the
circuit the synthetic ``--demo`` session is driven on (``studio/dev/make_demo.py``). It detects like
the others, but the saved-tracks manager lists it only while the demo is open or the user has
refined it (``is_demo_only``). The user DB is merged ON TOP of the seed (a user entry of the same
name overrides the seed), so ``Save as track…`` can refine a built-in too. Reusing a name for a
DIFFERENT place is a different act — it destroys that circuit's stored lines — so it is REFUSED
(``TrackNameTaken``) until the caller confirms; see ``save_track`` / ``replaces``.

Schema (version 1) — one JSON object::

    {"version": 1,
     "tracks": [
       {"name":         "Daytona Milton Keynes",
        "centroid":     [lat, lon],              # detection anchor (trace bbox centre)
        "bbox":         [min_lat, min_lon, max_lat, max_lon] | null,  # rough extent (optional)
        "start":        [[lat, lon], [lat, lon]],          # start/finish line
        "sectors":      [[[lat, lon], [lat, lon]], ...]},  # 0+ sector lines
       ...]}

Float round-trip: json writes floats with ``repr`` (shortest EXACT double string), so
save->load returns bit-identical endpoints.
"""

from __future__ import annotations

import errno
import logging
import math
import os
import shutil

from . import _jsonstore, app_support

_log = logging.getLogger(__name__)

VERSION = 1

_FILENAME = "tracks.json"

# Match a trace to a track when its centroid is within this many metres of the entry's detection
# centroid (generous — GPS centroids drift with how much of an out-lap is kept). Shared with the
# old hardcoded radius so detection behaviour is unchanged for the seed entry.
DETECT_RADIUS_M = 1500.0
EARTH_RADIUS_M = 6_371_000.0

# Built-in seed: the measured Daytona MK line (was hardcoded in tracks.REGISTRY). Its start
# endpoints are byte-identical to the old entry, so MK timing does not regress. No sectors / bbox
# in the seed (the old entry had neither) — detection is centroid-only, exactly as before.
#
# Sandown Park (Q2, 2026-09-23) is the owner's own saved entry, copied field for field and bit for
# bit: name, detection centroid, bbox, start/finish line and its (empty) sector list — the five
# fields every entry carries, read once from his tracks.json with his permission and nothing else
# of that file. Until it shipped, a fresh install (and every jailed test) auto-fitted a start line
# at Sandown while his app used this one, so every published Sandown figure was measured on a line
# he never sees, and his two Sandown sessions' auto-fitted lines sat ~10 m apart, which kept the
# focus list from comparing them at all. It is a public circuit. Every Sandown recording the owner
# has is driven CLOCKWISE (Daytona MK anticlockwise); nothing in detection or lap timing reads the
# direction — detection is a centroid distance and a line crossing is sign-symmetric — and
# tests/test_track_db.py drives the same line both ways round to hold that. His saved copy keeps
# overriding it by NAME (`all_tracks`), so his app shows one "Sandown Park" and times it on his line
# either way; with the two identical, the answer is also the same.
# The third seed's name, owned here and read by the generator (studio/dev/make_demo.py).
DEMO_TRACK_NAME = "Synthetic demo circuit"
SEED: list[dict] = [
    {
        "name": "Daytona Milton Keynes",
        "centroid": [52.0403, -0.7847],
        "bbox": None,
        "start": [[52.04031, -0.78487], [52.04020, -0.78460]],
        "sectors": [],
    },
    {
        "name": "Sandown Park",
        "centroid": [51.37603659615385, -0.36095558076923084],
        "bbox": [51.37544968461538, -0.3623875461538462, 51.376623507692315, -0.35952361538461547],
        "start": [[51.37617427563954, -0.3616823772388991], [51.376337128483875, -0.3617820116787019]],
        "sectors": [],
    },
    # The `--demo` recording's circuit (studio/dev/make_demo.py): FICTIONAL, generated, placed in the
    # open Atlantic ~700 km north of the Azores, where no real circuit can sit inside DETECT_RADIUS_M.
    # A built-in so the demo opens with VERIFIED timing on a line square across the middle of its main
    # straight — not the unknown-track heuristic's provisional line (which, until X1, sat at the
    # peak-speed point, where laps start braking). Every field is `make_demo.track_entry()`, and
    # tests/test_demo_session.py holds the two equal, so this line cannot drift from the circuit it
    # times.
    {
        "name": DEMO_TRACK_NAME,
        "centroid": [45.9989659, -30.9991256],
        "bbox": [45.9979319, -31.0014026, 46.0, -30.9968485],
        "start": [[45.9998111, -30.9985263], [46.0000806, -30.9985057]],
        "sectors": [],
    },
]


class TrackNameTaken(ValueError):
    """Raised by ``save_track`` when the entry would OVERWRITE a known track of the same NAME
    anchored somewhere ELSE — one circuit's stored start/sector lines destroyed by another's,
    with nothing on screen to say so. Carries the stored entry (``existing``) and the distance
    between the two anchors (``distance_m``) so the caller can NAME what it is about to replace
    and ask first (see ``replaces``); pass ``replace=True`` once the user has confirmed.

    A ValueError subclass on purpose: every caller of the track DB already guards it against
    ValueError (a rejected entry), so an unaware one refuses the write and reports instead of
    silently destroying the other track."""

    def __init__(self, existing: dict, distance_m: float):
        self.existing = existing
        self.distance_m = float(distance_m)
        # Reads as a status line too: the message reaches the user verbatim through the app's
        # existing `except (OSError, ValueError)` guard, so it names the conflict and one action a
        # caller that has NOT yet grown a confirm can actually offer.
        super().__init__(
            f"a different circuit is already saved as {existing['name']!r} "
            f"({distance_m / 1000:.1f} km away) — save this one under another name")


class TrackNameInUse(ValueError):
    """Raised by ``rename_track`` when the NEW name already names a saved circuit.

    DIFFERENT RULE FROM ``TrackNameTaken``, on purpose. That one is about re-saving a recording's
    lines under a name anchored somewhere else, and it deliberately allows the same-place case (that
    is the documented refine flow). A RENAME onto an existing name is refused at ANY distance: the
    merged view (``all_tracks``) is keyed by name, so two entries sharing one means the second
    silently swallows the first, and renaming is never the gesture that should merge two circuits.

    A ValueError subclass for the same reason ``TrackNameTaken`` is: every caller of this module
    already guards ValueError, so an unaware one refuses the write and reports instead."""

    def __init__(self, name: str):
        self.name = str(name)
        super().__init__(f"a track called {self.name!r} is already saved — pick another name")


class BuiltInTrack(ValueError):
    """Raised when a rename or delete targets a BUILT-IN (``SEED``) circuit the user's own file does
    not hold a copy of. The seed is layered UNDER the user DB by ``all_tracks``, so editing the user
    file cannot reach it, and doing it anyway gives a silently wrong answer either way:

      * a DELETE would drop nothing, report success, and the circuit would be back on next launch;
      * a RENAME would write a SECOND entry at the same anchor under the new name while the built-in
        kept the old one — two circuits for one place, detection choosing between them by distance.

    So the act is refused and named instead. Refining a built-in (``Save as track…`` at that
    location) creates a user entry that CAN be deleted; deleting THAT one reverts to the shipped
    line rather than removing the circuit — see ``reverts_to_builtin``. It cannot be RENAMED either:
    the refined entry would move to the new name and the seed would come back under the old one, the
    same two circuits for one place (Q2 — the owner's saved "Sandown Park" became exactly such a
    refined built-in the day Sandown Park shipped, so the fork was one Rename… away)."""

    def __init__(self, name: str, act: str = "renamed or deleted"):
        self.name = str(name)
        super().__init__(
            f"{self.name!r} is one of Pacer's built-in tracks, so it cannot be {act}")


def _app_support_dir() -> str:
    """macOS app-support dir for pacer (the single seam tests monkeypatch so the suite never
    touches the real DB). Same location/idiom as ``library._app_support_dir``, resolved through
    ``app_support.resolve``."""
    return app_support.resolve()


def db_path() -> str:
    """Absolute path to the track DB (``<app-support>/pacer/tracks.json``). Resolves the
    app-support dir through ``_app_support_dir`` so a patched seam is honoured. Does NOT create
    the directory — that happens lazily on the first ``save``."""
    return os.path.join(_app_support_dir(), _FILENAME)


def empty_db() -> dict:
    """A fresh, valid, empty DB — the safe default a FILE-level corruption falls back to (the seed
    is layered on top by ``detect``, NOT stored here, so a user's file only ever holds user
    tracks). A read fallback only: ``save`` backs the unreadable file up before this empty view
    could ever overwrite it."""
    return {"version": VERSION, "tracks": []}


def equirect_metres(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Equirectangular metres between two lat/lon points (accurate over a few km). The single
    distance helper detection uses; matches the old tracks._equirect_metres exactly."""
    lat0 = math.radians((lat1 + lat2) / 2)
    dx = math.radians(lon2 - lon1) * math.cos(lat0) * EARTH_RADIUS_M
    dy = math.radians(lat2 - lat1) * EARTH_RADIUS_M
    return math.hypot(dx, dy)


def _valid_line(line) -> bool:
    """True iff `line` is [[lat, lon], [lat, lon]] with four finite in-range numbers. Same rule
    as the sidecar's _valid_line — a timing line is the same shape in both stores."""
    if not isinstance(line, (list, tuple)) or len(line) != 2:
        return False
    for pt in line:
        if not isinstance(pt, (list, tuple)) or len(pt) != 2:
            return False
        for v in pt:
            # bool is an int subclass — reject it explicitly (true/false isn't a coordinate).
            if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
                return False
        lat, lon = pt
        if not (-90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0):
            return False
    return True


def _valid_latlon(pt) -> bool:
    """True iff `pt` is a finite, in-range [lat, lon] pair (the centroid)."""
    if not isinstance(pt, (list, tuple)) or len(pt) != 2:
        return False
    for v in pt:
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
            return False
    lat, lon = pt
    return -90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0


def _valid_bbox(bbox) -> bool:
    """True iff `bbox` is null or [min_lat, min_lon, max_lat, max_lon] with finite in-range
    numbers and min<=max on each axis."""
    if bbox is None:
        return True
    if not isinstance(bbox, (list, tuple)) or len(bbox) != 4:
        return False
    for v in bbox:
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
            return False
    min_lat, min_lon, max_lat, max_lon = bbox
    if not (-90.0 <= min_lat <= max_lat <= 90.0):
        return False
    return -180.0 <= min_lon <= max_lon <= 180.0


def _valid_entry(e) -> bool:
    """True iff `e` is a structurally valid track entry; load() drops invalid rows (keeps the
    rest), the same entry-tolerant self-heal the library uses."""
    if not isinstance(e, dict):
        return False
    name = e.get("name")
    if not isinstance(name, str) or not name:
        return False
    if not _valid_latlon(e.get("centroid")):
        return False
    if not _valid_bbox(e.get("bbox")):
        return False
    if not _valid_line(e.get("start")):
        return False
    sectors = e.get("sectors", [])
    return isinstance(sectors, list) and all(_valid_line(s) for s in sectors)


def _norm_line(line) -> list[list[float]]:
    return [[float(line[0][0]), float(line[0][1])], [float(line[1][0]), float(line[1][1])]]


def _norm_entry(e: dict) -> dict:
    """Canonicalize a validated entry to the stored shape + key order."""
    bbox = e.get("bbox")
    return {
        "name": str(e["name"]),
        "centroid": [float(e["centroid"][0]), float(e["centroid"][1])],
        "bbox": None if bbox is None else [float(v) for v in bbox],
        "start": _norm_line(e["start"]),
        "sectors": [_norm_line(s) for s in e.get("sectors", [])],
    }


def _schema_version(data: dict) -> int | None:
    """The file's ``version`` when it is a real schema number (a plain int), else None. A missing
    or non-int version is untrustworthy SHAPE, not a version, so the caller treats it as
    corruption; bool is an int subclass and is rejected explicitly."""
    v = data.get("version")
    if isinstance(v, bool) or not isinstance(v, int):
        return None
    return v


def load(path: str | None = None) -> dict:
    """Load + validate the track DB, returning the normalized dict. NEVER discards a circuit it
    can still read:

      * a ``version`` that is not this build's is read BEST-EFFORT (every entry that still
        validates is kept, unknown fields ignored) rather than treated as corruption — a DB
        written by a newer build survives a downgrade instead of coming back empty. ``save``
        copies the file to ``<path>.bak`` before re-stamping it to this build's VERSION, and a
        real schema bump adds its forward transform here (a version bump must MIGRATE, never
        wipe — the rule ``library`` already states);
      * a single malformed entry is dropped (count logged), the rest kept.

    Only genuine FILE-level corruption (absent / unreadable / not JSON / not a dict / missing or
    non-int ``version`` / non-list ``tracks``) -> ``empty_db()`` — and even then the original
    bytes are copied to ``<path>.bak`` before any write replaces them, so an empty read can no
    longer become permanent loss. `path` defaults to ``db_path()``."""
    if path is None:
        path = db_path()
    ok, data = _jsonstore.read_object(path)
    if not ok or data is None:
        return empty_db()
    version = _schema_version(data)
    if version is None:
        _jsonstore.report_unreadable(path, f"version {data.get('version')!r} is not a schema number")
        return empty_db()
    if version != VERSION:
        _log.warning("track_db: %s is schema version %d, not this build's %d — reading it "
                     "best-effort; save() backs it up before re-stamping it",
                     path, version, VERSION)
    raw = data.get("tracks")
    if not isinstance(raw, list):
        _jsonstore.report_unreadable(path, "its tracks are not a list")
        return empty_db()
    tracks = [e for e in raw if _valid_entry(e)]
    dropped = len(raw) - len(tracks)
    if dropped:
        # A later save rewrites only the survivors, healing the file — with the original kept as
        # a .bak first (_backup_unsafe), so the dropped row is recoverable rather than gone.
        _log.warning("track_db: dropped %d malformed track%s of %d from %s (the original is "
                     "copied to %s.bak before the next save rewrites it)",
                     dropped, "" if dropped == 1 else "s", len(raw), path,
                     os.path.basename(path))
    return {"version": VERSION, "tracks": [_norm_entry(e) for e in tracks]}


def unreadable(path: str | None = None) -> bool:
    """True when a track DB FILE EXISTS and this build cannot read a single circuit out of it — the
    three file-level shapes ``load`` answers with ``empty_db()``: it does not parse to a JSON
    object, its ``version`` is missing / not an int, or ``tracks`` is not a list.

    DELIBERATELY NARROWER than ``_lossy_to_overwrite``: a DB with one malformed entry among five
    good ones is not unreadable, it is repaired-on-read, and telling the user "your saved tracks
    couldn't be read" there would be false. Absent is False for the same reason absent is silent for
    a sidecar — a user with no saved circuits has nothing wrong.

    Exists because the silence was total: a corrupt tracks.json made every recording open as
    "unknown track — start/finish line was auto-fitted", indistinguishable from a genuinely new
    circuit, with nothing on screen naming the file (QA D2-16). Reading it is the caller's job (see
    StudioWindow._session_notice), so this stays a pure question with no Qt in it. `path` defaults
    to ``db_path()``."""
    if path is None:
        path = db_path()
    if not os.path.exists(path):
        return False
    ok, data = _jsonstore.read_object(path)
    if not ok or data is None:
        return True
    if _schema_version(data) is None:
        return True
    return not isinstance(data.get("tracks"), list)


def _lossy_to_overwrite(path: str) -> bool:
    """True when rewriting `path` from ``load(path)``'s view would LOSE something the file holds —
    the one condition that earns a ``.bak``. False for a healthy file that round-trips, so the
    ordinary save never churns a backup.

    Lossy in exactly the shapes that destroyed circuits in the field:
      * the file does not parse to a JSON object, its ``version`` is missing / not an int, or
        ``tracks`` is not a list — ``load`` returns ``empty_db()``, so the save writes an EMPTY DB
        over every circuit the file held;
      * ``version`` is not this build's — ``load`` reads it best-effort and the save re-stamps it,
        dropping any field this build does not know;
      * one or more entries fail validation — ``load`` keeps the rest and the save persists only
        the survivors. Healing the file is defensible; doing it without keeping the original
        is not."""
    ok, data = _jsonstore.read_object(path)
    if not ok or data is None:
        return True
    if _schema_version(data) != VERSION:
        return True
    raw = data.get("tracks")
    if not isinstance(raw, list):
        return True
    return not all(_valid_entry(e) for e in raw)


def backup_pending(path: str | None = None) -> str | None:
    """The copy the next ``save`` would leave behind (``<path>.bak``, or a ``<path>.damaged*.bak``
    slot when no circuit can be read: ``_backup_unsafe``), or None when the stored DB
    round-trips cleanly. The pre-save question — the same idiom as ``replaces`` — of which copy
    a save is about to write. `path` defaults to ``db_path()``.

    A ``.bak`` nobody is told about is only half a rescue: it makes the loss RECOVERABLE, not
    VISIBLE. The app tells the user from what the save really did (``save_track``'s `rescued`,
    which also knows whether an earlier copy was displaced), not from this prediction; ``save``
    writes the copy either way, and refuses to write when it cannot."""
    if path is None:
        path = db_path()
    if not os.path.exists(path) or not _lossy_to_overwrite(path):
        return None
    # The file save will really write: a DB with no readable circuit goes to its own damaged slot.
    # (No damaged slot writable: keep_damaged falls back to .bak, so that is what is named.)
    return (_jsonstore.damaged_target(path) if unreadable(path) else None) or backup_path(path)


def backup_path(path: str | None = None) -> str:
    """Absolute path of the DB's backup sidecar (``tracks.json.bak``) — the slot ``restore``
    reads and every backup here writes, except a damaged file's own copy (``_backup_unsafe``). `path`
    defaults to ``db_path()``. Same shape as ``library.backup_path`` /
    ``session_record.backup_path``."""
    if path is None:
        path = db_path()
    return path + ".bak"


#: The store as a sentence about a refused act names it (`_jsonstore.BackupFailed`).
NOUN = "your saved tracks"


def _where(path: str) -> str:
    """`path` as a refusal names it: the file, then its folder with the home folder written as
    ``~`` — the form the app's other store messages use ("~/Library/Application Support/pacer")."""
    folder = os.path.dirname(os.path.abspath(path))
    home = os.path.expanduser("~")
    if folder == home or folder.startswith(home + os.sep):
        folder = "~" + folder[len(home):]
    return f"{os.path.basename(path)} in {folder}"


def _way_out(exc: OSError) -> str:
    """What the user can do about the copy that failed, from why it failed."""
    if isinstance(exc, shutil.SameFileError):
        return ("That file is another name for the saved-tracks file itself: move it out of "
                "that folder and try again.")
    if exc.errno in (errno.EACCES, errno.EPERM, errno.EROFS):
        return "Make that file writable, or move it out of that folder, and try again."
    if exc.errno in (errno.ENOSPC, errno.EDQUOT):
        return "Free some disk space and try again."
    if exc.errno == errno.EISDIR:
        return "A folder has that name: move it out of the way and try again."
    return "Try again once that file can be written."


def _refusal(exc: OSError, slot: str, action: str, done: str,
             why: str) -> _jsonstore.BackupFailed:
    """The `BackupFailed` for a copy that could not be written: its sentence names the file that
    failed and its folder (`exc.filename` when the writer names it, else `slot`), the system's
    reason, what was NOT done (`done`), why the copy is taken (`why`) and the way out — the words
    every surface shows, the manager's failure box and Save as track's alike (wave 45 review: "…a
    copy of it could not be made first" named no file, so a locked ``.bak`` refused every save
    with nothing on screen saying which file to fix)."""
    failed = exc.filename if isinstance(getattr(exc, "filename", None), str) else slot
    sentence = (f"{_where(failed)} could not be written ({_jsonstore.reason_of(exc)}), so "
                f"{done}: {why}. {_way_out(exc)}")
    return _jsonstore.BackupFailed(exc, slot, NOUN, action, sentence)


def _copy_first(src: str, dst: str, what: str, action: str, done: str, why: str) -> None:
    """``_jsonstore.back_up`` with the words above: copy `src` to `dst` through the shared writer,
    or raise the refusal and leave both as they were."""
    try:
        _jsonstore.copy_file(src, dst)
    except OSError as exc:
        _log.warning("track_db: could not back up %s (%r); not going ahead", what, exc)
        raise _refusal(exc, dst, action, done, why) from exc
    _log.warning("track_db: backed up %s to %s", what, os.path.basename(dst))


#: Why a delete or a rename copies the file first, as its refusal says it.
_UNDO = "Pacer copies your saved tracks there first, so Restore… can undo it"


def _copy_to_backup(path: str, what: str, action: str, done: str,
                    why: str = _UNDO) -> _jsonstore.Kept:
    """Copy `path` to its ``.bak`` sidecar before an act that cannot be undone without it, and
    say where it went and whether it displaced an earlier copy there.

    Shared by all three reasons a backup is taken here — an un-round-trippable file about to be
    overwritten (``_backup_unsafe``), a DELETE and a RENAME — so all three land in the same slot
    with the same guarantees: the bytes, mode and mtime ``shutil.copy2`` gave, one slot overwritten
    rather than accumulating. Mirrors ``library._copy_to_backup``.

    IT RAISES ``_jsonstore.BackupFailed`` WHEN THE COPY CANNOT BE WRITTEN, and the act stops there
    (wave 45, as #837 did for the Library). It used to log and let the act go ahead, with the copy
    written in place: measured with the disk filling part-way, the ``.bak`` (the copy an earlier
    delete left, Restore…'s only source) became a 16-byte stump and the delete or rename still
    went ahead — and a read-only ``.bak`` was left as it was while the circuit was deleted, so
    Restore… brought back the OLDER list without it. A ``.bak`` the user locked (0444) is refused
    even for a healthy store, as the Library's is (#837); the refusal names it and how to free it.
    ``_jsonstore.copy_file`` keeps the old copy whole unless the new one is complete."""
    bak = backup_path(path)
    displaced = _jsonstore.displaces(path, bak)
    _copy_first(path, bak, what, action, done, why)
    return _jsonstore.Kept(bak, displaced)


def _backup_unsafe(path: str) -> _jsonstore.Kept | None:
    """Before ``save`` OVERWRITES an on-disk DB this build could not round-trip in full, copy it
    aside (``<path>.bak``, or a damaged slot when it is ``unreadable``, falling back to ``.bak``
    when no slot can be written) so a save never drops the circuits with no copy; returns where
    the copy went and whether it displaced an earlier one (``_jsonstore.Kept``), or None when
    the file needs none. Mirrors ``library._backup_unsafe``, which the session index has had since
    PR #55 — the track DB shipped without it, and one ordinary Save-as-track over a half-written
    file destroyed three circuits' start/finish lines with no copy and no warning.

    IT BLOCKS THE WRITE WHEN NO COPY CAN BE MADE (``_jsonstore.BackupFailed``), damaged or not —
    stricter than the Library, whose damaged copy stays best-effort: the save writes this build's
    view over every circuit it could not read, so with no copy those bytes would be in no file
    while the warning said they were kept. (``restore`` alone does not need it: its ``.swap``
    already holds the same bytes — ``save(copy_required=False)``.) The ``.bak`` is overwritten
    each time, so it mirrors the last replaced-yet-unreadable file rather than accumulating — and a
    healthy file never touches it, so the copy of a bad file survives every later save."""
    if not os.path.exists(path) or not _lossy_to_overwrite(path):
        return None
    name = os.path.basename(path)
    done = "the track was not saved"
    if unreadable(path):
        # Not one circuit readable: its own slot, never the .bak a delete/rename filled and
        # Restore… reads. A newer file or one bad entry is good bytes and stays restorable there.
        try:
            return _jsonstore.keep_damaged(path, "track_db", required=True)
        except OSError as exc:
            raise _refusal(exc, backup_path(path), "saved", done,
                           f"{name} could not be read, and Pacer copies it there before saving "
                           "over it") from exc
    return _copy_to_backup(path, f"{name} (could not be read in full)", "saved", done,
                           f"{name} could not be read in full, and Pacer copies it there before "
                           "saving over it")


def rescue_words(kept: _jsonstore.Kept) -> str:
    """What the rescue warning says about the copy a save kept (`kept`, from ``save_track``'s
    `rescued`) — true in every case the slot policy produces. "Nothing was thrown away" only when
    nothing was: the fourth damaged file replaces the third slot's copy, and a fallback or a
    partly readable file replaces what ``tracks.json.bak`` held. Older copies are named only as
    many as there are (`Kept.older`: a folder or an unreadable file in an earlier slot is not a
    copy). It says an earlier COPY was replaced, not what was in it: a ``.bak`` replaced after a
    delete held the deleted circuit, and these words do not say that circuit is gone."""
    if not kept.displaced:
        return ("Nothing was thrown away: the file as it was before this save is kept beside "
                "it.")
    said = ("The file as it was before this save is kept beside it, and the earlier copy in "
            "that file was replaced by this one")
    if kept.older >= 2:
        return said + "; the two oldest copies are kept."
    if kept.older == 1:
        return said + "; the older copy is kept."
    return said + "."


def save(db: dict, path: str | None = None, *,
         copy_required: bool = True) -> _jsonstore.Kept | None:
    """Write the DB atomically (a unique temp file + ``os.replace``, ``_jsonstore.write_json``)
    under the store lock, so neither a crash nor a second writer can leave a truncated or
    interleaved DB. Creates the app-support dir if missing. `path` defaults to ``db_path()``.
    Raises OSError on an unwritable destination.

    DATA-SAFETY: before overwriting an existing file this build could not round-trip (unreadable,
    a different schema version, or holding an entry that failed validation), the original is first
    copied to a ``tracks.json.bak`` sidecar (``_backup_unsafe``) — so no ordinary Save-as-track
    can destroy circuits it never managed to read; when that copy cannot be made the save is
    refused (``_jsonstore.BackupFailed``) and the file is left as it was. Returns the copy it kept
    (``_jsonstore.Kept``: where, and whether it displaced an earlier one), or None when the file
    needed none — what the app tells the user from.

    `copy_required` False: the caller already holds a whole copy of the file it replaces
    (``restore``'s ``.swap``), so this copy is best-effort, as every save's was before wave 45 —
    a restore, the way OUT of a damaged store, must not be refused for a second copy of bytes it
    has already kept (wave 45 review: a partly readable store with a locked ``.bak``)."""
    if path is None:
        path = db_path()
    os.makedirs(os.path.dirname(path), exist_ok=True)
    out = {"version": VERSION, "tracks": [_norm_entry(e) for e in db.get("tracks", [])]}
    with _jsonstore.locked(path):
        try:
            kept = _backup_unsafe(path)
        except _jsonstore.BackupFailed as exc:
            if copy_required:
                raise
            _log.warning("track_db: no second copy (%s); the caller's copy holds these bytes",
                         exc.reason)
            kept = None
        _jsonstore.write_json(path, out)
    return kept


def upsert(db: dict, entry: dict) -> dict:
    """Insert `entry`, or REPLACE the existing track with the same NAME (the no-duplicate rule).
    Mutates and returns `db`. A replacement keeps the entry's POSITION; a new name appends.
    `entry` must be a valid entry dict; it is normalized on store."""
    norm = _norm_entry(entry)
    tracks = db.setdefault("tracks", [])
    for i, e in enumerate(tracks):
        if e.get("name") == norm["name"]:
            tracks[i] = norm
            return db
    tracks.append(norm)
    return db


def is_builtin(name: str) -> bool:
    """True when `name` is one of the built-in ``SEED`` circuits — the ones that ship with the app
    and are layered UNDER the user's own file by ``all_tracks``."""
    return any(e["name"] == name for e in SEED)


def is_demo_only(name: str) -> bool:
    """True for the one built-in that exists only for ``--demo``: the fictional circuit, which no
    real recording can be detected on (nothing real sits within DETECT_RADIUS_M of the open
    Atlantic). It stays in ``all_tracks`` and ``detect`` like any built-in, so the demo still opens
    with verified timing; only the saved-tracks LIST leaves it out while the demo is not the open
    session and the user holds no refined copy (``LibraryController._track_rows``)."""
    return name == DEMO_TRACK_NAME


def user_names(path: str | None = None) -> list[str]:
    """The circuit names the USER's own file holds, in stored order. Deliberately NOT the merged
    view: the seed is not in that file, so this is what a rename or a delete can actually reach."""
    return [e["name"] for e in load(path).get("tracks", [])]


def reverts_to_builtin(name: str, path: str | None = None) -> dict | None:
    """The SEED entry that would come BACK if the user's `name` entry were deleted, or None when a
    delete simply removes the circuit.

    The ask-before question a confirm uses — the same idiom as ``replaces`` and ``backup_pending`` —
    so "the circuit is gone" and "your refinements are gone and the shipped line is back" are not
    reported to the user as the same act."""
    if not is_builtin(name) or name not in user_names(path):
        return None
    return next(_norm_entry(e) for e in SEED if e["name"] == name)


def remove(db: dict, name: str) -> bool:
    """Drop the track called `name` from `db` (mutates the tracks list); True if one was removed.
    The pure half — ``remove_track`` owns the guards, the backup and the write. Mirrors
    ``library.remove``."""
    tracks = db.setdefault("tracks", [])
    for i, e in enumerate(tracks):
        if e.get("name") == name:
            del tracks[i]
            return True
    return False


def remove_track(name: str, path: str | None = None) -> dict:
    """Delete the saved circuit `name`, KEEPING A COPY, and return the new DB.

    A saved circuit is DURABLE HISTORY — a start/finish line the user placed by hand that every
    future recording at that location inherits — so this is the most destructive act this store
    offers, and it takes the precaution its two peer stores take for theirs (``library.clear``,
    ``session_record.remove_and_save``): the file is copied to ``tracks.json.bak`` FIRST, and
    ``restore`` puts it back as a reversible swap.

    REFUSES (``BuiltInTrack``) to "delete" a built-in the user file does not hold — that would drop
    nothing, report success, and the circuit would be back on the next launch.

    WHAT IT DOES NOT TOUCH, DELIBERATELY: the recordings. The library index keys a circuit's
    personal-best history by track NAME, and every analysed session keeps the name it was driven
    under, so deleting a circuit removes future AUTO-DETECTION and nothing else. No library row, no
    focus list, no session record and no file beside the user's footage is read or written here — a
    dangling name is not a dangling pointer, because every one of those stores matches on the string
    it already holds rather than looking the circuit up here. A no-op delete (no such track) writes
    nothing and takes no backup, so browsing cannot churn the one backup slot out from under a copy
    that matters. Raises OSError on an unwritable destination."""
    if path is None:
        path = db_path()
    with _jsonstore.locked(path):
        if is_builtin(name) and name not in user_names(path):
            raise BuiltInTrack(name)
        db = load(path)
        if not remove(db, name):
            return db
        if os.path.exists(path):
            # Raises BackupFailed when the copy cannot be written: nothing is deleted.
            _copy_to_backup(path, "the track database before deleting a circuit", "deleted",
                            "nothing was deleted")
        save(db, path)
    return db


def rename(db: dict, old: str, new: str) -> bool:
    """Rename the track `old` to `new` in `db`, keeping its POSITION, its lines and its anchor
    (mutates); True if one was renamed. The pure half — ``rename_track`` owns the guards, the backup
    and the write."""
    for e in db.setdefault("tracks", []):
        if e.get("name") == old:
            e["name"] = str(new)
            return True
    return False


def rename_track(old: str, new: str, path: str | None = None) -> dict:
    """Rename the saved circuit `old` to `new`, KEEPING A COPY, and return the new DB. The start
    line, the sector lines and the detection anchor are untouched — only the name moves.

    REFUSES, with a ValueError every caller already guards, rather than writing a wrong answer:

      * a BLANK name — ``_valid_entry`` rejects an empty name, so writing one would make the circuit
        VANISH the next time the file is read;
      * a name ALREADY IN USE (``TrackNameInUse``) — the merged view is name-keyed, so the renamed
        entry would silently swallow the circuit already standing there;
      * a BUILT-IN (``BuiltInTrack``), whether or not the user file holds a refined copy of it — the
        seed would keep, or get back, the old name while this write left a second circuit at the
        same anchor;
      * a circuit that is NOT THERE — renaming an absent track would invent one.

    THE NAME IS AN IDENTITY KEY ELSEWHERE, AND THIS FUNCTION DOES NOT OWN THOSE STORES. The library
    index (personal-best history), the per-track focus list and the session record's provenance
    stamp all match a circuit by NAME, so a rename that moved only this file would split a circuit's
    history in two the moment the next recording auto-detected the new name — past sessions under
    the old name, future ones under the new, neither complete. Each of those stores has its own
    ``rename_track``; the app composes the four into one gesture
    (``LibraryController._rename_track``), the same way it composes "forget this recording" across the index, the sidecar, the record and
    the marks."""
    if path is None:
        path = db_path()
    new = (new or "").strip()
    if not new:
        raise ValueError("a track name cannot be blank")
    old = str(old)
    if new == old:
        return load(path)
    if is_builtin(old):
        raise BuiltInTrack(old, "renamed")
    with _jsonstore.locked(path):
        if any(e["name"] == new for e in all_tracks(path)):
            raise TrackNameInUse(new)
        db = load(path)
        if not rename(db, old, new):
            raise ValueError(f"no saved track called {old!r}")
        if os.path.exists(path):
            # Raises BackupFailed when the copy cannot be written: nothing is renamed.
            _copy_to_backup(path, "the track database before renaming a circuit", "renamed",
                            "nothing was renamed")
        save(db, path)
    return db


def backup_summary(path: str | None = None) -> dict | None:
    """What the ``.bak`` sidecar holds, or None when there is nothing worth restoring (no backup, an
    unreadable one, or one with zero circuits)::

        {"path": <the .bak path>, "tracks": <int >= 1>, "mtime": <float POSIX seconds | None>}

    The read half of the backup slot: a caller shows this in its confirm so the user sees BOTH sides
    of a restore before it happens. Kept format-free (a raw mtime, not a date string) so this module
    stays display-agnostic — the same shape ``library.backup_summary`` returns."""
    bak = backup_path(path)
    if not os.path.exists(bak):
        return None
    tracks = load(bak).get("tracks", [])
    if not tracks:
        return None
    try:
        mtime = os.path.getmtime(bak)
    except OSError:
        mtime = None
    return {"path": bak, "tracks": len(tracks), "mtime": mtime}


def restore(path: str | None = None) -> dict:
    """Put the ``.bak`` backup back as the live track DB, and return the result.

    A restore is a SWAP: the DB it replaces becomes the new ``.bak``, so restoring is itself
    reversible and a restore fired at the wrong moment can be taken back exactly the way it was
    made. REFUSES to act — returns the current DB unchanged — when the backup is missing, unreadable
    or holds no circuits: replacing a live DB with nothing would be the very data loss this exists
    to undo. `path` defaults to ``db_path()``; raises OSError on an unwritable destination.

    THE COPY OF THE LIST IT REPLACES IS TAKEN FIRST, AND A RESTORE WHOSE COPY FAILS DOES NOT
    HAPPEN (``_jsonstore.BackupFailed``, wave 45). It used to be best-effort and in place: with the
    disk filling part-way a ``.swap`` stump was left beside the store and the restore went ahead,
    so the list it replaced was in no file. Only the final move of the ``.swap`` into ``.bak`` is
    still best-effort (it allocates nothing; a failure logs and leaves the copy in ``.swap``).
    Mirrors ``library.restore`` / ``session_record.restore``."""
    if path is None:
        path = db_path()
    with _jsonstore.locked(path):
        db = load(backup_path(path))
        if not db["tracks"]:
            return load(path)
        swap = path + ".swap"
        kept = False
        if os.path.exists(path):
            _copy_first(path, swap, "the track database before restoring", "restored",
                        "nothing was restored", "Pacer keeps the list it replaces there first, so "
                        "Restore… can swap back")
            kept = True
        try:
            # The .swap IS the copy of the list being replaced: no second one is required.
            save(db, path, copy_required=not kept)
        except BaseException:
            if kept:                   # the store is as it was: its copy is not needed
                _jsonstore.remove_quietly(swap, "track_db")
            raise
        if kept:
            try:
                os.replace(swap, backup_path(path))
            except OSError as exc:
                _log.warning("track_db: restored the DB but could not swap the backup (%r)", exc)
        return load(path)


def renamed_between(before: dict, after: dict) -> tuple[str, str] | None:
    """``(old, new)`` when `after` differs from `before` by ONE circuit's name and nothing else,
    else None. The identity is the one ``rename`` keeps: the same POSITION in the user file with
    the same lines and anchor. A restore that is a rename's inverse is told apart this way, so the
    app can re-key the stores that file history by name (``LibraryController._rekey_track``);
    any other difference — a circuit back from a delete, moved lines — is not a rename."""
    a, b = before.get("tracks", []), after.get("tracks", [])
    if len(a) != len(b):
        return None
    changed = [(x, y) for x, y in zip(a, b, strict=True) if x != y]
    if len(changed) != 1:
        return None
    x, y = changed[0]
    if x["name"] == y["name"] or {**x, "name": ""} != {**y, "name": ""}:
        return None
    return x["name"], y["name"]


def make_entry(name: str, centroid, start, sectors, bbox=None) -> dict:
    """Build a (validated) track entry from a name + detection centroid + lat/lon timing lines
    (the ``Session.timing_lines_latlon`` shape) + an optional bbox. Raises ValueError if the
    inputs don't form a valid entry, so a bad Save-as-track is rejected before it touches disk."""
    entry = {
        "name": name,
        "centroid": list(centroid),
        "bbox": None if bbox is None else list(bbox),
        "start": start,
        "sectors": list(sectors),
    }
    if not _valid_entry(entry):
        raise ValueError("invalid track entry")
    return _norm_entry(entry)


def all_tracks(path: str | None = None) -> list[dict]:
    """Every known track: the built-in SEED with the persisted user DB layered ON TOP (a user
    entry of the same name overrides its seed, so a refined built-in wins). Each is a normalized
    entry dict. This is the merged view detection + the app read from."""
    merged: dict[str, dict] = {}
    for e in SEED:
        merged[e["name"]] = _norm_entry(e)
    for e in load(path).get("tracks", []):
        merged[e["name"]] = e  # already normalized by load()
    return list(merged.values())


def detect(lat: float, lon: float, path: str | None = None, *,
           builtin_only: bool = False) -> dict | None:
    """The known track whose detection centroid is within DETECT_RADIUS_M of (lat, lon), or None;
    the NEAREST if several match. Searches the merged SEED+user view, so a built-in and a
    user-saved track are both auto-detectable. Returns the normalized entry dict (or None).

    `builtin_only` searches the SEED alone, never reading the user's file: the synthetic demo
    (`load.load_recording`), which keeps nothing and so opens on its built-in line every time,
    whatever an earlier version let File ▸ Save as track… write for its circuit."""
    best, best_d = None, DETECT_RADIUS_M
    known = [_norm_entry(e) for e in SEED] if builtin_only else all_tracks(path)
    for e in known:
        clat, clon = e["centroid"]
        d = equirect_metres(lat, lon, clat, clon)
        if d <= best_d:
            best, best_d = e, d
    return best


def _clash(known: list[dict], norm: dict) -> tuple[dict, float] | None:
    """The known track `norm` would DESTROY, paired with the metres between the two anchors: an
    entry of the same NAME anchored further than DETECT_RADIUS_M away. Inside that radius the two
    are the SAME circuit by the app's own detection rule, so re-saving a track to refine its lines
    (the documented Save-as-track flow, built-ins included) is not a clash — only reusing a name
    for a different place is. Names are unique in the merged view, so the first match is the only
    one."""
    for e in known:
        if e.get("name") == norm["name"]:
            d = equirect_metres(norm["centroid"][0], norm["centroid"][1],
                                e["centroid"][0], e["centroid"][1])
            return (e, d) if d > DETECT_RADIUS_M else None
    return None


def replaces(entry: dict, path: str | None = None) -> dict | None:
    """The stored track `entry` would overwrite — a DIFFERENT circuit saved under the same name —
    or None when the save is safe. The question a caller asks BEFORE ``save_track`` so its confirm
    can name the circuit whose lines are about to go (``track_db.replaces(e)`` → the entry dict).
    Searched over the merged SEED+user view, because that view is name-keyed: a user entry
    shadowing a built-in of the same name takes its detection with it."""
    clash = _clash(all_tracks(path), _norm_entry(entry))
    return None if clash is None else clash[0]


def save_track(entry: dict, path: str | None = None, *, replace: bool = False,
               rescued: list | None = None) -> dict:
    """Load the current DB, upsert `entry`, write it back atomically, return the new DB. The one
    call the app's Save-as-track makes. Any OSError from the write propagates to the caller, which
    guards it (a DB write must never disrupt the session — mirror library.upsert_and_save).

    REFUSES, with ``TrackNameTaken``, to overwrite a different circuit stored under the same name
    (see ``_clash``): that write is silent data loss — the other track's start line, its sector
    lines and its GPS anchor, with no undo and no second copy. ``replace=True`` is the confirmed
    path; refining the lines of the track already saved at this location never needs it.

    Where the name clash is REFUSED (the caller can name what is at risk), a DB the build could
    not read is instead written THROUGH — refusing there would leave the user unable to save any
    track at all until they hand-repaired a file the app never shows them. ``save`` keeps their
    original bytes aside instead (a damaged slot or ``tracks.json.bak``) and refuses when it
    cannot. `rescued`: a list the copy it kept is appended to (``_jsonstore.Kept``: where, and
    whether it displaced an earlier copy), so the caller tells the user what really happened. The
    whole load-check-save holds the store lock, so a circuit another writer saves meanwhile is
    neither lost nor silently clashed with."""
    if path is None:
        path = db_path()
    norm = _norm_entry(entry)
    with _jsonstore.locked(path):
        db = load(path)
        if not replace:
            clash = _clash(all_tracks(path), norm)
            if clash is not None:
                raise TrackNameTaken(*clash)
        upsert(db, norm)
        kept = save(db, path)
    if kept is not None and rescued is not None:
        rescued.append(kept)
    return db
