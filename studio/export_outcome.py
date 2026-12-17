"""The words after a video export ends before everything it was asked for exists.

A video export is a queue of files (All laps writes one per lap; every other door, one) behind one
progress dialog. A queue of more than one can end EARLY three ways, and on 0.49.0 each said less
than what was on disk:

  * a Cancel that reached the file in flight after its last frame (the renderer was already writing
    the file, `export_video.Renderer._finish`, and a write is never cut short) — the file finished,
    the queue stopped, and the box said "exported lap 1 as an overlay video", nothing about the
    files after it;
  * a Cancel during a file — the one case that already named what it kept (EXP-9);
  * a file that failed — the failure box named the failed file's kept earlier copy and nothing
    else: not the files already finished, not the files never begun.

The rule every sentence here follows, in this order and only what is true: how many of the N files
finished and are in the folder (named up to `NAMED_MAX`, the rest counted) and what the finished box
would have said about them (`notes`); what became of the file in flight; how many were not started
and, only where earlier exports sit under those names, that those are unchanged (an All-laps export
over an earlier one leaves the earlier files of the laps it never reached, under the very names the
user expected to be new). One vocabulary: "stopped" for the queue, "not started" for a file never
begun, "kept" for a file left as it was; and one noun per box (`noun_for`).

PURE AND QT-FREE, so the table of outcomes is tested without a window (tests/
test_export_overwrite_window.py); `export_controller` reads the disk, puts these in its boxes and
status line, and decides which outcome it is in. A single-file export never reaches this module:
its words are main's."""
from __future__ import annotations

from . import _jsonstore
from ._signal import plural

# What became of the file the queue was on when it ended.
FINISHED = "finished"   # the stop reached it after its last frame: it completed, and is in the folder
KEPT = "kept"           # it stopped, and the earlier export at its path was left as it was
NOTHING = "nothing"     # it stopped, and nothing is left at its path

# Up to this many finished files are listed by name; past it the rest are counted.
NAMED_MAX = 3

# What one output of a queue is called. A PNG sequence writes a folder of frames per lap, and the
# Replace question already calls those "frame folders": one box says one noun throughout.
FILE = "file"
FRAME_FOLDER = "frame folder"


def noun_for(png: bool) -> str:
    return FRAME_FOLDER if png else FILE


def _nouns(n: int, noun: str) -> str:
    """`noun` without its count: "file" for 1, "files" otherwise."""
    return noun if n == 1 else f"{noun}s"


def kept_earlier_sentence(name: str, png: bool = False) -> str:
    """The sentence that tells a user a failed or cancelled render left the earlier export at its
    path, `name`, as it was (#841). A PNG sequence's path is a folder of frames."""
    if png:
        return f"The earlier frames in {name} were kept as they were."
    return f"The earlier {name} was kept as it was."


def in_flight_sentence(outcome: str, name: str, png: bool = False) -> str:
    """What became of the file in flight, or "" when nothing is left to say (`NOTHING`: no file, and
    none claimed)."""
    if outcome == FINISHED:
        return f"{name} was finished before the stop reached it."
    if outcome == KEPT:
        return kept_earlier_sentence(name, png)
    return ""


def finished_files(names: list[str], folder: str, noun: str = FILE) -> str:
    """The finished files and the folder they are in: each named up to `NAMED_MAX`, the rest
    counted ("… and 4 more"), as EXP-9's box listed them (it named five). The folder is named from
    home (`_jsonstore.shown`, as #927 named a folder); the caller's Reveal opens the full path."""
    listed = "\n".join(names[:NAMED_MAX])
    if len(names) > NAMED_MAX:
        listed += f"\n… and {len(names) - NAMED_MAX} more"
    verb = "was" if len(names) == 1 else "were"
    return (f"The finished {_nouns(len(names), noun)} {verb} kept:\n\n{listed}\n\n"
            f"{_jsonstore.shown(folder)}")


def not_started_clause(not_started: int, noun: str = FILE) -> str:
    """"2 files were not started", no full stop (a status line's tail, a sentence's head); "" when
    every file was begun."""
    if not_started <= 0:
        return ""
    return f"{plural(not_started, noun)} {'was' if not_started == 1 else 'were'} not started"


def not_started_sentence(not_started: int, earlier: int, noun: str = FILE) -> str:
    """How many files were never begun and, when `earlier` of them already had an earlier export
    under their name, that those are unchanged. "" when every file was begun."""
    head = not_started_clause(not_started, noun)
    if not head:
        return ""
    if earlier <= 0:
        return f"{head}."
    if earlier >= not_started:
        under = "that name is" if not_started == 1 else "those names are"
        return f"{head}; the earlier {_nouns(not_started, noun)} under {under} unchanged."
    return (f"{head}; the earlier {_nouns(earlier, noun)} under {earlier} of those names "
            f"{'is' if earlier == 1 else 'are'} unchanged.")


