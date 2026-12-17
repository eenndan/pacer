"""GoPro chaptered-recording discovery + the global<->chapter time mapping.

A long GoPro recording is split, at a file-SIZE limit (not at a lap), into a series of
"chapters" that all share one 4-digit RECORDING number and increment a 2-digit CHAPTER
index. They are contiguous in time: chapter k+1's media clock starts exactly where chapter
k's ended. To treat the whole recording as ONE session we

  1. discover the sibling chapters of an opened file (same recording number, same folder,
     ordered ascending by chapter index), and
  2. lay them on ONE global time axis: chapter i covers global [offset_i, offset_i+dur_i),
     where offset_i is the cumulative duration of the chapters before it.

This module is PURE PYTHON and `pacer`-free: it parses filenames, does the offset arithmetic and
(for `is_mp4_container`) reads the first 8 bytes of a file, so it is trivially unit-testable without
a telemetry file. session.py owns the actual telemetry chaining (via the C++
`SequentialGPSSource`); the durations that build the offset table come from the GPMF/media (passed
in by the caller).

GoPro naming (confirmed on disk): ``GX<CC><NNNN>.MP4`` — a 2-letter prefix (GX/GH/GP), then
the 2-digit chapter index ``CC``, then the 4-digit recording number ``NNNN``, then ``.MP4``.
Example recording 0060: ``GX010060.MP4`` (chapter 1), ``GX020060.MP4`` (2), ``GX030060.MP4``
(3). Siblings of one recording share ``NNNN`` and are ordered ascending by ``CC``.
"""

from __future__ import annotations

import os
import re
from collections.abc import Callable, Sequence
from dataclasses import dataclass

from . import media_clock as media_clock_mod

# GX/GH/GP + 2-digit chapter + 4-digit recording + .MP4 (case-insensitive on prefix/ext).
# Anchored to the whole basename so an unrelated file (e.g. "GX0100600.MP4") never matches.
_GOPRO_RE = re.compile(r"^(G[XHLP])(\d{2})(\d{4})\.MP4$", re.IGNORECASE)


@dataclass(frozen=True)
class GoProName:
    """The parsed parts of a GoPro chaptered filename."""

    prefix: str       # "GX" / "GH" / "GP" / "GL" (upper-cased)
    chapter: int      # CC — the 2-digit chapter index (1-based on GoPro)
    recording: int    # NNNN — the 4-digit recording number shared by siblings


def parse_gopro_name(path: str) -> GoProName | None:
    """Parse a GoPro chaptered filename, or None if it isn't one.

    Only the BASENAME matters; any directory is ignored. Robust to the GX/GH/GP/GL prefixes
    and to lowercase ``.mp4``. Returns None for non-GoPro names (e.g. the bundled
    ``hero6.mp4`` sample) so callers fall back to single-file behaviour."""
    base = os.path.basename(path)
    m = _GOPRO_RE.match(base)
    if not m:
        return None
    prefix, cc, nnnn = m.group(1), m.group(2), m.group(3)
    return GoProName(prefix=prefix.upper(), chapter=int(cc), recording=int(nnnn))


def discover_siblings(path: str) -> list[str]:
    """All chapter files of the SAME recording as `path`, in the SAME folder, ordered ascending
    by chapter index. The returned list always INCLUDES `path` itself.

    Grouping rule: same recording number ``NNNN`` AND same prefix as the opened file, in the
    opened file's directory. Different recording numbers are never mixed. A single-chapter
    recording (no siblings on disk) returns just ``[path]`` — so the caller can always chain
    the result and a lone chapter loads exactly as today.

    Returns ``[path]`` unchanged if the name isn't a GoPro chaptered name (e.g. the sample
    clip), so this is safe to call on any opened file.

    NAMES ONLY — it does not ask whether a sibling can be OPENED, deliberately. This list is what
    the recording IS: ``sidecar.sidecar_path`` takes ``[0]``'s stem VERBATIM, so dropping an
    unopenable first chapter here would silently re-key the user's hand-placed start/finish line
    onto ``GX02….pacer.json`` and lose it. (The LIBRARY survives either way —
    ``library.fingerprint`` strips the chapter index, which is exactly why a single-chapter and a
    full-chain open share one entry. Both halves are pinned in tests/test_unreadable_chapter.py.)
    Whether a chapter can be READ is a load-time question, answered once by ``split_non_mp4``
    inside ``Session.load``."""
    info = parse_gopro_name(path)
    if info is None:
        return [path]
    folder = os.path.dirname(os.path.abspath(path))
    try:
        entries = os.listdir(folder)
    except OSError:
        return [path]

    siblings: list[tuple[int, str]] = []
    for name in entries:
        sib = parse_gopro_name(name)
        if sib is None:
            continue
        # Same recording AND same prefix (a GH/GP from the same shoot is a different stream).
        if sib.recording == info.recording and sib.prefix == info.prefix:
            siblings.append((sib.chapter, os.path.join(folder, name)))

    if not siblings:  # shouldn't happen (path itself parses), but be defensive
        return [path]
    # Ascending by chapter index; dedupe on the resolved absolute path.
    siblings.sort(key=lambda t: t[0])
    ordered, seen = [], set()
    for _, full in siblings:
        key = os.path.abspath(full)
        if key not in seen:
            seen.add(key)
            ordered.append(full)
    return ordered


# The top-level ISO base-media-format box types an .MP4 may legitimately OPEN with. Every GoPro
# file measured starts `00 00 00 14 'ftyp'`; the rest are the boxes other muxers put first (a
# QuickTime-flavoured file can lead with `wide`/`mdat`, and `free`/`skip`/`junk` are padding).
# The set is deliberately PERMISSIVE: the expensive mistake here is refusing a real chapter, not
# admitting a foreign one — anything admitted still has to survive the GPMF parser.
_ISO_BOX_TYPES = frozenset(
    (b"ftyp", b"moov", b"mdat", b"free", b"skip", b"junk", b"wide", b"pnot", b"uuid"))


# `probe_mp4`'s three answers. THREE, not a bool, and the third is the whole point: "I read this
# file and it is not video" and "I could not read this file" are different facts about the world and
# must lead to opposite behaviour. The first is permanent and local to one file — skip it, name it,
# analyse the rest. The second is temporary and says nothing about the contents (a chmod, a still-
# copying file, an unmounted volume, a path that has moved) — a chapter that might be perfectly
# intact, so it is never called "not video": `Session.load` asks why it cannot be read
# (`unreadable_reason`) and names it with that reason, never with this one. Collapsing them was
# this module's own first bug: an unreadable-but-intact chapter got told its contents "have been
# overwritten", and a moved one was dropped from the analysis in silence.
MP4_CONTAINER = "mp4_container"
MP4_NOT_A_CONTAINER = "not_a_container"
MP4_UNREADABLE = "unreadable"


