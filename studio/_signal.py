"""Pure-numpy signal/clean helpers shared by the session pipeline and the g-meter.

PACER-FREE BY CONTRACT. The studio architecture rule is that only session.py, load.py,
tracks.py, and ingest.py touch the `pacer` bindings; this module is numpy-only so the boxcar
smoother, the gap/quality cleaners, the real-lap band filter, and the `fmt_time` lap-time
formatter can be shared without dragging a pacer (or Qt) import anywhere. Every function here
is a behaviour-identical extraction of code that previously lived inline in session.py /
gmeter.py — names and signatures match the originals so call sites are unchanged.
"""
from __future__ import annotations

import logging
import math
from typing import TYPE_CHECKING

import numpy as np

_log = logging.getLogger(__name__)

if TYPE_CHECKING:
    from collections.abc import Collection, Mapping, Sequence
    from typing import Protocol

    class _LapColumns(Protocol):
        """What the stop test reads off `laps.lap_columns(i)`: pacer's LapArrays or a test
        double. This module stays pacer-free, so it names the shape, not the type."""

        times: Sequence[float]
        full_speed: Sequence[float]

# --- GPS denoising (originally derived from the upstream interpolation/noise notebooks) ---
SMOOTH_WINDOW = 13  # boxcar width in samples; 1 disables smoothing
SMOOTH_GAP_S = 1.0  # s — a jump larger than ~10x the 10 Hz period starts a new smoothing run
# THE BOXCAR COUNTS FIXES, NOT SECONDS, and a lap is timed where the smoothed trace crosses the line.
# Take one fix out near the line (the gate rejects a 2D fix, the cleaner a teleport: a 0.2 s step,
# far under SMOOTH_GAP_S and the 0.35 s dropout ⚠) and every window that spans the hole reaches one
# fix further on one side: its time centre moves up to 6/13 of a period (~46 ms) off its own fix's.
# Within reach of a run's EDGE (a gap over SMOOTH_GAP_S) the window is all one side, up to 0.3 s off.
# The crossing moved with them: on a 10-lap synthetic matrix (5 seeds, 10 and 18 Hz, against the
# generator's true crossings) a lap read up to 84 ms off its clean-trace time with 1-10 % of fixes
# rejected at random, and up to 305 ms beside a hole near its line. So the load-time smoother is
# TIME-AWARE (`_smooth_timed`): a fix whose window holds a hole, or is cut by an interior run edge,
# takes the value of a straight line fitted through the fixes within half a window of it IN TIME,
# read at its own time; every other fix keeps the boxcar's value to the bit, so a recording with no
# missing fix loads exactly as before (held by tests/test_load_internals.py). Over the same matrix
# that keeps every lap within 4.1 ms of its clean-trace time at 1-10 % rejected, and beside a hole
# of up to 1.5 s within 4.5 ms unless the hole is AT the line (below), at native noise.
# A step has a fix missing inside it when it is nearer two median fix periods than one: halfway, so
# a step's clock jitter never reads as a hole and one missing fix always does.
MISSING_FIX_PERIODS = 1.5
# How far a crossing feels the trace's own first or last fix: it is interpolated between two fixes,
# and each is the mean of SMOOTH_WINDOW // 2 fixes either side of it — so an end up to one more
# period away is inside. The trace's two ends keep the boxcar's one-sided average (the line fit has
# nothing on their far side to fit), so a lap with a crossing that close wears the GPS-dropout ⚠
# (`Session.lap_dropout_kinds`): measured up to +284 ms at 0.35 s, exact from 0.8 s.
SMOOTH_REACH_FIXES = SMOOTH_WINDOW // 2 + 1
# WHAT THE LINE FIT CANNOT CLOSE: a hole AT the line. With two or more fixes missing in a row (a step
# of LINE_HOLE_PERIODS median periods: halfway between two and three, as MISSING_FIX_PERIODS is
# between one and two) within LINE_HOLE_REACH_FIXES periods of a crossing, the fixes the crossing is
# interpolated between are fitted from one side, and their noise grows: on the matrix such laps
# read up to 21 ms off at native noise, 48 ms at 3x and 111 ms at 6x. That lap wears the ⚠ too.
# Every other lap with any hole stays in the bests, within 4.5 ms of its clean time at native noise
# (14.5 ms at 3x, 28.2 ms at 6x: the fit's own noise), and the ⚠ costs 0 / 0 / 1 / 27 % of laps
# at 1 / 2 / 5 / 10 % rejected at random (it was 37 / 50 / 78 / 99 %) — 15 points of the 27 are
# interior gaps over 0.35 s, which wore it before anyway.
LINE_HOLE_PERIODS = 2.5
LINE_HOLE_REACH_FIXES = 3

# --- GPS quality gating (uses the GPS9 DOP / fix fields exposed by the C++ core) ---
MIN_FIX = 3  # GPS9 fix: 0=none, 2=2D, 3=3D. Require a 3D lock when the field is present.
MAX_DOP = 10.0  # GPS9 DOP: dilution of precision; >~10 is a poor-geometry fix. Generous.

# --- "real lap" band filter ---
MIN_LAP_TIME = 5.0  # s — laps shorter than this are partial/phantom, not real laps
MIN_LAP_SAMPLES = 20  # a real lap has at least this many GPS samples
LAP_BAND_LO, LAP_BAND_HI = 0.5, 1.6  # "real lap" = lap_time within [lo, hi] x median lap time
# A second, tighter band on lap DISTANCE. On a fixed circuit every real lap covers a
# near-constant distance (it's the same loop), so lap distance clusters far tighter than lap
# TIME — a real lap varies only by racing-line / GPS noise (~a few %), while a mis-segmented
# short/long lap (an extra/missed start-line crossing) is off by 10%+. That phantom can defeat
# the time band (a 0.87x-median lap sits inside [0.5, 1.6]) yet be crowned 'best', which then
# poisons best_lap_id / theoretical_best / the Δ-to-best baseline / the coaching Opportunities /
# the current-lap map. ±10% of the median lap distance comfortably keeps every real lap while
# rejecting such a phantom. Only applied when real per-lap distances are available (see
# `_band_lap_ids`); the time band is unchanged.
LAP_DIST_BAND_LO, LAP_DIST_BAND_HI = 0.90, 1.10

# --- A LAP THAT STOPPED IS NOT A SLOW LAP -------------------------------------------------------
# The time band above is wide on purpose (it has to fit any track length from one median), and
# WIDE IS THE WHOLE PROBLEM at its top end: 1.6x a ~69 s kart lap is ~110 s, so a lap carrying a
# stop of up to **41.5 s** (measured: 41.53 s on the D24 0060 pair, 41.73 s on 0062) reads "valid
# and clean" and flows into the median, the best lap, the ideal lap, pace σ and every stint.
#
# TIGHTENING THE BAND IS NOT THE FIX, AND THE OWNER'S OWN RECORDINGS SAY SO. Sweeping LAP_BAND_HI
# down over both fixtures: 1.15 and above keeps all 38 / 65 laps, and **1.10 drops laps 20 and 37
# of 0060** — real laps at 1.110x and 1.114x the median, the ordinary slow laps of a session. (The
# two recordings disagree about how much room is needed, which is the point: 0062's 65 laps all sit
# under 1.047x and survive a bound of 1.05, so one fixture alone would have "proved" a tight band
# safe.) To bound a stop at even ~7 s you would need HI ~= 1.10, i.e. you would pay real laps for
# it. And the bound that costs nothing has no margin either: the slowest lap is 1.1144x, so 1.15
# clears it by 3.1 % — nothing, on a rule that has to hold for tracks nobody here has driven.
#
# So the stop is tested DIRECTLY, off the speed trace, because that is what it actually is: a
# stationary stretch, not a large total. A slow lap and a lap with a stop are different events and
# the band conflated them. The two numbers, both measured rather than chosen:
#
#   * STOPPED_KMH — the SLOWEST single GPS fix on any valid lap is 13.644 km/h (0060) and
#     25.344 km/h (0062); the median lap's own minimum is 27.1 and 31.5 km/h. 10 km/h sits 36 %
#     below the slowest real fix on either recording. It is deliberately NOT driving.MOVING_KMH
#     (14.4) — a real apex on 0060 dips under that for 0.101 s, so that constant means "not
#     accelerating meaningfully", not "stopped".
#   * MAX_STOPPED_S — the longest CONTIGUOUS stretch below 10 km/h anywhere in the 103 valid laps
#     of both recordings is **0.000 s**. Below 20 km/h it is 0.6 s, below 25 km/h 3.7 s. So 3 s
#     under 10 km/h cannot happen while racing (it is 8 m of travel), and on real data this rule
#     excludes NOTHING: the valid set, the golden fingerprint and every derived statistic are
#     unmoved. It is a guard against an absurdity, not a filter with an opinion.
#
# A lap it does reject is SUBSTANTIAL, so it surfaces in the ⊘ EXCLUDED strip via
# `_banded_out_lap_ids` — shown and explained, never silently dropped.
STOPPED_KMH = 10.0    # km/h; below this the kart is not running the lap, it is stopped/crawling
MAX_STOPPED_S = 3.0   # s; a contiguous stretch this long inside a lap means the lap contains a STOP

