"""LibraryController — what pacer REMEMBERS about the driver, lifted out of `StudioWindow` (§7.1).

The second half of review §7.1's plan ("extract ExportController, then the library cluster"). Same
pattern and the same reason as `export_controller`, `scrub_controller` and `compare_controller`:
one object owns one cluster, the window holds it as `self.library_ctl`, and nothing here reaches
window state except through `self.win`.

WHAT IT OWNS — the app-support stores that outlive a session, and every gesture over them:
  * the session-library index: the load-time upsert and its personal-best MOMENT
    (`update_library`), the post-load refresh after a drag or a Save as track
    (`refresh_library_entry`), and the exclusions both share (`_library_excludes`);
  * the PB card's lifecycle (`show_pb_moment`, `_clear_pb_toast`, `_forget_pb_toast`) and where it
    may land (`_pb_card_keepout`);
  * File ▸ Library… and the privacy / portability controls injected into it — forget one
    recording, clear, restore, reveal, back up;
  * File ▸ Open Recent, which is a view of that same index;
  * the session records (File ▸ Session record…, the Library's editor callback, the lap panel's
    record chip);
  * the per-track focus list on the Coaching page;
  * the saved-tracks manager, including the rename that re-keys the library, the focus list and
    the records in one gesture (#295) and the delete that deliberately re-keys none of them.

WHY THIS BOUNDARY AND NOT A NARROWER ONE. Measured with an AST call graph over `StudioWindow`,
not chosen: the five library/PB methods the backlog named (`_update_library`,
`_refresh_library_entry`, `_show_pb_moment`, `_open_library`, `_forget_recording`) are NOT a
closed cluster on their own. They call the records (`_edit_session_record`, `_load_records`,
`_update_record_chip`), the focus list (`_update_focus_list`) and the track manager, and the
records call back into `_library_excludes` — a cycle, and the focus list and the track manager
sit on it too. Cutting at the five would have moved the coupling into two files. The smallest
strongly-connected set containing them is exactly the list above. What still crosses the
boundary is the window SHELL's own services — `_load`, `_apply_session_notice`, `_gate_action`,
the share-card pair, `_refresh_marks`, `_reveal_in_finder` and the reference load behind "Compare
with your previous PB" (`_compare_with_previous_pb`, which reads `previous_pb` back and calls
nothing here) — and none of them calls back into this cluster (a `_load` reaches `update_library`
again only when its worker finishes, on a later turn of the event loop).

WHAT IT DOES NOT OWN, and each is deliberate:
  * the MARKS (`_refresh_marks` and the rest). The privacy gestures call `self.win._refresh_marks()`
    three times, and nothing in marks calls back here, so marks sit outside the cycle; they are
    also the one store driven by the playhead and the video, not by the library.
  * `_reveal_in_finder`, shared with `ExportController` — it stays on the window both call.
  * File ▸ Save as track… (`_save_as_track`), a timing-trust gesture that ENDS by asking this
    controller to refresh the row.
  * three pieces of state that stay on the WINDOW because the window (or a tool) reads them:
    `_library_unwritable` (a clause of `_session_notice`), `_pb_toast` (read by
    `studio/dev/media_capture.py` and the lifecycle tests), and `_sidecar_path` (the load state
    `_disable_sidecar_if_open` clears).

TWO SHAPES KEEP THE IMPORT ONE-WAY (app -> controller, never back), as in `export_controller`:
`STATUS_MS` is passed in at construction, and nothing is imported from `app`. The logger keeps the
`studio.app` channel name these records were always written under (the stderr format prints it),
so moving the code did not rename a single log line.
"""
from __future__ import annotations

import logging
import math
import os
from dataclasses import dataclass, replace
from typing import NamedTuple

# The Qt-object liveness probe (PySide6's own runtime): a Python wrapper outlives the C++ object a
# deleteLater() has collected, and _clear_pb_toast has to tell those two apart.
import shiboken6
from PySide6.QtCore import QObject, QPoint, QRect, QTimer, Signal
from PySide6.QtWidgets import QFileDialog

from . import (
    _jsonstore,
    chapters,
    data_quality,
    demo,
    focus,
    library,
    session_record,
    sidecar,
    track_db,
)
from . import marks as marks_model
from .library_dialog import LibraryDialog
from .overlays import PBToast
from .session import DEFAULT_SAMPLE, fmt_time
from .session_record_dialog import SessionRecordDialog
from .workers import RemeasureWorker, start_worker

_log = logging.getLogger("studio.app")

# The debrief's PB line while a first open's circuit has no name (`waiting_for_name`): the PB and
# the focus list are both kept per track, so there is nothing to stand against until it has one.
NAME_WAIT_LINE = ("This circuit has no name yet, so there is no personal best to stand against: "
                  "File ▸ Save as track… names it, and decides your PB and focus list.")

# The debrief's first line on the synthetic demo, in the PB line's place (QA EVAL-2). The demo is
# not his driving (QA NEW-6), so no PB is logged and "First session logged at…" would be false: it
# says what is kept instead, which is nothing (`update_library`, `_save_focus`).
DEMO_DEBRIEF_LINE = ("This is the synthetic demo, so nothing is saved: no Library row, no personal "
                     "best, and a focus list that lasts only while the demo is open.")

# The no-GPS refusal as a Library row's reason: lower-case and stopless, as the row hover puts every
# reason after "Not available: " (`library_dialog.USE_AS_REFERENCE_REFUSED`).
_NO_GPS_ROW_REASON = (data_quality.NO_GPS_NO_REFERENCE[:1].lower()
                      + data_quality.NO_GPS_NO_REFERENCE[1:].rstrip("."))


class LibraryRefused(NamedTuple):
    """The window's `_library_unwritable` for a failed library write — what its notice needs
    (`app.library_unwritable_notice`), not the exception, whose traceback would keep the whole
    failed call alive. `errno`: what the disk said (the cause the notice names, wave 48).
    `sentence`: `_jsonstore.BackupFailed`'s own words when the write was refused because its copy
    could not be made first, else None. `kept`: the index already holds this recording's row — a
    re-open — which the refused write left exactly as it was."""
    errno: int | None
    sentence: str | None
    kept: bool


def _refusal(exc: OSError, entry: dict | None) -> LibraryRefused:
    """The `LibraryRefused` for `exc`, refusing the write of `entry` (None when the failure came
    before the entry was built)."""
    return LibraryRefused(exc.errno,
                          exc.sentence if isinstance(exc, _jsonstore.BackupFailed) else None,
                          _row_kept(entry))


def _row_kept(entry: dict | None) -> bool:
    """Whether the index holds `entry`'s row now. Read after the refused write, which leaves the
    index byte-identical (`_jsonstore.write_json`), so it is the row an earlier open wrote. An
    index that cannot be read holds no row the Library could show."""
    key = (entry or {}).get("fingerprint")
    if not key:
        return False
    try:
        return any(e.get("fingerprint") == key for e in library.load().get("entries", []))
    except Exception:  # noqa: BLE001 — a notice must never break the load that reports it
        _log.warning("could not re-read the library after a refused write", exc_info=True)
        return False


# THE VERDICT'S WORDING AND ITS LANDING, decided here and only shown by the window (QA r4 CODE-3,
# FIRST-OPEN-LOOP-7). `StudioWindow._session_notice` and `_land_on_debrief` used to re-derive the
# verdict from flag reads of their own, so a verdict change edited both files.
@dataclass(frozen=True)
class VerdictNotice:
    """The session notice's first-open wording for one verdict (`verdict_notice`). Not one clause:
    each part qualifies a different clause of the notice, so the window keeps its places.
    `line_wait`: the tail of the "unknown track" clause while the verdict waits for the line.
    `clause`: a clause of its own, after the timing one — the name wait, or too-uncertain timing.
    `whole_wait`: the tail of the "N of M chapters" clause while it waits for the whole recording."""

    line_wait: str = ""
    clause: str | None = None
    whole_wait: str = ""


@dataclass(frozen=True)
class Landing:
    """A first open's debrief, as `CentralView.show_debrief` shows it (`landing`): the PB line, the
    corners pre-promoted onto the focus list, whether "Compare with your previous PB" is offered,
    and whether anything was saved (False on the demo)."""

    pb_line: str | None
    promoted: list[int]
    compare: bool
    saved: bool


# THE LOOP'S GESTURES IN THE SESSION LOG (FIRST-OPEN-LOOP-3). The debrief pre-fills the focus list
# with no click (`pre_promote_focus`), so a focus.json on disk cannot say whether the driver ever
# touched it — and whether he did is what the race-day read asks. So each gesture writes one INFO
# line: the debrief shown with its default ("Pacer's default"), a focus edit and a Mark-dry click
# ("by hand"), and Compare with your previous PB. Lines name identities the log already holds —
# a fingerprint and a track, never a path — and are written on the success path only (a failure
# has its own WARNING/ERROR line, `_focus_failed`).
def loop_subject(fingerprint: str | None, track: str | None) -> str:
    """How a loop line names a recording: "GX0068 (Sandown Park)"."""
    return f"{fingerprint or 'unnamed recording'} ({track or 'no track'})"


def corner_list_text(cids) -> str:
    """How a loop line names corners: "C3, C5, C7", or "nothing"."""
    return ", ".join(f"C{int(c)}" for c in cids) or "nothing"


def previous_pb_missing_text(entry: dict, missing_path: str | None) -> str:
    """What "Compare with your previous PB" says when that PB's footage is not on disk any more —
    plainly, naming the file and where it was, instead of a load failing on it (4 of the owner's 8
    library rows point at footage moved or deleted since). `missing_path` is the first recorded
    path that is gone, or None when the row recorded none. Here rather than in `library`, which
    is a data module: the ▸ menu path is window chrome."""
    track = entry.get("track") or "this track"
    best = entry.get("best")
    lap = f"Your previous best at {track}" + (f" ({fmt_time(float(best))})" if best is not None
                                              else "")
    if not missing_path:
        return f"{lap} has no footage on record, so there is nothing to compare it with."
    return (f"{lap} was recorded on footage that is no longer where Pacer saw it: "
            f"{os.path.basename(missing_path)} is missing from {os.path.dirname(missing_path)}. "
            "If you moved it, load it with Coaching ▸ Load reference recording… to compare.")


def missing_footage(entry: dict) -> tuple[bool, str | None]:
    """Whether a library row's footage is gone — (gone, the first recorded path that is missing).
    Gone when the row recorded no path, or when ANY of its chapters is missing: the compare loads
    the recording whole, so one missing chapter fails it as surely as all of them. One `stat` per
    recorded path, so a caller probes it once per gesture or menu opening, not per sync."""
    paths = [p for p in entry.get("paths") or [] if p]
    missing = next((p for p in paths if not os.path.exists(p)), None)
    return (not paths or missing is not None), missing


def _files_identity(paths: list[str]) -> tuple | None:
    """Each file's (real path, size, mtime) — what tells "the same files" from a copy put there
    since — or None when one cannot be stat'ed."""
    try:
        return tuple((os.path.realpath(p), st.st_size, st.st_mtime_ns)
                     for p in paths for st in (os.stat(p),))
    except OSError:
        return None


