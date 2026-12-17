"""The Session.load pipeline: raw GPMF streams -> a cleaned, GPS9-true-clock-timed, smoothed,
segmented `pacer.Laps` + its coordinate frame.

One of the few pacer-touching modules (see AGENTS.md); numpy signal helpers live in
studio/_signal.py.
"""

from __future__ import annotations

import math
from dataclasses import replace

import numpy as np

import pacer

from . import chapters, data_quality, demo, media_clock, tracks

# numpy-only signal/clean helpers live in studio/_signal.py (shared with gmeter).
from ._signal import (
    SMOOTH_WINDOW,
    _band_lap_ids,
    _gap_segments,
    _gate_quality,
    _quality_ok,
    _smooth_timed,
)
from .ingest import read_recording  # the single-pass GPS+IMU load reader (pacer IO layer)

# Data-cleaning thresholds (see studio/dev/diagnose.py; validated on real sessions).
MIN_START_SPEED = 3.0  # m/s — below this the car is stationary / GPS not yet locked
SPIKE_STEP = 50.0  # m — a lone fix farther than this from BOTH neighbours is a glitch
OFF_TRACK_MARGIN = 0.5  # drop points outside the inlier bbox (1-99 pct) expanded by this fraction
START_WIDEN = 3.0  # widen the auto start line so every lap pass crosses it
#
# Smooth the GPS track ONCE at load (see _smooth_track) so every C++-derived quantity uses the
# same coords. SMOOTH_WINDOW=13 (~1.3 s @ 10 Hz) verified in studio/dev/denoise_check.py.


# --- True-clock timing from the GPS9 per-sample timestamps -------------------------------
# A payload's fixes are laid out EVENLY across its span, and a 1.001 s GoPro payload holds 9, 10 or
# 11 of them, so the media time of an individual fix jitters by up to ~±0.05 s around the true 10 Hz
# grid. The GPS9 stream carries the true GPS fix time. We don't trust its absolute epoch (it is UTC),
# so we use only its per-sample SPACING, re-anchored per contiguous run to that run's media (naive)
# start.
#
# The re-anchoring is what is meant to keep the axis on the media clock, and MEASURE HOW OFTEN IT
# HAPPENS BEFORE RELYING ON IT: on both D24 recordings there is not a single run break in the whole
# session (0 in 28,237 samples over 2,925 s; 0 in 46,761 over 5,049 s — a chapter seam does not
# break a run, its GPS9 delta is an ordinary 0.100 s), so the axis is anchored ONCE, at the first
# sample, and thereafter follows the GPS clock alone. Measured drift against the media clock:
# -0.150…+0.027 s on 0060 and -0.221…+0.017 s on 0062, i.e. the media rate is ~27 ppm fast, not the
# ~0.1% this comment used to claim. It is NOT a seam effect — it accumulates smoothly and steps by
# only -0.000127 s across a seam.
#
# THE AXIS STAYS ON THE GPS CLOCK — that is what the transponder validated (docs/ACCURACY.md) — and
# the drift is undone at the SEEK instead: `media_clock.fit` below reduces the two axes to one
# affine map per recording, and the exporter and the player convert through it before they ask the
# picture for a moment. That closed the app's largest known overlay-vs-picture error (~5 frames at
# the default 30 fps export by the end of the 84-minute recording, ~10 at the GoPro's 59.94).
GPS9_MIN_DT_S = 0.02    # an inter-sample GPS9 delta below this is a duplicate/garbage fix
GPS9_MAX_DT_S = 0.40    # …above this, the run is broken (dropout / rollover)


def _gps9_times(samples, naive, rate_factor: float = 1.0):
    """Per-sample times = GPS9 spacing re-anchored per contiguous run to the naive media clock.
    Falls back to the naive time for a sentinel (ts==0) or run-break sample. A GPS5-era stream
    degrades gracefully through the RUN-BREAK arm, not the sentinel one: its fixes ARE stamped,
    from the ~1 s GPSU (see `_used_gps9_trueclock`). Returns a list aligned to `samples`,
    monotonic non-decreasing.

    `rate_factor` (default 1.0) scales only the within-run spacing (each run stays anchored at
    its media start); the load path leaves it at 1.0 — it exists only for the validator."""
    n = len(samples)
    if n == 0:
        return []
    ts = np.array([getattr(s, "timestamp_ms", 0) for s in samples], dtype=np.float64)
    naive = np.asarray(naive, float)
    out = naive.copy()
    have = ts > 0  # GPS5 / sentinel samples report 0 — keep their naive time
    i = 0
    while i < n:
        if not have[i]:
            i += 1
            continue
        # Extend a contiguous run while the GPS9 delta is a sane single-sample step.
        j = i
        while (j + 1 < n and have[j + 1]
               and GPS9_MIN_DT_S <= (ts[j + 1] - ts[j]) / 1000.0 <= GPS9_MAX_DT_S):
            j += 1
        if j > i:  # a real run [i, j]: anchor at its naive start, add GPS9 spacing (rate=1.0)
            base_naive = naive[i]
            base_ts = ts[i]
            out[i:j + 1] = base_naive + rate_factor * (ts[i:j + 1] - base_ts) / 1000.0
        i = j + 1
    # defensive monotonicity guard at run seams
    return list(np.maximum.accumulate(out))


