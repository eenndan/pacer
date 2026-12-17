"""Session: UI-friendly accessors over a `pacer.Laps` + the Δ glue.

C++ analysis (segmentation, distances, lap timing, delta resample) comes from `pacer`;
the load pipeline is in studio/load.py, map-render caching in studio/render_cache.py
(Session keeps thin delegators).

Coordinate ordering: the trace and timing lines live in LOCAL meters (cs.local), so
`pick_random_start()`/`update()` must run AFTER `set_coordinate_system()`.
"""

from __future__ import annotations

import dataclasses
import datetime
import enum
import logging
import math
import os
from dataclasses import dataclass
from typing import Final, TypedDict

import numpy as np

import pacer

from . import (
    bests as bests_service,
)
from . import (
    chapters,
    coaching,
    consistency,
    corner_model,
    cross_reference,
    data_quality,
    demo,
    driving_channels,
    focus,
    gapfill,
    gmeter,
    ingest,
    lap_race,
    library,
    media_clock,
    provenance,
    render_cache,
    rotation,
    sidecar,
    story,
    timeline,
    track_match,
    tracks,
)
from . import (
    corners as corners_alg,  # the pure algorithm module; `self.corners` is the service
)
from . import (
    marks as marks_model,
)
from . import (
    stats as stats_service,
)
from ._signal import (
    EXCLUDED_OPEN,
    LAP_DIST_BAND_HI,
    LAP_DIST_BAND_LO,
    LINE_HOLE_PERIODS,
    LINE_HOLE_REACH_FIXES,
    MISSING_FIX_PERIODS,
    SMOOTH_REACH_FIXES,
    SMOOTH_WINDOW,
    PrintedGap,
    _band_lap_ids,
    _excluded_laps,
    _lap_closure,
    closed_lap_ids,
    exclusion_detail,
    fmt_time,  # noqa: F401  (re-export for call sites; lives in _signal now)
    lap_label,
    nearest_on_polyline,
    polyline_line_crossing,
    printed_gap_ms,
)
from .load import load_recording, timed_window

_log = logging.getLogger(__name__)


def _default_sample_path() -> str:
    """The bundled sample clip path. In a normal checkout it's the repo-relative path (resolved
    against the cwd, which is the repo root for `python -m studio`). In a frozen PyInstaller .app
    the cwd is unpredictable (often "/"), so resolve it against sys._MEIPASS where pacer.spec adds
    the sample as a datas entry — otherwise the bundled "Open demo" sample would never be found."""
    import sys

    rel = "3rdparty/gpmf-parser/samples/hero6.mp4"
    base = getattr(sys, "_MEIPASS", None) if getattr(sys, "frozen", False) else None
    return os.path.join(base, rel) if base else rel


DEFAULT_SAMPLE = _default_sample_path()  # a clip with real motion

# Sentinel for "cache not yet computed" where None is a valid cached value. An enum member rather
# than a bare object() so that `is _UNSET` narrows a cache's type for pyright; it is compared only
# by identity, as the object() was (Bests receives this same member as its `unset`).
class _Unset(enum.Enum):
    TOKEN = 0


_UNSET: Final = _Unset.TOKEN

#: The two kinds of `Session.lap_dropout_kinds` span (defined, and worded, in data_quality): a gap
#: INSIDE the lap (its trace is a chord across the hole) and a hole at its start/finish line the
#: smoother cannot close — two or more fixes missing in a row (`LINE_HOLE_PERIODS`) within
#: `LINE_HOLE_REACH_FIXES` periods of the crossing, or the trace's own end there (its trace is
#: whole, its time is not to be trusted).
DROPOUT_IN_LAP: Final = data_quality.DROPOUT_IN_LAP
DROPOUT_AT_LINE: Final = data_quality.DROPOUT_AT_LINE

_EMPTY = np.empty(0)  # the `speed` slot for a LapCurve whose speed series isn't needed (Δ family)


def _real_warp(warp: corners_alg.Alignment | None) -> corners_alg.Alignment | None:
    """`warp` (from `Session._warp_to_best` / `_baseline_warp` / `_best_to_reference`) when it is a
    real warp, else None: None, or the two timing-line anchors alone, is the normalized fraction
    (the identity for the baseline lap itself). A real `corners.lap_alignment` has at least one
    interior knot. On None every Δ path keeps the equal-fraction arithmetic it had before the
    warp, bit for bit."""
    return None if warp is None or len(warp[0]) <= 2 else warp


def _same_inputs(a, b) -> bool:
    """Whether two input sets of a memoized derivation are the SAME inputs: tuples element-wise, a
    number / string / None by value, anything else (an array, a list, a warp — each one an entry
    of an upstream memo) by IDENTITY.

    THE KEY IS THE WHOLE DEPENDENCY SET, like `CornerModel.lap_alignment`'s, so a memo checked by
    it needs no invalidation of its own: re-segmenting, a reference change or a test re-seeding a
    cache replaces an upstream object, and the next read misses. The memo holds the old objects,
    so a new one can never reuse an old one's id."""
    if isinstance(a, tuple) and isinstance(b, tuple):
        return len(a) == len(b) and all(_same_inputs(x, y) for x, y in zip(a, b, strict=True))
    if a is None or isinstance(a, (bool, int, float, str)):
        return type(a) is type(b) and a == b
    return a is b

# Sentinel "lap id" for the cross-recording reference lap (F7): negative, so it can never
# collide with a real lap id (>= 0). Exposed so plots_view can request/label the reference
# curve without importing the ReferenceLap type.
REFERENCE_ID = -1
# The tail every reference refusal ends with while no reference is loaded; `set_reference_session`
# names the loaded one instead when there is one.
KEEPING_LOCAL_BEST = "keeping the local best lap"

# Per-lap columns `_lap_columns` caches: (times, xs, ys, full_speed m/s, cum_distances).
LapColumns = tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray]
# One (x, y) plot series per lap id — the speed/delta payloads `delta()` returns.
LapSeries = dict[int, tuple[np.ndarray, np.ndarray]]


@dataclass(frozen=True)
class LapCurve:
    """One lap's arc-length-aligned curves — the Δ baseline value object (F2). `dist` = per-lap
    odometer (m, monotonic), `elapsed` = seconds-from-lap-start, `speed` km/h, all index-aligned;
    `times` = the TELEMETRY (GPS9 true-clock) axis (for a cross-recording reference, which lives
    on no shared clock,
    `times` IS its 0-anchored `elapsed`). A baseline is just a `LapCurve`, so the local best lap
    and the cross-recording reference are the SAME type with no reference-vs-best branch. `total`
    = `float(dist[-1])`; callers guard `total <= 0` for a degenerate lap."""

    dist: np.ndarray
    elapsed: np.ndarray
    times: np.ndarray
    speed: np.ndarray

    @property
    def total(self) -> float:
        """Total odometer distance (m) = dist[-1]."""
        return float(self.dist[-1])

    def fraction_at_time(self, t: float) -> float:
        """Track fraction s in [0,1] at TELEMETRY time `t` (np.interp clamps `t` to the lap)."""
        return float(np.interp(t, self.times, self.dist)) / float(self.dist[-1])

    def elapsed_at_time(self, t: float) -> float:
        """Elapsed-into-lap (s) at TELEMETRY time `t`, clamped to the lap (= t − lap_start)."""
        return float(np.interp(t, self.times, self.elapsed))

    def elapsed_at_fraction(self, s: float) -> float:
        """This curve's elapsed time at track fraction `s` — invert s → distance (s × total) →
        elapsed via the monotonic odometer. The one "project a fraction onto a lap" primitive."""
        return float(np.interp(s * float(self.dist[-1]), self.dist, self.elapsed))


def project(s: float, baseline: LapCurve) -> float:
    """Baseline curve's elapsed time at source fraction `s` — the one alignment primitive.
    Δ = source_elapsed − project(s, baseline)."""
    return baseline.elapsed_at_fraction(s)


class LapRow(TypedDict):
    """One `lap_rows()` row — the lap id + the lap-level metrics the lap table shows."""

    idx: int      # lap id
    time: float   # lap time (s)
    dist: float   # lap distance (m)
    entry: float  # entry speed (km/h)


class ExcludedLapRow(LapRow, total=False):
    """An `excluded_lap_rows()` row: a `LapRow` plus WHY the lap was left out, in words
    (`_signal.exclusion_detail`) — the ⊘ strip prints it after the lap's time and distance."""

    why: str


@dataclass
class Seg:
    """A timing line in LOCAL meters: two endpoints (x1,y1)-(x2,y2)."""

    x1: float
    y1: float
    x2: float
    y2: float

    @classmethod
    def from_pacer(cls, s) -> Seg:
        return cls(s.first.x, s.first.y, s.second.x, s.second.y)

    def to_pacer(self):
        return tracks.make_segment(self.x1, self.y1, self.x2, self.y2)