class IdealUpdater(QObject):
    """Library ▸ Update (cool/library-update-ideals): re-measure the rows an older ideal-lap maths
    measured, one recording at a time, off the UI thread, and write each row the way a re-open
    writes it — with none of a re-open's window: the open session, Open Recent's order, the PB card,
    the debrief and every sidecar beside the footage are left alone (the sidecar is only READ, by
    `RemeasureWorker`). The Library window drives it and shows its `progress` and `finished`.

    What a row's re-open re-decides is what it gets: `Session.library_entry` (the best lap, lap
    count, trust flags, track and ideal, stamped with this build's version) through
    `library.remeasure_and_save`, the re-open's `keyed` + `upsert`. A PB history is read off the rows
    (`library.pb_series`), so it moves exactly as a re-open would move it — and a row that changed
    more than its ideal is counted and named in `finished`, never only re-drawn.

    ONE RECORDING LOADING AT A TIME: a row starts only while the window has no load of its own in
    flight (`_load_worker`, `_ref_load_worker`), and the next starts when the last has finished.
    `cancel` stops the read at its next GPS payload and writes nothing more; each row is written
    whole, under the store lock, or not at all. The worker sits in the window's `_load_workers`, so
    a window closing mid-row waits for it (`StudioWindow._drain_load_workers`)."""

    progress = Signal(int, int)       # (rows done, rows to do)
    row_written = Signal(dict)        # a row as it now stands, the moment it is written
    finished = Signal(dict)           # the summary (`_finish`)

    _WAIT_MS = 250                    # how often a row waiting on the window's own load looks again

    def __init__(self, win, parent=None):
        super().__init__(parent)
        self.win = win
        self._token = 0
        self._queue: list[dict] = []
        self._worker = None
        self._running = False
        # A row whose files measured as ANOTHER outing (`library.REMEASURE_OTHER`): fingerprint ->
        # those files' identity then. The row keys on the first GPS fix's clock, which only a read
        # of the recording gives, so it is remembered for the window's life rather than re-read on
        # every Library open — and only while the files at its paths are those same files.
        self._other_recording: dict[str, tuple | None] = {}
        # A verified row a provisional measurement left whole (`library.REMEASURE_KEPT`), the same
        # way: re-reading the same files would only keep it again, so it is not offered again.
        self._kept_whole: dict[str, tuple | None] = {}

    def running(self) -> bool:
        return self._running

    def another_recording(self, row: dict) -> bool:
        """True when this window's Update found `row`'s paths holding another recording and those
        files have not changed since: it is not offered again (`LibraryDialog`)."""
        then = self._other_recording.get(str(row.get("fingerprint")))
        return then is not None and then == _files_identity(row.get("paths") or [])

    def kept_whole(self, row: dict) -> bool:
        """True when this window's Update kept `row` whole (`library.REMEASURE_KEPT`) and its files
        have not changed since: it is not offered again (`LibraryDialog`)."""
        then = self._kept_whole.get(str(row.get("fingerprint")))
        return then is not None and then == _files_identity(row.get("paths") or [])

    def start(self, rows: list[dict]) -> None:
        if self._running or not rows:
            return
        self._token += 1
        self._running = True
        self._queue = list(rows)
        self._total, self._done = len(rows), 0
        self._updated: list[dict] = []
        self._changed: list[tuple[dict, dict]] = []
        self._failed: list[tuple[dict, str]] = []
        self._kept: list[dict] = []
        self._cancelled = False
        self._index_before = library.load()      # the PBs as they stood, for `library.pb_changes`
        _log.info("library update: re-measuring %d row(s) measured by an older ideal lap",
                  len(rows))
        self.progress.emit(0, self._total)
        self._next()

    def cancel(self) -> None:
        if not self._running:
            return
        self._cancelled = True
        if self._worker is not None:
            self._worker.cancel()      # its result is dropped by the token, its thread by `finished`
        self._finish()

    def _window_loading(self) -> bool:
        return any(getattr(self.win, name, None) is not None
                   for name in ("_load_worker", "_ref_load_worker"))

    def _next(self) -> None:
        # A row still reading (a cancelled run's last, too) calls this again when it finishes.
        if not self._running or self._worker is not None:
            return
        if not self._queue:
            self._finish()
            return
        if self._window_loading():
            QTimer.singleShot(self._WAIT_MS, self, self._next)
            return
        row = self._queue.pop(0)
        paths = list(row.get("paths") or [])
        if not paths or not all(os.path.exists(p) for p in paths):
            self._failed.append((row, "its files are no longer there"))
            self._advance()
            return
        worker = RemeasureWorker(self._token, str(row.get("fingerprint")), paths)
        self._worker, self._row = worker, row
        workers = getattr(self.win, "_load_workers", None)
        if isinstance(workers, set):
            workers.add(worker)
        worker.measured.connect(self._on_measured)
        worker.finished.connect(lambda w=worker: self._on_worker_finished(w))
        start_worker(worker)       # after the GUI-thread gc.collect() every worker gets

    def _on_measured(self, token: int, fingerprint: str, entry, error: str) -> None:
        if token != self._token or not self._running:
            return
        row = self._row
        if entry is None:
            self._failed.append((row, error or "it could not be measured"))
            return
        try:
            written = library.remeasure_and_save(fingerprint, entry)
        except OSError as exc:
            _log.exception("library update: %s not written", fingerprint)
            self._failed.append((row, exc.sentence if isinstance(exc, _jsonstore.BackupFailed)
                                 else f"the library could not be written ({exc.strerror or exc})"))
            return
        if written == library.REMEASURE_KEPT:
            # Measured, and nothing wrong with it: the row it would replace is the truer one.
            self._kept_whole[fingerprint] = _files_identity(row.get("paths") or [])
            self._kept.append(row)
            return
        if isinstance(written, str):
            if written == library.REMEASURE_OTHER:
                self._other_recording[fingerprint] = _files_identity(row.get("paths") or [])
            self._failed.append((row, written))
            return
        before, after = written
        self._updated.append(after)
        self.row_written.emit(after)
        if library.remeasure_changes(before, after):
            self._changed.append((before, after))

    def _on_worker_finished(self, worker) -> None:
        workers = getattr(self.win, "_load_workers", None)
        if isinstance(workers, set):
            workers.discard(worker)
        worker.deleteLater()           # finished: run() has returned (`StudioWindow._release_worker`)
        if worker is self._worker:
            self._worker = None
        if not self._running:
            return
        if worker._token == self._token:
            self._advance()
        else:
            self._next()               # a cancelled run's last row, which a new run waited for

    def _advance(self) -> None:
        self._done += 1
        self.progress.emit(self._done, self._total)
        self._next()

    def _finish(self) -> None:
        self._running = False
        self._token += 1
        index = library.load()
        moved = [r for pair in self._changed for r in pair]
        summary = {"updated": list(self._updated), "changed": list(self._changed),
                   "failed": list(self._failed), "kept": list(self._kept), "cancelled": self._cancelled,
                   "total": self._total, "index": index,
                   # A personal best the run moved, said once: the PB chart is read off the rows.
                   "pbs": library.pb_changes(self._index_before, index, moved)}
        _log.info("library update: %d updated, %d changed beyond the ideal, %d kept, %d not, of "
                  "%d%s", len(self._updated), len(self._changed), len(self._kept),
                  len(self._failed), self._total,
                  " (cancelled)" if self._cancelled else "")
        self.finished.emit(summary)