def _used_gps9_trueclock(samples) -> bool:
    """Did the GPS9 true-clock axis actually get built, or did the load fall back to the media
    clock? True iff at least one contiguous GPS9 run exists — the SAME run rule `_gps9_times`
    uses to re-anchor spacing (two consecutive non-sentinel fixes whose delta is a sane single
    GPS9 step). The recording's timing-quality clock provenance
    (data_quality.TimingQuality.clock) is read off this.

    IT IS THE SPACING THAT DECIDES, NOT `ts > 0` — this docstring used to say "a GPS5-only camera
    reports ts==0 on every sample, so no run is found", and that is measurably false. Every one of
    the nine bundled GPS5-era sample clips reports a NON-ZERO timestamp on EVERY fix: hero6.mp4
    gives 417/417 non-zero, but only 23 DISTINCT values across those 417 fixes, because GPS5 era
    carries GPSU — one UTC stamp per ~1 s payload — repeated onto each of the ~18 fixes inside it.
    So the run rule is what rejects them, at both ends: the delta inside a payload is 0 (below
    GPS9_MIN_DT_S) and the delta across a payload boundary is ~1.0 s (above GPS9_MAX_DT_S). The
    D24 HERO13 recordings, by contrast, give 17,297 distinct stamps for 17,297 fixes at a median
    0.1000 s. Anyone simplifying this to `any(ts > 0)` would classify every HERO5-8, Max and Fusion
    recording as GPS9 true-clock."""
    ts = np.array([getattr(s, "timestamp_ms", 0) for s in samples], dtype=np.float64)
    have = ts > 0
    for i in range(len(ts) - 1):
        if (have[i] and have[i + 1]
                and GPS9_MIN_DT_S <= (ts[i + 1] - ts[i]) / 1000.0 <= GPS9_MAX_DT_S):
            return True
    return False


def _sustained_moving(samples, lo, hi, run=5):
    """First index in [lo,hi) where the car is moving for `run` consecutive samples.

    Last candidate is hi - run (the window samples[i..i+run-1] fits iff i <= hi - run), hence the
    range bound hi - run + 1 — a plain `hi - run` skips that trailing window."""
    for i in range(lo, hi - run + 1):
        if all(samples[i + k].full_speed > MIN_START_SPEED for k in range(run)):
            return i
    return lo


def _widen(seg, factor):
    """Scale a pacer.Segment about its midpoint (a longer timing line)."""
    mx = (seg.first.x + seg.second.x) / 2
    my = (seg.first.y + seg.second.y) / 2
    return tracks.make_segment(
        mx + (seg.first.x - mx) * factor, my + (seg.first.y - my) * factor,
        mx + (seg.second.x - mx) * factor, my + (seg.second.y - my) * factor,
    )


def _band_lap_count(laps) -> int:
    """Count band-around-median 'real' laps (same gate as Session.valid_lap_ids), usable
    pre-Session."""
    return len(_band_lap_ids(laps))


def _counted_driving(laps) -> tuple[int, float]:
    """The band laps a segmentation counts, and the seconds of driving they add up to."""
    ids = _band_lap_ids(laps)
    return len(ids), float(sum(laps.lap_time(i) for i in ids))


