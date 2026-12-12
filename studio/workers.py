"""Off-UI-thread QThread workers used by StudioWindow: the video-export renderer, the Session.load
pipeline and the demo-clip fetch. Self-contained (DI via constructor args + queued Qt signals) —
no reach into StudioWindow internals."""

from __future__ import annotations

import copy
import gc
import logging
import os
import threading
import time

from PySide6.QtCore import QThread, Signal

from . import _jsonstore, chapters, demo, export_video, ingest, sidecar
from .session import Session

_log = logging.getLogger(__name__)


def start_worker(worker: QThread) -> None:
    """Start one of this module's QThread workers from the GUI thread, after one `gc.collect()`
    there — the one door every worker the app starts goes through, so the guard below cannot be
    forgotten by the next one: the window's load (`StudioWindow._start_load_worker`), the reference
    load (`_start_reference_worker`), Library ▸ Update's rows (`IdealUpdater`), the demo fetch
    (`StudioWindow._open_demo`) and each file of a video export (`ExportController.
    _run_video_export`). None is exempt: every one runs Python on its own thread, so the GC
    threshold can trip there.

    A MITIGATION, not a cure. Python's cyclic GC runs on whichever thread trips its threshold, and
    Qt widgets held only by reference cycles (LapTable's own closures hold it in some) crash or
    deadlock in ~QTableView when that thread is a worker's — test_studio_features' reentrant load
    did, 3 runs of 3, with 441 cyclic Qt/studio objects from earlier windows pending; main has the
    same hazard under a forced worker collect. Collecting HERE frees what is pending when a worker
    starts, on the GUI thread. Garbage made while one runs stays exposed, and so do the plain
    `threading.Thread`s the export starts (its pipe pumps, encoder probes and stall supervisor) and
    the demo fetch's reader (`demo._try_download_demo`):
    the cure is fewer cycles. Nothing else collects for these threads — the HTML report's
    `gc.collect()` (`ExportController.export_report`) runs on the GUI thread for its own
    throwaway widgets, and starts no worker. tests/test_load_worker_gc.py pins this collect for
    all five callers."""
    gc.collect()
    worker.start()


