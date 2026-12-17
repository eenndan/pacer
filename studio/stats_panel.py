"""StatsView (the Stats page): the session-statistics dashboard behind the Laps|Corners|Stats
header toggle.

A read-only, scrollable column of stat groups over studio/stats.py's SessionStats service +
the existing Session accessors — SESSION totals, the DATA TRUST card (what the page's numbers
are worth: the start-line/track/exclusion caveats, the timing clock, the g provenance and the
IMU↔GPS cross-check), PACE distribution, the IDEAL LAP and its decomposition (the theoretical
best, what it says is on the table, and which segments that time lives in), SPEED & G peaks, the
DISTRIBUTIONS charts (time at speed and time at lateral g, per lap, with the fastest and slowest
quartiles laid over them), the g-g friction circle, DRIVING (brake/coast reductions), per-SECTOR
best/median/σ, and a per-lap statistics table. Compact in the quadrant; the panel-maximize button
turns it into a full-window dashboard.
(It paints ph.corners-out — "fill this window quadrant". The transport's ph.arrows-out button is
a different action, "fill the SCREEN with the video", and this line used to name that one.)

HONESTY RULES. The maximized dashboard hides the map, so the page carries its OWN unverified-
timing banner rather than leaning on the map's. Unverified timing mutes the PER LAP Time column
(the same cells the Laps tab mutes) and the stitched target tiles, and suppresses the ★ best —
never the measured tiles beside them, which ARE laps you drove. A statistic that cannot exist
(no accelerometer, no complete lap) says so in words next to the em-dash.

Pacer-free; refreshed on load / re-segmentation, never on the 30 Hz tick. Numbers render in
the mono stack (tabular figures); a signal-absent statistic shows an em-dash, never a fake 0.

THIS MODULE IS THE PAGE SHELL, AND IT IS BEING SPLIT (ARCH-3). Layout, reflow and orchestration
stay here; a section that has moved out builds, refreshes and words itself in its own module —
DATA TRUST in `stats_trust`, IDEAL LAP in `stats_ideal`, CORNERS in `stats_corners`, BRAKING in
`stats_braking`, COASTING in `stats_coasting`, STRAIGHTS in `stats_straights`, MOMENTS in
`stats_moments` — and
what sections share is in `stats_common` (see its docstring for the contract)."""

from __future__ import annotations

from typing import TYPE_CHECKING

import numpy as np
import pyqtgraph as pg
from PySide6.QtCore import QEvent, QPoint, Qt, Signal
from PySide6.QtGui import QColor
from PySide6.QtWidgets import (
    QApplication,
    QFrame,
    QGridLayout,
    QHBoxLayout,
    QLabel,
    QScrollArea,
    QTableWidget,
    QTableWidgetItem,
    QVBoxLayout,
    QWidget,
)

from . import (
    corners,
    data_quality,
    driving,
    gmeter,
    provenance,
    theme,
    units,
)
from . import stats as stats_service
from ._signal import best_lap_mark_ids, fmt_hms, fmt_signed, fmt_time, plural
from .consistency import pb_mask
from .lap_table import (
    BEST_LAP_MARK,
    BEST_SECTOR_MARK,
    DROPOUT_MARK,
    DROPOUT_SUFFIX,
    DROPOUT_TOOLTIP,
    EXCLUDED_MARK,
    PROVISIONAL_COLOR,
    PROVISIONAL_TOOLTIP,
    estimated_timing_tooltip,
)
from .stats_braking import BrakingSection
from .stats_coasting import CoastingSection
from .stats_common import (
    _DRIVING_COAST,
    NO_GMETER_NOTE,
    ROW_HEIGHT,
    ReportTable,
    num_item,
    section_heading,
    set_target_tile,
)
from .stats_corners import CornersSection
from .stats_ideal import IdealSection
from .stats_moments import MomentsSection
from .stats_straights import StraightsSection
from .stats_trust import TrustSection, accl_without_gps_reason
from .theme import C
from .widgets import DASH, NO_PLOT_MENU, Tile, WrapLabel, budget_plot_gutters, pass_step_arrows

if TYPE_CHECKING:  # the injected session — typed for readers, not imported at runtime
    from .session import Session

# DASH ("—", the "no signal" cell/tile — never a fake 0) and the stat TILE are imported from
# studio.widgets: both were this page's private inventions and both are now app vocabulary.
# The page's OWN unverified-timing banner. View ▸ Session statistics maximizes the lap panel, which
# hides the MAP — and with it the app's one prominent "Lap timing is unverified" strip — exactly on
# the surface that then paints a full page of bold statistics. So the CTA is repeated here, above
# SESSION, where it is read before any number. Same opening sentence as the map strip (one wording,
# two places); the page-specific half names what it invalidates.
PROVISIONAL_BANNER = ("Lap timing is unverified — every lap time, split and “best” on this page is "
                      "measured from an auto-fitted start/finish line. Drag it on the map to where "
                      "a lap begins.")
# The 0-lap page: the app's shared copy plus the one clause only this page can add. Without it the
# PACE/SPEED groups render as a wall of em-dashes whose only explanation is a status-bar line
# outside the maximized panel.
#
# EVERY WORD BUT THE MIDDLE CLAUSE IS data_quality's. This page's private copy had drifted furthest
# of the four (QA D2-02): it said "If the track looks right on the map, drag the start/finish line
# to where a lap begins" where the map itself said "If this is the right track, drag the
# start/finish line on the map to set where a lap begins" — the same instruction, re-typed, and it
# omitted the second way out entirely.
NO_LAPS_STATS_CLAUSE = "There are no lap statistics to show."
NO_LAPS_TEXT = (f"{data_quality.NO_LAPS_HEADLINE} {NO_LAPS_STATS_CLAUSE} "
                f"{data_quality.no_laps_body()}")
# ...and the two HALVES that render it, because one banner strip is the wrong home for all 308
# characters. `#ProvisionalBanner` is an 11 px semibold amber CALL-TO-ACTION LINE (theme.py: the
# map trust strip's actionable tier), and it was handed a paragraph: 491 px of 11 px type, the
# app's longest prose in its shortest step, while the same sentences on the four sibling panels in
# the same frame are 13 px inside a 440 px measure. So the STATEMENT stays in the banner — the one
# line the role is built for, and the line that says which page this is about — and the WHY/WHAT
# NEXT becomes prose in the app's prose step at the app's prose measure. Both halves are still
# NO_LAPS_TEXT concatenated, which is the string tests/test_state_surfaces.py holds every zero-lap
# surface to.
NO_LAPS_BANNER = f"{data_quality.NO_LAPS_HEADLINE} {NO_LAPS_STATS_CLAUSE}"
NO_LAPS_PROSE = data_quality.no_laps_body()
#: `NO_GMETER_NOTE` (in stats_common: DATA TRUST and the SPEED · G note share it) without its
#: "g-meter: " term, for the surfaces that have to explain an EMPTY g column in prose.
#: Composed from the note rather than retyped, so the page cannot come to
#: state one fact two ways — which is exactly how the defect this fixes survived #288: the note
#: said "no accelerometer in this recording" while the grid beside it said "Lat g is the
#: accelerometer". (The DATA TRUST row partitions the same constant the same way.)
NO_GMETER_CLAUSE = NO_GMETER_NOTE.partition(": ")[2].rstrip(".")


def no_gps_accl_clause(session) -> str:
    """The em-dashes on a recording that HAS an accelerometer but no GPS trace (wave 42), in DATA
    TRUST's own reason (`stats_trust.accl_without_gps_reason`) — never "no accelerometer"."""
    return (f"the accelerometer was not used: {accl_without_gps_reason(session)} — lateral g, "
            "braking g and grip are unavailable")


def gps_lateral_clause(session) -> str | None:
    """WHY this recording's lateral g is not the accelerometer's, or None when it is.

    FOUR texts on this page named the accelerometer as the lateral channel on EVERY recording, and
    on a GPS-derived meter that is simply false. #283 made the state both reachable and visible —
    `gmeter.axis_check` refuses an accelerometer whose own GRAV disagrees with its own ACCL — but
    it only taught the g-meter toggle and the DATA TRUST card to say so. Measured over the real
    `Session.load`: SEVEN of the ten bundled samples run a GPS-derived lateral axis (six carry no
    GRAV/CORI to orient an IMU with; hero8's GRAV is all zeros and is REFUSED), while both D24
    recordings measure ALIGNED at 6.1 deg and 5.9 deg and keep the accelerometer — so the wording
    had to change on the first group and could not move on the second.

    The REASON is `AxisCheck.refusal()` — the same clause the toggle and the trust card finish
    their sentences with, never a second wording for one refusal — or "no usable accelerometer",
    the words the toggle already uses for a camera that never had one (`gmeter_overlay`).

    A recording with NO g-meter at all returns None: its lateral g does not come from the GPS
    trajectory either, and the page already explains those em-dashes in NO_GMETER_NOTE."""
    if not getattr(session, "has_gmeter", False):
        return None
    if getattr(session, "gmeter_source", lambda: "accl")() != "gps":
        return None
    axis = getattr(session, "gmeter_axis", lambda: None)()
    refusal = axis.refusal() if axis is not None else None
    if refusal:
        return f"this recording's accelerometer was not used: {refusal}"
    # ...or a partial-GPS recording whose accelerometer is not shown for lack of GPS (wave 42).
    coverage = getattr(session, "gmeter_coverage", lambda: None)()
    not_shown = coverage.refusal() if coverage is not None else None
    return (f"this recording's accelerometer is not shown: {not_shown}" if not_shown
            else "no usable accelerometer")


# (The local TILE_VALUE_PT alias is gone: the step it named is theme.EMPHASIS, the tile that used
# it is widgets.Tile, and the two call sites left in this file read the token directly.)
TILES_PER_ROW = 4         # tile-grid max columns in a normal (quadrant-width) pane
TILE_MIN_PX = 148         # reflow threshold: columns = viewport width // this, clamped
#                           2..the cap (C6 — the hard-coded 4 pushed the 4th tile column,
#                           incl. the coaching digest, off-pane at the default quadrant width)
# ⌘⇧S maximizes this page into the whole window, where the 4-column cap left the tile rows
# ending ~1000 px short of the right edge. Above WIDE_PANE_PX the reflow's ceiling rises, so a
# dashboard-width pane packs the same tiles into fewer, wider rows. The 2..4 quadrant behaviour
# is untouched — this only lifts a ceiling that a quadrant never reaches.
TILES_PER_ROW_WIDE = 6
WIDE_PANE_PX = 1200       # column width from which a tile grid may run to TILES_PER_ROW_WIDE
# ...and the reflow that ceiling was standing in for. Raising the tile cap widened the ROWS; it
# could not change the fact that this page is ONE COLUMN, so at 1920x1200 the maximized dashboard
# was a 700 px strip of content with ~70 % of the canvas empty beside it — every table capped at
# its own content width, and the trend sparkline stretching 24 samples across 1850 px because it
# was the one widget with nothing to cap it. The demo's marquee keystroke produced an empty page
# with a ribbon down its left edge.
#
# So above two columns' worth of pane the page COMPOSES: the same sections, in the same order,
# dealt into 2 and then 3 columns (StatsView._place_columns). Below that — every quadrant the app
# opens at, and the whole 845x414 minimum — nothing changes at all: one column, one scroll.
# THE FLOOR FOR A COLUMN THAT HOLDS ONLY PROSE, TILES AND CHARTS — all of which reflow. It is the
# app's own prose measure: the width this page was designed at (the 1280x800 quadrant gives it 445,
# and 421 inside its gutters), what the zero-lap paragraphs and the ideal-lap notes are capped to,
# and wide enough for three tiles and the DATA TRUST card's term/value split.
#
# IT IS A FLOOR AND NOT THE ANSWER, and that distinction is this page's P1. A column that holds a
# REPORT TABLE cannot be set at a prose measure: the tables are content-sized and do not reflow —
# they scroll (see ReportTable) — so a column narrower than one of them does not wrap it, it HIDES
# its rightmost columns behind an inner scrollbar. Measured on D24 the five tables want
# 345 / 532 / 541 / 610 / 718 px, against the 440 this constant declares. Composing on this number
# alone lost `Apex best · Apex med · Grip %` off CORNERS, `Trap med · Exit Δ` off STRAIGHTS,
# `Brake s · Coast s` off PER LAP and `m later` off BRAKING at the app's DEFAULT 1440x900 window,
# and truncated CORNERS mid-digit ("73.6 | 67.") at 1920x1200 — data the single-column page shows.
#
# So the packer asks each section group what its widest NON-REFLOWING member needs
# (_group_min_width) and only composes an arrangement every column of which can be given it.
PAGE_COL_MIN_PX = theme.EMPTY_MEASURE_PX
PAGE_COL_GAP = theme.SPACE_XL   # between two section columns: the page's own large-surface step
# The candidate compositions, in preference order. Each entry is the GRID COLUMNS; each grid column
# lists the section groups stacked in it, top to bottom. Read down and then across, every one of
# them is the same page in the same order — that is what makes them interchangeable at all.
#
# THE TWO 2-COLUMN FORMS ARE NOT REDUNDANT. Group 1 carries the 718 px CORNERS table, so a
# composition that gives it a column of its own needs 718 + 610 + gutters = 1376 px of pane, which
# the 1440x900 window has (1420) and the 1280x800 one (1260) does not. The second form stacks
# groups 1 and 2 in ONE column — the widest, since both live there — and needs only 440 + 718 =
# 1206, so the smaller window still composes instead of falling back to a 1260 px page with a
# 700 px strip of content on it.
#
# The balanced form is preferred where both fit, and "balanced" is measured rather than assumed:
# on D24 at the 718/718/654 px columns 1440x900 gives, the three groups stand 983 / 907 / 1338 px
# tall — group 3 is the TALLEST, not the middle one. So 1+2 beside 3 is 1914 | 1338 (1.43x) where
# 1 beside 2+3 is 983 | 2269 (2.31x).
#
# ...and preferred is not the same as always chosen. Group 3 holds PER LAP, one row per clean lap
# and uncapped, so its height is a function of the RECORDING: at 65 laps (the owner's 0062) it is
# 2334 px against a 1894 px stack, and the form that spans it opens a 130 px band in the column
# beside it. `_span_fits` measures that per session and falls through to form #3 — which stacks
# both growing groups together and spans the one that does not grow, so it cannot band by
# construction. Form order is a preference; the fit is a measurement.
PAGE_LAYOUTS = (
    ((0,), (1,), (2,)),      # three columns
    ((0, 1), (2,)),          # two, the balanced pairing
    ((0,), (1, 2)),          # two, when the widest table cannot be given a column to itself
    ((0, 1, 2),),            # one — the quadrant page, and untouched by any of this
)
PAGE_COLS_MAX = max(len(layout) for layout in PAGE_LAYOUTS)
GG_GROUP = 1              # the section group the friction circle lives in (it sizes from ITS column)
BAND_GROUP = GG_GROUP     # …and the distribution charts, which sit in the same column, above it
GG_HEIGHT = 220           # px; the friction-circle plot's height in a normal pane
GG_HEIGHT_WIDE = 300      # …and in a dashboard-width one (it is the page's only chart)
# The plot's width is set EXPLICITLY (2:1 around the aspect-locked circle, leaving the axis
# labels their gutter) rather than left to pyqtgraph's sizeHint, which is devicePixelRatio-
# dependent: the identical 1440x900 logical window laid the plot out 440 px wide at DPR 1 and
# 300 px at DPR 2. A fixed logical width renders the same at both.
GG_ASPECT = 2.0
# …and the heights above are a CEILING, not the answer: 220 px at 2:1 is 440 px of pinned width,
# which is wider than this page's own pane at 1280x800 (445 px less the gutters) and 196 px wider
# than it at the app's 845x414 minimum. Pinned in both axes and wider than its pane, the friction
# circle was the last thing on the page still forcing a horizontal scroll once the report tables
# stopped. So _set_gg_size takes min(ceiling, what the pane can give), which keeps the plot square
# with its own axes, keeps both dimensions EXPLICIT (the DPR contract above), and lets the one
# chart on the page be the thing that yields — the section is never hidden, only sized.
GG_MIN_HEIGHT = 120       # below this the cloud stops being readable; the page h-scrolls instead
# The PACE trend sparkline's height (absorbed from the retired ConsistencyPanel — its content lives
# here now). A DERIVATION, not a picked 96, and the derivation is the same move theme.py makes for
# ICON_PX (= SPACE_L) and GRID_ROW_H (= CTRL_H): an emergent number becomes a declared one by being
# spelled as the step it already was, with the sentence it never had.
#
# WHY TWO STEPS OF SPACE_3XL. SPACE_3XL is what the scale spends when a surface is large enough to
# need room of its own, and this strip is two of them: measured on the shipped widget, the 96 is a
# 71.5 px DATA BAND plus a 23 px bottom axis plus the 4 px of border every QGraphicsView in this app
# reserves so a focus ring costs no re-layout (see the QGraphicsView rule in theme.py). The band is
# the part that has to be big enough — the y axis prints the fastest and slowest lap at its two ends
# and the curve has to show a slope between them — and one step under a bottom axis would leave it
# 24 px, two label rows, which is a line rather than a trend.
#
# It was the last genuine off-scale literal in `studio/` (tests/test_design_system.py listed it by
# name as the stats lane's, the one entry of seven that was not an extent excuse). The rendered
# height is unchanged: this is the same 96 px, said in the app's own units.
SPARK_HEIGHT = 2 * theme.SPACE_3XL
SPARK_AXIS_FONT = 10      # tabular tick font for the sparkline's min/max + first/last labels
SPARK_Y_PAD_FRAC = 0.12   # vertical headroom so extreme dots/labels aren't clipped
# The left axis's fixed width, so the curve doesn't jump across sessions — it holds an "m:ss.mmm"
# label. Named because the width cap below is measured from it.
SPARK_AXIS_W = 58
# A SAMPLE'S SHARE OF THE PLOT. The sparkline was the one widget on this page with no width of its
# own: every table caps itself at its content and the friction circle is pinned in both axes, so on
# the maximized dashboard 24 laps were stretched across 1850 px of chart — a slope drawn at 77 px
# per lap, which is not a trend line, it is a mountain range. A step, not a picked number: SPACE_XL
# is ~3x the 7 px PB dot, so consecutive PB laps read as two dots rather than a chain, and 24 laps
# then ask for 634 px — about the column this page now composes into.
SPARK_PX_PER_LAP = theme.SPACE_XL
# Tukey's upper fence — q3 + this x IQR — above which a lap is not the top of the session's range,
# it is an outlier. A FENCE and not a percentile because a fence is SELF-LIMITING: on a session
# with no traffic lap it sits above the slowest lap and nothing is clipped at all, which no fixed
# percentile can promise (p95 of 24 clean laps lands at 1:11.556 here — under the maximum, so it
# would clip the slowest lap of every session ever recorded, outlier or not).
#
# 3.0, WHICH IS TUKEY'S "FAR OUT", NOT HIS 1.5. Both were measured on D24's 24 clean laps
# (q1 1:08.822, q3 1:09.855, IQR 1.033): 1.5 fences at 1:11.405 and withholds TWO laps — including
# a 1:11.786 that is merely a slow lap — for a 2.025 s frame; 3.0 fences at 1:12.955 and withholds
# exactly the one 1:17.136 traffic lap for a 3.558 s frame, against 8.908 s unfenced. Anything
# outside the frame is data the reader is not being shown, so the multiplier that recovers 60 % of
# the vertical range while hiding ONE lap beats the one that recovers 77 % by hiding two.
SPARK_OUTLIER_IQR = 3.0
SPARK_MIN_FOR_FENCE = 6   # quartiles of fewer laps than this describe nothing; show them all
# SESSION's duration tile and SPEED · G's slowest-point tile: one caption each, shared with the
# exported summary (export_data mirrors the page's rows) so the two never name one number twice.
DURATION_CAPTION = stats_service.DURATION_CAPTION
VMIN_CAPTION = stats_service.VMIN_CAPTION


def slowest_corner_tip(slow, unit, u_label) -> str:
    """The slowest-point tile's hover: what the typical is a median of, and the one slowest
    moment it deliberately is not, with its lap (LOOK-12)."""
    base = ("Your typical lap's slowest speed — the median, over your clean laps, of each lap's "
            "minimum, wherever on the lap it fell. That is usually in the tightest corner, but it "
            "is a point, not a corner: CORNERS' apex speeds can differ. STINTS' Slowest point is "
            "the same figure per run.")
    if slow is None:
        return base
    typical, n, low, low_lap = slow
    return (f"{base} Over {plural(n, 'clean lap')} here. The single slowest moment was "
            f"{units.convert_speed(low, unit):.1f} {u_label} on lap {low_lap + 1}: one lap, not "
            "how you drive the corner (traffic, a mistake or an off can put a lap there).")


SPARK_TOOLTIP = ("Lap-time trend over the clean laps (GPS-dropout ⚠ laps excluded). "
                 "Highlighted dots mark session-best (PB) laps; the dashed line is the "
                 "session best (the floor). Y labels: fastest / slowest lap.")
# ...and what the y axis says when the frame is fenced, appended to the tooltip. The labels stop
# being "fastest / slowest lap" the moment a lap is left out of the frame, and a chart whose axis
# quietly stops meaning what its tooltip says is worse than an unreadable one.
SPARK_OUTLIER_TIP = ("\n\n{n} slower than the rest of the session and left out of the frame "
                     "(up to {slowest}) — marked at the top. The y labels are the fastest and "
                     "slowest lap IN the frame, so the other {kept} keep the full height.")
GG_DOT_ALPHA = 90         # scatter alpha (0-255): a cloud, not 4000 opaque dots
GG_RING_STEP = 0.5        # g; concentric reference rings every half g
# --------------------------------------------------------------- the DISTRIBUTIONS charts
# Height: ONE SPACE_3XL more than the trend sparkline, and for the reason SPARK_HEIGHT spells out
# at length — the strip is a data band plus a bottom axis plus the 4 px of border every
# QGraphicsView in this app reserves for its focus ring. This one carries THREE series stacked in
# the same band (the bars and two outlines) rather than a curve and its dots, and it is read for
# the SHAPE of a profile rather than for a slope between two labelled ends, so it gets the step the
# sparkline could not spend.
BAND_HEIGHT = 3 * theme.SPACE_3XL
BAND_AXIS_FONT = 10       # tabular tick font, the friction circle's and the sparkline's
BAND_AXIS_W = 34          # left-axis width for a "NN s" label — the y axis prints two, 0 and the max
BAND_FILL_ALPHA = 90      # the bars' fill (0-255): the friction cloud's alpha, same identity hue
BAND_BAR_FRAC = 0.86      # bar width as a share of the band, so adjacent bars read as separate
BAND_Y_PAD_FRAC = 0.12    # headroom over the fullest band (the sparkline's own pad)
BAND_MAX_TICKS = 6        # x labels: a band per bar would be 20 labels in a 440 px column
# A BAND'S SHARE OF THE PLOT, the sparkline's SPARK_PX_PER_LAP argument applied to a bar: with 13
# bands a maximized 1728 px dashboard would otherwise set each bar 130 px wide, which stops being a
# distribution and becomes a bar chart of thirteen things. SPACE_2XL is ~1.3x the widest tick label
# this axis prints, so consecutive labels never touch at the cap.
BAND_PX_PER_BAND = theme.SPACE_2XL
# THE WEIGHTING IS IN THE HEADING, not only in a tooltip: "s per lap" is what every bar on both
# charts is, and it is the one fact that makes them comparable to each other and to the lap times
# elsewhere on the page. The sibling headings already carry their unit the same way ("SPEED · G",
# "CORNERS · speeds in km/h").
BAND_SECTION = "DISTRIBUTIONS · s per lap"
BAND_SPEED_LABEL = "speed ({unit})"
BAND_LAT_LABEL = "lateral g<br>− right · + left"   # the friction circle's own axis wording
# The group's disclosure, in THREE clauses assembled per refresh (see _refresh_bands) rather than
# one paragraph. A recording with no accelerometer draws no lateral chart, and a paragraph that
# went on describing the accelerometer's filter under a chart that is not on screen would be the
# page telling a reader about a thing it had decided not to show them.
#
# It is stated in the GROUP and not only on hover, which is the same rule the peak-braking-g tile's
# window follows: a histogram of a filtered channel owes the reader its filter exactly the way a
# maximum owes its window. The rate and the window are READ from gmeter, never retyped, so the copy
# cannot drift from the signal it describes.
#
# SHORT ON THE FACE, THE METHOD ON THE HOVER (QA 2026-09-26, "also long"): the face keeps what each
# chart is and the lateral channel's filter (the argument above), one clause each; the weighting,
# the sampling and the resampling are the note's tooltip (BAND_METHOD_*), assembled the same way.
BAND_NOTE_BARS = "Bars: your average clean lap's seconds in each band."
BAND_NOTE_SPEED = "Speed: the 10 Hz GPS trace."
BAND_NOTE_LAT = f"Lateral g: the accelerometer, smoothed over {gmeter.LAT_SMOOTH_S:g} s."
BAND_METHOD_BARS = (
    "Bars are your average clean lap: the seconds it spends in each band, weighted by TIME and not "
    "by sample count, so a chart's bands sum to that lap's measured time (a GPS dropout is an "
    "absence rather than a band, and those laps are out of both charts).")
