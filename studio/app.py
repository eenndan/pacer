"""StudioWindow: the persistent chrome that loads sessions and swaps in a fresh CentralView per
load; the panel layout lives in CentralView."""

from __future__ import annotations

import logging
import os
import re
import sys
import threading
import time
from collections.abc import Callable
from pathlib import Path
from types import SimpleNamespace
from typing import Any
from urllib.parse import urlsplit

import shiboken6
from PySide6.QtCore import (
    QEvent,
    QObject,
    Qt,
    QTimer,
    QtMsgType,
    QUrl,
    Signal,
    qInstallMessageHandler,
)
from PySide6.QtGui import (
    QActionGroup,
    QDesktopServices,
    QIcon,
    QImage,
    QKeySequence,
    QShortcut,
    QTextCursor,
)
from PySide6.QtWidgets import (
    QAbstractItemView,
    QAbstractSpinBox,
    QApplication,
    QComboBox,
    QDialog,
    QFileDialog,
    QFrame,
    QInputDialog,
    QLabel,
    QLineEdit,
    QMainWindow,
    QMessageBox,
    QPlainTextEdit,
    QProgressBar,
    QPushButton,
    QTextEdit,
    QVBoxLayout,
    QWidget,
)

from . import (
    APP_NAME,
    _jsonstore,
    chapters,
    data_quality,
    demo,
    ingest,
    library,
    logsetup,
    motion,
    prefs,
    share_card,
    sidecar,
    theme,
    track_db,
    units,
)
from . import (
    marks as marks_model,
)
from ._signal import PRINT_DECIMALS, fmt_time, lap_label, plural
from .central_view import CentralView, undo_summary
from .coaching_panel import DEBRIEF_COMPARE, DEBRIEF_COMPARE_TIP
from .command_palette import CommandPalette

# ExportChoice is RE-EXPORTED, not used here: it moved to the controller with the picker that
# returns it, and `studio.app.ExportChoice` is the name the export tests already reach for.
from .export_controller import ExportChoice, ExportController  # noqa: F401
from .help_dialog import COLOURBLIND_MENU_ITEM, AboutDialog, PrivacyDialog, ShortcutsDialog
from .lap_table import SLOW_FINDER_NONE
from .library_controller import (
    LibraryController,
    LibraryRefused,
    corner_list_text,
    loop_subject,
    missing_footage,
    previous_pb_missing_text,
)
from .marks_panel import MarkDialog
from .overlays import (
    BUSY_DEMO_LABEL,
    DEMO_FETCH_TITLE,
    DEMO_GET_LABEL,
    DEMO_LABEL,
    WelcomeView,
)
from .race_controller import NO_RACE_REASON
from .stats import is_level, with_luck
from .video_view import PLAYBACK_RATES
from .widgets import KeyboardPress, chip, set_tone
from .workers import DemoResolveWorker, RemeasureWorker, SessionLoadWorker, start_worker

# Help ▸ Report a problem… opens this GitHub new-issue page (the only support channel; no crash
# reporting / telemetry — nothing is sent without the user opening this).
ISSUES_URL = "https://github.com/eenndan/pacer/issues/new"
# How long a transient status-bar confirmation stays up (ms). Every showMessage here reports
# something that JUST happened ("saved…", "reverted…"); with no timeout Qt leaves the last one
# up indefinitely, so minutes later the bar still asserts a stale fact about the session (B20).
STATUS_MS = 6000
# ⌥⇧← / ⌥⇧→ step one video frame (StudioWindow.keyPressEvent). The pair the ←/→ family had free:
# ← / → step 1 s, ⇧ 5 s, ⌥ walks the corners, `,` / `.` walk the marks — and ⌥⇧ + arrow is a
# text field's select-a-word, which a field takes before the window ever sees it.
FRAME_STEP_MODIFIERS = Qt.AltModifier | Qt.ShiftModifier


def _typing_into(widget) -> bool:
    """True while the keyboard is in a text field (a line or text edit, a spin box, an editable
    combo): its arrows edit text there, so no transport key may fire."""
    if isinstance(widget, (QLineEdit, QTextEdit, QPlainTextEdit, QAbstractSpinBox)):
        return True
    return isinstance(widget, QComboBox) and widget.isEditable()


# I, said on the status bar when the video is not filling the screen (where the readout lives).
READOUT_ON = "Live readout on: lap, lap clock, Δ and speed over the video when it fills the screen (F)"
READOUT_OFF = "Live readout off: the video fills the screen (F) with the picture alone"
# L with no pass playing: where a pass to loop comes from.
NO_PASS_TO_LOOP = "Loop needs a pass playing: play one from the Corners tab's Quickest passes"
# ...and in a WHOLE-LAP compare: two laps seconds apart in length have no common pass to loop
# (a compare at a corner loops both videos: CompareController.set_pair_loop).
LOOP_OFF_IN_COMPARE = ("Loop needs a corner: a whole-lap compare has no pass to loop. Compare at "
                       "a corner (Coaching ▸ Compare) and L loops it in both videos")
# Coaching ▸ Compare vs reference recording with none loaded: the two ways to load one, by their
# real menu and Library names (it once sent the driver to a "File ▸ Load reference" that never
# existed).
NO_REFERENCE_TO_COMPARE = ("Load a reference recording first (Coaching ▸ Load reference "
                           "recording…, or Use as reference on a Library row), then compare "
                           "against it.")
# A reference pick whose result landed after the recording it was picked for had been replaced:
# dropped, and said once on the status bar in the words "Load cancelled — …" uses. A dialog here
# would be about a pick made for a recording no longer on screen (_drop_orphaned_reference).
REFERENCE_FOR_ANOTHER_RECORDING = ("Reference not loaded — you opened another recording while it "
                                   "was loading.")
# What a reference pick made while primary load T is in flight is FOR until T settles: the
# recording T leaves open — ("awaits", T), bound by StudioWindow._settle_reference_pick. If a
# later open supersedes T, it becomes ("superseded", T), which no recording ever equals.
_AWAITS, _SUPERSEDED = "awaits", "superseded"
# How long a RELOAD may run before the working UI is replaced by the "Loading telemetry…" card
# (ms). The load runs off the UI thread, so a live session stays usable while its successor is
# read; blanking it instantly meant even a 0.36 s reload flashed the whole window to an
# indeterminate card with zero controls — and a reload that FAILED inside this window left the
# card up forever (QA L10-01/L10-06). The FIRST load has nothing to keep on screen, so it shows
# the card immediately (see _arm_loading_placeholder).
LOAD_PLACEHOLDER_MS = 400
# "this attribute was not there" — distinct from a stored None/False, so a save/restore around an
# export grab can put a widget back EXACTLY as it was instead of inventing state on it
# (_grab_report_map_png).
_ABSENT = object()


# The report chart's layout size (logical px): fixed, so the figure is the session's and not the
# window's — the live grab was as wide as the charts panel happened to be (_grab_report_chart).
REPORT_CHART_SIZE = (960, 480)
# ...and the report map's, for the same reason (_grab_report_map).
REPORT_MAP_SIZE = (960, 600)


def _discard_report_copy(widget) -> None:
    """Destroy a report figure's throwaway view NOW, not with deleteLater: a deferred delete waits
    for the event loop, and every export before it runs kept its copies — ~14 MB a report,
    measured over 80 exports with no loop in between (PR #591 review). Nothing of the copy is on
    the stack here, and its pending posted events go with it."""
    widget.close()
    shiboken6.delete(widget)


def _report_key_drops(key) -> set[str]:
    """The map key's rows a REPORT grab leaves out: each describes something that grab does not
    draw. "start" names a drag gesture over handles `grab_clean` hides; "marker" is the video
    position, which `grab_clean` hides too (QA w5: the key still listed "Video position" for a ring
    that was not on the image); "brake" when no brake glyph is on the map (`brake_glyphs` empty —
    the legend then paints a stock glyph for marks that are nowhere)."""
    drops = {"start", "marker"}
    if not getattr(key, "brake_glyphs", True):
        drops.add("brake")
    return drops


# The two "a file on disk exists and this build could not use it" notices, module-level because the
# tests assert them against the branch that raises them rather than against a re-typed literal.
#
# A sidecar is the user's OWN hand-placed start/finish line. `sidecar.load` used to answer None for
# absent, unreadable, not-JSON, wrong-version and structurally-invalid alike, and `_on_session_loaded`
# read that one None as "nothing to restore" — so a corrupt sidecar still sitting on disk was
# discarded in total silence (no modal, no status change, no console line) and the app then told the
# user "unknown track — start/finish line was auto-fitted; drag it into place", i.e. asked them to
# redo the work it had just thrown away (QA D2-04). Absent stays silent, because absent is normal.
SIDECAR_UNREADABLE_NOTICE = ("saved timing lines couldn't be read — the .pacer.json next to this "
                             "recording is damaged; place the start/finish line again to rewrite it")


def sidecar_newer_notice(path: str) -> str:
    """The clause for a sidecar a NEWER Pacer wrote (`sidecar.written_by_newer`). It was called
    damaged and the user told to place the line again "to rewrite it" — an invitation to overwrite
    lines this build cannot read. It says what the library, marks and session records say of a
    newer store, names the file by its name only (never its folder), and invites nothing: a line
    placed anyway is saved only after the file is copied to its ``.bak`` (`sidecar.save`)."""
    return (f"saved timing lines weren't read — {os.path.basename(path)} was written by a newer "
            "version of Pacer, so the start/finish line was fitted")
# The track database is every circuit the user has saved. When the FILE is corrupt, track_db.load
# returns an empty DB — correct, and it keeps a save from wiping the original (it is copied to
# tracks.json.damaged.bak first) — but nothing said so at load, so every recording opened as
# "unknown track" with no way to tell that from a genuinely new circuit (QA D2-16).
TRACKS_UNREADABLE_NOTICE = ("your saved tracks couldn't be read — tracks.json is damaged, so no "
                            "circuit will be auto-detected")
# Its twin for the Library (wave 36): a damaged library.json reads as empty, so the open that finds
# it was judged against nothing, and said "First session logged" about a track's third session.
# `LibraryController.update_library` now judges no PB on that open; this says why.
LIBRARY_UNREADABLE_NOTICE = ("your Library couldn't be read — library.json is damaged, so no "
                             "personal best was judged on this open")
# THE TWO SILENT PERSIST FAILURES (§7.5). Both writes are deliberately best-effort — neither may
# break a load or a drag — but "best-effort" had been implemented as a print to a console the user
# does not have, so the failure was invisible ON EVERY SURFACE. Measured with the app-support dir
# made read-only and a real recording loaded: `PermissionError(13)`, `library.json` absent, 0
# entries, and the status bar said only "1 of 3 chapters" — nothing, anywhere, about the library.
#
# The consequence is not cosmetic: the Library and the whole PB history are built from that index,
# so every session silently never happened, and the next PB toast compares against an index that
# is missing everything. These are session-scoped FACTS ("this is still not being saved"), not
# events, which is why they are `_session_notice` clauses (untimed) rather than transient messages.
#
# THE CAUSE IS THE ERRNO'S (wave 48): both notices said "check permissions" for every failure, a
# full disk included. Each now names the cause the disk gave (`_jsonstore.why_not_written`) and
# none when its errno names none — that bare form is the constant. And a RE-OPEN whose write fails
# keeps the row an earlier open wrote (the refused write leaves the index byte-identical), so it
# no longer says the Library "won't include it": it says the row stays as last saved.
LIBRARY_UNWRITABLE_NOTICE = ("this session couldn't be added to your library; the Library and PB "
                             "history won't include it")


def library_unwritable_notice(refused) -> str:
    """The library clause for a refused write (`library_controller.LibraryRefused`): the cause its
    errno names — or the copy-first refusal's own sentence (`_jsonstore.BackupFailed`), which says
    what the cause is — and what the index holds now: no row for this session, or the row an
    earlier open wrote, left as it was."""
    if refused.sentence:
        head = (f"this session's Library row couldn't be updated: {refused.sentence}" if refused.kept
                else f"this session couldn't be added to your library: {refused.sentence}")
    else:
        head = _jsonstore.not_written(
            "this session's Library row couldn't be updated" if refused.kept
            else "this session couldn't be added to your library",
            refused.errno, _jsonstore.STORES_SHOWN)
    return head + ("; the Library keeps it as last saved" if refused.kept
                   else "; the Library and PB history won't include it")


SIDECAR_UNWRITABLE_NOTICE = ("your timing lines couldn't be saved next to the recording; the "
                             "placement holds for now but won't be there next time")


def sidecar_unwritable_notice(code: int | None) -> str:
    """SIDECAR_UNWRITABLE_NOTICE with the cause the failed write's errno `code` names, if any."""
    return (_jsonstore.not_written("your timing lines couldn't be saved next to the recording",
                                   code, "that folder")
            + "; the placement holds for now but won't be there next time")


def sidecar_refused_notice(path: str, reason: str) -> str:
    """The clause for a placement `sidecar.save` REFUSED to write: the file beside the recording is
    a newer Pacer's and its copy could not be made first (`reason`, the system's words), so it was
    left untouched. The reason goes LAST, after the words that must be read whatever its length.
    Not `sidecar_unwritable_notice`: that errno's "check that folder" would send the
    user to fix a folder that is fine. It LEADS the status line (`_session_notice`) and is short,
    because the bar clips and has no tooltip: what was refused and why must be read before the cut
    (measured in tests/test_first_run_path.py). The file by its name only, never its folder."""
    return (f"timing lines not saved: {os.path.basename(path)} was written by a newer version of "
            f"Pacer and couldn't be copied first, so nothing was saved over it ({reason})")


def lines_carried_notice(left: str) -> str:
    """The session notice's clause for an open that carried a moved or copied recording's timing
    lines over from the sidecar beside where the Library last saw it (`StudioWindow.
    _carry_lines_over`). Said until the first timing edit; the old sidecar is never touched. The
    folder as the app's other notices name one (`_jsonstore.shown`): the home folder as ``~``, so
    a line that stays up on the status bar does not carry the user's name."""
    folder = _jsonstore.shown(os.path.dirname(left))
    return f"brought this recording's timing lines over from {folder}"


# A recording that READ cleanly and whose view then refused to build. Deliberately blames the app,
# not the file: Session.load already succeeded, so nothing about the user's footage is in question
# and "copy it off the SD card again" would send them to fix the wrong thing. It names the one
# action that helps (the details go in a report) — see _recover_from_build_failure.
VIEW_BUILD_FAILURE_MESSAGE = (
    "This recording loaded, but Pacer couldn't build its session view — that's a bug in Pacer, "
    "not a problem with your file. Help ▸ Report a problem… with the details below.")
# A load that failed on something OTHER than the file: anything but `ingest.TelemetryUnreadable`
# and the path cases `_load_failure_message` measures. It used to fall through to "it may be
# corrupt … copy it off the SD card again", which a fresh clone showed for a sha256-checked demo
# download over an AttributeError in Pacer's own bindings (EVAL-5, 2026-09-26). The dialog adds
# where the log is (`LOAD_LOG_LINE`), as the crash dialog does.
LOAD_INTERNAL_ERROR_MESSAGE = (
    "Pacer hit an internal error opening this recording — the details are in the log. That's a "
    "bug in Pacer, not a problem with your file: Help ▸ Report a problem… and attach the log.")
# The internal-error dialog's pointer to the session log, followed on the next line by its path:
# how to open it, since no menu item does (the crash dialog's CRASH_LOG_LINE is the same idea).
LOAD_LOG_LINE = "To open the log, paste this path into Finder ▸ Go ▸ Go to Folder… (⇧⌘G):"
# `--demo` was asked for and no demo recording could be resolved. ONE string, read by both sites
# that can reach this state (the CLI flag at startup and a resolve that came back None), because
# they are the same sentence and they had drifted into two copies of it.
#
# IT NAMES THE RETRY BY ITS LABEL, because the retry is on the screen: the welcome it lands on
# carries the demo in every state (LEFT-24), and with no clip on the machine it says "Open the
# demo (synthetic session) · N MB download" (overlays.DEMO_GET_LABEL). It used to say "Pacer
# doesn't ship one", true while the asset had never been published, and then to offer no retry at
# all while `demo_available` took the button away. The only way here is a download that failed —
# offline, or not the pinned file — so it names that, the button to try again, and the door that
# always works.
DEMO_UNAVAILABLE_MESSAGE = (
    "The demo session couldn't be downloaded — check the connection and try Open the demo again, "
    "or use Open a recording… below, or drop a GoPro .mp4 on this window.")
# The demo button's tooltip, per label: what the click does, and — for the one that reaches the
# network, the app's only fetch — where it goes and how much it brings back, before it does.
DEMO_OPEN_TIP = ("Opens Pacer's synthetic demo session, already on this computer — generated, "
                 "not filmed.")


def demo_get_tip() -> str:
    """The demo download's tooltip. WHERE is the host of the URL the fetch will use
    (`demo.download_url()`), read when the welcome is built: "GitHub" for the pinned release
    asset, else the dev-only PACER_DEMO_URL mirror's host (when it names none, as a file: mirror
    does, its URL as `demo.shown_url` renders it). It said "from GitHub" while a mirror sent the
    fetch elsewhere. The host, never the netloc, and never the raw URL: a mirror URL's
    user:password@ must not reach a tooltip, host-less ("http://dev:pw@/…") or not."""
    url = demo.download_url()
    try:
        host = urlsplit(url).hostname
    except ValueError:      # a malformed mirror (an unclosed IPv6 bracket) must not stop the welcome
        return (f"Downloads Pacer's synthetic demo session from the PACER_DEMO_URL mirror, once "
                f"({demo.download_mb()} MB), and opens it — generated, not filmed.")
    where = "GitHub" if host == "github.com" else (host or demo.shown_url(url))
    return (f"Downloads Pacer's synthetic demo session from {where}, once "
            f"({demo.download_mb()} MB), and opens it — generated, not filmed.")


_log = logging.getLogger("studio.app")

# The crash dialog's pointer to the session log (studio.logsetup), followed on the next line by the
# log's path. The SHORT product name, because it is a sentence (studio/__init__.py's convention).
CRASH_LOG_LINE = "Pacer's log of this session has the details — attach it to your report:"

# ------------------------------------------------------------------ what a quit waits for
# A closing window asks every worker to stop and then waits for it, per KIND, this long. The
# readers lose nothing when abandoned — a load or Library ▸ Update's re-measure is a read whose
# result the closing window would drop anyway, and the demo fetch's partial file is a cache entry
# the next fetch truncates — so they get a short grace: a read stuck where its cancel check cannot
# reach (inside one blocked read) held the quit for the full minute below, with the window on
# screen and silent, and then aborted it. Anything else is given the long wait, because the only
# other worker is the video export and the one that outlives its cancel is the one past its last
# frame, WRITING the user's file, where finishing it is the point (an unknown future worker is
# treated as a writer too: the safe default). Read at call time, so a test can shorten them.
QUIT_GRACE_READER_S = 2.0
QUIT_GRACE_WRITER_S = 60.0
_READER_WORKERS = (SessionLoadWorker, RemeasureWorker, DemoResolveWorker)
# The exit code of a quit that had to leave a WRITER running: no existing code convention in the
# app, so 1, the plain "did not finish cleanly". A quit that abandoned only readers exits 0 — the
# user asked to quit and nothing of theirs was lost.
EXIT_LEFT_A_WRITER = 1


def _quit_grace_s(worker) -> float:
    """How long a closing window waits for `worker` after asking it to stop (see above)."""
    return QUIT_GRACE_READER_S if isinstance(worker, _READER_WORKERS) else QUIT_GRACE_WRITER_S


def _leave_without_destroying(running: list) -> None:
    """END THE PROCESS WITHOUT DESTROYING A RUNNING QThread. Called by ``main`` only, after
    ``app.exec()`` has returned — so the close (and ``aboutToQuit``) has already persisted
    everything it persists — when a worker is still running past its grace. Returning from ``main``
    instead would let interpreter shutdown destroy that QThread, and Qt answers that with
    ``qFatal`` ("QThread: Destroyed while thread is still running"): the process ended by SIGABRT,
    exit 134. ``os._exit`` skips the destructors, so nothing is destroyed mid-run; the log is
    flushed and the UI temp dir removed first, because ``os._exit`` skips those too. The line
    names worker KINDS only.

    An abandoned export leaves its hidden ``.part`` temp beside the destination: it is not removed
    here, because only the worker knows its name, and a render that went IN PLACE (a folder that
    refuses a replace) has the destination itself as its "temp". A staged render never replaced
    the earlier file, so it is untouched; an in-place one was writing the destination itself. The
    next export of the same file sweeps a temp over an hour old (``_jsonstore.stage_render``)."""
    kinds = ", ".join(sorted({type(w).__name__ for w in running}))
    code = 0 if all(isinstance(w, _READER_WORKERS) for w in running) else EXIT_LEFT_A_WRITER
    _log.warning("quit: %s still running when its wait ended; leaving without stopping it "
                 "(exit %d)", kinds, code)
    theme.remove_temp_files()
    logging.shutdown()
    for stream in (sys.stdout, sys.stderr):
        try:
            if stream is not None:
                stream.flush()
        except Exception:  # noqa: BLE001 — a closed stream must not stop the exit
            pass
    os._exit(code)


def home_shortened(text: str) -> str:
    """`text` with each path that STARTS with the home folder written from "~" (as
    `_jsonstore.shown` writes one path), for a sentence that may hold several or none. Only a home
    prefix that begins a path counts: not one preceded by a path character, so a backup disk's copy
    of a home folder ("/Volumes/X/Users/<name>/…") or "/private/Users/<name>/…" stays whole, and
    only where the home folder ends ("/Users/<name>x" is another folder)."""
    home = os.path.expanduser("~").rstrip(os.sep)
    if not home:
        return text
    return re.sub(r"(?<![\w.~/-])" + re.escape(home) + r"(?![\w.~-])", "~", text)


def _show_error_report(exc_type, exc, tb):
    """Show a themed "Something went wrong" dialog for an otherwise-unhandled exception, with the
    traceback tucked behind a collapsible Details and a button that opens the Report-a-problem page
    (the same ISSUES_URL as Help ▸ Report a problem…). Factored out of the excepthook so a test can
    call it directly (with QDesktopServices.openUrl monkeypatched) without actually raising.

    The full traceback is logged by the excepthook (stderr and the session log); here it is the
    user-facing surface — a plain-language headline + the raw class name only inside Details, matching
    the load-failure dialog's tone. Returns the dialog so a caller/test can inspect it."""
    import traceback

    summary = f"{exc_type.__name__}: {exc}" if exc is not None else exc_type.__name__
    # An OSError's text carries the full path it was about ("… '/Users/<name>/Movies/…'"): the
    # headline writes the home folder as "~", as the app's other notices do (#927). Details below
    # keeps the traceback whole, for the report the user copies it into.
    summary = home_shortened(summary)
    detail = "".join(traceback.format_exception(exc_type, exc, tb))
    text = (f"Something went wrong and {APP_NAME} hit an unexpected error.\n\n"
            "The app is still running — you can keep working, but if this keeps happening, "
            "please report it so it can be fixed.\n\n"
            f"{summary}")
    # WHERE THE LOG IS, on the one surface that appears when it is needed. The excepthook has
    # already written this traceback there, beside every warning that led up to it; in a .app
    # launched from Finder it is the only copy that outlives the dialog. Only a log actually being
    # written is named — pointing at a file that never opened would send the user looking for
    # nothing.
    log = logsetup.active_log_path()
    if log is not None:
        text += f"\n\n{CRASH_LOG_LINE}\n{logsetup.display_path(log)}"
    box = QMessageBox(QMessageBox.Critical, f"{APP_NAME} — something went wrong", text)
    # Selectable, so the path can be copied into Finder's Go to Folder (⇧⌘G) or the report.
    box.setTextInteractionFlags(Qt.TextSelectableByMouse)
    # The BODY has to carry the product name. macOS drops a QMessageBox's window title — the
    # constructor's title argument above leaves windowTitle() == '' here, and setting it explicitly
    # does not change that — so on the one surface that shows up when the app is already
    # misbehaving, the headline is the ONLY naming, and it used to say "pacer" (QA L1-11).
    # The traceback is diagnostics for a bug report — behind the collapsible Details, not the headline.
    box.setDetailedText(detail)
    box.addButton(QMessageBox.Close)
    report_btn = box.addButton("Report a problem…", QMessageBox.ActionRole)
    box.setDefaultButton(QMessageBox.Close)
    box.exec()
    if box.clickedButton() is report_btn:
        QDesktopServices.openUrl(QUrl(ISSUES_URL))
    return box


# THE LATCH AND THE THREAD RULE, both measured before they were written (§3.6).
#
#   five raising ticks   -> 5 dialogs built  (no latch: one per raise)
#   threading.Thread     -> sys.excepthook saw NOTHING, 0 dialogs, threading.excepthook default
#   hook on a QThread    -> the QMessageBox was constructed on "Dummy-1", not the GUI thread
#
# The first is the cascade: `_tick` runs at 30 Hz, so a slot that raises every tick asks for a
# modal every 33 ms, each one blocking on exec() while the timer keeps firing. One dialog at a
# time; every repeat while it is open is logged instead.
#
# The third is the #224 defect class — a top-level QWidget built off the GUI thread is undefined
# behaviour in Qt, and the handler that exists to report a crash must not be the thing that causes
# one. Off the main thread the report is LOG-ONLY.
# A FLAG, NOT A LOCK. A `threading.Lock` here reads like the careful choice and is the dangerous
# one: the dialog is only ever shown on the main thread, and `exec()` spins a nested event loop on
# that same thread, so a re-entrant hook would try to re-acquire a lock it already holds and HANG.
# (Proven while testing this: the injection that removes the guard below — leaving the acquire —
# DEADLOCKED the suite rather than failing it.) The flag is only ever read and written on the GUI
# thread, which is exactly where re-entrancy happens, so it needs no synchronisation at all.
_REPORT_OPEN = False              # True for exactly as long as a report dialog is on screen
_REPORTED: set[tuple] = set()     # signatures already shown once (see _report_signature)


def _report_signature(exc_type, tb) -> tuple:
    """What makes two failures THE SAME failure for reporting: the exception class and the
    innermost frame it came from. Not the message — a per-tick error whose text carries a timestamp
    or a lap id is the same bug, and would otherwise defeat the suppression it most needs."""
    frame = ("", 0)
    while tb is not None:
        frame = (tb.tb_frame.f_code.co_filename, tb.tb_lineno)
        tb = tb.tb_next
    return (exc_type, frame)


def _report_is_showable(exc_type=None, tb=None) -> str | None:
    """None when a dialog may be shown, else the one-line reason it may not (for the log).

    Three refusals, in the order they can occur:

      * NOT THE GUI THREAD — a top-level QWidget built off it is undefined behaviour in Qt (the
        #224 defect class). Measured before this existed: the hook fired on a QThread built its
        QMessageBox on "Dummy-1".
      * A REPORT IS ALREADY OPEN — `exec()` spins a nested event loop, so the 30 Hz `_tick` keeps
        firing while the dialog is up; a slot raising on every tick re-enters this hook every
        33 ms and stacks a modal each time, with the app unusable behind them.
      * ALREADY REPORTED — the same class from the same line, after the user closed the first
        dialog. The second one tells them nothing the first did not, and a persistently-raising
        tick would otherwise put the user in an unclosable loop of identical dialogs. It is logged
        every time; only the DIALOG is once."""
    if threading.current_thread() is not threading.main_thread():
        return f"off the GUI thread ({threading.current_thread().name})"
    if _REPORT_OPEN:
        return "a report dialog is already open"
    if exc_type is not None and _report_signature(exc_type, tb) in _REPORTED:
        return "this failure has already been reported once"
    return None


def _excepthook(exc_type, exc, tb):
    """Top-level sys.excepthook (installed by main() AFTER the QApplication exists): log the full
    traceback (stderr and the session log) AND, if a QApplication is running, surface it in a themed Report-a-problem
    dialog rather than silently dying. Without this, an unhandled exception in ANY signal handler (a
    start-line drag, a scrub tick, a menu action, the g-meter repaint) propagates to Qt's default
    handler, which on PySide6 prints to a stderr the user never sees and can silently kill the app
    with zero dialog and zero path to Report-a-problem.

    PySide6 caveat: exceptions raised inside a Qt slot are routed to sys.excepthook on modern PySide6
    (older versions swallowed them entirely); installing sys.excepthook is the correct, documented
    approach — so we do exactly that rather than over-engineering a per-slot wrapper.

    Defensive by construction: a handler that itself throws is worse than none, so the whole body is
    guarded — on any failure it falls back to the default excepthook. It does NOT sys.exit: a
    recoverable slot error should leave the app alive where it can."""
    try:
        # The traceback goes through `logging`, not straight to stderr: the root logger puts it on
        # stderr (the dev console trace, as before) AND in the session log (studio.logsetup), which
        # in a Finder-launched .app is the only one of the two that exists. With logging not
        # configured at all (a headless caller), the stdlib's last-resort handler still prints it,
        # traceback included, to stderr — so that case keeps its normal trace too.
        _log.error("unhandled exception", exc_info=(exc_type, exc, tb))
        app = QApplication.instance()
        if app is None:
            return  # pre-QApplication / headless: the stderr trace above is the correct behaviour
        refused = _report_is_showable(exc_type, tb)
        if refused is not None:
            # The trace is already on stderr (and through the logger); this line says why the user
            # did not also get a dialog, so a silent second failure is never mistaken for none.
            _log.warning("error report not shown (%s): %s: %s", refused, exc_type.__name__, exc)
            return
        global _REPORT_OPEN
        _REPORTED.add(_report_signature(exc_type, tb))
        _REPORT_OPEN = True
        try:
            _show_error_report(exc_type, exc, tb)
        finally:
            _REPORT_OPEN = False
    except Exception:  # noqa: BLE001 — a crashing excepthook is worse than none; degrade gracefully
        try:
            sys.__excepthook__(exc_type, exc, tb)
        except Exception:  # noqa: BLE001 — last resort: never let the handler itself propagate
            pass


def _thread_excepthook(args):
    """`threading.excepthook`: route a stdlib thread's unhandled exception to the SAME reporter.

    Measured: without this, a raise inside a `threading.Thread` reaches `sys.excepthook` NOT AT ALL
    — Python routes it here, and the default implementation prints to stderr and returns. The app
    runs two such threads inside the video export (the frame pump and the watchdog), and the
    watchdog dying silently takes the export TIMEOUT with it: the export then has no upper bound
    and nothing anywhere says so.

    `_excepthook` refuses to build a dialog off the GUI thread (see `_report_is_showable`), so what
    this buys is the log line and one place to change the policy — not a modal from a worker."""
    if args.exc_type is SystemExit:
        return
    _excepthook(args.exc_type, args.exc_value, args.exc_traceback)


def _qt_message_handler(mode, context, message):
    """Route Qt's own C++ warnings through `logging` instead of a stderr nobody reads.

    Qt prints its diagnostics (a null pixmap, a layout complaint, "QObject::setParent: Cannot set
    parent, new parent is in a different thread" — the signature of §3.1's defect) straight to
    stderr. In a frozen .app there is no terminal attached to read, so those messages went nowhere
    at all. They are now records like any other, at a level that matches Qt's own."""
    level = {
        QtMsgType.QtDebugMsg: logging.DEBUG,
        QtMsgType.QtInfoMsg: logging.INFO,
        QtMsgType.QtWarningMsg: logging.WARNING,
        QtMsgType.QtCriticalMsg: logging.ERROR,
        QtMsgType.QtFatalMsg: logging.CRITICAL,
    }.get(mode, logging.WARNING)
    where = f" ({context.file}:{context.line})" if context is not None and context.file else ""
    _log.log(level, "Qt: %s%s", message, where)


def install_excepthook():
    """Install the top-level exception handlers + the Qt message handler. Called from main() AFTER
    the QApplication exists so a running app surfaces the themed dialog; a headless/CLI failure (no
    QApplication) still prints a normal stderr traceback via the default hook.

    THREE hooks, because an app has three ways to fail unheard: `sys.excepthook` (the main thread
    and Qt slots), `threading.excepthook` (the export's plain threads — measured as reaching
    nothing at all before this), and `qInstallMessageHandler` (Qt's own C++ warnings).

    All three report through `logging`, which `logsetup.configure` points at stderr (the dev
    console, in the format it always had) AND a rotating session log under app-support — the half
    a Finder-launched .app, whose stderr is /dev/null, actually keeps. The file half is best
    effort: an app-support dir it cannot write leaves stderr alone and says so there, once,
    rather than being one more thing that fails silently (§7.5)."""
    logsetup.configure()
    sys.excepthook = _excepthook
    threading.excepthook = _thread_excepthook
    qInstallMessageHandler(_qt_message_handler)


# WHAT SEPARATES A GREYED MENU ITEM FROM THE REASON IT IS GREYED — and why the reason is in the
# item's TEXT at all rather than in the `setToolTip` it used to live in.
#
# This window's menu bar is the NATIVE macOS one. Measured on the real screen (cocoa, Built-in
# Retina Display 1512x982 @2x, a live QScreen.grabWindow): `menuBar().isNativeMenuBar()` is True
# and the bar's in-window height is 0 px — the rows the user pulls down are NSMenuItems outside
# the window, so QMenu's own tooltip handler never runs for them. That handler is switched off
# anyway: all eight of this app's menus report `toolTipsVisible() == False`, and a live ToolTip
# event on a real popup showed nothing at False and the full sentence at True. So an explanation
# on a menu action's tooltip is read by NOBODY, and 20 of the items disabled on the welcome screen
# were explaining themselves exactly there. The item text is the only surface they have.
MENU_REASON_SEP = " — "


def reason_head(reason: str) -> str:
    """The CONDITION half of a gate reason: everything before the em dash that introduces the way
    out, lower-cased at the first letter so it reads as a continuation of the item it is appended
    to — "Save as track… — needs a complete lap and a GPS position".

    ONE STRING, TWO LENGTHS. A menu item can only afford the condition (the longest of these
    measures 372 px in the menu font, well inside a normal pull-down); the whole sentence, remedy
    included, stays on the tooltip, which IS reachable on the ⌘K palette's row. Deriving one from
    the other is what stops a short label and a long sentence disagreeing about the same gate.
    An acronym keeps its case ("GPS quality…"), which tests/test_app_chrome.py pins."""
    head = reason.split(MENU_REASON_SEP)[0].strip().rstrip(".:")
    if not head or head[:2].isupper():
        return head
    return head[0].lower() + head[1:]


class _ShortcutGate(QShortcut):
    """A gated action's key, held while the action is OFF: it re-gates at key-press time, and
    says why when the gate stays shut.

    A gated QAction's enabled state is a CACHE of `_gate_action`'s verdict, refreshed by its menu's
    sync. What the verdict reads can change without telling anyone — the Lap race gates on the map
    being on screen, which a maximise, an Esc, video focus or the window's first layout all change
    — and Qt drops a DISABLED action's shortcut from matching, so its key did nothing and said
    nothing (QA EVAL-1 / REG-1: after every load R stayed dead until the View menu was opened
    once). Rather than sync from every place that can move the map, the key itself asks: this
    shortcut carries the action's key and is enabled exactly while the action is not (never both,
    or Qt calls the key ambiguous and runs neither). Pressed, it runs the action's own menu sync —
    the function the menu and the ⌘K palette run when they open — then triggers the action if the
    gate opened, or puts the gate's reason in the status bar if it did not."""

    def __init__(self, window: QMainWindow, action, sync: Callable[[], None]):
        super().__init__(action.shortcut(), window)
        self._window = window
        self._action = action
        self._sync = sync
        self._said = ""
        self.activated.connect(self._pressed)
        action.changed.connect(self._follow)
        self._follow()

    def _follow(self) -> None:
        self.setEnabled(not self._action.isEnabled())

    def _pressed(self) -> None:
        self._sync()
        bar = self._window.statusBar()
        if self._action.isEnabled():
            if bar.currentMessage() == self._said:
                bar.clearMessage()      # the refusal it showed a moment ago is no longer true
            self._action.trigger()
        else:
            self._said = gate_refusal(self._action)
            bar.showMessage(self._said, STATUS_MS)


class _RaceButtonBinding(QObject):
    """Makes the map toolbar's "Lap race" button (`CentralView.race_btn`) ONE control with View ▸
    Lap race: a click triggers the action (so R, the menu, ⌘K and the button run one handler), and
    the button mirrors the action's check, enabled state and tooltip — the feature tooltip naming
    R when it can run, the gate's whole reason when it cannot (`_gate_action`). A QPushButton
    cannot take a QAction (only a QToolButton can, and the toolbar's controls are QPushButtons in
    the theme's control style), hence this small mirror.

    The action's enabled state is a CACHE of its gate, which reads whether the map is on screen
    (see `_ShortcutGate`). A button sitting greyed with "The map is not on screen" over a map that
    is plainly back would be that cache made visible, so the gate is re-read whenever the map's
    geometry or visibility changes — a maximize, its restore, video focus, the first layout.

    A child of the button: it and its connections go with the view on a reload."""

    def __init__(self, action, button, watch: QWidget, sync: Callable[[], None]):
        super().__init__(button)
        self._action, self._button, self._sync = action, button, sync
        action.changed.connect(self.mirror)
        button.clicked.connect(self._clicked)
        watch.installEventFilter(self)
        self.mirror()

    def _clicked(self) -> None:
        self._action.trigger()
        self.mirror()            # a refused start leaves the action unchecked: so is the button

    def mirror(self) -> None:
        a, b = self._action, self._button
        b.setEnabled(a.isEnabled())
        b.setToolTip(a.toolTip())
        b.setChecked(a.isChecked())

    def eventFilter(self, obj, event):
        # Resize and Show only: the map coming BACK is what a stale gate gets wrong (its leaving
        # ends any race, and that syncs). Not Hide, which a view being torn down also sends — a
        # sync from there reads a half-destroyed view.
        if event.type() in (QEvent.Resize, QEvent.Show):
            self._sync()
        return False


def gate_refusal(action) -> str:
    """What the status bar says when a shut gate's command is asked for: its name and the gate's
    whole sentence (`_gate_action` keeps it on the tooltip) — "Lap race: the map is not on screen
    — …". An acronym keeps its case, as in `reason_head`."""
    name = action.property("featureText") or action.text()
    reason = action.toolTip()
    if not reason[:2].isupper():
        reason = reason[:1].lower() + reason[1:]
    return f"{name}: {reason}"