class Session:
    def __init__(self, laps: pacer.Laps, cs, video_path: str | None,
                 chapter_map: chapters.ChapterMap | None = None):
        self.laps = laps
        self.cs = cs
        self.video_path = video_path
        # Ordered chapter list + cumulative offsets (global<->chapter time map); None only for an
        # empty session. The VIDEO layer uses it to switch sources / span the slider.
        self.chapters = chapter_map
        # Per-lap caches below are all fetched in ONE bulk pacer crossing per lap and cleared on
        # re-segment (set_timing_lines); the 30 Hz tick reads them many times per frame.
        self._cols_cache: dict[int, LapColumns] = {}  # per-lap (times, xs, ys, speed_mps, cum)
        # (times, dists, elapsed); elapsed precomputed once so per-tick delta math doesn't re-subtract.
        self._dist_cache: dict[int, tuple[np.ndarray, np.ndarray, np.ndarray]] = {}
        self._xyt_cache: dict[int, tuple[np.ndarray, np.ndarray, np.ndarray]] = {}  # (xs, ys, times) local m
        # The RAW track's telemetry times (see _track_times), for numbering provenance rows by
        # their position in the recording. Deliberately NOT in the re-segment clear below: moving a
        # timing line re-cuts the laps, it does not move a fix, so a raw row number is stable for
        # the life of the Session.
        self._track_times_cache: np.ndarray | None = None
        self._valid_cache: list[int] | None = None  # memoized "real lap" set
        self._excluded_cache: list[int] | None = None  # memoized banded-out substantial laps
        self._excluded_reasons_cache: dict[int, str] | None = None  # why each of those was left out
        self._best_cache: object = _UNSET   # sentinel: None is a legal "no best lap" result
        # Memoized SESSION-WIDE collapsed-sector-line set (see _collapsed_sector_lines); keyed by
        # the valid-lap tuple + line count so a hand-seeded test memo can never go stale.
        self._sector_collapse_cache: tuple | None = None
        # Detected registry track name, or None for an unknown track (start line auto-fitted).
        # Persisted into the timing-line sidecar and used by the app's "unknown track" notice.
        self.track_name: str | None = None
        # Chapter files this session was asked to load and LEFT OUT because they are not video or
        # the loader cannot chain them (see Session.load), and why, as `chapters.SKIP_*` codes.
        # Empty for every ordinary load and for a Session built directly; the app names them in
        # its one untimed status notice, so a load can never quietly analyse less footage than it
        # was handed.
        self.skipped_chapters: list[str] = []
        self.skip_reasons: dict[str, str] = {}
        # Timing-trust marker (see timing_verified): True once the USER has explicitly placed/
        # confirmed the start/finish line (a drag, or a restored sidecar that recorded the
        # confirmation). A detected track is trusted on its own (track_name), so this only matters
        # on an unknown track whose start line was auto-fitted. set_timing_lines() flips it True
        # (a start line the user moved IS the confirmation; a sector-only edit passes False); the
        # sidecar persists it across reloads.
        self._timing_user_confirmed = False
        # The start/sector lines the LOADER placed for this recording, in the load-invariant
        # (lat, lon) form — captured by Session.load BEFORE app.py's sidecar restore, so they
        # survive as the standing way back from a bad edit (see revert_timing_to_fitted). None on
        # a Session built directly (the test path) — every reverting surface is gated on that.
        self._fitted_lines: tuple[list, list] | None = None
        # The lines `track_name` VOUCHES for: the detected track's own lines at load, or the lines
        # promoted into the database by File ▸ Save as track… (adopt_track). timing_verified reads
        # it so a track name can only certify the line it was actually attached to; None means we
        # don't know the named track's geometry and the name is trusted on its own (legacy path).
        self._track_lines: tuple[list, list] | None = None
        # Data-quality signal (the timing-ACCURACY axis, orthogonal to the timing-TRUST surface
        # above): which per-sample time clock the load built (GPS9 true clock vs the media-clock
        # (packet-spread) fallback on an older GPS5 camera) + the gate's dropped-fix fraction. Set
        # by Session.load from the load pipeline; a from-scratch Session() defaults to high
        # quality (no degradation), so the no-__init__ test path reads clean. See
        # studio/data_quality.py.
        self._timing_quality = data_quality.TimingQuality()
        # The SAME quality fact per SECOND of recording (the scrub bar's strip) — one verdict for
        # the whole recording cannot say WHERE it went bad, and on both D24 recordings "where" is
        # the whole answer. Set by Session.load; empty otherwise, and every accessor on an empty
        # one answers None rather than raising. See data_quality.QualityTimeline.
        self._quality_timeline = data_quality.empty_timeline()
        # Vehicle-frame g from the GoPro ACCL+GRAV+CORI, cross-checked vs GPS-derived g. Built in
        # load(); empty until then, so a from-scratch Session() just has no g signal.
        self._gmeter: gmeter.GMeter = gmeter._empty()
        # True when load() found an accelerometer and no GPS trace to build the g-meter on
        # (`accelerometer_without_gps`): the meter stays empty, the sentence saying why does not.
        self._accl_without_gps = False
        self._accl_unorientable = False
        # Measured body yaw rate from the GoPro GYRO (studio/rotation.py) — the app's first
        # MEASURED rotation channel, and the only cross-check it has with an EXACT target (a lap is
        # a closed loop, so the integrated yaw over it is 2*pi). Built in load() alongside the
        # g-meter, off the same chain read; empty until then.
        self._rotation: rotation.Rotation = rotation._empty()
        # Corner-model service (detection + per-lap stats + session bests, all derived from the
        # segmentation). invalidate() on re-segment; invalidate_stats() when only the Δ baseline moved.
        self._cornermodel = self._build_corner_model()
        # Driving-channel service (brake/coast/grip + thresholds). The thresholds depend only on
        # the constant g series so they survive a re-segment; the per-lap caches clear via invalidate().
        self._driving = self._build_driving_channels()
        # Session-summary bests service (headline best / session-best splits / theoretical / rolling).
        # Stateless apart from best_lap_id's memo, which stays in Session._best_cache (cleared in
        # set_timing_lines, seeded by tests) via injected cache accessors — nothing to invalidate here.
        self._bests = self._build_bests()
        # Session-statistics service (the Stats page: whole-recording totals + per-lap
        # speed/g/brake-coast reductions + the g-g cloud). The trace totals survive a
        # re-segment; the lap-level caches clear via invalidate() (set_timing_lines).
        self._stats = self._build_session_stats()

        # Cross-recording reference lap (F7): a lap from another recording that REPLACES the local
        # best as the Δ baseline everywhere a delta is drawn. None = DORMANT (every "vs best" path
        # falls back to the local best). NOT touched by set_timing_lines (the reference is frozen).
        self._reference: cross_reference.ReferenceLap | None = None
        # F7 Phase B: keep the live reference Session so pane B can play its footage with its own
        # telemetry (g / lap window / lap id). None = DORMANT.
        self._reference_session: Session | None = None
        # F1: per-lap `ReferenceLap` views for laps of the reference recording OTHER than the
        # adopted one (the pane-B picker). Memoized because building one runs the racing-line fit —
        # measured 0.210-0.556 s a lap on the owner's recordings, which is tick-hostile. Keyed by
        # the reference lap id; the ADOPTED lap is never stored here (it IS `_reference`). Dropped
        # whenever the reference changes, so a view can never outlive the recording it describes.
        self._reference_views: dict[int, cross_reference.ReferenceLap | None] = {}

        # Full-trace local-metre xs/ys + TELEMETRY time + km/h speed, in one track_columns crossing
        # (bulk, like _lap_columns).
        cols = laps.track_columns()
        self.tx = np.asarray(cols.xs)
        self.ty = np.asarray(cols.ys)
        self.tt = np.asarray(cols.times)
        self.tv = np.asarray(cols.full_speed) * 3.6

        # Map-render cache (per-lap gap-filled draw segments); see studio/render_cache.py.
        # invalidate() on re-segment.
        self._render_cache = render_cache.LapRenderCache(
            lap_xyt=self._lap_trace_xyt,
            valid_lap_ids=self.valid_lap_ids,
            lap_out_of_bests=self.lap_out_of_bests,
            lap_time=self.lap_time,
            trace_times=self.tt,
            all_lap_ids=lambda: range(self.lap_count()),
        )

        # Cursor/plot/video-sync coordinate conversions (studio/timeline.py); owns the lap-window
        # table, invalidate() on re-segment. Session keeps thin delegators over it (lap_at_time …).
        self._timeline = self._build_timeline()

    # ---------------------------------------------------------------- loading
    @classmethod
    def load(cls, paths: list[str], smooth_window: int = SMOOTH_WINDOW) -> Session:
        """Public load entry point — delegates the pipeline to `load.load_recording` (see
        studio/load.py) and wraps the result in a Session.

        Per-sample time comes from the GPS9 fix timestamps, re-anchored per run to the media
        clock. The GPS track is quality-gated and boxcar-smoothed (window `smooth_window`)
        before the core sees it; `smooth_window=1` disables smoothing (raw trace, for baselines).

        A path that was READ and proved NOT TO BE AN MP4 AT ALL is dropped here, before the loader
        ever sees it, and recorded on `session.skipped_chapters` for the caller to state.
        `discover_siblings` groups chapters by NAME, so one file wearing a chapter's name and
        holding something else takes the whole recording down: on the owner's own machine
        `~/Desktop/D24/GX010060.MP4` is 2.4 MB of JSON a dev tool wrote over 11.9 GB of footage,
        and "Load full recording" on 0060 therefore died in the GPMF parser with `Failed to open
        file` — 24 laps of intact chapters 2+3 unreachable because of a file neither of them needs.
        THE ONE PLACE this is decided: every route in (the window, a reference load, the golden
        dump, a dev script) comes through here.

        A chapter the loader cannot CHAIN is skipped the same way, with its own reason
        (`ingest.chapter_refusal`, recorded on `session.skip_reasons`): gone, no permission, or an
        MP4 whose telemetry the opener refuses. The C++ chain refuses everything at its first such
        chapter, so a truncated chapter 3 — what a camera that dies mid-outing leaves — used to
        refuse the whole outing, its intact chapters 1 and 2 unreachable through any door (wave
        42). The rest loads, and is held to the rules of a chapter that is not in the folder: one
        skipped between two loaded ones is a gap (`chapters.absent_chapters`), so the first open
        decides no verdict and a lap timed across it is flagged (`chapter_gap_notes`). Skipping is
        never silent: it is logged, and the app names the file and why in its session notice. If
        NOTHING is loadable there is no session to build, so that raises — naming the FIRST chapter
        refused (the `TelemetryUnreadable` the app classifies by that file), or every not-video one.

        The chapters are chained IN CHAPTER ORDER, each once (`chapters.load_order`), whatever
        order they arrive in. Every door builds that order already; this is the backstop for any
        route that does not, because the loader chains exactly what it is handed: MK's two chapters
        given reversed on the command line loaded 18 laps (1:07.479 became 1:07.537 — the best lap
        is the seam lap) and the same file given twice loaded 22 laps from 11 (QA NEW-2). Logged
        once, when it changes anything."""
        ordered = chapters.load_order(list(paths))
        if ordered != list(paths):
            _log.warning("chaining the chapters in chapter order, once each: %s (given: %s)",
                         ", ".join(os.path.basename(p) for p in ordered),
                         ", ".join(os.path.basename(p) for p in paths))
        paths, skipped = chapters.split_non_mp4(ordered)
        if skipped:
            _log.warning("skipping %d file(s) that are not readable video: %s", len(skipped),
                         ", ".join(os.path.basename(p) for p in skipped))
        reasons = dict.fromkeys(skipped, chapters.SKIP_NOT_VIDEO)
        refused = {p: why for p in paths if (why := ingest.chapter_refusal(p)) is not None}
        if refused:
            _log.warning("skipping %d chapter(s) the loader cannot open: %s", len(refused),
                         ", ".join(f"{os.path.basename(p)} ({why})" for p, why in refused.items()))
            reasons.update(refused)
            paths = [p for p in paths if p not in refused]
            skipped = [p for p in ordered if p in reasons]
        if refused and not paths:
            first = next(iter(refused))
            raise ingest.TelemetryUnreadable(f"Failed to open file: {first}", first)
        if skipped and not paths:
            raise ValueError(
                "none of these files is a readable video: "
                + ", ".join(os.path.basename(p) for p in skipped))
        (laps, cs, video_path, chapter_map, imu, track_name,
         timing_quality, quality_strip) = load_recording(paths, smooth_window)
        session = cls(laps, cs, video_path, chapter_map)
        session.skipped_chapters = skipped
        session.skip_reasons = {p: reasons[p] for p in skipped}
        session.track_name = track_name
        session._timing_quality = timing_quality
        session._quality_timeline = quality_strip
        # Record the loader's own placement NOW, before app.py restores any sidecar over it: it is
        # both the standing way back from a bad edit (revert_timing_to_fitted) and — on a detected
        # track — the geometry `track_name` vouches for (timing_verified).
        session._record_fitted_lines()
        if imu is not None and not len(session.tt):
            # No GPS trace (`load_recording` still hands the IMU over): nothing is built — no
            # forward/sideways split, no check, no laps to close — exactly as before. Only the
            # FACT that an accelerometer was recorded is kept, for the sentence that says why.
            accl, grav, cori = imu[0], imu[1], imu[2]
            session._accl_without_gps = accl is not None and len(accl) > 0
            # …and whether it could have been used even WITH GPS: the transform needs the gravity
            # and orientation streams too (gmeter.compute's `have_imu`). karma.mp4 has neither.
            session._accl_unorientable = (grav is None or len(grav) <= 4
                                          or cori is None or len(cori) <= 4)
        elif imu is not None:
            accl, grav, cori, gyro, device = imu
            session._build_gmeter(accl, grav, cori)
            # AFTER the g-meter, because the cross-check needs the SEGMENTED laps this Session
            # already has — and it is the reason the channel exists, not a by-product of it.
            session._build_rotation(gyro, grav, device)
            # …and the rotation channel is what MEASURES the GPS timestamps' own latency, so the
            # correction can only be installed once it exists.
            session._install_gps_lag()
        return session

    @classmethod
    def load_whole(cls, paths: list[str], what: str = "", **kw) -> Session:
        """`load`, refusing (`chapters.IncompleteRecording`) exactly where `load` itself raised
        before wave 42 — a chapter that looks like video but cannot be chained — and letting a
        not-video chapter through, skipped as it always was (`chapters.whole_or_raise`, which the
        window-driven callers use on `win.session`). The load every caller that re-measures a
        PUBLISHED figure uses: the real-footage checks, the golden dump, the measurement tools."""
        return chapters.whole_or_raise(cls.load(paths, **kw), what or ", ".join(
            os.path.basename(p) for p in paths))

    def _build_gmeter(self, accl, grav, cori) -> None:
        """Precompute vehicle-frame g(t) from the already-read GoPro IMU (accl/grav/cori), aligned
        to the session's smoothed GPS trace. The trace is on the TELEMETRY axis and the IMU on the
        media clock, and `gmeter.compute` joins them BY LABEL — measured right (#303), not an
        oversight; its docstring carries the numbers. Reports the ACCL-vs-GPS cross-check +
        driving thresholds at load; degrades to an empty meter if the transform fails (additive)."""
        try:
            # Per-chapter alignment spans: CORI is referenced to each chapter's own capture start,
            # so the camera->ENU yaw must be fit independently per chapter.
            seg_bounds = None
            if self.chapters is not None and len(self.chapters.chapters) > 1:
                chs = self.chapters.chapters
                seg_bounds = [(c.offset, chs[i + 1].offset if i + 1 < len(chs) else c.offset + 1e9)
                              for i, c in enumerate(chs)]
            # The share of the recording the RECEIVER had no fix in decides the partial-GPS path
            # (gmeter.PARTIAL_GPS_MIN_SHARE) — not the trace's, which also lacks the stationary
            # lead-in `_clean` trims from a locked receiver: 29 % of a one-lap synthetic.
            # getattr: a bare Session (no __init__, the test path) has no strip — judged off the
            # trace then, as `compute` does for any caller without one.
            qt = getattr(self, "_quality_timeline", None)
            no_fix = (float(np.mean(np.isin(qt.cls, (data_quality.NO_FIX, data_quality.POOR))))
                      if qt is not None and len(qt) else None)
            footage = qt.span_s if qt is not None and len(qt) else None
            self._gmeter = gmeter.compute(
                accl, grav, cori,
                gps_t=self.tt, gps_x=self.tx, gps_y=self.ty, gps_speed=self.tv / 3.6,
                segment_bounds=seg_bounds, no_fix_share=no_fix, footage_s=footage)
        except Exception:  # noqa: BLE001 — IMU is additive; never break a load over it
            _log.warning("g-meter build failed; g-meter disabled", exc_info=True)
            return
        gm = self._gmeter
        if gm.coverage is not None:
            # A partial-GPS recording: what the cross-check below could look at, or why it did not
            # judge (gmeter.PARTIAL_GPS_MIN_SHARE / CROSS_CHECK_MIN_OVERLAP_S).
            _log.info("%s", gm.coverage.summary())
        if gm.cross is not None:
            _log.info("%s", gm.cross.summary())
            if gm.source == "gps":
                _log.warning("ACCL g looked unreliable — using GPS-derived g for the meter.")
        elif gm.has_data:
            _log.info("g-meter using %s-derived g (%d samples, no cross-check).", gm.source,
                      len(gm))
        # Report the driving-channel thresholds derived from this session's g distribution.
        try:
            th = self.driving.thresholds()
            if th is not None:
                _log.info("%s", th.describe())
        except Exception:  # noqa: BLE001 — additive diagnostics only
            _log.warning("driving-channel thresholds unavailable", exc_info=True)

    def _build_rotation(self, gyro, grav, device: str) -> None:
        """Precompute the MEASURED body yaw rate from the GoPro gyroscope + its cross-check.

        The cross-check is the point, and it needs this Session's own clean laps: a lap is a closed
        loop, so the integrated yaw over one is exactly 2*pi — the only statistic in the app with a
        ground truth rather than a second estimate to be compared against. `rotation.compute` takes
        the lap traces as the same `(times, xs, ys, speed_mps, cum_distances)` tuples
        `_lap_columns` already caches, so no geometry is recomputed for it.

        Additive, exactly like the g-meter: a camera with no GYRO (pre-HERO5) or a failure in the
        projection leaves an empty channel and no cross-check row, never a broken load."""
        try:
            traces = [self._lap_columns(i) for i in self.valid_lap_ids()]
            # The clock-offset measurement needs the GPS times on the GYRO's own (media) clock,
            # and this is the object that knows the conversion. IDENTITY when the recording never
            # left the media clock (a GPS5 camera), which is exactly right: then the two axes ARE
            # one axis and there is no rate difference to take out.
            #
            # `without_gps_lag` is load-bearing, not defensive: `_install_gps_lag` below folds the
            # lag this very call measures INTO that map, so handing over the live one would have
            # the measurement running against its own correction — it would read ~0 on a second
            # build and the correction would justify itself. The measurement is always taken on
            # the pure two-clock fit, whatever has been installed since.
            self._rotation = rotation.compute(gyro, grav, traces or None, device=device,
                                              to_media=self.media_clock.without_gps_lag().to_media)
            # …and WHICH laps it was taken over, so `rotation_cross` re-takes it once the timing
            # lines cut different ones (a saved line restored after this, a drag, an Undo).
            self._rotation_cross_at_load = (self._rotation_laps_key(), self._rotation.cross)
        except Exception:  # noqa: BLE001 — the rotation channel is additive; never break a load
            _log.warning("rotation channel build failed; rotation disabled", exc_info=True)
            return
        rot = self._rotation
        if rot.cross is not None:
            _log.info("%s", rot.cross.summary())
        elif rot.has_data:
            _log.info("rotation channel from GYRO (%d samples, no cross-check).", len(rot))
        else:
            # BOTH causes are named because both occur and the camera model does not tell them
            # apart: a pre-HERO5 camera writes no GYRO, while hero8-era clips exist whose GRAV is
            # all zeros — a stream that is present but carries no direction to project on
            # (`rotation.MIN_GRAV_NORM`). Naming only the first would be a false reason. INFO: the
            # channel is additive, and an older camera without one is working as designed.
            _log.info("no measured rotation channel for this recording (%s): it carries no GYRO "
                      "stream, or no usable GRAV direction to project one on.",
                      device or "unknown camera")

    def _install_gps_lag(self) -> None:
        """Fold the MEASURED GPS-timestamp latency into this recording's picture<->trace map.

        WHAT IT FIXES. The GPS trace's timestamps land ~0.46-0.48 s after the instant the picture
        shows (`rotation` measures it per recording; the gyroscope rides the picture's own clock).
        Everything GPS-derived that is drawn over the video — the speed, the Δ, the map dot, the
        dial's longitudinal axis, the lap clock's origin — was therefore painted against a frame
        about 14 of them late at 30 fps. Installing the lag on the `MediaClock` moves the ONE seam
        the whole app crosses to reach the picture (`media_time` / `telemetry_time`, and the
        player's own `clock_of`), so the live view and a burned export are corrected by the same
        number or neither is.

        WHAT IT DOES NOT TOUCH. Lap times are differences taken on one clock: a constant cannot
        move them. No per-sample series is rewritten and no stored analysis number changes — this
        is a mapping between the picture and the trace, and only consumers that cross it see it.

        REFUSALS ARE SILENT-BUT-STATED. A camera with no GYRO, a gyro that never tracks the path,
        or a peak at the edge of the search window all leave `gps_lag_s` None, and `with_gps_lag`
        refuses anything past `media_clock.MAX_GPS_LAG_S` — each case keeps the pure two-clock map,
        i.e. exactly the behaviour before this existed. The log says which happened."""
        cmap = self.chapters
        if cmap is None:
            return
        # `getattr`, not `self._rotation`: the attribute is set INSIDE `_build_rotation`'s try, so
        # a camera whose channel build raised has no attribute at all — and an additive channel
        # failing must not take the load down on its way out.
        rot = getattr(self, "_rotation", None)
        cross = getattr(rot, "cross", None) if rot is not None else None
        lag = None if cross is None else cross.gps_lag_s
        if lag is None:
            return
        clock = media_clock.clock_of(cmap)
        installed = clock.with_gps_lag(lag)
        if installed.gps_lag == 0.0:
            _log.warning("the measured GPS lag (%+.3f s) is past %.1f s and was NOT applied — the "
                         "overlay keeps the uncorrected mapping.", lag, media_clock.MAX_GPS_LAG_S)
            return
        cmap.media_clock = installed
        _log.info("the GPS trace's %+.3f s timestamp lag is corrected where the picture meets the "
                  "telemetry, so the overlay and the export draw each frame's own values (lap "
                  "times are differences on one clock and are unchanged).", lag)

    # ----------------------------------------- cross-recording reference lap (F7)
    # A lap from another recording that replaces the local best as the Δ baseline everywhere a
    # delta is drawn. baseline_curve() (per-tick Δ + sector guides) and _ref_arrays (delta()'s
    # grid) consult the seam: baseline_curve() hands back the reference AS A `LapCurve`, else the
    # local best's — the same type, so the delta math has no reference-vs-best branch.

    def load_reference(self, paths: list[str]) -> str | None:
        """Load another recording and adopt ITS best lap as the reference for all the "vs best"
        outputs. Returns None on success, else a human-readable reason the reference was REFUSED
        (the local best lap is left untouched in every failure case — the feature is additive).

        Guards (all non-fatal — a refusal just keeps the current behaviour):
          * the reference must be the SAME detected track as this session (`track_name`); a
            different track would make the normalized-distance overlay meaningless;
          * the reference must have a valid best lap with a real arc-length curve;
          * its laps must not be KNOWN to run the other way round from this session's
            (`_direction_refusal`) — the reversed layout shares the name and the length;
          * that lap must be the same LENGTH as a lap here (see `_lap_length_refusal`) — the
            same track segmented differently is not a comparable lap.

        Alignment is ON TRACK (TRUTH-10): the reference lap's `(dist, speed, elapsed)` curve plus
        its trace, fit into THIS session's local frame (cross_reference.build) — the map draws
        that trace, and `CornerModel.reference_alignment` matches it against the best lap at the
        corner boundaries, the warp every Δ and the Corners table's reference column read. Loading goes through the normal headless `Session.load`
        pipeline (no video pane needed for the data path); `set_reference_session` then restores
        the reference's OWN saved timing lines before any guard reads a lap off it, so a
        recording is banded on the segmentation its owner confirmed rather than on the loader's
        auto-fitted guess."""
        if data_quality.no_start_line(self):   # nothing to compare with: don't even read it
            return data_quality.NO_GPS_NO_REFERENCE
        try:
            ref = Session.load(paths)
        except Exception as exc:  # noqa: BLE001 — a bad reference must never break the session
            return f"could not load the reference recording ({type(exc).__name__}: {exc})"
        # Labelled by what the reference SESSION holds, not by what was asked for — the same rule
        # the window's own title follows (see chapters.loaded_label). A reference badged
        # "· 3 chapters" while two were loaded is a claim about the comparison's inputs.
        return self.set_reference_session(
            ref, source_label=chapters.loaded_label(ref.chapters, paths))

    def set_reference_session(self, ref: Session, source_label: str = "") -> str | None:
        """Adopt an already-loaded `Session` as the reference (the guard + extraction half of
        `load_reference`, split out so tests can pass a synthetic reference Session without a
        telemetry file). Returns None on success or the refusal reason.

        A REFUSAL SAYS WHAT STAYS. Every guard's sentence ends "keeping the local best lap", which
        is true only while no reference is loaded: a refusal returns before anything is adopted,
        so with one loaded it is THAT reference the session keeps measuring against (w19 QA: a
        second Library pick refused while the first stayed the baseline, the notice naming the
        local best lap). The tail is rewritten here, once, for every guard.

        A recording with no GPS (`data_quality.no_start_line`) takes none, whatever is offered: it
        has no location to match and no best lap to measure against, so the track guard's
        "different location; keeping the local best lap" would name two things it does not have."""
        if data_quality.no_start_line(self):
            return data_quality.NO_GPS_NO_REFERENCE
        kept = self.reference_kept()
        reason = self._adopt_reference_session(ref, source_label)
        if reason is not None and kept != KEEPING_LOCAL_BEST:
            reason = (reason.replace(KEEPING_LOCAL_BEST, kept)
                      .replace(KEEPING_LOCAL_BEST.capitalize(), kept[:1].upper() + kept[1:]))
        return reason

    def reference_kept(self) -> str:
        """What a refused reference leaves this session measuring against, as the refusal's tail:
        "keeping the loaded reference (<its label>)" while one is loaded, else KEEPING_LOCAL_BEST.
        Also the tail of a reference that failed to LOAD (the window states that refusal)."""
        kept = self.reference_label() if self.has_reference() else None
        return f"keeping the loaded reference ({kept})" if kept else KEEPING_LOCAL_BEST

    def _adopt_reference_session(self, ref: Session, source_label: str) -> str | None:
        """`set_reference_session`'s guards and adoption; a refusal adopts nothing."""
        # SEGMENT IT AS ITS OWNER DID, before any guard reads a lap off it. `Session.load` returns
        # telemetry with the loader's AUTO-FITTED start line; the line the user confirmed for that
        # recording lives in its sidecar and was, until QA W9-01, applied only by the primary
        # open's `_on_session_loaded`. So a reference arrived here cut at a line its owner had
        # already replaced — on the owner's own pair, 198.7 m fragments of a 740.3 m lap — and the
        # lap-length band below refused it for a mis-placement that was fixed on disk. Restoring
        # HERE rather than at the two call sites is what makes that structural: every route into a
        # reference goes through this function, including any future one. No-op (returns None)
        # for a Session with no on-disk provenance, which is every synthetic double.
        ref.restore_saved_timing_lines()
        # IDENTITY guard, first: the picker offers every .MP4 on disk including the one already
        # open, and `chapters.discover_siblings` expands a picked chapter to the SAME chain this
        # session was loaded from — so "load reference" lands on your own recording with one
        # wrong click. Every other guard PASSES in that state (same track name, identical lap
        # length), and the result is a baseline that is this session's own best lap wearing a
        # reference's chrome: 12 corner rows of "+0.00", a dead-flat Δ curve, and a cross-compare
        # with the same lap of the same file in both panes, all badged as measurements. There is
        # no comparison to be had, so the honest answer is to refuse before adopting it.
        #
        # TWO predicates, ORed, because they miss different things: `_shares_footage_with` asks
        # where the files are and is blind to a COPY (a duplicated folder, an external-drive
        # backup, a re-download — QA W9-04 admitted a byte-identical copy and painted every Δ as
        # "+0.00"); `_shares_recording_identity_with` asks what the footage IS and is blind to the
        # same recording reached over a different chapter subset. Neither is a superset of the
        # other, so the gate asks both.
        if self._shares_footage_with(ref) or self._shares_recording_identity_with(ref):
            return ("that is the recording you already have open — a lap can't be a reference for "
                    "itself. Pick a different recording of the same track; keeping the local "
                    "best lap.")
        # Track guard: prove the two recordings are the SAME circuit before overlaying them (a
        # wrong match overlays two DIFFERENT tracks — worse than refusing). See _track_admits_
        # reference for the two-path decision (confirmed name-match vs geometry fallback).
        ok, is_geometric, reason = self._track_admits_reference(ref)
        if not ok:
            return reason
        ref_best = ref.best_lap_id()
        if ref_best is None:
            return "reference recording has no valid laps; keeping the local best lap"
        dist, speed_kmh, elapsed = ref._lap_arrays(ref_best)
        if len(dist) < 2 or float(dist[-1]) <= 0:
            return "reference best lap is degenerate; keeping the local best lap"
        # Way-round guard: the same circuit driven the OTHER WAY ROUND passes both the track gate
        # (same name, same place) and the lap-length band below (same tarmac, same length to the
        # metre), and every Δ is then measured between different corners — see _direction_refusal.
        reason = self._direction_refusal(ref)
        if reason is not None:
            return reason
        # Lap-comparability guard: the same TRACK is not the same LAP. The track gate above only
        # proves both recordings are the same circuit; two recordings segmented at DIFFERENT
        # start lines still cut that circuit into laps of different lengths, and the
        # normalized-distance alignment (s = dist/total) then stretches one over the other and
        # reports the length difference as time gained. `dist[-1]` is exactly the number that
        # goes wrong: once adopted it IS active_baseline_total_distance() — the Δ chart's x-axis
        # extent and the denominator of every s. Band it before adopting it.
        reason = self._lap_length_refusal(float(dist[-1]))
        if reason is not None:
            return reason
        # The reference lap's closed (xs, ys) loop in the REFERENCE's local metres, and THIS
        # session's best-lap loop in OUR local metres — the two loops the racing-line overlay
        # is aligned between (see cross_reference.build).
        rx, ry = ref.lap_trace_xy(ref_best)
        ref_loop = np.column_stack([rx, ry]) if len(rx) >= 10 else None
        primary_loop = self._reference_fit_loop()  # our fastest clean lap's closed loop
        self._reference = cross_reference.build(
            dist=dist, speed_kmh=speed_kmh, elapsed=elapsed,
            loop_xy=ref_loop, primary_loop_xy=primary_loop,
            # Its day and its lap wherever it is named (`reference_name`); the file's own label
            # only when the recording carries no date.
            source_label=ref.reference_name() or source_label or "reference", lap_id=ref_best,
            is_geometric=is_geometric,
        )
        # F7 Phase B: keep the live reference Session so pane B can play its footage with its own
        # telemetry.
        self._reference_session = ref
        # F1: drop any per-lap views built for the PREVIOUS reference. The cache is keyed by lap id
        # alone, and lap ids are small integers every recording has — so adopting a second reference
        # without this serves the FIRST recording's fitted racing line for the second's lap of the
        # same number. `load_reference` reaches here without going through `clear_reference`, so
        # clearing there is not enough; this is the line that makes the invalidation structural.
        self._reference_views = {}
        # The Δ baseline changed (best lap -> reference), so per-lap corner-stat deltas are stale;
        # invalidate_stats() drops only those (detection windows unchanged), recomputed lazily.
        self.corners.invalidate_stats()
        return None

    def reference_name(self) -> str | None:
        """What this recording is called once it is ANOTHER session's reference:
        ``"2026-11-15 16:00 · best lap 0:46.808"`` (``library.reference_name`` over its own date,
        first-fix clock and best lap — the Library row's words), or None when it has no date.
        Never raises: a bare test double, with no fixes to read, is simply undated."""
        try:
            date = self.session_date()
            start_ms = int(self._wall_clock_ms()[0])
        except Exception:  # noqa: BLE001 — an unreadable clock is an unknown date
            return None
        try:
            best_id = self.best_lap_id()
            best = self.lap_time(best_id) if best_id is not None else None
        except Exception:  # noqa: BLE001 — no readable lap: named by its day alone
            best = None
        return library.reference_name(
            {"date": date, "start_ms": start_ms, "best": best}, fmt_time)

    def _source_paths(self) -> set[str]:
        """The chapter files on disk this session was loaded from, as resolved real paths.

        `Session` keeps no `paths` list, but it keeps the two things load() derived from one: the
        `ChapterMap` (every chapter's path) and `video_path` (the first). Resolved with
        `os.path.realpath` so the same file reached through a symlink, a relative path or a
        different `/private` prefix compares equal — the whole point is file IDENTITY, not string
        equality. Empty for a Session with neither (the synthetic doubles the tests build), which
        is exactly right: an unknown provenance must never be *assumed* to collide."""
        chapter_map = getattr(self, "chapters", None)
        paths = [c.path for c in chapter_map.chapters] if chapter_map is not None else []
        if not paths:
            video_path = getattr(self, "video_path", None)
            paths = [video_path] if video_path else []
        return {os.path.realpath(p) for p in paths if p}

    def _shares_footage_with(self, other: Session) -> bool:
        """True iff `other` was loaded from any of the SAME chapter files as this session.

        OVERLAP, not set equality: opening chapter 1 alone and referencing the full three-chapter
        chain (or the reverse) is still this recording compared with itself over the part they
        share — the lap in common is the same lap. Two sessions with no known paths never
        overlap (see _source_paths)."""
        mine = self._source_paths()
        return bool(mine and (mine & other._source_paths()))

    def _recording_identity(self) -> tuple[int, int, int] | None:
        """What this session's FOOTAGE is, independent of where its file sits and of how the laps
        were cut: ``(first kept GPS fix epoch-ms, last kept GPS fix epoch-ms, kept point count)``.

        Segmentation-independent by construction — it reads the point stream, not the laps — which
        matters because the reference path now restores saved timing lines before the guards run.
        A copy of a recording fingerprints identically to its original; two genuinely different
        GPS9 recordings would have to share a wall clock to the MILLISECOND at both ends AND keep
        the identical number of fixes through the quality gate. A GPS5-era recording is readable
        here too, only COARSER: its ends carry the payload's GPSU stamp (one per ~1 s — see
        `session_date`), so the two ends agree to about a second and the fix count does the rest.
        Measured over the ten bundled clips, all nine GPS5-era ones fingerprint uniquely.

        None (never assumed to collide) when the answer cannot be READ rather than merely differs:
          * a stream whose fixes carry no wall clock AT ALL — no GPS9 time and no GPSU to fall
            back on (`karma.mp4`, which has no GPS stream), where two unrelated recordings would
            both fingerprint (0, 0, n) and collide on point count alone. THIS IS NOT THE GPS5
            ERA, though this bullet used to say so: those stamp every fix (see `session_date`);
          * an empty session, or a `laps` double with no point API (every synthetic test fixture).
        """
        laps = getattr(self, "laps", None)
        if laps is None or not hasattr(laps, "point_count") or not hasattr(laps, "get_point"):
            return None
        n = int(laps.point_count())
        if n <= 0:
            return None
        first_ms = int(laps.get_point(0).point.timestamp_ms)
        last_ms = int(laps.get_point(n - 1).point.timestamp_ms)
        if first_ms <= 0 or last_ms <= 0:  # no wall clock on the fixes at all: nothing to compare
            return None
        return (first_ms, last_ms, n)

    def _shares_recording_identity_with(self, other: Session) -> bool:
        """True iff `other` is the SAME FOOTAGE as this session by its own content — the predicate
        that catches what `_shares_footage_with` structurally cannot: a byte copy under another
        name (QA W9-04).

        Both sides must also have on-disk PROVENANCE (`_source_paths`), for the same reason that
        one already declines to guess: a Session with no recording behind it is a fixture, not a
        duplicate of anything, and its clock fingerprint describes whatever file the fixture was
        derived from rather than a recording the user picked. Only the synthetic doubles and the
        dev equivalence gate's deliberately anonymised stand-in reach that state; every reference
        the app can actually load carries its chapter paths."""
        mine = self._recording_identity()
        if mine is None or mine != other._recording_identity():
            return False
        return bool(self._source_paths() and other._source_paths())

    def _reference_lap_duplicates_a_local_lap(self) -> bool:
        """True iff the ADOPTED reference lap's curve is bit-identical to one of this session's
        own laps — same sample count, same odometer, same elapsed clock, exactly.

        This asks nothing about files: it looks only at the numbers already adopted, so it still
        answers when BOTH provenance predicates miss (see `reference_is_own_recording`). Exact
        equality is the point — the state it names is "the baseline IS this lap", and two
        independently sampled recordings cannot agree on hundreds of float64 odometer samples.
        That puts a false positive out of reach; a false negative (the same footage segmented at a
        different start line, or re-encoded) is what the provenance predicates are for."""
        ref = self._ref
        if ref is None:
            return False
        ref_dist, ref_elapsed = np.asarray(ref.dist), np.asarray(ref.elapsed)
        if len(ref_dist) < 2:
            return False
        for lap_id in self.valid_lap_ids():
            try:
                dist, _speed_kmh, elapsed = self._lap_arrays(lap_id)
            except Exception:  # noqa: BLE001 — a lap we can't read is a lap we can't match
                continue
            # Length first: it prunes every non-candidate before any element comparison, which is
            # what keeps this cheap enough for the compare controller's per-tick badge.
            if len(dist) != len(ref_dist):
                continue
            if np.array_equal(dist, ref_dist) and np.array_equal(elapsed, ref_elapsed):
                return True
        return False

    def reference_is_own_recording(self) -> bool:
        """True iff the ACTIVE reference was taken from this session's own footage.

        `set_reference_session` refuses that state, so on the shipped paths this is always False —
        it exists because the surfaces downstream of the baseline (the Corners Δ dashes, the
        compare same-lap badge) each carried their own hard-coded assumption that "a reference
        implies a different recording", and an assumption is not a guard. They ask this instead,
        so a future path that reaches the state prints dashes rather than fake measurements.

        INDEPENDENCE IS THE WHOLE POINT, and the first version of this did not have it: it was a
        one-line call to `_shares_footage_with`, the refusal's own and only predicate, so a case
        that predicate missed was missed by BOTH layers at once — a byte-identical copy was
        admitted as a reference AND reported as a different recording, and every Δ cell rendered
        "+0.00" as a measurement (QA W9-04). So this asks questions that fail for DIFFERENT
        reasons and answers True if any of them says yes:
          1. the adopted lap's own numbers duplicate a local lap — no file question at all, and
             the only route that survives both provenance predicates being wrong;
          2. the chapter files overlap (the refusal's first predicate);
          3. the recording identity matches (the refusal's second).
        Route 1 is asked FIRST and deliberately reaches further than the refusal can: it holds
        even for a reference this session has no provenance for at all."""
        if self._ref is None:
            return False
        if self._reference_lap_duplicates_a_local_lap():
            return True
        ref_session = getattr(self, "_reference_session", None)
        if ref_session is None:
            return False
        return (self._shares_footage_with(ref_session)
                or self._shares_recording_identity_with(ref_session))

    def _track_admits_reference(self, ref: Session) -> tuple[bool, bool, str | None]:
        """Decide whether `ref` may overlay this session, and HOW it was matched. Returns
        `(ok, is_geometric, reason)`: `ok` False => refuse with `reason`; `ok` True with
        `is_geometric` True => admitted by GPS geometry (unknown track name, flagged UNVERIFIED
        in the UI) rather than a confirmed same-named track.

        Two paths:
          * BOTH sides carry a detected registry `track_name` — admit iff the names are EQUAL
            (the confirmed-track path, byte-identical to the pre-fallback behaviour: no caveat).
            Different names => refuse (a name mismatch is authoritative).
          * EITHER side is an unknown track (name None — the common case, since the shipped DB
            holds two tracks) — there is no name to compare, so fall back to GEOMETRY: match on
            the GPS centroid distance + footprint size (studio/track_match.py). Same place =>
            admit as UNVERIFIED; else refuse. This is the "race a friend's GoPro off an unknown
            track" path — the moat feature, previously dead on every unnamed track."""
        # A reference with NO GPS trace has no laps and no place: the geometry path below measured
        # its empty footprint and answered "different location" (discovery, a reference recorded
        # with GPS switched off) — a wrong reason, and one that sends the user hunting for a track
        # mix-up that is not there.
        if data_quality.no_start_line(ref):
            return (False, False,
                    "that recording has no GPS, so it can't be a reference; keeping the local "
                    "best lap")
        mine, theirs = self.track_name, ref.track_name
        if mine is not None and theirs is not None:
            if mine == theirs:
                return True, False, None  # confirmed same named track — unchanged behaviour
            return (False, False,
                    f"reference is a different track ({theirs}) than this session ({mine}); "
                    "keeping the local best lap")
        # Unknown track on at least one side: decide by geometry.
        try:
            my_centroid, my_bbox = self.track_location()
            ref_centroid, ref_bbox = ref.track_location()
        except Exception:  # noqa: BLE001 — a footprint we can't measure can't be matched: refuse.
            return (False, False,
                    "these don't look like the same track (could not read the reference's GPS "
                    "location); keeping the local best lap")
        verdict = track_match.match(my_centroid, my_bbox, ref_centroid, ref_bbox)
        if not verdict.same_track:
            return (False, False,
                    "these don't look like the same track (different location); "
                    "keeping the local best lap")
        return True, True, None  # same place, unknown name -> admit but flag UNVERIFIED

    def _known_lap_rotation(self) -> int:
        """`_lap_rotation`, or 0 (unknown) when this session's corners cannot be read at all — a
        bare test double, a stream the corner model trips on. Never raises: the way-round guard is
        a refusal, and a reading it cannot take must not turn into a crash on the reference path."""
        try:
            return int(self._lap_rotation())
        except Exception:  # noqa: BLE001 — an unreadable direction is an unknown one
            return 0

    def _direction_refusal(self, ref: Session) -> str | None:
        """Refuse a reference KNOWN to run the other way round from this session; None to admit.

        A kart track's usual other layout is its own tarmac driven backwards: the same registry
        name, the same footprint, the same lap length — so neither `_track_admits_reference` nor
        `_lap_length_refusal` can see it, and on the synthetic season (the demo circuit, then the
        same circuit reversed) the reversed recording was adopted silently and painted per-corner
        Δref of +0.43 / +0.95 / −0.32 / −0.41 s between corners that are not the same corner.
        Which way round the laps run is `_lap_rotation` — the definition the PB, the Library and
        the focus list already keep directions apart by (`library.other_way`, `focus.layout_check`).

        UNKNOWN ON EITHER SIDE ADMITS, exactly as before this guard: a rotation of 0 means the
        corners do not add up to a direction (no best lap, too little turning, a figure of eight)
        and is not evidence of the other way round. Measured over the synthetic generators (41
        sessions: 1-14 laps, plain / reversed / mirrored / both, the disc9 season), the only 0 was
        a pit-lane recording with no valid lap — refused anyway, as having none."""
        mine = self._known_lap_rotation()
        theirs = ref._known_lap_rotation()
        if mine == 0 or theirs == 0 or mine == theirs:
            return None
        words = library.ROTATION_WORDS  # the Library rows' own spelling of a direction
        return (f"that recording was driven the other way round ({words[theirs]}; this session "
                f"runs {words[mine]}), so its corners don't line up with this session's; keeping "
                "the local best lap")

    def _median_valid_lap_distance(self) -> float | None:
        """Median odometer distance (m) over this session's VALID laps — "how long a lap runs
        here". The same anchor `_signal._band_lap_ids` bands local laps against, and the same
        number the excluded-laps strip prints ("Counted laps run ~X m"), so a refusal quoting it
        names a figure the user can already see in the lap panel.

        None when no usable per-lap distances exist, in which case the caller must NOT band:
        the FAKE `laps` doubles in the tests expose only the time surface (hence the same
        `get_lap_distance` getattr guard `_band_lap_ids` uses), a bare `Session.__new__` has no
        `laps` slot at all, and a stream reporting no finite/positive distance gives no median."""
        get_dist = getattr(getattr(self, "laps", None), "get_lap_distance", None)
        if get_dist is None:
            return None
        finite = [d for d in (float(get_dist(i)) for i in self.valid_lap_ids())
                  if math.isfinite(d) and d > 0]
        return float(np.median(finite)) if finite else None

    def _lap_length_refusal(self, ref_total_m: float) -> str | None:
        """Refuse a reference lap that isn't the same LENGTH as a lap of this session. Returns
        None to admit, else the human-readable reason (the `set_reference_session` contract).

        The band is `_signal.LAP_DIST_BAND_LO/HI` (±10%) around this session's MEDIAN valid-lap
        distance — deliberately the identical criterion `_band_lap_ids` applies to a LOCAL lap,
        so the guard states exactly one thing: *a reference lap must be one this session would
        itself have counted as a lap*. Sharing the constants keeps the two bands from drifting
        apart, and the cross-recording case needs no extra slack — measured on three independent
        Sandown recordings and two D24 segmentations, a genuine same-track pair's lap lengths
        agree to within 1.4% (a closed loop's arc length barely moves when you cut it in a
        different place), while the same recordings' own valid laps spread up to 4.2% off their
        median. The failure this catches is 3.7x, nowhere near the band.

        MEDIAN, not the local best lap: the best is a single sample whose length is whatever the
        fastest lap happened to measure, so the verdict would wobble with the lap selection;
        the median is the robust centre over every counted lap, it is what `_band_lap_ids`
        itself bands against, and it is the number already on screen in the excluded strip.
        (Measured, best/median runs 0.993–1.000x, so the choice barely moves the threshold — it
        moves which number the refusal can honestly quote.)"""
        median_m = self._median_valid_lap_distance()
        if median_m is None or not math.isfinite(ref_total_m) or ref_total_m <= 0:
            return None  # nothing to band against: admit, exactly as before
        if LAP_DIST_BAND_LO * median_m <= ref_total_m <= LAP_DIST_BAND_HI * median_m:
            return None
        # The advice names the RIGHT recording to fix. The reference arrives here already carrying
        # whatever start line its owner saved for it (`restore_saved_timing_lines`, called by
        # set_reference_session), so the only way to reach this message is a reference that has
        # never had one placed — and "drag it on the map" used to read as though it meant THIS
        # session's map, which is not where the mis-placed line is (QA W9-01).
        return (f"reference lap isn't comparable with this session's laps: counted laps here run "
                f"~{median_m:.0f} m; the reference lap runs ~{ref_total_m:.0f} m "
                f"({ref_total_m / median_m:.2g}x). Keeping the local best lap — open THAT "
                f"recording, drag its start/finish line onto the track, then load it as a "
                f"reference again.")

    def clear_reference(self) -> None:
        """Drop the cross-recording reference — every "vs best" output reverts to the local
        best lap (the dormant state). No-op if none is loaded."""
        if self._ref is None:
            return
        self._reference = None
        # F7 Phase B: drop the retained live reference Session too (frees its decode/arrays).
        self._reference_session = None
        # F1: and the per-lap views built for pane B's picker — they hold fitted racing lines for a
        # recording that is no longer the reference, so keeping them would both leak those arrays
        # (the same reason the live Session is dropped) and let a stale ring be drawn if a later
        # reference happened to reuse a lap id.
        self._reference_views = {}
        # Revert the Δ baseline to the local best; the per-lap deltas vs the cleared reference are
        # stale (detection windows unchanged), recomputed lazily.
        self.corners.invalidate_stats()

    @property
    def _ref(self) -> cross_reference.ReferenceLap | None:
        """The active reference (or None). getattr-guarded for the bare-Session (no-__init__)
        test path, where the slot is absent and so reads as dormant."""
        return getattr(self, "_reference", None)

    # The two composed services receive Session-bound CALLABLES over Session's own primitives
    # (the studio/render_cache.py dependency-injection pattern), so neither reaches a `_`-private
    # attribute of Session — Session owns the pacer side + the g-meter + the active reference and
    # wires its privates into the callables here. Built in __init__ and re-built lazily by _cm/_dc
    # for the bare-Session (no-__init__) test path.
    def _build_corner_model(self) -> corner_model.CornerModel:
        return corner_model.CornerModel(
            reference_id=REFERENCE_ID,
            best_lap_id=self.best_lap_id,
            valid_lap_ids=self.valid_lap_ids,
            lap_out_of_bests=self.lap_out_of_bests,
            lap_columns=self._lap_columns,
            lap_arrays=self._lap_arrays,
            lap_time_dist=self._lap_time_dist,
            reference=lambda: self._ref,
        )

    def _build_driving_channels(self) -> driving_channels.DrivingChannels:
        return driving_channels.DrivingChannels(
            gmeter=lambda: self._gmeter,
            trace_times=lambda: self.tt,
            trace_speed_kmh=lambda: self.tv,
            lap_arrays=self._lap_arrays,
            lap_time_dist=self._lap_time_dist,
            lap_time_dist_elapsed=self._lap_time_dist_elapsed,
            lap_columns=self._lap_columns,
            best_lap_id=self.best_lap_id,
            valid_lap_ids=self.valid_lap_ids,
            active_baseline_total_distance=self.active_baseline_total_distance,
            lap_distance_on_baseline=self.lap_distance_on_baseline,
            corner_alignment=lambda lap_id, total: self.corners.lap_alignment(lap_id, total),
            corner_basis=lambda: self.corners.basis(),
            lap_corner_stats=lambda lap_id: self.corners.lap_corner_stats(lap_id),
            lap_elevation=self.lap_elevation_channel,
        )

    def _build_bests(self) -> bests_service.Bests:
        # `lap_time` reads Session's pacer `laps.lap_time` (NOT the `self.lap_time` accessor, which
        # some tests patch on the instance) so the moved bodies read exactly what the originals did.
        # best_lap_id's memo lives in Session._best_cache (cleared in set_timing_lines, seeded by the
        # pure-Python tests), reached via these get/set accessors + the shared _UNSET sentinel.
        return bests_service.Bests(
            valid_lap_ids=self.valid_lap_ids,
            lap_out_of_bests=self.lap_out_of_bests,
            lap_off_the_circuit=self.lap_off_the_circuit,
            lap_time=lambda i: self.laps.lap_time(i),
            lap_sector_splits=self.lap_sector_splits,
            # The EFFECTIVE count (placed lines minus the session-wide collapsed ones), because it
            # sets the number of split COLUMNS the bests are computed over. Using the raw line
            # count would leave a trailing column no lap can fill, which makes theoretical_best
            # None whenever a line has collapsed; using the effective count keeps every column
            # filled by every lap and comparable across them.
            sector_line_count=self.effective_sector_count,
            lap_columns=self._lap_columns,
            # theoretical_best IS the ideal lap — one definition, reached through Session so the
            # corner service's cache (and its invalidation) is the only copy of the number.
            ideal_total=self.ideal_total,
            best_cache_get=lambda: self._best_cache,
            best_cache_set=self._set_best_cache,
            unset=_UNSET,
        )

    def _set_best_cache(self, value: object) -> None:
        self._best_cache = value

    @property
    def bests(self) -> bests_service.Bests:
        """The session-summary bests service (headline best / session-best splits / theoretical /
        rolling, F1) — call session.bests.best_lap_id() / .session_best_splits() etc. directly (the
        public methods below are thin delegators over it). Lazily created; getattr-guarded for the
        bare-Session (no-__init__) test path — see _ref."""
        bs = getattr(self, "_bests", None)
        if bs is None:
            bs = self._build_bests()
            self._bests = bs
        return bs

    @property
    def corners(self) -> corner_model.CornerModel:
        """The corner-analysis service (corner detection + per-lap stats + session bests, on the
        best-lap odometer basis) — call session.corners.corner_list() / .lap_corner_stats(lap) /
        .basis() etc. directly. Lazily created; getattr-guarded for the bare-Session (no-__init__)
        test path — see _ref."""
        cm = getattr(self, "_cornermodel", None)
        if cm is None:
            cm = self._build_corner_model()
            self._cornermodel = cm
        return cm

    @property
    def driving(self) -> driving_channels.DrivingChannels:
        """The driving-channels service (brake/coast/grip + thresholds, F5/D3/D4/D5) — call
        session.driving.thresholds() / .lap_brake_events(lap) / .lap_grip_utilization(lap) etc.
        directly. Lazily created; getattr-guarded for the bare-Session (no-__init__) path — see _ref."""
        dc = getattr(self, "_driving", None)
        if dc is None:
            dc = self._build_driving_channels()
            self._driving = dc
        return dc

    def _build_session_stats(self) -> stats_service.SessionStats:
        return stats_service.SessionStats(
            gmeter=lambda: self._gmeter,
            trace_times=lambda: self.tt,
            trace_speed_kmh=lambda: self.tv,
            trace_xy=lambda: (self.tx, self.ty),
            wall_clock_ms=self._stats_wall_clock_ms,
            valid_lap_ids=self.valid_lap_ids,
            consistency_lap_ids=self.consistency_lap_ids,
            lap_time=lambda i: self.laps.lap_time(i),
            lap_arrays=self._lap_arrays,
            lap_window=self.lap_window,
            brake_events=lambda i: self.driving.lap_brake_events(i),
            brake_time=lambda i: self.driving.lap_brake_time(i),
            coast_spans=lambda i: self.driving.lap_coasting_spans(i),
        )

    @property
    def stats(self) -> stats_service.SessionStats:
        """The session-statistics service (the Stats page: whole-recording totals, per-lap
        speed/g/brake-coast reductions, the pace distribution + the g-g cloud, studio/stats.py)
        — call session.stats.totals() / .lap_stats() / .pace() / .gg_cloud() directly. Lazily
        created; getattr-guarded for the bare-Session (no-__init__) test path — see _ref."""
        st = getattr(self, "_stats", None)
        if st is None:
            st = self._build_session_stats()
            self._stats = st
        return st

    def _build_timeline(self) -> timeline.Timeline:
        # All inputs are live-reading lambdas (not bound-method snapshots) so the extracted
        # conversions resolve Session's primitives exactly when the originals did — incl. tests
        # that monkey-patch s._lap_trace_xyt after the (lazily-built) timeline exists.
        return timeline.Timeline(
            lap_time_dist=lambda lid: self._lap_time_dist(lid),
            lap_trace_xyt=lambda lid: self._lap_trace_xyt(lid),
            valid_lap_ids=lambda: self.valid_lap_ids(),
            lap_window=lambda lid: self.lap_window(lid),
            trace_times=lambda: self.tt,
            trace_xs=lambda: self.tx,
            trace_ys=lambda: self.ty,
            baseline_warp=lambda lid: self._baseline_warp(lid),
        )

    @property
    def timeline(self) -> timeline.Timeline:
        """The cursor/plot/video-sync coordinate-conversion service (studio/timeline.py). The
        public conversions below (lap_at_time / index_at_time / media_time_at_plot_x / nearest_*)
        are thin delegators over it. Lazily created; getattr-guarded for the bare-Session
        (no-__init__) test path — see _ref."""
        tl = getattr(self, "_timeline", None)
        if tl is None:
            tl = self._build_timeline()
            self._timeline = tl
        return tl

    def has_reference(self) -> bool:
        """True iff a cross-recording reference lap is currently active."""
        return self._ref is not None

    def has_delta_baseline(self) -> bool:
        """Whether the best lap has anything to be compared WITH: a cross-recording reference, or a
        second valid lap. With one valid lap the Δ-to-best of that lap is the lap against itself,
        zero by construction — and so is the ideal, which is the per-segment minimum over the clean
        laps (a subset of the valid ones), i.e. that same lap. The charts and the hero read this to
        show "nothing to compare it against" rather than print that zero as a measurement, the rule
        the HTML report's chart already followed (a one-lap still has no Δ chart)."""
        return self.has_reference() or len(self.valid_lap_ids()) >= 2

    def reference_label(self) -> str | None:
        """The source-recording label of the active reference (for the UI chip/statusbar), or
        None when dormant."""
        ref = self._ref
        return ref.source_label if ref is not None else None

    def reference_match_is_geometric(self) -> bool:
        """True iff the active reference was admitted by GPS-GEOMETRY match (an unknown track name,
        matched on location/size) rather than a confirmed same-named track. Such an overlay is
        valid but UNVERIFIED — both recordings' start lines may be provisional, so the aligned Δ
        phase can be off until the user sets both start lines. The UI surfaces a short caveat on
        it (see app.py's reference status). False when dormant or a confirmed same-named match."""
        ref = self._ref
        return bool(ref is not None and getattr(ref, "is_geometric", False))

    def reference_lap_time(self) -> float | None:
        """The active reference lap's total time (seconds), or None when dormant."""
        ref = self._ref
        return ref.total_time if ref is not None else None

    def reference_overlay_xy(self, ref_lap_id: int | None = None):
        """The reference racing line as an (M,2) ring in THIS session's local frame (for the
        map best-lap overlay), or None when there's no reference or its spatial fit was too
        poor to draw. The charts/table reference is unaffected by a None here (they align by
        distance, which is frame-independent).

        `ref_lap_id` names WHICH lap of the reference recording to draw; None (the default, and
        every call the map makes) is the ADOPTED lap — the Δ baseline — so the map's faint line
        keeps meaning the lap the charts and table are measured against. Only the compare GHOST
        passes another lap, because the ghost marks where pane B's kart is and pane B can now be
        pointed at any comparable reference lap (F1). That split is deliberate: two surfaces show
        a reference line and they are allowed to differ only because each says which lap it is —
        the map ring is the baseline, the ghost is the pane."""
        view = self._reference_view(ref_lap_id)
        return view.overlay_xy if view is not None else None

    # ----------------------------------------- cross-recording VIDEO compare (F7 Phase B)
    # The retained live reference Session + the lookups pane B needs (ChapterMap video source,
    # locked lap id, overlay-line ghost position, reference-vs-primary Δ), so CompareController
    # can route pane B through the reference without importing pacer.
    def reference_session(self) -> Session | None:
        """The live reference Session retained for the cross-recording video compare, or None when
        no reference is loaded (or a data-only reference was set without a live Session). Lets the
        app/controller route pane B's video source + g + lap window through the reference."""
        return getattr(self, "_reference_session", None)

    def reference_lap_id(self) -> int | None:
        """The ADOPTED reference lap id (the reference recording's best lap), or None when dormant.

        This is the Δ BASELINE — the lap the charts, the lap table, the sector guides and the map's
        faint ring are all measured against. It is NOT "the lap pane B is locked to" any more, which
        is what this docstring used to say: pane B now picks from `reference_lap_choices()` (F1) and
        the baseline does not follow it. The compare controller keeps pane B's own lap; this stays
        the session-wide answer."""
        ref = self._ref
        return ref.lap_id if ref is not None else None

    def reference_lap_choices(self) -> list[int]:
        """The reference recording's laps pane B may be pointed at: every VALID lap of the retained
        reference Session that is also COMPARABLE with this session's laps — the same ±10 % band
        (`_lap_length_refusal`) `set_reference_session` admitted the adopted lap on. Empty when
        dormant or when no live reference Session is retained (a data-only reference).

        WHY THE BAND IS RE-ASKED PER LAP rather than inherited from adoption: adoption bands exactly
        ONE lap, the reference's best. A recording whose start line was dragged mid-session, or whose
        in-lap was cut short, can hold laps of quite a different length beside a perfectly comparable
        best — and the normalized-distance alignment (s = dist/total) would stretch such a lap over
        this one and report the length difference as time gained. That is the same failure
        `_lap_length_refusal` exists to refuse, so offering a lap in a picker must clear the same bar
        as adopting one.

        Measured on the owner's own pair, this guard does not fire on good data: 65 of 65 valid laps
        of 0062 are comparable with 0060, and 38 of 38 of 0060 with 0062 — against the ONE lap the
        picker offered before. So it trims nothing real; it is the honest behaviour on a reference
        whose laps are not all laps, which is the state the band was written for.

        The ADOPTED lap is always offered when it is valid: it passed this band on adoption, and a
        picker that dropped the lap the Δ baseline is built from would be refusing its own reference."""
        ref = self._ref
        ref_sess = self.reference_session()
        if ref is None or ref_sess is None:
            return []
        adopted = ref.lap_id
        out: list[int] = []
        for lid in ref_sess.valid_lap_ids():
            if lid == adopted:
                out.append(lid)
                continue
            try:
                dist, _speed_kmh, _elapsed = ref_sess._lap_arrays(lid)
            except Exception:  # noqa: BLE001 — a lap we cannot read is a lap we cannot offer
                continue
            if len(dist) < 2 or float(dist[-1]) <= 0:
                continue
            if self._lap_length_refusal(float(dist[-1])) is None:
                out.append(lid)
        return out

    def _reference_curve(self, ref_lap_id: int | None = None):
        """`(dist, elapsed, window)` for ONE lap of the reference recording — its own arc-length
        odometer + seconds-from-its-own-start, plus its window on the reference's GLOBAL clock.
        None when dormant, when no live reference Session is retained, or when the lap is
        degenerate/unreadable.

        This is the CHEAP half of a reference lap: no racing-line fit. Measured on the owner's
        recordings it costs 0.0000 s against `_reference_view`'s 0.210-0.556 s, which is why the Δ
        badge and the pane window read this and never wait on the overlay.

        `ref_lap_id` None (or the adopted lap) returns the ADOPTED lap's already-extracted arrays
        verbatim — the same objects the delta paths read before F1 — so every pre-existing caller is
        byte-identical and the golden fingerprint cannot move."""
        ref = self._ref
        ref_sess = self.reference_session()
        if ref is None or ref_sess is None:
            return None
        lap_id = ref.lap_id if ref_lap_id is None else ref_lap_id
        window = ref_sess.lap_window(lap_id)
        if window is None:
            return None
        if lap_id == ref.lap_id:
            _times, dists, elapsed = ref.time_dist_elapsed()
        else:
            try:
                dists, _speed_kmh, elapsed = ref_sess._lap_arrays(lap_id)
            except Exception:  # noqa: BLE001 — an unreadable lap is simply not a reference lap
                return None
        if len(dists) < 2 or len(elapsed) < 2:
            return None
        if float(dists[-1]) <= 0 or float(elapsed[-1]) <= 0:
            return None
        return dists, elapsed, window

    def _reference_view(self, ref_lap_id: int | None = None) -> cross_reference.ReferenceLap | None:
        """The `ReferenceLap` for one lap of the reference recording — the ADOPTED lap when
        `ref_lap_id` is None or names it (returned verbatim, so nothing recomputes and the golden
        cannot move), else a lap pane B was pointed at, built on demand and MEMOIZED.

        THE MEMO IS THE POINT. Building one runs `reference.fit_loop_to_loop` — a 512-offset cyclic
        search over both directions plus an ICP polish — and that was measured on the owner's
        recordings at 0.210-0.556 s per lap (median 0.221 s for 0062's laps, 0.242 s for 0060's).
        That is the same order as the ~765 ms dual seek that killed live distance-locked playback,
        so it must never land on the 30 Hz tick. The picker pays it ONCE the first time a lap is
        shown; every later tick reads the memo. A lap whose fit is refused caches its None too, so a
        bad lap is not re-fitted on every frame either.

        None when dormant, when no live reference Session is retained, or when the lap is
        degenerate — in which case the ghost is simply not drawn (see reference_overlay_xy)."""
        ref = self._ref
        if ref is None:
            return None
        if ref_lap_id is None or ref_lap_id == ref.lap_id:
            return ref
        cache = getattr(self, "_reference_views", None)
        if cache is None:  # bare-Session (no-__init__) test path — the slot is absent
            cache = self._reference_views = {}
        if ref_lap_id in cache:
            return cache[ref_lap_id]
        cache[ref_lap_id] = view = self._build_reference_view(ref_lap_id)
        return view

    def _build_reference_view(self, ref_lap_id: int) -> cross_reference.ReferenceLap | None:
        """Build (uncached) the `ReferenceLap` for a non-adopted reference lap, through the SAME
        `cross_reference.build` the adopted lap went through — same overlay fit, same drawable gate,
        same `is_geometric` caveat. Reusing that call is what keeps a picked lap held to exactly the
        standard the adopted one was held to, rather than a looser one nobody wrote down."""
        ref = self._ref
        ref_sess = self.reference_session()
        if ref is None or ref_sess is None:
            return None
        try:
            dist, speed_kmh, elapsed = ref_sess._lap_arrays(ref_lap_id)
        except Exception:  # noqa: BLE001 — an unreadable lap yields no view
            return None
        if len(dist) < 2 or float(dist[-1]) <= 0:
            return None
        rx, ry = ref_sess.lap_trace_xy(ref_lap_id)
        ref_loop = np.column_stack([rx, ry]) if len(rx) >= 10 else None
        return cross_reference.build(
            dist=dist, speed_kmh=speed_kmh, elapsed=elapsed,
            loop_xy=ref_loop, primary_loop_xy=self._reference_fit_loop(),
            source_label=ref.source_label, lap_id=ref_lap_id,
            is_geometric=ref.is_geometric,
        )

    def _reference_progress_at(self, t_ref: float,
                               ref_lap_id: int | None = None) -> tuple[float, float] | None:
        """The reference lap's progress at the reference recording's GLOBAL TELEMETRY time
        `t_ref`, returned as `(s, elapsed_into_lap)`:
          * `s` ∈ [0, 1] — the reference lap's NORMALIZED track fraction, clamped to the window;
          * `elapsed_into_lap` — the reference's own time-into-lap (s), clamped to [0, total_time].
        None when there's no reference, no retained reference Session, or the lap is degenerate.

        WHY rebase: `t_ref` is the reference recording's GLOBAL clock but the reference's
        dist/elapsed arrays are from-0, so subtract the lap-window start (t_into = t_ref −
        window[0]) before interpolating, else a ~1000 s t_ref clamps a [0..60] axis to the finish."""
        # The reference's OWN from-0 arc-length curves (so t_into and these arrays share one zero)
        # plus that lap's window on the reference GLOBAL clock — for the ADOPTED lap when
        # `ref_lap_id` is None, else for the lap pane B was pointed at. No racing-line fit is
        # touched here: progress is arc length, which is why a picked lap's Δ badge is free.
        curve = self._reference_curve(ref_lap_id)
        if curve is None:
            return None
        dists, elapsed, window = curve
        total_dist = float(dists[-1]) if len(dists) else 0.0
        total_time = float(elapsed[-1]) if len(elapsed) else 0.0
        if total_dist <= 0 or total_time <= 0:
            return None
        t_into = t_ref - float(window[0])  # GLOBAL reference clock -> seconds-into-the-reference-lap
        # np.interp clamps t_into to [0, total_time], so s and elapsed below are window-clamped.
        s = float(np.interp(t_into, elapsed, dists)) / total_dist  # [0, 1]
        s = min(max(s, 0.0), 1.0)
        elapsed_into_lap = float(np.interp(t_into, elapsed, elapsed))
        return s, elapsed_into_lap

    def reference_overlay_index_at_progress(self, t_ref: float,
                                            ref_lap_id: int | None = None) -> int | None:
        """The index into `reference_overlay_xy(ref_lap_id)` of the reference kart's position at the
        reference recording's GLOBAL TELEMETRY time `t_ref` — for the F4 map ghost in cross-recording
        compare. The overlay ring is the reference racing line ALREADY fit into THIS session's local
        frame (cross_reference), sampled along its own arc length; the reference lap's normalized
        progress at `t_ref` (distance-fraction, via `_reference_progress_at`) maps onto it directly.
        None when there's no overlay (no reference or a poor spatial fit) — the ghost is then
        suppressed, the charts/table are unaffected.

        `ref_lap_id` names WHICH reference lap, defaulting to the adopted one (F1: pane B can be
        pointed elsewhere). THE CALLER MUST PASS THE SAME LAP TO BOTH THIS AND `reference_overlay_xy`
        — an index taken on one lap's ring and applied to another's would place the ghost at a
        position nothing measured.

        Distinct from `index_at_time` (which indexes the PRIMARY trace): the cross-recording ghost
        must sit on the reference overlay line, not the primary trace."""
        view = self._reference_view(ref_lap_id)
        if view is None or view.overlay_xy is None:
            return None
        prog = self._reference_progress_at(t_ref, ref_lap_id)
        if prog is None:
            return None
        s, _elapsed_into_lap = prog
        m = len(view.overlay_xy)
        if m == 0:
            return None
        return min(int(round(s * (m - 1))), m - 1)

    def reference_delta_vs_lap(self, lap_id: int, t_ref: float,
                               ref_lap_id: int | None = None) -> float | None:
        """Δ (s) of the reference lap vs primary `lap_id` at the reference's position at GLOBAL
        ref clock `t_ref`; pane B's badge. None if degenerate.

        Mirror of pane A: source = reference (via `_reference_progress_at`), baseline = primary.

        `ref_lap_id` is WHICH reference lap pane B is showing (F1), defaulting to the adopted one.
        It costs nothing to honour — progress is arc length, so no racing-line fit is involved — and
        honouring it is what stops the badge describing a lap the user is not looking at."""
        prog = self._reference_progress_at(t_ref, ref_lap_id)
        if prog is None:
            return None
        s, elapsed_ref = prog  # reference's track fraction + its own time-into-lap, both clamped
        primary = self._lap_curve(lap_id)  # the baseline here is the PRIMARY lap's curve
        if primary is None:
            return None
        if primary.total <= 0:
            return None
        d_lap = self._reference_place_on_lap(s, lap_id, ref_lap_id)
        if d_lap is None:
            return elapsed_ref - project(s, primary)
        return elapsed_ref - float(np.interp(d_lap, primary.dist, primary.elapsed))

    def reference_delta_shown(self, lap_id: int, t_ref: float,
                              ref_lap_id: int | None = None) -> float | None:
        """Pane B's Δ in a cross-recording compare, by pane A's rule (`lap_delta_shown`): the
        running `reference_delta_vs_lap` while the reference lap runs, and from ITS flag on (its
        window's end less `timeline.LAP_END_INSIDE_S`, the instant `at_flag` switches pane A at) the
        difference of the two PRINTED times — the reference lap's minus primary `lap_id`'s, so
        with the adopted lap it is exactly pane A's `flag_gap` negated. Without this pane B kept
        the raw difference at the finish: laps 0:45.995 / 0:46.005 against a 0:44.950 reference
        read "Δ −1.04 s" / "Δ −1.05 s" beside pane A's "+1.05" / "+1.06"."""
        d = self.reference_delta_vs_lap(lap_id, t_ref, ref_lap_id)
        curve = self._reference_curve(ref_lap_id)
        ref = self._ref
        if d is None or curve is None or ref is None or self.lap_window(lap_id) is None:
            return d
        if t_ref < float(curve[2][1]) - timeline.LAP_END_INSIDE_S:
            return d
        if ref_lap_id is None or ref_lap_id == ref.lap_id:
            ref_time = float(ref.total_time)
        else:
            ref_sess = self.reference_session()
            ref_time = ref_sess.lap_time(ref_lap_id) if ref_sess is not None else None
            if ref_time is None:
                return d
        return PrintedGap.of_ms(printed_gap_ms(ref_time, self.lap_time(lap_id)))

    def _reference_place_on_lap(self, s: float, lap_id: int,
                                ref_lap_id: int | None = None) -> float | None:
        """`lap_id`'s odometer (m) at the place on track the reference lap `ref_lap_id` (the adopted
        one when None) is at its own track fraction `s` — the on-track warp chain of TRUTH-10:
        that reference lap → the adopted reference lap (the reference session's own lap warp,
        whose hub is its best lap, the adopted one) → the local best lap (`_best_to_reference`) →
        `lap_id` (`_warp_to_best`). None when a link is missing; the caller keeps the fraction."""
        ref = self._ref
        rw = self._best_to_reference()
        w = self._warp_to_best(lap_id)
        curve = self._reference_curve(ref_lap_id)
        if ref is None or rw is None or w is None or curve is None:
            return None
        d_ref = s * float(curve[0][-1])
        own = None
        if ref_lap_id is not None and ref_lap_id != ref.lap_id:
            ref_sess = self.reference_session()
            if ref_sess is None or ref_sess.best_lap_id() != ref.lap_id:
                return None
            own = ref_sess._warp_to_best(ref_lap_id)
            if own is None:
                return None
        if _real_warp(rw) is None and _real_warp(w) is None and _real_warp(own) is None:
            return None  # no warp on any link: the fraction, as before
        if own is not None:
            d_ref = float(np.interp(d_ref, own[1], own[0]))  # → the adopted lap's odometer
        d_best = np.interp(d_ref, rw[1], rw[0])
        return float(np.interp(d_best, w[0], w[1]))

    # Delta seam: baseline_curve() (LapCurve) for the per-tick Δ; _ref_arrays (raw dist/speed/
    # elapsed triple) for delta()'s grid build.
    def _ref_arrays(self):
        """`(dist, speed_kmh, elapsed)` for the reference lap when one is loaded, else None.
        Drop-in for `_lap_arrays(best)` in `delta()`."""
        ref = self._ref
        return ref.arrays() if ref is not None else None

    def _lap_curve(self, lap_id: int) -> LapCurve | None:
        """The `LapCurve` for `lap_id` (None if degenerate, <2 points). Built from the cached
        `_lap_time_dist_elapsed` triple — `times` is the TELEMETRY axis, `dist`/`elapsed` the
        per-lap odometer + seconds-from-start. `speed` is left empty: the per-tick Δ family aligns
        only on dist/elapsed/times (the speed series is `delta()`'s own grid build)."""
        td = self._lap_time_dist_elapsed(lap_id)
        if td is None:
            return None
        times, dist, elapsed = td
        return LapCurve(dist=dist, elapsed=elapsed, times=times, speed=_EMPTY)

    def baseline_curve(self) -> LapCurve | None:
        """The ACTIVE Δ baseline as a `LapCurve`: the cross-recording REFERENCE lap when one is
        loaded (F7), else the LOCAL best lap. None when neither exists/is degenerate. This is the
        single seam the per-tick Δ family inverts a source fraction onto — picking the baseline
        here is what makes the reference vs local-best branch disappear from every delta path.
        Its `.total` is exactly `active_baseline_total_distance()`."""
        ref = self._ref
        if ref is not None:
            r_times, r_dist, r_elapsed = ref.time_dist_elapsed()
            return LapCurve(dist=r_dist, elapsed=r_elapsed, times=r_times, speed=ref.speed_kmh)
        best = self.best_lap_id()
        if best is None:
            return None
        return self._lap_curve(best)

    # ----------------------------------------------------------- timing trust
    @property
    def timing_verified(self) -> bool:
        """Whether this recording's lap timing references a TRUSTED start/finish line:

          * VERIFIED — the track was auto-detected from the track database (``track_name`` set),
            OR the user explicitly placed/confirmed the start line (a drag, or a restored sidecar
            that recorded the confirmation). Lap times / sector splits / theoretical-best are
            authoritative; the lap table paints purple session-bests, the map shows no warning.
          * PROVISIONAL (``not timing_verified``) — the start line was auto-fitted on an unknown
            track and never confirmed, so every lap time is referenced to an ARBITRARY point. The
            views de-emphasize the timing, drop the purple "validated best" cue, and show a
            persistent "drag to set start/finish" banner until this flips True.

        A track name certifies THE LINE IT WAS ATTACHED TO, not the recording forever. It used to
        certify the recording: `track_name is not None` alone returned True, so any path that put a
        DIFFERENT, unconfirmed line back under a named track kept every "verified" surface lit on a
        line the app itself had called provisional. Measured (QA W3-02): drag the start line 5 m,
        File ▸ Save as track…, one Edit ▸ Undo — the line lands 0.000000 m from the auto-fit and
        5.000 m from the line stored in tracks.json, `timing_user_confirmed` is False, the sidecar
        says "confirmed": false, and yet the DATA TRUST card dropped "Start/finish line: auto-fitted,
        not confirmed" and the map dropped its amber "Lap timing is unverified" bar. It survived a
        reload, because the reload re-detects the track and re-applies the same unconfirmed sidecar
        line — so no undo-side fix could reach it. The line in use must match ``_track_lines``.

        Compared on the START line only: sector lines split a lap, they don't bound one, so adding
        or clearing them can't invalidate the lap TIMING the trust surfaces are about. Compared
        within ``_LINE_MATCH_TOL_M``, and against the line the loader actually fitted (which may be
        `load._fit_start_line`'s WIDENED version of the registered one) — not the raw DB entry, or
        every normal known-track load would demote itself to Provisional.

        ``_track_lines`` is None whenever we don't know the named track's geometry (a Session built
        directly with a track_name assigned — the test/fake path): the name is then trusted on its
        own exactly as before.

        Trust lives here (on Session); the views just render it. getattr-guarded for the
        bare-Session (no-__init__) test path, where the slots are absent — see ``_ref``."""
        if bool(getattr(self, "_timing_user_confirmed", False)):
            return True
        if getattr(self, "track_name", None) is None:
            return False
        ref = getattr(self, "_track_lines", None)
        return True if ref is None else self._start_line_matches(ref[0])

    @property
    def timing_user_confirmed(self) -> bool:
        """The raw user-confirmation flag (for the sidecar to persist). Distinct from
        ``timing_verified``, which also counts a detected track as trusted."""
        return bool(getattr(self, "_timing_user_confirmed", False))

    # ----------------------------------------------------------- data quality (timing accuracy)
    @property
    def timing_quality(self) -> data_quality.TimingQuality:
        """The recording's data-quality verdict (the timing-ACCURACY axis — see
        studio/data_quality.py). Orthogonal to ``timing_verified`` (the start-line TRUST surface):
        a media-clock recording can be fully Verified yet still have degraded timing accuracy
        (a lap may read up to ~0.15 s off on an older GPS5 camera's media-clock fallback —
        ``data_quality.MEDIA_CLOCK_LAP_ERROR``, measured on the bundled GPS5 clips), and a
        low-DOP trace renders authoritative laps with no in-app cue today.
        ``timing_quality.degraded`` is what the data-quality banner + the lap-table de-emphasis
        read; a normal GPS9, clean-fix recording reports not-degraded so the UI is unchanged.
        getattr-guarded (defaults to high quality) for the bare-Session (no-__init__) test path —
        see ``_ref``.

        THE LAPS VOTE TOO: the loader's verdict is handed the share of valid laps wearing the GPS
        dropout ⚠ (`data_quality.TimingQuality.with_lap_dropouts`), because holes at the line can
        leave most laps ⚠ while the rejected-fix share stays under its concern line. Laps
        timed across a missing chapter wear a ⚠ for another reason and do not vote. Memoized on
        the loader's verdict object and cleared on re-segment; a bare Session has no laps to ask."""
        base = getattr(self, "_timing_quality", None) or data_quality.TimingQuality()
        memo = getattr(self, "_judged_quality", None)
        if memo is not None and memo[0] is base:
            return memo[1]
        judged = base
        if hasattr(getattr(self, "laps", None), "track_columns"):
            gap = self.chapter_gap_notes()
            where = [data_quality.dropout_kinds_of(self, i)
                     for i in self.dropout_lap_ids() if i not in gap]
            judged = base.with_lap_dropouts(
                len(where), len(self.valid_lap_ids()),
                at_line=sum(DROPOUT_AT_LINE in k for k in where),
                inside=sum(DROPOUT_IN_LAP in k for k in where))
        self._judged_quality = (base, judged)
        return judged

    # ----------------------------------------------------------- timing lines
    @property
    def start_line(self) -> Seg:
        return Seg.from_pacer(self.laps.sectors.start_line)

    @property
    def sector_lines(self) -> list[Seg]:
        return [Seg.from_pacer(s) for s in self.laps.sectors.sector_lines]

    def set_timing_lines(self, start: Seg, sectors: list[Seg],
                         user_confirm: bool = True) -> None:
        """Re-segment on new timing lines. `user_confirm=True` (the default) marks the timing
        user-confirmed → Verified; `False` leaves the flag as it was (it never un-confirms). The
        map's edits pass True only when the start line MOVED (`CentralView._on_lines`: a sector
        edit is not the start line's confirmation, QA r4 CODE-1); the sidecar-restore + revert
        paths pass False so they don't fabricate a confirmation the user never made (that's
        decided from the persisted flag in `apply_timing_lines_latlon`)."""
        if user_confirm:
            self._timing_user_confirmed = True
        # the same start line segments the same laps: only the sector lines moved. No start line
        # known yet (a Laps without sectors, or a stub of one) → not the same: refit as before.
        old = getattr(getattr(self.laps, "sectors", None), "start_line", None)
        same_laps = old is not None and start == Seg.from_pacer(old)
        self.laps.sectors = pacer.Sectors(
            start_line=start.to_pacer(),
            sector_lines=[s.to_pacer() for s in sectors],
        )
        self.laps.update()
        # The GPS verdict is judged over the timed laps, and the line just moved their ends.
        quality = getattr(self, "_timing_quality", None) or data_quality.TimingQuality()
        if quality._census is not None:
            self._timing_quality = quality.over_laps(timed_window(self.laps))
        self._judged_quality = None   # …and the laps' own vote (`timing_quality`) is re-cast
        self._cols_cache.clear()
        self._dist_cache.clear()
        self._xyt_cache.clear()
        # keyed on the columns just dropped, so it could only miss; cleared to free their arrays
        self._dropout_kinds_memo = {}
        self._render_cache.invalidate()  # per-lap draw segments (MAP RENDERING ONLY)
        # The single re-segmentation point: every memoized "real lap" set + the timeline's lap-window
        # table is now stale (lap ids / times shifted), so drop them. They lazily recompute on next
        # access.
        self._valid_cache = None
        self._holed_timeline = None   # the strip's holes are the laps' dropout spans
        self._excluded_cache = None
        self._excluded_reasons_cache = None
        self._best_cache = _UNSET
        # The session-wide collapsed-line set is a function of the lines AND the valid-lap set —
        # both just changed.
        self._sector_collapse_cache = None
        self._drop_ideal_cache()  # the ideal envelope is a min over the (now-shifted) lap arrays
        self.timeline.invalidate()
        # The corner model + driving channels are derived from / projected through the
        # segmentation — stale with the rest. Each service owns its caches and clears exactly
        # them via invalidate() (the corner basis + per-lap stats + session bests; the per-lap
        # brake/coast/grip — the driving thresholds depend only on the unchanged g series so
        # they survive), replacing the ~7 hand-cleared cache slots this block used to enumerate.
        self.corners.invalidate(keep_geometry=same_laps)
        self.driving.invalidate()
        self.stats.invalidate()

    # ------------------------------------------ timing-line persistence (sidecar glue)
    # The sidecar (studio/sidecar.py, pacer-free) stores the user's timing lines as ABSOLUTE
    # (lat, lon) endpoints, because the LOCAL frame's origin is the cleaned-trace bbox centre
    # (see load()) and shifts between loads — persisted local metres would drift. These two
    # helpers own the lat/lon <-> local conversion via the bound CoordinateSystem, so the
    # sidecar module (and app.py) never touch pacer.

    def timing_lines_latlon(self) -> tuple[list, list]:
        """The current start + sector lines as absolute (lat, lon) endpoint pairs — the
        sidecar's persisted form: ``(start, sectors)`` where each line is
        ``[[lat, lon], [lat, lon]]``. Endpoints map through ``cs.global_`` at z=0 (the
        timing lines are 2D in the local plane; altitude is irrelevant to a crossing)."""
        def line(seg: Seg) -> list:
            out = []
            for x, y in ((seg.x1, seg.y1), (seg.x2, seg.y2)):
                g = self.cs.global_(pacer.Vec3f(float(x), float(y), 0.0))
                out.append([float(g.lat), float(g.lon)])
            return out
        return line(self.start_line), [line(s) for s in self.sector_lines]

    def apply_timing_lines_latlon(self, start, sectors, confirmed: bool = True) -> bool:
        """Apply persisted absolute-lat/lon timing lines (the sidecar's form): convert each
        endpoint to local metres via ``cs.local`` and re-segment through set_timing_lines.

        `confirmed` (the sidecar's user-confirmation marker) is restored onto the session on
        success, so a recording whose start line the user once dragged stays VERIFIED across
        reloads (no purple-suppression / banner on a track they already fixed). A legacy sidecar
        with no marker is treated as confirmed (it could only have been written by a user edit).

        REVERT GUARD: if the new segmentation yields NO valid laps — a corrupt sidecar, or
        one written for a different recording/track whose lines never cross this trace —
        the previous (auto-fitted) lines are restored and False is returned, so a bad
        sidecar can never silently destroy the session's lap segmentation."""
        prev_start, prev_sectors = self.start_line, self.sector_lines

        def seg(pair) -> Seg:
            (a_lat, a_lon), (b_lat, b_lon) = pair
            a = self.cs.local(pacer.GPSSample(lat=float(a_lat), lon=float(a_lon), altitude=0))
            b = self.cs.local(pacer.GPSSample(lat=float(b_lat), lon=float(b_lon), altitude=0))
            return Seg(float(a[0]), float(a[1]), float(b[0]), float(b[1]))

        # user_confirm=False here: the confirmation is decided by the persisted `confirmed`
        # marker (below), not by the act of restoring — restoring isn't a fresh user edit.
        self.set_timing_lines(seg(start), [seg(s) for s in sectors], user_confirm=False)
        if self.valid_lap_ids():
            self._timing_user_confirmed = bool(confirmed)
            return True
        self.set_timing_lines(prev_start, prev_sectors, user_confirm=False)
        return False

    def own_sidecar_path(self) -> str | None:
        """The sidecar path for the recording THIS session was loaded from, or None when the
        session has no on-disk provenance (the synthetic doubles the tests build, and the dev
        gate's anonymised stand-in). Resolved from the FIRST chapter, which is exactly the naming
        rule `sidecar.sidecar_path` applies, so a chaptered session and a single-chapter open of
        any one of its chapters resolve to the same file.

        Ordered, unlike `_source_paths()` (a set): the sidecar belongs to the first chapter, so
        the two can't share one accessor. Best-effort — a path that can't be resolved (an
        unreadable folder, a name `discover_siblings` refuses) has no saved lines, and a session
        that can't name its own recording must never GUESS at one."""
        first = self._first_recording_path()
        if not first:
            return None
        try:
            return sidecar.sidecar_path(first)
        except Exception:  # noqa: BLE001 — an unresolvable path simply has no saved lines
            return None

    def _first_recording_path(self) -> str | None:
        """The first chapter's path (or the lone video's), None with no on-disk provenance."""
        chapter_map = getattr(self, "chapters", None)
        chapter_paths = getattr(chapter_map, "chapters", None) if chapter_map is not None else None
        return chapter_paths[0].path if chapter_paths else getattr(self, "video_path", None)

    def _opened_demo(self) -> bool:
        """`demo.is_demo` asked of this session's first recording — the one predicate, as
        `restore_saved_timing_lines` asks it — for the two readings of its clock that would
        name a day or a time of day the synthetic demo never had (`session_date`, the stats'
        start/end clock)."""
        first = self._first_recording_path()
        return isinstance(first, str) and bool(first) and demo.is_demo([first])

    def _stats_wall_clock_ms(self) -> tuple[int, int]:
        """`_wall_clock_ms` for the stats service: the no-wall-clock (0, 0) on the synthetic demo,
        whose first fix is stamped with `make_demo`'s constant, so "on track 11:00–11:12" named a
        time of day nobody drove. Its durations are untouched (they read the trace's own clock)."""
        return (0, 0) if self._opened_demo() else self._wall_clock_ms()

    def restore_saved_timing_lines(self, path: str | None = None) -> bool | str | None:
        """Apply the start/sector lines the user SAVED for this recording — the one restore seam.

        FOUR answers, because there are four states and three of them used to be one:
          * ``None`` — nothing to restore: no provenance, or no sidecar on disk. Correctly silent;
          * ``True`` — the saved lines were applied;
          * ``False`` — `apply_timing_lines_latlon`'s revert guard rejected them (the segmentation
            is left exactly as the loader fitted it);
          * ``sidecar.UNREADABLE`` — a sidecar IS there and could not be used (damaged, wrong
            version, structurally invalid). This one was folded into `None`, so a corrupt sidecar
            discarded the user's hand-placed start/finish line and every surface went on to behave
            as if they had never placed one (QA D2-04). The caller surfaces it; the session's own
            behaviour is unchanged — the loader's fitted lines still stand, which is the only safe
            thing to do with lines that cannot be read.

        WHY THIS IS A SEAM AND NOT AN INLINE BLOCK IN app.py: the two calls it wraps used to live
        only in `StudioWindow._on_session_loaded`, so a recording opened in a window was segmented
        by the line the user confirmed while the SAME recording pulled in as a cross-recording
        reference was segmented by the loader's auto-fitted guess — 0.27x the lap length on the
        owner's own pair, which `_lap_length_refusal` then (correctly) refused, advising the user
        to drag a line they had already dragged (QA W9-01). One seam, both callers: the primary
        open passes the path it already resolved; `set_reference_session` calls it with no
        argument, so a reference restores its own.

        THE SYNTHETIC DEMO HAS NO SAVED LINES (`demo.is_demo`): it opens on the built-in circuit's
        line every time, which is what its debrief's "nothing is saved" promises and what makes its
        published numbers reproducible. A sidecar an earlier version wrote beside the demo's cache
        is ignored here — never read, never removed (it is a file on the user's disk)."""
        first = self._first_recording_path()
        if isinstance(first, str) and first and demo.is_demo([first]):
            return None
        if path is None:
            path = self.own_sidecar_path()
        if path is None:
            return None
        try:
            data = sidecar.load(path)
        except sidecar.SidecarUnreadable as exc:
            # Reported, never fatal: a damaged sidecar must not stop a recording from opening.
            _log.warning("timing-line sidecar unreadable: %s", exc)
            return sidecar.UNREADABLE
        if data is None:
            return None
        return self.apply_timing_lines_latlon(data["start"], data["sectors"],
                                              confirmed=data["confirmed"])

    def restore_timing_lines_if(self, path: str, accept) -> bool:
        """`restore_saved_timing_lines(path)`, kept only when `accept(self)` says the result is the
        recording the lines were saved for; otherwise the lines and the confirmation flag go back
        exactly as they were, by the revert guard's own re-segmentation (`apply_timing_lines_latlon`).
        True only when the lines were applied and kept. For lines carried from another folder
        (`StudioWindow._carry_lines_over`), which must prove whose they are after applying them."""
        start, sectors, confirmed = self.start_line, list(self.sector_lines), \
            self.timing_user_confirmed
        if self.restore_saved_timing_lines(path) is not True:
            return False
        if accept(self):
            return True
        self.set_timing_lines(start, sectors, user_confirm=False)
        self._timing_user_confirmed = confirmed
        return False

    # ------------------------------------------ the loader's placement (revert + track trust)
    # How far (m, at EITHER endpoint) a start line may sit from a reference line and still count as
    # THE SAME line. Sized well above the ~µm wobble of a local->lat/lon->local round trip and well
    # below a deliberate nudge (the smallest drag in the QA evidence moved 5 m); at 100 km/h a 1 m
    # start-line error is ~36 ms of lap time, which is the scale at which "same line" stops being
    # true anyway.
    _LINE_MATCH_TOL_M = 1.0

    def _record_fitted_lines(self) -> None:
        """Capture the lines currently in place as the LOADER'S placement (and, on a detected
        track, as the geometry that track vouches for). Called once by ``Session.load``, before any
        sidecar is restored over them. Best-effort: a degenerate load (empty coordinate system, no
        trace) just leaves both None, which disables every surface gated on them."""
        try:
            lines = self.timing_lines_latlon()
        except Exception:  # noqa: BLE001 — a session that can't express its own lines has none
            return
        self._fitted_lines = lines
        self._track_lines = lines if self.track_name is not None else None

    def adopt_track(self, name: str) -> None:
        """Attach this session to the named track AND record that the CURRENT lines are the ones
        that track vouches for — File ▸ Save as track… promotes exactly these lines into the
        database, so they are what the name now certifies (see ``timing_verified``). The single
        writer of ``track_name`` outside the loader: a bare assignment would leave the name
        certifying whatever geometry happened to be recorded before it."""
        self.track_name = name
        self._track_lines = self.timing_lines_latlon()

    def _start_line_matches(self, ref_start) -> bool:
        """Whether the start line in use IS the line given as a (lat, lon) endpoint pair — both
        endpoints within ``_LINE_MATCH_TOL_M``. The reference is converted into the session's own
        local metres (the comparison a user would make on the map), so the two sides can't disagree
        through the lat/lon round trip. A geometry failure answers True: it means we could not
        compare, and inventing a demotion from a broken conversion is worse than the name-only
        trust this replaces."""
        try:
            seg = self.start_line
            ends = []
            for lat, lon in ref_start:
                v = self.cs.local(pacer.GPSSample(lat=float(lat), lon=float(lon), altitude=0))
                ends.append((float(v[0]), float(v[1])))
            (ax, ay), (bx, by) = ends
        except Exception:  # noqa: BLE001 — see the docstring: uncomparable is not disproven
            return True
        tol = self._LINE_MATCH_TOL_M
        return (math.hypot(seg.x1 - ax, seg.y1 - ay) <= tol
                and math.hypot(seg.x2 - bx, seg.y2 - by) <= tol)

    def timing_matches_fitted(self) -> bool:
        """True when the start/finish line in use is still the one the loader placed (so a revert
        would change nothing). True as well when there is no recorded placement to compare with."""
        fitted = getattr(self, "_fitted_lines", None)
        return True if fitted is None else self._start_line_matches(fitted[0])

    def can_revert_timing(self) -> bool:
        """True iff reverting the start/finish line to the loader's placement would actually move
        it — the enablement of Edit ▸ Revert start/finish line (never offer a no-op)."""
        return getattr(self, "_fitted_lines", None) is not None and not self.timing_matches_fitted()

    def revert_timing_to_fitted(self) -> bool:
        """Put the start/finish line back where the loader placed it — the auto-fitted heuristic
        line on an unknown track, the detected track's own line on a known one.

        This is the STANDING way back from a bad edit, and the reason it exists is that the undo
        stack is per-Session: re-opening the recording built a new Session, `can_undo_timing()` went
        False, and a sweep of all 45 actions and 27 buttons in the window found nothing else that
        offered the auto-fitted line back (QA W3-01) — while the mis-dragged line had already been
        written to the sidecar and moved the session best by 4.2%. The loader recomputes this
        placement on every load, so unlike the history it cannot expire.

        Restores the start line ONLY: hand-placed sector lines are left exactly where they are (the
        map's own "Reset sectors" owns those, and its tooltip already promises the start/finish line
        is not affected). Applied with ``confirmed=False`` — an auto-fitted line the user has not
        re-confirmed is Provisional again, caveats and all, which is the state the loader itself
        would have produced.

        Pushed onto the undo history first, so ⌘Z takes the reverted line back. Returns False when
        there is nothing to revert to, when the line is already there, or when the replay is refused
        by ``apply_timing_lines_latlon``'s revert guard — in which case the phantom history entry is
        popped, because the revert the user asked for never happened."""
        # The `is None` half never decides anything (can_revert_timing is False without a fitted
        # line); it is there so the checker sees the subscript below is safe.
        if not self.can_revert_timing() or self._fitted_lines is None:
            return False
        start = self._fitted_lines[0]              # the loader's start line…
        sectors = self.timing_lines_latlon()[1]    # …under the user's own sector lines
        self.push_timing_history()
        if not self.apply_timing_lines_latlon(start, sectors, confirmed=False):
            self._timing_history().pop()
            return False
        return True

    # ------------------------------------------ timing-line undo (edit history)
    # A bounded per-session stack of PRIOR timing-line states, captured just BEFORE each user
    # edit (the map drag re-segments AND overwrites the sidecar with no confirm; dragging the
    # start line slightly wrong would otherwise silently destroy the good timing + PB baseline).
    # Each state is a (start_latlon, sectors_latlon, confirmed) snapshot in the SAME load-invariant
    # (lat, lon) form the sidecar persists, so a restore replays through apply_timing_lines_latlon
    # — the same re-segment/apply path a fresh edit or a sidecar restore takes (no bespoke
    # re-segmentation, and the PB/session-best baseline recomputes for free from the restored lines).
    _UNDO_DEPTH = 32  # plenty for a hand-tuning session; bounds the stack so it can't grow forever

    def _timing_history(self) -> list:
        """The undo stack (lazily created — getattr-guarded for the bare-Session no-__init__ path)."""
        hist = getattr(self, "_timing_undo", None)
        if hist is None:
            hist = []
            self._timing_undo = hist
        return hist

    def push_timing_history(self) -> None:
        """Snapshot the CURRENT timing lines onto the undo stack — call BEFORE applying a user
        edit, so Undo can restore exactly what was on screen before the drag. Stored as the
        sidecar's load-invariant (start_latlon, sectors_latlon, confirmed) triple. Bounded to
        ``_UNDO_DEPTH`` (oldest dropped)."""
        start, sectors = self.timing_lines_latlon()
        hist = self._timing_history()
        hist.append((start, sectors, self.timing_user_confirmed))
        if len(hist) > self._UNDO_DEPTH:
            del hist[0]

    def can_undo_timing(self) -> bool:
        """True iff there's a prior timing-line state to undo (the Edit ▸ Undo enablement)."""
        return bool(self._timing_history())

    def adopt_timing_history(self, other: Session) -> None:
        """Take over another Session's undo history — the app calls this when a load re-opens the
        SAME recording, so ⌘Z still reaches the line that was on screen before the edit.

        The stack used to die with the Session: File ▸ Open on the recording you had just mis-dragged
        built a new Session, and the one control that could undo the mistake greyed out while the
        mis-dragged line was already in the sidecar (QA W3-01). Snapshots are stored in the
        load-invariant (lat, lon) form precisely so they outlive the load that made them; each one
        still replays through ``apply_timing_lines_latlon``'s revert guard, so a snapshot that no
        longer crosses this trace is refused rather than applied. Copied (never aliased), and only
        onto a session that has no history of its own, so this can't smuggle one recording's edits
        onto another's stack."""
        if self._timing_history():
            return
        hist = getattr(other, "_timing_undo", None)
        if hist:
            self._timing_undo = list(hist)

    def undo_timing_lines(self) -> bool:
        """Restore the most recent snapshot pushed by ``push_timing_history`` — PEEK it and replay
        it through ``apply_timing_lines_latlon`` (the same re-segment/apply path a live edit takes,
        so the segmentation + PB/session-best baseline recompute identically, and a restored
        previously-confirmed state stays confirmed). Returns True if a state was restored, False
        when the stack is empty (Undo is then a no-op). The restore itself is NOT re-pushed, so
        repeated Undo walks back through the history one edit at a time.

        REVERT-GUARD SEAM: ``apply_timing_lines_latlon`` can REJECT a replay (returns False) when
        the restored lines yield no valid laps — a corrupt snapshot, or one that no longer crosses
        the trace. In that case the snapshot must NOT be consumed and nothing is persisted: the
        session is left on its prior good state and Undo stays available, so a bad replay can never
        pop the history AND re-save a broken segmentation. The pop therefore happens ONLY on a
        successful, guard-accepted restore."""
        hist = self._timing_history()
        if not hist:
            return False
        start, sectors, confirmed = hist[-1]  # peek — don't consume until the replay is accepted
        if not self.apply_timing_lines_latlon(start, sectors, confirmed=confirmed):
            # The revert guard rejected the restore (it already left the session on its prior good
            # lines). Keep the snapshot so Undo stays available and the caller doesn't re-persist.
            return False
        hist.pop()
        return True

    def track_location(self) -> tuple[tuple[float, float], tuple[float, float, float, float]]:
        """The recording's GPS detection anchor for the track database: ``(centroid, bbox)``
        where ``centroid`` is ``(lat, lon)`` and ``bbox`` is ``(min_lat, min_lon, max_lat,
        max_lon)``. The centroid is the trace bbox CENTRE — exactly the anchor ``load`` detects
        on (``min_max`` returns lon/lat Points: x=lon, y=lat) — so a track saved from one
        recording auto-detects on the next at the same circuit."""
        mn, mx = self.laps.min_max()
        centroid = ((mn.y + mx.y) / 2, (mn.x + mx.x) / 2)
        bbox = (float(mn.y), float(mn.x), float(mx.y), float(mx.x))
        return centroid, bbox

    def _sector_seg_at(self, frac: float) -> Seg:
        """A line perpendicular to the track at `frac` of the way round the lap.

        The fraction is taken along a single representative lap's trace (the best lap), not the
        full multi-lap trace: a fraction of the full trace lands on an arbitrary lap, so two
        suggestions could still map to the same per-lap distance. ±15 m (not ±5) so the line
        reliably registers a crossing every lap — a too-short line gets stepped over, fusing
        sub-sectors and making split times exceed the lap time. Draggable to adjust."""
        best = self.best_lap_id()
        xy = None
        if best is not None:
            xs, ys = self.lap_trace_xy(best)
            if len(xs) >= 4:
                xy = (np.asarray(xs), np.asarray(ys))
        if xy is None:  # no valid lap yet — fall back to the full trace
            if len(self.tx) < 4:
                return Seg(0, 0, 0, 0)
            xy = (self.tx, self.ty)
        xs, ys = xy
        n = len(xs)
        i = min(int(n * frac), n - 2)
        j = min(i + 5, n - 1)
        dx, dy = xs[j] - xs[i], ys[j] - ys[i]
        length = math.hypot(dx, dy) or 1.0
        nx, ny = -dy / length, dx / length
        cx, cy = xs[i], ys[i]
        return Seg(cx - nx * 15, cy - ny * 15, cx + nx * 15, cy + ny * 15)

    def suggest_sectors(self, count: int) -> list[Seg]:
        """`count` sector lines that EVENLY subdivide the lap: the k-th (1-based) sits at
        k/(count+1) of the way round, so the lap becomes count+1 sub-sectors of equal DISTANCE
        (1 line → 1/2; 2 → 1/3, 2/3; 3 → 1/4, 2/4, 3/4).

        This is the whole SET at once, which is the only way to place evenly-spaced lines:
        appending one line at a time (`suggest_sector`) cannot re-space the lines already there,
        so a caller that wants even sectors must replace its whole suggested set with this."""
        if count < 1:
            return []
        return [self._sector_seg_at(k / (count + 1)) for k in range(1, count + 1)]

    def suggest_sector(self, existing: int = 0) -> Seg:
        """ONE more line to APPEND to `existing` lines already placed, at a DISTINCT fraction of
        the way round — fraction (existing+1)/(existing+2), i.e. 1/2, then 2/3, 3/4, … — so it
        never collides with an earlier suggestion (which would collapse a split to 0). Identical
        to `suggest_sectors(existing + 1)[-1]`.

        It does NOT subdivide the lap evenly for existing > 0, and cannot: each call only
        bisects what is LEFT after the previous lines, so three appends give sub-sectors of
        ~50 / 17 / 8 / 25 % rather than four quarters. A caller that wants even sectors must
        re-space the whole set through `suggest_sectors(n)`."""
        return self._sector_seg_at((existing + 1) / (existing + 2))

    # ------------------------------------------------------------- lap access
    def _lap_columns(self, lap_id: int) -> LapColumns:
        """Cached per-lap (times, xs, ys, full_speed_mps, cum_distances) numpy arrays, fetched in
        a SINGLE pacer.Laps.lap_columns crossing: local metres + TELEMETRY (GPS9 true-clock)
        seconds + raw 3D speed (m/s) + the lap's gap-aware odometer, all index-aligned and the
        SAME length (the materialized lap: interpolated start crossing + interior points +
        interpolated finish). Cleared on re-segment.

        THE TIMES ARE NOT MEDIA SECONDS, though this docstring and `pacer/laps/laps.hpp` both
        said so until they were measured. They are `studio/load.py`'s GPS9 true-clock axis,
        handed to the C++ core verbatim and handed back unchanged — verified bit-exact against
        `Session.tt` for all 26,486 (0060) and 45,313 (0062) interior lap-column samples. The
        media clock runs +26.7 / +27.1 ppm faster, so the same instant is numbered up to 0.097 s
        and 0.167 s apart on the two axes. Crossing to the media axis takes one of TWO maps, and
        which one depends on what the time is for (`media_clock.py`, "WHICH MAP")."""
        cols = self._cols_cache.get(lap_id)
        if cols is None:
            c = self.laps.lap_columns(lap_id)
            cols = (np.asarray(c.times), np.asarray(c.xs), np.asarray(c.ys),
                    np.asarray(c.full_speed), np.asarray(c.cum_distances))
            self._cols_cache[lap_id] = cols
        return cols

    def lap_count(self) -> int:
        return self.laps.laps_count()

    def lap_time(self, lap_id: int) -> float:
        """Lap time (seconds) for a lap id — thin pacer-free accessor so view modules
        (lap_table, app) read lap times through Session, not the pacer binding directly."""
        return self.laps.lap_time(lap_id)

    def sector_count(self) -> int:
        """Number of sector lines on the laps (0 by default). Thin pacer-free accessor so
        view modules read the sector count through Session, not the pacer binding."""
        return self.laps.sector_count()

    def point_count(self) -> int:
        """Total GPS point count across the recording. Thin pacer-free accessor used by the
        app's startup log so it needn't reach into the pacer binding."""
        return self.laps.point_count()

    def valid_lap_ids(self) -> list[int]:
        """Real laps only. A fixed threshold is too crude (short double-crossings of the
        start line pass it and pollute the 'best' lap), so accept laps whose time is within
        a band around the MEDIAN lap time — this adapts to any track length — whose distance is
        within a tighter band around the median distance, and which contain no stop (a lap the
        kart stood still on passes BOTH bands: a stop adds time without adding distance, and the
        time band's top end has ~41 s of headroom over a kart lap. See _signal.MAX_STOPPED_S).

        Memoized — the 30 Hz tick (lap_at_time, the highlights, delta) hits this many times per
        frame and the result only changes on re-segmentation (cleared in set_timing_lines). The
        gate+median+band filter itself is single-sourced in `_signal._band_lap_ids` (shared with
        load.py's load-time `_band_lap_count`)."""
        if self._valid_cache is not None:
            return self._valid_cache
        self._valid_cache = _band_lap_ids(self.laps)
        return self._valid_cache

    def _best_candidate_ids(self) -> list[int]:
        """Delegates to the bests service (studio/bests.py) — kept as a thin Session forwarder
        for the ~call sites that read it through Session. See Bests.best_candidate_ids."""
        return self.bests.best_candidate_ids()

    def best_lap_id(self) -> int | None:
        """Delegates to the bests service (studio/bests.py). Kept as a thin Session forwarder so
        the ~41 call sites (and the tests that monkey-patch `s.best_lap_id`) keep working. The
        memo lives in Session._best_cache, which the service reads/writes through injected
        accessors. See Bests.best_lap_id."""
        return self.bests.best_lap_id()

    def best_lap_total_distance(self) -> float | None:
        """The LOCAL best lap's total odometer distance (metres), or None. The distance-mode chart
        x-axis is scaled by `active_baseline_total_distance()` (the reference total when loaded),
        not this; this stays the local-best value for callers that want the best lap's length."""
        best = self.best_lap_id()
        if best is None:
            return None
        td = self._lap_time_dist(best)
        if td is None:
            return None
        return float(td[1][-1])

    def active_baseline_total_distance(self) -> float | None:
        """Total odometer distance (m) of the ACTIVE Δ baseline: the cross-recording reference's
        total when loaded (F7), else the local best lap's. Single source for the distance-mode
        x-axis basis (x = s × total), shared by delta()'s x-grid AND the cursor mappers
        (media_time_at_plot_x / plot_x_at_media_time) so the scrub cursor stays on its curve when
        reference and local-best totals differ (D12). Dormant => `best_lap_total_distance()`."""
        ref = self._ref
        if ref is not None:
            dist = ref.dist
            return float(dist[-1]) if len(dist) >= 1 else None
        baseline = self.baseline_curve()  # the local best lap's curve (ref handled above)
        return baseline.total if baseline is not None else None

    def lap_rows(self) -> list[LapRow]:
        return [self._lap_row(i) for i in self.valid_lap_ids()]

    def _lap_row(self, i: int) -> LapRow:
        """One LapRow (idx/time/dist/entry) for a lap id — the row shape both the valid-lap table
        and the excluded-lap strip render, so they format identically."""
        return {
            "idx": i,
            "time": self.laps.lap_time(i),
            "dist": self.laps.get_lap_distance(i),
            "entry": self.laps.lap_entry_speed(i) * 3.6,
        }

    def excluded_lap_ids(self) -> list[int]:
        """Substantial laps LEFT OUT of `valid_lap_ids` — a piece of a lap that does not end where
        it started, a mis-segmented short/long lap, an out-lap, an in-lap, or a lap the kart STOPPED
        on. They cleared the coarse sample/time gate (so they look like laps the driver ran, not a
        brief sliver) but fail the closure test, sit off the session median, or carry a stationary
        stretch of `_signal.MAX_STOPPED_S` or more, so they feed NO time / best / coaching / map
        value. Surfaced by the lap panel so a dropped lap isn't invisible. Memoized like
        `valid_lap_ids`, cleared on re-segmentation, and filled TOGETHER with
        `excluded_lap_reasons` from one pass; single-sourced in `_signal._excluded_laps`."""
        if self._excluded_cache is not None:
            return self._excluded_cache
        self._excluded_cache, self._excluded_reasons_cache = _excluded_laps(self.laps)
        return self._excluded_cache

    def excluded_lap_reasons(self) -> dict[int, str]:
        """WHY each lap in `excluded_lap_ids` was left out: ``{lap_id: reason}`` with one of
        `_signal.EXCLUDED_OPEN` (it does not end where it started — a piece cut by a start line
        that reaches a second stretch of track), `EXCLUDED_BAND` (its time or distance is off the
        session median) or `EXCLUDED_STOPPED` (it contains a stop). The ⊘ surfaces name it, so an
        excluded lap is shown WITH its reason.

        The two memos are filled together by `excluded_lap_ids`. A list that is ALREADY there with
        no reasons beside it was seeded by a test double (`tests/_synthetic.bare_session`, the
        real-Qt stand-ins), whose `laps`, if it has one, is not a segmentation to classify — so it
        answers {} rather than reaching for state the double never had."""
        cache = getattr(self, "_excluded_reasons_cache", None)
        if cache is not None:
            return cache
        if getattr(self, "_excluded_cache", None) is not None or getattr(self, "laps", None) is None:
            return {}
        self.excluded_lap_ids()
        return self._excluded_reasons_cache or {}

    def lap_closure(self, lap_id: int) -> tuple[float, float]:
        """``(gap_m, turn_deg)`` for a lap: how far its finish crossing lies from its start crossing,
        and how far its direction of travel turned between them — the two numbers the closure test
        (`_signal.MAX_LAP_GAP_M` / `MAX_LAP_TURN_DEG`) reads, off the same cached columns."""
        _t, xs, ys, _v, _c = self._lap_columns(lap_id)
        return _lap_closure(xs, ys)

    def excluded_lap_rows(self) -> list[ExcludedLapRow]:
        """`LapRow` dicts (idx/time/dist/entry) for `excluded_lap_ids` — same shape as `lap_rows`
        so the lap panel formats an excluded lap with the same helper, just demoted + flagged —
        plus ``why``: the reason in words (`_signal.exclusion_detail`), with the measured gap for a
        lap that does not end where it started."""
        reasons = self.excluded_lap_reasons()
        rows: list[ExcludedLapRow] = []
        for i in self.excluded_lap_ids():
            row: ExcludedLapRow = {**self._lap_row(i)}
            why = self._exclusion_why(i, reasons.get(i))
            if why is not None:
                row["why"] = why
            rows.append(row)
        return rows

    def _exclusion_why(self, lap_id: int, reason: str | None) -> str | None:
        """One excluded lap's reason in words — the ONE phrasing the ⊘ strip and the auto mark both
        print. The gap is measured only for an open lap, the one reason that quotes it."""
        if reason is None:
            return None
        if reason == EXCLUDED_OPEN:
            return exclusion_detail(reason, *self.lap_closure(lap_id))
        return exclusion_detail(reason)

    def _lap_point_times(self, lap_id: int) -> np.ndarray:
        """The TELEMETRY (GPS9 true-clock) times of a lap's KEPT GPS points, in order. Cleaned
        samples are already gone, so a large delta between consecutive entries is a real interior
        GPS dropout (not jitter)."""
        return self._lap_columns(lap_id)[0]

    def _missing_fix_steps(self) -> tuple[np.ndarray, np.ndarray, float]:
        """``(t0, t1, period)``: the start and end TELEMETRY time of every step of the kept trace
        long enough to have a fix missing inside it (`_signal.MISSING_FIX_PERIODS` median
        periods), and that median period, over the very fixes the loader smoothed (`_track_times`).
        The trace's own two ENDS are steps too — (-inf, first fix) and (last fix, +inf) — because
        the smoother averages one-sidedly there exactly as at a gap: a recording that starts 0.4 s
        before its first crossing moved that lap +276 ms on the demo circuit. Memoized: moving a
        timing line re-cuts laps, never moves a fix. A bare Session with no pacer trace behind it
        (a seeded test double) has none."""
        memo = getattr(self, "_missing_fix_memo", None)
        if memo is None:
            t = getattr(self, "_track_times_cache", None)
            if t is None and hasattr(getattr(self, "laps", None), "track_columns"):
                t = self._track_times()
            t = np.asarray(() if t is None else t, float)
            dt = np.diff(t)
            period = float(np.median(dt)) if len(dt) else 0.0
            if period > 0:
                hole = dt >= MISSING_FIX_PERIODS * period
                memo = (np.concatenate([[-np.inf], t[:-1][hole], t[-1:]]),
                        np.concatenate([t[:1], t[1:][hole], [np.inf]]), period)
            else:
                memo = (np.empty(0), np.empty(0), 0.0)
            self._missing_fix_memo = memo
        return memo

    def lap_dropout_kinds(self, lap_id: int) -> list[tuple[float, float, str]]:
        """The ``(t0, t1, kind)`` TELEMETRY spans that make a lap a GPS-dropout lap, in time order:
        `DROPOUT_IN_LAP` for every INTERIOR gap of its kept points longer than gapfill.GAP_TIME_S
        (0.35 s, the gap-aware draw logic's threshold), and `DROPOUT_AT_LINE` for what the
        time-aware smoother cannot close at its start or finish crossing (`_signal.LINE_HOLE_PERIODS`):
        two or more fixes missing in a row within `_signal.LINE_HOLE_REACH_FIXES` periods of it, or
        the trace's first or last fix within the smoother's reach (`_signal.SMOOTH_REACH_FIXES`
        periods), where it still averages one-sidedly. A single missing fix, or a longer hole further
        from the line, no longer counts: the smoother times that lap within a few ms of its
        clean-trace time. A span at a trace end runs to the smoother's reach: the part of the window
        with no fix in it. A gap that is both is `DROPOUT_IN_LAP`. The ONE detector behind
        `lap_has_dropout`, the dropout marks (`auto_marks`) and `lap_has_gap_inside`.

        Memoized per lap on the IDENTITY of its two inputs — the lap's point-times array and the
        missing-fix steps — so whatever replaces either (a re-segment refetching the columns, a
        test seeding `_cols_cache` or stubbing `_lap_point_times`) is a miss, never a stale hit. It
        was asked ~400 times per open for the same few laps (`lap_out_of_bests`, the consistency
        lap set, the Stats page's tiles): ~20 ms of a window build and ~25 ms of a Stats render,
        measured 2026-12-13 on the demo recording."""
        times = self._lap_point_times(lap_id)
        steps = self._missing_fix_steps()
        memo = getattr(self, "_dropout_kinds_memo", None)
        if memo is None:   # a bare Session (Session.__new__) has no slot until its first ask
            memo = self._dropout_kinds_memo = {}
        hit = memo.get(lap_id)
        if hit is not None and hit[0] is times and hit[1] is steps:
            return list(hit[2])
        out = self._dropout_kinds_of(times, steps)
        # The inputs are held, not their ids: an id can be reused once its object is freed.
        memo[lap_id] = (times, steps, tuple(out))
        return out

    def _dropout_kinds_of(self, times, steps) -> list[tuple[float, float, str]]:
        """`lap_dropout_kinds`' computation over one lap's point `times` and `_missing_fix_steps`."""
        kinds: dict[tuple[float, float], str] = {}
        t0, t1, period = steps
        if len(t0) and len(times) >= 2:
            end = np.isinf(t0) | np.isinf(t1)
            reach = np.where(end, SMOOTH_REACH_FIXES, LINE_HOLE_REACH_FIXES) * period
            closes = ~end & (t1 - t0 < LINE_HOLE_PERIODS * period)   # the smoother times these
            for crossing in (float(times[0]), float(times[-1])):
                near = (t1 > crossing - reach) & (t0 < crossing + reach) & ~closes
                lo = np.where(np.isinf(t0[near]), crossing - reach[near], t0[near])
                hi = np.where(np.isinf(t1[near]), crossing + reach[near], t1[near])
                kinds.update(dict.fromkeys(zip(lo.tolist(), hi.tolist(), strict=True),
                                           DROPOUT_AT_LINE))
        for g in gapfill.find_gaps(times):
            kinds[(float(times[g["i"]]), float(times[g["j"]]))] = DROPOUT_IN_LAP
        return [(a, b, kind) for (a, b), kind in sorted(kinds.items())]

    def lap_dropout_spans(self, lap_id: int) -> list[tuple[float, float]]:
        """The ``(t0, t1)`` spans of `lap_dropout_kinds`, in time order, without their kind."""
        return [(a, b) for a, b, _kind in self.lap_dropout_kinds(lap_id)]

    def lap_has_gap_inside(self, lap_id: int) -> bool:
        """True if the lap's own TRACE is broken: a `DROPOUT_IN_LAP` span, whose draw is a straight
        line across the hole (it jumped 48-86 m on the recordings that set the threshold). A lap
        whose only dropout is a hole at its line (`DROPOUT_AT_LINE`: two or more fixes missing in a
        row within `LINE_HOLE_REACH_FIXES` periods of a crossing) has a whole trace: its time is in
        doubt, not where it drove."""
        return any(kind == DROPOUT_IN_LAP for *_span, kind in self.lap_dropout_kinds(lap_id))

    def lap_has_dropout(self, lap_id: int) -> bool:
        """True if a lap had a GPS dropout that its time can feel (`lap_dropout_spans`): a gap
        inside it, or a hole at its start or finish line that the smoother cannot close (or the
        trace's own end there). Its time / distance / map are less reliable, so it is ⚠ and out
        of the bests. Read-only; alters no analysis value."""
        return bool(self.lap_dropout_spans(lap_id))

    def dropout_lap_ids(self) -> set[int]:
        """The set of VALID lap ids that had a GPS dropout their time can feel (see
        `lap_has_dropout`). The lap table flags these as low-confidence so the user knows the
        timing / distance / map for that lap is less reliable. Pure read-only helper —
        the views stay pacer-free, so they consume this flag via the app."""
        return {lap_id for lap_id in self.valid_lap_ids() if self.lap_has_dropout(lap_id)}

    def off_line_metres(self) -> dict[int, float]:
        """``{lap_id: metres}`` of every VALID lap with a whole trace that left the line the other
        laps drive — its trace held more than `corners.CORRIDOR_MAX_M` from the session's consensus
        line for `corners.CORRIDOR_SUSTAIN_M` (a cut across the infield, or an off) — with how far
        it went. Such a lap stays counted and listed; `lap_out_of_bests` keeps it from winning.

        The consensus is fitted over those laps, against the one whose length is the median (never
        the best lap: which lap is best is what this decides). A lap with a gap INSIDE it
        (`lap_has_gap_inside`) neither votes nor is measured: its gap is a straight line drawn
        across the hole. A lap whose only dropout is a hole beside its line IS measured and
        votes: its trace is whole, and leaving it out let holes at the line empty the vote
        until a cut lap won (wave 22: 11 of 14 laps ⚠, three left to vote, the cut crowned).
        Fewer than `corners.CORRIDOR_MIN_LAPS` measured laps: none. Memoized against the
        `valid_lap_ids` list it was computed from (held by identity), so a re-segment, which
        replaces that list, recomputes without an invalidation of its own."""
        valid = self.valid_lap_ids()
        memo = getattr(self, "_off_line_memo", None)
        if memo is not None and memo[0] is valid:
            return memo[1]
        out: dict[int, float] = {}
        traces = {}
        gap = self.chapter_gap_notes()
        for i in valid:
            # A lap timed across a missing chapter is not measured either: its trace jumps from
            # one chapter's end to a later one's start, a chord no driver drove.
            if self.lap_has_gap_inside(i) or i in gap:
                continue
            _t, xs, ys, _v, cum = self._lap_columns(i)
            if len(cum) >= 2 and float(cum[-1]) > 0:
                traces[int(i)] = (xs, ys, cum)
        if len(traces) >= corners_alg.CORRIDOR_MIN_LAPS:
            ref = sorted(traces, key=lambda i: float(traces[i][2][-1]))[len(traces) // 2]
            got = corners_alg.corridor_residuals(traces[ref], traces)
            if got is not None:
                step, resid = got
                k = math.ceil(corners_alg.CORRIDOR_SUSTAIN_M / step)
                held = {i: corners_alg.sustained_max(r, k) for i, r in resid.items()}
                out = {i: m for i, m in held.items() if m > corners_alg.CORRIDOR_MAX_M}
                # No clear majority on one line, no line to leave (CORRIDOR_MAX_SHARE).
                if len(out) >= corners_alg.CORRIDOR_MAX_SHARE * len(traces):
                    out = {}
        self._off_line_memo = (valid, out)
        return out

    def off_line_notes(self) -> dict[int, str]:
        """``{lap_id: why}`` for each lap off the line — the sentence the lap table's ⚠ hover says.
        True of a cut and of an off alike: it says where the lap went, not why."""
        return {i: f"Lap {lap_label(i)} left the line your other laps drive by {m:.0f} m, so it is "
                   "kept out of the bests." for i, m in self.off_line_metres().items()}

    def chapter_gap_notes(self) -> dict[int, str]:
        """``{lap_id: why}`` for every VALID lap timed across a missing chapter — the chained
        chapters jump from one to a later one (`chapters.gap_joins`: GX01 + GX03 with GX02 not
        there), and a lap holding that join is short by the chapter that is not in it.

        THE GPS DROPOUT RULE CANNOT SEE THIS, and that is why it has its own: each chapter's
        telemetry is laid on one clock straight after the previous chapter's video
        (`load.load_recording`, the ChapterMap offsets) and `_gps9_times` re-anchors the run that
        starts at the join to that media start, so the kept-point times step by one fix across it,
        never by the missing chapter's minutes. The join is placed on the telemetry axis from its
        offset through the STAMP map (`without_gps_lag`, declared in tests/test_media_clock.py
        CROSSINGS: the offset is a footage stamp, not an event in the picture). A lap holds a join when its first point is before it
        and its last after it. Memoized against the `valid_lap_ids` list, like `off_line_metres`."""
        valid = self.valid_lap_ids()
        memo = getattr(self, "_gap_notes_memo", None)
        if memo is not None and memo[0] is valid:
            return memo[1]
        out: dict[int, str] = {}
        cmap = getattr(self, "chapters", None)
        parts = getattr(cmap, "chapters", None) or []
        joins = chapters.gap_joins([c.path for c in parts]) if len(parts) > 1 else []
        if joins:
            # The STAMP map (media_clock 'WHICH MAP'): a chapter offset is a footage stamp — where
            # the data stream of the next chapter starts — not an event in the picture.
            at = [(float(media_clock.clock_of(cmap).without_gps_lag().to_telemetry(
                parts[k].offset)), missing) for k, missing in joins]
            for i in valid:
                t = self._lap_point_times(i)
                if len(t) < 2:
                    continue
                hit = next((m for tj, m in at if float(t[0]) < tj < float(t[-1])), None)
                if hit is not None:
                    # A chapter in the folder that the load could not read is not "missing": the
                    # sentence says which it was (wave 42). The kind, and every count of it, stays
                    # the chapter gap (`data_quality.WARN_CHAPTER_GAP`).
                    unread = {os.path.basename(p)
                              for p in getattr(self, "skipped_chapters", None) or []}
                    what = ("a chapter that could not be read"
                            if all(os.path.basename(p) in unread for _n, p in hit)
                            else "a missing chapter")
                    out[int(i)] = (f"Lap {lap_label(i)} was timed across {what} "
                                   f"({chapters.missing_names(hit)}), so its time is wrong and "
                                   "it is kept out of the bests.")
        self._gap_notes_memo = (valid, out)
        return out

    def lap_warnings(self) -> dict[int, str | None]:
        """THE ⚠ SET, with why: ``{lap_id: reason}`` for every valid lap kept out of the bests —
        None for a GPS dropout (each surface keeps its own dropout words), the `off_line_notes`
        sentence for a lap that left the line, and the `chapter_gap_notes` sentence for a lap
        timed across a missing chapter, which wins over both (it says why the time is wrong; a gap
        lap is never measured for the line). Every surface that marks a ⚠ lap reads this (through
        `data_quality.lap_warnings`), so none can call a cut lap clean; `data_quality.gap_lap_ids`
        tells the gap sentences from the off-line ones."""
        out: dict[int, str | None] = {i: None for i in self.dropout_lap_ids()}
        out.update(self.off_line_notes())
        out.update(self.chapter_gap_notes())
        return out

    def lap_out_of_bests(self, lap_id: int) -> bool:
        """May this valid lap NOT be the best lap, the Δ reference, a purple split, an ideal-lap
        segment or the map's reference loop? True for a GPS dropout (`lap_has_dropout`: its
        distance is reconstructed) and for a lap that left the line the other laps drive
        (`off_line_metres`: a cut is not the same circuit), and for a lap timed across a missing
        chapter (`chapter_gap_notes`: its time is short by the chapter). All are still listed and
        timed, flagged ⚠. The one predicate the bests service, the corner model and the map's
        reference fit are built on, so they all exclude the same laps."""
        return self.lap_has_dropout(lap_id) or self.lap_off_the_circuit(lap_id)

    def lap_off_the_circuit(self, lap_id: int) -> bool:
        """Is this lap's time not a time of the circuit at all — it left the line the other laps
        drive (`off_line_metres`) or was timed across a missing chapter (`chapter_gap_notes`)?
        Unlike a GPS dropout (a lap of the circuit whose time is in doubt), such a lap may not be
        the best even when every lap is ⚠ (`bests.Bests.best_candidate_ids`)."""
        return lap_id in self.chapter_gap_notes() or lap_id in self.off_line_metres()

    def lap_trace_xy(self, lap_id: int):
        """Local-meter (xs, ys) of a single lap's trace — the PUBLIC accessor for a lap's racing
        line, and the one anything outside Session should call. Consumers: the default sector
        suggestion (below), the cross-recording racing-line overlay fit (`load_reference` calls it
        on the REFERENCE session), the offline exporter's map inset (`export_video._MapInset`), and
        `dev/denoise_check`. The on-screen map does NOT come through here — it draws gap-aware
        segments via `lap_trace_segments` / `LapRenderCache`, which take the private 3-tuple by
        injection. That private form is also read directly by `dev/denoise_check._lap_fills`, which
        needs the per-sample TIMES for `gapfill.reconstruct_lap`; it sits with `_donors_for` /
        `_median_sample_dt` in the dev-tooling delegator group below."""
        xs, ys, _ = self._lap_trace_xyt(lap_id)
        return xs, ys

    # ------------------------------------------------- map gap-fill (rendering only)
    def _lap_trace_xyt(self, lap_id: int):
        """Cached per-lap (xs, ys, times) — local metres + telemetry seconds, cleared on
        re-segment. The single source the map highlight, gap-fill draw, and marker-drag
        nearest-point lookup all slice from."""
        got = self._xyt_cache.get(lap_id)
        if got is None:
            times, xs, ys, _full_speed, _cum = self._lap_columns(lap_id)
            got = (xs, ys, times)
            self._xyt_cache[lap_id] = got
        return got

    # Gap-aware draw segments + the reference-centerline fallback donor live in
    # studio/render_cache.py (LapRenderCache); the delegators below keep callers on Session.

    def lap_trace_segments(self, lap_id: int) -> list[gapfill.Segment]:
        """Ordered list of `gapfill.Segment` for drawing this lap: measured GPS runs and
        reconstructed (inferred) fills, tagged so the renderer can dash/dim the inferred
        ones. MAP RENDERING ONLY — alters no analysis quantity. Cached per lap in the
        LapRenderCache (studio/render_cache.py); cleared on re-segment."""
        return self._render_cache.lap_trace_segments(lap_id)

    # Private delegators kept for the dev tooling (denoise_check, build_reference).
    def _median_sample_dt(self) -> float:
        return self._render_cache.median_sample_dt()

    def _donors_for(self, lap_id: int):
        return self._render_cache.donors_for(lap_id)

    def _reference_fit_loop(self):
        return self._render_cache.reference_fit_loop()

    def lap_window(self, lap_id: int) -> tuple[float, float] | None:
        if not (0 <= lap_id < self.laps.laps_count()):
            return None
        t0 = self.laps.start_timestamp(lap_id)
        return (t0, t0 + self.laps.lap_time(lap_id))

    def lap_sector_splits(self, lap_id: int) -> list[float]:
        """Per-sub-sector split times (seconds) for a lap, in order. With N sector lines a
        lap has N+1 sub-sectors and these sum to the lap time.

        Mapped by DISTANCE, not pacer's geometric crossing list: the short sector lines miss a
        pass on many laps (the GPS step over the line lands just past an endpoint), leaving blank
        columns and fusing sub-sectors into splits that exceed the lap time. So each line's lap
        distance d_k is where this lap's trace crosses the line's infinite extension, between two
        fixes (`_project_sector_lines`), and the elapsed time at each boundary is interpolated on
        (cum_distance, elapsed) — the same chord interpolation that times the lap itself. With the
        lap start (d=0) and finish (d=total) that gives one more split than there are boundaries,
        all positive and SUMMING to the lap time for every lap (no blanks, none exceeding it)."""
        # times + cum_distances from the one bulk lap_columns crossing (both length lap.count(),
        # so the former m = min(len(points), len(cum_distances)) is just that length).
        times, _xs, _ys, _full_speed, cum = self._lap_columns(lap_id)
        m = min(len(times), len(cum))
        if m < 2:
            return []
        cum_distance = cum[:m]
        elapsed = times[:m] - times[0]

        # Each sector line's lap distance = where the lap crosses it —
        # single-sourced (ascending, windowed + DEDUPED) via sector_boundary_distances, so the
        # boundary guide lines (F2) sit exactly where these splits are measured. The split count
        # follows the DEDUPED boundary count (not len(sector_lines)): a duplicate / wrong-pass
        # line was already collapsed there, so it can't inject a 0 s split here.
        bounds = self.sector_boundary_distances(lap_id)
        n_splits = len(bounds) + 1

        total = float(cum_distance[-1])
        # Boundaries plus lap start/finish: N+1 sub-sectors. interp elapsed at each.
        edges = [0.0, *bounds, total]
        t_at = np.interp(edges, cum_distance, elapsed)
        splits = [float(t_at[k + 1] - t_at[k]) for k in range(n_splits)]
        return splits

    # Boundaries within 0.2% of the lap odometer are the same line (below the GPS step); fractional
    # so it scales across track lengths. Collapses duplicate/wrong-pass lines that would emit 0 s /
    # out-of-order splits and poison the theoretical best.
    _SECTOR_DEDUPE_FRAC = 0.002

    def _sector_line_endpoints(self) -> list[tuple[float, float, float, float]] | None:
        """The (x1, y1, x2, y2) local-metre ends of every sector line, index-aligned to
        `laps.sectors.sector_lines` — what every projection below crosses the trace with.

        None when a line does not expose pacer's Seg geometry. That is the bare-Session test path
        (which stubs opaque objects purely to set the sector COUNT); "geometry unknown" makes the
        session-wide collapse check stand down, so those sessions behave exactly as they did
        before the check existed."""
        ends: list[tuple[float, float, float, float]] = []
        for seg in self.laps.sectors.sector_lines:
            a, b = getattr(seg, "first", None), getattr(seg, "second", None)
            if a is None or b is None:
                return None
            ends.append((a.x, a.y, b.x, b.y))
        return ends

    def _sector_drift(self, lap_id: int) -> tuple[float, float]:
        """The receiver shift taken off `lap_id`'s trace BEFORE it is crossed with the sector lines
        (`_project_sector_lines`): its robust rigid translation onto the session's consensus line,
        `CornerModel.sector_shift` — the per-lap fit the corner cells remove, refitted with a
        wide stretch of the lap trimmed so that running wide cannot tilt it.

        WHY. A lap crosses the start line twice and its receiver's slowly drifting position error
        cancels; a split crosses two DIFFERENT lines and keeps (that error · heading) / speed at
        each, which dominated the split's σ (studio/dev/probes/sector_dedrift.py and
        `stats.SECTOR_LEVEL_S`'s block). A translation does not change the trace's odometer, so the
        lap's start and finish — and its time — are untouched, and its splits still sum to it.

        THE FALLBACKS (`sector_drift_status`): with no session geometry (fewer than
        `corners.DRIFT_MIN_LAPS` clean laps, too few stations answering) every lap of the session
        is crossed as measured; fewer clean laps than that is also too few for a SPLITS grid
        (`stats.MATRIX_MIN_LAPS`). Inside a session WITH a geometry, a lap with no trustworthy
        shift (`corners.robust_shift` refused it: too few stations left after the trim, too few
        headings, or no usable trace) is crossed as measured while the rest are de-drifted, so its
        column mixes the two for that lap — its provenance says which. getattr-guarded for the
        bare-Session test path."""
        cm = getattr(self, "corners", None)
        return (0.0, 0.0) if cm is None else cm.sector_shift(lap_id)[0]

    def sector_as_measured_ids(self) -> frozenset[int]:
        """The valid laps whose splits are timed as measured inside a de-drifted session (their
        robust shift was refused, `sector_drift_status` "untrusted"); empty with no sector line.
        What the SPLITS grid, the lap table's sector cells and Quickest passes mark."""
        if not self.laps.sectors.sector_lines:
            return frozenset()
        return frozenset(int(i) for i in self.valid_lap_ids()
                         if self.sector_drift_status(i) == "untrusted")

    def sector_drift_status(self, lap_id: int) -> str:
        """Why `lap_id`'s splits were or were not de-drifted (`CornerModel.sector_shift`'s word)."""
        cm = getattr(self, "corners", None)
        return "no geometry" if cm is None else cm.sector_shift(lap_id)[1]

    def _project_sector_lines(self, lap_id: int, lines: list[tuple[float, float, float, float]]
                              ) -> tuple[list[float], float] | None:
        """Where ONE lap's trace crosses every sector line: `(distances, tol)` where
        `distances[k]` is line k's odometer metres on this lap (INDEX order, not sorted) and `tol`
        is that lap's `_SECTOR_DEDUPE_FRAC` collapse tolerance. None when the lap is too short to
        project onto (< 2 samples).

        WHICH PASS: a plain global argmin over the whole lap finds the trace point nearest the
        line's midpoint, which on an out-and-back / hairpin (the midpoint sits near two passes) or
        two lines placed close together can pick the WRONG pass. So each midpoint is first
        projected globally to find its lap fraction, then RE-projected within a window around that
        fraction, breaking wrong-pass ties toward the expected location.

        WHERE ON IT, inside that same window: the chord that crosses the line's INFINITE
        extension, at the crossing nearest the midpoint (a pass just past an end still crossed
        it), else the window's nearest point to the midpoint. Both fall between fixes, not on
        one: the nearest fix put an interior split up to 85 ms off a noise-free truth (the truth
        matrix's row 2), the crossing within 5 ms. The crossing, not the midpoint's foot, is what
        makes a SLANTED line right: the foot sits e·tanθ off for a pass e metres from the midpoint.

        The ONE projection both `sector_boundary_distances` (what the user sees) and
        `_collapsed_sector_lines` (what decides a line is degenerate) read, so the collapse
        decision can never disagree with the boundaries it governs."""
        # Local-metre xs/ys + cum_distances from the one bulk lap_columns crossing (replacing the
        # per-point self.cs.local loop); all length lap.count(), so m is just that length.
        _times, xs, ys, _full_speed, cum = self._lap_columns(lap_id)
        m = min(len(xs), len(cum))
        if m < 2:
            return None
        sx, sy = self._sector_drift(lap_id)
        xs, ys, cum = xs[:m] - sx, ys[:m] - sy, cum[:m]
        total = float(cum[-1])
        # Window half-width (in samples) for the wrong-pass guard: a fraction of the lap's
        # samples, reusing the same ±2% arc the rolling-best nearest-point search trusts (a real
        # sub-sector is far wider than that, so the window keeps the matching pass while excluding
        # the OTHER pass of an out-and-back). Floored at 1 so it stays a no-op refinement (the
        # window is just the global point) on tiny synthetic laps. The arc constant lives with
        # best_rolling_lap in studio/bests.py — one source shared here.
        half = max(1, int(round(bests_service.ROLLING_SEARCH_FRAC * m)))
        dists: list[float] = []
        for x1, y1, x2, y2 in lines:
            mid = ((x1 + x2) / 2.0, (y1 + y2) / 2.0)
            d2 = (xs - mid[0]) ** 2 + (ys - mid[1]) ** 2
            j_global = int(np.argmin(d2))
            # Re-pick the nearest point WITHIN a window around the global hit. On a single-pass
            # section the window minimum IS the global hit, so this is a no-op; on an out-and-back
            # it keeps the match on the pass the global argmin already chose rather than letting a
            # marginally-closer point on the OTHER pass win.
            lo = max(0, j_global - half)
            hi = min(m, j_global + half + 1)
            j = lo + int(np.argmin(d2[lo:hi]))
            # …then read the boundary off the chords of that pass only (half >= 1, m >= 2, so the
            # window always holds a chord).
            lo, hi = max(0, j - half), min(m, j + half + 1)
            k, u = (polyline_line_crossing(xs[lo:hi], ys[lo:hi], (x1, y1), (x2, y2))
                    or nearest_on_polyline(xs[lo:hi], ys[lo:hi], mid))
            dists.append(float(cum[lo + k] + u * (cum[lo + k + 1] - cum[lo + k])))
        return dists, (self._SECTOR_DEDUPE_FRAC * total if total > 0 else 0.0)

    def _collapsed_sector_lines(self) -> frozenset[int]:
        """The SESSION-WIDE set of sector-line INDICES that collapse onto an earlier line — the
        indices `sector_boundary_distances` refuses to emit a boundary for, on EVERY lap.

        Why session-wide (the MAP-08-ESC defect). The collapse tolerance is a fraction of the lap
        odometer (~2.1 m on a 1068 m lap) but each lap meets the lines on its OWN trace, so in a
        narrow band two lines fall inside it on SOME laps and just outside on others (a slanted
        pair meets each lap at a different point across the track; before boundaries were line
        crossings, the fix a line snapped to did it too). A per-lap decision then hands different
        laps a different number of boundaries — and the S columns stop meaning the same stretch of
        track from row to row: one lap's S2 is a 17 s sector while another's is a 0.2 s sliver,
        `session_best_splits` takes a per-column min across those incomparable pieces, and
        `theoretical_best` summed them.
        Deciding ONCE for the whole session makes that mixed state unreachable: every lap emits
        the same boundaries, so every S column is the same stretch of track on every row.

        The rule: walk the lines in PLACEMENT order and keep a line unless, on any valid lap, it
        lands within that lap's tolerance of an already-kept line. Placement order (not per-lap
        distance order) is what makes the outcome deterministic and keeps the EARLIER line of a
        colliding pair — exactly one survivor per cluster, never both dropped, and never a
        different survivor on a different lap.

        The population is `valid_lap_ids()` — the same "real lap" set the lap table renders and
        the bests are computed over, so every surface that compares rows is covered. A banded-out
        fragment is not consulted (its odometer is not a lap's) and is left to project as it may;
        it owns no purple cell and feeds no theoretical best (`best_candidate_ids`).

        Memoized per (valid-lap set, line count); cleared with the rest on re-segmentation."""
        lines = self._sector_line_endpoints()
        if not lines or len(lines) < 2:
            return frozenset()
        laps = tuple(self.valid_lap_ids())
        key = (laps, len(lines))
        cached = getattr(self, "_sector_collapse_cache", None)
        if cached is not None and cached[0] == key:
            return cached[1]
        per_lap = [pr for pr in (self._project_sector_lines(lid, lines) for lid in laps)
                   if pr is not None]
        kept: list[int] = []
        dropped: set[int] = set()
        for k in range(len(lines)):
            if any(abs(d[k] - d[j]) <= tol for d, tol in per_lap for j in kept):
                dropped.add(k)
            else:
                kept.append(k)
        out = frozenset(dropped)
        self._sector_collapse_cache = (key, out)
        return out

    def collapsed_sector_lines(self) -> list[int]:
        """Indices (into `sector_lines`, ascending) of the sector lines this session treats as
        DEGENERATE: too close to an earlier line to survive on every lap, so they contribute no
        boundary and no split column anywhere. Empty on a healthy set of lines.

        The session-layer flag a commit path can ask *"did the line I just placed collapse?"* —
        `set_timing_lines(...)` then `collapsed_sector_lines()`, non-empty meaning the new line is
        inert and wants moving. Reading it is the caller's business: nothing in the model layer
        surfaces a message (see the PR that added this)."""
        return sorted(self._collapsed_sector_lines())

    def effective_sector_count(self) -> int:
        """The number of sector lines that actually DIVIDE the lap — `sector_count()` minus the
        collapsed ones. This is the count every split-derived surface must reason in: each lap has
        exactly `effective_sector_count() + 1` splits, and those columns are comparable across
        laps. `sector_count()` stays the number of lines the user PLACED (what the map draws, what
        the sidecar persists), which is >= this."""
        return len(self.laps.sectors.sector_lines) - len(self._collapsed_sector_lines())

    def sector_boundary_distances(self, lap_id: int) -> list[float]:
        """Per-lap odometer distance (metres) of each sector line, found the SAME way
        `lap_sector_splits` measures the splits — where this lap's trace crosses each line — then
        returned ASCENDING. So the boundary guide lines on the charts (F2) land exactly where the
        split times are measured.

        Two robustness guards live here (the single source of every consumer's boundaries):
          * WINDOWED projection — see `_project_sector_lines`, which owns it.
          * COLLAPSE — a line that lands within `_SECTOR_DEDUPE_FRAC` of an earlier line emits no
            boundary, so a duplicate / mis-snapped line can never yield a zero-length (or, once
            the sort masks it, out-of-order) split. The decision is made ONCE for the session
            (`_collapsed_sector_lines`), never per lap, so EVERY lap returns the same boundaries
            and an S column means the same stretch of track on every row. Returning fewer
            boundaries than lines is fine: lap_sector_splits derives its split count from THIS
            list, and the table simply shows a blank in the trailing S-columns the collapsed lines
            would have filled — now uniformly blank for every lap rather than ragged (its
            highlight/best-split paths already tolerate a short per-lap split list)."""
        lines = self._sector_line_endpoints()
        if not lines:
            return []
        dropped = self._collapsed_sector_lines()
        projected = self._project_sector_lines(lap_id, lines)
        if projected is None:
            return []
        dists, _tol = projected
        return sorted(d for k, d in enumerate(dists) if k not in dropped)

    # ------------------------------------------- provenance: what produced a displayed number
    # THE DATA HALF of the "inspect this number" panel (studio/provenance.py builds the value
    # objects, studio/provenance_panel.py renders them). Three accessors, one per number that can
    # be inspected today — lap time, sector split, corner best.
    #
    # THE RULE THESE FOLLOW, and the reason they live on Session rather than in the panel: a
    # statistic NAMES ITS OWN INPUTS. Each accessor reads the same arrays and the same cached
    # intermediates the displayed number was computed from and hands them over; none of them
    # recomputes the number. A panel that reverse-engineered where a value came from would agree
    # with the app right up until the day the app changed, and would then be confidently wrong —
    # which is the exact failure the honesty rule exists to prevent.
    #
    # Nothing here is on a hot path: every one of them runs on a right-click, once.

    def _track_times(self) -> np.ndarray:
        """The whole trace's TELEMETRY times, in ONE bulk crossing — the index the provenance
        rows are numbered by. Memoized beside the other per-segmentation caches because a raw
        track row number does not change when the timing lines move."""
        if self._track_times_cache is None:
            self._track_times_cache = np.asarray(self.laps.track_columns().times, float)
        return self._track_times_cache

    def _lap_fixes(self, lap_id: int, *, bracket: bool = False):
        """One lap's GPS fixes as `provenance.LapFixes`, or None for a degenerate lap.

        Taken from `laps.get_lap` — the MATERIALISED lap: the interpolated start crossing, the
        interior fixes, the interpolated finish crossing — which is the same object `lap_columns`
        projects, so `times` and `dists` here are the very doubles every downstream statistic
        interpolated on (`LapColumns` moves `GetLap`'s `cum_distances` rather than rebuilding
        them). `elapsed` is `times - times[0]`, computed over the WHOLE lap exactly as
        `_lap_time_dist_elapsed` computes it, because a differently-ordered subtraction can land
        a bit away and this carrier's job is to be re-derivable.

        `bracket=True` also carries the one raw fix on each side of the lap. Only the lap-time
        path wants them, and it MUST have them: each of the lap's two boundaries is interpolated
        along a chord that straddles the timing line, so a table holding only the lap's own fixes
        could not re-derive the lap's own time. Their odometer is NaN — they are not on this
        lap's ruler — and their `elapsed` stays relative to the lap start (so the leading one
        reads negative), which is what makes them legible as context rather than as data.
        """
        lap = self.laps.get_lap(lap_id)
        pts = list(lap.points)
        cum = np.asarray(lap.cum_distances, float)
        n = min(len(pts), len(cum))
        if n < 4:  # start crossing + >=2 interior fixes + finish crossing
            return None
        pts, cum = pts[:n], cum[:n]
        times = np.array([p.time for p in pts], float)
        # The lap's first interior fix is a raw track row; find which one, so every row in the
        # table can be numbered by its position in the recording rather than within the lap.
        start_index = int(np.searchsorted(self._track_times(), times[0]))
        index = np.array([-1, *range(start_index, start_index + n - 2), -1], float)
        lats = np.array([p.point.lat for p in pts], float)
        lons = np.array([p.point.lon for p in pts], float)
        speeds = np.array([p.point.full_speed for p in pts], float)
        # The interpolated crossings carry the -1 sentinels (pacer::Interpolate does not blend the
        # quality fields), which is right: a derived point HAS no fix quality, and the panel says
        # "unknown" rather than inventing one.
        fix = np.array([p.point.fix for p in pts], float)
        dop = np.array([p.point.dop for p in pts], float)
        elapsed = times - times[0]
        if bracket:
            lo, hi = start_index - 1, start_index + n - 2
            if lo < 0 or hi >= len(self._track_times()):
                return None
            a, b = self.laps.get_point(lo), self.laps.get_point(hi)
            index = np.array([lo, *index, hi], float)
            times = np.array([a.time, *times, b.time], float)
            elapsed = np.array([a.time - times[1], *elapsed, b.time - times[1]], float)
            cum = np.array([np.nan, *cum, np.nan], float)
            lats = np.array([a.point.lat, *lats, b.point.lat], float)
            lons = np.array([a.point.lon, *lons, b.point.lon], float)
            speeds = np.array([a.point.full_speed, *speeds, b.point.full_speed], float)
            fix = np.array([a.point.fix, *fix, b.point.fix], float)
            dop = np.array([a.point.dop, *dop, b.point.dop], float)
        return provenance.LapFixes(index=index, times=times, dists=cum, lats=lats, lons=lons,
                                   speeds=speeds, fix=fix, dop=dop, elapsed=elapsed)

    def _start_line_lonlat(self) -> tuple[tuple[float, float], tuple[float, float]]:
        """The start/finish line as (lon, lat) endpoint pairs — the space `Laps::Update` runs its
        crossing test in (it maps the local-metre segment through `cs.Global` at z=0 exactly as
        `timing_lines_latlon` does, so these are the same two points the core tested against)."""
        (a, b), _sectors = self.timing_lines_latlon()
        return ((a[1], a[0]), (b[1], b[0]))

    def _recording_stem(self) -> str:
        """The recording's first chapter's file stem ("GX010060") — the name every export's
        default file name starts with (`ExportController._export_default`), never a path. "" for
        a Session that knows no file (the synthetic doubles)."""
        chapter_map = getattr(self, "chapters", None)
        paths = [c.path for c in chapter_map.chapters] if chapter_map is not None else []
        first = paths[0] if paths else getattr(self, "video_path", None)
        return os.path.splitext(os.path.basename(first))[0] if first else ""

    def _stamped(self, prov):
        """`prov` with what the arithmetic cannot know: the recording it came from and whether
        the start/finish line is provisional (`timing_verified`) — so a pasted inspection says
        both, as the laps CSV and the report do. None passes through (nothing to inspect)."""
        if prov is None:
            return None
        return dataclasses.replace(prov, recording=self._recording_stem(),
                                   recording_label=self._recording_label(),
                                   provisional=not self.timing_verified)

    def _recording_label(self) -> str:
        """The main window title's name for this recording (`chapters.loaded_label` over the
        chapters this Session holds, the video path without a map), never a path. "" for a Session
        that knows no file (the synthetic doubles)."""
        first = getattr(self, "video_path", None)
        return chapters.loaded_label(getattr(self, "chapters", None), [first] if first else [])

    def lap_time_provenance(self, lap_id: int):
        """What produced this lap's time: the fixes, the two crossing chords, the arithmetic."""
        fixes = self._lap_fixes(lap_id, bracket=True)
        if fixes is None:
            return None
        rows = len(fixes.times)
        # `fmt_time` is the lap table's own formatter, passed in rather than applied here, so the
        # panel's "re-derived" line is rounded by the SAME function that rounded the cell it was
        # opened from — otherwise "does it match on screen" would be a question about this module.
        return self._stamped(provenance.lap_time(
            lap_id=lap_id, value=float(self.lap_time(lap_id)), fmt=fmt_time,
            fixes=fixes, start_chord=(0, 2), finish_chord=(rows - 3, rows - 1),
            line=self._start_line_lonlat(), clock=self.timing_quality.clock))

    def sector_split_provenance(self, lap_id: int, sector: int):
        """What produced one sub-sector split of one lap. `sector` is 0-based (the S1 column is
        0), matching `lap_sector_splits`' own ordering."""
        splits = self.lap_sector_splits(lap_id)
        fixes = self._lap_fixes(lap_id)
        if fixes is None or not (0 <= sector < len(splits)):
            return None
        # The same edge list lap_sector_splits measures on: lap start, the deduped boundaries, lap
        # finish. Read from the ONE accessor that owns them, so a split and its window can never
        # be measured against different boundaries.
        edges = [0.0, *self.sector_boundary_distances(lap_id), float(fixes.dists[-1])]
        return self._stamped(provenance.sector_split(
            lap_id=lap_id, sector=sector, of=len(splits), value=float(splits[sector]),
            fmt="{:.2f}".format, fixes=fixes,          # the S-column's own 2 dp
            d0=float(edges[sector]), d1=float(edges[sector + 1]),
            clock=self.timing_quality.clock,
            drift=(self._sector_drift(lap_id), self.sector_drift_status(lap_id))))

    def corner_best_provenance(self, cid: int):
        """What produced one corner's session-best time.

        Re-walks the SAME per-lap corner times `corner_report` reduces (all of them already
        cached on the corner model) to find which lap actually set the best, then reads that
        lap's corner window out of the memoized alignment. The minimum is not recomputed as a
        number — `np.min` of a float column IS one of its inputs, so the winning lap's own time
        is the displayed value, bit for bit.

        The population is the cells that Best counts: laps whose corner was matched on track at
        both edges (`corner_report`). A lap left out for an interpolated edge is counted and said,
        not listed — listing it would put a faster time than the best under the best. None when no
        lap matched the corner, which is exactly when the Best cell is a dash."""
        corner_list = self.corners.corner_list()
        basis = self.corners.basis()
        index = next((k for k, c in enumerate(corner_list) if c.cid == cid), None)
        if basis is None or index is None:
            return None
        n = len(corner_list)
        per_lap: list[tuple[int, float]] = []
        left_out = 0
        for i in self.consistency_lap_ids():
            st = self.corners.lap_corner_stats(i)
            if len(st) == n and math.isfinite(st[index].time):  # the corner_report row filter
                if not self.corners.lap_corner_resolved(i)[index]:
                    left_out += 1
                    continue
                per_lap.append((i, float(st[index].time)))
        if not per_lap:
            return None
        donor, value = min(per_lap, key=lambda lt: lt[1])
        fixes = self._lap_fixes(donor)
        if fixes is None:
            return None
        # The corner's enter/exit are REFERENCE-lap distances; project them onto the donor lap
        # through the same memoized warp lap_corner_stats used, so the window the panel states is
        # the window the time was measured over rather than a second opinion about it.
        corner_list_, total_ref = basis
        interior = [b for c in corner_list_ for b in (c.enter, c.exit)]
        total_lap = float(fixes.dists[-1])
        proj = corners_alg.project_boundaries(
            interior, total_ref, total_lap,
            alignment=self.corners.lap_alignment(donor, total_lap))
        return self._stamped(provenance.corner_best(
            cid=cid, label=corner_list[index].label, value=value,
            fmt="{:.2f}".format,                       # the CORNERS table's Best cell, 2 dp
            donor_lap=donor, fixes=fixes,
            d0=float(proj[2 * index]), d1=float(proj[2 * index + 1]),
            per_lap=tuple(per_lap), clock=self.timing_quality.clock, left_out=left_out))

    # ------------------------------------- session summaries: theoretical + rolling best (F1)
    # The "best" cluster (candidate set / headline best / session-best splits / theoretical /
    # rolling) is the `session.bests` service (studio/bests.py Bests); Session keeps thin
    # delegators below so the ~call sites + the tests that monkey-patch these on an instance keep
    # working. See Bests for the bodies.
    def session_best_splits(self) -> list[float | None]:
        """Delegates to the bests service (studio/bests.py). See Bests.session_best_splits."""
        return self.bests.session_best_splits()

    def theoretical_best(self) -> float | None:
        """Delegates to the bests service (studio/bests.py). See Bests.theoretical_best."""
        return self.bests.theoretical_best()

    def best_rolling_lap(self) -> float | None:
        """Delegates to the bests service (studio/bests.py). See Bests.best_rolling_lap."""
        return self.bests.best_rolling_lap()

    def sector_plot_positions(self, mode: str) -> list[tuple[str, float]]:
        """(label, plot-x) for the sector BOUNDARIES on the speed+delta charts' SHARED axis (F2).

        Boundary FRACTIONS are measured on the primary best lap (the same line crossing as the
        splits), then mapped onto the active Δ baseline's distance/time axis:
          * 'distance': x = (d_k / primary_lap_total) × baseline_distance
          * 'time':     x = baseline elapsed at that same track fraction
        Dormant => the baseline IS the primary best lap. Returns [] if there's no best lap."""
        # No sector lines → no guide lines (the chart x-origin already marks the lap start).
        if not self.laps.sectors.sector_lines:
            return []
        best = self.best_lap_id()
        if best is None:
            return []
        bounds = self.sector_boundary_distances(best)
        # Start/finish first, then the sector lines in track order.
        labels = ["S/F"] + [f"S{i + 1}" for i in range(len(bounds))]
        return self._best_odometer_plot_positions(labels, [0.0, *bounds], mode)

    def corner_plot_positions(self, mode: str) -> list[tuple[str, float]]:
        """(label, plot-x) for each detected corner's APEX on the charts' shared axis — the same
        corners (`corners.corner_list()`, best-lap odometer metres) the map labels C1…, placed by
        the same projection as the sector lines, so a corner label and a sector line can never be
        on different axes. [] with no corners or no best lap."""
        found = self.corners.corner_list()
        if not found:
            return []
        return self._best_odometer_plot_positions([c.label for c in found],
                                                  [c.apex for c in found], mode)

    def _best_odometer_plot_positions(self, labels, edge_dists, mode: str) -> list[tuple[str, float]]:
        """(label, plot-x) for positions given in BEST-LAP odometer metres (see
        sector_plot_positions, whose projection this is)."""
        best = self.best_lap_id()
        if best is None:
            return []
        td = self._lap_time_dist(best)
        if td is None:
            return []
        times, dists = td
        total = float(dists[-1])
        if total <= 0:
            return []
        positions: list[tuple[str, float]] = []
        if self._ref is None:
            # Dormant: baseline IS the best lap; raw d / interp(d,dists,times)−t0 kept exact (not
            # routed through project(), which would differ in the last ULP).
            if mode == "time":
                t0 = float(times[0])
                for label, d in zip(labels, edge_dists, strict=True):
                    t_at = float(np.interp(d, dists, times)) - t0  # elapsed into the best lap
                    positions.append((label, t_at))
            else:  # 'distance' — the shared s×best_distance axis (here best_distance == total)
                for label, d in zip(labels, edge_dists, strict=True):
                    positions.append((label, d))
            return positions
        # Reference active: map each boundary onto the reference axis at the same place on track
        # (`_best_to_reference`, TRUTH-10; its normalized fallback is frac × reference_total):
        # distance = the reference's odometer there; time = the reference's elapsed there.
        base = self.baseline_curve()  # the reference lap's curve (ref is non-None here)
        if base is None or base.total <= 0:
            return []
        rw = _real_warp(self._best_to_reference())
        for label, d in zip(labels, edge_dists, strict=True):
            if rw is None:  # no warp: the fraction, as before
                frac = d / total
                positions.append((label, project(frac, base) if mode == "time"
                                  else frac * base.total))
                continue
            d_ref = float(np.interp(d, rw[0], rw[1]))
            if mode == "time":
                positions.append((label, float(np.interp(d_ref, base.dist, base.elapsed))))
            else:
                positions.append((label, d_ref))
        return positions

    # Corner analysis (detection + per-lap stats + session bests, all on the best-lap odometer
    # basis) is the `session.corners` service (studio/corner_model.py CornerModel); per-lap caches
    # clear on re-segment. Consumers call session.corners.corner_list() / .lap_corner_stats(lap)
    # etc. directly — no Session forwarders.

    # ------------------------------------------------------------- data export (F11)
    # The export writers (studio/export_data.py) are pacer-free, so the two accessors below own
    # the export's only pacer crossings (per-sample channel arrays + the GPS9 wall-clock date).

    def lap_elevation_channel(self, lap_id: int) -> np.ndarray:
        """Per-sample smoothed altitude (metres) for one lap, index-aligned with lap_channels.
        Altitude is a first-class GPS9 field, boxcar-smoothed at load (load._smooth_track) like
        lat/lon. A pacer-free read; used by the map Elevation channel (F3). Not fingerprinted (a
        pure display accessor over data the core already carries)."""
        pts = self.laps.get_lap(lap_id).points
        return np.asarray([p.point.altitude for p in pts], dtype=float)

    def lap_channels(self, lap_id: int) -> dict[str, np.ndarray]:
        """Index-aligned per-sample channel arrays for ONE lap — the single pacer-free view over
        the cached `_lap_columns` fetch, shared by the channels-CSV export and the map rainbow
        (F3). Keys, in CSV column order: t_telemetry_s, t_video_s, elapsed_s, lat_deg, lon_deg,
        x_m (cs.local), y_m, dist_m (the gap-aware odometer), speed_mps, speed_kmh; g_long / g_lat
        present only with a g signal (interpolated onto the lap's sample times; +long =
        accelerating, +lat = turning left). Read-only; nothing cached.

        TWO TIME COLUMNS, AND NEITHER SAYS "media". The first was headed `t_media_s` and carried
        the lap columns' TELEMETRY seconds: measured on both D24 recordings it sat +0.415 s (0060)
        / +0.353 s (0062) median — 12.4 / 10.6 frames at 30 fps — after the footage position that
        shows each row, and "media" could not have said which of the two media maps it meant
        (`media_time` is the picture's; `media_clock.without_gps_lag()` is the camera's stamps).
        `t_telemetry_s` is the GPS9 true clock the lap was timed on, unchanged. `t_video_s` is
        `media_time` of each sample — where in the footage its frame is, through the same map the
        player seeks and the burned export draws with, so the rate fit and (when this recording's
        was measured) the GPS lag are both in it. With no fitted clock it equals the telemetry
        column, which is exactly true for a GPS5 camera; the DATA TRUST Video sync row states the
        case where it is not.

        g_long is the CLEAN GPS speed-derivative longitudinal (gm.long_g_gps) when present — the same
        validated axis the dial, the map grip colour and DrivingChannels read; the raw IMU forward
        axis is vibration-inflated (~2x RMS, see gmeter/driving) so it is NOT exported. Falls back to
        the IMU long_g only for a GPS-only/synthetic meter with no speed-derivative series."""
        times, xs, ys, speed_mps, cum = self._lap_columns(lap_id)
        pts = self.laps.get_lap(lap_id).points
        lat = np.asarray([p.point.lat for p in pts], dtype=float)
        lon = np.asarray([p.point.lon for p in pts], dtype=float)
        m = min(len(times), len(lat))
        times, xs, ys, speed_mps, cum = (a[:m] for a in (times, xs, ys, speed_mps, cum))
        out: dict[str, np.ndarray] = {
            "t_telemetry_s": times,
            "t_video_s": np.asarray(self.media_clock.to_media(times), dtype=float),
            "elapsed_s": times - times[0] if m else times.copy(),
            "lat_deg": lat[:m],
            "lon_deg": lon[:m],
            "x_m": xs,
            "y_m": ys,
            "dist_m": cum,
            "speed_mps": speed_mps,
            "speed_kmh": speed_mps * 3.6,
        }
        if self._gmeter.has_data:
            gm = self._gmeter
            long_src = gm.long_g_gps if gm.long_g_gps is not None else gm.long_g
            out["g_long"] = np.interp(times, gm.times, long_src)
            out["g_lat"] = np.interp(times, gm.times, gm.lat_g)
        return out

    def _wall_clock_ms(self) -> tuple[int, int]:
        """(first, last) kept GPS fix wall-clock epoch-ms — the stats service's session
        start/end clock source. (0, 0) when the trace is empty or its fixes carry no wall clock
        at all, which stats.clock_hhmm maps to None — the same sentinel convention as
        session_date below. A GPS5-era stream is NOT that case (this docstring used to say it
        was): it stamps every fix from GPSU, so it reports a real clock here, coarse to the
        ~1 s payload. See session_date for the measurement."""
        # Defensive hasattr: a synthetic/test `laps` (SimpleNamespace-grade) has no point API;
        # the stats page then just shows no wall clock (the honest degenerate).
        if not hasattr(self.laps, "point_count") or self.laps.point_count() == 0:
            return 0, 0
        n = self.laps.point_count()
        return (int(self.laps.get_point(0).point.timestamp_ms),
                int(self.laps.get_point(n - 1).point.timestamp_ms))

    def _first_kept_chapter(self) -> str | None:
        """The file name of the chapter the first kept GPS fix lies in, or None when it can't be
        read (no fixes, no chapter map: every synthetic test double)."""
        cmap = getattr(self, "chapters", None)
        if cmap is None or not hasattr(self.laps, "point_count") or self.laps.point_count() == 0:
            return None
        return os.path.basename(cmap.chapters[cmap.chapter_at(self.laps.get_point(0).time)].path)

    def session_date(self) -> str | None:
        """The recording's LOCAL calendar date ("YYYY-MM-DD") — the day the driver actually drove —
        from the first kept GPS fix's wall-clock timestamp (epoch ms — see pacer's ParseGPS9 /
        ParseGPS5; preserved verbatim through the clean/smooth pipeline). None when the session is
        empty or that fix carries NO wall clock — the report shows a dash.

        A GPS5-ERA CAMERA IS NOT THAT CASE, though this docstring used to say it was. GPS5 has no
        per-sample fix time, but pacer's ParseGPS5 stamps every fix in a payload with that
        payload's GPSU — one UTC stamp per ~1 s, repeated onto each fix inside it. Measured over
        the ten bundled clips: all nine GPS5-era ones stamp EVERY fix (hero6: 417/417 non-zero,
        23 distinct values) and every one of them yields a real date here — hero6 is 2018-01-24.
        So the date is as trustworthy as GPS9's; only its RESOLUTION is coarser (~1 s), which a
        calendar day cannot notice. The sentinel's real trigger is a recording carrying no GPS
        wall clock at all (`karma.mp4`, which has no GPS stream).

        LOCAL, not UTC: an evening session (e.g. 22:00 local, west of UTC) is on the same calendar
        day as the driver experienced it, so it lands under the RIGHT date in the library and its
        per-track PB-progression axis is correct. Converting the UTC epoch straight to a UTC date
        would roll such a session onto the next day. The one caveat: analysing on a machine in a
        DIFFERENT timezone than where you drove uses the analysis machine's local day — acceptable,
        and far better than the always-UTC roll-over the raw epoch would give.

        THE SYNTHETIC DEMO HAS NO DAY (`_opened_demo`): its GPS clock starts at `make_demo`'s
        constant, so "1 Jun" named a day nobody drove. None, the no-wall-clock answer, and every
        surface prints what it prints for that — no date on the cards, the clip's line or the
        copied summary, "synthetic demo" in the report, "this session" in the debrief — instead
        of inventing one. The per-fix timestamps are untouched."""
        if self.laps.point_count() == 0:
            return None
        if self._opened_demo():
            return None
        ts = int(self.laps.get_point(0).point.timestamp_ms)
        if ts <= 0:  # no wall clock on this fix (no GPS9 time, no GPSU) — nothing to read
            return None
        # Naive fromtimestamp → the platform's LOCAL calendar day for the UTC epoch (see above).
        dt = datetime.datetime.fromtimestamp(ts / 1000.0)
        return dt.strftime("%Y-%m-%d")

    # ------------------------------------------------------------ consistency stats (F6)
    # Thin assemblers over the cached per-lap values; the math lives in studio/consistency.py.
    # Not cached (read on load / re-segment only, never per-tick).

    def consistency_lap_ids(self) -> list[int]:
        """The lap set every consistency statistic runs over: VALID laps with no GPS
        dropout that did not cut the track, in session order — the ⚠ rule
        (`lap_out_of_bests`: a dropout lap's time/splits are low-confidence, and a cut lap did
        not drive the same circuit, so each is excluded from σ/medians exactly as it is excluded
        from the corner-detection profile in _corner_basis)."""
        return [i for i in self.valid_lap_ids() if not self.lap_out_of_bests(i)]

    def lap_time_trend(self) -> list[tuple[int, float]]:
        """(lap_id, lap_time s) per consistency lap, in session order — the panel's trend
        sparkline series. The times are the same laps.lap_time values the lap table rows
        show, so the trend and the table can never disagree."""
        return [(i, self.lap_time(i)) for i in self.consistency_lap_ids()]

    def sector_sigmas(self) -> list[float | None]:
        """Per-sub-sector sample σ (s) of the split times over the consistency laps, one
        per S-column (None where a column has <2 finite splits). [] when no sector lines
        are placed (no split columns exist then — the lap table convention)."""
        if not self.laps.sectors.sector_lines:
            return []
        return consistency.sector_sigmas(
            [self.lap_sector_splits(i) for i in self.consistency_lap_ids()])

    def sector_medians(self) -> list[float | None]:
        """Per-sub-sector MEDIAN split (s) over the consistency laps — the Stats page's
        "typical" column between best (session_best_splits) and σ (sector_sigmas). Same
        column convention + lap set as sector_sigmas, so the three can never disagree.
        [] when no sector lines are placed."""
        if not self.laps.sectors.sector_lines:
            return []
        return stats_service.sector_medians(
            [self.lap_sector_splits(i) for i in self.consistency_lap_ids()])

    def corner_consistency(self) -> list[consistency.CornerSpread]:
        """The "most inconsistent corners" ranking over the consistency laps: per corner,
        the sample σ of time-in-corner and the median time lost vs the per-corner best,
        ranked by σ × median_loss (corners that are BOTH inconsistent and slow first —
        see studio/consistency.py for the weighting rationale). [] without corners.

        C5: only cells matched on track at both edges count (`CornerModel.lap_corner_resolved`) —
        the rule the CORNERS table, the grid and the Corners page ★ have counted by since C4. This
        σ IS that table's σ column: one quantity, one definition, one lap set. Counting every cell
        it disagreed with the printed one on 12 of 12 corners on the D24 0060 pair, by up to
        0.038 s (C10, 0.654 against the table's 0.692) — small, and there is no version of "two
        surfaces, one quantity" that tolerates it. `coaching.summarize` is the only reader (it is
        the LINE signal behind a coaching reason), so the CORNERS table and the coaching row now
        answer "how repeatable is this corner?" with the same number."""
        ids = self.consistency_lap_ids()
        corner_list = self.corners.corner_list()
        if not corner_list or not ids:
            return []
        times_by_lap = []
        for i in ids:
            st = self.corners.lap_corner_stats(i)
            if len(st) == len(corner_list):  # degenerate laps project to [] — skip
                res = self.corners.lap_corner_resolved(i)
                times_by_lap.append([s.time if k < len(res) and res[k] else math.nan
                                     for k, s in enumerate(st)])
        return consistency.rank_corners(
            consistency.corner_spreads([c.cid for c in corner_list], times_by_lap))

    def corner_report(self) -> list[stats_service.CornerReport]:
        """The corner-by-corner SESSION report (the Stats page's CORNERS table): per corner
        over the consistency laps — best/median/σ time-in-corner + median loss, apex-speed
        best/median, and the median grip utilization. Composes the corner model + driving
        channels WITHOUT recomputing them (the coaching.py discipline); the math lives in
        stats_service.corner_report. [] without corners or clean laps. Not cached (read on
        load / re-segment only, never per-tick).

        Only cells matched on track at both edges count (`CornerModel.lap_corner_resolved`, the
        rule the CORNERS BY LAP grid marks by — stats_service.corner_report has the measurement),
        so this table's Best is `corner_session_bests` and its Median is the grid's typical."""
        ids = self.consistency_lap_ids()
        corner_list = self.corners.corner_list()
        if not corner_list or not ids:
            return []
        n = len(corner_list)
        times_by_lap: list[list[float]] = []
        apex_by_lap: list[list[float]] = []
        grip_by_lap: list[list[float]] = []
        resolved_by_lap: list[list[bool]] = []
        kept: list[int] = []   # the lap id of each row, so the report can name a pass
        for i in ids:
            st = self.corners.lap_corner_stats(i)
            if len(st) != n:  # degenerate laps project to [] — same skip as corner_consistency
                continue
            kept.append(i)
            times_by_lap.append([s.time for s in st])
            apex_by_lap.append([s.apex_speed for s in st])
            resolved_by_lap.append(self.corners.lap_corner_resolved(i))
            grip = self.driving.lap_corner_grip(i)
            # [] without a g signal — a row of NaN keeps the four inputs aligned lap for lap (the
            # resolution mask needs that), and the report's grip column still reads None.
            grip_by_lap.append(grip if len(grip) == n else [math.nan] * n)
        return stats_service.corner_report(
            [c.cid for c in corner_list], [c.direction for c in corner_list],
            times_by_lap, apex_by_lap, grip_by_lap, resolved_by_lap, lap_ids=kept)

    def corner_matrix(self) -> stats_service.CornerMatrix | None:
        """The laps × corners grid (the Stats page's CORNERS BY LAP): every consistency lap's
        time-in-corner — the SAME `lap_corner_stats` times the Corners page and the CORNERS table
        read — plus, per cell, whether that lap's corner window was matched on track at both
        edges (`CornerModel.lap_corner_resolved`), which decides whether the cell may be marked.
        None without corners or below `stats.MATRIX_MIN_LAPS` laps. Rows are `consistency_lap_ids`, so a
        ⊘ excluded or ⚠ dropout lap is never a row — the page says how many were left out. Not
        cached (read on load / re-segment only, never per-tick)."""
        ids = self.consistency_lap_ids()
        corner_list = self.corners.corner_list()
        if not corner_list or not ids:
            return None
        times_by_lap = []
        resolved_by_lap = []
        for i in ids:
            times_by_lap.append([s.time for s in self.corners.lap_corner_stats(i)])
            resolved_by_lap.append(self.corners.lap_corner_resolved(i))
        return stats_service.corner_matrix(ids, [c.cid for c in corner_list], times_by_lap,
                                           resolved_by_lap)

    def quickest_passes(self) -> stats_service.QuickestPasses | None:
        """The Corners tab's Quickest passes: per corner, the quickest pass of the CORNERS BY LAP
        grid with the passes level with it (`stats.quickest_passes`), so each time is the CORNERS
        table's Best. The level step widens on an estimated clock, as the session moments' does.
        Laps of the Laps table that are no grid row (⊘ excluded, ⚠ dropout) count as not counted.
        None without the grid. Not cached (read on load / re-segment / a click, never per tick)."""
        return stats_service.quickest_passes(
            self.corner_matrix(), clock_estimated=bool(self.timing_quality.media_clock),
            lap_ids=sorted(set(self.valid_lap_ids()) | set(self.excluded_lap_ids())))

    def split_matrix(self) -> stats_service.SplitMatrix | None:
        """The Stats page's SPLITS grid (`stats.split_matrix` over `consistency_lap_ids`), cut into
        EFFECTIVE sector columns (a collapsed line emits no boundary: `effective_sector_count`).
        None with no sector line or too few laps. The one source of every sector time a surface
        prints or plays."""
        n_cols = self.effective_sector_count() + 1
        if n_cols < 2:
            return None
        ids = self.consistency_lap_ids()
        return stats_service.split_matrix(
            ids, [self.lap_sector_splits(i) for i in ids], columns=n_cols)

    def quickest_sectors(self) -> stats_service.QuickestPasses | None:
        """Corners ▸ Quickest passes' sector rows: per sector of the SPLITS grid, its quickest
        split with the splits level with it under the split's own step (`stats.quickest_sectors`).
        None without sector lines or the grid."""
        return stats_service.quickest_sectors(
            self.split_matrix(), clock_estimated=bool(self.timing_quality.media_clock),
            lap_ids=sorted(set(self.valid_lap_ids()) | set(self.excluded_lap_ids())))

    # ---- a STRETCH: what a played pass goes through, a corner (cid) or a sector (stats.sector_key)
    # The play path (CentralView.play_corner_pass and everything that reads its subject) asks these
    # and never which kind it holds.
    def has_stretch(self, key: int) -> bool:
        col = stats_service.sector_col(key)
        if col is None:
            return any(c.cid == key for c in self.corners.corner_list())
        return 0 <= col <= self.effective_sector_count()

    def stretch_label(self, key: int) -> str:
        """"C3" for a corner, "S2" for a sector."""
        col = stats_service.sector_col(key)
        if col is not None:
            return f"S{col + 1}"
        found = [c.label for c in self.corners.corner_list() if c.cid == key]
        return found[0] if found else f"C{key}"

    def stretch_clip(self, lap_id: int, key: int) -> tuple[float, float] | None:
        """The telemetry-clock (start, end) of lap `lap_id`'s pass clip through `key`. A corner's is
        `CornerModel.pass_clip`; a sector's runs from PASS_LEAD_S before the line it starts at to
        PASS_TAIL_S after the line it ends at, those instants read off the same chord interpolation
        as the lap's SPLITS cells (`lap_sector_splits`), so the clip shows exactly the split timed."""
        if stats_service.sector_col(key) is None:
            return self.corners.pass_clip(lap_id, key)
        edges = self.stretch_edges(lap_id, key)
        if edges is None:
            return None
        return (edges[0] - corner_model.PASS_LEAD_S, edges[1] + corner_model.PASS_TAIL_S)

    def stretch_edges(self, lap_id: int, key: int) -> tuple[float, float] | None:
        """The telemetry-clock instants lap `lap_id` enters and leaves `key`: a corner's entry and
        exit (`CornerModel.corner_edge_media_time`, its pass clip's edges), a sector's two line
        crossings (the chord interpolation its SPLITS cell is timed between). What a compare at
        the stretch counts its Δ from and holds it after (`compare_controller.PassAnchor`)."""
        col = stats_service.sector_col(key)
        if col is None:
            enter = self.corners.corner_edge_media_time(lap_id, key, "enter")
            leave = self.corners.corner_edge_media_time(lap_id, key, "exit")
            return None if enter is None or leave is None else (enter, leave)
        splits = self.lap_sector_splits(lap_id)
        if not 0 <= col < len(splits):
            return None
        enter = float(self._lap_columns(lap_id)[0][0]) + sum(splits[:col])
        return enter, enter + splits[col]

    def stretch_plot_window(self, key: int, mode: str) -> tuple[float, float] | None:
        """`key`'s window on the charts' shared axis in `mode`: a corner's enter → exit
        (`corner_plot_window`), a sector's line → line, placed as the charts' sector guide lines
        are (`sector_plot_positions`), S1 from the lap start and the last sector to the lap end."""
        col = stats_service.sector_col(key)
        if col is None:
            return self.corner_plot_window(key, mode)
        best = self.best_lap_id()
        if best is None:
            return None
        td = self._lap_time_dist(best)
        if td is None:
            return None
        edges = [0.0, *self.sector_boundary_distances(best), float(td[1][-1])]
        if not 0 <= col < len(edges) - 1:
            return None
        xs = self._best_odometer_plot_positions(["a", "b"], edges[col:col + 2], mode)
        return (float(xs[0][1]), float(xs[1][1])) if len(xs) == 2 else None

    def stretch_time(self, lap_id: int, key: int) -> float | None:
        """Lap `lap_id`'s counted time through `key`: its CORNERS BY LAP cell (matched on track at
        both edges) or its SPLITS cell — the figures Quickest passes names. None when not counted."""
        col = stats_service.sector_col(key)
        if col is not None:
            splits = self.split_matrix()
            if splits is None or lap_id not in splits.lap_ids or col >= splits.columns:
                return None
            return splits.cells[splits.lap_ids.index(lap_id)][col]
        corners = self.corner_matrix()
        if corners is None or lap_id not in corners.lap_ids or key not in corners.cids:
            return None
        row, col = corners.lap_ids.index(lap_id), corners.cids.index(key)
        return corners.cells[row][col] if corners.resolved[row][col] else None

    def typical_passes(self) -> dict[int, stats_service.TypicalPass]:
        """cid → that corner's typical pass beside the best lap's (`CornerMatrix.typical_pass`:
        the CORNERS BY LAP column's typical, which is the median a Coaching row's Time lost is
        measured from). A corner with none is absent. Not cached (read on load / re-segment)."""
        matrix = self.corner_matrix()
        best = self.best_lap_id()
        if matrix is None or best is None:
            return {}
        found = {cid: matrix.typical_pass(cid, best) for cid in matrix.cids}
        return {cid: tp for cid, tp in found.items() if tp is not None}

    def pass_vs_typical(self, lap_id: int, cid: int) -> stats_service.PassVsTypical | None:
        """Lap `lap_id`'s pass through corner `cid` beside the corner's typical pass
        (`CornerMatrix.pass_vs_typical`: Coaching's typical, with this lap where the best lap
        stands), level under the same step the Quickest passes name a tie by. A sector's key
        (`stats.sector_key`) asks the SPLITS grid by the same rule, under the split's own step
        (`stats.sector_level_floor`). None without it."""
        estimated = bool(self.timing_quality.media_clock)
        col = stats_service.sector_col(cid)
        if col is not None:
            splits = self.split_matrix()
            return (None if splits is None else splits.pass_vs_typical(
                col, lap_id, stats_service.sector_level_floor(estimated)))
        matrix = self.corner_matrix()
        if matrix is None:
            return None
        return matrix.pass_vs_typical(cid, lap_id, stats_service.rolling_level_floor(estimated))

    def corner_plot_window(self, cid: int, mode: str) -> tuple[float, float] | None:
        """Corner `cid`'s window, enter to exit, on the charts' shared axis in `mode` — the
        projection `corner_plot_positions` places its apex label by. None without it."""
        found = [c for c in self.corners.corner_list() if c.cid == cid]
        if not found:
            return None
        xs = self._best_odometer_plot_positions(["enter", "exit"],
                                                [found[0].enter, found[0].exit], mode)
        return (float(xs[0][1]), float(xs[1][1])) if len(xs) == 2 else None

    def slow_lap_notes(self) -> list[story.SlowLapNote]:
        """Where each slow clean lap's time went (`studio/story.py`): the corners beyond their ▼
        step on `corner_matrix`, or "spread". [] without the grid. Memoized with `session_moments`
        (`_story`)."""
        return self._story()[0]

    def session_moments(self) -> story.SessionMoments:
        """The best lap (with its ties), the biggest single-corner loss and the best 5-lap run
        (`studio/story.py`), each None when absent. Memoized (`_story`)."""
        return self._story()[1]

    def _story(self) -> tuple[list[story.SlowLapNote], story.SessionMoments]:
        """Both story reads, MEMOIZED (`_same_inputs`) on a key that is O(1) to build, because the
        Laps table and the Stats page read it on every refresh: the corner model's `generation`
        (bumped by `corners.invalidate` — every timing or sector edit and its undo go through
        `set_timing_lines` — and by `invalidate_stats`, a reference change), the valid-lap list
        BY IDENTITY (`valid_lap_ids` memoizes it and a re-segment replaces it, so the lap set, the
        lap times and the dropout rows it implies are all new together), the best lap and the two
        timing-trust flags. The old key rebuilt every clean lap's corner-stats tuple on each read:
        1.2-2.2 ms per HIT on 14-62 laps (QA W4). The corner matrix is not memoized; this is."""
        valid = self.valid_lap_ids()
        best = self.best_lap_id()
        provisional = not self.timing_verified
        estimated = bool(self.timing_quality.media_clock)
        key = (getattr(self.corners, "generation", None), valid, best, provisional, estimated)
        memo = getattr(self, "_story_memo", None)
        if memo is not None and _same_inputs(memo[0], key):
            return memo[1]
        ids = self.consistency_lap_ids()
        times = {i: float(self.lap_time(i)) for i in ids}
        matrix = self.corner_matrix()
        # Every crossing that is no lap of the Laps table, in that table's words: a ⊘ lap or a
        # crossing too brief to be one. A slow lap right after one says so (`story` AFTER A
        # LEFT-OUT LAP); a ⚠ dropout lap is a lap of the table, so it is not here.
        excluded = set(self.excluded_lap_ids())
        valid_set = set(valid)
        n = self.lap_count() if getattr(self, "laps", None) is not None else 0
        left_out = {i: story.AFTER_LEFT_OUT if i in excluded else story.AFTER_TOO_BRIEF
                    for i in range(n) if i not in valid_set}
        # The first TIMED lap (clean or ⊘, in session order): a crossing too brief to be a lap is
        # not one, so a sliver before it leaves it "(first lap)", never "(after a too-brief
        # crossing)". Lap 0 when there is no lap at all.
        first = min((i for i in range(n) if left_out.get(i) != story.AFTER_TOO_BRIEF), default=0)
        out = (story.slow_lap_notes(times, matrix, best, first_lap_id=first, left_out=left_out,
                                    provisional=provisional, clock_estimated=estimated),
               story.session_moments(times, matrix, best, provisional=provisional,
                                     clock_estimated=estimated))
        self._story_memo = (key, out)
        return out

    def phase_report(self) -> stats_service.PhaseReport | None:
        """The session-wide entry/apex/exit loss decomposition (the Stats page's
        "where the time goes" headline + the per-corner phase tooltips): for EVERY
        consistency lap except the best (its self-delta is zero), each corner's Δt-vs-best
        split into thirds via the SAME per-lap-aligned coaching.corner_phase_losses the coaching
        reasons use — then the per-corner MEDIAN triple + the positive-part session share
        (stats_service.phase_matrix). Generalizes the D2 extraction that previously ran for
        the median lap only. None without corners / a best lap / any comparable lap.

        Since COACHING-2 it is also every coaching row's Entry·Apex·Exit triple, read once per
        `coaching_opportunities` call — five of those a refresh — so it is MEMOIZED on the whole
        set of its inputs (`_same_inputs`: every lap's arrays and memoized warp, the best lap's, the
        corner partition, the counted cells). Nothing invalidates it; any upstream change misses.

        C4: a lap's triple for a corner counts only where that corner was matched on track at both
        edges on the lap AND on the best lap it is subtracted from — the cells the CORNERS table's
        Med loss beside this tooltip counts (`corner_report`). A third of an interpolated window is
        a third of a window that can be tenths of a second out."""
        ids = self.consistency_lap_ids()
        corner_list = self.corners.corner_list()
        best = self.best_lap_id()
        if not corner_list or best is None:
            return None
        basis = self.corners.basis()
        corner_dist_total = float(basis[1]) if basis is not None else None
        best_dist, _best_speed_kmh, best_elapsed = self._lap_arrays(best)
        if len(best_dist) < 2:
            return None
        # The corner windows live in the BEST lap's frame — its trace is the fixed reference
        # half of every (ref, comparison) pair (the same pairing coaching_opportunities builds).
        best_cols = self._lap_columns(best)
        _bt, best_xs, best_ys, _bv, best_cum = best_cols
        best_traces = (best_xs, best_ys, best_cum, best_xs, best_ys, best_cum)
        best_total = self.best_lap_total_distance()
        # Every lap's spatial warp is built from the WHOLE partition (corners.project_boundaries'
        # `frame`), so a phase window is the same window the Corners table measured. The warps come
        # from the corner service's MEMO (corner_model.lap_alignment), so this report shares them
        # with lap_corner_stats / segment_bests / the driving channels instead of re-running each
        # lap's spatial match for itself.
        phase_frame = [b for c in corner_list for b in (float(c.enter), float(c.exit))]
        best_align = (self.corners.lap_alignment(best, best_total)
                      if corner_dist_total and best_total else None)
        best_resolved = self.corners.lap_corner_resolved(best)
        # Every comparison lap's inputs, gathered before any arithmetic so they can key the memo.
        laps = []
        for i in ids:
            if i == best:
                continue
            dist, _speed_kmh, lap_elapsed = self._lap_arrays(i)
            if len(dist) < 2:
                continue
            lap_total = float(dist[-1])
            laps.append((i, dist, lap_elapsed, self._lap_columns(i),
                         self.corners.lap_alignment(i, lap_total) if corner_dist_total else None,
                         tuple(self.corners.lap_corner_resolved(i))))
        key = (corner_list, corner_dist_total, best, best_dist, best_elapsed, best_cols,
               best_total, best_align, tuple(best_resolved), tuple(laps))
        memo = getattr(self, "_phase_report_memo", None)
        if memo is not None and _same_inputs(memo[0], key):
            return memo[1]
        # The BEST lap's own three third-times per corner — the subtrahend of every phase triple
        # below, and identical for all of them. Hoisted out of the lap loop: it was being
        # re-integrated once per (lap, corner), which is half of this report's integration work
        # done 37 times over on the D24 0060 pair (coaching.corner_best_thirds).
        best_thirds = [coaching.corner_best_thirds(
            best_dist, best_elapsed, float(c.enter), float(c.exit),
            corner_dist_total=corner_dist_total, best_total=best_total,
            best_traces=best_traces, frame=phase_frame, best_align=best_align)
            for c in corner_list]
        triples_by_lap: list[list[tuple[float, float, float]]] = []
        for _i, dist, lap_elapsed, (_lt, lap_xs, lap_ys, _lv, lap_cum), lap_align, lap_resolved \
                in laps:
            lap_traces = (best_xs, best_ys, best_cum, lap_xs, lap_ys, lap_cum)
            lap_total = float(dist[-1])
            row: list[tuple[float, float, float]] = []
            for k, (c, thirds) in enumerate(zip(corner_list, best_thirds, strict=True)):
                if not (k < len(lap_resolved) and lap_resolved[k]
                        and k < len(best_resolved) and best_resolved[k]):
                    row.append((math.nan, math.nan, math.nan))   # not counted (see docstring)
                    continue
                ph = coaching.corner_phase_losses(
                    dist, lap_elapsed, best_dist, best_elapsed,
                    float(c.enter), float(c.exit),
                    corner_dist_total=corner_dist_total, lap_total=lap_total,
                    best_total=best_total,
                    lap_traces=lap_traces, best_traces=best_traces, frame=phase_frame,
                    lap_align=lap_align, best_align=best_align, best_thirds=thirds)
                row.append((ph.entry, ph.apex, ph.exit))
            triples_by_lap.append(row)
        report = (stats_service.phase_matrix([c.cid for c in corner_list], triples_by_lap)
                  if triples_by_lap else None)
        self._phase_report_memo = (key, report)
        return report

    def _brake_rows(self) -> list[dict]:
        """The per-lap D4 brake-point rows every braking surface reads: one dict per clean lap,
        cid → (onset_ref_m, commit_frac | None, metres_later).

        THE POINT OF THE EXTRACTION is that there is exactly one of these. The Stats ▸ BRAKING
        table and the coaching row's "Brake ~N m later" hint answered the SAME question and used to
        read different laps for it — the table a median over these rows, the hint the best lap's
        single application — so the app printed two numbers for one corner (coaching.py's
        brake-habit table is what that measured). L7 took the hint off the Coaching rows and L8
        retired the `coaching.BrakeHabit` that medianized this list for it, so BRAKING is the one
        surface that prints its metres (as the model's bound, `Bound m (est)`); the
        braking-direction line that replaced the hint reads its onsets from this list too
        (`_brake_rows_by_lap`). The fourth entry, the projected optimum, left with the habit: it
        was the only reader.

        Onsets are projected into the reference odometer (× ref_total/lap_total, the house
        normalized projection) so cross-lap spread measures driver scatter, not lap-length drift;
        `metres_later` is a LENGTH DIFFERENCE within one lap and needs no projection. [] without
        corners / g signal / clean laps.

        C5: A BRAKE POINT IS A WINDOW MEASUREMENT, so it counts only where the lap matched that
        corner on track at both edges (`CornerModel.lap_corner_resolved`). Everything the row
        carries is read inside the projected window — the brake event is the last onset inside
        [enter − lead, exit], and the optimum is this lap's `apex_dist` minus a braking distance
        computed from its `apex_speed` — so on an interpolated cell the whole row is measured
        against a boundary nobody matched. The effect on what is printed is SMALL and is reported
        as such: on the D24 0060 pair the BRAKING table's "m later" moved by at most 0.7 m (C9,
        21.1 → 20.4) against the 2.0 m the coaching hint itself called noise
        (`coaching_panel.BRAKE_HINT_MIN_M`), and 0062 did not move at all. It is applied anyway
        because it is one line, because the same window's grip column has counted this way since
        C4, and because every braking surface reads THIS list, so they stay one answer."""
        return [row for _lap, row in self._brake_rows_by_lap()]

    def _brake_rows_by_lap(self) -> list[tuple[int, dict]]:
        """`_brake_rows`, each row with the lap id it was read off — the one list, for the reader
        that pairs a lap's brake onset with that lap's own time through the corner
        (`coaching_brake_direction`)."""
        ids = self.consistency_lap_ids()
        corner_list = self.corners.corner_list()
        basis = self.corners.basis()
        if not corner_list or not ids or basis is None:
            return []
        ref_total = float(basis[1])
        index = {int(c.cid): k for k, c in enumerate(corner_list)}
        rows: list[tuple[int, dict]] = []
        for i in ids:
            bps = self.driving.lap_brake_points(i)
            if not bps:
                continue  # no g signal or nothing matched on this lap
            td = self._lap_time_dist(i)
            lap_total = float(td[1][-1]) if td is not None else 0.0
            scale = ref_total / lap_total if ref_total > 0 and lap_total > 0 else 1.0
            res = self.corners.lap_corner_resolved(i)

            def matched(cid: int, res=res) -> bool:
                k = index.get(int(cid))
                return k is not None and k < len(res) and bool(res[k])

            row = {
                bp.cid: (bp.actual_brake_dist * scale,
                         (bp.peak_decel_g / bp.a_max_g) if bp.a_max_g > 0 else None,
                         bp.metres_later)
                for bp in bps if matched(bp.cid)
            }
            # A lap that matched no corner contributes no row at all, exactly as a lap with no
            # detected brake event does — it lowers n, it never fakes a value.
            if row:
                rows.append((i, row))
        return rows

    def brake_report(self) -> list[stats_service.BrakeConsistency]:
        """Per-corner braking repeatability + commitment over the consistency laps (the
        Stats page's BRAKING table, whose last column is the brake-point model's bound), aggregated
        from `_brake_rows` — the one per-lap list every braking surface reads. [] without corners /
        g signal / clean laps. Not cached (read on load / re-segment only)."""
        rows = self._brake_rows()
        corner_list = self.corners.corner_list()
        if not rows or not corner_list:
            return []
        return stats_service.brake_consistency([c.cid for c in corner_list], rows)

    def coast_report(self) -> stats_service.CoastReport | None:
        """WHERE the coasting is (the Stats page's COASTING table): every clean lap's coasting
        spans split over the corner/straight partition and ranked by seconds per lap, with the
        places the laps cannot separate from the leader marked tied (stats.COAST_LEAD_ALPHA).

        The partition edges are the ones `straights_report` cuts at — each corner's enter/exit
        projected onto the lap through the corner service's memoized warp — and the spans are
        `driving.lap_coasting_spans`, the same ones the Coast s column and the DRIVING tiles sum.
        Both live on the lap's own GPS odometer and clock, so placing a coast on the track crosses
        no clock. None without corners / clean laps / a g signal (no coasting instrument at all —
        distinct from a report with no places, which is a session that did not coast). Not
        cached (read on load / re-segment only)."""
        rows = self._coast_rows()
        return None if rows is None else stats_service.coast_report(*rows)

    def _coast_rows(self) -> tuple[list[int], list[np.ndarray]] | None:
        """(corner cids, one row per clean lap of the 2N+1 partition pieces' coast seconds) — the
        matrix `coast_report` ranks, kept separate so a probe can shuffle or split exactly the rows
        the page reads (studio/dev/probes/p6_coast_places.py). None where `coast_report` is."""
        ids = self.consistency_lap_ids()
        corner_list = self.corners.corner_list()
        basis = self.corners.basis()
        if not corner_list or basis is None or not ids or self.driving.thresholds() is None:
            return None
        total_ref = float(basis[1])
        interior = [b for c in corner_list for b in (float(c.enter), float(c.exit))]
        rows = []
        for i in ids:
            dist, _speed_kmh, elapsed = self._lap_arrays(i)
            if len(dist) < 2 or float(dist[-1]) <= 0:
                continue
            total_lap = float(dist[-1])
            projected = corners_alg.project_boundaries(
                interior, total_ref, total_lap,
                alignment=self.corners.lap_alignment(i, total_lap))
            edges = [0.0, *projected.tolist(), total_lap]
            rows.append(stats_service.coast_seconds_by_piece(
                self.driving.lap_coasting_spans(i), edges, dist, elapsed))
        return ([c.cid for c in corner_list], rows) if rows else None

    def straights_report(self) -> list[stats_service.StraightStat]:
        """The straight-line report (the Stats page's STRAIGHTS table): per straight of the
        corner/straight partition, the session best/median/σ time + trap-speed stats + the
        preceding corner's exit-speed delta and leverage. Resurrects corners.segment_times'
        EVEN entries — computed since the corner model shipped, discarded until now (only
        the odd/corner entries were read). Same spatial projection + trace pairing as
        lap_corner_stats. [] without corners / a best lap / clean laps. Not cached (read on
        load / re-segment only)."""
        ids = self.consistency_lap_ids()
        corner_list = self.corners.corner_list()
        best = self.best_lap_id()
        basis = self.corners.basis()
        if not corner_list or best is None or basis is None or not ids:
            return []
        total_ref = float(basis[1])
        n = len(corner_list)
        _bt, best_xs, best_ys, _bv, best_cum = self._lap_columns(best)
        times_by_lap: list[list[float]] = []
        traps_by_lap: list[list[float]] = []
        exits_by_lap: list[list[float]] = []
        edges_by_lap: list[list[bool]] = []
        for i in ids:
            dist, speed_kmh, elapsed = self._lap_arrays(i)
            st = self.corners.lap_corner_stats(i)
            if len(dist) < 2 or len(st) != n:
                continue
            # Which corner edges this lap matched on track: a straight's time, trap speed and
            # exit Δ each count only where the edges they read were (C4, stats.straights_report).
            edges_by_lap.append(self.corners.lap_edge_resolved(i))
            _lt, lap_xs, lap_ys, _lv, lap_cum = self._lap_columns(i)
            traces = (best_xs, best_ys, best_cum, lap_xs, lap_ys, lap_cum)
            # The corner service's memoized warp — the same one lap_corner_stats just used two
            # lines up, so the straights and the corners partition ONE set of edges.
            seg = corners_alg.segment_times(corner_list, total_ref, dist, elapsed, traces,
                                            self.corners.lap_alignment(i, float(dist[-1])))
            times_by_lap.append([float(x) for x in seg[0::2]])  # the discarded even entries
            # Trap = the speed at each straight's END: the next corner's entry, and the
            # lap's own final-sample speed for the straight into the timing line.
            traps_by_lap.append([s.entry_speed for s in st] + [float(speed_kmh[-1])])
            exits_by_lap.append([s.exit_speed for s in st])
        best_stats = self.corners.lap_corner_stats(best)
        best_exits = ([s.exit_speed for s in best_stats]
                      if len(best_stats) == n else [float("nan")] * n)
        if not times_by_lap:
            return []
        return stats_service.straights_report(
            [c.cid for c in corner_list], times_by_lap, traps_by_lap,
            exits_by_lap, best_exits, edges_by_lap, self.corners.lap_edge_resolved(best))

    # ------------------------------------------------------ auto coaching summary (F10)
    # Composes the corner model, driving channels and consistency stats into the ranked
    # "opportunities". The math lives in studio/coaching.py; this accessor owns the pacer-side
    # extraction. Not cached (read on load / re-segment only).

    def coaching_opportunities(self) -> coaching.Opportunities:
        """The ranked coaching opportunities (F10): per corner, the MEDIAN time lost vs the
        best lap over the consistency laps (biggest first), with the dominant measured reason
        attached to every ranked row — its apex / braking / coasting levers medians over the same
        laps too (`_coaching_lap_inputs`, ADV-1), and its Entry·Apex·Exit thirds the phase
        report's median row (`phase_report`, COACHING-2). Deterministic and explainable (see
        studio/coaching.py).

        Returns an Opportunities with `enough=False` (empty rows) when there are fewer than
        coaching.MIN_LAPS valid, dropout-free laps — the friendly "need more laps" state, no
        crash. Composes only existing accessors: corners(), lap_corner_stats(),
        consistency_lap_ids(), corner_consistency(), lap_brake_events(), lap_coasting_spans(),
        best_lap_id(), lap_time(), phase_report().

        C5: only cells matched on track at both edges, on this lap AND on the best lap it is
        subtracted from, count towards a row (`CornerModel.lap_corner_resolved` — the rule in
        `coaching.summarize`'s block, and the one the CORNERS table has counted by since C4)."""
        ids = self.consistency_lap_ids()
        corner_list = self.corners.corner_list()
        best = self.best_lap_id()
        if not corner_list or best is None:
            return coaching.Opportunities(enough=False, n_laps=len(ids),
                                          median_lap_id=None, rows=[])
        n = len(corner_list)
        # Per candidate lap: lap time + the per-corner time-in-corner aligned to corner_list.
        # A degenerate lap projects to [] (len != n) — drop it from BOTH the id list and the
        # matrix so every row of corner_times_by_lap is aligned to candidate_lap_ids.
        cand_ids: list[int] = []
        lap_times: list[float] = []
        corner_times_by_lap: list[list[float]] = []
        resolved_by_lap: list[list[bool]] = []
        for i in ids:
            st = self.corners.lap_corner_stats(i)
            if len(st) != n:
                continue
            cand_ids.append(i)
            lap_times.append(self.lap_time(i))
            corner_times_by_lap.append([s.time for s in st])
            # C5: which of this lap's corner windows were matched on track at both edges. Rows
            # stay aligned to cand_ids because they are appended in the same branch.
            resolved_by_lap.append(self.corners.lap_corner_resolved(i))

        # The best lap's own per-corner time-in-corner (its self-delta is 0; we need the raw
        # times as the per-corner baseline the median loss is measured against).
        best_stats = self.corners.lap_corner_stats(best)
        if len(best_stats) != n:
            return coaching.Opportunities(enough=False, n_laps=len(cand_ids),
                                          median_lap_id=None, rows=[])
        best_corner_times = [s.time for s in best_stats]

        # Cross-lap σ of time-in-corner per cid (from the F6 ranking), as the LINE signal.
        sigmas_by_cid = {sp.cid: sp.sigma for sp in self.corner_consistency()}

        # ADV-1: the BRAKING / COASTING / APEX signals are the laps' habit — per corner, the median
        # over the counted laps of each lap's cell minus the best lap's (summarize) — so every
        # candidate lap's cells go in, not the median-time lap's alone.
        cells = self._coaching_lap_inputs(cand_ids)

        # COACHING-2: the Entry·Apex·Exit thirds are the median over the laps too — the phase
        # report's per-corner row, the numbers the Stats CORNERS tooltip shows, so the two surfaces
        # state one quantity. It used to be the median-time lap's thirds alone.
        report = self.phase_report()
        phases_by_cid = dict(zip(report.cids, report.rows, strict=True)) if report else {}

        return coaching.summarize(
            corners=corner_list,
            candidate_lap_ids=cand_ids,
            lap_times=lap_times,
            corner_times_by_lap=corner_times_by_lap,
            best_corner_times=best_corner_times,
            sigmas_by_cid=sigmas_by_cid,
            brake_time_by_lap=[cells[i][0] for i in cand_ids],
            coast_time_by_lap=[cells[i][1] for i in cand_ids],
            apex_by_lap=[cells[i][2] for i in cand_ids],
            best_brake_time=cells[best][0],
            best_coast_time=cells[best][1],
            best_apex=cells[best][2],
            # COACHING-5: the line signature's second half, the exit speed beside the apex.
            exit_by_lap=[cells[i][3] for i in cand_ids],
            best_exit=cells[best][3],
            phases_by_cid=phases_by_cid,
            # C5: which cells the loss, the evidence and the reach may count — this lap's matched
            # corners and the best lap's, since every one of those is a difference between the two.
            resolved_by_lap=resolved_by_lap,
            best_resolved=self.corners.lap_corner_resolved(best),
        )

    def _coaching_lap_inputs(self, lap_ids) -> dict[int, tuple[list[float], list[float],
                                                               list[float], list[float]]]:
        """Per lap in `lap_ids` AND the best lap, keyed by lap id: the four per-corner cells the
        coaching levers take their median over (ADV-1) — (time on the brakes, time coasting, apex
        speed km/h, exit speed km/h; the last for the line signature, COACHING-5), each aligned to
        `corners.corner_list()`. Laps whose `lap_corner_stats` do not
        cover every corner are skipped (`coaching_opportunities` drops them from its candidates).

        The brake and coast cells are `coaching.lap_window_inputs` on the lap's own odometer,
        clock and `driving.brake_on`, each corner window projected through that lap's MEMOIZED
        warp (`CornerModel.lap_alignment`) — never a derived one, and never the normalized scale
        (#289). The best lap's total is `best_lap_total_distance()`, the one its phase thirds and
        the old best-lap subtrahend used. Apex and exit speed are `lap_corner_stats`' on the local
        best baseline (not `apex_speed_delta`, which follows the reference baseline — D13).

        MEMOIZED PER LAP on the whole set of its inputs (`_same_inputs`), because
        `coaching_opportunities` runs five times a refresh and these cells were most of its cost
        (one `brake_time_on` per lap per corner). Nothing invalidates the memo: a re-segment or a
        reference change replaces the upstream objects and the next read recomputes."""
        corner_list = self.corners.corner_list()
        n = len(corner_list)
        best = self.best_lap_id()
        basis = self.corners.basis()
        corner_dist_total = float(basis[1]) if basis is not None else None
        frame = [b for c in corner_list for b in (float(c.enter), float(c.exit))]
        memo = self.__dict__.setdefault("_coaching_cells_memo", {})
        out: dict[int, tuple[list[float], list[float], list[float], list[float]]] = {}
        for i in list(lap_ids) + ([best] if best is not None else []):
            if i in out:
                continue
            st = self.corners.lap_corner_stats(i)
            if len(st) != n:
                continue
            if i == best:
                lap_total = self.best_lap_total_distance()
            else:
                td = self._lap_time_dist(i)
                lap_total = float(td[1][-1]) if td is not None else None
            dist, _speed_kmh, elapsed = self._lap_arrays(i)
            events, spans = self.driving.lap_brake_events(i), self.driving.lap_coasting_spans(i)
            brake_on = self.driving.lap_brake_on(i)
            align = self.corners.lap_alignment(i, lap_total) if lap_total else None
            key = (corner_list, corner_dist_total, lap_total, st, dist, elapsed, events, spans,
                   brake_on, align)
            got = memo.get(i)
            if got is not None and _same_inputs(got[0], key):
                out[i] = got[1]
                continue
            brake, coast = coaching.lap_window_inputs(
                corner_list, events, spans, dist, elapsed, brake_on,
                corner_dist_total=corner_dist_total, lap_total=lap_total, frame=frame, align=align)
            out[i] = (brake, coast, [float(s.apex_speed) for s in st],
                      [float(s.exit_speed) for s in st])
            memo[i] = (key, out[i])
        return out

    def coaching_brake_direction(self) -> dict:
        """Per corner, which way the clean laps' brake onset went with their time through the
        corner, keyed by cid → coaching.BrakeDirection: the MEASURED braking line on the Coaching
        rows since L7 retired the estimated "brake ~N m later" there (see coaching.BrakeDirection).
        Empty {} without corners / a g signal / clean laps; a corner with too few pairs is absent.

        Both halves are the app's own: the onset is `_brake_rows`' (the list Stats ▸ BRAKING
        medianizes — clean laps, a corner matched on track, the reference odometer) and the time is
        that SAME lap's `lap_corner_stats` time, the one every coaching "Time lost" is a median
        of. Not cached (read on load / re-segment / a unit or palette change only)."""
        corner_list = self.corners.corner_list()
        index = {int(c.cid): k for k, c in enumerate(corner_list)}
        pairs: dict[int, list[tuple[float, float]]] = {}
        for lap, row in self._brake_rows_by_lap():
            st = self.corners.lap_corner_stats(lap)
            for cid, entry in row.items():
                k = index.get(int(cid))
                if k is None or k >= len(st) or not np.isfinite(st[k].time):
                    continue
                pairs.setdefault(int(cid), []).append((float(entry[0]), float(st[k].time)))
        return coaching.brake_directions(pairs)

    # ------------------------------------------------------- the focus list (the training loop)
    def focus_samples(self, windows, method: str = focus.METHOD_MATCHED
                      ) -> list[focus.CornerSample | None]:
        """Per (enter_frac, exit_frac) window, this session's median / IQR / lap count over the
        CLEAN laps — the one measurement both halves of a cross-session comparison go through.

        MEASURED THE WAY THE CORNERS TABLE MEASURES (QA LOOK-10, `focus.METHOD_MATCHED`). A
        window's edges sit on THIS session's reference lap at the same fractions, and each lap's
        time through it is read between the lap's spatial matches of those two edges (the corner
        service's warp, `CornerModel.lap_alignment`), counting only the laps where BOTH edges
        matched on track — the rule `lap_corner_resolved` applies to a corner. A window promoted
        from this session IS a corner's window, so its sample is that corner's CORNERS row, bit
        for bit: on the owner's MK_18_09 the debrief quoted C5/C2/C8 at 5.20 / 2.39 / 2.61 s "over
        19 laps" beside the Stats page's 5.18 / 2.43 / 2.61 s, and C2 was matched on 16 of the 19.
        `CornerSample.n_of` is how many laps were measured at all (the "of 19").

        `method=focus.METHOD_FRACTION` is the instrument a v1 focus list's baselines were measured
        with, kept so such a list is re-measured by the method that made it (`focus._migrate`).

        The window is a FRACTION of the lap odometer, not metres and not a corner id, because the
        corner partition is re-derived per session: between the two working-set recordings
        focus.py measures, C1's own window grew 173.4 m → 179.5 m and with it its own-window
        median time by +0.170 s, none of which the driver did (studio/focus.py). Measured over one
        stored window instead, the same corner is −0.029 s. Each lap projects the fractions onto its
        own total, exactly as `lap_corner_stats`
        projects a corner window, and the seconds come off that lap's own elapsed clock (the v1
        instrument; the matched one reads them between the lap's matches of the window's edges)."""
        if method == focus.METHOD_FRACTION:
            laps = []
            for lid in self.consistency_lap_ids():
                dist, _speed_kmh, elapsed = self._lap_arrays(lid)
                if dist is not None and elapsed is not None:
                    laps.append((dist, elapsed))
            return [focus.sample_window(t) for t in focus.window_times(windows, laps)]
        basis = self.corners.basis()
        if basis is None or not basis[0]:
            return [None for _ in windows]
        corner_list, total_ref = basis
        frame = {float(b) for c in corner_list for b in (c.enter, c.exit)}

        def place(frac) -> float:
            # A corner's own boundary when the fraction lands on one (a window promoted here), so
            # the full-partition warp the CORNERS table reads is the one read.
            d = float(frac) * float(total_ref)
            near = min(frame, key=lambda b: abs(b - d))
            return near if abs(near - d) <= 1e-6 else d

        edges = [(place(f0), place(f1)) for f0, f1 in windows]
        extra = tuple(sorted({d for pair in edges for d in pair if d not in frame}))
        # A window with ONE edge on a boundary and one off it needs both edges as knots, and
        # neither warp above has them: `full` lacks the off-grid edge and `extra` the on-grid one,
        # so before this fix every lap was skipped and the verdict said "0 clean laps through it today"
        # (boundaries sit on a 0.75 m grid, so a stored edge lands on one of today's often: 16 of
        # 112 windows over the demo and 8 synthetic sessions, both orders). Those windows get
        # their own warp over `extra` plus their on-grid edges; the other two kinds keep theirs,
        # so their numbers stay bit-identical. A per-boundary match does not depend on the other
        # knots (`corners._spatial_matches`), so each edge lands where it lands in any warp.
        mixed = tuple(sorted({*extra, *(d for d0, d1 in edges
                                        if (d0 in frame) != (d1 in frame) for d in (d0, d1))}))
        times: list[list[float]] = [[] for _ in windows]
        n_of = [0] * len(windows)
        for lid in self.consistency_lap_ids():
            dist, _speed_kmh, elapsed = self._lap_arrays(lid)
            if dist is None or elapsed is None or len(dist) < 2 or float(dist[-1]) <= 0:
                continue
            total_lap = float(dist[-1])
            full = self.corners.lap_alignment(lid, total_lap)
            own = self.corners.lap_alignment(lid, total_lap, extra) if extra else None
            one_on = own if mixed == extra else self.corners.lap_alignment(lid, total_lap, mixed)
            for k, (d0, d1) in enumerate(edges):
                n_of[k] += 1
                on_grid = (d0 in frame) + (d1 in frame)
                align = full if on_grid == 2 else own if on_grid == 0 else one_on
                if align is None or not bool(np.isin([d0, d1], align[0]).all()):
                    continue        # an edge interpolated, not matched: counted, never timed
                m0, m1 = np.interp([d0, d1], align[0], align[1])
                times[k].append(float(np.interp(m1, dist, elapsed) - np.interp(m0, dist, elapsed)))
        return [focus.sample_window(t, n_of=n) for t, n in zip(times, n_of, strict=True)]

    def focus_items(self, cids: list[int], entry: dict) -> list[focus.FocusItem]:
        """Promote `cids` (corner ids of THIS session) into persistable focus items.

        `entry` is this recording's library entry (`library_entry`) — the identity + trust facts
        come from there so the focus store, the library row and the session record all key off one
        definition of "which recording is this". The baseline numbers are measured HERE, by
        `focus_samples`, so the stored median is the same statistic the next session will produce
        for the same window rather than the corner service's differently-projected one (their
        per-corner medians run 0.00–0.01 s apart on 0064 and 0.00–0.01 s apart on 0068 since QA LOOK-10 made them one instrument, the rest being the laps its resolved gate leaves out; before it, 0.01–0.17 and 0.01–0.07 s, the
        working-set pair focus.py's tables measure, which is the size of the thing being compared).
        Since QA LOOK-10 that one statistic IS the corner service's (`focus.METHOD_MATCHED`).

        Corners with no usable window, or no clean lap through it, are dropped rather than stored
        with a fabricated baseline — the whole point of the item is the number it carries."""
        by_cid = {c.cid: c for c in self.corners.corner_list()}
        basis = self.corners.basis()
        total = float(basis[1]) if basis is not None else 0.0
        rows = {r.cid: r for r in self.coaching_opportunities().rows}
        chosen = [by_cid[cid] for cid in cids if cid in by_cid]
        if not chosen or total <= 0:
            return []
        windows = [(c.enter / total, c.exit / total) for c in chosen]
        samples = self.focus_samples(windows)
        items: list[focus.FocusItem] = []
        for c, (f0, f1), sample in zip(chosen, windows, samples, strict=False):
            if sample is None:
                continue
            row = rows.get(c.cid)
            items.append(focus.FocusItem(
                cid=int(c.cid), direction=int(c.direction), enter_frac=float(f0),
                exit_frac=float(f1), median_s=sample.median, iqr_s=sample.iqr,
                n_laps=sample.n_laps, n_of=int(sample.n_of or sample.n_laps),
                time_lost=float(row.time_lost) if row is not None else 0.0,
                reason=row.reason.kind if row is not None else coaching.REASON_NONE,
                reach=row.evidence.reach if row is not None else coaching.REACH_UNKNOWN,
                fingerprint=str(entry.get("fingerprint") or ""), date=entry.get("date"),
                lap_total=total, verified=bool(entry.get("verified", False)),
                degraded=bool(entry.get("degraded", False)),
                start_ms=int(self._wall_clock_ms()[0]), rotation=self._lap_rotation()))
        return items[:focus.MAX_ITEMS]

    def _lap_rotation(self) -> int:
        """Which way round this session's laps run, off its corners (`focus.lap_rotation`)."""
        basis = self.corners.basis()
        return focus.lap_rotation(c.direction * c.turn_deg for c in basis[0]) if basis else 0

    def focus_report(self, items: list[focus.FocusItem], entry: dict,
                     records: dict | None = None,
                     list_track: str | None = None) -> focus.Report:
        """Re-measure every stored focus item on THIS session and hand back the gated verdict.

        `records` is the loaded session-record store (`session_record.load()`), which is what the
        like-for-like gate reads: PR #258's rule is that a comparison with no record on either side
        is not known to be like-for-like, and this feature says so instead of staying silent. The
        gating itself is `focus.verdict` — pure, so the refusals are unit-testable without a
        recording."""
        if not items:
            # Nothing to re-measure, but whether today's corners may start a list is still asked.
            return focus.Report(track=list_track or entry.get("track"),
                                baseline_refusal=focus.baseline_refusal(self.focus_trust(entry)),
                                now_day=focus.open_day(entry.get("date")))
        # Each item re-measured by the instrument its baseline was measured with.
        samples: list[focus.CornerSample | None] = [None] * len(items)
        for method in {i.method for i in items}:
            idx = [k for k, i in enumerate(items) if i.method == method]
            got = self.focus_samples([(items[k].enter_frac, items[k].exit_frac) for k in idx],
                                     method)
            for k, sample in zip(idx, got, strict=True):
                samples[k] = sample
        store = records if records is not None else {}
        return focus.verdict(items, self.focus_context(entry, list_track), samples, store)

    def focus_context(self, entry: dict, list_track: str | None = None) -> dict:
        """THIS session's facts a focus verdict reads (``focus.verdict``'s `now_ctx`): identity and
        trust off its library `entry`, its lap odometer, and its first GPS fix's wall clock
        (`start_ms`), which orders two sessions of one day where the date cannot (QA REG-1)."""
        return {
            "list_track": list_track or entry.get("track"),
            "track": entry.get("track"),
            "fingerprint": str(entry.get("fingerprint") or ""),
            "date": entry.get("date"),
            "start_ms": int(self._wall_clock_ms()[0]),
            "lap_total": float(basis[1]) if (basis := self.corners.basis()) else 0.0,
            # Today's corners as lap fractions with their hand: `focus.layout_check` asks whether
            # the one over each stored window turns the way it did (another layout does not).
            "corners": [(c.enter / basis[1], c.exit / basis[1], int(c.direction))
                        for c in basis[0]] if basis and basis[1] > 0 else None,
            # …and which way round its laps run: the same tarmac reversed passes the hand test
            # on the corners that happen to line up (`focus.layout_check`).
            "rotation": self._lap_rotation(),
            **self.focus_trust(entry),
        }

    def focus_trust(self, entry: dict) -> dict:
        """The trust half of `focus_context`: the entry's two flags, and what makes the timing
        untrusted with its measure (`TimingQuality.untrusted`), for `focus.baseline_refusal`."""
        return {"verified": bool(entry.get("verified", False)),
                "degraded": bool(entry.get("degraded", False)),
                "untrusted": self.timing_quality.untrusted()}

    # Driving channels (brake/coast/grip + thresholds, F5/D3/D4/D5) are the `session.driving`
    # service (studio/driving_channels.py); per-lap caches clear on re-segment, the thresholds
    # survive (they depend only on the constant g series). Consumers call session.driving.thresholds()
    # / .lap_brake_events(lap) / .lap_grip_utilization(lap) etc. directly — no Session forwarders.

    def library_entry(self, paths: list[str]) -> dict:
        """Build this recording's session-library entry (F8) — a plain dict fed to the
        pacer-free ``studio.library`` index. PACER stays on THIS side of the seam (the values
        come from Session accessors); library.py never imports pacer.

        Identity: the recording's CHAPTER-INVARIANT fingerprint, derived from the FIRST chapter's
        stem (via ``chapters.discover_siblings`` — the same recording-not-file rule the timing-line
        sidecar uses) by ``library.fingerprint``, which strips the chapter index so a single-chapter
        open and a full chaptered open of the same recording share ONE entry (the duration, which
        differs between those two opens, is deliberately NOT in the key). `paths` are the file
        path(s) as opened, stored ABSOLUTE so the dialog's file-exists check is cwd-independent.

        TRUST flags (library schema v2) are sourced from the live Session here (pacer stays on this
        side of the seam): ``verified`` = ``timing_verified`` (a trusted start/finish line),
        ``degraded`` = ``timing_quality.degraded`` (ESTIMATED absolute timing), and ``dropout`` =
        THIS ENTRY'S BEST LAP had an interior GPS dropout. All three describe the ``best`` the
        entry carries, because that is the only value the library gates on — it keeps an
        untrustworthy "best" out of the per-track PB progression (see library.is_trustworthy)."""
        first = chapters.discover_siblings(paths[0])[0] if paths else ""
        stem = os.path.splitext(os.path.basename(first))[0] if first else ""
        best_id = self.best_lap_id()
        best = self.lap_time(best_id) if best_id is not None else None
        return {
            "fingerprint": library.fingerprint(stem),
            "stem": stem,
            "track": self.track_name,
            "date": self.session_date(),
            # The first fix's UTC clock (0 = none, dropped on store): what tells another camera's
            # recording with this GoPro number apart without trusting a local date (library.identity).
            "start_ms": int(self._wall_clock_ms()[0]),
            # Read by library.identity only, never stored (`_norm_entry` drops them): where this
            # open's measurement ENDS and which chapter file its first kept fix is in — what it
            # MEASURED, not what it was handed (a not-video chapter 1 is skipped, a stationary one
            # trimmed), so a row that starts at that same chapter can be held to its own clock.
            "end_ms": int(self._wall_clock_ms()[1]),
            "start_chapter": self._first_kept_chapter(),
            # Which way round the laps ran (0 = can't tell, dropped on store): a PB is compared
            # only with sessions run the same way round (library "THE OTHER WAY ROUND").
            "rotation": self._lap_rotation(),
            "lap_count": len(self.valid_lap_ids()),
            "best": best,
            "theoretical": self.theoretical_best(),
            # Which ideal-lap maths measured `theoretical` — also when it came out None, which is
            # then THIS build finding no corners rather than an older one (QA NEW-8 / LOOK-4).
            "ideal_version": corner_model.IDEAL_VERSION,
            "verified": bool(self.timing_verified),
            "degraded": bool(self.timing_quality.degraded),
            # Whether the entry's BEST lap itself had a GPS dropout — the exact question the
            # consumer asks (library.is_trustworthy / trust_label: "a GPS dropout BEST").
            # This used to be "ANY valid lap has a dropout", which excluded a perfectly clean
            # best from the PB history whenever any OTHER lap dropped a fix — the app then
            # celebrated a PB the library simultaneously rejected, showed an empty progression
            # chart, and would crown a slower clean session as the track PB later. Normally
            # False, since bests.best_candidate_ids already excludes dropout laps.
            "dropout": bool(best is not None and best_id in self.dropout_lap_ids()),
            "paths": [os.path.abspath(p) for p in paths],
            # The chapter numbers this load could NOT read (`skipped_chapters`): every sentence
            # about the row's best says it is the best among the laps read
            # (`library.unread_qualifier`), and `library._keeps` takes them off the row's coverage,
            # so the row never displaces one that read them. Absent when none was skipped, so a
            # whole load's row is byte for byte what it always was; `paths` stays every chapter
            # handed, as every version wrote it.
            **({"unread": nums} if (nums := chapters.unread_numbers(
                getattr(self, "skipped_chapters", None) or [])) else {}),
            # Transient, read by `library.upsert` only (never stored): the chapters found NOT
            # VIDEO, which no version ever read, so they are no coverage on either side.
            **({"never_read": names} if (names := [
                os.path.basename(p) for p, why in (getattr(self, "skip_reasons", None) or {}).items()
                if why == chapters.SKIP_NOT_VIDEO]) else {}),
        }

    def _lap_time_dist(self, lap_id: int):
        """Cached (times, dists) for a lap: telemetry seconds + per-lap odometer (metres),
        both monotonic and aligned. The single source the cursor↔video conversions interpolate
        on — built once per lap, cleared on re-segment. Returns None if the lap is degenerate."""
        td = self._lap_time_dist_elapsed(lap_id)
        if td is None:
            return None
        times, dists, _elapsed = td
        return times, dists

    def _lap_time_dist_elapsed(self, lap_id: int):
        """Cached (times, dists, elapsed) for a lap. `elapsed` (= times - times[0]) is computed
        ONCE here so the per-tick delta math (delta_at_time / delta_between, each ~30 Hz) reads it
        instead of re-subtracting times[0] every call. Cleared on re-segment. None if degenerate."""
        td = self._dist_cache.get(lap_id)
        if td is None:
            # times + cum_distances come from the one bulk lap_columns crossing (both have length
            # lap.count(), so the former m = min(count, len(cum_distances)) is just that length).
            # Slice defensively to the shorter of the two to keep the exact <2-degenerate guard.
            all_times, _xs, _ys, _full_speed, cum = self._lap_columns(lap_id)
            m = min(len(all_times), len(cum))
            if m < 2:
                return None
            times = all_times[:m].copy()
            dists = cum[:m].copy()
            elapsed = times - times[0]
            td = (times, dists, elapsed)
            self._dist_cache[lap_id] = td
        return td

    # ----------------------- cursor scrub / video sync / map nearest: the Timeline conversions
    # The cursor/plot-x <-> telemetry-time, telemetry-time -> trace-index/lap, and map (x,y) -> trace
    # conversions live in the `session.timeline` sub-object (studio/timeline.py); these stay as thin
    # delegators so the call sites + the tests that monkey-patch s.lap_at_time keep working. Pass
    # active_baseline_total_distance() as best_distance for the shared-distance axis.
    def media_time_at_plot_x(self, lap_id: int, x: float, mode: str,
                             best_distance: float | None = None) -> float | None:
        return self.timeline.media_time_at_plot_x(lap_id, x, mode, best_distance)

    def plot_x_at_media_time(self, lap_id: int, t: float, mode: str,
                             best_distance: float | None = None) -> float | None:
        return self.timeline.plot_x_at_media_time(lap_id, t, mode, best_distance)

    # -------------------------------------------------------- plot series glue
    def _lap_arrays(self, lap_id):
        """(dist, speed_kmh, elapsed) numpy arrays for a lap, aligned to the min length.

        Arc-length basis: cum_distances is the per-lap odometer (monotonic), full_speed is
        m/s (→ km/h), elapsed is seconds from the lap's first point. Aligning to the shortest
        of the three guards against the C++ arrays disagreeing in length by one.

        `dist`/`elapsed` are reused from the cached `_lap_time_dist_elapsed` (the same per-lap
        odometer + seconds-from-start the cursor↔video conversions interpolate on), so they're
        built once per lap. `speed_kmh` is the bulk `full_speed` column (m/s) scaled to km/h — the
        whole row set comes from the one `lap_columns` crossing (`_lap_columns`), replacing the
        former per-point `pts[i].point.full_speed` loop. A degenerate lap (<2 points, where the
        shared cache returns None) falls back to the same short arrays as before — `delta()`, the
        sole caller, filters those out with its `len(dist) >= 2` check."""
        all_times, _xs, _ys, full_speed, cum = self._lap_columns(lap_id)
        td = self._lap_time_dist_elapsed(lap_id)
        if td is None:  # <2 points: reproduce the original short-array output exactly
            m = min(len(cum), len(all_times))
            dist = cum[:m].copy()
            speed_kmh = full_speed[:m] * 3.6
            t0 = all_times[0] if m else 0.0
            elapsed = all_times[:m] - t0
            return dist, speed_kmh, elapsed
        _times, dist, elapsed = td
        m = len(dist)
        speed_kmh = full_speed[:m] * 3.6
        return dist, speed_kmh, elapsed

    # ------------------------------------------------ the Δ family's frame (TRUTH-10, move 10)
    # Every Δ compares two laps AT THE SAME PLACE ON TRACK, and "the same place" is read off ONE
    # warp per lap: the monotone map `CornerModel.lap_alignment` builds from the corner boundaries,
    # the one the Corners table's windows are projected through. Before this the Δ family paired
    # laps at equal odometer FRACTION (s = dist / dist[-1]), which spreads a lap's extra metres
    # evenly around the lap: a line change through one corner then showed up as time lost all
    # over the lap, and the rise of the trace through that corner read 0.069 s where the truth was
    # 0.128 s (the next-level review's DOMAIN-1). On the warp the rise through a corner is the
    # table's time lost for that corner, the endpoints still map onto each other (the timing line
    # is one physical point on every lap), so s = 1 is still the lap-time difference.
    #
    # The hub is the LOCAL best lap (the corner partition's frame). A cross-recording reference is
    # joined to it by `CornerModel.reference_alignment` — the same search against the reference's
    # trace moved into this session's frame — and every lap reaches the reference through the best
    # lap. Where a warp cannot be built (no corner basis, no spatial match) the map is the
    # normalized fraction, exactly as before. All of it is memoized: `delta_at_lap` runs per frame
    # in playback and export and reads the memo, never the spatial search.
    def _warp_to_best(self, lap_id: int) -> corners_alg.Alignment | None:
        """(knot_best, knot_lap): `lap_id`'s odometer as a monotone piecewise-linear function of
        the LOCAL best lap's (the `CornerModel.lap_alignment` knots; the normalized map where there
        is none; the identity for the best lap itself). None when either lap is degenerate.

        MEMOIZED PER LAP on its whole input set (`_same_inputs`: the best lap, both totals and the
        corner service's memoized warp object), so it needs no invalidation of its own. None too
        for a Session that cannot read traces (`_reads_traces`): every caller then keeps the
        normalized fraction it used before the warp, reading only what that path reads."""
        if not self._reads_traces():
            return None
        best = self.best_lap_id()
        if best is None:
            return None
        td = self._lap_time_dist_elapsed(lap_id)
        btd = self._lap_time_dist_elapsed(best)
        if td is None or btd is None:
            return None
        total_lap, total_best = float(td[1][-1]), float(btd[1][-1])
        if total_lap <= 0 or total_best <= 0:
            return None
        align = None if lap_id == best else self.corners.lap_alignment(lap_id, total_lap)
        memo = getattr(self, "_warp_memo", None)
        if memo is None:  # bare-Session (no-__init__) test path
            memo = self._warp_memo = {}
        got = memo.get(lap_id)
        # `_same_inputs` spelled out: this runs per frame, and the generic walk cost ~2 µs of it.
        if (got is not None and got[3] is align and got[0] == best and got[1] == total_lap
                and got[2] == total_best):
            return got[4]
        if align is not None and abs(float(align[0][-1]) - total_best) <= 1e-6:
            out = align
        else:  # the identity (best lap) or the normalized map: one straight segment
            out = (np.array([0.0, total_best]), np.array([0.0, total_lap]))
        memo[lap_id] = (best, total_lap, total_best, align, out)
        return out

    def _reads_traces(self) -> bool:
        """Whether this Session can read lap traces (`_lap_columns`), which every warp is built
        from. False only for a bare `Session.__new__` double that stubs the Δ inputs alone
        (`_lap_arrays` / `_lap_time_dist_elapsed`, or the `_dist_cache` `tests/_synthetic.py`'s
        `bare_session` seeds); its Δ family keeps the normalized fraction, exactly as
        `CornerModel.lap_alignment` does for a lap with no usable trace pair."""
        return "_lap_columns" in vars(self) or hasattr(self, "_cols_cache")

    def _best_to_reference(self) -> corners_alg.Alignment | None:
        """(knot_best, knot_ref): the adopted cross-recording reference lap's odometer as a function
        of the local best lap's — `CornerModel.reference_alignment`, or the normalized map when it
        could not be built. None when no reference is loaded or either lap is degenerate."""
        ref = self._ref
        if ref is None or not self._reads_traces():
            return None
        best = self.best_lap_id()
        if best is None:
            return None
        btd = self._lap_time_dist_elapsed(best)
        if btd is None or len(ref.dist) < 2:
            return None
        total_best, total_ref = float(btd[1][-1]), float(ref.dist[-1])
        if total_best <= 0 or total_ref <= 0:
            return None
        align = self.corners.reference_alignment()
        key = (ref, best, total_best, align)
        got = getattr(self, "_ref_warp_memo", None)
        if got is not None and _same_inputs(got[0], key):
            return got[1]
        if align is not None and abs(float(align[0][-1]) - total_best) <= 1e-6:
            out = align
        else:
            out = (np.array([0.0, total_best]), np.array([0.0, total_ref]))
        self._ref_warp_memo = (key, out)
        return out

    def _baseline_warp(self, lap_id: int) -> corners_alg.Alignment | None:
        """(knot_base, knot_lap): `lap_id`'s odometer as a function of the ACTIVE Δ baseline's —
        the local best lap's (`_warp_to_best`), or, with a cross-recording reference loaded, the
        reference lap's: the lap's warp composed with `_best_to_reference`, exactly (the knot set
        is the union of both warps' knots, and both maps are linear between knots). The x axis of
        every distance-mode chart is this baseline odometer. None when there is no baseline."""
        w = self._warp_to_best(lap_id)
        if w is None or self._ref is None:
            return w
        rw = self._best_to_reference()
        if rw is None:
            return None
        memo = getattr(self, "_base_warp_memo", None)
        if memo is None:
            memo = self._base_warp_memo = {}
        got = memo.get(lap_id)
        if got is not None and got[0][0] is w and got[0][1] is rw:
            return got[1]
        kb = np.union1d(w[0], rw[0])
        out = (np.interp(kb, rw[0], rw[1]), np.interp(kb, w[0], w[1]))
        memo[lap_id] = ((w, rw), out)
        return out

    def _grid_on_lap(self, lap_id: int, warp: corners_alg.Alignment, x_grid: np.ndarray):
        """`lap_id`'s odometer at each baseline odometer of `x_grid` (`delta`'s x_dist), through
        its `warp` — memoized per lap on the warp object and the grid's end, so a redraw pays two
        interps per lap as it did before the warp rather than three."""
        memo = getattr(self, "_grid_memo", None)
        if memo is None:
            memo = self._grid_memo = {}
        got = memo.get(lap_id)
        end = float(x_grid[-1])
        if got is not None and got[0] is warp and got[1] == end:
            return got[2]
        d_lap = np.interp(x_grid, warp[0], warp[1])
        memo[lap_id] = (warp, end, d_lap)
        return d_lap

    def lap_distance_on_baseline(self, lap_id: int, d):
        """Where `lap_id`'s odometer position(s) `d` (m, scalar or array) sit on the ACTIVE Δ
        baseline's odometer — the distance-mode x of the speed/Δ charts (`delta`'s x grid is
        s × that baseline's total). None when there is no baseline. The brake glyphs, coast bands
        and pedal band use it, so they sit where the Δ and speed curves put the same place. None
        too when the lap has no warp (`_real_warp`): the caller's own fraction × the baseline
        total is then that place, bit for bit what it drew before."""
        w = _real_warp(self._baseline_warp(lap_id))
        if w is None:
            return None
        return np.interp(d, w[1], w[0])

    _DELTA_GRID_N = 400  # samples on the normalized-distance grid (smooth + cheap to render)
    # The grid itself is CONSTANT — build it once as a class attribute, not per call: the ~30 Hz
    # tick's delta_to_ideal_at was rebuilding this np.linspace every frame. Read-only so the shared
    # array can't be mutated (every use is np.interp or a fresh `s_grid * total`, none in-place).
    _DELTA_S_GRID = np.linspace(0.0, 1.0, _DELTA_GRID_N)
    _DELTA_S_GRID.flags.writeable = False

    def delta(self, lap_ids, x_mode: str = "distance") -> tuple[int, LapSeries, LapSeries] | None:
        """Returns (best_lap_id, speed_series, delta_series) for the speed + delta plots, which
        SHARE one x-linked axis. Always references the GLOBAL best lap (a single selected lap
        still shows a meaningful delta, not a flat zero).

        Laps are aligned ON TRACK (TRUTH-10): the grid is the baseline lap's odometer
        d = s × total, s ∈ [0,1], and each lap is read at the position its warp puts there
        (`_baseline_warp`): delta_lap(d) = elapsed_lap(warp_lap(d)) − elapsed_best(d). The warp
        anchors both timing lines, so s=1 is still the laptime difference shown in the table, and
        its knots are the Corners table's own boundaries, so the rise through a corner is that
        corner's time lost in the table. (It was the equal-FRACTION pairing until TRUTH-10; see
        the block above `_warp_to_best`.)

        `x_mode` selects the shared x-axis:
          * 'distance' — x = s × best_total_distance (m), identical for every lap.
          * 'time' — x = elapsed_lap(s) (s into the lap), each lap's own x. Δ y-values are
            identical to distance mode.
        F7: a cross-recording reference replaces the local best as the baseline and is returned
        under the sentinel `REFERENCE_ID`. Dormant => byte-identical to before.
        """
        ids = [i for i in lap_ids if 0 <= i < self.laps.laps_count()]
        ref_arrays = self._ref_arrays()  # None unless a cross-recording reference is loaded
        if ref_arrays is None:
            best = self.best_lap_id()
            if not ids or best is None:
                return None
        else:
            # The reference replaces the local best as the baseline; it has no local id, so use
            # the sentinel and never require a local best to exist.
            best = REFERENCE_ID
            if not ids:
                return None

        arrays = {}
        local_ids = set(ids) if ref_arrays is not None else set(ids) | {best}
        for lid in local_ids:
            dist, speed_kmh, elapsed = self._lap_arrays(lid)
            if len(dist) >= 2 and dist[-1] > 0:
                arrays[lid] = (dist, speed_kmh, elapsed)
        if ref_arrays is not None:
            r_dist, r_speed, r_elapsed = ref_arrays
            if len(r_dist) >= 2 and r_dist[-1] > 0:
                arrays[REFERENCE_ID] = (r_dist, r_speed, r_elapsed)
        if best not in arrays:
            return None

        # Common grid in the BASELINE lap's normalized distance [0,1]; every other lap is read at
        # the place its warp puts each grid point, and the last point (s=1) is the finish line
        # for all (the warp's end anchor).
        s_grid = self._DELTA_S_GRID
        best_dist, _, best_elapsed = arrays[best]
        # Distance mode keeps the x-axis in metres via the baseline lap's distance (one shared
        # x): the local best normally, or the cross-recording reference's distance when active.
        # `best_dist[-1]` here is exactly `active_baseline_total_distance()` (the same baseline
        # array) — the distance-mode cursor mappers read that accessor so they agree with this
        # grid even when the reference and local-best totals differ (the D12 single-source).
        x_dist = s_grid * float(best_dist[-1])
        best_elapsed_on_grid = np.interp(s_grid, best_dist / best_dist[-1], best_elapsed)

        speed, delta = {}, {}
        for lid, (dist, speed_kmh, elapsed) in arrays.items():
            warp = None if lid == best else _real_warp(self._baseline_warp(lid))
            if warp is None:  # the baseline itself, or a lap with no warp: the fraction
                s_lap = dist / dist[-1]  # this lap's own distance fraction, spans [0,1]
                spd_on_grid = np.interp(s_grid, s_lap, speed_kmh)
                elapsed_on_grid = np.interp(s_grid, s_lap, elapsed)
            else:  # this lap's odometer at the baseline's grid positions, through its warp
                d_lap = self._grid_on_lap(lid, warp, x_dist)
                spd_on_grid = np.interp(d_lap, dist, speed_kmh)
                elapsed_on_grid = np.interp(d_lap, dist, elapsed)
            # Time mode: each lap's own elapsed time at each s (time-into-lap, starts at 0).
            # Distance mode: the shared s × best_distance metres.
            x = elapsed_on_grid if x_mode == "time" else x_dist
            speed[lid] = (x, spd_on_grid)
            # delta at s=1 == this lap's elapsed(1) - best elapsed(1) == laptime difference.
            delta[lid] = (x, elapsed_on_grid - best_elapsed_on_grid)
        return best, speed, delta

    # ----------------------------------------------- ideal lap (D1)
    def ideal_segment_bests(self) -> corner_model.SegmentBests | None:
        """The ideal lap's SEGMENT COMPOSITE — the per-segment minima, donors, per-lap matrix and
        partition edges (studio/corner_model.py SegmentBests). Every ideal number on every surface
        is a reduction of this one object. None when there is no corner partition to composite on.
        Thin delegator to the corner service (the ~call sites read it through Session)."""
        return self.corners.segment_bests()

    def ideal_lap_elapsed(self) -> np.ndarray | None:
        """The IDEAL-LAP elapsed curve on the 400-point normalized-distance grid (s∈[0,1]).

        The ideal is the CORNER/STRAIGHT PARTITION composite (`ideal_segment_bests`): each of the
        2N+1 segments is driven by whichever clean lap was quickest through it, and this curve is
        the running total of those minima, evaluated at the partition edges and linearly
        interpolated onto the shared grid.

        WHY NOT the pointwise minimum of the laps' cumulative-elapsed curves, which this replaced:
        every lap's cumulative elapsed ENDS at its own lap time and every lap's normalized
        distance ends at 1, so that minimum at s=1 was, identically and by construction, the BEST
        LAP TIME — an "ideal" that could never differ from a lap the driver had already driven. It
        computed `min(∫ rate)`; a theoretical best is `∫ min(rate)`. (It also needed an
        `np.maximum.accumulate` repair after the min; a running total of non-negative segment
        times is non-decreasing already, so that repair is gone.)

        Between two edges the curve follows THE DONOR'S own pace through that segment
        (`CornerModel.ideal_elapsed`) — the ideal lap is a real drive, so its shape is the shape
        its donors drove. A lap can still be transiently AHEAD of it inside a segment even though
        it is behind at both ends; see `delta_to_ideal`.

        This is a SYNTHETIC curve — no single lap drove all of it — so callers must label it as
        such. None when there is no partition or no clean lap with a usable trace. Independent of
        any cross-recording reference: the ideal is always the DRIVER's own best achievable, so it
        ignores `_ref_arrays`."""
        return self.corners.ideal_elapsed(self._DELTA_S_GRID)

    def ideal_total(self) -> float | None:
        """The IDEAL lap time (s) — the sum of the per-segment minima of the corner/straight
        partition. STRICTLY less than the best lap time whenever two different laps donate,
        because each lap's own segments sum exactly to its lap time (`corners.segment_times`
        asserts it), so a sum of minima can only equal the best lap when one lap wins everything.
        None when there is no corner partition (see `ideal_segment_bests`).

        IT IS A FUNCTION OF HOW MANY LAPS YOU RECORDED, and a surface that prints it without
        `ideal_sample()` is inviting the reader to compare two numbers that are not comparable.
        Measured over random subsets of the clean laps it falls 0.17 … 0.74 s per DOUBLING of lap
        count on the owner's five working-set recordings, with no plateau; the full table, the best-lap
        control and the partition sensitivity are in `corner_model.IdealSample`."""
        sb = self.ideal_segment_bests()
        return None if sb is None else sb.total

    def ideal_sample(self) -> corner_model.IdealSample | None:
        """What `ideal_total()` was minimised over: donors, clean laps, corners, segments
        (`corner_model.IdealSample`, which carries the measured sample-size table). None when
        there is no composite — the same gate every other ideal accessor takes.

        The ONE source for the counts the Stats block and the hero chip print, so the two cannot
        drift or answer "how many laps is this over" differently."""
        sb = self.ideal_segment_bests()
        return None if sb is None else sb.sample

    def ideal_donor_lap_id(self) -> int | None:
        """The lap id when ONE lap wins every segment — the "ideal" is then that lap, not a
        synthetic one, and a surface must say which lap rather than print a byte-identical
        duplicate of the best-lap readout. None when the composite is genuinely stitched from
        more than one lap (the normal case) or there is no partition at all."""
        sb = self.ideal_segment_bests()
        return None if sb is None else sb.single_donor_id()

    def ideal_delta_to_best(self, x_mode: str = "distance") -> tuple[np.ndarray, np.ndarray] | None:
        """The SYNTHETIC ideal lap drawn on `delta()`'s own Δ-to-best axis: `(x, dy)` where
        dy(s) = ideal_elapsed(s) − best_elapsed(s), ending at ideal_total − best_time, which is
        NEGATIVE whenever more than one lap donates a segment.

        dy ≤ 0 holds at every PARTITION EDGE (the ideal took the minimum there, and the best lap
        was one of the candidates). Between edges the ideal follows its DONOR's pace while the
        best lap follows its own, so dy can rise fractionally above 0 mid-segment where the best
        lap's line differs from the donor's through the same corner. Re-measured on D24 after #300
        the largest such excursion is +0.020 s, against end values of −1.37 s on D24 one chapter
        and −1.49 s on three (the other recordings were last measured before #300).

        This shares the existing best-lap delta's reference frame (best lap = the y=0 line), so the
        ideal reads as a secondary curve dipping below zero — "you could be THIS much faster, and
        here is where" — without introducing a second y-origin. `x_mode` matches `delta()`
        ('distance' → s × active-baseline total; 'time' → the BEST lap's own elapsed-into-lap, so
        the ideal overlays the best-lap curves' x). Returns None when the ideal can't be built or
        there is no best/baseline lap to reference."""
        ideal = self.ideal_lap_elapsed()
        if ideal is None:
            return None
        # Reference frame = delta()'s baseline (cross-recording reference when loaded, else best).
        base = self.baseline_curve()
        if base is None:
            return None
        b_dist, b_elapsed = base.dist, base.elapsed
        if len(b_dist) < 2 or b_dist[-1] <= 0:
            return None
        s_grid = self._DELTA_S_GRID
        rw = _real_warp(self._best_to_reference()) if self._ref is not None else None
        if rw is not None:
            # The ideal lives on the LOCAL best lap's odometer; a cross-recording baseline is read
            # at the same places on track (`_best_to_reference`), and x is the baseline's odometer.
            d_base = np.interp(s_grid * float(rw[0][-1]), rw[0], rw[1])
            best_elapsed_on_grid = np.interp(d_base, b_dist, b_elapsed)
            return (best_elapsed_on_grid if x_mode == "time" else d_base), \
                ideal - best_elapsed_on_grid
        best_elapsed_on_grid = np.interp(s_grid, b_dist / b_dist[-1], b_elapsed)
        if x_mode == "time":
            x = best_elapsed_on_grid  # the best/baseline lap's own elapsed, matching delta()
        else:
            total = self.active_baseline_total_distance()
            if not total:
                return None
            x = s_grid * float(total)
        return x, ideal - best_elapsed_on_grid

    def delta_to_ideal(self, lap_ids, x_mode: str = "distance") -> LapSeries | None:
        """Δ-to-IDEAL for each requested lap over the 400-point grid, mirroring `delta()`'s
        return shape (a {lap_id: (x, dy)} map) but referenced to the synthetic ideal lap instead
        of the best lap. dy(s) = elapsed_lap(s) − ideal_elapsed(s), and dy at s=1 ≈ lap_time −
        ideal_total.

        SIGN — this is NOT one-way. At every partition EDGE the ideal took the minimum over the
        clean laps, so dy ≥ 0 there for any lap that donated. INSIDE a segment the ideal follows
        its donor's line, so a lap that brakes later and carries more speed to the apex can be
        transiently AHEAD of it and give the time back by the exit — genuinely useful information,
        and the reason this is no longer clamped or asserted non-negative.

        The excursions are SMALL, and the measured numbers are the ones in `theme.py`'s
        `format_ideal_run` note (the single place this sweep is tabulated per recording): the
        floor is **−0.022 s**, on SD_30_08 as measured before the corner split (SD_19_09 1 chapter,
        re-measured after it, −0.017 s), and 0.14 % of samples on Sandown 3h 3
        chapters / 1.17 % on SD_30_08 are negative at all, against end-of-lap values of
        +0.50 … +43.82 s. It was −0.255 s (SD_30_08, 8.32 %) until TRUTH-10 read the lap side on
        its warp: most of that was the lap's equal-fraction place disagreeing with the ideal's
        grid on the best lap's odometer, not the donor's pace.
        Drawing the ideal's interior as a straight
        line instead — which is what a partition composite does if it does not consult its donors
        — put that at −0.87 s on 18.4 % of samples when #211 measured it; see
        `CornerModel.ideal_elapsed`.

        WHY THIS DOCSTRING ONCE SAID −0.052 s / "under 1 %", and why that is worth recording. Both
        figures came from a sweep whose fixture set listed a row as "Sandown, 1 chapter" that was
        actually Sandown chapter **3** — a recording with ONE valid lap, where the ideal is that
        lap and the quantity this docstring bounds cannot vary at all. The real chapter 1 (23 valid
        laps) was never swept, and it is where #211 found the −0.159 s floor. The bound was wrong by 3×
        on the floor and up to 9× on the rate, and it was wrong for a reason no re-reading of the
        code could catch: **the property was measured on a fixture that cannot express it.** A
        degenerate fixture does not fail a sweep, it passes one.

        `x_mode` matches `delta()`: 'distance' → x = s × active-baseline total (the SAME shared
        axis the best-lap Δ draws on, so the curves overlay); 'time' → x = this lap's own elapsed
        into the lap. Returns None when the ideal can't be built (no partition / no clean lap) or
        no requested lap is drawable."""
        ideal = self.ideal_lap_elapsed()
        if ideal is None:
            return None
        ids = [i for i in lap_ids if 0 <= i < self.laps.laps_count()]
        if not ids:
            return None
        s_grid = self._DELTA_S_GRID
        # Distance mode shares delta()'s x basis (active baseline total) so the two Δ curves line
        # up on one axis; fall back to None-safe 0 only when no baseline exists (no curve drawn).
        base_total = self.active_baseline_total_distance() if x_mode != "time" else None
        best = self.best_lap_id()
        # The ideal is on the LOCAL best lap's odometer grid, so each lap is read there through
        # its warp (`_warp_to_best`) — the same places `delta()` reads it — and, with a
        # cross-recording reference loaded, drawn at those places on the reference's axis.
        rw = _real_warp(self._best_to_reference()) if (self._ref is not None and base_total) \
            else None
        out: LapSeries = {}
        for lid in ids:
            dist, _speed_kmh, elapsed = self._lap_arrays(lid)
            if len(dist) < 2 or dist[-1] <= 0:
                continue
            warp = None if lid == best else _real_warp(self._warp_to_best(lid))
            if warp is None:
                s_lap = dist / dist[-1]
                elapsed_on_grid = np.interp(s_grid, s_lap, elapsed)
            else:
                elapsed_on_grid = np.interp(np.interp(s_grid * float(warp[0][-1]), *warp),
                                            dist, elapsed)
            if x_mode == "time":
                x = elapsed_on_grid
            elif rw is not None:
                x = np.interp(s_grid * float(rw[0][-1]), rw[0], rw[1])
            elif base_total:
                x = s_grid * float(base_total)
            else:
                continue  # distance mode with no baseline total → nothing to draw against
            out[lid] = (x, elapsed_on_grid - ideal)
        return out or None

    # ------------------------------------------------------------ video sync
    @property
    def media_clock(self) -> media_clock.MediaClock:
        """This recording's telemetry->media conversion (studio/media_clock.py), IDENTITY when the
        session has no chapter map or the fit was refused. It lives on the ChapterMap, which is the
        object the video layer receives; this is the read-through for everything that has a Session
        instead.

        `getattr`, because a BARE Session — `Session.__new__` with no load behind it, which is what
        the synthetic fixtures and half the test suites build — has no `chapters` attribute at all.
        This property is now on the path of `g_at_time`, and the synthetic golden gate caught it
        the moment it was: an accessor that raises there records the `__unsupported__` sentinel
        instead of a number, which deletes a leaf from the fingerprint rather than moving it. A
        session with no map converts by identity, exactly as it always did."""
        return media_clock.clock_of(getattr(self, "chapters", None))

    @property
    def gps_lag_applied_s(self) -> float | None:
        """The GPS-timestamp lag this recording's picture<->trace map is CORRECTED by, or None.

        Deliberately separate from `rotation_cross().gps_lag_s`, which is what was MEASURED: a
        measurement past `media_clock.MAX_GPS_LAG_S` is refused, and a recording with no gyro has
        no measurement at all. A surface that says the overlay is corrected must read this one."""
        lag = self.media_clock.gps_lag
        return float(lag) if lag else None

    def media_time(self, t: float) -> float:
        """The MEDIA time of telemetry (true-clock) instant `t` — what to seek the picture to.

        EVERY public time on Session is a TELEMETRY time (`lap_window`, `lap_at_time`, `tt`, …),
        because that is the clock laps are timed on and the clock a transponder validated. The video
        runs on its own, and the two drift apart by up to 0.22 s over a long recording. So a
        consumer that hands a time to ffmpeg or to the media player converts here first, and
        converts back with `telemetry_time` before asking this Session anything about the frame it
        got.

        IT ALSO CARRIES THE GPS TIMESTAMPS' OWN LATENCY when this recording's was measured (see
        `_install_gps_lag`): the trace's clock is +0.4764 / +0.4589 s behind the picture's on the
        two D24 recordings, so the media time of a telemetry instant is that much EARLIER than the
        rate fit alone would say. One seam, so the live view and a burned export cannot disagree
        about which frame a value belongs to.

        THIS IS THE PICTURE MAP, NOT "THE MEDIA-CLOCK TIME" OF A CAMERA STAMP — the hazard that
        has bitten. The accelerometer's g series and the GPS-quality strip are stamped on the
        media clock too, and their content carries the GPS delay, so indexing either through THIS
        function lands the whole lag away: #314 did it to the quality strip and published 9 of 456
        corner cells flipping where the truth was 1 (#318), and the dial sat 0.39 s behind the
        speed until #309. Those consumers cross `self.media_clock.without_gps_lag().to_media`.
        The gyro is the stream whose content DOES ride the picture. `media_clock.py` ("WHICH MAP")
        tables each stream, and `tests/test_media_clock.py::CROSSINGS` lists every crossing.

        AND THE OPPOSITE HAZARD: the older accessors that say "media time" in their names —
        `media_time_at_plot_x`, `plot_x_at_media_time`, `corner_entry_media_time` — do not cross at
        all; they speak the TELEMETRY clock and every caller hands them to the player, which
        crosses itself. Named when the app believed there was one clock; see
        `timeline.media_time_at_plot_x` for why they keep the name."""
        return float(self.media_clock.to_media(float(t)))

    def telemetry_time(self, t: float) -> float:
        """The TELEMETRY (true-clock) instant shown by the picture at media time `t` — the exact
        inverse of `media_time`, and what a video position must pass through before it indexes any
        of this Session's per-sample series."""
        return float(self.media_clock.to_telemetry(float(t)))

    def index_at_time(self, t: float) -> int | None:
        return self.timeline.index_at_time(t)

    def speed_at_time(self, t: float) -> float | None:
        """Speed (km/h) at TELEMETRY-clock time `t`: the nearest trace sample's, the value the hero
        readout prints for the video position — and, through this one accessor, what each compare
        pane's strip prints for its own (rule 5: one quantity, one source). None off the trace."""
        i = self.index_at_time(t)
        return float(self.tv[i]) if i is not None else None

    def lap_at_time(self, t: float) -> int | None:
        """The valid lap whose [start, start+lap_time) window contains TELEMETRY-clock time `t`,
        else None — the readout + current-lap highlight. Delegates to session.timeline. (A video
        position reaches here already converted; see `telemetry_time`.)"""
        return self.timeline.lap_at_time(t)

    def g_at_time(self, t: float) -> tuple[float, float, float] | None:
        """Vehicle-frame g at TELEMETRY-clock time `t`: (lateral_g, longitudinal_g, total_g), or
        None if no g signal is available. Signs: +lateral = turning left, +longitudinal =
        accelerating (−longitudinal = braking). O(log n) lookup into the precomputed series —
        cheap enough for the 30 Hz overlay tick. LATERAL is from the GoPro accelerometer
        (ACCL+GRAV+CORI in the kart frame); LONGITUDINAL is the GPS speed derivative, because the
        IMU forward axis is vibration-inflated (see studio/gmeter.py).

        THE SERIES IS NOT ON THIS FUNCTION'S OWN CLOCK, so a conversion belongs here — but it is
        the PURE two-clock map (`without_gps_lag`), not the full one, and the difference is
        measured rather than reasoned.

        The series' LABELS are the camera's media clock: `gmeter.compute` stamps it with the ACCL
        sample times. So the 27 ppm rate difference between the two axes is real, and it is
        crossed here (up to 0.17 s by the end of the owner's 84-minute recording).

        Its CONTENT is a separate question, and the answer is not the one #301 assumed. Measured
        against the GYRO — the channel PR #291 settled against yaw taken from the FRAMES
        themselves — `gm.lat_g` sits +0.399 s (0060) / +0.406 s (0062) BEHIND the picture by
        label: the accelerometer's content arrives carrying very nearly the same delay the GPS
        timestamps carry. #303 measured the same fact from the other side (against the path, where
        it reads +0.011 / −0.047 by label) and refused the matching "repair" in `driving_channels`
        because of it.

        SO THE GPS LAG MUST NOT BE UNDONE HERE — the g series carries it too. Asking the series
        for the frame's own media time (the FULL map, which is what #301 installed) left the dial
        +0.386 / +0.393 s behind the speed painted beside it — measured per PAINTED FRAME against
        that same gyro reference, with the trace channel reading +0.004 / −0.001 s over those very
        frames. Crossing `without_gps_lag()` instead brings the dial to −0.078 / −0.052 s. That
        residual is the ~0.07 s by which the ACCL content's own delay differs from the GPS
        timestamps' own; it is not zero and is not claimed to be.

        ALL OF THAT IS THE LATERAL'S (IMU content). The LONGITUDINAL is the GPS speed derivative,
        laid on the same grid by TELEMETRY label (`gmeter.compute`), so it is read at `t` itself:
        through the stamp map it ran ahead of the playhead by that map's correction — 0.035 →
        0.0065 g rms against the same-instant value on the 12-minute demo, 0.172 → 0.0067 g rms
        late in a 100-minute synthetic at 27 ppm.

        THE RULE: each column is read on the clock its CONTENT lives on. A GPS-ONLY meter
        (`source == "gps"`: the IMU absent, refused by its axis check, or failing the cross-check)
        is GPS content in BOTH columns on a TELEMETRY grid (`gmeter._resample_gps_only`), so both
        are read at `t` and no map is crossed; through the stamp map both ran ahead of the playhead
        exactly as the longitudinal did.

        `media_clock` is the getattr-guarded property, so a bare Session (no `chapters`) still
        converts by identity — the synthetic golden gate caught that the first time this accessor
        grew a clock dependency, and a missing one DELETES a fingerprint leaf rather than moving
        it."""
        t = float(t)
        gm = self._gmeter
        if gm.source == "gps":          # GPS content in both columns, on the telemetry axis
            return gm.at_time(t)
        return gm.at_time(self.media_clock.without_gps_lag().to_media(t), long_t=t)

    @property
    def has_gmeter(self) -> bool:
        """True if a vehicle-frame g signal was computed (IMU present and usable)."""
        return self._gmeter.has_data

    def gmeter_source(self) -> str:
        """Which sensor drives the live g signal's LATERAL axis: "accl" (the GoPro accelerometer,
        the default) or "gps" (the GPS-derived fallback, used if the IMU is absent or proved
        unreliable)."""
        return self._gmeter.source

    def gmeter_long_source(self) -> str:
        """Which sensor drives the dial's LONGITUDINAL (braking/accel) axis: "gps" (the validated
        speed-derivative, the default when a GPS trajectory exists) or "accl" (the raw IMU forward
        axis, only when there's no GPS). The IMU forward axis is vibration-inflated (r~0.36), so the
        dial reads GPS-long even on an otherwise IMU-driven meter — the overlay tag labels this."""
        return self._gmeter.long_source

    def gmeter_cross(self):
        """The IMU↔GPS g cross-check computed at load (gmeter.CrossCheck: per-channel
        correlation + RMS + the mount-calibration fit + the trust verdict), or None (no IMU,
        or no GPS trajectory to check against). Written to the session log at load; the
        Stats page's DATA TRUST card is its first in-app surface. getattr-guarded for
        the bare-Session (no-__init__) test path — see _ref."""
        gm = getattr(self, "_gmeter", None)
        return None if gm is None else gm.cross

    def gmeter_axis(self):
        """The g-meter's ACCL<->GRAV element-frame check computed at load (`gmeter.AxisCheck`), or
        None (no IMU pair to check). A failing one is WHY `gmeter_source()` is "gps" on a recording
        that HAD an accelerometer; `AxisCheck.refusal()` is that reason as a clause, and the DATA
        TRUST card and the g-meter toggle both state it — before either did, the refusal existed only
        on stdout. getattr-guarded for the bare-Session (no-__init__) test path, like gmeter_cross."""
        gm = getattr(self, "_gmeter", None)
        return None if gm is None else gm.axis

    def gmeter_coverage(self):
        """`gmeter.GpsCoverage` when the g cross-check ran on the PARTIAL-GPS path — what it could
        compare, and whether that was enough to judge — else None (every recording whose GPS
        covers most of it, which is checked exactly as before). getattr-guarded like gmeter_axis."""
        gm = getattr(self, "_gmeter", None)
        return None if gm is None else getattr(gm, "coverage", None)

    def accelerometer_without_gps(self) -> bool:
        """True when the recording carries an accelerometer stream but no GPS trace survived, so
        no g-meter was built from it. The g-meter needs the GPS path to tell the accelerometer's
        forward from its sideways axis and to check it against, so there is nothing to show — but
        "no accelerometer in this recording" would be false (wave 42: a synthetic GoPro whose
        receiver never locked, and the bundled karma.mp4, which carries no GPS stream and an
        accelerometer). getattr-guarded for the bare-Session test path, like gmeter_axis."""
        return bool(getattr(self, "_accl_without_gps", False))

    def accelerometer_unorientable(self) -> bool:
        """With `accelerometer_without_gps`: True when the recording also lacks the gravity and
        orientation streams the g-meter needs, so its accelerometer could not have been used even
        with GPS (karma.mp4). getattr-guarded like its sibling."""
        return bool(getattr(self, "_accl_unorientable", False))

    def rotation_cross(self):
        """The measured-rotation cross-check (`rotation.RotationCheck`) over the laps ON SCREEN,
        or None (no GYRO stream, or no clean lap to close a loop over).

        Its headline is `loop_ratio_gyro`: the integrated yaw over one lap as a multiple of 2*pi.
        Unlike the IMU↔GPS row beside it in DATA TRUST — which compares two ESTIMATES, so its
        correlation and gain describe agreement rather than truth — a closed lap has an EXACT
        target, which is what lets the card say how far from correct the channel is instead of how
        far from something else. getattr-guarded for the bare-Session (no-__init__) test path.

        WHICH LAPS. The load computes it once, over the laps the LOADER's lines cut — before the
        window restores a saved line over them — and nothing re-took it, so after a start-line
        drag left 6 laps in the table the row went on saying "over 7 closed laps", across a quit
        and reopen too, and the same saved line printed a different percentage depending on which
        line the loader happened to fit first. So it is re-taken here, lazily, whenever the valid
        laps' windows differ from the ones it was last taken over (`rotation.recheck`); on the
        loader's own laps that is the load's object itself, untouched. The clock offset inside it
        is the load's measurement throughout: that is what `_install_gps_lag` corrected the picture
        by, and it does not move with a line."""
        rot = getattr(self, "_rotation", None)
        if rot is None:
            return None
        # No memo: a channel set without `_build_rotation` (a stand-in some tests install), whose
        # check is all there is — returned as it was.
        at_load = getattr(self, "_rotation_cross_at_load", None)
        if at_load is None:
            return rot.cross
        key = self._rotation_laps_key()
        if self._same_rotation_laps(at_load[0], key):
            return rot.cross            # the loader's laps again (an Undo, a revert): its own check
        memo = getattr(self, "_rotation_cross_memo", None)
        if memo is None or not self._same_rotation_laps(memo[0], key):
            try:
                cross = rotation.recheck(rot, [self._lap_columns(i) for i in self.valid_lap_ids()])
            except Exception:  # noqa: BLE001 — additive, like the build: no row rather than a crash
                _log.warning("rotation cross-check re-take failed", exc_info=True)
                cross = None
            memo = self._rotation_cross_memo = (key, cross)
        return memo[1]

    def _rotation_laps_key(self) -> tuple:
        """What the rotation cross-check was taken over: each valid lap's id and window. Two
        segmentations that cut the same laps give the same key, whatever lines cut them."""
        return tuple((i, self.lap_window(i)) for i in self.valid_lap_ids())

    # Two lap windows this close are the SAME lap. A line restored through the sidecar's lat/lon
    # (a reopen, an Undo, a sector edit replayed through `apply_timing_lines_latlon`) comes back
    # ~1e-10 s off the one it was saved from; re-taking the check over it moved no printed figure
    # but did move a golden leaf by 5e-9 (`gopro_sectors`, whose start line never moved). 1 µs is
    # four orders above that wobble and far below a GPS sample.
    _ROTATION_SAME_LAP_S = 1e-6

    @classmethod
    def _same_rotation_laps(cls, a: tuple, b: tuple) -> bool:
        tol = cls._ROTATION_SAME_LAP_S
        return len(a) == len(b) and all(
            i == j and (u is None) == (v is None)
            and (u is None or (abs(u[0] - v[0]) <= tol and abs(u[1] - v[1]) <= tol))
            for (i, u), (j, v) in zip(a, b, strict=True))

    def rotation_device(self) -> str:
        """The camera that recorded the rotation channel (GPMF `DVNM`), or "" — the answer to "why
        is this channel missing?" is almost always the camera model."""
        rot = getattr(self, "_rotation", None)
        return "" if rot is None else rot.device

    @property
    def has_rotation(self) -> bool:
        """True if a measured yaw-rate channel was built (a camera with a GYRO stream).

        No app caller: the DATA TRUST row reads `rotation_cross()`. The golden dump fingerprints
        it (a leaf of both committed baselines), which is why a dead-code scan finds it and why it
        stays."""
        rot = getattr(self, "_rotation", None)
        return bool(rot is not None and rot.has_data)

    def yaw_rate_at_time(self, t: float) -> float | None:
        """Measured body yaw rate (rad/s, + = turning LEFT) at MEDIA time `t`, or None with no
        channel. O(log n), the same shape as `g_at_time`.

        THE ODD ONE OUT ON THIS OBJECT, said plainly so it cannot bite: the gyro series carries
        the camera's media stamps, while every other public time on Session is telemetry. Nothing
        in the app calls this today, so nothing acts on the mismatch; a future caller holding a
        Session time must cross `media_time` first. Its one reader is the golden dump, which
        samples it on the best lap's telemetry grid WITHOUT crossing: a fingerprint needs a
        deterministic value, not the right instant. That leaf is the only one that pins the
        channel's per-sample series (the cross-check leaves pin its statistics), so it stays.

        `media_time`, THE PICTURE MAP — and that is measured, not inherited from `g_at_time`, which
        crosses the OTHER map. The gyro's content rides the picture: against the path-derived yaw
        rate it reads +0.007 / +0.002 s through `media_time` and +0.476 / +0.459 s through
        `media_clock.without_gps_lag()` on the two D24 recordings, while the accelerometer — same
        stamps, same sample grid — reads the other way round. Copying `g_at_time`'s crossing here
        would put the gyro half a second from its event."""
        rot = getattr(self, "_rotation", None)
        return None if rot is None else rot.at_time(t)

    # ------------------------------------------------- the per-second GPS quality strip
    @property
    def quality_timeline(self):
        """`data_quality.QualityTimeline` — GPS quality per SECOND of recording, on the MEDIA
        clock it was built on (`load` takes it on the raw, pre-trim naive times). Empty (never
        None) on a Session built without a load.

        The scrubber and every lap window are on the TELEMETRY axis, so every consumer indexes
        these cells with a time from the other clock. WHETHER THAT MATTERS DEPENDS ON WHAT THE
        CONSUMER DOES WITH THE WINDOW, and it is measured per kept fix against the naive stamps the
        strip actually binned (`studio/dev/probes/p5_clock_crossing_scale.py`, both D24 recordings):

          * the label is off by the two clocks' ramp plus payload packing, −0.01…+0.14 s (0060) and
            +0.01…+0.20 s (0062), 1st-99th percentile, against a 1.00 s cell;
          * a window changes class only when an edge lands that close to a class change, so how
            OFTEN it happens does not depend on the window's length: ~0.1 % of windows on 0060 at
            every length from 0.1 s to 20 s (0.03 % at 70 s), and none on 0062;
          * what the length decides is how much of a consumer's ANSWER that is. Of the windows
            graded below good on 0060, the label gets 0.07 % wrong at a lap (70 s), 0.5 % at 20 s,
            1.1 % at 10 s, 2.6 % at 3 s and 4.6 % at 1 s.

        SO: at lap length it is a note, and `lap_quality` must stay as it is. A consumer that ACTS
        on the class of a window shorter than ~10 s — gates, counts or abstains on it — crosses
        `media_clock.without_gps_lag().to_media` first: the rate fit alone, which cuts that share
        ~3x (1.4 % at 1 s, 0.3 % at 10 s); what it leaves is payload packing no map removes. NEVER
        `media_time`. Since #301 it also carries the GPS lag, which is a correction for the
        picture and not part of this axis (a fix's telemetry and naive stamps carry it equally),
        and it is worse than not converting at every length — 31 % of 1 s verdicts wrong, 7.8 % at
        10 s. A consumer that only PAINTS the class moves by a pixel or two rather than by a
        verdict; see `video_view._QualityStrip`, the one short-window consumer the app has.

        THE HOLES THE LAP ⚠ FLAGS ARE IN IT (`QualityTimeline.with_holes`): every span of
        `lap_dropout_spans` over the valid laps, crossed onto the strip's clock by
        `without_gps_lag().to_media` (the rule above: it grades on a sub-second window). The
        spans move with the timing line, so this is memoized and dropped in `set_timing_lines`."""
        raw = self._graded_timeline()
        memo = getattr(self, "_holed_timeline", None)
        if memo is None or memo[0] is not raw:   # keyed on the graded strip it was built from
            holed = raw
            if raw.reports_quality and len(raw) and hasattr(self, "laps"):
                to_media = self.media_clock.without_gps_lag().to_media
                spans = {span for lap_id in self.valid_lap_ids()
                         for span in self.lap_dropout_spans(lap_id)}
                holed = raw.with_holes((float(to_media(a)), float(to_media(b)))
                                       for a, b in sorted(spans))
            memo = self._holed_timeline = (raw, holed)
        return memo[1]

    def _graded_timeline(self):
        """The strip as `load` graded it, fix by fix, before the ⚠'s holes are put in. The marks
        surface reads THIS one: each of those holes is already a dropout mark of its own."""
        return getattr(self, "_quality_timeline", None) or data_quality.empty_timeline()

    def lap_quality(self, lap_id: int) -> int | None:
        """The quality class a lap INHERITS: the worst cell over its window, or None with no
        timeline / no window.

        Worst, not average — a lap with one second of rejected fixes in it is a lap with a hole in
        it, and averaging that against the sixty good seconds around it is how a surface ends up
        vouching for a lap it should be flagging. The same rule the strip's own pixel columns
        use.

        IT CROSSES TWO CLOCKS BY LABEL, and the size of that is measured rather than assumed: the
        window is TELEMETRY seconds and the strip's cells are MEDIA seconds. Putting each lap's
        window on the strip's own axis first changes the class it inherits for 0 of 38 laps (0060)
        and 0 of 65 (0062); the first cell index moves for 0 and 4 of them, never far enough to
        reach a different verdict, because the worst shift is 0.095 / 0.166 s against a 1.00 s
        cell. Converting here would therefore buy nothing and would put this accessor on a clock
        none of its neighbours use. Re-measured against the fixes' own naive stamps, it is still 0
        of 38 and 0 of 65 under every map (`p5_clock_crossing_scale`).

        THAT VERDICT IS A LAP'S, NOT THE CROSSING'S. It holds because a lap is ~70 s: the same
        crossing decides 1.1 % of below-good verdicts over a 10 s window and 4.6 % over a 1 s one.
        Do not copy this accessor's shape into a shorter window — see `quality_timeline` above for
        the rule, and cross `media_clock.without_gps_lag()` (never `media_time`) when you do."""
        tl = self.quality_timeline
        if not len(tl):
            return None
        w = self.lap_window(lap_id)
        return None if w is None else tl.worst_between(w[0], w[1])

    # ------------------------------------------------- the derived half of the marks surface
    def auto_marks(self) -> tuple[list[dict], int]:
        """This recording's DERIVED marks (`studio/marks.py`) + how many degraded stretches were
        too short to mark. The pacer-side extraction only; the model does the deriving, exactly as
        `library_entry` builds a dict the pacer-free `library` module then owns.

        THE HONESTY RULE IS STRUCTURAL HERE. Every input is the SAME call the surface that already
        reports it makes — `lap_dropout_spans` is verbatim what `lap_has_dropout` runs,
        `excluded_lap_ids` is the list the lap panel's ⊘ strip renders, and the graded strip is
        what the scrub bar's quality strip paints, less the ⚠'s holes (which it paints from these
        same dropout spans). So every span that puts the dropout ⚠ on a
        lap is marked, once (a hole two laps share goes to the lap that holds it), no mark exists
        without a ⚠ lap behind it, and the marks band and the quality strip cannot disagree about
        a second of this recording: there is no second detector to drift.

        Measured on the owner's recordings (both full chains, all five single chapters and the
        bundled sample): ZERO dropout marks and ZERO excluded-lap marks anywhere, and one degraded
        mark in total — the 49 s block at the head of recording 0062 where the receiver is
        acquiring its lock. See `marks.MIN_DEGRADED_S` for the run-length census behind that."""
        # One mark per HOLE: a hole at a crossing (two or more fixes missing in a row within
        # LINE_HOLE_REACH_FIXES periods of it) is in both the lap it ends and the lap it starts (each wears the ⚠), and drew two identical marks, one of them labelled
        # with a lap that had not begun. The mark goes to the lap whose window holds the hole.
        owners: dict[tuple[float, float], int] = {}
        for lap_id in self.valid_lap_ids():
            for span in self.lap_dropout_spans(lap_id):
                w = self.lap_window(lap_id) if span in owners else None
                if span not in owners or (w is not None and w[0] <= sum(span) / 2 <= w[1]):
                    owners[span] = lap_id
        dropouts = sorted((lap_id, t0, t1) for (t0, t1), lap_id in owners.items())
        excluded = []
        reasons = self.excluded_lap_reasons()
        for lap_id in self.excluded_lap_ids():
            window = self.lap_window(lap_id)
            if window is not None:
                excluded.append((lap_id, float(window[0]), float(window[1]),
                                 self._exclusion_why(lap_id, reasons.get(lap_id))))
        # The GRADED strip, not `quality_timeline`: its holes are the dropout marks above, and
        # folded into degraded runs as well they would be counted twice (a 1 s run "held back as
        # too short to mark" right under the dropout mark that marks it).
        return marks_model.auto_marks(dropouts, excluded, self._graded_timeline())

    def delta_at_time(self, t: float) -> float | None:
        """Δ-to-best (seconds) at TELEMETRY time `t`: how far ahead (−) / behind (+) the lap
        being driven at `t` is versus the GLOBAL best lap, AT THE SAME TRACK POSITION. None if
        `t` isn't inside a valid lap (lead-in / between laps) or there's no best lap.

        Consistent with the delta plot's curve (the same on-track warp, TRUTH-10): find the lap
        containing `t`, its odometer there, the baseline's odometer at that place (the lap's
        warp), then Δ = elapsed_lap(t) − elapsed_baseline(there). At the lap finish this equals
        the laptime difference. Drives the always-on readout box, which reflects the current playback/scrub
        moment — so the cursor on the delta curve and the boxed number always agree.

        Single-sourced through `delta_at_lap`: resolve the lap containing `t`, then delegate to
        the shared on-track alignment against the active baseline (the local best, or
        the cross-recording reference when one is loaded). For the dormant case this equals the
        old delta_between(lap, best, t) (cross-checked equal in test_compare)."""
        lap_id = self.lap_at_time(t)
        if lap_id is None:
            return None
        return self.delta_at_lap(lap_id, t)

    def delta_at_lap(self, lap_id: int, t: float) -> float | None:
        """Δ-to-baseline (seconds) at TELEMETRY time `t`, given the already-resolved `lap_id`
        containing `t`. Splits the lap resolution out of `delta_at_time` so the tick can resolve
        `lap_at_time(t)` ONCE per frame and reuse it for both the readout and the delta (the lap
        lookup is no longer done twice). Same math/result as `delta_at_time`.

        The baseline is the local best lap normally, or the CROSS-RECORDING reference lap when
        one is loaded (F7) — both are just a `LapCurve` (via `baseline_curve()`), consumed the
        SAME way, so the only change with a reference active is which curve the place is read on.

        THE PLACE IS THE LAP'S WARP (TRUTH-10), the single source of the Δ family's frame: this
        lap's odometer at `t`, mapped onto the baseline's by `_baseline_warp`, the knots the
        Corners table's windows are projected through — so the readout at a corner's exit minus
        its entry is that corner's time lost in the table, exactly. The warp is memoized per lap;
        this runs per frame in playback and export and never rebuilds it. A lap with no warp keeps
        the equal-fraction `project(src.fraction_at_time(t), baseline)`, bit for bit."""
        baseline = self.baseline_curve()  # reference lap's curve when loaded, else local best's
        src = self._lap_curve(lap_id)
        if src is None or baseline is None:
            return None
        if src.total <= 0:
            return None
        elapsed_lap = src.elapsed_at_time(t)  # = t − lap_start, clamped
        if baseline.total <= 0:
            return None
        warp = _real_warp(self._baseline_warp(lap_id))  # memoized: never the spatial search
        if warp is None:
            # Baseline's elapsed time at the SAME track fraction s (invert s→distance→time).
            return elapsed_lap - project(src.fraction_at_time(t), baseline)
        # This lap's odometer at t → the baseline's odometer at the same place → its elapsed.
        d_base = float(np.interp(float(np.interp(t, src.times, src.dist)), warp[1], warp[0]))
        return elapsed_lap - float(np.interp(d_base, baseline.dist, baseline.elapsed))

    def at_flag(self, lap_id: int, t: float) -> bool:
        """Whether TELEMETRY time `t` is at or past lap `lap_id`'s finish: `t` ≥ its window's end
        (the Laps table's Time) less `LAP_END_INSIDE_S`, the hair inside the end where the app
        parks a lap played or scrubbed to its finish (`timeline.LAP_END_INSIDE_S`). From this
        instant a surface about that lap states its FINISHED gap (`flag_gap`); before it, the
        running Δ. The export's finish frame (`OverlayValues.lap_finished`) is the same instant on
        the media clock."""
        window = self.lap_window(lap_id)
        return window is not None and t >= window[1] - timeline.LAP_END_INSIDE_S

    def flag_gap(self, lap_id: int) -> PrintedGap | None:
        """Lap `lap_id`'s finished gap to the active Δ baseline — the best lap, or the loaded
        reference lap — as the difference of the two PRINTED times (`printed_gap_ms`): the Laps
        table's Δbest to the digit. None without a baseline. The running Δ at the flag is the raw
        time difference (`delta_at_lap` at the end equals it), up to a millisecond off this."""
        ref = self._ref
        if ref is not None:
            base = ref.total_time
        else:
            best = self.best_lap_id()
            base = self.lap_time(best) if best is not None else None
        if base is None or self.lap_window(lap_id) is None:
            return None
        return PrintedGap.of_ms(printed_gap_ms(self.lap_time(lap_id), float(base)))

    def lap_delta_shown(self, lap_id: int, t: float) -> float | None:
        """THE Δ a surface about lap `lap_id` states at TELEMETRY time `t`: the running
        `delta_at_lap` while the lap runs, its `flag_gap` once `t` is at the flag (`at_flag`). The
        hero reads it; the chart readout and the export's finish frame switch at the same instant.
        None exactly where `delta_at_lap` is None. The step at the switch is the printed times'
        rounding: under a millisecond (measured on the demo and two synthetic recordings)."""
        d = self.delta_at_lap(lap_id, t)
        if d is None or not self.at_flag(lap_id, t):
            return d
        gap = self.flag_gap(lap_id)
        return d if gap is None else gap

    def ideal_gap(self, lap_id: int) -> PrintedGap | None:
        """Lap `lap_id`'s gap to the IDEAL lap as the difference of the two PRINTED times
        (`printed_gap_ms`): the lap's Time cell minus the ideal's `0:44.650` on the Stats tile,
        the report and laps.csv — so it adds up on screen, as `flag_gap` does for the best lap.
        With the best lap it is "on the table" (Stats, report, card, CORNERS note). None without
        an ideal (`ideal_total`) or without the lap.

        ONE GAP TO THE IDEAL (cool/one-gap-to-the-ideal). The hero's Δideal at a lap's flag
        printed the running Δ sampled there through `%.2f` of a double: demo lap 5 (0:45.845
        against the ideal's 0:44.650) read "Δideal +1.19 s", lap 12 (0:45.165) "+0.51 s", where
        the printed times differ by 1.195 and 0.515 — +1.20 and +0.52 by the half-up rule every
        other gap now follows."""
        ideal = self.ideal_total()
        if ideal is None or self.lap_window(lap_id) is None:
            return None
        return PrintedGap.of_ms(printed_gap_ms(self.lap_time(lap_id), float(ideal)))

    def ideal_delta_shown(self, lap_id: int, t: float) -> float | None:
        """THE Δ-to-ideal a surface about lap `lap_id` states at TELEMETRY time `t`, by
        `lap_delta_shown`'s rule: the running `delta_to_ideal_at` while the lap runs, its
        `ideal_gap` once `t` is at the flag (`at_flag`). The hero's Δideal and the Δ-to-ideal
        chart's readout read it. None exactly where `delta_to_ideal_at` is None."""
        d = self.delta_to_ideal_at(lap_id, t)
        if d is None or not self.at_flag(lap_id, t):
            return d
        gap = self.ideal_gap(lap_id)
        return d if gap is None else gap

    def _ideal_envelope(self) -> np.ndarray | None:
        """The ideal-lap elapsed curve (`ideal_lap_elapsed`) MEMOIZED on the `_DELTA_GRID_N` grid,
        so the per-tick `delta_to_ideal_at` re-uses one synthetic curve instead of rebuilding it
        (the segment composite over every clean lap, resampled) on every 30 Hz frame. The cache is
        dropped whenever the timing lines move (set_timing_lines → the lap arrays change), like
        the other per-lap memos — see `_drop_ideal_cache`."""
        cached = getattr(self, "_ideal_cache", _UNSET)
        if cached is _UNSET:
            cached = self.ideal_lap_elapsed()
            self._ideal_cache = cached
        return cached

    def _drop_ideal_cache(self):
        """Forget the memoized ideal envelope (re-segmentation / reference changes shift the lap
        arrays the envelope is built from). Defensive: no-op when the slot was never set."""
        if hasattr(self, "_ideal_cache"):
            del self._ideal_cache

    def delta_to_ideal_at(self, lap_id: int, t: float) -> float | None:
        """Δ-to-IDEAL (seconds) at TELEMETRY time `t` for the already-resolved `lap_id` — the
        per-tick scalar analogue of `delta_to_ideal`'s 400-grid curve, and the moat number the
        live readout leads with ("you're 0.42 s off your achievable lap, here").

        dy = elapsed_lap(s) − ideal_elapsed(s): how much time the IDEAL lap has banked by this
        track position. At the finish (s=1) it ≈ lap_time − ideal_total. It can go slightly
        NEGATIVE inside a segment — see `delta_to_ideal` for why that is real and how small.

        Cheap by construction: the ideal envelope is memoized (`_ideal_envelope`) and the source
        lap's curve is the same cached `LapCurve` `delta_at_lap` uses, so a tick is two O(log n)
        np.interps. None when the ideal can't be built (no clean lap), the lap is degenerate, or
        `t` isn't inside a valid lap."""
        ideal = self._ideal_envelope()
        if ideal is None:
            return None
        src = self._lap_curve(lap_id)
        if src is None or src.total <= 0:
            return None
        warp = _real_warp(self._warp_to_best(lap_id))  # memoized, like delta_at_lap's
        if warp is None:
            s = src.fraction_at_time(t)          # normalized fraction [0,1]
        else:  # the best lap's odometer fraction at this lap's place on track (the ideal's grid)
            d_lap = float(np.interp(t, src.times, src.dist))
            s = float(np.interp(d_lap, warp[1], warp[0])) / float(warp[0][-1])
        elapsed_lap = src.elapsed_at_time(t)     # = t − lap_start, clamped to the lap
        # ideal_elapsed at the SAME track position (the envelope is on the uniform s-grid).
        s_grid = self._DELTA_S_GRID
        ideal_here = float(np.interp(s, s_grid, ideal))
        return elapsed_lap - ideal_here

    def delta_between(self, lap_a: int, lap_b: int, t_in_a: float) -> float | None:
        """Δ (seconds) of lap_a vs lap_b at the SAME track position lap_a is at time `t_in_a`:
        how far ahead (−) / behind (+) lap_a is relative to lap_b at that place on track.
        None if either lap is degenerate or `t_in_a` falls outside lap_a's window.

        The compare-mode "Δ vs other" badge. Mirrors `delta_at_time`'s on-track alignment
        (TRUTH-10), but compares against an ARBITRARY `lap_b` instead of the active baseline: lap_a's
        odometer at `t_in_a` → the best lap's at that place (lap_a's warp) → lap_b's there (lap_b's
        warp), then lap_b's elapsed-into-lap there, subtracted. Both warps hang off the best lap,
        so the pair is compared where they both were, whatever their lengths.
        For `lap_b == best_lap_id()` this equals `delta_at_time(t_in_a)` (cross-checked in the
        unit test). At the finish (s=1) it is exactly lap_a's time minus lap_b's time.

        O(1) on the cached per-lap arrays and the memoized warps — cheap enough for the 30 Hz
        tick. With no warp on either lap it is F2's `project()` of lap_a's fraction onto lap_b."""
        curve_a = self._lap_curve(lap_a)
        curve_b = self._lap_curve(lap_b)
        if curve_a is None or curve_b is None:
            return None
        if curve_a.total <= 0:
            return None
        elapsed_a = curve_a.elapsed_at_time(t_in_a)  # = t_in_a − start
        if curve_b.total <= 0:
            return None
        wa, wb = self._warp_to_best(lap_a), self._warp_to_best(lap_b)
        if wa is None or wb is None or (_real_warp(wa) is None and _real_warp(wb) is None):
            # lap_b's elapsed time at the SAME track fraction s (invert s → b's distance → time).
            return elapsed_a - project(curve_a.fraction_at_time(t_in_a), curve_b)
        # lap_a's odometer at t → the best lap's at that place → lap_b's at that place (both warps
        # hang off the best lap), then lap_b's elapsed there.
        d_best = np.interp(float(np.interp(t_in_a, curve_a.times, curve_a.dist)), wa[1], wa[0])
        d_b = float(np.interp(d_best, wb[0], wb[1]))
        return elapsed_a - float(np.interp(d_b, curve_b.dist, curve_b.elapsed))

    def race_tracks(self, lap_ids=None) -> lap_race.RaceTracks | None:
        """The Lap Race's precomputed field (`studio/lap_race.py`) over `lap_ids` (default: every
        clean lap, `valid_lap_ids`), or None when fewer than `lap_race.MIN_FIELD` laps survive.

        The one accessor the race needs from the session, because the place on track is read
        through the PRIVATE warp: each lap's `_warp_to_best`, the frame `delta_between` uses, so a
        rung's interval is the compare badge's Δ. Every lap NOT raced is in `.excluded` with its
        reason: not a clean lap (with the default field, every lap of the recording outside
        `valid_lap_ids`; with `lap_ids`, any it names that is not clean — a caller cannot race the
        band's left-out laps), any lap of the ⚠ set under its kind
        (`data_quality.lap_warning_kinds`: a GPS dropout, a lap that left the line, a lap timed
        across a missing chapter — the `lap_out_of_bests` set, so the race's "clean lap" is the
        bests' clean lap), or no on-track match
        (`_real_warp` is None — the normalized fraction — on any lap but the best, whose warp is the
        identity). The timing trust rides along: a provisional start line (`timing_verified`
        False) makes the race unranked, an estimated clock (`timing_quality.media_clock`) widens its
        ties — `lap_race`'s module doc says what each allows.

        MEMOIZED on its whole input set (`_same_inputs`: the ids, the best lap, the trust state and
        each lap's cached trace and warp objects), so a re-segment — which replaces every one of
        those — misses on the next read without an invalidation of its own, and a repeat read is
        the same object. Only the default field is memoized; a read with `lap_ids` builds its own
        field and leaves that memo alone. Not per tick: the race's controller holds the result."""
        clean = self.valid_lap_ids()
        if lap_ids is None:
            n = self.lap_count() if getattr(self, "laps", None) is not None else 0
            # The closed pieces only: the last one never closes (`closed_lap_ids`), so it is no
            # lap left unraced and no crossing too brief to be one.
            ids = tuple(sorted(set(closed_lap_ids(n)) | set(clean)))
        else:
            ids = tuple(lap_ids)
        best = self.best_lap_id()
        if best is None:
            return None
        btd = self._lap_time_dist_elapsed(best)
        clean_set = set(clean)
        inputs = [(i, self._lap_time_dist_elapsed(i), self._warp_to_best(i))
                  for i in ids if i in clean_set]
        trust = (bool(self.timing_verified), str(self.timing_quality.clock))
        key = (ids, best, btd, trust, tuple(inputs))
        # Only the DEFAULT field is memoized: it is the one the app holds and re-reads (the View
        # menu, the controller). A caller's own field (the export ghost's two laps) is built fresh
        # and never evicts it, so a repeat default read stays the same object.
        memo = getattr(self, "_race_memo", None) if lap_ids is None else None
        if memo is not None and _same_inputs(memo[0], key):
            return memo[1]
        excluded = {i: lap_race.EXCLUDED_NOT_CLEAN for i in ids if i not in clean_set}
        # The ⚠ set, each lap with its kind — the race's reason IS the kind (lap_race.EXCLUDED_*).
        warned = data_quality.lap_warning_kinds(self)
        laps = []
        for i, td, warp in inputs:
            kind = warned.get(i)
            # The ⚠ kind is checked FIRST, so a ⚠ lap is left out for ITS reason: a GPS-dropout
            # lap whose warp also failed read "no on-track match" (DECISIONS §27). Either test
            # leaves the lap out, so the order changes only the reason, never the field.
            # (The best lap is ⚠ only when every lap is, bests.py: a dropout best still sits out,
            # as it always has; any other ⚠ best is the reference the race needs.)
            if kind is not None and (i != best or kind == lap_race.EXCLUDED_DROPOUT):
                excluded[i] = kind
                continue
            if td is None or btd is None or warp is None or (i != best and _real_warp(warp) is None):
                excluded[i] = lap_race.EXCLUDED_UNMATCHED
                continue
            laps.append(self._race_lap(i, td, warp))
        bw = self._warp_to_best(best)
        out = None
        if btd is not None and bw is not None:
            out = lap_race.build(laps, self._race_lap(best, btd, bw), excluded,
                                 provisional=not trust[0],
                                 clock_estimated=self.timing_quality.media_clock)
        if lap_ids is None:
            self._race_memo = (key, out)
        return out

    def _race_lap(self, lap_id: int, td, warp) -> lap_race.RaceLap:
        """One lap's `lap_race.RaceLap` from its cached (times, dist, elapsed), trace and warp."""
        times, dist, elapsed = td
        xs, ys, _t = self._lap_trace_xyt(lap_id)
        return lap_race.RaceLap(
            lap_id=lap_id, lap_time=float(self.lap_time(lap_id)), clock_start=float(times[0]),
            elapsed=elapsed, dist=dist, xs=np.asarray(xs[:len(times)], float),
            ys=np.asarray(ys[:len(times)], float), warp=warp)

    # Map (x, y) -> trace nearest-point lookups (whole-trace + the lap-scoped variant for the
    # draggable marker) — delegated to session.timeline (studio/timeline.py).
    def nearest_index(self, x: float, y: float) -> int | None:
        return self.timeline.nearest_index(x, y)

    def nearest_index_in_lap(self, lap_id: int, x: float, y: float) -> int | None:
        """Index (into `lap_id`'s OWN point array) of the trace point nearest (x, y), searching ONLY
        within that lap (so the dragged map marker can't snap across spatial overlaps). Delegates to
        session.timeline."""
        return self.timeline.nearest_index_in_lap(lap_id, x, y)

    def nearest_time_in_lap(self, lap_id: int, x: float, y: float) -> float | None:
        """Media-clock time (s) of the point within `lap_id` nearest (x, y), clamped to the lap
        window — the map marker's drag-to-scrub target in a compare. Delegates to session.timeline."""
        return self.timeline.nearest_time_in_lap(lap_id, x, y)

    def drag_time(self, x: float, y: float, t_from: float) -> float | None:
        """Telemetry time a map-marker drag to (x, y) lands on from the instant `t_from`: the
        nearest pass of the drive NEAR IN TIME, so the drag moves continuously along the drive.
        Delegates to session.timeline (`Timeline.drag_time`, the rule)."""
        return self.timeline.drag_time(x, y, t_from)
