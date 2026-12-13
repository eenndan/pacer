"""Data-quality signal for a loaded recording — the timing-accuracy axis.

PACER-FREE BY CONTRACT (pure value object + plain helpers; no pacer / no Qt). This is the
SECOND, orthogonal quality axis to the timing-TRUST surface (Session.timing_verified, PR #40):

  * timing TRUST  — is the start/finish line trusted (auto-detected / user-confirmed)? It governs
    whether a "best" measured against the line is meaningful.
  * timing QUALITY — is the per-sample TIMING itself accurate, and were the GPS fixes good? This
    is what `TimingQuality` carries. A media-clock recording produces fully-segmented laps off a
    trusted line, yet each lap can read up to ~0.15 s off (MEDIA_CLOCK_LAP_ERROR; an older GoPro
    without GPS9, whose media-clock fallback places a fix only to about ±0.05 s, a few further);
    and a trace whose DOP/fix gate rejected a large fraction of fixes is geometrically degraded.
    Both render the lap times with the same de-emphasis the trust surface already provides.

The load pipeline (studio/load.py + studio/_signal.py) computes the raw signals; this module just
classifies them into UI-facing concerns. The views render them through the shared banner/theme infra.

`QualityTimeline` at the foot of the file is the same fact made LOCATABLE — one cell per second of
recording instead of one verdict for the whole of it. See its own doc for why the two are not the
same surface.
"""
from __future__ import annotations

from collections.abc import Callable, Iterable
from dataclasses import dataclass, field, replace
from typing import Any

import numpy as np

from . import chapters
from ._signal import EXCLUDED_OPEN, MAX_DOP, SMOOTH_REACH_FIXES, exclusion_summary, fmt_hms, plural

# Timing-clock provenance — which per-sample time axis the load path actually built.
GPS9_TRUECLOCK = "gps9_trueclock"        # GPS9 per-sample fix spacing (the validated headline path)
MEDIA_CLOCK_FALLBACK = "media_clock_fallback"  # naive media clock (older GPS5 camera, no GPS9)
# …and the third case, which had no value and therefore took the DEFAULT — the best one.
# `load_recording` builds its verdict before it knows whether the trace survives, and returns early
# when the gate and the trim leave nothing. That early return handed back `TimingQuality()`, whose
# default clock is GPS9_TRUECLOCK, so a recording carrying NO GPS AT ALL reported the validated
# headline path. Measured on the bundled `karma.mp4` (0 GPS fixes, a Karma-mounted HERO5): the Stats
# page's DATA TRUST card printed "Timing: GPS9 true clock · 0% of moving fixes rejected" — the card
# vouching for the most accurate timing the app has on a file with not one satellite fix in it.
# This is that state, named, so no time axis can be claimed where none was built.
NO_GPS_TRACE = "no_gps_trace"            # no usable GPS trace survived — no time axis was built

# What the media-clock fallback can cost ONE LAP — the one figure every GPS5 warning quotes.
#
# THE COPY USED TO SAY the lap times "may drift" by a tenth of a percent (the map banner's hover:
# the clock "runs fast and compresses every lap"), on five surfaces, and the repo's own measurement
# says otherwise: the video and GPS clocks' RATES agree to ~27 ppm (studio/load.py's head comment;
# 1.8 ms on a 68 s lap, where a tenth of a percent would be 68 ms). What the fallback really costs
# is PLACEMENT.
# A GoPro writes GPS in ~1 s packets and the fallback spreads a packet's fixes evenly across it
# (`ingest`'s naive times, which `load` keeps when it finds no GPS9 run), so each fix is placed only
# approximately, and a lap time is the difference of two such instants.
#
# IT IS THE PAGES' CLOCK, MEASURED ON THE CAMERAS THAT GET THIS LINE (qa-w3c EVAL-1). This read
# "up to ~0.1 s", twice the nominal ±0.05 s a fix, propped on a simulation that was never in the
# repo, while the pages said ~0.15 s for the same clock on GPS9 data: GPS5 was taken for a
# different clock. It is the same clock on a different stream, and the faster stream does not
# shrink it: a full GPS5 payload holds 17-20 fixes at ~18.2 Hz, so where a payload starts still
# jitters by about one 10 Hz period. On the nine bundled GPS5 clips (10-34 s each, HERO5 to
# HERO8, Fusion and MAX; `studio/dev/probes/p20_packet_spread.py`) a fix sits 14-33 ms rms from
# its place on the receiver's fixed-rate grid, 87 ms at worst, and the error spans up to 138 ms
# peak to peak (hero7.mp4) — the most the clock can cost a lap inside that clip, since a lap time
# is two placements apart. That is the GPS9 recordings' scale (studio/media_clock.py: 28 ms rms,
# up to 73 ms a fix; up to 152 ms a lap on the working set), so the bound is the pages' figure,
# twice media_clock's worst fix: tests/test_measured_figures.py holds it there, and
# tests/test_load_pipeline.py re-measures every clip against it. Still "up to ~": no lap from a
# GPS5 camera has been timed against official timing, a session runs far longer than these clips,
# and twice this stream's own worst fix would be 0.17 s. One constant carries it so the surfaces
# cannot drift apart again.
MEDIA_CLOCK_LAP_ERROR = "up to ~0.15 s"

# A dropped-fix fraction at/above this reads as "GPS quality low" in the UI (a few rejected fixes
# on an otherwise clean trace is normal and not worth a banner). 8% ≈ a fix every ~12 s on a 10 Hz
# stream rejected — conservative, so the badge only fires on a genuinely degraded recording.
DROPPED_FIX_CONCERN_FRAC = 0.08


# The guard band, in fixes, beyond either edge of the timed laps inside which a rejected fix keeps
# the WHOLE-DRIVE verdict (`TimingQuality.over_laps`). Load-time smoothing (`_signal._smooth_timed`)
# times a crossing beside an interior hole within a few ms, but the trace's own first and last fix
# keep the boxcar's one-sided average, so rejected fixes from the start of the recording up to just
# before the first crossing (or from just after the last to the end) still move it. Measured on the
# synthetic matrix (10 laps, 5 seeds, 10 and 18 Hz, against the generator's true crossings): with
# the last rejected fix 0.35-0.75 s before the crossing that lap moved up to +308 ms (13-34 ms at
# 0.65-0.75 s), and from 0.8 s it was exact. The smoother reaches SMOOTH_REACH_FIXES fixes from the
# first fix it keeps, and that fix is one past the last rejected one: the band is that, one fix
# more (0.8 s at 10 Hz), and moves with the window. It was twice the reach (1.4 s) while every
# hole moved the crossing; that re-judged recordings over the whole drive whose laps were exact
# (a 2D fix until 1.24 s before the first crossing).
EDGE_GUARD_FIXES = SMOOTH_REACH_FIXES + 1

# MOST LAPS ⚠ IS A LOW-QUALITY RECORDING, whatever the rejected-fix share says. A hole at a crossing
# that the smoother cannot close (`_signal.LINE_HOLE_PERIODS`) puts the GPS-dropout ⚠ on that lap
# (`Session.lap_dropout_spans`), and a receiver that loses fixes in runs can do that to most laps
# before the share reaches DROPPED_FIX_CONCERN_FRAC; then the "best" is whichever lap happened to
# be clean, judged for a PB against the library. (Scattered single rejections no longer do it: at
# 5 % rejected at random 1 % of laps wear the ⚠, at 10 % 27 %.) So when STRICTLY MORE than this share of the valid laps wear the
# dropout ⚠ (chapter-gap laps do not vote), the verdict is `low_gps_quality` and the degraded path
# takes over: no PB, no focus list or debrief, the Library row flagged, the banner up.
LINE_DROPOUT_MAJORITY = 0.5

# WHERE A LAP'S DROPOUT IS — the two kinds of `Session.lap_dropout_kinds` span, defined here so the
# words for each sit beside it. `DROPOUT_IN_LAP`: a gap inside the lap longer than
# gapfill.GAP_TIME_S; its trace is a chord across the hole, so where it drove is a guess.
# `DROPOUT_AT_LINE`: a hole at a crossing the smoother cannot close (`_signal.LINE_HOLE_PERIODS`,
# two or more fixes missing in a row, within `_signal.LINE_HOLE_REACH_FIXES` periods of the line),
# or the trace's own end there; the trace is whole, its time is in doubt. The lap vote used to say
# "missing at the line" of every ⚠ lap, gaps inside them included (DECISIONS §28).
DROPOUT_IN_LAP = "in lap"
DROPOUT_AT_LINE = "at line"
#: kind → why a lap with that dropout cannot be raced (the export ghost's refusal, after its name).
DROPOUT_RACE_REASON = {DROPOUT_IN_LAP: "has a GPS dropout inside it, so its place on track is a "
                                       "guess",
                       DROPOUT_AT_LINE: "has GPS fixes missing at its start/finish line, so its "
                                        "lap time is in doubt"}


def dropout_kinds_of(session, lap_id: int) -> set[str]:
    """The `DROPOUT_*` kinds of `lap_id`'s dropout spans (duck-typed: empty for a double without
    `lap_dropout_kinds`)."""
    kinds = getattr(session, "lap_dropout_kinds", None)
    spans: Any = kinds(lap_id) if callable(kinds) else ()
    return {kind for *_span, kind in spans}


@dataclass(frozen=True)
class FixCensus:
    """Every MOVING raw fix of a recording, on the telemetry axis, and whether the gate rejected it.

    What `TimingQuality.over_laps` re-judges the share over, kept so a start-line drag (which moves
    the first and last crossing) re-judges it too. `t` and `rejected` are parallel arrays;
    `spacing_s` is the receiver's median fix interval, what turns a fix count into seconds."""

    t: Any
    rejected: Any
    spacing_s: float = 0.1

    def counts(self, lo: float = -np.inf, hi: float = np.inf) -> tuple[int, int]:
        """(moving fixes, rejected moving fixes) with `lo <= t <= hi`."""
        m = (self.t >= lo) & (self.t <= hi)
        return int(m.sum()), int((m & self.rejected).sum())

# --- SHARED no-complete-laps copy (one source, same reason as the degraded-timing copy below).
# A 0-valid-lap recording is stated by EVERY panel at once, and each call site authored its own
# sentence: the lap table said "No complete laps in this recording.", the map "No complete laps
# found in this recording.", the charts "No lap data to plot." and the status bar "no complete laps
# detected in this recording — the GPS may not have locked, or the recording is too short" — four
# phrasings of one fact in a single frame, with the status bar restating the table's reason almost
# verbatim (QA L10-08).
#
# ...AND THEN NOTHING READ IT. Measured on the shipped app (QA D2-02): a grep over `studio/` found
# NO_LAPS_REASON and NO_LAPS_NEXT_ACTION at their DEFINITION LINES ONLY — zero consumers — while
# four panels kept private copies and two of those had diverged. The design that left them
# divergable was the one in the paragraph above: "each surface appends only what it can add", with
# the panels owning the REASON and the map owning the NEXT ACTION. On a zero-lap recording every
# one of those surfaces is on screen AT ONCE, so what the split actually produced was the lap panel
# saying "Open another recording with ⌘O" while the charts panel and the map, 523 px to its right
# in the same frame, said "drag the start/finish line" — two mutually exclusive instructions for
# one fact (QA D2-01, HIGH).
#
# So there is no per-surface subset any more. There are two ways out of a zero-lap recording —
# the line is in the wrong place, or the recording is the wrong recording — and `no_laps_body()`
# is the only way to ask for either, which is what makes stating one without the other impossible
# rather than merely discouraged. The status bar still carries the HEADLINE alone: it has one line,
# and a headline is the half that is true in one line.
NO_LAPS_HEADLINE = "No complete laps in this recording."
NO_LAPS_REASON = ("The GPS may not have locked, or the recording is too short to cross the "
                  "start/finish line.")