def _fit_start_line(laps, base):
    """Choose the start/finish line: prefer the given line (a known track's, or the unknown-track
    heuristic's); if a wider line (`_widen` scales about the midpoint) recovers band-laps the short
    segment missed, take the smallest such factor. Sets `laps.sectors`; returns the chosen Segment.

    A WIDER LINE HAS TO COUNT MORE LAPS AND MORE DRIVING, not only more laps. A wider line crosses
    the trace everywhere the base line does, and possibly somewhere else too, so its pieces are the
    base line's pieces cut again. Recovering a pass the base line stepped over cuts an EXCLUDED
    double-length piece into two counted laps: the count rises and so does the driving time the
    counted laps add up to. Reaching a SECOND stretch of track cuts every COUNTED lap in two, and
    the band, which is centred on the median piece, then keeps whichever half is more numerous.
    That is more "laps" as well, and a rule that asked only for more took it.

    Measured on the owner's footage (T13). On SD_30_08, the unknown-track heuristic's 30 m line
    counts 23 laps of 47.6 s / 740 m, 1109 s of driving, which is what the owner's own saved line
    gives (23 laps, median 47.6 s). Its ×1.5 widening reaches a second stretch and cuts 50 pieces,
    of which 25 of 13.3 s / 203 m are counted: 25 > 23, so it was taken, and every lap the app
    showed was 27 % of one. Those 25 pieces add up to 340 s of driving. On both chapters it is 39
    pieces against 37 laps, 518 s against 1777 s. No other recording the owner has takes a widened
    line under either rule: D24 counts the same laps at every factor, and Sandown's wider lines
    count fewer. The ±10 % distance band (#68) cannot see this, because it bands against the median
    piece, and here the median piece is the fragment.

    What the count-and-driving rule alone cannot see: a wider line that cuts every lap into two
    halves both inside the band (the second crossing within a few percent of half a lap). That
    doubles the count without dropping driving time, exactly as recovering a base line that missed
    most passes would, and only the geometry of the pieces tells those two apart. That geometry is
    now read: `_band_lap_ids` refuses a lap that does not end where it started, going the same way
    (`_signal.MAX_LAP_GAP_M` / `MAX_LAP_TURN_DEG`, L3), so such halves count for nothing here."""
    laps.sectors = pacer.Sectors(start_line=base, sector_lines=[])
    laps.update()
    base_n, base_s = _counted_driving(laps)
    best_seg = base
    # Smallest-first: take the first factor that recovers a band lap the short segment missed.
    for factor in (1.15, 1.3, 1.5):
        seg = _widen(base, factor)
        laps.sectors = pacer.Sectors(start_line=seg, sector_lines=[])
        laps.update()
        n, secs = _counted_driving(laps)
        if n > base_n and secs >= base_s:
            best_seg = seg
            break
    laps.sectors = pacer.Sectors(start_line=best_seg, sector_lines=[])
    laps.update()
    return best_seg


# Half-length (m each side of the racing line) of the heuristic unknown-track start line, and the
# number of samples each side used to estimate the local heading at the peak. _fit_start_line widens
# the line further if a pass misses it; ~a kart straight's width so the perpendicular line crosses
# the racing line once per lap.
_HEURISTIC_HALF_M = 15.0
_HEURISTIC_HEADING_SAMPLES = 5

# A crossing of a candidate line is its OWN pass when it travels within _SAME_WAY_DEG of the
# candidate's heading; any other crossing is ANOTHER STRETCH OF TRACK cutting the line. That
# happens where a circuit crosses itself, and then every lap is cut in two (see
# _heuristic_start_base). Measured on the owner's four recordings, at the held peak: 0 crossings
# by another stretch in 23-71 passes, and no own pass more than 8.4 deg off the heading (MK; the
# three Sandown recordings stay within 4.1-7.9). The synthetic figure-8's two passes are 67.4 deg
# apart. 30 deg sits between the two populations: two passes closer than that are a merge, not a
# bridge.
_SAME_WAY_DEG = 30.0
# Another stretch that cuts the line on at least this share of its own passes (and at least twice)
# refuses the place. A crossover cuts it on every lap, so the share is ~1. A spin, or a manoeuvre
# into the pits, cuts it once or twice in a whole session.
_OTHER_STRETCH_SHARE = 0.25
# The held-peak places tried, fastest first, before taking the least-cut one.
_MAX_LINE_CANDIDATES = 12