class VideoExportWorker(QThread):
    """QThread wrapper running export_video.Renderer off the UI thread, forwarding frame progress
    and a final ok/message via queued signals. cancel() cooperatively stops the render.

    The render writes to a temp beside the destination (`_jsonstore.stage_render`) and replaces
    it only when it is COMPLETE: a failed or cancelled run drops the temp and leaves what was at
    the destination — typically the previous export of the same lap — exactly as it was. On main
    ffmpeg's `-y` truncated it and the clean-up removed what was left (`keeps_earlier` below says
    when the caller can tell the user the earlier file was kept)."""

    progress = Signal(int, int)              # (frames_done, frames_total)
    finished_export = Signal(bool, str)      # (ok, message)  message="cancelled" / an error text

    # A check to run on THIS thread before the renderer is even built — the export controller sets
    # it on the first worker of a queue to `export_video.guard_free_space` over the WHOLE queue. It
    # is an attribute rather than a constructor argument so it is optional to every stand-in that
    # builds this worker's shape, and it runs here rather than on the UI thread because it asks the
    # disk and ffprobes the source, either of which can block on a slow or network volume.
    preflight = None
    # What the USER asked for, in words ("this lap", "all laps, file 3 of 19"), for the session
    # log's start line. The renderer knows the lap and everything it resolved; only the caller
    # knows the scope row that produced this spec. Optional like `preflight`.
    log_scope = ""

    def __init__(self, session, spec, make_renderer=None):
        """`make_renderer(session, spec)` builds the renderer this worker drives; the default is the
        single-lap `export_video.Renderer`.

        It is injected rather than branched on the spec's type because the CALLER is the only thing
        that knows what a render needs: a distance-locked compare export takes a SECOND session
        (pane B's, which for a cross-recording compare is a different recording entirely), and that
        is not on the spec and has no business being — a spec describes windows and files, not the
        objects a render reads them through. Everything else about running a render off the UI
        thread is identical, which is why this is one argument and not a second worker."""
        super().__init__()
        self._session = session
        self._spec = spec
        self._make_renderer = make_renderer or export_video.Renderer
        self._cancelled = False
        # The finished render's `RenderResult` — read by the GUI thread once `finished_export`
        # says ok, for where an overlay-only file starts in its footage (`result.sync`).
        self.result = None
        # Set before a failed or cancelled run emits: the destination held an earlier export and
        # this run left it exactly as it was (False on a render that went in place, and on a
        # refusal for space, whose own sentence already says nothing was written).
        self.keeps_earlier = False

    def cancel(self):
        self._cancelled = True

    def run(self):
        # EVERY ASK BEFORE THE FIRST FRAME OBEYS CANCEL AND HAS A TIME LIMIT (`export_probes`): the
        # free-space check's ffprobe and the renderer's own asks are killed the moment Cancel or a
        # closing window sets the flag. On 0.50.0 an ffprobe that never answered held this thread
        # (and the window's close drain) for as long as it hung.
        with export_video.export_probes(lambda: self._cancelled):
            self._run()

    def _run(self):
        # THE SESSION LOG GETS ONE LINE WHEN A RENDER STARTS AND ONE WHEN IT ENDS, whatever the
        # ending (HEALTH-3). Before this an export left no trace in pacer.log at all, so "the
        # export was slow" or "it failed" could not be answered from the one file a shipped build
        # keeps: not the encoder, not the decode path, not the frame size, not the time it took.
        out = self._spec.out_path
        t_start = time.monotonic()
        renderer = None
        staged = None
        try:
            if self.preflight is not None:
                self.preflight()
            png = bool(getattr(self._spec, "is_png_sequence", False))
            try:
                staged = _jsonstore.stage_render(
                    out, owns=export_video.is_png_frame if png else None)
            except OSError as exc:
                # Refused before a frame (a read-only file: main's ffmpeg said "Permission
                # denied" at its open). Whatever was there is untouched.
                # "Kept" only when there was a file to keep: not for a dangling link, nor a
                # folder sitting where the file would go.
                self.keeps_earlier = os.path.isfile(out)
                raise RuntimeError(f"cannot write the export: {exc}") from exc
            spec = self._spec
            if staged.path != out:
                spec = copy.copy(self._spec)       # the renderer writes the temp, nothing else
                spec.out_path = staged.path
            renderer = self._make_renderer(self._session, spec)
            describe = getattr(renderer, "describe", None)
            _log.info("export started: %s%s", f"{self.log_scope}: " if self.log_scope else "",
                      describe() if callable(describe) else os.path.abspath(out))
            t_start = time.monotonic()
            self.result = renderer.run(progress=lambda d, t: self.progress.emit(d, t),
                                       cancel=lambda: self._cancelled)
            staged.commit()
            if self.result is not None and getattr(self.result, "out_path", None) == staged.path:
                self.result.out_path = out          # the file that exists now, not the temp
            if staged.leftover and self.result is not None:
                # Written in place (a folder that refuses a replace): the export is done, but a
                # full-size hidden copy could not be removed, and the finished box says so.
                self.result.notes = (*tuple(getattr(self.result, "notes", ()) or ()),
                                     f"A hidden copy of it, {os.path.basename(staged.leftover)}, "
                                     "could not be removed from the folder.")
            took = time.monotonic() - t_start
            frames = int(getattr(self.result, "frames", 0) or 0)
            _log.info("export finished: %d frames in %.1f s (%.1f fps), %s -> %s", frames, took,
                      frames / took if took > 0 else 0.0,
                      export_video.fmt_bytes(export_video.output_bytes(out)), os.path.abspath(out))
            self.finished_export.emit(True, "")
        except export_video.InsufficientSpaceError as exc:
            # REFUSED BEFORE A FRAME WAS RENDERED, so there is no partial output to drop — and
            # what IS at the output path (a previous export the user said to replace) must
            # survive a refusal that wrote nothing.
            _log.info("export refused before rendering: %s", exc)
            self.finished_export.emit(False, str(exc))
        except _jsonstore.NotPlaced as exc:
            # The render FINISHED; its sentence says where it is and whether the earlier export
            # is intact. Nothing is dropped: the temp may be the only complete copy.
            self._log_end(f"finished but not placed ({exc})", renderer, t_start)
            self.finished_export.emit(False, str(exc))
        except export_video.CancelledError:
            self._log_end("cancelled", renderer, t_start)
            if staged is None:
                # Cancelled in the free-space check, before anything was staged: whatever is at
                # the destination was never touched.
                self.keeps_earlier = (bool(export_video.png_frame_files(out))
                                      if getattr(self._spec, "is_png_sequence", False)
                                      else os.path.isfile(out))
            self._drop(staged)
            self.finished_export.emit(False, "cancelled")
        except Exception as exc:  # surfaced in a dialog by the GUI thread
            first = (str(exc).strip().splitlines() or [type(exc).__name__])[0][:200]
            self._log_end(f"failed ({first})", renderer, t_start)
            self._drop(staged)
            self.finished_export.emit(False, str(exc))
        except BaseException:
            self._drop(staged)            # no temp outlives even an interpreter-level exit
            raise

    def _log_end(self, how: str, renderer, t_start: float) -> None:
        """The end line of a render that did not finish: how far it got and how long it ran."""
        written = getattr(renderer, "frames_written", None)
        done, planned = written() if callable(written) else (0, 0)
        _log.info("export %s after %d of %d frames, %.1f s -> %s", how, done, planned,
                  time.monotonic() - t_start, os.path.abspath(self._spec.out_path))

    def _drop(self, staged) -> None:
        """Drop what a cancelled or failed render wrote — the temp, or a sequence's temp folder
        (EXP-5: a cancelled sequence once kept 885 PNGs, 41.2 MB) and the folder too when this
        render created it — and note whether the earlier export was kept."""
        if staged is None:
            return
        staged.discard()
        self.keeps_earlier = staged.keeps_earlier