# The MEASURED cause, when the count says so (discovery, a synthetic session whose GPS locked fine
# and whose kart crossed the line once): the two guesses above are both false there. Worded as the
# measurement — the loaded trace's crossings — not as a claim about the kart or the recording:
# fixes the quality gate dropped hide real crossings (review of #636: 7 driven, 1 counted, 88 % of
# fixes dropped), and one open chapter is not the whole recording.
NO_LAPS_ONE_CROSSING_REASON = ("The GPS trace crosses the start/finish line only once, and a lap "
                               "needs two crossings.")
NO_LAPS_NEXT_ACTION = ("If this is the right track, drag the start/finish line on the map to set "
                       "where a lap begins.")
# The second way out, and it is an ADDITION rather than a replacement: `lap_table.NO_LAPS_ACTION`
# said this and ONLY this, which is how the contradiction arose. Its intent survives here, stated
# after the drag action rather than instead of it.
NO_LAPS_ALT_ACTION = "If it is the wrong recording, open another with ⌘O."
# A recording with NO GPS stream at all (GPS switched off on the camera) is the one zero-lap case
# where the body above is false twice over: nothing failed to lock, and there is no trace on the
# map to drag a line along (discovery, `gen.py --variant nogps`: three panels asked for that drag
# over an empty map). The cause is known, so it is stated instead — with what still works. Also
# the hover of the map's line tools, which a recording with no trace disables.
NO_LAPS_NO_GPS_BODY = "This recording has no GPS, so no lap can be timed; the video still plays."
# ...and why such a recording takes no REFERENCE: a reference is matched by location and measured
# against a best lap, and it has neither. Picking the demo used to answer "these don't look like
# the same track (different location); keeping the local best lap" — no location, no best lap.
# The hover of the reference items it disables, and the refusal for any other way in.
NO_GPS_NO_REFERENCE = "This recording has no GPS, so there is nothing to compare a reference with."


def no_laps_body(crossings: int | None = None) -> str:
    """The zero-lap BODY, whole: why it happened, then BOTH ways out, in that order.

    THE FUNCTION IS THE FIX — the constants alone were already there and were already ignored. A
    surface cannot state one action without the other because there is no way to ask for half of
    this string, and a surface that re-authors it has to do so visibly, next to a call that says
    what it should have said. `tests/test_state_surfaces.py` reads every zero-lap surface's live
    text and asserts this exact string is inside it.

    `crossings` is how many times the trace crosses the start/finish line (`Session.lap_count()`:
    every crossing opens a lap, and the last one stays open). Exactly ONE, on a trace whose GPS
    held (`no_laps_body_for` decides that), is a trace that never came round again, so the guessed
    causes give way to the measured one; both ways out stay, in the same order."""
    reason = NO_LAPS_ONE_CROSSING_REASON if crossings == 1 else NO_LAPS_REASON
    return f"{reason} {NO_LAPS_NEXT_ACTION} {NO_LAPS_ALT_ACTION}"


def no_laps_body_for(session: Any) -> str:
    """`no_laps_body` with `session`'s own crossing count — what every zero-lap surface that holds
    a session states. A caller with no session (or a double with no lap account) gets the plain
    body, and so does a session whose GPS quality is low or unknown: when the quality gate dropped
    a concerning share of fixes, the count is of the SURVIVING trace and "the GPS may not have
    locked" is still the likelier cause (review of #636: 7 crossings driven, 1 counted).

    A recording with no GPS trace at all (`no_start_line`) gets `NO_LAPS_NO_GPS_BODY` instead:
    neither guessed cause nor either way out applies to it. A session whose line the app trusts
    gets the cause its lap account shows, and the drag only where moving the line can make a lap
    (`_no_laps_cause`)."""
    if no_start_line(session):
        return NO_LAPS_NO_GPS_BODY
    cause = _no_laps_cause(session)
    if cause is None:
        count = getattr(session, "lap_count", None)
        if not _crossings_trusted(session) or not callable(count):
            return no_laps_body()
        crossings: Any = count()
        return no_laps_body(int(crossings))
    action = f" {cause.action}" if cause.drag else ""
    return f"{cause.sentence}{action} {NO_LAPS_ALT_ACTION}"


def no_laps_export_reason(session: Any) -> str:
    """Why a gated export (the data exports, the lap card, the lap strip) is off on a zero-lap
    recording: the CONDITION, an em dash, then what is true of it — the same cause the panels'
    body states (`no_laps_body_for`), so the menu cannot send the reader to the drag the panels
    have just said would not help. Where the drag is the way out the sentence is the one the
    menu always carried (`NO_LAPS_EXPORT_REASON`)."""
    if no_start_line(session):
        return f"{NO_LAPS_EXPORT_CONDITION} — {_lower_first(NO_LAPS_NO_GPS_BODY)}"
    cause = _no_laps_cause(session)
    if cause is None or cause.drag:
        return NO_LAPS_EXPORT_REASON
    return f"{NO_LAPS_EXPORT_CONDITION} — {cause.clause}."


# --- WHAT THE LAP ACCOUNT SAYS, when the line is one the app trusts. A recording that stops ~4 s
# before its SECOND pass of a VERIFIED built-in line (discovery, synthetic session C) said, on the
# map, the charts and the Stats page at once, "If this is the right track, drag the start/finish
# line on the map to set where a lap begins" — the line was right and the trace simply ends, so
# the drag could only manufacture a lap that was never driven. What the app can tell apart, from
# what it already holds (`Session.lap_count()` counts the crossings, the last one opening a lap
# that never closes; `excluded_lap_reasons` says why each substantial lap was left out;
# `timing_verified` is a detected track's line or one the user placed):
#   * NO crossing — the trace never crosses the line;
#   * ONE — it ends before a second pass, and a lap needs two;
#   * TWO OR MORE — every lap between them was left out, for the reasons the ⊘ strip prints, or
#     every stretch between two crossings is a sliver under the lap gate (`_signal.MIN_LAP_TIME`).
# What it CANNOT tell: how far short the trace stopped. A zero-lap session has no best lap, and no
# reference can be adopted without one (`Session._lap_length_refusal` measures against a lap here);
# the track database stores the lines, not a lap length. So no distance is stated.
# The drag stays where moving the line can make a lap: an unverified (auto-fitted) line, or laps
# left out for not ending where they started — a line that reaches a second stretch of track.
# ...and a line the USER placed (`timing_user_confirmed`). A drag confirms the timing, so a start
# line dragged where the trace passes once reads verified, and the body withheld the drag from
# the one line that is theirs to move while the map's handles stood ready for it. The cause
# stated is unchanged; only the drag joins it.
# ...and a DETECTED track's line the trace never crosses. A track is detected by its centroid
# alone (`track_db`), so another layout at the same venue opens on a line that layout never
# passes; the drag is its way out, worded for that case (`NO_LAPS_LAYOUT_ACTION`). The handles
# are there in every zero-lap state: the message advises, it never takes the line away — where it
# does not advise the drag (a trusted line the trace ends before passing again) it is silent.
NO_LAPS_LAYOUT_ACTION = ("If this is another layout of the same venue, drag the start/finish line "
                         "on the map to set where a lap begins.")
NO_LAPS_EXPORT_CONDITION = "No complete laps in this recording"
NO_LAPS_EXPORT_REASON = (f"{NO_LAPS_EXPORT_CONDITION} — drag the start/finish line on the map to "
                         "set where a lap begins, then export.")
NO_LAPS_NEVER_CROSSES_CLAUSE = "the GPS trace never crosses the start/finish line"
NO_LAPS_ENDS_EARLY_CLAUSE = "the GPS trace ends before a second pass of the start/finish line"
NO_LAPS_SLIVERS_CLAUSE = ("the GPS trace crosses the start/finish line {n}, but every stretch "
                          "between two crossings is too short to be a lap")
NO_LAPS_LEFT_OUT_CLAUSE = ("the GPS trace crosses the start/finish line {n}, but every lap "
                           "between them was left out: {why}")


@dataclass(frozen=True)
class _NoLapsCause:
    sentence: str   # the body's first sentence
    clause: str     # the same fact, lower-case, for the export reason after its em dash
    drag: bool      # would moving the start/finish line make a lap?
    action: str = NO_LAPS_NEXT_ACTION   # the drag sentence, when `drag`


def _lower_first(text: str) -> str:
    return text[:1].lower() + text[1:]


def _crossings_trusted(session: Any) -> bool:
    """The crossing count is evidence: a lap account exists and the GPS held (see
    `no_laps_body_for`)."""
    if not callable(getattr(session, "lap_count", None)) or getattr(session, "laps", True) is None:
        return False
    quality = getattr(session, "timing_quality", None)
    return isinstance(quality, TimingQuality) and not quality.low_gps_quality


def _no_laps_cause(session: Any) -> _NoLapsCause | None:
    """The measured cause of zero valid laps, or None where the legacy body stands: no trusted
    crossing count, no trust verdict on the line (a double without `timing_verified`), or an
    unverified line crossed exactly once — there the line may be in the wrong place, and the
    existing one-crossing body (with its drag) is the true one."""
    if not _crossings_trusted(session):
        return None
    verified = getattr(session, "timing_verified", None)
    if not isinstance(verified, bool):
        return None
    # The user's own line is theirs to move, verified or not (see the note above).
    movable = not verified or getattr(session, "timing_user_confirmed", False) is True
    n = int(session.lap_count())
    if n == 0:
        # Every line the trace never crosses offers the drag; a detected track's own line in the
        # words for another layout at that venue (see NO_LAPS_LAYOUT_ACTION).
        clause = NO_LAPS_NEVER_CROSSES_CLAUSE
        return _NoLapsCause(f"{clause[:1].upper()}{clause[1:]}, so it holds no lap.", clause, True,
                            NO_LAPS_NEXT_ACTION if movable else NO_LAPS_LAYOUT_ACTION)
    if n == 1:
        if not verified:
            return None
        clause = NO_LAPS_ENDS_EARLY_CLAUSE
        return _NoLapsCause(f"{clause[:1].upper()}{clause[1:]}, so it holds no complete lap.",
                            clause, movable)
    reasons_of = getattr(session, "excluded_lap_reasons", None)
    raw: Any = reasons_of() if callable(reasons_of) else None
    reasons: dict[int, str] = dict(raw or {})
    times = plural(n, "time")
    if reasons:
        why = exclusion_summary(reasons)
        clause = NO_LAPS_LEFT_OUT_CLAUSE.format(n=times, why=why)
        drag = movable or EXCLUDED_OPEN in reasons.values()
    else:
        clause, drag = NO_LAPS_SLIVERS_CLAUSE.format(n=times), movable
    return _NoLapsCause(f"{clause[:1].upper()}{clause[1:]}.", clause, drag)


