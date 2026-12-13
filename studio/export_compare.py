"""Two-lap COMPARE export, locked to TRACK POSITION rather than to elapsed time.

The app has had side-by-side compare on screen since #20-22; it could never be exported, and an
exported side-by-side is the artifact people actually share. The criticism of the weak ones names
the missing half exactly: two clips started together are "the same thing as having two browser
windows next to each other" — because they are locked to the CLOCK. Ten seconds in, the faster lap
is at the next corner and the two pictures are of different places, so the frame stops being a
comparison at the moment it starts being interesting.

THE PRIMITIVE IS THE RESAMPLE. For each output frame this asks pane A where it is on the lap — its
place on the Δ baseline's track fraction s, through the lap's on-track warp (TRUTH-10), the same
axis the Δ engine and the charts align on — and then asks pane B for the instant IT was at that
same s. Both panes are
therefore always at the same corner, both clocks run visibly apart, and the gap between them IS the
delta. That is a resample of B onto A's frame grid, not an offset: the faster lap's footage is
consumed slightly fast through the parts it was quick in and slightly slow through the rest,
continuously, and no single time shift can stand in for it.

WHAT THE TWO LAPS BEING DIFFERENT LENGTHS MEANS, SAID PLAINLY. They always are — in seconds AND in
metres (a wide line round a kart track measures tens of metres longer than a tight one). Locking on
the TRACK POSITION is what makes that a non-issue: each lap's warp anchors both timing lines and
puts its extra metres where they were driven, and both laps traverse s in [0, 1] exactly once, so
the export starts with both panes on the start line and ends with both on the finish line, whatever
either lap measured. Neither pane can "run out" of lap, because the mapping is onto the other lap's
OWN window. The clip's length is lap A's time, because lap A is the lap the frames are stamped
from. What DOES vary is how fast B's footage is consumed, and that is the point.

The three things that CAN run out are handled, and none of them is the lap:
  * B's decoded stream ending early (a lap that sits at the very end of its footage) — the last
    decoded frame is HELD rather than the render failing, and `CompareRenderer.held_frames` counts
    it so a caller can report it;
  * B producing nothing at all — that is a broken export, and it raises `NoFramesError` exactly as
    pane A's own zero-frame case does rather than shipping a half-black clip;
  * either lap being degenerate (<2 points, a zero-length odometer) — refused before ffmpeg starts.

THE 765 ms DUAL-SEEK FINDING DOES NOT APPLY HERE, AND THAT WAS MEASURED RATHER THAN ASSUMED. Live
distance-lock was rejected in 2026-06 because seeking to a PRESENTED frame with two QMediaPlayer
decoders alive costs ~765 ms, so holding the lock during playback would have meant a corrective
seek per frame and the picture would strobe. An export never seeks per frame: it opens each pane
ONCE with one `-ss` (`build_decode_cmd`'s) and then decodes LINEARLY, and the lock is applied by choosing which
already-decoded frame to use — dropping one when B is running slow against A, repeating one when it
is running fast. Two seeks for the whole render, not two per frame, and both of them before the
first frame is composited.

CROSS-RECORDING IS THE SAME CODE. Pane B may come from another Session entirely (the app's
cross-recording compare). Its lap window, its chapter table and — the part that is easy to get
wrong since #266 — its own telemetry->media clock all resolve against THAT session: `t_b` is
`session_b.media_time(...)`, never pane A's conversion. Two recordings' media clocks run at
different rates against their GPS clocks, so borrowing A's would put B's picture up to a fifth of a
second off its own overlay by the end of a long session.

AUDIO IS PANE A'S, ALONE, AND THAT IS A DECISION. Pane B's video is time-warped by the lock, so its
audio would have to be resampled by a continuously varying factor — which pitch-shifts the engine
note, the one thing in a kart video's audio that carries information. Two engine tracks at the same
corner but a second apart in time is mush at best. So the clip carries lap A's own audio, untouched
and in sync with lap A's picture, and pane B is silent. That falls out of inheriting pane A's
`build_encode_cmd`, its audio padded to exactly lap A's clip and all.

Everything else — the stall watchdog, cooperative cancel, the VideoToolbox->libx264 retry, the
teardown that cannot wedge — is `export_video.Renderer`'s, reached through the extension seams
documented there rather than copied.

THE `_`-PREFIXED IMPORTS BELOW ARE DELIBERATE, and each one is a thing that must not exist twice.
`_media_time` / `_telemetry_time` are the app's only two clock crossings outside `Session`, and a
second duck-typed copy is how a stand-in session starts meaning something different in one exporter
than in the other. `_paint_readout`, `_draw_text`, `_text_at`, `_font` and `_c` are how a burned
overlay LOOKS; a compare clip drawing its speeds in another face would read as another app's
export. `_even` / `_even_down` are the encoder's even-dimension rule. `_FINISH_FRAME_REACH_S` is
how far past the line a lap clip's source must reach for its finish frame, and a compare clip ends
on its finish exactly as a lap clip does. This module is `export_video`'s subclass, not its
neighbour.

ONE EXCEPTION TO THE LOCK: a compare AT ONE PASS ("This pass", `PassPair`) plays each pane's own
pass clip at real speed, as the live pass compare does, for as long as the longer clip runs; its
two linear decodes, its clock crossings, pane A's sound and the shared renderer are the ones above.
"""

from __future__ import annotations

import math
import subprocess
from dataclasses import dataclass, replace

import numpy as np
from PySide6.QtCore import QPointF, QRectF, Qt
from PySide6.QtGui import QFontMetricsF, QImage, QPainter, QPen

from . import data_quality, theme, units
from ._signal import PRINT_DECIMALS, PrintedGap, fmt_time, lap_label, printed_gap_ms
from .export_palette import EXPORT
from .export_video import (
    _FINISH_FRAME_REACH_S,
    FIT_CROP,
    FIT_FIT,
    MAX_FRAME_PIXELS,
    MAX_FRAME_SIDE,
    ON_LINE_S,
    SW_H264,
    VT_H264,
    ExportSpec,
    FrameGeometry,
    NoFramesError,
    OverlayConfig,
    OverlayValues,
    Renderer,
    VideoSource,
    _c,
    _draw_text,
    _even,
    _even_down,
    _font,
    _media_time,
    _paint_readout,
    _StderrDrainer,
    _telemetry_time,
    _text_at,
    build_decode_cmd,
    burned_delta_colour,
    burned_delta_is_level,
    estimate_render_seconds,
    fits_one_frame,
    footage_duration,
    frame_count,
    guard_validate_window,
    lap_window_for_export,
    overlay_unit,
    pass_window_for_export,
    probe_video_size,
    readout_pill_width,
    resolve_fps,
    resolve_video_source,
    single_file_source,
)

# How the two panes are arranged. STACK (over/under) is the default because two 16:9 panes stacked
# make a roughly 8:9 frame — a shape a phone shows nearly full-screen — and because the eye
# compares two pictures most easily across a shared horizontal edge. SIDE puts them left/right,
# the classic broadcast split and what a wide screen wants.
LAYOUT_STACK = "stack"
LAYOUT_SIDE = "side"
LAYOUT_CHOICES = (LAYOUT_STACK, LAYOUT_SIDE)

# `plot_x_at_media_time` returns s * best_distance and `media_time_at_plot_x` divides by the same
# number, so passing 1.0 on BOTH sides makes the plot-x coordinate literally the track fraction s
# (the Δ baseline's, where each lap's warp puts it). The two laps' differing totals then cancel by construction rather than by a shared
# constant a caller has to remember to pass twice. (It must be non-zero: both accessors read a
# falsy `best_distance` as "no distance axis" and answer None.)
_UNIT_TOTAL = 1.0


# --------------------------------------------------------------------------- configuration
@dataclass(frozen=True)
class CompareConfig(OverlayConfig):
    """`OverlayConfig` plus the knobs a compare render adds.

    It SUBCLASSES rather than wraps so `dataclasses.replace` still returns a CompareConfig — which
    is what the inherited VideoToolbox->libx264 retry does to force the software encoder, and a
    retry that quietly dropped the layout back to the default would render a different clip from
    the one that failed.

    `out_height` means the PANE's short side here, not the frame's: a compare frame is two panes,
    and "1080p" plainly means each half is a 1080p picture rather than a 540p one. `aspect` /
    `frame_fit` and the overlay-only alpha knobs are inherited and NOT used — a compare pane's
    shape is dictated by the footage and the layout, and there is no overlay-only compare (an
    overlay track has no second picture to lock to)."""

    layout: str = LAYOUT_STACK
    # How pane B's picture meets a pane sized from pane A's footage. FIT (pad) is the default
    # because it is a no-op whenever the two sources share an aspect — every same-recording compare
    # and nearly every cross-recording one — and keeps the whole picture when they do not. CROP
    # fills the pane and takes the centre out of the footage instead.
    pane_fit: str = FIT_FIT
    # A compare clip's Δ is its entire message, so it carries the direction arrow the single-lap
    # strip tail leaves to the interactive readout: a shared MP4 has no tooltip to hover, and the
    # arrow is what survives greyscale and a colour-blind viewer who changed no settings.
    delta_arrow: bool = True