BAND_METHOD_SPEED = (
    "Speed comes from the 10 Hz GPS trace, where every sample is a real 100 ms of driving.")
BAND_METHOD_LAT = (
    f"Lateral g comes from the accelerometer, which the g-meter boxcars over "
    f"{gmeter.LAT_SMOOTH_S:g} s and resamples to {gmeter.OUTPUT_HZ:g} Hz before anything reads it "
    f"— five times the GPS rate, which is why the distribution is worth drawing at all, but a "
    f"filtered series and not the sensor's raw 200 Hz.")


def band_note_lat_gps_short(why: str) -> str:
    """BAND_NOTE_LAT's face for a GPS-derived lateral axis; the method is `band_note_lat_gps`."""
    return f"Lateral g: derived from the GPS path ({why})."


def band_note_lat_gps(why: str) -> str:
    """BAND_NOTE_LAT for a recording whose lateral axis is derived from the GPS trajectory.

    Every claim above is false here, not just the sensor's name: `_resample_gps_only` takes speed
    x yaw-rate off the 10 Hz trace, so LAT_SMOOTH_S never runs, the 200 Hz the copy disowns was
    never read, and "five times the GPS rate" describes an interpolation rather than five times
    the measurement. The output grid is still OUTPUT_HZ, read from the constant like its sibling."""
    return (f"Lateral g is derived from the GPS trajectory on this recording ({why}): speed x yaw "
            f"rate off the same 10 Hz trace as the speed chart, resampled to "
            f"{gmeter.OUTPUT_HZ:g} Hz. It is not an accelerometer reading and carries none of the "
            f"accelerometer's filter chain, so these bands resolve what 10 Hz of GPS can see — "
            f"the shape of the distribution rather than its fine structure.")


# ...and the second half, filled per refresh because it names the sample (see _refresh_bands).
BAND_SPLIT_NOTE = ("Outlines: your fastest {n} clean laps (median {fast}) against your slowest {n} "
                   "(median {slow}) — solid is faster, dashed is slower.")
BAND_NO_SPLIT_NOTE = ("Only {n} — a fastest-vs-slowest comparison needs {need}, so this is the "
                      "session's own profile with nothing to compare it against yet.")
# WHY POOLED GROUPS AND NOT THE BEST LAP AGAINST THE MEDIAN LAP, on the surface where a reader would
# otherwise ask for exactly that. The numbers are stats.SPLIT_DENOM's, measured on the two D24
# recordings; they are quoted here because the refutation is the interesting half of this chart.
BAND_TOOLTIP = (
    "Where a lap's time actually goes, band by band — the distribution the SPEED · G peaks above "
    "are only the last bar of.\n\n"
    "The comparison pools QUARTILES rather than showing your best lap against your median lap, "
    "because a single pair does not separate: measured over the clean laps of two real recordings "
    "the best lap's profile differs from the median lap's by no more than two laps picked at "
    "random do (the 60th and 54th percentile of every clean pair, for speed). Pooling a quarter of "
    "the session a side cuts the lap-to-lap noise without touching the fast/slow difference, and "
    "the split then clears a shuffled-label null on both recordings.\n\n"
    "There is deliberately no braking-g distribution beside these two. The braking axis is the "
    f"GPS speed derivative smoothed over {gmeter.LONG_SMOOTH_S:g} s (the IMU forward axis is "
    "vibration-inflated), so its shape is largely the smoother's; it also separated fastest from "
    "slowest more weakly than either chart here. The friction circle below shows that axis "
    "against this one.")
# Speed units live in the PER-LAP section label (one place), keeping the columns narrow
# enough that the whole table fits the quadrant with no clipped column.
LAP_COLUMNS = ["Lap", "Time", "Vmax", "Avg", "Min", "Lat g", "Brk g", "Brake s", "Coast s"]


# The pace-trend verdict band moved to `stats.TREND_STEADY_BAND`, beside the statistic it
# qualifies: the exported report and the clipboard summary print the same verdict off the same
# slope, and export_data is Qt-free by contract so it cannot reach into this module.
SECTOR_COLUMNS = ["Sector", "Best", "Median", "σ (s)"]
# Copy #10 (QA 2026-09-26): "Min" beside Best and Median read as a lap time — it is the slowest
# corner's speed — and "Pace/lap" / "Min/lap" named a slope by its unit. Two-line headers, because
# the table must stay whole in the owner's 599 px pane at 1280x800 (583 px measured). "point", not
# "corner": each lap's slowest sample wherever it fell, the SPEED · G tile's figure (VMIN_CAPTION).
STINT_PACE_TREND, STINT_VMIN, STINT_VMIN_TREND = (
    "Lap time\nchange/lap", "Slowest\npoint", "Slowest point\nchange/lap")
STINT_COLUMNS = ["Run", "Laps", "Best", "Median", "σ (s)", STINT_PACE_TREND, STINT_VMIN,
                 STINT_VMIN_TREND]
STINTS_TOOLTIP = (
    "Each RUN on track and how it went. A run ends where the recording holds time that was not "
    "analysed as a lap — a pit stop, a spin, laps a GPS dropout flagged — and the threshold is "
    f"{stats_service.STINT_GAP_LAPS:g} median laps' worth of it (never under "
    f"{stats_service.STINT_GAP_MIN_S:g} s), so it means the same thing on a 25 s kart circuit as "
    "on a 4-minute one.\n\n"
    "IS IT YOU OR THE TYRES? The last two columns are the answer, side by side and with no "
    "verdict attached. Lap time change/lap is how the LAP TIME is trending through the run; "
    "Slowest point change/lap is the same fit over the slowest speed of each lap (Slowest "
    "point: its median over the run). Lap time fading while the slowest-point speed falls "
    "away with it is grip going off. Lap time fading while the slowest-point speed holds — and "
    "σ widening — "
    "is the driver. Both are suppressed under "
    f"{stats_service.TREND_MIN_LAPS} laps, and a slope inside "
    f"±{stats_service.TREND_STEADY_BAND:g} s / ±{stats_service.VMIN_STEADY_BAND:g} prints as flat "
    "because that is what shuffling the laps of the owner's own recordings produces.")
#: Columns either side of the per-sector ones in the SPLITS grid: the lap id, then the lap time.
SPLIT_LEAD_COLUMNS = ["Lap"]
SPLIT_TAIL_COLUMNS = ["Lap time"]
SPLITS_TOOLTIP = (
    "The paddock view: every clean lap down the page, every sector across it. A cell is that "
    "lap's time through that sector — ★ and the session-best purple on the quickest, the behind "
    "hue and ▼ where a lap gave away notably more than your TYPICAL lap through the same "
    "sector.\n\n"
    "TWO ANCHORS, ON PURPOSE. The ★ is the target: the quickest anyone went. The behind mark is "
    "measured against that sector's MEDIAN, scaled by that sector's own spread (its 90th "
    f"percentile above the median, floored at {stats_service.MATRIX_SCALE_MIN_S:.2f} s), because a "
    "minimum cannot answer 'which lap lost time here'. Measured with three lines on D24: S2's "
    "best is 15.40 s against a 16.70 s median — one lap 0.8 s clear of every other — and marking "
    "against it flagged 14 of that column's 38 cells for being ordinary. The floor stops the "
    "percentile becoming a rank: where every lap is within a tenth, nothing is marked. It is only "
    "where a ▼ starts to be drawn, not the step two splits read level within (Quickest passes "
    "gives that). Hover any cell for both numbers.")
#: The line under the SPLITS grid — the sample it is over, stated where the grid is read.
SPLITS_NOTE = ("{n} clean laps × {c} sectors. ★ is the sector's best to the hundredth (Quickest "
               "passes, on the Corners tab, says how many laps are level with it); ▼ is {scale} or more "
               "slower than that sector's own typical lap, each sector scaled by its own spread.")
#: CORNERS BY LAP's lead columns, the lap and its time — frozen at the left edge while the corner
#: columns scroll under them (LOOK-8, QA 2026-09-26: at the owner's 683 px pane the lap time and
#: C10-C12 were off-screen together, so no row could be read whole).
CORNER_GRID_LEAD_COLUMNS = SPLIT_LEAD_COLUMNS + SPLIT_TAIL_COLUMNS
# The CORNERS BY LAP grid: the SPLITS grid's idiom over the detected corners, which unlike sector
# lines exist on every recording the owner has. Its one difference from SPLITS — the muted,
# never-marked cell — and its missing ★ are measured, not styled: see stats.CornerMatrix.
_SHARE_WORDS = {0.25: "¼", 0.5: "½", 0.75: "¾"}


def heat_share(f: float) -> str:
    """A MATRIX_HEAT_STEPS fraction as the page prints it — read from the constant, never typed, so
    the copy moves with the band (¾ for 0.75; a decimal for any fraction without a glyph)."""
    return _SHARE_WORDS.get(f, f"{f:g}")


# What a playable CORNERS BY LAP cell's hover adds: the click is the cell's pass, played.
GRID_PLAY_CLAUSE = "\nClick to play this lap's pass through the corner."
CORNER_GRID_TOOLTIP = (
    "Every clean lap down the page, every corner across it. A cell is that lap's time through that "
    "corner — the same number the Corners page shows for the lap. The ▼ and the deepest shade mark a lap "
    "that gave away notably more than your TYPICAL lap through the same corner: its median, scaled "
    f"by that corner's own spread (its {stats_service.MATRIX_SCALE_PCT:g}th percentile above the "
    f"median, floored at {stats_service.MATRIX_SCALE_MIN_S:.2f} s) — the SPLITS grid's rule, so a "
    "▼ means the same thing on both.\n\n"
    "MUTED CELLS ARE NEVER MARKED. A lap's corner windows are placed by matching its line to your "
    f"best lap's on the track; an edge with no match within {corners.SPATIAL_MATCH_MAX_M:g} m is "
    "interpolated between its neighbours instead. " + provenance.CORNER_MATCH_DRIFT + " "
    "Timed a second, independent way — the moment the lap crosses a gate drawn across the track "
    "at each edge — interpolated cells were a median 0.22 s off (up to 0.89 s) on the owner's "
    "38-lap recording before a September 2026 change to corner matching, as large as the mark "
    "itself, against 0.004 s for matched ones; that change — the drift correction just described "
    "— left far fewer cells interpolated, and the figure has not been re-measured since. "
    "They are shown, because they are the lap's real reading, but they never carry a ▼ and never "
    "count towards the typical. The CORNERS table above counts the same matched cells, so its "
    "Median is this typical wherever a corner has one.\n\n"
    "THE SHADING is the same rule, graded: a cell's gap to that typical as a SHARE OF THAT "
    f"CORNER'S ▼ STEP. Light from {heat_share(stats_service.MATRIX_HEAT_STEPS[0])} of the step "
    "either way, full at the whole step — exactly where the ▼ is, so every ▼ is the deepest shade "
    "and nothing short of one is. The behind hue is slower than usual, the ahead hue quicker. Where "
    "a corner's step is above the floor it is that corner's own "
    f"{stats_service.MATRIX_SCALE_PCT:g}th-percentile deviation, so about "
    f"{100 - stats_service.MATRIX_SCALE_PCT:g} % of laps carry the ▼ there by construction: the "
    "shade grades your slowest passes through it, it does not prove a mistake. Muted cells are "
    "never shaded.\n\n"
    "NO PER-CORNER ★. The ★ on a lap number is your best lap, as on PER LAP — the lap every corner "
    "window here is matched to. The quickest time through each corner is the CORNERS table's Best "
    "above; this grid answers a different question — which laps lost time, and where.")
# The shade's two hues, NAMED in the note under the grid (one name per palette, never a hex: the
# colours themselves come from theme.heat_fill at render time).
HEAT_HUE_WORDS = {theme.PALETTE_STANDARD: ("red", "green"),
                  theme.PALETTE_COLORBLIND: ("orange", "blue")}


def heat_clause(level: int, scale) -> str:
    """The sentence a CORNERS BY LAP cell's tooltip adds for its shade (stats.CornerMatrix.heat)."""
    if scale is None:
        return ""
    step = f"this corner's ▼ step ({scale:.2f} s)"
    first = heat_share(stats_service.MATRIX_HEAT_STEPS[0])
    if level == 0:
        return f" Less than {first} of {step} either way, so not shaded."
    way = "slower" if level > 0 else "quicker"
    if abs(level) == len(stats_service.MATRIX_HEAT_STEPS):
        return f" {way.capitalize()} by the whole of {step} or more: the deepest shade."
    share = heat_share(stats_service.MATRIX_HEAT_STEPS[abs(level) - 1])
    return f" {way.capitalize()} by at least {share} of {step}: the lighter shade."

GG_TOOLTIP = ("The friction circle: every g-meter sample on the valid laps — lateral g across, "
              "longitudinal g up (accelerating) / down (braking). A driver using the tyre "
              "fills the rim of the circle; rings every 0.5 g. The dashed envelope ring is taken "
              "over the clean laps only: a ⚠ lap's samples are drawn, not counted. "
              "Longitudinal is the validated "
              "GPS-derived signal (the IMU forward axis is vibration-inflated), smoothed over "
              f"{gmeter.LONG_SMOOTH_S:g} s — so the cloud's top and bottom are SUSTAINED "
              "braking and acceleration, not the instantaneous spikes a raw derivative shows.\n\n"
              # The ONE surface where the two windows meet in a single quantity, so the one that
              # owes the reader both. The dashed ring says "p98 of combined g" and combined g is
              # the hypot of a 200 Hz accelerometer and a 10 Hz GPS derivative, filtered over
              # different spans: the height of this cloud is a more heavily smoothed measurement
              # than its width, and the percentages are the measured size of that (see
              # gmeter's ONE MAGNITUDE, TWO WINDOWS block). Both windows are COMPOSED from the
              # constants, never typed, for the reason the peak-braking tile's window is.
              "The two axes are not on one window. Lateral is the accelerometer boxcarred over "
              f"{gmeter.LAT_SMOOTH_S:g} s; longitudinal is the GPS derivative over "
              f"{gmeter.LONG_SMOOTH_S:g} s — so combined g, including the dashed envelope ring, "
              "has no single window: this cloud is smoothed more in height than in width. "
              "Measured on two recordings, putting both axes on the lateral's window leaves the "
              "width untouched and grows the braking extent 9-13 % and the acceleration extent "
              "22-26 %. Read the circle for WHERE you load the tyre, not for an exact aspect "
              "ratio.")


def gg_tooltip_gps(why: str) -> str:
    """GG_TOOLTIP for a GPS-derived meter, where BOTH axes change provenance rather than one.

    The constant above is built on the shipped IMU meter: an accelerometer lateral against the
    `long_g_gps` display series. On this path `gmeter.compute` returns `_resample_gps_only`, which
    leaves `long_g_gps` None — so the ONE MAGNITUDE, TWO WINDOWS paragraph describes a filter pair
    this cloud never went through, and repeating it here would trade one false sentence for two."""
    return ("The friction circle: every g-meter sample on the valid laps — lateral g across, "
            "longitudinal g up (accelerating) / down (braking). A driver using the tyre fills the "
            "rim of the circle; rings every 0.5 g. The dashed envelope ring is taken over the "
            "clean laps only: a ⚠ lap's samples are drawn, not counted.\n\n"
            f"BOTH AXES ARE DERIVED FROM THE GPS TRAJECTORY on this recording ({why}), so neither "
            f"is an accelerometer reading: lateral is speed x yaw rate, longitudinal the speed "
            f"derivative, both taken off the same 10 Hz trace and resampled to "
            f"{gmeter.OUTPUT_HZ:g} Hz. The two different windows an IMU-driven meter mixes are "
            f"absent here — and so is that meter's resolution, because 10 Hz cannot see a spike. "
            f"Read the circle for WHERE you load the tyre, not for an exact extent.")
# The plot ships two kinds of ring and no way to tell them apart from the picture: the solid ones
# are a fixed 0.5 g rule, the dashed one is a MEASURED result. Both axes now carry a name and a
# unit too (they read "-2.0 / +0.0 / +2.0" and nothing else before).
# STACKED, and that is a measurement rather than a style choice. pyqtgraph rotates a left-axis
# title, so its LENGTH is consumed vertically: set on one line, "longitudinal g  (− braking · +
# accelerating)" is a 304 px box inside an axis 173 px tall in the quadrant (253 maximized), and
# 88 px of it — both ends, including the word "accelerating" — was painted outside the plot at
# every size the page has ever shipped. A <br> costs thickness, which this axis has to spare, and
# buys length, which it does not: the longest line is now ~95 px against 173. The x title is
# stacked to match, so the two axes read as one pair rather than one wrapped and one not.
GG_AXIS_X = "lateral g<br>− right · + left"
GG_AXIS_Y = "longitudinal g<br>− braking<br>+ accelerating"
GG_KEY_RINGS = "solid rings: 0.5 g steps"
# ================================ ONE AXIS, THREE FILTERS, AND A LAP ROW PRINTS TWO OF THEM
# `driving_channels`'s FOUR LONGITUDINAL SERIES block is the source-level version of this, and
# #271 left the user-facing half undone because it lives here. The short form: the same physical
# quantity — deceleration along the kart — reaches this page through three different filters.
#
#   * the DISPLAY series (gmeter.long_g_gps): the GPS speed derivative boxcarred over
#     LONG_SMOOTH_S and resampled to the g-meter's own rate. It is what "peak braking g", the
#     `Brk g` column, the friction circle and its p98 envelope are made of.
#   * the ONSET series (_signal.speed_long_g, called by driving_channels): the SAME derivative
#     with NO window, rebuilt per lap on that lap's own ~10 Hz fixes. It is what every brake event
#     — the events `Brake s` and the two braking DRIVING tiles are measured inside, the BRAKING
#     table's commit %, the map's brake glyphs and the coaching rows' braking cause — is made of.
#   * the BAND series (that same derivative boxcarred over driving.COAST_SMOOTH_S, #275): what
#     every COAST span — `Coast s` and the two coasting DRIVING tiles — is made of. It exists
#     because the coast band is narrower than the onset series' own noise, so on that series a
#     band run lasted 2 samples where MIN_COAST_S needs 4 and the reported coast was 5.9 % / 4.5 %
#     of the real band time. THE THIRD FILTER IS WHY THE COPY BELOW SPLITS BRAKE FROM COAST.
#     Since LOOK-2 it also times the braking: `Brake s` and the braking tile are the time INSIDE
#     each event that this series is at or past theta_b (driving.brake_time), not the event's
#     span, which runs through the lift-off tail. Coast and brake time are the two sides of theta_b
#     on this one series, so no moment is counted as both.
#
# MEASURED, and it is visible in one row. On the D24 0060 pair (38 valid laps) a brake event's own
# peak deceleration exceeds the "peak braking g" printed on the SAME lap row on 37 of 38 laps, at a
# median ratio of 1.258 (0.862 -> 1.081 g); on 0062 (65 laps) it is 65 of 65 at 1.244 (0.652 ->
# 0.811 g). The session maxima the SPEED · G tile prints are 1.266 g and 1.076 g against largest
# event peaks of 1.943 g and 1.535 g. Neither number is wrong — a window can only lower a peak, and
# a sustained maximum is the honest thing for a tile to print — but a page that shows both and
# names neither is a page contradicting itself, which is the same defect #237 fixed by separating
# the priority glyph from the trust glyph.
#
# THE COPY NAMES THE INSTRUMENT, NOT THE MEASUREMENT. Windows, bands and minimum durations are
# COMPOSED from `gmeter` / `driving` constants and never typed (the §5.5 lesson: a constant typed
# into honesty copy rots), and the coast text deliberately characterises no coast MAGNITUDE — the
# band, the minimum duration and the window are what a coast IS, and a sentence about today's
# number would rot the next time the detector moves. The measured ratios above live in this
# comment, where they cannot reach the user and rot.
#
# ...AND THE INSTRUMENT ITSELF ROTTED ANYWAY, ONE PR LATER, WHICH IS THE REASON THE COAST NOW GETS
# ITS OWN CLAUSE RATHER THAN SHARING THE BRAKE'S. This block shipped in #276 saying brake and coast
# both run on the derivative "with NO smoothing window"; #275 landed the very next merge and gave
# the coast band a pre-threshold boxcar of its own (`driving.COAST_SMOOTH_S`, 0.50 s) because the
# band is narrower than that derivative's own noise. Both PRs were green — the suite ASSERTED the
# sentence — and the page then told the reader the `coasting / lap · median` tile carried no
# window while the exported DRIVING note beside it (`driving.coast_instrument`, which #275 did
# update) stated a 0.50 s one. Measured on ~/Desktop/D24 GX020060+GX030060: the tile reads 2.6 s,
# and the window it denied is WIDER than the LONG_SMOOTH_S one the same sentence contrasted itself
# against. Brake and coast are two instruments off one series; the copy now splits where they do.
# ASSEMBLED FROM PARTS rather than written twice, because exactly ONE clause of it changes with
# the g source: the contrast between this detector's bare derivative and the window the tiles
# above are drawn on. On a GPS-derived meter those tiles carry no such window either (`long_g_gps`
# is built only on the IMU path), so the sentence was comparing itself to a filter that is not
# there. Composing both versions from the same four pieces means the coast paragraph — the one
# #275 already rotted once — cannot drift between them.
#
# TRIMMED, FACTS KEPT (QA 2026-09-26: 600+ characters that opened with an engineering caveat). It
# now opens with what the four tiles ARE, then the brake instrument (threshold, hysteresis, the
# re-fused manoeuvre, the unwindowed onset and #421's time-at-threshold), then the coast one.
_DRIVING_INTRO = (
    "Braking / lap is your time ON THE BRAKES and brake events / lap how often you braked; the two "
    "coasting tiles are off-power time. All four are DETECTED on each lap's own ~10 Hz GPS fixes "
    "(the speed's rate of change), not read off the tiles above, and brake and coast read that "
    "rate through different windows, because the two tests have opposite shapes.\n\n"
    "A BRAKE EVENT opens when the deceleration passes this session's OWN brake threshold (derived "
    "from this recording's braking, not fixed) and is released on hysteresis; the fragments of "
    "one braking manoeuvre are re-fused into one event. Onsets are found with NO smoothing window "
    "at all")
_DRIVING_IMU_CONTRAST = (
    f", unlike the {gmeter.LONG_SMOOTH_S:g} s one the peak-braking tile and the friction circle "
    "above are drawn on")
# Its noise sentence (TRUTH-7, MOAT-4): where the truth is known, GPS noise lengthens the time on
# the brakes on almost every lap, and tests/test_truth_matrix.py's row 7 (`brake.mean`, stated)
# pins how much per noise level. No figure on screen: the synthetic's seconds are not a real
# recording's. The GPS-derived variant below composes the same tail, and the noise is as real there.
_DRIVING_BRAKE_TAIL = (
    ": an onset is a step, and a centred window smears exactly the thing being detected.\n\n"
    "ON THE BRAKES is NOT an event's length: the hysteresis holds an event open until the "
    f"deceleration falls under {driving.RELEASE_RATIO:g} × the threshold, through the light "
    "lead-in and the lift-off tail, and one event can bridge two applications. The time counts "
    "only where the deceleration, smoothed over the "
    f"{driving.COAST_SMOOTH_S:g} s window the coasting figures use, is at or past the threshold "
    "— the other side of the coast band, so no moment is both. GPS noise adds time on the "
    "brakes, so the same driving reads more on a noisier recording: compare it only between "
    "sessions of similar GPS quality. BRAKE EVENTS counts the events, "
    "one per brake glyph on the map: two applications with no hard return to power between them "
    "can count once, and a brief dab counts too.\n\n")
# _DRIVING_COAST, the fourth piece, is in `stats_common`: the COASTING section's tooltip closes
# with the same paragraph, so the two cannot word the coast differently.
DRIVING_TOOLTIP = _DRIVING_INTRO + _DRIVING_IMU_CONTRAST + _DRIVING_BRAKE_TAIL + _DRIVING_COAST


def driving_tooltip_gps(why: str) -> str:
    """DRIVING_TOOLTIP for a GPS-derived meter, where the IMU contrast has nothing to contrast to.

    The detector itself is unchanged and the coast window is real on this path too:
    `driving_channels` rebuilds both series from the resampled speed when there is no
    `long_g_gps`. Only the comparison moves — the window it pointed at is absent from the tiles it
    pointed at, which is the same defect #288 fixed one surface over."""
    return (_DRIVING_INTRO
            + f" — and on this recording that is no longer a contrast with the tiles above: THE "
              f"G-METER IS DERIVED FROM THE GPS TRAJECTORY ({why}), so the "
              f"{gmeter.LONG_SMOOTH_S:g} s window the peak-braking tile and the friction circle "
              f"carry on an IMU-driven meter is absent from them too"
            + _DRIVING_BRAKE_TAIL + _DRIVING_COAST)