def probe_mp4(path: str) -> str:
    """Read `path`'s first box header -> `MP4_CONTAINER` / `MP4_NOT_A_CONTAINER` /
    `MP4_UNREADABLE`. A cheap 8-byte read; no decoding, no `pacer`, no media stack.

    This exists because a file can carry a perfectly valid GoPro NAME and not be video at all.
    ``~/Desktop/D24/GX010060.MP4`` on the owner's machine is 2.4 MB of JSON that a dev tool wrote
    over 11.9 GB of footage; it parses as chapter 1 of recording 0060, so ``discover_siblings``
    hands it to every load of that recording and the GPMF parser answers with a bare
    ``RuntimeError: Failed to open file`` that takes the whole 3-chapter session down with it.

    `MP4_UNREADABLE` covers every reason the bytes did not arrive: missing, a directory, no read
    permission, an I/O error, a volume that went away. It is NOT a verdict on the contents.
    `MP4_CONTAINER` is not a claim that the file is a GoPro recording or that it holds telemetry —
    only that it is not junk wearing an .MP4 name. A file too short to hold a box header (a 0-byte
    interrupted copy) reads fine and is `MP4_NOT_A_CONTAINER`."""
    try:
        with open(path, "rb") as f:
            head = f.read(8)
    except OSError:
        return MP4_UNREADABLE
    return (MP4_CONTAINER if len(head) == 8 and head[4:8] in _ISO_BOX_TYPES
            else MP4_NOT_A_CONTAINER)


# WHY a load left a chapter out (`Session.skip_reasons`), one code per fact the app can state about
# THAT file. `split_non_mp4` decides the first; `ingest.chapter_refusal` the rest. They are kept
# apart because each says something different to the user: a file that is not video was replaced
# (no copy fixes it), a chapter whose telemetry the opener refuses is an incomplete copy (a camera
# that died mid-outing leaves its last chapter exactly so) unless it is a complete video with no
# GoPro telemetry in it (an edited or exported copy), a file with no read permission
# is very probably intact footage, and a path with no file was moved or deleted.
SKIP_NOT_VIDEO = "not_video"
SKIP_INCOMPLETE = "incomplete"          # refused by the telemetry opener, and no moov: cut short
SKIP_NO_TELEMETRY = "no_telemetry"      # refused, yet a complete video: no GoPro telemetry in it
SKIP_NO_PERMISSION = "no_permission"
SKIP_GONE = "gone"
SKIP_UNREADABLE = "unreadable"          # any other reason the bytes did not arrive


def unreadable_reason(path: str) -> str | None:
    """Why `path`'s bytes cannot be read — `SKIP_GONE` / `SKIP_NO_PERMISSION` / `SKIP_UNREADABLE`
    — or None when they can. `probe_mp4`'s `MP4_UNREADABLE`, split by the one fact the user can
    act on: whether the file is there at all."""
    try:
        with open(path, "rb"):
            return None
    except FileNotFoundError:
        return SKIP_GONE
    except PermissionError:
        return SKIP_NO_PERMISSION
    except OSError:
        return SKIP_UNREADABLE


def is_mp4_container(path: str) -> bool:
    """`probe_mp4(path) == MP4_CONTAINER` — the yes/no form, for callers that have already ruled
    out the unreadable case (the golden gate, which insists on the one file it was pointed at)."""
    return probe_mp4(path) == MP4_CONTAINER


def split_non_mp4(paths: list[str]) -> tuple[list[str], list[str]]:
    """Partition `paths` into ``(kept, skipped)``, preserving order. `skipped` holds ONLY the paths
    that were successfully READ and proved not to be MP4 containers.

    The ONE place a load decides that a discovered chapter is not video. Callers load `kept` and
    NAME `skipped` (see `skipped_notice`) — a chapter that silently vanishes is the failure mode
    this replaces, not an improvement on it.

    An UNREADABLE path is deliberately KEPT, not skipped here: skipping it would answer "this
    chapter is not video" without having read a byte of it. `Session.load` asks the next question
    of every kept path (`ingest.chapter_refusal`: gone, no permission, or an MP4 whose telemetry the
    opener refuses) and skips those with THAT reason, named in the same notice — so a locked or
    moved chapter is never analysed around in silence, and never called overwritten."""
    kept, skipped = [], []
    for p in paths:
        (skipped if probe_mp4(p) == MP4_NOT_A_CONTAINER else kept).append(p)
    return kept, skipped


# How many skipped files a skip sentence names before it summarises the rest — three basenames is
# about the longest tail the status bar can carry beside the other clauses.
_MAX_NAMED_SKIPS = 3


# Why a chapter was skipped, by `SKIP_*` reason, in the two lengths the app says it: SHORT for the
# status line (which clips: wave 42 measured a 1901 px notice cut at 1440 wide, so the reason there
# is a few words and the consequence comes first), FULL for every surface that does not clip — DATA
# TRUST, the session report, the copied summary — through `unread_parts`.
_WHY_SHORT = {
    SKIP_NOT_VIDEO: "not video",
    SKIP_INCOMPLETE: "incomplete copy",
    SKIP_NO_TELEMETRY: "no GoPro telemetry",
    SKIP_NO_PERMISSION: "no permission to read it",
    SKIP_GONE: "not there any more",
    SKIP_UNREADABLE: "unreadable",
}
# …and the full reason for SEVERAL files sharing it, so two or three read in the plural.
_WHY_SHORT_MANY = {
    SKIP_INCOMPLETE: "incomplete copies",
    SKIP_NO_PERMISSION: "no permission to read them",
}
_WHY_FULL_MANY = {
    SKIP_NOT_VIDEO: "not readable video files",
    SKIP_INCOMPLETE: "their telemetry tracks couldn't be read, so the copies are probably "
                     "incomplete",
    SKIP_NO_TELEMETRY: ("videos with no GoPro telemetry in them, such as edited or exported "
                        "copies"),
    SKIP_NO_PERMISSION: "Pacer has no permission to read them",
    SKIP_GONE: "the files aren't there any more",
    SKIP_UNREADABLE: "they couldn't be read",
}
_WHY_FULL = {
    SKIP_NOT_VIDEO: "not a readable video file",
    SKIP_INCOMPLETE: "its telemetry track couldn't be read, so the copy is probably incomplete",
    SKIP_NO_TELEMETRY: ("a video with no GoPro telemetry in it, such as an edited or exported "
                        "copy"),
    SKIP_NO_PERMISSION: "Pacer has no permission to read it",
    SKIP_GONE: "the file isn't there any more",
    SKIP_UNREADABLE: "it couldn't be read",
}

# Where a skipped chapter sat in the chain the load built (`skip_places`).
PLACE_LEAD, PLACE_GAP, PLACE_TRAIL = "lead", "gap", "trail"


def skip_places(skipped: list[str], loaded: list[str]) -> dict[str, str]:
    """``{skipped path: PLACE_LEAD | PLACE_GAP | PLACE_TRAIL}`` against the chapters the load
    chained (`loaded`, the `ChapterMap`'s paths). A GAP has a loaded chapter of the same recording
    on both sides — the chain jumps across it, as across a chapter missing from the folder; a LEAD
    only after it (the recording starts later), a TRAIL only before it (it ends earlier). A path
    with no chapter number to place, or no loaded chapter of its recording, is left out: nothing is
    claimed about where it sat."""
    nums = [n for n in (_chapter_number(p) for p in loaded or []) if n is not None]
    out: dict[str, str] = {}
    for p in skipped or []:
        me = _chapter_number(p)
        if me is None:
            continue
        mine = [n for key, n in nums if key == me[0]]
        before, after = any(n < me[1] for n in mine), any(n > me[1] for n in mine)
        if before or after:
            out[p] = PLACE_GAP if before and after else PLACE_LEAD if after else PLACE_TRAIL
    return out


def _why(skipped, reasons) -> str:
    """The one `SKIP_*` code the sentence states: the files' own when they share one (a path
    without one is the original case, not video), else the generic one."""
    whys = {(reasons or {}).get(p, SKIP_NOT_VIDEO) for p in skipped}
    return next(iter(whys)) if len(whys) == 1 else SKIP_UNREADABLE