# --------------------------------------------------------------------------- frame geometry
@dataclass(frozen=True)
class CompareGeometry:
    """The output frame, the pane inside it, and the `-vf` chain that fills each pane.

    `filter_a`/`filter_b` each produce EXACTLY `pane_w x pane_h` rgb24, which is what lets the
    composite be two array slices rather than a second scaler."""

    out_w: int
    out_h: int
    pane_w: int
    pane_h: int
    filter_a: str
    filter_b: str
    layout: str
    # True when the panes were shrunk to keep the frame inside `MAX_FRAME_PIXELS` /
    # `MAX_FRAME_SIDE`, so the picker can say why "Source" is not the footage's own size.
    capped: bool = False

    def pane_origin(self, side: int) -> tuple[int, int]:
        """(x, y) of pane `side` (0 = A, 1 = B) within the output frame."""
        if side == 0:
            return (0, 0)
        return (self.pane_w, 0) if self.layout == LAYOUT_SIDE else (0, self.pane_h)

    def pane_rect(self, side: int) -> QRectF:
        x, y = self.pane_origin(side)
        return QRectF(float(x), float(y), float(self.pane_w), float(self.pane_h))


def pane_scale_filter(src_w: int, src_h: int, dst_w: int, dst_h: int,
                      fit: str = FIT_FIT) -> str:
    """The `-vf` chain turning a `src_w x src_h` decoded frame into EXACTLY `dst_w x dst_h`.

    FIT contains the whole picture and pads the remainder black; it degenerates into a plain scale
    whenever the two aspects already agree, which is the normal case. CROP takes the largest
    dst-shaped rectangle out of the SOURCE first and scales that — cropping before scaling rather
    than after is worth three times the render on 4K footage (the same ordering
    `export_video.frame_geometry` measured at 57.3 s against 12-21 s).

    `force_divisible_by=2` under `decrease` rounds the contained picture DOWN, so it can never come
    out a pixel LARGER than the frame it is padded into — a `pad` smaller than its input is a hard
    ffmpeg error rather than a crop."""
    if not (src_w > 0 and src_h > 0):
        return f"scale={dst_w}:{dst_h}"
    if fit == FIT_CROP:
        ratio = dst_w / dst_h
        crop_w, crop_h = ((src_h * ratio, float(src_h)) if (src_w / src_h) > ratio
                          else (float(src_w), src_w / ratio))
        return f"crop={_even_down(crop_w)}:{_even_down(crop_h)},scale={dst_w}:{dst_h}"
    return (f"scale={dst_w}:{dst_h}:force_original_aspect_ratio=decrease:force_divisible_by=2,"
            f"pad={dst_w}:{dst_h}:(ow-iw)/2:(oh-ih)/2:color=black")


def _pane_size(short: int, aw: int, ah: int) -> tuple[int, int]:
    """(pane_w, pane_h) of a pane in pane A's shape whose SHORT side is `short` (16:9 when the
    footage's frame is unknown), both even."""
    if aw <= 0 or ah <= 0:
        return _even(short * 16 / 9), _even(short)
    if aw >= ah:
        pane_h = _even(short)
        return _even(pane_h * aw / ah), pane_h
    pane_w = _even(short)
    return pane_w, _even(pane_w * ah / aw)


def _frame_of(pane_w: int, pane_h: int, layout: str) -> tuple[int, int]:
    return (2 * pane_w, pane_h) if layout == LAYOUT_SIDE else (pane_w, 2 * pane_h)


def compare_geometry(src_a: tuple[int, int], src_b: tuple[int, int],
                     cfg: CompareConfig) -> CompareGeometry:
    """Resolve the two-pane frame for sources `src_a` / `src_b` (each a (w, h)).

    THE PANE TAKES PANE A'S SHAPE and pane B is fitted into it. A frame whose halves are different
    shapes reads as two unrelated clips; making them agree is most of what makes the picture a
    comparison. Pane A is the reference in every other respect (the frame grid, the clock, the
    audio), so it is the reference here too.

    The pane's SHORT side is `cfg.out_height`, never upscaled past pane A's own footage — the same
    rule and the same reason as the single-lap export, applied one level down because here the
    frame is two panes. The FRAME is then held inside one 4K frame like every H.264 frame the app
    writes (`export_video.fits_one_frame`, measured there), shrinking both panes alike when it would
    not fit: two 4K panes stacked, 3840x4320, become 2714x3052 (JOURNEY-3)."""
    aw, ah = int(src_a[0]), int(src_a[1])
    want = max(2, int(cfg.out_height))
    short = want if aw <= 0 or ah <= 0 else min(want, ah if aw >= ah else aw)
    layout = cfg.layout if cfg.layout in LAYOUT_CHOICES else LAYOUT_STACK
    pane_w, pane_h = _pane_size(short, aw, ah)
    capped = not fits_one_frame(*_frame_of(pane_w, pane_h, layout))
    if capped:
        out_w, out_h = _frame_of(pane_w, pane_h, layout)
        scale = min(math.sqrt(MAX_FRAME_PIXELS / (out_w * out_h)), MAX_FRAME_SIDE / max(out_w, out_h))
        short = _even_down(short * scale)
        pane_w, pane_h = _pane_size(short, aw, ah)
        # The long side rounds UP to even, so the first guess can be a pixel or two over.
        while short > 2 and not fits_one_frame(*_frame_of(pane_w, pane_h, layout)):
            short -= 2
            pane_w, pane_h = _pane_size(short, aw, ah)
    out_w, out_h = _frame_of(pane_w, pane_h, layout)
    return CompareGeometry(
        out_w=out_w, out_h=out_h, pane_w=pane_w, pane_h=pane_h,
        filter_a=pane_scale_filter(aw, ah, pane_w, pane_h, cfg.pane_fit),
        filter_b=pane_scale_filter(int(src_b[0]), int(src_b[1]), pane_w, pane_h, cfg.pane_fit),
        layout=layout, capped=capped)


# --------------------------------------------------------------------------- render time
# A COMPARE FRAME COSTS A SINGLE-LAP FRAME OF ITS OWN SIZE, PLUS PANE B. Everything after the two
# panes are assembled — the paint, the pipe, the encode — is the single-lap pipeline on the
# two-pane frame, which `export_video.RENDER_FPS` already prices by its pixels. What a single lap
# never pays is pane B: a second ffmpeg decoding and scaling a second source, and its picture read
# off a pipe and copied into the frame on the render's own thread. That cost follows the PANE'S
# pixels — measured, not assumed: with the 720p compare as the anchor, a constant per-frame decode
# cost predicted the 1080p-pane compare at 1.21x it and a flat factor on the single-lap figure at
# 1.30x; it took 1.50x.
# Seconds per frame per pane pixel, MEASURED 2026-09-26 on MK_18_09_26 laps 14 against 15 (4K 59.94
# HEVC), side by side, 2025 frames, on the Mac at load 4.8-5.2 (the conditions `RENDER_FPS` was
# measured in): 31.8 / 32.1 s end to end at 720p panes and 47.8 / 47.9 s at 1080p, which is 5.1
# and 4.5 ns; 4.8 puts both within 3 %. (The QA's 720p compare of 2026-09-25, on a busier Mac,
# took 36.2 s: 13 % over.) Timing against single-lap controls on the loaded Mac did not work: a
# compare's two decodes suffer more from other load than a lap's one, and the same 720p compare
# timed that way came out 22.7-54.1 s. LIBX264 (no VideoToolbox: CI, or a Mac where no session
# opens) is priced from ONE loaded run, and barely notices pane B, because its software encode is
# the slow stage: the 720p compare took 81.6 s between single-lap controls of 54.7 and 96.7 s,
# which scales to 3.4 ns.
COMPARE_PANE_B_S_PER_PX = {VT_H264: 4.8e-9, SW_H264: 3.4e-9}


