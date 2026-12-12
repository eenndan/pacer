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
finished and are in the folder (named up to `NAMED_MAX`, the rest counted); what became of the file
in flight; how many were not started and, only where earlier files sit under those names, that
those are unchanged (an All-laps export over an earlier one leaves the earlier files of the laps it
never reached, under the very names the user expected to be new). One vocabulary: "stopped" for the
queue, "not started" for a file never begun, "kept" for a file left as it was.

PURE AND QT-FREE, so the table of outcomes is tested without a window (tests/
test_export_overwrite_window.py); `export_controller` reads the disk, puts these in its boxes and
status line, and decides which outcome it is in. A single-file export never reaches this module:
its words are main's."""
from __future__ import annotations

from ._signal import plural

# What became of the file the queue was on when it ended.
FINISHED = "finished"   # the stop reached it after its last frame: it completed, and is in the folder
KEPT = "kept"           # it stopped, and the earlier export at its path was left as it was
NOTHING = "nothing"     # it stopped, and nothing is left at its path

# Up to this many finished files are listed by name; past it the rest are counted.
NAMED_MAX = 3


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


def finished_files(names: list[str], folder: str) -> str:
    """The finished files and the folder they are in: each named up to `NAMED_MAX`, the rest
    counted ("… and 4 more"), as EXP-9's box listed them (it named five)."""
    listed = "\n".join(names[:NAMED_MAX])
    if len(names) > NAMED_MAX:
        listed += f"\n… and {len(names) - NAMED_MAX} more"
    if len(names) == 1:
        return f"The finished file was kept:\n\n{listed}\n\n{folder}"
    return f"The finished files were kept:\n\n{listed}\n\n{folder}"


def not_started_sentence(not_started: int, earlier: int) -> str:
    """How many files were never begun and, when `earlier` of them already had a file under their
    name, that those are unchanged. "" when every file was begun."""
    if not_started <= 0:
        return ""
    head = f"{plural(not_started, 'file')} {'was' if not_started == 1 else 'were'} not started"
    if earlier <= 0:
        return f"{head}."
    if earlier >= not_started:
        under = "that name is" if not_started == 1 else "those names are"
        files = "file" if not_started == 1 else "files"
        return f"{head}; the earlier {files} under {under} unchanged."
    files = "file" if earlier == 1 else "files"
    return (f"{head}; the earlier {files} under {earlier} of those names "
            f"{'is' if earlier == 1 else 'are'} unchanged.")


def kept_count(finished: int) -> str:
    """The status line's tail for the finished files: "kept 1 finished file"."""
    return f"kept {finished} finished {'file' if finished == 1 else 'files'}"


def stopped_batch(app: str, total: int, finished: list[str], folder: str, outcome: str,
                  in_flight: str, png: bool, not_started: int, earlier: int) -> tuple[str, str]:
    """A queue of `total` files stopped by Cancel after `finished` (basenames, at least one) were
    complete: (the box's body, the status line). `in_flight` is the basename of the file the queue
    was on, `outcome` what became of it; `not_started` files were never begun, `earlier` of them
    with an earlier file under their name."""
    parts = [f"{app} stopped the export after {len(finished)} of {plural(total, 'file')}. "
             f"{finished_files(finished, folder)}"]
    parts += [s for s in (in_flight_sentence(outcome, in_flight, png),
                          not_started_sentence(not_started, earlier)) if s]
    return "\n\n".join(parts), f"video export cancelled — {kept_count(len(finished))}"


def failed_batch(index: int, total: int, finished: list[str], folder: str, not_started: int,
                 earlier: int) -> tuple[str, str]:
    """A queue of `total` files that stopped because file `index` (1-based) failed: (the paragraph
    the failure box gains after its reason, the status line). The failed file itself is the box's
    own first sentence, which stays as a single file's."""
    head = f"The export stopped at file {index} of {total}."
    if finished:
        head += f" {finished_files(finished, folder)}"
    parts = [head]
    rest = not_started_sentence(not_started, earlier)
    if rest:
        parts.append(rest)
    status = f"video export stopped at file {index} of {total}"
    if finished:
        status += f" — {kept_count(len(finished))}"
    return "\n\n".join(parts), status


# Said where an export ends before anything was rendered and before anything was replaced: Cancel
# at the Replace question, or No at the provisional-timing question. "Cancelled" is kept for a
# render that was stopped, so the two can no longer be confused in the status line.
NOT_STARTED_STATUS = "video export not started — nothing was replaced"