def _shown(names: list[str]) -> str:
    shown = ", ".join(names[:_MAX_NAMED_SKIPS])
    if len(names) > _MAX_NAMED_SKIPS:
        shown += f", +{len(names) - _MAX_NAMED_SKIPS} more"
    return shown


def _loaded_numbers(loaded) -> list[int]:
    return sorted(n for _k, n in filter(None, (_chapter_number(p) for p in loaded or [])))


def unread_numbers(skipped) -> list[int]:
    """The chapter numbers of `skipped`, as the camera counts them, ascending (names without one
    are left out) — what a Library row records of the chapters it could not read."""
    return sorted({n for _k, n in filter(None, (_chapter_number(p) for p in skipped or []))})


def unread_which(numbers) -> str:
    """"chapter 3" / "chapters 1 and 3" for `unread_numbers`."""
    return _numbers([(int(n), "") for n in numbers])


def skipped_notice(skipped: list[str], *, where: str = "", reasons: dict | None = None,
                   loaded: list[str] | None = None, wait: str = "") -> str | None:
    """The status line's clause that a load left a file out, or None when it left none out —
    SHORT and CONSEQUENCE FIRST, because the status bar clips (wave 42: the first version was a
    314-character, 1901 px sentence, and everything from "a lap timed" on — the PB's wait included
    — was cut at 1440 wide). The full sentence lives where nothing clips (`unread_parts`).

    NAMES the files, like the multi-recording drop notice names the recordings it did not open, and
    says WHY in a few words (`reasons`, the load's `SKIP_*` codes). Then, with `loaded` (the
    chapters the load chained), `wait` first — what the user is waiting on, the caller's
    "your PB and focus list wait until …" — then what the skip did to the recording: a chapter
    skipped between two loaded ones makes it jump across it, a first one makes it start later, a
    last one end earlier. Without either, it says the rest was analysed.

    `where` scopes the sentence to a recording other than the one on screen (the cross-recording
    REFERENCE is the only one today). Without it the app would hold a reference to a different
    number of chapters than the user chose and mention it on the console only — the same silence
    this whole notice exists to end, exempted for the one surface every Δ is measured against."""
    names = [os.path.basename(p) for p in skipped]
    if not names:
        return None
    scope = f" from {where}" if where else ""
    subject_name = where or "the recording"
    code = _why(skipped, reasons)
    why = (_WHY_SHORT[code] if len(names) == 1
           else _WHY_SHORT_MANY.get(code, _WHY_SHORT[code]))
    head = (f"Skipped {names[0]}{scope} ({why})" if len(names) == 1
            else f"Skipped {len(names)} files{scope} ({_shown(names)}; {why})")
    placed = set(skip_places(skipped, loaded or []).values())
    nums = _loaded_numbers(loaded)
    effect = ""
    if PLACE_GAP in placed:
        # With a wait ahead of it, the lap it ruins is said on the lap (its ⚠) and in DATA TRUST:
        # the worst clause this can build (three files, the longest reason, a wait) measured
        # 1420 px with it against the 1251 px the bar leaves at 1280 wide.
        it = "it" if len(names) == 1 else "a gap"
        effect = (f"{subject_name} jumps across {it}" if wait
                  else f"{subject_name} jumps across {it}, so a lap timed across the gap is wrong")
    elif PLACE_LEAD in placed and PLACE_TRAIL in placed:
        effect = f"{subject_name} is missing its first and last minutes"
    elif PLACE_LEAD in placed and nums:
        effect = f"{subject_name} starts at chapter {nums[0]}"
    elif PLACE_TRAIL in placed and nums:
        effect = f"{subject_name} ends at chapter {nums[-1]}"
    said = [p for p in (wait, effect) if p]
    return f"{head}: {'; '.join(said)}" if said else f"{head}; analysed the rest of {subject_name}"


def unread_parts(skipped: list[str], *, reasons: dict | None = None,
                 loaded: list[str] | None = None, subject_name: str = "the recording"
                 ) -> tuple[str, str] | None:
    """THE FULL SENTENCE about chapters a load could not read, as (its opening count, the rest) —
    "1 chapter" + " could not be read and was left out (chapter 3, GX039401.MP4: …), so the
    recording ends at chapter 2 and its last minutes are missing" — or None when none was skipped.

    The one builder every surface that states the recording's extent reads (DATA TRUST, the session
    report, the copied summary: `data_quality.unread_line` / `break_in_series_parts` /
    `unread_end_parts`), so none can say it differently. WHERE, in words true for that place
    (`skip_places`): a chapter between two that loaded closes the clock over a gap — a lap timed
    across it is wrong and no personal best is judged until it can be read (`part_of_recording`);
    a first one makes the recording start later and a last one end earlier, every lap timed right.
    A file it cannot place keeps the words the Break-in-series row always had for it."""
    names = [os.path.basename(p) for p in skipped or []]
    if not names:
        return None
    one = len(names) == 1
    nums = unread_numbers(skipped)
    which = (f"{unread_which(nums)}, {_shown(names)}" if len(nums) == len(names)
             else _shown(names))
    places = skip_places(skipped, loaded or [])
    placed = set(places.values())
    loaded_nums = _loaded_numbers(loaded)
    if PLACE_GAP in placed:
        gaps = unread_numbers([p for p, at in places.items() if at == PLACE_GAP])
        effect = (f"{subject_name} closes over the gap: a lap timed across it is wrong, and no "
                  f"personal best is judged until {unread_which(gaps)} can be read")
    elif PLACE_LEAD in placed and PLACE_TRAIL in placed:
        effect = f"{subject_name} is missing its first and last minutes"
    elif PLACE_LEAD in placed and loaded_nums:
        effect = (f"{subject_name} starts at chapter {loaded_nums[0]} and its first minutes are "
                  "missing")
    elif PLACE_TRAIL in placed and loaded_nums:
        effect = (f"{subject_name} ends at chapter {loaded_nums[-1]} and its last minutes are "
                  "missing")
    else:
        effect = f"{subject_name} closes over the gap"
    count = f"{len(names)} chapter{'' if one else 's'}"
    whys = {(reasons or {}).get(p, SKIP_NOT_VIDEO) for p in skipped}
    if len(whys) > 1:
        # Different reasons: each file with its own (wave 42 review: "chapters 1 and 4, …: it
        # couldn't be read" lost both and spoke of one file).
        def one_file(p):
            num = _chapter_number(p)
            label = (f"chapter {num[1]}, " if num else "") + os.path.basename(p)
            return f"{label}: {_WHY_FULL[(reasons or {}).get(p, SKIP_NOT_VIDEO)]}"
        detail = "; ".join(one_file(p) for p in skipped)
    else:
        code = next(iter(whys))
        detail = f"{which}: {_WHY_FULL[code] if one else _WHY_FULL_MANY[code]}"
    return count, (f" could not be read and {'was' if one else 'were'} left out ({detail}), "
                   f"so {effect}")


def unread_sentence(skipped: list[str], **kw) -> str | None:
    """`unread_parts` joined into one sentence, capitalised, with its full stop."""
    parts = unread_parts(skipped, **kw)
    if parts is None:
        return None
    text = parts[0] + parts[1]
    return text[:1].upper() + text[1:] + "."


# `mp4_shape`'s answers: every top-level box lies inside the file and one is a `moov` (a COMPLETE
# file); a box runs past the end of the file, or there is no moov (CUT short); or the walk could
# not tell (UNKNOWN: unreadable, malformed, or more boxes than it walks).
MP4_COMPLETE, MP4_CUT, MP4_SHAPE_UNKNOWN = "complete", "cut", "unknown"
_MAX_TOP_BOXES = 64