class StudioWindow(QMainWindow):
    # Emitted after every load settles (on the UI thread, after _on_session_loaded /
    # _on_load_failed have run) — a clean way for tests/smoke to wait for the now-async load.
    loadFinished = Signal()

    # Edit ▸ Revert, in its two truthful spellings (chosen per session in _sync_edit_menu): the
    # loader auto-fits a start line on an unknown track, but places the DETECTED TRACK's own
    # registered line when it knows the circuit, and "auto-fitted" would misname that one.
    _REVERT_FITTED_LABEL = "Revert start/finish line to auto-fitted"
    _REVERT_TRACK_LABEL = "Revert start/finish line to the track's line"

    # WHY each of the window's own gated items is off. Same shape as the export cluster's reasons
    # (export_controller): the CONDITION first — that clause is what the menu item shows, see
    # `reason_head` — then the way out. These seven were the items that said NOTHING at all when
    # greyed: they carried their FEATURE description in a tooltip nobody can read, which on a
    # disabled row is worse than silence (it describes something you cannot have and never says
    # why). A silent refusal is the defect class this app exists to refuse.
    _NO_SESSION_STATS_REASON = ("Open a recording first — the statistics dashboard is this "
                                "session's own: pace, peaks, grip and the per-lap table.")
    _NO_MAP_RACE_REASON = ("The map is not on screen — the race runs on the track map: restore the "
                           "grid (Esc) and run it again.")
    _NO_SESSION_RACE_REASON = ("Open a recording first — the race lines up that session's own "
                               "clean laps.")
    _NO_RACE_FOLLOW_REASON = ("No Lap race is running — Follow zooms the map on the race's field: "
                              "start one with R, then follow it.")
    _RACE_FOLLOW_PREF = "race_follow"
    _race_follow = False        # until __init__ reads the pref (a window built piecemeal in tests)
    _NO_SESSION_EXCLUDED_REASON = ("Open a recording first — the ⊘ excluded strip sits under a "
                                   "loaded session's lap table.")
    _NO_SESSION_REFERENCE_REASON = ("Open a recording first — a reference is something the "
                                    "session you are analysing gets compared against.")
    _NO_SESSION_COACHING_REASON = ("Open a recording first — the ranking is over your own laps.")
    _NO_REFERENCE_REASON = ("No reference recording is loaded — use Coaching ▸ Load reference "
                            "recording… to pick one, and this clears it again.")
    _NO_PREVIOUS_PB_REASON = ("No new personal best in this session — this loads the recording a "
                              "new PB beat, so it is offered on the session that set one.")
    _REFERENCE_WITHOUT_VIDEO_REASON = ("The loaded reference has no footage to play — it came in "
                                       "as data only, so there is no second video to put beside "
                                       "this one.")
    _NOTHING_TO_UNDO_REASON = ("Nothing to undo — no start/finish or sector line has been dragged "
                               "in this session yet.")
    _NO_SESSION_TIMING_REASON = ("Open a recording first — there are no timing lines to edit yet.")
    _NOTHING_TO_REVERT_REASON = ("The line is already where this recording opened it — nothing "
                                 "has moved it since.")
    _WHOLE_RECORDING_LOADED_REASON = ("This recording is already loaded in full — there are no "
                                      "further chapters to chain onto it.")
    _NO_SESSION_CHAPTERS_REASON = ("Open a recording first — this chains the sibling chapters of "
                                   "a recording you already have open.")

    def __init__(self, paths: list[str], full: bool = False, demo_unavailable: bool = False):
        super().__init__()
        self.resize(1440, 900)  # the built-in default; main() restores the user's own before show
        # "Drop a GoPro, get your laps": files dropped on the window load through the guarded path.
        self.setAcceptDrops(True)
        # The one session-scoped central view, swapped in fresh per load; None until first load.
        self.view = None
        # Async-load bookkeeping: a monotonically increasing token stamps each _load; the completion
        # slots ignore any worker result whose token is stale (a newer _load superseded it). All
        # in-flight workers are held in a set so no QThread is GC'd mid-run (a superseded worker keeps
        # running to completion, then drops itself out); _load_worker is the current one. The set is
        # ALSO what closeEvent drains, so every worker with a life of its own belongs in it — the
        # demo fetch and the video export included, whatever the attribute is called.
        self._load_token = 0
        self._load_worker = None
        self._load_workers = set()
        self._pending_load = None  # single-flight: the latest queued (token, paths) while a load runs
        # Deferred loading placeholder (LOAD_PLACEHOLDER_MS): the token of the load still waiting for
        # a result, plus the single-shot timer that installs the card if it is still waiting.
        self._loading_token = None
        self._placeholder_timer = None
        # The in-flight demo-clip fetch (the welcome's demo button), which reaches the network and
        # so runs off the UI thread like every other multi-second load. None when nothing fetches.
        self._demo_worker = None
        # A demo click that came while a CANCELLED fetch was still removing its partial file: run
        # once that worker has finished (_on_demo_worker_finished), never refused as "still
        # fetching" a moment after the window said "cancelled".
        self._demo_retry = False
        # The token of the fetch the card's Cancel stopped, so its late result can be told apart
        # from a superseded one (_on_demo_resolved).
        self._demo_cancelled_token = None
        # The ONE untimed status-bar line describing the loaded session (see _session_notice): the
        # multi-drop warning carried through the load that started it, whether a sidecar restore was
        # rejected, whether the saved lines could not even be READ, whether the track database is
        # unreadable, and the last notice actually put on the bar (so a stale one can be retracted).
        self._drop_notice = None
        self._open_plan = None   # a multi-item open still choosing what to open (_open_recordings)
        self._pending_notice = None  # (token, notice) a load says only once it lands (_load)
        self._timing_restore_failed = False
        self._timing_restore_unreadable = False
        self._tracks_unreadable = False
        self._library_unreadable = False
        self._lines_carried_from: str | None = None
        self._notice = None
        # The loading card currently installed (see _show_loading_placeholder) and its two labels,
        # so a long UI-thread stage can NAME itself on the card that is already on screen instead of
        # freezing under a headline that stopped being true (see _announce_stage).
        self._loading_card = None
        self._loading_headline = None
        # Reference (cross-recording compare) load bookkeeping — the reference Session.load is the SAME
        # ~1.4–4 s synchronous compute as the primary open, so it too runs on a SessionLoadWorker (a
        # freeze here was the worst kind: it hit the moat "race a friend's GoPro" path). Its own token
        # supersedes/ignores a stale reference result, and it is SINGLE-FLIGHT against itself: a second
        # pick is queued rather than run alongside the first (see _start_reference_load).
        #
        # It is NOT serialized against the PRIMARY load, and this comment used to say it was. The two
        # are independent reads with independent tokens, so a reference genuinely can land while a
        # reload's card is up — which is why _apply_reference_change is view-guarded rather than
        # assuming a view is on screen.
        self._ref_load_token = 0
        self._ref_load_worker = None
        self._pending_reference_load = None  # the latest QUEUED (token, paths) while one is running
        # The reference load "Compare with your previous PB" started, by token: when THAT load is
        # adopted, the compare opens on the two best laps (_compare_with_previous_pb). Any other
        # reference pick bumps the token past it, and so cancels the compare with the load.
        self._pb_compare_token = None
        # (token, session) of the latest reference pick: the session it was asked FOR. A result
        # lands only on that session (_drop_orphaned_reference) — and one that lands while a
        # primary load is in flight waits for it to settle (_held_reference) rather than guess.
        self._ref_asked = None
        self._held_reference = None
        self._ref_hold_open = False   # a landed primary still building its view (_on_session_loaded)
        self._tick_timer = None  # created on the first _build_ui; reused across reloads (window-owned)
        # Persisted lap-panel state, loaded from prefs so the choices survive a relaunch and
        # passed into each fresh CentralView: the active tab (Laps/Corners/Stats/Coaching), the
        # grid-splitter sizes (None until the user drags one), and the excluded-strip choice
        # (the strip lives inside the Laps page). Each is guarded to a safe value inside prefs.
        self._lap_panel_tab = prefs.lap_panel_tab()
        self._grid_sizes = prefs.grid_sizes()
        self._excluded_visible = prefs.excluded_visible()
        # View ▸ Follow the race: the Lap race's map follows the field. Off unless chosen; a bool
        # or nothing (a corrupt value never turns it on).
        self._race_follow = prefs.get(self._RACE_FOLLOW_PREF, False) is True
        # The loaded recording's marks (derived + hand-authored, merged) — rebuilt per load by
        # _refresh_marks and read by the jump keys and the row actions. Empty before the first load
        # so the keys are no-ops rather than AttributeErrors on the welcome screen.
        self._marks: list[dict] = []
        # Speed display unit (km/h default), loaded from the persisted prefs so the choice survives
        # a relaunch; passed into each fresh CentralView + the video/coaching exports.
        self._speed_unit = prefs.speed_unit()
        # Colour-blind-safe semantic palette (default off = the original red/green cues). Applied to
        # the global theme palette selector at startup so every surface built below (and the View-
        # menu checkmark) reflects the persisted choice; the toggle lives in View ▸ Accessibility.
        self._colorblind = prefs.colorblind_palette()
        theme.set_palette(theme.PALETTE_COLORBLIND if self._colorblind else theme.PALETTE_STANDARD)
        # Motion (studio/motion.py): the system's Reduce Motion read once, then the user's own
        # View ▸ Reduce motion choice over it (None = never chosen = follow the system).
        motion.probe_system()
        motion.set_reduce_pref(prefs.reduce_motion())
        # Every "this leaves the app" flow lives on its own controller (§7.1) — the same shape as
        # CentralView's scrub/compare controllers. Built BEFORE _build_menu, which wires the File ▸
        # Export actions straight to its methods. STATUS_MS is passed rather than imported back:
        # this module imports the controller, so the controller must not import this one.
        self.exports = ExportController(self, STATUS_MS)
        # What pacer REMEMBERS — the library index + its PB moment, the session records, the focus
        # list, the saved-track manager, Open Recent — lives on its own controller too (§7.1), and
        # for the same ordering reason: _build_menu wires File ▸ Library…, Open Recent and Session
        # record… straight to it. Two facts it writes stay HELD HERE, because the window reads them:
        # whether the last library write failed (a `_session_notice` clause) and the PB card on
        # screen (a child overlay of this window). Both were created lazily before and still read
        # through a getattr default, so declaring them changes nothing a user can see.
        self._library_unwritable = False
        self._pb_toast = None
        self.library_ctl = LibraryController(self, STATUS_MS)
        self.library_ctl.on_library_closed = self._refresh_welcome
        self._build_menu()
        self._build_shortcuts()
        # MATERIALISE THE STATUS BAR NOW, not on the first message. QMainWindow.statusBar() CREATES
        # the bar, so on a cold launch findChildren(QStatusBar) was empty and the very first
        # showMessage() grew a 22 px bar under the welcome state — moving its centred drop zone
        # 11 px up and repainting 16,604 px, at the moment the app is telling the user something
        # (QA D4-10). The welcome state also had no persistent place for a message at all.
        self.statusBar()
        # The command line is a door like the others, so it goes through the same one: a folder is
        # opened as the files inside it, its paths are grouped by recording, put in chapter order
        # once each, and when they span several items the first that opens is opened and the rest
        # named, as a drop does. Handed over verbatim,
        # `-- GX020067.MP4 GX010067.MP4` chained chapter 2 first (18 laps for 19) and overwrote the
        # owner's library row with it (QA NEW-2). What it does NOT do unasked is chain the chapters
        # on disk: one explicit path loads that chapter, and --full chains its siblings.
        # Launched with no recording -> the welcome empty state rather than a blank/auto-demo window.
        if paths:
            # Every path typed is one the user NAMED; a folder's contents are not.
            self._open_recordings(paths, whole=full,
                                  named={p for p in paths if not os.path.isdir(p)})
        elif demo_unavailable:
            # `--demo` was requested but the demo couldn't be resolved (no env var, no cache, and
            # the download failed — offline, or not the pinned file): show the welcome state
            # with an honest message rather than silently launching the lapless bundled sample
            # (which reads as a broken app).
            self._show_welcome(error=DEMO_UNAVAILABLE_MESSAGE)
        else:
            self._show_welcome()

    # ----------------------------------------------------------- drag-and-drop / welcome
    @staticmethod
    def _dropped_mp4s(mime) -> list[str]:
        """The local .mp4 paths in a drag's mime data, IN DROP ORDER; [] if the drag carries no MP4
        file URLs.

        A dropped FOLDER is expanded one level to the .MP4 files directly inside it
        (`chapters.folder_mp4s`). A GoPro card hands the user a folder of chapters, and the welcome
        copy invites "a GoPro recording" — yet dropping that folder was a total silent no-op: the
        filter returned [], so dragEnterEvent never accepted the drag and dropEvent never ran (QA
        L10-10). A folder with no .MP4s inside still yields [] and is still refused — the drag
        cursor saying no is the correct answer there; the command line, which has no cursor, names
        it instead (`_open_recordings`).

        Order is preserved deliberately: _open_recordings opens the FIRST item dropped that can be
        opened, and sorting here silently made that the ALPHABETICALLY first instead (QA L10-02).
        Nothing downstream needs a sorted list — chapters.group_into_recordings orders each recording's
        chapters by chapter index, and _open_recordings re-orders the merged set again. The entries
        WITHIN one expanded folder are sorted, because os.listdir order is arbitrary and the user
        dropped no order for them.
        """
        if not mime.hasUrls():
            return []
        out: list[str] = []
        for url in mime.urls():
            p = url.toLocalFile()
            if not p:
                continue
            if os.path.isdir(p):
                out += chapters.folder_mp4s(p)  # the command line expands a folder the same way
            elif p.lower().endswith(".mp4"):
                out.append(p)
        return out

    def dragEnterEvent(self, event):
        """Accept a drag only if it carries at least one .mp4 (so the cursor shows it's droppable),
        and LIGHT THE DROP ZONE UP while it is over the window."""
        if self._dropped_mp4s(event.mimeData()):
            event.acceptProposedAction()
            self._set_dragover(True)

    def dragLeaveEvent(self, event):
        """The drag left the window (or was cancelled): put the drop zone back. Without this the
        highlight would be permanent, which is worse than none at all."""
        self._set_dragover(False)
        super().dragLeaveEvent(event)

    def _set_dragover(self, on: bool):
        """Reflect "a droppable file is over this window" on the welcome state's dashed zone.

        MEASURED, THIS WAS DECORATION. `overlays.WelcomeView` states the intent — "the centred
        content sits inside a dashed-border DROP ZONE ... so the drag-and-drop affordance is
        VISIBLE" — and across seven payloads at two cursor positions a drag over the window changed
        **0 pixels** of the 1440x900 composite (QA D4-03): the zone was visible only BEFORE the
        drag, and it was not the target either.

        Whatever the cursor position, because the WHOLE WINDOW is the drop target (dropEvent is the
        window's) — a file accepted 400 px outside the dashed rect is still going to load, so
        highlighting only on hover over the rect would advertise a target that isn't the real one.

        `setProperty` ALONE DOES NOT REPAINT under QSS: Qt resolves a widget's rules once and
        caches them, so a dynamic property in a selector needs an explicit unpolish/polish to force
        re-evaluation. This is the seventh place in this campaign where a stylesheet could silently
        miss a widget, so the pair is not optional — and the rule is proven from the WINDOW
        composite, never from `drop_zone.grab()` (a child grab reads the colour back out of the
        palette and reports success when nothing composited).

        Guarded on the welcome state being what's on screen: a drag over a LOADED session has no
        zone to light, and that is not an error."""
        zone = getattr(self.centralWidget(), "drop_zone", None)
        if zone is None:
            return
        # "true" / property removed — never the string "false", so the stylesheet has exactly one
        # drag state to dress and tests/test_inline_styles.py can check that it exists.
        zone.setProperty("dragover", "true" if on else None)
        zone.style().unpolish(zone)
        zone.style().polish(zone)

    def dropEvent(self, event):
        """Load the dropped GoPro file(s) through the guarded _load path.

        Files are first GROUPED into distinct recordings (chapters.group_into_recordings — same
        folder + GoPro recording id NNNN = one recording). Dropping the chapters of ONE recording
        loads it exactly as before; dropping SEVERAL items must NOT fold them onto one clock (which
        fabricates bogus laps), so the first one that opens is opened and the notice names the rest
        (`_open_recordings`) — the user opens the others one at a time.

        A BACKGROUND BATCH-IMPORT QUEUE WAS MEASURED AND REFUSED, and this line used to call it "a
        noted follow-up": on the owner's four footage folders it would have imported one real
        recording and four files with no telemetry, to save two drop gestures on rows the second
        drop produces identically. The numbers are in `studio/docs/refused-2026-09.md` §7."""
        self._set_dragover(False)   # the drag is over either way; never leave the zone lit
        paths = self._dropped_mp4s(event.mimeData())
        if not paths:
            return
        event.acceptProposedAction()
        # The files dropped as themselves are NAMED; what a dropped folder held is not.
        self._open_recordings(paths, named={u.toLocalFile() for u in event.mimeData().urls()})

    def _open_recordings(self, paths: list[str], whole: bool = True,
                         remember_dir: str | None = None, named: set[str] | None = None):
        """Open the first of `paths` that CAN be opened, never merging unrelated recordings.

        THE ONE DOOR: a drop, File ▸ Open…, the welcome's Open a recording… and the command line all
        open through here. A FOLDER is expanded to the .MP4 files directly inside it on every door
        (`chapters.folder_mp4s`, the drop's rule): the command line used to refuse a folder the drop
        opened. One with none is kept, so the load names it. The paths are grouped into recordings
        in the order given; `whole` expands each to its full on-disk chapter set via
        discover_siblings (the command line passes it only with --full, because an explicit path
        there asks for exactly that chapter). Either way chapters load in chapter order, once each.

        SEVERAL ITEMS: the first one that opens is the one opened. It used to be the first one
        blindly — a junk file dropped before a good recording failed the drop and the recording was
        never tried, and over an open session the status line said "Dropped 2 recordings — opened
        recording 0002…" for 6 s while 0002 had FAILED (wave 42). Now:
          * the loader's own gate is asked of every item first (`ingest.load_refusals`: an 8-byte
            header read per file, and the opener's moov read, 0.4-5 ms, only on a real MP4) — a
            100-file drop of junk measured 24 ms for the whole drop call against 18 ms for two
            files — so a file the load would refuse at its gate is never loaded at all;
          * the rest are tried IN TURN on the load worker (`_on_load_failed_async` moves to the
            next on a failure, with no dialog in between), so no try blocks the UI thread;
          * what was opened is said only once it HAS loaded — the notice is carried through the
            load (`drop_notice`, QA L10-02) and there is no transient before it — with every other
            item set aside and why, in the skip sentences' words (`chapters.opened_notice`);
          * if none opens, one failure names each item and why (`chapters.none_opened_message`),
            and the session on screen (or the welcome) is left as it was.
        One item takes exactly the path it always took, failure dialog included.

        `remember_dir` (File ▸ Open…'s folder) is written to prefs only once the open succeeds
        (`_open_plan_loaded`): nothing is stored for an item that did not open.

        `named` holds the paths the user handed over AS THEMSELVES (the files dropped or typed, not
        what a folder held). Every other item that the loader's own telemetry gate proves is not a
        recording (`ingest.recording_carries_telemetry` == TELEMETRY_ABSENT — the base's
        recognition, kept exactly) is set aside SILENTLY: the app saves its exports beside the
        recording by default, so a footage folder ordinarily holds them, and a sentence about the
        app's own files on every open is noise (QA F3). A file the user named is named back, whatever
        it is. None (a caller that does not know) names nothing it need not — the base's silence."""
        # Absolute first: a relative command-line path is otherwise not recognised as a chapter of
        # the recording discover_siblings resolves, and the partial-recording predicate (and so
        # the notice and the verdict it gates) would read one chapter as the whole recording.
        given = []
        for p in (os.path.abspath(p) for p in paths):
            given += (chapters.folder_mp4s(p) or [p]) if os.path.isdir(p) else [p]
        groups = chapters.group_into_recordings(given)
        if not groups:
            return

        # UNION of the given chapters and the discovered siblings, ordered by chapter index and
        # de-duped, so neither an explicitly-given chapter nor an on-disk sibling is ever lost — and
        # dropping the two chapters of one recording loads exactly those two.
        def expand(group):
            return chapters.order_chapters(group + chapters.discover_siblings(group[0])) \
                if whole else list(group)

        if len(groups) == 1:   # one recording: no gate asked, its own load decides (unchanged)
            candidates = [chapters.OpenCandidate(tuple(expand(groups[0])))]
        else:
            named = {os.path.abspath(p) for p in named or ()}

            def quiet(group):
                return (not named.intersection(group)
                        and ingest.recording_carries_telemetry(group) == ingest.TELEMETRY_ABSENT)

            candidates = chapters.open_candidates(groups, expand, ingest.load_refusals, quiet)
        self._open_plan = SimpleNamespace(
            candidates=candidates, order=chapters.open_order(candidates), step=0, failed={},
            token=None, remember_dir=remember_dir)
        self._try_open_candidate(self._open_plan)

    def _try_open_candidate(self, plan):
        """Start the load of the plan's current candidate; the plan learns this load's token so
        only ITS result moves it on. What the open SAYS is decided when it lands
        (`_landed_notice`), from what loaded."""
        i = plan.order[plan.step]
        self._load(list(plan.candidates[i].paths))
        plan.token = getattr(self, "_load_token", None)  # guarded: bare-window harnesses

    def _open_plan_failed(self, token: int) -> str | None:
        """A load failed: if it was a try of the current multi-item open and another candidate is
        left, start that one and answer "" (handled: no dialog). Otherwise answer the one failure
        sentence for a multi-item open that opened nothing (None for a single item, whose own
        failure message is the right one), and drop the plan."""
        plan = getattr(self, "_open_plan", None)
        if plan is None or plan.token != token:
            return None
        cand = plan.candidates[plan.order[plan.step]]
        plan.failed[cand.paths] = cand.refused or chapters.ASIDE_FAILED
        if plan.step + 1 < len(plan.order):
            plan.step += 1
            self._try_open_candidate(plan)
            return ""
        self._open_plan = None
        if len(plan.candidates) < 2:
            return None
        return chapters.none_opened_message(plan.candidates, plan.failed)

    def _landed_notice(self, token: int, label: str) -> str | None:
        """The drop notice of the load `token`, which has just LANDED: for a multi-item open, which
        one opened — `label`, the loaded session's own (the window title's: a chapter the load
        skipped is not counted) — and every item set aside; else what `_load` was handed with that
        token. Nothing a load says is window state before this (`_load`)."""
        plan = getattr(self, "_open_plan", None)
        if plan is not None and plan.token == token:
            return chapters.opened_notice(plan.candidates, plan.order[plan.step], plan.failed,
                                          label=label)
        held = getattr(self, "_pending_notice", None)
        return held[1] if held is not None and held[0] == token else None

    def _open_plan_loaded(self, token: int):
        """A load succeeded and its view is up: if it was the current open's, that open is done —
        and only now is File ▸ Open…'s folder remembered."""
        plan = getattr(self, "_open_plan", None)
        if plan is None or plan.token != token:
            return
        self._open_plan = None
        if plan.remember_dir:
            prefs.set_last_dir(plan.remember_dir)

    def _show_welcome(self, error: str | None = None, error_path: str | None = None):
        """Install the no-recording welcome state (also the load-failure fallback).

        `error_path` is the OFFENDING FILE, passed separately rather than glued onto `error`: the
        view shows its basename and puts the absolute path on the tooltip (QA D2-09).

        THE SESSION-ONLY MENUS ARE RE-SYNCED HERE: the recovery paths arrive here FROM a loaded
        session, and left Session statistics, Opportunities and the reference picker enabled over
        a welcome screen (L1-06). Both syncs derive from live state, so calling them from every
        welcome path can never over-disable anything.

        THE LIST IS READ HERE, EVERY TIME (`_welcome_view`), so the screen a failed or cancelled
        load hands back lists the session just analysed at the top."""
        self._paths = getattr(self, "_paths", [])
        self.setWindowTitle(APP_NAME)
        # No session on screen any more: what was said about it for a few seconds goes with it —
        # its PB card AND a status-line confirmation ("lap card copied…"), which stayed over the
        # welcome (w19 QA). No caller puts its own words on the status line BEFORE this (a
        # cancel's "Load cancelled." comes after; a failure's words are the welcome's own), and a
        # welcome re-read over the welcome (`_refresh_welcome`) has no session to end.
        if not isinstance(self.centralWidget(), WelcomeView):
            self._end_session_transients()
        self._welcome_error = (error, error_path)
        self.setCentralWidget(self._welcome_view(error, error_path, parent=self))
        if getattr(self, "_full_action", None) is not None:
            # Through the gate, not a bare setEnabled: a welcome screen reached by a FAILED reload
            # would otherwise keep the clause the previous session left on this item.
            self._gate_action(self._full_action, False, self._NO_SESSION_CHAPTERS_REASON)
        self._sync_coaching_menu()
        self._sync_view_menu()

    def _welcome_view(self, error: str | None = None, error_path: str | None = None,
                      parent=None) -> WelcomeView:
        """The welcome state as it would be shown NOW — `_show_welcome` installs it, and the loading
        card measures an unshown one when it has no welcome frame to follow.

        THE DEMO IS ALWAYS OFFERED, AND ITS LABEL SAYS WHAT THE CLICK WILL DO. `demo_available()`
        is the offline half of the resolver (env var or cache — no network): "Open the demo
        (synthetic session)" when the clip is on this machine, "… · N MB download" when the click
        downloads it (LEFT-24). The app reaches the network only on that click, or `--demo`.

        THE RECENT SESSIONS are the Library's newest rows (`library.recent_rows`); a row reopens
        through `_load`, the call the Library window's double-click makes. Reading the index can
        never cost the welcome: any failure lists nothing, which is the first-visit screen."""
        cached = demo.demo_available()
        try:
            recent = library.recent_rows(library.load())
        except Exception:  # noqa: BLE001 — the list is additive; never break the first screen
            _log.warning("recent sessions unavailable", exc_info=True)
            recent = []
        has_library = getattr(self, "library_ctl", None) is not None
        view = WelcomeView(self._open_file, self._open_demo, error, error_path=error_path,
                           parent=parent, demo_label=DEMO_LABEL if cached else DEMO_GET_LABEL,
                           recent=recent, on_recent=lambda paths: self._load(paths),
                           on_library=(lambda: self.library_ctl.open_library())
                           if has_library else None)
        view.demo_btn.setToolTip(DEMO_OPEN_TIP if cached else demo_get_tip())
        return view

    def _refresh_welcome(self):
        """Read the welcome's list again if the welcome is what is on screen — called by
        `LibraryController.open_library` once the Library window closes, since Forget, Clear and
        Restore change the index from in there. The failure line on screen, if any, is kept."""
        if isinstance(self.centralWidget(), WelcomeView):
            self._show_welcome(*getattr(self, "_welcome_error", (None, None)))

    def _open_demo(self):
        """The welcome's demo button (overlays.DEMO_LABEL / DEMO_GET_LABEL): resolve the demo OFF
        the UI thread (env / cache / a one-time release download — see studio.demo), then load it.

        The resolve used to run inline in this slot, so a first run with no cache did a network
        fetch on the UI thread: the window froze with the welcome screen still painted, the button
        still enabled and undepressed, no cursor change and no message — nothing on screen said the
        click had been received (QA L10-03). It runs on a DemoResolveWorker now; the button says
        what it is doing, and the loading card comes up if the fetch is slow enough to need it.

        If it can't be resolved (offline / download failed), DON'T silently load the bundled sample
        clip — it has zero real laps, so the user would land in a blank-looking studio that reads as
        broken. Instead keep the welcome screen and say so honestly, so they can retry or open their
        own footage."""
        if self._demo_worker is not None and self._demo_worker.isRunning():
            if self._demo_worker.cancelled():
                # A Cancel's fetch, in the moment (demo._DEMO_POLL_S) it takes to remove its
                # partial file: start the new one as soon as it has, so the two never share it.
                self._demo_retry = True
                return
            # Already fetching — never start a second one. SAY so rather than swallowing the click,
            # so a silent no-op here can never read as a dead button (QA D2-13).
            self.statusBar().showMessage("Still fetching the demo clip…", STATUS_MS)
            return
        token = self._load_token
        self._set_demo_busy(True)
        self._arm_demo_placeholder(token)
        worker = DemoResolveWorker(self._load_token)
        self._demo_worker = worker
        self._load_workers.add(worker)  # hold it so the QThread isn't GC'd mid-fetch; drained on close
        worker.resolved.connect(self._on_demo_resolved)
        worker.finished.connect(lambda w=worker: self._on_demo_worker_finished(w))
        start_worker(worker)    # the GUI-thread gc.collect() every worker starts behind

    def _set_demo_busy(self, busy: bool):
        """Reflect an in-flight demo fetch on the welcome screen: the button says what it is doing
        and stops accepting clicks. This is the affordance the synchronous version had none of —
        and it is on screen for the whole fetch, not just after it. No-op once the welcome view has
        been replaced (the load it started is now the thing on screen)."""
        view = self.centralWidget()
        btn = getattr(view, "demo_btn", None)
        if btn is None:
            return
        btn.setEnabled(not busy)
        # BOTH labels are WelcomeView's, because that is where the button is sized to fit them —
        # the row used to re-centre on the click and slide the primary CTA 39 px (D4-06), and the
        # resting label was a second copy of a string the view already owns. The RESTING one is
        # the view's own (`demo_label`), not a constant: there are two since LEFT-24, and writing
        # the cached label back onto a fresh launch's download label would claim the clip is here.
        btn.setText(BUSY_DEMO_LABEL if busy else getattr(view, "demo_label", DEMO_LABEL))

    def _arm_demo_placeholder(self, token: int):
        """Install the loading card only if the demo fetch is still running LOAD_PLACEHOLDER_MS
        later — the same grace period a reload gets. A cached/env demo resolves in microseconds and
        goes straight into a real load, so the card would only ever be a flash there; a cold first
        run downloads a clip and genuinely needs it."""
        self._cancel_placeholder_timer()
        timer = QTimer(self)
        timer.setSingleShot(True)
        timer.timeout.connect(lambda: self._on_demo_placeholder_due(token))
        self._placeholder_timer = timer
        timer.start(LOAD_PLACEHOLDER_MS)

    def _on_demo_placeholder_due(self, token: int):
        """LOAD_PLACEHOLDER_MS elapsed with the demo fetch still running: say so on the card the
        load itself would use, so the wait reads as one continuous operation."""
        self._cancel_placeholder_timer()  # the fired single-shot is spent: release it, don't just drop it
        if self._demo_worker is not None and self._demo_worker.isRunning():
            # WITH ITS CANCEL. This is the same card, in the same place, for the same kind of wait
            # as a file load — and it shipped without the one control that card has, so the ONLY
            # multi-second wait in the app you could not back out of was the one that reaches the
            # network on a first run (QA D2-13).
            # The CARD says the whole sentence; the BUTTON behind it says "Fetching…" because it is
            # floored at the width of whatever it says (see overlays.BUSY_DEMO_LABEL).
            self._show_loading_placeholder([], title=DEMO_FETCH_TITLE,
                                           on_cancel=lambda: self._cancel_demo(token))

    def _cancel_demo(self, token: int):
        """Cancel on the demo card: STOP the download and hand the welcome screen back.

        It used to stop only the waiting: the worker ran the whole download anyway, so "Demo
        download cancelled." was not true, and closing the window then waited it out. The worker's
        cancel() ends the fetch part-way and removes its partial file (demo._try_download_demo);
        whatever it still emits is DROPPED by the token guard _on_demo_resolved applies to a
        superseded fetch. Ignores a stale click (the fetch already settled or was superseded)."""
        if token != self._load_token:
            return
        if self._demo_worker is not None:
            self._demo_worker.cancel()
        self._demo_cancelled_token = token
        self._load_token += 1        # the in-flight resolve is now stale and will be dropped
        self._cancel_placeholder_timer()
        self._show_welcome()
        self.statusBar().showMessage("Demo download cancelled.", STATUS_MS)

    def _on_demo_resolved(self, token: int, path):
        """The demo resolved (on the UI thread, via a queued signal): load it, or re-show the
        welcome state with an honest message. A result is DROPPED if a load started while the fetch
        was running (the user opened their own recording rather than waiting) — same token rule the
        session loads use."""
        self._cancel_placeholder_timer()
        if token != self._load_token:
            if (path is not None and token == getattr(self, "_demo_cancelled_token", None)
                    and isinstance(self.centralWidget(), WelcomeView)):
                # The download completed in the very moment of Cancel: the verified demo IS in the
                # cache now, so "cancelled" is no longer the whole truth. Say so, and rebuild the
                # welcome so its button says it opens the demo rather than downloads it.
                self._show_welcome()
                self.statusBar().showMessage(
                    "The demo finished downloading just before Cancel — it is ready to open.",
                    STATUS_MS)
            return  # superseded: something else is loading, don't yank the window to the demo
        self._set_demo_busy(False)
        if path is None:
            # A download that failed (offline, or not the pinned file) — the usual way here since
            # the button is offered on a fresh launch — or a clip that went away between the check
            # and the click. Say the true thing and come back to a welcome screen whose button,
            # now saying it downloads (DEMO_GET_LABEL), is the retry the message names.
            self._show_welcome(error=DEMO_UNAVAILABLE_MESSAGE)
            return
        self._load([path])

    def _on_demo_worker_finished(self, worker):
        """The demo fetch's QThread finished: drop it from the in-flight set (see _open_demo) and
        release it (see _release_worker)."""
        self._load_workers.discard(worker)
        if self._demo_worker is worker:
            self._demo_worker = None
        self._release_worker(worker)
        if getattr(self, "_demo_retry", False):
            self._demo_retry = False
            if isinstance(self.centralWidget(), WelcomeView):   # still where the click was made
                self._open_demo()

    # ------------------------------------------------------------------ loading
    def _load(self, paths: list[str], drop_notice: str | None = None):
        """Load (or reload) the session for `paths` OFF the UI thread, then (in _on_session_loaded)
        build a fresh CentralView and swap it in. The window keeps the load orchestration +
        `session`/`_paths`; each panel captures `session` at construction.

        `drop_notice` is a one-line fact about HOW this load was requested that must outlive the
        load rather than be overwritten by it — see _session_notice. It is HELD with this load's
        token and becomes the window's only when the load lands (`_landed_notice`); written ahead,
        a failed or cancelled load left a sentence about a recording that never opened over the
        session still on screen (wave 42 review). A load that lands without one clears it.

        Session.load is a ~1.4–4 s synchronous call, so it runs on a worker QThread: the placeholder
        shows immediately and the window stays responsive. SINGLE-FLIGHT: only ONE load runs at a
        time — a superseding _load (e.g. a second drag-drop) is QUEUED rather than run concurrently
        (no point loading two recordings at once, and serializing keeps the supersede ordering
        clean). It shows the placeholder, bumps the token, CANCELS the running read (its result is
        stale either way) and starts when that worker finishes; the older in-flight result is
        ignored by token (see the completion slots). Queued without the cancel, one damaged
        recording whose read ran for hours held every later open behind it."""
        print("studio: loading telemetry…", flush=True)
        # Chapter order, once each, whichever door handed the paths over: Open Recent and the
        # Library replay a stored row verbatim, and a row the command line stored before QA NEW-2
        # holds its chapters reversed. Session.load would chain them right anyway (its backstop);
        # doing it here too makes `_paths` — the row written back, the title, the Load-full
        # predicate — describe the session that actually loads.
        paths = chapters.load_order(list(paths))
        self._end_session_transients()
        # Bump the token: any in-flight worker started by a previous _load is now stale and its
        # result will be ignored when it finishes.
        self._load_token += 1
        token = self._load_token
        self._pending_notice = (token, drop_notice)
        self._loading_token = token  # cleared by whichever completion slot applies this result
        # Show the placeholder so the window isn't a black void during the load (the load no longer
        # blocks the event loop, so the placeholder also stays live/paintable throughout) — but not
        # OVER a working session until the load proves slow.
        self._arm_loading_placeholder(token, paths)
        # Single-flight: if a worker is already running, remember only the LATEST request and start
        # it when the current one finishes — no point running two loads at once, and queuing keeps
        # the supersede ordering clean. Its result is stale now, so stop its read rather than wait.
        if self._load_worker is not None and self._load_worker.isRunning():
            self._pending_load = (token, list(paths))
            self._load_worker.cancel()
            return
        self._start_load_worker(token, paths)

    def _end_session_transients(self):
        """Take down what was said, for a few seconds, about the session on screen: a load is
        starting (or the session is gone), and the words would otherwise sit over the next one.

        THE PB CARD lived on its own 6 s clock (`PBToast.AUTO_DISMISS_MS`) and was replaced only by
        the next card, so a recording opened inside those 6 s kept "Level with your personal best"
        over a different session — over a no-laps one too, measured on a synthetic season.
        THE STATUS LINE's transient confirmations (`STATUS_MS`: "lap card copied", an undo summary,
        "mark deleted") are about that session's actions too. The session NOTICE is left alone: it
        is untimed, it describes the session still on screen while the next one loads (until the
        loading card replaces that view and takes it down), and the load's end re-decides it
        (`_apply_session_notice`); a drop's notice is shown after this.
        Guarded getattrs: partial harnesses build the window without its controllers."""
        ctl = getattr(self, "library_ctl", None)
        if ctl is not None:
            ctl.clear_pb_card()
        bar = self.statusBar()
        said = bar.currentMessage()
        if said and said != getattr(self, "_notice", None):
            bar.clearMessage()

    def _arm_loading_placeholder(self, token: int, paths: list[str]):
        """Decide WHEN the "Loading telemetry…" card replaces what's on screen.

        FIRST load — immediately: there is nothing else to show (and _show_loading_placeholder is
        what brings the window up). RELOAD over a working session — only if the load is still
        running LOAD_PLACEHOLDER_MS later. The load is off-thread, so the loaded session stays fully
        usable meanwhile; blanking it the instant a reload starts meant a 0.36 s reload flashed the
        whole window to a control-less card, and a reload that failed in that window left the card
        up forever with the session unreachable (QA L10-01/L10-06)."""
        self._cancel_placeholder_timer()
        if self.view is None or self.centralWidget() is not self.view:
            self._show_loading_placeholder(paths, on_cancel=lambda: self._cancel_load(token))
            return
        timer = QTimer(self)
        timer.setSingleShot(True)
        timer.timeout.connect(lambda: self._on_placeholder_due(token, list(paths)))
        self._placeholder_timer = timer
        timer.start(LOAD_PLACEHOLDER_MS)

    def _on_placeholder_due(self, token: int, paths: list[str]):
        """LOAD_PLACEHOLDER_MS elapsed: install the loading card only if THIS load is still the
        current one and still waiting for its worker (a result that already landed cleared
        _loading_token, and a superseding _load bumped it)."""
        self._cancel_placeholder_timer()  # the fired single-shot is spent: release it, don't just drop it
        if token == self._load_token and self._loading_token == token:
            self._show_loading_placeholder(paths, on_cancel=lambda: self._cancel_load(token))

    def _cancel_placeholder_timer(self):
        """Release the pending loading-card timer, if any (a load settled, was superseded, its card
        has just been installed, or the window is closing).

        deleteLater(), not merely stop(): the timer is parented to the WINDOW, so one that is only
        stopped and dropped from the attribute stays a child of the window for as long as the window
        lives — one more dead QTimer per recording opened, for the whole session (QA W8-02 measured
        +1 per load across 30 in-window reloads, with no plateau). Deferred rather than immediate
        because the commonest caller is the timer's OWN timeout slot; Qt then destroys it once
        control is back in the event loop, after the signal has finished emitting."""
        timer = getattr(self, "_placeholder_timer", None)  # guarded: closeEvent runs in partial harnesses
        self._placeholder_timer = None
        if timer is not None:
            timer.stop()
            timer.deleteLater()

    def _release_worker(self, worker):
        """Drop the last reference to a FINISHED load / demo-fetch worker so its QThread is
        destroyed with the load that used it.

        WHOSE LIFETIME — this belongs to the worker's own `finished` signal and NOWHERE else. The
        two paths that abandon a load, the loading card's Cancel (_cancel_load) and a superseding
        _load, only ASK the worker to stop (`SessionLoadWorker.cancel`, honoured at the next GPS
        payload): run() still returns in its own time and its RESULT is discarded by the token
        guard. Releasing it from either of those would free a QThread that is still running —
        turning a benign leak into a crash. `finished` is emitted after run() has returned, so the
        only worker this can ever see is a stopped one.

        deleteLater(), not del: we are inside the emission of the very signal that called us, so the
        destruction is deferred to the next event-loop turn. Destroying the QThread is also what
        BREAKS the leak's cycle — `finished.connect(lambda w=worker: ...)` holds the worker inside a
        connection owned by the worker itself, a cycle that lives in Qt's C++ connection table where
        Python's gc can neither see nor break it (QA W8-02: +1 live SessionLoadWorker per recording
        opened, monotonic over 30 loads)."""
        worker.deleteLater()

    def _start_load_worker(self, token: int, paths: list[str]):
        """Spawn the single in-flight load worker for `token` (see _load's single-flight rule)."""
        worker = SessionLoadWorker(token, paths)
        self._load_worker = worker  # the current worker
        self._load_workers.add(worker)  # hold the in-flight worker so it isn't GC'd mid-load
        worker.loaded.connect(self._on_session_loaded)
        worker.failed.connect(self._on_load_failed_async)
        # On finish, drop the worker + launch any queued pending load (single-flight serialization).
        worker.finished.connect(lambda w=worker: self._on_worker_finished(w))
        # After a GUI-thread gc.collect(): the guard every worker starts behind
        # (`workers.start_worker`, pinned by tests/test_load_worker_gc.py).
        start_worker(worker)

    def _on_worker_finished(self, worker):
        """A load worker's QThread finished: drop it from the in-flight set and release it (see
        _release_worker), then (single-flight) start the most recent QUEUED load if one is pending
        and still current."""
        self._load_workers.discard(worker)
        if self._load_worker is worker:
            self._load_worker = None
        self._release_worker(worker)
        pending = self._pending_load
        if pending is not None:
            self._pending_load = None
            token, paths = pending
            if token == self._load_token:  # still the latest request — run it now
                self._start_load_worker(token, paths)

    def _drain_load_workers(self, deadline_s: float = 60.0,
                            grace_for: Callable[[Any], float] | None = None) -> list:
        """Let every in-flight worker held in `_load_workers` — the primary load, the reference load,
        the demo fetch and (since it too is a QThread that outlives its caller) the video export —
        finish before teardown, bounded so this can never hang on a stuck worker. Pump the event loop
        in short slices (so the workers' queued completion signals — incl. _on_worker_finished
        launching a still-pending load — can drain) and wait briefly per worker, giving up after
        `deadline_s` — or, with `grace_for`, giving up on EACH worker after its own `grace_for(w)`
        seconds (the quit's per-kind grace, `_quit_grace_s`). The token is bumped past every
        in-flight worker, so whatever they emit is ignored regardless. Returns the workers still
        running when it gave up (empty when all finished).

        This waits; it does not cancel. A render can take minutes, so closeEvent cancels that one
        FIRST and this joins the stopped thread."""
        app = QApplication.instance()
        start = time.monotonic()
        while True:
            running = [w for w in list(self._load_workers) if w.isRunning()]
            if not running:
                return []
            waited = time.monotonic() - start
            waiting = [w for w in running
                       if waited <= (grace_for(w) if grace_for is not None else deadline_s)]
            if not waiting:
                return running
            if app is not None:
                app.processEvents()
            for w in waiting:
                if w.isRunning():
                    w.wait(20)  # short slices, bounded by the deadline above (never an unbounded wait)

    # --------------------------------------------------- the window's own size and place
    def restore_window_geometry(self) -> None:
        """Open at the size and place the user left the window, and arm the save that puts it back
        there next time. ``main`` calls this on the real app's one window, BEFORE ``show`` — so the
        first frame is the user's own window, not the built-in default resized a beat later.

        DELIBERATELY NOT IN ``__init__``, AND NOT IN A ``showEvent``. Every harness in this repo
        builds a StudioWindow directly — the test suites, ``studio/dev/ui_capture.py``, ``_smoke``,
        the probes — and several of them do not divert the prefs seam, so a restore in the
        constructor would resize windows those suites measure at fixed sizes, and a save on their
        close would rewrite the developer's own prefs.json (the defect #521a0c4 fixed for the QA
        harness). Persistence belongs to the app's session, not to the class, so it is armed here
        and only here.

        (The first-showEvent rule the grid splitters follow is about CHILD splitters, whose restore
        is warped by min-size clamping before the widget has geometry. A top-level window takes
        setGeometry before show and keeps it — measured: constructed 1440x900, shown 1440x900.)"""
        self._persist_geometry = True
        try:
            stored = prefs.window_geometry()
            if stored is None:
                return
            screens = [(s.availableGeometry().x(), s.availableGeometry().y(),
                        s.availableGeometry().width(), s.availableGeometry().height())
                       for s in QApplication.screens()]
            fitted = _fit_window_to_screens(stored, screens)
            if fitted is not None:
                self.setGeometry(*fitted)
        except Exception:  # noqa: BLE001 — a stored size must never stop the app opening
            _log.warning("window geometry not restored", exc_info=True)

    def persist_window_geometry(self) -> None:
        """Remember where the window is, for the next launch. Stores ``normalGeometry`` — the frame
        the window has when it is neither full screen nor zoomed — so quitting from full screen
        (⌘⌃F, or the ⤢ video focus that puts the WINDOW into full screen) does not persist a
        screen-filling rect the user can never shrink back: measured, ``geometry()`` in full screen
        was the whole 800x800 display while ``normalGeometry()`` still read 1200x800.

        Called from ``closeEvent`` AND from ``QApplication.aboutToQuit`` (wired in ``main``), because
        those may be different paths: ``QApplication.quit()`` may deliver no close event (measured
        zero on an earlier Qt; PySide6 6.11.2 offscreen delivered one), so a save that lived only
        in ``closeEvent`` would keep nothing on a quit that ends that way. Writing the same
        rect twice is harmless. No-op unless ``restore_window_geometry`` armed it, and guarded end
        to end — remembering a window size must never be the reason quitting fails, and at
        ``aboutToQuit`` the C++ window may already be gone (RuntimeError, not OSError)."""
        if not getattr(self, "_persist_geometry", False):
            return
        try:
            rect = self.normalGeometry()
            if rect.width() <= 0 or rect.height() <= 0:
                return  # never shown, or already torn down — no real frame to remember
            prefs.set_window_geometry(rect.x(), rect.y(), rect.width(), rect.height())
        except Exception as exc:  # noqa: BLE001 — incl. a deleted C++ object at aboutToQuit
            _log.warning("could not persist the window geometry (%r)", exc)

    def closeEvent(self, event):
        """Drain every in-flight worker so a QThread isn't destroyed mid-run on window close (Qt
        would warn/crash). Uses the bounded drain so close can never hang on a stuck worker. Both
        tokens are bumped past any in-flight worker, so its result is ignored regardless."""
        # FIRST, while the window still has its real frame: the teardown below pumps the event loop
        # for as long as a worker takes to stop, and a rect read after that is a rect read from a
        # window that may already be on its way out.
        self.persist_window_geometry()
        view = getattr(self, "view", None)
        # ...and the grid layout a drag of the last 400 ms has not yet written (the view debounces
        # it): on main it was lost on every close that came that soon, since the timer never fired.
        if view is not None and hasattr(view, "flush_grid_save"):
            view.flush_grid_save()
        if view is not None and getattr(view, "is_racing", lambda: False)():
            view.end_lap_race()    # a closing window leaves no race (and no race state) behind
        self.stop_workers_for_quit()
        super().closeEvent(event)

    def stop_workers_for_quit(self) -> list:
        """Ask every worker to stop and wait for each its per-kind grace (`_quit_grace_s`); returns
        the ones still running after it (and remembers that it ran). The close's teardown, and also
        ``main``'s, after ``app.exec()``, as a backstop for a quit that delivered no close event
        (``QApplication.quit()`` may not send one). Everything a quit persists is written BEFORE this waits:
        closeEvent's geometry and grid-layout writes come first, every other store is written at
        the moment of the change, atomically (``_jsonstore``)."""
        self._quit_drained = True
        self._pending_load = None  # don't start a queued load during teardown
        self._pending_reference_load = None  # nor a queued reference load
        self._cancel_placeholder_timer()  # no loading card can appear mid-teardown
        # A video export is a QThread too, and until it joined the drained set it was the ONE worker
        # teardown ignored. Ask it to stop BEFORE the drain: the renderer checks the cancel flag once
        # per frame, so it lands in about a frame instead of holding the close for the minutes a full
        # render takes — and the drain below then joins it exactly like a load worker, so no running
        # QThread is destroyed. Cancelled, not abandoned: the worker drops its partial MP4 itself.
        # And the BATCH is stopped first, as the Cancel button stops it: cancelling the worker
        # alone ended the file in flight while the batch went on to start the next one on a
        # closing window (`ExportController.stop_for_close`).
        exports = getattr(self, "exports", None)
        if exports is not None:
            exports.stop_for_close()
        video_worker = getattr(self, "_video_worker", None)
        if video_worker is not None:
            video_worker.cancel()
        # Bump the load token past every in-flight worker so nothing that lands mid-teardown is
        # applied — in particular a demo fetch that resolves now must not kick off a whole new load
        # into a window that is closing (_on_demo_resolved drops it on the same token rule).
        self._load_token += 1
        # Bump the reference token past any in-flight reference worker too, so a reference load that
        # finishes mid-teardown is ignored (its set_reference_session apply is dropped by the token
        # guard) — matching how the primary load's token already supersedes any in-flight worker.
        self._ref_load_token += 1
        self._held_reference = None   # and one waiting for the primary is let go with it
        # Both results are now unwanted, so stop both reads at their next GPS payload rather than
        # wait them out: a read stuck on a damaged file held quit for the drain's full 60 s and then
        # destroyed the still-running QThread — an abort (exit 134) instead of a quit.
        for loader in (getattr(self, "_load_worker", None), getattr(self, "_ref_load_worker", None)):
            if loader is not None:
                loader.cancel()
        # ...and Library ▸ Update's read, for the same reason (its worker is in `_load_workers`, so
        # the drain below joins it). Closing the Library cancels it first; this is the backstop.
        library_ctl = getattr(self, "library_ctl", None)
        if library_ctl is not None:
            library_ctl.cancel_ideal_update()
        # ...and the demo download, which a slow or stalled first-run connection kept going for
        # the drain's full 60 s and then the same abort. Stopped, it removes its partial file.
        demo_worker = getattr(self, "_demo_worker", None)
        if demo_worker is not None:
            demo_worker.cancel()
        self._demo_retry = False     # and a click queued behind a Cancel never starts mid-teardown
        self._demo_cancelled_token = None   # nor does a late "finished downloading" rebuild a page
        # A worker still running now may hold the quit for its grace: take the window off the
        # screen at once — the user asked it to go away, and on main it sat there showing its
        # last state, saying nothing, for the drain's full minute. Hidden, not destroyed, and
        # never for longer than the grace: past it ``main`` ends the process.
        if any(w.isRunning() for w in list(self._load_workers)):
            self.hide()
        return self._drain_load_workers(grace_for=_quit_grace_s)

    def workers_left_at_quit(self) -> list:
        """``main``'s last question before it returns: which workers are still running? Runs the
        stop-and-wait first if no close event did (``QApplication.quit()`` may not send one) —
        and never a second time when one did: a second wait would double the quit's grace."""
        if not getattr(self, "_quit_drained", False):
            self.stop_workers_for_quit()
        return [w for w in list(self._load_workers) if w.isRunning()]

    def _on_session_loaded(self, token: int, paths: list[str], session):
        """Successful load completion (on the UI thread, via a queued signal): commit the session and
        build the UI. Ignores a STALE result — a newer _load superseded this one, so applying it
        would clobber the current (good) session. This is the EXACT former post-load body of _load."""
        if token != self._load_token:
            return  # superseded by a newer load; drop this result
        self._loading_token = None
        # ...but not settled for a reference result yet: the view build below can still roll the
        # commit back, and `_announce_stage` pumps events meanwhile, so a result arriving now is
        # held until `_settle_reference_pick` rather than judged against a half-committed session.
        self._ref_hold_open = True
        try:
            self._commit_loaded_session(token, paths, session)
        finally:
            # Whatever the commit raised (it still propagates), the load is over: a hold left open
            # here kept every later reference pick on "Loading reference…" until the next load.
            if self._ref_hold_open:
                self._settle_reference_pick(token)

    def _commit_loaded_session(self, token: int, paths: list[str], session):
        """`_on_session_loaded` past its staleness check: commit `session` and build its view.
        Split out so the caller can settle the reference hold whatever happens in here."""
        self._cancel_placeholder_timer()  # the result beat the card: never blank the window now
        # The OUTGOING session + the recording it belonged to, captured before they are replaced —
        # a re-open of the SAME recording hands its undo history forward (below), and a view build
        # that RAISES rolls the whole commit back (see _recover_from_build_failure).
        prev_commit = self._capture_load_commit()
        prev_session = prev_commit["session"]
        prev_sidecar = prev_commit["_sidecar_path"]
        self.session = session
        self._place_before_load = None   # a Cancel's snapshot of the outgoing view: spent
        # Commit _paths only after a successful load, so a failed reload leaves both self.session
        # and _paths pointing at the still-good recording (every _paths consumer stays in sync).
        self._paths = list(paths)
        n_ch = len(self.session.chapters) if self.session.chapters else 1
        _log.info("%d points, %d laps, %d chapter(s).", self.session.point_count(),
                  self.session.lap_count(), n_ch)

        # Restore the user's saved start/sector lines (written on a user edit, or by a carry below)
        # before the UI is built, so every panel is constructed against the restored segmentation.
        # Applied first so the segmentation is final before any notice below is decided.
        # Session.restore_saved_timing_lines is the SHARED seam (sidecar.load + the lat/lon apply):
        # a cross-recording reference restores through the very same call, so a recording pulled in
        # as a reference is segmented exactly as opening it would segment it (QA W9-01).
        self._sidecar_path = sidecar.sidecar_path(paths[0]) if paths else None
        self._timing_restore_failed = False
        self._timing_restore_unreadable = False
        restored = session.restore_saved_timing_lines(self._sidecar_path)
        if restored is True:
            _log.info("restored saved timing lines from %s", os.path.basename(self._sidecar_path))
        elif restored is False:  # the revert guard rejected them; the fitted lines still stand
            self._timing_restore_failed = True
        elif restored == sidecar.UNREADABLE:
            # The sidecar EXISTS and could not be used. Absent (restored is None) stays silent —
            # that is the ordinary case and a notice for it would be noise — but this one is the
            # user's own placed line being dropped, so it goes into the same untimed notice channel
            # the revert guard already uses, and into the session log beside the success line.
            # A newer Pacer's file is recorded as such (`sidecar.NEWER`, truthy like True), so the
            # notice says so instead of calling it damaged.
            self._timing_restore_unreadable = (sidecar.NEWER
                                               if sidecar.written_by_newer(self._sidecar_path)
                                               else True)
            _log.warning("could not read the saved timing lines in %s — keeping the fitted start "
                         "line", os.path.basename(self._sidecar_path))
        # None beside the file: a moved or copied recording whose lines stayed behind (wave 36).
        # Asked here, before this load's upsert points the Library row at the new folder.
        self._lines_carried_from = self._carry_lines_over(session, paths) if restored is None \
            else None
        # Whether the user's saved CIRCUITS are readable is a per-load fact too (the DB is read
        # during Session.load's track detection), cached here so _session_notice can be re-decided
        # on every timing edit without re-reading the file each time.
        self._tracks_unreadable = track_db.unreadable()
        if self._tracks_unreadable:
            _log.warning("%s", TRACKS_UNREADABLE_NOTICE)

        # Re-opening the SAME recording carries its timing-line undo history across the new Session.
        # Without this, File ▸ Open on the recording you had just mis-dragged greyed out the one
        # control that could take the mistake back — while the mis-drag was already in the sidecar
        # and had moved the session best by 4.2% (QA W3-01). Identity is the resolved sidecar path,
        # the same "is this the same recording" test the forget path uses. After the restore, so the
        # carried snapshots sit under the state actually on screen.
        if (prev_session is not None and self._sidecar_path is not None
                and prev_sidecar == self._sidecar_path):
            session.adopt_timing_history(prev_session)

        # The chapters that LOADED, not the ones asked for — see _loaded_label. Identical on every
        # clean load (the chapter map is exactly `paths`); it only differs when one was skipped.
        label = self._loaded_label()
        # Only now, with the session committed, does what this open SAYS become window state.
        self._drop_notice = self._landed_notice(token, label)
        self.setWindowTitle(f"{APP_NAME} — {label}" if label else APP_NAME)
        # NAME THE SECOND STAGE BEFORE IT BLOCKS. Session.load is off-thread as documented, but
        # everything below this line is not: building the CentralView costs 647-674 ms warm and
        # ~1.5 s cold, during which the UI thread is outside the event loop — the indeterminate bar
        # stops animating and Cancel, the card's only control, cannot be clicked (QA D4-01:
        # measured 1508.4 ms of a 3807.5 ms load, a 1528.6 ms gap between the bar's last paint and
        # the next paint of anything, 70.2% of the load blocked in total).
        #
        # This does NOT make the wait shorter. Qt widgets are main-thread-only, so moving
        # CentralView construction off the UI thread is not available at any price. What it fixes is
        # the wait being a LIE: the card said "Loading telemetry…" and froze under a headline that
        # had already stopped being true. Now it says which stage it is in, and the BusyCursor says
        # the freeze is the app working rather than the app hung.
        self._announce_stage("Building the session view…")
        QApplication.setOverrideCursor(Qt.BusyCursor)
        try:
            build_failure = self._build_ui_guarded("building the session view")
        finally:
            # After the swap, not before: setCentralWidget is the last thing in the blocked run.
            QApplication.restoreOverrideCursor()
        if build_failure is not None:
            self._recover_from_build_failure(build_failure, paths, prev_commit)
            # STILL EMITTED. Anything waiting on this load (the smoke gate, every test, a queued
            # follow-up) waits on loadFinished, and a load that ends in recovery has still ENDED.
            self.loadFinished.emit()
            self._settle_reference_pick(token)   # rolled back: a held reference finds its recording again
            return
        self._open_plan_loaded(token)
        self._save_carried_lines()   # beside the opened file, before the notice states the write
        # Record this recording in the local session library (see
        # LibraryController.update_library) and, if this session's best lap beats the track's
        # prior PB on verified timing, celebrate it.
        #
        # BEFORE the notice, not after, and that ordering is the fix: whether the library could be
        # written is one of the facts the notice states (§7.5), and a notice decided first is
        # necessarily silent about a failure that has not happened yet. Measured with a read-only
        # app-support dir — the clause was in `_session_notice()` and still not on the status bar,
        # because the only call that would have shown it had already run.
        moment = self.library_ctl.update_library(paths)
        # A recording's first open lands on its debrief, which states the PB itself: the card is
        # raised only when there is no debrief to carry it (replace, not add — PS-B1). Neither, and
        # the notice states where the session stands (`LibraryController.standing_notice`), so the
        # landing is decided BEFORE the notice.
        landed = self._land_on_debrief()
        if not landed and moment is not None:
            self.library_ctl.show_pb_moment(moment)
        self.library_ctl.leave_standing(said=landed or moment is not None)
        # One-line, non-fatal: on the status bar, and in the session log, which outlives the bar.
        notice = self._apply_session_notice()
        if notice:
            # The standing alone is news, not a warning: the log keeps WARNING for a problem.
            alone = notice == self.library_ctl.standing_notice()
            _log.log(logging.INFO if alone else logging.WARNING, "session notice: %s", notice)
        # AFTER the signal: everything waiting on this load hears it ended even if the adoption of
        # a held reference were to raise.
        self.loadFinished.emit()
        self._settle_reference_pick(token)   # landed: a reference held meanwhile now meets this recording

    def _carry_lines_over(self, session, paths: list[str]) -> str | None:
        """Apply the timing lines a moved or COPIED recording left beside where the Library last saw
        it, and return that sidecar's path; None when there is none, it cannot be read, or the
        revert guard rejects it (`Session.restore_saved_timing_lines`: the check every sidecar load
        makes), or the lines do not prove to be this recording's (`library.same_recording`). The sidecar beside the opened file always wins: this runs only without one. The
        old sidecar is only read; the lines are written beside the opened file once the view
        exists (`_save_carried_lines`), so the next launch needs no pointer.

        A RECORDING KEEPS ITS TIMING LINES WHEN IT IS MOVED OR COPIED (CTO ruling, wave 36; the
        owner can reverse it). The sidecar sits next to the MP4, so a Finder move of the MP4 alone
        reopened the demo circuit on its track line and an unknown circuit as provisional, its
        Library row re-measured unverified and its best gone from the PB chart."""
        found = self.library_ctl.sidecar_left_behind(paths)
        if found is None:
            return None
        left, row = found
        # THE SAME RECORDING, PROVEN (wave 36 re-review): over these lines this session must
        # measure what the row measured over them, on the same first-fix clock
        # (`library.same_recording`). Otherwise the lines go back and nothing is said.
        if not session.restore_timing_lines_if(
                left, lambda s: library.same_recording(row, s.library_entry(paths))):
            return None
        _log.info("carried the timing lines over from %s", left)
        return left

    def _save_carried_lines(self) -> None:
        """Write carried lines beside the opened file through the view's one sidecar writer; a
        refused write keeps them for this open and sets the unwritable notice (`_save_sidecar`)."""
        view = getattr(self, "view", None)
        if getattr(self, "_lines_carried_from", None) and view is not None:
            view._save_sidecar()

    def _forget_unread_sidecar(self) -> None:
        """A save since the load replaced the sidecar this load could not read (a newer one copied
        to its ``.bak`` first): its notice is no longer true. Kept on the WINDOW, with the other
        load-commit flags, not read off the view: a cancelled load, a failed reload or a build-
        failure restore rebuilds the view of the same recording, and the file stays written; a
        committed load of a recording sets the flag afresh (`_commit_loaded_session`)."""
        if getattr(getattr(self, "view", None), "sidecar_saved", False):
            self._timing_restore_unreadable = False

    def _forget_carried_lines(self) -> None:
        """The carry is said once: the first timing edit makes the lines the user's own here."""
        self._lines_carried_from = None

    def _land_on_debrief(self) -> bool:
        """Land a recording's FIRST open on its debrief (board review PS-B1, R10); True if it did.

        The loop this app was built around — load, see where the time went, pick one to three
        corners, next session, did they move? — had never run for its one real user: 0 focus items,
        because the panel reopened on his remembered tab (Laps), the verdict lived on tab 4, and
        promoting a corner was an extra click nobody made. So a recording the library had no row
        for opens on the Coaching page full-window (``CentralView.show_debrief``), with its PB
        standing, its one ranked total and top corners, and those corners already on the focus
        list where it has room (``LibraryController.pre_promote_focus``) — each one click from
        gone. A reload or a second chapter is not a first open and changes nothing. PART of a new
        recording is not one either — it decides no verdict and writes no row
        (``LibraryController.update_library``), so it is the whole recording's first load, Load
        full recording included, that lands here, once. The synthetic demo lands here on every
        open, keeping nothing (``LibraryController.update_library``, QA EVAL-2). No debrief when
        nothing is ranked: its page would be an empty state. None on degraded timing either (QA
        REG-2): no PB and no focus corner can come of it, so the notice says why instead
        (``LibraryController.degraded_notice``). Which load lands, and on what, is the controller's
        decision (``LibraryController.landing``); this shows it. Fully guarded — a landing must
        never break the load it ends."""
        view = getattr(self, "view", None)
        if not hasattr(view, "show_debrief"):
            return False
        try:
            landing = self.library_ctl.landing()
            if landing is None:
                return False
            promoted = landing.promoted
            view.show_debrief(landing.pb_line, promoted, landing.compare, saved=landing.saved)
        except Exception:  # noqa: BLE001 — see the docstring
            _log.warning("debrief not shown", exc_info=True)
            return False
        # The pre-fill is Pacer's default, made with no click: this line is what tells it apart
        # from the driver's own edits ("by hand") in the session log (FIRST-OPEN-LOOP-3).
        _log.info("first open %s: debrief shown; %s", self.library_ctl.gesture_subject(),
                  f"focus list pre-filled with {corner_list_text(promoted)} (Pacer's default)"
                  if promoted else "focus list left as it was (no default added)")
        return True

    def _announce_stage(self, headline: str) -> bool:
        """Rename the loading card's headline to the stage that is ABOUT to run, and force one
        synchronous paint so the new text is on screen before that stage blocks the UI thread.

        Returns whether there was a card to rename — False when the card was never installed (a
        reload fast enough to beat LOAD_PLACEHOLDER_MS keeps the live session on screen, and
        repainting a working window to say "building" would be a worse lie than saying nothing).

        The force-paint is the SAME trick `_show_loading_placeholder` ends with: without it the
        setText only queues a repaint that the very block it is announcing would then swallow, so
        the card would change its headline AFTER the stage it names had finished. Identity-checked
        against the current central widget, so a stale wrapper for a card `setCentralWidget` has
        already deleted can never be touched."""
        card = getattr(self, "_loading_card", None)
        headline_label = getattr(self, "_loading_headline", None)
        if card is None or headline_label is None or self.centralWidget() is not card:
            return False
        headline_label.setText(headline)
        app = QApplication.instance()
        if app is not None:
            app.processEvents()
        return True

    @staticmethod
    def _label_for(session, requested: list[str]) -> str:
        """`chapters.loaded_label` for a loaded `session` — the chapters it ACTUALLY HOLDS, falling
        back to the `requested` paths when it has no chapter map.

        (`_paths` deliberately keeps the full request — see _chapter_subset, which must NOT then
        offer "Load full recording" as a way to reach a chapter that cannot be read.)"""
        chapter_map = getattr(session, "chapters", None) if session is not None else None
        return chapters.loaded_label(chapter_map, requested)

    def _loaded_label(self) -> str:
        """`_label_for` the CURRENT session — the window title, the save-as-track suggestion and
        the export source label all read it."""
        return self._label_for(getattr(self, "session", None), getattr(self, "_paths", []))

    @staticmethod
    def _loaded_chapter_paths(session) -> list[str]:
        """The chapters `session`'s load chained (its `ChapterMap`), [] without one — what a skip
        notice places a skipped chapter against. Duck-typed: test doubles carry other objects."""
        parts = getattr(getattr(session, "chapters", None), "chapters", None)
        try:
            return [c.path for c in parts or []]
        except (AttributeError, TypeError):
            return []

    def _chapter_subset(self) -> tuple[int, int] | None:
        """(chapters open, chapters on disk) when the loaded session is a STRICT SUBSET of its
        recording's chapters — else None (the whole recording, or a recording whose chapter set
        can't be resolved).

        THE ONE SOURCE for "you are looking at part of a recording", read by both the notice that
        SAYS so and the File ▸ Load full recording item that FIXES it, so the two cannot disagree
        about whether there is anything to chain — and `chapters.chapter_subset`, which this reads,
        is also what makes the library controller decide no verdict on such a session. Best-effort
        by construction: an unreadable folder answers None, i.e. "no partiality to report", which
        is the safe direction — never invent a missing chapter."""
        return chapters.chapter_subset(getattr(self, "_paths", None) or [])

    def _session_notice(self) -> str | None:
        """The ONE untimed status-bar line for the CURRENTLY loaded session, derived from live state
        so it can be re-decided at any time (not just at load).

        Composed, highest concern first, from:
          * no valid laps — every panel renders blank, so say so. The bar states the SHARED
            headline (data_quality.NO_LAPS_HEADLINE) and stops there: it used to author its own
            fourth phrasing of the fact and restate the lap table's reason almost verbatim, so one
            frame carried four wordings of one sentence (QA L10-08). The reason and the "drag the
            start/finish line" next action belong to the panels that have room for them. Supersedes
            the timing notices (a 0-lap recording has no lap timing to fix either way);
          * timing TRUST — a start line that is neither a detected track nor user-placed makes every
            lap time arbitrary. Keyed on `session.timing_verified`, the SAME predicate the map's
            trust strip and provisional cue read, so the bar retracts the "drag it into place" line
            in the same beat the map does. It used to be decided ONCE at load from `track_name`, so
            it survived byte-identical across the very drag that answered it (QA MAP-06);
          * a FIRST OPEN ON DEGRADED TIMING — why it decided nothing (no PB, no focus list, no
            debrief), with the measure (``LibraryController.verdict_notice``, QA REG-2);
          * DRIVING OUTSIDE THE LAPS that lost its GPS — fixes the verdict left out because they
            time no lap, stated when they alone would have made it "GPS quality low": a lap there
            may never have been timed (``TimingQuality.outside_laps``);
          * a SAVED-LINES failure — a sidecar that is on disk and could not be used. Distinct from
            the revert-guard rejection below it and from the (correctly silent) absent case: the
            user's hand-placed start/finish line is being discarded, and the app then goes on to
            ask them to "drag it into place", i.e. to redo the work it just threw away (QA D2-04);
          * a SKIPPED CHAPTER — a file the load was handed and left out because it is not video at
            all (`Session.load` -> `chapters.split_non_mp4`) or could not be chained (gone, no
            permission, telemetry refused: `ingest.chapter_refusal`), with that reason and what
            the skip did to the recording (`chapters.skipped_notice`). Named, not counted, for the
            same reason the multi-drop warning names the recordings it did not open: a chapter of
            the user's own footage was ignored, and "some of it" is worse than silence. Read off the
            live session, so it survives a timing edit's re-decide like every other clause;
          * the same for the cross-recording REFERENCE, in its own clause — it is the recording
            every Δ on screen is measured against, and it was the one surface this rule skipped;
          * a PARTIAL RECORDING — the session is a strict subset of its chapters on disk. File ▸
            Open… used to load only the file picked, 22 laps of GX010062's 66, and NOTHING on
            screen said so: the title bar's "· 3 chapters" suffix only appears in the affirmative
            case, and this line never mentioned chapters at all (QA D4-02). Every GUI door now opens
            the whole recording (QA NEW-1), so this is the command line's single chapter or a
            library row stored from part of one; on a FIRST open it also says the PB and focus
            list are waiting. Stated alongside rather than instead of the clauses above, because it
            is the reason a chapter can have no laps or an unfamiliar best;
          * a MISSING CHAPTER — one that is not in the folder although a later one is
            (`chapters.missing_chapters`): a recording that starts at chapter 2 used to open as the
            whole outing, and one with a gap timed a lap across it, both in silence. Only a gap
            decides no verdict (`chapters.part_of_recording`): a truncated start is timed right;
          * an UNREADABLE TRACK DATABASE — tracks.json exists and this build cannot read a circuit
            out of it, so no track auto-detects and every recording opens as "unknown track" with
            no way to tell that from a genuinely new circuit (QA D2-16);
          * the multi-drop warning carried in from _open_recordings (QA L10-02), appended so the
            recordings that were NOT opened stay named for the life of the session.
        getattr-guarded for the partial test harnesses that build a window via __new__."""
        session = getattr(self, "session", None)
        if session is None:
            return None
        # The first-open verdict's wording is the controller's (FIRST-OPEN-LOOP-7); its places in
        # the line are this method's.
        verdict = self.library_ctl.verdict_notice()
        notice = None
        if not session.valid_lap_ids():
            notice = data_quality.NO_LAPS_HEADLINE
        elif not session.timing_verified:
            if getattr(self, "_timing_restore_failed", False):
                notice = ("saved timing lines don't match this recording — "
                          "reverted to the auto-fitted start line")
            else:
                # The start line was auto-fitted, so lap times are arbitrary until the user drags it
                # into place. To register the track: studio/dev/print_track_entry.py.
                # A NEW recording's verdict waits for that drag (LibraryController.update_library,
                # QA NEW-3b): the map that takes it stays on screen, and this says what waits.
                notice = ("unknown track — start/finish line was auto-fitted; "
                          "drag it into place to fix lap timing") + verdict.line_wait
        # The first open's own clause: the name its PB and focus list wait for, or why degraded
        # timing decided nothing, with the measure (QA REG-2).
        # Driving whose rejected fixes the GPS verdict left out because no lap was timed there —
        # the only place a lap that never got a crossing is named (TimingQuality.outside_laps).
        quality = getattr(session, "timing_quality", None)
        outside = quality.outside_laps() if hasattr(quality, "outside_laps") else ""
        # Where a first open's best lap stands against the PB, when no debrief or card said it.
        standing = self.library_ctl.standing_notice()
        notice = " · ".join(p for p in (notice, verdict.clause, outside) if p) or None
        # Its OWN clause, not a branch of the chain above: a detected track keeps timing_verified
        # True, so a discarded sidecar would otherwise be stated nowhere at all on exactly the
        # recording whose saved lines the user cared enough to place by hand.
        # Said until it stops being true: a SAVE since the load replaced the file it is about
        # (`_forget_unread_sidecar`); a newer file the save REFUSED to touch is said by the refusal
        # clause, which leads the line (below), instead.
        view = getattr(self, "view", None)
        refused = getattr(view, "sidecar_write_refused", None)
        refused_notice = (sidecar_refused_notice(getattr(self, "_sidecar_path", None) or "", refused)
                          if refused and getattr(view, "sidecar_write_failed", False) else None)
        unreadable = getattr(self, "_timing_restore_unreadable", False)
        if refused_notice and unreadable == sidecar.NEWER:
            unreadable = False
        sidecar_notice = (sidecar_newer_notice(getattr(self, "_sidecar_path", None) or "")
                          if unreadable == sidecar.NEWER
                          else SIDECAR_UNREADABLE_NOTICE if unreadable else None)
        carried = getattr(self, "_lines_carried_from", None)
        if carried and not sidecar_notice:
            sidecar_notice = lines_carried_notice(carried)
        # A chapter that is not in the folder at all: where the recording starts, or that it jumps
        # across a gap. No menu item can fetch it, so this is only said, never offered. A GAP holds
        # the verdict (a lap is timed across it), and only that chapter back in the folder ends the
        # wait, so its clause says so and the subset clause promises nothing: Load full recording
        # would still leave the gap. Missing FIRST chapters alone hold nothing back.
        # A chapter the load SKIPPED between two it chained holds the verdict the same way
        # (`chapters.absent_chapters`), and its wait ends when it can be read; the wait is said
        # once, on the clause that names the gap.
        skipped = list(getattr(session, "skipped_chapters", []) or [])
        missing = chapters.missing_chapters(getattr(self, "_paths", None) or [])
        missing_notice = chapters.missing_notice(missing)
        gap_wait = chapters.gap_wait(
            chapters.absent_chapters(getattr(self, "_paths", None) or [], skipped), skipped)
        wait = gap_wait if gap_wait and self.library_ctl.waiting_for_whole else ""
        if wait and missing_notice and chapters.gap_wait(missing):
            missing_notice += wait
            wait = ""
        # Why each was skipped, and where it sat in the chain (a chapter skipped between two loaded
        # ones is a gap, as one not in the folder is) — the SHORT clause, what waits on it first,
        # and FIRST in the line (below): the bar clips, and the first version's 1901 px sentence
        # lost "your PB and focus list wait…" off its end at 1440 wide (wave 42). The full sentence
        # is DATA TRUST's (`data_quality.unread_end_parts` / `break_in_series_parts`). A file the
        # missing-chapter clause already names as not in the folder is said there, once.
        said = {os.path.abspath(p) for _n, p in missing}
        skipped_notice = chapters.skipped_notice(
            [p for p in skipped if os.path.abspath(p) not in said],
            reasons=getattr(session, "skip_reasons", None),
            loaded=self._loaded_chapter_paths(session), wait=wait.removeprefix("; "))
        # The cross-recording REFERENCE gets the same treatment. It is a second recording loaded
        # through the same door, every Δ on screen is measured against it, and it was the one
        # surface exempt from this rule — a reference that lost a chapter said so on the console
        # only. Its own clause, because the two recordings are different facts.
        ref_session = session.reference_session() if hasattr(session, "reference_session") else None
        ref_skipped_notice = chapters.skipped_notice(
            getattr(ref_session, "skipped_chapters", []) or [], where="the reference",
            reasons=getattr(ref_session, "skip_reasons", None),
            loaded=self._loaded_chapter_paths(ref_session))
        # A chapter whose GPMF track does not cover its video: everything after it is telemetry the
        # picture no longer matches. Its own clause for the same reason the skipped-file one is —
        # nothing else on screen can say it, and the numbers still look perfectly plausible.
        desync_notice = chapters.desync_notice(getattr(session, "chapters", None))
        subset = self._chapter_subset()
        chapter_notice = (f"{subset[0]} of {subset[1]} chapters — File ▸ Load full recording to "
                          "analyse the whole recording") if subset else None
        # A partial FIRST open decides nothing (LibraryController.update_library), so this is the
        # one place that says the verdict is still to come — and what brings it.
        if chapter_notice and not gap_wait:
            chapter_notice += verdict.whole_wait
        tracks_notice = (TRACKS_UNREADABLE_NOTICE
                         if getattr(self, "_tracks_unreadable", False) else None)
        # The two writes that used to fail into a print (§7.5). The library flag is set by whichever
        # of the two write paths ran last; the sidecar flag is owned by the view that does the write.
        unwritable = getattr(self, "_library_unwritable", False)
        library_notice = (library_unwritable_notice(unwritable)
                          if isinstance(unwritable, LibraryRefused)
                          else LIBRARY_UNWRITABLE_NOTICE if unwritable else None)
        library_damaged_notice = (LIBRARY_UNREADABLE_NOTICE
                                  if getattr(self, "_library_unreadable", False) else None)
        sidecar_write_notice = (sidecar_unwritable_notice(getattr(view, "sidecar_write_errno", None))
                                if getattr(view, "sidecar_write_failed", False)
                                and not refused_notice else None)
        drop_notice = getattr(self, "_drop_notice", None)
        # THE ORDER IS WHAT SURVIVES THE CLIP (wave 42 review): the PB standing first — its figure
        # and, on a session that could not read a chapter, its short qualifier travel together —
        # then the skip clause, its wait first; every later clause is detail DATA TRUST also says.
        # With no standing (none decided, or a whole recording's), nothing moves: the standing
        # only ever stood after clauses that are empty on a verified, named, undegraded session.
        # A REFUSED save leads it: the user's line was just not written, and the clause is read
        # before the cut only there (wave 57 review: last in the line, it started past 2800 px).
        return " · ".join(p for p in (refused_notice, standing, skipped_notice, notice, sidecar_notice,
                                      ref_skipped_notice,
                                      desync_notice, missing_notice, chapter_notice, tracks_notice,
                                      library_damaged_notice, library_notice, sidecar_write_notice,
                                      drop_notice) if p) or None

    def _retract_status(self, text: str) -> None:
        """Take `text` off the status bar if it is still what the bar shows: the view's sentence
        about a pass or a corner compare that was just left (never a newer message)."""
        bar = self.statusBar()
        if text and bar.currentMessage() == text:
            bar.clearMessage()

    def _apply_session_notice(self) -> str | None:
        """Put the current _session_notice on the status bar and return it.

        DELIBERATELY untimed (unlike the transient confirmations, B20): it describes the LOADED
        SESSION and stays true until that changes. Only ever retracts a notice of OUR OWN — a
        transient confirmation someone else wrote is left to expire on its own timer.

        Connected to the view's timingEdited (in _build_ui) so a timing-line drag or undo re-decides
        it from the same seam that rebuilds the derived views."""
        self._deciding_notice = True    # its own clear below is not a bar to give back
        try:
            notice = self._session_notice()
            bar = self.statusBar()
            previous = getattr(self, "_notice", None)
            if notice:
                if bar.currentMessage() != notice:
                    bar.showMessage(notice)
            elif previous and bar.currentMessage() == previous:
                bar.clearMessage()
            self._notice = notice
        finally:
            self._deciding_notice = False
        self._sync_delta_pb_offer()
        return notice

    def _give_the_bar_back(self, text: str) -> None:
        """When the status bar empties, put the session notice back: ONE mechanism for every timed
        line that replaced it. "Load cancelled — kept the recording already open.", an undo
        summary, "no verified lap to make a shareable card for" — each was shown with STATUS_MS
        over the recording's own untimed notice ("unknown track — start/finish line was
        auto-fitted…"), and when it expired the bar was EMPTY: the notice describing the session
        still on screen never came back (W52; #897 fixed the one line it added with a timer of its
        own, which this replaces).

        Hung on QStatusBar.messageChanged, so it covers every caller, the controllers' included,
        with no call site to route: a timed line expiring is the bar clearing itself, which only
        happens while that line is still the one shown (a newer message stops its timer). An
        explicit clear of a transient (`_retract_status`, a load starting) is given back the same
        way: the notice is the bar's resting state. Re-decided, not replayed, and only while the
        session view IS the window's central widget: over the welcome or a recovery surface there
        is no session, and over the loading card nothing is given back — the card takes the
        outgoing recording's notice down as it goes up (`_show_loading_placeholder`), and a bar
        emptied while the card is up stays empty."""
        if text or getattr(self, "_deciding_notice", False):
            return
        view = getattr(self, "view", None)
        if getattr(self, "session", None) is None or view is None or self.centralWidget() is not view:
            return
        self._apply_session_notice()

    def _sync_delta_pb_offer(self) -> None:
        """Offer "Compare with your previous PB" on the one-lap Δ chart exactly when the PB card and
        the debrief offer it (`LibraryController.offers_pb_compare` on this session's standing):
        with one lap, the previous PB is the one comparison that means something. Here because
        every decision about the library row — the load, a named track, a re-cut line — ends in
        this notice; the click is `_compare_with_previous_pb`, the card's own slot."""
        plots = getattr(getattr(self, "view", None), "plots", None)
        ctl = getattr(self, "library_ctl", None)
        if plots is None or ctl is None or not hasattr(plots, "set_delta_action"):
            return
        offer = ctl.offers_pb_compare(ctl.pb_standing)
        plots.set_delta_action(DEBRIEF_COMPARE if offer else None, DEBRIEF_COMPARE_TIP)

    def _on_load_failed_async(self, token: int, paths: list[str], exc: Exception):
        """Failed load completion (on the UI thread, via a queued signal): drop a STALE result, else
        surface the error via the existing _on_load_failed (welcome-state fallback on first load,
        good session kept on a reload failure)."""
        if token != self._load_token:
            return  # superseded by a newer load; drop this result
        # A try of a multi-item open with another candidate left moves on to it, on this same
        # worker path and with no dialog: the user is told once, when the open has settled.
        summary = self._open_plan_failed(token)
        if summary == "":
            # The same open goes on under a new load token: a pick awaiting this one awaits that.
            asked = getattr(self, "_ref_asked", None)
            if asked is not None and asked[1] == (_AWAITS, token):
                self._ref_asked = (asked[0], (_AWAITS, self._load_token))
            return
        self._loading_token = None
        self._cancel_placeholder_timer()  # the failure beat the card: never blank the window now
        if summary:
            self._on_load_failed(paths, exc, summary=summary)
        else:   # the two-argument call every other failure makes (and harnesses stub)
            self._on_load_failed(paths, exc)
        self.loadFinished.emit()
        self._settle_reference_pick(token)   # the recording it kept is the one a held reference was for

    def _dispose_view(self):
        """Release the current view's decoder + g-meter overlay and drop the reference. Idempotent,
        and safe on a view whose C++ object Qt has already deleted — a teardown that can raise is a
        teardown that strands the window, which is exactly how an ordinary reload used to brick it.

        `self.view` becomes None, so it is no longer a reliable "a session is on screen" flag: the
        two restore paths (`_cancel_load`, `_on_load_failed`) key off `self.session` instead, which
        still holds the OUTGOING session all the way through a reload."""
        view = getattr(self, "view", None)
        self.view = None
        if view is None:
            return
        try:
            view.dispose()
        except RuntimeError as exc:  # already deleted by a setCentralWidget somewhere
            _log.info("view already torn down at dispose (%s)", exc)

    def _show_loading_placeholder(self, paths: list[str], title: str | None = None,
                                  on_cancel=None):
        """Immediate visual feedback while Session.load runs on a worker thread: install a centered
        "Loading telemetry…" card, show the window, and force one synchronous paint so it appears
        right away. Replaced by the real UI in _build_ui.

        `title` overrides the headline (the demo fetch shows its own on the same card, so a cold
        first run reads as one continuous wait rather than two unrelated ones). `on_cancel`, when
        given, adds the Cancel button: the card used to carry ZERO controls, so the app's longest
        routine wait was the one thing in it a user could not back out of — while its own video
        export has offered both a determinate bar and a Cancel all along (QA L10-06). The bar stays
        indeterminate: Session.load reports no progress, and a bar that invents one would be a lie.

        IT IS A CONTROL SURFACE WITH ONE LINE OF PROSE, not a prose surface — the distinction that
        decides its spacing. Nobody READS this card; they glance at it and possibly click Cancel,
        which is a real control with a focus ring and CTRL_H like any other. So it does not take the
        Help cards' SPACE_XL reading inset. Its 18 px lead separates three GROUPS (what is
        happening · that it is still happening · how to stop it), which is what SPACE_L is for.

        IT IS ALSO THE SECOND FRAME OF THE WELCOME SCREEN, and it used to share no structure with
        the first: measured two milliseconds apart, the headline dropped from 22 px `role="Title"`
        to a 13 px muted line and the one button on screen moved 62.9 px (QA D4-05); a fix that
        shared only margins and rhythm then left the headline 57 px and the button 108.7 px from
        where they had been (SW2-02). So the card is built ON THE WELCOME FRAME'S OWN GEOMETRY
        (`WelcomeView.anchors`): the same reserved error slot above a box of the card's size, the
        busy bar in the brand mark's row, the headline in "Pacer"'s place and Cancel in the
        primary action's — in both of the welcome's shapes (cool/welcome-screen), and with no
        welcome on screen, in the shape a failure would bring back. The recording it is reading is
        a separate muted line under Cancel. There is deliberately no dashed border here: dashes
        mean "drop a file here", which stopped being true the moment a file was dropped."""
        # THE WELCOME FRAME THIS ONE FOLLOWS: the one on screen, or — with none (a reload, the
        # command line) — the one a failure would bring back, measured unshown.
        welcome = self.centralWidget()
        probe = None
        if not isinstance(welcome, WelcomeView):
            welcome = probe = self._welcome_view()
        a = welcome.anchors()
        if probe is not None:
            probe.deleteLater()
        label = chapters.recording_label(paths)
        headline = title or "Loading telemetry…"
        container = QWidget()
        outer = QVBoxLayout(container)
        outer.setAlignment(Qt.AlignCenter)
        outer.setContentsMargins(0, 0, 0, 0)   # as WelcomeView's root
        # The welcome frame's reserved error slot — the SAME widget, empty and hidden with
        # RetainSizeWhenHidden. A real hidden widget rather than `outer.addSpacing(...)`: Qt puts NO
        # layout spacing beside an explicit spacing item, which would move the card.
        error_slot = QLabel("")
        error_slot.setProperty("role", "WelcomeError")
        error_slot.setFixedWidth(a.card.width())
        error_slot.setMinimumHeight(a.error_h)
        slot_policy = error_slot.sizePolicy()
        slot_policy.setRetainSizeWhenHidden(True)
        error_slot.setSizePolicy(slot_policy)
        error_slot.setVisible(False)
        outer.addWidget(error_slot, 0, Qt.AlignCenter)
        # THE CARD IS THE WELCOME CARD'S BOX, AND EVERY LANDMARK IS PLACED ON THE WELCOME'S OWN
        # GEOMETRY (`WelcomeView.anchors`): the busy bar in the brand mark's row, the headline in
        # "Pacer"'s rect, Cancel in the primary action's — so nothing the eye was on moves between
        # the two frames (QA D4-05, SW2-02). It used to rebuild the column from a parallel set of
        # measurements; with a column that has two shapes and up to five rows, reading the frame
        # itself is the only answer that cannot drift. No dashed border: dashes mean "drop a file
        # here", which stopped being true the moment a file was dropped.
        card = QFrame()
        card.setFixedSize(a.card)
        outer.addWidget(card, 0, Qt.AlignCenter)
        bar = QProgressBar()
        bar.setObjectName("LoadingBar")
        bar.setRange(0, 0)          # indeterminate: self-animates, no timer to leak, dies with the widget
        bar.setTextVisible(False)
        bar.setFixedWidth(220)
        busy_row = QWidget(card)
        busy_row.setGeometry(a.glyph)
        busy = QVBoxLayout(busy_row)
        busy.setContentsMargins(0, 0, 0, 0)
        busy.addWidget(bar, 0, Qt.AlignCenter)
        title_label = QLabel(headline, card)
        title_label.setProperty("role", "Title")
        title_label.setAlignment(Qt.AlignCenter)
        title_label.setGeometry(a.title)
        subject = QLabel(label, card)
        subject.setProperty("role", "LoadingTitle")
        subject.setAlignment(Qt.AlignCenter)
        subject.setWordWrap(True)
        # Under the one control, where the welcome had its hints and rows: the column above it has
        # no spare line in the returning shape.
        subject.setGeometry(a.title.x(), a.primary.bottom() + 1 + theme.SPACE_M, a.title.width(),
                            2 * subject.fontMetrics().height())
        subject.setVisible(bool(label))   # the demo fetch names no recording
        if on_cancel is not None:   # every production path passes one; see _arm_loading_placeholder
            cancel = QPushButton("Cancel", card)
            cancel.setObjectName("LoadingCancel")
            cancel.setGeometry(a.primary)
            cancel.clicked.connect(on_cancel)
        # Held so a long UI-thread stage can rename the headline on the card ALREADY ON SCREEN
        # (see _announce_stage) instead of leaving it asserting a stage that finished.
        self._loading_card = container
        self._loading_headline = title_label
        # setCentralWidget DELETES the widget it replaces, so the live view's C++ object dies on
        # the next line. Dispose it HERE, while it is still alive, and forget the Python wrapper.
        #
        # _build_ui's contract is "dispose the outgoing view, then swap" — but on a reload the card
        # gets there first, so by the time _build_ui ran, `self.view` was a deleted C++ object and
        # `old_view.dispose()` raised straight out of _on_session_loaded. _build_ui never reached
        # its setCentralWidget, and the window stayed on "Loading telemetry…" FOREVER with the
        # freshly-loaded session unreachable behind it — the L10-01 shape, through the one path
        # that reaches it: an ordinary second File ▸ Open over a working session.
        #
        # Disposing here also restores what that dispose was FOR: the outgoing decoder is stopped
        # and the g-meter overlay closed at a defined moment, rather than left to Qt's deletion.
        # Cancel on this card rebuilds the outgoing session's view, which would land on the best
        # lap: keep where the user was, so backing out puts them there (`_cancel_load`).
        self._place_before_load = None
        place = getattr(getattr(self, "view", None), "place", None)
        if callable(place):
            try:
                self._place_before_load = (getattr(self, "session", None), place())
            except RuntimeError as exc:   # a view Qt already deleted: nothing to keep
                _log.info("no place to keep at the loading card (%s)", exc)
        self._dispose_view()
        self.setCentralWidget(container)
        # THE OUTGOING RECORDING'S LINE GOES WITH ITS VIEW. Its untimed notice ("unknown track —
        # start/finish line was auto-fitted…") sat on the bar under this card, about a recording no
        # longer on screen. Taken down only when it is still what the bar shows: a timed line said
        # meanwhile expires on its own clock, and `_notice` is kept, so the outgoing recording's
        # line comes back wherever its view does — Cancel's rebuild (`_give_the_bar_back`, at the
        # expiry of "Load cancelled — …"), a failed load's rebuild (`_on_load_failed` re-applies
        # it). After setCentralWidget, so this clear is not given straight back: the card is
        # central now. The drop notice a load holds (`_pending_notice`) is not on the bar yet.
        bar = self.statusBar()
        outgoing = getattr(self, "_notice", None)
        if outgoing and bar.currentMessage() == outgoing:
            bar.clearMessage()
        if not self.isVisible():
            self.show()
        app = QApplication.instance()
        if app is not None:
            app.processEvents()

    def _cancel_load(self, token: int):
        """Cancel on the loading card: stop WAITING for load `token` and hand the window back.

        The worker is asked to stop its read at the next GPS payload (the one checkpoint a load
        has); whatever it still emits is dropped by the token guard, exactly as a superseding
        _load's result already is. What the user gets back immediately is the session they had
        (rebuilt through the same path a failed reload uses), or the welcome state when there was
        nothing loaded yet. Ignores a stale click: the card on screen belongs to a load that has
        already settled or been superseded."""
        if token != self._load_token:
            return
        self._load_token += 1        # the in-flight result is now stale and will be dropped
        self._loading_token = None
        self._pending_load = None    # and nothing queued behind it starts either
        # A several-item open waiting on this load is over too: nothing it would have said is said,
        # and the notice of the session handed back is its own (`_load` never overwrote it).
        self._open_plan = None
        if self._load_worker is not None:
            self._load_worker.cancel()
        self._cancel_placeholder_timer()
        # Keyed off the SESSION, not self.view: the loading card disposes the outgoing view and
        # sets self.view to None, so a view test here would send a cancelled reload to the welcome
        # screen and throw away the working session it promises to keep. self.session still holds
        # the outgoing session throughout a reload, and is None only before the first one lands.
        if getattr(self, "session", None) is not None:
            # Guarded: this rebuild is the whole of "hand the window back", so if IT raises the card
            # simply stays up and Cancel becomes a button that does nothing (the state this method
            # exists to prevent). The welcome screen is a poor consolation but it is reachable.
            if self._build_ui_guarded("cancelling a load") is None:
                kept, self._place_before_load = getattr(self, "_place_before_load", None), None
                if kept is not None and kept[0] is self.session:
                    self.view.restore_place(kept[1])
                message = "Load cancelled — kept the recording already open."
            else:
                self._drop_unshowable_session()
                self._show_welcome(error=VIEW_BUILD_FAILURE_MESSAGE)
                message = "Load cancelled — couldn't restore the open recording."
        else:
            self._show_welcome()
            message = "Load cancelled."
        self._settle_reference_pick(token)   # before the line: an adopted reference re-says the notice
        self.statusBar().showMessage(message, STATUS_MS)

    def _on_load_failed(self, paths: list[str], exc: Exception, summary: str | None = None):
        """A session load failed (missing / not-a-GoPro / no-GPS file). Show a clear, non-fatal error
        in PLAIN LANGUAGE (never the raw Python class name as the headline — that reads as amateur)
        and keep the app open. On the very first load there is no UI yet, so install the welcome
        empty state so the window still opens.

        A failed RELOAD hands the working session back BEFORE the dialog claims it is unchanged.
        Since the load went off-thread, _load may already have swapped the live view out for the
        loading card, and NOTHING else rebuilt it: the window was stranded on an endless "Loading
        telemetry…" card with 0 controls and the session unreachable, while the dialog said the
        previous session was fine (QA L10-01). _build_ui's first act is to dispose the outgoing
        view, so re-running it is a clean swap; the deferred card (_arm_loading_placeholder) means
        a fast failure never disturbs the view at all and this rebuild is skipped.

        The raw `type(exc).__name__: exc` is logged to the console and tucked behind the dialog's
        "Show details" — diagnostics for a bug report, not the user-facing message.

        `summary` is a multi-item open that opened NOTHING (`_open_plan_failed`): one sentence
        naming every item and why, said once, in place of the last try's own message and file."""
        offending = self._offending_path(paths, exc) or "(no file)"
        detail = f"{type(exc).__name__}: {exc}"
        message = summary or self._load_failure_message(paths, exc)
        internal = message == LOAD_INTERNAL_ERROR_MESSAGE
        # With the worker's traceback: the exception object carries it across the thread. Pacer's
        # own failure is an ERROR in the log; a file that could not be read is a warning.
        (_log.error if internal else _log.warning)("failed to load %s: %s", offending, detail,
                                                    exc_info=exc)
        reload_failed = hasattr(self, "session")
        # "The loading card is up over a still-good session" — tested against the CENTRAL WIDGET,
        # because installing that card is what disposes the view and clears self.view. A fast
        # failure that never raised the card leaves self.view live and central, so this is False
        # and the view is left untouched, exactly as before.
        view = getattr(self, "view", None)  # guarded: partial harnesses set session without a view
        restored = True
        if reload_failed and self.centralWidget() is not view:
            # The loading card is up over a still-good session: put the session's UI back. Guarded,
            # because this rebuild is the ONLY thing standing between a failed reload and the very
            # card this branch exists to take down.
            restored = self._build_ui_guarded("restoring the session after a failed load") is None
            if restored:
                self._apply_session_notice()
        # The reassurance is only stated where it is TRUE (and now verifiable on screen behind the
        # dialog); a first-load failure has no previous session, so the line is dropped there — and
        # neither does a session whose view could not be rebuilt, which is not "unchanged" at all.
        tail = "\n\nYour loaded session is unchanged." if reload_failed and restored else ""
        # THE BODY HAS TO CARRY THE PRODUCT NAME, for exactly the reason _show_error_report states
        # 700 lines up and this dialog did not honour: macOS DROPS a QMessageBox's window title, so
        # the constructor's title argument leaves windowTitle() == '' — measured empty in all five
        # failure cases — and the product was named nowhere on the one surface a first-time user is
        # most likely to meet first (QA D2-10). The five case messages below are untouched; this is
        # a naming line in front of them, in the same shape the crash dialog already uses.
        # Pacer's own failure says where its log is, as the crash dialog does, and only when a log
        # is actually being written: naming a file nothing went into would send the user looking.
        log = logsetup.active_log_path() if internal else None
        log_line = f"\n\n{LOAD_LOG_LINE}\n{logsetup.display_path(log)}" if log else ""
        body = (f"{APP_NAME} couldn't open a recording.\n\n{message}" if summary else
                f"{APP_NAME} couldn't open this recording.\n\n{message}\n\n{offending}")
        box = QMessageBox(QMessageBox.Critical, f"{APP_NAME} — could not load recording",
                          f"{body}{tail}{log_line}", parent=self)
        if log_line:
            box.setTextInteractionFlags(Qt.TextSelectableByMouse)  # so the path can be copied
        # Raw exception text lives in the collapsible details, not the headline.
        box.setDetailedText(detail)
        box.exec()
        # First-load failure: no central widget yet — show the welcome empty state (with the plain
        # message) so the window stays open and the user can drop/open another recording. The path
        # goes separately: shown as its basename, with the absolute path on the tooltip (QA D2-09).
        if not reload_failed:
            # Seed _paths for the failed-first-load case (nothing else has set it, yet readers like
            # "Load full recording" stay reachable). A failed reload keeps the good _paths instead.
            self._paths = list(paths)
            self._show_welcome(error=message, error_path=None if summary else offending)
        elif not restored:
            # The rebuild that hands the good session back is itself what raised: the dialog has
            # already (correctly) stopped promising the session is unchanged, and the welcome state
            # is the only reachable surface left — never the control-less card.
            self._drop_unshowable_session()
            self._show_welcome(error=VIEW_BUILD_FAILURE_MESSAGE, error_path=offending)

    @staticmethod
    def _offending_path(paths: list[str], exc: Exception | None = None) -> str | None:
        """The path a failed load actually CHOKED ON: the file the failure names (`exc.path`, set by
        `ingest.TelemetryUnreadable`) when it is one of `paths`, else the first one the loader was
        given, i.e. the first that is not a proven not-a-container.

        The failure's own file first, because the loader no longer stops at the first chapter: it
        skips the ones it cannot chain, so a failure is about the chapter it refused, and naming
        the first one that looks like video blamed an intact chapter 1 for a truncated chapter 3
        ("the copy is probably incomplete") — wave 42.

        `paths[0]` is the wrong answer once `Session.load` skips non-video siblings, because the
        skipped ones never reach the loader. On the owner's own D24 that is the live configuration
        of every 0060 load — chapter 1 is the destroyed stub — so any failure in chapters 2 or 3
        would have been reported against a file the loader never opened, in both the dialog body
        and the welcome state's offending-path line. Falls back to `paths[0]` when every path was
        skipped (the all-junk load, which is a real failure ABOUT those files)."""
        named = getattr(exc, "path", None)
        if named and any(os.path.abspath(named) == os.path.abspath(p) for p in paths or ()):
            return named
        for p in paths or ():
            if chapters.probe_mp4(p) != chapters.MP4_NOT_A_CONTAINER:
                return p
        return paths[0] if paths else None

    @staticmethod
    def _load_failure_message(paths: list[str], exc: Exception) -> str:
        """Map a load failure to a plain-language sentence that names the CASE and a next action (no
        raw Python class name).

        Every ctor failure below GPMFSource surfaces as the same RuntimeError("Failed to open
        file: …"), so the exception alone cannot tell a folder from an empty file from a truncated
        real GoPro chapter — five structurally different malformed inputs collapsed onto two
        headlines, and a truncated REAL GoPro chapter was reported as "not a GoPro recording"
        (QA L10-04). The path is therefore inspected first, cheapest/most-certain check first:

          * a directory the user aimed at instead of the chapters inside it;
          * a path that isn't there at all;
          * a 0-byte file (an interrupted copy off the SD card);
          * PRESENT BUT UNREADABLE — permissions, still copying, an unmounted volume. Decided on
            the FILE (`chapters.MP4_UNREADABLE`), not only on `isinstance(exc, OSError)`: the
            loader raises its own RuntimeError for a locked file and `Session.load` a ValueError,
            so an OSError almost never arrives here and this case, though documented, was
            unreachable for exactly the inputs it describes;
          * a GoPro chapter NAME over contents that were READ and are not an MP4 container
            (`chapters.MP4_NOT_A_CONTAINER`) — an overwritten file, which no re-copying fixes.
            Only ever said about bytes we have actually seen: telling the owner of an intact but
            momentarily unreadable chapter that it "has been overwritten" is the worst sentence
            this table could produce, and it is the one the unreadable case above prevents;
          * opens but carries no GPMF/GPS track (`ingest.TelemetryUnreadable`, the parser's own
            refusal) — split by whether the NAME is a GoPro chapter name (a truncated/incomplete
            copy of real footage) or not (the wrong file entirely);
          * anything else is PACER'S OWN FAILURE on a file nothing above faulted —
            `LOAD_INTERNAL_ERROR_MESSAGE`, never a sentence about the file. This used to be "it may
            be corrupt … copy it off the SD card again" for every exception type, and so an
            AttributeError from bindings that did not import told a fresh clone that its
            sha256-checked demo download was corrupt (EVAL-5). The raw class name and the
            traceback go to the details and the log.

        Pure + static: no Qt, no window state, so the whole table is unit-testable (tests/
        test_load_failure.py). A recording that OPENS but has zero GPS fixes does NOT raise — it
        loads as a 0-valid-lap session (see _session_notice), so it never reaches here."""
        offending = StudioWindow._offending_path(paths, exc)
        if offending is None:
            if isinstance(exc, ingest.TelemetryUnreadable):
                return ("Couldn't read telemetry from this recording — it may be corrupt or "
                        "unsupported. Try copying it off the SD card again.")
            return LOAD_INTERNAL_ERROR_MESSAGE
        if os.path.isdir(offending):
            # Every door opens the .MP4 files directly inside a folder (`_open_recordings`), so a
            # folder reaches a load only when it has none — a card's DCIM, say, one level up.
            if not chapters.folder_mp4s(offending):
                return ("That folder has no .MP4 files in it — open the folder that holds the "
                        "recording's .MP4 files.")
            return "That's a folder, not a recording — open the .MP4 files inside it."
        if not os.path.exists(offending):
            return ("Couldn't find that file — it may have been moved, renamed or deleted. "
                    "Open it again from where it is now.")
        try:
            empty = os.path.getsize(offending) == 0
        except OSError:
            empty = False
        if empty:
            return "That file is empty (0 bytes) — copy it off the camera's SD card again."
        probe = chapters.probe_mp4(offending)
        if isinstance(exc, OSError) or probe == chapters.MP4_UNREADABLE:
            # PRESENT, and the bytes did not arrive. Says NOTHING about the contents, which is the
            # entire reason it sits above the not-a-container branch: a chmod-000 / still-copying /
            # unmounted-volume chapter is very probably intact footage, and the sentence below
            # would tell its owner it had been destroyed. (`isinstance(exc, OSError)` alone never
            # caught this: GPMFSource raises RuntimeError and Session.load ValueError.)
            return ("Couldn't read that file — check it has finished copying and that you have "
                    "permission to open it.")
        not_a_gopro = ("This doesn't look like a GoPro recording with GPS metadata — open the "
                       "original .MP4 the camera wrote.")
        is_gopro_name = chapters.parse_gopro_name(offending) is not None
        if probe == chapters.MP4_NOT_A_CONTAINER:
            # Contents we READ, and they are not an MP4 at all — checked before the parser branch
            # below, because Session.load now refuses such a path itself (with a ValueError, not
            # the parser's RuntimeError) rather than handing it to GPMFSource.
            #
            # A GoPro chapter NAME over non-video contents gets its own sentence. The parser branch
            # answers it with "the copy is probably incomplete — copy it off the SD card again",
            # and re-copying cannot help a file that was overwritten IN PLACE; the advice also
            # sends the user back to a camera whose card may have been reused since. This is the
            # shape of ~/Desktop/D24/GX010060.MP4 — 2.4 MB of JSON a dev tool wrote over 11.9 GB of
            # footage. A file the user merely RENAMED to .MP4 was never this recording, so it keeps
            # the unchanged answer below.
            if is_gopro_name:
                # …but only advise ANOTHER CHAPTER when one could exist. When every path handed to
                # this load is junk there is no other chapter to open, and the app would be
                # prescribing the impossible next to a message saying nothing here is video.
                others = [p for p in paths if p != offending]
                if others and all(chapters.probe_mp4(p) == chapters.MP4_NOT_A_CONTAINER
                                  for p in others):
                    return ("None of this recording's chapters is video any more — they have been "
                            "overwritten or replaced. Open a different recording.")
                return ("That file has a GoPro chapter name but its contents aren't video — it "
                        "has been overwritten or replaced. Open another chapter of this recording.")
            return not_a_gopro
        if isinstance(exc, ingest.TelemetryUnreadable):
            # An MP4 GPMFSource couldn't find a GPMF/GPS track in.
            if is_gopro_name:
                # The reason the load gives the same file (`ingest.chapter_refusal`): a COMPLETE
                # video the opener refuses carries no GoPro telemetry, and re-copying it cannot
                # help (wave 42 review).
                if ingest.chapter_refusal(offending) == chapters.SKIP_NO_TELEMETRY:
                    return ("This is a complete video, but it carries no GoPro telemetry — it may "
                            "be an edited or exported copy. Open the original .MP4 the camera "
                            "wrote.")
                return ("This is a GoPro file, but its telemetry track couldn't be read — the copy "
                        "is probably incomplete. Copy it off the SD card again.")
            return not_a_gopro
        # The parser read this file, or never got to it: nothing here is the file's fault.
        return LOAD_INTERNAL_ERROR_MESSAGE

    def _build_ui(self):
        """Atomic swap: dispose the outgoing view, build a fresh CentralView for the just-loaded
        session (all session-scoped construction lives in its __init__), and setCentralWidget it.
        The window keeps only the persistent chrome below (tick timer, ref-chip, the "Load full
        recording" enablement), which survives the swap.

        Disposing the outgoing view first stops its decoder + closes the g-meter overlay before the
        central widget is replaced."""
        self._dispose_view()  # stop the old decoder + close its g-meter overlay before the swap
        #                       (a no-op when the loading card already disposed and dropped it)
        # The view holds a read alias of session + the paths (banner) + the sidecar path. The
        # synthetic demo's view gets NONE, so a drag there re-times the session and writes nothing
        # (`CentralView._save_sidecar` skips a view with no path, silently): its debrief promises
        # that nothing is saved. The window keeps the path, which is the demo's identity across a
        # reopen (the undo carry, a reference pick's `_recording_identity`).
        self.view = CentralView(self.session, self._paths,
                                None if self._demo_open() else self._sidecar_path,
                                parent=self,
                                speed_unit=getattr(self, "_speed_unit", units.DEFAULT_UNIT),
                                excluded_visible=self._excluded_visible,
                                lap_tab=self._lap_panel_tab,
                                grid_sizes=self._grid_sizes)
        # Keep Edit ▸ Undo's enabled state in sync with the session's undo stack as lines are dragged.
        self.view.timingEdited.connect(self._sync_edit_menu)
        # Re-decide the untimed load notice from the same seam that rebuilds the derived views, so
        # placing the start/finish line retracts the "drag it into place" line instead of leaving it
        # asserting a state the drag just answered (QA MAP-06).
        self.view.timingEdited.connect(self._forget_carried_lines)   # before the notice re-decides
        self.view.timingEdited.connect(self._forget_unread_sidecar)  # ditto
        self.view.timingEdited.connect(self._apply_session_notice)
        # The PB card quotes the best lap as the load timed it; an edit re-times every lap, so a
        # card still up would state a best the Laps table's ★ no longer shows. The edit ends it as
        # a load does (`_end_session_transients`) — BEFORE the library refresh, whose deferred
        # verdict (`_land_deferred_verdict`) may raise the card this very edit has earned.
        self.view.timingEdited.connect(self.library_ctl.clear_pb_card)
        # A drag re-times every lap AND confirms the start line, so the library's frozen-at-load row
        # (its `best`, and its provisional flag) is stale the moment the handle is released — the
        # same gap Save-as-track had (QA W7-02). Re-upsert from the same seam; guarded, never a PB.
        self.view.timingEdited.connect(self.library_ctl.refresh_library_entry)
        # Persist the lap-panel tab + any grid-splitter drag across reloads/relaunches.
        self.view.lapTabChanged.connect(self._on_lap_tab_changed)
        self.view.gridSizesChanged.connect(self._on_grid_sizes_changed)
        # Video focus (⤢ / double-click the video): the view maximized the video panel; the window
        # goes native-fullscreen (True) / normal (False) so the video fills the whole screen.
        self.view.videoFocusChanged.connect(self._on_video_focus_changed)
        # A transient fact a panel has no status bar to state (U2: a lap selection trimmed to the
        # charts' cap). Timed like every other just-happened confirmation.
        self.view.statusNotice.connect(lambda text: self.statusBar().showMessage(text, STATUS_MS))
        # F / ⌘K "fill the screen" refused while comparing: the ⤢ button's reason, as C / G say
        # theirs (`_press_or_say`). Guarded: the lifecycle tests' stand-in views.
        refused = getattr(getattr(self.view, "video", None), "videoFocusRefused", None)
        if refused is not None:
            refused.connect(lambda text: self.statusBar().showMessage(text, STATUS_MS))
        # ...and a sentence about a state that just ended goes at once (CentralView._hold_status),
        # if it is still the line showing. Guarded: the lifecycle tests' stand-in views.
        retracted = getattr(self.view, "statusRetracted", None)
        if retracted is not None:
            retracted.connect(self._retract_status)
        # A pass's right-click "Export this pass…" (guarded: the lifecycle tests' stand-in views,
        # and windows a test builds piecemeal without the export controller).
        export_pass = getattr(self.view, "passExportRequested", None)
        exports = getattr(self, "exports", None)
        if export_pass is not None and exports is not None:
            export_pass.connect(exports.export_pass_video)
        # View ▸ Lap race carries its on/off state, and a re-segment changes whether it can run.
        # Guarded: the lifecycle tests' stand-in views carry no race.
        race_changed = getattr(self.view, "raceChanged", None)
        if race_changed is not None:
            race_changed.connect(self._sync_view_menu)
            race = getattr(self.view, "race", None)
            if race is not None:        # the next race starts in the remembered Follow choice
                race.follow = self._race_follow
                race.on_follow = self._on_race_follow
        # …and its toolbar button on the map is that same command (`_RaceButtonBinding`). Guarded
        # too: a window built piecemeal in a test has no menus.
        race_btn = getattr(self.view, "race_btn", None)
        race_act = getattr(self, "_race_action", None)
        if race_btn is not None and race_act is not None:
            _RaceButtonBinding(race_act, race_btn, self.view.map, self._sync_view_menu)
        self.view.timingEdited.connect(self._sync_view_menu)
        self._sync_edit_menu()  # a fresh load has no prior edit -> Undo disabled
        self.setCentralWidget(self.view)
        # One ~30 Hz tick timer for the window's lifetime, created once and reused across reloads (a
        # second would double the tick rate); the swap just re-points which view tick() drives.
        if self._tick_timer is None:
            self._tick_timer = QTimer(self)
            self._tick_timer.setInterval(33)  # ~30 Hz
            self._tick_timer.timeout.connect(self._tick)
            self._tick_timer.start()
        # An emptied status bar is the session notice's again (`_give_the_bar_back`). Hung here,
        # once, with the first session view: before one there is no notice to give back.
        if not getattr(self, "_bar_gives_back", False):
            self.statusBar().messageChanged.connect(self._give_the_bar_back)
            self._bar_gives_back = True

        self._sync_full_recording_action()
        # The session-only menu items (and their shortcuts) come alive with the view, not on the
        # next menu pull-down.
        self._sync_coaching_menu()
        self._sync_view_menu()
        # The permanent status-bar chip naming the active cross-recording reference, created once
        # and MOUNTED only while a reference is loaded (see _update_reference_status).
        if getattr(self, "_ref_chip", None) is None:
            # A real chip (widgets.chip): the same pill the lap panel's quality badge and the charts
            # toolbar's "vs ideal" wear. As a BarLabel it had no box at all, and padded itself by
            # putting LITERAL SPACES either side of its own text — which is why the padding was
            # invisible to every layout that measured it.
            self._ref_chip = chip()
            self._ref_chip.setVisible(False)
            self._ref_chip_mounted = False
        self._update_reference_status()
        # The lap panel's session-record chip: the conditions + tyres this recording was written
        # up with, over the lap times they qualify. Every load, because the view is rebuilt per
        # load and the chip belongs to the view.
        self.library_ctl.update_record_chip()
        # MARKS: the page emits intents, the window owns the store. Wired here (not in the view)
        # for the reason every other app-support store is — a view that reached into
        # ~/Library/Application Support would be a view that can lose a driver's notes.
        self.view.marks_panel.markActivated.connect(self._on_mark_activated)
        self.view.marks_panel.addRequested.connect(self.add_mark_at_playhead)
        self.view.marks_panel.editRequested.connect(self._on_mark_edit)
        self.view.marks_panel.extendRequested.connect(self._on_mark_extend)
        self.view.marks_panel.deleteRequested.connect(self._on_mark_delete)
        # A start-line drag re-cuts every lap, which moves which lap a mark SITS IN and which laps
        # are excluded — both of them things the marks surface reports. Re-derive from the same
        # seam the library entry and the session notice already hang off, so the Marks page can
        # never be showing the lap numbering of a segmentation two edits ago.
        self.view.timingEdited.connect(self._refresh_marks)
        self._refresh_marks()
        # The focus list (the training loop): the corners the driver promoted at this track, and
        # what THIS session is allowed to say about them. The panel asks, the library controller
        # writes — it owns that store.
        panel = getattr(self.view, "opportunities", None)
        if panel is not None:
            panel.focus_add_requested.connect(self.library_ctl.focus_add)
            panel.focus_remove_requested.connect(self.library_ctl.focus_remove)
            panel.focus_mark_dry_requested.connect(self.library_ctl.mark_sessions_dry)
            panel.focus_replace_requested.connect(self.library_ctl.focus_replace)
            panel.jump_requested.connect(self._jump_to_opportunity)
            panel.compare_pb_requested.connect(self._compare_with_previous_pb)
            panel.focus_show_requested.connect(self._show_focus_list)
        # The one-lap Δ chart's action is the same gesture again (`_sync_delta_pb_offer` decides
        # whether it is offered).
        plots = getattr(self.view, "plots", None)
        if plots is not None and hasattr(plots, "deltaActionRequested"):
            plots.deltaActionRequested.connect(self._compare_with_previous_pb)
        self.library_ctl.update_focus_list()

    def _build_ui_guarded(self, stage: str) -> Exception | None:
        """_build_ui with the ONE guarantee the loading card needs: a raise cannot strand the window
        on it. Returns None on success, else the exception — the CALLER decides what goes on screen,
        and every caller's fallback is a surface the user can act on.

        Why a return value rather than a fallback in here: the four callers want four different
        things back (a rolled-back session, the still-good session, the welcome state, the welcome
        state with a load error), and only they know which. What is shared is the invariant — the
        "Loading telemetry…" card, which carries a Cancel and nothing else, is never what a raise
        leaves behind.

        Broad by design. This does not catch a KNOWN failure mode; it catches the unknown one, in
        the one place where an unknown one strands the app. The exception is logged in full (the
        session log keeps the traceback for a bug report) and handed back, never swallowed."""
        try:
            self._build_ui()
        except Exception as exc:  # noqa: BLE001 — see the docstring: this is the anti-strand net
            _log.exception("could not build the session view (%s): %s: %s",
                           stage, type(exc).__name__, exc)
            return exc
        return None

    # Everything a successful load COMMITS about "which recording is open, and what the window says
    # about it". Named once, so the snapshot and the restore below cannot drift apart — which is how
    # the first version of this rollback put the session back while leaving the window titled after
    # the recording that failed, under a status line derived from that recording's sidecar.
    _LOAD_COMMIT_FLAGS = ("_sidecar_path", "_timing_restore_failed", "_timing_restore_unreadable",
                          "_tracks_unreadable", "_drop_notice")

    def _capture_load_commit(self) -> dict:
        """Snapshot the whole load commit, so a rollback can restore the window WHOLE.

        The four `_LOAD_COMMIT_FLAGS` after the sidecar path are the inputs `_session_notice` derives
        the untimed status line from — a load overwrites all of them (`:752-775`) before the view is
        built, so a rollback that restores only session/paths leaves the good session under the FAILED
        recording's notices: measured, a sticky and false "saved timing lines couldn't be read — the
        .pacer.json next to this recording is damaged", re-derived forever because the line is derived
        state, not a message. The window TITLE is the same class of bug one attribute over.

        `_drop_notice` is restored like the rest: a load's own notice becomes window state only once
        it lands (`_landed_notice`, after this snapshot), so what this captures is the notice of the
        session on screen."""
        state = {k: getattr(self, k, None) for k in self._LOAD_COMMIT_FLAGS}
        state["session"] = getattr(self, "session", None)
        state["paths"] = list(getattr(self, "_paths", []) or [])
        state["title"] = self.windowTitle()
        return state

    def _recover_from_build_failure(self, exc: Exception, paths: list[str], prev_commit: dict):
        """The load SUCCEEDED and the view build did not: put the window back on a reachable surface.

        THE SUCCESS PATH'S #164 DOOR. `_on_session_loaded` commits `self.session` and then builds
        the view; a `CentralView.__init__` that raises (a partially-valid session, a panel tripping
        on a degenerate channel) left the session committed, `self.view` None, the control-less
        "Loading telemetry…" card up FOREVER and `loadFinished` never emitted. And because the slot
        runs on a QUEUED connection, PySide prints the traceback and returns — measured: nothing
        else in the app ever learns the load ended. The FAILURE path was hardened against exactly
        this shape (see _on_load_failed); this is the same recovery for its twin.

        Recovery is a ROLLBACK, not a retry: the new session is the thing that could not be shown,
        so re-running _build_ui on it would raise again. The OUTGOING session had a working view a
        moment ago, so it is restored WHOLE — everything `_capture_load_commit` names moves back
        together (session, paths, sidecar, window title, and the flags `_session_notice` derives the
        status line from), then its view is rebuilt through the same guard. WHOLE is the operative
        word and it was not free: restoring only session/paths/sidecar left the good session titled
        after the recording that failed, under that recording's sticky sidecar notice.

        `_drop_notice` is RESTORED with the rest: the failed load's own sentence ("Opened <the doomed
        one>…") was only ever held with its token (`_load`), never written over the session's.

        With nothing to go back to (a first load), or if the rollback build raises too, the welcome
        empty state is what is left, and the half-committed session is dropped so every
        `hasattr(self, "session")` reader agrees with what is on screen.

        The dialog comes LAST, after the window is already back, for the reason the load-failure
        dialog states: the reassurance is only shown where it is TRUE and verifiable behind it."""
        offending = paths[0] if paths else "(no file)"
        detail = f"{type(exc).__name__}: {exc}"
        # One line: `_build_ui_guarded` has already logged this exception with its traceback.
        _log.warning("could not open %s: %s", offending, detail)
        restored = False
        if prev_commit["session"] is not None:
            self.session = prev_commit["session"]
            self._paths = list(prev_commit["paths"])
            self.setWindowTitle(prev_commit["title"])
            for flag in self._LOAD_COMMIT_FLAGS:
                setattr(self, flag, prev_commit[flag])
            restored = self._build_ui_guarded("restoring the previous session") is None
        if restored:
            self._apply_session_notice()
        else:
            self._drop_unshowable_session()
            self._show_welcome(error=VIEW_BUILD_FAILURE_MESSAGE, error_path=offending)
        tail = "\n\nYour loaded session is unchanged." if restored else ""
        box = QMessageBox(QMessageBox.Critical, f"{APP_NAME} — could not open recording",
                          f"{APP_NAME} read this recording, but couldn't build its session view."
                          f"\n\n{VIEW_BUILD_FAILURE_MESSAGE}\n\n{offending}{tail}", parent=self)
        box.setDetailedText(detail)
        box.exec()

    def _drop_unshowable_session(self):
        """Forget a session that has no view and cannot get one, so every `hasattr(self, "session")`
        reader agrees with the welcome state about to go on screen — the session-only menus included
        (they derive from this attribute, and `_show_welcome` re-syncs them right after). Left
        committed, the next gesture that reaches `self.view` raises again, from somewhere with no
        recovery at all.

        The sidecar link goes with it (it points at a recording that is no longer open), and so do
        the notice flags: `_session_notice` derives the untimed status line from them, and they
        describe a recording nothing on screen is showing."""
        if hasattr(self, "session"):
            del self.session
        for flag in self._LOAD_COMMIT_FLAGS:
            setattr(self, flag, None if flag in ("_sidecar_path", "_drop_notice") else False)

    def _tick(self):
        """The ~30 Hz timer slot, delegating to the current view's tick(); no-op before first load."""
        view = getattr(self, "view", None)
        if view is not None:
            view.tick()

    # ----------------------------------------------------- menu bar / information architecture
    def _build_menu(self):
        """Build the File / Coaching / View / Help menus on the persistent menu bar (survives the
        central-widget swap)."""
        menu = self.menuBar().addMenu("&File")
        self._open_action = menu.addAction("Open…")
        self._open_action.setShortcut(QKeySequence.Open)
        self._open_action.triggered.connect(self._open_file)
        # Re-open recent recordings (see LibraryController.sync_recent_menu).
        self._recent_menu = menu.addMenu("Open Recent")
        self._recent_menu.aboutToShow.connect(self.library_ctl.sync_recent_menu)
        self.library_ctl.sync_recent_menu()  # seed it once so it's populated before its first open
        self._full_action = menu.addAction("Load full recording")
        self._full_action.setToolTip(
            "Discover this recording's sibling chapters and load them as one continuous session")
        self._full_action.triggered.connect(self._load_full_recording)
        # File ▸ Export: the data-export actions (writers in export_data.py); greyed until a
        # session is loaded (synced on aboutToShow).
        self._export_menu = menu.addMenu("Export")
        self._export_laps_action = self._export_menu.addAction("Lap times (CSV)…")
        self._export_laps_action.setToolTip(
            "One row per lap: time, distance, entry speed, sector splits, per-corner metrics. "
            "Always written in metric units (km/h, m, s) whatever the display setting")
        self._export_laps_action.triggered.connect(self.exports.export_laps_csv)
        self._export_channels_action = self._export_menu.addAction("Lap channels (CSV)…")
        self._export_channels_action.setToolTip(
            "Per-sample channels of the selected lap: time, position, distance, speed, g. "
            "Always written in metric units (km/h, m, s) whatever the display setting")
        self._export_channels_action.triggered.connect(self.exports.export_channels_csv)
        self._export_report_action = self._export_menu.addAction("Session report (HTML)…")
        self._export_report_action.setToolTip(
            "A one-page self-contained report: session stats, lap table, map + chart snapshots — "
            "in the speed unit you're reading on screen")
        self._export_report_action.triggered.connect(self.exports.export_report)
        # N13's second half: the report's stats groups, as text, one keystroke from a chat window.
        # It is the report's OWN content (export_data.stats_summary_text) — the pasted block and
        # the exported page cannot say different things about the same session.
        self._copy_stats_action = self._export_menu.addAction("Copy stats summary")
        self._copy_stats_action.setToolTip(
            "Copy this session's statistics — pace, ideal lap, peaks, driving — as plain text, "
            "with the ideal lap's lap count, ready to paste into a chat")
        self._copy_stats_action.triggered.connect(self.exports.copy_stats_summary)
        # The shareable lap card (image): the one-tap social output. Two actions — save the PNG,
        # or copy it to the clipboard to paste straight into a chat. Greyed (in _sync_export_menu)
        # when there's no VERIFIED lap to brag about (an unverified/provisional time never becomes
        # a bragging card); the render itself honesty-stamps a data-quality-degraded time.
        self._export_menu.addSeparator()
        self._share_card_action = self._export_menu.addAction("Lap card (image)…")
        self._share_card_action.setToolTip(
            "Save a shareable lap card (PNG): your best lap, Δ to your ideal, the #1 corner to "
            "find time, and a speed map — the one-tap thing to post after a good session")
        self._share_card_action.triggered.connect(self.exports.export_share_card)
        self._copy_card_action = self._export_menu.addAction("Copy lap card")
        self._copy_card_action.setToolTip(
            "Copy the shareable lap card image to the clipboard — paste it straight into a chat")
        self._copy_card_action.triggered.connect(self._copy_share_card)
        # Its twin (share_lapstrip): the whole session as a bar per lap, under the lap card's gate
        # plus two clean laps (ExportController.gate_lapstrip).
        self._lapstrip_action = self._export_menu.addAction("Lap-strip card…")
        self._lapstrip_action.setToolTip(
            "Save a shareable lap-strip card (PNG): every lap of the session as a bar, in the "
            "order driven, the best one named")
        self._lapstrip_action.triggered.connect(self.exports.export_lapstrip_card)
        self._export_menu.setEnabled(False)  # no session yet at construction time
        menu.aboutToShow.connect(self.exports.sync_menu)
        # F9 video export: burns the overlays onto the footage (renderer in export_video.py).
        self._export_video_action = menu.addAction("Export overlay video…")
        self._export_video_action.setToolTip(
            "Render the selected lap with the on-screen overlays burned in (g-meter, Δ/speed, "
            "map inset, lap strip) to a shareable MP4")
        self._export_video_action.triggered.connect(self.exports.export_overlay_video)
        self._export_video_action.setEnabled(False)
        # The two-lap COMPARISON export (export_compare.py). Its own item rather than a scope row in
        # the overlay picker, because it is a different kind of clip: it is OF a pair, it has no
        # run-up, no shape choice and no alpha mode, and it exists only while the app is actually
        # comparing something — which is what gates it.
        self._export_compare_action = menu.addAction("Export comparison video…")
        self._export_compare_action.setToolTip(
            "Render the two laps you are comparing side by side, locked to the same point on "
            "TRACK rather than the same time on the clock, to a shareable MP4")
        self._export_compare_action.triggered.connect(self.exports.export_compare_video)
        self._export_compare_action.setEnabled(False)
        # File ▸ Library: the full browse + per-track PB chart over the session-library index.
        menu.addSeparator()
        self._library_action = menu.addAction("Library…")
        # ⌘L. The Library is the front door to every recording analysed before today — and it was
        # the one top-level surface with no key at all, three levels of pointer travel from
        # anywhere. L for Library; ⌘L was unbound here and carries no macOS-standard meaning in an
        # app with no location bar and no aliases. Documented through help_dialog.COMMANDS, which
        # is the one registry the ? card and the ⌘K palette are both generated from.
        self._library_action.setShortcut(QKeySequence("Ctrl+L"))  # ⌘L on macOS
        # The columns, NAMED AS THE DIALOG NAMES THEM. #211 renamed the fourth from "Theoretical"
        # to "Ideal lap" (library_dialog._HEADERS) and left this description of it behind, so the
        # menu item promised a column the dialog does not have; `laps` joins it here because the
        # dialog gained a LAPS column — the sample its two time columns are minima over. The
        # laps.csv trailer's "Theoretical best" is deliberately NOT renamed with either — that
        # label is a machine-readable contract (export_data.SUMMARY_ROWS), not a widget.
        # test_app_chrome reads library_dialog._HEADERS, so this string cannot drift again.
        self._library_action.setToolTip(
            "Browse your analyzed recordings (date / track / laps / best lap / ideal lap / "
            "conditions / tyres), re-open any of them, and see per-track PB progression")
        self._library_action.triggered.connect(self.library_ctl.open_library)
        # Its gate (a library exists) is read by the File menu's sync (ExportController.sync_menu), so
        # in a first-ever session ⌘L stayed dead after the first load until a menu was opened. The
        # key re-gates itself when pressed and says why when it stays off, as R and ⌘Z do.
        _ShortcutGate(self, self._library_action, self.exports.sync_menu)
        # THE OTHER HALF OF THE LIBRARY: what the app cannot know about a session. The index holds
        # the result (track, date, laps, best); this holds the conditions it was set in and the
        # kart it was set on, typed by the driver — the thing that decides whether two rows of that
        # index are comparable at all. Dormant until a session is loaded (there is nothing to write
        # up before that), synced in _sync_export_menu with the other session-scoped items.
        self._record_action = menu.addAction("Session record…")
        self._record_action.setToolTip(
            "Write up this session: conditions, tyres and kart setup. Two sessions' lap times are "
            "only comparable if these were — and Pacer never looks the weather up, so nothing "
            "leaves this Mac")
        self._record_action.triggered.connect(self.library_ctl.edit_current_record)
        # No session yet at construction time — seeded through the gate so the item is honest
        # before its menu is ever pulled down. (Not seeded via sync_record_action: that one asks
        # the library whether it would ACCEPT this recording, which is a real question only once a
        # session exists; the File menu's aboutToShow asks it from then on.)
        self._gate_action(self._record_action, False, LibraryController._NO_RECORD_REASON)
        # Gated as the menu opens, beside the export cluster's own sync. It is NOT part of that
        # cluster (nothing here leaves the app), so it gets its own one-line sync rather than a
        # clause inside ExportController.sync_menu.
        menu.aboutToShow.connect(self.library_ctl.sync_record_action)
        # Data portability: reveal the app-support folder that holds library.json (so the durable
        # index is findable), and back it up to a chosen file — turning it from an unrecoverable
        # blob into something the user can copy/restore. (Also surfaced in the Library dialog.)
        self._reveal_library_action = menu.addAction("Reveal library in Finder")
        self._reveal_library_action.setToolTip(
            "Open the folder that holds your library index (library.json), so you can find, copy "
            "or back it up yourself")
        self._reveal_library_action.triggered.connect(self.library_ctl.reveal_library)
        self._backup_library_action = menu.addAction("Back up library…")
        self._backup_library_action.setToolTip(
            "Save a copy of your library index (library.json) to a location you choose")
        self._backup_library_action.triggered.connect(self.library_ctl.backup_library)
        # Save the current placed start/sector lines as a named, reusable track in the database,
        # so a future recording at this location auto-detects with these timing lines in place.
        # Enabled (in _sync_export_menu) only when the session has usable timing lines.
        self._save_track_action = menu.addAction("Save as track…")
        self._save_track_action.setToolTip(
            "Promote this recording's start/finish (and sector) lines into a named track in your "
            "database, so the next recording at this circuit auto-detects them")
        self._save_track_action.triggered.connect(self._save_as_track)
        self._save_track_action.setEnabled(False)  # no session yet at construction time

        # Edit menu: Undo the last timing-line edit (Cmd+Z). Dragging the start/finish (or a sector)
        # line immediately re-segments AND overwrites the sidecar — a slightly-wrong nudge would
        # otherwise silently destroy the good timing lines + the PB / session-best baseline with no
        # way back. Undo restores the previous lines through the same re-segment/apply path (see
        # CentralView.undo_timing_lines). Disabled until there's a prior edit in this session.
        edit_menu = self.menuBar().addMenu("&Edit")
        self._undo_action = edit_menu.addAction("Undo timing-line edit")
        self._undo_action.setShortcut(QKeySequence.Undo)  # Cmd+Z on macOS
        self._undo_action.setToolTip(
            "Revert the last start/finish or sector-line drag (re-segments and restores the "
            "previous lap timing + session-best baseline)")
        self._undo_action.triggered.connect(self._undo_timing)
        self._undo_action.setEnabled(False)  # no session / no edit yet
        _ShortcutGate(self, self._undo_action, self._sync_edit_menu)
        # …and the STANDING way back, for when Undo can no longer reach it. Undo is per-session
        # history; the loader's own placement is recomputed on every load, so this item works on a
        # recording opened months after the bad drag was saved into its sidecar (QA W3-01, where a
        # 12 m mis-drag moved the session best 4.2% and no control in the app could put it back).
        # Its label is set per session in _sync_edit_menu — on a detected track the line it restores
        # is the TRACK's, not an auto-fit.
        self._revert_action = edit_menu.addAction(self._REVERT_FITTED_LABEL)
        self._revert_action.setToolTip(
            "Put the start/finish line back where it was placed when this recording was opened, "
            "and go back to treating the lap times as provisional. Sector lines are not affected")
        self._revert_action.triggered.connect(self._revert_timing_to_fitted)
        self._revert_action.setEnabled(False)  # no session yet
        edit_menu.aboutToShow.connect(self._sync_edit_menu)

        # Coaching menu: the comparison / coaching surface (reference load/clear/compare +
        # Opportunities). Named "Coaching" to match the product positioning and the docs/docstrings
        # (studio/README.md, coaching_panel.py) — its items are all coaching/analysis surfaces.
        coaching_menu = self.menuBar().addMenu("&Coaching")
        # The footage probe first (slots run in connection order), so the sync it feeds reads
        # this opening's answer — the ⌘K palette primes the same signal.
        coaching_menu.aboutToShow.connect(self._probe_previous_pb_footage)
        coaching_menu.aboutToShow.connect(self._sync_coaching_menu)
        self._ref_action = coaching_menu.addAction("Load reference recording…")
        self._ref_action.setToolTip(
            "Race a friend's GoPro: pick another recording of this track (yours or a friend's) to "
            "compare side-by-side — its best lap becomes the Δ / map / table reference instead of "
            "this session's own best lap. The track is matched by GPS location, so it works even "
            "when the track isn't in the database.")
        self._ref_action.triggered.connect(self._load_reference_file)
        self._clear_ref_action = coaching_menu.addAction("Clear reference")
        self._clear_ref_action.setToolTip("Revert the Δ / map / table reference to this "
                                          "session's own best lap")
        self._clear_ref_action.triggered.connect(self._clear_reference)
        # Seeded through the gate, not a bare setEnabled: these two are owned by
        # _apply_reference_change, which does not run until a session exists — so on the welcome
        # screen this seed is the ONLY thing that ever speaks for them.
        self._gate_action(self._clear_ref_action, False, self._NO_REFERENCE_REASON)
        # Cross-recording video compare (pane A = this lap, pane B = the reference's lap); distinct
        # from the same-recording "Compare videos" toggle. Enabled only when a reference is loaded.
        self._cross_compare_action = coaching_menu.addAction("Compare vs reference recording")
        self._cross_compare_action.setToolTip(
            "Side-by-side: this recording's lap (left) vs the loaded reference recording's lap "
            "(right), each playing its own footage. Load a reference recording first.")
        self._cross_compare_action.triggered.connect(self._enter_cross_compare)
        self._gate_action(self._cross_compare_action, False, self._NO_REFERENCE_REASON)
        # The PB moment's one gesture, kept past the moment (QA JOURNEY-1). It lived on the debrief
        # and the PB card only: the first tab click ends the one, the other leaves after 6 s, and
        # what was left was the three-step detour above — Load reference…, find 30 Aug's folder,
        # Compare vs reference. Enabled while this session's new PB knows the row it beat.
        self._pb_compare_action = coaching_menu.addAction(DEBRIEF_COMPARE)
        self._pb_compare_action.setToolTip(
            "Load the recording that held your previous best at this track as the reference, and "
            "play the two best laps side by side — the debrief's button, kept for after it.")
        self._pb_compare_action.triggered.connect(self._compare_with_previous_pb)
        self._gate_action(self._pb_compare_action, False, self._NO_SESSION_REFERENCE_REASON)
        # F10 Opportunities: the Coaching page full-window — every corner ranked by time lost vs
        # your own best lap. It opened a modal copy of that ranking until R11 (one ranking, one
        # place); the page now carries the modal's bars and Jump buttons wherever it has the room.
        coaching_menu.addSeparator()
        self._opportunities_action = coaching_menu.addAction("Opportunities")
        self._opportunities_action.setToolTip(
            "Where to find time vs your own best lap: the Coaching page, full-window — every corner "
            "ranked by realistic time lost (median of your clean laps), each with the measured "
            "reason, where in the corner it goes and a jump-to. Again restores the grid.")
        self._opportunities_action.triggered.connect(self._open_opportunities)
        # The focus list had no name outside the Coaching page's own buttons, so ⌘K "focus" found
        # nothing (board review UX-9e). Two menu rows the palette harvests: go to the list, and the
        # page's Add button made from anywhere — gated on that button's own state and words.
        self._focus_show_action = coaching_menu.addAction("Show focus list")
        self._focus_show_action.setToolTip(
            "The corners you chose to work on at this track, and whether they moved: the Coaching "
            "page full-window, where the list always has room. Esc brings the grid back.")
        self._focus_show_action.triggered.connect(self._show_focus_list)
        self._focus_add_action = coaching_menu.addAction("Add selected corner to focus list")
        self._focus_add_action.setToolTip(
            "Put the corner selected on the Coaching page on this track's focus list")
        self._focus_add_action.triggered.connect(self._focus_add_selected)

        # Left-column declutter (the "calm default"): fully show/hide the coaching panel and the
        # excluded strip. Mirrors the consistency toggle EXACTLY — a checkable QAction whose state is
        # persisted on the window (via prefs) and applied to each fresh CentralView on reload. These
        # HIDE the whole panel (header included); the in-place chevron on each panel only collapses
        # its body. Both default SHOWN (the calm default keeps the re-open header visible) — coaching
        # ships collapsed, excluded ships as its own one-liner.
        view_menu = self.menuBar().addMenu("&View")
        view_menu.aboutToShow.connect(self._sync_view_menu)
        # ⌘K over everything the app can do. FIRST in the View menu because it is the way to find
        # the other thirty items rather than one of them; it is on the persistent window, so it
        # works on the welcome screen too (where most of what it lists is greyed, honestly).
        self._palette_action = view_menu.addAction("Command palette…")
        self._palette_action.setShortcut(QKeySequence("Ctrl+K"))  # ⌘K on macOS
        self._palette_action.setToolTip(
            "Find and run any command by typing its name (⌘K) — every menu item plus the "
            "keyboard-only toggles, with the key that runs it")
        self._palette_action.triggered.connect(self.show_command_palette)
        view_menu.addSeparator()
        # Whole-window full screen (the native macOS ⌘⌃F): a checkable toggle whose text flips
        # Enter/Exit. The macOS green traffic-light already gives native fullscreen for a QMainWindow;
        # this is the menu item + keyboard shortcut on top of it, kept in sync via changeEvent. Esc
        # also exits (keyPressEvent). Parented to the persistent window so it survives every view swap.
        self._fullscreen_action = view_menu.addAction("Enter Full Screen")
        self._fullscreen_action.setShortcut(QKeySequence.FullScreen)  # ⌘⌃F on macOS
        self._fullscreen_action.setToolTip(
            "Show Pacer full screen (⌘⌃F). Press Esc or ⌘⌃F again to exit.")
        self._fullscreen_action.triggered.connect(self._toggle_fullscreen)
        # One-action route to the full-window statistics dashboard: flip the lap panel to its
        # Stats page + maximize it (CentralView.show_stats_maximized; a second trigger restores
        # the grid). Parented to the persistent window; a no-op before a session is loaded.
        self._stats_action = view_menu.addAction("Session statistics")
        self._stats_action.setShortcut(QKeySequence("Ctrl+Shift+S"))  # ⌘⇧S on macOS
        self._stats_action.setToolTip(
            "Open the session-statistics dashboard full-window (⌘⇧S): totals, pace "
            "distribution, top speed, peak g, the g-g friction circle, brake/coast totals "
            "and a per-lap table. Press again (or ⤢) to restore the grid.")
        self._stats_action.triggered.connect(self._show_session_statistics)
        # Lap race: every clean lap leaves the start line together as a dot on the map, each on its
        # own lap clock (studio/race_controller.py). Checkable, so the item shows a race is on; R
        # was the one unbound letter that names it. Gated in _sync_view_menu: a disabled action's
        # shortcut is inert, and its reason is what the item and the ⌘K row say.
        self._race_action = view_menu.addAction("Lap race")
        self._race_action.setCheckable(True)
        self._race_action.setShortcut(QKeySequence("R"))
        self._race_action.setToolTip(
            "Lap race (R): every clean lap leaves the start line together on the map, each on its "
            "own lap clock, grouped in packs where the timing cannot split them. Space plays and "
            "pauses it, [ and ] change its speed, Esc ends it.")
        self._race_action.triggered.connect(self.toggle_lap_race)
        # Both gate on state their menu sync does not hear change (the map on screen; the view):
        # their keys re-gate when pressed and say why when they stay off (`_ShortcutGate`).
        # Follow the race: the race card's crosshair button, as a menu item and a key. Only during
        # a race; the choice is remembered, so the next race starts in it.
        self._race_follow_action = view_menu.addAction("Follow the race")
        self._race_follow_action.setCheckable(True)
        self._race_follow_action.setChecked(self._race_follow)
        self._race_follow_action.setShortcut(QKeySequence("Shift+R"))
        self._race_follow_action.setToolTip(
            "Follow the race (⇧R): during a Lap race the map zooms in on the field and moves with "
            "it, with a scale bar; off puts your view back exactly.")
        self._race_follow_action.triggered.connect(self.toggle_race_follow)
        for action in (self._stats_action, self._race_action, self._race_follow_action):
            _ShortcutGate(self, action, self._sync_view_menu)
        view_menu.addSeparator()
        # The corner walk: ONE pass per press, never a reel (refused-2026-09 §31). ⌥ beside the
        # arrows that already step the video (← / → a second, ⇧ five): ⌥ steps a corner. A
        # QAction, so a focused table's own ←/→ never swallows it, and ⌘K harvests both.
        self._prev_corner_action = view_menu.addAction("Previous corner pass")
        self._prev_corner_action.setShortcut(QKeySequence("Alt+Left"))
        self._prev_corner_action.triggered.connect(lambda: self._step_corner_pass(-1))
        self._next_corner_action = view_menu.addAction("Next corner pass")
        self._next_corner_action.setShortcut(QKeySequence("Alt+Right"))
        self._next_corner_action.triggered.connect(lambda: self._step_corner_pass(+1))
        for action in (self._prev_corner_action, self._next_corner_action):
            # A HELD key is not a walk through the lap: Qt's auto-repeat would play one pass per
            # repeat, C1 → C7 in under a second — the reel §31 refuses. One press, one pass.
            action.setAutoRepeat(False)
            action.setToolTip(
                "Play the previous / next corner's pass: on the lap of the pass you are studying "
                "(from Corners ▸ Quickest passes, that corner's quickest), else around the "
                "playhead. One pass per press.")
        view_menu.addSeparator()
        # The lap panel's pages are REAL tabs now (Laps · Corners · Stats · Coaching · Marks,
        # digits 1-5) — the old show/hide toggles for the coaching + consistency strips died with the
        # strips themselves. Only the excluded strip (inside the Laps page) keeps a toggle.
        self._excluded_action = view_menu.addAction("Show excluded laps")
        self._excluded_action.setCheckable(True)
        self._excluded_action.setChecked(self._excluded_visible)
        self._excluded_action.setToolTip(
            "Show the ⊘ excluded-laps strip under the lap table — laps the median band left out of "
            "your times and bests (a mis-segmented, out- or in-lap). Only ever shown when there are "
            "any; click its header to expand the list.")
        self._excluded_action.toggled.connect(self._on_excluded_toggled)

        # View ▸ Units: the speed display unit (km/h default). Two mutually-exclusive checkable
        # items in a QActionGroup; flipping one persists the choice + refreshes the open views live.
        units_menu = view_menu.addMenu("Units")
        units_menu.setToolTip("Speed display unit (km/h ↔ mph). Distances stay in metres.")
        self._unit_group = QActionGroup(self)
        self._unit_group.setExclusive(True)
        self._unit_actions: dict[str, object] = {}
        for unit, label in ((units.KMH, "km/h"), (units.MPH, "mph")):
            act = units_menu.addAction(label)
            act.setCheckable(True)
            act.setChecked(self._speed_unit == unit)
            act.setData(unit)
            self._unit_group.addAction(act)
            self._unit_actions[unit] = act
            act.triggered.connect(lambda checked, u=unit: checked and self._on_unit_selected(u))

        # View ▸ Colour-blind-safe cues: swap the red/green delta + best colours for a blue/orange
        # deuteranopia-safe pair across the delta readout, lap table and rainbow map. Off by default
        # (no change for existing users); the choice persists across relaunches (prefs).
        self._colorblind_action = view_menu.addAction(COLOURBLIND_MENU_ITEM)
        self._colorblind_action.setCheckable(True)
        self._colorblind_action.setChecked(self._colorblind)
        self._colorblind_action.setToolTip(
            "Swap the red/green ahead/behind + best-lap colours for a colour-blind-safe blue/orange "
            "palette (across the Δ readout, lap table and track-map rainbow). The non-colour cues "
            "(± sign, ▲/▼ arrows, ★ best marks) are always shown regardless of this setting.")
        self._colorblind_action.toggled.connect(self._on_colorblind_toggled)

        # View ▸ Reduce motion: the app's one transition (the Δ readout counting to its new value
        # after a jump) ends at once. Checked by default when macOS's own Reduce Motion is on; a
        # click here is remembered and wins over the system (studio/motion.py).
        self._reduce_motion_action = view_menu.addAction("Reduce motion")
        self._reduce_motion_action.setCheckable(True)
        self._reduce_motion_action.setChecked(motion.reduce_motion())
        self._reduce_motion_action.setToolTip(
            "Show the Δ readout's new value at once after a seek, instead of "
            "counting to it. Follows the system's Reduce Motion: set it to match the system and "
            "it follows the system again.")
        self._reduce_motion_action.toggled.connect(self._on_reduce_motion_toggled)

        # Help menu: the shortcut reference (also F1 / ?) and an About card (help_dialog.py).
        #
        # ELLIPSIS CONVENTION (recorded because a QA pass inferred the wrong one and filed against
        # it — QA L1-10): a trailing "…" means the command needs MORE INFORMATION before it can
        # complete (Apple's rule), NOT "it opens a dialog". So "Open…", "Save as track…" and
        # "Back up library…" carry one — each raises a picker — while "Keyboard shortcuts",
        # "Your data && privacy" and "About {APP_NAME}" correctly do not: they open a card that
        # asks the user for nothing. "Enter/Exit Full Screen" and "About …" keep macOS's own
        # Title-case wording for the two items every Mac app shares; the sentence case elsewhere
        # is the house style. The one real outlier WAS Coaching ▸ "Opportunities…" — an
        # informational ranking that asks the user for nothing — and it is fixed: the item is
        # "Opportunities" and coaching_panel.py's in-app pointer copy lost the ellipsis in the same
        # change. tests/test_app_chrome.py asserts that copy against the ACTION's own text rather
        # than against a second literal, which is how the pair drifted apart in the first place.
        help_menu = self.menuBar().addMenu("&Help")
        self._shortcuts_action = help_menu.addAction("Keyboard shortcuts")
        self._shortcuts_action.setShortcut(QKeySequence(Qt.Key_F1))
        self._shortcuts_action.setToolTip(
            "List the keyboard shortcuts and the key drag interactions (chart scrub, start/finish "
            "line)")
        self._shortcuts_action.triggered.connect(self._show_shortcuts)
        self._privacy_action = help_menu.addAction("Your data && privacy")
        self._privacy_action.setToolTip(
            "What Pacer stores on this Mac (all local/offline) and how to remove it")
        self._privacy_action.triggered.connect(self._show_privacy)
        self._about_action = help_menu.addAction(f"About {APP_NAME}")
        self._about_action.setToolTip(f"What {APP_NAME} is and what it does")
        self._about_action.triggered.connect(self._show_about)
        self._report_action = help_menu.addAction("Report a problem…")
        self._report_action.setToolTip(
            "Open a new issue on GitHub (include your GoPro model/firmware and what you were doing)")
        self._report_action.triggered.connect(self._report_problem)

        # Seed the session-dependent enablement once, so the welcome screen opens with the
        # session-only items already greyed (and their shortcuts inert) rather than waiting for
        # the user to pull the menu down. _build_ui re-runs them after every load.
        #
        # FOUR SYNCS, not just the two that L1-06 needed. A gated item now carries its reason in
        # its LABEL, so "greyed" and "says why" are one fact and both have to be true from the
        # first paint: seeding only some of them left the File and Edit items renaming themselves
        # the first time anything asked — which is what `test_opening_the_palette_does_not_destroy
        # _the_menu_bar` saw, reading the bar before the palette primed it and again after. The
        # gate is idempotent, so a seed costs one pass over ~20 actions and makes every later sync
        # a no-op until the state actually changes.
        self._sync_coaching_menu()
        self._sync_view_menu()
        self._sync_edit_menu()
        self.exports.sync_menu()

    def _sync_coaching_menu(self):
        """Grey Coaching's session-only items out until a session is loaded (the Coaching menu's
        aboutToShow, mirroring _sync_export_menu / _sync_edit_menu). Both handlers early-return
        with no session, so before this the welcome screen offered a reference picker and an
        Opportunities item that did literally nothing (QA L1-06). Clear reference / Compare vs
        reference stay owned by _apply_reference_change — a reference cannot exist without a
        session, so they are already off here."""
        has = hasattr(self, "session")
        for name, reason in (("_ref_action", self._NO_SESSION_REFERENCE_REASON),
                             ("_opportunities_action", self._NO_SESSION_COACHING_REASON),
                             ("_focus_show_action", self._NO_SESSION_COACHING_REASON)):
            action = getattr(self, name, None)
            if action is not None:
                self._gate_action(action, has, reason)
        # A recording with no GPS takes no reference (no location to match, no best lap to measure
        # against): both reference loaders go off, saying so, instead of loading one to refuse it.
        no_gps = has and data_quality.no_start_line(self.session)
        if no_gps and getattr(self, "_ref_action", None) is not None:
            self._gate_action(self._ref_action, False, data_quality.NO_GPS_NO_REFERENCE)
        pb = getattr(self, "_pb_compare_action", None)
        if pb is not None and no_gps:
            self._gate_action(pb, False, data_quality.NO_GPS_NO_REFERENCE)
        elif pb is not None:
            row = getattr(getattr(self, "library_ctl", None), "previous_pb", None)
            probe = getattr(self, "_pb_footage_probe", None)
            if has and row is not None and probe is not None and probe[0] is row and probe[1]:
                self._gate_action(pb, False, self._previous_pb_missing_reason(row, probe[2]))
            else:
                self._gate_action(pb, has and row is not None, self._NO_PREVIOUS_PB_REASON
                                  if has else self._NO_SESSION_REFERENCE_REASON)
        add = getattr(self, "_focus_add_action", None)
        if add is not None:
            block = getattr(getattr(getattr(self, "view", None), "opportunities", None),
                            "focus_block", None)
            ok, why = block.add_state() if block is not None else \
                (False, self._NO_SESSION_COACHING_REASON)
            self._gate_action(add, ok, why)

    def _probe_previous_pb_footage(self) -> None:
        """Ask the disk, once per opening of the Coaching menu, whether the previous PB's footage
        is still where Pacer saw it (REG2-3), for `_sync_coaching_menu` to gate on. Here, not in
        the sync, which also runs on every load and reference change: a path on a disconnected
        drive can make `exists` slow, and a menu opening is the moment the answer is read. The
        answer is kept with the row it is about, so a new session's row is never judged by it."""
        row = getattr(getattr(self, "library_ctl", None), "previous_pb", None)
        self._pb_footage_probe = None if row is None else (row, *missing_footage(row))

    @staticmethod
    def _previous_pb_missing_reason(row: dict, missing: str | None) -> str:
        """The gate reason for "Compare with your previous PB" when its footage is already known
        missing: the item reads "… — its footage (2026-08-30) is missing", and the tooltip carries
        the whole sentence the click's modal used to say (which file, missing from where)."""
        when = f" ({row['date']})" if row.get("date") else ""
        head = f"its footage{when} is missing" if missing else "no footage on record"
        tail = previous_pb_missing_text(row, missing)
        # Lower-case after the dash, as every other gate reason reads ("Open a recording first —
        # the ranking is over your own laps.").
        return f"{head[0].upper()}{head[1:]}{MENU_REASON_SEP}{tail[0].lower()}{tail[1:]}"

    def _show_focus_list(self):
        """Coaching ▸ Show focus list, and the Coaching page's one-line list: the list WHOLE, on
        the Coaching page maximized (``CentralView.show_focus_list``). It only switched to the tab
        until QA JOURNEY-1, which at the owner's grid showed the same page with the list still
        hidden. Video focus is left first, as a PB compare leaves it: its fullscreen belongs to
        the video panel this maximize would replace."""
        view = getattr(self, "view", None)
        if getattr(self, "session", None) is None or not hasattr(view, "show_focus_list"):
            return
        if getattr(view, "is_video_focused", lambda: False)():
            view.set_video_focus(False)
        view.show_focus_list()

    def _focus_add_selected(self):
        """Coaching ▸ Add selected corner to focus list: exactly the Coaching page's Add button,
        which does nothing while it is disabled."""
        block = getattr(getattr(getattr(self, "view", None), "opportunities", None),
                        "focus_block", None)
        if block is not None:
            block.add_button.click()

    def _sync_view_menu(self):
        """Grey View's session-only items out until a view exists (the View menu's aboutToShow).
        Full screen, Units and the colour-blind palette all work on the welcome screen and stay
        enabled; ⌘⇧S Session statistics and the excluded-laps toggle both need a CentralView, and
        a disabled QAction's shortcut is inert too — which is what makes ⌘⇧S stop being a silent
        no-op before the first load (QA L1-06)."""
        has_view = getattr(self, "view", None) is not None
        for name, reason in (("_stats_action", self._NO_SESSION_STATS_REASON),
                             ("_excluded_action", self._NO_SESSION_EXCLUDED_REASON)):
            action = getattr(self, name, None)
            if action is not None:
                self._gate_action(action, has_view, reason)
        race = getattr(self, "_race_action", None)
        if race is not None:
            view = self.view if has_view else None
            racing = self._racing()
            can = bool(getattr(view, "can_race", lambda: False)())
            shown = bool(getattr(view, "map_on_screen", lambda: True)())
            reason = (self._NO_SESSION_RACE_REASON if view is None else NO_RACE_REASON if not can
                      else self._NO_MAP_RACE_REASON)
            self._gate_action(race, racing or (can and shown), reason)
            race.setChecked(racing)
        follow = getattr(self, "_race_follow_action", None)
        if follow is not None:
            self._gate_action(follow, self._racing(), self._NO_RACE_FOLLOW_REASON)
            follow.setChecked(self._race_follow)

    def _show_shortcuts(self):
        """Help ▸ Keyboard shortcuts (also F1 / ?): the read-only shortcut reference."""
        ShortcutsDialog(self).exec()

    def _show_about(self):
        """Help ▸ About Pacer Studio: the small themed About card (name / tagline / blurb)."""
        AboutDialog(self).exec()

    def _report_problem(self):
        """Help ▸ Report a problem…: open the GitHub new-issue page in the browser — a support
        channel so a user who hits one of the confidently-wrong-input cases has somewhere to go
        (there is no crash reporting / telemetry; nothing is sent automatically)."""
        QDesktopServices.openUrl(QUrl(ISSUES_URL))

    def _show_privacy(self):
        """Help ▸ Your data & privacy: the local-data disclosure card (what Pacer stores + how to
        remove it). All local/offline; the copy lives in help_dialog.PRIVACY_PARAGRAPHS."""
        PrivacyDialog(self).exec()

    # ----------------------------------------------------- timing-line undo (Edit ▸ Undo)
    def _sync_edit_menu(self):
        """Enable each Edit item only when it would do something on the current session: Undo when
        there's a prior timing-line edit in THIS session's history, Revert when the start/finish
        line is somewhere other than where the loader put it.
        Connected to the Edit menu's aboutToShow AND refreshed live via the view's timingEdited
        signal (so the shortcut's enabled state tracks each drag), so neither _load nor _on_lines
        needs to reach into the menu. getattr-guarded — _build_ui can run before _build_menu in a
        partial test harness (test_central_view_realqt builds the UI without the menu bar)."""
        session = getattr(self, "session", None)
        action = getattr(self, "_undo_action", None)
        if action is not None:
            self._gate_action(action, bool(session is not None and session.can_undo_timing()),
                              self._NO_SESSION_TIMING_REASON if session is None
                              else self._NOTHING_TO_UNDO_REASON)
        revert = getattr(self, "_revert_action", None)
        if revert is not None:
            # Named for the line it would actually restore: "auto-fitted" is a lie on a detected
            # track, where the loader placed the TRACK's registered line. It goes through the gate
            # as `text=` rather than setText, so the per-session rename and the greyed-out reason
            # clause cannot both try to own this item's label.
            self._gate_action(revert, bool(session is not None and session.can_revert_timing()),
                              self._NO_SESSION_TIMING_REASON if session is None
                              else self._NOTHING_TO_REVERT_REASON,
                              text=(self._REVERT_TRACK_LABEL
                                    if getattr(session, "track_name", None) is not None
                                    else self._REVERT_FITTED_LABEL))

    def _undo_timing(self):
        """Edit ▸ Undo (Cmd+Z): revert the last timing-line edit via the current view. No-op when
        nothing is loaded or there's no prior edit (the action is disabled there too).

        The confirmation NAMES WHAT CAME BACK (central_view.undo_summary over the view's measured
        outcome). It used to be one fixed string — "reverted the last start/finish-line edit" —
        printed even for the undos that only restored sector lines and never touched the start line
        (QA W3-03); the map's plate says the same sentence in the same frame."""
        view = getattr(self, "view", None)
        if view is None:
            return
        outcome = view.undo_timing_lines()
        if outcome is not None:
            self.statusBar().showMessage(undo_summary(outcome), STATUS_MS)

    def _revert_timing_to_fitted(self):
        """Edit ▸ Revert start/finish line: put the start line back where the loader placed it.

        The way back that does NOT expire with the session (see Session.revert_timing_to_fitted).
        Goes through the view so the restored line takes the same road as an undo — map handles,
        derived views, sidecar — and the trust surfaces pick up the demotion back to Provisional."""
        view = getattr(self, "view", None)
        if view is None or not view.revert_timing_to_fitted():
            return
        self._apply_session_notice()  # the line is auto-fitted again; the untimed notice says so
        self.statusBar().showMessage(
            "put the start/finish line back where it was when this recording was opened "
            "(⌘Z undoes this)", STATUS_MS)

    # ----------------------------------------------------- keyboard shortcuts
    def _build_shortcuts(self):
        """Window-level playback shortcuts: Space (play/pause), M (mute), G (g-meter overlay),
        C (compare mode), [ / ] (playback rate), D (chart datum cursor), N (walk the Δ losses).
        Parented to the window so they survive every view swap; every handler is one of the NAMED
        command methods below, which is what lets the ⌘K palette and the ? card offer the same
        commands this binds (help_dialog.COMMANDS carries the method name). G / C go through the
        button, so a disabled one gates its key and says why (`_press_or_say`). ←/→ stepping is
        handled in keyPressEvent, not here, so the lap table keeps its arrow navigation."""
        def shortcut(key, handler):
            sc = QShortcut(QKeySequence(key), self)
            sc.setContext(Qt.WindowShortcut)
            sc.activated.connect(handler)

        # ...except while the keyboard has put the focus on a button: then Space presses it
        # (`KeyboardPress`, asked by `event` and `focusNextPrevChild`).
        self._keyboard_press = KeyboardPress(self)
        shortcut(Qt.Key_Space, self.toggle_playback)
        shortcut(Qt.Key_M, self.toggle_mute)
        shortcut(Qt.Key_G, self.toggle_gmeter)
        shortcut(Qt.Key_C, self.toggle_compare)
        # [ / ] → one rung down / up the playback-rate ladder. VLC's keys, and the two brackets are
        # unclaimed here; the picker in the transport is the same control with a visible state.
        shortcut(Qt.Key_BracketLeft, self.slower_playback)
        shortcut(Qt.Key_BracketRight, self.faster_playback)
        # L → loop the pass playing (the transport's Loop toggle, shown only while there is one).
        shortcut(Qt.Key_L, self.toggle_pass_loop)
        # I → the live readout over the fullscreen video (I for information, the players' key).
        shortcut(Qt.Key_I, self.toggle_live_readout)
        # D / N → the charts' two instrument gestures: drop-or-clear the datum (second) cursor, and
        # walk the biggest Δ losses of the lap. Both live on the charts because that is what they
        # measure; both are window-level because that is where every other gesture here is.
        shortcut(Qt.Key_D, self.toggle_datum)
        shortcut(Qt.Key_N, self.jump_to_next_loss)
        # B / , / . → the marks cluster: drop one at the playhead, then walk them. `,` and `.` are
        # the media-player convention for step-by-step navigation and were both unbound; `B` is for
        # bookmark (`M` is mute and has been since the first transport).
        shortcut(Qt.Key_B, self.add_mark_at_playhead)
        shortcut(Qt.Key_Comma, self.jump_to_previous_mark)
        shortcut(Qt.Key_Period, self.jump_to_next_mark)
        # 1-5 → the lap panel's tabs (Laps · Corners · Stats · Coaching · Marks); no-op before a load.
        for digit, handler in ((Qt.Key_1, self.show_laps_tab), (Qt.Key_2, self.show_corners_tab),
                               (Qt.Key_3, self.show_stats_tab),
                               (Qt.Key_4, self.show_coaching_tab),
                               (Qt.Key_5, self.show_marks_tab)):
            shortcut(digit, handler)
        # ? → shortcut reference (keep in sync with help_dialog.COMMANDS).
        shortcut(Qt.Key_Question, self._show_shortcuts)

    def _video_do(self, fn):
        """Run `fn` against the current VideoView, resolved at call time (since _build_ui swaps it);
        no-op before the first load."""
        view = getattr(self, "view", None)
        if view is not None:
            fn(view.video)

    def _plots_do(self, fn):
        """The charts' twin of `_video_do` — resolve the live PlotsView at call time (the view is
        swapped per load) and run `fn` on it; no-op before the first load."""
        view = getattr(self, "view", None)
        if view is not None:
            fn(view.plots)

    # ----------------------------------------------------- the named commands
    # ONE METHOD PER COMMAND, and they are public on purpose: `help_dialog.COMMANDS` names each of
    # them as the `run` of its row, so the ⌘K palette invokes exactly what the key binds and the ?
    # card documents. They were lambdas inside _build_shortcuts, which is a perfectly good way to
    # bind a key and no way at all to offer the same action from a second surface.
    # Every one is a no-op before a recording is loaded (via _video_do / the view guard), which is
    # what the keys already did.
    def toggle_playback(self):
        """Play / pause the video (Space) — or the Lap Race, while one runs."""
        if self._racing():
            self.view.race.toggle_play()
            return
        # A compare at a corner: one transport for the PAIR (CompareController.toggle_pair).
        if getattr(getattr(self, "view", None), "toggle_pair_playback", lambda: False)():
            return
        self._video_do(lambda v: v.toggle())

    def step_frame_forward(self):
        """⌥⇧→: one video frame forward (`VideoView.step_frame`; both panes in a compare)."""
        self._step_frames(1)

    def step_frame_back(self):
        """⌥⇧←: one video frame back."""
        self._step_frames(-1)

    def _step_frames(self, frames: int) -> None:
        """Both frame-step doors (the keys and ⌘K). WHERE THERE IS NO PICTURE THERE IS NO FRAME: a
        chapter with no video track (or whose file would not open) has no frame rate to step by
        (`PlayerPane.frame_period_s` is None) — a one-chapter recording has none anywhere — so
        the step did nothing and said nothing. It says why, in the shell's own sentence; ← / →
        still move the playhead there."""
        view = getattr(self, "view", None)
        if view is None or view.video.step_frame(frames):
            return
        why = view.no_picture_reason() if hasattr(view, "no_picture_reason") else ""
        if why:
            self.statusBar().showMessage(f"no frames to step: {why}", STATUS_MS)

    def toggle_pass_loop(self):
        """Loop the pass the video is playing (L) — a Corners ▸ Quickest passes row's, or the pair
        of passes a compare at a corner shows (both videos, `CentralView.toggle_pair_loop`). With
        no pass it says where one comes from instead of doing nothing."""
        view = getattr(self, "view", None)
        if view is not None and getattr(view, "toggle_pair_loop", lambda: False)():
            return
        if view is not None and not view.video.toggle_pass_loop():
            comparing = getattr(view, "_comparing", lambda: False)()
            self.statusBar().showMessage(LOOP_OFF_IN_COMPARE if comparing else NO_PASS_TO_LOOP,
                                         STATUS_MS)

    def toggle_live_readout(self):
        """The live readout over the fullscreen video, off / on (I). It only ever shows while the
        video fills the screen, so outside that the status line says where it lives."""
        view = getattr(self, "view", None)
        if view is None:
            return
        on = view.video.toggle_live_readout()
        if not view.is_video_focused():
            self.statusBar().showMessage(READOUT_ON if on else READOUT_OFF, STATUS_MS)

    def _racing(self) -> bool:
        view = getattr(self, "view", None)
        return view is not None and getattr(view, "is_racing", lambda: False)()

    def toggle_lap_race(self):
        """View ▸ Lap race (R): start the race on the map, or end it. A start the view refuses
        (the menu or ⌘K row ran on a gate that has since shut) says why, as the key does."""
        view = getattr(self, "view", None)
        if view is not None:
            racing = self._racing()
            if not racing and view.can_race() and view.map_on_screen():
                # A pass playing is left first, so Slow gives back the driver's own speed
                # before the race reads it (the race would otherwise start at 0.25×).
                view.video.leave_pass()
            # The race starts at the transport's rate, on its ladder (0.25× … 2×).
            started = view.toggle_lap_race(view.video.playback_rate(), PLAYBACK_RATES)
            if not racing and not started:
                self._sync_view_menu()
                self.statusBar().showMessage(gate_refusal(self._race_action), STATUS_MS)
        self._sync_view_menu()

    def toggle_race_follow(self):
        """View ▸ Follow the race (⇧R): the race's map follows the field, or puts the view back."""
        view = getattr(self, "view", None)
        if view is not None and self._racing():
            view.race.toggle_follow()
        self._sync_view_menu()

    def _on_race_follow(self, on: bool):
        """Follow changed (the menu, ⇧R or the card's button): remember it, guarded like the
        other View choices, and keep the menu item's tick in step."""
        self._race_follow = bool(on)
        try:
            prefs.set(self._RACE_FOLLOW_PREF, self._race_follow)
        except OSError as exc:
            _log.warning("could not persist race follow (%r)", exc)
        action = getattr(self, "_race_follow_action", None)
        if action is not None:
            action.setChecked(self._race_follow)

    def toggle_mute(self):
        """Mute / unmute the clip audio (M) — or, on a chapter with no sound, say so (the button's
        own tooltip) rather than do nothing."""
        self._video_do(lambda v: self._press_or_say(v.mute_btn))

    def _press_or_say(self, button) -> None:
        """A key / ⌘K command that IS a transport button: click it, or — the button disabled —
        put its own tooltip, which says why ("… — needs ≥2 valid laps"), on the status line. A
        disabled button's click() is a silent no-op, and the tooltip was the only place the reason
        lived: C on a one-lap session did nothing and said nothing."""
        if button.isEnabled():
            button.click()
        else:
            self.statusBar().showMessage(button.toolTip(), STATUS_MS)

    def toggle_gmeter(self):
        """Show / hide the g-meter overlay (G) — through the button, so a recording with no
        accelerometer (a disabled toggle) says why instead of toggling nothing."""
        self._video_do(lambda v: self._press_or_say(v.gmeter_btn))

    def toggle_compare(self):
        """Enter / leave two-lap compare mode (C) — through the button, which is disabled below
        two valid laps; then its reason is what C says."""
        self._video_do(lambda v: self._press_or_say(v.compare_btn))

    # ------------------------------------------- the toolbar controls, as named commands
    # SEVEN CONTROLS HAD NO WAY IN BUT THE POINTER: the charts' Ideal lap / Brake/Throttle toggles,
    # the hero readout's "vs ideal" chip, the map's Snap to track / Add sector / Reset sectors, the
    # panels' maximize buttons and the Laps table's "next ›". No menu item, no key, no ⌘K row —
    # and on a Mac whose Full Keyboard Access is off (the default), Tab skips buttons altogether.
    # Each is now a registry command (help_dialog.COMMANDS `run=`), so ⌘K offers it by the name its
    # tooltip uses. Every one runs THROUGH ITS BUTTON, so the button's own gate is the command's:
    # `command_gate` is the reason the palette greys a row with, and `_press_command` says it on the
    # status line instead of doing nothing (`_press_or_say`'s contract).
    _BUTTON_COMMANDS: dict[str, Callable[[Any], Any]] = {
        "toggle_ideal_overlay": lambda v: v.plots.ideal_btn,
        "toggle_brake_throttle": lambda v: v.plots.brake_throttle_btn,
        "toggle_ideal_readout": lambda v: v.ideal_readout_btn,
        "toggle_snap_to_track": lambda v: v.map.snap_btn,
        "add_sector": lambda v: v.map.add_sector_btn,
        "reset_sectors": lambda v: v.map.reset_sectors_btn,
        "maximize_video_panel": lambda v: v._video_max_btn,
        "maximize_map_panel": lambda v: v._map_max_btn,
        "maximize_charts_panel": lambda v: v._plots_max_btn,
        "maximize_lap_panel": lambda v: v._table_max_btn,
        "next_slow_lap": lambda v: v.table._slow_finder_next,
    }

    def _command_button(self, name: str):
        view = getattr(self, "view", None)
        get = self._BUTTON_COMMANDS.get(name)
        if view is None or get is None:
            return None
        try:
            return get(view)
        except AttributeError:   # a lifecycle test's stand-in view
            return None

    def command_gate(self, name: str) -> str:
        """Why the registry command `name` cannot run right now — its button's own reason — or ""
        when it can (and for every command that is not a button's: those keep their behaviour).
        Read by the ⌘K palette (`command_palette._registry_entries`) when it lists the row."""
        button = self._command_button(name)
        if button is None:
            return ""
        if name == "next_slow_lap" and button.parentWidget().isHidden():
            return SLOW_FINDER_NONE      # the finder bar hides with no cue row to walk to
        if not button.isEnabled():
            return button.toolTip()
        return ""

    def _press_command(self, name: str) -> None:
        button = self._command_button(name)
        if button is None:
            return                       # no recording yet: a no-op, as every command here
        reason = self.command_gate(name)
        if reason:
            self.statusBar().showMessage(reason, STATUS_MS)
            return
        if name == "next_slow_lap":
            self.show_laps_tab()         # the walk lands on a Laps row: show the page it is on
        button.click()

    def toggle_ideal_overlay(self):
        """The charts' Ideal lap toggle: overlay the synthetic ideal lap's Δ."""
        self._press_command("toggle_ideal_overlay")

    def toggle_brake_throttle(self):
        """The charts' Brake/Throttle band (estimated), on / off."""
        self._press_command("toggle_brake_throttle")

    def toggle_ideal_readout(self):
        """The hero readout's "vs ideal" chip: Δ to the ideal lap, or to the best lap."""
        self._press_command("toggle_ideal_readout")

    def toggle_snap_to_track(self):
        """The map's Snap to track: a released timing-line handle jumps to the trace."""
        self._press_command("toggle_snap_to_track")

    def add_sector(self):
        """The map's Add sector: drop another sector line on the map."""
        self._press_command("add_sector")

    def reset_sectors(self):
        """The map's Reset sectors: remove every sector line placed on this recording (⌘Z undoes)."""
        self._press_command("reset_sectors")

    def maximize_video_panel(self):
        """Maximize the video panel, or restore the grid (its header button)."""
        self._press_command("maximize_video_panel")

    def maximize_map_panel(self):
        """Maximize the map panel, or restore the grid (its header button)."""
        self._press_command("maximize_map_panel")

    def maximize_charts_panel(self):
        """Maximize the charts panel, or restore the grid (its header button)."""
        self._press_command("maximize_charts_panel")

    def maximize_lap_panel(self):
        """Maximize the lap panel, or restore the grid (its header button)."""
        self._press_command("maximize_lap_panel")

    def next_slow_lap(self):
        """The Laps table's "next ›": walk to the next slow lap that names where its time went."""
        self._press_command("next_slow_lap")

    def toggle_datum(self):
        """Drop or clear the charts' datum (second) cursor (D) — the interval between the two
        cursors is what the readout under the charts measures."""
        self._plots_do(lambda p: p.toggle_datum())

    def jump_to_next_loss(self):
        """Walk to the next-biggest Δ loss of the lap (N), then back out to the whole lap."""
        self._plots_do(lambda p: p.jump_to_next_loss())

    def toggle_video_focus(self):
        """Make the video fill the screen, or restore (F) — through the ⤢ button, which compare
        mode disables; then the status line says so (VideoView.videoFocusRefused)."""
        self._video_do(lambda v: v.request_video_focus())

    def slower_playback(self):
        """One rung SLOWER on the playback-rate ladder ([) — 1× → 0.5× → 0.25×, clamped. During a
        Lap Race it is the race's speed."""
        if self._racing():
            self.view.race.step_speed(-1)
            return
        self._video_do(lambda v: v.step_playback_rate(-1))

    def faster_playback(self):
        """One rung FASTER on the playback-rate ladder (]) — clamped at 2×. During a Lap Race it is
        the race's speed."""
        if self._racing():
            self.view.race.step_speed(+1)
            return
        self._video_do(lambda v: v.step_playback_rate(+1))

    def show_laps_tab(self):
        """Lap panel ▸ Laps (1)."""
        self._select_lap_tab(0)

    def show_corners_tab(self):
        """Lap panel ▸ Corners (2)."""
        self._select_lap_tab(1)

    def quickest_pass_commands(self) -> list[tuple[str, Callable[[], None]]]:
        """⌘K's per-corner rows, one per corner with a quickest pass: "Quickest C3 — lap 13". Read
        when the palette opens (command_palette.entries), so they follow the session on screen;
        [] before a load or without the CORNERS BY LAP grid."""
        view = getattr(self, "view", None)
        page = getattr(view, "corners_page", None)
        if getattr(self, "session", None) is None or page is None or not page.has_corners():
            return []
        if page.quickest.result is None:
            page.quickest.refresh()
        out: list[tuple[str, Callable[[], None]]] = []
        for qp in page.quickest.passes():
            if qp.lap_id is None:
                continue
            label = page.quickest.corner_label(qp.cid)
            out.append((f"Quickest {label} — lap {lap_label(qp.lap_id)}",
                        lambda cid=qp.cid: self.play_quickest_pass(cid)))
        # The pass the view names now (the one playing, or played last): export it as a clip —
        # the overlay picker opened on its "This pass" scope.
        named = self.exports.pass_subject()
        if named is not None:
            lap, cid, label = named
            out.append((f"Export the {label} pass — lap {lap_label(lap)}…",
                        lambda: self.exports.export_pass_video(lap, cid, label)))
            # ...and set it beside the corner's typical pass, where the two are not level.
            title = getattr(view, "typical_compare_title", lambda *_a: None)(lap, cid)
            if title is not None:
                out.append((title, lambda: view.compare_pass_with_typical(lap, cid)))
        return out

    def _step_corner_pass(self, step: int) -> bool:
        """View ▸ Previous / Next corner pass (⌥← / ⌥→): `CentralView.step_corner_pass`. In a text
        field (the Marks note, any line edit) ⌥← / ⌥→ keep their macOS meaning, a word back /
        forward: the window-wide shortcut would otherwise take the key from the field."""
        field = QApplication.focusWidget()
        if isinstance(field, QLineEdit):
            (field.cursorWordBackward if step < 0 else field.cursorWordForward)(False)
            return False
        if isinstance(field, (QTextEdit, QPlainTextEdit)):
            field.moveCursor(QTextCursor.PreviousWord if step < 0 else QTextCursor.NextWord)
            return False
        view = getattr(self, "view", None)
        if view is None or not hasattr(view, "step_corner_pass"):
            return False
        return view.step_corner_pass(step)

    def play_quickest_pass(self, cid: int) -> bool:
        """Play the quickest pass through corner `cid` from Corners ▸ Quickest passes: always the
        lap the command names (a row click cycles; the command does not), restarting that row's
        cycle there. Shows that view (navigation: neither the remembered tab nor the remembered
        view changes)."""
        view = getattr(self, "view", None)
        page = getattr(view, "corners_page", None)
        if page is None:
            return False
        page.set_view("quickest", remember=False)
        self._jumping = True
        try:
            view.select_lap_tab(1)
        finally:
            self._jumping = False
        return page.quickest.play_named(page.quickest.row_of(cid))

    def show_stats_tab(self):
        """Lap panel ▸ Stats (3). Not the same as View ▸ Session statistics, which also MAXIMIZES
        the panel — this just flips the page."""
        self._select_lap_tab(2)

    def show_coaching_tab(self):
        """Lap panel ▸ Coaching (4)."""
        self._select_lap_tab(3)

    def show_marks_tab(self):
        """Lap panel ▸ Marks (5)."""
        self._select_lap_tab(4)

    def jump_to_next_mark(self):
        """Seek to the next mark after the playhead (.)."""
        self._jump_to_mark(+1)

    def jump_to_previous_mark(self):
        """Seek to the previous mark before the playhead (,)."""
        self._jump_to_mark(-1)

    def show_command_palette(self):
        """View ▸ Command palette… (⌘K): the type-to-run list over every menu action plus the
        keyboard-only commands (studio/command_palette.py). Built fresh per open, and the palette
        primes each menu's own `aboutToShow` on the way in, so what it lists is live."""
        palette = CommandPalette(self)
        palette.exec()
        # Deleted, not dropped: it is parented to the window and its own lambdas keep its Python
        # wrapper alive, so every ⌘K left a whole palette (23 widgets) behind for the session.
        palette.deleteLater()

    def _select_lap_tab(self, index: int):
        """Digit shortcut 1-5 → the lap panel's tab, resolved at call time; no-op before the
        first load (the persisted choice still seeds the next view)."""
        view = getattr(self, "view", None)
        if view is not None:
            view.select_lap_tab(index)

    # ----------------------------------------------------- full screen (window + video focus)
    def _toggle_fullscreen(self):
        """View ▸ Enter/Exit Full Screen (⌘⌃F): flip the whole window between fullscreen and normal.
        The menu text + the native state stay in sync via changeEvent (which fires for both this and
        the green traffic-light button / a video-focus exit)."""
        if self.isFullScreen():
            self.showNormal()
        else:
            self.showFullScreen()

    def _show_session_statistics(self):
        """View ▸ Session statistics (⌘⇧S): one action to the full-window statistics dashboard
        — flip the lap panel to its Stats page and maximize it (a second trigger restores the
        grid; CentralView.show_stats_maximized owns the toggle). No-op on the welcome screen
        (no session view yet)."""
        view = getattr(self, "view", None)
        if view is not None and hasattr(view, "show_stats_maximized"):
            view.show_stats_maximized()

    def _sync_fullscreen_action_text(self):
        """Keep the View menu item's text (Enter/Exit Full Screen) matching the window's real state —
        driven from changeEvent so it tracks the menu item, the green button, ⌘⌃F, Esc and a
        video-focus exit alike. Guarded: changeEvent can fire before the menu is built."""
        action = getattr(self, "_fullscreen_action", None)
        if action is not None:
            action.setText("Exit Full Screen" if self.isFullScreen() else "Enter Full Screen")

    def _on_video_focus_changed(self, focused: bool):
        """The current view toggled VIDEO FOCUS (⤢ / double-click the video): it has already
        maximized the video panel; put the WINDOW into fullscreen (True) / normal (False) so the
        maximized video fills the whole screen with no chrome. Only ever touches the window's own
        fullscreen state — the panel maximize/restore lives entirely in the view."""
        if focused:
            if not self.isFullScreen():
                self.showFullScreen()
        else:
            if self.isFullScreen():
                self.showNormal()

    def changeEvent(self, event):
        """Track window-state changes so the View menu's Enter/Exit text (and, when the user leaves
        fullscreen by any means while video focus is on, the view's focus state) stay consistent —
        whichever path toggled fullscreen (menu, ⌘⌃F, the green button, Esc, or the ⤢ gesture)."""
        if event.type() == QEvent.WindowStateChange:
            self._sync_fullscreen_action_text()
            # If the user left fullscreen by a native means (green button / window manager) while
            # video focus was on, the video is still panel-maximized — restore it so the two never
            # drift apart. set_video_focus(False) is a no-op when focus wasn't active.
            view = getattr(self, "view", None)
            if (view is not None and not self.isFullScreen()
                    and getattr(view, "is_video_focused", lambda: False)()):
                view.set_video_focus(False)
        super().changeEvent(event)

    def _escape_out(self) -> bool:
        """Back out of ONE "something fills the frame" state, innermost first; True if Esc was used.

        Three states can be entered independently and Esc has to leave whichever is on:

        * VIDEO FOCUS (⤢ / double-click the video) owns BOTH a maximized video panel and a
          fullscreen window, so it must be tested first — either of the branches below would
          otherwise undo half of it and leave the pair adrift.
        * A MAXIMIZED PANEL (⛶ / double-click a header) collapses the grid and never touches the
          window state. Gating the whole Esc branch on isFullScreen() is why this state was inert
          while four surfaces — the Shortcuts card and all four ⛶ tooltips — promised Esc restores
          it (QA L1-02). The window is the only viable owner: CentralView is Qt.NoFocus, so a
          keyPressEvent there would never receive the key.
        * A PLAYED PASS'S ZOOM (Corners ▸ Quickest passes): the charts on its corner and the map on
          its stretch of track come back to the whole lap and the whole track, and the pass stops
          being the subject (Loop and Slow off, the speed his again): one Esc, "the whole lap".
        * WINDOW FULLSCREEN (⌘⌃F / the green button) is the outermost, so it goes last."""
        view = getattr(self, "view", None)
        if view is not None and getattr(view, "is_racing", lambda: False)():
            view.end_lap_race()             # the race floats over the map: innermost of all
            return True
        if view is not None and getattr(view, "is_video_focused", lambda: False)():
            view.set_video_focus(False)     # also leaves fullscreen
            return True
        if view is not None and getattr(view, "_maximized_panel", None) is not None:
            view._restore_splitter_sizes()  # the inverse of the ⛶ collapse; the view owns the snapshot
            return True
        if view is not None and getattr(view, "stop_pair_loop", lambda: False)():
            return True                     # a compare at a corner looping: the loop stops first
        if view is not None and getattr(view, "leave_corner_compare", lambda: False)():
            return True                     # a compare at a corner (either kind): left, as C leaves it
        if view is not None and getattr(view, "escape_pass", lambda: False)():
            return True                     # a played pass: the whole lap and track again
        if self.isFullScreen():
            self.showNormal()
            return True
        return False

    def event(self, event):
        """A button the KEYBOARD focused owns Space / Return / Enter (`widgets.KeyboardPress`).

        The window's Space is a QShortcut, matched BEFORE the key reaches the focused widget — so a
        Tab-focused button showing its ring was pressed by nothing, on every tab stop of the window.
        A ShortcutOverride the focused button leaves alone climbs the parent chain to here; claiming
        it hands the key to the button (Space presses it through Qt's own press / release; Return /
        Enter are taken by KeyboardPress's filter on the button). A button that got the focus any
        other way — a click, Qt moving the focus off a widget it hid — never qualifies, so a mouse
        user's Space is play/pause exactly as before."""
        press = getattr(self, "_keyboard_press", None)
        if (event.type() == QEvent.ShortcutOverride and press is not None
                and press.target(event) is not None):
            event.accept()
            return True
        return super().event(event)

    def focusNextPrevChild(self, next):
        """Every Tab / ⇧Tab move in the window ends here (QWidget forwards it up the parents), and
        so do the moves Qt makes off a widget it hides or disables — `KeyboardPress.tab` tells the
        two apart, which is how a button learns the keyboard put the focus on it."""
        press = getattr(self, "_keyboard_press", None)
        move = lambda: super(StudioWindow, self).focusNextPrevChild(next)  # noqa: E731
        return press.tab(move, QApplication.focusWidget()) if press is not None else move()

    def keyPressEvent(self, event):
        """←/→ step the video ±1 s (Shift ±5 s, ⌥⇧ one frame). Esc backs out of every "one thing fills the frame"
        state — a Lap race, video focus, a maximized panel, a played pass's zoom, window fullscreen. Handled here, not as a QShortcut,
        so the lap table keeps arrow nav; keyPressEvent only fires when the focus widget didn't use
        the key."""
        if event.key() == Qt.Key_Escape and self._escape_out():
            event.accept()
            return
        mods = event.modifiers() & ~Qt.KeypadModifier
        if event.key() in (Qt.Key_Left, Qt.Key_Right) and mods == FRAME_STEP_MODIFIERS:
            # ⌥⇧← / ⌥⇧→: one video frame. ⌥⇧ + arrow selects a word in a text field, which takes
            # the key first; the guard is for the field that lets it through at an edge.
            if not _typing_into(QApplication.focusWidget()):
                frames = 1 if event.key() == Qt.Key_Right else -1
                self._step_frames(frames)
            event.accept()
            return
        if event.key() in (Qt.Key_Left, Qt.Key_Right):
            step = 5.0 if event.modifiers() & Qt.ShiftModifier else 1.0
            sign = 1.0 if event.key() == Qt.Key_Right else -1.0
            # A HELD arrow is a continuous gesture, like a scrub: the readout follows it directly
            # instead of restarting its roll every 33 ms (studio/motion.py). One press may roll.
            if event.isAutoRepeat() and getattr(self, "view", None) is not None:
                self.view.note_continuous_gesture()
            self._video_do(lambda v: v.step(sign * step))
            event.accept()
            return
        super().keyPressEvent(event)

    def _open_file(self):
        """File ▸ Open… and the welcome's Open a recording… (the same handler): pick a GoPro MP4 and
        open the RECORDING it belongs to — its sibling chapters on disk, in chapter order, exactly
        as a drop does (`_open_recordings`).

        IT USED TO OPEN ONLY THE FILE PICKED, on the argument that picking a FILE and dropping a
        RECORDING are different gestures (QA D4-02, which made the partial load visible and kept it
        as this door's default). Measured on the owner's next race day, that argument cost the one
        verdict the app exists to give (QA NEW-1). The picker takes ONE file, so on a new recording
        every Open was the one-chapter case, and the first-open debrief, PB line and focus list were
        all decided on chapter 1:
          * SD_19_09 (0068), 26 of its 36 laps: "New personal best: 0:46.862, 0.05 s faster" for a
            true 0:46.808, 0.10 s faster; and C7/C5/C2 on the focus list where the whole session
            ranks C1/C5/C7 — C1, its biggest loss (+0.147 s), left off;
          * MK_18_09 (0067): chapter 1 alone is GPS-degraded (9.75 % of fixes rejected, every one
            of them in that chapter; 6.39 % over both, under the gate), so no PB line, no debrief
            and no focus list at all;
          * and File ▸ Load full recording, one click later, revisited none of it.
        The drop and the command line with both chapters gave the right answers on both, and the
        whole recording costs 0.3-0.6 s more to open than its first chapter (SD_19_09 2.94 s
        against 2.63 s, MK_18_09 2.89 s against 2.29 s).

        File ▸ Load full recording stays, for a session another door loaded partially — a single
        chapter named on the command line, or a library row stored from part of a recording — and
        so does the notice that names it. A partial first open decides no verdict at all
        (`LibraryController.update_library`), so the whole recording's first load still gets one.

        Starts the dialog in the persisted last-opened folder (a track-day user's footage lives in one
        place), falling back to the current recording's folder and then nowhere. Once the picked
        recording HAS opened, its folder is remembered for next time (`_open_plan_loaded`): it used
        to be written at the pick, so a file that then failed to open was remembered too, under a
        docstring that said "on a successful open" (wave 42)."""
        start_dir = self._open_start_dir()
        path, _ = QFileDialog.getOpenFileName(
            self, "Open recording", start_dir, "GoPro recordings (*.MP4 *.mp4)")
        if path:
            self._open_recordings([path], remember_dir=os.path.dirname(path))

    def _open_start_dir(self) -> str:
        """The folder the Open / reference dialogs should start in: the persisted last-opened folder
        if it still exists, else the current recording's folder, else "" (today's fallback).

        NOT THE DEMO'S FOLDER: it is a hidden cache under ~/Library/Application Support, and a
        stranger who opened the demo first and now looks for a GoPro file of their own started in
        there. With the demo open the dialog starts where it starts with nothing open ("")."""
        remembered = prefs.last_dir()
        if remembered:
            return remembered
        if not getattr(self, "_paths", None) or self._demo_open():
            return ""
        return os.path.dirname(self._paths[0])

    def _sync_full_recording_action(self):
        """Enable "Load full recording" only when the loaded session is a strict SUBSET of its
        recording's chapters, i.e. when the opt-in would actually do something.

        Reads `_chapter_subset`, the same predicate `_session_notice` uses to SAY the session is
        partial — so the sentence that names this control and the control itself can never disagree
        about whether there is anything left to chain."""
        self._gate_action(self._full_action, self._chapter_subset() is not None,
                          self._NO_SESSION_CHAPTERS_REASON if not getattr(self, "_paths", None)
                          else self._WHOLE_RECORDING_LOADED_REASON)

    def _load_full_recording(self):
        """Opt-in: chain the opened chapter's siblings into one full recording and reload."""
        if self._chapter_subset() is None:
            return
        sibs = chapters.discover_siblings(self._paths[0])
        print(f"studio: loading full recording — {len(sibs)} chapters.", flush=True)
        self._load(sibs)

    # ------------------------------------------------- marks (what the driver concluded)
    _NO_MARK_REASON = "Open a recording first — a mark is a moment in one"

    def _marks_key(self) -> str:
        """This recording's key in the marks store: the LIBRARY fingerprint, derived exactly as
        ``Session.library_entry`` derives it (the first sibling chapter's stem, chapter index
        stripped) so a mark follows the RECORDING and not the file.

        Deliberately NOT routed through ``LibraryController._current_library_entry``, which the
        library excludes the bundled sample and every zero-lap recording from. A session record is
        a note about lap times and has nowhere to live without a library row; a mark is a note about
        the FOOTAGE, and "the GPS never locked here" is exactly the thing worth writing on a
        recording that produced no laps. "" when there is nothing open.

        The one exception is another camera's recording with the same GoPro number: when a library
        row under this fingerprint is ANOTHER outing, the key is that recording's own library
        identity (`LibraryController.recording_key`, LEFT-27), and only then."""
        if not getattr(self, "_paths", None):
            return ""
        first = chapters.discover_siblings(self._paths[0])[0]
        key = library.fingerprint(os.path.splitext(os.path.basename(first))[0])
        try:
            ctl = self.library_ctl
        except AttributeError:          # a half-built window (the __new__ test fixtures)
            return key
        return ctl.recording_key(key)

    def _demo_marks(self) -> dict | None:
        """The synthetic demo's marks store, held in memory for the session open now — or None when
        the open recording is not the demo. The demo's debrief promises that nothing is saved, so
        its marks work as on any recording (B, edit, extend, delete, the scrub band) and are never
        written to marks.json; a mark an earlier version DID write there under the demo's key is
        not read either (it stays in the file, untouched). Tied to the Session object like the
        demo's focus list (`LibraryController._demo_focus`): every load builds a new one."""
        if not self._demo_open():
            return None
        held = getattr(self, "_demo_marks_held", None)
        if held is None or held[0] is not self.session:
            held = self._demo_marks_held = (self.session, marks_model.empty_store())
        return held[1]

    def _load_marks(self) -> dict:
        """The marks store, guarded — a read that fails must leave the app usable, and
        ``marks.load`` already self-heals every corruption it can name. The demo's is in memory
        (`_demo_marks`)."""
        held = self._demo_marks()
        if held is not None:
            return held
        try:
            return marks_model.load()
        except Exception:  # noqa: BLE001 — the guard must never raise out of a menu / shortcut
            _log.exception("marks not read")
            return marks_model.empty_store()

    def _refresh_marks(self, store: dict | None = None) -> None:
        """Rebuild this recording's mark list and push it to BOTH surfaces (the scrub band and the
        Marks page) through the view's single `set_marks`.

        The DERIVED half is recomputed here, every time, from the live session — never read back
        from the file — so an auto mark cannot outlive or contradict the detector behind it. The
        HAND-AUTHORED half is read from the store and resolved against THIS open's chapter map, so
        a mark whose chapter is not loaded is listed rather than relocated. Fully guarded: a
        notebook must never be the reason a load fails."""
        view = getattr(self, "view", None)
        if view is None or not hasattr(view, "set_marks"):
            return
        try:
            auto, suppressed = self.session.auto_marks()
            stored = marks_model.get(store if store is not None else self._load_marks(),
                                     self._marks_key())
            manual = marks_model.resolve(stored, self.session.chapters)
            merged = marks_model.merge(auto, manual)
            # The LAP a mark sits in is DERIVED at read time, never stored: a start-line drag
            # re-cuts every lap, and a persisted lap number would be a note claiming to be about a
            # lap that no longer exists at that second.
            for mark in merged:
                if mark.get("placed") and mark.get("lap") is None:
                    mark["lap"] = self.session.lap_at_time(mark["t"])
            # Every surface PRINTS a mark on the footage clock the transport timecode shows
            # (`CentralView._footage_time`); what it stores, sorts by and seeks to stays `t`.
            footage = getattr(view, "_footage_time", None)
            if callable(footage):
                merged = [marks_model.with_footage_times(m, footage) for m in merged]
            self._marks = merged
            view.set_marks(merged, suppressed)
            panel = getattr(view, "marks_panel", None)
            if panel is not None:   # Delete says what it costs: the demo keeps no copy
                panel.set_kept(not self._demo_open())
        except Exception:  # noqa: BLE001 — never let the marks surface break a load
            _log.exception("marks not refreshed")

    def _playhead_time(self) -> float | None:
        """Where the playhead is, in GLOBAL TELEMETRY (GPS9 true-clock) seconds — the clock a mark
        is AUTHORED in, and the one every other Session time is on. `PlayerPane._on_position`
        converts the media position back through `MediaClock` before it reaches here, so this is
        not a media second; `marks.anchor_from_global` is where it meets the chapter table's media
        offsets. None before a load."""
        view = getattr(self, "view", None)
        if view is None:
            return None
        playback = getattr(view, "_playback", None)
        return None if playback is None else float(playback.applied_t or 0.0)

    def add_mark_at_playhead(self):
        """Drop a mark where the video is (B), then ask what it says.

        The video PAUSES first. Authoring is a mode — you stop, you say what happened, you go back
        to watching — and a modal over a still-playing clip would collect a note about a moment
        that has already gone past.

        The mark is anchored to the chapter it lands in (`marks.anchor_from_global`), never to the
        global second: see the marks module for why that distinction is load-bearing."""
        view = getattr(self, "view", None)
        t = self._playhead_time()
        if view is None or t is None:
            self.statusBar().showMessage(self._NO_MARK_REASON.lower(), STATUS_MS)
            return
        anchor = marks_model.anchor_from_global(self.session.chapters, t)
        if anchor is None:
            self.statusBar().showMessage("this recording has no chapter map to anchor a mark to",
                                         STATUS_MS)
            return
        view.video.pause()
        mark = marks_model.new_mark(anchor[0], anchor[1])
        # The dialog needs to SHOW where it is, and the stored anchor is chapter-relative — hand it
        # the resolved global time for display only; `result_mark` never touches the anchor.
        shown = {**mark, "t": t, "t_end": None, "placed": True}
        if callable(getattr(view, "_footage_time", None)):
            shown = marks_model.with_footage_times(shown, view._footage_time)
        dlg = MarkDialog(shown, self, title="Add a mark")
        if dlg.exec() != QDialog.Accepted:
            return
        edited = dlg.result_mark()
        saved = {**mark, "type": edited["type"], "colour": edited["colour"],
                 "note": edited["note"]}
        self._save_mark(saved, "mark added")

    def _save_mark(self, mark: dict, ok_message: str) -> None:
        """Persist one mark and refresh both surfaces. The single write seam, so every gesture that
        changes a mark reports a failure the same way — and reports it, rather than leaving the user
        believing a note was kept."""
        held = self._demo_marks()
        if held is not None:
            self._refresh_marks(marks_model.put(held, self._marks_key(), mark))
            self.statusBar().showMessage(ok_message, STATUS_MS)
            return
        try:
            store = marks_model.put_and_save(self._marks_key(), mark)
        except OSError as exc:
            _log.exception("mark not saved")
            self.statusBar().showMessage(
                f"could not save the mark: {exc.sentence}"
                if isinstance(exc, _jsonstore.BackupFailed) else
                _jsonstore.not_written("could not save the mark", exc, _jsonstore.STORES_SHOWN),
                STATUS_MS)
            return
        self._refresh_marks(store)
        self.statusBar().showMessage(ok_message, STATUS_MS)

    def _mark_by_id(self, mark_id: str) -> dict | None:
        return next((m for m in getattr(self, "_marks", []) if m["id"] == mark_id), None)

    def _on_mark_activated(self, mark_id: str) -> None:
        """A Marks row was clicked: seek there. Only a PLACED mark can be reached — the row for one
        this open cannot show says so in its own Time cell, and clicking it does nothing rather
        than seeking to an invented second."""
        mark = self._mark_by_id(mark_id)
        view = getattr(self, "view", None)
        if mark is None or view is None or not mark.get("placed"):
            return
        view.leave_compare_for_seek(float(mark["t"]))
        view.video.seek(float(mark["t"]))
        view.follow_jump(float(mark["t"]))     # the charts follow it into the mark's lap

    def _on_mark_edit(self, mark_id: str) -> None:
        mark = self._mark_by_id(mark_id)
        if mark is None or mark["kind"] != marks_model.KIND_MANUAL:
            return
        dlg = MarkDialog(mark, self, title="Edit mark")
        if dlg.exec() != QDialog.Accepted:
            return
        edited = dlg.result_mark()
        # Write back the ANCHOR, not the resolved global time the row was showing.
        self._save_mark({**{k: v for k, v in mark.items()
                            if k in ("id", "kind", "chapter", "created")},
                         "t": mark["anchor_t"], "t_end": mark["anchor_end"],
                         "type": edited["type"], "colour": edited["colour"],
                         "note": edited["note"]}, "mark saved")

    def _on_mark_extend(self, mark_id: str) -> None:
        """Turn a moment into a RANGE ending at the playhead.

        REFUSES across a chapter seam, out loud. A mark's anchor is chapter-relative, so an end in
        a different chapter is not a longer mark — it is a second anchored to a different file, and
        storing its raw seconds would silently shorten or invert the range. Saying so is the honest
        answer; the driver can mark the second chapter separately."""
        mark = self._mark_by_id(mark_id)
        t = self._playhead_time()
        if mark is None or t is None or mark["kind"] != marks_model.KIND_MANUAL:
            return
        anchor = marks_model.anchor_from_global(self.session.chapters, t)
        if anchor is None or anchor[0] != mark["chapter"]:
            self.statusBar().showMessage(
                "the playhead is in a different chapter — a mark's range stays inside the chapter "
                "it starts in", STATUS_MS)
            return
        if anchor[1] <= mark["anchor_t"]:
            self.statusBar().showMessage("move the playhead PAST the mark, then extend it",
                                         STATUS_MS)
            return
        self._save_mark({**{k: v for k, v in mark.items()
                            if k in ("id", "kind", "chapter", "type", "colour", "note",
                                     "created")},
                         "t": mark["anchor_t"], "t_end": anchor[1]},
                        f"mark extended to {anchor[1] - mark['anchor_t']:.1f} s")

    def _on_mark_delete(self, mark_id: str) -> None:
        mark = self._mark_by_id(mark_id)
        if mark is None or mark["kind"] != marks_model.KIND_MANUAL:
            return
        held = self._demo_marks()
        if held is not None:       # nothing on disk to back up: the demo's marks are in memory
            marks_model.remove(held, self._marks_key(), mark_id)
            self._refresh_marks(held)
            self.statusBar().showMessage("mark deleted", STATUS_MS)
            return
        try:
            store = marks_model.remove_and_save(self._marks_key(), mark_id)
        except OSError as exc:
            _log.error("could not delete the mark (%r)", exc)
            self.statusBar().showMessage(
                f"could not delete the mark: {exc.sentence}"
                if isinstance(exc, _jsonstore.BackupFailed) else
                _jsonstore.not_written("could not delete the mark", exc, _jsonstore.STORES_SHOWN),
                STATUS_MS)
            return
        self._refresh_marks(store)
        self.statusBar().showMessage("mark deleted — the marks file was backed up first", STATUS_MS)

    def _jump_to_mark(self, direction: int) -> None:
        """Seek to the next (+1) / previous (-1) PLACED mark, and say which one it is.

        Naming the destination is the difference between a key that moves the video and a key that
        navigates: the bar's pins are 3 px wide, so without the status line a jump is a seek to an
        unexplained second."""
        view = getattr(self, "view", None)
        t = self._playhead_time()
        if view is None or t is None:
            return
        target = marks_model.neighbour(getattr(self, "_marks", []), t, direction)
        if target is None:
            self.statusBar().showMessage(
                "no more marks ahead" if direction >= 0 else "no marks before here", STATUS_MS)
            return
        was_comparing = view._comparing()
        view.leave_compare_for_seek(float(target["t"]))
        view.video.seek(float(target["t"]))
        view.follow_jump(float(target["t"]))   # the charts follow it into the mark's lap
        panel = getattr(view, "marks_panel", None)
        if panel is not None:
            panel.select_mark(target["id"])
        self.statusBar().showMessage(
            ("compare ended; " if was_comparing and not view._comparing() else "") +
            f"{marks_model.when_text(target, start_only=True)} · {marks_model.TYPE_LABEL.get(target['type'], 'Mark')} — "
            f"{marks_model.summary(target)}", STATUS_MS)

    # ------------------------------------------------- reveal in Finder (both controllers use it)
    def _reveal_in_finder(self, directory: str) -> bool:
        """Open `directory` in Finder and REPORT BOTH OUTCOMES on the status bar. Returns whether
        the handler took it. Kept on the window because BOTH controllers call it — the library's
        Reveal and the export completion card — and neither should reach into the other.

        THE BOTH-OUTCOMES RULE IS THE POINT (QA L11-08, pinned by test_export_gates): a reveal is a
        request to a system handler that can decline — ``QDesktopServices.openUrl`` returns a bool —
        and nothing else on screen changes when it does, so a click that produced silence was
        indistinguishable from a click that worked.

        A DIRECTORY, never a file: ``openUrl`` on an .mp4 would *play* it in QuickTime, which is not
        what "Reveal in Finder" means. Both callers hand it a folder — the library index's folder,
        and the folder an overlay export just wrote into.

        The folder is NAMED as the app's other notices name one (`_jsonstore.shown`, home as ``~``);
        what is revealed is the full path, unchanged."""
        shown = _jsonstore.shown(directory)
        if QDesktopServices.openUrl(QUrl.fromLocalFile(directory)):
            self.statusBar().showMessage(f"revealed {shown} in Finder", STATUS_MS)
            return True
        _log.warning("the system declined to open %r", directory)
        self.statusBar().showMessage(f"could not open {shown} in Finder", STATUS_MS)
        return False

    # -------------------------------------------------- auto coaching summary (F10)
    def _open_opportunities(self):
        """Coaching ▸ Opportunities: the Coaching page full-window (CentralView
        .show_coaching_maximized — a second trigger restores the grid). It opened a modal copy of the
        same ranking until R11; the page is recomputed on load / re-segment / unit change, so there
        is nothing to recompute here. No-op if the FIRST load failed (no session view yet)."""
        view = getattr(self, "view", None)
        if getattr(self, "session", None) is None or not hasattr(view, "show_coaching_maximized"):
            return
        view.show_coaching_maximized()

    def _jump_to_opportunity(self, cid: int, _entry_dist: float):
        """Jump-to for an opportunity row: select corner `cid` on the best lap (map apex ring +
        Corners view) and seek the video to the best lap's entry to that corner. No-op if there's
        no best lap or the corner/entry can't be resolved."""
        best = self.session.best_lap_id()
        if best is None:
            return
        view = self.view
        # A Jump from the full-window Coaching page lands on the map and the video, which that page
        # covers — put the grid back first (the modal it replaced closed itself first, for the same
        # reason: C8).
        if getattr(view, "_maximized_panel", None) is not None:
            view._restore_splitter_sizes()
        # Programmatic select (not a user-select) so it doesn't re-enter the seek-on-select path —
        # we own the seek below, to the corner entry rather than the lap start.
        view.table.select([best])
        was_comparing = view._comparing()
        view._on_laps_selected([best])      # a pick: leaves compare unless it IS the pair
        # The Corners tab shows the per-corner rows for the jump target. This is NAVIGATION, not a
        # preference: without the guard the jump silently overwrote (and persisted) whichever tab
        # the user had chosen, so quitting from a jump reopened the app on Corners (QA L5-07).
        self._jumping = True
        try:
            # ...and on its Lap view, whose rows the reveal below points at (navigation: the
            # remembered view is untouched).
            page = getattr(view, "corners_page", None)
            if page is not None:
                page.set_view("lap", remember=False)
            view.select_lap_tab(1)
        finally:
            self._jumping = False
        view._ring_corner(cid)   # the map ring, and the chart label follows it
        self._reveal_jump_corner(cid, compare_ended=was_comparing and not view._comparing())
        target = self.session.corners.corner_entry_media_time(best, cid)
        if target is not None:
            view.video.seek(target)
            # Still comparing only when the best lap is a cross compare's lap A: pane B to the same
            # place by the slider's rule (`CompareController.fanout_seek_b`).
            if view._comparing():
                view.compare.fanout_seek_b(target)
            # Seed auto-follow to the seek's lap so the post-seek tick isn't a lap-change edge.
            view._playback.followed_lap = self.session.lap_at_time(target)

    def _jump_pass_clause(self, best: int | None, cid: int, label: str) -> str:
        """What the Jump's status line adds about the PASS it shows: the best lap's pass is not
        always a good one at this corner (the demo's C5: lap 13's 3.62 against a typical 3.61 and
        a quickest 3.52), so it says how it stands against the typical pass — level, quicker or
        slower, on the printed times. "" where that cannot be read."""
        try:
            v = self.session.pass_vs_typical(best, cid) if best is not None else None
        except Exception:  # noqa: BLE001 — a clause must never cost the Jump its status line
            return ""
        if v is None:
            return ""
        d = PRINT_DECIMALS
        if v.is_typical:
            return f"; its {label} pass ({v.pass_s:.{d}f}) is your typical pass there"
        # The typical pass's lap and time sit right beside "your typical pass", never after the
        # luck clause (0.21.0 QA: "(lap 1, 2.40)" trailed a whole clause away from what it named).
        typical = (f"your typical pass (lap {lap_label(v.typical_lap_id)}, "
                   f"{v.typical_pass_s:.{d}f})")
        if v.level and v.luck_s > 0 and not is_level(v.gap_s, v.level_s):
            # level only through the quickest pass's luck (`stats.quickest_luck_s`): say so
            how = (f"level with {typical} within {with_luck(v.level_s, v.luck_s):.3f} s, the step "
                   f"plus luck for the quickest of {plural(v.n, 'pass', 'passes')}")
        elif v.level:
            how = f"level with {typical}"
        else:
            how = f"{'quicker' if v.gap_s > 0 else 'slower'} than {typical}"
        return f"; its {label} pass ({v.pass_s:.{d}f}) is {how}"

    def _reveal_jump_corner(self, cid: int, compare_ended: bool = False):
        """Point at the row the jump landed on: scroll corner `cid` to the middle of the Corners
        grid, make it the current cell, and say on the status bar which corner and which lap the
        table is now showing.

        The Corners grid is deliberately NoSelection (track order is the meaning), so before this
        a Jump arrived on a 12-row table with nothing indicating WHICH row you had clicked — and,
        because the jump selects the session best, on a Δ column that is all dashes against itself.
        Naming the destination is what makes those dashes read as an answer instead of a refutation
        (QA L5-07). Fully guarded: a navigation nicety must never break the jump."""
        view = getattr(self, "view", None)
        table = getattr(getattr(view, "corner_table", None), "table", None)
        if table is None:
            return
        try:
            row = view.corner_table._cids.index(cid)
            item = table.item(row, 0)
            if item is None:
                return
            table.setCurrentCell(row, 0)
            table.scrollToItem(item, QAbstractItemView.PositionAtCenter)
            label = item.text().split()[0]      # "C9 ⟳" -> "C9" (drop the direction glyph)
            # A Jump that ended compare says so in the same line: this message replaces the
            # one the pick posted (CentralView._pick_leaves_compare).
            best = self.session.best_lap_id()
            self.statusBar().showMessage(
                ("compare ended; " if compare_ended else "") +
                f"jumped to {label} — Corners is showing lap "
                f"{lap_label(best)}, this session's best" + self._jump_pass_clause(best, cid, label),
                STATUS_MS)
        except (ValueError, AttributeError, IndexError):
            return  # the corner set moved under us (a re-segment); the map ring already landed

    def _on_lap_tab_changed(self, index: int):
        """The lap panel's tab changed (a tab click, a digit shortcut, or ⌘⇧S): remember +
        persist (guarded) so the panel reopens on the same page after a reload/relaunch.

        A jump-to NAVIGATES the panel for the user (Coaching ▸ Opportunities ▸ Go); that is not the
        user choosing a page, so it must not overwrite the persisted preference (QA L5-07)."""
        if getattr(self, "_jumping", False):
            return
        self._lap_panel_tab = int(index)
        try:
            prefs.set_lap_panel_tab(self._lap_panel_tab)
        except OSError as exc:
            _log.warning("could not persist the lap-panel tab (%r)", exc)

    def _on_grid_sizes_changed(self, sizes: list):
        """A grid splitter was dragged (debounced in the view): remember + persist (guarded)
        the [main, left, right] sizes so the user's layout survives reloads/relaunches."""
        self._grid_sizes = sizes
        try:
            prefs.set_grid_sizes(sizes)
        except OSError as exc:
            _log.warning("could not persist the grid layout (%r)", exc)

    def _on_excluded_toggled(self, on: bool):
        """View ▸ Show excluded laps: remember + persist (guarded) the choice, and delegate the
        strip's show/hide to the view. No-op before the first load."""
        self._excluded_visible = bool(on)
        try:
            prefs.set_excluded_visible(self._excluded_visible)
        except OSError as exc:
            _log.warning("could not persist excluded-strip visibility (%r)", exc)
        view = getattr(self, "view", None)
        if view is not None:
            view.set_excluded_visible(self._excluded_visible)

    def _on_unit_selected(self, unit: str):
        """View ▸ Units: remember the chosen speed unit on the window (survives a reload), PERSIST
        it (guarded — a write failure must never disrupt the app), and refresh the open views
        live. No behaviour change when re-selecting the current unit."""
        unit = units.normalize_unit(unit)
        if unit == self._speed_unit:
            return
        self._speed_unit = unit
        try:
            prefs.set_speed_unit(unit)
        except OSError as exc:
            _log.warning("could not persist speed unit (%r)", exc)
        view = getattr(self, "view", None)
        if view is not None:
            view.set_speed_unit(unit)

    def _on_reduce_motion_toggled(self, on: bool):
        """View ▸ Reduce motion: switch motion off (or back on) now — finishing anything mid-way —
        and remember the choice (guarded, like the palette's)."""
        # The item toggles the EFFECTIVE setting; a choice that equals the system's clears the
        # pref, so picking "the same as macOS" is the way back to following macOS.
        pref = None if bool(on) == motion.system_reduce() else bool(on)
        motion.set_reduce_pref(pref)
        motion.finish_all()
        try:
            prefs.set_reduce_motion(pref)
        except OSError as exc:
            _log.warning("could not persist reduce motion (%r)", exc)

    def _on_colorblind_toggled(self, on: bool):
        """View ▸ Colour-blind-safe cues: flip the global semantic palette (theme.set_palette),
        persist the choice (guarded — a write failure must never disrupt the app), and re-render the
        open view's delta / lap table / rainbow map in the new palette. No-op before the first load
        keeps the global palette in sync so the next-built view adopts it."""
        self._colorblind = bool(on)
        theme.set_palette(theme.PALETTE_COLORBLIND if on else theme.PALETTE_STANDARD)
        try:
            prefs.set_colorblind_palette(self._colorblind)
        except OSError as exc:
            _log.warning("could not persist colour-blind palette (%r)", exc)
        view = getattr(self, "view", None)
        if view is not None:
            view.refresh_palette()


    @staticmethod
    def _gate_action(action, ok: bool, reason: str, text: str | None = None) -> None:
        """Enable/disable `action` and, when it is off, SAY WHY on the item itself.

        THE REASON GOES IN THE ITEM TEXT, not only in the tooltip, because on macOS the tooltip is
        read by nobody — see MENU_REASON_SEP above. The item takes the reason's CONDITION clause
        ("Library… — no recordings analysed yet"); the whole sentence, remedy included, stays on
        the tooltip, which IS reachable on the ⌘K palette's row (an ordinary Qt view: measured on
        the real screen, even a disabled row answers a hover with its tooltip).

        The feature NAME and the feature TOOLTIP are both stashed on the action the first time
        through, so the single `addAction` / `setToolTip` at construction stays the one place a
        feature is described, re-syncing on every `aboutToShow` cannot append the clause twice, and
        opening the gate restores the command's own name exactly. `text` REPLACES the stashed name
        for the one item that legitimately renames itself per session (Edit ▸ Revert)."""
        if text is not None:
            action.setProperty("featureText", text)
        elif action.property("featureText") is None:
            action.setProperty("featureText", action.text())
        if action.property("featureTip") is None:
            action.setProperty("featureTip", action.toolTip())
        base = action.property("featureText")
        head = reason_head(reason)
        action.setEnabled(ok)
        action.setToolTip(action.property("featureTip") if ok else reason)
        action.setText(base if ok or not head else f"{base}{MENU_REASON_SEP}{head}")


    @staticmethod
    def _has_library() -> bool:
        """True iff the local session-library index holds at least one recording. Guarded — a menu
        sync must never raise, and an unreadable index reads as 'nothing to browse'."""
        try:
            return bool(library.load().get("entries"))
        except Exception:  # noqa: BLE001 — the guard must never raise out of a menu sync
            return False

    @staticmethod
    def _has_library_file() -> bool:
        """True iff the library index FILE exists — what "Reveal library in Finder" shows and "Back up
        library…" copies (an emptied index is still a file worth either). Guarded like the above."""
        try:
            return os.path.isfile(library.library_path())
        except Exception:  # noqa: BLE001 — the guard must never raise out of a menu sync
            return False

    def _has_valid_laps(self) -> bool:
        """True iff the loaded session has at least one COMPLETE lap — the predicate behind every
        data export, since none of them has a row to write without one. Guarded: any failure reads
        as 'no laps' so a menu sync can never raise."""
        if not hasattr(self, "session"):
            return False
        try:
            return bool(self.session.valid_lap_ids())
        except Exception:  # noqa: BLE001 — the guard must never raise out of a menu sync
            return False

    def _share_card_blocked(self) -> bool:
        """True when a shareable lap card must NOT be offered (no valid/verified lap). Reads the
        pure card_data verdict; any failure means 'not shareable' (grey it out, never crash)."""
        if not hasattr(self, "session"):
            return True
        try:
            return share_card.card_data(self.session, unit=self._speed_unit).blocked
        except Exception:  # noqa: BLE001 — a menu sync must never raise
            return True

    def _demo_open(self) -> bool:
        """True while the open recording is the synthetic demo (`demo.is_demo`), which keeps
        nothing: no saved line, mark or track. Guarded — a menu sync must never raise."""
        paths = getattr(self, "_paths", None)
        try:
            return bool(paths) and hasattr(self, "session") and demo.is_demo(paths)
        except Exception:  # noqa: BLE001 — the guard must never raise out of a menu sync
            return False

    def _can_save_track(self) -> bool:
        """True iff the current session has usable timing lines to promote into a track: a session
        is loaded, it has valid laps (the start line really segments this trace), and the trace
        carries a location to anchor detection on. Guarded — any failure means 'not saveable'."""
        if not self._has_valid_laps():
            return False
        try:
            return self.session.point_count() > 0
        except Exception:  # noqa: BLE001 — the guard must never raise out of a menu sync
            return False

    def _save_as_track(self):
        """File ▸ Save as track…: promote the current start/sector lines (lat/lon) into a named
        track in the database, so a future recording at this location auto-detects them. Fully
        guarded — a DB write must never disrupt the session (mirror library.upsert_and_save's
        defensive style)."""
        if self._demo_open():  # defensive: the menu greys it there (`ExportController.sync_menu`)
            self.exports.sync_menu()
            self.statusBar().showMessage(gate_refusal(self._save_track_action), STATUS_MS)
            return
        if not self._can_save_track():  # defensive: action fired with nothing usable loaded
            self.statusBar().showMessage("no usable timing lines to save as a track", STATUS_MS)
            return
        suggested = self.session.track_name or self._loaded_label() or ""
        # Name the trust state IN the prompt when the lines are still auto-fitted. Saving them is
        # the documented remedy (the map's amber banner says so), so this must not block — but the
        # save promotes them into the REUSABLE database, where every future recording here inherits
        # them, and that is worth one sentence before it happens.
        prompt = "Track name:"
        if not self.session.timing_verified:
            prompt = ("Track name:\n\nThis recording's start/finish line was auto-fitted, not "
                      "confirmed by you. Saving it makes it the trusted line for every future "
                      "recording at this location — check it on the map first if you're unsure.")
        name, ok = QInputDialog.getText(self, "Save as track", prompt, text=suggested)
        name = name.strip()
        if not ok or not name:
            return
        try:
            centroid, bbox = self.session.track_location()
            start, sectors = self.session.timing_lines_latlon()
            entry = track_db.make_entry(name, centroid, start, sectors, bbox=bbox)
            # A stored track of the same name anchored at a DIFFERENT circuit would be destroyed by
            # this write — its start line, its sector lines and its anchor, with no undo (PR #153).
            # track_db refuses that silently-destructive save; ask first and name what is at risk,
            # matching the library's "Forget this recording" confirm convention. `replaces` is the
            # pre-save question, `replace=True` the confirmed path.
            at_risk = track_db.replaces(entry)
            if at_risk is not None and not self._confirm_replace_track(name, at_risk, centroid):
                self.statusBar().showMessage(
                    f"kept the track already saved as '{name}'", STATUS_MS)
                return
            # A write over a track DB this build could not read in full copies the original bytes
            # aside first (PR #165 made that survivable; it cannot make it visible). The save
            # hands back the copy it REALLY kept — where, and whether it displaced an earlier
            # copy — so the warning says what happened, not what a pre-save guess expected.
            rescued: list = []
            track_db.save_track(entry, replace=at_risk is not None, rescued=rescued)
            if rescued:
                self._warn_track_db_rescued(rescued[0])
        except (OSError, ValueError) as exc:
            _log.warning("could not save track %r: %s", name, exc)
            # A save refused because its copy could not be made says so in words, naming the file
            # to fix — and on the rescue warning's own surface, which stays until dismissed: a
            # locked tracks.json.bak refuses EVERY save until the user frees it, and a status
            # line that fades is not where that belongs (`_jsonstore.BackupFailed`).
            refused = isinstance(exc, _jsonstore.BackupFailed)
            said = exc.sentence if refused else exc
            # A plain write failure names the cause its errno gives (no space left on the disk
            # …), else the system's reason WITHOUT the raw "[Errno 28] …: '<path>'", whose path is
            # a hidden temp under the user's home folder (`_jsonstore.with_reason`). A refusal
            # (BackupFailed, or the store's own ValueError) keeps its own words.
            self.statusBar().showMessage(
                _jsonstore.with_reason("could not save track", exc, _jsonstore.STORES_SHOWN)
                if isinstance(exc, OSError) and not refused
                else f"could not save track: {said}", STATUS_MS)
            if refused:
                box = QMessageBox(QMessageBox.Warning, f"{APP_NAME} — track not saved",
                                  str(said), parent=self)
                box.exec()
            return
        # The freshly-saved track now wins detection for THIS session's name on the next load —
        # and it makes the timing VERIFIED (a named track is a trusted start line). Nothing was
        # re-segmented, so nothing rebuilt itself: this gesture owns propagating the flip to every
        # surface that reads it, or the app contradicts itself in one frame (QA W7-02/W7-03).
        # adopt_track, not a bare `track_name =`: the name has to record WHICH LINES it just
        # promoted, or it goes on certifying the recording after those lines are replaced by an
        # unconfirmed one (QA W3-02) — see Session.timing_verified.
        self.session.adopt_track(name)
        # 1. the views: trust strip, the map's on-canvas provisional cue, the Laps table's muting +
        #    ★ best mark, the Stats page's banner and muted tiles.
        if getattr(self, "view", None) is not None:
            self.view.refresh_timing_trust()
        # 2. the session library: the row's track name + trust flags, and with them this lap's place
        #    in the PB progression of the track it has just created.
        self.library_ctl.refresh_library_entry()
        # 3. the untimed status notice, which was still asserting "unknown track — start/finish line
        #    was auto-fitted". Retracted BEFORE the transient confirmation below so that one shows.
        self._apply_session_notice()
        # A replace and a create used to read identically; the message now says which happened, so
        # the one that destroyed another circuit's lines is visible after the fact too.
        verb = "replaced" if at_risk is not None else "saved"
        self.statusBar().showMessage(
            f"{verb} track '{name}' — future recordings here auto-detect it", STATUS_MS)
        _log.info("%s track %r in the track database", verb, name)

    def _confirm_replace_track(self, name: str, at_risk: dict, centroid) -> bool:
        """Ask before a Save-as-track OVERWRITES a different circuit stored under the same name
        (PR #153's `replaces` → this confirm). Leads with HOW FAR AWAY the stored one is, because
        that is the one thing that separates "I'm refining the lines of the track I'm standing at"
        (never asked — track_db doesn't count the same place as a clash) from "I'm about to destroy
        a circuit 79 km away". Same Yes/No + default-No shape as the library's "Forget this
        recording" confirm; the distance is best-effort (a malformed stored centroid just drops the
        number, never the question)."""
        where = ""
        try:
            lat, lon = at_risk["centroid"]
            metres = track_db.equirect_metres(lat, lon, centroid[0], centroid[1])
            where = f", about {metres / 1000:.0f} km from here"
        except (KeyError, TypeError, ValueError):  # a stored entry we can't measure against
            pass
        return QMessageBox.question(
            self, "Replace track",
            f"A different circuit is already saved as “{name}”{where}.\n\n"
            "Saving replaces its start line, its sector lines and its location. There is no undo, "
            "and recordings from that circuit will stop auto-detecting their timing lines.\n\n"
            "Replace it?",
            QMessageBox.Yes | QMessageBox.No, QMessageBox.No) == QMessageBox.Yes

    def _warn_track_db_rescued(self, kept) -> None:
        """Tell the user their track database could not be read in full, and where the copy went.

        PR #165 made this survivable: a save that is about to rewrite a `tracks.json` this build
        could not fully parse copies the original bytes aside first (`tracks.json.bak`, or a
        `tracks.json.damaged*.bak` slot when no circuit could be read at all). That makes the
        loss RECOVERABLE. It does not make it VISIBLE — and a rescue nobody is told about is one
        the user will never act on, because from the outside a healed track DB and a wiped one look
        the same: the save reports success and the circuit list is shorter.

        A modal, not a status line, and deliberately so. The status bar is where this app puts
        things you may miss; "your track database could not be read in full" is not one of those.
        Its sibling `_confirm_replace_track` already uses a modal for a comparable stake.
        Information-only, so a single OK — the save has already happened and there is nothing to
        decide; the actionable part is the path, so the path is the last thing said.

        The wording states only what `backup_pending` actually knows. It answers ONE question —
        "would rewriting this file lose something it holds?" — and that covers three different
        shapes: a file that does not parse (every circuit gone), a version this build does not
        know (unknown FIELDS dropped, the circuits themselves fine), and a single malformed entry
        (that one dropped). A message asserting "your circuits are missing" would be false in the
        commonest of the three, so it says what is true in all of them and points at the copy.

        `kept` is the `_jsonstore.Kept` the save returned. "Nothing was thrown away" only when
        nothing was: the copy can REPLACE an earlier one — the third damaged slot from the fourth
        damaged file on, or `tracks.json.bak` — and then the second paragraph says so
        (`track_db.rescue_words`, wave 45)."""
        box = QMessageBox(QMessageBox.Warning, f"{APP_NAME} — saved tracks rewritten",
                          "Your saved-track database could not be read in full, so Pacer has "
                          "rewritten it in the format this version understands. Some circuits, or "
                          "some of their details, may be missing from it now.\n\n"
                          + track_db.rescue_words(kept),
                          parent=self)
        box.setDetailedText(kept.path)
        box.exec()












    def _report_image_width(self, png: bytes) -> int | None:
        """The width, in CSS pixels, the HTML report must lay `png` out at — its LOGICAL size,
        i.e. the device pixels the grab produced divided by this window's device pixel ratio.
        None when the PNG can't be read (the caller then emits no width, as before).

        WHY the export needs this at all. `QWidget.grab()` renders at the screen's device pixel
        ratio, so the same panel on the same 1512 x 982 logical screen comes back 917 px wide on
        a non-Retina Mac and 1834 px wide on a Retina one. The report embeds those bytes with no
        width, so the browser lays each figure out at its DEVICE width and the exported document
        silently describes the machine it was exported from: measured on one recording, the same
        two figures laid out 917 px wide from DPR 1 and 1120 px wide from DPR 2 (+22 %, the clamp
        being the stylesheet's own 70em column), making the page 168 px longer and moving the
        print/PDF page break. Stating the logical width pins the LAYOUT while leaving the extra
        pixels to do what they are for — the figure stays crisp when zoomed or printed, and the
        browser only ever downsamples, never upsamples, because this width is by construction
        <= the PNG's own. (The sibling exports that render into a fixed-size QImage — the g-meter
        dial, the lap card, the overlay MP4 frame — are already byte-identical across DPRs; the
        live-widget grab was the only path that leaked the screen into a file.)"""
        image = QImage.fromData(png, "PNG")
        if image.isNull() or image.width() <= 0:
            return None
        dpr = float(self.devicePixelRatioF() or 1.0)
        return max(1, round(image.width() / dpr)) if dpr > 0 else image.width()

    # ------------------------------------------------ shareable lap card (image)
    # File ▸ Export ▸ "Lap card (image)…" / "Copy lap card" + the PB-toast one-tap share. The
    # numbers come from share_card.card_data (pure Session accessors); the speed-map thumbnail is
    # the best lap's own trace, drawn from data by share_card.lap_map_png. Honesty lives in
    # card_data (blocked ⇒ never built; stamped ⇒ "estimated timing" burned on).
    def _build_share_card(self):
        """Render the shareable lap card to a QImage from the current session, or None when the
        session is blocked (provisional / no valid lap) or a session/view is missing. The map
        thumbnail is the best lap's trace, drawn from data (a lap with no drawable trace just drops
        the thumbnail, the card still renders). Palette + unit follow the app's active choices."""
        if not hasattr(self, "session") or getattr(self, "view", None) is None:
            return None
        # The PB verdict and the row it beat, for the card's PB mark (QA JOURNEY-7): a function of
        # the session and the Library as it stands, not of which open this is
        # (`LibraryController.card_pb`).
        ctl = getattr(self, "library_ctl", None)
        standing, prior_date = ctl.card_pb() if ctl is not None else (None, None)
        data = share_card.card_data(
            self.session, unit=self._speed_unit, pb_standing=standing, prior_date=prior_date,
            synthetic=self._demo_open())
        if data.blocked:
            return None
        # The card's map is the BEST LAP'S OWN TRACE, drawn from data (EXP-3) — not a grab of the
        # live map, which carried whatever lap, glyph layer and stray GPS the window was showing.
        # `lap_map_png` returns None rather than raising; the card then simply has no map.
        # The corners to ring are the card's own opportunity, so it is computed once, not twice.
        # Its height is the card's room (`map_room`): a row the card does not have goes to the map.
        map_png = share_card.lap_map_png(self.session, data.best_lap_id, unit=self._speed_unit,
                                         focus=data.top_opp.cids if data.top_opp else (),
                                         plate_h_max=share_card.map_room(data)[1])
        return share_card.render_card(data, map_png, palette=theme.active_palette())

    def _grab_report_map_png(self, map_view) -> bytes:
        """Grab the MapView to PNG for the HTML REPORT: the app's pure-INTERACTION chrome hidden,
        the explanatory "Map key" KEPT. The report used to embed the raw live grab, so the exported
        document carried the coral video-position marker and the orange start-line drag handles —
        editing affordances that mean nothing in a document, sitting on top of the corner labels.

        Built on the share card's ``grab_clean`` context (ONE definition of "interaction chrome", so
        a future timing-line type is covered here too), then the key is put back for the duration of
        the grab: it is the only explanation the report has for the brake / corner-apex glyphs its
        own map paints, and unlike a self-contained brag image a document has nowhere else to carry
        it. Its "Drag = start / sector line" row goes with the chrome — it describes a gesture a
        still image can't offer, pointing at handles this grab just hid — and so does every row for
        a mark the grab does not draw (`_report_key_drops`). Falls back to the plain
        grab for a bare widget (tests) with no such context; every legend touch is best-effort,
        because chrome must never fail an export.

        AND THE PLATE IS FORCED **OPEN**, because keeping it is not the same as showing it. PR #190
        made the key's collapse a PERSISTED preference (before it, collapse reset on every launch
        and every recording, so a report from a fresh window always carried the full key). One
        click on the plate, ever, and every report from then on shipped a 34 px `› Map key` title
        bar instead of the 88 px three-row key — a document whose own map paints brake triangles
        and corner-apex dots with nothing anywhere explaining them, plus a disclosure chevron in a
        still image where a click does nothing. An on-screen preference must not decide what a
        document says, so the grab opens the plate and puts the user's choice back afterwards; the
        choice is written by `_MapLegend.mousePressEvent`'s toggle callback, which this never
        touches, so `prefs.map_key_collapsed()` is untouched too.

        What is NOT overridden is `_fits`: #190's short-canvas fallback is physics, not a
        preference. `_reposition_key` re-derives it from the canvas the splitter actually left, so
        a map dragged below the plate's own height still exports the title-only plate — forcing it
        open there would hand the document a plate clipped at the canvas edge, which is the exact
        defect #190 fixed."""
        grab_clean = getattr(map_view, "grab_clean", None)
        if grab_clean is None:
            return self.exports.grab_png(map_view)
        with grab_clean():
            key = getattr(map_view, "_map_key", None)
            rows = getattr(key, "_ROWS", None)
            # The user's collapse choice, or _ABSENT for a legend that has no such concept (a
            # bare stand-in): restoring it must not INVENT the attribute on the way back.
            collapsed = getattr(key, "_collapsed", _ABSENT)
            # ...and its still-picture flag, which drops the title's caret: the plate is forced
            # open above, so the caret could only ever say "click to collapse", in an image.
            document = getattr(key, "_document", _ABSENT)
            touched = False
            try:
                if rows is not None:
                    # Instance-level shadow of the legend's class-level row list; `_relayout` sizes
                    # the plate to the new row count and the map re-pins it to its corner.
                    key._ROWS = tuple(r for r in rows if r[0] not in _report_key_drops(key))
                    if collapsed is not _ABSENT:
                        key._collapsed = False  # the DOCUMENT's key, not the screen's preference
                    if document is not _ABSENT:
                        key._document = True
                    touched = True
                    key._relayout()
                    map_view._reposition_key()  # re-derives _fits from the real canvas height
                    key.show()
            except Exception:  # noqa: BLE001 — a legend tweak never fails an export
                _log.warning("report map key not adjusted", exc_info=True)
            try:
                return self.exports.grab_png(map_view)
            finally:
                if touched:
                    del key._ROWS  # back to the class attribute
                    if collapsed is not _ABSENT:
                        key._collapsed = collapsed
                    if document is not _ABSENT:
                        key._document = document
                    key._relayout()
                    map_view._reposition_key()


    def _grab_report_map(self) -> tuple[bytes, int | None, str | None]:
        """The HTML REPORT's track map as (png, caption), drawn on a THROWAWAY map, then grabbed
        through `_grab_report_map_png` (#586's clean grab: no drag cue, no marker, the key forced
        open minus the rows for what is not drawn).

        The live grab depended on the window: exported from the first-open debrief, whose lap
        panel takes the whole window, the map panel was 0 px wide and the report embedded an EMPTY
        image; otherwise it was whatever lap the video was in, the line mode and zoom of the
        moment, a race's packs or Follow's close-up, a ringed corner, at the panel's shape.

        So the subject is PINNED, like the chart's (`_grab_report_chart`): the map the app opens
        on — the best lap's line, coloured by speed (the mode a fresh map starts in) in the
        reader's unit, its brake glyphs, the corner labels, the whole track framed, at a fixed
        size. A copy is the smaller and safer of the two ways to get that: MapView is built from
        the session plus four pushes (corners, unit, lap, brake markers), all made here as
        CentralView makes them; a sized render of the live view would have to save and restore
        its race, Follow, zoom, ring, lap and line mode, and its panel's place in a splitter.
        Nothing touches the live map, so there is nothing to restore.

        Returns (png, layout width, caption). The width is the copy's own logical width, stated,
        not divided out of the PNG: the copy is a top-level of its own, rendered at the PRIMARY
        screen's ratio, which need not be this window's (`_report_image_width` divides by the
        window's). On provisional timing the caption follows the page's one trust rule
        (`export_data.best_lap_cue`): the best lap by its time, not its number, and the stamp.

        Falls back to the report grab of the live widget for a bare one (tests)."""
        from . import export_data
        from .map_view import MapView

        live = getattr(getattr(self, "view", None), "map", None)
        if not isinstance(live, MapView):
            png = self._grab_report_map_png(live)
            return png, self._report_image_width(png), None
        session = self.session
        pen_scale = theme.pen_scale()   # see _grab_report_chart: a view build sets it globally
        copy = MapView(session)
        try:
            copy.setAttribute(Qt.WA_DontShowOnScreen, True)
            copy.set_speed_unit(self._speed_unit)
            copy.set_corners(session.corners.corner_map_markers())
            best = session.best_lap_id()
            copy.set_current_lap(best)
            if best is not None:
                copy.set_brake_markers([(session.driving.lap_brake_map_markers(best),
                                         self.view._driving_lap_colour(best, 0))])
            copy.resize(*REPORT_MAP_SIZE)
            # Settled on posted events only, as the chart is; the fit re-run on the laid-out
            # canvas, because the copy's first fit is taken before it has a size.
            copy.show()
            for _ in range(3):
                QApplication.sendPostedEvents()
                copy._fit_view()
            caption = None
            if best is not None:
                when = fmt_time(session.lap_time(best))
                named = export_data.best_lap_cue(session) is not None
                caption = copy.document_caption(f"Lap {lap_label(best)} {when} · best" if named
                                                else f"The best lap, {when}")
                if not named:
                    caption = f"{caption} {data_quality.STAMP_PROVISIONAL}."
            return self._grab_report_map_png(copy), REPORT_MAP_SIZE[0], caption
        finally:
            _discard_report_copy(copy)
            theme.set_pen_scale(pen_scale)

    def _grab_report_chart(self) -> tuple[bytes, str, int | None, str | None]:
        """The HTML REPORT's speed/Δ chart as (png, title, caption), drawn on a THROWAWAY chart
        rather than grabbed off the live one.

        The live grab put the app into the document (discovery 3, K3): the readout strip's "D:
        datum cursor · N: next Δ loss" and live statistic, the playhead and any datum cursor, and
        whatever laps the table, a comparison or a race happened to have up at export time — the
        same session gave a different figure every time. Its title said "Δ to best" over a chart
        that, at a fresh open, draws Δ to IDEAL. And at a fresh open the debrief keeps the charts
        panel collapsed to 0 px, so the report embedded an empty image.

        So the subject is PINNED: the chart the app opens on — the best lap alone, which the chart
        draws against the synthetic ideal lap (`PlotsView._delta_series`). Where that would be a
        flat zero line (no stitched ideal: too few laps, one lap quickest everywhere, no corners)
        it is the app's launch pick instead, the two fastest laps against the best
        (`CentralView._select_default`). The axis is distance, the app's default; the unit is the
        reader's, like every other figure in the report. Title and caption are read off the copy
        AFTER it drew, so they name exactly its laps and baseline, in the chart's own words.
        Brake glyphs, coast bands, corner labels and sector lines are pushed as CentralView pushes
        them. Nothing touches the live chart, so there is nothing to restore.

        Returns (png, title, layout width, caption); the width is stated for the reason
        `_grab_report_map` gives. A ONE-lap session has nothing to compare against, so its still
        has no Δ chart at all (a flat zero line under a "Δ to best" title says nothing), and says
        so. On provisional timing the best lap's curve and the caption name it by its time, never
        its number (`export_data.best_lap_cue`, the header's rule), and the stamp is added.

        Falls back to the plain grab for a bare widget (tests) with no session to draw."""
        from . import export_data
        from . import plots_view as pv

        live = getattr(getattr(self, "view", None), "plots", None)
        if not isinstance(live, pv.PlotsView):
            png = self.exports.grab_png(live)
            return png, "Speed · Δ", self._report_image_width(png), None
        session, mode = self.session, "distance"
        # A PlotsView points theme's GLOBAL pen scale at its own screen's ratio when built; the
        # copy's screen need not be the window's, so the live chart's scale is put back after.
        pen_scale = theme.pen_scale()
        chart = pv.PlotsView(session)
        try:
            chart.setAttribute(Qt.WA_DontShowOnScreen, True)
            best = session.best_lap_id()
            named = best is None or export_data.best_lap_cue(session) is not None
            chart.set_document_still(name_best=named)
            chart.set_speed_unit(self._speed_unit)
            chart.resize(*REPORT_CHART_SIZE)
            chart.set_laps([best] if best is not None else [])
            if chart.delta_baseline_kind() == pv.DELTA_BASELINE_BEST:
                fastest = [r["idx"] for r in sorted(session.lap_rows(), key=lambda r: r["time"])]
                if len(fastest) >= 2:
                    chart.set_laps(fastest[:2])
                else:
                    chart.drop_delta_pane()   # one lap: a Δ to itself is no information
            ids = chart.selected_lap_ids()
            chart.set_sector_lines(session.sector_plot_positions(mode))
            chart.set_corner_labels(session.corner_plot_positions(mode))
            colour = self.view._driving_lap_colour
            chart.set_brake_markers([(session.driving.lap_brake_plot_positions(lid, mode),
                                      colour(lid, k), lid) for k, lid in enumerate(ids)])
            chart.set_coasting_spans(
                [(session.driving.lap_coasting_plot_spans(ids[0], mode), colour(ids[0], 0))]
                if ids else [])
            # Shown off-screen so it lays out at its size, then settled by hand — POSTED events
            # only (the layout requests), never an event loop: no timer, input or playback tick of
            # the live window runs inside an export. What the copy would otherwise wait for is run
            # directly: the axis gutters, re-measured on the laid-out scene (the first budget is
            # taken before there is one and reserves 48 px under the x-axis title — measured — which
            # the live chart's later resizes correct and a one-shot copy never gets), and the
            # legend's placement, which the live chart runs on a zero-delay timer. Three passes
            # reach the fixed point (on the demo: byte-identical to letting the event loop settle
            # it, and to eight passes; one pass is not).
            chart.show()
            for _ in range(3):
                QApplication.sendPostedEvents()
                chart._budget_axis_gutters()
                chart._place_speed_legend()
            title = ("Speed" if not chart.p_delta.isVisible()
                     else f"Speed · {pv.DELTA_SHORT_LABELS[chart.delta_baseline_kind()]}")
            caption = chart.document_caption()
            if not named:
                caption = f"{caption} {data_quality.STAMP_PROVISIONAL}."
            return self.exports.grab_png(chart), title, REPORT_CHART_SIZE[0], caption
        finally:
            _discard_report_copy(chart)
            theme.set_pen_scale(pen_scale)

    @staticmethod
    def _save_card_png(image, path: str) -> None:
        """Write the card QImage to `path` as PNG (`share_card.save_card_png`, never a stump over
        the previous file); raise OSError on failure so _run_export shows the standard warning."""
        share_card.save_card_png(image, path)

    def _copy_share_card(self):
        """File ▸ Export ▸ "Copy lap card": render the card and put it on the clipboard, so the
        user can paste it straight into a chat. clipboard() is injected-testable (monkeypatched in
        the offscreen test); guarded so a clipboard hiccup never crashes the app."""
        image = self._build_share_card()
        if image is None:
            self.statusBar().showMessage("no verified lap to make a shareable card for", STATUS_MS)
            return
        try:
            QApplication.clipboard().setImage(image)
        except Exception:  # noqa: BLE001 — a clipboard failure must not disrupt the app
            _log.exception("lap card not copied")
            self.statusBar().showMessage("could not copy the lap card", STATUS_MS)
            return
        self.statusBar().showMessage("lap card copied — paste it into a chat", STATUS_MS)

    def _share_pb_card(self):
        """The PB toast's one-tap share: save the shareable lap card at the personal-best moment
        (the peak-pride surface). Routes through the same save path as the menu action."""
        self.exports.export_share_card()








    def _confirm_provisional_video(self) -> bool:
        """Ask before burning a PROVISIONAL lap time into an MP4. The overlay export is the app's
        other shareable output, and it used to be the only one exempt from the timing-trust
        verdict: on a session where card_data() blocks both lap-card actions, this rendered a clip
        with the lap time painted across it and nothing anywhere in the frame saying the number is
        estimated.

        It WARNS rather than refusing, because unlike a brag card a provisional clip is still
        useful — reviewing your own footage doesn't need a verified start line. What it must not be
        is silent. Default is Cancel, and the way out (save the track) is named.

        THE SECOND PARAGRAPH USED TO SAY "with nothing in the frame to say so", AND THAT IS NO
        LONGER TRUE. The frame burns the word now (export_video._paint_stamp, decided in
        data_quality's burned-frame block), so the dialog states what the clip will carry instead
        of describing a silence that has since been fixed. The dialog stays: a burned mark is a
        disclosure, not a substitute for the line being right, and the mark is permanent in a way
        a dismissed dialog is not — which is exactly what is worth knowing BEFORE a render.

        The BODY names the product, for the reason _load_failure_dialog states at length: macOS
        drops a QMessageBox's window title, so the title argument below is a no-op there and the
        first sentence is the only naming this dialog gets (QA D2-10, never applied to the export)."""
        return QMessageBox.warning(
            self, f"{APP_NAME} — export overlay video",
            f"{APP_NAME} can export this lap, but the recording's timing is provisional: the "
            "start/finish line was auto-fitted, not confirmed by you, so the lap time is an "
            "estimate.\n\n"
            "That estimate gets burned into the video, so the clip will carry a PROVISIONAL mark "
            "under the lap time for its whole length — in every copy of it, permanently. It is the "
            "same flag that switches the shareable lap card off for this session. Save it as a "
            "track (File ▸ Save as track…) to confirm the line first and the mark goes away.\n\n"
            "Export anyway?",
            QMessageBox.Yes | QMessageBox.Cancel, QMessageBox.Cancel) == QMessageBox.Yes





    # ----------------------------------------------- cross-recording reference (F7)
    def _load_reference_file(self):
        """Coaching ▸ "Load reference recording…": pick another recording (same track) whose best lap
        becomes the Δ / map / table reference. The picked file's chapters are chained, then loaded OFF
        the UI thread (same ~1.4–4 s Session.load as the primary open — running it synchronously here
        froze the window on the moat cross-recording-compare path). On completion the loaded Session is
        adopted via set_reference_session + _apply_reference_change on the UI thread; on a guard refusal
        or a load failure the local best lap is kept and the reason surfaces (a status line + notice),
        never a freeze.

        The picked folder is NOT remembered as File ▸ Open's (QA JOURNEY-5). A reference is another
        day's recording as a rule, and the detour to 30 Aug's folder for a PB compare left the next
        File ▸ Open starting there instead of among today's footage. The picker still starts where
        File ▸ Open does."""
        if not hasattr(self, "session"):
            return
        start_dir = self._open_start_dir()
        path, _ = QFileDialog.getOpenFileName(
            self, "Load reference recording", start_dir, "GoPro recordings (*.MP4 *.mp4)")
        if not path:
            return
        paths = chapters.discover_siblings(path)
        self._start_reference_load(paths)

    def _start_reference_load(self, paths: list[str]) -> bool | None:
        """Spawn the off-thread reference Session.load for `paths` (the file-picker-free half of
        _load_reference_file, so tests drive it without a dialog). Reuses the primary open's
        SessionLoadWorker; a lightweight status-bar "Loading reference…" replaces the whole-view
        placeholder (the primary session stays shown).

        SINGLE-FLIGHT, exactly as the primary _load is: only ONE reference load runs at a time, and a
        superseding pick is QUEUED and started when the current worker finishes. The token bump comes
        first regardless, so the older worker's result is dropped whether it was superseded before or
        after it started.

        THIS PARAGRAPH WAS THE DOCSTRING BEFORE IT WAS THE CODE. The body bumped the token and
        started a worker unconditionally, so N rapid picks ran N concurrent full Session.loads — each
        one a ~1.4–4 s numpy/C++ read of a whole recording — and kept exactly one result. The token
        machine made that *correct*, which is why it never showed up as a bug; it is why the "must
        not run alongside a second reference load" guard the docstring promised has to be real.

        A recording with no GPS refuses here, before any read, through the channel every other
        refusal takes (its menu items are already off; this is the belt for any other way in), and
        returns False so a caller that marks a gesture as running does not."""
        if hasattr(self, "session") and data_quality.no_start_line(self.session):
            _log.warning("reference not loaded — %s", data_quality.NO_GPS_NO_REFERENCE)
            QMessageBox.information(self, f"{APP_NAME} — reference not loaded",
                                    data_quality.NO_GPS_NO_REFERENCE)
            return False
        print(f"studio: loading reference recording — {len(paths)} chapter(s)…", flush=True)
        self.statusBar().showMessage("Loading reference…", STATUS_MS)
        # Bump the token: any in-flight reference worker started earlier is now stale; its result is
        # ignored when it finishes (see _on_reference_loaded / _on_reference_load_failed).
        self._ref_load_token += 1
        token = self._ref_load_token
        # The RECORDING this pick is for (see _drop_orphaned_reference) — or, made while a primary
        # load is in flight, whichever recording that load leaves open: the window still holds the
        # outgoing session, but the user is waiting on the incoming one (_settle_reference_pick).
        self._ref_asked = (token, (_AWAITS, self._load_token) if self._primary_unsettled()
                           else self._recording_identity())
        if self._ref_load_worker is not None and self._ref_load_worker.isRunning():
            self._pending_reference_load = (token, list(paths))
            self._ref_load_worker.cancel()  # its result is stale now: stop the read, as _load does
            return
        self._start_reference_worker(token, paths)

    def _start_reference_worker(self, token: int, paths: list[str]):
        """Spawn the single in-flight reference worker for `token` (see _start_reference_load's
        single-flight rule)."""
        worker = SessionLoadWorker(token, paths)
        self._ref_load_worker = worker
        self._load_workers.add(worker)  # hold it so the QThread isn't GC'd mid-load (shared drain set)
        worker.loaded.connect(self._on_reference_loaded)
        worker.failed.connect(self._on_reference_load_failed)
        worker.finished.connect(lambda w=worker: self._on_reference_worker_finished(w))
        start_worker(worker)    # the GUI-thread gc.collect() every worker starts behind

    def _on_reference_worker_finished(self, worker):
        """A reference load worker's QThread finished: drop it from the shared in-flight set and
        release it (see _release_worker), then (single-flight) start the most recent QUEUED reference
        load if one is pending and still current."""
        self._load_workers.discard(worker)
        if self._ref_load_worker is worker:
            self._ref_load_worker = None
        self._release_worker(worker)
        pending = getattr(self, "_pending_reference_load", None)
        if pending is not None:
            self._pending_reference_load = None
            token, paths = pending
            if token == self._ref_load_token:  # still the latest pick — run it now
                self._start_reference_worker(token, paths)

    def _on_reference_loaded(self, token: int, paths: list[str], ref):
        """Reference load succeeded (UI thread, queued signal): adopt the loaded Session as the
        reference (the guard + apply half — set_reference_session — that load_reference already splits
        out) and refresh the derived views. Ignores a STALE result (a newer reference load superseded
        this one). A guard refusal keeps the baseline it had (the local best lap, or the reference
        already loaded) and surfaces the reason.

        A reference belongs to the RECORDING IT WAS PICKED FOR — the one on screen at the pick, or,
        for a pick made while a load was in flight, the one that load left open (`_ref_asked`,
        `_recording_identity`: a reopen of the same recording is the same recording). If the window
        holds another recording when the result lands, it is dropped (`_drop_orphaned_reference`):
        measured before this rule, a pick made on A and overtaken by opening A3 was adopted onto A3
        with no word, a "Compare with your previous PB" opened a cross compare on A3 by itself, and
        opening a recording of ANOTHER circuit raised a modal "these don't look like the same
        track" over it about a pick made for A.

        One that lands while a PRIMARY load is unsettled cannot know yet: a load that lands
        replaces the recording, and one that is cancelled, fails or rolls back keeps it. So it is
        HELD (`_held_reference`) and re-delivered when that load settles (`_settle_reference_pick`).
        Refusing it on the spot (the rule before) threw a pick away on a reload that then failed."""
        if token != self._ref_load_token:
            return  # superseded by a newer reference load; drop this result
        if self._hold_reference_for_the_primary(self._on_reference_loaded, token, paths, ref):
            return
        # This result settles the "Compare with your previous PB" that asked for it, whatever it
        # says: only an ADOPTED reference goes on to the compare (at the end).
        # (Read defensively, like _pending_reference_load: a bare StudioWindow.__new__ fixture
        # never ran the constructor that sets it.)
        pb_compare = token == getattr(self, "_pb_compare_token", None)
        self._pb_compare_token = None
        if not hasattr(self, "session"):
            return  # the primary session went away while the reference loaded — nothing to attach to
        if self._drop_orphaned_reference(token):
            return
        # Labelled by what the reference SESSION holds, not what was asked for: a reference whose
        # chapter 1 is not video is badged on every Δ surface, and "· 3 chapters" there would be a
        # claim about the comparison's inputs that isn't true (see _label_for).
        reason = self.session.set_reference_session(
            ref, source_label=self._label_for(ref, paths))
        if reason is not None:
            _log.warning("reference not loaded — %s", reason)
            self._end_reference_status()
            QMessageBox.information(self, f"{APP_NAME} — reference not loaded", reason)
            return
        self._apply_reference_change()
        # After the change: the notice now carries what the reference load skipped, if anything.
        self._end_reference_status()
        if pb_compare:
            self._enter_pb_compare()

    def _on_reference_load_failed(self, token: int, paths: list[str], exc: Exception):
        """Reference load failed (UI thread, queued signal): drop a STALE result, else surface the
        reason without a freeze and keep the local best lap (the feature is additive). Mirrors
        load_reference's own could-not-load message, just off-thread.

        The sentence is the main open's (`_load_failure_message`) — the same file fails for the same
        reason whichever door it came through — then the name of THAT file, then what stays the
        baseline, as every guard refusal ends. It used to print the exception's class and text:
        "could not load the reference recording (TelemetryUnreadable: Failed to open file:
        /…/GX019201.MP4)". Those go to the log."""
        if token != self._ref_load_token:
            return  # superseded by a newer reference load; drop this result
        if self._hold_reference_for_the_primary(self._on_reference_load_failed, token, paths, exc):
            return
        self._pb_compare_token = None  # the compare that asked for it ends with it
        _log.warning("reference not loaded — %s: %s", type(exc).__name__, exc, exc_info=exc)
        # A failure about a pick made for a recording no longer open is not this one's to show.
        if self._drop_orphaned_reference(token):
            return
        reason = self._load_failure_message(paths, exc)
        # The file it is about, by its NAME: a reason with no file behind it sends the user looking
        # through every chapter of the reference (wave 42). The name only, never the folder: the
        # path stays in the log, as the exception's text does.
        offending = self._offending_path(paths, exc)
        reason = f"{reason}\n\n{os.path.basename(offending)}\n\n" if offending else f"{reason} "
        session = getattr(self, "session", None)
        if session is not None:
            kept = session.reference_kept()
            reason = f"{reason}{kept[:1].upper()}{kept[1:]}."
        self._end_reference_status()
        QMessageBox.information(self, f"{APP_NAME} — reference not loaded", reason.strip())

    def _primary_unsettled(self) -> bool:
        """True while a primary load has not settled for a reference's purposes: its worker is
        still reading, or it landed and its view build (which can still roll back, and pumps events
        in `_announce_stage`) has not finished (`_ref_hold_open`)."""
        return (getattr(self, "_loading_token", None) is not None
                or getattr(self, "_ref_hold_open", False))

    def _recording_identity(self):
        """Which RECORDING the window holds, as a reference pick remembers it: its sidecar path —
        the same "is this the same recording" test `_on_session_loaded` uses to carry the undo
        history across a reopen. Every chapter of a recording maps to the FIRST chapter's sidecar
        (`sidecar.sidecar_path`), so a reopen, or Load full recording over a chapter subset, is the
        same recording. With no sidecar path (no paths: harness windows) the Session object
        itself stands in."""
        path = getattr(self, "_sidecar_path", None)
        return ("recording", path) if path else ("session", getattr(self, "session", None))

    def _hold_reference_for_the_primary(self, slot, token: int, paths: list[str], result) -> bool:
        """A reference result landing while a PRIMARY load is unsettled: keep it for
        `_settle_reference_pick` and say True. Whether the recording it was picked for survives is
        decided by that load — replaced if it lands, kept if it is cancelled, fails or rolls back —
        so the result waits for the answer instead of guessing it. Only the latest result is ever
        kept: a newer pick bumps the token and the held one is dropped at delivery."""
        if not self._primary_unsettled() or not hasattr(self, "session"):
            return False
        self._held_reference = (slot, token, list(paths), result)
        return True

    def _settle_reference_pick(self, load_token: int) -> None:
        """Primary load `load_token` settled (landed, failed, cancelled or rolled back). A pick
        made while THAT load was in flight now belongs to the recording it left open; one made
        while an EARLIER load was in flight — superseded by this one before it settled — awaited a
        recording that never opened, and is marked so it drops with the status line. Then a
        reference result held meanwhile goes to its own slot, which finds that recording — the one
        it was picked for (adopted) or another (dropped). Called at every settle point, after
        `loadFinished`."""
        self._ref_hold_open = False
        if getattr(self, "_loading_token", None) is not None:
            return   # a further load already started (a multi-item open's next try): not settled
        asked = getattr(self, "_ref_asked", None)
        if asked is not None and isinstance(asked[1], tuple) and asked[1][0] == _AWAITS:
            awaited = asked[1][1]
            self._ref_asked = (asked[0], self._recording_identity() if awaited == load_token
                               else (_SUPERSEDED, awaited))
        held = getattr(self, "_held_reference", None)
        self._held_reference = None
        if held is not None:
            slot, token, paths, result = held
            slot(token, paths, result)

    def _drop_orphaned_reference(self, token: int) -> bool:
        """Drop the result of reference pick `token` if the window no longer holds the recording it
        was picked for (`_recording_identity`), and say so once, quietly. True when dropped.

        Success or failure alike: nothing adopted, no compare opened, no dialog — the only words
        are one status-bar line, the channel and voice a cancelled load uses ("Load cancelled —
        kept the recording already open."), because a dialog about a pick made for a recording no
        longer on screen interrupts the one that is. (The "Compare with your previous PB" intent
        has already ended: both slots clear it before asking.) A result delivered with no
        recorded pick (harnesses calling the slot directly) is not judged."""
        asked = getattr(self, "_ref_asked", None)
        if asked is None or asked[0] != token:
            return False
        # Settled either way: what the pick remembers is not held past it (a Session kept alive
        # here would outlive every reload after it).
        self._ref_asked = None
        awaiting = isinstance(asked[1], tuple) and asked[1][0] == _AWAITS   # (never held: no load)
        if awaiting or asked[1] == self._recording_identity():
            return False
        _log.info("reference not loaded — the recording it was picked for is no longer open")
        # Timed like every other line; its expiry gives the bar back (`_give_the_bar_back`).
        self.statusBar().showMessage(REFERENCE_FOR_ANOTHER_RECORDING, STATUS_MS)
        return True

    def _end_reference_status(self) -> None:
        """Take "Loading reference…" down and put the session notice back. Clearing the bar alone
        wiped the notice about the recording still on screen at the end of every reference load —
        and with it the clause naming a chapter the REFERENCE load skipped, which the notice exists
        to say (wave 42)."""
        self.statusBar().clearMessage()
        # Only over a MOUNTED session view: the notice describes the session on screen, and with no
        # view (the loading card of a primary load, a welcome or recovery surface) there is none —
        # the load that builds the view applies it then (`_on_session_loaded`). The same guard
        # `_apply_reference_change` keeps on the view.
        if getattr(self, "session", None) is not None and getattr(self, "view", None) is not None:
            self._apply_session_notice()

    def _clear_reference(self):
        """Coaching ▸ "Clear reference": drop the cross-recording reference; everything reverts to the
        session's own best lap."""
        if not hasattr(self, "session") or not self.session.has_reference():
            return
        # Leave a cross-recording compare FIRST: it exists only for the reference, and it holds the
        # reference Session on pane B (QA-W2R-05). Done before clear_reference() so the controller's
        # exit path still sees the reference it is unwinding, and before _apply_reference_change()
        # so the single rebuild below lands on the restored single-pane state.
        view = getattr(self, "view", None)
        if view is not None:
            view.compare.on_reference_cleared()
        self.session.clear_reference()
        self._apply_reference_change()

    def _enter_cross_compare(self):
        """Coaching ▸ "Compare vs reference recording": enter the cross-recording video compare —
        pane A = this recording's current/selected lap, pane B = the reference recording's lap, each
        playing its own footage. No-op (with a notice) if no reference is loaded."""
        if not hasattr(self, "session") or self.session.reference_session() is None:
            QMessageBox.information(
                self, f"{APP_NAME} — no reference recording",
                NO_REFERENCE_TO_COMPARE)
            return
        # The compare controller lives on the live central view — which is None between views (a
        # reload's loading card is up), so this is asked for, not assumed. Same message either way:
        # "the compare could not be set up" is exactly what a window mid-swap means.
        view = getattr(self, "view", None)
        if view is None or not view.compare.enter_cross():
            QMessageBox.information(
                self, f"{APP_NAME} — cross-recording compare unavailable",
                "The reference recording's lap could not be set up for compare.")

    def _compare_with_previous_pb(self):
        """"Compare with your previous PB": the PB moment's one gesture, on the card and beside the
        debrief's PB line (board review PS-B4). "Where did the time come from?" was four steps in
        three menus — File ▸ Open, Coaching ▸ Load reference…, Coaching ▸ Compare vs reference,
        then the export — though every piece had shipped. This loads the library row the new PB
        beat (`LibraryController.previous_pb`) as the reference, through the same guarded,
        off-thread, single-flight path the menu uses, and opens the compare on the two BEST laps
        once it is adopted (`_enter_pb_compare`); File ▸ Export comparison video… is then one click
        further. An analysis gesture, not a share loop: nothing here writes or sends anything.

        THE FOOTAGE MAY BE GONE: 4 of the owner's 8 library rows point at files that were moved or
        deleted since. Footage already known missing is not offered at all (the menu item says why
        on itself, the debrief and the card leave the button out — REG2-3); what reaches here is a
        file that went after the offer, checked first and said plainly — which file, missing from
        where — instead of a load failing on it. A refusal by the reference guards (another track, a lap of
        a different length) arrives through the notice every reference pick gets."""
        row = getattr(self.library_ctl, "previous_pb", None)
        if row is None or not hasattr(self, "session"):
            return
        # Checked again on the click: the menu's probe and the debrief's offer were answered when
        # they opened, and the file can go between then and now — the modal is for that case.
        gone, missing = missing_footage(row)
        running = getattr(self, "_pb_compare_token", None)
        again = running is not None and running == getattr(self, "_ref_load_token", None)
        # One session-log line per click, before any modal (FIRST-OPEN-LOOP-3): the row it loads.
        _log.info("compare with previous PB: %s — %s",
                  loop_subject(row.get("fingerprint"), row.get("track")),
                  "footage missing" if gone
                  else "already loading" if again else "loading")
        if gone:
            QMessageBox.information(self, f"{APP_NAME} — previous PB not found",
                                    previous_pb_missing_text(row, missing))
            return
        if again:
            return  # this gesture's load is already running; a second click would only restart it
        # The row's own paths, not their siblings: the recording as it was when it set that best.
        if self._start_reference_load([p for p in row.get("paths") or [] if p]) is False:
            return  # refused before any load: no gesture left running
        self._pb_compare_token = self._ref_load_token

    def _enter_pb_compare(self):
        """The compare "Compare with your previous PB" asked for, now its reference is adopted:
        pane A this session's best lap, pane B the reference's (the lap a reference adopts IS its
        best). A maximized panel — the debrief is one — gives the grid back first: the compare
        plays in the video panel, which the maximize has collapsed to nothing, and restoring ends
        the debrief on the tab the driver left."""
        view = getattr(self, "view", None)
        if view is None:
            return
        if getattr(view, "is_video_focused", lambda: False)():
            view.set_video_focus(False)
        maximized = getattr(view, "_maximized_panel", None)
        if maximized is not None and maximized is not getattr(view, "_video_panel", None):
            view._restore_splitter_sizes()   # the inverse of the ⛶ collapse, as Esc does it
        if not view.compare.enter_cross(lap_a=self.session.best_lap_id()):
            QMessageBox.information(
                self, f"{APP_NAME} — cross-recording compare unavailable",
                "The reference recording's lap could not be set up for compare.")

    def _apply_reference_change(self):
        """Refresh every "vs best" surface after the reference was loaded or cleared, and update the
        menu + status chip. The reference replaces the local best lap as the Δ / map / sector /
        per-corner baseline, so it refreshes the same panels a re-segment does (via the shared seam).

        VIEW-GUARDED, like _clear_reference: `self.view` is None whenever no view is mounted — between
        a load's dispose and its rebuild, and on every welcome/recovery surface — and the unguarded
        `self.view.rebuild_derived_views(...)` raised straight out of a queued slot there. The guard
        is at the DEREFERENCE rather than duplicated in each caller, so no future caller can miss it.

        WHAT SKIPPING THE REFRESH DOES AND DOES NOT COST. It does not lose the reference: the
        reference lives on the SESSION, so any view later built against THAT session carries it. It
        is not a way to survive a RELOAD — a reload builds its view against a NEW session, which has
        no reference, and an earlier version of this comment claimed otherwise. That case is refused
        up front now (see _on_reference_loaded) rather than allowed to vanish silently here.

        The window chrome below is updated either way; it survives the swap."""
        view = getattr(self, "view", None)
        if view is not None:
            # reselect: default-select in single mode, keep the pinned pair while comparing.
            view.rebuild_derived_views(reselect=not view._comparing())
        self._update_reference_status()

    def _update_reference_status(self):
        """Reflect the active reference in the menu (enable Clear) + the permanent status-bar chip
        (the persistent which-reference-is-active indicator). Dormant: the chip is hidden and the
        statusbar is exactly as before."""
        active = hasattr(self, "session") and self.session.has_reference()
        if hasattr(self, "_clear_ref_action"):
            self._gate_action(self._clear_ref_action, active, self._NO_REFERENCE_REASON)
        # F7 Phase B: the cross-recording video compare needs both a reference AND its retained live
        # Session (Phase A could load a data-only reference; the compare needs the footage). Enable
        # only when both are present.
        if hasattr(self, "_cross_compare_action"):
            can_cross = active and self.session.reference_session() is not None
            self._gate_action(self._cross_compare_action, can_cross,
                              self._NO_REFERENCE_REASON if not active
                              else self._REFERENCE_WITHOUT_VIDEO_REASON)
        ref_chip = getattr(self, "_ref_chip", None)
        if ref_chip is None:
            return
        if active:
            label = self.session.reference_label()
            # A geometry-matched reference (unknown track name, matched by GPS location) is a valid
            # overlay but UNVERIFIED: both start lines may be provisional, so the aligned Δ phase can
            # be off. Say so in the TEXT, and tint the chip with the app's trust-caveat amber; a
            # confirmed same-named match is unchanged (no caveat, no tint).
            geometric = self.session.reference_match_is_geometric()
            ref_chip.setText(f"▶ reference: {label} · matched by location — unverified" if geometric
                             else f"▶ reference: {label}")
            # THE TINT HAS TO BE A DIFFERENT COLOUR. This branch used to merge
            # `color: PROVISIONAL_COLOR` over the chip — and PROVISIONAL_COLOR *is* C.text_dim,
            # which is the resting colour QLabel[role="Chip"] already paints, so the "caveat tint"
            # changed 0 of 12,338 pixels. PROVISIONAL_COLOR reads as a demotion in the lap grid,
            # where the text around it is C.text; on a chip it is a no-op. `tone="warn"` is the
            # amber trust tint the quality badge and the excluded-lap escalation already wear
            # (accent on accent_tint, 5.51:1 at 11 px, and accent does not move under the
            # colour-blind palette), and it changes every pixel. The colour is REDUNDANT with the
            # "— unverified" text above, which is the app's rule for colour cues, and set_tone
            # re-polishes so the flip actually reaches the screen. One call, both branches: an
            # empty tone clears a prior caveat, since the chip is reused across loads.
            set_tone(ref_chip, "warn" if geometric else None)
            ref_chip.setToolTip(
                "This reference was matched to your session by GPS location, not a confirmed "
                "track name. The overlay is valid, but set BOTH recordings' start/finish lines "
                "for exact Δ alignment." if geometric else "")
            self._mount_reference_chip(True)
        else:
            self._mount_reference_chip(False)

    def _mount_reference_chip(self, on: bool) -> None:
        """Add / remove the reference chip from the status bar, rather than only show/hide it.

        QStatusBar sizes itself from its children's SIZE HINTS, and it counts a permanent widget
        that is merely hidden: mounting the chip once at build time and hiding it cost the window
        3 px of content height on every session with no cross-recording reference — which is nearly
        all of them — because a 20 px chip's hint stood the bar at 25 where the 14 px label it
        replaced stood it at 22. Measured on the real window: the four panels came back 391/452/
        321/522 against 393/453/322/524. `removeWidget` hides the widget AND takes it out of the
        bar's layout, so an absent chip costs nothing and a present one is honestly paid for."""
        if bool(on) == getattr(self, "_ref_chip_mounted", False):
            return
        if on:
            self.statusBar().addPermanentWidget(self._ref_chip)
            self._ref_chip.setVisible(True)
        else:
            self.statusBar().removeWidget(self._ref_chip)   # removes AND hides
        self._ref_chip_mounted = bool(on)