class SessionLoadWorker(QThread):
    """QThread wrapper running the ~1.4–4 s synchronous Session.load(paths) off the UI thread, so the
    window stays responsive (the "Loading telemetry…" placeholder shows) instead of freezing on every
    open/reload. Session.load is pure compute (numpy + pacer C++; creates no Qt objects) so it is safe
    off-thread; the resulting Session is a plain object handed back via a queued signal.

    Each worker carries the `token` of the _load that started it; the window's completion slots ignore
    any result whose token is stale (a newer _load superseded it), so a second drag-drop can't apply an
    older load destructively. Per-sample ingest is Python/GIL-held; the numpy/g-meter portions release
    the GIL — the win is the non-blocking, cancellable, supersede-safe load, not full parallelism."""

    loaded = Signal(int, list, object)   # (token, paths, session)
    failed = Signal(int, list, object)   # (token, paths, exception)

    def __init__(self, token: int, paths: list[str]):
        super().__init__()
        self._token = token
        self._paths = list(paths)
        self._cancelled = False

    def cancel(self):
        """Stop the read at its next GPS payload (`ingest.cancellable`) instead of waiting it out.
        Only called once the result is unwanted — a newer open superseded it, its loading card's
        Cancel, the window closing — so the token guard drops whatever it then emits; what it buys
        is the single load slot, and the quit, back at once from a read that is slow or stuck."""
        self._cancelled = True

    def run(self):
        try:
            with ingest.cancellable(lambda: self._cancelled):
                session = Session.load(self._paths)
        except Exception as exc:  # noqa: BLE001 - surface ANY load failure to the GUI thread
            self.failed.emit(self._token, self._paths, exc)
            return
        self.loaded.emit(self._token, self._paths, session)