def mp4_shape(path: str) -> str:
    """Whether `path` is a COMPLETE MP4 or one CUT short, from its top-level box headers alone — a
    few 8-16-byte reads, never the payload.

    A GoPro writes its `moov` (the index) LAST, so a copy cut short — a camera that died, an
    interrupted transfer — has none, or one that runs past the end of the file; a fast-start remux
    (moov first) cut short has an `mdat` whose declared size runs past the end. Either is CUT. A
    file whose every box lies inside it, one of them a moov, is COMPLETE: a video the telemetry
    opener refuses then carries no GoPro telemetry (an edited or exported copy). The first version
    checked only that the moov's HEADER fitted, and called a chapter cut one byte inside its moov
    a video with no telemetry (wave 42 review). Anything this walk cannot settle is UNKNOWN, and
    the caller says only what is known."""
    try:
        with open(path, "rb") as f:
            end = os.fstat(f.fileno()).st_size
            at, moov = 0, False
            for _ in range(_MAX_TOP_BOXES):
                if at == end:
                    return MP4_COMPLETE if moov else MP4_CUT
                if at + 8 > end:
                    return MP4_CUT
                f.seek(at)
                head = f.read(8)
                size, kind = int.from_bytes(head[:4], "big"), head[4:8]
                if size == 1:
                    big = f.read(8)
                    if len(big) < 8:
                        return MP4_CUT
                    size = int.from_bytes(big, "big")
                elif size == 0:          # the last box, to the end of the file
                    size = end - at
                if size < 8:
                    return MP4_SHAPE_UNKNOWN
                if at + size > end:
                    return MP4_CUT
                moov = moov or kind == b"moov"
                at += size
    except OSError:
        return MP4_SHAPE_UNKNOWN
    return MP4_SHAPE_UNKNOWN


class IncompleteRecording(RuntimeError):
    """A load skipped chapters where only the WHOLE recording will do (`whole_or_raise`)."""


# The skip kinds a load RAISED on before wave 42 — a chapter that looks like video but cannot be
# chained — and so the ones `whole_or_raise` refuses. NOT-VIDEO is not among them: `Session.load`
# already skipped such a file (a 0-byte copy, a stub, a text file) before wave 42, and every gate
# measured the rest.
_REFUSED_BEFORE = frozenset({SKIP_INCOMPLETE, SKIP_NO_TELEMETRY, SKIP_NO_PERMISSION, SKIP_GONE,
                             SKIP_UNREADABLE})


def whole_or_raise(session, what: str = ""):
    """`session`, or `IncompleteRecording` when its load skipped a chapter of a kind the load
    itself REFUSED before wave 42 (`_REFUSED_BEFORE`: incomplete, video without telemetry, no
    permission, gone). THE ONE GATE for every caller that re-measures a published figure or writes
    a published image off a recording — the real-footage checks, the golden dump, the media
    captures and the measurement tools.

    WHAT MAIN REFUSED, STILL REFUSES — NO STRICTER, NO LOOSER. Those callers used to fail loudly on
    an unchainable chapter, and since a load skips one (wave 42) they would otherwise measure part
    of a recording in silence and call it the figure. A NOT-VIDEO chapter was skipped silently
    before wave 42 too, and the gates measured the rest; refusing it now would turn a check or a
    capture that passed before red on a recording with such a file, so it passes as it did. A
    skipped path with no recorded reason is that original case. Duck-typed: a stand-in session
    with no such field passes."""
    reasons = getattr(session, "skip_reasons", None) or {}
    skipped = [p for p in getattr(session, "skipped_chapters", None) or []
               if reasons.get(p, SKIP_NOT_VIDEO) in _REFUSED_BEFORE]
    if skipped:
        try:
            loaded = [c.path for c in getattr(getattr(session, "chapters", None), "chapters",
                                              None) or []]
        except (AttributeError, TypeError):
            loaded = []
        said = unread_sentence(skipped, reasons=reasons, loaded=loaded)
        raise IncompleteRecording(f"{what + ': ' if what else ''}{said} A published figure is "
                                  "measured on the whole recording, so this refuses to measure.")
    return session


def desync_notice(chapter_map, *, where: str = "") -> str | None:
    """The one-line, user-visible fact that a chapter's telemetry does not cover its video, or
    None when every chapter is in sync (`ChapterMap.desynced_chapters`).

    NAMES the chapter and states the amount, like the skipped-file notice names its files: this
    one says the numbers on screen stop describing the picture from that chapter onwards, and "some
    telemetry may be out of sync" without saying where is worse than silence. `where` scopes the
    sentence to a recording other than the one on screen, as it does for `skipped_notice`."""
    # Duck-typed like every other clause of the session notice: `session.chapters` is a stand-in
    # object in a dozen tests (and a bare string in one), and a session notice must never be the
    # thing that raises.
    ask: Callable[[], list[tuple[str, float]]] | None  # ChapterMap.desynced_chapters
    ask = getattr(chapter_map, "desynced_chapters", None)
    bad = ask() if callable(ask) else []
    if not bad:
        return None
    scope = f" in {where}" if where else ""
    if len(bad) == 1:
        path, delta = bad[0]
        return (f"{os.path.basename(path)}{scope} carries {abs(delta):.1f} s "
                f"{'more' if delta > 0 else 'less'} telemetry than video — timing after that "
                "chapter may not line up with the picture")
    shown = ", ".join(os.path.basename(p) for p, _ in bad[:_MAX_NAMED_SKIPS])
    if len(bad) > _MAX_NAMED_SKIPS:
        shown += f", +{len(bad) - _MAX_NAMED_SKIPS} more"
    return (f"{len(bad)} chapters{scope} carry more or less telemetry than video ({shown}) — "
            "timing may not line up with the picture")


def loaded_label(chapter_map, requested: list[str]) -> str:
    """`recording_label` for the chapters a load ACTUALLY PRODUCED (a `ChapterMap`), falling back
    to the `requested` paths when there is no map.

    Not the request itself. The two differ only when a chapter was skipped as not-video, and there
    the difference is the whole point: labelling a 2-chapter session "recording 0060 · 3 chapters"
    contradicts the status line standing beside it that says one chapter was left out. Shared by
    the window title / export labels and by the cross-recording reference's badge, so the primary
    and the reference cannot drift into two answers."""
    paths = ([c.path for c in chapter_map.chapters] if chapter_map is not None
             else list(requested or []))
    return recording_label(paths)


def order_chapters(paths: list[str]) -> list[str]:
    """Order the chapters of ONE recording ascending by chapter index ``CC`` and de-dupe on the
    absolute path — PURE (filename parsing only, no filesystem). Non-GoPro names (info is None) sort
    to the front (index 0) and keep their order. Used to merge dropped chapters with the on-disk
    siblings discovered for the same recording without losing or double-loading any of them."""
    with_cc = [(parse_gopro_name(p), p) for p in paths]
    with_cc.sort(key=lambda t: (t[0].chapter if t[0] is not None else 0))
    seen: set[str] = set()
    ordered: list[str] = []
    for _, p in with_cc:
        key = os.path.abspath(p)
        if key not in seen:
            seen.add(key)
            ordered.append(p)
    return ordered


