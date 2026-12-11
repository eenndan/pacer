"""The telemetry->media clock conversion: ONE affine map per recording.

Pacer times laps on the GPS9 TRUE clock — the camera's GPS receiver stamps every fix with its own
time, and timing laps on that clock is what `docs/ACCURACY.md` validates against a transponder. The
VIDEO plays on the MEDIA clock. **They are not the same clock**, and the difference is not a
constant: on both D24 recordings the media clock runs ~27 ppm fast against the GPS clock, so a
telemetry instant and the picture of it drift apart by up to 0.15 s over a 49-minute recording and
0.22 s over an 84-minute one. Ask the video for "the moment lap 64 starts" with a telemetry time and
it answers with a frame ~5 frames early at the app's default 30 fps export (~10 at the GoPro's
59.94). That is the app's largest overlay-vs-picture error, and this module is the conversion that
closes it.

NOTHING HERE TOUCHES LAP TIMING. A lap time is still (finish instant − start instant) on the true
clock, to the last bit. This converts only the SEEK: the moment a consumer hands a time to ffmpeg or
to the media player.

WHY AFFINE, AND NOT A PER-SAMPLE LOOKUP. `studio/load.py` has both axes per sample — the true-clock
time and the naive media time the GPMF payload layout gives — so the obvious conversion is to
interpolate one against the other. Measured, that is the worse answer, because the naive per-sample
time is itself quantised:

  * a GPMF payload spans 1.001 s of media and holds whatever GPS fixes arrived during it — 10
    usually, but 9 or 11 often enough (on 0062: 4458 payloads of 10, 84 of 9, 129 of 11);
  * `ingest._read_gps_over` lays a payload's n fixes EVENLY across its span, so it spaces them
    1.001/n apart — 0.0910 s at n=11 and 0.1112 s at n=9, measured as the 1st/99th percentile of the
    naive spacing on both recordings;
  * the fixes are really 0.1000 s apart (the GPS9 spacing's 1st-99th percentile is 0.099-0.101), and
    the two clocks differ by 27 ppm, so in media time they are 0.1000 s apart too. The naive
    per-sample time is therefore wrong by up to ±0.05 s whenever a payload does not hold exactly 10,
    and that error is what the difference between the two axes carries as a ±0.05 s sawtooth on top
    of the ramp (28 ms rms, up to 73 ms, on both recordings).

The ramp underneath it IS affine. Smoothing the affine fit's residual over 300 s — long enough to
average the packing sawtooth away — leaves 1.5 ms rms (range ±4.4 ms) on 0060 and 2.5 ms rms (range
−7.3…+6.9 ms) on 0062; a quadratic term buys 0.4 ms and 6.5 ms of curvature over the whole span,
i.e. nothing. Per-chapter fits differ from the one whole-recording fit by at most 4.2 ms. So one
affine map per recording removes the entire measured error down to a few milliseconds, and a
per-sample lookup would re-import the 28 ms rms of payload packing it was built to avoid.

WHAT IT DOES NOT FIX, SAID PLAINLY. Where a fix sits INSIDE its 1.001 s payload is recorded
nowhere, so no method can place a telemetry instant on the media clock better than about ±0.05 s
(1.5 frames at 30 fps) — and the app has always carried that, because the load anchors the axis on
one sample's naive time. What this removes is the part that GROWS — on a recording long enough to
measure it. The rate itself is only as good as the recording is long: the packing error is a ±0.05 s
sawtooth with a ~100 s period (PAYLOAD_BEAT_S below), and a slope fitted over a few of its periods
tilts with it, by up to ~1000 ppm over 90 s. Applied as fitted, that tilt WAS the sync error of a
short recording (as much as 44 ms over a 90 s one with a true 27 ppm). So the applied rate is shrunk
toward zero by how well it is known (`DRIFT_PRIOR`): a long recording keeps its fitted rate to a
fraction of a ppm and its residual stays level from first lap to last; a short one applies almost
no rate, and is left with the true drift across it, ~1.4 ms at 90 s. That is the error a viewer
sees, and it is why the fit is on the SPREAD, not on any single instant.

AND THE GPS TIMESTAMPS THEMSELVES ARE LATE. The rate fit above puts a telemetry instant on the
media clock; it does NOT say whether the timestamp on a GPS fix names the instant the picture
shows. Measured (studio/rotation.py, which cross-correlates the camera's own gyroscope against the
path-derived rate): an event's GPS timestamp lands **+0.476 s (0060) / +0.459 s (0062)** after the
same event's gyro timestamp — `rotation.measure_lag`'s WHOLE-RECORDING figure, the one installed
here; `rotation`'s module doc tables it per chapter and per lap (IQR 0.06 s / 0.04 s wide), with no
seam step larger than that spread. The gyro rides the picture (settled against yaw taken from the
frames themselves), so the trace is the late one, and every GPS-derived overlay — speed, Δ, the map
dot — was painted against a frame ~14 of them past the one it belongs to at 30 fps. (The g DIAL is a separate case, and not the one it
looks like; see WHOSE LAG THIS IS below.)

That offset is `gps_lag` here. It is NOT part of the fit and cannot be: `fit` sees only the two
time axes, and both carry it equally. It is measured per recording at load and installed onto this
object afterwards (`Session._install_gps_lag`), so a recording whose gyro cannot be measured — or
whose measurement is refused — keeps the pure two-clock map and the app's older behaviour.

`gps_lag` shifts the picture<->trace mapping and NOTHING else: `to_media` seeks `gps_lag` earlier,
`to_telemetry` asks the trace for the sample that belongs to the frame. Lap TIMES are differences
taken on one clock and cannot move by a constant. The measurement itself must be taken on the PURE
map (`without_gps_lag`) or it would be measuring the correction it produced.

WHOSE LAG THIS IS, AND WHICH CHANNELS IT IS NOT. `gps_lag` describes the GPS TIMESTAMPS. It is
tempting to read it as "the trace is late and the camera is not", and for the GPS-derived channels
that is exactly right. It is NOT right for the g series. Measured against the gyro — the one
channel settled against the frames themselves — `gmeter`'s lateral sits +0.399 s (0060) /
+0.406 s (0062) behind the picture ON ITS OWN LABELS: the accelerometer's CONTENT arrives carrying
very nearly the same delay the GPS timestamps carry, even though the two streams are stamped
together. So the g series must not have this lag taken back out of it. `Session.g_at_time` crosses
`without_gps_lag()` — the rate fit alone — and `driving_channels` joins by label for the same
reason (#303). Undoing the lag there put the dial ~0.39 s behind the speed painted beside it.
What this lag DOES correct is the GPS-derived half: the speed, the Δ, the map dot, the lap clock's
zero, and the seek itself.

WHICH MAP — THE NAMES CANNOT SAY, SO THIS DOES. Both maps land on the same media axis, so a name
that only names the axis ("media time", `to_media`) cannot tell them apart, and it has not: #314
crossed `Session.media_time` to index the GPS-quality strip and published 9 of 456 corner cells
flipping where the truth was 1 (#318). The difference is WHAT is being located:

  * the PICTURE map — `to_media` on the installed clock, `Session.media_time`: the footage position
    whose frame shows the event a telemetry sample describes. Seek the video with it, and read any
    series whose CONTENT rides the picture with it.
  * the STAMP map — `without_gps_lag().to_media`: the camera's own media stamp for that telemetry
    instant. Index anything whose content arrives carrying the GPS delay with it.

Which series is which is a MEASURED property of each stream's content, not of how it is stamped.
Through `rotation.measure_lag` against the path-derived reference (+ = the path runs behind the
channel), 0060 / 0062:

    series (stamped on)                  STAMP map            PICTURE map          so it takes
    GYRO yaw rate (media stamps)         +0.476 / +0.459 s    +0.007 / +0.002 s    the PICTURE map
    g series `lat_g` (ACCL stamps)       +0.072 / +0.040 s    -0.409 / -0.418 s    the STAMP map
    raw |ACCL horizontal| (ACCL stamps)  +0.095 / +0.053 s    -0.382 / -0.406 s    the STAMP map
    GPS-quality strip (naive stamps)     -0.000 / -0.000      +0.476 / +0.459      the STAMP map
                                         (#318's per-fix residual against the stamps the strip binned)

GYRO and ACCL are stamped together on one sample grid and still take different maps, so no name
of a STREAM ("IMU", "inertial", "media-stamped") can choose the map either — the dev probes'
single "inertial" conversion placed every accelerometer sample through the gyro's map until T9.
Correlation cannot arbitrate this: r is identical to three decimals under either map on every row.
Every executable crossing in `studio/` is listed, with the map it takes and why, in
`tests/test_media_clock.py::CROSSINGS`, and a new one fails that test until it is added there.

Qt-free and pacer-free (numpy only), so the conversion is shared by the pipeline, the exporter and
the player without dragging either dependency anywhere.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np

# --- fit guards. Each one is a fitted map this module REFUSES, falling back to identity (the old
# behaviour) rather than moving a user's video by an amount no camera clock explains. The measured
# values on the two D24 recordings are beside each bound, so the room is visible.
MAX_RATE_DEVIATION = 1e-3     # measured 27 ppm; this is 37x that
MAX_CORRECTION_S = 5.0        # measured max |media − telemetry| 0.22 s
MAX_RESIDUAL_RMS_S = 0.5      # measured 0.028 s (the payload-packing sawtooth); this is 18x it
MIN_SAMPLES = 100             # 10 s of 10 Hz fixes — below this a rate fit is noise
# …and below a minute there is not one wrap of the packing beat to fit through (PAYLOAD_BEAT_S):
# the limit on a short rate is the beat, not the lever arm, and `rate_sigma` carries it above this.
MIN_SPAN_S = 60.0

# The same posture for the MEASURED GPS lag (see the module doc): a bound past which the number is
# not a receiver's fix latency but a broken measurement, and `with_gps_lag` keeps the pure map
# rather than moving a user's video by it. Measured 0.476 / 0.459 s on the two D24 recordings;
# `rotation.measure_lag` already refuses a peak at the edge of its own ±2 s search.
MAX_GPS_LAG_S = 1.0

# --- HOW WELL THE RATE IS KNOWN, which is a different question from how well the MAP is. The fit's
# residual is not independent noise, so the textbook slope error (which assumes it is) does not
# describe it. It is the payload-packing error described above, and it has a PERIOD: a payload
# spans 1.001 s and holds ten 0.1 s fixes, so the fix grid slips 1 ms against the payload boundaries
# every payload and wraps after 100 of them. The naive per-fix time therefore carries a ±0.05 s
# SAWTOOTH with a ~100 s period, and a line fitted over a few periods of it tilts by a few periods'
# worth of that ramp. Measured on synthetic GoPros with a planted 0 / 27 / 100 ppm, five phases per
# span: the rate is off by up to ~1000 ppm over 90 s, ~170 over 3 min, ~37 over 6, ~13 over 12 and
# ~4 over 20, where the textbook error says 37, 12, 4.4 and 1.6 ppm over the first four — 8-27x too
# small (tests/test_drift_figure.py holds both ends on the real loader). The rms slope a ±A
# sawtooth of period P puts on a line over a span T, over an unknown phase, sits under A·P/T² at
# every span measured from 100 s to 83 min (0.32-0.90 of it), so that is the rate's uncertainty
# here; the 108 measured errors above all fall within 1.6 of it. A is the format's ±0.05 s, or the
# fit's own residual where that is larger (a sawtooth's rms is A/√3) — NEVER the residual alone: a span between two wraps of the
# sawtooth sees one clean ramp, fits it with no residual at all, and measured exactly 1000 ppm
# (the ramp's own slope, 0.1 s per 100 s) with a residual that called it certain.
PAYLOAD_BEAT_S = 100.1        # 100 payloads of 1.001 s: one wrap of the fix grid inside them
PACKING_AMPLITUDE_S = 0.05    # half a fix spacing: where a fix sat inside its payload is unrecorded
# A drift rate is STATED only when it is this many uncertainties clear of zero; below that the fit
# cannot tell it from the beat, and the surface says so — with the same figure, never a bound.
DRIFT_RATE_MIN_SIGMAS = 3.0

# --- WHAT IS APPLIED: the fitted rate SHRUNK toward zero by how well it is known. A camera's crystal
# clock is off by tens of ppm — the prior rests on ONE camera's two published figures, +26.7 and
# +27.1 ppm on the D24 recordings — so a fit that says "1000 ± 600 ppm" is
# far more likely to be the beat than the clock. The applied rate is the fitted one times
# τ²/(τ² + σ²) — the posterior mean under a zero-mean prior of width τ — and the offset is re-fitted
# with that rate held. Continuous, no threshold, so no recording flips between two maps. Measured on
# synthetic GoPros (the drift part of the picture-map error, max over five phases of the beat, true
# 27 ppm), fitted rate → shrunk: 90 s 44 → 1.4 ms, 3 min 14 → 3.5, 6 min 3.1 → 3.3, 12 min 6.4 →
# 5.8, 23 min 1.1 → 1.0 (tests/test_drift_figure.py). The price is a clock FAR outside the prior: a
# planted 100 ppm (twice τ) over 6 minutes, where σ ≈ τ, went 2.8 → 9.1 ms through the real loader,
# and a 200 ppm one over 7 laps 1.7 → 13.8 ms (the drift part; 26.5 → 39.5 ms in all).
# A 60-minute recording (σ ≈ 0.39 ppm) keeps 99.994 % of its fitted rate.
DRIFT_PRIOR = 50e-6           # τ: a camera clock's plausible rate error (a fraction)


@dataclass(frozen=True)
class DriftReading:
    """What a fit says about the two clocks' drift, in ppm, for a surface to state.

    `estimate` is the fitted rate (unshrunk) and `uncertainty` its 1σ; `applied` is the rate the
    map actually carries (`rate - 1`). No bound on the TRUE rate is offered: one narrower than the
    fit's own uncertainty would lean on the prior being right, and a 200 ppm clock is not."""

    estimate: float
    uncertainty: float
    applied: float

    @property
    def measurable(self) -> bool:
        """At least `DRIFT_RATE_MIN_SIGMAS` uncertainties clear of zero (False for a non-finite
        uncertainty: nothing was measured)."""
        return (math.isfinite(self.uncertainty)
                and abs(self.estimate) >= DRIFT_RATE_MIN_SIGMAS * self.uncertainty)