class RemeasureWorker(QThread):
    """One Library row's recording measured again off the UI thread, for Library ▸ Update
    (`LibraryController.IdealUpdater`): the steps a re-open takes before it writes the row —
    `Session.load` on the row's paths in chapter order (`StudioWindow._load`), the user's saved
    timing lines restored from the sidecar beside the recording, READ only
    (`Session.restore_saved_timing_lines`, `_on_session_loaded`), and `Session.library_entry` — with
    no window, no view, no notice and no PB decision. `measured` carries the entry, or None and why
    (a recording with no valid lap writes no row on a re-open either). The session is dropped here:
    nothing outlives the measurement but the dict. Cancellable like `SessionLoadWorker`."""

    measured = Signal(int, str, object, str)    # (token, fingerprint, entry | None, error)

    def __init__(self, token: int, fingerprint: str, paths: list[str]):
        super().__init__()
        self._token, self._fingerprint = token, fingerprint
        self._paths = chapters.load_order(list(paths))
        self._cancelled = False

    def cancel(self):
        self._cancelled = True

    def run(self):
        try:
            with ingest.cancellable(lambda: self._cancelled):
                session = Session.load(self._paths)
            session.restore_saved_timing_lines(sidecar.sidecar_path(self._paths[0]))
            if not session.valid_lap_ids():
                self.measured.emit(self._token, self._fingerprint, None, "no valid laps")
                return
            entry = session.library_entry(self._paths)
        except Exception as exc:  # noqa: BLE001 — a row that fails to load is left as it was
            first = (str(exc).strip().splitlines() or [type(exc).__name__])[0]
            # The whole path goes to the log; the Library's hover names the file only.
            _log.warning("library update: %s not measured: %s", self._fingerprint, first)
            for p in self._paths:
                for spelt in (os.path.realpath(p), os.path.abspath(p), p):
                    first = first.replace(spelt, os.path.basename(p))
            self.measured.emit(self._token, self._fingerprint, None, first[:200])
            return
        self.measured.emit(self._token, self._fingerprint, entry, "")


class DemoResolveWorker(QThread):
    """QThread wrapper running demo.resolve_demo_recording() off the UI thread.

    Resolution is a path lookup that FALLS THROUGH TO THE NETWORK: a first run with no cache does
    urllib.request.urlopen() + a chunked read of the release asset. Called from the welcome
    button's slot it froze the whole window — 0 of ~125 expected 16 ms timer ticks were
    delivered, with no busy affordance of any kind (QA L10-03) — and a slow download has no useful
    upper bound. Same reason the ~1.4-4 s Session.load runs on SessionLoadWorker.

    `token` is the window's load token at the moment the button was clicked: the window drops the
    result if anything else started loading meanwhile (the user opened their own recording while
    the fetch ran), matching how a stale SessionLoadWorker result is dropped.

    cancel() STOPS the download (`demo._try_download_demo`), it does not just stop the wait: the
    card's Cancel and a closing window both call it, and the thread then finishes within about
    `demo._DEMO_POLL_S` with its partial file removed — so the window's drain joins a finished
    thread instead of waiting out the download."""

    resolved = Signal(int, object)   # (token, path str | None)

    def __init__(self, token: int):
        super().__init__()
        self._token = token
        self._cancel = threading.Event()

    def cancel(self):
        """Stop the fetch part-way (thread-safe; a no-op once it has resolved)."""
        self._cancel.set()

    def cancelled(self) -> bool:
        return self._cancel.is_set()

    def run(self):
        try:
            path = demo.resolve_demo_recording(cancel=self._cancel)
        except Exception:  # noqa: BLE001 — a demo fetch must never take the app down
            _log.warning("demo resolve failed; showing the welcome state", exc_info=True)
            path = None
        self.resolved.emit(self._token, path)