def load_order(paths: list[str]) -> list[str]:
    """`paths` as a load must chain them: each recording's chapters ascending by chapter index,
    each file once, the recordings in the order they were given (`group_into_recordings`,
    flattened). PURE. The identity on every list a door builds (`discover_siblings` and
    `order_chapters` already produce it), so it only ever changes a hand-typed one.

    It exists because the command line chained its paths verbatim: `studio -- GX020067.MP4
    GX010067.MP4` put chapter 2 first on the clock and turned the owner's 19 laps (best 1:07.479,
    the seam lap) into 18 (1:07.537) — and the library, which keys chapter SETS rather than
    orders, took that as a re-measurement and replaced his row with it (QA NEW-2)."""
    return [p for group in group_into_recordings(paths) for p in group]


def chapter_subset(paths: list[str]) -> tuple[int, int] | None:
    """(chapters in `paths`, chapters of that recording on disk) when `paths` is a STRICT SUBSET of
    its recording's on-disk chapters — else None (the whole recording, or a chapter set that cannot
    be resolved).

    THE ONE PREDICATE for "the rest of this recording is on disk": the window's notice that says so
    and the File ▸ Load full recording item that fixes it (`StudioWindow._chapter_subset`) both read
    this, so they cannot disagree. The library controller reads `part_of_recording`, which is this
    OR a chapter missing between two on disk (`missing_chapters`) — a gap no menu item can fill.
    Best-effort by construction: an unreadable folder answers None, "no partiality to report" —
    never invent a missing chapter. Compared on absolute paths and counted once each, so a
    relative command-line path or a repeated one is not mistaken for a whole recording."""
    have = {os.path.abspath(p) for p in paths or []}
    if not have:
        return None
    try:
        sibs = {os.path.abspath(p) for p in discover_siblings(paths[0])}
    except Exception:  # noqa: BLE001 — an unresolvable chapter set is simply not a subset
        return None
    if len(sibs) > len(have) and have <= sibs:
        return len(have), len(sibs)
    return None


def missing_chapters(paths: list[str]) -> list[tuple[int, str]]:
    """The chapters of `paths`' recording that are NOT in its folder although a later chapter is,
    as ``(chapter number, the path the camera's own name would have)``, ascending. [] for a whole
    recording, a lone chapter 1, a non-GoPro clip or a folder that cannot be listed.

    `chapter_subset`'s blind spot: it compares the open chapters with the ones ON DISK, so a folder
    that never held chapter 1 opened as the whole recording, in silence. Two different facts sit
    in this list (`_split_missing`): the FIRST chapters missing (loop recording deletes them) leave
    a truncated recording whose every lap is timed right; a MIDDLE chapter missing is worse, since
    the chapters are laid end to end on one clock and a lap timed across the gap is short by the
    chapter that is not there (a 31.8 s "best" of a ~45 s synthetic circuit). A missing LAST
    chapter leaves no gap in the names, so none is invented.

    Numbered as the camera numbers them: before HERO6 the first chapter is ``GOPRnnnn.MP4`` and
    ``GP01nnnn.MP4`` is chapter 2. Names only, and the folder is listed once: whether a chapter on
    disk is readable is `split_non_mp4`'s question, and its notice names one that is not."""
    info = parse_gopro_name(paths[0]) if paths else None
    if info is None:
        return []
    folder = os.path.dirname(os.path.abspath(paths[0]))
    try:
        entries = os.listdir(folder)
    except OSError:
        return []         # never invent a missing chapter (`chapter_subset`'s rule)
    legacy = info.prefix == "GP"          # GOPRnnnn = chapter 1, GP01nnnn = chapter 2, …
    gopr = f"GOPR{info.recording:04d}"
    present = set()
    for name in entries:
        sib = parse_gopro_name(name)
        if sib is not None and (sib.prefix, sib.recording) == (info.prefix, info.recording):
            present.add(sib.chapter + 1 if legacy else sib.chapter)
        elif legacy and os.path.splitext(name)[0].upper() == gopr:
            present.add(1)
    ext = os.path.splitext(paths[0])[1]

    def name_of(n: int) -> str:
        if legacy:
            return gopr + ext if n == 1 else f"GP{n - 1:02d}{info.recording:04d}{ext}"
        return f"{info.prefix}{n:02d}{info.recording:04d}{ext}"

    return [(n, os.path.join(folder, name_of(n)))
            for n in range(1, max(present, default=0)) if n not in present]


_GOPR_RE = re.compile(r"^GOPR(\d{4})\.MP4$", re.IGNORECASE)


def _chapter_number(path: str) -> tuple[tuple[str, int], int] | None:
    """((prefix, recording), chapter number as the camera counts it) for a GoPro chapter name, or
    None. The legacy naming is renumbered the way `missing_chapters` numbers it: GOPRnnnn is
    chapter 1 and GP01nnnn chapter 2."""
    info = parse_gopro_name(path)
    if info is not None:
        legacy = info.prefix == "GP"
        return (info.prefix, info.recording), info.chapter + 1 if legacy else info.chapter
    m = _GOPR_RE.match(os.path.basename(path))
    return (("GP", int(m.group(1))), 1) if m else None


def gap_joins(paths: list[str]) -> list[tuple[int, list[tuple[int, str]]]]:
    """Where the chained `paths` jump across chapters that are not among them: ``[(k, missing)]``
    with `k` the index in `paths` of the chapter AFTER the jump and `missing` its ``(chapter
    number, the path the camera's name would have)``. [] for consecutive chapters, a lone file, a
    recording missing only its FIRST chapters (nothing is chained across that) and non-GoPro names.

    The CLOCK's fact, where `missing_chapters` is the FOLDER's: the chapters are laid end to end
    on one clock, so at such a join the trace jumps from the end of one chapter to the start of a
    later one with no time between them, and a lap timed across it is short by the chapter that is
    not there. Names only, no listing: what decides is which files were chained."""
    out: list[tuple[int, list[tuple[int, str]]]] = []
    nums = [_chapter_number(p) for p in paths or []]
    for k in range(1, len(nums)):
        a, b = nums[k - 1], nums[k]
        if a is None or b is None or a[0] != b[0] or b[1] - a[1] <= 1:
            continue
        (prefix, rec), folder = a[0], os.path.dirname(os.path.abspath(paths[k]))
        ext = os.path.splitext(paths[k])[1]
        names = [f"{prefix}{(n - 1 if prefix == 'GP' else n):02d}{rec:04d}{ext}"
                 for n in range(a[1] + 1, b[1])]
        out.append((k, [(n, os.path.join(folder, name))
                        for n, name in zip(range(a[1] + 1, b[1]), names, strict=True)]))
    return out


def _split_missing(missing: list[tuple[int, str]]):
    """(the leading run — chapters 1, 2, … k, where the recording starts — , the gaps after it)."""
    lead = 0
    while lead < len(missing) and missing[lead][0] == lead + 1:
        lead += 1
    return missing[:lead], missing[lead:]


def absent_chapters(paths: list[str], skipped: Sequence[str] = ()) -> list[tuple[int, str]]:
    """`missing_chapters(paths)` with the chapters the load SKIPPED (`Session.skipped_chapters`)
    counted as if they were not in the folder — a chapter the loader could not read leaves the
    same hole in the chain as one that is not there, and is held to the same rules. Unchanged without
    `skipped`. With it, only chapters before the last one LOADED are listed: past it nothing is
    chained, so nothing is jumped across, exactly as a missing last chapter invents no gap."""
    missing = missing_chapters(paths)
    if not skipped:
        return missing
    gone = {os.path.abspath(p) for p in skipped}
    loaded = [n for n in (_chapter_number(p) for p in paths or []
                          if os.path.abspath(p) not in gone) if n is not None]
    top = max(loaded, key=lambda n: n[1], default=None)
    if top is None:
        return missing
    out = dict(missing)
    for p in skipped:
        me = _chapter_number(p)
        if me is not None and me[0] == top[0]:
            out[me[1]] = p
    return sorted((n, p) for n, p in out.items() if n < top[1])