@dataclass(frozen=True)
class TimingQuality:
    """The data-quality verdict for one loaded recording (pure value object on Session).

      * `clock` — GPS9_TRUECLOCK, MEDIA_CLOCK_FALLBACK or NO_GPS_TRACE (which per-sample time axis
        was built, or that none was);
      * `dropped_fraction` — the share of MOVING fixes the DOP/fix quality gate rejected, in
        [0, 1]: over the timed laps once `over_laps` has judged it (`in_laps`), else over the
        whole recording's driving.

    `degraded` is True when ANY concern fires; the views show the banner/badge + de-emphasize
    the lap times only then, so a normal GPS9 recording is visually identical to today.

    THE SHARE IS JUDGED OVER THE TIMED LAPS — the moving fixes from the first start/finish crossing
    to the last (`over_laps`), not over every metre driven. Fixes rejected on the out-lap or the
    in-lap touch no lap time, and judging them used to downgrade a whole session: a synthetic
    recording with a 2D fix for its first 164 s rejected 20% of its moving fixes, said "GPS quality
    low" and decided no PB, focus list or debrief, while every one of its 11 timed laps equalled
    the clean control's to the millisecond. Rejections INSIDE the laps still count, at a slightly
    higher share (the out- and in-lap leave the denominator). A recording with fewer than two
    crossings has no timed laps, and one with a rejected fix within EDGE_GUARD_FIXES of either end
    of them is not clear of it: both keep the whole-driving share. The private fields are what
    the re-judging needs; golden dumps skip them, and equality ignores the census."""

    clock: str = GPS9_TRUECLOCK
    dropped_fraction: float = 0.0
    _census: FixCensus | None = field(default=None, compare=False, repr=False)
    _in_laps: bool = False
    _moving_fraction: float = 0.0
    _outside_s: float = 0.0
    _lap_dropouts: tuple[int, int] = (0, 0)   # (valid laps wearing the dropout ⚠, valid laps)
    _dropout_where: tuple[int, int] | None = None   # (⚠ laps with a hole at the line, inside)

    def with_lap_dropouts(self, flagged: int, laps: int, at_line: int | None = None,
                          inside: int = 0) -> TimingQuality:
        """This verdict told how many of the `laps` valid laps wear the GPS-dropout ⚠ (`flagged`);
        a majority of them makes it low (LINE_DROPOUT_MAJORITY). `at_line` and `inside` count the
        ⚠ laps with a `DROPOUT_AT_LINE` / `DROPOUT_IN_LAP` span (a lap can have both), so the
        words say where the GPS dropped out; `at_line` None is every ⚠ lap at the line."""
        where = (int(flagged) if at_line is None else int(at_line), int(inside))
        return replace(self, _lap_dropouts=(int(flagged), int(laps)), _dropout_where=where)

    @property
    def line_dropouts(self) -> tuple[int, int] | None:
        """(⚠ laps, valid laps) when STRICTLY more than LINE_DROPOUT_MAJORITY of the valid laps
        wear the GPS-dropout ⚠, else None."""
        flagged, laps = self._lap_dropouts
        return (flagged, laps) if laps and flagged > LINE_DROPOUT_MAJORITY * laps else None

    @property
    def _share_low(self) -> bool:
        return self.dropped_fraction >= DROPPED_FIX_CONCERN_FRAC

    def _line_words(self, short: bool = False) -> str:
        """The measure of the lap vote, saying WHERE the laps lost their fixes: "GPS fixes are
        missing at the line on 13 of 14 laps" ("GPS fixes missing …" `short`) when every ⚠ lap's
        hole is at the line, "GPS dropped out inside 13 of 14 laps" when none is, and "GPS dropped
        out in 13 of 14 laps, at the line on 5 of them" for both."""
        flagged, laps = self.line_dropouts or self._lap_dropouts
        at_line, inside = self._dropout_where or (flagged, 0)
        count = f"{flagged} of {plural(laps, 'lap')}"
        if not inside:
            return f"GPS fixes {'' if short else 'are '}missing at the line on {count}"
        if not at_line:
            return f"GPS dropped out inside {count}"
        return f"GPS dropped out in {count}, at the line on {at_line} of them"

    def line_clause(self) -> str:
        """`_line_words` after a "GPS LOW —" that already says GPS, for the burned stamp, whose
        constraint is width: "fixes missing at the line on 13 of 14 laps", "dropped out inside 13
        of 14 laps", and "dropped out in 13 of 14 laps" without the count at the line."""
        return self._line_words(short=True).removeprefix("GPS ").split(", at the line")[0]

    @property
    def low_by_lap_vote(self) -> bool:
        """True when the lap vote alone (`line_dropouts`) made this verdict low: the rejected-fix
        share is under its concern line, so a surface that prints it must not read as clean."""
        return self.line_dropouts is not None and not self._share_low

    def line_sentence(self) -> str:
        """The plain-words reason a lap vote made this recording low, or "" when it did not."""
        if self.line_dropouts is None:
            return ""
        return f"{self._line_words()}, so lap times can't be trusted enough to judge a PB."

    def over_laps(self, window: tuple[float, float] | None) -> TimingQuality:
        """This verdict re-judged over `window`, the (first, last) start/finish crossing on the
        telemetry axis (`load.timed_window`); None, or no census, keeps the whole-driving share."""
        census = self._census
        if census is None:
            return self
        n_all, rej_all = census.counts()
        whole = rej_all / n_all if n_all else 0.0
        if window is None:
            return replace(self, dropped_fraction=whole, _in_laps=False, _moving_fraction=whole,
                           _outside_s=0.0)
        lo, hi = window
        band = EDGE_GUARD_FIXES * census.spacing_s
        if (census.rejected & (((census.t >= lo - band) & (census.t < lo))
                               | ((census.t > hi) & (census.t <= hi + band)))).any():
            # Rejected fixes this close to an edge reach its crossing through the smoother: the
            # laps are not clear of them, so the whole drive decides (EDGE_GUARD_FIXES).
            return replace(self, dropped_fraction=whole, _in_laps=False, _moving_fraction=whole,
                           _outside_s=0.0)
        n_in, rej_in = census.counts(lo, hi)
        return replace(self, dropped_fraction=rej_in / n_in if n_in else 0.0, _in_laps=True,
                       _moving_fraction=whole, _outside_s=(rej_all - rej_in) * census.spacing_s)

    @property
    def in_laps(self) -> bool:
        """True when `dropped_fraction` is the share inside the timed laps."""
        return self._in_laps

    def _share(self, were: bool = False) -> str:
        """"10% of fixes inside your laps rejected" ("…were rejected"), or "10% of fixes
        rejected" for the whole drive: the one place the measure is worded."""
        verb = "were rejected" if were else "rejected"
        if self._in_laps:
            return f"{self.dropped_pct()}% of fixes inside your laps {verb}"
        return f"{self.dropped_pct()}% of fixes {verb}"

    def outside_laps(self) -> str:
        """The session notice's clause for the driving the verdict left out, when leaving it out
        is what kept the verdict clean: the whole drive's share would have read "GPS quality low".
        A lap there may have gone untimed (no fix, no crossing), and before this verdict was judged
        over the laps that was the only sign of it; "" otherwise. A verdict made low by the lap
        vote alone (`line_dropouts`) still states it: the share inside the laps is clean, so the
        low verdict's words are about the line, not about this driving."""
        if not self._in_laps or self._share_low or (
                self._moving_fraction < DROPPED_FIX_CONCERN_FRAC):
            return ""
        return (f"GPS fixes rejected for {round(self._outside_s)} s of driving outside your laps, "
                "so a lap there may be missing")

    @property
    def media_clock(self) -> bool:
        """True when timing fell back to the media-clock (packet-spread) axis — an older GPS5
        camera."""
        return self.clock == MEDIA_CLOCK_FALLBACK

    @property
    def no_gps(self) -> bool:
        """True when no usable GPS trace survived, so NO time axis was built from fixes at all.

        Distinct from `media_clock`, and deliberately not folded into it: the media-clock fallback
        names a real axis built from the video clock and its copy promises lap times that are
        merely approximate. Here there are no lap times to qualify."""
        return self.clock == NO_GPS_TRACE

    @property
    def low_gps_quality(self) -> bool:
        """True when the quality gate rejected a concerning fraction of fixes, or when most valid
        laps wear the GPS-dropout ⚠ (`line_dropouts`). THE one place low quality is decided."""
        return self._share_low or self.line_dropouts is not None

    @property
    def degraded(self) -> bool:
        """True when ANY data-quality concern applies — the views demote the timing only then."""
        return self.media_clock or self.low_gps_quality or self.no_gps

    def dropped_pct(self) -> int:
        """The rejected-fix percentage (rounded) surfaced to the user — the exact figure the
        low-GPS concern reports, so no consumer has to re-derive or collapse it to "some fixes"."""
        return round(self.dropped_fraction * 100)

    def untrusted(self) -> str:
        """What keeps this recording's timing out of the verdicts — a PB, a focus baseline — WITH
        its measure: "GPS quality low (10% of fixes rejected)", "timing estimated from the video
        clock", or both; "" when nothing does, and for no GPS at all (no lap to judge). QA REG-2:
        a degraded first open said only "Esc returns to your usual layout."."""
        parts = []
        if self.media_clock:
            parts.append("timing estimated from the video clock")
        if self._share_low:
            parts.append(f"GPS quality low ({self._share()})")
        elif self.low_gps_quality:
            parts.append(self._line_words(short=True))
        return " and ".join(parts)

    def concerns(self) -> list[str]:
        """Human-readable concern lines (most-significant first), one per active issue — the
        text the data-quality banner stacks. Empty when the timing is fully high-quality."""
        out: list[str] = []
        if self.no_gps:
            out.append(
                "No GPS fixes survived in this recording — no lap can be timed from it.")
        if self.media_clock:
            out.append(
                "Timing estimated from the video clock (older GoPro without GPS9) — "
                f"a lap may read {MEDIA_CLOCK_LAP_ERROR} off.")
        if self._share_low:
            out.append(
                f"GPS quality low — {self._share(were=True)}; times may be less accurate.")
        elif self.low_gps_quality:
            out.append(self.line_sentence())
        return out

    # --- SHARED degraded-timing copy (one source, so the map banner, the lap-table Time tooltip,
    # the footer tiles and the header chip can never disagree — the M3 fix). Both derive from the
    # SAME flags/percent, and both split by CLOCK PROVENANCE: "estimated"/"video clock" wording is
    # reserved for the media-clock fallback that actually estimates the times; a low-GPS-only,
    # true-clock recording says "GPS quality low — some fixes rejected" (no "estimated", which
    # overclaimed on true-clock footage). Empty string when not degraded.
    def summary(self) -> str:
        """A single COMPACT line summarising the active data-quality concern(s) — the map banner's
        FYI line, and the same wording every other degraded-timing surface shows. One concern reads
        as its own short summary (the low-GPS case surfaces the exact rejected-fix %); both collapse
        to a combined one-liner."""
        media, low = self.media_clock, self.low_gps_quality
        if self.no_gps:
            return "No usable GPS in this recording — no lap can be timed."
        if media and low and not self._share_low:
            return f"Timing estimated (video clock), and {self.line_sentence()}"
        if media and low:
            return (f"Timing estimated (video clock) and GPS quality low — "
                    f"{self._share()}; times may be less accurate.")
        if media:
            # 63 characters: the banner is setWordWrap(False), and this may not outgrow the 66 it
            # had ("Timing estimated from …" + the bound would be 73).
            return f"Timing from the video clock — a lap may read {MEDIA_CLOCK_LAP_ERROR} off."
        if low and not self._share_low:
            return self.line_sentence()
        if low:
            return f"GPS quality low — {self._share()}; times may be less accurate."
        return ""

    def detail(self) -> str:
        """The fuller TOOLTIP prose for the degraded-timing surfaces (lap-table Time cells + footer
        tiles + the header chip) — the same clock-aware split as summary(), one paragraph. Reserves
        the "estimated"/"video clock" language for the media-clock fallback; a true-clock recording
        whose only concern is rejected fixes gets the low-GPS wording (no "estimated"). Empty string
        when not degraded."""
        media, low = self.media_clock, self.low_gps_quality
        if self.no_gps:
            return ("No usable GPS fix survived in this recording, so nothing in it can be "
                    "lap-timed and no time axis was built from satellite fixes. Either the camera "
                    "wrote no GPS stream — check that its GPS was switched on, and note that some "
                    "models carry no receiver at all — or every fix it did write was rejected "
                    "before the car moved. The bar under the scrubber shows which it was.")
        if media:
            base = ("Lap times are estimated from the video clock (an older GoPro without GPS9), "
                    "which places each GPS fix only to about ±0.05 s, a few further, so a lap can "
                    f"read {MEDIA_CLOCK_LAP_ERROR} off. Not yet checked against official timing on "
                    "such a camera — treat the absolute times as approximate.")
            if low and not self._share_low:
                base += f" {self.line_sentence()}"
            elif low:
                base += (f" GPS quality is also low: {self._share(were=True)}, "
                         "so the positions are less accurate too.")
            return base + " See the note over the map."
        if low and not self._share_low:
            return f"{self.line_sentence()} See the note over the map."
        if low:
            return (f"GPS quality low for this recording — {self._share(were=True)}, "
                    "so the positions (and the times derived from them) may be less "
                    "accurate. See the note over the map.")
        return ""

    def cost(self) -> str:
        """What a degraded clock COSTS, as the clause the DATA TRUST card's Timing row ends on.

        The row already names the clock and the rejected share, and on a degraded recording that was
        all it said: "video clock (estimated) · 0% of moving fixes rejected" and "GPS9 true clock ·
        12% of moving fixes rejected" are the clean row's own shape with a different word or number
        in it, so a reader sent there by the lap panel's amber chip found nothing saying why the
        chip was lit. This is the missing half, in the same words summary() and detail() use
        (MEDIA_CLOCK_LAP_ERROR, "GPS quality low"), so the card cannot drift from the banner and
        the chip's hover. Empty when not degraded — and for the no-GPS state, whose row is a
        sentence of its own because there is no clock to qualify."""
        reason, rest = self.cost_parts()
        return reason + rest

    def cost_parts(self) -> tuple[str, str]:
        """`cost()` as (REASON, rest) on a true clock whose degradation is not the clock: the words
        that name what is wrong ("GPS dropped out inside 5 of 6 laps", "GPS quality low"), which
        the DATA TRUST card sets apart instead of the clock's name — the one thing there that is
        fine. ("", cost()) everywhere else: on the video clock the clock IS the reason."""
        media, low = self.media_clock, self.low_gps_quality
        if self.no_gps:
            return "", ""
        if low and not self._share_low:
            line = self._line_words(short=True)
            if not media:
                return line, ", so lap times can't be trusted enough to judge a PB"
            return "", (f"a lap may read {MEDIA_CLOCK_LAP_ERROR} off, and "
                        f"{line}, so lap times can't be trusted enough to judge a PB")
        if media and low:
            return "", (f"a lap may read {MEDIA_CLOCK_LAP_ERROR} off, and GPS quality is low, so "
                        "the positions are less accurate too")
        if media:
            return "", (f"a lap may read {MEDIA_CLOCK_LAP_ERROR} off, so treat the absolute times "
                        "as approximate")
        if low:
            return "GPS quality low", (", so the positions and the times derived from them may "
                                       "be less accurate")
        return "", ""