class MediaClock:
    """`media = rate * telemetry + offset - gps_lag`, and its exact inverse.

    `rate`/`offset` are the two clocks' affine map, built by `fit` from a loaded recording's two
    time axes. `gps_lag` is the measured latency of the GPS timestamps themselves (module doc),
    installed after the fit by whoever measured it; 0.0 means "not measured", which is also the
    app's older behaviour.

    The default is the IDENTITY map, which is what every consumer gets when the recording has no
    true clock to diverge from (a GPS5 camera), when the fit is refused, or when a caller has no
    clock at all (the duck-typed sessions the tests build). Identity reproduces the app's pre-fix
    behaviour exactly, so a conversion can never be the reason something stops working.

    `rate_fitted` is the rate the fit MEASURED and `rate_sigma` how well (fractions, like
    `rate - 1`); `rate` is what is applied, the measured rate shrunk by `DRIFT_PRIOR`. The two are
    what a surface may say about the drift (`drift_reading`), never inputs to the map —
    `to_media` / `to_telemetry` read `rate`, `offset` and `gps_lag` only. Both None for a clock no
    fit built (identity, a hand-made one), which states its rate as it is."""

    __slots__ = ("rate", "offset", "gps_lag", "rate_sigma", "rate_fitted")

    def __init__(self, rate: float = 1.0, offset: float = 0.0, gps_lag: float = 0.0,
                 rate_sigma: float | None = None, rate_fitted: float | None = None):
        self.rate = float(rate)
        self.offset = float(offset)
        self.gps_lag = float(gps_lag)
        self.rate_sigma = None if rate_sigma is None else float(rate_sigma)
        self.rate_fitted = None if rate_fitted is None else float(rate_fitted)

    @property
    def is_identity(self) -> bool:
        return self.rate == 1.0 and self.offset == 0.0 and self.gps_lag == 0.0

    def to_media(self, t):
        """Telemetry (GPS9 true-clock) time -> the media time whose PICTURE shows that instant.
        Scalars and numpy arrays alike."""
        return self.rate * t + self.offset - self.gps_lag

    def to_telemetry(self, t):
        """Media time -> the telemetry time the frame at `t` is a picture of — the exact inverse
        of `to_media`."""
        return (t + self.gps_lag - self.offset) / self.rate

    def correction_at(self, t: float) -> float:
        """How far this map moves telemetry instant `t` to reach its picture, in seconds — the two
        clocks' drift MINUS the GPS lag. The quantity the provenance/diagnostic surfaces would
        state; 0.0 for identity."""
        return float(self.to_media(t) - t)

    def without_gps_lag(self) -> MediaClock:
        """The pure two-clock map: the rate fit alone, with no GPS-lag correction.

        THE LAG MEASUREMENT MUST RUN ON THIS ONE. `rotation.measure_lag` puts the GPS trace on the
        gyro's clock before correlating, and if that map already carried the correction it would
        report ~0 and the correction would justify itself. It is also what any surface that wants
        to state the two clocks' drift on its own asks for."""
        return MediaClock(rate=self.rate, offset=self.offset, rate_sigma=self.rate_sigma,
                          rate_fitted=self.rate_fitted)

    def with_gps_lag(self, lag: float | None) -> MediaClock:
        """This map plus a measured GPS lag, or SELF when the lag is not one to apply.

        Refused (returning self, so the caller cannot half-apply it): a `None` — which
        `rotation.measure_lag` uses for "not measured", never for zero — a non-finite value, and
        anything past `MAX_GPS_LAG_S`, which is a broken measurement rather than a receiver's fix
        latency. A lag replaces any previous one rather than compounding with it."""
        if lag is None:
            return self
        try:
            lag = float(lag)
        except (TypeError, ValueError):
            return self
        if not math.isfinite(lag) or abs(lag) > MAX_GPS_LAG_S:
            return self
        return MediaClock(rate=self.rate, offset=self.offset, gps_lag=lag,
                          rate_sigma=self.rate_sigma, rate_fitted=self.rate_fitted)

    def drift_reading(self) -> DriftReading | None:
        """The drift as the fit measured it and as the map applies it, in ppm; None for a clock no
        fit built (no uncertainty to state it with — a hand-made clock prints its rate as is)."""
        if self.rate_sigma is None or self.rate_fitted is None:
            return None
        return DriftReading(estimate=self.rate_fitted * 1e6, uncertainty=abs(self.rate_sigma) * 1e6,
                            applied=(self.rate - 1.0) * 1e6)

    def __repr__(self) -> str:  # pragma: no cover - diagnostics
        if self.is_identity:
            return "MediaClock(identity)"
        lag = f", gps_lag={self.gps_lag:+.4f}s" if self.gps_lag else ""
        fitted = (f", fitted {self.rate_fitted * 1e6:+.2f} ±{self.rate_sigma * 1e6:.2f} ppm"
                  if self.rate_fitted is not None and self.rate_sigma is not None else "")
        return (f"MediaClock(rate={self.rate:.9f} [{(self.rate - 1.0) * 1e6:+.2f} ppm{fitted}], "
                f"offset={self.offset:+.4f}s{lag})")