# --- A LAP ENDS WHERE IT STARTED, GOING THE SAME WAY ------------------------------------------------
# A start/finish line long enough to reach a SECOND stretch of track (a hairpin's return, a parallel
# straight) cuts every pass in two: each "lap" runs from one stretch to the other. Both bands above
# centre on the MEDIAN piece, so when the pieces are the majority they are what gets counted — which
# is how Sandown chapter 3 opened alone counts a 23.2 s / 320 m piece of a 740 m circuit as its one
# lap (T13 / #322 found it; its closing report handed this check off). A real lap is a closed loop:
# its finish crossing is on the same stretch as its start crossing, and it is travelling the same
# way through it. A piece is not.
#
# ONE SIGNAL IS NOT ENOUGH, AND THE OWNER'S FOOTAGE SAYS SO. #322 measured the gap between a lap's
# first and last point at 0.0-4.2 m on real laps and 15.0-21.5 m on pieces, on the lines the loader
# places. L3 measured it again on all four recordings on this machine (D24 0060 + 0062, Sandown 0059,
# SD_30_08 0065, Sandown 3h 0064), every chapter alone and chained, on the loader's line, the owner's
# track-DB line, the saved sidecar line and a forced unknown-track heuristic, PLUS 60 perpendicular
# lines per configuration (20 places round the lap x 30/45/60 m: the lines a user can drag). That is
# 18,899 substantial real laps and 23,631 substantial pieces, each labelled by where its two ends fall
# along the lap (an odometer phase taken off the owner's own line, which uses neither quantity below):
#
#   * the GAP alone overlaps. On D24 a 30 m line in a corner leaves counted real laps ending 8.45 m
#     from where they started, while a 30 m line near a hairpin cuts 935 m pieces whose ends are
#     6.48 m apart. No gap threshold keeps every real lap and drops every piece.
#   * the TURN separates what the gap cannot. A piece between the two sides of a hairpin crosses the
#     line the other way at its finish: every piece whose ends are under 15 m apart turns by 139 deg
#     or more, and no real lap whose ends are under 15 m apart turns by more than 97.4 deg.
#   * the gap catches what the turn cannot: a piece that does NOT turn round (a third stretch crossed
#     the same way) has its ends at least 21.6 m apart.
#
# So a lap is OPEN when its ends are more than MAX_LAP_GAP_M apart OR its direction of travel turns by
# more than MAX_LAP_TURN_DEG between them; each threshold sits between the populations it splits
# (8.45 | 15 | 21.6 m; 97.4 | 120 | 139 deg). Over the whole sweep it counts none of the 23,631 pieces
# and calls three real laps open — 86.6-200.3 s laps, 1.8-4.3x the median, which the time band
# excludes anyway. On the lines the loader places by itself, real laps
# stay within 7.17 m and 9.1 deg. It runs BEFORE the median bands, because a piece is not a lap and
# must not set the centre they band against: on the same lines that recovers 466 real laps the old
# rule lost behind a median piece. An open lap is excluded and SHOWN (⊘, with its reason).
#
# WHAT IT CANNOT TELL APART: a kart that crosses the line more than MAX_LAP_GAP_M wide of where it
# crossed a lap earlier, travelling the same way, looks exactly like a piece between two stretches
# that far apart — so both laps either side of such a pass read open. No counted lap on the owner's
# footage comes within 6.5 m of that. And a piece between two stretches run the SAME way less than
# 15 m apart would still be counted; the closest pair on the owner's layouts is 21.6 m.
MAX_LAP_GAP_M = 15.0      # m between a lap's start crossing and its finish crossing
MAX_LAP_TURN_DEG = 120.0  # deg between the direction of travel through those two crossings

# Why a substantial lap was left out — the reason each ⊘ surface names. Checked in this order, so a
# lap carries the first one it fails.
EXCLUDED_OPEN = "open"        # it does not end where it started (MAX_LAP_GAP_M / MAX_LAP_TURN_DEG)
EXCLUDED_BAND = "band"        # its time or distance is off the session median
EXCLUDED_STOPPED = "stopped"  # the kart stood still inside it (MAX_STOPPED_S)
#: The phrase a COUNT of each reason takes, as (one, several): "1 doesn't end where it started",
#: "2 don't end where they started", "3 off the session median".
EXCLUSION_PHRASE = {
    EXCLUDED_OPEN: ("doesn't end where it started", "don't end where they started"),
    EXCLUDED_BAND: ("off the session median", "off the session median"),
    EXCLUDED_STOPPED: ("with a stop", "with a stop"),
}

# --- longitudinal g from the speed trace (shared by driving channels + the g-meter dial) ---
G = 9.80665  # m/s^2 (standard gravity)
MAX_LONG_G = 2.0  # clip d|v|/dt spikes: a GPS glitch can't manufacture a real brake


# --- display conventions shared by the Qt views and the Qt-free export writers ---
#: The "no signal" value — an em-dash, never a fake 0. `widgets.DASH` re-exports it for the views;
#: it lives here so the exported report/clipboard summary print the SAME mark for the same absent
#: accessor. `fmt_time` below already returns it for a non-finite input.
DASH = "—"

#: The decimals a sector split / corner time is PRINTED to, wherever one is marked as a session
#: best. A contract, not a formatting detail — see `is_best_at_print`, which compares at exactly
#: this resolution, so the number the reader sees and the number the mark is decided on are one.
PRINT_DECIMALS = 2

#: The decimals the Laps tab prints a lap's DISTANCE to, in metres. Whole metres: the odometer
#: reads short of the distance driven (`stats.ODOMETER_NOTE`), so a millimetre is a claim it cannot
#: back. Named because the exported report's Laps table prints the same cell (export_data).
DIST_DECIMALS = 0
#: The decimals the lap and corner tables print a SPEED to (entry, apex, exit), in either unit.
SPEED_DECIMALS = 1