def part_of_recording(paths: list[str], skipped: Sequence[str] = ()) -> bool:
    """Whether `paths` are provably PART of a recording, so its first open decides no verdict: a
    strict subset of its chapters on disk (`chapter_subset`) or a chapter missing BETWEEN two on
    disk (a lap is timed across it) — or, with `skipped`, a chapter the load skipped between two
    it chained (`absent_chapters`). A recording that only lacks its first chapters is whole for
    this — truncated, and every lap in it timed right — so it is never locked out of a verdict;
    nor is one whose LAST chapters were skipped, for the same reason."""
    return (chapter_subset(paths) is not None
            or bool(_split_missing(absent_chapters(paths, skipped))[1]))


def _numbers(missing: list[tuple[int, str]]) -> str:
    """'chapter 2' / 'chapters 2 and 4' / 'chapters 2, 4 and 5'."""
    nums = [str(n) for n, _ in missing]
    if len(nums) == 1:
        return f"chapter {nums[0]}"
    return f"chapters {', '.join(nums[:-1])} and {nums[-1]}"


def _files(missing: list[tuple[int, str]]) -> str:
    shown = ", ".join(os.path.basename(p) for _, p in missing[:_MAX_NAMED_SKIPS])
    if len(missing) > _MAX_NAMED_SKIPS:
        shown += f", +{len(missing) - _MAX_NAMED_SKIPS} more"
    return shown


def missing_names(missing: list[tuple[int, str]]) -> str:
    """'chapter 2, GX020068.MP4' — the chapters of one `gap_joins` entry, as a lap's ⚠ names them."""
    return f"{_numbers(missing)}, {_files(missing)}"


def missing_notice(missing: list[tuple[int, str]]) -> str | None:
    """The session notice's sentence for `missing_chapters`, or None when none is missing: where
    the recording starts when its first chapters are not there, and that it jumps across a missing
    middle one."""
    lead, gaps = _split_missing(missing)
    if lead and gaps:
        return (f"This recording starts at chapter {len(lead) + 1} and skips {_numbers(gaps)} "
                f"({_files(missing)} are not in the folder): a lap timed across "
                f"{'the gap' if len(gaps) == 1 else 'a gap'} is wrong")
    if lead:
        verb = "is" if len(lead) == 1 else "are"
        return (f"This recording starts at chapter {len(lead) + 1}: {_numbers(lead)} "
                f"({_files(lead)}) {verb} not in the folder, so the first minutes are missing")
    if gaps:
        verb, it, gap = ("is", "it", "the gap") if len(gaps) == 1 else ("are", "them", "a gap")
        return (f"{_numbers(gaps)} ({_files(gaps)}) {verb} not in the folder, so the recording "
                f"jumps across {it} and a lap timed across {gap} is wrong")
    return None


def gap_wait(missing: list[tuple[int, str]], skipped: Sequence[str] = ()) -> str:
    """The tail that says what ends a gap's wait for the PB and focus list: the gap's own chapters
    in this folder (with them back, missing FIRST chapters alone decide) — or, for a gap the load
    SKIPPED (`absent_chapters`), those chapters readable. "" without a gap."""
    gaps = _split_missing(missing)[1]
    if not gaps:
        return ""
    gone = {os.path.abspath(p) for p in skipped}
    read = sum(os.path.abspath(p) in gone for _n, p in gaps)
    verb = "is" if len(gaps) == 1 else "are"
    state = ("can be read" if read == len(gaps) else f"{verb} in this folder" if not read
             else f"{verb} in this folder and can be read")
    return f"; your PB and focus list wait until {_numbers(gaps)} {state}"


def group_into_recordings(paths: list[str]) -> list[list[str]]:
    """Group a flat list of dropped/opened paths into distinct RECORDINGS, so unrelated files are
    never folded onto one clock.

    PURE: parses filenames only — no filesystem access (no ``os.listdir``/``stat``). It groups the
    paths it is *given*; the app layer expands a chosen recording's on-disk chapters separately via
    ``discover_siblings``.

    A GoPro chaptered file ``G[XHLP]<CC><NNNN>.MP4`` belongs to the recording keyed by its
    ``(directory, prefix, recording number NNNN)`` — the same rule ``discover_siblings`` chains on,
    so sibling chapters (same ``NNNN``, same folder, same prefix; different ``CC``) group together
    and are ordered ascending by chapter index ``CC``. Different recording numbers, folders, or
    prefixes are DISTINCT recordings and are never merged.

    Non-GoPro / unparseable names (e.g. the bundled ``hero6.mp4``) each become their own single-file
    recording — they can't be chaptered, so they're always standalone.

    Groups are returned in first-appearance order (the order the paths were given), so the FIRST
    recording in the result is the first one the user dropped/selected. Duplicate paths within a
    recording are de-duplicated on the absolute path."""
    groups: list[list[str]] = []
    index: dict[tuple, int] = {}
    for path in paths:
        info = parse_gopro_name(path)
        if info is None:
            # Not a chaptered GoPro name — its own standalone recording. Key on the resolved path so
            # the very same file dropped twice doesn't spawn two singletons.
            key = ("_single", os.path.abspath(path))
        else:
            folder = os.path.dirname(os.path.abspath(path))
            key = (folder, info.prefix, info.recording)
        if key not in index:
            index[key] = len(groups)
            groups.append([])
        groups[index[key]].append(path)

    # Within each recording, order the chapters ascending by chapter index and dedupe on the absolute
    # path (a non-GoPro singleton keeps its single entry as-is).
    return [order_chapters(group) for group in groups]


def recording_label(paths: list[str]) -> str:
    """A short human label for a (possibly multi-chapter) session, e.g.
    ``"recording 0060 · 3 chapters"`` or ``"recording 0060"`` for a lone chapter, or the bare
    filename for a non-GoPro clip. Used in the window title / a status label so the user can
    see they're looking at a chained recording."""
    if not paths:
        return ""
    info = parse_gopro_name(paths[0])
    if info is None:
        return os.path.basename(paths[0])
    rec = f"recording {info.recording:04d}"
    n = len(paths)
    return f"{rec} · {n} chapters" if n > 1 else rec


# ------------------------------------------------ several items handed over at once: which opens
def folder_mp4s(folder: str) -> list[str]:
    """The .MP4 files DIRECTLY inside `folder`, sorted by name; [] when there are none or it cannot
    be listed.

    One level, the drop's rule since QA L10-10, and now every door's: a GoPro card hands the user a
    folder of chapters, and grouping them into recordings is `group_into_recordings`' job, so this
    only turns "the folder" into "the files in it". Sorted because a listing's order is arbitrary
    and the user gave no order for these. Never a .MP4-named subfolder."""
    try:
        names = sorted(os.listdir(folder))
    except OSError:  # an unreadable folder offers nothing, exactly as an empty one
        return []
    entries = [os.path.join(folder, n) for n in names if n.lower().endswith(".mp4")]
    return [e for e in entries if os.path.isfile(e)]