IDENTITY = MediaClock()


def clock_of(obj) -> MediaClock:
    """The `MediaClock` carried by a ChapterMap / session-ish object, or IDENTITY.

    Duck-typed on purpose: the exporter and the video layer are driven by stand-in objects in
    dozens of tests, and a missing clock must mean "no conversion", never an AttributeError."""
    clock = getattr(obj, "media_clock", None) if obj is not None else None
    return clock if isinstance(clock, MediaClock) else IDENTITY


def landing_ms(aim: float, local: float, reads, *, local_end: float | None = None,
               end: float | None = None) -> int:
    """The whole millisecond a seek aimed at TELEMETRY `aim` hands the player — the first one at or
    after the aim as the pane will report it, never one before it. `local` is the aim's
    chapter-local media seconds; `reads(ms)` is the telemetry time the pane reports for local `ms`
    (`PlayerPane._on_position`'s own map, so "at or after" is judged on the very number every
    surface is given).

    A SEEK LANDS AT OR AFTER THE INSTANT IT WAS AIMED AT. The player takes whole milliseconds, and
    this used to be the aim truncated: an aim exactly on a lap's first instant landed 0.2-0.97 ms
    BEFORE it, in the lap before (half-open lap windows: `Timeline.lap_at_time`), and the hero, the
    Laps table's ▶ row and the map named the previous lap. An instant that begins something — a
    lap, a pass, a clip, a mark, a chapter — is now inside it on every surface. The step is under a
    millisecond: at 29.97 fps (33.4 ms a frame) it changes the frame shown only when a frame starts
    inside that millisecond, about 1 aim in 33 (1 in 17 at 59.94 fps) — to the aim's own frame
    where truncation showed the one before it, or to one starting under 1 ms after the aim, a
    picture inside what the aim begins. A frame step aims mid-frame and never changes frame.

    THE UPPER ENDS STAY WHERE THEY ARE. Rounding up never carries a seek out of the window it was
    aimed into: not to or past `local_end` (the chapter file's end, local seconds — past it the
    player would sit at its end-of-media and auto-advance), and not to or past `end` (a compare's
    lap window end, telemetry) for an aim inside it. There the seek keeps the last millisecond
    inside, the truncation it always had: a compare's lap-end park (`LAP_END_INSIDE_S`) reports
    itself inside lap A anyway (`_on_position`), and nothing begins at a window's last instant."""
    floor = max(int(local * 1000), 0)
    ms = floor
    # Three steps reach the aim from its floor at any clock this module accepts (a rate within
    # MAX_RATE_DEVIATION of 1); the third absorbs a round trip's last-bit float error.
    while ms < floor + 3 and reads(ms) < aim:
        ms += 1

    def outside(m: int) -> bool:
        return ((local_end is not None and local_end > 0 and m / 1000.0 >= local_end)
                or (end is not None and aim < end <= reads(m)))

    while ms > floor and outside(ms):
        ms -= 1
    return ms