def is_best_at_print(value, best, decimals: int = PRINT_DECIMALS) -> bool:
    """Does `value` read as the session best — at the resolution it is PRINTED to?

    THE ONE TIE RULE FOR THE ★, and it has to be one rule because three surfaces put the same
    mark on the same quantity. A time printed to two decimals cannot show a thousandth, so when
    two cells print the column's best, a mark on the one whose double happens to be a thousandth
    quicker draws a distinction the page cannot show — and GPS noise on a sector or corner time
    is far above a thousandth, so the measurement does not support it either. The Laps tab and
    the Corners page printed to the same two decimals and compared the raw doubles at 1e-9, so
    they marked a strict subset of the same cells.

    MEASURED on the owner's D24 recordings, the splits while a boundary still snapped to a fix
    (which made ties commoner). Sector splits, 0062 (65 valid laps): with five sector lines the
    Stats grid stars 18 cells and the Laps tab 13 — S4 prints 11.40 on laps 20, 42, 43, 46 and 51
    and only lap 51 (11.399) was starred; with three lines it is 8 against 6. Corner times, same
    recording: C1's best is 2.7478 and laps 34, 42 and 51 all print 2.75 with only 34 starred;
    C6's is 5.5595 with laps 44 and 53 both printing 5.56. On the 0060 pair the two rules agree
    at one, three and five lines — one recording alone would have "proved" the exact compare safe.

    `<=` and not `==` on purpose: everything that rounds to the printed best IS the printed best.
    A None or non-finite value on either side is never a best (a missing split is missing, and a
    dash cannot be the quickest anything)."""
    if value is None or best is None:
        return False
    v, b = float(value), float(best)
    if not (math.isfinite(v) and math.isfinite(b)):
        return False
    return round(v, decimals) <= round(b, decimals)


def fmt_time(seconds: float) -> str:
    """`m:ss.mmm` lap/split-time formatting (em-dash for a non-finite input). Lives here —
    the pacer-free numpy-helpers module — so the views (plots_view/lap_table/
    compare_controller) can format times without importing session.py, which would drag the
    compiled `pacer` module in transitively. Moved verbatim from session.py (which keeps a
    compatibility re-export).

    The minute carries: a time within half a millisecond under a minute printed "0:60.000"
    (59.9996 s; 599.9996 s printed "9:60.000"), because the seconds field rounds up to 60 AFTER
    the minute was split off. The carry is applied to the printed field rather than by rounding
    the input first, so every other value keeps its exact digits: `round(x, 3)` before the split
    also moved 496 of 10 million swept strings, all negative half-millisecond ties (divmod's
    `60 + fmod` for a negative input rounds), and this runs once per exported overlay frame."""
    if not math.isfinite(seconds):
        return "—"
    m, s = divmod(seconds, 60)
    text = f"{s:06.3f}"
    if text[0] == "6":  # s < 60, so only "60.000": the rounding reached the next minute
        return f"{int(m) + 1}:00.000"
    return f"{int(m)}:{text}"


def fmt_clock(seconds: float) -> str:
    """A FOOTAGE POSITION in whole seconds, `m:ss` (`h:mm:ss` from an hour up): the second the
    transport timecode beside it is in. TRUNCATED, not rounded, like any clock's seconds field:
    the timecode 0:34.370 is in second 34, so a mark there prints "0:34" (`fmt_hms` rounds a
    DURATION, and printed "0:35" there half the time). Truncated after rounding to the
    millisecond the timecode prints, so 34.9996 s — "0:35.000" on the timecode — is "0:35" here."""
    s = max(int(math.floor(round(float(seconds), 3))), 0) if math.isfinite(seconds) else 0
    h, rem = divmod(s, 3600)
    m, sec = divmod(rem, 60)
    return f"{h}:{m:02d}:{sec:02d}" if h else f"{m}:{sec:02d}"


def fmt_hms(seconds: float) -> str:
    """A DURATION as `m:ss`, or `h:mm:ss` from an hour up — session totals span both.

    The lap-time twin of `fmt_time` (which is `m:ss.mmm`, right for a lap and wrong for a
    28-minute recording), and it lives here for the same reason: the Stats page and the exported
    session report both print the recording's "recorded"/"moving" totals off the SAME
    `SessionStats.totals()` floats, so they must round and punctuate them the same way or the
    exported document quietly disagrees with the screen it was exported from. Moved verbatim from
    stats_panel's private `_fmt_hms` when export_data (Qt-free by contract, so it cannot import
    stats_panel) became the second caller."""
    s = max(int(round(seconds)), 0)
    h, rem = divmod(s, 3600)
    m, sec = divmod(rem, 60)
    return f"{h}:{m:02d}:{sec:02d}" if h else f"{m}:{sec:02d}"


#: The TRUE minus (U+2212) every signed number on the Stats page prints. Inter draws it at the
#: width of its "+" under tabular figures (tests/test_stats.py measures that), so a signed column
#: stays decimal-aligned; the ASCII hyphen f-strings produce is narrower and sits low.
MINUS = "−"


def fmt_signed(value: float, decimals: int = 2, unit: str = "") -> str:
    """ONE signed-number formatter: "+0.20", "−0.35 s/lap", and an UNSIGNED zero ("0.00") for a
    value that prints as zero, because "±0.00" reads as a glitch and a signed zero invites a
    direction the number does not have. `unit` follows after a space.

    LOOK-7 (QA 2026-09-26): the Stats tiles and tables printed "-0.35 s/lap" with an ASCII hyphen
    two tabs away from Coaching's "−8.9 km/h" — and "-1.48 s" of ideal-lap gain one row from a hero
    reading "+1.48 s". A quantity that means "time you can find" is printed unsigned by its caller;
    every signed one goes through here, so the page has one minus."""
    if isinstance(value, PrintedGap):
        return fmt_signed_ms(value.ms, decimals, unit)
    v = float(value)
    text = f"{abs(v):.{decimals}f}"
    if round(v, decimals) != 0:
        text = ("+" if v > 0 else MINUS) + text
    return f"{text} {unit}" if unit else text


# ------------------------------------------------------------------ a finished lap's gap
# ONE GAP AT THE FLAG (wave 49). A FINISHED lap's gap to another printed time used to be stated
# from two sources: the Laps table (and Broadcast's LAST line, the lap strip, the race ladder)
# printed the difference of the two printed lap times, while the hero, the chart readout and the
# burned finish frame printed the running Δ sampled at the lap's end — the raw time difference,
# up to half a millisecond either way off the printed one — through `%.2f` of a binary double.
# On the demo lap 5 read "+0.895" in the table and "+0.89" on the hero and in the exported clip,
# whose next frame then said "LAST 0:45.845 Δbest +0.895". Every surface now states a finished
# lap's gap from `printed_gap_ms` and prints fewer decimals than milliseconds by `ms_text`.

def printed_ms(seconds: float) -> int:
    """`seconds` as the whole milliseconds `fmt_time` PRINTS (its `{s:06.3f}` rounding, minutes
    apart), so a gap built from two of these is the difference of the two strings on screen.
    Subtracting the raw doubles instead disagreed with the Time column by 0.001 s on about a
    quarter of random pairs: 45.0004 and 45.0016 print 0:45.000 and 0:45.002, yet differ by
    0.0012 and printed "+0.001". Moved here from `lap_table` (a Qt module, which re-exports it)
    so `story` no longer keeps a copy."""
    m, sec = divmod(seconds, 60)
    return int(m) * 60_000 + round(float(f"{sec:.3f}") * 1000)


def printed_gap_ms(seconds: float, ref_seconds: float) -> int:
    """THE gap of a finished lap (`seconds`) to another printed time (`ref_seconds`), in whole
    milliseconds: the difference of the two printed times, so it adds up on screen."""
    return printed_ms(seconds) - printed_ms(ref_seconds)