# Why an item handed over with others was SET ASIDE, beyond the loader's own `SKIP_*` codes: a
# folder with no .MP4 in it, a recording whose load was tried and failed past the loader's gate,
# and a recording that could be opened but is not the one that was (one recording opens at a time:
# folding unrelated recordings onto one clock fabricates laps).
ASIDE_EMPTY_FOLDER = "empty_folder"
ASIDE_FAILED = "failed"
ASIDE_ANOTHER = "another"
_ASIDE_WORDS = {
    ASIDE_EMPTY_FOLDER: "no .MP4 files in it",
    ASIDE_FAILED: "couldn't be opened",
    ASIDE_ANOTHER: "another recording — open it separately",
}


@dataclass(frozen=True)
class OpenCandidate:
    """One item of a multi-item open: what opening it would load (`paths`, the recording's chapters
    in chapter order) and, when the loader's own gate refuses EVERY one of them, why (`refused`, a
    `SKIP_*` code or `ASIDE_EMPTY_FOLDER`) — None when a load is worth trying.

    `quiet`: an item the user did not name (swept in by expanding a folder) that is proven not a
    recording — most often the app's OWN exports, which it saves beside the recording by default.
    It is set aside like any refused item and never named: a sentence about files the app itself
    wrote, on every open of that folder, is noise (the base's silence, QA F3)."""
    paths: tuple[str, ...]
    refused: str | None = None
    quiet: bool = False


def open_candidates(groups: list[list[str]], expand: Callable[[list[str]], list[str]],
                    refusals: Callable[[list[str]], dict],
                    quiet: Callable[[list[str]], bool] = lambda group: False,
                    ) -> list[OpenCandidate]:
    """`group_into_recordings`' groups, in the order given, each with what its load would chain
    (`expand`: the app's sibling expansion, or none) and whether the loader would refuse all of it.

    `refusals` is the loader's FIRST GATE asked ahead of the load (`ingest.load_refusals`, the
    same split `Session.load` makes: not video, gone, no permission, unreadable, no telemetry or an
    incomplete copy) — a cheap header read per file, never a decode, so asking it of a 100-file drop
    on the UI thread is affordable where loading each in turn is not. A recording is refused only
    when EVERY chapter is: the load skips the ones it cannot chain and opens the rest.

    `quiet(group)` marks a REFUSED item that is not to be named (`OpenCandidate.quiet`); the app
    decides it — it alone knows which items the user named."""
    out = []
    for group in groups:
        if len(group) == 1 and os.path.isdir(group[0]):
            out.append(OpenCandidate(tuple(group), ASIDE_EMPTY_FOLDER))
            continue
        paths = expand(group)
        why = refusals(paths)
        refused = None
        if paths and len(why) == len(paths):
            codes = set(why.values())
            refused = codes.pop() if len(codes) == 1 else SKIP_UNREADABLE
        out.append(OpenCandidate(tuple(paths), refused,
                                 quiet=refused is not None and quiet(group)))
    return out


def open_order(candidates: list[OpenCandidate]) -> list[int]:
    """The indices to TRY, in the order given: every candidate the gate did not refuse. When it
    refused them all, the first alone, so the failure the user is shown is the loader's own."""
    order = [i for i, c in enumerate(candidates) if c.refused is None]
    return order or ([0] if candidates else [])


def _aside_name(paths) -> str:
    """How a set-aside item is named: the file for a single file (a folder with a trailing "/"),
    `recording_label` for a recording of several chapters."""
    if len(paths) == 1:
        name = os.path.basename(os.path.normpath(paths[0]))
        return name + "/" if os.path.isdir(paths[0]) else name
    return recording_label(list(paths))


def _aside_clause(items: list[tuple[str, str]]) -> str:
    """`(name, why)` pairs as one clause, grouped by reason in first-appearance order, each group's
    names capped like a skip sentence's (`_shown`): "a.MP4, b.MP4 (not video); recording 0002
    (another recording — open it separately)"."""
    by_why: dict[str, list[str]] = {}
    for name, why in items:
        by_why.setdefault(why, []).append(name)
    return "; ".join(f"{_shown(names)} ({why})" for why, names in by_why.items())


def _aside_why(candidate: OpenCandidate, failed: dict) -> str:
    code = failed.get(candidate.paths) or candidate.refused or ASIDE_ANOTHER
    return _ASIDE_WORDS.get(code) or _WHY_SHORT.get(code, _WHY_SHORT[SKIP_UNREADABLE])


def opened_notice(candidates: list[OpenCandidate], opened: int, failed: dict,
                  label: str | None = None) -> str | None:
    """What the window says once `candidates[opened]` HAS LOADED: which recording it opened and,
    in the same sentence, every other item set aside and why — refused by the gate (its `SKIP_*`
    reason), tried and failed (`failed`, keyed by the candidate's `paths`), or another recording
    to open separately. Quiet items are not named. None when nothing else is left to name.

    `label` is what LOADED (the window title's label: a chapter the load skipped is not counted);
    without one, the label of the paths handed over."""
    items = [(_aside_name(c.paths), _aside_why(c, failed))
             for i, c in enumerate(candidates) if i != opened and not c.quiet]
    if not items:
        return None
    label = label or recording_label(list(candidates[opened].paths))
    return (f"Opened {label}; "
            f"set aside {_aside_clause(items)}.")


def none_opened_message(candidates: list[OpenCandidate], failed: dict) -> str:
    """The one sentence for a multi-item open where nothing opened, naming each item and why — the
    quiet ones too when nothing else was handed over (a folder holding nothing but files that are
    not recordings): silence there would leave the failure about nothing."""
    named = [c for c in candidates if not c.quiet] or candidates
    items = [(_aside_name(c.paths), _aside_why(c, failed)) for c in named]
    return f"None of these could be opened: {_aside_clause(items)}."


def format_chapter(index0: int, total: int) -> str:
    """The app's ONE phrasing for "which chapter am I in", e.g. ``"chapter 2 of 3"`` from the
    0-based index (displayed 1-based, the app-wide rule). Single-sourced because the video banner
    and the transport timecode sit on the SAME screen — they read as two different facts the moment
    one of them says "2/3" instead."""
    return f"chapter {index0 + 1} of {total}"


def chapter_chip(loaded: list[str], index0: int, skipped: Sequence[str] = ()) -> str:
    """The video chip's words for the `index0`-th chapter the load chained (`loaded`, the
    `ChapterMap`'s paths): `format_chapter` for a whole recording, unchanged. When the load SKIPPED
    a chapter, positions among the loaded ones are not the recording's chapter numbers ("chapter 1
    of 2" over GX02 while every sentence beside it says chapter 2 was read and chapter 1 was not),
    so the chip says the recording's own number, and no "of N" over a count that leaves some out
    (wave 42 review). A chapter whose name carries no number keeps the position."""
    if skipped and 0 <= index0 < len(loaded):
        num = _chapter_number(loaded[index0])
        if num is not None:
            return f"chapter {num[1]}"
    return format_chapter(index0, len(loaded))


# The chip's qualifier while the chapter on screen has no picture because its file would not open
# (`unopened_notice`): the chip is the one surface that stays up while the state lasts.
NO_VIDEO_CHIP = "no video"


def unopened_notice(loaded: Sequence[str], index0: int) -> str:
    """The status line when the player could not open the `index0`-th chapter's file (`loaded`,
    the `ChapterMap`'s paths) — missing, empty, unreadable: the player does not say which (it
    reports "Could not open file" for all three, measured), so neither does this. The file's NAME
    only, never its folder; and what still works, which is everything but that picture.

    NO CHAPTER NUMBER: the chip beside it counts chapters by position in the recording that loaded
    (`chapter_chip`), which is not the camera's number when the first file is not GX01, so a number
    here would disagree with it ("chapter 1 of 2 · no video" over "chapter 2 has no video"). The
    file name says which file; the chip says where it sits."""
    return _no_picture(f"Couldn't open {os.path.basename(loaded[index0])}", len(loaded))