def kept_count(finished: int, noun: str = FILE) -> str:
    """The status line's tail for the finished files: "kept 1 finished file"."""
    return f"kept {finished} finished {_nouns(finished, noun)}"


def _finished_part(finished: list[str], folder: str, noun: str, notes) -> str:
    """The finished files, then what the finished box would have said about them (a hidden copy
    that could not be removed, an extra that sat out): the same sentences, each once."""
    part = finished_files(finished, folder, noun)
    said = list(dict.fromkeys(n for n in notes or () if n))
    return f"{part}\n\n{' '.join(said)}" if said else part


def stopped_batch(app: str, total: int, finished: list[str], folder: str, outcome: str,
                  in_flight: str, png: bool, not_started: int, earlier: int,
                  notes=()) -> tuple[str, str]:
    """A queue of `total` files stopped by Cancel after `finished` (basenames, at least one) were
    complete: (the box's body, the status line). `in_flight` is the basename of the file the queue
    was on, `outcome` what became of it; `not_started` files were never begun, `earlier` of them
    with an earlier export under their name; `notes`, what the finished files' renders said."""
    noun = noun_for(png)
    parts = [f"{app} stopped the export after {len(finished)} of {plural(total, noun)}. "
             f"{_finished_part(finished, folder, noun, notes)}"]
    parts += [s for s in (in_flight_sentence(outcome, in_flight, png),
                          not_started_sentence(not_started, earlier, noun)) if s]
    return "\n\n".join(parts), f"video export cancelled — {kept_count(len(finished), noun)}"


def failed_batch(index: int, total: int, finished: list[str], folder: str, not_started: int,
                 earlier: int, png: bool = False, notes=()) -> tuple[str, str]:
    """A queue of `total` files that stopped because file `index` (1-based) failed: (the paragraph
    the failure box gains after its reason, the status line). The failed file itself is the box's
    own first sentence, which stays as a single file's."""
    noun = noun_for(png)
    head = f"The export stopped at {noun} {index} of {total}."
    if finished:
        head += f" {_finished_part(finished, folder, noun, notes)}"
    parts = [head]
    rest = not_started_sentence(not_started, earlier, noun)
    if rest:
        parts.append(rest)
    status = f"video export stopped at {noun} {index} of {total}"
    if finished:
        status += f" — {kept_count(len(finished), noun)}"
    return "\n\n".join(parts), status


def cancelled_status(kept: str, not_started: int = 0, png: bool = False) -> str:
    """The status line of a render cancelled before any file of its queue finished (no box): main's
    words (`kept`, the in-flight file's kept sentence, or ""), then, in a queue, how many files
    were never begun. A single file passes no `not_started` and reads exactly as on main."""
    status = "video export cancelled"
    if kept:
        status += f" — {kept[0].lower()}{kept[1:].rstrip('.')}"
    rest = not_started_clause(not_started, noun_for(png))
    if rest:
        status += f"; {rest}" if kept else f" — {rest}"
    return status


# Said where an export ends before anything was rendered and before anything was replaced: Cancel
# at the Replace question, or No at the provisional-timing question. "Cancelled" is kept for a
# render that was stopped, so the two can no longer be confused in the status line.
NOT_STARTED_STATUS = "video export not started — nothing was replaced"


# WHAT A VIDEO DOOR SAYS WHILE ANOTHER VIDEO EXPORT HOLDS THE APP (one at a time), by the stage
# that one is at, each sentence true at its own stage only: nothing renders while its picker or a
# question is open, and Cancel cannot be asked of one already stopping.
CHOOSING = "choosing"   # a door's picker, save panel or question is open; nothing renders yet
RUNNING = "running"     # its batch renders, its pre-render check included
STOPPING = "stopping"   # Cancel (or the window's close) reached it; its worker is winding down
_BUSY_STATUS = {
    CHOOSING: "a video export is already being set up — finish or cancel that first",
    RUNNING: "a video export is already running — wait for it or cancel it first",
    STOPPING: "the last video export is still stopping — wait a moment",
}
# The greyed video items' reason, true at every stage: a menu item's text is set when the menu
# syncs, and is not rewritten as the stage moves on.
BUSY_REASON = "Another video export is open — finish or cancel it, or wait for it to stop."


def busy_status(stage: str) -> str:
    """The status line of a video door refused while another video export is at `stage`."""
    return _BUSY_STATUS[stage]