def estimate_compare_seconds(out_w: int, out_h: int, frames: int, codec: str) -> float | None:
    """About how long a compare of `frames` frames of the two-pane `out_w x out_h` frame takes to
    render on `codec`'s path: the single-lap estimate for that frame plus pane B's share, one
    pane's pixels at `COMPARE_PANE_B_S_PER_PX` each frame. None for a path with no measurement,
    or nothing to render. Like the single-lap figure it is what the picker quotes before the
    render; the progress dialog's live ETA, timed on the real render, is the one to trust."""
    base = estimate_render_seconds(out_w, out_h, frames, codec)
    per_px = COMPARE_PANE_B_S_PER_PX.get(codec)
    if base is None or per_px is None:
        return None
    return base + frames * (out_w * out_h / 2) * per_px


# --------------------------------------------------------------------------- the distance lock
@dataclass(frozen=True)
class LockedTrack:
    """The per-output-frame answer to "where are both panes, and how far apart are they".

    Every array holds one entry per OUTPUT frame, on pane A's frame grid:
      * `fraction`   — s in [0, 1], the track position (the baseline's fraction) BOTH panes are
        held at;
      * `t_b_media`  — pane B's media time, on pane B's session's OWN media clock;
      * `elapsed_a` / `elapsed_b` — seconds into each lap at that s. Their difference is the gap,
        and it is `Session.delta_between(lap_a, lap_b, t)` by construction: the same
        on-track warp, spelled with the public cursor mappers.
    """

    fraction: np.ndarray
    t_b_media: np.ndarray
    elapsed_a: np.ndarray
    elapsed_b: np.ndarray
    speed_a: np.ndarray
    speed_b: np.ndarray

    @property
    def delta(self) -> np.ndarray:
        """Lap A's gap to lap B at the same track position: negative = A is ahead."""
        return self.elapsed_a - self.elapsed_b


def _lap_span(session, lap_id: int) -> tuple[float, float]:
    """A lap's TELEMETRY window as (start, span). Raises if the lap has no usable window."""
    win = session.lap_window(lap_id)
    if win is None:
        raise ValueError(f"lap {lap_label(lap_id)} has no window to compare")
    t0, t1 = float(win[0]), float(win[1])
    if not (t1 > t0):
        raise ValueError(f"lap {lap_label(lap_id)} has an empty window")
    return t0, t1 - t0


def _require_distance_axis(session, lap_id: int, t_probe: float) -> None:
    """Refuse a lap that cannot be placed on a distance axis — <2 points, or an odometer that never
    advances (a stationary "lap").

    IT HAS TO BE ASKED IN THE FORWARD DIRECTION, which is why this is its own step rather than a
    None check on the inverse. `plot_x_at_media_time` guards `dists[-1] <= 0` and answers None;
    `media_time_at_plot_x` has no such guard — it multiplies the fraction by a zero total and
    interpolates on a flat axis, which returns a perfectly ordinary-looking number. So a degenerate
    lap B would sail through the inverse and export as a pane frozen on its first frame, with a Δ
    that looks like a real measurement. Asked forwards, it is refused before any ffmpeg starts."""
    if session.plot_x_at_media_time(lap_id, float(t_probe), "distance", _UNIT_TOTAL) is None:
        raise ValueError(
            f"lap {lap_label(lap_id)} cannot be placed on a distance axis (too few points, or a "
            f"zero-length odometer) — there is no track position to lock to")


def _speed_at(session, tt: float) -> float | None:
    """km/h at telemetry time `tt`, through the SAME accessors the live readout and the single-lap
    export use, so both panes' numbers are the app's numbers."""
    tv = getattr(session, "tv", None)
    if tv is None or not len(tv):
        return None
    i = session.index_at_time(tt)
    return float(tv[i]) if i is not None else None


def lock_to_track(session_a, lap_a: int, session_b, lap_b: int, media_times_a) -> LockedTrack:
    """Lock lap B onto lap A's frame grid by TRACK POSITION.

    `media_times_a` are the output frames' media times on session A's clock (what `frame_times`
    produced). For each, this walks A's media time -> A's telemetry time -> the track fraction s
    (the Δ baseline's, through lap A's warp) -> lap B's telemetry time at the SAME place -> pane
    B's media time on SESSION B's clock.

    THE THREE CLOCK CROSSINGS ARE THE WHOLE CORRECTNESS. A frame time is a MEDIA time and every
    Session series is indexed on the TELEMETRY (GPS9 true) clock; the two drift apart by up to
    0.22 s over a long recording, by a different amount in each recording. So A converts with A's
    clock, B converts back with B's own, and nothing in between ever mixes them.

    The cursor mappers clamp at both ends of a lap, so s lands in [0, 1] and `t_b` inside lap B's
    window with no special case — which is also the answer to "what if one lap is shorter": there
    is no running out, only a different amount of B's footage consumed per output frame.

    A FRAME AT OR PAST LAP A'S FINISH IS BOTH FINISHES, EXACTLY. The render ends on lap A's finish
    frame (`with_finish_frame`), where the two clocks must read the two lap times as the lap table
    prints them — not a clock-conversion round trip an ulp short of them, which is the single-lap
    rule (`_strip_runs`) applied to both panes. Before, the clip stopped one frame short of the line
    and never showed either time: 0:46.799 / 0:46.903 against the table's 0:46.808 / 0:46.912 on
    the owner's PB compare (JOURNEY-4).

    Raises ValueError when either lap is degenerate (the mappers answer None), rather than silently
    exporting a pane that never moves."""
    times_a = np.asarray(media_times_a, dtype=float)
    a_start, a_span = _lap_span(session_a, lap_a)
    b_start, b_span = _lap_span(session_b, lap_b)
    _require_distance_axis(session_a, lap_a, a_start)
    _require_distance_axis(session_b, lap_b, b_start)
    # Lap A's finish on the MEDIA clock the frame times are on, the way `lap_window_for_export`
    # converts it; the tolerance is `overlay_values_at`'s, for a finish frame an ulp short.
    a_finish = _media_time(session_a, a_start + a_span) - ON_LINE_S
    n = len(times_a)
    fraction = np.empty(n, dtype=float)
    t_b_media = np.empty(n, dtype=float)
    elapsed_a = np.empty(n, dtype=float)
    elapsed_b = np.empty(n, dtype=float)
    speed_a = np.full(n, np.nan, dtype=float)
    speed_b = np.full(n, np.nan, dtype=float)
    for i, t in enumerate(times_a):
        tt_a = _telemetry_time(session_a, float(t))
        if float(t) >= a_finish:
            s, tt_b = 1.0, b_start + b_span
            elapsed_a[i], elapsed_b[i] = a_span, b_span
        else:
            s = session_a.plot_x_at_media_time(lap_a, tt_a, "distance", _UNIT_TOTAL)
            if s is None:
                raise ValueError(
                    f"lap {lap_label(lap_a)} cannot be placed on a distance axis (too few points, "
                    f"or a zero-length odometer) — there is no track position to lock to")
            s = min(max(float(s), 0.0), 1.0)
            tt_b = session_b.media_time_at_plot_x(lap_b, s, "distance", _UNIT_TOTAL)
            if tt_b is None:
                raise ValueError(
                    f"lap {lap_label(lap_b)} cannot be placed on a distance axis (too few points, "
                    f"or a zero-length odometer) — there is no track position to lock to")
            tt_b = float(tt_b)
            elapsed_a[i] = min(max(tt_a - a_start, 0.0), a_span)
            elapsed_b[i] = min(max(tt_b - b_start, 0.0), b_span)
        fraction[i] = s
        t_b_media[i] = _media_time(session_b, tt_b)
        sa = _speed_at(session_a, tt_a)
        sb = _speed_at(session_b, tt_b)
        if sa is not None:
            speed_a[i] = sa
        if sb is not None:
            speed_b[i] = sb
    return LockedTrack(fraction=fraction, t_b_media=t_b_media, elapsed_a=elapsed_a,
                       elapsed_b=elapsed_b, speed_a=speed_a, speed_b=speed_b)