def best_lap_mark_ids(times: Mapping[int, float | None], best_id: int | None,
                      flagged: Collection[int] = frozenset()) -> set[int]:
    """The laps that wear the best-lap ★: the best lap (`best_id`) and every lap whose time PRINTS
    as its time (`printed_ms`), the tie rule `is_best_at_print` gives the split and corner ★.
    45.0001 and 45.0004 both read 0:45.000, so marking one alone draws a distinction no table can
    show. WHICH lap is the best does not move: `best_id` stays the one Δ reference.

    A `flagged` (⚠) lap printing the same time is left out, as it is of the bests themselves —
    unless every lap is flagged, the Laps tab's split-★ fallback (the bests' own fallback, to the
    dropout-only laps, is narrower; a tie there is the corner of a corner case). Empty without a
    best lap (provisional timing). ONE rule for every table that stars a lap: the Laps tab and
    its video ruler, the Stats PER LAP grid and the exported report's Laps table."""
    if best_id is None:
        return set()
    best_t = times.get(best_id)
    if best_t is None or not math.isfinite(float(best_t)):
        return {best_id}
    best_ms = printed_ms(float(best_t))
    clean = any(lid not in flagged for lid in times)
    return {best_id} | {
        lid for lid, t in times.items()
        if t is not None and math.isfinite(float(t)) and printed_ms(float(t)) == best_ms
        and not (lid in flagged and clean)}


def delta_best_gaps(times: dict[int, float], best_id: int | None) -> dict[int, PrintedGap]:
    """Every lap's Δbest as the Laps table's Δbest column prints it (`printed_gap_ms`, as a
    `PrintedGap`). Empty without a best lap in `times` (provisional timing: the column is dashes).
    The Broadcast tower's LAST line and the lap strip read it too."""
    if best_id not in times:
        return {}
    best_s = times[best_id]
    return {lid: PrintedGap.of_ms(printed_gap_ms(t, best_s)) for lid, t in times.items()}


class PrintedGap(float):
    """A gap that IS a whole number of milliseconds (`printed_gap_ms`), as seconds.

    A float, so every colour, arrow, level band and comparison that reads a Δ reads this one
    unchanged; the type only tells the formatters (`fmt_signed`, `fmt_unsigned`, so
    `theme.format_delta_value` and everything over it) to print it by `ms_text` rather than by
    `%.2f` of the double. Negation and `abs` keep the type (a "quicker by" figure is a gap too);
    any other arithmetic makes a plain float, which is right: a sum is no longer a printed gap."""

    @classmethod
    def of_ms(cls, ms: int) -> PrintedGap:
        return cls(int(ms) / 1000)

    @property
    def ms(self) -> int:
        return round(float(self) * 1000)

    def __neg__(self) -> PrintedGap:
        return PrintedGap.of_ms(-self.ms)

    def __abs__(self) -> PrintedGap:
        return PrintedGap.of_ms(abs(self.ms))


def ms_text(ms: int, decimals: int) -> str:
    """|`ms`| milliseconds as seconds to `decimals` places, rounded on the INTEGER in decimal
    arithmetic, half away from zero: 895 → "0.90", 15 → "0.02", 5 → "0.01", −895 → "0.90".

    THE ONE ROUNDING RULE for a printed gap shown with fewer decimals than milliseconds. `%.2f`
    rounds the stored binary value instead, so 0.015 (0.01499…) printed "0.01" and 0.895
    (0.89500…02) "0.90": two gaps half-way between the same hundredths rounded opposite ways."""
    q = abs(int(ms))
    if decimals >= 3:
        return f"{q // 1000}.{q % 1000:03d}" + "0" * (decimals - 3)
    step = 10 ** (3 - decimals)
    units, rem = divmod(q, step)
    units += 2 * rem >= step                   # half away from zero (on the magnitude)
    whole, frac = divmod(units, 10 ** decimals)
    return f"{whole}.{frac:0{decimals}d}" if decimals else f"{whole}"


def fmt_signed_ms(ms: int, decimals: int = 3, unit: str = "") -> str:
    """`fmt_signed` for a whole-millisecond gap, rounded by `ms_text`: the same "+"/U+2212 and the
    same unsigned zero for a gap that prints as zero."""
    text = ms_text(ms, decimals)
    if ms and text.strip("0.") != "":
        text = ("+" if ms > 0 else MINUS) + text
    return f"{text} {unit}" if unit else text


def prints_level(gap: PrintedGap, decimals: int = 2) -> bool:
    """Whether the printed gap `gap` reads as zero at `decimals`: |ms| < 5 at 2 dp under `ms_text`'s
    half-up rounding. THE level test for a printed gap, to the ideal lap (cool/one-gap-to-the-ideal)
    and to the best (cool/one-figure-for-a-5ms-gap): the Stats tile, the CORNERS sentence, the
    share card, the hero and the burned finish frame at the flag, the lap strip and the race
    readout print the same digits, so they are level together — at 5 ms all print 0.01, at 4 ms
    all 0.00. Only a RAW running Δ keeps `theme.DELTA_EVEN_EPS_S`'s band (float noise)."""
    return ms_text(gap.ms, decimals).strip("0.") == ""


def fmt_unsigned(value: float, decimals: int = 2) -> str:
    """|`value`| to `decimals` places — by `ms_text` when it is a `PrintedGap`, so "0.90 s faster"
    is the same digits the signed figure beside it prints."""
    if isinstance(value, PrintedGap):
        return ms_text(value.ms, decimals)
    return f"{abs(float(value)):.{decimals}f}"


def plural(n: int, noun: str, many: str | None = None) -> str:
    """"1 corner" / "7 corners" — the one-line count helper the ideal-lap disclosure needs on
    three nouns whose smallest legal value is 1 (a layout where the detector finds ONE corner
    still builds a 3-segment partition and can still stitch a genuine ideal). Shared from here
    because that disclosure is now printed by a Qt view AND by a Qt-free export writer; the
    private copies in stats_panel / library_dialog delegate to it.

    `many` is the plural when it is not `noun + "s"` — "1 raw GPS fix" / "2 raw GPS fixes".
    tests/test_plural_copy.py holds the app's copy to this (or to its own singular branch)
    wherever a count sits next to a plural noun."""
    return f"{n} {noun}" if n == 1 else f"{n} {many or noun + 's'}"


def closed_lap_ids(lap_count: int) -> range:
    """The segmenter's pieces that END at a crossing: every id of `lap_count` but the last.

    `pacer::Laps::Update` opens a piece at EVERY start/finish crossing and closes the one before it
    there, so the crossing that finishes the last lap also opens a piece that never closes: 2
    samples, 0.000 s, 0 m, whatever the trace does after it. Measured on the demo, the 1- and
    2-chapter 14-lap synthetics, a one-lap synthetic, and the 1-chapter one cut 0.5 s and 3 s past
    the line, 0.3 s short of it and halfway round a lap: that piece, and only that piece, every
    time. It is no crossing of its own — its crossing is already counted, as the last lap's finish
    — so no surface may count it as one ("1 other start/finish crossing was too brief…" was on the
    lap-strip card of every recording that crosses the line)."""
    return range(max(0, lap_count - 1))


def too_brief_note(n: int) -> str:
    """The sentence that accounts for detected laps in NEITHER the valid nor the excluded list —
    crossings the coarse gate rejected as slivers. "" for none, so it drops out of the join. Here,
    beside `plural`, because the Laps tab's ⊘ strip, the DATA TRUST card and the Qt-free Lap race
    controller all say it, and one sentence is how the three agree (QA EVAL-3)."""
    if n <= 0:
        return ""
    one = n == 1
    return (f"{n} other start/finish crossing{'' if one else 's'} "
            f"{'was' if one else 'were'} too brief to count as a lap.")


def lap_label(lap_id: int) -> str:
    """The 1-based lap NUMBER for display (`str(lap_id + 1)`). Lap ids are 0-based internally
    (indices, sort keys, sector-split column keys — all left untouched), but racers and every
    lap-timing tool count from 1, so every USER-FACING lap number is rendered through this one
    helper. Lives here — the pacer-free/Qt-free helpers module already imported by lap_table /
    plots_view / coaching_panel — so all three share one definition with no import cycle. Only a
    lap ID gets +1; COUNTS/QUANTITIES (e.g. "median of 13 clean laps") are not lap ids and must
    not pass through here."""
    return str(int(lap_id) + 1)