LAP_TABLE_TOOLTIP = ("Per-lap statistics over the valid laps. Vmax from the lap's own GPS "
                     "speed; Avg is its distance over its time. ★ marks the session-best "
                     f"lap.\n\n{stats_service.ODOMETER_NOTE}\n\n"
                     "TWO COLUMNS HERE READ ONE AXIS THROUGH TWO FILTERS. Lat g is the "
                     "accelerometer. Brk g is the GPS speed derivative as the g-meter filters it "
                     f"— boxcarred over {gmeter.LONG_SMOOTH_S:g} s, so it is a SUSTAINED peak. "
                     "Brake s and Coast s are measured inside events detected on that same "
                     "derivative, on this lap's own ~10 Hz fixes (the same events the map glyphs "
                     "and coaching read). A brake onset is a step, so those events are detected "
                     "with no window at all. Brake s is the time inside them that the "
                     "deceleration is at or past the brake threshold, not the events' length, "
                     "and Coast s the off-power time short of it: each is membership of a band "
                     "the derivative's own noise flickers across, so both are measured on a "
                     f"{driving.COAST_SMOOTH_S:g} s window, and no moment counts as both. "
                     "A window can only lower a peak, so a brake "
                     "event's own peak deceleration normally runs ABOVE the Brk g printed beside "
                     "it — measured on both reference recordings, on almost every lap. They are a "
                     "sustained maximum and a detector, not two readings of one number.")


def lap_table_tooltip_gps(why: str) -> str:
    """LAP_TABLE_TOOLTIP for a GPS-derived meter. TWO of its columns change provenance.

    `Lat g` is not the accelerometer here, and `Brk g` does not carry LONG_SMOOTH_S either: the
    display series that window belongs to (`gmeter.long_g_gps`) is built only on the IMU path, so
    `stats.lap_stats` falls back to the meter's own `long_g`. The brake/coast sentences are
    unchanged and stay true — `driving_channels` rebuilds both detectors from the resampled speed
    when there is no `long_g_gps`, so Coast s still carries its own window."""
    return ("Per-lap statistics over the valid laps. Vmax from the lap's own GPS "
            "speed; Avg is its distance over its time. ★ marks the session-best "
            f"lap.\n\n{stats_service.ODOMETER_NOTE}\n\n"
            f"LAT G AND BRK G ARE BOTH DERIVED FROM THE GPS TRAJECTORY on this recording ({why}): "
            f"Lat g is speed x yaw rate, Brk g the speed derivative, both off this lap's own "
            f"~10 Hz fixes. Neither is an accelerometer reading, and Brk g does not carry the "
            f"{gmeter.LONG_SMOOTH_S:g} s window an IMU-driven meter's braking axis is smoothed "
            f"on, so it is the derivative as 10 Hz gives it rather than a SUSTAINED peak. "
            f"Brake s and Coast s are measured inside events detected on that same derivative (the "
            f"same events the map glyphs and coaching read). A brake onset is a step, so those "
            f"events are detected with no window at all. Brake s is the time inside them that the "
            f"deceleration is at or past the brake threshold, not the events' length, and Coast s "
            f"the off-power time short of it: each is membership of a band the derivative's own "
            f"noise flickers across, so both are measured on a {driving.COAST_SMOOTH_S:g} s "
            f"window, and no moment counts as both.")


#: The `peak lateral g` tile's legend, hoisted out of _build so the GPS-derived page and the
#: IMU page read one string each instead of one string and an inline literal.
PEAK_LAT_TOOLTIP = ("Peak |lateral g| over the clean laps — IMU lateral, the GPS-cross-checked "
                    "axis (see DATA TRUST).")


def peak_lat_tooltip_gps(why: str) -> str:
    """PEAK_LAT_TOOLTIP where the axis is GPS-derived: there is no IMU lateral to cross-check,
    and `gmeter_cross` is None on this path, so pointing at DATA TRUST for a cross-check row that
    is not there was the second half of the same error."""
    return (f"Peak |lateral g| over the clean laps — derived from the GPS trajectory ({why}), "
            f"not an accelerometer reading (see DATA TRUST).")


# ---------------------------------------------------------------- THE NO-G-METER PAGE
# `gps_lateral_clause` returns None for a recording with NO g-meter, and correctly so — its
# lateral g does not come from the GPS trajectory either. But #288 then left that page reading
# exactly like an IMU one: karma.mp4 printed "Lat g is the accelerometer" and "IMU lateral"
# directly under a note saying "no accelerometer in this recording". The three surfaces that stay
# VISIBLE in that state are the PER LAP grid and the two peak tiles (DRIVING and the FRICTION
# CIRCLE hide themselves), and all three now explain their em-dashes in NO_GMETER_NOTE's own words.


def lap_table_tooltip_no_gmeter(why: str = NO_GMETER_CLAUSE) -> str:
    """LAP_TABLE_TOOLTIP where there is no g-meter at all: FOUR of its columns are em-dashes.

    The two-filters paragraph is not merely mis-sourced here, it describes columns that are
    empty — so it goes, rather than being re-pointed at a different sensor."""
    return ("Per-lap statistics over the valid laps. Vmax from the lap's own GPS "
            "speed; Avg is its distance over its time. ★ marks the session-best "
            f"lap.\n\n{stats_service.ODOMETER_NOTE}\n\n"
            f"LAT G, BRK G, BRAKE S AND COAST S ARE EM-DASHES ON THIS RECORDING: "
            f"{why}. Time, Vmax and Avg are measured from the GPS trace and are "
            f"unaffected.")


def peak_lat_tooltip_no_gmeter(why: str = NO_GMETER_CLAUSE) -> str:
    """PEAK_LAT_TOOLTIP with no g-meter: there is no lateral g of any provenance to peak."""
    return (f"Peak |lateral g| over the clean laps. Empty here: {why} "
            f"(see DATA TRUST).")


def peak_brake_tooltip_no_gmeter(why: str = NO_GMETER_CLAUSE) -> str:
    """PEAK_BRAKE_TOOLTIP with no g-meter, for the reason its sibling above has one."""
    return (f"Peak braking deceleration over the clean laps. Empty here: {why} "
            f"(see DATA TRUST).")


#: The `peak braking g` tile's legend, hoisted out of _build beside its sibling above so the
#: GPS-derived page and the IMU page read one string each.
#:
#: §4.3: "smoothed" was in this string and the WINDOW was not, and a window is the whole story for
#: a MAXIMUM. Measured on the D24 0060 pair (38 valid laps): the per-lap peak runs a median
#: 0.862 g here against 1.081 g on the same signal unsmoothed, and the session max this tile
#: prints reads 1.27 g where the instantaneous peak was 1.94 g. The smoothing is right — a raw
#: d|v|/dt peak is a GPS spike, and the repo's rule is percentiles-not-raw-max — but a number that
#: is 20-35% under the instantaneous one has to say which it is. The window is read from the
#: constant, not typed, so it cannot drift from the signal it describes.
PEAK_BRAKE_TOOLTIP = (
    f"Peak SUSTAINED deceleration over the clean laps — the GPS speed derivative (the validated "
    f"longitudinal; the raw IMU forward axis is vibration-inflated), smoothed over "
    f"{gmeter.LONG_SMOOTH_S:g} s. A {gmeter.LONG_SMOOTH_S:g} s window lowers a peak, "
    f"so this reads under the instantaneous spike on purpose: the spike is GPS "
    f"quantization noise, not grip. 10 Hz GPS also quantizes brake onsets by "
    f"~{driving.ONSET_QUANT_M:g} m.\n\n"
    f"IT IS NOT THE NUMBER THE BRAKE COUNTS COME FROM. Every brake event on this page — "
    f"the two braking DRIVING tiles, the Brake s column, the BRAKING table, the map's "
    f"glyphs — is detected on the SAME axis with no window at all, so an individual "
    f"event's peak deceleration normally runs ABOVE this figure rather than under it. "
    f"(The time on the brakes inside those events, and the two COASTING tiles, read a third "
    f"filter on that axis with a window of its own — see DRIVING.) One axis, three filters, for "
    f"three jobs.")


def peak_brake_tooltip_gps(why: str) -> str:
    """PEAK_BRAKE_TOOLTIP for a GPS-derived meter, where the WINDOW is the false claim.

    Unlike the lateral texts #288 fixed, this tile's sensor sentence was already right — the
    longitudinal has always been GPS-derived. What is wrong here is the FILTER: `gmeter.compute`
    builds `long_g_gps`, the series LONG_SMOOTH_S is applied to, only on the IMU path, so
    `_resample_gps_only` leaves it None and `stats.lap_stats` falls back to the meter's own
    `long_g`. Measured over the real `Session.load` on the four GPS-derived bundled samples that
    carry real motion, the shipped peak |long_g| runs 1.18-1.36x what that series would read had
    the window been applied (Fusion 1.364x, hero5 1.178x, hero6 1.178x, hero6a 1.186x) — the
    window is absent, not merely unnamed, so "SUSTAINED" goes with it.

    The window is still named, once, to say it is NOT here: a reader comparing this tile against
    the same recording's PER LAP `Brk g` column needs the two to agree, and #288 taught that
    column the same sentence."""
    return (f"Peak braking deceleration over the clean laps — the GPS speed derivative, like the "
            f"rest of this recording's g-meter, which is DERIVED FROM THE GPS TRAJECTORY "
            f"({why}).\n\n"
            f"IT DOES NOT CARRY THE {gmeter.LONG_SMOOTH_S:g} s WINDOW an IMU-driven meter's "
            f"braking axis is smoothed on: that smoothed series is built only on the "
            f"accelerometer path and is absent here, so this is the derivative as ~10 Hz of GPS "
            f"gives it rather than a SUSTAINED peak — and 10 Hz cannot see a spike.\n\n"
            f"IT IS STILL NOT THE NUMBER THE BRAKE COUNTS COME FROM. Every brake event on this "
            f"page — the two braking DRIVING tiles, the Brake s column, the BRAKING table, the "
            f"map's glyphs — is detected on its own copy of that derivative, rebuilt on each "
            f"lap's own fixes (see DRIVING). One axis, more than one filter.")


SIGMA_CAPTION = stats_service.SIGMA_CAPTION
# THE MIDDLE HALF rides on σ's caption line, not a line of its own: a third line would make this
# tile taller than its row-mates, and a grid row is as tall as its tallest tile. It reads "middle
# half SPANS 0.59 s", never "within": "within 0.59 s" invited a ± reading, a band twice as wide
# (QA W4). Measured: the caption runs 161 px ("spans 0.59 s") to 171 px ("spans < 0.07 s"; ten-odd
# seconds, 166), past the 146 px of "race pace · best 3-lap mean", so the PACE row needs a pane of
# about 340 px. It never gets less than 486: the window's minimum width is 1059 px, and at that
# width (as at 1280 x 800) the Stats viewport is 486 px, the row ending at 420. The row stays 37 px
# tall at every width from 300 to 1440 px.
SIGMA_TOOLTIP = stats_service.SIGMA_TOOLTIP
# The σ tile's caption (shared with the exported report's PACE note).
sigma_caption = stats_service.sigma_caption


DRIVING_HEADING = "DRIVING"
# The tile captions the report's rows print too, from one place (`stats`).
BRAKE_N_CAPTION = stats_service.BRAKE_N_CAPTION
COAST_CAPTION = stats_service.COAST_CAPTION
LONGEST_COAST_CAPTION = stats_service.LONGEST_COAST_CAPTION
GRIP_CAPTION = stats_service.GRIP_CAPTION
GRIP_TOOLTIP = (
    "The session's demonstrated combined-g ceiling: the 98th percentile of "
    "hypot(lateral, longitudinal) over the clean laps — the dashed ring on the "
    "friction circle, which still draws every valid lap's samples — and the same "
    "robust convention the per-corner grip normalises to. ESTIMATED (lateral-dominant).")
RACE_PACE_CAPTION = stats_service.RACE_PACE_CAPTION
RACE_PACE_TOOLTIP = ("The best average of 3 CONSECUTIVE clean laps — your sustained pace, next to "
                     "the single glory lap.")
TREND_TOOLTIP = ("Robust lap-time trend over the session (Theil–Sen median slope — one traffic "
                 "lap can't fake it). Negative = getting faster. Shown from 6 clean laps up.")


def set_shortfall(tile: Tile, why, tip: str, *, on_face: bool = True) -> None:
    """A tile's reason for its dash (cool/enough-laps-or-say-why): with a `stats.Shortfall` the
    caption keeps its name and says what it needs ("σ lap · needs 3 clean laps") — unless
    `on_face` is False, when the group's heading carries a lack every tile shares — and the
    tooltip leads with the whole sentence ("…; this session has 2.") over `tip`, the tile's own.
    Without one the tooltip is `tip` again — a later refresh with laps enough restores the tile.
    Call it after the tile's `set`, which writes the caption it keeps the name of."""
    if why is None:
        tile.setToolTip(tip)
        return
    caption = tile.caption.text()
    if on_face:
        tile.caption.setText(stats_service.blank_caption(caption, why))
    sentence = stats_service.shortfall_sentence(caption, why)
    tile.setToolTip(f"{sentence}\n\n{tip}" if tip else sentence)


PACE_TOOLTIP = ("Lap-time distribution over the clean laps (valid; "
                f"{data_quality.CLEAN_LAP_TERMS} — the same set every σ statistic uses). Spread = median − best: what the typical lap "
                "gives away to your demonstrated pace.")
# The two stitched TARGETS (moved here from the Laps tab's SESSION-BESTS footer, which cost the
# lap grid 63px — two lap rows — on every recording). Each now sits with the data it is derived
# from: the rolling best beside the other lap-time paces, the theoretical best in the IDEAL LAP
# block beside the gap it explains (it was inside SECTORS when this line was written),
# whose per-sector bests it literally sums.
ROLLING_TOOLTIP = ("Best rolling — the fastest single complete loop regardless of where it "
                   "starts: the minimum time from passing any track position to passing it "
                   "again one lap later (windows spanning a GPS-dropout ⚠ lap are excluded). "
                   "A reference target, not a lap you drove.")

# `_plural` and `_fmt_hms` used to live here. Both moved to `_signal` (plural / fmt_hms) when the
# exported session report became a second caller: export_data is Qt-free by contract and cannot
# import this module, and a second copy of "1 corner"/"7 corners" or of the h:mm:ss rounding is
# exactly how the exported page starts disagreeing with the page it was exported from.


# --------------------------------------------------------------- pyqtgraph pen accessors
# CALL-TIME, never module constants: a pyqtgraph pen width is in DEVICE pixels (theme.line_width),
# so a pen built once at import freezes whatever device-pixel ratio happened to be current then and
# draws half weight on a Retina panel. Same contract, and the same accessor shape, as plots_view.
def _axis_pen():
    """The pen for an axis line — and therefore for the GRIDLINES, since pyqtgraph's AxisItem falls
    back from tickPen() to pen(). Handed a bare colour it would build this pen itself at width 1,
    i.e. one DEVICE pixel; that is the half-weight grid W5-01 measured."""
    return pg.mkPen(C.border, width=theme.line_width(1))


def _spark_curve_pen():
    return pg.mkPen(C.text_dim, width=theme.line_width(1))


def _spark_baseline_pen(colour):
    return pg.mkPen(colour, width=theme.line_width(1), style=Qt.DashLine)


def _glyph_outline_pen():
    """The canvas-coloured outline that keeps overlapping scatter dots readable as separate dots."""
    return pg.mkPen(C.canvas, width=theme.line_width(1))


def _gg_ring_pen():
    return pg.mkPen(C.border, width=theme.line_width(1))


def _gg_envelope_pen():
    return pg.mkPen(C.accent, width=theme.line_width(1), style=Qt.DashLine)


def _band_fast_pen():
    """The fastest group's outline: the ahead hue, SOLID. Palette-aware at call time, like the
    sparkline's best-lap baseline."""
    return pg.mkPen(theme.best_lap_colour(), width=theme.line_width(1))


def _band_slow_pen():
    """…and the slowest group's: the behind hue, DASHED. The dash is the non-colour half of the
    cue (see _BandChart) — the pair reads in greyscale and under the colour-blind palette."""
    return pg.mkPen(theme.behind_colour(), width=theme.line_width(1), style=Qt.DashLine)


def _band_ticks(edges, step: float) -> list[tuple[float, str]]:
    """x labels at every multiple of `step` inside the chart's range — NOT one per band, and not
    a stride over the band boundaries either.

    A STRIDE OVER THE BOUNDARIES IS WHAT THIS REPLACED, and it was wrong on exactly one of the two
    charts. The speed bands start at a multiple of their width, so their edges are round and every
    third one is a number a reader recognises. The lateral bands are CENTRED on zero (see
    stats.band_edges), so their edges are at ±0.1, ±0.3, ±0.5 … — the axis came out labelled
    "-1.9 · -1.1 · -0.3 · +0.5 · +1.3 · +2.1", six numbers none of which is round and none of which
    is ZERO, on the one chart whose whole shape is a spike at zero with a hump either side.

    Labelling the round grid instead fixes both: the speed axis lands on 15/30/45…, the lateral
    axis on 0 · ±0.5 · ±1.0 · ±1.5 — the friction circle's own ring step, so the two charts in this
    column are read against the same rule."""
    e = np.asarray(edges, float)
    lo, hi = float(e[0]), float(e[-1])
    k0, k1 = int(np.ceil(lo / step)), int(np.floor(hi / step))
    values = [k * step for k in range(k0, k1 + 1)]
    # DECIMALS FROM THE VALUES, not from the step. The mph chart bands at 2.5 (see
    # stats.SPEED_BAND_MPH), so a stride of three bands is a step of 7.5 — a step >= 1, which the
    # obvious rule formats with no decimals, and the axis then labelled the 22.5 mph gridline "22"
    # and the 37.5 one "38". A tick that names a different number from the one it stands on is
    # worse than no tick.
    decimals = 0 if all(abs(v - round(v)) < 1e-9 for v in values) else 1
    signed = lo < 0
    return [(v, ("0" if abs(v) < 1e-9 else f"{v:+.{decimals}f}") if signed
             else f"{v:.{decimals}f}") for v in values]


def _band_tick_step(edges, preferred: float | None = None) -> float:
    """The tick step for a band chart: `preferred` when it does not crowd the axis, else the
    smallest multiple of the band width that fits BAND_MAX_TICKS labels across it."""
    e = np.asarray(edges, float)
    width = float(e[1] - e[0])
    span = float(e[-1] - e[0])
    if preferred is not None and span / preferred <= 2 * BAND_MAX_TICKS:
        return preferred
    return width * max(1, int(np.ceil((len(e) - 1) / BAND_MAX_TICKS)))


def _depth(w) -> int:
    """How many parents `w` has: StatsView._finish_layout activates the deepest layouts first."""
    n = 0
    while (w := w.parentWidget()) is not None:
        n += 1
    return n


def _repen(item, logical_px: float = 1.0):
    """Re-issue `item`'s pen at the CURRENT device-pixel ratio, keeping its colour and dash style.

    For the items whose colour is decided per refresh (the spark baseline takes the palette's
    best-lap hue, the g-g rings are rebuilt around the measured cloud): a DPR change must not wait
    for the next refresh, and re-deriving the colour here would duplicate that logic."""
    pen = item.opts.get("pen") if hasattr(item, "opts") else getattr(item, "pen", None)
    if pen is None:
        return
    item.setPen(pg.mkPen(pen.color(), width=theme.line_width(logical_px), style=pen.style()))


class _BandChart(pg.PlotWidget):
    """ONE time-weighted distribution: bars for the average clean lap, two step outlines for the
    fastest and slowest groups (see stats.BandReport).

    THE BARS ARE THE ANSWER AND THE OUTLINES ARE THE ARGUMENT, which is why the two are drawn
    differently rather than as three peer series. A reader wants "where does my lap go" first — a
    filled histogram, in the page's neutral identity hue, the one on the friction circle beside it
    — and "and what changes when I am quick" second, as two thin outlines over it.

    THE OUTLINES DIFFER IN DASH AS WELL AS HUE. Fast/slow is the app's ahead/behind pair and
    survives the colour-blind palette, but two curves separated by colour ALONE is still a
    colour-only cue on a chart with no legend of its own; solid-vs-dashed is a second channel that
    survives greyscale, and the key line under the chart names both.

    The step curves are `stepMode="center"`, i.e. pyqtgraph is handed the BAND EDGES and the
    per-band values — n+1 x against n y — so the outline's corners land on the bar boundaries
    rather than at the bar centres, which is the difference between an outline of the histogram
    and a polyline through it."""

    def __init__(self, x_label: str, tick_step: float | None = None):
        super().__init__(**NO_PLOT_MENU)
        self._tick_step = tick_step
        plot = self.getPlotItem()
        for side in ("left", "bottom"):
            ax = plot.getAxis(side)
            ax.setPen(_axis_pen())
            ax.setTextPen(C.text_dim)
            ax.setTickFont(theme.mono_font(BAND_AXIS_FONT))
            ax.setStyle(maxTickLevel=0, tickLength=3)
        plot.getAxis("left").setWidth(BAND_AXIS_W)
        label_style = {"color": C.text_dim, "font-size": f"{theme.CAPTION}pt"}
        plot.setLabel("bottom", x_label, **label_style)
        plot.setMouseEnabled(x=False, y=False)
        plot.setMenuEnabled(False)
        plot.hideButtons()
        self.setBackground(None)
        self._bands = 1
        self._bars = pg.BarGraphItem(x=[], height=[], width=0)
        # Built ONCE and re-fed, like every other item on this page: a per-refresh addItem/
        # removeItem cycle is what _place_tiles' comment is about, one widget down.
        #
        # stepMode is set PER setData and not here, because pyqtgraph validates the two arrays
        # against each other the moment the mode is on — an empty curve is len(x) == len(y) == 0
        # and a "center" step wants len(x) == len(y) + 1, so a stepped item cannot be constructed
        # empty and cannot be emptied again without dropping back out of the mode first.
        self._fast = pg.PlotCurveItem(pen=None)
        self._slow = pg.PlotCurveItem(pen=None)
        for item in (self._bars, self._slow, self._fast):
            plot.addItem(item)

    def set_bands(self, report) -> None:
        """Draw one stats.BandReport. Colours resolve HERE and not at construction: the palette
        accessors answer for the palette in force, and View ▸ Colour-blind-safe cues re-refreshes
        the page rather than rebuilding it."""
        bands = report.all
        centres, seconds = bands.centres, bands.seconds
        self._bands = max(1, len(seconds))
        width = float(bands.edges[1] - bands.edges[0])
        fill = pg.mkColor(theme.CHART_SERIES[0])
        fill.setAlpha(BAND_FILL_ALPHA)
        self._bars.setOpts(x=centres, height=seconds, width=width * BAND_BAR_FRAC,
                           brush=pg.mkBrush(fill), pen=None)
        top = float(np.max(seconds)) if len(seconds) else 0.0
        if report.has_split:
            self._fast.setPen(_band_fast_pen())
            self._slow.setPen(_band_slow_pen())
            self._fast.setData(bands.edges, report.fast.seconds, stepMode="center")
            self._slow.setData(bands.edges, report.slow.seconds, stepMode="center")
            top = max(top, float(np.max(report.fast.seconds)),
                      float(np.max(report.slow.seconds)))
        else:
            # Pen None AND no data: an outline left over from a session that HAD a split would
            # otherwise still be painted over the bars of one that does not.
            self._fast.setPen(None)
            self._slow.setPen(None)
            self._fast.setData([], [], stepMode=None)
            self._slow.setData([], [], stepMode=None)
        plot = self.getPlotItem()
        plot.setXRange(float(bands.edges[0]), float(bands.edges[-1]), padding=0.01)
        plot.setYRange(0.0, top * (1.0 + BAND_Y_PAD_FRAC), padding=0)
        plot.getAxis("bottom").setTicks(
            [_band_ticks(bands.edges, _band_tick_step(bands.edges, self._tick_step))])
        # Two y labels, the sparkline's convention: the floor and the fullest band. A seconds axis
        # with six gridlines on a chart this short is more rule than reading.
        plot.getAxis("left").setTicks([[(0.0, "0"), (top, f"{top:.0f} s")]])

    def set_x_label(self, text: str) -> None:
        self.getPlotItem().setLabel(
            "bottom", text, **{"color": C.text_dim, "font-size": f"{theme.CAPTION}pt"})

    def width_cap(self) -> int:
        """What this chart's own band count is worth in pixels — the SPARK_PX_PER_LAP rule. The
        page takes the widest cap over the visible charts and gives every one of them that same
        width (see StatsView._reflow_tiles), so the pair does not stack ragged."""
        return BAND_AXIS_W + self._bands * BAND_PX_PER_BAND

    def set_width(self, width: int) -> None:
        """Pin the width EXPLICITLY — `_set_gg_size`'s move, and for its reason: pyqtgraph's own
        sizeHint is device-pixel-ratio dependent, so a chart left to it renders one width at DPR 1
        and another at DPR 2.

        Then activate the plot's graphics layout BEFORE measuring the axis-title gutter — a widget
        resized a moment ago still reports its old viewport, and the gutter comes out of the
        mixture (the mistake _set_gg_size documents at length)."""
        width = max(1, int(width))
        if width == self.width() and width == self.minimumWidth():
            return
        self.setFixedWidth(width)
        self.resize(width, self.height())
        plot = self.getPlotItem()
        plot.layout.activate()
        budget_plot_gutters(self, plot.layout, (plot,), inset=theme.SPACE_XXS)

    def repen(self) -> None:
        """Re-issue the pens at the current device-pixel ratio (see StatsView._apply_pen_scale).
        The bar BRUSH is device-independent and is deliberately left alone."""
        plot = self.getPlotItem()
        for side in ("left", "bottom"):
            ax = plot.getAxis(side)
            ax.setPen(_axis_pen())
            ax.setTextPen(C.text_dim)
        if self._fast.opts.get("pen") is not None:
            self._fast.setPen(_band_fast_pen())
            self._slow.setPen(_band_slow_pen())