# --------------------------------------------------------------------------- a compare at one pass
# "Export comparison video ▸ This pass": the compare the driver was LOOKING AT when he started it
# from a pass ("Compare with my typical pass", a Coaching row's Compare). Before it, that export
# rendered the two whole laps (DECISIONS §19/§20). It is the live pass compare, frame for frame:
#
#   * EACH PANE PLAYS ITS OWN PASS CLIP, started together at its clip start, at real speed —
#     `Session.stretch_clip` on the media clock (`pass_window_for_export`, the window a single
#     pass export and the Quickest row play): the lead-in, the pass, 1 s after its exit. That is
#     what the panes do on screen (`CentralView.compare_pass_with_typical` seeks both to their clip
#     starts and plays). It is NOT the track lock above, which would play pane B faster or slower
#     than real time and stretch or squeeze its lead-in and tail: the export shows the two clips
#     the driver watched, and the gap the plate states is the seam's, counted at pane A's place.
#   * THE SHORTER CLIP HOLDS ITS LAST FRAME until the longer one ends: each pane on screen pauses
#     itself at its own clip end, and the frame it pauses on is the one it holds. Ending the file
#     with pane A's clip, as the whole-lap compare ends on lap A, was the other choice: on the
#     demo's 17 offered corner pairs pane B's clip is the longer in 9 (by up to 2.85 s), and
#     though its exit always fell inside pane A's clip there, nothing bounds that (each lead-in is
#     clamped on its own lap), so a slower pane B could be cut before its own exit. The audio is
#     pane A's own clip's; it stops where pane A's picture stops.
#   * THE Δ PLATE IS THE SEAM'S RULE, CALLED: `compare_controller.PassAnchor.value` at pane A's
#     frame — no number before the entry, the gap since the entry inside it, the passes' printed
#     gap held after the exit — neutral and arrowless inside the stretch's step
#     (`PassAnchor.reads_level`), and the held gap neutral for a typical-pass compare
#     (`held_neutral`). No new threshold, and nothing the live compare does not show.
#   * NO LAP CLOCK AND NO TRACK BAR: mid-lap, a running lap clock reads as a lap time and the bar
#     as the whole lap. Each pane's plate names its lap and the pass, and from that pane's own exit
#     on its pass time, as a single pass clip's strip does ("LAP 13   C3 · 2.32 s").
@dataclass(frozen=True)
class PassPair:
    """The pass a compare export is OF: its label ("C3", "S2") and the live compare's readout rule
    (`compare_controller.PassAnchor`, read for `value` / `held` / `reads_level` / `held_neutral` /
    `pass_s`, never imported: the anchor is handed in)."""

    label: str
    rule: object


@dataclass(frozen=True)
class ClipTrack:
    """Per output frame of a pass compare: where each pane is in its own clip. `t_a` / `t_b` are
    TELEMETRY times (held at the clip's last frame once that pane's clip has ended); `t_b_media`
    is pane B's frame on the media clock, which `_PaneStream` reads."""

    t_a: np.ndarray
    t_b: np.ndarray
    t_b_media: np.ndarray
    speed_a: np.ndarray
    speed_b: np.ndarray


def pass_frame_counts(spec, fps: float) -> tuple[int, int]:
    """(pane A's, pane B's) clip in frames at `fps`: what each pane's decoder delivers."""
    return (frame_count(spec.t0, spec.t1, fps), frame_count(spec.t_b0, spec.t_b1, fps))


def lock_to_clips(session, spec, media_times_a, fps: float) -> ClipTrack:
    """Each output frame's place in both pass clips: frame i is frame i of each pane's own clip,
    or that clip's last frame once it has ended (the held frame). Both panes are of `session`
    (a pass compare is one recording's), each converted back onto the telemetry clock the
    readout rule and the speeds speak."""
    times = np.asarray(media_times_a, dtype=float)
    n_a, n_b = pass_frame_counts(spec, fps)
    n = len(times)
    t_a = np.empty(n, dtype=float)
    t_b = np.empty(n, dtype=float)
    t_b_media = np.empty(n, dtype=float)
    speed_a = np.full(n, np.nan, dtype=float)
    speed_b = np.full(n, np.nan, dtype=float)
    for i in range(n):
        tm_a = float(spec.t0) + min(i, n_a - 1) / float(fps)
        tm_b = float(spec.t_b0) + min(i, n_b - 1) / float(fps)
        t_a[i] = _telemetry_time(session, tm_a)
        t_b[i] = _telemetry_time(session, tm_b)
        t_b_media[i] = tm_b
        sa, sb = _speed_at(session, t_a[i]), _speed_at(session, t_b[i])
        if sa is not None:
            speed_a[i] = sa
        if sb is not None:
            speed_b[i] = sb
    return ClipTrack(t_a=t_a, t_b=t_b, t_b_media=t_b_media, speed_a=speed_a, speed_b=speed_b)


def build_pass_frames(session, spec, track: ClipTrack) -> list[CompareFrame]:
    """Every string a pass compare draws, per frame: the plates and the Δ by `PassAnchor`'s rule."""
    pp: PassPair = spec.pass_pair
    rule = pp.rule
    arrow = bool(getattr(spec.config, "delta_arrow", True))
    unit = spec.config.speed_unit
    pass_s = rule.pass_s
    d_fmt = PRINT_DECIMALS

    def plate(side: int, label: str, t: float) -> str:
        text = f"{label}   {pp.label}"
        if rule.held(side, t):            # the pane is past its own exit: its pass time
            text += f" · {pass_s[side]:.{d_fmt}f} s"
        return text

    frames = []
    for i in range(len(track.t_a)):
        ta, tb = float(track.t_a[i]), float(track.t_b[i])
        d = rule.value(0, ta, session.delta_between(spec.lap_id, spec.lap_b, ta))
        neutral = (d is None or (rule.held_neutral and rule.held(0, ta))
                   or rule.reads_level(d))
        sa, sb = _finite(track.speed_a[i]), _finite(track.speed_b[i])
        frames.append(CompareFrame(
            fraction=float("nan"), delta=d,
            caption_a=plate(0, spec.label_a, ta), caption_b=plate(1, spec.label_b, tb),
            speed_a_kmh=sa, speed_b_kmh=sb,
            speed_a=theme.speed_number(sa, 0, unit), speed_b=theme.speed_number(sb, 0, unit),
            delta_run=theme.format_delta_run(d, units=False, arrow=arrow and not neutral),
            neutral=neutral))
    return frames


# --------------------------------------------------------------------------- the spec
@dataclass
class CompareSpec(ExportSpec):
    """An `ExportSpec` for pane A, plus everything pane B needs.

    Inheriting is what lets the whole inherited pipeline — `build_decode_cmd`, `build_encode_cmd`,
    `guard_validate_window`, `local_t0`, the audio map — keep describing PANE A without a second
    vocabulary for the same things. `t_b0`/`t_b1` are lap B's media window on SESSION B's clock,
    which is a different clock from `t0`/`t1` whenever the panes come from different recordings;
    they are never compared with A's and only ever handed to B's own decoder.

    The caller owns both sources and must `cleanup()` when the render is done."""

    lap_b: int = -1
    source_b: VideoSource | None = None
    t_b0: float = 0.0
    t_b1: float = 0.0
    cross: bool = False
    label_a: str = ""
    label_b: str = ""
    # A compare AT ONE PASS (`build_pass_compare_spec`): then `t0`/`t1` and `t_b0`/`t_b1` are the
    # two passes' own clips, and the render is clip-locked rather than track-locked (`PassPair`).
    pass_pair: PassPair | None = None
    # Pane B's ⚠ set (pane A's is the inherited `not_counted`), each from ITS OWN session: a lap
    # in it is tagged on its pane and the gap is neutral (`build_frames`).
    not_counted_b: frozenset = frozenset()

    def __post_init__(self):
        super().__post_init__()
        if self.source_b is None:
            raise ValueError("a compare export needs a video source for pane B")
        if self.config.overlay_only:
            # An overlay-only render composites onto transparency with no footage under it. There
            # is no second picture to lock to, so a "distance-locked overlay track" would be an
            # ordinary overlay track with a misleading name.
            raise ValueError("a compare export has no overlay-only (alpha) mode")
        if not self.label_a:
            self.label_a = f"LAP {lap_label(self.lap_id)}"
        if not self.label_b:
            self.label_b = f"LAP {lap_label(self.lap_b)}"

    def spec_b(self, tail: float = 0.0) -> ExportSpec:
        """Pane B's window as a plain `ExportSpec`, so B's decode is built by exactly the same
        `build_decode_cmd` (its `-ss` and frame pick, concat span across a seam, hwaccel) and
        refused by exactly the same `guard_validate_window` as pane A's.

        `tail` extends the decode a couple of frames past the finish line. `frame_times` emits
        `ceil(duration*fps)` frames while the lock's last frame index is `round(duration*fps)`, so
        a window whose frame count rounds UP asks for one frame more than an exact-length decode
        produces. Two frames of slack cost nothing and remove the whole edge case."""
        return ExportSpec(out_path="", lap_id=self.lap_b, t0=self.t_b0,
                          t1=self.t_b1 + max(0.0, float(tail)),
                          source=self.source_b, config=self.config)

    def output_frame(self, probe) -> tuple[int, int, float]:
        """(out_w, out_h, fps) of the TWO-PANE frame — what `CompareRenderer._resolve_geometry`
        builds, so the free-space guard sizes a compare as the double-height (or double-width)
        picture it is rather than as one pane."""
        a_w, a_h, a_fps = probe(self.source.probe_path)
        b_w, b_h, _ = probe(self.source_b.probe_path)
        geo = compare_geometry((a_w, a_h), (b_w, b_h), self.config)
        return geo.out_w, geo.out_h, resolve_fps(self.config, a_fps)

    def cleanup(self) -> None:
        """Free both panes' temp concat lists. Idempotent."""
        for src in (self.source, self.source_b):
            if src is not None:
                src.cleanup()