def no_video_notice(loaded: Sequence[str], index0: int) -> str:
    """`unopened_notice`'s sentence for a chapter whose file OPENED with no video track (telemetry,
    and perhaps sound, but no picture: `PlayerPane._follow_video_track`). The same voice, the same
    chip ("· no video"), the same rule of the file's name only; and the clock plays within it."""
    return _no_picture(f"{os.path.basename(loaded[index0])} has no video track", len(loaded))


def _no_picture(why: str, n_loaded: int) -> str:
    if n_loaded < 2:
        return f"{why}, so there is no video; the map, charts and laps still work"
    return f"{why}, so this chapter has no video; the map, charts and laps still work"


# How far a chapter's GPMF track may end from its VIDEO track before the recording is reported as
# desynced. One GPMF payload is one IDR interval — 1.001 s on the 59.94 fps GoPro footage this app
# was built on, and the granularity the metadata track can end on at all, so nothing SMALLER than a
# payload is evidence of anything. Measured on the three non-last D24 chapters the difference is
# +0.000027 s (pure float rounding), and the real camera fault this exists to catch drops whole
# seconds of telemetry (4-24 s in the reports), so the threshold has orders of magnitude of room
# either side.
CHAPTER_SYNC_TOLERANCE_S = 1.001


@dataclass(frozen=True)
class Chapter:
    """One chapter on the global time axis: its file, its 0-based VIDEO duration, its global start
    offset (cumulative duration of all earlier chapters), and — for the sync check — its GPMF
    track's own duration."""

    path: str
    duration: float   # seconds — the chapter's own (0-based) VIDEO-track duration
    offset: float     # seconds — this chapter's global start = sum of prior durations
    index: int        # position in the ordered chapter list (0-based)
    # The chapter's GPMF metadata-track duration, when the caller supplied one (else == duration).
    # Kept beside `duration` rather than folded into it because they are two different tracks and
    # the interesting quantity is their DIFFERENCE — see `desynced_chapters`.
    meta_duration: float = 0.0


class ChapterMap:
    """The ordered chapter list + cumulative offsets, and the global<->chapter mapping the
    video layer drives source-switching with.

    chapter i covers global ``[offset_i, offset_i + dur_i)``. Total session duration is the
    sum of the per-chapter durations. The mapping is pure arithmetic on the offset table:

      * ``chapter_at(global_t)`` -> chapter index i with offset_i <= t < offset_{i+1}
        (clamped to the last chapter at/after the end so a seek to the very end is valid).
      * ``to_local(global_t)``   -> (i, local_t) where local_t = global_t - offset_i.
      * ``to_global(i, local_t)``-> offset_i + local_t.

    Built from the ordered sibling paths + each chapter's VIDEO duration (from the media, supplied
    by the caller — this module stays pacer-free). `meta_durations`, when given, is the same
    chapters' GPMF-track durations and is used ONLY by `desynced_chapters`; it never moves an
    offset.

    IT ALSO CARRIES THE RECORDING'S `media_clock` (studio/media_clock.py) — the telemetry->media
    conversion every seek into this footage owes. It rides here because this object IS what the
    video layer receives per recording: `central_view` hands the session's map to `VideoView`, and
    a cross-recording compare hands the REFERENCE session's map to pane B, so the clock reaches
    both panes already pointed at the right footage with no second thing to keep in sync. It
    defaults to IDENTITY and is assigned by `load.load_recording` once the true-clock axis exists
    (the map is built before that, for the path where the trace cleans away to nothing)."""

    def __init__(self, paths: list[str], durations: list[float],
                 meta_durations: list[float] | None = None,
                 media_clock: media_clock_mod.MediaClock | None = None):
        if len(paths) != len(durations):
            raise ValueError("paths and durations must align")
        if not paths:
            raise ValueError("ChapterMap needs at least one chapter")
        if meta_durations is not None and len(meta_durations) != len(paths):
            raise ValueError("meta_durations must align with paths")
        # The telemetry->media conversion for THIS recording's footage (see the class docstring).
        self.media_clock = media_clock or media_clock_mod.IDENTITY
        self.chapters: list[Chapter] = []
        offset = 0.0
        for i, (p, d) in enumerate(zip(paths, durations, strict=True)):
            d = max(float(d), 0.0)
            meta = float(meta_durations[i]) if meta_durations is not None else d
            self.chapters.append(Chapter(path=p, duration=d, offset=offset, index=i,
                                         meta_duration=max(meta, 0.0)))
            offset += d
        self.total_duration = offset

    def desynced_chapters(self) -> list[tuple[str, float]]:
        """The chapters whose GPMF track does not match their video track, as
        ``[(path, meta_duration - duration), ...]`` — the load-time check on GoPro's own
        chapter-sync contract.

        THE LAST CHAPTER IS EXEMPT, and that is the contract, not a loophole. GoPro's parser
        maintainer states the metadata length matches the video length in every chapter *except*
        the last, where the GPMF track simply ends on its own payload boundary; every one of the
        ten GoPro sample clips shipped with the parser is a single-chapter recording and every one
        of them exercises it, from -0.701 s (hero7) to +0.934 s (karma). Flagging that would fire
        on every recording ever made. A NON-last chapter missing its video length by more than a
        payload is the genuine camera fault — the one that drops whole seconds of telemetry — and
        everything after it in the recording is telemetry the picture no longer matches.

        Returns [] for a single-chapter recording, for a map built without metadata durations, and
        (measured) for every chapter of both D24 recordings."""
        out: list[tuple[str, float]] = []
        for c in self.chapters[:-1]:          # the last chapter is exempt by GoPro's contract
            delta = c.meta_duration - c.duration
            if c.meta_duration > 0.0 and abs(delta) > CHAPTER_SYNC_TOLERANCE_S:
                out.append((c.path, delta))
        return out

    def __len__(self) -> int:
        return len(self.chapters)

    @property
    def is_multi(self) -> bool:
        return len(self.chapters) > 1

    def chapter_at(self, global_t: float) -> int:
        """Index of the chapter containing global time `global_t`. Times below 0 map to the
        first chapter; times at/after the total map to the LAST chapter (so seeking to the
        exact end still resolves to a real chapter+offset)."""
        if global_t <= 0.0:
            return 0
        for c in self.chapters:
            if global_t < c.offset + c.duration:
                return c.index
        return len(self.chapters) - 1

    def to_local(self, global_t: float) -> tuple[int, float]:
        """(chapter_index, local_time_within_chapter) for a global time. local_t is clamped to
        ``[0, chapter_duration]`` so it's always a valid seek target inside the chosen file. A
        chapter with an UNKNOWN duration (0.0 — e.g. a lone file whose media duration wasn't
        supplied) is not upper-clamped, so seeking still works (global == local there)."""
        i = self.chapter_at(global_t)
        c = self.chapters[i]
        local = max(global_t - c.offset, 0.0)
        if c.duration > 0.0:
            local = min(local, c.duration)
        return i, local

    def to_global(self, index: int, local_t: float) -> float:
        """Global time for a local time within chapter `index`. The inverse of `to_local`; kept
        for that symmetry, though it's currently exercised only by the tests."""
        c = self.chapters[index]
        return c.offset + local_t