class LibraryController:
    """Owns the library / records / focus / saved-tracks cluster for ONE `StudioWindow`. Built once,
    in the window's constructor, BEFORE `_build_menu` (which wires File ▸ Library…, Open Recent,
    Session record…, Reveal and Back up straight to it)."""

    # What a record's Delete, and a save that empties one, say: both took the same copy first.
    _RECORD_DELETED = ("session record deleted — a copy of your records is kept as "
                       "session_records.json.delete.bak")

    def __init__(self, win, status_ms: int):
        self.win = win
        self._status_ms = status_ms
        # Called once the Library window closes (`open_library`), because Forget, Clear, Restore
        # and a track rename change the index from in there. The window wires it to its welcome
        # re-read; None — a controller over a stub window, as the tests build it — does nothing.
        self.on_library_closed = None
        # What the last `update_library` decided, as ONE value (QA r4 CODE-3): `verdict`, a
        # `library.Verdict`, reset on every call. The five names the landing, the notice and the
        # tests read (`opened_new`, `waiting_for_whole`, `waiting_for_line`, `waiting_for_name`,
        # `degraded_first_open`) are read-only views of it, below; the outputs that are not states
        # stay plain attributes. `pb_standing`: where its best lap stands against the track's PB
        # (`library.pb_standing_for`), set once the row is written.
        self.verdict = library.Verdict.EXCLUDED
        self.pb_standing: dict | None = None
        # Whether that standing was left for the session notice to say (`leave_standing`): no
        # debrief and no card stated it. Reset on every call.
        self.standing_unsaid = False
        # Whether that standing was withheld because the best lap is not counted in the bests
        # (`_pb_decision`, review F1). Reset on every call.
        self.best_withheld = False
        # The library row the last `update_library`'s NEW personal best beat (`library.previous_pb`)
        # — what "Compare with your previous PB" loads as the reference (board review PS-B4). None
        # unless that load celebrated a beat. Reset on every call.
        self.previous_pb: dict | None = None
        # The lap card's PB verdict (`card_pb`, `_decide_card`): (standing, the beaten row's
        # date). Reset on every call.
        self._card: tuple[dict | None, str | None] = (None, None)
        # THE SYNTHETIC DEMO (QA EVAL-2). `demo_preview`: the last `update_library` was the demo, a
        # first open that wrote nothing (reset on every call; True with no valid lap too, where the
        # verdict is EXCLUDED). `_demo_focus`: its focus list, as (the Session it was promoted on,
        # the items) — held here and never written, so it dies with that session: every load
        # builds a new one.
        self.demo_preview = False
        self._demo_focus: tuple[object, list[focus.FocusItem]] | None = None

    # THE VERDICT'S VIEWS, under the names their readers have always used. The class default keeps
    # them readable on a controller built without __init__ (a `__new__` fixture) as "nothing
    # decided", which is what `getattr(..., False)` read before.
    verdict: library.Verdict = library.Verdict.EXCLUDED
    standing_unsaid = False
    best_withheld = False
    _card: tuple[dict | None, str | None] = (None, None)

    @property
    def opened_new(self) -> bool:
        """True when this load decided a first-open verdict and KEPT it: a whole recording with no
        index row, on a trusted line, once its row is WRITTEN (`update_library` sets DECIDED,
        WAIT_NAME or DEGRADED only after `library.upsert_and_save` returns; a refused write is
        WRITE_FAILED and leaves this False), or the demo when it has a valid lap (never indexed,
        so every open of it is a first open). False for an excluded load (the bundled
        DEFAULT_SAMPLE, or no valid lap: `_library_excludes`), and for a partial or untrusted-line
        load, which sets `waiting_for_whole` or `waiting_for_line` instead."""
        return self.verdict.opened_new

    @property
    def waiting_for_whole(self) -> bool:
        """PART of a recording the index does not hold yet (QA NEW-1): no verdict and no row, both
        wait for the whole recording. Read by the session notice (which says so) and by
        `refresh_library_entry` (which must not write that row behind its back)."""
        return self.verdict.waiting_for_whole

    @property
    def waiting_for_line(self) -> bool:
        """THE VERDICT ALSO WAITS FOR TRUSTED TIMING (QA NEW-3b/NEW-4): a NEW recording's whole
        first open on a start line the loader fitted itself (`session.timing_verified` False, a
        circuit Pacer does not know) decided nothing and wrote no row, exactly as a partial open
        does; the drag that places the line, or File ▸ Save as track…, decides it then, once
        (`refresh_library_entry`)."""
        return self.verdict.waiting_for_line

    @property
    def waiting_for_name(self) -> bool:
        """That decision was made on trusted timing with NO track name (a line placed at an unknown
        circuit), so the PB standing and the focus list, both kept per track, wait for Save as
        track to name it (`_land_named_verdict`: WAIT_NAME -> DECIDED)."""
        return self.verdict.waiting_for_name

    @property
    def degraded_first_open(self) -> bool:
        """A FIRST OPEN ON DEGRADED TIMING DECIDES NOTHING EITHER (QA REG-2). Its PB is refused
        (`library.pb_moment_for`) and so is every focus baseline (`focus.baseline_refusal`), so a
        debrief would be the Coaching page maximized over "Esc returns to your usual layout." and
        an Add whose corner could never be checked. Like a partial open (#420) it lands on the
        usual layout, where the map's banner shows the GPS, and the notice says why in one line
        (`degraded_notice`). Unlike a partial open its row IS written, flagged `degraded`: the
        recording is whole, and no later load of it would decide more."""
        return self.verdict.degraded_first_open

    # --------------------------------------------------------------- session library index (F8)
    def update_library(self, paths: list[str]) -> dict | None:
        """Upsert the just-loaded recording into the local session-library index. Fully guarded: a
        library write must never disrupt a load. Skips the bundled DEFAULT_SAMPLE and any recording
        with no valid laps (a junk row the library would surface forever).

        Returns the "new personal best" MOMENT (a library.pb_moment dict) or None. The moment is
        decided against the index AS IT IS BEFORE THIS SESSION IS UPSERTED, and ONLY when the timing
        is VERIFIED and NOT data-quality degraded — a PB against an arbitrary provisional start line
        is meaningless, and a PB whose absolute timing the app itself calls ESTIMATED (media-clock /
        low GPS) isn't one to celebrate, so we never celebrate either. The caller shows the
        celebratory banner from the returned moment. A refused write keeps a re-open's moment (the
        comparison already succeeded) but not a first open's (WRITE_FAILED): "First session logged
        here" beside "couldn't be added to your library" claims a row that does not exist (QA W4
        REG-2), so the moment waits for the retry that writes the row (`_land_deferred_verdict`).

        Deciding it BEFORE the upsert is NOT what stops a recording being its own prior PB — that
        line used to claim it did, and the app celebrated exactly that: open one chapter, click
        this window's own "Load full recording", and the toast announced the full recording beating
        the chapter it had just chained, "0.57 s faster than your previous best". The comparison is
        by TRACK, and the partial load had already put this recording's own entry under that track
        (one upsert earlier, seconds ago). The ENTRY'S FINGERPRINT is what makes the promise true,
        so it is passed in: library.pb_moment partitions the index on it and takes the prior from
        the OTHER recordings — so the same outing can no longer be the bar, while a full chain that
        genuinely beats a DIFFERENT recording on that track still celebrates (see there for why
        suppressing on mere presence would swallow exactly that).

        PART OF A RECORDING DECIDES NOTHING (QA NEW-1). A load that is a strict subset of its
        recording's chapters on disk, or whose folder lacks a chapter between two it holds
        (`chapters.part_of_recording`; missing FIRST chapters alone are whole for this), or that
        skipped a chapter between two it loaded (wave 42: with a 0-byte chapter 2 of 3, a first
        open at an unnamed circuit stored a row with a best of 0:45.53 from 2 of 6 laps while its
        verdict waited for the name — the lost chapter held 0:44.87), returns no
        moment, sets no standing and is never a first open: its best lap and ranked corners are a
        sample of the outing. On the owner's SD_19_09, chapter 1 announced "0:46.862, 0.05 s faster" for a true 0:46.808,
        0.10 s faster, and a focus list without the session's biggest loss. For a recording the
        index does NOT hold yet it also writes NO ROW, and that is what saves the verdict for the
        whole recording: a stored partial row makes the full load a re-open (no debrief), and
        `library.pb_moment`'s own-best rule then silences its PB as well. With no row, the whole
        recording's first load — Load full recording in that window, or any door later — is
        decided exactly as a drop decides it. The cost: until then the session is in neither the
        Library nor Open Recent. Only the command line can open part of a new recording now, and
        the session notice says what waits (`waiting_for_whole`). A recording the index already
        holds is still upserted — a part of it never displaces a fuller row (`library._keeps`).

        NOR DOES AN UNTRUSTED START LINE (QA NEW-3b). A new recording at a circuit Pacer does not
        know is timed on a line the loader fitted itself, and on the owner's MK layout that fit sat
        where the track crosses itself: laps off by up to ±2.6 s, a 1:49.5 "lap" valid, and the
        debrief maximized over the one map that could fix it. Its whole first open therefore decides
        nothing and writes no row either (`waiting_for_line`); the drag that places the line, or
        File ▸ Save as track…, decides it once (`refresh_library_entry`), and the row is written
        then, with the verified best. A line placed at a circuit with no name leaves the PB and
        the focus list to the name (`waiting_for_name`), unless the timing is degraded: then no
        name brings either (`degraded_first_open`), so none is waited for (QA r4 CODE-2).

        THE SYNTHETIC DEMO IS A FIRST OPEN THAT KEEPS NOTHING (QA EVAL-2). #424 kept it out of every
        store (QA NEW-6: it is not his driving), but by returning before `opened_new`, so the demo
        never showed the debrief, and the debrief is the loop an evaluator came to see. Now it lands
        there on EVERY open: the index never holds a row for the demo, and "no row" is what a first
        open means, so remembering "seen it" in memory would invent a second rule, and a re-open
        that forgot what the first did is exactly "nothing is saved". No row, moment or standing is
        decided (the lead says so instead: `debrief_pb_line`), and its focus list lives in memory
        (`_save_focus`)."""
        self.verdict, self.pb_standing, self.previous_pb = library.Verdict.EXCLUDED, None, None
        self.standing_unsaid = self.best_withheld = False
        self._card = (None, None)
        self.demo_preview = self._is_demo(paths)
        self.win._library_unreadable = False
        if self.demo_preview:
            self.verdict = library.first_open_verdict(
                demo=True, excluded=not self.win.session.valid_lap_ids())
            return None
        if self._library_excludes(paths):
            return None
        moment = None
        verdict = library.Verdict.EXCLUDED
        entry = None
        try:
            # A DAMAGED INDEX JUDGES NO PERSONAL BEST (wave 36): `load` reads it as empty, and that
            # empty index made the third session at a track "First session logged" there. The
            # row is still written (`save` copies the damaged file aside first); the session
            # notice says why no standing was given (`StudioWindow._session_notice`).
            damaged = library.unreadable()
            self.win._library_unreadable = damaged
            prior_index = library.load()
            # Keyed against the index as it stands: another camera's recording with this GoPro
            # number is a first open under its own key, never a re-open of that row (LEFT-27).
            entry = library.keyed(self.win.session.library_entry(paths), prior_index)
            key = entry.get("fingerprint")
            verdict = library.first_open_verdict(
                demo=False, excluded=False,
                new=not any(e.get("fingerprint") == key for e in prior_index.get("entries", [])),
                partial=chapters.part_of_recording(
                    paths, getattr(self.win.session, "skipped_chapters", None) or []),
                verified=self.win.session.timing_verified,
                degraded=bool(entry.get("degraded")), track=entry.get("track"))
            if verdict in (library.Verdict.WAIT_WHOLE, library.Verdict.WAIT_LINE):
                self.verdict = verdict
                return None
            standing = None
            if verdict is not library.Verdict.PART_KNOWN and not damaged:
                moment, standing = self._pb_decision(entry, prior_index)
            if not damaged:
                self._card = self._decide_card(verdict, entry, prior_index)
            # A LOAD's measurement: a verified named row outlives a provisional one that found no
            # circuit (`library._verified_row_outlives`); `refresh_library_entry` never asks.
            library.upsert_and_save(entry, reopen=True)
            # Only once the row is WRITTEN: a recording whose row could not be saved would land on
            # the debrief again on every open.
            self.verdict, self.pb_standing = verdict, standing
            self.win._library_unwritable = False
        except OSError as exc:
            # The DISK said no. That is the one library failure the user can act on, so it is the
            # one that earns a notice; the traceback goes to the logger rather than a print. A first
            # open keeps its verdict as WRITE_FAILED (QA r4 CODE-6): with no row, the next open
            # decides it again, and so does the next line drag or Save as track in this window
            # (`refresh_library_entry`), where a plain row would make the recording known with its
            # verdict never given.
            self.verdict = (library.Verdict.WRITE_FAILED if verdict in library.FIRST_OPENS
                            else verdict)
            if self.verdict is library.Verdict.WRITE_FAILED:
                moment = None     # shown with its row, by the retry that writes it (QA W4 REG-2)
            self.win._library_unwritable = _refusal(exc, entry)
            _log.exception("session library not updated")
        except Exception:  # noqa: BLE001 — the index is additive; never break a load
            # ANYTHING ELSE IS OUR BUG, and must not be reported as theirs. The notice names a
            # cause on the disk (then: "check permissions"); saying that about a TypeError in
            # our own entry construction sends them to fix a filesystem that is fine. (Caught in
            # review: a stub session in test_load_failure raised AttributeError here and the
            # status bar duly advised the user about permissions.) Logged, not surfaced; the
            # verdict stays EXCLUDED, nothing decided.
            _log.exception("session library not updated (not a write failure)")
        return moment

    def _pb_decision(self, entry: dict, index: dict) -> tuple[dict | None, dict | None]:
        """(moment, standing) for this session's `entry` against `index`, and the row a beat was
        measured against into `previous_pb`.

        Decided against the index BEFORE this session is upserted, gated on BOTH timing axes — a
        provisional/unconfirmed start line makes the lap number meaningless, and a
        data-quality-degraded (media-clock / low-GPS ESTIMATED) time isn't one to celebrate
        (library.pb_moment_for returns None for either) — and on this recording's own IDENTITY,
        which is what keeps the chapter it just chained from being its "previous best".
        `previous_pb` comes from the same index: after the upsert this recording's own row is the
        track's best. Kept even if the write that follows fails.
        The entry's day and clock keep a LATER row from being a prior or the previous PB (REG2-GAP-1:
        an older, faster first open is the track's "fastest", never a beat — `library.pb_moment`)."""
        # A BEST LAP NOT COUNTED IN THE BESTS CLAIMS NOTHING (review F1). With every valid lap
        # flagged the best falls back to a ⚠ dropout lap (`bests.best_candidate_ids`), and its row
        # is stored `dropout: true` — out of the PB set (`library.is_trustworthy`). Compared anyway,
        # it read "New personal best! … 0.45 s faster than your previous best". So no moment and no
        # standing; the notice says the lap card's own words for that lap (`standing_notice`).
        self.best_withheld = self._best_not_counted(entry)
        if self.best_withheld:
            return None, None
        moment, standing, previous = self._judge(entry, index)
        if (moment or {}).get("kind") == "beat":
            # A beat writes its row, None included, as it always did. (A beat always has one:
            # `pb_moment`'s prior and `previous_pb`'s row come from the same rows.)
            self.previous_pb = previous
        return moment, standing

    def _judge(self, entry: dict, index: dict) -> tuple[dict | None, dict | None, dict | None]:
        """(moment, standing, the row a beat was measured against) for this session's `entry`
        against `index`: the comparison `_pb_decision` makes, with no state of its own, so the lap
        card's verdict (`_decide_card`) is the same comparison by construction."""
        key = entry.get("fingerprint")
        # The day AND the first-fix clock: two sessions of one day are ordered by the clock, the
        # rule the focus list uses (`library.recorded_after`, QA W4 REG-1).
        # ...and which way round the laps ran: a row run the other way round is another lap
        # (`library.other_way`, cool/pb-per-direction).
        when = {"date": entry.get("date"), "start_ms": entry.get("start_ms"),
                "rotation": entry.get("rotation")}
        trust = (self.win.session.timing_verified, index, entry.get("track"), entry.get("best"))
        degraded = self.win.session.timing_quality.degraded
        moment = library.pb_moment_for(*trust, degraded=degraded, fingerprint_key=key, **when)
        standing = library.pb_standing_for(*trust, degraded=degraded, fingerprint_key=key, **when)
        previous = (library.previous_pb(index, entry.get("track"), key, **when)
                    if (moment or {}).get("kind") == "beat" else None)
        # A session that could not read a chapter keeps its verdict (the coordinator's ruling, wave
        # 42 — the owner can reverse it): the laps read are real. But its best is the best of what
        # was read, so the moment and the standing carry `unread`, and every sentence made of
        # them — the toast, the debrief's PB line, the session notice — says so
        # (`library.unread_qualifier`).
        if entry.get("unread"):
            moment = {**moment, "unread": entry["unread"]} if moment else moment
            standing = {**standing, "unread": entry["unread"]} if standing else standing
        return moment, standing, previous

    # THE CARD'S MARK IS A FACT ABOUT THE SESSION AND THE LIBRARY (cool/pb-mark-same-on-reopen).
    # The card's "NEW PB" mark read the load's first-open standing, and a re-open decides none (its
    # own row silences `library.pb_moment`, by design: a re-open is not news), so with the same
    # Library a recording's card had the mark on its first open and lost it on every open after.
    # Now the card is judged against the Library as it stands, without this recording's own rows
    # and without the other cameras' recordings of the same heat (`library.heat_rows`): a beat of
    # the best recorded BEFORE it; none once a later session is in the Library (back-catalogue is
    # never a beat, REG2-GAP-1); none while another camera's recording of the same heat holds a
    # quicker best, by any margin, as a later session's does (the heat's fastest file carries it,
    # and so does each file whose best equals it). A first open and a re-open judge alike, so the card changes only when the
    # Library does. The toast, the debrief and the session notice stay first-open surfaces (one
    # heat says its standing once, R1); only the card, and the report that embeds it, reads this.
    _CARD_VERDICTS = frozenset({library.Verdict.DECIDED, library.Verdict.REOPEN})

    def card_pb(self) -> tuple[dict | None, str | None]:
        """(standing, the beaten row's ISO date) for the lap card's PB mark (`share_card.pb_mark`):
        `_decide_card`'s for a whole recording on trusted, named timing (a first open or a
        re-open), the load's own standing otherwise (none, but for a name decided since)."""
        if self.verdict in self._CARD_VERDICTS:
            return self._card
        return self.pb_standing, (self.previous_pb or {}).get("date")

    def _decide_card(self, verdict: library.Verdict, entry: dict,
                     index: dict) -> tuple[dict | None, str | None]:
        """The card's (standing, beaten row's date) for `entry` under `verdict`: `_judge` against
        `index` without this recording's own rows (whatever best they stored: the card describes
        today's best lap) and without this heat's other cameras. None for any other verdict (part
        of a recording among them), for a ⚠ best not counted in the bests (review F1), and while
        a camera of the same heat holds a quicker best."""
        if verdict not in self._CARD_VERDICTS or self._best_not_counted(entry):
            return None, None
        key, track, best = entry.get("fingerprint"), entry.get("track"), entry.get("best")
        rows = [e for e in index.get("entries", []) if not (key and e.get("fingerprint") == key)]
        twins = library.heat_rows({"entries": rows}, track, key, entry.get("start_ms"),
                                  entry.get("rotation"))
        if best is not None and any(e.get("best") is not None and library.is_trustworthy(e)
                                    and float(e["best"]) < float(best) for e in twins):
            return None, None
        heat = {id(e) for e in twins}
        others = {**index, "entries": [e for e in rows if id(e) not in heat]}
        _moment, standing, previous = self._judge(entry, others)
        return standing, (previous or {}).get("date")

    def _best_not_counted(self, entry: dict) -> bool:
        """Whether this session's best lap is kept out of the bests: its row's ⚠ flag (a dropout
        best, the axis `library.is_trustworthy` reads beyond the two timing gates), or the lap in
        the session's ⚠ set (`data_quality.not_counted_ids`) — the test `standing_notice` uses."""
        if bool(entry.get("dropout")):
            return True
        session = self.win.session
        ask = getattr(session, "best_lap_id", None)
        best_id = ask() if callable(ask) else None
        return best_id is not None and best_id in data_quality.not_counted_ids(session)

    def _land_deferred_verdict(self, paths: list[str]) -> None:
        """The first-open verdict `update_library` deferred for an untrusted start line, decided
        now that the line is trusted: the same decision and the same landing a load's tail makes
        (`StudioWindow._land_on_debrief`), once, because the row is written here and the recording
        is never new again. A refused write (WRITE_FAILED) lands nothing, not even the card: the
        notice says the library is unwritable, the next such gesture decides it again, and a
        moment is shown once, with the row it belongs to (QA r4 CODE-6). A refused LOAD shows no
        card either (`update_library` returns no moment under WRITE_FAILED, QA W4 REG-2), so the
        retry that writes the row always owes it: the debrief carries it, or the card does. (#529's
        `_card_owed` told a load's shown card from a retry's withheld one; with no card at the
        load there is nothing left to tell apart.)"""
        moment = self.update_library(paths)
        if self.verdict is library.Verdict.WRITE_FAILED:
            self.win._apply_session_notice()
            self.update_focus_list()
            return
        landed = self.win._land_on_debrief()
        if not landed and moment is not None:
            self.show_pb_moment(moment)
        self.leave_standing(said=landed or moment is not None)
        self.win._apply_session_notice()
        self.update_focus_list()

    def _land_named_verdict(self, entry: dict) -> None:
        """The rest of a first open decided without a track name (`waiting_for_name`), now that
        Save as track has named the circuit: the PB standing against the OTHER recordings at that
        track ("First session logged at …" when there are none) and the focus promotion. Not a
        second landing: an open debrief takes the new lead in place, and otherwise a moment worth
        a card gets the card. Guarded like every landing. The verdict moves WAIT_NAME -> DECIDED:
        still this load's first open (`opened_new`), no longer waiting for a name."""
        self.verdict = library.Verdict.DECIDED
        key = entry.get("fingerprint")
        index = library.load()
        # This recording's own row, written unnamed when the line was placed, is not a prior.
        others = {**index, "entries": [e for e in index.get("entries", [])
                                       if e.get("fingerprint") != key]}
        moment, self.pb_standing = self._pb_decision(entry, others)
        self._card = self._decide_card(self.verdict, entry, others)
        view = getattr(self.win, "view", None)
        try:
            cids = view.opportunities.shortlist_cids() if view is not None else []
            promoted = self.pre_promote_focus(cids) if cids else []
            # The view owns the debrief's on/off: it takes the lead only while the debrief is up.
            landed = view is not None and view.update_debrief_lead(
                self.debrief_pb_line(), promoted, self.offers_pb_compare(self.pb_standing),
                saved=not self.demo_preview)
            if not landed and moment is not None:
                self.show_pb_moment(moment)
            self.leave_standing(said=landed or moment is not None)
            self.win._apply_session_notice()
        except Exception:  # noqa: BLE001 — a landing must never break the gesture it ends
            _log.warning("named first-open verdict not shown", exc_info=True)

    def debrief_pb_line(self) -> str | None:
        """The debrief's PB sentence for the last `update_library` (None when it has none), or,
        while the circuit has no name, what the PB and the focus list are waiting for, or, on the
        demo, that nothing is kept."""
        if self.demo_preview:
            return DEMO_DEBRIEF_LINE
        if self.pb_standing:
            return library.pb_standing_text(self.pb_standing, fmt_time)
        return NAME_WAIT_LINE if self.waiting_for_name else None

    def leave_standing(self, said: bool) -> None:
        """Record whether this first open's PB standing was STATED by its landing — the debrief's
        lead or the celebration card (`said`) — and so whether the session notice says it instead
        (`standing_notice`). Called once the landing is decided, by the load's tail and by the two
        landings decided later (`_land_deferred_verdict`, `_land_named_verdict`)."""
        self.standing_unsaid = bool(self.pb_standing) and not said

    def standing_notice(self) -> str | None:
        """The session notice's PB clause (`library.pb_standing_notice`), or None: only for a
        standing no debrief and no card stated (`leave_standing`), so it is never said twice and
        is never the celebration. The standing itself carries every trust rule the card and the
        debrief obey — none on part of a recording, an untrusted line, estimated timing or a
        re-open (`library.pb_standing_for`). Two more, because this line is re-decided on every
        timing edit while the standing was decided once, at the load:

          * the best lap it quotes is still the session's best — a start-line drag since re-times
            every lap, and a sentence about the old number would be a claim about no lap on screen
            (the card's mark keeps the same rule, `share_card.pb_mark`);
          * that best lap is not a ⚠ lap kept out of the bests (`data_quality.not_counted_ids`):
            when every valid lap is flagged the best falls back to a lap whose time is in doubt
            (`bests.best_candidate_ids`), and that lap stands against nothing."""
        standing = self.pb_standing
        session = self.win.session
        if standing is None and self.best_withheld and self.opened_new:
            # No standing because the best lap is a ⚠ lap: the lap card's own words for it, so
            # the first open is not silent about why (`share_card.best_warning`'s line).
            best_id = session.best_lap_id()
            return data_quality.not_counted_line(session, best_id) or None
        if not standing or not self.standing_unsaid:
            return None
        best_id = session.best_lap_id()
        if best_id is None or best_id in data_quality.not_counted_ids(session):
            return None
        if abs(float(session.lap_time(best_id)) - float(standing["best"])) > 5e-4:
            return None
        return library.pb_standing_notice(standing, fmt_time)

    def degraded_notice(self) -> str | None:
        """The session notice's clause for a first open on degraded timing (QA REG-2): what rules
        the verdicts out, with its measure, and what that withholds. None otherwise.

        Also while such a first open still waits for its start line (`waiting_for_line`, QA r4
        CODE-2): the drag is still asked for, since lap times depend on it, but it will decide
        nothing, and the notice used to leave the driver to find that out after placing it.
        `degraded_first_open` itself stays unset until the row is written, so the landing reads
        exactly what it read before."""
        degraded = self.waiting_for_line and self.win.session.timing_quality.degraded
        if not (self.degraded_first_open or degraded):
            return None
        why = self.win.session.timing_quality.untrusted() or "timing estimated"
        return f"{why}: too uncertain to judge a PB or set a focus list, so no debrief"

    def verdict_notice(self) -> VerdictNotice:
        """What the session notice says about this load's first-open verdict, part by part
        (`VerdictNotice`): what waits for the start line, unless degraded timing means the line will
        decide nothing (QA NEW-3b, REG-2); the name wait, only where its clause stood, on valid
        laps over the trusted line; the degraded clause (`degraded_notice`); what waits for the
        whole recording (QA NEW-1)."""
        session = self.win.session
        line_wait = ("; your PB and debrief wait for it"
                     if self.waiting_for_line and not session.timing_quality.degraded else "")
        clause = self.degraded_notice()
        if self.waiting_for_name and session.valid_lap_ids() and session.timing_verified:
            # The line is placed at a circuit with no name: the PB and focus list are per track.
            clause = ("unnamed circuit — File ▸ Save as track… names it; your PB and focus list "
                      "wait for that")
        whole_wait = "; your PB and focus list wait for it" if self.waiting_for_whole else ""
        return VerdictNotice(line_wait=line_wait, clause=clause, whole_wait=whole_wait)

    def landing(self) -> Landing | None:
        """The debrief a load's first open lands on (`StudioWindow._land_on_debrief`), or None: not
        a first open kept (`opened_new`), a first open on degraded timing (its notice says why
        instead, QA REG-2), or nothing ranked (the page would be an empty state). Only a landing
        pre-promotes its corners onto the focus list (`pre_promote_focus`)."""
        if not self.opened_new or self.degraded_first_open:
            return None
        cids = self.win.view.opportunities.shortlist_cids()
        if not cids:
            return None
        promoted = self.pre_promote_focus(cids)
        return Landing(pb_line=self.debrief_pb_line(), promoted=promoted,
                       compare=self.offers_pb_compare(self.pb_standing),
                       saved=not self.demo_preview)

    def offers_pb_compare(self, moment: dict | None) -> bool:
        """Whether a PB surface showing `moment` (a ``pb_moment`` or ``pb_standing`` dict) may offer
        "Compare with your previous PB": it is a BEAT, and the row the last `update_library`
        remembered is the one whose best that moment quotes as the previous best — the button
        loads the lap the sentence beside it names, or it is not offered. Nor when that row's
        footage is already known missing (REG2-3): a button that can only answer with a "not
        found" modal is not an offer. Asked once per surface shown, so the probe is one per
        landing."""
        row = self.previous_pb
        if not moment or moment.get("kind") != "beat" or row is None or row.get("best") is None:
            return False
        same = abs(float(row["best"]) - float(moment.get("prior", math.nan))) < 1e-9
        return same and not missing_footage(row)[0]

    def _library_excludes(self, paths: list[str]) -> bool:
        """True when this recording must stay OUT of the session library: the bundled DEFAULT_SAMPLE
        (not the user's driving) or a recording with no valid lap (a junk row the library would
        surface forever). Shared by the load-time upsert and every later refresh so a recording can
        never be admitted by one and refused by the other."""
        if any(os.path.abspath(p) == os.path.abspath(DEFAULT_SAMPLE) for p in paths):
            return True
        # THE DEMO IS NOT HIS DRIVING EITHER (QA NEW-6): Open demo wrote "First session logged at
        # Synthetic demo circuit", a Library row, a focus list and an Open Recent entry.
        if self._is_demo(paths):
            return True
        return not self.win.session.valid_lap_ids()

    @staticmethod
    def _is_demo(paths: list[str]) -> bool:
        """Whether `paths` is the synthetic demo (`demo.is_demo`, the one predicate every store
        that keeps nothing for the demo asks)."""
        return demo.is_demo(paths)

    def refresh_library_entry(self):
        """Re-write the loaded recording's library entry from the session AS IT NOW STANDS.

        The entry — track name, the three trust flags, the best/theoretical lap times — used to be
        written ONLY on the load path, so it froze at load time and every later gesture that changed
        what `Session.library_entry()` reports silently desynced the index from the app:

          * File ▸ Save as track… names the circuit and makes the session Verified. The Library row
            kept painting "unknown track · provisional" in italics, `is_trustworthy` stayed False,
            and the lap was silently ABSENT from the PB progression of the track it had just created
            — `prior_best`/`pb_series` for that name were empty until the user happened to re-open
            the file (QA W7-02).
          * A start/finish drag confirms the timing AND re-times every lap. The entry kept both the
            provisional flag and the pre-drag `best`, so the library's PB history was quoting lap
            times the app no longer shows anywhere.

        Deliberately NOT a PB moment: the celebration is decided once, on load, against the index as
        it stood BEFORE this session entered it (see update_library). Re-deciding it here would
        re-fire the toast on every drag, and against an index that already contains this session.

        Fully guarded, like the load path: the index is additive, so a library-write failure logs
        and is never allowed to disrupt the session (saving a track must not become a way to crash).
        """
        paths = getattr(self.win, "_paths", None)
        if not paths or not hasattr(self.win, "session"):
            return
        # The gesture that makes a deferred first open's timing trusted, a line drag or Save as
        # track, is its verdict's moment (update_library, QA NEW-3b/NEW-4): decided now, once. So
        # is the next one after a verdict whose row the disk refused (WRITE_FAILED, QA r4 CODE-6).
        if self.verdict.retries and self.win.session.timing_verified:
            self._land_deferred_verdict(paths)
            return
        named = entry = None
        try:
            if self._library_excludes(paths):
                return
            # Part of a recording the index does not hold yet has no row by design (update_library),
            # and neither has a new one on an untrusted line, nor one whose verdict's row was refused:
            # writing one from a drag would turn the whole recording's first load into a re-open.
            if not self.waiting_for_whole and not self.verdict.retries:
                entry = self._keyed_entry(paths)
                library.upsert_and_save(entry)
                self.win._library_unwritable = False
                if self.waiting_for_name and entry.get("track"):
                    named = entry
        except OSError as exc:
            self.win._library_unwritable = _refusal(exc, entry)
            _log.exception("session library entry not refreshed")
            # this path runs on a drag, long after the load notice
            self.win._apply_session_notice()
        except Exception:  # noqa: BLE001 — the index is additive; never break the session
            _log.exception("session library entry not refreshed (not a write failure)")
        if named is not None:
            self._land_named_verdict(named)
        # A drag re-times every lap, so every focus measurement taken over this session is stale —
        # and it can also CONFIRM the start line, which is one of the gates the verdict reads.
        self.update_focus_list()

    # ----------------------------------------------------------------- the personal-best moment
    def show_pb_moment(self, moment: dict):
        """Show the transient "new personal best!" toast for a ``library.pb_moment`` result. Fully
        guarded — a celebration must never disrupt a load. The toast's "See your progress →" link
        opens the Library dialog's per-track PB-progression chart (the retention surface), and it
        auto-dismisses. Held on the WINDOW (`win._pb_toast`) so a rapid reload replaces the old one.

        CLEARING THE PREVIOUS CARD IS ITS OWN STEP, OUTSIDE THIS TRY, and that is the whole repair
        for a window that celebrated at most once. `PBToast.dismiss()` ends in `deleteLater()`, so
        after one turn of the event loop the C++ half is gone while this attribute still held the
        Python wrapper; the next moment's `old.dismiss()` then raised on the deleted QTimer — INSIDE
        the try — and the blanket except printed "personal-best moment not shown" and returned
        before the new card was ever built. Measured on this method: second moment, RuntimeError
        ("Internal C++ object (QTimer) already deleted"), zero toasts on screen. Every genuine PB
        after the first one was silently swallowed, and §3.2's false partial→full toast was usually
        the one that spent the single slot. Tidying up after the last celebration must not be able
        to cancel the next one, so it happens first, guarded on its own (`_clear_pb_toast`) — with
        its own blanket except, so "fully guarded" above still holds for the whole method and the
        load path behind it."""
        self._clear_pb_toast()
        try:
            title, body = library.pb_moment_text(moment, fmt_time)
            # Offer the one-tap share only when the card is actually shareable (verified lap) —
            # a PB moment is verified timing by construction, but stay honest via the same verdict
            # — and only for a PB that beat something: a first session has nothing to beat, and
            # "Share your PB →" under "the time to beat next time" was the card contradicting
            # itself (board review UX-9a). The lap card is still File ▸ Export's, any time.
            beat = moment.get("kind") == "beat"
            on_share = None if not beat or self.win._share_card_blocked() \
                else self.win._share_pb_card
            # A beat offers the ANALYSIS gesture as the card's primary action (board review
            # PS-B4); the share card stays, as a secondary link.
            on_compare = (self.win._compare_with_previous_pb if self.offers_pb_compare(moment)
                          else None)
            toast = PBToast(title, body, on_progress=self.open_library,
                             on_share=on_share, on_compare=on_compare, parent=self.win)
            self.win._pb_toast = toast
            # Let the reference die with the object it names, so this window never holds the wrapper
            # of a deleted card — the state the defect above was made of, and the one every OTHER
            # reader of `win._pb_toast` (studio/dev/media_capture.py calls `.close()` on it)
            # would hit.
            toast.destroyed.connect(lambda *_: self._forget_pb_toast(toast))
            toast.show_for(self.win, keepout=self._pb_card_keepout)
        except Exception:  # noqa: BLE001 — a celebration must never break a load
            _log.warning("personal-best moment not shown", exc_info=True)

    def _forget_pb_toast(self, toast):
        """Drop a destroyed celebration card from `_pb_toast` — but only while it is still the one
        being held, since a card that was replaced rather than dismissed is destroyed AFTER its
        successor is on screen, and must not take that successor's reference with it."""
        if getattr(self.win, "_pb_toast", None) is toast:
            self.win._pb_toast = None

    def _clear_pb_toast(self):
        """Dismiss the celebration card still up, if there is one, and drop the reference either
        way — never raising into the caller (see `show_pb_moment`).

        The reference is cleared FIRST so even a failure here leaves no stale wrapper for the next
        moment to trip on, and `shiboken6.isValid` is what tells a live card from the Python wrapper
        of one whose C++ half `deleteLater` has already collected (the `destroyed` hook normally
        clears those, so this is the belt to its braces: the same-turn window before that signal
        has run, and any future path that assigns `_pb_toast` without it).

        The except is BLANKET on purpose, even though the failure this method exists for is a
        RuntimeError. Moving out of `show_pb_moment`'s try bought back the celebration but took
        the containment with it: `show_pb_moment` is called unguarded from `_on_session_loaded`
        immediately before `loadFinished.emit()`, and `dismiss()` runs Python of its own (`hide()`
        reaches the host's event filter), so ANY escape from here strands a completed load with no
        `loadFinished` — the §3.4 shape. Tidying up after a celebration may fail; it may not take
        the load with it."""
        old = getattr(self.win, "_pb_toast", None)
        self.win._pb_toast = None
        if old is None or not shiboken6.isValid(old):
            return
        try:
            old.dismiss()
        except Exception:  # noqa: BLE001 — see above: this must never reach the load path
            _log.warning("previous personal-best card not dismissed", exc_info=True)

    def clear_pb_card(self):
        """The window's door to `_clear_pb_toast`: a load starting, or the session going, ends the
        card that celebrated it (`StudioWindow._end_session_transients`). Never raises."""
        self._clear_pb_toast()

    def _pb_card_keepout(self):
        """The rectangles the PB card must not cover, in this window's coordinates: the lap grid's
        SELECTED row, full viewport width, and the excluded-laps strip under the grid. None when
        there is neither to protect.

        WHY THE SELECTION IS THE RIGHT RECTANGLE. An overlay may cover rows; it may not cover the
        row the app has just put the user on. On the path this card fires from that row IS the ★
        session best — the load selects it and scrolls it into view — so the rectangle protected
        here is the one holding the very lap time the card is announcing. Read through the
        selection rather than through the lap table's own best-lap bookkeeping so this stays
        public Qt on a widget another module owns: a QAbstractItemView's selection, its
        `visualRect` and its viewport.

        AND THE STRIP UNDER THE GRID (board review UX-9a). The card sits at the bottom of the lap
        panel's body, which is where the Laps page keeps its "N excluded" strip: measured at
        1440x900 on SD_30_08 the card covered 30 px of that strip's 42, across all 295 px of its own
        width — the count and the note under it — for the card's whole life.

        Returns None — i.e. "place the card as before" — for every uncertainty: no view, no grid,
        the Laps page not the one on screen (the grid is then not visible), nothing selected, the
        selected row scrolled out of the viewport, or any raise at all. A celebration must never
        break a load, and this runs three times per celebration."""
        try:
            table = getattr(getattr(self.win, "view", None), "table", None)
            grid = getattr(table, "table", None)
            if grid is None or not grid.isVisible():
                return None
            keep = []
            strip = table.excluded_strip() if hasattr(table, "excluded_strip") else None
            if strip is not None and strip.isVisible():
                keep.append(QRect(strip.mapTo(self.win, QPoint(0, 0)), strip.size()))
            band = self._selected_row_band(grid)
            if band is not None:
                keep.append(band)
            return keep or None
        except Exception:  # noqa: BLE001 — placement is best-effort; never fail a load
            _log.warning("personal-best card keep-out not resolved", exc_info=True)
            return None

    def _selected_row_band(self, grid) -> QRect | None:
        """The grid's selected row(s), full viewport width, in window coordinates; None when
        nothing is selected or the selection is scrolled out of the viewport."""
        model = grid.selectionModel()
        rows = model.selectedRows() if model is not None else []
        if not rows:
            return None
        viewport = grid.viewport()
        band = QRect()
        for index in rows:
            cell = grid.visualRect(index)
            band = band.united(QRect(0, cell.y(), viewport.width(), cell.height()))
        band = band.intersected(viewport.rect())
        if band.isEmpty():
            return None
        return QRect(viewport.mapTo(self.win, band.topLeft()), band.size())

    # -------------------------------------------------------------------------- File ▸ Library…
    def open_library(self):
        """File ▸ Library…: open the session-library dialog (a sortable list of analyzed
        recordings + per-track PB progression). Re-opening an entry routes back through the
        guarded `_load` path; the dialog reads the index defensively (empty when missing). The
        privacy controls (forget one recording / clear the library) are injected here — the dialog
        stays pacer-free + file-op-free, the app owns the index write + sidecar delete."""
        index = library.load()
        # The open session as a library row sees it, read ONCE per open: every row's "Use as
        # reference" asks the same question of it (`library.reference_refusal`).
        open_entry = self._reference_target(index)
        # ...and an open recording with no GPS refuses every row with one reason (the row hover
        # reads "Not available: <reason>"): no location to match, no best lap to measure against.
        no_gps = (_NO_GPS_ROW_REASON if hasattr(self.win, "session")
                  and getattr(self.win, "_loading_token", None) is None
                  and data_quality.no_start_line(self.win.session) else None)
        dlg = LibraryDialog(index, open_recording=self.win._load, parent=self.win,
                            forget_recording=self._forget_recording,
                            clear_library=self._clear_library,
                            reveal_library=self.reveal_library,
                            backup_library=self.backup_library,
                            # The way back from "Clear library". Without these two the dialog
                            # builds no Restore… at all, and PR #168's backup is a file the app
                            # can write and never read — the half-feature its own docstring
                            # names. `backup_info` is what the confirm shows, so the user sees
                            # both sides of the swap before it happens.
                            restore_library=self._restore_library,
                            backup_info=self._restore_summary,
                            # What a Clear, Restore… or Forget that stopped short says, shown in
                            # the dialog itself: the status bar is behind the modal.
                            act_notice=self.last_act_notice,
                            # The session records, joined to the index on the fingerprint: DATA in
                            # (the two comparability columns + the conditions filter read it), the
                            # EDITOR as a callback (the app owns every write), and a re-read for
                            # the three gestures that change the store behind the dialog's back
                            # (forget / clear / restore).
                            records=self._load_records(),
                            edit_record=self._edit_session_record,
                            reload_records=self._load_records,
                            # The saved-TRACK list is a different store from the session index, but
                            # it is the same question ("what has pacer remembered about my
                            # driving?") and this dialog is already where the app answers it.
                            manage_tracks=self._open_track_manager,
                            # The whole privacy account, one click from the note's one line.
                            show_privacy=self.win._show_privacy,
                            # A row as the open session's reference, through the window's one
                            # reference loader (its own refusals still apply, with their notice).
                            use_as_reference=self.use_row_as_reference,
                            reference_refusal=lambda e: no_gps or library.reference_refusal(
                                e, open_entry),
                            # Update: the rows an older ideal lap measured, re-measured in place.
                            ideal_updater=self.ideal_updater(),
                            # Over the demo the empty Library says why it is empty (it saves
                            # nothing), in the debrief's own sentence.
                            empty_lead=DEMO_DEBRIEF_LINE if self._demo_loaded() else None)
        dlg.exec()
        # Nothing below reads the dialog. Parented to the window and held alive by its own
        # lambdas, it was never freed: every open left ~113 widgets (7 menus among them) behind.
        dlg.deleteLater()
        # Every record write in there already refreshed both readers (`_records_changed`); this
        # re-read is for a callback that raised part-way, which the dialog swallows.
        self._records_changed()
        # Forget, Clear, Restore and a track rename all change the index from in there. A welcome
        # still on screen lists the rows again, or a "cleared" session would stay one click from
        # being re-opened and re-indexed — whichever door opened this window (menu, ⌘L, the
        # welcome's own "Library…", the PB card).
        if self.on_library_closed is not None:
            self.on_library_closed()

    def ideal_updater(self) -> IdealUpdater:
        """The window's one `IdealUpdater`, made on first use: a run belongs to the Library window
        that started it (closing that window cancels it), but its last worker can outlive it."""
        if getattr(self, "_ideal_updater", None) is None:
            self._ideal_updater = IdealUpdater(self.win)
        return self._ideal_updater

    def cancel_ideal_update(self) -> None:
        """Stop a Library ▸ Update run, if one was ever made and is running (the window closing)."""
        updater = getattr(self, "_ideal_updater", None)
        if updater is not None:
            updater.cancel()

    def _reference_target(self, index: dict) -> dict | None:
        """The open session's own library entry — keyed as the index files it, so the row of the
        same outing is recognised — for ``library.reference_refusal``; None when no session is
        open (or one is still loading). Built even for a recording the library leaves out (the
        demo, part of a recording): it can still take a reference. Guarded: never raises."""
        paths = getattr(self.win, "_paths", None)
        if (not hasattr(self.win, "session") or not paths
                or getattr(self.win, "_loading_token", None) is not None):
            return None
        try:
            return library.keyed(self.win.session.library_entry(paths), index)
        except Exception:  # noqa: BLE001 — a row check must never break the Library
            _log.warning("use as reference: the open session's entry could not be built",
                         exc_info=True)
            return None

    def use_row_as_reference(self, entry: dict) -> None:
        """Library ▸ "Use as reference for the open session": load the row's recording as the
        reference through the window's one off-thread, single-flight loader — the path Coaching ▸
        Load reference recording… and "Compare with your previous PB" take. The row's own paths,
        not their siblings: the recording as the Library knows it. The loader's refusals (lap
        length, a direction measured on load, no valid laps) arrive in the notice every pick gets."""
        if not hasattr(self.win, "session"):
            return
        paths = [p for p in entry.get("paths") or [] if p]
        _log.info("use as reference: %s", loop_subject(entry.get("fingerprint"), entry.get("track")))
        if paths:
            self.win._start_reference_load(paths)

    # -------------------------------------------------------- privacy: restore / forget / clear
    @staticmethod
    def _restore_summary() -> dict | None:
        """What Restore… would put back, for its button and its confirm: `library.backup_summary`
        (None: nothing to restore), plus ``records`` / ``marks`` — whether that store's own
        ``restore_plan`` has anything to write. The plan skips a missing or empty backup, so the
        confirm names a store only when the act it confirms will put that store back. A plan that
        cannot be read claims nothing."""
        info = library.backup_summary()
        if info is None:
            return None
        for key, store, path in (("records", session_record, session_record.records_path()),
                                 ("marks", marks_model, marks_model.marks_path())):
            try:
                info[key] = bool(store.restore_plan(path)[0])
            except Exception:  # noqa: BLE001 — a preview must never break the Library
                _log.warning("restore preview: %s not read", key, exc_info=True)
                info[key] = False
        return info

    def _restore_library(self) -> dict:
        """Put the automatic backup back as the live index and return the result, for the dialog to
        re-render. Mirrors `_clear_library`, its inverse, exactly: guarded, returns an index either
        way, and never raises into the dialog.

        `library.restore` refuses a missing, unreadable or empty backup by returning the current
        index unchanged — so a refusal here is silent by design, and the dialog only offers the
        button when `backup_summary` reports something restorable."""
        # The records' own backup is swapped back with it — the same gesture undid the same wipe,
        # so it has to undo both halves or "Restore…" would put the rows back without the notes;
        # and the marks' with them — one gesture, one undo. Each `restore` refuses an empty/missing
        # backup the same way, so a store that was never backed up is left alone rather than
        # emptied; and each keeps what it replaces as the new backup — all three stores' files
        # written as one act, or none of them (`_run_stores`).
        self._run_stores("Restore library", "restore_plan", "restored")
        if getattr(self.win, "view", None) is not None:
            self.win._refresh_marks()
        self._records_changed()
        return library.load()

    def _forget_recording(self, entry: dict) -> dict:
        """Privacy "forget this recording": drop `entry` from the library index AND delete its
        per-video `.pacer.json` timing-line sidecar, then return the fresh index (for the dialog to
        re-render). The media file is NEVER touched. Fully guarded — a failed index write or a
        missing/locked sidecar just logs; the deletion uses os.remove behind an existence check +
        try/except (never a shell rm)."""
        try:
            library.remove_and_save(entry.get("fingerprint"))   # one locked read-modify-write
        except OSError as exc:
            _log.error("could not update the library index (%r)", exc)
        # Delete the recording's sidecar (resolved from the FIRST recorded chapter path — the same
        # stem the sidecar was written under). Guarded end-to-end.
        paths = entry.get("paths") or []
        if paths:
            try:
                side = sidecar.sidecar_path(paths[0])
                # If the forgotten recording is the one CURRENTLY loaded, the live session still
                # holds this sidecar path — clear it FIRST so a passive timing nudge can't re-write
                # the file we're about to delete (an explicit re-save could re-establish it later).
                self._disable_sidecar_if_open(side)
                if os.path.exists(side):
                    os.remove(side)
                    _log.info("deleted timing-line sidecar %s", os.path.basename(side))
            except OSError as exc:
                _log.error("could not delete the sidecar (%r)", exc)
        # …and the session record written for it. "Forget this recording" has to mean the whole
        # recording: leaving the setup + conditions behind would keep a note about a session the
        # user just asked to be rid of, in a file the Library no longer shows a row for.
        # remove_and_save copies the store to its .delete.bak FIRST (a single delete's slot, never
        # the .bak a Clear left) — this is the one forgotten thing the footage cannot give back.
        self._act_notice = None
        refused = []
        try:
            session_record.remove_and_save(entry.get("fingerprint") or "")
        except _jsonstore.BackupFailed as exc:
            _log.error("the session record was kept (%r)", exc)
            refused.append(f"the session record was kept: {exc.sentence}")
        except OSError as exc:
            _log.error("could not forget the session record (%r)", exc)
        except Exception:  # noqa: BLE001 — forgetting a record must never break the forget
            _log.exception("session record not forgotten")
        # …and the MARKS written against it, for exactly the same reason and with the same
        # .delete.bak copy first. A driver who forgets a recording and leaves "baulked out of 4,
        # again" behind in a file no row points at has been told the recording is gone and has not
        # been told the truth. The derived marks need no forgetting: they were never written.
        try:
            marks_model.forget_and_save(entry.get("fingerprint") or "")
        except _jsonstore.BackupFailed as exc:
            _log.error("the marks were kept (%r)", exc)
            refused.append(f"its marks were kept: {exc.sentence}")
        except OSError as exc:
            _log.error("could not forget the marks (%r)", exc)
        except Exception:  # noqa: BLE001 — forgetting marks must never break the forget
            _log.exception("marks not forgotten")
        # …and the FOCUS-LIST corners set on it, the same way. Each item is that recording's
        # baseline (its date, medians and fingerprint): left behind, the next session at the
        # circuit asked "Both dry?" about a recording the Library no longer had, and its one-click
        # answer would have written a session record for it. Items set on other recordings stay.
        try:
            focus.forget_and_save(entry.get("fingerprint") or "")
        except _jsonstore.BackupFailed as exc:
            _log.error("the focus list was kept (%r)", exc)
            refused.append(f"its focus-list corners were kept: {exc.sentence}")
        except OSError as exc:
            _log.error("could not forget the focus-list corners (%r)", exc)
        except Exception:  # noqa: BLE001 — forgetting focus items must never break the forget
            _log.exception("focus-list corners not forgotten")
        if refused:
            # A store whose copy could not be written kept that recording's part; say which, in the
            # status bar the forget's other outcomes use.
            self._act_notice = "Recording forgotten, but " + "; ".join(refused) + "."
            self.win.statusBar().showMessage(self._act_notice, self._status_ms)
        if getattr(self.win, "view", None) is not None:
            self.win._refresh_marks()
        self._records_changed()
        return library.load()

    def _disable_sidecar_if_open(self, forgotten_side: str) -> None:
        """When the recording being forgotten IS the currently-loaded session, null the live sidecar
        path on both the window and the central view so a subsequent passive timing nudge can't
        RE-CREATE the just-deleted ``.pacer.json`` (``CentralView._save_sidecar`` no-ops on an empty
        path). The window's ``_sidecar_path`` is also cleared so any rebuilt view stays de-linked.
        Matched by resolved sidecar path (chapter-invariant to how the sidecar was written); a
        no-match (forgetting a DIFFERENT recording) leaves the open session untouched."""
        live = getattr(self.win, "_sidecar_path", None)
        if not live or os.path.abspath(live) != os.path.abspath(forgotten_side):
            return
        self.win._sidecar_path = None
        view = getattr(self.win, "view", None)
        if view is not None:
            view._sidecar_path = None
        _log.info("cleared the open recording's sidecar link after forgetting it")

    def _clear_library(self) -> dict:
        """Privacy "clear library": wipe the whole app-support index (only the library history of
        what/where you recorded). The media files + their `.pacer.json` sidecars are left untouched.
        Returns the fresh (empty) index for the dialog to re-render. Guarded — a failed write logs
        and returns the current index unchanged."""
        # The session records go with it: they ARE the personal history this control wipes, and a
        # user clearing the library for privacy would not expect their setup notes to survive it;
        # and the marks, on the same argument. Each is copied to its own .bak first
        # (library.json.bak, session_records.json.bak, marks.json.bak — the dialog's confirm names
        # all three, and the Restore… beside it puts all three back). All three stores' copies
        # and wipes are written as one act, or none of them (`_run_stores`).
        self._run_stores("Clear library", "clear_plan", "cleared")
        if getattr(self.win, "view", None) is not None:
            self.win._refresh_marks()
        self._records_changed()
        return library.load()

    def _run_stores(self, act: str, plan: str, action: str) -> None:
        """Run one Library gesture over the three stores (library, session records, marks) AS ONE
        ACT: every store's files (its fresh ``.bak`` and the store itself) are written, or none is.

        Each store's `plan` (``clear_plan`` / ``restore_plan``) names its files under its own lock;
        `_jsonstore.replace_all` stages all of them before it commits any, so a copy that cannot
        be written at the third store leaves the first two — and the ``.bak`` set an earlier Clear
        left — exactly as they were (wave 45: run store by store, it left the index cleared and
        the notes not, and the next Restore… swapped those notes for an OLDER Clear's copies). The
        sentence for a stop goes to the status bar and to the dialog (`last_act_notice`)."""
        self._act_notice = None
        try:
            # Always this order (`replace_stores` locks in it): no two gestures wait on each other.
            _jsonstore.replace_stores(
                [(library.library_path(), getattr(library, plan)),
                 (session_record.records_path(), getattr(session_record, plan)),
                 (marks_model.marks_path(), getattr(marks_model, plan))], action)
        except _jsonstore.ActRefused as exc:
            self._refused(act, exc.sentence, exc)
        except OSError as exc:       # a store that could not even be read: nothing was written
            self._refused(act, f"{_jsonstore.reason_of(exc)}, so nothing was {action}", exc)

    def _refused(self, act: str, sentence: str, exc: OSError) -> None:
        _log.error("%s stopped (%r)", act, exc)
        self._act_notice = f"{act} stopped: {sentence}."
        self.win.statusBar().showMessage(self._act_notice, self._status_ms)

    def last_act_notice(self) -> str | None:
        """The sentence the last Clear, Restore… or Forget ended on when it did not do all it said
        (None when it did), for the Library dialog to show in itself: the status bar that also
        carries it sits behind the modal."""
        return getattr(self, "_act_notice", None)

    # ------------------------------------------------------- data portability: reveal / back up
    def reveal_library(self) -> None:
        """Data portability: open the app-support FOLDER that holds ``library.json`` in Finder, so
        the durable index is findable/copyable. Reveals the DIRECTORY (created lazily on the first
        save; ``os.makedirs`` here so a never-saved library still opens to an existing folder rather
        than a Finder error), then hands off to the shared _reveal_in_finder."""
        directory = os.path.dirname(library.library_path())
        try:
            os.makedirs(directory, exist_ok=True)
        except OSError as exc:
            _log.error("could not open the library folder (%r)", exc)
            # The folder named once, from home (`_jsonstore.shown`), and the reason without
            # `str(exc)`, which carried the whole path a second time (`with_reason`).
            self.win.statusBar().showMessage(
                _jsonstore.with_reason(f"could not open {_jsonstore.shown(directory)}", exc),
                self._status_ms)
            return
        self.win._reveal_in_finder(directory)

    def backup_library(self) -> None:
        """Data portability: copy ``library.json`` to a user-chosen path (``QFileDialog`` →
        ``_jsonstore.copy_file``, preserving mtime). No-op with a gentle notice when there's no
        library yet (nothing analyzed) or the user cancels the dialog. Guarded — a failed copy just informs the
        user via the status bar (a backup failure must never disrupt the app)."""
        src = library.library_path()
        if not os.path.exists(src):
            # Defensive on the demo: the File menu greys the item there (`ExportController
            # .sync_menu`), whose open recording was analysed and still started no library.
            demo_open = getattr(self.win, "_demo_open", lambda: False)()
            self.win.statusBar().showMessage(
                "no library to back up yet — the synthetic demo saves nothing" if demo_open else
                "no library to back up yet — analyze a recording first", self._status_ms)
            return
        dest, _ = QFileDialog.getSaveFileName(
            self.win, "Back up library", os.path.join(os.path.expanduser("~"), "library.json"),
            "Library index (*.json)")
        if not dest:
            return  # user cancelled
        try:
            # Written the way every backup is (`_jsonstore.copy_file`): copy2's bytes, mode and
            # mtime, through a symlink, and never a stump over a backup already at `dest`.
            _jsonstore.copy_file(src, dest)
        except OSError as exc:
            _log.error("could not back up the library (%r)", exc)
            # The cause the errno names, else the system's reason — never `str(exc)`, which
            # carries the whole path (`_jsonstore.with_reason`).
            self.win.statusBar().showMessage(
                _jsonstore.with_reason("could not back up the library", exc,
                                       _jsonstore.shown(os.path.dirname(os.path.abspath(dest)))),
                self._status_ms)
            return
        # The index only, said before the path so a long path cannot push it off the bar.
        self.win.statusBar().showMessage(
            "library backed up — the index only, not your session records or marks — to "
            + _jsonstore.shown(dest),
            self._status_ms)

    # ----------------------------------------------------------------------- File ▸ Open Recent
    # Open Recent: recently analyzed recordings (most-recent-first), each re-opened via the guarded
    # `_load`. Sourced from the session-library index rather than a separate MRU list.
    _RECENT_LIMIT = 8

    def _recent_entries(self) -> list[dict]:
        """Open Recent candidates: openable library entries (valid laps, file present),
        most-recent-first by date, capped at _RECENT_LIMIT. Guarded: any failure yields [].
        An UNKNOWN-TRACK recording is a candidate like any other (it re-opens fine, and
        `_recent_label` already names it "unknown track") — matching library_dialog._entry_junk."""
        try:
            entries = library.load().get("entries", [])
        except Exception:  # noqa: BLE001 — the recents list is additive; never break the menu
            _log.warning("Open Recent unavailable", exc_info=True)
            return []
        usable = [
            e for e in entries
            if e.get("lap_count")
            and any(os.path.exists(p) for p in (e.get("paths") or []))
        ]
        # Newest first — date, then start time within a day; missing date sorts last.
        usable.sort(key=library.recency_key, reverse=True)
        return usable[:self._RECENT_LIMIT]

    def _recent_label(self, entry: dict, both: set[str] | frozenset[str] = frozenset()) -> str:
        """A one-line Open Recent label: ``<track> — <best>  (<date>)`` from a library entry,
        gracefully degrading when a field is absent (an unknown-track or undated row).

        The track part is the Library's own Track label (`library.track_text`), as the Library
        window and the welcome rows print it: a provisional best carries its "· provisional" tag
        and a track driven both ways round (`both`, `library.tracks_both_ways`) names the row's
        way, so the menu never offers a provisional time as a plain one. A `&` is doubled: in a
        menu a single one is a mnemonic marker, and "Kart & Co" read "Kart  Co"."""
        track = library.track_text(entry, set(both))[0].replace("&", "&&")
        best = entry.get("best")
        parts = [track]
        if best is not None:
            parts.append(f"— {fmt_time(best)}")
        date = library.when_text(entry)   # with its start time: a race day is several rows
        if date:
            parts.append(f"({date})")
        return "  ".join(parts)

    def sync_recent_menu(self):
        """Rebuild the Open Recent submenu from the current library index. Called on the submenu's
        aboutToShow (so it always reflects the latest loads + on-disk state) and once at build time.
        Each entry re-opens via the guarded `_load` path with its recorded chapter paths. An empty
        recents list shows a single disabled "(none)" placeholder so the submenu is never blank."""
        self.win._recent_menu.clear()
        entries = self._recent_entries()
        if not entries:
            none_action = self.win._recent_menu.addAction("(none)")
            none_action.setEnabled(False)
            return
        # Which tracks are driven both ways round, over the WHOLE index (as the Library window and
        # the welcome rows decide it), not only over the few rows listed here.
        try:
            both = library.tracks_both_ways(library.load())
        except Exception:  # noqa: BLE001 — a menu without the way beats no menu
            both = set()
        for entry in entries:
            paths = list(entry.get("paths") or [])
            action = self.win._recent_menu.addAction(self._recent_label(entry, both))
            action.setToolTip(os.path.basename(paths[0]) if paths else "")
            # Bind THIS entry's paths into the slot (default-arg capture — a loop-closure over
            # `paths` would re-open whichever entry is last). Re-open through the same guarded
            # `_load` the Library dialog / File ▸ Open use, so the load guards + sidecar restore
            # + library upsert all apply identically.
            action.triggered.connect(lambda checked=False, p=paths: self.win._load(p))

    # ----------------------------------------------------- session records (setup + conditions)
    _NO_RECORD_REASON = ("Open a recording with at least one valid lap — a session record is "
                         "attached to a library row, and a recording with no laps has none")
    _DEMO_RECORD_REASON = ("Not on the synthetic demo — a session record is attached to a library "
                           "row, and nothing about the demo is saved")

    def sync_record_action(self) -> None:
        """Gate File ▸ Session record… on the one thing it needs: a loaded recording the LIBRARY
        will admit. The record is keyed on the library fingerprint and shown in the Library beside
        that recording's row, so a session the index refuses (the bundled sample, a recording with
        no valid lap) has nowhere to put one — and offering the form there would collect notes the
        user could never find again."""
        ok = hasattr(self.win, "session") and bool(self.win._paths) \
            and not self._library_excludes(self.win._paths)
        # The demo has laps, so "open a recording with at least one valid lap" is false there.
        reason = self._DEMO_RECORD_REASON if self._demo_loaded() else self._NO_RECORD_REASON
        self.win._gate_action(self.win._record_action, ok, reason)

    def _keyed_entry(self, paths: list[str]) -> dict:
        """The session's library entry under the key the index files it by (`library.identity`):
        its plain fingerprint, unless another camera's recording with the same GoPro number holds
        that row (LEFT-27). Raises like `Session.library_entry` / `library.load`; callers guard."""
        return library.keyed(self.win.session.library_entry(paths), library.load())

    def recording_key(self, fingerprint: str) -> str:
        """The marks store's key for the loaded recording: `fingerprint` (its plain, filename-only
        key, `StudioWindow._marks_key`) unless a library row under it is ANOTHER outing, when it is
        that recording's own `library.identity` — so a second camera's marks never land in the
        first's. Filename-only whenever nothing collides, which keeps every mark ever written where
        it was, and on a zero-lap recording the library never indexes. Guarded: never raises."""
        if not hasattr(self.win, "session") or not getattr(self.win, "_paths", None):
            return fingerprint
        try:
            entry = {**self.win.session.library_entry(self.win._paths), "fingerprint": fingerprint}
            return library.identity(entry, library.load())
        except Exception:  # noqa: BLE001 — a mark's key must never raise into a menu
            _log.warning("marks: keyed on the file name (no library identity)", exc_info=True)
            return fingerprint

    def sidecar_left_behind(self, paths: list[str]) -> tuple[str, dict] | None:
        """The timing-line sidecar beside where the Library last saw this recording (its own row, by
        `library.identity`), when that is another folder or name than `paths[0]`'s and the file is
        there, with that row; else None. The row is what proves the lines are THIS recording's
        (`library.same_recording`): identity alone joins two same-name recordings 12 h apart.
        Read before this open's upsert points the row at the new path; the
        window asks only when no sidecar sits beside the opened file and carries the lines over
        (`StudioWindow._carry_lines_over`). Guarded: never raises into a load.

        WHY (wave 36, "the second launch"): the sidecar sits next to the MP4, so moving the MP4 alone
        in Finder dropped the line the user placed by hand, in silence. On an unknown circuit the
        reopened recording was provisional again ("unknown track — … drag it into place"), its
        Library row was re-measured as unverified and its best left the PB chart, while the
        provisional banner's hover says a placed line is "remembered for this recording"."""
        if not paths or self._is_demo(paths):
            return None
        try:
            index = library.load()
            key = library.keyed(self.win.session.library_entry(paths), index)["fingerprint"]
            row = next((e for e in index.get("entries", []) if e.get("fingerprint") == key), None)
            then = (row or {}).get("paths") or []
            if not then or not row.get("stem"):
                return None
            left = os.path.join(os.path.dirname(os.path.abspath(then[0])),
                                row["stem"] + sidecar.SUFFIX)
            if os.path.abspath(left) == os.path.abspath(sidecar.sidecar_path(paths[0])):
                return None
            return (left, row) if os.path.isfile(left) else None
        except Exception:  # noqa: BLE001 — a hint must never break the load it annotates
            _log.warning("could not look for a sidecar left behind", exc_info=True)
            return None

    def _current_library_entry(self) -> dict | None:
        """The loaded recording's library entry — the identity a session record hangs off and the
        context the form auto-stamps. None when there is no session, no path, or the library
        excludes this recording. Guarded: building an entry walks the session's accessors, and a
        menu item must never raise."""
        if not hasattr(self.win, "session") or not self.win._paths:
            return None
        try:
            if self._library_excludes(self.win._paths):
                return None
            return self._keyed_entry(self.win._paths)
        except Exception:  # noqa: BLE001 — a record lookup must never raise into the UI
            _log.exception("session record: could not build the library entry")
            return None

    def edit_current_record(self) -> None:
        """File ▸ Session record…: write up the CURRENTLY-LOADED recording. The same editor the
        Library dialog opens for a selected row, pointed at this session — the difference is only
        where the entry comes from."""
        entry = self._current_library_entry()
        if entry is None:
            self.win.statusBar().showMessage("no session to write up", self._status_ms)
            return
        self._edit_session_record(entry)

    def _edit_session_record(self, entry: dict) -> dict:
        """Open the session-record editor for one library `entry`, persist the result, and return
        the fresh store. The Library dialog's injected `edit_record` callback AND the File-menu
        item's implementation — one function, so the two entry points cannot drift.

        The APP owns the write (the dialogs stay file-op-free, the rule the library controls
        already follow), and every write is guarded end-to-end: an unwritable app-support dir must
        never disrupt the app, and it is reported on the status bar rather than swallowed, because
        the note the user just typed is the one thing here that cannot be reconstructed."""
        store = self._load_records()
        fp = entry.get("fingerprint") or ""
        existing = session_record.get(store, fp)
        # A NEW record opens pre-filled from the driver's last session (chassis, axle, seat,
        # gearing, tyre set — and the tyre laps advanced by that session's own lap count). See
        # session_record.prefill: it is the whole of "fast to fill in after a session".
        record = existing if existing is not None else session_record.prefill(
            store, exclude=fp, entry=entry)
        paths = entry.get("paths") or []
        name = os.path.basename(paths[0]) if paths else (entry.get("stem") or "")
        dlg = SessionRecordDialog(record, entry=entry, name=name,
                                  is_new=existing is None, parent=self.win)
        if dlg.exec() != SessionRecordDialog.Accepted or not fp:
            return store
        result = None if dlg.deleted() else dlg.result_record()
        if existing is None and result is not None and session_record.is_empty(result):
            return store       # nothing was there and nothing was typed: no write, no word
        try:
            if result is None or (existing is not None and session_record.is_empty(result)):
                # Saving a record the user emptied deletes it (`session_record.put`'s rule), so it
                # is a Delete: the same backup first and the same words, not a silent removal.
                store = session_record.remove_and_save(fp)
                self.win.statusBar().showMessage(self._RECORD_DELETED, self._status_ms)
            else:
                store = session_record.put_and_save(fp, result)
                self.win.statusBar().showMessage("session record saved", self._status_ms)
        except OSError as exc:
            _log.exception("session record not saved")
            self.win.statusBar().showMessage(
                f"could not save the session record: {exc.sentence}"
                if isinstance(exc, _jsonstore.BackupFailed) else
                _jsonstore.not_written("could not save the session record", exc,
                                       _jsonstore.STORES_SHOWN), self._status_ms)
            return self._load_records()
        self._records_changed(store)
        return store

    def mark_sessions_dry(self, fingerprints: list) -> None:
        """The focus block's one-click answer to "no session record for 19 Jul and today": write a
        record saying the conditions were Dry — and nothing else — for each recording its button
        NAMED (``focus.Report.unrecorded``), then re-read both surfaces that show the store.

        Only a recording with NO record gets one (``session_record.put_if_blank_and_save``), so the
        click cannot overwrite anything the driver typed, even a record another window wrote after
        the page asked. Each record carries the same provenance a form save stamps (date, track and
        lap count off the recording's library row), so it reads the same standalone. Guarded like
        every other record write: a failure is reported on the status bar, never raised."""
        fps = [str(fp) for fp in fingerprints or [] if fp]
        if not fps:
            return
        try:
            rows = {e.get("fingerprint"): e for e in library.load().get("entries", [])}
            current = self._current_library_entry()
            if current:
                rows[current.get("fingerprint")] = current
            dry = {**session_record.blank_record(), "conditions": "dry"}
            store, written = session_record.put_if_blank_and_save(
                {fp: session_record.stamp_context(dry, rows.get(fp)) for fp in fps})
        except OSError as exc:
            _log.exception("session records not saved")
            self.win.statusBar().showMessage(
                f"could not save the session records: {exc.sentence}"
                if isinstance(exc, _jsonstore.BackupFailed) else
                _jsonstore.not_written("could not save the session records", exc,
                                       _jsonstore.STORES_SHOWN), self._status_ms)
            return
        n = len(written)
        _log.info("session records: %d marked dry by hand (%s)", n, ", ".join(written) or "none")
        self.win.statusBar().showMessage(
            f"{n} session record{'' if n == 1 else 's'} saved: Dry — File ▸ Session record… adds "
            "the rest" if n else "those sessions already have a record — nothing was changed",
            self._status_ms)
        self._records_changed(store)

    def _records_changed(self, store: dict | None = None) -> None:
        """Re-read the session-record store into BOTH surfaces that show it. Every write to the
        store ends here: the editor (save, clear, delete — from File ▸ Session record… and from the
        Library alike) and the Library's forget, clear and restore.

        A write used to refresh only the lap panel's chip. The Coaching page's focus verdict reads
        the same store — a record on each side of the comparison is one of its gates
        (`focus._blocker`) — and nothing re-read it, so a driver who did exactly what its refusal
        told him (File ▸ Session record… for today, then the Library's row for the other day)
        still read "no session record for 30 Aug and today" until he re-opened the recording
        (board review UX-5, measured on the working-set pair 0065 → 0068)."""
        self.update_record_chip(store)
        self.update_focus_list()

    @staticmethod
    def _load_records() -> dict:
        """The session-record store, guarded — a read that fails must leave the app usable, and
        ``session_record.load`` already self-heals every corruption it can name."""
        try:
            return session_record.load()
        except Exception:  # noqa: BLE001 — the guard must never raise out of a menu / dialog
            _log.exception("session records not read")
            return session_record.empty_store()

    def update_record_chip(self, store: dict | None = None) -> None:
        """Push the loaded recording's session record onto the LAP PANEL's header chip — the
        surface right above the lap times it qualifies.

        This is the "show it where the comparison happens" half that is not the Library: a driver
        reading a lap grid should be able to see, without leaving it, that these times were set on
        a wet day on a 300-lap set of tyres. Shown only when there IS a record; a permanent "no
        record" nag beside every lap grid would be a worse surface than none. Fully guarded — a
        decorative chip must never disrupt a load."""
        view = getattr(self.win, "view", None)
        if view is None or not hasattr(view, "set_session_record"):
            return
        try:
            entry = self._current_library_entry()
            record = session_record.get(store if store is not None else self._load_records(),
                                        (entry or {}).get("fingerprint") or "")
            view.set_session_record(record)
        except Exception:  # noqa: BLE001 — never let the chip break a load
            _log.warning("session-record chip not updated", exc_info=True)

    # ------------------------------------------------------- the focus list (the training loop)
    @staticmethod
    def _load_focus() -> dict:
        """The focus store, guarded — ``focus.load`` already self-heals every corruption it can
        name, and a read that still fails must leave the app usable."""
        try:
            return focus.load()
        except Exception:  # noqa: BLE001 — a store read must never raise into the UI
            _log.exception("focus list not read")
            return focus.empty_store()

    # THE DEMO'S LIST IS THE SAME LIST, KEPT IN MEMORY (QA EVAL-2). Every focus gesture reads and
    # writes through these three, so the debrief's promotion, Remove, Add and the verdict line run
    # on the demo exactly as on a recording of his, and none of them can reach focus.json: the demo
    # is recognised by the LOADED session's paths, not by the last `update_library`, because the
    # view's first `update_focus_list` runs before that call does.
    def _demo_loaded(self) -> bool:
        paths = getattr(self.win, "_paths", None)
        return bool(paths) and hasattr(self.win, "session") and self._is_demo(paths)

    def _focus_entry(self) -> dict:
        """The library entry the focus list is measured and kept under: the index's own, or, for
        the demo, which the index never admits, the one it WOULD write (built, never saved)."""
        if not self._demo_loaded():
            return self._current_library_entry() or {}
        try:
            return self.win.session.library_entry(self.win._paths)
        except Exception:  # noqa: BLE001 — a lookup must never raise into the UI
            _log.exception("demo focus list: could not build the entry")
            return {}

    def _focus_items(self, track: str) -> list[focus.FocusItem]:
        if not self._demo_loaded():
            return focus.for_track(self._load_focus(), track)
        held = self._demo_focus
        return list(held[1]) if held is not None and held[0] is self.win.session else []

    def _save_focus(self, track: str, items: list[focus.FocusItem]) -> list[focus.FocusItem]:
        """Write `track`'s list and return it as written: each item under TODAY'S corner id where
        its stretch is exactly one corner of today's (`focus.today_ids`), so an id saved before the
        corner split does not outlive the next edit. Today's corners unreadable: as given."""
        try:
            items = focus.today_ids(items, self.win.session.focus_context(self._focus_entry(), track))
        except Exception:  # noqa: BLE001 — a label refresh must never cost the save itself
            _log.warning("focus list saved under its loaded ids", exc_info=True)
            items = list(items)
        if self._demo_loaded():
            self._demo_focus = (self.win.session, list(items))
        else:
            focus.save_for_track(track, items)
        return items

    def gesture_subject(self, entry: dict | None = None) -> str:
        """`loop_subject` for the LOADED recording (its focus `entry`, built if not given), or
        "demo": the demo's gestures keep nothing, and the race-day read skips them by that word.
        Never raises — a log line must not break the gesture it records."""
        try:
            if self._demo_loaded():
                return "demo"
            entry = self._focus_entry() if entry is None else entry
            return loop_subject(entry.get("fingerprint"), entry.get("track"))
        except Exception:  # noqa: BLE001 — see the docstring
            return loop_subject(None, None)

    def _log_focus_edit(self, entry: dict, what: str, items: list[focus.FocusItem]) -> None:
        """A focus-list edit's INFO line, after its save: "focus list for GX0068 (Sandown Park):
        removed C4 by hand -> C7, C5" — the gesture, then the list it left."""
        _log.info("focus list for %s: %s by hand -> %s", self.gesture_subject(entry), what,
                  corner_list_text(i.cid for i in items))

    def update_focus_list(self) -> None:
        """Push the focus list + THIS session's verdict on it onto the Coaching page.

        The whole point of the feature is the gate, so the report is built even when it can say
        nothing: ``focus.verdict`` returns the refusals ("no session record for 23 May, so nothing
        says the two days were comparable") and the page states them. An empty report is the
        invitation state. Fully guarded — a training-loop read must never disrupt a load."""
        panel = getattr(getattr(self.win, "view", None), "opportunities", None)
        if panel is None or not hasattr(panel, "set_focus_report"):
            return
        try:
            entry = self._focus_entry()
            track = entry.get("track")
            if not track:
                # No detected track: there is nowhere to keep a per-track list, so the block stays
                # dormant rather than inviting the driver into an offer the app cannot honour.
                panel.set_focus_report(None)
                return
            items = self._focus_items(track)
            report = self.win.session.focus_report(items, entry, self._load_records(), track)
            if self._demo_loaded():     # its list dies with the open: no "next time" to promise
                report = replace(report, kept=False)
            panel.set_focus_report(report)
        except Exception:  # noqa: BLE001 — never let the focus block break a load
            _log.warning("focus list not updated", exc_info=True)

    def _baseline_refusal(self, entry: dict, track: str | None,
                          items: list[focus.FocusItem]) -> str:
        """Why no corner of the loaded session may go onto `track`'s focus list `items`, or "".

        THE one gate of the three gestures that store a baseline — the manual Add, the debrief's
        default (`pre_promote_focus`) and Replace (CODE R4a: each spelled it again, and only two
        asked whether the session was older than the list). No track first (there is nowhere to
        keep a list), then `focus.baseline_refusal`: the session's timing, then the list's order.
        The page's Add button reads the same `focus.baseline_refusal` off the check's `Report`, so
        the button and the click agree."""
        if not track:
            return ("this recording has no detected track, so there is nowhere to keep a focus "
                    "list (File ▸ Save as track… names it)")
        return focus.baseline_refusal(self.win.session.focus_context(entry, track), items)

    def focus_add(self, cid: int) -> None:
        """Promote corner `cid` of the loaded recording onto this track's focus list.

        The baseline is measured HERE, now, over this session's clean laps (``Session.focus_items``)
        and stored as a lap-FRACTION window: the corner partition is re-derived per session, so a
        corner id alone would have compared two different stretches of track next time (measured:
        C1's window grew 6.1 m between the two working-set recordings focus.py measures, worth
        +0.170 s of imaginary slowing on a corner the driver took quicker). An untracked session
        cannot hold a list at all — the list is per track — and refused like the default and
        Replace (`_baseline_refusal`), a session older than a baseline on the list adds nothing."""
        entry = self._focus_entry()
        track = entry.get("track")
        try:
            # Gated like the debrief's default and Replace, by the same predicate: on a GPS-degraded
            # day this stored a baseline every later check refused, for good (QA REG-2), and from an
            # older session it put that day's corners beside a later day's (CODE R4a).
            items = self._focus_items(track) if track else []
            why = self._baseline_refusal(entry, track, items)
            if why:
                self._focus_failed(why)
                return
            # "Already on the list?" of today's corner, by the stretches (`focus.covered`): a C1
            # saved before the corner split is over today's C1 and C2, and C3 is its old C2.
            corners = self.win.session.focus_context(entry, track).get("corners")
            if int(cid) in focus.covered(items, corners) or len(items) >= focus.MAX_ITEMS:
                return
            added = self.win.session.focus_items([int(cid)], entry)
            if not added:
                self._focus_failed(f"C{cid} could not be measured on this session's clean laps")
                return
            saved = self._save_focus(track, items + added)
        except OSError as exc:
            self._focus_failed(f"the focus list could not be saved ({exc.strerror or exc})",
                               logging.ERROR)
            return
        except Exception as exc:  # noqa: BLE001 — a promotion must never raise into the UI
            _log.exception("focus list not updated")
            self._focus_failed(f"the focus list could not be updated ({exc!r})", logging.ERROR)
            return
        self._log_focus_edit(entry, f"added C{int(cid)}", saved)
        self.update_focus_list()

    def pre_promote_focus(self, cids: list[int]) -> list[int]:
        """The debrief's explicit default (board review PS-B1): put `cids` — the Coaching
        headline's shortlist, in rank order — on this track's focus list, into its FREE slots only.
        Returns the corners actually added (the debrief says so, and each is one click from gone).

        Free slots only, because an item already on the list carries the baseline of the session it
        was promoted on, and that baseline is what the verdict above the ranking is measured
        against: replacing it with today's would delete the "did it move?" answer on the very
        screen that shows it, and overrule a corner the driver kept or chose. Nothing is promoted
        where the verdict could never speak — no track (nowhere to keep a list), a provisional
        start line or ESTIMATED timing (`focus._blocker` refuses every comparison with such a
        baseline, so an auto-made list would refuse forever). Nor onto a list with a baseline
        recorded after this session (QA REG-1): an older session's corners are not today's plan.

        Nor onto a list whose items ran the other way round from today (`focus.lap_rotation`): the
        check refuses every one of them today as LAYOUT_REVERSED, and today's corners beside them
        would make a list part of which is refused on either layout, for good. An item that stored
        no rotation (before it was kept) does not stop it, as the check does not."""
        entry = self._focus_entry()
        track = entry.get("track")
        if not track:
            return []
        try:
            items = self._focus_items(track)
            if self._baseline_refusal(entry, track, items):
                return []           # a default says nothing: the page's own line says why
            ctx = self.win.session.focus_context(entry, track)
            today = int(ctx.get("rotation") or 0)
            if today and any(i.rotation and i.rotation != today for i in items):
                return []           # the other way round: the page's verdict line says so
            taken = focus.covered(items, ctx.get("corners"))   # by stretch, as `focus_add` asks
            free = focus.MAX_ITEMS - len(items)
            wanted = [int(c) for c in cids if int(c) not in taken][:max(free, 0)]
            added = self.win.session.focus_items(wanted, entry) if wanted else []
            if not added:
                return []
            self._save_focus(track, items + added)
        except OSError as exc:
            self._focus_failed(f"the focus list could not be saved ({exc.strerror or exc})",
                               logging.ERROR)
            return []
        except Exception:  # noqa: BLE001 — a default must never raise into the load
            _log.exception("focus list not pre-filled")
            return []
        self.update_focus_list()
        return [i.cid for i in added]

    def focus_replace(self, cids: list[int]) -> None:
        """The focus block's "Replace with today's top 3" (QA NEW-5): this track's list becomes
        `cids`, each with its baseline measured on THIS session. The driver's click, after the check
        has run (``focus.replace_offer``), so the old baselines have already given their verdict.
        Refused where a promotion would be (no track, a provisional line, ESTIMATED timing), and
        from a session older than a baseline on the list (QA REG-1), which the offer never makes."""
        entry = self._focus_entry()
        track = entry.get("track")
        try:
            why = self._baseline_refusal(entry, track,
                                         self._focus_items(track) if track else [])
            if why:
                self._focus_failed(why)
                return
            items = self.win.session.focus_items([int(c) for c in cids], entry)
            if not items:
                self._focus_failed("this session's corners could not be measured on its clean laps")
                return
            items = self._save_focus(track, items)
        except OSError as exc:
            self._focus_failed(f"the focus list could not be saved ({exc.strerror or exc})",
                               logging.ERROR)
            return
        except Exception as exc:  # noqa: BLE001 — a replacement must never raise into the UI
            _log.exception("focus list not replaced")
            self._focus_failed(f"the focus list could not be replaced ({exc!r})", logging.ERROR)
            return
        self._log_focus_edit(entry, f"replaced with {corner_list_text(i.cid for i in items)}",
                             items)
        self.update_focus_list()
        who = ", ".join(i.label for i in items)
        self.win.statusBar().showMessage(
            f"focus list replaced: {who}, with baselines from this session", self._status_ms)

    def focus_remove(self, which) -> None:
        """Drop ONE item from this track's focus list (and the row entirely when it empties).
        `which` is the item itself — what the block's Remove sends, matched by its stretch — or a
        corner of today's (`focus.find_item`). Never by the saved id: a list saved before the corner
        split can hold an old C3 (today's C4) beside a C3 added today, and filtering on the id
        removed both with one click (adversarial review of #856)."""
        entry = self._focus_entry()
        track = entry.get("track")
        if not track:
            return
        try:
            items = self._focus_items(track)
            corners = self.win.session.focus_context(entry, track).get("corners")
            k = focus.find_item(items, which, corners)
            if k is None:
                return
            gone = items[k]
            label = focus.stretch_label(gone, focus.corners_over(gone, corners))
            items = self._save_focus(track, items[:k] + items[k + 1:])
        except OSError as exc:
            self._focus_failed(f"the focus list could not be saved ({exc.strerror or exc})",
                               logging.ERROR)
            return
        except Exception as exc:  # noqa: BLE001
            _log.exception("focus list not updated")
            self._focus_failed(f"the focus list could not be updated ({exc!r})", logging.ERROR)
            return
        self._log_focus_edit(entry, f"removed {label}", items)
        self.update_focus_list()

    def _focus_failed(self, why: str, level: int = logging.WARNING) -> None:
        """Say why a focus-list gesture did nothing, on the status bar the app already uses for its
        untimed notices — a button that silently does nothing is the worst of the three outcomes —
        and in the session log. A refusal is a WARNING; a list that could not be WRITTEN is the
        user's own action lost, and its callers pass ERROR."""
        _log.log(level, "focus list — %s.", why)
        bar = self.win.statusBar()
        if bar is not None:
            bar.showMessage(f"Focus list: {why}.", self._status_ms)

    # ------------------------------------------------------------------------ saved tracks (F2)
    def _track_rows(self) -> list[dict]:
        """The saved-tracks row model for ``TrackManagerDialog`` — the merged built-in + user view,
        each row saying whether a rename/delete can actually REACH it.

        ``editable`` is the user's own file holding it, which is a different question from
        ``builtin``: a built-in the user has refined is both, and deleting that one reverts to the
        shipped line instead of removing the circuit. Guarded — an unreadable DB lists nothing
        rather than breaking the dialog.

        The ``--demo`` circuit is FICTIONAL, so it is listed only while it is the open session's
        track or the user holds a refined copy (LEFT-28); detection still knows it either way. The
        attribute chain tolerates a bare window and the unbound ``_track_rows(None)`` tests make."""
        live = getattr(getattr(getattr(self, "win", None), "session", None), "track_name", None)
        try:
            editable = set(track_db.user_names())
            return [{"name": e["name"],
                     "builtin": track_db.is_builtin(e["name"]),
                     "editable": e["name"] in editable,
                     "sectors": len(e.get("sectors") or [])}
                    for e in track_db.all_tracks()
                    if not (track_db.is_demo_only(e["name"])
                            and e["name"] not in editable and e["name"] != live)]
        except (OSError, ValueError) as exc:
            _log.warning("saved tracks not readable (%r)", exc)
            return []

    def _open_track_manager(self, parent=None) -> None:
        """Open the saved-tracks manager. `TrackManagerDialog` is imported here, not at module
        scope, exactly as it was while this lived in app.py — so moving the cluster changed no
        module's import surface."""
        from .track_dialog import TrackManagerDialog
        dlg = TrackManagerDialog(
            self._track_rows(), parent=parent if parent is not None else self.win,
            rename_track=self._rename_track, delete_track=self._delete_track,
            restore_tracks=self._restore_tracks, backup_info=track_db.backup_summary,
            reverts_to_builtin=track_db.reverts_to_builtin)
        dlg.exec()
        dlg.deleteLater()     # as open_library's: parented, so never freed by Python alone

    def _rename_track(self, old: str, new: str) -> list[dict]:
        """Rename a saved circuit EVERYWHERE its name is an identity key, and return the fresh rows.

        A track name is not just a label: the library index files a circuit's personal-best history
        under it, the focus list is keyed by it, and the session record stamps it as provenance. So
        renaming only the track database would split one circuit's history in two the moment the
        next recording auto-detected the new name. This composes the four stores into one gesture,
        exactly as ``_forget_recording`` composes the index, the sidecar, the record and the marks.

        The track DB goes FIRST and its refusals (blank name, name already in use, a built-in, no
        such track) propagate to the dialog, which shows them — nothing else has been written at
        that point. The three satellite stores are then each guarded on their own: a failure to
        re-key one must not leave the rename half-undone, so it is reported and the rest proceed."""
        track_db.rename_track(old, new)
        self._rekey_track(old, new)
        return self._track_rows()

    def _rekey_track(self, old: str, new: str) -> None:
        """Move a circuit's name `old` → `new` in every store OTHER than the track DB, and in the
        open session: the half of a rename that ``_rename_track`` and a Restore… that undoes (or
        redoes) a rename (``_restore_tracks``) share, so the two cannot drift."""
        for label, call in (("library index", lambda: library.rename_track_and_save(old, new)),
                            ("focus list", lambda: focus.rename_track_and_save(old, new)),
                            ("session records",
                             lambda: session_record.rename_track_and_save(old, new))):
            try:
                call()
            except (OSError, ValueError) as exc:
                _log.error("%s not re-keyed to %r (%r)", label, new, exc)
        try:
            # The LIVE session, if it is the renamed circuit. A bare assignment is right here and
            # nowhere else: `adopt_track` exists to record which lines a name vouches for, and a
            # rename changes no lines at all — re-recording them would re-certify whatever is on
            # screen now. It also has to happen BEFORE anything re-writes this recording's library
            # row, or that row would be re-stamped with the old name and undo its own re-key.
            if getattr(getattr(self.win, "session", None), "track_name", None) == old:
                self.win.session.track_name = new
            if getattr(self.win, "view", None) is not None:
                self.win._apply_session_notice()
                self._records_changed()      # the records were re-keyed above, the list with them
        except Exception:  # noqa: BLE001 — a refresh must never undo a completed rename
            _log.warning("surfaces not refreshed after renaming a track", exc_info=True)

    def _delete_track(self, name: str) -> list[dict]:
        """Delete a saved circuit and return the fresh rows. Refusals (a built-in the user file does
        not hold) propagate to the dialog.

        DELIBERATELY NOT CASCADED. Every analysed session keeps the track name it was driven under,
        so the library's personal-best history, the focus list and the session records are left
        exactly as they are — see ``track_db.remove_track``. Deleting a circuit stops FUTURE
        recordings there detecting it; it is not a retraction of what was already measured, and no
        file beside the user's footage is touched."""
        track_db.remove_track(name)
        return self._track_rows()

    def _restore_tracks(self) -> list[dict]:
        """Put the automatic ``tracks.json.bak`` back and return the fresh rows. ``track_db.restore``
        refuses a missing/unreadable/empty backup by leaving the DB alone, and the dialog only
        offers the button when ``backup_summary`` reports something restorable.

        A restore that is provably the undo of a rename re-keys the library, focus list, session
        records and the open session through the rename's own ``_rekey_track`` — the track DB
        alone going back left one circuit under two names. Provably: the lists differ by one name
        at the same place (``track_db.renamed_between``) AND nothing anywhere still sits under the
        name coming back, since a rename moved everything off it. A row still there means the name
        was freed some other way (a delete, then the same lines saved under a new name), and
        re-keying would relabel another circuit's sessions; then, as for any other difference,
        nothing else moves."""
        try:
            before = track_db.load()
            renamed = track_db.renamed_between(before, track_db.restore())
        except _jsonstore.BackupFailed:
            # The copy of the list it would replace could not be made, so nothing was restored:
            # the manager's own failure box says so (`TrackManagerDialog._failed`).
            raise
        except OSError as exc:
            _log.error("could not restore the saved tracks (%r)", exc)
            renamed = None
        if renamed is not None and not self._name_in_use(renamed[1]):
            self._rekey_track(*renamed)
        return self._track_rows()

    def _name_in_use(self, name: str) -> bool:
        """Whether any library row, focus list, session record or the open session is filed under
        circuit `name`. Unreadable stores count as in use: re-keying is skipped when unsure."""
        try:
            return (getattr(getattr(self.win, "session", None), "track_name", None) == name
                    or any(e.get("track") == name for e in library.load()["entries"])
                    or any(lst.get("track") == name for lst in focus.load().get("lists", []))
                    or any(isinstance(r, dict) and r.get("track") == name
                           for r in session_record.load()["records"].values()))
        except Exception:  # noqa: BLE001 — a doubt here must mean "do not re-key"
            _log.warning("could not tell whether %r is in use; not re-keyed", name, exc_info=True)
            return True