def timing_word(quality) -> str:
    """The ONE word for a degraded clock — the lap panel's data-quality chip — or "" when clean.

    THREE WORDS FOR THREE STATES. "ESTIMATED" is reserved for the media-clock fallback, the only
    state whose times really are estimated (M3); a true-clock recording whose only concern is
    rejected fixes is "GPS LOW"; and a recording with no usable fix at all is "NO GPS" (#333: it
    used to fall through to "GPS LOW", a chip calling the GPS poor on a file that has none).

    One function because two surfaces print it. The chip always did, and the exported report's
    Timing row and the clipboard summary's `Timing:` line (`export_data._timing_meta`) prefixed
    EVERY degraded state with "ESTIMATED —", so the report of a true-clock recording called its
    times estimated while the chip beside the same numbers said GPS LOW. Duck-typed and
    getattr-guarded like everything export-facing: a stand-in quality object reads as clean."""
    if quality is None or not getattr(quality, "degraded", False):
        return ""
    if getattr(quality, "no_gps", False):
        return "NO GPS"
    return "ESTIMATED" if getattr(quality, "media_clock", False) else "GPS LOW"


def no_start_line(session) -> bool:
    """True when this recording has no GPS trace, and so no start/finish line to confirm.

    `timing_verified` is False on such a recording, and every provisional-timing surface used to
    take that at its word. On karma.mp4 (0 fixes; its start line is the (0,0)-(0,0) placeholder)
    the map's trust strip asked the reader to "drag the start/finish line on the map" directly
    above its own "No usable GPS in this recording — no lap can be timed". The DATA TRUST card the
    NO GPS chip opens blamed the track database for the missing line. The report said the line
    "was auto-fitted", which it was not. Those surfaces ask this instead. Duck-typed: a stand-in
    with no timing verdict has a line."""
    return bool(getattr(getattr(session, "timing_quality", None), "no_gps", False))


# ============================================================ the LOCATABLE half of the verdict
# `TimingQuality` above is ONE verdict for a WHOLE recording, and that is the shape of the thing it
# cannot say. Measured on the owner's own recordings: the D24 0062 trio rejects 482 of 50,492 fixes
# — 0.96 %, which rounds to "1 % of fixes rejected" on the card and tells you nothing. WHERE they
# are is the entire fact: ALL 482 land in the first 48.2 seconds, before the kart has moved (the
# first fix above 3 m/s is at t=167.6 s), because that is the receiver acquiring a lock. The same
# 0.96 % scattered through the middle of the session would be a broken receiver, and the card
# prints the same sentence for both.
#
# That distinction is also a bug this repo already shipped: the dropped-fix fraction was taken over
# the RAW fix count INCLUDING that stationary lead-in, so opening one chapter read 0.12 and the
# same footage as three read 0.04 — a clean recording called degraded purely by how it was opened
# (load.py's `moving_speed` gate is the fix). A strip that draws the lead-in as its own block at
# the head of the bar makes that a glance instead of an inference.
#
# THE CLASSES ARE THE GNSS CONVENTION, not a scale invented here: the standard DOP rating table is
# ideal (<1) / excellent (1-2) / good (2-5) / moderate (5-10) / fair (10-20) / poor (>20), and a
# non-expert acts on the WORD, not on the number. Collapsed to what this app can act on: at or
# under 5 is GOOD (ideal through good); 5 to `MAX_DOP` is MODERATE — still used, but one step from
# being thrown away; above `MAX_DOP`, or without a 3D lock, is POOR, which is exactly the set the
# loader's quality gate rejects. The boundaries are `_signal`'s own `MIN_FIX` / `MAX_DOP` so the
# strip and the gate can never disagree about what was thrown away.

#: The GNSS "good or better" DOP bound (the ideal/excellent/good band of the standard rating
#: table). Above it a fix is still USED — `MAX_DOP` is where the loader rejects — but it is worth
#: drawing differently, because it is the band a degrading receiver passes through on its way out.
DOP_GOOD_MAX = 5.0

#: One cell = one second of recording. A second is the unit a driver locates by ("the first minute
#: was rubbish"), it is ~10 GPS fixes at the GoPro's rate, and it is finer than any pixel the strip
#: will ever have — the widget folds cells into pixel columns WORST-FIRST, so one bad second can
#: never be averaged out of existence by the thousands of good ones around it.
CELL_S = 1.0
#: …but not without bound: past this the cell grows, so no input can allocate arbitrarily. 7,200
#: one-second cells is a two-hour recording; the longest D24 recording is 5,050 s.
MAX_CELLS = 7200

# The cell classes, ORDERED so that `min()` means "the worst of these" — which is how a pixel
# column folds its cells and how a lap inherits a class from the cells under it.
NO_FIX = 0        # not one GPS fix landed in this span
POOR = 1          # every fix here was rejected: no 3D lock, or DOP above MAX_DOP
MODERATE = 2      # kept but degrading: worst DOP in (DOP_GOOD_MAX, MAX_DOP], or some fixes dropped
GOOD = 3          # a 3D lock throughout, DOP inside the GNSS good band, nothing rejected
UNREPORTED = 4    # fixes arrived, and this camera writes no per-sample quality at all (GPS5)

#: A VERDICT's tone — what a DATA TRUST verdict says about trust, in the four words the theme maps
#: to the quality strip's own hues (`theme.verdict_colour`: good / moderate / poor, and no hue).
#: Plain strings so this Qt-free module can name a branch's tone beside the branch.
TONE_GOOD, TONE_CAUTION, TONE_BAD, TONE_NEUTRAL = "good", "caution", "bad", "neutral"

#: The WORD for each class — the half a non-expert acts on (see the GNSS note above).
QUALITY_LABEL = {NO_FIX: "No fix", POOR: "Poor", MODERATE: "Moderate", GOOD: "Good",
                 UNREPORTED: "Not reported"}

#: …and what it means. The label alone is a word; this is the sentence behind it.
QUALITY_MEANING = {
    NO_FIX: "no GPS fix arrived here at all",
    POOR: f"every fix here was rejected — no 3D lock, or DOP above {MAX_DOP:g}",
    MODERATE: f"usable but degrading — DOP above {DOP_GOOD_MAX:g}, or some fixes here rejected",
    GOOD: f"3D lock, DOP inside the GNSS good band (at or under {DOP_GOOD_MAX:g})",
    UNREPORTED: ("this camera writes no per-sample GPS quality — the GPS5-era stream carries "
                 "neither a fix type nor a DOP, so there is nothing to grade"),
}

#: The classes worth LOOKING for on the bar — what `concern_seconds` counts.
CONCERN_CLASSES = (NO_FIX, POOR, MODERATE)