# ------------------------------------------------------------------ the window's place on a desk
# macOS draws the title bar ABOVE the client rect that geometry()/setGeometry() describe, so a
# restored y equal to the top of the available area would tuck the bar under the menu bar — a window
# the user cannot drag, move or close. The restore keeps at least this much of the available area
# above the window, and takes it off the height a full-height window can claim.
_TITLE_BAR_PX = 28


def _fit_window_to_screens(rect, screens):
    """Where a stored window rect can actually be opened on the screens that exist NOW. Pure — the
    caller passes each screen's available geometry as a plain tuple — so the policy is testable
    without a display, the same shape as ``library_dialog._fit_to_screen``.

    `rect` is the stored ``(x, y, w, h)``; `screens` are ``(x, y, w, h)`` available geometries, the
    primary first. Returns the rect to open at, or None when there is no screen at all — nothing can
    be decided, so the caller keeps the built-in default.

    A WINDOW RESTORED OFF-SCREEN IS WORSE THAN NOT RESTORING AT ALL: it is a running app with no
    visible window and no way to reach it. So the POSITION is honoured only while the window's
    centre still lands on a live screen; when the display it was stored on is gone (an unplugged
    monitor, a rearranged desk, a corrupt-but-well-shaped rect) the SIZE is kept and the position
    dropped, centring the window on the primary screen. The size is then clamped to that screen and
    the rect nudged fully inside it — nudged, not shrunk, because a window that merely hangs off the
    edge is one the user can still grab.

    No minimum is imposed: the window's own children pin it at a measured 421x341 (``resize(400,
    300)`` on the real window comes back 421x341), which IS the floor, and prefs keeps what the user
    asked for rather than a number this build chose — the contract ``library_dialog._apply_geometry``
    already documents in the other direction."""
    if not screens:
        return None
    x, y, w, h = (int(v) for v in rect)
    cx, cy = x + w // 2, y + h // 2
    home = next((s for s in screens
                 if s[0] <= cx < s[0] + s[2] and s[1] <= cy < s[1] + s[3]), None)
    on_a_live_screen = home is not None
    sx, sy, sw, sh = (int(v) for v in (home if on_a_live_screen else screens[0]))
    w = min(w, sw)
    h = min(h, max(1, sh - _TITLE_BAR_PX))
    if on_a_live_screen:
        x = min(max(x, sx), sx + sw - w)
        y = min(max(y, sy + _TITLE_BAR_PX), sy + sh - h)
    else:
        x = sx + (sw - w) // 2
        y = sy + _TITLE_BAR_PX + (sh - _TITLE_BAR_PX - h) // 2
    return (x, y, w, h)