def _source_for(session, t0: float, t1: float, src_path: str | None) -> VideoSource:
    """The VideoSource for a GLOBAL media window: through the session's ChapterMap when it has one
    (a single chapter, or a concat span across a seam), else the plain single file."""
    chapter_map = getattr(session, "chapters", None)
    if chapter_map is not None and getattr(chapter_map, "chapters", None):
        return resolve_video_source(chapter_map, t0, t1)
    path = src_path or getattr(session, "video_path", None)
    if not path:
        raise ValueError("session has no video source to export")
    return single_file_source(path)


def build_compare_spec(session_a, out_path: str, lap_a: int, lap_b: int,
                       session_b=None, config: CompareConfig | None = None,
                       src_path_a: str | None = None, src_path_b: str | None = None,
                       label_a: str = "", label_b: str = "") -> CompareSpec:
    """Build the `CompareSpec` for lap `lap_a` (pane A) against `lap_b` (pane B).

    `session_b` is pane B's Session — the same object for an ordinary compare, another recording's
    for a cross-recording one. Each pane's window comes from ITS OWN session through
    `lap_window_for_export`, the funnel that converts a telemetry lap window onto that recording's
    media clock and clamps it to that recording's footage; each pane's source is then resolved from
    ITS OWN chapter table.

    THERE IS NO LEAD-IN/LEAD-OUT ARGUMENT, DELIBERATELY. Padding is footage OUTSIDE the lap, where
    there is no track position to lock to: s would pin at 0 or 1 and pane B would simply freeze. A
    padded compare is a distance-locked clip with un-locked ends — the exact half-honest artifact
    this feature exists to replace.

    Raises ValueError if either lap has no usable window."""
    session_b = session_b if session_b is not None else session_a
    cfg = config or CompareConfig()
    win_a = lap_window_for_export(session_a, lap_a)
    if win_a is None:
        raise ValueError(f"lap {lap_label(lap_a)} has no usable export window")
    win_b = lap_window_for_export(session_b, lap_b)
    if win_b is None:
        raise ValueError(f"lap {lap_label(lap_b)} has no usable export window")
    a0, a1 = win_a
    b0, b1 = win_b
    # A compare is always cut on both lines, so it ends on its FINISH FRAME like an unpadded lap
    # clip (`ends_on_finish`, `with_finish_frame`), and both sources reach far enough past their
    # finish to hold it — into the next chapter when a lap ends just before a seam.
    reach = _FINISH_FRAME_REACH_S
    source_a = _source_for(session_a, a0, a1 + reach, src_path_a)
    try:
        source_b = _source_for(session_b, b0, b1 + reach, src_path_b)
    except Exception:
        source_a.cleanup()
        raise
    return CompareSpec(out_path=out_path, lap_id=lap_a, t0=a0, t1=a1, source=source_a,
                       config=cfg, lap_b=lap_b, source_b=source_b, t_b0=b0, t_b1=b1,
                       cross=session_b is not session_a, label_a=label_a, label_b=label_b,
                       ends_on_finish=True,
                       not_counted=data_quality.not_counted_ids(session_a),
                       not_counted_b=data_quality.not_counted_ids(session_b))


def build_pass_compare_spec(session, out_path: str, lap_a: int, lap_b: int, anchor,
                            config: CompareConfig | None = None, src_path: str | None = None,
                            label_a: str = "", label_b: str = "") -> CompareSpec:
    """The `CompareSpec` of the live compare AT ONE PASS (`PassPair`): lap `lap_a`'s pass (pane A)
    beside lap `lap_b`'s through the stretch `anchor` names (`compare_controller.PassAnchor`, its
    `key`), each pane's window its own pass clip (`pass_window_for_export`, the clip the pane
    played) and its source resolved over that window — a concat across a chapter seam the clip
    straddles, in either pane or both. One recording's two laps: the live pass compare is never
    cross-recording. Raises ValueError when either pass has no clip."""
    cfg = config or CompareConfig()
    key = getattr(anchor, "key", None)
    if key is None or getattr(anchor, "pass_s", None) is None:
        raise ValueError(f"the compare at {anchor.label} names no pass to export")
    wins = []
    for lap in (lap_a, lap_b):
        win = pass_window_for_export(session, lap, int(key))
        if win is None:
            raise ValueError(f"lap {lap_label(lap)} has no clip through {anchor.label} to export")
        wins.append(win)
    (a0, _ae, _ax, a1), (b0, _be, _bx, b1) = wins
    source_a = _source_for(session, a0, a1, src_path)
    try:
        source_b = _source_for(session, b0, b1, src_path)
    except Exception:
        source_a.cleanup()
        raise
    return CompareSpec(out_path=out_path, lap_id=lap_a, t0=a0, t1=a1, source=source_a,
                       config=cfg, lap_b=lap_b, source_b=source_b, t_b0=b0, t_b1=b1,
                       label_a=label_a, label_b=label_b,
                       pass_pair=PassPair(label=anchor.label, rule=anchor))