def _crossings_by_way(xs, ys, cx, cy, ux, uy, half):
    """(own, other): how many times the trace in `xs`/`ys` (local metres, time order) crosses the
    line through (cx, cy) square to the unit heading (ux, uy), within `half` metres of (cx, cy).
    `own` counts the crossings travelling within _SAME_WAY_DEG of the heading; `other` counts the
    rest."""
    ahead = (xs - cx) * ux + (ys - cy) * uy          # signed distance past the line
    j = np.flatnonzero((ahead[:-1] < 0) != (ahead[1:] < 0))
    r = ahead[j] / (ahead[j] - ahead[j + 1])
    along = ((xs[j] + r * (xs[j + 1] - xs[j]) - cx) * -uy
             + (ys[j] + r * (ys[j + 1] - ys[j]) - cy) * ux)
    j = j[np.abs(along) <= half]
    dx, dy = xs[j + 1] - xs[j], ys[j + 1] - ys[j]
    own = int(np.count_nonzero(
        dx * ux + dy * uy >= math.cos(math.radians(_SAME_WAY_DEG)) * np.hypot(dx, dy)))
    return own, len(j) - own


def _heuristic_start_base(xs, ys, speeds):
    """A SENSIBLE unknown-track start/finish line (vs an arbitrary point): a `pacer.Segment`
    perpendicular to the direction of travel at the PEAK-SPEED point — the main straight, which the
    car crosses once per lap and where a timing line reads cleanly (no mid-corner ambiguity). All
    coordinates are LOCAL metres (match `tracks.make_segment` / `cs.local`). Returns None when the
    geometry is degenerate (too few samples / no local heading) so the caller falls back to
    `laps.pick_random_start()`. NOTE: the timing stays PROVISIONAL until the user confirms the line
    (see Session.timing_verified) — this is a better DEFAULT placement, not a trusted fix.

    THE PEAK IS WHERE THE SPEED STAYS HIGHEST — the maximum of the speed held over the same 2k+1
    fixes the heading is read from (a running median), not the fastest single fix (X1). A lone
    Doppler fix is not a place. On MK_18_09 two fixes 12 s into the trace read 93.3 and 106.0 km/h
    between 64 and 42 km/h (the session's real top speed is 88 km/h): the single-fix argmax put the
    line 39 m off the racing line, it counted no lap, and the random fallback below cut the session
    into 30 pieces — 15 valid laps where the track's own line counts 19. Held over the window, the
    peak is the back straight's, where 19 are counted. On a clean peak the held maximum sits a few
    fixes EARLIER than the fastest fix (`argmax` takes the first of equal values, and braking drags
    the later windows down), which moves the line off the braking point it used to sit on: there the
    load-time position boxcar times a lap that has begun braking differently from one that has not.
    Measured on the synthetic recording's known truth (studio/dev/synth_gopro.py, 20 seeds x 14
    laps): rms lap-time error 4.27 -> 0.68 ms noise-free, 11.98 -> 11.09 ms at its default noise,
    23.32 -> 22.12 ms at twice it; on the three Sandown recordings (jailed, no track DB) the line
    moves 9-16 m back up the straight and every lap count stays as it was. Moving it further back
    was measured too and is refused: a slower crossing puts more GPS noise into the lap time than
    the braking bias it removes (at 20 fixes back, 23.58 ms at twice the noise).

    THE LINE MUST BE CROSSED ONCE PER LAP, BY ITS OWN PASS (NEW-3a). On a circuit that crosses
    itself, the fastest place can be at the crossover, and then the other pass cuts the line too.
    Every lap becomes two pieces, one per loop. Each piece ends where it started, turned by the
    angle between the passes. Under 120 deg that is a closed lap to the closure test
    (_signal.MAX_LAP_TURN_DEG), and the bands centre on the pieces because they are the majority.
    Over 120 deg every piece is open, and no lap is left at all. On the synthetic figure-8
    (`tests/_synthetic.figure8_trace`, 8 laps of 89.2 s, passes 67.4 deg apart) the held peak sat
    on the bridge and counted 15 "laps" of 43.5 and 45.7 s. So a place whose line another stretch
    cuts (`_crossings_by_way`) is refused, every lap's fixes within the line's half-length of it
    with it, and the next-fastest held place is tried. Where nothing else cuts the held peak's
    line, it is the line, exactly as before: on all four of the owner's recordings, jailed with no
    track DB, the line did not move. That includes MK_18_09, which QA read as a crossover (NEW-3):
    none of its laps crosses itself, and its line is crossed only by its own pass, 23 times.
    Only the 30 m line is checked, not the widened ones _fit_start_line may try. At ×1.3-1.5,
    Sandown's hairpin return (16.8-18.5 m from the held peak) and a stretch of MK's (20.9 m) cut
    the line, and _fit_start_line's own rule already refuses those widenings (T13). Checking them
    here would move every line the owner has."""
    n = len(speeds)
    if n < 2 * _HEURISTIC_HEADING_SAMPLES + 1:
        return None
    k = _HEURISTIC_HEADING_SAMPLES
    xs, ys = np.asarray(xs, float), np.asarray(ys, float)
    held = np.median(np.lib.stride_tricks.sliding_window_view(
        np.pad(np.asarray(speeds, float), k, mode="edge"), 2 * k + 1), axis=1)
    untried = np.ones(n, bool)
    least_cut = None                      # (share cut by other stretches, line) of the tried places
    for tried in range(_MAX_LINE_CANDIDATES):
        i = int(np.argmax(np.where(untried, held, -np.inf)))   # the first try is argmax(held)
        if not untried[i]:
            break                         # every place is refused
        a, b = max(0, i - k), min(n - 1, i + k)
        dx, dy = float(xs[b] - xs[a]), float(ys[b] - ys[a])
        heading = math.hypot(dx, dy)
        if heading < 1e-6:
            if tried == 0:
                return None               # a degenerate PEAK: the caller's random-pick fallback
            untried[i] = False
            continue
        ux, uy = dx / heading, dy / heading   # unit direction of travel at the peak
        px, py = -uy, ux                      # the perpendicular — the timing line's direction
        cx, cy = float(xs[i]), float(ys[i])
        line = tracks.make_segment(cx - px * _HEURISTIC_HALF_M, cy - py * _HEURISTIC_HALF_M,
                                   cx + px * _HEURISTIC_HALF_M, cy + py * _HEURISTIC_HALF_M)
        own, other = _crossings_by_way(xs, ys, cx, cy, ux, uy, _HEURISTIC_HALF_M)
        if other < max(2.0, _OTHER_STRETCH_SHARE * own):
            return line
        share = other / max(own, 1)
        if least_cut is None or share < least_cut[0]:
            least_cut = (share, line)
        # Refuse the PLACE, on every lap: a line beside a refused one is cut by the same stretch.
        untried &= np.hypot(xs - cx, ys - cy) > _HEURISTIC_HALF_M
    return None if least_cut is None else least_cut[1]