def _boxcar_core(a, w):
    """The edge-corrected boxcar moving average itself, given a float array `a` and a window
    `w` already known to be valid (2 <= w <= len(a)). Normalised at the ends so the first/last
    w//2 points aren't dragged toward zero by the convolution's implicit zero-padding (a raw
    `"same"` boxcar tapers the edges; here those points are averaged over only the samples that
    actually exist). The single shared implementation behind _signal._smooth and gmeter._boxcar."""
    if not 1 <= w <= len(a):   # boxcar() clamps and _smooth() skips: a new caller must too
        raise ValueError(f"_boxcar_core needs 1 <= w <= len(a), got w={w}, len(a)={len(a)}")
    num = np.convolve(a, np.ones(w), "same")      # windowed sum
    return num / _boxcar_counts(len(a), w)


def _boxcar_counts(n: int, w: int):
    """How many real samples each of `_boxcar_core`'s windows holds: `np.convolve(np.ones(n),
    np.ones(w), "same")`, counted instead of convolved. That convolution sums exact 1.0s, so the
    count is the same float to the bit (tests/test_load_internals.py compares every n < 64 and
    the demo's sizes), at ~1/12 of its cost: it was half of every boxcar, and boxcars are ~40 %
    of the g-meter's share of a session load (2026-12-13). "same" keeps the full convolution's
    entries (w - 1) // 2 .. n + (w - 1) // 2 - 1; full entry k counts the j in [0, w) with
    0 <= k - j < n. Needs 1 <= w <= n, which both callers guarantee."""
    k = np.arange((w - 1) // 2, n + (w - 1) // 2)
    return (np.minimum(k, w - 1) - np.maximum(0, k - n + 1) + 1).astype(float)


def _smooth(a, w: int = SMOOTH_WINDOW):
    """Edge-correct boxcar moving average — the upstream notebook's `np.convolve(a, ones(w)/w, "same")`
    in the interior, but normalized at the ends so the first/last w//2 points aren't dragged
    toward zero by the convolution's implicit zero-padding (a raw `"same"` boxcar tapers the
    edges; here those points are averaged over only the samples that actually exist).

    A no-op for w<2 or arrays shorter than the window. Applied to the GPS track coordinates
    (lat/lon/alt) once at load — never per frame.
    """
    a = np.asarray(a, float)
    if w < 2 or len(a) < w:
        return a
    return _boxcar_core(a, w)


def boxcar(a, w):
    """Edge-corrected boxcar moving average (shared by driving + gmeter). No-op for w<2 or
    arrays shorter than 2; clamps the window to the array length. See `_boxcar_core`."""
    a = np.asarray(a, float)
    if w < 2 or len(a) < 2:
        return a
    return _boxcar_core(a, min(w, len(a)))


def centred_boxcar(a, w):
    """`boxcar`, but CENTRED for an even `w` as well: the smoother for any series whose TIMING is
    the measurement. Same guards and clamp as `boxcar`; an odd `w` is `boxcar` exactly.

    `_boxcar_core` convolves with `ones(w)` in numpy's "same" mode, and for an EVEN `w` that
    averages samples [i - w/2, i + w/2 - 1]: a window centred on i - 1/2, so the smoothed series
    runs HALF A SAMPLE LATE. Nothing notices that in a shape. `rotation.measure_lag` noticed it as
    clock offset: the path reference's curvature window (8 m of arc, so 4 or 6 fixes whenever a
    lap's median spacing is ~2 m or ~1.4 m) made the GPS trace look +50 ms later than it is at
    10 Hz, and that went straight into the overlay correction. An even `w` gets the (w+1)-tap
    kernel [1/2, 1, ..., 1, 1/2] here instead: centred, and the same total weight `w`."""
    a = np.asarray(a, float)
    if w < 2 or len(a) < 2:
        return a
    w = min(int(w), len(a))
    if w % 2:
        return _boxcar_core(a, w)
    if w + 1 > len(a):            # the half-weight kernel would outgrow the array: step down to odd
        return _boxcar_core(a, w - 1) if w - 1 >= 2 else a
    kernel = np.ones(w + 1)
    kernel[0] = kernel[-1] = 0.5
    num = np.convolve(a, kernel, "same")
    den = np.convolve(np.ones(len(a)), kernel, "same")
    return num / den


def speed_long_g(speed_kmh, t) -> np.ndarray:
    """Longitudinal g from the speed trace: clip((d|v|/dt)/G) — positive accelerating, negative
    braking. The clean, GPS-validated brake signal (the IMU forward axis is vibration-dominated,
    ~1.5x inflated). Spikes are clipped to +/-MAX_LONG_G; a length mismatch between `speed_kmh`
    and `t` uses the common prefix; <3 samples -> zeros. Single source for studio.driving and
    studio.gmeter (the latter kept a private copy only to dodge a cross-import — this pacer-free
    numpy module is the home both already depend on).

    **UNSMOOTHED, AND THE GRID `t` IS PART OF THE ANSWER.** This returns the bare derivative; every
    window in the app is applied by a CALLER, and they do not agree — so the same function name
    reaches the user as four different series with four different peaks. `gmeter.compute` puts it
    on the 50 Hz output grid and boxcars it over LONG_SMOOTH_S (0.35 s) into `long_g_gps`, which is
    what the dial, the g-g cloud and the "peak braking g" tile read. `driving_channels` calls it
    three more times: once on that same 50 Hz grid for `derive_thresholds` and once per lap on the
    lap's native ~10 Hz grid for the brake / pedal-intensity detectors, both WITHOUT a window
    (a brake onset is a step, which a centred boxcar moves); and once more on that 10 Hz grid for
    the COAST band, over driving.COAST_SMOOTH_S (0.50 s), because that test is the opposite shape —
    sustained membership of a corridor 0.133 g wide, which this function's own 0.099-0.121 g of
    10 Hz noise tears into 2-sample fragments.

    The 50 Hz and 10 Hz calls are not the same signal either — interpolating a 10 Hz speed to 50 Hz
    and THEN differentiating manufactures content the fixes cannot carry (measured on the D24 0060
    pair: RMS 0.353 g vs 0.302 g for differentiate-at-10-Hz-then-interpolate, and the
    +/-MAX_LONG_G clip fires 81 times against 1). The native 10 Hz derivative is the honest one:
    99 % of its power sits below 3.7 Hz (4.0 on 0062), inside the 5 Hz Nyquist of the fixes it is
    made of. See the FOUR SERIES block in studio/driving_channels.py for what each one is read as,
    and by whom."""
    v = np.asarray(speed_kmh, float) / 3.6
    t = np.asarray(t, float)
    n = min(len(v), len(t))
    if n < 3:
        return np.zeros(n)
    tt = t[:n]
    dt = np.diff(tt)
    if (dt <= 0).any():
        # A run/chapter seam clamps the time axis monotonic (load._gps9_times -> maximum.accumulate),
        # leaving a duplicated instant (dt == 0) that np.gradient would divide by -> NaN across the
        # longitudinal g, silently dropping brake/coast events near the seam (the sibling GPS path in
        # gmeter.py already guards this). Rebuild a strictly-increasing axis, each non-positive gap
        # replaced by the median positive gap. A no-op on clean strictly-increasing input.
        pos = dt[dt > 0]
        med = np.median(pos) if pos.size else 1.0
        dt = np.where(dt <= 0, med, dt)
        tt = np.concatenate([tt[:1], tt[:1] + np.cumsum(dt)])
    g = np.gradient(v[:n], tt) / G
    return np.clip(g, -MAX_LONG_G, MAX_LONG_G)


def _smooth_segments(a, seg_bounds, w: int = SMOOTH_WINDOW):
    """Apply `_smooth` independently within each contiguous run [lo, hi) so a boxcar never
    averages across a time discontinuity (chaptered files / GPS dropouts)."""
    a = np.asarray(a, float)
    if w < 2:
        return a
    out = a.copy()
    for lo, hi in seg_bounds:
        if hi - lo >= 2:
            out[lo:hi] = _smooth(a[lo:hi], w)
    return out


def _smooth_timed(a, times, seg_bounds, w: int = SMOOTH_WINDOW):
    """`_smooth_segments`, except that a smoothed value sits at its OWN fix's time whatever the
    spacing of the fixes around it (see SMOOTH_WINDOW's block). Wherever a fix's SMOOTH_WINDOW
    window is complete and holds no missing fix (no step of MISSING_FIX_PERIODS median periods or
    more) it is the boxcar's own value, computed by the very same call; only the fixes whose window
    holds a hole, or is cut by the edge of an INTERIOR run (a gap over SMOOTH_GAP_S), are
    recomputed, as a straight line fitted through the fixes within half a window, in TIME, of the
    fix and read at its time. On evenly spaced fixes that line's value IS the boxcar mean (a
    symmetric window's mean time is the fix's own), so the two agree where they meet; on uneven
    ones it stays on the fix's instant instead of the window's mean time. The trace's own first and
    last fixes keep the boxcar's one-sided average: they are where the GPS-dropout ⚠ still looks
    (`Session.lap_dropout_kinds`)."""
    a = np.asarray(a, float)
    out = _smooth_segments(a, seg_bounds, w)
    t = np.asarray(times, float)
    if w < 2 or len(t) < 2:
        return out
    dt = np.diff(t)
    period = float(np.median(dt))
    if period <= 0:
        return out
    h = w // 2
    reach = (h + 0.5) * period            # half a window in time, with half a period for jitter
    holes = np.concatenate([[0], np.cumsum(dt >= MISSING_FIX_PERIODS * period)])
    n = len(t)
    for lo, hi in seg_bounds:
        if hi - lo < w:                   # `_smooth` leaves a run shorter than the window raw
            continue
        idx = np.arange(lo, hi)
        a_lo, a_hi = np.maximum(idx - h, lo), np.minimum(idx + h, hi - 1)
        cut = ((idx - h < lo) & (lo > 0)) | ((idx + h > hi - 1) & (hi < n))
        for i in idx[cut | (holes[a_hi] > holes[a_lo])]:
            j = slice(a_lo[i - lo], a_hi[i - lo] + 1)
            x = t[j] - t[i]
            keep = np.abs(x) <= reach
            x, y = x[keep], a[j][keep]
            xm, ym = x.mean(), y.mean()
            vx = ((x - xm) ** 2).sum()
            out[i] = ym - xm * ((x - xm) * (y - ym)).sum() / vx if vx > 0 else ym
    return out


def _gap_segments(times, gap_s: float = SMOOTH_GAP_S):
    """Contiguous runs [lo, hi) of `times` with no inter-sample gap larger than `gap_s`. Used
    so the moving average never bridges a chapter break / GPS dropout."""
    t = np.asarray(times, float)
    n = len(t)
    if n == 0:
        return []
    breaks = np.where(np.diff(t) > gap_s)[0] + 1
    edges = [0, *breaks.tolist(), n]
    return [(edges[k], edges[k + 1]) for k in range(len(edges) - 1)]


def _quality_ok(s) -> bool:
    """True if a GPS sample's quality fields don't mark it as bad. Treats unknown/sentinel
    quality (fix<0, or a non-positive/non-finite DOP — e.g. the GPS5 stream, which carries
    neither) as "keep": we reject ONLY when the core actually reports a poor fix. `dop`/`fix`
    come from the GPS9 stream (C++ core); sentinels are fix=-1 and dop=-1.0."""
    # Reject non-finite position/speed (garbage / truncated GPMF) up front: a NaN/inf lat,
    # lon, or speed would otherwise poison the cleaner's percentile/distance math and flow
    # into the C++ geometry as NaN line / segmentation.
    if not (math.isfinite(s.lat) and math.isfinite(s.lon) and math.isfinite(s.full_speed)):
        return False
    fix = getattr(s, "fix", -1)
    dop = getattr(s, "dop", -1.0)
    if fix is not None and 0 <= fix < MIN_FIX:  # known, but no 3D lock
        return False
    # A known, positive, finite DOP above the threshold is poor geometry; anything else is kept.
    if isinstance(dop, (int, float)) and math.isfinite(dop) and dop > 0 and dop > MAX_DOP:
        return False
    return True


def _gate_quality(samples, spans, naive, moving_speed: float = 0.0):
    """Drop low-quality fixes (no 3D lock / high DOP) using the GPS9 quality fields. Conservative
    — sentinels (unknown quality) are kept. Returns
    ``(samples, spans, naive, dropped, moving_dropped_fraction)`` where:

      * ``dropped`` is the rejected-fix COUNT (still logged), and
      * ``moving_dropped_fraction`` is the fraction of the MOVING trace the gate rejected — the
        share of fixes with ``full_speed > moving_speed`` that were dropped, over the count of
        such moving fixes. This is what the data-quality signal reads: a recording's GPS quality
        is judged on the fixes it took WHILE DRIVING, not on the stationary GPS-acquisition
        lead-in (which the pipeline trims anyway). Low-quality fixes cluster in that warm-up, so
        dividing the fixed lead-in drop count by the RAW total flags a clean recording as
        "degraded" purely on how it was opened (see the D24 chapter-1-vs-all-3 artifact). A
        recording that genuinely drops many fixes DURING MOTION still flags. ``moving_speed=0``
        (the default) keeps the fraction over every fix — the historical behaviour. The load path
        then narrows it once more, to the timed laps (`data_quality.TimingQuality.over_laps`); this
        whole-drive share is what a recording with fewer than two crossings keeps."""
    keep = [i for i, s in enumerate(samples) if _quality_ok(s)]
    dropped = len(samples) - len(keep)
    if dropped:
        # INFO, not a warning: the GPS warm-up drops fixes on an ordinary recording. Whether the
        # MOVING trace lost too many is `moving_dropped_fraction`'s verdict, which the app states.
        _log.info("quality gate dropped %d/%d fixes (%.1f%%) (fix<%d or dop>%s)",
                  dropped, len(samples), 100.0 * dropped / max(len(samples), 1), MIN_FIX, MAX_DOP)
    # Judge GPS quality over the MOVING trace only (exclude the stationary lead-in from BOTH the
    # dropped numerator and the denominator). A dropped MOVING fix = rejected AND full_speed above
    # the threshold; the finite-position guard in _quality_ok means a NaN-speed fix can't count as
    # moving. moving_speed=0 reduces to dropped/len(samples).
    kept = set(keep)
    moving = [i for i, s in enumerate(samples)
              if math.isfinite(s.full_speed) and s.full_speed > moving_speed]
    n_moving = len(moving)
    moving_dropped = sum(1 for i in moving if i not in kept)
    moving_dropped_fraction = moving_dropped / n_moving if n_moving else 0.0
    return ([samples[i] for i in keep], [spans[i] for i in keep], [naive[i] for i in keep],
            dropped, moving_dropped_fraction)


def _longest_stopped_s(times, speed_mps, stopped_kmh: float = STOPPED_KMH) -> float:
    """The longest CONTIGUOUS stretch (seconds) a trace spends below `stopped_kmh`.

    CONTIGUOUS, not total: many brief dips are a tight circuit, one long dip is a stop, and only
    the second one makes a lap's time meaningless. Measured the way `driving.coasting_spans`
    measures a span — `times[end] - times[start]` over the run — so a stop that straddles a GPS
    dropout still reports the wall-clock time the car was slow, not the sample count. Aligned to
    the shorter of the two inputs; <2 samples, or nothing below the threshold, -> 0.0."""
    t = np.asarray(times, float)
    v = np.asarray(speed_mps, float) * 3.6
    n = min(len(t), len(v))
    if n < 2:
        return 0.0
    t, v = t[:n], v[:n]
    slow = v < stopped_kmh
    if not slow.any():
        return 0.0
    # Run boundaries from the edges of the boolean mask (no Python loop over the samples). The
    # zero-padding is what makes a run touching either end of the lap a run like any other.
    edges = np.diff(np.concatenate([[0], slow.astype(np.int8), [0]]))
    starts = np.flatnonzero(edges == 1)
    ends = np.flatnonzero(edges == -1) - 1  # inclusive last index of each run
    return float(np.max(t[ends] - t[starts]))


def _lap_closure(xs, ys) -> tuple[float, float]:
    """``(gap_m, turn_deg)`` for one lap's point columns: how far its finish crossing is from its
    start crossing, and how far its direction of travel has turned between the two.

    The first and last points of a lap ARE its two start-line crossings (interpolated onto the
    trace chord that crossed the line — see `pacer/laps/laps.hpp`), so the direction through each
    is exactly that chord's: `points[1] - points[0]` and `points[-1] - points[-2]`, whatever their
    length. Fewer than three points, or a zero-length chord, carries no direction: that part reads
    0, so a lap is never called open on no evidence."""
    n = min(len(xs), len(ys))
    if n < 3:
        return 0.0, 0.0
    gap = math.hypot(float(xs[n - 1]) - float(xs[0]), float(ys[n - 1]) - float(ys[0]))
    ax, ay = float(xs[1]) - float(xs[0]), float(ys[1]) - float(ys[0])
    bx, by = float(xs[n - 1]) - float(xs[n - 2]), float(ys[n - 1]) - float(ys[n - 2])
    na, nb = math.hypot(ax, ay), math.hypot(bx, by)
    if na == 0.0 or nb == 0.0:
        return gap, 0.0
    cos = max(-1.0, min(1.0, (ax * bx + ay * by) / (na * nb)))
    return gap, math.degrees(math.acos(cos))


# --- where a lap's trace meets a sector line (Session._project_sector_lines) ---
# Both return `(k, u)`: chord k, from vertex k to vertex k + 1, at fraction u in [0, 1] — a place
# BETWEEN fixes, which the caller turns into an odometer as cum[k] + u * (cum[k + 1] - cum[k]).
def polyline_line_crossing(xs, ys, a, b) -> tuple[int, float] | None:
    """Where the polyline crosses the INFINITE line through `a` and `b`; of several crossings,
    the one nearest the segment's midpoint. None when no chord crosses it.

    The line, not the segment: a sector line is drawn a few metres across the track and a pass
    just beyond one end still crossed it. A chord parallel to the line, or of zero length (a
    repeated fix), crosses nothing."""
    xs, ys = np.asarray(xs, float), np.asarray(ys, float)
    (x1, y1), (x2, y2) = a, b
    ax, ay, vx, vy = xs[:-1], ys[:-1], np.diff(xs), np.diff(ys)
    sx, sy = x2 - x1, y2 - y1
    den = vx * sy - vy * sx
    with np.errstate(divide="ignore", invalid="ignore"):
        u = ((x1 - ax) * sy - (y1 - ay) * sx) / den
    hit = np.flatnonzero((den != 0.0) & (u >= 0.0) & (u <= 1.0))
    if not len(hit):
        return None
    px, py = ax[hit] + u[hit] * vx[hit], ay[hit] + u[hit] * vy[hit]
    k = int(hit[np.argmin((px - (x1 + x2) / 2.0) ** 2 + (py - (y1 + y2) / 2.0) ** 2)])
    return k, float(u[k])


def nearest_on_polyline(xs, ys, p) -> tuple[int, float]:
    """The point of the polyline nearest `p`: the foot of the perpendicular where it lands on a
    chord, else the nearer vertex. A zero-length chord is its own vertex. Needs two points."""
    xs, ys = np.asarray(xs, float), np.asarray(ys, float)
    ax, ay, vx, vy = xs[:-1], ys[:-1], np.diff(xs), np.diff(ys)
    n2 = vx * vx + vy * vy
    with np.errstate(divide="ignore", invalid="ignore"):
        u = np.clip(np.where(n2 > 0.0, ((p[0] - ax) * vx + (p[1] - ay) * vy) / n2, 0.0), 0.0, 1.0)
    k = int(np.argmin((ax + u * vx - p[0]) ** 2 + (ay + u * vy - p[1]) ** 2))
    return k, float(u[k])


def _is_open_lap(cols) -> bool:
    """Does this lap fail to end where it started, going the same way? (MAX_LAP_GAP_M /
    MAX_LAP_TURN_DEG.) A columns object without positions — the lighter test doubles — is never
    open."""
    xs, ys = getattr(cols, "xs", None), getattr(cols, "ys", None)
    if xs is None or ys is None:
        return False
    gap, turn = _lap_closure(xs, ys)
    return gap > MAX_LAP_GAP_M or turn > MAX_LAP_TURN_DEG


def _classify_laps(laps) -> tuple[list[int], dict[int, str]]:
    """``(valid_ids, reasons)``: the 'real laps', and why each OTHER substantial lap was left out.

    A lap is valid with enough samples (>= MIN_LAP_SAMPLES) and a long-enough time
    (>= MIN_LAP_TIME) — the laps that clear this are the SUBSTANTIAL ones — AND:
      1. it is a closed loop: it ends where it started, going the same way (`EXCLUDED_OPEN`; see
         MAX_LAP_GAP_M). First, so a piece of a lap never sets the median the bands centre on;
      2. its time is within [LAP_BAND_LO, LAP_BAND_HI] x the MEDIAN lap time and its distance
         within [LAP_DIST_BAND_LO, LAP_DIST_BAND_HI] x the median distance (`EXCLUDED_BAND`);
      3. it has no stationary stretch of MAX_STOPPED_S or more inside it (`EXCLUDED_STOPPED`).

    A fixed threshold is too crude (short double-crossings of the start line pass it and pollute
    the 'best' lap); the time band adapts to any track length, the tighter distance band catches a
    mis-segmented short/long lap that defeats the time band — on a fixed circuit lap distance
    clusters far tighter than lap time — and the stop test catches what NEITHER band can see: a
    lap driven normally that happens to contain a stop (a stop adds time without adding distance,
    so it passes the ±10 % distance band by construction). The closure test catches what the
    bands cannot see when the pieces outnumber the laps: then the median IS a piece.

    `reasons` maps every substantial lap that is NOT valid to the first test it failed — except
    that a closed lap with a stop in it is `EXCLUDED_STOPPED` whichever band put it out, the stop
    being the cause the reader needs — so its keys are exactly `_banded_out_lap_ids`.

    `laps` is the bound `pacer.Laps` object, but this function only calls its read accessors
    (laps_count / lap_time / sample_count / get_lap_distance / lap_columns) — it imports no pacer
    itself, so it stays pure. The distance and columns accessors are both guarded with getattr so
    the FAKE `laps` doubles in the tests (which expose only the time surface) fall back to the
    unchanged earlier result."""
    reasons: dict[int, str] = {}
    basic = [(i, laps.lap_time(i)) for i in range(laps.laps_count())
             if laps.sample_count(i) >= MIN_LAP_SAMPLES and laps.lap_time(i) >= MIN_LAP_TIME]
    if not basic:
        return [], reasons

    # Closure test, BEFORE the median (see MAX_LAP_GAP_M). One `lap_columns` crossing per
    # substantial lap, kept for the stop test below so no lap is fetched twice. `load._fit_start_line`
    # calls this up to five times per load; all 66 laps of the 0062 recording cost a few ms. Same
    # getattr discipline as the distance band — a `laps` double without the columns surface skips it.
    get_cols = getattr(laps, "lap_columns", None)
    cols: dict[int, _LapColumns] = {}
    if get_cols is not None:
        closed = []
        for i, t in basic:
            cols[i] = get_cols(i)
            if _is_open_lap(cols[i]):
                reasons[i] = EXCLUDED_OPEN
            else:
                closed.append((i, t))
        basic = closed
        if not basic:
            return [], reasons

    # A MEDIAN, SO A SESSION THAT IS HALF NEUTRALISED MOVES IT. Sandown 3h's chapter 1 opened alone
    # is 11 slow laps of 20 (a yellow or a safety car after the start): its median is 65.09 s against
    # 48.40 s on the whole recording, so four 82-90 s laps count there that the whole recording puts
    # out. They are laps, not mis-segmentation, and neither a lower-quartile centre nor a pace cut
    # pays for itself; the measurements are in `studio/docs/refused-2026-09.md` §14.
    med = float(np.median([t for _, t in basic]))
    lo, hi = LAP_BAND_LO * med, LAP_BAND_HI * med
    timed = [i for i, t in basic if lo <= t <= hi]

    # Distance band: reject a lap whose distance is off the median even though its TIME passed
    # (a mis-segmented short/long lap). Only when real per-lap distances exist — the fake test
    # doubles have no get_lap_distance, and a stream that reports no finite/positive distance
    # gives no median to band against, so both fall back to the time-only result unchanged.
    get_dist = getattr(laps, "get_lap_distance", None)
    if get_dist is None or not timed:
        banded = timed
    else:
        dists = {i: float(get_dist(i)) for i in timed}
        finite = [d for d in dists.values() if math.isfinite(d) and d > 0]
        if not finite:
            banded = timed
        else:
            med_d = float(np.median(finite))
            lo_d, hi_d = LAP_DIST_BAND_LO * med_d, LAP_DIST_BAND_HI * med_d
            banded = [i for i in timed
                      if math.isfinite(dists[i]) and dists[i] > 0 and lo_d <= dists[i] <= hi_d]
    def stopped(i: int) -> bool:
        c = cols[i]
        return _longest_stopped_s(c.times, c.full_speed) >= MAX_STOPPED_S

    # A lap the band put out is still EXPLAINED by its stop when it has one. A red-flag halt or a
    # pit visit adds tens of seconds, so the time band catches it before the stop test below ever
    # sees it, and the strip said "off the session median" while a 3 s spin got "the kart stopped
    # during it" (discovery: a 30 s stop on track, a mid-session pit visit). Only the WORD changes:
    # which laps are out, and the median, are decided above and stay exactly as they were.
    kept_band = set(banded)
    for i, _ in basic:
        if i not in kept_band:
            reasons[i] = EXCLUDED_STOPPED if i in cols and stopped(i) else EXCLUDED_BAND

    # Stop test: a lap that STOOD STILL is not a slow lap (see MAX_STOPPED_S). Runs last, over the
    # already-banded laps only, reusing the columns the closure test fetched.
    if get_cols is None or not banded:
        return banded, reasons
    kept = []
    for i in banded:
        if not stopped(i):
            kept.append(i)
        else:
            reasons[i] = EXCLUDED_STOPPED
    return kept, reasons


def _band_lap_ids(laps) -> list[int]:
    """The ids of laps that qualify as 'real laps' — see `_classify_laps` for the rule. The
    single source for Session.valid_lap_ids and load._band_lap_count."""
    return _classify_laps(laps)[0]


def exclusion_detail(reason: str, gap_m: float | None = None, turn_deg: float | None = None) -> str:
    """The per-lap WHY the ⊘ strip prints after an excluded lap ("Lap 2 — 0:23.231 · 320 m · ends
    22 m from its start, heading the other way"). An open lap names the measurement that failed —
    the gap, and the reversal when the turn is what gave it away — because that is what tells the
    reader the start/finish line reaches a second stretch of track. Unknown reasons print as their
    code rather than nothing."""
    if reason == EXCLUDED_OPEN:
        parts = []
        if gap_m is not None and math.isfinite(gap_m):
            parts.append(f"ends {gap_m:.0f} m from its start")
        if turn_deg is not None and math.isfinite(turn_deg) and turn_deg > MAX_LAP_TURN_DEG:
            parts.append("heading the other way")
        return ", ".join(parts) if parts else "does not end where it started"
    if reason == EXCLUDED_BAND:
        return "off the session median"
    if reason == EXCLUDED_STOPPED:
        return "the kart stopped during it"
    return str(reason)


def exclusion_summary(reasons) -> str:
    """"2 don't end where they started, 1 off the session median" — the per-reason counts of a
    ``{lap_id: reason}`` map, in the order the tests run, for the surfaces that state WHY laps
    were left out in one line (the Stats page's DATA TRUST card, the exported report). Empty for
    no reasons; an unknown reason is counted under its own code rather than dropped."""
    counts: dict[str, int] = {}
    for why in reasons.values():
        counts[why] = counts.get(why, 0) + 1
    order = [EXCLUDED_OPEN, EXCLUDED_BAND, EXCLUDED_STOPPED]
    order += sorted(k for k in counts if k not in order)

    def phrase(code: str, n: int) -> str:
        one, several = EXCLUSION_PHRASE.get(code, (code, code))
        return one if n == 1 else several

    return ", ".join(f"{counts[k]} {phrase(k, counts[k])}" for k in order if k in counts)


def _banded_out_lap_ids(laps) -> list[int]:
    """The ids of SUBSTANTIAL laps the band filter REJECTED: laps that clear the coarse gate
    (>= MIN_LAP_SAMPLES samples and >= MIN_LAP_TIME seconds — so they look like a lap the driver
    actually ran, not a brief start/end sliver) but did not end where they started (a piece cut by
    a line that reaches a second stretch of track), fell outside the median TIME or DISTANCE band
    in `_band_lap_ids`, or carried a stop of MAX_STOPPED_S or more — a mis-segmented short/long
    lap, an out-lap, an in-lap, or a lap the driver stopped on. `_excluded_laps` says which.

    Returned so the UI can SHOW that a real-looking lap was left out of the times / bests instead
    of silently dropping it (the `_band_lap_ids` filter removes such a lap so it can't be crowned
    'best' and poison the analysis — but the driver still ran it and may wonder where it went).
    Reuses the `_band_lap_ids` classification unchanged (so `valid_lap_ids` stays byte-identical),
    touching only the same read accessors — it imports no pacer and stays pure."""
    return _excluded_laps(laps)[0]


def _excluded_laps(laps) -> tuple[list[int], dict[int, str]]:
    """``(_banded_out_lap_ids, {lap_id: reason})`` from ONE classification pass, the reason one of
    `EXCLUDED_OPEN` / `EXCLUDED_BAND` / `EXCLUDED_STOPPED` — the single source for
    Session.excluded_lap_ids and Session.excluded_lap_reasons, which fill their two memos together
    so the list and its reasons can never come from different segmentations."""
    substantial = [i for i in range(laps.laps_count())
                   if laps.sample_count(i) >= MIN_LAP_SAMPLES
                   and laps.lap_time(i) >= MIN_LAP_TIME]
    valid_ids, reasons = _classify_laps(laps)
    valid = set(valid_ids)
    return [i for i in substantial if i not in valid], reasons