def fit(telemetry, media) -> MediaClock:
    """Least-squares affine fit of `media` against `telemetry`, or IDENTITY when it is refused.

    Fits the DIFFERENCE (media − telemetry), which is O(0.1 s) over a 5000 s recording, rather than
    media against telemetry directly: the slope we are after is 27 parts per million of a number
    near 1, and fitting the difference puts the whole of it in the fitted coefficient instead of the
    ninth significant figure of one.

    Returns IDENTITY — the app's behaviour before this module existed — when the two axes are the
    same array (a GPS5 camera never leaves the media clock, so there is nothing to convert), when
    there is too little trace to fit a rate from, or when the fit trips one of the guards above."""
    tel = np.asarray(telemetry, dtype=float)
    med = np.asarray(media, dtype=float)
    if tel.ndim != 1 or tel.shape != med.shape or tel.size < MIN_SAMPLES:
        return IDENTITY
    if float(tel[-1] - tel[0]) < MIN_SPAN_S:
        return IDENTITY
    diff = med - tel
    if not np.any(diff):
        return IDENTITY  # the true clock IS the media clock (GPS5 fallback) — nothing to convert
    if not (np.all(np.isfinite(tel)) and np.all(np.isfinite(med))):
        return IDENTITY
    slope, intercept = (float(v) for v in np.polyfit(tel, diff, 1))
    rate = 1.0 + slope
    resid = diff - (slope * tel + intercept)
    correction = np.abs(slope * tel + intercept).max()
    if (abs(slope) > MAX_RATE_DEVIATION or correction > MAX_CORRECTION_S
            or float(resid.std()) > MAX_RESIDUAL_RMS_S or rate <= 0.0):
        return IDENTITY
    # The APPLIED map: the fitted rate shrunk by how well it is known (DRIFT_PRIOR), and the offset
    # re-fitted on the same fixes with that rate held, so the line still runs through their middle.
    sigma = _rate_sigma(tel, resid)
    applied = slope * DRIFT_PRIOR ** 2 / (DRIFT_PRIOR ** 2 + sigma ** 2)
    offset = float(np.mean(diff - applied * tel))
    return MediaClock(rate=1.0 + applied, offset=offset, rate_sigma=sigma, rate_fitted=slope)


def _rate_sigma(tel: np.ndarray, resid: np.ndarray) -> float:
    """The fitted rate's uncertainty (a fraction): the payload beat's A·P/T² (see PAYLOAD_BEAT_S),
    with the textbook independent-noise slope error added in quadrature — it never dominates on a
    GoPro, but it keeps the figure honest on a trace whose residual is not the beat. Computed off
    the unshrunk fit's residual; it decides how far the applied rate is shrunk."""
    span = float(tel[-1] - tel[0])
    rms = float(resid.std())
    amplitude = max(PACKING_AMPLITUDE_S, math.sqrt(3.0) * rms)
    beat = amplitude * PAYLOAD_BEAT_S / (span * span)
    sxx = float(np.sum((tel - tel.mean()) ** 2))
    textbook = rms / math.sqrt(sxx) if sxx > 0 else 0.0
    return math.hypot(beat, textbook)