def _clean(samples, spans, naive):
    """Trim the stationary lead-in/cool-down (where GPS spikes cluster), then drop lone
    teleport glitches (a fix far from BOTH neighbours while they stay close to each other).
    Returns cleaned (samples, spans, naive). See studio/dev/diagnose.py for the evidence.

    THE FIRST KEPT FIX IS A LIBRARY IDENTITY. Its wall clock is a row's ``start_ms``, and
    ``library.identity`` holds a re-open of the same chapter to it within
    ``library._START_SLACK_MS`` (60 s). A change here, or in ``_gate_quality``, that moves the first
    kept fix later by more than that splits EVERY stored row from its own recording on the next
    re-open: a second row, its best counted twice, marks and session record left on the old key.
    Such a change needs a Library migration or a wider slack; tests/test_one_row_per_recording.py
    pins the offset on a seeded synthetic recording."""
    n = len(samples)
    if n < 10:
        return samples, spans, naive
    lo = _sustained_moving(samples, 0, n)
    hi = n
    while hi > lo + 1 and samples[hi - 1].full_speed <= MIN_START_SPEED:
        hi -= 1
    if hi - lo < 10:  # degenerate (mostly stationary clip) — keep everything
        lo, hi = 0, n

    s, sp, t = samples[lo:hi], spans[lo:hi], naive[lo:hi]
    cs = pacer.CoordinateSystem(s[len(s) // 2])
    xy = []
    for x in s:
        v = cs.local(x)
        xy.append((v[0], v[1]))
    keep = [True] * len(s)
    for i in range(1, len(s) - 1):
        if (math.dist(xy[i], xy[i - 1]) > SPIKE_STEP
                and math.dist(xy[i], xy[i + 1]) > SPIKE_STEP
                and math.dist(xy[i - 1], xy[i + 1]) < SPIKE_STEP):
            keep[i] = False

    # Drop off-track fixes: keep the 1-99 pct bbox widened by OFF_TRACK_MARGIN.
    xs = np.array([p[0] for p in xy])
    ys = np.array([p[1] for p in xy])
    x_lo, x_hi = np.percentile(xs, [1, 99])
    y_lo, y_hi = np.percentile(ys, [1, 99])
    margin = max(x_hi - x_lo, y_hi - y_lo, 1.0) * OFF_TRACK_MARGIN
    in_box = ((xs >= x_lo - margin) & (xs <= x_hi + margin)
              & (ys >= y_lo - margin) & (ys <= y_hi + margin))

    idx = [i for i in range(len(s)) if keep[i] and bool(in_box[i])]
    return [s[i] for i in idx], [sp[i] for i in idx], [t[i] for i in idx]


def _smooth_track(samples, times, w: int = SMOOTH_WINDOW):
    """Return NEW GPSSamples with lat/lon/altitude boxcar-smoothed (speeds untouched) so all
    C++ geometry uses the same track. Smoothed per gap-free run (never bridges a time gap), each
    value at its own fix's time across a missing fix (`_signal._smooth_timed`). O(n), run once
    at load.

    IT CARRIES `dop`/`fix` ACROSS. This rebuilds each sample field by field, and the two GPS9
    QUALITY fields were the two it did not name — so every point that reached `pacer.Laps` had
    the -1 sentinels, and the app's own record of how good each fix was ended here, one step
    after the gate that read it (`_gate_quality`). Nothing computed cared: `dop`/`fix` feed no
    geometry, no timing and no distance, which is exactly why the loss was invisible for as long
    as nothing asked. `studio/provenance.py` asks — a number's fix-quality distribution is a
    per-fix fact or it is nothing — and this restores the two fields to the trace without
    touching a value the core derives from it (held by the golden gate at eps 0).

    Smoothing them would be wrong, note: these are per-fix attributes of a measurement, not a
    position to be denoised. Each keeps its own fix's value."""
    if w < 2 or len(samples) < w:
        return samples
    segs = _gap_segments(times)
    lat = _smooth_timed([s.lat for s in samples], times, segs, w)
    lon = _smooth_timed([s.lon for s in samples], times, segs, w)
    alt = _smooth_timed([s.altitude for s in samples], times, segs, w)
    out = []
    for i, s in enumerate(samples):
        out.append(pacer.GPSSample(
            lat=float(lat[i]), lon=float(lon[i]), altitude=float(alt[i]),
            full_speed=s.full_speed, ground_speed=s.ground_speed, timestamp_ms=s.timestamp_ms,
            dop=getattr(s, "dop", -1.0), fix=getattr(s, "fix", -1),
        ))
    return out


def load_recording(paths: list[str], smooth_window: int = SMOOTH_WINDOW):
    """The body of `Session.load` (session.py delegates here): single-pass-read the chapters,
    quality-gate + clean the trace, build the GPS9 true-clock axis, smooth the positions, feed
    `pacer.Laps`, centre a coordinate system on the clean track, then place/fit the start line.

    Returns `(laps, cs, video_path, chapter_map, imu, track_name, timing_quality, quality_strip)`:
      * `laps`/`cs` — segmented `pacer.Laps` + its `CoordinateSystem` (EMPTY/default if no paths
        or no samples survive cleaning);
      * `video_path` — first chapter path (None if no paths);
      * `chapter_map` — `chapters.ChapterMap` offset table (None if no paths);
      * `imu` — `(accl, grav, cori, gyro, device)` for `Session._build_gmeter` /
        `Session._build_rotation` (None only without paths). It is returned with an EMPTY trace
        too, because whether the camera recorded an accelerometer is a fact about the file, not
        about its GPS: `Session.load` builds nothing from it then, but says it is there;
      * `track_name` — detected registry track name (None for an unknown track);
      * `timing_quality` — `data_quality.TimingQuality`: the per-sample timing-clock provenance
        (GPS9 true clock vs media-clock fallback) + the gate's dropped-fix fraction. The data
        axis ORTHOGONAL to the timing-trust (start-line) surface; the views demote the lap times
        only when it reports degraded.
      * `quality_strip` — `data_quality.QualityTimeline`: the SAME quality fact per SECOND of
        recording instead of once for the whole of it. Computed here, over the RAW fixes, because
        this is the only place that still has them — three lines down they are gated and trimmed,
        and the trimmed lead-in is the part the strip most needs to draw.
    """
    laps = pacer.Laps()
    empty = pacer.CoordinateSystem(pacer.GPSSample())
    video_path = paths[0] if paths else None
    quality = data_quality.TimingQuality()  # high-quality default (no paths / empty trace)
    strip = data_quality.empty_timeline()
    if not paths:
        return laps, empty, None, None, None, None, quality, strip

    # Single-pass: one chain read for GPS, IMU and GYRO (see ingest.read_recording).
    (samples, spans, naive, durations, meta_durations,
     accl, grav, cori, gyro, device) = read_recording(paths)
    # The per-second quality strip, taken HERE — on the raw fixes, on the naive media clock, over
    # the VIDEO duration — because all three of those are about to stop being available: the gate
    # below removes the rejected fixes and `_clean` removes the stationary lead-in they cluster in,
    # and the GPS9 re-anchoring after that moves the axis off the clock the scrubber runs on. The
    # verdict `_quality_ok` is the gate's own, so the strip cannot disagree with it.
    raw_rejected = np.array([not _quality_ok(s) for s in samples], bool)
    strip = data_quality.build_quality_timeline(
        naive,
        list(raw_rejected),
        [getattr(s, "dop", -1.0) for s in samples],
        span_s=float(sum(durations)))
    # The moving raw fixes, kept for the verdict's census (`TimingQuality.over_laps`): the same
    # "moving" `_gate_quality` counts, on the naive clock until the telemetry axis exists.
    raw_naive = np.asarray(naive, float)
    raw_speed = np.array([s.full_speed for s in samples], float)
    raw_moving = np.isfinite(raw_speed) & (raw_speed > MIN_START_SPEED)
    # The offset table for the video layer: each chapter's VIDEO duration on one global axis — the
    # same number the C++ chain shifted this chapter's telemetry by. The GPMF durations ride along
    # only so `ChapterMap.desynced_chapters` can state where the two tracks disagree.
    chapter_map = chapters.ChapterMap(list(paths), durations, meta_durations)
    # The dropped-fix fraction is judged over the RETAINED MOVING trace (fixes with full_speed >
    # MIN_START_SPEED), NOT the raw fix count. The raw count includes the stationary GPS-acquisition
    # lead-in the pipeline trims, and low-quality fixes cluster in that warm-up — so raw/n_raw flags
    # a clean recording as "degraded" purely on how it was opened (D24 chapter 1 read 0.12 while the
    # SAME footage as all 3 chapters read 0.04). Judging quality on the fixes taken WHILE DRIVING
    # makes the verdict consistent; a recording that drops many fixes DURING MOTION still flags.
    # (_gate_quality still logs the raw dropped count; `dropped` is unused past the log.) Once the
    # laps exist the share is judged again over the timed laps only (`timed_window`, at the foot),
    # for the same reason one step further: an out-lap's rejected fixes time no lap either.
    samples, spans, naive, _dropped, dropped_fraction = _gate_quality(
        samples, spans, naive, moving_speed=MIN_START_SPEED)
    samples, spans, naive = _clean(samples, spans, naive)
    if not samples:
        # …but the STRIP survives a trace that cleaned away to nothing, and that is the case it is
        # most worth having: a recording the loader can make no laps out of still has a bar saying
        # which seconds of it the receiver was never locked in.
        #
        # AND THE VERDICT IS ITS OWN. `quality` above is the high-quality DEFAULT, built before
        # this function knows whether a trace survives — and its default clock is GPS9_TRUECLOCK,
        # the validated headline path. Returning it here told every downstream surface that a
        # recording with no GPS in it was timed on the best clock the app has: measured end to end
        # on the bundled `karma.mp4` (0 GPS fixes), the Stats page's DATA TRUST card printed
        # "Timing: GPS9 true clock · 0% of moving fixes rejected". No axis was built, so the
        # verdict has to say that rather than inherit the flattering default.
        quality = data_quality.TimingQuality(clock=data_quality.NO_GPS_TRACE)
        # The IMU rides along although nothing can be built from it: returning None here made
        # DATA TRUST say "no accelerometer in this recording" of a recording that has one (wave 42,
        # a synthetic GoPro whose receiver never locked). `Session.load` decides what it means.
        return (laps, empty, video_path, chapter_map, (accl, grav, cori, gyro, device), None,
                quality, strip)

    # Per-sample timing clock: GPS9 true-clock spacing when the stream carries it, else the
    # media-clock (packet-spread) fallback — the recording's headline timing-accuracy provenance.
    clock = (data_quality.GPS9_TRUECLOCK if _used_gps9_trueclock(samples)
             else data_quality.MEDIA_CLOCK_FALLBACK)
    quality = data_quality.TimingQuality(clock=clock, dropped_fraction=dropped_fraction)

    # GPS9 true-clock spacing (re-anchored to the media clock); naive otherwise.
    times = _gps9_times(samples, naive)
    # Every moving raw fix placed on that axis (a rejected one between its kept neighbours), so
    # the verdict can be judged over the timed laps once they exist (`timed_window`, below).
    spacing = float(np.median(np.diff(raw_naive))) if len(raw_naive) > 1 else 0.1
    quality = replace(quality, _census=data_quality.FixCensus(
        t=np.interp(raw_naive[raw_moving], np.asarray(naive, float), np.asarray(times, float)),
        rejected=raw_rejected[raw_moving], spacing_s=spacing))

    # …and the conversion BACK, for the consumers that have to seek the picture (the exporter and
    # the player). This is the residual the comment at the head of this module measures: the axis
    # anchors once and then follows the GPS clock, so a telemetry time and the media time of the
    # same instant drift apart by up to 0.22 s over a long recording. `media_clock.fit` reduces the
    # two axes to one affine map per recording, and it rides on the ChapterMap because that is the
    # object the video layer receives. NOTHING upstream of here sees it: laps are still timed on
    # `times`, to the bit.
    chapter_map.media_clock = media_clock.fit(times, naive)

    # Smooth the GPS positions once, here — over the cleaned, time-ordered trace, guarded
    # against averaging across chapter/dropout gaps. All downstream geometry follows.
    samples = _smooth_track(samples, times, smooth_window)

    for s, t in zip(samples, times, strict=True):
        laps.add_point(s, float(t))

    # Coordinate system centred on the (now clean) track, then segment into laps.
    mn, mx = laps.min_max()
    clat, clon = (mn.y + mx.y) / 2, (mn.x + mx.x) / 2
    cs = pacer.CoordinateSystem(pacer.GPSSample(lat=clat, lon=clon, altitude=0))
    laps.set_coordinate_system(cs)

    # The synthetic demo detects against the built-in circuits only: it keeps nothing, so a track
    # an earlier version saved from it must not move its line (`track_db.detect`).
    track = tracks.detect_track(clat, clon, builtin_only=demo.is_demo(paths))
    if track is not None:
        # Known track: fixed line via _fit_start_line (widens only if passes miss the short segment).
        base = tracks.start_line_segment(track, cs)
        _fit_start_line(laps, base)  # sets laps.sectors + update() on the chosen line
        if track.sectors:
            # A track that defines sector lines (a user-saved track): place them on the fitted
            # start line. MK defines none, so this is a no-op there — its timing is unchanged.
            laps.sectors = pacer.Sectors(
                start_line=laps.sectors.start_line,
                sector_lines=tracks.sector_line_segments(track, cs),
            )
            laps.update()
    else:
        xs = np.fromiter((cs.local(s)[0] for s in samples), float, len(samples))
        ys = np.fromiter((cs.local(s)[1] for s in samples), float, len(samples))
        speeds = np.fromiter((s.full_speed for s in samples), float, len(samples))
        _place_unknown_start_line(laps, xs, ys, speeds)
    quality = quality.over_laps(timed_window(laps))
    return laps, cs, video_path, chapter_map, (accl, grav, cori, gyro, device), (
        track.name if track is not None else None), quality, strip


def timed_window(laps) -> tuple[float, float] | None:
    """(first, last) start/finish crossing on the telemetry axis — the span of the timed laps the
    GPS-quality verdict is judged over (`TimingQuality.over_laps`) — or None below two crossings.
    Every crossing opens a lap and the last one stays open, so the last crossing is the start of
    the last lap."""
    n = laps.laps_count()
    return (laps.start_timestamp(0), laps.start_timestamp(n - 1)) if n >= 2 else None


def _place_unknown_start_line(laps, xs, ys, speeds) -> None:
    """Unknown track: place a SENSIBLE default line perpendicular to travel where the speed stays
    highest (the main straight) instead of an arbitrary point, then validate/widen it. Fall back to
    the old random pick if the heuristic is degenerate OR its line finds no laps. Either way the
    timing is PROVISIONAL (muted + the "drag the start/finish line" banner) until confirmed. `xs`,
    `ys` are the trace in LOCAL metres, in time order; sets `laps.sectors` and runs update()."""
    base = _heuristic_start_base(xs, ys, speeds)
    if base is not None:
        _fit_start_line(laps, base)
    if base is None or _band_lap_count(laps) == 0:
        laps.sectors = pacer.Sectors(
            start_line=_widen(laps.pick_random_start(), START_WIDEN), sector_lines=[]
        )
        laps.update()