@dataclass(frozen=True)
class QualityTimeline:
    """Per-second GPS quality over one recording, on the media clock the scrubber uses.

    Built from the RAW fixes — before the loader's quality gate drops the bad ones and before
    `_clean` trims the stationary lead-in — because the dropped and the trimmed are precisely what
    this surface exists to show. One entry per cell in each parallel array:

      * `cls`     — the cell's class (NO_FIX … UNREPORTED), `min()`-ordered worst-first;
      * `n`       — raw fixes that landed in the cell;
      * `dropped` — how many of those the quality gate rejected;
      * `dop`     — the WORST (largest) DOP among the fixes the gate KEPT; NaN when it kept none.

    `span_s` is the recording's own length (the video duration), NOT the last fix's timestamp: the
    strip has to cover exactly what the scrubber covers, so a receiver that stops reporting for the
    last four minutes leaves four minutes of empty bar instead of quietly rescaling.

    Frozen, like `TimingQuality`; its arrays are never written after construction."""

    cell_s: float
    cls: np.ndarray
    n: np.ndarray
    dropped: np.ndarray
    dop: np.ndarray
    reports_quality: bool
    #: The dropout holes put in by `with_holes` — (t0, t1) on this clock, clipped to the recording,
    #: overlaps merged — and the classes the fixes gave before that. The sentence counts the holes
    #: as an item of their own: a 0.55 s hole straddling two seconds is not "2 s no fix".
    holes: tuple[tuple[float, float], ...] = ()
    graded: np.ndarray | None = None

    @property
    def holes_s(self) -> tuple[float, ...]:
        """Each hole's length in seconds."""
        return tuple(b - a for a, b in self.holes)

    def __len__(self) -> int:
        return int(len(self.cls))

    @property
    def span_s(self) -> float:
        """The recording length this timeline covers, in seconds."""
        return float(len(self.cls) * self.cell_s)

    def _bounds(self, t0: float, t1: float) -> tuple[int, int]:
        """The half-open cell range [i0, i1) covering [t0, t1] seconds, clamped into the timeline.

        A zero-width query — a hover at one instant, a lap window that collapsed — still names ONE
        cell rather than none: a caller asking "what is the quality HERE" must get an answer."""
        n = len(self.cls)
        if n == 0:
            return 0, 0
        if t1 < t0:
            t0, t1 = t1, t0
        i0 = min(max(int(t0 // self.cell_s), 0), n - 1)
        i1 = min(max(int(-(-t1 // self.cell_s)), i0 + 1), n)
        return i0, i1

    def worst_between(self, t0: float, t1: float) -> int | None:
        """The WORST class over [t0, t1] seconds; None when there is no timeline.

        Worst, never average. It is what makes a lap inherit the one bad second inside it, and what
        stops a pixel column three cells wide from painting the mean of a dropout and two clean
        seconds as "fine"."""
        i0, i1 = self._bounds(t0, t1)
        if i1 <= i0:
            return None
        return int(self.cls[i0:i1].min())

    def stats_between(self, t0: float, t1: float) -> dict | None:
        """The exact numbers behind `worst_between` — what the hover prints.

        `dop` is the worst DOP among the KEPT fixes of the span (NaN if it kept none), so a span
        whose only readable fixes were thrown away reports no DOP rather than the DOP of a fix the
        app refused to use."""
        i0, i1 = self._bounds(t0, t1)
        if i1 <= i0:
            return None
        dop = self.dop[i0:i1]
        finite = dop[np.isfinite(dop)]
        return {
            "cls": int(self.cls[i0:i1].min()),
            # a NO_FIX cell that fixes landed in: a dropout hole (`with_holes`), not an empty second
            "hole": bool(((self.cls[i0:i1] == NO_FIX) & (self.n[i0:i1] > 0)).any()),
            "t0": float(i0 * self.cell_s),
            "t1": float(i1 * self.cell_s),
            "n": int(self.n[i0:i1].sum()),
            "dropped": int(self.dropped[i0:i1].sum()),
            "dop": float(finite.max()) if len(finite) else float("nan"),
            "cells": int(i1 - i0),
        }

    def counts(self) -> dict[int, int]:
        """How many cells of each class — `{class: cells}`, only the classes actually present."""
        if not len(self.cls):
            return {}
        vals, cnt = np.unique(self.cls, return_counts=True)
        return {int(v): int(c) for v, c in zip(vals.tolist(), cnt.tolist(), strict=True)}

    @property
    def worst(self) -> int | None:
        """The worst class anywhere in the recording; None when there is no timeline."""
        return int(self.cls.min()) if len(self.cls) else None

    def concern_seconds(self) -> float:
        """Seconds of recording that are anything but GOOD (or UNREPORTED) — the one number that
        says whether this strip is worth looking at on THIS recording."""
        if not len(self.cls):
            return 0.0
        return float(np.isin(self.cls, CONCERN_CLASSES).sum() * self.cell_s)

    def make_up(self, i0: int = 0, i1: int | None = None) -> list[tuple[int, float]]:
        """``[(class, seconds)]`` for each concern class in cells [i0, i1), worst first, the seconds
        UNROUNDED (cells × `cell_s`). The one count behind both DATA TRUST's sentence (`verdict`,
        over every cell) and a degraded mark's words (`marks.auto_marks`, over its run): a mark
        once read "GPS poor for 15 s — every fix here was rejected" over a stretch DATA TRUST
        counted as 8 s poor and 7 s moderate.

        WHAT THAT GUARANTEES, AND WHAT IT DOES NOT. The two print the same seconds per class only
        at 1 s cells and with no dropout hole in the stretch, which covers every recording under
        two hours that the ⚠ finds no hole in. Two cases differ, both measured:
          * DATA TRUST reads the HOLED strip (`with_holes`) and the marks the un-holed one
            (`Session.auto_marks`: each hole is a dropout mark of its own), so no-fix seconds
            inside a hole are "1 dropout (4 s)" in DATA TRUST and "4 s no fix" in a mark (main
            before this count had the same split);
          * past `MAX_CELLS` a cell is longer than 1 s; DATA TRUST rounds each class on its own,
            while a mark spreads its run's own rounded length over its classes (largest
            remainder, `marks._whole_seconds`) so its parts add up to the length it prints. The
            two can then differ by a second per class.

        The seconds are counted as the FIXES graded them ("N s no fix" = whole seconds no fix
        reached), and the ⚠'s holes are their own item in the sentence, counted and timed as holes.
        A second that lies WITHIN a counted hole is reported once, in the dropout item: "N s no
        fix" counts only the no-fix seconds the ⚠ rule does not look at (lead-in, out-lap, after
        the last line). A second only partly inside a hole holds the fix that ends it (the ⚠'s
        spans run fix to fix), so it is never a no-fix second; it keeps its own grade here."""
        graded = (self.cls if self.graded is None else self.graded)[i0:i1].copy()
        starts = (i0 + np.arange(len(graded))) * self.cell_s
        for a, b in self.holes:
            graded[(starts >= a) & (starts + self.cell_s <= b) & (graded == NO_FIX)] = GOOD
        vals, cnt = np.unique(graded, return_counts=True)
        counts = {int(v): int(c) for v, c in zip(vals.tolist(), cnt.tolist(), strict=True)}
        return [(c, counts[c] * self.cell_s) for c in CONCERN_CLASSES if counts.get(c)]

    def summary(self) -> str:
        """One line: how much of the recording is in each concerning class, worst first.

        Deliberately in SECONDS rather than percent — "1 % of fixes rejected" is what the
        whole-recording verdict already says, and it is the phrasing that hides the lead-in."""
        lead, words, rest, _tone = self.verdict()
        return lead + words + rest

    def verdict(self) -> tuple[str, str, str, str]:
        """`summary()` as (lead, VERDICT words, rest, tone) — joined, it IS `summary()`, character
        for character. The DATA TRUST card sets the verdict words apart (stats_trust.VERDICT_FIRST),
        so each branch names its words and its tone HERE, beside the branch, never by parsing the
        sentence. A branch with no verdict — nothing to grade — returns ("", "", text, NEUTRAL)."""
        if not len(self.cls):
            return "", "", "", TONE_NEUTRAL
        if not self.reports_quality:
            # TWO different absences reach this branch and they had one sentence between them.
            # `reports_quality` is False when a GPS5-era camera writes fixes carrying no DOP/fix
            # fields — and ALSO when no fix arrived at all, because a stream that wrote nothing
            # reported no quality either. Measured on the bundled `karma.mp4`, which carries no GPS
            # whatsoever, this printed "the GPS5-era stream carries neither a fix type nor a DOP":
            # an attribution to a stream that is not in the file, about a camera whose GPS
            # behaviour we measured nothing about. Say which absence it actually is.
            if not int(self.n.sum()):
                # BAD: not one fix in the file — nothing on the page has a GPS basis.
                return ("", "No GPS fix arrived",
                        f" in the whole {self.span_s:.0f} s of this recording — "
                        f"the camera wrote no usable GPS stream", TONE_BAD)
            # No verdict: "not measured" is not a finding (see the UNREPORTED note above).
            return ("", "", f"GPS quality not graded over {self.span_s:.0f} s — "
                    f"{QUALITY_MEANING[UNREPORTED]}", TONE_NEUTRAL)
        parts = [f"{secs:.0f} s {QUALITY_LABEL[c].lower()}" for c, secs in self.make_up()]
        if self.holes_s:
            n, secs = len(self.holes_s), int(sum(self.holes_s) + 0.5)   # half up, not to even
            parts.insert(0, f"{plural(n, 'dropout')} ({f'{secs} s' if secs else 'under 1 s'})")
        # "OF FOOTAGE", in m:ss (LOOK-5, QA 2026-09-26). This timeline spans the MEDIA — every
        # second of footage, fix or no fix — while the Stats page's duration tile is the kept GPS
        # trace's span: "2684 s of recording" sat under "41:34 recorded" on MK_18_09, two lengths
        # of one recording, one card apart. Each now names its clock, in the tile's own format.
        span = fmt_hms(self.span_s)
        if not parts:
            # GOOD: every second graded good — the one state with nothing to look for on the bar.
            return "", "GPS quality good", f" over all {span} of the footage", TONE_GOOD
        # CAUTION, the calmer of the two the words allow: seconds below good are named ("8 s
        # poor"), so it cannot read good — and the row's own ⚠ (a lap holed) is what escalates.
        return (f"GPS quality over {span} of footage: ", ", ".join(parts), ", the rest good",
                TONE_CAUTION)

    def with_holes(self, spans) -> QualityTimeline:
        """This timeline with every GOOD or MODERATE cell that a hole in `spans` touches graded
        NO_FIX. `spans` are MEDIA-clock (t0, t1) seconds of the GPS dropouts the lap ⚠ flags.

        WHY: a cell is graded by the fixes that LANDED in it, so a hole the receiver never filled
        is invisible to it. The strip is binned on the naive media clock, which spreads each GPMF
        payload's fixes evenly over its second: a 0.6 s hole on the GPS9 clock shows up there as
        steps of 0.17-0.25 s, so no gap in these bins could ever find it (#814 review). Five of six
        laps wore the dropout ⚠ while every second read good — "GPS quality good over all 6:09 of
        the footage". The holes come in from the ⚠'s own detector instead
        (`Session.lap_dropout_spans`), so the strip and the ⚠ use one definition of a hole.
        The bar PAINTS each second a hole touches as NO_FIX; the sentence names the holes as
        "N dropouts (M s)", from their own lengths, and keeps counting seconds as their fixes
        graded them (`graded`) — two straddled seconds are not "2 s no fix".

        POOR stays POOR — every fix there arrived and was rejected, which its own words already
        say — and UNREPORTED stays ungraded: a stream that grades nothing gets no grade from a
        hole either. A cell that is NO_FIX while fixes landed in it is a hole cell; that is how
        the strip's hover tells it from a second no fix reached (`DROPOUT_HOLE_MEANING`)."""
        if not self.reports_quality or not len(self.cls):
            return self
        cls, holes = self.cls.copy(), []
        # Clipped to the recording, and overlapping spans merged, so no second is summed twice.
        for t0, t1 in sorted((max(float(a), 0.0), min(float(b), self.span_s)) for a, b in spans):
            if t1 <= t0:
                continue
            if holes and t0 <= holes[-1][1]:
                holes[-1] = (holes[-1][0], max(holes[-1][1], t1))
            else:
                holes.append((t0, t1))
            i0, i1 = self._bounds(t0, t1)
            cells = cls[i0:i1]
            cells[(cells == GOOD) | (cells == MODERATE)] = NO_FIX
        if not holes:
            return self
        return replace(self, cls=cls, holes=tuple(holes), graded=self.cls)


#: What a hole cell means (`QualityTimeline.with_holes`): NO_FIX, yet fixes landed in the second.
DROPOUT_HOLE_MEANING = "a GPS dropout runs through here — no usable fix across it"


def empty_timeline() -> QualityTimeline:
    """A timeline covering nothing — what a Session with no recording (and the no-__init__ test
    path) reads. Every accessor on it answers None / 0 rather than raising."""
    return QualityTimeline(cell_s=CELL_S, cls=np.empty(0, np.int8), n=np.empty(0, np.int32),
                           dropped=np.empty(0, np.int32), dop=np.empty(0), reports_quality=False)


def build_quality_timeline(times, rejected, dop, span_s: float,
                           cell_s: float = CELL_S) -> QualityTimeline:
    """Grade every second of a recording → `QualityTimeline`.

      * `times`    — media-clock seconds of each RAW fix (pre-gate, pre-trim);
      * `rejected` — the per-fix verdict from `_signal._quality_ok` ITSELF, so the strip can never
                     disagree with the gate about what was thrown away. Passed in rather than
                     re-derived here for exactly that reason;
      * `dop`      — per-fix GPS9 DOP; sentinels (non-finite, or <= 0) allowed;
      * `span_s`   — the recording's own length on that clock (the VIDEO duration; see the class
                     doc for why not the last fix's time).

    A recording whose camera reports no per-sample quality at all (GPS5: every `dop` a sentinel)
    comes back UNREPORTED wherever fixes landed — never GOOD. Painting a confident green over a
    stream carrying nothing to be confident about is the one failure mode this surface must not
    have."""
    t = np.asarray(times, float)
    span = float(span_s) if np.isfinite(span_s) and span_s > 0 else (
        float(t[-1]) if len(t) else 0.0)
    if span <= 0:
        return empty_timeline()
    cell = max(float(cell_s), span / MAX_CELLS)
    ncell = max(int(np.ceil(span / cell)), 1)
    n_arr = np.zeros(ncell, np.int32)
    drop_arr = np.zeros(ncell, np.int32)
    dop_arr = np.full(ncell, np.nan)
    cls = np.full(ncell, NO_FIX, np.int8)
    if not len(t):
        return QualityTimeline(cell_s=cell, cls=cls, n=n_arr, dropped=drop_arr, dop=dop_arr,
                               reports_quality=False)

    rej = np.asarray(rejected, bool)
    d = np.asarray(dop, float)
    m = min(len(t), len(rej), len(d))
    t, rej, d = t[:m], rej[:m], d[:m]
    # A fix a hair outside the declared span still belongs to the recording (the GPMF track can run
    # past the video track — measured at up to +0.934 s on GoPro's own sample clips), so clamp it
    # into the end cell instead of dropping it out of the counts.
    idx = np.clip((t / cell).astype(np.int64), 0, ncell - 1)
    n_arr += np.bincount(idx, minlength=ncell).astype(np.int32)
    drop_arr += np.bincount(idx, weights=rej.astype(float), minlength=ncell).astype(np.int32)

    known = np.isfinite(d) & (d > 0)
    reports = bool(known.any())
    keep = ~rej & known
    if keep.any():
        # The worst DOP among the KEPT fixes of each cell: `np.maximum.at` over a -inf seed, then
        # back to NaN where no kept fix landed. Seeding with NaN instead PROPAGATES — NaN wins every
        # `maximum`, so the whole array comes back NaN, and it does it silently (measured: the first
        # cut of this measurement reported "0 cells above DOP 2" on a recording where 61.6 % of the
        # fixes are).
        seeded = np.full(ncell, -np.inf)
        np.maximum.at(seeded, idx[keep], d[keep])
        dop_arr = np.where(np.isfinite(seeded), seeded, np.nan)

    covered = n_arr > 0
    if not reports:
        cls[covered] = UNREPORTED
        return QualityTimeline(cell_s=cell, cls=cls, n=n_arr, dropped=drop_arr, dop=dop_arr,
                               reports_quality=False)
    cls[covered] = GOOD
    # Worst-wins, applied in worsening order so the later rule overwrites the earlier one.
    cls[covered & (dop_arr > DOP_GOOD_MAX)] = MODERATE
    cls[covered & (drop_arr > 0) & (drop_arr < n_arr)] = MODERATE
    cls[covered & (drop_arr >= n_arr)] = POOR
    return QualityTimeline(cell_s=cell, cls=cls, n=n_arr, dropped=drop_arr, dop=dop_arr,
                           reports_quality=True)


# ======================================================== the QUALITY-MARKER VOCABULARY
# Pacer has always marked a number it cannot fully stand behind. It did it in a HOUSE style, one
# mark per surface, each defined where that surface lives: `theme.ESTIMATED_MARK` = "(est)", the
# muted+italic provisional demotion (`theme.apply_provisional_style`), `lap_table.DROPOUT_MARK` =
# "⚠", `lap_table.EXCLUDED_MARK` = "⊘". Every one of them is measured into the shipped face and
# legended on the surface that paints it. Nothing below replaces any of them.
#
# What the house style could not do is travel. The UK Government Analysis Function publishes a
# STANDARD set of shorthand symbols for exactly this job ("Symbols in tables"), designed to be
# read by a screen reader and decoded from a key: [c] confidential · [e] estimated · [b] break in
# series · [f] forecast · [p] provisional · [r] revised · [u] low reliability · [x] not available ·
# [z] not applicable. Its guidance explicitly warns AGAINST `*`, `†`, `.` and `:`, which are hard
# to see and which screen readers handle badly — pacer uses none of those four, so adopting the
# standard costs it nothing it was relying on.
#
# ── WHERE THE STANDARD IS ADOPTED, AND WHERE IT IS NOT ────────────────────────────────────────
# The decision is PER SURFACE FAMILY before it is per marker, because the standard is a convention
# for a TABLE WITH A KEY UNDER IT, and pacer has two kinds of surface:
#
#   * LIVE, IN-APP. A cell has hover, colour, weight and a legend on the glyph itself. A one-letter
#     code there is strictly worse than the mark it would replace: "(est)" is a word and decodes
#     itself, "[e]" needs a key that a table cell has nowhere to put. The in-app marks STAY. This
#     is not conservatism — #189/#237 and tests/test_glyph_vocabulary.py spent real measurement
#     getting ⚠, ⊘ and ▲ into the app's own face at the right size; swapping them for letters
#     would throw that away and buy nothing a tooltip does not already give.
#   * LEAVING THE APP. laps.csv and the HTML report are tables with no hover, read by a person in
#     a spreadsheet or by a script. They are the standard's own design target, and they are where
#     pacer's disclosures have repeatedly been found thin (§5.4). The codes are adopted THERE.
#   * BURNED INTO A PICTURE. The overlay export (studio/export_video.py) is a THIRD family and it
#     was named as the one genuine leaving-the-app surface the paragraph above does not cover. It
#     takes NO codes at all — see the block below for the whole argument.
#
# Per marker, then — including the ones that do not fit, because a vocabulary forced onto the last
# two cases is worse than the house style:
#
#   [e] estimated       ADOPTED (exports). The media-clock fallback: an older GoPro without GPS9,
#                       so the times are estimated from the video clock. In-app this stays
#                       `theme.ESTIMATED_MARK`, which also covers the inferred CHANNELS (grip, the
#                       brake/throttle band) that never reach a lap row.
#   [p] provisional     ADOPTED (exports). The start/finish line was auto-fitted and not confirmed,
#                       so every time is measured from an arbitrary point and a drag WILL revise
#                       it — which is precisely what the standard means by provisional. laps.csv
#                       carried no per-row marker for this at all before; the app's own word for
#                       it is already "Provisional timing".
#   [u] low reliability ADOPTED (exports). A GPS dropout in the lap or at its line (the ⚠ rule),
#                       or a recording whose quality gate rejected a concerning share of fixes. It is
#                       deliberately NOT extended to a lap whose `QualityTimeline` class is merely
#                       below GOOD, and that refusal is measured rather than cautious: on the D24
#                       0060 pair 17 of the 38 clean laps contain a second outside the GNSS good
#                       band, so that rule would mark 45 % of the rows of a recording the app
#                       itself reports as clean (0 rejected fixes, no dropout, not degraded). The
#                       card states that count as a fact and the strip shows where; no in-app
#                       surface DEMOTES those laps, and an export must not invent a demotion the
#                       app does not make. The codes follow the app's verdicts; they do not add to
#                       them.
#   [b] break in series ADOPTED (exports + the Stats DATA TRUST card) — and NEW. See
#                       `break_in_series`: pacer has two genuine instances and had no name for
#                       either.
#   [x] not available   NOT ADOPTED. The app already prints `_signal.DASH` (an em-dash) for a value
#                       it does not have, from one source, on every surface including the exports —
#                       and the em-dash is not one of the four characters the guidance warns about.
#                       A second spelling of a thing that already has one is drift, not a standard.
#   [z] not applicable  NOT ADOPTED, same reason and one more: pacer's rule is None-not-zero, and a
#                       statistic that does not apply is OMITTED (the row, the tile, the group), not
#                       printed as a blank with a code. No surface needs to tell [x] from [z].
#   [r] revised         NOT ADOPTED, and this is the closest call. Dragging the start/finish line
#                       DOES revise every lap time and re-cut the corner partition. But [r] marks a
#                       figure in a series a reader may hold an earlier copy of, and pacer publishes
#                       no series — each export is a fresh document of the session as it stands. A
#                       code that fired on every number after a drag the user just performed is
#                       noise, and the honest disclosure for that case is [p], which is already on.
#   [f] forecast        NOT APPLICABLE. Nothing here predicts a future value. The ideal lap is the
#                       nearest thing and it is emphatically NOT a forecast — it is an order
#                       statistic over laps already driven (corner_model.IdealSample), and marking
#                       it [f] would be exactly the overclaim that class exists to prevent.
#   [c] confidential    NOT APPLICABLE. A local single-user tool suppresses nothing for disclosure
#                       control.
#
# ── THE ONE HOUSE MARK WITH NO STANDARD EQUIVALENT ───────────────────────────────────────────
# ⊘ EXCLUDED — a substantial lap the median-distance band left OUT of the times, bests and
# coaching. The two nearest codes are [x] (not available) and [z] (not applicable) and the lap is
# NEITHER: it was measured, its time exists, the app shows it in the strip. It is simply not IN
# the statistics. There is no standard symbol for "measured, shown, and deliberately not counted",
# so ⊘ and its sentence stay, and the exports state the count and each lap's reason in words
# (laps.csv in a trailer row, never a lap row; the report as a muted row). Naming this is the point of the table above: the
# standard covers four of pacer's five quality conditions, and forcing the fifth would have made
# the vocabulary less true, not more standard.
#
# ★ (session best) and ◆ (the CORNERS priority mark) are NOT quality markers and are deliberately absent here —
# #237 separated the priority glyph from the trust glyph precisely so the two vocabularies could
# not be read as one.
# ── THE THIRD FAMILY: A FRAME OF VIDEO, WHICH TAKES NO CODES ─────────────────────────────────
# The burned-in overlay export is the most public artifact pacer produces and the least able to
# caveat itself: it lands in a group chat and on a feed, it is watched by people who have never
# seen the app, and unlike a CSV or a report it has NO KEY, no hover, and no margin to put one in.
# Every argument for adopting the standard above runs the other way here. `[p]` in the corner of a
# video is a letter in a box that the viewer cannot decode and the file cannot explain — strictly
# worse than the plain word, which decodes itself and costs the same ink. So: NO CODES ON A FRAME.
# The four letters stay where a key can follow them.
#
# WHAT DOES GO ON THE FRAME IS THE SHARE CARD'S RULE, because the card is this family's nearest
# sibling — a public, keyless, hover-less image. `share_card.card_data` refuses to render at all on
# PROVISIONAL timing and burns the word "estimated timing" when the clock is degraded. The overlay
# already inherits half of that (app.py warns before a provisional render) and burned NOTHING; the
# warning dialog even named the gap in as many words — "that estimate gets burned into the video,
# with nothing in the frame to say so".
#
# IT STILL DOES NOT BLOCK, and that asymmetry is a decision the app already made and wrote down
# (export_controller.sync_menu): "a provisional clip is still useful to the driver reviewing their
# own footage, an unverified brag card never is". The card's ENTIRE content is a lap time offered
# as an achievement; the clip's content is the driving, with a clock laid over it. Blocking the
# export would withhold a person's own footage over a caveat about one element of the overlay, and
# it would take the overlay-only (alpha) render — which exists to be re-cut in an NLE — with it.
# What the frame must not be is SILENT, which is what this fixes.
#
# PER CONDITION, and only the ones that qualify something the frame actually shows:
#   PROVISIONAL   the clock and the Δ are measured from a line nobody confirmed. On the frame.
#   ESTIMATED     the clock came from the video clock (an older camera, no GPS9). On the frame.
#   GPS LOW       the fixes the speed number, the map dot and the times are made of were rejected
#                 in a concerning share. On the frame.
#   [b] break in series   REFUSED. A break is a fact about a SERIES — times either side of a gap
#                 not being on the same footing — and one clip is one window of one recording, not
#                 a series a viewer can compare across. The exports that ARE series keep it.
#   the per-lap ⚠ (`lap_warnings`: a GPS dropout, off the line, timed across a missing chapter)
#                 ON A FULL-SESSION CLIP: REFUSED. It is a fact about one lap, and the SESSION
#                 scope renders many laps in one clip — so it would have to raise and drop a mark
#                 mid-clip, which reads as a rendering fault rather than a disclosure. The stamp
#                 is session-scoped, exactly like `session_marks` and like the pill budget that is
#                 resolved once per export. That clip only draws a ⚠ lap's Δ NEUTRAL while the lap
#                 is on screen (`not_counted_ids`): a green "−0.73" would say it beat a best it
#                 is kept out of.
#   the per-lap ⚠ ON A ONE-LAP CLIP (a lap, the best lap, each file of All laps) AND ON EACH
#                 PANE OF A LAP-VS-LAP COMPARE: CARRIED, as `FRAME_NOT_COUNTED` beside the lap's
#                 name, with the Δ figure and bar neutral. Here the reason above does not hold:
#                 the clip's whole subject is that one lap, so the tag is on every frame or none,
#                 never raised mid-clip — and without it the most public artefact burned a cut
#                 lap as "Δbest −0.73" in green, faster than a best it can never be (discovery
#                 11). A corner-pass clip burns no lap clock and no lap Δ, so it carries neither.
#
# THE WORDS ARE THE APP'S OWN. "ESTIMATED" and "GPS LOW" are literally the lap panel's data-quality
# chip (central_view._refresh_quality_badge — whose third word, "NO GPS", has no stamp here because
# a recording with no fix has no lap time to qualify), and "provisional" is what the map banner,
# the export dialog and `[p]`'s own meaning already call it — so a driver who has seen the app reads the same
# vocabulary on the clip, and a viewer who has not gets a whole word. These strings are NOT
# ASCII-bound the way `MARK_MEANING` is (nothing here reaches laps.csv); the em dash is the app's
# own clause separator and the export already burns one (`export_video._PENDING_TIME`).
STAMP_PROVISIONAL = "PROVISIONAL — lap timing from a start/finish line that was never confirmed"
STAMP_ESTIMATED = "ESTIMATED — lap timing from the video clock, not GPS"
STAMP_LOW_GPS = "GPS LOW — {pct}% of fixes rejected; speed and position less accurate"
STAMP_LINE_GPS = "GPS LOW — {where}; lap times uncertain"   # TimingQuality.line_clause()


def burned_timing_stamp(session) -> list[str]:
    """The honesty lines a burned-in overlay carries, worst-footing first; [] for a clean session.

    LINES, not one string, because the frame's constraint is WIDTH and a video is re-cropped by
    every feed it passes through. Stacked under the lap strip each line stays inside the top-left
    corner the composition already owns; joined into one they would run across the picture and be
    the first thing a 9:16 crop cut in half.

    Session-scoped and duck-typed like `session_marks`, whose conditions these are minus the break
    in series (see the block above for why a clip is not a series)."""
    quality = getattr(session, "timing_quality", None)
    out: list[str] = []
    if not getattr(session, "timing_verified", True):
        out.append(STAMP_PROVISIONAL)
    if quality is not None:
        if getattr(quality, "media_clock", False):
            out.append(STAMP_ESTIMATED)
        if getattr(quality, "low_gps_quality", False):
            out.append(STAMP_LINE_GPS.format(where=quality.line_clause())
                       if getattr(quality, "low_by_lap_vote", False)
                       else STAMP_LOW_GPS.format(pct=quality.dropped_pct()))
    return out


MARK_ESTIMATED = "[e]"
MARK_PROVISIONAL = "[p]"
MARK_LOW_RELIABILITY = "[u]"
MARK_BREAK_IN_SERIES = "[b]"

#: Canonical order, worst-footing first, so a row's codes read the same way every time.
MARK_ORDER = (MARK_PROVISIONAL, MARK_ESTIMATED, MARK_BREAK_IN_SERIES, MARK_LOW_RELIABILITY)

#: What each adopted code means, in pacer's terms rather than the standard's generic gloss. This
#: is what `mark_key` renders into the export's own legend, so a file that carries a code always
#: carries its decode.
#:
#: PURE ASCII, AND THAT IS A CONSTRAINT RATHER THAN A STYLE. These strings reach laps.csv, which
#: has been pure ASCII for its whole life and is pinned that way by
#: tests/test_export_disclosures.py::test_csv_trailer_stays_ascii — the same reason the ideal's
#: trailer row carries `sentence()` and not the middle-dotted `caption()`. So the clause separator
#: is a colon, not the em-dash the app's prose uses. ONE string for both exports rather than a
#: typographic twin that can drift from it.
MARK_MEANING = {
    MARK_PROVISIONAL: ("provisional: the start/finish line was auto-fitted and not confirmed, so "
                       "this time is measured from an arbitrary point and will change if it moves"),
    # The app's media-clock warning in ASCII: the one bound, hedged, and no "runs fast" (the
    # clocks' rates agree to ~27 ppm; see MEDIA_CLOCK_LAP_ERROR).
    MARK_ESTIMATED: ("estimated: timing came from the video clock (an older camera with no GPS9), "
                     f"so a lap may read {MEDIA_CLOCK_LAP_ERROR} off; not yet checked against "
                     "official timing on such a camera"),
    MARK_BREAK_IN_SERIES: ("break in series: the recording is not continuous, so times either "
                           "side of the break are not on the same footing"),
    MARK_LOW_RELIABILITY: ("low reliability: a GPS dropout in this lap or at its line, or a "
                           "recording whose quality gate rejected a concerning share of fixes "
                           "or most of whose laps have such a dropout"),
}


def break_in_series(session) -> str | None:
    """WHY this recording is not one continuous series, or None when it is — the [b] condition.

    Pacer has two genuine instances, both already detected and neither previously NAMED as a break:

      * a SKIPPED chapter (`Session.skipped_chapters`) — a file in the middle of a recording that
        is not readable video is left out and the rest is analysed. The chapter map is then built
        from the chapters that loaded, with cumulative offsets, so the global time axis closes
        over the hole: laps after it are not continuous with laps before it.
      * a DESYNCED chapter (`ChapterMap.desynced_chapters`) — a non-last chapter whose GPMF track
        does not match its video track by more than a payload. The module that detects it says it
        plainly: "everything after it in the recording is telemetry the picture no longer matches."

    A plain chapter SEAM is deliberately NOT one, and that is a measured refusal rather than an
    omission. load.py's own measurement: a seam does not break a GPS9 run (its delta is an ordinary
    0.100 s) and the axis steps by −0.000127 s across one. Marking every chaptered recording [b]
    would fire on both D24 recordings, on every multi-chapter session anyone records, and would
    mean nothing — the exact failure the [x]/[z] rows above are rejected for.

    Duck-typed and getattr-guarded throughout, like every other export-facing read: a Session
    double that models neither field is a recording with no break, never a crash. The sentence is
    ASCII for the same reason `MARK_MEANING` is: it reaches laps.csv."""
    parts = break_in_series_parts(session)
    return parts[0] + parts[1] if parts else None


def _skips(session: Any) -> tuple[list[str], dict, list[str]]:
    """(skipped chapters, their `SKIP_*` reasons, the chapters the load chained) off `session`,
    getattr-guarded like every export-facing read: a stand-in has none of them."""
    skipped = list(getattr(session, "skipped_chapters", None) or [])
    reasons = getattr(session, "skip_reasons", None)
    try:
        loaded = [c.path for c in getattr(getattr(session, "chapters", None), "chapters", None)
                  or []]
    except (AttributeError, TypeError):
        loaded = []
    return skipped, reasons if isinstance(reasons, dict) else {}, loaded


def _split_skips(session: Any) -> tuple[list[str], list[str], dict, list[str]]:
    """(the skips that break the series — between two loaded chapters, or unplaceable — , the ones
    at either END, reasons, loaded). Only a chapter skipped BETWEEN two that loaded closes the clock
    over a gap; one at either end leaves the laps continuous — the recording starts later or ends
    earlier (wave 42: a camera that dies mid-outing leaves a truncated LAST chapter) — so it is no
    break, though it is still said (`unread_end_parts`). A skip the chain cannot place keeps the
    words this row always had for it."""
    skipped, reasons, loaded = _skips(session)
    ends = {p for p, at in chapters.skip_places(skipped, loaded).items()
            if at != chapters.PLACE_GAP}
    return [p for p in skipped if p not in ends], [p for p in skipped if p in ends], reasons, loaded


def unread_line(session: Any) -> str | None:
    """THE recording's extent caveat — every chapter its load skipped, which and where, in the one
    sentence `chapters.unread_sentence` builds — or None when it skipped none. Read by every
    written surface that states what the recording covers (the session report's header, the copied
    stats summary), so a chapter that could not be read is never left out of what is saved."""
    skipped, reasons, loaded = _skips(session)
    return chapters.unread_sentence(skipped, reasons=reasons, loaded=loaded)


def unread_end_parts(session: Any) -> tuple[str, str] | None:
    """The DATA TRUST row's (count, rest) for chapters skipped at either END of the recording —
    not a break in the series, but the recording's extent: "1 chapter" + " could not be read and
    was left out (chapter 3, …), so the recording ends at chapter 2 and its last minutes are
    missing". None when there is none."""
    _breaks, ends, reasons, loaded = _split_skips(session)
    return chapters.unread_parts(ends, reasons=reasons, loaded=loaded)


def break_in_series_parts(session: Any) -> tuple[str, str] | None:
    """`break_in_series` as (its opening COUNT, the rest) — "1 chapter" + " could not be read …" —
    for the DATA TRUST card, which sets a ⚠ row's opening count apart. Joined, it is the sentence.
    A skipped chapter's words are `chapters.unread_parts`'s, so they say which and where."""
    skipped, _ends, reasons, loaded = _split_skips(session)
    chapter_map = getattr(session, "chapters", None)
    ask: Callable[[], Iterable[object]] | None = getattr(chapter_map, "desynced_chapters", None)
    try:
        desynced = list(ask()) if callable(ask) else []
    except Exception:  # noqa: BLE001 — a stand-in chapter object must never fail an export
        desynced = []
    bits = []
    unread = chapters.unread_parts(skipped, reasons=reasons, loaded=loaded)
    if unread:
        bits.append(unread)
    if desynced:
        n = len(desynced)
        bits.append((f"{n} chapter{'' if n == 1 else 's'}",
                     f" carr{'ies' if n == 1 else 'y'} more or less telemetry than video, so the "
                     "timing after it stops matching the picture"))
    if not bits:
        return None
    return bits[0][0], bits[0][1] + "".join(f"; {c}{r}" for c, r in bits[1:])


def session_marks(session) -> list[str]:
    """The quality codes that apply to EVERY row of an export of this session, in `MARK_ORDER`.

    The split between this and `lap_marks` is the split the app already makes: `timing_verified`
    and `timing_quality` are one verdict for the whole recording, a GPS dropout is a fact about
    one lap. Keeping them apart is what lets an export state a session-wide caveat once, in its
    key, and still mark the individual laps that carry something the others do not."""
    out = []
    if not getattr(session, "timing_verified", True):
        out.append(MARK_PROVISIONAL)
    quality = getattr(session, "timing_quality", None)
    if quality is not None:
        # The [e] / [u] split is the app's own, not a new one: TimingQuality.detail() already
        # reserves the "estimated"/"video clock" wording for the media-clock fallback and gives a
        # true-clock recording with rejected fixes the low-reliability wording instead.
        if getattr(quality, "media_clock", False):
            out.append(MARK_ESTIMATED)
        if getattr(quality, "low_gps_quality", False):
            out.append(MARK_LOW_RELIABILITY)
    if break_in_series(session):
        out.append(MARK_BREAK_IN_SERIES)
    return [m for m in MARK_ORDER if m in out]


def lap_warnings(session) -> dict[int, str | None]:
    """The ⚠ set with each lap's reason (`Session.lap_warnings`): None for a GPS dropout, the
    off-line sentence for a lap that left the line the other laps drive, and the missing-chapter
    sentence for a lap timed across one (`gap_lap_ids` tells it from off-line). A lighter double with
    only `dropout_lap_ids` reads as dropouts alone; one with neither has no ⚠ lap."""
    ask: Callable[[], dict[int, str | None]] | None = getattr(session, "lap_warnings", None)
    if callable(ask):
        return dict(ask())
    drop: Callable[[], Iterable[int]] | None = getattr(session, "dropout_lap_ids", None)
    return {i: None for i in (drop() if callable(drop) else ())}


def gap_lap_ids(session) -> set[int]:
    """The laps of the ⚠ set timed across a missing chapter (`Session.chapter_gap_notes`) — the
    ones whose `lap_warnings` sentence is about the clock, not the line, so a surface that counts
    "off the line" laps by their sentence leaves these out and names them as what they are. A
    double without the accessor has none."""
    ask: Callable[[], dict[int, str]] | None = getattr(session, "chapter_gap_notes", None)
    return set(ask()) if callable(ask) else set()


# THE ⚠ REASON KINDS, and every way a surface words them — one table, so the race card, the export
# ghost, Quickest passes, the Stats page and the status line cannot word a lap's reason three
# ways (or call a lap timed across a missing chapter "off the line").
WARN_DROPOUT = "dropout"
WARN_OFF_LINE = "off line"
WARN_CHAPTER_GAP = "chapter gap"
#: kind → the reason after a ⚠: "lap 10 (⚠ left the line the other laps drive)".
WARN_REASON = {WARN_DROPOUT: "GPS dropout",
               WARN_OFF_LINE: "left the line the other laps drive",
               WARN_CHAPTER_GAP: "timed across a missing chapter"}
#: kind → (one lap, several laps) in a count: "1 GPS dropout (L6)", "2 off the line (L3, L9)".
WARN_COUNTED = {WARN_DROPOUT: ("GPS dropout", "GPS dropouts"),
                WARN_OFF_LINE: ("off the line", "off the line"),
                WARN_CHAPTER_GAP: ("timed across a missing chapter",
                                   "timed across a missing chapter")}
#: kind → the compound adjective before "lap": "1 ⚠ off-the-line lap".
WARN_ADJECTIVE = {WARN_DROPOUT: "GPS-dropout", WARN_OFF_LINE: "off-the-line",
                  WARN_CHAPTER_GAP: "missing-chapter"}
#: What a CLEAN lap is — the complement of the ⚠ set (`Session.lap_out_of_bests`), for the copy
#: that defines the laps a number runs over.
CLEAN_LAP_TERMS = "no GPS dropout, not off the line, not timed across a missing chapter"


def lap_warning_kinds(session) -> dict[int, str]:
    """``{lap_id: kind}`` over the ⚠ set (`lap_warnings`): `WARN_CHAPTER_GAP` for a lap timed
    across a missing chapter (its sentence wins in `Session.lap_warnings`), `WARN_DROPOUT` for a
    GPS dropout, `WARN_OFF_LINE` for a lap that left the line."""
    gaps = gap_lap_ids(session)
    return {i: (WARN_CHAPTER_GAP if i in gaps else WARN_DROPOUT if why is None else WARN_OFF_LINE)
            for i, why in lap_warnings(session).items()}


#: What the ⚠ set IS on every artefact that names it (the export dialogs, the report's key): kept
#: out of the bests.
NOT_COUNTED = "not counted in your bests"
#: The tag a ONE-LAP clip (and a compare pane) burns beside a ⚠ lap's name (the block above).
FRAME_NOT_COUNTED = "⚠ not counted"


def not_counted_ids(session) -> frozenset[int]:
    """The ⚠ set (`lap_warnings`) as ids — the laps no surface may colour as a gain or a loss
    (`gap_is_neutral`), resolved once per export or refresh. Empty for a double with no accessor."""
    try:
        return frozenset(int(i) for i in lap_warnings(session))
    except Exception:  # noqa: BLE001 — a stand-in session must never fail an export
        return frozenset()


# A ⚠ LAP'S GAP IS NEVER A GAIN OR A LOSS, ON ANY SURFACE (cool/a-flagged-laps-gap-has-one-colour).
# The exports drew it neutral from #711 on — "a green −0.73 would say it beat a best it is kept out
# of" — while the app went on colouring the same lap's gap: on the six-lap dropout synthetic
# (`tests/_synthetic.write_dropout_gopro`, laps 3 and 4 ⚠) lap 4's hero read "Δbest +0.20 s ▼" in
# the loss colour and its Laps-table bar was the behind hue, beside a clip of it burning the
# figure white. One rule now, here where every side can import it (Qt-free): a gap measured ON a
# ⚠ lap, or AGAINST one (a compare pane on a ⚠ lap), prints its number and sign unchanged, in the
# neutral colour and without its ▲/▼ — a direction arrow beside a neutral number would claim what
# the colour disclaims, the rule the level gap already follows. Only the colour and the arrow:
# the number is the lap's real reading and stays.
#: Why such a gap is not coloured, in the one wording every hover that explains it uses (the hero,
#: the compare seam, the Laps table's Δbest header).
FLAGGED_GAP_WHY = f"A ⚠ lap is {NOT_COUNTED}, so its gap stays neutral: never a gain or a loss."


def gap_is_neutral(lap_id, not_counted) -> bool:
    """Whether a gap measured on `lap_id` must read neutral (no gain/loss colour, no ▲/▼): it is a
    ⚠ lap (`not_counted`, the `not_counted_ids` set). THE one rule; every surface that colours a
    lap's gap to the best or to a reference asks it, the app and the exports alike."""
    return lap_id is not None and lap_id in not_counted


def not_counted_ids_now(session) -> frozenset[int]:
    """`not_counted_ids` for a per-tick readout (the hero, the compare seam and badges): memoized
    against the `valid_lap_ids` list it was computed from, held by identity as Session's own ⚠
    memos are (`off_line_metres`), so a re-segment, which replaces that list, recomputes it and a
    tick does not. A double without the list, or one that builds a new list per call, recomputes."""
    ask = getattr(session, "valid_lap_ids", None)
    key = ask() if callable(ask) else None
    memo = getattr(session, "_not_counted_memo", None)
    if key is not None and memo is not None and memo[0] is key:
        return memo[1]
    ids = not_counted_ids(session)
    if key is not None:
        try:
            session._not_counted_memo = (key, ids)
        except AttributeError:   # a slotted double: no memo, the answer is still right
            pass
    return ids


def not_counted_line(session, lap_id) -> str:
    """"⚠ left the line the other laps drive — not counted in your bests" for a ⚠ lap (the
    export dialogs' lap line), "" for any other: `WARN_REASON`'s words, then `NOT_COUNTED`."""
    kind = lap_warning_kinds(session).get(lap_id) if lap_id is not None else None
    return "" if kind is None else f"⚠ {WARN_REASON[kind]} — {NOT_COUNTED}"


def laps_by_kind(session) -> dict[str, list[int]]:
    """``{kind: [lap_id, …]}`` (sorted, every kind present, maybe empty) — the ⚠ set PARTITIONED by
    each lap's ONE reported kind (`lap_warning_kinds`). Every count of ⚠ laps by reason reads this,
    never `dropout_lap_ids`, so the parts add up to the ⚠ total: a lap timed across a missing
    chapter whose join also reads as a GPS gap is in `dropout_lap_ids` as well, and was counted
    twice ("2 with a GPS dropout · … · 1 across a missing chapter" over 3 ⚠ laps, DECISIONS §27)."""
    out: dict[str, list[int]] = {kind: [] for kind in WARN_REASON}
    for i, kind in sorted(lap_warning_kinds(session).items()):
        out[kind].append(i)
    return out


def lap_marks(session, lap_id, dropout_ids=None) -> list[str]:
    """Every quality code that applies to ONE lap row — the session-wide ones plus this lap's own.

    `dropout_ids` lets a writer looping over hundreds of rows fetch `dropout_lap_ids()` once;
    omitted, it is read per call. Returns [] for a lap with nothing to disclose, so the common
    case writes an empty cell exactly as the `flag` column already does."""
    ids = dropout_ids
    if ids is None:
        ask = getattr(session, "dropout_lap_ids", None)
        ids = ask() if callable(ask) else ()
    out = list(session_marks(session))
    if lap_id in ids and MARK_LOW_RELIABILITY not in out:
        out.append(MARK_LOW_RELIABILITY)
    return [m for m in MARK_ORDER if m in out]


def mark_key(codes) -> list[tuple[str, str]]:
    """`(code, meaning)` for the codes given, in `MARK_ORDER` — an export's KEY.

    A code with no key is the failure mode the standard exists to prevent, so every writer that
    can emit a code renders this beside the table it emitted them into. Returns only the codes
    actually present: a legend listing four marks on a file that carries none teaches the reader
    that the marks are decoration."""
    present = set(codes)
    return [(m, MARK_MEANING[m]) for m in MARK_ORDER if m in present]