def main(argv: list[str] | None = None) -> int:
    # The session log, and the native-crash stack that goes into it, BEFORE anything can fail: the
    # demo fetch below logs its failure, and QApplication() is native code that can abort. It is
    # idempotent, so install_excepthook's own call further down is a no-op.
    logsetup.configure()
    argv = sys.argv[1:] if argv is None else argv
    # --full/--chaptered chain a single file's sibling chapters (see StudioWindow).
    full = "--full" in argv or "--chaptered" in argv
    # No path on the CLI -> open to the welcome empty state (the demo is one click from there).
    paths = [a for a in argv if not a.startswith("-")]
    # --demo: open the synthetic demo session on startup — generated, not filmed — resolved via
    # env/cache/release download (see studio.demo). This is the packaged-app first-run path. If the
    # demo can't be resolved (offline / download failed) we do NOT fall back to the bundled gpmf
    # clips — they have zero real laps, so a first-run user would see a blank-looking studio.
    # StudioWindow shows the honest "demo unavailable" welcome state instead.
    demo_startup = False
    if not paths and "--demo" in argv:
        path = demo.resolve_demo_recording()
        if path is not None:
            paths = [path]
        else:
            demo_startup = True  # demo requested but unavailable — open the welcome state honestly
    app = QApplication([sys.argv[0], *argv])  # keep argv[0] as the program name
    # Brand the running app: the Dock/window icon and the app name Qt reports. NOTE the macOS
    # menu-bar showing "Python" in a NON-FROZEN dev run is expected — AppKit reads the menu-bar
    # app name from the running bundle's Info.plist (here the python interpreter's) before Qt can
    # override it. The shipped .app sets CFBundleName="Pacer Studio" (packaging/pacer.spec) so the
    # product is correct; we do NOT pull in pyobjc/Foundation just to fix a cosmetic dev-only label.
    app.setApplicationName("Pacer Studio")
    app.setApplicationDisplayName("Pacer Studio")
    app.setOrganizationName("pacer")  # additive; the library.json path is built from a hard-coded _APP_DIR_NAME, so this cannot move it
    _icon = Path(__file__).resolve().parent / "assets" / "pacer.icns"
    if _icon.exists():
        app.setWindowIcon(QIcon(str(_icon)))  # dev Dock + window proxy icon; frozen Dock icon comes from the bundle
    # Install the top-level exception handler now the QApplication exists: an unhandled exception in
    # any signal handler surfaces a themed Report-a-problem dialog (and a stderr trace) instead of
    # silently killing the app. Must be AFTER QApplication() so the handler can show a dialog.
    install_excepthook()
    # Apply the dark "Refined Minimal" design system BEFORE constructing any widgets, so the
    # default font/palette and the pyqtgraph background are in place when the panels are built.
    theme.register_fonts()
    theme.apply_theme(app)
    window = StudioWindow(paths, full=full, demo_unavailable=demo_startup)
    # The user's own window size and place, BEFORE the first frame — and armed to be saved again on
    # the way out. Both endings are wired because they are different code paths: closeEvent (⌘W, the
    # red button, the Quit that closes every window) and aboutToQuit, since QApplication.quit()
    # may deliver no close event (measured 0 on an earlier Qt; 1 on PySide6 6.11.2). The one place
    # geometry persistence is turned on — a harness that builds its own StudioWindow neither moves
    # its window nor writes to the user's prefs.
    window.restore_window_geometry()
    app.aboutToQuit.connect(window.persist_window_geometry)
    window.show()
    code = app.exec()
    # A worker that outlived its grace must not be destroyed by the interpreter's shutdown (an
    # abort, exit 134): leave without destroying it. HERE and only here — after the close and
    # aboutToQuit have persisted everything — so a harness that builds and closes its own window
    # in-process can never be ended by it.
    left = window.workers_left_at_quit()
    if left:
        _leave_without_destroying(left)
    return code