# --------------------------------------------------------------------------- pane B's stream
class _PaneStream:
    """Pane B's decoder, and the frame-stepping that IS the distance lock.

    ONE linear decode at the output fps, so B's stream is a uniform grid starting at its window's
    t0: frame j is the picture at `t0 + j/fps`. `frame_at(k)` walks FORWARD to frame k, dropping
    the frames in between (B running slow against A) or returning the frame it already holds (B
    running fast). k is monotone non-decreasing by construction — both laps' odometers are
    monotone, so the map from A's frames to B's is too — which is exactly why one forward pass
    suffices and no seeking is ever needed.

    At end of stream the last decoded frame is HELD rather than the render failing: B's window is
    clamped to its own footage, so a lap at the very end of a recording can come up a frame or two
    short, and throwing away an otherwise-correct 90-second clip over that is the wrong trade.
    `held` counts them so the caller can say so."""

    def __init__(self, spec: ExportSpec, pane_w: int, pane_h: int, fps: float,
                 hwaccel: bool, scale_filter: str):
        self._spec = spec
        self._pane_w = int(pane_w)
        self._pane_h = int(pane_h)
        self._bytes = int(pane_w) * int(pane_h) * 3
        self._fps = float(fps)
        self._hwaccel = bool(hwaccel)
        self._filter = scale_filter
        self.proc: subprocess.Popen | None = None
        self._err: _StderrDrainer | None = None
        self._k = -1                       # index of the frame currently held
        self._cur: bytes | None = None
        self._eof = False
        self.held = 0                      # output frames served after the stream ran out
        self.decoded = 0                   # frames actually read off the pipe

    @property
    def cmd(self) -> list[str]:
        return build_decode_cmd(self._spec, self._pane_w, self._pane_h, self._fps,
                                self._hwaccel, self._filter)

    def start(self) -> None:
        self.proc = subprocess.Popen(self.cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        # Drained off-thread for the same reason pane A's is: a chatty ffmpeg that fills its ~64 KB
        # stderr pipe would block while the render loop is busy on the frame pipes.
        stderr = getattr(self.proc, "stderr", None)
        self._err = _StderrDrainer(stderr) if stderr is not None else None

    def index_for(self, t_media: float) -> int:
        """Which frame of B's uniform stream shows media time `t_media`. Rounds to the NEAREST
        frame rather than flooring: flooring would bias every pane-B frame half a frame late, which
        at 30 fps is 16.7 ms of systematic lag added to a lock whose whole claim is that it has
        none."""
        return max(0, int(round((float(t_media) - self._spec.t0) * self._fps)))

    def frame_at(self, k: int) -> bytes | None:
        """The pane-B picture for stream frame `k`, or None if the stream never produced one."""
        stdout = self.proc.stdout if self.proc is not None else None
        while self._k < k and not self._eof and stdout is not None:
            raw = stdout.read(self._bytes)
            if not raw or len(raw) < self._bytes:
                self._eof = True
                break
            self._cur = raw
            self._k += 1
            self.decoded += 1
        if self._eof and self._k < k:
            self.held += 1
        return self._cur

    def close(self) -> None:
        """Release the stderr drainer. The render's own `_finish`/`cancel` reap the process — it is
        in `_extra_procs`, so the watchdog can kill it too."""
        if self._err is not None:
            self._err.join(timeout=1.0)


# --------------------------------------------------------------------------- the overlay
@dataclass(frozen=True)
class CompareFrame:
    """Everything ONE output frame says, resolved before the render starts.

    Both the drawn value and the drawn STRING are carried for the speeds: the painter wants the
    value (it formats through the app's own `theme.speed_number`, so the two exports cannot drift),
    and the pill budget wants the string, measured over every frame."""

    fraction: float
    delta: float | None
    caption_a: str
    caption_b: str
    speed_a_kmh: float | None
    speed_b_kmh: float | None
    speed_a: str
    speed_b: str
    delta_run: str
    # A pass compare's Δ drawn neutral whatever its size (`build_pass_frames`: no number yet, inside
    # the stretch's step, or a typical-pass compare's held gap). A whole-lap frame keeps the
    # timing-step colour rule alone (`burned_delta_colour`).
    neutral: bool = False


# Layout fractions, all of the PANE's short side (`overlay_unit`), so a pane composes the same way
# at any size and the two panes compose identically to each other.
_CAPTION_H_FRAC = 0.042       # the "LAP n   m:ss.mmm" pill
_READOUT_H_FRAC = 0.040       # the speed pill — the single-lap export's own fraction
_MARGIN_FRAC = 0.024
_DELTA_H_FRAC = 0.062         # the gap pill: the biggest element in the frame, because it is the point
_PROGRESS_H_FRAC = 0.009      # the track-position bar along the bottom edge
_PILL_PAD_FRAC = 0.34         # a pill's inner left/right padding, as a fraction of its height
_DELTA_GAP_K = 10.0           # "LAP 12 vs LAP 7" -> the Δ, in k units (k = pill height / 44)


class ComparePainter:
    """Paints the compare overlay onto a composited two-pane frame.

    EVERY PILL IS SIZED FROM THE STRINGS THE RENDER WILL ACTUALLY DRAW, measured once over all
    frames rather than estimated from the series behind them. The single-lap exporter learned that
    the hard way — a budget re-derived under a different sampling convention disagreed with the ink
    twice, by +9.57 px and +6.59 px — and a compare render makes it easy, because the lock is
    already precomputed and so is every string that depends on it. The widths are therefore exact
    AND constant, so no pill breathes as the numbers change.

    WHERE THINGS SIT IS DECIDED BY THE LAYOUT, not by taste: the gap pill goes ON the seam when the
    panes are stacked (it belongs to neither pane, and the seam is the one place that is true of),
    and at the bottom centre when they are side by side, where the seam runs through the middle of
    both pictures. In the side-by-side layout pane B's own elements mirror to the OUTER corner, so
    the centre stays clear for the gap.

    Qt paint devices only (QImage/QPainter): a render runs on a worker thread, where no QWidget may
    be constructed."""

    def __init__(self, geo: CompareGeometry, cfg: CompareConfig, frames: list[CompareFrame],
                 prefix: str, progress: bool = True):
        self._geo = geo
        self._cfg = cfg
        self._prefix = prefix
        # The track-position bar: a whole-lap compare's. A pass compare has no one position (each
        # pane plays its own clip) and a lap fraction would read as the whole lap.
        self._progress = progress
        unit = overlay_unit(geo.pane_w, geo.pane_h)
        self._unit = unit
        self._margin = unit * _MARGIN_FRAC
        self._caption_h = unit * _CAPTION_H_FRAC
        self._readout_h = unit * _READOUT_H_FRAC
        self._delta_h = unit * _DELTA_H_FRAC
        self._progress_h = max(1.0, unit * _PROGRESS_H_FRAC)
        self._caption_font = _font(self._caption_h * 0.54, bold=True)
        self._prefix_font = _font(self._delta_h * 0.34, bold=True)
        self._delta_font = _font(self._delta_h * 0.56, bold=True)
        # --- the pill budget: the max over this render's own strings ---
        fm_cap = QFontMetricsF(self._caption_font)
        self._caption_w = 2 * self._caption_h * _PILL_PAD_FRAC + max(
            (fm_cap.horizontalAdvance(t) for f in frames for t in (f.caption_a, f.caption_b)),
            default=0.0)
        self._readout_w = readout_pill_width(
            self._readout_h, [f.speed_a for f in frames] + [f.speed_b for f in frames],
            units.speed_label(cfg.speed_unit))
        k = self._delta_h / 44.0
        self._delta_w = (2 * self._delta_h * _PILL_PAD_FRAC
                         + QFontMetricsF(self._prefix_font).horizontalAdvance(prefix)
                         + _DELTA_GAP_K * k
                         + max((QFontMetricsF(self._delta_font).horizontalAdvance(f.delta_run)
                                for f in frames), default=0.0))

    # ------------------------------------------------------------------ geometry
    def _mirror(self, side: int) -> bool:
        """Whether pane `side`'s corner elements hug its OUTER edge. Only pane B, only side by
        side — where the gap pill straddles the seam and a left-aligned pane-B readout would sit
        under it."""
        return side == 1 and self._geo.layout == LAYOUT_SIDE

    def _corner(self, pane: QRectF, side: int, w: float, h: float, top: bool) -> QRectF:
        x = (pane.right() - self._margin - w) if self._mirror(side) else (pane.x() + self._margin)
        y = (pane.y() + self._margin) if top else (pane.bottom() - self._margin - h)
        return QRectF(x, y, w, h)

    def delta_box(self) -> QRectF:
        """Where the gap is stated. Public because the geometry is the composition decision and a
        test that checks the pill clears the other elements should read it, not re-derive it."""
        x = (self._geo.out_w - self._delta_w) / 2.0
        if self._geo.layout == LAYOUT_SIDE:
            y = self._geo.out_h - self._progress_h - self._margin - self._delta_h
        else:
            y = self._geo.pane_h - self._delta_h / 2.0
        return QRectF(x, y, self._delta_w, self._delta_h)

    # ------------------------------------------------------------------ painting
    def paint(self, img: QImage, frame: CompareFrame) -> None:
        p = QPainter(img)
        try:
            p.setRenderHint(QPainter.Antialiasing, True)
            self._paint_seam(p)
            panes = ((frame.caption_a, frame.speed_a_kmh), (frame.caption_b, frame.speed_b_kmh))
            for side, (caption, speed) in enumerate(panes):
                rect = self._geo.pane_rect(side)
                self._paint_caption(p, rect, side, caption)
                self._paint_speed(p, rect, side, speed)
            self._paint_delta(p, frame)
            if self._progress:
                self._paint_progress(p, frame.fraction)
        finally:
            p.end()

    def _paint_seam(self, p: QPainter) -> None:
        """The line between the panes — a bright hairline over a wider dark one, so it reads
        against both a pale sky and a dark hedge without a box behind it (the halo idea every other
        burned element uses)."""
        w = max(1.0, self._unit * 0.0022)
        if self._geo.layout == LAYOUT_SIDE:
            x = float(self._geo.pane_w)
            a, b = QPointF(x, 0.0), QPointF(x, float(self._geo.out_h))
        else:
            y = float(self._geo.pane_h)
            a, b = QPointF(0.0, y), QPointF(float(self._geo.out_w), y)
        p.setPen(QPen(_c(EXPORT.halo, 200), w * 3.0))
        p.drawLine(a, b)
        p.setPen(QPen(_c(EXPORT.text, 190), w))
        p.drawLine(a, b)

    def _pill(self, p: QPainter, box: QRectF) -> None:
        """The slim dark plate every run sits on — the same shape, alpha and corner radius as the
        single-lap export's readout and lap strip, so one clip does not look like another app's."""
        k = box.height() / 44.0
        p.setBrush(_c(EXPORT.halo, 165))
        p.setPen(QPen(_c(EXPORT.text, 55), 1.0 * k))
        p.drawRoundedRect(box, 8 * k, 8 * k)

    def _paint_caption(self, p: QPainter, pane: QRectF, side: int, text: str) -> None:
        """WHICH lap this pane is, and ITS OWN running clock. Two clocks at the same corner reading
        different times is the whole feature said without words; the Δ pill is the same statement
        as a number."""
        box = self._corner(pane, side, self._caption_w, self._caption_h, top=True)
        self._pill(p, box)
        pad = self._caption_h * _PILL_PAD_FRAC
        _text_at(p, box.adjusted(pad, 0, -pad, 0), Qt.AlignVCenter | Qt.AlignLeft, text,
                 self._caption_font, EXPORT.text, halo=2.2 * (self._caption_h / 44.0))

    def _paint_speed(self, p: QPainter, pane: QRectF, side: int, speed_kmh: float | None) -> None:
        box = self._corner(pane, side, self._readout_w, self._readout_h, top=False)
        # `_paint_readout` IS the single-lap export's bottom-left speed pill, reused rather than
        # re-drawn so the two exports cannot drift in how a speed is stated. It reads only
        # `speed_kmh` and `lap_id` off the values object; a non-None lap is what makes it print a
        # number instead of the no-lap em dash, and every frame of a compare export is inside both
        # laps by construction.
        vals = OverlayValues(t=0.0, lap_id=0, speed_kmh=speed_kmh, delta_s=None, g=None,
                             marker_index=None)
        _paint_readout(p, box, vals, self._cfg.speed_unit)

    def _paint_delta(self, p: QPainter, frame: CompareFrame) -> None:
        box = self.delta_box()
        self._pill(p, box)
        k = self._delta_h / 44.0
        pad = self._delta_h * _PILL_PAD_FRAC
        inner = box.adjusted(pad, 0, -pad, 0)
        fm_big = QFontMetricsF(self._delta_font)
        fm_small = QFontMetricsF(self._prefix_font)
        base = inner.y() + (inner.height() + fm_big.ascent() - fm_big.descent()) / 2.0
        # The prefix names WHICH pane the sign is about — a signed number between two pictures is
        # ambiguous without it, and the colour cannot say it either.
        _draw_text(p, QPointF(inner.x(), base - (fm_big.ascent() - fm_small.ascent()) * 0.5),
                   self._prefix, self._prefix_font, EXPORT.text_dim, halo=1.8 * k)
        x = inner.x() + fm_small.horizontalAdvance(self._prefix) + _DELTA_GAP_K * k
        # The single-lap strip's colour rule (`burned_delta_colour`): white while the printed gap
        # is inside the timing step, so two laps the timing cannot separate never read as one
        # behind. The number, its sign and its arrow still print; only the colour is level.
        colour = (EXPORT.neutral if frame.neutral
                  else burned_delta_colour(frame.delta, self._cfg.palette))
        _draw_text(p, QPointF(x, base), frame.delta_run, self._delta_font, colour, halo=2.6 * k)

    def _paint_progress(self, p: QPainter, fraction: float) -> None:
        """The track-position bar: how far round the lap BOTH panes are. It is the lock made
        visible — ONE bar for two panes, because under the lock there is only one position.

        THIS BAR IS A DISTANCE, AND THE SINGLE-LAP EXPORT'S IS A TIME, AND THAT IS DELIBERATE.
        `export_video._strip_runs` fills its strip with `elapsed / lap_span`, because there the fill
        sits underneath the lap CLOCK, in the same pill, and a fill that disagreed with the number
        printed on top of it would be the contradiction. Here there is no single clock to agree
        with — there are two, one per pane, reading different times — and the one thing both panes
        share is the track position the lock holds them at. Each fill means what the thing beside it
        means.

        The two therefore diverge, and the amount is measured rather than assumed: over all 103
        valid laps of both D24 recordings, |time_fraction - distance_fraction| runs to a median of
        3.47 % of the bar on 0060 (max 8.93 %, lap 20) and 3.13 % on 0062 (max 5.14 %, lap 48).
        Neither fraction ever steps BACKWARDS on any lap of either recording, and both reach 1.0 at
        the flag — so they are two honest answers to two different questions, not one bar that is
        wrong. tests/test_export_video.py pins the single-lap meaning so a future change cannot
        quietly swap them."""
        y = self._geo.out_h - self._progress_h
        p.setPen(Qt.NoPen)
        p.setBrush(_c(EXPORT.halo, 170))
        p.drawRect(QRectF(0.0, y, float(self._geo.out_w), self._progress_h))
        p.setBrush(_c(EXPORT.accent, 225))
        p.drawRect(QRectF(0.0, y, self._geo.out_w * min(max(fraction, 0.0), 1.0),
                          self._progress_h))


def build_frames(spec: CompareSpec, lock: LockedTrack) -> list[CompareFrame]:
    """Every string and number the overlay will draw, for every frame, up front.

    Precomputing is not an optimisation: it is what lets the pill widths be the exact maximum over
    what is drawn instead of an estimate of it, and it is free here because the lock is already a
    precomputed array."""
    cfg = spec.config
    arrow = bool(getattr(cfg, "delta_arrow", True))
    unit = cfg.speed_unit
    # A ⚠ lap on either pane (kept out of the bests): its pane names it "LAP 10 · ⚠ not counted"
    # and the gap is neutral and arrowless on every frame, as a one-lap clip's Δ is
    # (export_video._frame_strip_runs; why on the frame: data_quality's frame block).
    tag = f" · {data_quality.FRAME_NOT_COUNTED}"
    tag_a = tag if data_quality.gap_is_neutral(getattr(spec, "lap_id", None),
                                               getattr(spec, "not_counted", ())) else ""
    tag_b = tag if data_quality.gap_is_neutral(getattr(spec, "lap_b", None),
                                               getattr(spec, "not_counted_b", ())) else ""
    neutral = bool(tag_a or tag_b)
    frames = []
    for i in range(len(lock.fraction)):
        d = float(lock.delta[i])
        if lock.fraction[i] >= 1.0:
            # The finish frame: both captions print the laps' times, so the gap is the difference
            # of those two printed times (`printed_gap_ms`, the Laps table's rule), not the raw
            # lap-time difference up to a millisecond off it (`Session.flag_gap`'s reason).
            d = PrintedGap.of_ms(printed_gap_ms(float(lock.elapsed_a[i]),
                                                float(lock.elapsed_b[i])))
        sa = _finite(lock.speed_a[i])
        sb = _finite(lock.speed_b[i])
        frames.append(CompareFrame(
            fraction=float(lock.fraction[i]),
            delta=d,
            caption_a=f"{spec.label_a}{tag_a}   {fmt_time(float(lock.elapsed_a[i]))}",
            caption_b=f"{spec.label_b}{tag_b}   {fmt_time(float(lock.elapsed_b[i]))}",
            speed_a_kmh=sa,
            speed_b_kmh=sb,
            # lap_id 0 (never None) so the formatter prints the number: every compare frame is
            # inside both laps, which is what the lock guarantees.
            speed_a=theme.speed_number(sa, 0, unit),
            speed_b=theme.speed_number(sb, 0, unit),
            # No ▲/▼ on a level gap: the arrow would claim the direction the white disclaims (the
            # live compare seam drops it too). The sign still prints.
            delta_run=theme.format_delta_run(d, units=False, arrow=arrow and not neutral
                                             and not burned_delta_is_level(d)),
            neutral=neutral,
        ))
    return frames


def _finite(v) -> float | None:
    return None if not np.isfinite(v) else float(v)


# --------------------------------------------------------------------------- the renderer
class CompareRenderer(Renderer):
    """The two-pane, distance-locked render.

    Everything hard is `Renderer`'s and reached through its documented seams: the stall watchdog,
    cooperative cancel, the VideoToolbox->libx264 retry, the teardown ordering that stops a decoder
    blocking on a closed pipe. What is added here is a second decoder, the resample that drives it,
    and a painter for two panes.

    TWO DECODERS, TWO SEEKS, FOR THE WHOLE RENDER. Pane A is the inherited decode; pane B is a
    `_PaneStream`, opened once with the same `-ss` (`build_decode_cmd`) and read strictly forward. The
    live compare mode could not work this way — holding the lock during PLAYBACK means a corrective
    seek per frame, measured at ~765 ms with two decoders alive — but an export does not play, it
    streams, and a stream can be resampled for free."""

    # Two frames of decode slack on pane B — see `CompareSpec.spec_b`.
    _B_TAIL_FRAMES = 2.0

    def __init__(self, session_a, spec: CompareSpec, session_b=None):
        self._session_b = session_b if session_b is not None else session_a
        # Set BEFORE the base constructor: `_extra_procs` is what the teardown and the watchdog
        # sweep, and it must answer "nothing yet" from the first moment this object exists rather
        # than raising on a half-built one.
        self._pane_b: _PaneStream | None = None
        # A compare at one pass (`PassPair`): pane A's last decoded frame, held once its own clip
        # has ended, and how many frames its decoder fell short of that clip.
        self._last_a: bytes | None = None
        self._held_a = 0
        # Pane B's window gets the SAME up-front refusal pane A's does. Without it, a bad B window
        # is discovered only as a decoder that emits nothing, minutes into a render.
        guard_validate_window(spec.spec_b())
        super().__init__(session_a, spec)

    # ---- the inherited seams ----
    # Serial pump: a compare frame is two decoders' panes assembled by `_read_source_frame` at
    # `self._i`, which a reader thread could not index (see `Renderer._PIPELINED`).
    _PIPELINED = False

    def _resolve_geometry(self, src_w: int, src_h: int) -> FrameGeometry:
        b_w, b_h, _ = probe_video_size(self._spec.source_b.probe_path)
        self._geo = compare_geometry((src_w, src_h), (b_w, b_h), self._spec.config)
        # The inherited contract is (frame, filter). The FRAME is both panes; the FILTER produces
        # one — pane A's — because each decoder fills half the picture.
        return FrameGeometry(self._geo.out_w, self._geo.out_h, self._geo.filter_a)

    def _frame_plan(self, spec: ExportSpec) -> np.ndarray:
        """A compare at one pass runs as long as the LONGER of its two clips, on pane A's grid
        (`PassPair`: the shorter one holds its last frame); a whole-lap compare is lap A's."""
        if getattr(spec, "pass_pair", None) is None:
            return super()._frame_plan(spec)
        return float(spec.t0) + np.arange(max(pass_frame_counts(spec, self._fps))) / self._fps

    def _make_painter(self) -> ComparePainter:
        prefix = f"{self._spec.label_a} vs {self._spec.label_b}"
        if self._spec.pass_pair is not None:
            self._n_a = pass_frame_counts(self._spec, self._fps)[0]
            self._lock = lock_to_clips(self._session, self._spec, self._times, self._fps)
            self._frames = build_pass_frames(self._session, self._spec, self._lock)
            return ComparePainter(self._geo, self._spec.config, self._frames, prefix,
                                  progress=False)
        self._lock = lock_to_track(self._session, self._spec.lap_id,
                                   self._session_b, self._spec.lap_b, self._times)
        self._frames = build_frames(self._spec, self._lock)
        return ComparePainter(self._geo, self._spec.config, self._frames, prefix)

    def _extra_procs(self) -> tuple:
        proc = self._pane_b.proc if self._pane_b is not None else None
        return (proc,) if proc is not None else ()

    def _respawn(self, spec: ExportSpec) -> CompareRenderer:
        return type(self)(self._session, spec, self._session_b)

    def _start(self) -> None:
        self._pane_bytes = self._geo.pane_w * self._geo.pane_h * 3
        super()._start()
        self._pane_b = _PaneStream(self._b_spec(), self._geo.pane_w, self._geo.pane_h, self._fps,
                                   self._hwaccel, self._geo.filter_b)
        self._pane_b.start()

    def _b_spec(self) -> ExportSpec:
        """Pane B's decode window, with the two-frame tail clamped to B's own footage so the slack
        can never ask ffmpeg for picture that does not exist."""
        tail = self._B_TAIL_FRAMES / self._fps
        spec_b = self._spec.spec_b(tail)
        total = footage_duration(self._session_b)
        if total is not None and spec_b.t1 > total:
            spec_b = replace(spec_b, t1=max(self._spec.t_b1, float(total)))
        return spec_b

    def _read_source_frame(self) -> bytearray | None:
        """One frame of each pane, assembled into the two-pane frame.

        Returns a BYTEARRAY, not bytes, and that is worth a line: a 1920x2160 frame is 12.4 MB, and
        the composite -> paint -> encode path would otherwise copy it three times per frame (stack,
        `tobytes`, and the painter's own `bytearray`). Writing the two panes straight into one
        mutable buffer that `_compose_frame` then paints in place leaves ONE."""
        if self._spec.pass_pair is not None:
            raw_a = self._pass_frame_a()
            if raw_a is None:
                return None
        else:
            raw_a = self._dec.stdout.read(self._pane_bytes)
            if not raw_a or len(raw_a) < self._pane_bytes:
                return None
        raw_b = self._pane_b.frame_at(
            self._pane_b.index_for(float(self._lock.t_b_media[self._i])))
        if raw_b is None:
            # Pane B decoded NOTHING. That is not a tail-of-stream nicety to hold through, it is a
            # broken export — the failure pane A's zero-frame case raises, said in B's terms.
            raise NoFramesError(
                "the compare export's second pane produced no frames — lap "
                f"{lap_label(self._spec.lap_b)} does not map onto any footage. Nothing was written.")
        buf = bytearray(self._frame_bytes)
        pane_row = self._geo.pane_w * 3
        out = np.frombuffer(buf, dtype=np.uint8).reshape(self._out_h, self._out_w * 3)
        a = np.frombuffer(raw_a, dtype=np.uint8).reshape(self._geo.pane_h, pane_row)
        b = np.frombuffer(raw_b, dtype=np.uint8).reshape(self._geo.pane_h, pane_row)
        # Row-major, so pane B is a COLUMN range of every row side by side and a ROW range of the
        # frame over/under. Neither needs a per-pixel loop or a second scaler.
        if self._geo.layout == LAYOUT_SIDE:
            out[:, :pane_row] = a
            out[:, pane_row:] = b
        else:
            out[:self._geo.pane_h] = a
            out[self._geo.pane_h:] = b
        return buf

    def _pass_frame_a(self) -> bytes | None:
        """Pane A's picture at a pass compare's frame `self._i`: its decoder's next frame while
        its own clip runs, then that clip's last frame, held (`PassPair`). None only when the
        decoder produced nothing at all — the zero-frame failure every render raises."""
        if self._i < self._n_a:
            raw = self._dec.stdout.read(self._pane_bytes)
            if raw and len(raw) == self._pane_bytes:
                self._last_a = raw
                return raw
            if self._last_a is not None:
                self._held_a += 1          # the decoder came up short of its own clip
        return self._last_a

    def _compose_frame(self, raw: bytearray) -> bytes:
        """Paint the compare overlay onto the two-pane frame and hand back bytes PACKED at
        out_w*3 — QImage scanlines are 4-byte aligned, so a non-4-aligned row has to have its
        padding stripped or every row shears and the pipe desyncs."""
        buf = raw if isinstance(raw, bytearray) else bytearray(raw)
        img = QImage(buf, self._out_w, self._out_h, 3 * self._out_w, QImage.Format_RGB888)
        self._painter.paint(img, self._frames[self._i])
        bpl = img.bytesPerLine()
        if bpl == 3 * self._out_w:
            return bytes(buf)
        arr = np.frombuffer(img.constBits(), dtype=np.uint8,
                            count=bpl * self._out_h).reshape(self._out_h, bpl)
        return arr[:, : 3 * self._out_w].tobytes()

    def _finish(self) -> None:
        if self._done:
            return
        super()._finish()
        if self._pane_b is not None:
            self._pane_b.close()

    # ---- diagnostics ----
    @property
    def geometry(self) -> CompareGeometry:
        return self._geo

    @property
    def lock(self) -> LockedTrack | ClipTrack:
        """The resample this render is using — the per-frame track fraction and pane-B media time
        (a pass compare's: each pane's place in its own clip). Exposed so a caller (or a test) can
        check the lock against the two sessions independently instead of trusting the picture."""
        return self._lock

    @property
    def frames(self) -> list[CompareFrame]:
        """What every output frame says (plates, speeds, the Δ and whether it is neutral)."""
        return self._frames

    @property
    def held_frames(self) -> int:
        """How many output frames reused pane B's last decoded picture because B's stream ran out.
        0 for a healthy export; a handful only when lap B sits at the very end of its footage."""
        return self._pane_b.held if self._pane_b is not None else 0


def render_compare(session_a, out_path: str, lap_a: int, lap_b: int,
                   session_b=None, config: CompareConfig | None = None,
                   src_path_a: str | None = None, src_path_b: str | None = None,
                   label_a: str = "", label_b: str = "",
                   progress=None, cancel=None):
    """Build the compare spec and render it to completion (headless / tests / the app's worker).

    Returns the inherited `RenderResult`; both panes' temp sources are cleaned up either way."""
    spec = build_compare_spec(session_a, out_path, lap_a, lap_b, session_b=session_b,
                              config=config, src_path_a=src_path_a, src_path_b=src_path_b,
                              label_a=label_a, label_b=label_b)
    try:
        return CompareRenderer(session_a, spec, session_b).run(progress=progress, cancel=cancel)
    finally:
        spec.cleanup()