class StatsView(QWidget):
    """The Stats page (see the module docstring). Contract: refresh_when_shown() on
    load/re-segment, refresh_palette() after a palette flip, set_speed_unit() from the View ▸ Units
    toggle — all three render now if the page is on screen and defer if it is not (see
    `refresh_when_shown`). `refresh()` is the unconditional render underneath them."""

    # Clicked CORNERS-table row's cid (None on deselect) -> the map apex ring, via the
    # maximize-aware CentralView handler (restore the grid first, then ring).
    corner_clicked = Signal(object)
    # A MOMENTS row's Jump: (lap id, cid or None) -> CentralView selects the lap and rings the cid.
    moment_jump = Signal(int, object)
    # A CORNERS BY LAP cell: (lap id, cid) -> CentralView plays that lap's pass through the corner
    # (or says on the status line why that cell's pass is not played).
    pass_requested = Signal(int, int)

    def __init__(self, session: Session, *, render: bool = True, parent: QWidget | None = None):
        """`render=False` builds the page OWING its first render (`_stale`), for an owner whose
        own first rebuild comes next and would only redo it: `CentralView` builds this page
        hidden and its `rebuild_derived_views` marks it stale anyway, so the render here was
        ~70 ms of every recording's open (the demo session) that no one could ever see. The
        debt is paid the way every other one is — `showEvent`, or `CentralView.stats_view`.

        `parent`: the container this page will live in, so the styling its construction does
        happens once, in place, rather than again when it is moved there (`CentralView`)."""
        super().__init__(parent)
        # Before ANY pen is built: pyqtgraph pen widths are in device pixels, so point theme at
        # this widget's device-pixel ratio first (see theme.line_width and `event` below). The
        # same first line PlotsView and MapView carry — this page has its own charts.
        theme.set_pen_scale(self.devicePixelRatioF())
        self.session = session
        self._speed_unit = getattr(self, "_speed_unit", units.DEFAULT_UNIT)
        # C6 responsive tiles: every _grid registers here; _reflow_tiles re-places them when
        # the pane crosses a column threshold. Built at max columns, reflowed on first resize.
        self._tile_grids: list = []
        self._tile_cols = TILES_PER_ROW      # the WIDEST section column's tile columns
        # ...and each column's own count with each grid's applied one (see _reflow_tiles)
        self._tile_cols_by_group = None
        self._group = 0             # the section group being built (see the COLUMN 2/3 markers)
        self._wide = False          # composed into columns? (a dashboard; drives the g-g size)
        self._layout = PAGE_LAYOUTS[-1]      # the composition in force; the single column to start
        self._column_tables: list[list] = [[] for _ in range(PAGE_COLS_MAX)]
        self._scroll = None
        # P1 — THE PAGE RENDERS ONLY WHEN IT CAN BE SEEN. This page is half of every
        # `rebuild_derived_views`: measured on D24 GX010062 (65 laps, the real File ▸ Load full
        # recording path), a start-line drag's rebuild is 396 ms of which `refresh()` is 200 ms —
        # 50.5 % — and four of the five stack pages beside it are hidden while it runs. `True` here
        # means "the widgets on this page predate the last session edit"; see `refresh_when_shown`.
        #
        # THE STALENESS IS NEVER OBSERVABLE, which is the whole design and not a nicety: this page
        # and its DATA TRUST card are the app's honesty surfaces, so a figure that silently predates
        # the last edit would be worse than the 200 ms. Both routes to this page's contents are
        # closed by construction — `showEvent` pays the debt before Qt can paint a pixel of it, and
        # `CentralView.stats_view` (the ONLY name the widget has outside this module) pays it before
        # handing the object to anyone. Neither depends on a caller remembering.
        self._stale = False

        body = QWidget()
        page = QVBoxLayout(body)
        # On the scale, and on it deliberately: SPACE_M of gutter, SPACE_S under the panel chrome,
        # and SPACE_XS between blocks — the 6 px that used to sit here was the page's only
        # off-scale gap, and it is the rhythm every section heading and tile row is measured from.
        # The GROUP separation is paid for by each section heading's own top margin
        # (`stats_common.section_heading`), so a tighter step here tightens the rows without
        # letting the sections run together.
        # NO TOP MARGIN: each column's first heading already carries SPACE_S above itself, so a
        # page margin on top of it put every section 8 px lower than it had stood (docked at
        # 1440x900 that cost PACE's second tile row). The banners, which carry no margin of their
        # own, get their SPACE_S from `_banner_air`, shown only with one of them.
        page.setContentsMargins(theme.SPACE_M, 0, theme.SPACE_M, theme.SPACE_M)
        page.setSpacing(theme.SPACE_XS)
        self._banner_air = QWidget()
        self._banner_air.setFixedHeight(theme.SPACE_S - theme.SPACE_XS)
        self._banner_air.setVisible(False)
        page.addWidget(self._banner_air)

        # --- the page's own trust banner + empty state, above everything they qualify.
        # These stay FULL WIDTH at every column count: they qualify the whole page, and a caveat
        # dealt into one column of three is a caveat about that column.
        self.provisional_banner = QLabel(PROVISIONAL_BANNER)
        # The map trust strip's amber call-to-action style, by object name — one QSS rule, so the
        # two surfaces can never drift apart visually.
        self.provisional_banner.setObjectName("ProvisionalBanner")
        self.provisional_banner.setWordWrap(True)
        self.provisional_banner.setToolTip(PROVISIONAL_TOOLTIP)
        self.provisional_banner.setVisible(False)
        page.addWidget(self.provisional_banner)
        # NOT AN EMPTY STATE — a BANNER, and that distinction is the whole of QA D2-06. It wore
        # `role="EmptyState"`, the same role five centred, card-backed placeholders wore, while
        # this one rendered LEFT-aligned; the reason it did is that the page BELOW it keeps
        # rendering (SESSION totals and the DATA TRUST card are real with or without a lap), so it
        # qualifies content rather than replacing it. One role producing two presentations is not a
        # role. It takes the amber call-to-action treatment its own sibling two lines up already
        # owns — the two are mutually exclusive by construction (see refresh: the provisional
        # banner needs `valid`, this needs `not valid`), so they are one banner slot with two
        # messages, never a stack of two amber strips.
        # A BANNER IS ONE LINE, and this one now carries one line: what happened, and what it
        # costs on THIS page. See NO_LAPS_BANNER / NO_LAPS_PROSE for the measured reason the
        # paragraph moved out from under an 11 px semibold call-to-action strip.
        self.no_laps_note = QLabel(NO_LAPS_BANNER)
        self.no_laps_note.setObjectName("ProvisionalBanner")
        self.no_laps_note.setWordWrap(True)
        self.no_laps_note.setVisible(False)
        page.addWidget(self.no_laps_note)
        # The WHY and BOTH ways out, in the app's prose step (`role="EmptyBody"` — BODY/13, the
        # exact rule its four siblings' bodies wear) at the app's prose measure
        # (theme.EMPTY_MEASURE_PX, "the widest a column of PROSE may be set"). No new token, and
        # the same 62 characters per line the ported states set.
        #
        # THE MEASURE IS THE LABEL'S MAXIMUM AND THE ITEM IS NOT ALIGNMENT-FLAGGED, which is the
        # whole of how it avoids widgets.EmptyState's ratchet: an un-aligned QWidgetItem takes
        # `min(cell, maximumWidth)`, so the label is handed the pane up to the cap and its
        # MINIMUM stays its own (the longest word). An AlignLeft flag here would hand it
        # `sizeHint` instead — QLabel's roughly-square wrap heuristic — and a `setFixedWidth`
        # would pin the page's minimum to the measure.
        self.no_laps_prose = WrapLabel(NO_LAPS_PROSE)
        self.no_laps_prose.setProperty("role", "EmptyBody")
        self.no_laps_prose.setMaximumWidth(theme.EMPTY_MEASURE_PX)
        self.no_laps_prose.setVisible(False)
        # MOUNT, THEN FILL (§3.9). Safe as written — the child is fresh and unparented — but
        # `QLayout::addWidget` on a FREE-STANDING layout does half a move: it drops the widget from
        # its old layout and cannot reparent it, because the layout it is being added to has no
        # widget yet. That is the #200 SIGSEGV, and it costs two lines in the right order to make
        # the shape safe for the first caller who hands over a mounted widget.
        self._no_laps_prose_row = QHBoxLayout()
        page.addLayout(self._no_laps_prose_row)
        self._no_laps_prose_row.addWidget(self.no_laps_prose)
        self._show_no_laps_prose(False)

        # --- THE SECTION COLUMNS. Three widgets, each an ordinary vertical column of the sections
        # below; ONE grid deals them into 1, 2 or 3 places (_place_columns) as the pane allows.
        #
        # THREE COLUMNS AND NOT SIX, AND THE GROUPS ARE CONTIGUOUS, because the single-column page
        # is not a fallback — it is what every quadrant renders, and it must come out in exactly
        # the order it always has. Stacked, these three concatenate back into the shipped page,
        # section for section; any non-contiguous grouping (say "the two charts on the right")
        # would silently re-order the quadrant to buy a dashboard.
        #
        # No widget ever moves between layouts. A column keeps its sections for the life of the
        # page and only its CELL changes, which is why the grid can be re-dealt on a resize at all
        # — see _place_tiles for what re-adding a widget to a live layout costs.
        self._column_grid = QGridLayout()
        self._column_grid.setContentsMargins(0, 0, 0, 0)
        self._column_grid.setHorizontalSpacing(PAGE_COL_GAP)
        # Vertically the columns keep the page's own block rhythm: stacked, the seam between two
        # of them has to be indistinguishable from the seam between two sections.
        self._column_grid.setVerticalSpacing(theme.SPACE_XS)
        page.addLayout(self._column_grid)
        # The page's slack lives HERE, not in the grid. With it, the grid takes its own height and
        # each row is its column's; without it the rows would share out every spare pixel of a
        # short page and open gaps between the stacked columns.
        page.addStretch(1)
        self._columns: list[QWidget] = []
        for _ in range(PAGE_COLS_MAX):
            holder = QWidget()
            lay = QVBoxLayout(holder)
            lay.setContentsMargins(0, 0, 0, 0)
            lay.setSpacing(theme.SPACE_XS)
            self._columns.append(holder)
        self._place_columns(self._layout)
        col, col_mid, col_right = (c.layout() for c in self._columns)

        # --- SESSION totals
        col.addWidget(section_heading("SESSION"))
        self.t_laps = Tile("laps")
        self.t_laps.setToolTip(f"Valid laps · {EXCLUDED_MARK} band-excluded · "
                               f"{DROPOUT_MARK} laps kept out of the bests ("
                               + ", ".join(data_quality.WARN_REASON.values()) + ")")
        # "GPS TRACE", NOT "recorded" (LOOK-5, QA 2026-09-26): this is the kept GPS trace's span,
        # first fix to last, and the DATA TRUST card's GPS-quality line directly below spans the
        # FOOTAGE — 41:34 here against 44:44 there on MK_18_09, whose first 3:05 had no fix. Two
        # "recording" lengths one card apart; each now says which clock it is.
        self.t_duration = Tile(DURATION_CAPTION)
        self.t_duration.setToolTip(
            "How long the GPS trace runs, first kept fix to last. The footage can be longer: the "
            "camera records before the GPS has a fix, and the DATA TRUST card's GPS-quality line "
            "spans the whole footage.")
        self.t_moving = Tile("moving")
        self.t_distance = Tile("distance")
        self.t_clock = Tile("on track")
        # The tile the SESSION block has been missing since it shipped ("Number of runs waits on
        # NEXT-tier stints — ship without it"). Its caption says which answer it is giving: on a
        # recording the camera rolled straight through — which is BOTH of the owner's D24
        # recordings and every threshold from 15 s to 600 s — "1" is the honest whole story and
        # the STINTS table below stays hidden rather than printing it again as a one-row grid.
        self.t_runs = Tile("runs")
        self.t_runs.setToolTip(
            "How many separate runs on track this recording holds. A run ends where the "
            "recording holds time that was not analysed as a lap — a pit stop, a spin, laps a "
            "GPS dropout flagged — measured on the app's own timing clock, never on the GPS "
            "UTC epoch (which studio/load.py does not trust across a chapter seam).")
        col.addLayout(self._grid(self.t_laps, self.t_duration, self.t_moving,
                                 self.t_distance, self.t_clock, self.t_runs))

        # --- DATA TRUST (the start-line/track/exclusion caveats + the timing-quality,
        # g-provenance and IMU↔GPS cross-check card). It sits SECOND, right under the session
        # totals: at the foot of the page it was ~1200px down — below the fold of even a
        # 1728x1117 maximized dashboard — so the caveats that say how much every number below is
        # worth were only reachable by scrolling past all of them.
        self.trust = self._mount(col, TrustSection())

        # --- PACE distribution
        self._pace_section = section_heading("PACE")
        self._pace_section.setToolTip(PACE_TOOLTIP)
        col.addWidget(self._pace_section)
        self.t_best = Tile("best lap")
        self.t_median = Tile("median lap")
        # "MEAN", not "run" (cool/session-moments): MOMENTS below prints a 5-lap MEDIAN under this
        # tile, and the caption is what says the two are different statistics. 146 px, inside the
        # σ caption that sets the row's column width.
        self.t_race_pace = Tile(RACE_PACE_CAPTION)
        self.t_race_pace.setToolTip(RACE_PACE_TOOLTIP)
        self.t_rolling = Tile("best rolling")
        self.t_rolling.setToolTip(ROLLING_TOOLTIP)
        self.t_sigma = Tile(SIGMA_CAPTION)
        self.t_sigma.setToolTip(SIGMA_TOOLTIP)
        self.t_trend = Tile("trend")
        self.t_trend.setToolTip(TREND_TOOLTIP)
        # SIX TILES, NOT TEN (R11 / PS-5: the page had 17 sections and 31 tiles). The four cut, and
        # why each was not worth its place:
        #   * "median − best" — the subtraction of the two tiles at the head of this same row;
        #   * "consistency · σ/median" — the σ tile divided by the median tile beside it, a
        #     scale-free ratio for comparing tracks, which this one-session page never does;
        #   * "within 1% of best" — a count at an arbitrary threshold, telling the σ tile's story
        #     again; the sparkline under the grid shows every lap against the best;
        #   * "median lap · top 3 fixed" — the Coaching tab's headline total re-stated as a lap
        #     time: a second "time on the table" on the page whose own tabs already had five, when
        #     Coaching is the one answer to where the time is.
        # The exported report still carries the first three (export_data.session_summary): a
        # report is read at leisure, and its rows are not this page's to cut.
        col.addLayout(self._grid(self.t_best, self.t_median, self.t_race_pace, self.t_rolling,
                                 self.t_sigma, self.t_trend))
        # The lap-time trend sparkline (PB dots + session-best baseline) — absorbed from the
        # retired ConsistencyPanel strip; hidden with <2 clean laps.
        self.spark = pg.PlotWidget(**NO_PLOT_MENU)
        self.spark.setToolTip(SPARK_TOOLTIP)
        spark_plot = self.spark.getPlotItem()
        for side in ("left", "bottom"):
            ax = spark_plot.getAxis(side)
            ax.setPen(_axis_pen())
            ax.setTextPen(C.text_dim)
            ax.setTickFont(theme.mono_font(SPARK_AXIS_FONT))
            ax.setStyle(maxTickLevel=0, tickLength=3)
        # Fixed left-axis width for an "m:ss.mmm" label so the curve doesn't jump across sessions.
        spark_plot.getAxis("left").setWidth(SPARK_AXIS_W)
        spark_plot.setMouseEnabled(x=False, y=False)
        spark_plot.setMenuEnabled(False)
        spark_plot.hideButtons()
        self.spark.setBackground(None)
        self.spark.setFixedHeight(SPARK_HEIGHT)
        self._spark_baseline = pg.InfiniteLine(angle=0, movable=False)
        spark_plot.addItem(self._spark_baseline)
        self._spark_curve = self.spark.plot([], [], pen=_spark_curve_pen())
        self._spark_curve.setDownsampling(auto=True)
        self._spark_curve.setClipToView(True)
        self._spark_dots = pg.ScatterPlotItem(size=4, pen=None,
                                              brush=pg.mkBrush(C.text_muted), pxMode=True)
        self._spark_pb_dots = pg.ScatterPlotItem(size=7, pen=_glyph_outline_pen(), pxMode=True)
        # ...and the laps the frame CANNOT hold: an up-triangle pinned at the top of the band at
        # each fenced lap's x (see SPARK_OUTLIER_IQR). The standard off-scale mark — the curve
        # visibly leaves the chart there, and this says the leaving is the chart's decision rather
        # than a gap in the data.
        self._spark_over_dots = pg.ScatterPlotItem(size=7, symbol="t1", pen=None,
                                                   brush=pg.mkBrush(C.text_muted), pxMode=True)
        spark_plot.addItem(self._spark_dots)
        spark_plot.addItem(self._spark_pb_dots)
        spark_plot.addItem(self._spark_over_dots)
        col.addWidget(self.spark)

        # --- the per-RUN breakdown, and the one condition it appears under
        #
        # HIDDEN AT ONE STINT, WHICH IS EVERY RECORDING THE OWNER HAS. Measured on both D24 pairs
        # at thresholds from 15 s to 600 s: one run, 38 and 65 laps, every gap between adjacent
        # analysed laps exactly 0.000 s. A one-row table here would repeat the PACE tiles directly
        # above it — same best, same median, same σ, same trend — inside a grid, which is the
        # duplicate-surface defect this page has been pulled back from twice. So the SESSION
        # "runs" tile carries the count always, and the breakdown appears only when there is a
        # breakdown: two runs or more.
        #
        # It sits under the sparkline because that is the other surface on this page with a time
        # axis: the spark shows every clean lap in order, and this says where the order was
        # interrupted and how the pace differed either side of it.
        self._stints_section = section_heading("STINTS")
        col.addWidget(self._stints_section)
        self.stints_table = self._make_table(STINT_COLUMNS)
        self.stints_table.setToolTip(STINTS_TOOLTIP)
        col.addWidget(self.stints_table)
        self.stints_note = WrapLabel()
        self.stints_note.setProperty("role", "TableNote")
        col.addWidget(self.stints_note)

        # --- MOMENTS: the best lap, the biggest single-corner loss, the best 5-lap run, each a
        # Jump. UNDER PACE AND ITS STINTS, above IDEAL LAP: measured on the shipped demo at the
        # 503 x 417 quadrant viewport (1440x900) the first screen ends inside DATA TRUST's foot
        # (326 px) and the PACE tiles already run to 430 px, so here, at 538 px, the section moves
        # nothing that was on the first screen; above PACE it would have pushed the PACE tiles
        # down by its own height. It reads the best lap the tile row just printed, then where
        # the time went and where the pace held.
        self.moments = self._mount(col, MomentsSection(self.moment_jump.emit))

        # --- the IDEAL LAP, and where it lives
        #
        # IT SITS HERE, DIRECTLY UNDER PACE, because the number it must not contradict is in the
        # row above it: "best lap", which it is derived from. (A second synthesized target, the
        # "median lap · top 3 fixed" digest, sat in that row until R11 retired it — see PACE.)
        #
        # It also moved OUT of the SECTORS group, where the tile used to inherit that section's
        # 0-sector hide. The ideal is no longer a sum of sector splits, so that gate was hiding
        # the number on precisely the recordings it is now worth showing on: sector_count() == 0
        # on ALL FIVE (D24 1ch and 3ch, Sandown 1ch and 3ch, SD_30_08), so the corrected ideal —
        # 1.37 s on D24 one chapter and 1.49 s on three under the best lap — was invisible everywhere
        # it had been fixed.
        self.ideal = self._mount(col, IdealSection(self.corner_clicked.emit))

        # ====================== COLUMN 2 — the g story, and the corner report it explains
        # The boundary is where the page stops being about LAP TIMES and starts being about how
        # the car was driven. Column 1 is the session's identity (what it is, what it is worth,
        # how fast, how much is left); this column is the measured g and the corner-by-corner
        # report those peaks are the summary of, with the friction circle — the page's one big
        # chart — leading it.
        col, self._group = col_mid, 1

        # --- SPEED & G peaks
        self._speed_section = section_heading("SPEED · G")
        col.addWidget(self._speed_section)
        self.t_vmax = Tile("top speed")
        self.t_vmax.setToolTip("Max 3D GPS speed across the valid laps (10 Hz), ⚠ laps included: it "
                               "is the receiver's own speed at real fixes, and a GPS hole has no "
                               "fix to inflate it.")
        # THE TYPICAL SLOWEST POINT, not the session minimum (LOOK-12, QA 2026-09-26; see
        # `SessionStats.slowest_corner`): the minimum was one lap's traffic moment, 14.5 km/h on
        # MK_18_09 against a typical 30.1. The minimum and its lap are on the hover.
        self.t_vmin = Tile(VMIN_CAPTION)
        self.t_peak_lat = Tile("peak lateral g")
        # Provenance-dependent, and re-set per refresh — see _refresh_g_provenance.
        self.t_peak_lat.setToolTip(PEAK_LAT_TOOLTIP)
        self.t_peak_brake = Tile("peak braking g")
        # Provenance-dependent, and re-set per refresh — see _refresh_g_provenance. (The §4.3
        # measurement that put the WINDOW in this string lives with the constant.)
        self.t_peak_brake.setToolTip(PEAK_BRAKE_TOOLTIP)
        col.addLayout(self._grid(self.t_vmax, self.t_vmin, self.t_peak_lat,
                                 self.t_peak_brake))
        # Without an accelerometer two of those four tiles can only ever be em-dashes — say why
        # WHERE the dashes are, not only in the trust card (the DRIVING and FRICTION CIRCLE
        # sections hide themselves entirely, so these are the g surfaces left visible).
        self.no_gmeter_note = QLabel(NO_GMETER_NOTE)
        self.no_gmeter_note.setWordWrap(True)
        self.no_gmeter_note.setProperty("role", "Note")
        self.no_gmeter_note.setFont(theme.ui_font(theme.CAPTION))
        self.no_gmeter_note.setVisible(False)
        col.addWidget(self.no_gmeter_note)

        # --- DISTRIBUTIONS: where the lap's time actually goes
        #
        # IT SITS BETWEEN THE PEAKS AND THE FRICTION CIRCLE, which is the argument for the whole
        # group. The tiles above are MAXIMA — one sample of the lap each — and the friction circle
        # below is the two g axes against each other with no time in it at all (an overplotted
        # cloud says nothing about how long the kart spent anywhere in it). Between them is the
        # question neither answers and the one every serious analysis tool ships a chart for: how
        # much of the lap is spent at each speed, and at each cornering load. Read down, the column
        # goes peak -> distribution -> the two axes together -> the per-lap reductions.
        self._bands_section = section_heading(BAND_SECTION)
        self._bands_section.setToolTip(BAND_TOOLTIP)
        col.addWidget(self._bands_section)
        self.speed_bands = _BandChart(BAND_SPEED_LABEL)
        self.speed_bands.setToolTip(BAND_TOOLTIP)
        self.speed_bands.setFixedHeight(BAND_HEIGHT)
        col.addWidget(self.speed_bands, 0, Qt.AlignLeft)
        # …and the lateral chart takes the friction circle's OWN ring step for its x labels, so a
        # reader crossing from one to the other in the same column is reading the same rule twice.
        self.lat_bands = _BandChart(BAND_LAT_LABEL, GG_RING_STEP)
        self.lat_bands.setToolTip(BAND_TOOLTIP)
        self.lat_bands.setFixedHeight(BAND_HEIGHT)
        col.addWidget(self.lat_bands, 0, Qt.AlignLeft)
        # The group's disclosure + the sample the outlines are pooled over. A WrapLabel at the
        # app's prose measure and un-aligned in the layout, the construction the ideal-lap notes
        # document: a maximized 1728 px dashboard must not set this to 130 characters a line, and a
        # setFixedWidth would pin the page's own minimum to the measure.
        self.bands_note = WrapLabel("")
        self.bands_note.setProperty("role", "Note")
        self.bands_note.setFont(theme.ui_font(theme.CAPTION))
        self.bands_note.setMaximumWidth(theme.EMPTY_MEASURE_PX)
        col.addWidget(self.bands_note)

        # --- the g-g friction circle
        # Named unit in the header, the convention its peers already follow ("CORNERS · speeds
        # in km/h") — the axes carry the detail, this carries the scan.
        # NO HEADING OF ITS OWN (R11 / PS-5): the friction circle's name was all its heading
        # carried, and the plot names its axes and keys its rings itself (L4-09). It reads as
        # part of the speed-and-g block above, whose "peak lateral g" and "peak braking g" tiles
        # are this circle's extremes. (The DISTRIBUTIONS heading between them stays: it states the
        # charts' weighting, "s per lap", and its hover answers best-vs-median.)
        self.gg = pg.PlotWidget(**NO_PLOT_MENU)
        self.gg.setToolTip(GG_TOOLTIP)
        plot = self.gg.getPlotItem()
        plot.setAspectLocked(True)  # a circle must render round, whatever the pane shape
        for side in ("left", "bottom"):
            ax = plot.getAxis(side)
            ax.setPen(_axis_pen())
            ax.setTextPen(C.text_dim)
            ax.setTickFont(theme.mono_font(10))
            ax.setStyle(maxTickLevel=0, tickLength=3)
        # Both axes are named and united. Without this the friction circle was the one chart on
        # the page whose numbers ("-2.0 / +0.0 / +2.0") stated neither what they measured nor in
        # what — while CORNERS and PER LAP name their units in their own headers.
        label_style = {"color": C.text_dim, "font-size": f"{theme.CAPTION}pt"}
        plot.setLabel("bottom", GG_AXIS_X, **label_style)
        plot.setLabel("left", GG_AXIS_Y, **label_style)
        plot.setMouseEnabled(x=False, y=False)
        plot.setMenuEnabled(False)
        plot.hideButtons()
        self.gg.setBackground(None)
        # Compact + left-aligned (like the tiles/tables): a maximized panel widens the pane and
        # (from WIDE_PANE_PX) the plot with it, but the circle stays a circle — the size is set
        # EXPLICITLY in both axes so it cannot vary with the device pixel ratio (see GG_ASPECT).
        self._set_gg_size(GG_HEIGHT)
        # Reference geometry (rings + axes) is drawn per-refresh, sized to the cloud.
        self._gg_rings: list = []
        self._gg_dots = pg.ScatterPlotItem(size=3, pen=None, pxMode=True)
        plot.addItem(self._gg_dots)
        col.addWidget(self.gg, 0, Qt.AlignLeft)
        # The chart's key: which ring is the 0.5 g rule and which is the measured p98 envelope.
        # Filled per refresh (the envelope's value goes in it), hidden with the section.
        self.gg_key = QLabel("")
        self.gg_key.setWordWrap(True)
        self.gg_key.setProperty("role", "Note")
        self.gg_key.setFont(theme.ui_font(theme.CAPTION))
        col.addWidget(self.gg_key)

        # --- DRIVING reductions (hidden without a g signal)
        #
        # THE FOUR EVENT TILES SHIPPED WITH NO TOOLTIP AT ALL, on a page where every neighbouring
        # tile carries one — so the only four numbers on the page built from the DETECTION series
        # were also the only four that said nothing about where they came from. `DRIVING_TOOLTIP`
        # goes on the section heading AND on each tile: the heading is the surface a reader hovers
        # to ask "what is this group", a tile is what they hover to ask about a number, and the
        # answer is the same sentence either way. (`grip envelope · p98` keeps its own — it is the
        # one tile here that is NOT an event count; it is the combined-g percentile.)
        self._driving_section = section_heading(DRIVING_HEADING)
        self._driving_section.setToolTip(DRIVING_TOOLTIP)
        col.addWidget(self._driving_section)
        self.t_brake = Tile(stats_service.BRAKE_TILE_CAPTION)
        self.t_brake_n = Tile(BRAKE_N_CAPTION)
        self.t_coast = Tile(COAST_CAPTION)
        self.t_longest_coast = Tile(LONGEST_COAST_CAPTION)
        for _t in (self.t_brake, self.t_brake_n, self.t_coast, self.t_longest_coast):
            _t.setToolTip(DRIVING_TOOLTIP)
        self.t_grip_ceiling = Tile(GRIP_CAPTION)
        self.t_grip_ceiling.setToolTip(GRIP_TOOLTIP)
        self._driving_why = None   # `_refresh_driving`'s shortfall, for `_refresh_g_provenance`
        self._driving_grid = self._grid(self.t_brake, self.t_brake_n, self.t_coast,
                                        self.t_longest_coast, self.t_grip_ceiling)
        col.addLayout(self._driving_grid)

        # --- per-SECTOR best/median/σ (hidden without sector lines)
        self._sector_section = section_heading("SECTORS")
        col.addWidget(self._sector_section)
        # (The "theoretical best" tile used to live here, summing this section's best splits and
        # inheriting its 0-sector hide. It is neither of those things now — see the IDEAL LAP
        # block above for where it went and why.)
        #
        # HIDDEN WITHOUT SECTOR LINES, heading and all (R11). It stood on every session for a
        # while, with a line pointing at "Add sector", because hiding it made the capability
        # invisible. But both of the owner's saved tracks hold `sectors: []`, so on every recording
        # he has opened this was a heading and an instruction about a feature he does not use,
        # above CORNERS BY LAP — the corner-keyed split grid the corner partition fills on its own.
        # The way in is where it always was: the "Add sector" button in the map's own header.
        self.sector_table = self._make_table(SECTOR_COLUMNS)
        col.addWidget(self.sector_table)

        # --- the SPLIT-TIME MATRIX: laps down, sectors across (hidden with the section)
        #
        # HERE, DIRECTLY UNDER THE PER-SECTOR SUMMARY, because it is the same three numbers
        # unrolled: the table above gives each sector one best / median / σ, and this gives the
        # laps those were taken over. Reading them apart would mean scrolling a column away to
        # find out which lap owns a best.
        #
        # …and in THIS section column rather than the tall one beside it, which is a layout
        # decision and was checked against `_span_fits`: group 2 already grows one row per lap
        # (PER LAP), so a second lap-length grid there makes the balanced 2-column form band and
        # fall through. Placed in group 1 the two 2-column forms stay balanced, and form #3 —
        # which stacks 1 and 2 together — is unaffected either way.
        self._splits_section = section_heading("SPLITS")
        col.addWidget(self._splits_section)
        self.splits_table = self._make_table(SPLIT_LEAD_COLUMNS + SPLIT_TAIL_COLUMNS)
        self.splits_table.setToolTip(SPLITS_TOOLTIP)
        col.addWidget(self.splits_table)
        self.splits_note = WrapLabel()
        self.splits_note.setProperty("role", "TableNote")
        col.addWidget(self.splits_note)

        # --- the corner-by-corner session report (hidden without detected corners)
        self.corners = self._mount(col, CornersSection(self.corner_clicked.emit))


        # ====================== COLUMN 3 — the three remaining report tables
        # BRAKING, STRAIGHTS and PER LAP are the page's tallest, narrowest content — three grids
        # of numbers that cap themselves at their own columns and so leave the most empty canvas
        # beside them. Measured on the laid-out D24 page the three groups run 983 / 907 / 1338 px,
        # so this is the TALLEST of them and the one the 2-column forms hang a whole grid column
        # on. Its widest member (STRAIGHTS, 610 px) is also what this column has to be GIVEN —
        # see _group_min_width, and PAGE_COL_MIN_PX for what happens when a packer forgets to ask.
        col, self._group = col_right, 2

        # --- braking repeatability + commitment (hidden without corners / a g signal)
        self.braking = self._mount(col, BrakingSection(self.corner_clicked.emit))

        # --- where the coasting is, by place (hidden without corners / a g signal / clean laps).
        # Beside BRAKING because the two are the off-power half and the on-brake half of one
        # stretch of track.
        self.coasting = self._mount(col, CoastingSection(self.corner_clicked.emit))

        # --- the straight-line report + its exit-leverage note (hidden without corners / a best lap)
        self.straights = self._mount(col, StraightsSection(self.corner_clicked.emit))

        # --- per-lap statistics table
        self._laps_section = section_heading("PER LAP")
        col.addWidget(self._laps_section)
        self.lap_table = self._make_table(LAP_COLUMNS)
        self.lap_table.setToolTip(LAP_TABLE_TOOLTIP)
        col.addWidget(self.lap_table)
        # Each column packs its sections to the TOP and absorbs its own slack. Side by side the
        # grid gives all three the tallest one's height, and without this the two shorter columns
        # would hand that difference to whichever of their sections happened to be stretchable.
        for holder in self._columns:
            holder.layout().addStretch(1)

        # ====================== FULL WIDTH, UNDER THE COLUMNS — CORNERS BY LAP
        # Laps down, corners across (hidden without corners / under the decorative floor).
        #
        # NOT IN A SECTION COLUMN, and that was measured rather than preferred. The natural home is
        # under CORNERS (the same corners, unrolled lap by lap, as SPLITS is SECTORS unrolled), but
        # a lap, twelve corners and a lap time want 913 px on the 0060 pair and 924 px on 0062,
        # against the 718 px CORNERS table that sets that column's width today. Registered in the
        # column, it became the column's minimum and knocked the composition down a form at every
        # dashboard width: at the default 1440x900 window (a 1420 px pane) 0060 fell from two
        # columns to "(0,) (1, 2)" and 0062 to ONE column; at 1280x800 both fell to one; at
        # 1900 px both lost the three-column page. Left in the column but unregistered, it would
        # hide three corners and the lap time behind an inner bar at the default window, which is
        # the defect `_group_min_width` exists to stop.
        #
        # So it takes the page's width instead, below every column: no composition moves, and it
        # shows whole wherever the pane holds it. In a quadrant it scrolls itself, like every
        # other table on the page there. It is deliberately NOT registered in `_column_tables`.
        self._corner_grid_band = QWidget()
        band = QVBoxLayout(self._corner_grid_band)
        band.setContentsMargins(0, 0, 0, 0)
        band.setSpacing(theme.SPACE_XS)
        self._corner_grid_section = section_heading("CORNERS BY LAP")
        band.addWidget(self._corner_grid_section)
        # The lap and its time lead and stay put (LOOK-8): see stats_common._FrozenLead.
        self.corner_grid_table = ReportTable(CORNER_GRID_LEAD_COLUMNS, ROW_HEIGHT,
                                             frozen=len(CORNER_GRID_LEAD_COLUMNS))
        self.corner_grid_table.setToolTip(CORNER_GRID_TOOLTIP)
        # A cell names one pass, and a click plays it: the hand says so before the click, over the
        # cells that WILL play only (not the lap / lap-time columns, not an unmatched cell).
        self._corner_matrix = None
        self.corner_grid_table.viewport().setMouseTracking(True)
        self.corner_grid_table.viewport().installEventFilter(self)
        self.corner_grid_table.cellClicked.connect(self._on_corner_grid_clicked)
        band.addWidget(self.corner_grid_table)
        self.corner_grid_note = WrapLabel()
        self.corner_grid_note.setProperty("role", "TableNote")
        band.addWidget(self.corner_grid_note)
        # Between the column grid and the page's slack (the stretch added right after the grid).
        page.insertWidget(page.indexOf(self._column_grid) + 1, self._corner_grid_band)

        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        scroll.setFrameShape(QFrame.NoFrame)
        # STILL AsNeeded, and it no longer fires at either shipped window size.
        #
        # The policy was never the bug. The bug was that two widgets pinned themselves WIDER than
        # the pane and made the whole page pay: the widest report table fixed itself at 730 px
        # (PER LAP, nine columns) and the friction circle at 440 (220 px at 2:1). In the 503 px
        # quadrant the app opens at, the larger of those became the scroll body's minimum, so every
        # heading, every tile row and the DATA TRUST card were laid out 239 px wider than the
        # viewport and then had to be scrolled to. Two widgets that did not fit stopped eight that
        # did.
        #
        # Both now size themselves from the pane (ReportTable, which grows its OWN horizontal bar
        # instead; _set_gg_size, which shrinks the circle), so the body's minimum is the viewport
        # and this bar has nothing to show. AsNeeded is kept rather than turned off because the
        # rule behind it still holds — a statistics page must h-scroll rather than silently clip —
        # and it remains the honest fallback below the friction circle's readable floor.
        scroll.setHorizontalScrollBarPolicy(Qt.ScrollBarAsNeeded)
        # The area goes into this page BEFORE the body goes into it: `setWidget` is where most of
        # the body is first styled (its size hints), and a styled subtree is styled all over again
        # each time it moves (`CentralView._build_grid`) — the other order re-ran the stylesheet
        # over ~360 widgets, 16 ms of every open, to land the same tree.
        lay = QVBoxLayout(self)
        lay.setContentsMargins(0, 0, 0, 0)
        lay.setSpacing(0)
        lay.addWidget(scroll)
        scroll.setWidget(body)
        # ...and while it has nothing to show, ← / → from a Stats table reach the window's video
        # step instead of dying in this area's sideways scroll (widgets.pass_step_arrows).
        pass_step_arrows(scroll)
        self._scroll = scroll
        if render:
            self.refresh()
        else:
            self._stale = True

    # ------------------------------------------------------------------ scaffolding
    def _grid(self, *tiles: Tile) -> QGridLayout:
        g = QGridLayout()
        # The tile grid, on the scale. It was `0,0,0,4` / 18 / 8 — one step, one nudge and one
        # step. No bottom margin: the GROUP separator is the next heading's (SPACE_S above every
        # `section_heading`, on top of the column's own SPACE_XS), so a section reads the same
        # gap whether tiles, a note or a table end the one above. The columns are SPACE_L apart —
        # the widest gap that still reads as one row at the 148 px tile floor — and the rows
        # keep SPACE_S.
        g.setContentsMargins(0, 0, 0, 0)
        g.setHorizontalSpacing(theme.SPACE_L)
        g.setVerticalSpacing(theme.SPACE_S)
        self._place_tiles(g, list(tiles), self._tile_cols)
        # Registered for the responsive reflow (C6) WITH THE SECTION GROUP IT SITS IN: a narrow
        # quadrant re-places every grid at fewer columns instead of pushing the 4th column
        # off-pane, and a composed page gives each grid its OWN column's answer — the three
        # columns are no longer equal (see _place_columns), so one number for all of them would
        # have to be the narrowest column's and would waste the widest.
        self._tile_grids.append((g, list(tiles), self._group))
        return g

    @staticmethod
    def _place_tiles(g: QGridLayout, tiles: list, cols: int):
        """(Re-)place `tiles` into `g` at `cols` columns, left-packed.

        removeWidget() FIRST — always, even though the first call has nothing to remove (it is a
        documented no-op for a widget the layout does not hold).

        WHY, and it is not tidiness: this runs AGAIN whenever the reflow changes the column count,
        and QGridLayout.addWidget is not an idempotent "move" for a widget the same layout already
        holds. Qt reacts to it inside QLayout::addChildWidget by DELETING that widget's existing
        layout item — removeWidgetRecursively -> `delete lay->takeAt(i)` — i.e. it mutates, through
        the layout's own virtuals, the very layout addWidget is midway through inserting into. One
        such pass over the page's ~30 tiles was enough to leave the process in a state where the
        next burst of Qt-object destruction died: a View ▸ Units or View ▸ Colour-blind-safe cues
        toggle, after nothing more than ordinary tab use, SIGSEGV'd inside Shiboken::Object::destroy
        in whichever table refill or pyqtgraph re-plot happened to run first (QA W8-01 — the fatal
        frame moved between five tables in three modules, which is why it never looked like one
        table's bug).

        Taking each tile out first makes the add a plain insert and addChildWidget finds nothing to
        unpick. MEASURED on the reporter's sequence, Laps<->Stats churn then 30 toggles: 8/8 clean
        runs with the removeWidget, 5 deaths in 11 without it. The deeper PySide6 6.11 defect that
        turns the re-entrant item delete into a crash is NOT root-caused; what is proven is that
        this call is what arms it (disabling _place_tiles alone: 8/8 clean)."""
        for t in tiles:
            g.removeWidget(t)
        for i, t in enumerate(tiles):
            g.addWidget(t, i // cols, i % cols)
        for c in range(TILES_PER_ROW_WIDE + 1):
            g.setColumnStretch(c, 0)
        g.setColumnStretch(cols, 1)  # left-pack the tiles; slack stays right

    def _group_min_width(self, group: int) -> int:
        """The narrowest a column carrying `group` may be SET — its widest non-reflowing member.

        Everything else on this page yields to its column: prose wraps, tiles re-place, the
        friction circle shrinks, the sparkline caps. A REPORT TABLE does neither — it is
        content-sized and scrolls (see ReportTable) — so it, and only it, can turn a narrow column
        into hidden data. Hidden tables are excluded: a session with no corners has no CORNERS
        table and must not be laid out around one."""
        need = PAGE_COL_MIN_PX
        for table in self._column_tables[group]:
            if not table.isHidden():
                need = max(need, table.content_width())
        return need

    def _grid_column_min(self, groups) -> int:
        """What one GRID column must be given to carry `groups` stacked in it."""
        return max(self._group_min_width(g) for g in groups)

    def _group_height(self, group: int) -> int:
        """How tall one section group's own content is, independent of the band it is dealt into.

        The holder's layout hint rather than the widget's height: a spanning holder has already
        been stretched to its band, so its `height()` is the answer to the question this is asked
        in order to decide."""
        return self._columns[group].layout().sizeHint().height()

    def _span_fits(self, layout) -> bool:
        """Would the column that SPANS the band fit inside the column that stacks beside it?

        This is the invariant _place_columns' shape depends on, and it used to be argued in prose
        from one recording's numbers instead of being asked. A grid column holding one group spans
        every row; if that group is TALLER than the two stacked beside it, Qt grows both of those
        rows to fit it and the difference is paid out as an EMPTY BAND inside the stack — a gap
        between two sections, next to a full column.

        It is not hypothetical and it is not exotic. Group 2 holds PER LAP, which takes one row per
        clean lap and is uncapped, while groups 0 and 1 gain nothing per lap: measured on D24 (38
        laps) the three stand 983 / 907 / 1338 px, so the stack leads by 626 px — about 26 rows at
        the 24 px grid row. The owner's own 0062 recording has 65 clean laps, which puts group 2 at
        2334 px against a 1894 px stack and opens a 130 px band in the LEFT column of the default
        1440x900 window under ⌘⇧S. The layout that was correct for one recording was wrong for the
        next one on the same disk.

        So the fit is measured, per session, at refresh: the widths decide which compositions the
        pane can pay for, and this decides which of those the CONTENT can. Form #3 stacks the two
        growing groups together and spans the group that does not grow, so it is safe by
        construction and remains available underneath."""
        rows = max(len(groups) for groups in layout)
        if rows < 2:
            return True                       # one row: nothing spans, nothing can band
        for gcol, groups in enumerate(layout):
            if len(groups) != 1:
                continue
            stack = [g for other, gs in enumerate(layout) if other != gcol for g in gs]
            if not stack:
                continue
            room = (sum(self._group_height(g) for g in stack)
                    + (len(stack) - 1) * theme.SPACE_XS)
            if self._group_height(groups[0]) > room:
                return False
        return True

    def _choose_layout(self):
        """The widest composition this pane can pay for AND this session's content can fill.

        Falls through PAGE_LAYOUTS in preference order, asking two questions of each: can every
        column be given its widest non-reflowing member (_grid_column_min), and does the column
        that spans the band fit beside the one that stacks (_span_fits). The single column is the
        floor and is always legal, which is what keeps every quadrant (and the app's 845x414
        minimum) on exactly the page it has always rendered."""
        room = self._pane_width() - 2 * theme.SPACE_M
        for layout in PAGE_LAYOUTS:
            if len(layout) == 1:
                return layout
            need = (sum(self._grid_column_min(gc) for gc in layout)
                    + (len(layout) - 1) * PAGE_COL_GAP)
            if need <= room and self._span_fits(layout):
                return layout
        return PAGE_LAYOUTS[-1]

    def _column_count(self) -> int:
        """How many section columns the page is composed into RIGHT NOW — the arrangement in
        force, not a re-derivation of it (the two could disagree between a resize and its
        layout pass, and every reader of this wants the one on screen)."""
        return len(self._layout)

    def _place_columns(self, layout) -> None:
        """(Re-)deal the three section columns into `layout`'s grid columns.

        removeWidget() FIRST, always, for the reason _place_tiles sets out at length — this runs
        again whenever the pane crosses a threshold, and QGridLayout.addWidget is not a "move" for
        a widget its own layout already holds.

        A GRID COLUMN HOLDING ONE GROUP SPANS THE WHOLE BAND. A grid ROW is shared by every column
        in it, so a column with one section beside a column with two would band the page: the lone
        section's top would sit level with the first of the pair, and the gap under the shorter of
        them would be the difference. Spanning gives every band exactly one item, and there is no
        gap anywhere.

        A SPANNING ITEM TALLER THAN THE ROWS IT SPANS IS THE ONE WAY THIS SHAPE CAN STILL OPEN A
        GAP, because Qt grows both rows to fit it. This used to be argued away in prose here, from
        one recording's measured heights — and the recording on the next line of the same disk
        broke it (65 clean laps, a 130 px band at the app's default window). It is `_span_fits`
        now: a question the packer asks of every candidate, per session, rather than a claim this
        docstring makes on their behalf.

        THE MINIMUMS ARE INSTALLED ONLY WHEN COMPOSED. Left to equal stretch alone Qt would hand
        three EQUAL columns of 609 px to groups needing 440/718/610, which is exactly the P1 this
        packer exists to stop. On the single column they are NOT installed: there the contract is
        the quadrant's — a table too wide for the pane scrolls itself rather than making the whole
        page scroll — and a 718 px floor would put a horizontal scrollbar under a 445 px page."""
        for holder in self._columns:
            self._column_grid.removeWidget(holder)
        rows = max(len(groups) for groups in layout)
        for gcol, groups in enumerate(layout):
            span = rows // len(groups)
            for row, group in enumerate(groups):
                self._column_grid.addWidget(self._columns[group], row * span, gcol, span, 1)
        composed = len(layout) > 1
        for c in range(PAGE_COLS_MAX):
            live = c < len(layout)
            self._column_grid.setColumnStretch(c, 1 if live else 0)
            self._column_grid.setColumnMinimumWidth(
                c, self._grid_column_min(layout[c]) if (live and composed) else 0)

    def _planned_widths(self, layout) -> list[int]:
        """What each grid column of `layout` will be LAID OUT at, computed rather than read back.

        Read back is the obvious way and it does not work: the widgets carry the PREVIOUS
        arrangement's widths until the layout pass that follows this one, so the friction circle
        would be sized for the composition the page just left. So this reproduces the rule
        QGridLayout applies to equal stretches over unequal minimums — hand every column an equal
        share; any column whose minimum exceeds that share takes its minimum instead and leaves the
        pool; repeat until the rest fit. Verified against the real laid-out geometry on D24 at all
        three composed panes: 494/718 at 1260, 718/654 at 1420, 500/718/610 at 1900, exact in
        every column.

        Under- and over-reading are NOT symmetric here, which is why this is worth computing:
        under-read only costs the friction circle some diameter, while an over-read pins a fixed-
        width chart wider than the column that has to hold it."""
        mins = [self._grid_column_min(groups) for groups in layout]
        room = (self._pane_width() - 2 * theme.SPACE_M
                - (len(layout) - 1) * PAGE_COL_GAP)
        out = [0] * len(mins)
        pending = list(range(len(mins)))
        while pending:
            share = room // len(pending)
            over = [i for i in pending if mins[i] > share]
            if not over:
                for i in pending:
                    out[i] = share
                break
            for i in over:
                out[i] = mins[i]
                room -= mins[i]
                pending.remove(i)
        return out

    def _column_width(self, group: int = 0) -> int:
        """The width the grid column carrying `group` is laid out in.

        The whole body on a single column — what it has always been — and that column's planned
        share once the page composes (see _planned_widths)."""
        layout = self._layout
        if len(layout) == 1:
            return max(1, self._pane_width() - 2 * theme.SPACE_M)
        planned = self._planned_widths(layout)
        for gcol, groups in enumerate(layout):
            if group in groups:
                return max(1, planned[gcol])
        return PAGE_COL_MIN_PX

    def _budget_gg_gutters(self):
        """Give the friction circle's axis TITLES the room they measure.

        The same pyqtgraph arithmetic that clipped the charts panel's `distance (m)` clipped this
        chart's `lateral g` by 7.4 px through its descenders, at every size — see
        widgets.budget_plot_gutters for the mechanism and for why the number is measured. This is a
        bare PlotWidget rather than a GraphicsLayoutWidget, so the margins that position the plot
        are the PlotItem's OWN internal layout's rather than a central layout's; the measurement is
        identical either way because it is taken against what the viewport can show."""
        plot = self.gg.getPlotItem()
        budget_plot_gutters(self.gg, plot.layout, (plot,), inset=theme.SPACE_XXS)

    def _set_gg_size(self, height: int):
        """Pin the friction circle in BOTH axes (see GG_ASPECT / U8-01), at the largest size the
        pane can actually give it. Fixed, not maximum: a maximum still lets pyqtgraph's
        DPR-dependent sizeHint pick the actual width below the cap.

        `height` is the CEILING for this pane class (GG_HEIGHT / GG_HEIGHT_WIDE); the pane decides
        whether it gets it. 220 px at 2:1 is 440 px wide, against a 445 px pane at 1280x800 less
        24 px of gutters — so left pinned it was the page's last horizontal overflow, and being
        wider than the pane it was ALSO the one thing on the page a horizontal scroll could not
        help you read (a circle you have to scroll is not a circle). Sizing it from the pane is
        the section yielding gracefully rather than being hidden."""
        room = self._column_width(GG_GROUP)   # its own section column, not the whole page
        height = max(GG_MIN_HEIGHT, min(int(height), int(room / GG_ASPECT)))
        width = int(height * GG_ASPECT)
        self.gg.setFixedHeight(height)
        self.gg.setFixedWidth(width)
        # APPLY THE SIZE NOW, then force the plot's own graphics layout to catch up, THEN measure.
        # setFixedWidth/Height only ask the parent layout for a size; the widget itself changes
        # later, and pyqtgraph sizes its SCENE from the widget. Measuring in between reads a plot
        # laid out for the new height inside a viewport still reporting the old one, and the gutter
        # comes out of that mixture — 24 px of reserve where 2 was right, on the maximize.
        self.gg.resize(width, height)
        self.gg.getPlotItem().layout.activate()
        self._budget_gg_gutters()

    def _pane_width(self) -> int:
        """The width the tiles actually get, derived from THIS widget rather than read off the
        scroll viewport. Inside a resizeEvent the viewport still carries its previous width (the
        child layout has not been applied yet), so measuring it there reflows the page to the
        size it used to be — visible when a window is sized before it is first shown. The scroll
        area fills this widget with no margins, so its viewport is our width less the scrollbar."""
        if self._scroll is None:
            return self.width()
        bar = self._scroll.verticalScrollBar()
        return self.width() - (bar.width() if bar is not None and bar.isVisible() else 0)

    def resizeEvent(self, event):
        super().resizeEvent(event)
        self._reflow_tiles()
        self._finish_layout()

    def _finish_layout(self) -> None:
        """Apply the reflow's sizes within this resize, so no frame shows the old page.

        Qt lays the scroll area out BEFORE this widget's resizeEvent, at the body's old minimum,
        and the reflow then re-sizes the friction circle and re-deals the columns: the body's new
        minimum reached the scroll area one or two event-loop rounds later, by posted layout
        requests. Until then a painted frame showed a sideways scrollbar — measured jailed and
        offscreen on a one-lap synthetic of the demo circuit: 7 px (body 503 in a 496 px viewport)
        from 1440x900 to 1100x1300, 247 px from 2560x1400 to 1440x900 (163 on the demo), and 254 px
        when the lap column was dragged to its narrowest.

        So when the range is not 0 right after the reflow, the page's layouts are activated here,
        deepest first, and the scroll area re-reads the body (cool/grid-polish). Measured on the
        demo and the one-lap synthetic: those resizes' handler went from 1.4-4.9 ms to 7.5-24 ms,
        the work the next rounds did anyway (the resize plus four rounds took 44-94 ms before and
        43-90 ms after), and every other resize does not pay it (1.0-2.4 ms either way). The
        settled page is what it was: only WHEN it lands moves."""
        if (self._scroll is None or not self.isVisible()
                or not self._scroll.horizontalScrollBar().maximum()):
            return
        body = self._scroll.widget()
        # Deepest first: each activate re-lays its widget and invalidates its parent's layout
        # (QLayout.activate ends in updateGeometry), so the new minimum climbs to the body in one
        # sweep. An already-active layout returns at once.
        held = [w for w in body.findChildren(QWidget) if w.layout() is not None]
        for w in sorted(held, key=_depth, reverse=True):
            w.layout().activate()
        body.layout().activate()
        # ...and the scroll area re-sizes the body to its new minimum now (QScrollArea re-reads
        # it on a layout request), instead of on the request the body's change posted.
        QApplication.sendEvent(self._scroll, QEvent(QEvent.LayoutRequest))

    def showEvent(self, event):
        """Pay any deferred render BEFORE the page is laid out or painted, then reflow once it is
        on screen — the scrollbar's visibility (and so the usable width) is only settled then.
        Idempotent: the reflow early-returns when nothing changed.

        THE FLUSH IS FIRST, and it is first for two reasons. Qt delivers this event while the page
        is becoming visible and before it can paint, so no stale pixel can reach a screen; and the
        reflow below measures tile size hints, which are wrong if it runs over the previous
        session's contents. This is the tab bar's, the maximize toggle's and the window's own show —
        every route by which this page starts being visible goes through here, so none of them has
        to remember anything."""
        super().showEvent(event)
        self.flush_if_stale()
        self._reflow_tiles()

    def hideEvent(self, event):
        """Leaving the page takes `reveal_trust`'s row mark with it: the mark answers "why was I
        sent here", and a later visit through the tab bar was not sent by anything. A SPONTANEOUS
        hide (the window minimised) is not leaving the page, so it keeps the mark."""
        super().hideEvent(event)
        if not event.spontaneous():
            self.trust.card.set_highlight(None)

    def reveal_trust(self, term: str) -> None:
        """Bring the DATA TRUST card into view with `term`'s row marked, and put keyboard focus on
        the card — the landing half of the lap panel's data-quality chip (CentralView.show_data_trust).

        SCROLLED, NOT ASSUMED. The card sits second on the page, but "second" is below the fold as
        soon as the page carries its no-laps banner and prose (every GPS5-era sample opens that
        way), and anywhere at all once the reader has scrolled the page before. So the heading is
        put at the top of the viewport, and then the marked row is made visible too, for a card
        taller than the viewport whose row is further down.

        FOCUS MOVES TO THE CARD, the in-page-link rule: activating a control that takes you
        somewhere takes the keyboard with you, so the next Tab continues from the card rather than
        from the header chip three panels away, and assistive tech announces the card's name and
        its facts (`_TrustCard` sets both). The card stays out of the Tab ring — setFocus reaches a
        NoFocus widget, the Tab key does not — so no stop is added to the page."""
        self.trust.card.set_highlight(term)
        scroll = self._scroll
        if scroll is not None:
            # The page may have been shown by the same call that brought us here, and a layout
            # request is a POSTED event: without flushing it the heading still reports where it sat
            # before the page's first layout pass, and the scroll lands on a stale position.
            QApplication.sendPostedEvents(None, QEvent.LayoutRequest)
            content = scroll.widget()
            heading_y = self.trust.heading.mapTo(content, QPoint(0, 0)).y()
            top = heading_y
            # THE BAND, NOT THE HEADING, WHEN IT FITS. On the composed dashboard the card is
            # second in its column and the other columns' sections start level with the first, so
            # putting the card's own heading at the top cut the neighbouring column's heading off
            # mid-table (tests/test_stats.py reproduces it on a stub session). The band's
            # top is where every column of it starts; it is used whenever the card still lands
            # whole under it, and the heading alone otherwise (a short window).
            holder = next((h for h in self._columns if h.isAncestorOf(self.trust.heading)), None)
            if holder is not None:
                band_top = holder.mapTo(content, QPoint(0, 0)).y()
                card_bottom = self.trust.card.mapTo(content, QPoint(0, self.trust.card.height())).y()
                if card_bottom - band_top + 2 * theme.SPACE_S <= scroll.viewport().height():
                    top = min(top, band_top)
            scroll.verticalScrollBar().setValue(max(0, top - theme.SPACE_S))
            row = self.trust.card.row_widgets(term)
            if row is not None:
                scroll.ensureWidgetVisible(row[1], 0, theme.SPACE_S)
        self.trust.card.setFocus(Qt.OtherFocusReason)

    def event(self, ev):
        """Re-pen when the window moves to a screen with a different device-pixel ratio.

        A pyqtgraph pen width is in DEVICE pixels (theme.line_width), so the right width depends on
        the screen the window is on right now. Without this the sparkline and the friction circle
        kept the ratio that was current when the page was built, while the charts one tab away
        followed the move — two surfaces in one window disagreeing about the same design weight."""
        if ev.type() == QEvent.Type.DevicePixelRatioChange:
            if theme.set_pen_scale(self.devicePixelRatioF()):
                self._apply_pen_scale()
        return super().event(ev)

    def _apply_pen_scale(self):
        """Re-issue every pyqtgraph pen on this page at the current device-pixel ratio.

        In place rather than through refresh(): the page must re-pen on a screen change whether or
        not a session is loaded, and the rings/baseline carry per-refresh colours that _repen keeps.
        The scatter BRUSHES and the pxMode glyph SIZES are device-independent already and are
        deliberately left alone (scaling a size would draw double-size dots on a Retina panel)."""
        if not hasattr(self, "_gg_rings"):
            return                      # a DPR event landed mid-construction; __init__ will pen
        for plot in (self.spark.getPlotItem(), self.gg.getPlotItem()):
            for side in ("left", "bottom"):
                ax = plot.getAxis(side)
                ax.setPen(_axis_pen())
                # ...and the TEXT pen after it, because AxisItem.setPen also owns the axis TITLE's
                # colour: it ends by writing its own pen's colour into `labelStyle` and re-rendering
                # the label. Without this line, moving the window to a screen with another
                # device-pixel ratio repainted the friction circle's two axis titles in the HAIRLINE
                # colour — 1.19:1, the charts panel's defect arriving here by a different door.
                ax.setTextPen(C.text_dim)
        self._spark_curve.setPen(_spark_curve_pen())
        self._spark_pb_dots.setPen(_glyph_outline_pen())
        for item in (self._spark_baseline, *self._gg_rings):
            _repen(item)
        for chart in (self.speed_bands, self.lat_bands):
            chart.repen()

    def _reflow_tiles(self):
        """Fit the page to the actual pane, in two steps.

        FIRST the page's own COLUMNS: how many PAGE_COL_MIN_PX columns the pane carries, re-dealt
        only when the count changes. THEN, inside one of them, C6's tile reflow — tile columns =
        the column's share of the pane // TILE_MIN_PX, clamped 2..the cap, the cap rising to
        TILES_PER_ROW_WIDE once a single column is dashboard-width on its own; the friction circle
        sizes from the same share. That count is a ceiling: a grid whose own tiles cannot stand
        side by side at it takes fewer (_fit_tile_cols). Re-places widgets only when something
        actually changes (cheap; a resize otherwise costs nothing).

        THE TILE THRESHOLD IS MEASURED AGAINST THE PANE'S SHARE, gutters included, because that is
        what TILE_MIN_PX has always been calibrated against: the 1280x800 quadrant is a 445 px pane
        holding 421 px of body, and it packs THREE tiles into it. Comparing 421 against a "minimum"
        of 148 would drop that quadrant to two columns — a shipped surface changed to make an
        arithmetic tidier.

        AND IT IS ASKED PER SECTION GROUP, because the composed columns are not equal: they are
        each their own content's minimum plus a share of the slack, so at 1920x1200 the three run
        roughly 500 / 718 / 610 px. One count for all of them would have to be the narrowest
        column's, which would leave the widest with four tiles' worth of empty gutter."""
        layout = self._choose_layout()
        if layout != self._layout:
            self._layout = layout
            self._place_columns(layout)
        # A page dealt into columns is a DASHBOARD; a single column is a quadrant, whatever its
        # width. That is the same distinction WIDE_PANE_PX drew when the page had one column and
        # the pane was the column — it is drawn on the column now that those differ.
        wide = len(layout) > 1
        self._wide = wide
        cols_by_group = {}
        for group in range(PAGE_COLS_MAX):
            share = self._column_width(group) + 2 * theme.SPACE_M
            cols_by_group[group] = max(2, min(
                TILES_PER_ROW_WIDE if share - 2 * theme.SPACE_M >= WIDE_PANE_PX else TILES_PER_ROW,
                share // TILE_MIN_PX))
        # UNCONDITIONALLY, not only when the pane crosses a threshold: the friction circle's size
        # is a function of its column's actual width (see _set_gg_size), so a resize INSIDE a
        # class still changes it. Cheap — setFixedHeight/Width on an unchanged value is a no-op.
        self._set_gg_size(GG_HEIGHT_WIDE if wide else GG_HEIGHT)
        # …and the two distribution charts, from the SAME column: their band count is a function of
        # the session (a recording whose speeds span 13-90 km/h has 17 bands, one spanning 25-88
        # has 13) and their width of the pane, so both inputs move on exactly the paths that reach
        # here. Cheap and idempotent — set_width early-returns on an unchanged width.
        #
        # ONE WIDTH FOR THE PAIR, taken from the chart with the MOST bands. Sized independently
        # they stack ragged — on the owner's 0062 the speed chart wants 450 px against the lateral
        # chart's 674, and two boxes in one group ending 224 px apart read as a layout bug rather
        # than as a measurement. Widest rather than narrowest because the per-band cap exists to
        # stop a chart being STRETCHED (the sparkline's 77 px per lap), and 52 px of bar is a wide
        # bar, not a stretched trend line; the narrowest would squeeze the chart that has the most
        # to say. Hidden charts are out of it: a recording with no accelerometer must not be laid
        # out around a lateral chart it is not drawing.
        charts = [c for c in (self.speed_bands, self.lat_bands) if not c.isHidden()]
        if charts:
            width = min(self._column_width(BAND_GROUP), max(c.width_cap() for c in charts))
            for chart in charts:
                chart.set_width(width)
        # The page's headline number stays what it has always been: the widest column's answer.
        self._tile_cols = max(cols_by_group.values())
        # ...and each grid takes FEWER columns than its group's count when its own tiles cannot
        # stand side by side in the column (`_fit_tile_cols`): the count above is a width //
        # TILE_MIN_PX guess, and a tile caption is one line that does not wrap.
        per_grid = tuple(self._fit_tile_cols(tiles, cols_by_group[group], group)
                         for _g, tiles, group in self._tile_grids)
        if (cols_by_group, per_grid) == self._tile_cols_by_group:
            return
        self._tile_cols_by_group = (cols_by_group, per_grid)
        for (g, tiles, _group), cols in zip(self._tile_grids, per_grid, strict=True):
            self._place_tiles(g, tiles, cols)

    def _fit_tile_cols(self, tiles, cols: int, group: int) -> int:
        """The most tile columns, at most `cols`, at which these tiles fit their section column.

        WHY THE GUESS IS NOT ENOUGH. TILE_MIN_PX is a typical tile, and a caption is one line that
        does not wrap: a session too short for a statistic says so IN the caption ("race pace ·
        needs 3 clean laps in a row", 203 px; "best rolling · needs 2 clean laps in a row", 208),
        and three such tiles abreast need 576 px. The page's minimum then outgrew the 472 px column
        the 1280x800 lap panel gives it, the whole page scrolled sideways by 104 px, and every
        right-hand word on it — DATA TRUST's Video sync sentence among them — sat past the pane's
        edge. Tiles that cannot stand three abreast wrap onto a further row instead, exactly as the
        width guess already makes them do in a narrower pane; a grid that fits keeps its count, so
        a session whose captions are short lays out as it always has."""
        width = self._column_width(group)
        while cols > 1:
            # Column c holds tiles c, c + cols, ... (`_place_tiles`); a hidden tile keeps its cell
            # but takes no width, and an empty column takes no spacing.
            widths = [max((t.minimumSizeHint().width() for t in tiles[c::cols]
                           if not t.isHidden()), default=None) for c in range(cols)]
            widths = [w for w in widths if w is not None]
            if sum(widths) + max(0, len(widths) - 1) * theme.SPACE_L <= width:
                break
            cols -= 1
        return cols

    def _make_table(self, columns: list[str]) -> QTableWidget:
        """One report table (see ReportTable): content-sized, scrolling itself when it must.

        Registered against the section group being built, because a table is the one thing on this
        page that cannot yield to a narrow column — so the packer has to be able to ask a group
        what its tables need before it composes (_group_min_width)."""
        table = ReportTable(columns, ROW_HEIGHT)
        self._column_tables[self._group].append(table)
        return table

    def _mount(self, col: QVBoxLayout, section):
        """Place a section built in its own module (see stats_common): its widgets straight into
        column `col` in reading order — no wrapper widget, so the page's tree is what it was when
        the section was built inline — and its report tables registered against the group being
        built, exactly as `_make_table` registers the page's own. A TUPLE in that order is a row
        of tiles, laid out on the page's own reflowing grid (`_grid`): tile layout stays here."""
        for widget in section.widgets():
            if isinstance(widget, tuple):
                col.addLayout(self._grid(*widget))
            else:
                col.addWidget(widget)
        self._column_tables[self._group].extend(section.tables())
        return section

    @staticmethod
    def _fit_table(t: QTableWidget):
        """Re-measure a table after a refill — columns to content, width capped there, height
        pinned so the OUTER column keeps owning the vertical scroll."""
        t.fit()

    # ------------------------------------------------------------------ contract
    def refresh_when_shown(self):
        """Rebuild NOW if this page is on screen; otherwise mark it stale and rebuild when it next
        becomes visible, or the moment anything asks `CentralView` for it.

        THE SEAM'S ENTRY POINT — `rebuild_derived_views`, a palette flip and a unit flip all come
        through here, and the app has no other way in. `refresh()` below keeps its old contract
        (it renders, unconditionally), so a caller holding this widget and calling `refresh()`
        gets exactly what it always got.

        WHY IT IS WORTH A FLAG. On D24 GX010062 (65 laps) a rebuild is 396 ms and this page is 200
        of them; the lap panel shows one of five pages at a time, and every path that rebuilds —
        a start-line drag, a sector edit, ⌘Z, a reference load — was paying for a page the user
        was not looking at. Deferring does not make the work cheaper, it makes it CONDITIONAL:
        drag ten times on the Laps tab and the page renders once, when you open it.

        `isVisible()` is the predicate rather than `isActiveWindow` or a tab-index check because it
        is exactly Qt's own answer to "will this be painted": false for a non-current stack page,
        for a collapsed splitter child and before the window's first show, and true the instant any
        of those changes — at which point `showEvent` fires and pays the debt."""
        if self.isVisible():
            self.refresh()
        else:
            self._stale = True

    def flush_if_stale(self):
        """Render a deferred rebuild, if one is owed. Cheap and idempotent when none is.

        Called from `showEvent` (before Qt can paint) and from the `CentralView.stats_view`
        accessor (before the widget is handed to anybody), which between them cover every way this
        page's contents can be observed."""
        if self._stale:
            self.refresh()

    def refresh(self):
        """Rebuild every group from the session (load / re-segmentation / unit or palette
        flip — the reads are cached on the service side, so a re-render is cheap).

        UNCONDITIONAL: this is the render itself. The seam calls `refresh_when_shown`."""
        self._stale = False
        session = self.session
        st = getattr(session, "stats", None)
        unit = self._speed_unit
        u_label = units.speed_label(unit)

        # SESSION totals
        valid = session.valid_lap_ids()
        # The page's own trust banner: the maximized dashboard has no map to carry the app's
        # amber "drag the start/finish line" CTA. Pointless with no laps — the empty-state block
        # below already tells that story (and names the same line as its next action).
        self.provisional_banner.setVisible(
            bool(valid) and not getattr(session, "timing_verified", True))
        self._set_no_laps_state(bool(valid))
        self._banner_air.setVisible(not (self.provisional_banner.isHidden()
                                         and self.no_laps_note.isHidden()))
        # The absent-accelerometer note sits under the SPEED · G tiles whose dashes it explains,
        # so it hides with them on a lapless recording (the empty-state block tells that story).
        self.no_gmeter_note.setVisible(
            bool(valid) and not getattr(session, "has_gmeter", False))
        excluded = getattr(session, "excluded_lap_ids", list)() or []
        # THE ⚠ SET (Session.lap_warnings): every lap kept out of the bests — the laps
        # the per-lap table and DATA TRUST card below flag, so the count agrees with them.
        dropouts = data_quality.lap_warnings(session)
        # SPACE BETWEEN THE COUNT AND ITS MARK, and it is not a nudge (D1-04). This tile shipped
        # "24⊘": measured on the live composite the ⊘ and the 4 merged into ONE 40x19 ink run with
        # no gap, and at EMPHASIS=15 the ⊘ fills the whole 19 px box against 13 px digits — 1.46x
        # the height of the number it is qualifying. The tile's own legend (setToolTip above) and
        # the DATA TRUST row below both already space it; this was the one of the three that did
        # not, so the same fact printed two ways on one page.
        lap_bits = [str(len(valid))]
        if excluded:
            lap_bits.append(f"{len(excluded)} {EXCLUDED_MARK}")
        if dropouts:
            lap_bits.append(f"{len(dropouts)} {DROPOUT_MARK}")
        self.t_laps.set(" · ".join(lap_bits) if valid else None)
        tot = st.totals() if st is not None else None
        if tot is not None and tot.duration_s > 0:
            # COLLAPSE THE TWINS WHEN THEY AGREE (§5.6). "recorded 28:50" beside "moving 28:50"
            # is two tiles asserting one fact and inviting the reader to hunt for the difference
            # between them; the pair only says something when the kart actually stopped. Compared
            # at the resolution the tiles PRINT (h:mm:ss), because two values that differ by 400 ms
            # render identically and would leave a "difference" nobody can see.
            recorded, moving = fmt_hms(tot.duration_s), fmt_hms(tot.moving_s)
            same = recorded == moving
            self.t_duration.set(recorded, f"{DURATION_CAPTION} · all moving" if same
                                else DURATION_CAPTION)
            self.t_moving.setVisible(not same)
            self.t_moving.set(None if same else moving)
            self._set_distance(tot)
            clock = (f"{tot.start_clock}–{tot.end_clock}"
                     if tot.start_clock and tot.end_clock else None)
            self.t_clock.set(clock)
            # A duration with no wall clock is the synthetic demo (`Session._stats_wall_clock_ms`):
            # no time of day to print, and "on track —" would read as one gone missing.
            self.t_clock.setVisible(clock is not None)
        else:
            self.t_moving.setVisible(True)          # a later refresh may need the twin back
            self.t_clock.setVisible(True)
            for t in (self.t_duration, self.t_moving, self.t_distance, self.t_clock):
                t.set(None)

        # PACE — every figure off `pace_figures`, the report's own call: a figure the clean laps
        # cannot support is a dash whose caption and tooltip say what it needs.
        figs = stats_service.pace_figures(st) if st is not None else None
        pace = figs.pace if figs is not None else None
        if pace is not None:
            self.t_best.set(fmt_time(pace.best))
            # Singular at n=1: "median · 1 clean laps" was the caption on a session where the
            # median IS the only lap.
            self.t_median.set(fmt_time(pace.median),
                              f"median · {pace.n} clean lap{'' if pace.n == 1 else 's'}")
            self.t_sigma.set(f"{figs.sigma:.2f} s" if figs.sigma is not None else None,
                             sigma_caption(pace.middle_half))
            self.t_race_pace.set(fmt_time(figs.race_pace) if figs.race_pace is not None else None,
                                 RACE_PACE_CAPTION)
            self._set_trend(figs.trend)
        else:
            for t in (self.t_best, self.t_median, self.t_sigma, self.t_race_pace, self.t_trend):
                t.set(None)
            self.t_best.set(None, "best lap")
            self.t_median.set(None, "median lap")
            self.t_sigma.set(None, SIGMA_CAPTION)
            self.t_race_pace.set(None, RACE_PACE_CAPTION)
        # With no clean lap at all every tile lacks the same lap, and the HEADING says so (six
        # captions carrying it put the page 7 px into sideways scroll at 1280 x 800, measured on an
        # every-lap-⚠ synthetic session); each tile's own lack is on its own face.
        whole = figs.why.get(stats_service.BEST) if figs is not None else None
        self._pace_section.setText("PACE" if whole is None else f"PACE · {whole.caption}")
        for tile, key, tip in ((self.t_best, stats_service.BEST, ""),
                               (self.t_median, stats_service.MEDIAN, ""),
                               (self.t_sigma, stats_service.SIGMA, SIGMA_TOOLTIP),
                               (self.t_race_pace, stats_service.RACE_PACE, RACE_PACE_TOOLTIP),
                               (self.t_trend, stats_service.TREND, TREND_TOOLTIP)):
            set_shortfall(tile, figs.why.get(key) if figs is not None else None, tip,
                          on_face=whole is None)
        # The rolling best is a stitched target, not a measured lap — it reads straight off
        # Session (never the pace summary) so it survives a session with no clean-lap stats.
        # …except with no clean lap at all, where it dashes under the PACE heading's reason
        # (`stats.rolling_shown`, the report's rule too).
        rolling = stats_service.rolling_shown(
            session.best_rolling_lap() if hasattr(session, "best_rolling_lap") else None, figs)
        # Level with the best lap beside it under the timing step (`stats.rolling_caption`); the
        # caption is always passed, so a refresh that moves the gap over the step restores it.
        best = pace.best if pace is not None else None
        estimated = bool(getattr(getattr(session, "timing_quality", None), "media_clock", False))
        level = stats_service.rolling_level_note(rolling, best, estimated)
        rolling_tip = f"{level}\n\n{ROLLING_TOOLTIP}" if level else ROLLING_TOOLTIP
        # A dashed rolling best lacks the clean lap the PACE heading already names; its tooltip
        # says so too.
        if rolling is None and whole is not None:
            rolling_tip = f"{whole.sentence('Best rolling')}\n\n{rolling_tip}"
        # Too few clean laps in a row for a loop that starts anywhere but the line: it would be
        # the best lap again, so the tile dashes and says what it needs, as race pace does.
        short = figs.why.get(stats_service.ROLLING) if figs is not None else None
        caption = stats_service.rolling_caption(rolling, best, estimated)
        if short is not None:
            name = stats_service.ROLLING_CAPTION
            caption = stats_service.blank_caption(name, short)
            rolling_tip = f"{stats_service.shortfall_sentence(name, short)}\n\n{rolling_tip}"
        set_target_tile(self.t_rolling, rolling, rolling_tip, session, caption=caption)
        self._refresh_spark(session)
        # The runs count is a SESSION total and set here, with the pace group it is derived from
        # (the clean laps), rather than up with the other four: it needs `st`, and a recording with
        # no clean lap has no runs to count — which is a dash, not a 0 the reader would read as
        # "the camera never left the pits".
        runs = st.stint_count() if st is not None else 0
        self.t_runs.set(str(runs) if runs else None,
                        "runs" if runs != 1 else "runs · one continuous")
        self._refresh_stints(st, unit, u_label)
        self.moments.refresh(session)
        self.ideal.refresh(session)

        # SPEED · G — the g peaks over the CLEAN laps (`SessionStats.session_peak_g`: a ⚠ lap's
        # g peak can sit inside its GPS hole), top speed over the VALID laps (`session_vmax`: it
        # reads the fixes, which a hole cannot inflate). `rows` stays the valid laps: it feeds the
        # PER LAP grid, where a ⚠ lap's own figures stand beside its ⚠.
        rows = st.lap_stats() if st is not None else []
        vmax = st.session_vmax() if st is not None else None
        if vmax is not None:
            # Every lap whose Vmax prints as the top is named, not the first of them alone.
            laps_fn = getattr(st, "top_speed_laps", None)
            laps = (laps_fn(lambda v: units.convert_speed(v, unit)) if callable(laps_fn)
                    else [vmax[1]])
            self.t_vmax.set(f"{units.convert_speed(vmax[0], unit):.1f} {u_label}",
                            stats_service.top_speed_caption(laps or [vmax[1]]))
        else:
            self.t_vmax.set(None, "top speed")
        slow = getattr(st, "slowest_corner", lambda: None)() if st is not None else None
        self.t_vmin.set(None if slow is None else
                        f"{units.convert_speed(slow[0], unit):.1f} {u_label}")
        self.t_vmin.setToolTip(slowest_corner_tip(slow, unit, u_label))
        lat_peak, brk_peak = st.session_peak_g() if st is not None else (None, None)
        self.t_peak_lat.set(f"{lat_peak:.2f} g" if lat_peak is not None else None)
        self.t_peak_brake.set(f"{brk_peak:.2f} g" if brk_peak is not None else None)

        self._refresh_bands(st, unit, u_label)
        self._refresh_gg(st)
        self._refresh_driving(st, rows)
        self._refresh_sectors(session, bool(valid))
        self._refresh_splits(session, self._split_matrix(session))
        self.corners.refresh(session, unit, u_label)
        self._refresh_corner_grid(session)
        self.braking.refresh(session)
        self.coasting.refresh(session)
        self.straights.refresh(session, unit, u_label)
        self.trust.refresh(session)
        self._refresh_g_provenance(session)
        self._refresh_lap_table(session, rows, unit, u_label)
        # RE-PACK, because the packer's inputs are what this method just changed. A composition is
        # legal only while every column can still be given its widest table's width, and a refresh
        # is exactly when those move: a unit flip re-measures every speed column, a re-segmentation
        # adds corners (and rows), and a session with no corners hides two tables outright. Without
        # this the page would keep a 3-column arrangement decided for a narrower CORNERS table.
        self._reflow_tiles()

    def _set_distance(self, tot):
        """The SESSION distance tile. The path length is speed-gated in the data layer (a GPS fix
        that teleports is not distance driven), so this also has to be able to say "the trace was
        too broken to measure": below stats.MIN_KEPT_FRAC the service returns None and the tile
        dashes rather than printing a number nobody can trust. When a smaller share was rejected
        the number stands and the tooltip says so — silently dropping metres would be its own
        kind of dishonesty."""
        kept = getattr(tot, "distance_kept_frac", 1.0)
        if tot.distance_m is None:
            self.t_distance.set(None)
            self.t_distance.setToolTip(
                f"Not shown: only {kept * 100:.0f}% of this trace's GPS steps are physically "
                "possible at the speed the same trace reports — the rest are dropped fixes, so a "
                "path length would be a fiction. The recorded time and the lap statistics are "
                "unaffected.")
            return
        self.t_distance.set(f"{tot.distance_m / 1000.0:.1f} km")
        # A handful of rejected steps is not worth a caveat that would round to "0%" — the note
        # appears from a whole percent up (a real 26-minute recording rejects 0.02%). The
        # odometer's own shortfall is said in both states: it is the smoothing's, not the gate's.
        self.t_distance.setToolTip(
            ("Path length of the recorded trace (the sum of its GPS steps)."
             if kept >= 0.99 else
             f"Path length of the recorded trace. {(1 - kept) * 100:.0f}% of the raw steps were "
             "rejected as impossible at the speed the same trace reports (dropped GPS fixes) and "
             "are not counted.")
            + f"\n\n{stats_service.ODOMETER_NOTE}")

    @staticmethod
    def _spark_frame(times: list[float]) -> tuple[float, list[float]]:
        """The sparkline's y CEILING and the laps left above it.

        Tukey's upper fence over the clean lap times (q3 + SPARK_OUTLIER_IQR x IQR): the ceiling is
        the slowest lap AT OR UNDER the fence, so both y labels stay REAL LAP TIMES — a chart that
        prints a percentile as if it were a lap is a worse lie than a flat line. Self-limiting by
        construction: with no outlier the fence sits above every lap, the ceiling is the maximum
        and this is exactly the range the sparkline has always drawn.

        Below SPARK_MIN_FOR_FENCE laps, or with a degenerate IQR (every lap the same time), no lap
        is fenced — quartiles of five numbers are not a description of a session."""
        hi = max(times)
        if len(times) < SPARK_MIN_FOR_FENCE:
            return hi, []
        q1, q3 = (float(v) for v in np.percentile(times, (25, 75)))
        if q3 - q1 <= 0:
            return hi, []
        fence = q3 + SPARK_OUTLIER_IQR * (q3 - q1)
        over = [t for t in times if t > fence]
        if not over:
            return hi, []
        return max(t for t in times if t <= fence), over

    def _refresh_spark(self, session):
        """The PACE trend sparkline: lap time per clean lap (x = the 1-BASED lap number, the
        same number every table shows), PB laps in the best-lap hue, the session best as a
        dashed baseline. Hidden with <2 clean laps (a one-dot trend is noise).

        THE FRAME IS ROBUST (see _spark_frame) and the WIDTH IS CAPPED BY THE SAMPLE COUNT (see
        SPARK_PX_PER_LAP) — the two ways this chart used to be decided by its single worst lap and
        by its pane rather than by its content."""
        trend = getattr(session, "lap_time_trend", list)() or []
        visible = len(trend) >= 2
        self.spark.setVisible(visible)
        if not visible:
            return
        laps = [i + 1 for i, _t in trend]   # 1-based, the app-wide display rule
        times = [t for _i, t in trend]
        pb = pb_mask(times)
        best_colour = QColor(theme.best_lap_colour())  # palette-aware at render time
        # A chart is as wide as it has data for. Un-flagged in the layout, so the item takes
        # min(cell, maximumWidth) — a narrower column still narrows it (see the no-laps prose for
        # the same construction, and for what an alignment flag would cost here).
        self.spark.setMaximumWidth(max(theme.EMPTY_MEASURE_PX,
                                       SPARK_AXIS_W + len(times) * SPARK_PX_PER_LAP))
        self._spark_curve.setData(laps, times)
        self._spark_dots.setData([n for n, on in zip(laps, pb, strict=True) if not on],
                                 [t for t, on in zip(times, pb, strict=True) if not on])
        self._spark_pb_dots.setBrush(pg.mkBrush(best_colour))
        self._spark_pb_dots.setData([n for n, on in zip(laps, pb, strict=True) if on],
                                    [t for t, on in zip(times, pb, strict=True) if on])
        lo = min(times)
        hi, over = self._spark_frame(times)
        self._spark_baseline.setPen(_spark_baseline_pen(best_colour))
        self._spark_baseline.setValue(lo)
        plot = self.spark.getPlotItem()
        pad = max((hi - lo) * SPARK_Y_PAD_FRAC, 1e-3)
        # A fenced frame pays for its marks: the off-scale triangles sit a pad above the ceiling,
        # so they need a second pad of ceiling above THEM or they paint half-clipped.
        plot.setYRange(lo - pad, hi + pad * (2 if over else 1), padding=0)
        plot.setXRange(laps[0], laps[-1], padding=0.04)
        self._spark_over_dots.setData([n for n, t in zip(laps, times, strict=True) if t > hi],
                                      [hi + pad] * len(over))
        plot.getAxis("left").setTicks([[(lo, fmt_time(lo)), (hi, fmt_time(hi))]])
        plot.getAxis("bottom").setTicks([[(laps[0], str(laps[0])),
                                          (laps[-1], str(laps[-1]))]])
        tip = SPARK_TOOLTIP
        if over:
            tip += SPARK_OUTLIER_TIP.format(n=plural(len(over), "lap"),
                                            slowest=fmt_time(max(over)),
                                            kept=len(times) - len(over))
        self.spark.setToolTip(tip)

    def _set_trend(self, slope: float | None):
        """The trend tile: signed s/lap + a plain-language verdict caption. A slope inside
        ±`stats.TREND_STEADY_BAND` reads "steady" (don't narrate noise); None (short session) is
        a dash with the base caption. Both the verdict and the value formatting come from the
        stats layer (`trend_verdict` / `fmt_trend`), so the exported summary's row says exactly
        what this tile says."""
        verdict = stats_service.trend_verdict(slope)
        if verdict is None:
            self.t_trend.set(None, "trend")
            return
        self.t_trend.set(stats_service.fmt_trend(slope), f"trend · {verdict}")

    def refresh_palette(self):
        """Re-render after a colour-blind-palette flip: the best-lap ★ row tint + the purple
        best-sector cells go through the palette accessors, so a re-render recolours them.
        Cheap — every service read is cached. Deferred on a hidden page like any other rebuild:
        the new palette is read at render time, so the page that is eventually shown is in it."""
        self.refresh_when_shown()

    def set_speed_unit(self, unit: str):
        """Re-render the speed-bearing tiles/columns in the new display unit (View ▸ Units).

        The unit is STORED even when the render is deferred — `refresh` reads `self._speed_unit`,
        so a page shown after a flip comes up in the new unit, never in the old one."""
        unit = units.normalize_unit(unit)
        if unit == self._speed_unit:
            return
        self._speed_unit = unit
        self.refresh_when_shown()

    # ------------------------------------------------------------------ groups
    def _show_no_laps_prose(self, on: bool) -> None:
        """Show/hide the zero-lap prose AND ITS OWN AIR, so neither can outlive the other.

        The indent is the layout's, not the label's: a QSS rule that reaches a QLabel rewrites
        that label's contents margins from the rule's own box (widgets.EmptyState carries the
        measurement), and nothing can reach a layout. But a layout's margins survive its only
        child being hidden — an empty row still asks for 2*SPACE_XS of page — so the margins go
        with the slot, which is the same rule widgets.EmptyState._show_slot follows and the same
        defect (a gap nobody could see and nobody had removed) it was written for.

        Indented by the banner's own accent rule plus its padding so the prose starts on the same
        pixel as the line above it and the two halves read as one block."""
        self.no_laps_prose.setVisible(on)
        if on:
            self._no_laps_prose_row.setContentsMargins(
                theme.SPACE_XXS + theme.SPACE_M, theme.SPACE_XS, theme.SPACE_M, theme.SPACE_XS)
        else:
            self._no_laps_prose_row.setContentsMargins(0, 0, 0, 0)

    def _set_no_laps_state(self, has_laps: bool):
        """With zero valid laps every PACE and SPEED · G tile can only render an em-dash, so hide
        both groups behind ONE explanatory block carrying the status bar's copy and the next
        action. SESSION stays (its recorded time/distance/clock are real, lap or no lap) and so
        does DATA TRUST — it is the diagnostic for why no lap was found. Reversible: a
        re-segmentation that finds laps restores every tile.

        The IDEAL LAP block is deliberately NOT listed here. It is not a tile-per-statistic group
        with a lap gate; it has its own composite gate in `IdealSection.refresh`, which runs after
        this and which zero laps already fail (no best lap → no corner basis → no composite). Adding
        it here would be a second gate that agrees with the first only by luck."""
        self.no_laps_note.setVisible(not has_laps)
        if not has_laps:
            self.no_laps_prose.setText(data_quality.no_laps_body_for(self.session))
        self._show_no_laps_prose(not has_laps)
        for section in (self._pace_section, self._speed_section):
            section.setVisible(has_laps)
        for t in (self.t_best, self.t_median, self.t_race_pace, self.t_rolling, self.t_sigma,
                  self.t_trend, self.t_vmax, self.t_vmin, self.t_peak_lat, self.t_peak_brake):
            t.setVisible(has_laps)

    def _refresh_g_provenance(self, session):
        """Every FIXED text that names the g signal's sensor or its window, re-stated per refresh.

        Per refresh and not at construction for the reason the trust card is: `session` is swapped
        under a live page (`view.session = …; view.refresh()`), and a tooltip set once in _build
        would keep describing the recording before it. The bands note is composed in
        `_refresh_bands`, which already runs per refresh.

        `gps_lateral_clause` returns None for an IMU-lateral recording — both D24 recordings — so
        their wording is the constant it always was, byte for byte.

        THREE STATES, NOT TWO. #288 read this as accelerometer-vs-GPS and so left the recordings
        with NO g-meter reading as IMU pages: `gps_lateral_clause` is None there too, and karma.mp4
        went on saying "Lat g is the accelerometer" under a note saying it has none. A page with no
        g-meter hides DRIVING and the friction circle, so the surfaces that need the third state
        are the PER LAP grid and the two peak tiles.

        The peak-braking tile and DRIVING join the set for a different reason than the lateral
        texts did: their claim is a WINDOW rather than a sensor. `gmeter.compute` builds
        `long_g_gps` — the series LONG_SMOOTH_S belongs to — only on the IMU path, so on a
        GPS-derived meter `stats.lap_stats` falls back to the meter's own `long_g` and that window
        was never applied to the number the tile prints."""
        why = gps_lateral_clause(session)
        no_gmeter = not getattr(session, "has_gmeter", False)
        self.gg.setToolTip(GG_TOOLTIP if why is None else gg_tooltip_gps(why))
        if no_gmeter:
            absent = (no_gps_accl_clause(session)
                      if getattr(session, "accelerometer_without_gps", lambda: False)()
                      else NO_GMETER_CLAUSE)
            self.lap_table.setToolTip(lap_table_tooltip_no_gmeter(absent))
            self.t_peak_lat.setToolTip(peak_lat_tooltip_no_gmeter(absent))
            self.t_peak_brake.setToolTip(peak_brake_tooltip_no_gmeter(absent))
        else:
            self.lap_table.setToolTip(
                LAP_TABLE_TOOLTIP if why is None else lap_table_tooltip_gps(why))
            self.t_peak_lat.setToolTip(
                PEAK_LAT_TOOLTIP if why is None else peak_lat_tooltip_gps(why))
            self.t_peak_brake.setToolTip(
                PEAK_BRAKE_TOOLTIP if why is None else peak_brake_tooltip_gps(why))
        # The heading AND each event tile, the #276 rule: the heading answers "what is this group",
        # a tile answers "what is this number", and the answer is the same sentence either way.
        driving_tip = DRIVING_TOOLTIP if why is None else driving_tooltip_gps(why)
        self._driving_section.setToolTip(driving_tip)
        # A dashed tile leads with what it needs (`_refresh_driving` stashed the shortfall; this
        # runs after it and owns these tooltips).
        lack = self._driving_why
        for tile, base in self._driving_event_tiles():
            tile.setToolTip(driving_tip if lack is None else
                            f"{stats_service.shortfall_sentence(base, lack)}\n\n{driving_tip}")

    def _refresh_bands(self, st, unit, u_label):
        """The DISTRIBUTIONS group: the two time-weighted profiles + the disclosure under them.

        THE DEGRADED LADDER HAS THREE RUNGS AND EACH ONE HIDES ONLY WHAT IT HAS TO — the rule the
        sibling groups follow (`_refresh_gg` hides the section, its plot and its key together;
        `_refresh_driving` hides the section and its five tiles):

          * no clean lap at all → the whole group goes, heading and note with it. Nothing here is
            a whole-recording total; every bar is per-lap, so there is nothing to draw;
          * no accelerometer → the LATERAL chart goes, the speed chart stays, and the note stops
            describing the accelerometer's filter (the SPEED · G group's own no-g note, two
            sections up, is what says why the g surfaces are missing — this one must not repeat it
            in different words);
          * too few clean laps for a quartile split → the bars stay and the two outlines go, and
            the note says how many laps a comparison needs instead of leaving a reader to wonder
            which of the three series they are looking at.

        The speed bands are binned in the DISPLAYED unit at a width chosen for it (see
        stats.SPEED_BAND_MPH): a band a reader counts in has to be round in the number on the axis,
        and the two widths are within a fifth of each other in real terms so a View ▸ Units flip
        does not silently change the chart's resolution."""
        width = (stats_service.SPEED_BAND_MPH if units.normalize_unit(unit) == units.MPH
                 else stats_service.SPEED_BAND)
        speed = (st.speed_bands(scale=units.convert_speed(1.0, unit), width=width)
                 if st is not None else None)
        lat = st.lateral_g_bands() if st is not None else None
        has = speed is not None or lat is not None
        self._bands_section.setVisible(has)
        self.bands_note.setVisible(has)
        self.speed_bands.setVisible(speed is not None)
        self.lat_bands.setVisible(lat is not None)
        if not has:
            self.bands_note.setText("")
            return
        parts, method = [BAND_NOTE_BARS], [BAND_METHOD_BARS]
        if speed is not None:
            self.speed_bands.set_x_label(BAND_SPEED_LABEL.format(unit=u_label))
            self.speed_bands.set_bands(speed)
            parts.append(BAND_NOTE_SPEED)
            method.append(BAND_METHOD_SPEED)
        if lat is not None:
            self.lat_bands.set_bands(lat)
            why = gps_lateral_clause(self.session)
            parts.append(BAND_NOTE_LAT if why is None else band_note_lat_gps_short(why))
            method.append(BAND_METHOD_LAT if why is None else band_note_lat_gps(why))
        self.bands_note.setToolTip("\n\n".join(method))
        shown = speed if speed is not None else lat
        if shown.has_split:
            parts.append(BAND_SPLIT_NOTE.format(
                n=shown.fast.laps, fast=fmt_time(shown.fast.median_lap_s),
                slow=fmt_time(shown.slow.median_lap_s)))
        else:
            parts.append(BAND_NO_SPLIT_NOTE.format(
                n=plural(shown.all.laps, "clean lap"),
                need=plural(stats_service.MIN_SPLIT_LAPS, "lap")))
        self.bands_note.setText(" ".join(parts))

    def _refresh_gg(self, st):
        cloud = st.gg_cloud() if st is not None else None
        plot = self.gg.getPlotItem()
        for ring in self._gg_rings:
            plot.removeItem(ring)
        self._gg_rings = []
        has = cloud is not None and len(cloud[0]) > 0
        self.gg.setVisible(has)
        self.gg_key.setVisible(has)
        if not has:
            self._gg_dots.setData([], [])
            return
        lat, lon = cloud
        # Identity (non-semantic) cloud colour — the first chart-series hue, translucent.
        colour = pg.mkColor(theme.CHART_SERIES[0])
        colour.setAlpha(GG_DOT_ALPHA)
        self._gg_dots.setData(np.asarray(lat), np.asarray(lon), brush=pg.mkBrush(colour))
        # Reference rings every 0.5 g out to the cloud's envelope, + hairline axes.
        r_max = float(np.ceil(max(np.max(np.abs(lat)), np.max(np.abs(lon))) / GG_RING_STEP)
                      ) * GG_RING_STEP
        r_max = max(r_max, GG_RING_STEP)
        angles = np.linspace(0.0, 2.0 * np.pi, 90)
        ring_pen = _gg_ring_pen()
        r = GG_RING_STEP
        while r <= r_max + 1e-9:
            ring = plot.plot(r * np.cos(angles), r * np.sin(angles), pen=ring_pen)
            self._gg_rings.append(ring)
            r += GG_RING_STEP
        for angle in (0, 90):
            line = pg.InfiniteLine(pos=(0, 0), angle=angle, pen=ring_pen, movable=False)
            plot.addItem(line)
            self._gg_rings.append(line)
        # The demonstrated grip envelope (p98 of combined g): a dashed accent ring — the
        # "ceiling you actually reached", vs the neutral 0.5 g reference rings.
        env = st.gg_envelope() if st is not None else None
        if env:
            env_pen = _gg_envelope_pen()
            ring = plot.plot(env * np.cos(angles), env * np.sin(angles), pen=env_pen)
            self._gg_rings.append(ring)
        # The key: the dashed ring is a MEASURED result, the solid ones a fixed rule — and the
        # picture alone cannot say which is which.
        self.gg_key.setText(
            f"dashed ring: your grip envelope, {env:.2f} g (p98 of combined g) · {GG_KEY_RINGS}"
            if env else GG_KEY_RINGS)
        # +0.0 for the origin reads as a signed measurement of nothing; the ends keep their sign
        # because on this plot the sign IS the direction (see the axis labels).
        ticks = [(v, fmt_signed(v, 1) if v else "0") for v in (-r_max, 0.0, r_max)]
        plot.getAxis("left").setTicks([ticks])
        plot.getAxis("bottom").setTicks([ticks])
        pad = 0.1 * r_max
        plot.setXRange(-r_max - pad, r_max + pad, padding=0)
        plot.setYRange(-r_max - pad, r_max + pad, padding=0)

    def _driving_event_tiles(self) -> tuple:
        """(tile, its caption) for DRIVING's four event tiles, the ones sharing its tooltip."""
        return ((self.t_brake, stats_service.BRAKE_TILE_CAPTION),
                (self.t_brake_n, BRAKE_N_CAPTION), (self.t_coast, COAST_CAPTION),
                (self.t_longest_coast, LONGEST_COAST_CAPTION))

    def _refresh_driving(self, st, rows):
        """DRIVING, off `SessionStats.driving_medians` — the report's own call: the medians over the
        CLEAN laps (a GPS hole hides a brake event), shown whenever a VALID lap has a driving
        signal. With none of them clean, every tile dashes and the HEADING says what they need; the
        tooltips' sentence is added by `_refresh_g_provenance`, which owns them. (`rows`, the valid
        laps, is not read here any more.)"""
        drv = stats_service.driving_medians(st) if st is not None else None
        has = drv is not None and drv.shown
        self._driving_why = drv.why if has else None
        self._driving_section.setVisible(has)
        for t in (self.t_brake, self.t_brake_n, self.t_coast, self.t_longest_coast,
                  self.t_grip_ceiling):
            t.setVisible(has)
        if not has:
            return
        lack = drv.why
        # THE REASON GOES ON THE HEADING, NOT THE FIVE CAPTIONS: all five dash on the one lack,
        # and "on the brakes / lap · needs 1 clean lap" (195 px) put the page into sideways scroll
        # at 1280 x 800 and 1440 x 900 (measured on an every-lap-⚠ synthetic session); the
        # heading has the room ("STINTS · speeds in km/h" is the same form).
        self._driving_section.setText(DRIVING_HEADING if lack is None
                                      else f"{DRIVING_HEADING} · {lack.caption}")
        self.t_brake.set(f"{drv.brake_s:.1f} s" if drv.brake_s is not None else None)
        self.t_brake_n.set(f"{drv.brake_n:.0f}" if drv.brake_n is not None else None)
        self.t_coast.set(f"{drv.coast_s:.1f} s" if drv.coast_s is not None else None)
        longest = st.longest_coast_s()
        self.t_longest_coast.set(f"{longest:.1f} s" if longest is not None else None)
        # The envelope is over the clean laps too (`gg_envelope`), so it dashes on the same lack.
        env = st.gg_envelope()
        self.t_grip_ceiling.set(f"{env:.2f} g" if env is not None else None)
        self.t_grip_ceiling.setToolTip(
            GRIP_TOOLTIP if lack is None
            else f"{stats_service.shortfall_sentence(GRIP_CAPTION, lack)}\n\n{GRIP_TOOLTIP}")

    def _refresh_sectors(self, session, has_laps: bool):
        sigmas = session.sector_sigmas() if hasattr(session, "sector_sigmas") else []
        has = bool(sigmas)
        # No sector lines, no section (R11 — see the note where it is built).
        self._sector_section.setVisible(has)
        self.sector_table.setVisible(has)
        if not has:
            self.sector_table.setRowCount(0)
            return
        bests = session.session_best_splits()
        medians = (session.sector_medians()
                   if hasattr(session, "sector_medians") else [None] * len(sigmas))
        best_colour = QColor(theme.best_sector_colour())
        # The n behind each σ, over the laps `sector_sigmas` reads. A column whose n is unknown
        # is NOT shown: the gate never assumes laps enough.
        splits = getattr(session, "lap_sector_splits", None)
        ids = getattr(session, "consistency_lap_ids", None)
        counts = (stats_service.sector_counts([splits(i) for i in ids()])
                  if splits is not None and ids is not None else [])
        self.sector_table.setRowCount(len(sigmas))
        for k in range(len(sigmas)):
            name = QTableWidgetItem(f"S{k + 1}")
            self.sector_table.setItem(k, 0, name)
            best = bests[k] if k < len(bests) else None
            best_item = num_item(fmt_time(best) if best is not None else DASH)
            if best is not None:
                # The purple session-best hue — and DELIBERATELY WITHOUT the ★ the same meaning
                # carries elsewhere (lap_table's best-lap cell and best-split cells, and this
                # page's own PACE list). The ★ exists where a tint picks ONE cell out of a column
                # of comparable ones: without a mark, "which of these 21 laps is the best" is
                # carried by hue alone and is lost in greyscale. Here the tint covers the WHOLE
                # column — every cell in it is a session best, because that is what the column IS —
                # so the meaning is already in the header, no cell is being distinguished from its
                # neighbours, and a ★ on all four rows would mark a tautology and devalue the mark
                # on the surfaces where it does work. What WAS missing is the sentence, so the cell
                # now says what it is on hover.
                # (tests/test_accessible_cues.py::test_lap_table_best_cells_carry_non_colour_star_marks
                # holds the column-wide/row-wise distinction, and asserts this column really is
                # column-wide rather than taking the claim on trust.)
                best_item.setForeground(best_colour)
                best_item.setToolTip(
                    f"Session-best S{k + 1} split — the fastest this sector was driven, in the "
                    "same purple the Laps tab paints on the lap that set it.")
            self.sector_table.setItem(k, 1, best_item)
            med = medians[k] if k < len(medians) else None
            self.sector_table.setItem(
                k, 2, num_item(fmt_time(med) if med is not None else DASH))
            # σ waits for stats.MIN_SPREAD_LAPS splits in the column, and its dash says so.
            n = counts[k] if k < len(counts) else 0
            sig = stats_service.spread_shown(sigmas[k], n)
            sig_item = num_item(f"{sig:.2f}" if sig is not None else DASH)
            sig_item.setToolTip(stats_service.spread_needs(n, "laps", "sector"))
            self.sector_table.setItem(k, 3, sig_item)
        self._fit_table(self.sector_table)

    def _refresh_stints(self, st, unit, u_label):
        """The per-run breakdown — shown only where there IS more than one run (see the block
        that builds it). Every derived number keeps the gate its data layer put on it: σ, the
        pace trend and the corner-speed trend all dash rather than describe a two-lap run."""
        rows = st.stints() if st is not None else []
        has = len(rows) > 1
        self._stints_section.setVisible(has)
        self.stints_table.setVisible(has)
        self.stints_note.setVisible(has)
        if not has:
            self.stints_table.setRowCount(0)
            self.stints_note.setText("")
            return
        self._stints_section.setText(f"STINTS · speeds in {u_label}")
        mono = theme.mono_font(theme.TABLE)

        def cell(text: str) -> QTableWidgetItem:
            item = QTableWidgetItem(text)
            item.setTextAlignment(Qt.AlignRight | Qt.AlignVCenter)
            item.setFont(mono)
            return item

        t = self.stints_table
        t.setRowCount(len(rows))
        for r, stint in enumerate(rows):
            label = QTableWidgetItem(f"R{stint.index}")
            label.setToolTip(
                f"Laps {stint.lap_ids[0] + 1}–{stint.lap_ids[-1] + 1} · "
                f"{fmt_hms(stint.duration_s)} on track"
                + ("" if stint.gap_before_s is None else
                   f" · {fmt_hms(stint.gap_before_s)} of recording ahead of it that no lap was "
                   "analysed over"))
            t.setItem(r, 0, label)
            t.setItem(r, 1, cell(str(stint.n)))
            t.setItem(r, 2, cell(fmt_time(stint.best)))
            t.setItem(r, 3, cell(fmt_time(stint.median)))
            sig = stats_service.spread_shown(stint.sigma, stint.n)
            sig_item = cell(f"{sig:.2f}" if sig is not None else DASH)
            sig_item.setToolTip(stats_service.spread_needs(stint.n, "laps", "run"))
            t.setItem(r, 4, sig_item)
            t.setItem(r, 5, cell(stats_service.fmt_trend(stint.trend) or DASH))
            # The tyre channel. Converted at the LAST moment, like every other speed on this page,
            # and the slope with it: km/h per lap and mph per lap are the same measurement in two
            # units, so the band it is compared against is applied to the km/h value.
            vmin = (units.convert_speed(stint.vmin_median, unit)
                    if stint.vmin_median is not None else None)
            t.setItem(r, 6, cell(f"{vmin:.1f}" if vmin is not None else DASH))
            slope = stint.vmin_trend
            if slope is None:
                t.setItem(r, 7, cell(DASH))
            else:
                # Flat prints as an unsigned 0.00 for the reason fmt_trend prints one beside it:
                # a "±0.00" reads as a glitch, and a signed near-zero invites a reader to take a
                # direction off a number the shuffled-label null already covers.
                flat = abs(slope) < stats_service.VMIN_STEADY_BAND
                shown = units.convert_speed(slope, unit)
                t.setItem(r, 7, cell("0.00" if flat else fmt_signed(shown, 2)))
        self._fit_table(t)
        # THE SAMPLE, under the grid that is read off it. Two runs of 4 and 40 laps are not two
        # comparable paces, and the row count is the only thing on screen that says so.
        self.stints_note.setText(
            "Over the clean laps only — "
            + " · ".join(f"R{s.index} {plural(s.n, 'lap')}" for s in rows)
            + f". A run breaks at {fmt_hms(st.stint_break_s())} of unanalysed recording; the "
              f"trends are suppressed under {stats_service.TREND_MIN_LAPS} laps.")

    @staticmethod
    def _split_matrix(session):
        """This session's laps × sectors grid, or None when there is nothing to grid.

        The reads are Session's own (`consistency_lap_ids` / `lap_sector_splits` /
        `effective_sector_count`) rather than SessionStats', for the same reason `_refresh_sectors`
        reads them there: the splits are a projection the SEGMENTATION owns, and SessionStats is
        not given a splits accessor. EFFECTIVE and not placed: a sector line that collapsed onto
        another one emits no boundary, so the column count has to be the one every lap's split
        list is actually cut into or the whole grid blanks (see Session.effective_sector_count)."""
        if not hasattr(session, "lap_sector_splits"):
            return None
        if hasattr(session, "split_matrix"):   # the real Session: its grid is Quickest's too
            return session.split_matrix()
        n_cols = getattr(session, "effective_sector_count", lambda: 0)() + 1
        if n_cols < 2:
            return None
        ids = session.consistency_lap_ids()
        return stats_service.split_matrix(
            ids, [session.lap_sector_splits(i) for i in ids], columns=n_cols)

    def _refresh_splits(self, session, matrix):
        """The laps × sectors grid. `matrix` is the stats layer's SplitMatrix, or None when the
        session has no sector lines / too few laps to tint anything (stats.MATRIX_MIN_LAPS)."""
        has = matrix is not None
        self._splits_section.setVisible(has)
        self.splits_table.setVisible(has)
        self.splits_note.setVisible(has)
        if not has:
            self.splits_table.setRowCount(0)
            self.splits_note.setText("")
            return
        n_cols = matrix.columns
        # laps timed as measured inside a de-drifted session: their cells say so (the session's word)
        as_measured = getattr(session, "sector_as_measured_ids", frozenset)()
        self.splits_table.set_columns(
            SPLIT_LEAD_COLUMNS + [f"S{c + 1}" for c in range(n_cols)] + SPLIT_TAIL_COLUMNS)
        best_colour = QColor(theme.best_sector_colour())
        behind = QColor(theme.behind_colour())
        mono = theme.mono_font(theme.TABLE)
        lap_time = getattr(session, "lap_time", None)
        # Every number in this grid — cell and tooltip alike — is printed to the resolution the
        # MARKS are decided at, read from the data layer rather than typed here. A tooltip a digit
        # finer than the comparison is how "these two cells are identical but one is marked" comes
        # back (see SplitMatrix.is_behind).
        d = stats_service.MATRIX_DECIMALS
        t = self.splits_table
        t.setRowCount(len(matrix.lap_ids))
        for r, lap_id in enumerate(matrix.lap_ids):
            t.setItem(r, 0, QTableWidgetItem(str(lap_id + 1)))
            complete = True
            for c in range(n_cols):
                val = matrix.cells[r][c]
                col_best = matrix.bests[c]
                if val is None:
                    complete = False
                    item = QTableWidgetItem(DASH)
                else:
                    item = QTableWidgetItem(f"{val:.{d}f}")
                    med = matrix.medians[c]
                    gap = None if col_best is None else val - col_best
                    if matrix.is_best(r, c):
                        # The quickest this sector was driven — a tint picking a cell out of a
                        # column of comparable ones, which is exactly where this app's rule says
                        # the mark earns its place (the SECTORS table above deliberately carries
                        # no ★ because its whole column is bests). Both predicates come from the
                        # matrix, which compares what is PRINTED — see SplitMatrix.is_behind.
                        item.setForeground(best_colour)
                        item.setText(item.text() + BEST_SECTOR_MARK)
                        item.setToolTip(f"Session-best S{c + 1} — no clean lap is timed quicker "
                                        "through this sector.")
                    elif matrix.is_behind(r, c):
                        item.setForeground(behind)
                        item.setText(theme.DELTA_BEHIND_ARROW + " " + item.text())
                    if gap is not None and med is not None and not item.toolTip():
                        # BOTH anchors in one sentence, because the cell carries both: the mark is
                        # measured against the typical lap through this sector, the ★ against the
                        # quickest. Two marks reading off two baselines and saying so beats one
                        # baseline that answers only half the question (see MATRIX_SCALE_MIN_S).
                        # Each gap is the printed cell minus the printed anchor beside it.
                        typ = stats_service.pass_vs_typical_s(val, med)
                        to_best = stats_service.printed_gap_s(val, col_best)
                        item.setToolTip(
                            f"{stats_service.fmt_pass_vs_typical(typ)} against your typical "
                            f"S{c + 1} ({med:.{d}f} s); "
                            f"{stats_service.fmt_pass_vs_typical(to_best)} against the sector best "
                            f"({col_best:.{d}f} s, lap {matrix.best_lap[c] + 1}).")
                if lap_id in as_measured:
                    item.setToolTip(" ".join(x for x in (
                        item.toolTip(), stats_service.SPLIT_AS_MEASURED_NOTE) if x))
                item.setTextAlignment(Qt.AlignRight | Qt.AlignVCenter)
                item.setFont(mono)
                t.setItem(r, c + 1, item)
            # The row's own total, from the LAP, never from the row: the splits sum to it, but a
            # sum of the printed cells can land a hundredth off the lap time printed everywhere.
            lt = lap_time(lap_id) if (complete and lap_time is not None) else None
            tail = QTableWidgetItem(fmt_time(lt) if lt is not None else DASH)
            tail.setTextAlignment(Qt.AlignRight | Qt.AlignVCenter)
            tail.setFont(mono)
            t.setItem(r, n_cols + 1, tail)
        self._fit_table(t)
        lo, hi = min(matrix.scales), max(matrix.scales)
        self.splits_note.setText(SPLITS_NOTE.format(
            n=len(matrix.lap_ids), c=n_cols,
            scale=f"{lo:.2f} s" if lo == hi else f"{lo:.2f}–{hi:.2f} s"))

    def grid_pass_at(self, row: int, col: int) -> tuple[int, int] | None:
        """(lap id, cid) a CORNERS BY LAP cell names, or None for the lead columns / no grid."""
        matrix, lead = self._corner_matrix, len(CORNER_GRID_LEAD_COLUMNS)
        if matrix is None or not 0 <= row < len(matrix.lap_ids):
            return None
        if not lead <= col < lead + len(matrix.cids):
            return None
        return matrix.lap_ids[row], matrix.cids[col - lead]

    def grid_cell_plays(self, row: int, col: int) -> bool:
        """Whether a click on this CORNERS BY LAP cell plays a pass: a corner cell with a time,
        matched on track at both edges (CentralView.lap_pass_refusal's rule, read off the grid)."""
        got = self.grid_pass_at(row, col)
        if got is None:
            return False
        m = self._corner_matrix
        r, c = m.lap_ids.index(got[0]), m.cids.index(got[1])
        return m.cells[r][c] is not None and bool(m.resolved[r][c])

    def eventFilter(self, obj, event):
        grid = getattr(self, "corner_grid_table", None)
        if grid is not None and obj is grid.viewport() and event.type() == QEvent.MouseMove:
            index = grid.indexAt(event.position().toPoint())
            plays = index.isValid() and self.grid_cell_plays(index.row(), index.column())
            obj.setCursor(Qt.PointingHandCursor if plays else Qt.ArrowCursor)
        return super().eventFilter(obj, event)

    def _on_corner_grid_clicked(self, row: int, col: int):
        got = self.grid_pass_at(row, col)
        if got is not None:
            self.pass_requested.emit(*got)

    def _refresh_corner_grid(self, session):
        """The laps × corners grid. The matrix is Session's (`corner_matrix`), None without corners
        or under stats.MATRIX_MIN_LAPS clean laps — the same decorative floor SPLITS holds."""
        matrix = getattr(session, "corner_matrix", lambda: None)()
        self._corner_matrix = matrix
        has = matrix is not None
        self._corner_grid_band.setVisible(has)
        self._corner_grid_section.setVisible(has)
        self.corner_grid_table.setVisible(has)
        self.corner_grid_note.setVisible(has)
        t = self.corner_grid_table
        if not has:
            t.setRowCount(0)
            self.corner_grid_note.setText("")
            return
        lead = len(CORNER_GRID_LEAD_COLUMNS)
        t.set_columns(CORNER_GRID_LEAD_COLUMNS + [f"C{cid}" for cid in matrix.cids])
        text_ink = QColor(theme.C.text)
        lap_time = getattr(session, "lap_time", None)
        # The best lap's row stays findable on a shaded grid: the PER LAP grid's ★ on its lap
        # number, withheld exactly as there while the start line is provisional. It is also the
        # lap every corner window here is matched to (the muted cells' tooltip names it).
        best = session.best_lap_id() if hasattr(session, "best_lap_id") else None
        if not getattr(session, "timing_verified", True):
            best = None
        best_colour = QColor(theme.best_lap_colour())
        # The lap time is the one column here the start line moves, so it is demoted exactly as the
        # PER LAP grid below demotes the same number (see _timing_note).
        timing_note = self._timing_note(session)
        d = stats_service.MATRIX_DECIMALS
        t.setRowCount(len(matrix.lap_ids))
        for r, lap_id in enumerate(matrix.lap_ids):
            lap_item = QTableWidgetItem(f"{BEST_LAP_MARK if lap_id == best else ''}{lap_id + 1}")
            if lap_id == best:
                lap_item.setForeground(best_colour)
            t.setItem(r, 0, lap_item)
            complete = True
            for c, cid in enumerate(matrix.cids):
                val = matrix.cells[r][c]
                item = num_item(DASH if val is None else f"{val:.{d}f}")
                if val is None:
                    complete = False
                else:
                    med = matrix.medians[c]
                    if not matrix.resolved[r][c]:
                        # THE MEASURED REFUSAL: shown in the trust tier's muted italic, never marked,
                        # and not part of the typical (stats.CornerMatrix has the numbers).
                        item.setForeground(PROVISIONAL_COLOR)
                        theme.apply_provisional_style(item)
                        # "EVEN WITH THE DRIFT TAKEN OUT" IS UNHEDGED, and may be: this grid is
                        # never drawn under stats.MATRIX_MIN_LAPS clean laps, which is more than the
                        # corners.DRIFT_MIN_LAPS the receiver-drift fit needs (#335) — pinned in
                        # tests/test_provenance_panel.py. Without it, "3 m" reads as 3 m of raw GPS
                        # position, and a reader blames their line for the receiver's scatter.
                        item.setToolTip(
                            f"Not marked: on lap {lap_id + 1}, C{cid}'s entry or exit could not be "
                            f"matched to your best lap's line within "
                            f"{corners.SPATIAL_MATCH_MAX_M:g} m, even with the GPS receiver's "
                            "drift taken out, so its edge is interpolated and this time is not "
                            "precise enough to compare with the other laps — nor to play as a "
                            "pass.")
                    elif med is None:
                        item.setToolTip(
                            f"Not marked: only {plural(matrix.n_resolved[c], 'lap')} matched C{cid} "
                            "on track at both edges — too few to say what a typical lap through it "
                            "is.")
                    else:
                        # THE HEAT SHADE is the ▼ rule graded (stats.CornerMatrix.heat): +2 IS the
                        # ▼, so the mark and the strongest shade can never disagree. The number
                        # goes back to the primary ink on a shade — the behind hue on its own tint
                        # is the one pairing in this grid that would not read (theme.HEAT_ALPHAS).
                        level = matrix.heat(r, c)
                        fill = theme.heat_fill(level)
                        if fill is not None:
                            item.setBackground(QColor(fill))
                            item.setForeground(text_ink)
                        if matrix.is_behind(r, c):
                            item.setText(theme.DELTA_BEHIND_ARROW + " " + item.text())
                        # The slow-lap notes and the σ hover print this same pass the same way.
                        gap = stats_service.pass_vs_typical_s(val, med)
                        item.setToolTip(
                            f"{stats_service.fmt_pass_vs_typical(gap)} against your typical "
                            f"C{cid} ({med:.{d}f} s, the "
                            f"median of the {matrix.n_resolved[c]} laps matched on track through "
                            "it)." + heat_clause(level, matrix.scales[c]))
                    if matrix.resolved[r][c]:
                        item.setToolTip(item.toolTip() + GRID_PLAY_CLAUSE)
                t.setItem(r, c + lead, item)
            lt = lap_time(lap_id) if (complete and lap_time is not None) else None
            tail = num_item(fmt_time(lt) if lt is not None else DASH)
            if timing_note and lt is not None:
                tail.setForeground(PROVISIONAL_COLOR)
                theme.apply_provisional_style(tail)
                tail.setToolTip(timing_note)
            t.setItem(r, 1, tail)
        self._fit_table(t)
        self.corner_grid_note.setText(self._corner_grid_note_text(session, matrix))

    @staticmethod
    def _corner_grid_note_text(session, matrix) -> str:
        """The line under CORNERS BY LAP: the sample, what ▼ is measured against, what the muted
        cells are, and which laps are not rows at all — the ⊘ / ⚠ counts the page's lap tile and
        DATA TRUST card print, in the same marks."""
        n_laps, n_cols = len(matrix.lap_ids), len(matrix.cids)
        scales = [s for s in matrix.scales if s is not None]
        parts = [f"{plural(n_laps, 'clean lap')} × {plural(n_cols, 'corner')}."]
        if scales:
            lo, hi = min(scales), max(scales)
            # Copy #8 (QA 2026-09-26): "▼ is 0.30–1.56 s or more slower than…" read as one range.
            # It is one threshold per corner, set by that corner's own spread.
            parts.append(
                f"▼ = well off your usual time for that corner ({lo:.2f} s at every corner)."
                if lo == hi else
                f"▼ = well off your usual time for that corner ({lo:.2f} s at the steadiest "
                f"corner, {hi:.2f} s at the most variable).")
            # THE SHADE'S KEY, in the same per-corner seconds: a share of that step, where the light
            # shade starts and that its full strength is the ▼ itself (stats.MATRIX_HEAT_STEPS).
            f0 = stats_service.MATRIX_HEAT_STEPS[0]
            d = stats_service.MATRIX_DECIMALS
            h_lo, h_hi = round(f0 * lo, d), round(f0 * hi, d)
            slower, quicker = HEAT_HUE_WORDS.get(theme.active_palette(),
                                                 HEAT_HUE_WORDS[theme.PALETTE_STANDARD])
            parts.append(
                f"Shading is a share of that step: light from {heat_share(f0)} of it ({h_lo:.2f}"
                + ("" if h_lo == h_hi else f"–{h_hi:.2f}") + " s), full at the whole step (every "
                f"▼); {slower} slower than usual, {quicker} quicker.")
        unmarkable = [f"C{cid}" for cid, med in zip(matrix.cids, matrix.medians, strict=True)
                      if med is None]
        if unmarkable and scales:
            parts.append(f"Too few laps matched on track to mark {', '.join(unmarkable)}.")
        elif unmarkable:
            parts.append("Too few laps matched on track to mark any corner.")
        cells = [(val, res) for row, rrow in zip(matrix.cells, matrix.resolved, strict=True)
                 for val, res in zip(row, rrow, strict=True) if val is not None]
        muted = sum(1 for _val, res in cells if not res)
        if muted:
            is_are = "is" if muted == 1 else "are"   # agrees with `muted`, its subject (K2)
            parts.append(f"{muted} of {plural(len(cells), 'cell')} {is_are} muted: that lap's "
                         "corner edge was not matched on track, so the time is shown but never "
                         "marked or counted in the typical.")
        excluded = len(getattr(session, "excluded_lap_ids", list)() or [])
        # The ⚠ set, each kind named: the grid runs over `consistency_lap_ids`, which leaves out
        # every ⚠ lap (a dropout, off the line, timed across a missing chapter) alike.
        kinds = list(data_quality.lap_warning_kinds(session).values())
        left = []
        if excluded:
            left.append(f"{excluded} {EXCLUDED_MARK} excluded")
        for kind, adjective in data_quality.WARN_ADJECTIVE.items():
            if kinds.count(kind):
                left.append(f"{kinds.count(kind)} {DROPOUT_MARK} {adjective}")
        if left:
            listed = (left[0] if len(left) == 1 else
                      f"{', '.join(left[:-1])} and {left[-1]}")
            parts.append(f"Not in the grid: {listed} "
                         f"lap{'' if excluded + len(kinds) == 1 else 's'} (see the Laps tab).")
        return " ".join(parts)

    @staticmethod
    def _timing_note(session) -> str:
        """Why a LAP TIME on this page is demoted, or "" when it is not: the provisional start line
        or a degraded clock. One author for the PER LAP grid and CORNERS BY LAP, which both print
        the same laps' times."""
        verified = getattr(session, "timing_verified", True)
        quality = getattr(session, "timing_quality", None)
        return (PROVISIONAL_TOOLTIP if not verified
                else estimated_timing_tooltip(quality)
                if quality is not None and quality.degraded else "")

    def _refresh_lap_table(self, session, rows, unit, u_label):
        has = bool(rows)
        self._laps_section.setVisible(has)
        self.lap_table.setVisible(has)
        self._laps_section.setText(f"PER LAP · speeds in {u_label}")
        # These Time cells are literally the laps the Laps tab already demotes, so demote them
        # identically here: muted + italic + the explaining tooltip while the start line is
        # PROVISIONAL or the clock is DEGRADED. Only the Time column — Vmax/Avg/g/brake are
        # measured whatever the start line is, and muting the whole table would tell the reader
        # nothing about which numbers the unverified line actually moves.
        verified = getattr(session, "timing_verified", True)
        timing_note = self._timing_note(session)
        best = session.best_lap_id() if hasattr(session, "best_lap_id") else None
        # The Laps tab suppresses the ★/best colour entirely while provisional (a "best" against
        # an arbitrary start line is meaningless). Match it, or this page would keep vouching for
        # a fastest lap in the very column it just muted.
        if not verified:
            best = None
        # C7: the page's DATA TRUST card says ⚠ laps are "flagged ⚠" — flag them HERE too (the
        # Laps tab already does), or the promise reads as broken. The ONE ⚠ set: a GPS dropout
        # (its own words) or a lap that left the line the other laps drive (its sentence).
        warned = data_quality.lap_warnings(session)
        self.lap_table.setRowCount(len(rows))
        best_colour = QColor(theme.best_lap_colour())
        # The Laps tab's ★ rule (`best_lap_mark_ids`): the best lap and any lap whose time prints
        # as its time, a ⚠ lap left out — so a printed tie is starred alike on both pages.
        starred = best_lap_mark_ids({s.idx: s.time for s in rows}, best, set(warned))
        for r, s in enumerate(rows):
            mark = BEST_LAP_MARK if s.idx in starred else ""
            warn = DROPOUT_SUFFIX if s.idx in warned else ""
            lap_item = QTableWidgetItem(f"{mark}{s.idx + 1}{warn}")  # 1-based, the app-wide rule
            if warn:
                lap_item.setToolTip(warned[s.idx] or DROPOUT_TOOLTIP)
            if s.idx in starred:
                lap_item.setForeground(best_colour)
            self.lap_table.setItem(r, 0, lap_item)

            def num(v, fmtstr):
                return num_item(fmtstr.format(v) if v is not None else DASH)
            time_item = num_item(fmt_time(s.time))
            if timing_note:
                time_item.setForeground(PROVISIONAL_COLOR)
                theme.apply_provisional_style(time_item)
                time_item.setToolTip(timing_note)
            self.lap_table.setItem(r, 1, time_item)
            for c, kmh in ((2, s.vmax_kmh), (3, s.avg_kmh), (4, s.vmin_kmh)):
                self.lap_table.setItem(
                    r, c, num(units.convert_speed(kmh, unit)
                              if kmh is not None else None, "{:.1f}"))
            self.lap_table.setItem(r, 5, num(s.peak_lat_g, "{:.2f}"))
            self.lap_table.setItem(r, 6, num(s.peak_brake_g, "{:.2f}"))
            self.lap_table.setItem(r, 7, num(s.brake_s, "{:.1f}"))
            self.lap_table.setItem(r, 8, num(s.coast_s, "{:.1f}"))
        self._fit_table(self.lap_table)
