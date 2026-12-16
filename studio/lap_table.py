"""LapTable: lap times / distances / entry speed. Multi-select rows to compare laps.

Cells sort by their numeric Qt.UserRole key, not text (so "1:08.408" sorts as 68.408 s), from the
mouse or the keyboard — the header is a tab stop with its own ring (_KeyboardSortHeader).
Row/cell highlights are keyed by lap id so they survive sorts: ▶ playing marker, green best
lap (kept through the selection, _TowerDelegate), blue Qt selection, purple per-sector session-best
cells, ⚠ GPS-dropout flag, a slow lap's culprit cue ("▼ C5" in muted ink, its story note on
hover — `story.slow_lap_notes`: it labels the lap, never re-ranks or dims it), and a footer that
counts the cue rows ("2 slow laps marked ▼") and whose "next ›" scrolls to each. The Δbest column
is the timing-tower read: each lap's gap to the best with an in-cell bar on a fenced, clean-lap
scale (delta_bar_scale). The
SESSION-BESTS footer is plain labels below the table, immune to sort/selection. An EXCLUDED
strip below the table lists substantial laps the median band left out of the times/bests (a
mis-segmented short/long lap, an out-lap, or an in-lap) — kept out of the sortable rows so a
short excluded lap can't sort to the top as the "fastest". The strip has TWO tiers: a muted
one-liner for the odd stray lap, and a warning voice once the excluded share crosses
EXCLUDED_WARN_RATIO (QA L3-06 — half a session going missing read exactly like one lap going
missing).
"""

from __future__ import annotations

import bisect
import math
import statistics
from dataclasses import dataclass
from typing import TYPE_CHECKING

from PySide6.QtCore import (
    QEvent,
    QItemSelection,
    QItemSelectionModel,
    QLineF,
    QModelIndex,
    QPointF,
    QRect,
    QRectF,
    QSize,
    Qt,
    QTimer,
    Signal,
)
from PySide6.QtGui import (
    QBrush,
    QColor,
    QFontMetrics,
    QFontMetricsF,
    QPainter,
    QPen,
    QPolygonF,
    QRegion,
)
from PySide6.QtWidgets import (
    QAbstractItemView,
    QAbstractScrollArea,
    QApplication,
    QButtonGroup,
    QFrame,
    QHBoxLayout,
    QHeaderView,
    QLabel,
    QMenu,
    QPushButton,
    QScrollArea,
    QScrollBar,
    QStackedWidget,
    QStyle,
    QStyledItemDelegate,
    QStyleOptionHeader,
    QStyleOptionViewItem,
    QTableWidget,
    QTableWidgetItem,
    QToolTip,
    QVBoxLayout,
    QWidget,
)

from . import chart_stats, data_quality, motion, prefs, provenance_panel, story, theme, units
from . import stats as stats_service
from ._signal import (
    DIST_DECIMALS,
    MIN_LAP_SAMPLES,
    MIN_LAP_TIME,
    PRINT_DECIMALS,
    SPEED_DECIMALS,
    best_lap_mark_ids,
    closed_lap_ids,
    delta_best_gaps,
    fmt_signed,
    fmt_time,
    is_best_at_print,
    lap_label,
    plural,
    too_brief_note,
)

# Re-exported: `printed_ms` and `delta_best_gaps` lived here; their Qt-free home is `_signal`.
from ._signal import printed_ms as printed_ms

# The ONE "level with your best" rule (DOMAIN-6): two laps closer than the best instrument can
# separate at 2σ. The PB sentences say "level" under it; the Δ bar refuses to colour under it.
from .library import PB_PRECISION_S, within_timing_precision
from .widgets import (
    NUM_ROLE,
    EmptyState,
    NumItem,
    ToggleButton,
    icon_button,
    pass_step_arrows,
    set_tone,
)

if TYPE_CHECKING:  # the injected session — typed for readers, not imported at runtime
    from .session import Session

BASE_COLOR = QColor(theme.C.text)             # default row text
# The two "best" foregrounds are PALETTE-DEPENDENT (green/purple by default, blue/teal in the colour-
# blind palette), so they're resolved per-refresh via theme.best_lap_colour()/best_sector_colour()
# rather than frozen at import — a palette flip then recolours the cells on the next refresh().
CURRENT_PREFIX = "▶ "  # current (playing) lap marker
# GPS-dropout lap (low-confidence). ⚠ STAYS TEXT, deliberately: U+26A0 is IN Inter (measured —
# 13x11 of ink at TABLE=13, 1 px off the cell's optical centre), it is the app's most-repeated
# trust mark, and it appears mid-sentence and mid-readout where a pixmap cannot go. The mark, and
# the suffix built from it, so the four surfaces that spell it share one definition.
DROPOUT_MARK = "⚠"
DROPOUT_SUFFIX = f" {DROPOUT_MARK}"
# NON-COLOUR redundancy for the "best" cues so they read without the green/purple hue (colour
# blindness / greyscale): a ★ marks the overall best lap's Lap cell and each session-best split
# cell. Paired with the existing bold, the star carries the meaning independent of colour.
BEST_LAP_MARK = "★ "     # prefixes the best lap's Lap cell (after any ▶ current marker)
BEST_SECTOR_MARK = " ★"  # suffixes a session-best split cell's value
# The ★ LEGEND (QA IA-07). ONE glyph, ONE convention — "the session best in this context", the rule
# the two marks above encode — but it was painted with an EMPTY tooltip on every cell that carried
# it, in two tables, and spelled out in exactly one header tooltip. So the cell wearing the mark
# answered nothing on hover, and the Corners table, which wears it too, said nothing anywhere.
# These state the same rule in each place the mark can appear; they are APPENDED to whatever trust
# note the cell already carries (dropout / provisional / estimated) rather than replacing it.
BEST_LAP_TIP = "★ Session best — the fastest complete lap in this recording."
# ...on a lap whose time PRINTS as the best lap's without being it (`_best_mark_ids`): it wears the
# same ★, and the hover names the lap every Δbest is measured from.
BEST_LAP_TIE_TIP = ("★ {words} — the same time as the best lap's, to the millisecond shown. "
                    "Δbest is measured from lap {lap}.")
# The words a tied lap's ★ is named by, in its hover and on the video ruler's: LEVEL with the best,
# never "the session best" — two laps cannot both be THE best lap, and only one is the Δ reference.
BEST_LAP_TIE_WORDS = "level with the best lap (lap {lap}) at the printed time"
BEST_SPLIT_TIP = "★ Session best — no lap crossed this sector quicker."
BEST_CORNER_TIP = ("★ Session best — no lap matched on track at this corner's entry and exit took it "
                   "quicker.")
# A corner edge this lap did NOT match on track (CornerModel.lap_edge_resolved): it is interpolated
# between neighbouring matched points. On the D24 0060 pair, before #335 changed corner matching,
# that put a corner's TIME a median 0.22 s (up to 0.96 s against C4's line crossing) off an
# independent line-crossing time, against 0.004 s matched, and the SPEED read at the edge a median
# 1.1-1.6 km/h (up to 11.5 km/h) off, against 0.015 km/h. The Stats grid's tooltip quotes 0.89 s:
# the same 236 cells against CornerMatrix's own gate (stats.py has both measurements). Both are
# stale since #335, which left 34 of the 456 cells interpolated, and D24 is no longer available to
# re-measure them (T16). Such a cell is shown
# in the PROVISIONAL tier — the treatment the Stats page's CORNERS BY LAP grid gives the same cell —
# and is never starred, at the granularity the value is read at: Time, Δbest, Apex, Δapex and Grip
# are measured over the window and need both edges; Entry and Exit are read at one edge each.
UNMATCHED_CORNER_TIP = ("Not counted: on this lap, {label}'s entry or exit could not be matched to "
                        "your best lap's line on track, so its window is interpolated between the "
                        "neighbouring corners and can be tenths of a second out. Shown, but never "
                        "starred, and left out of the Stats page's CORNERS table.")
UNMATCHED_EDGE_TIP = ("Not counted: on this lap, {label}'s {edge} could not be matched to your best "
                      "lap's line on track, so it is interpolated between the neighbouring corners "
                      "and the speed read there can be several {unit} out. Shown, but left out of "
                      "the Stats page's STRAIGHTS speeds.")
# The two columns read at ONE edge, and which edge (column index -> (edge offset, word)).
_CORNER_EDGE_COLS = {5: (0, "entry"), 6: (1, "exit")}
DROPOUT_TOOLTIP = ("GPS dropout in this lap or at its line — its time, distance and map are less "
                   "reliable.")
# EXCLUDED laps: substantial laps the validity rule left OUT of the times / bests (a piece of a lap
# that doesn't end where it started, a mis-segmented short/long lap, an out-lap, an in-lap, or a lap
# the kart STOPPED on — the median band cannot see the first or the last, so _signal tests them
# directly; see MAX_LAP_GAP_M and MAX_STOPPED_S). Each carries its reason. They're shown in a
# muted strip BELOW the table rather than injected as rows — a short excluded lap would otherwise
# sort to the top as the "fastest" row and re-create the exact confusion the band filter removes.
# "left out" (distinct from the ⚠ dropout flag, which marks a lap that IS still counted).
#
# TWO SPELLINGS OF ONE MEANING, and the split is deliberate:
#   * EXCLUDED_ICON is what the STRIP paints — a Phosphor pixmap, drawn by the same theme.icon()
#     the app's fifteen other icon controls go through.
#   * EXCLUDED_MARK is the ⊘ codepoint, for the places the mark has to live INSIDE a sentence or a
#     compact readout beside a ⚠ (the Stats laps tile, its legend, the DATA TRUST row). Those are
#     text, and a pixmap cannot be part of a run of text.
# It is exported because stats_panel spells the same mark on three surfaces — it used to hand-type
# "⊘" on each of them, which is how one of the three ended up printing it unspaced (D1-04).
#
# WHY THE STRIP STOPPED USING THE CODEPOINT (D1-02/D1-03). Inter's U+2298 asks for a
# tightBoundingRect 15.53 px tall at CAPTION=11 against an ascent+descent of 13.3, so in the
# 14 px contents box of QLabel#LapExcludedHeader its apex and base arcs were simply cut off:
# measured on the live composite the ink filled rows 0..13 of a 14 px box, where the same glyph in
# a 16 px box paints rows 0..15. It was also the LARGEST ink in the label by 2x — 16x14 beside an
# 8.0 px cap-height and a 4x4 chevron, one 32-character line carrying a 4x range of ink in two
# faces, neither of which any line of code chose.
EXCLUDED_ICON = "ph.prohibit"
EXCLUDED_MARK = "⊘"
# The strip's disclosure chevron, which says which way a click goes. It was ▸/▾ — U+25B8/U+25BE,
# absent from Inter, so macOS resolved them per character to .AppleSystemUIFont at 4x4 px of ink:
# half the cap-height beside them, 40% of ph.caret-down's, and the ONLY affordance on a click
# target (D1-11). Phosphor's carets are the same pair the combo boxes already use.
EXPAND_ICON = "ph.caret-right"     # collapsed: a click opens the list
COLLAPSE_ICON = "ph.caret-down"    # expanded: a click closes it
EXCLUDED_TOOLTIP = (
    "These laps were left out of your times, bests and coaching, and each one says why: it "
    "doesn't end where it started (the start/finish line also reaches another part of the track, "
    "so a lap is cut into pieces), its distance is off this session's median lap (usually a "
    "mis-segmented start/finish crossing, an out-lap, or an in-lap), or the kart stopped during "
    "it. If a real lap was dropped, drag the start/finish line on the map.")
# The strip's tooltip when it holds ONLY the brief-crossing note (no lap was left out): the
# excluded-laps tooltip above would tell the reader laps were dropped that were not. The gate is
# `_signal`'s own (`_banded_out_lap_ids`), so the numbers are the ones that decided.
BRIEF_CROSSINGS_TOOLTIP = (
    "These start/finish crossings came too close together to be a lap (under "
    f"{MIN_LAP_TIME:.0f} s or {MIN_LAP_SAMPLES} GPS fixes apart), as when the GPS fix jumps back "
    "and forth across the line while the kart stands on it. They time nothing.")
# How many excluded laps the expanded list shows AT ONCE. It is a VIEWPORT height, not a cap: the
# list scrolls to the rest (QA L3-09 — the old hard cap listed 6 of 24 and spent its 7th line on a
# dead "+18 more" naming rows no surface in the app would ever show, while the expansion still cost
# four lap rows). Bounded height + a full list, instead of a bounded list.
EXCLUDED_MAX_SHOWN = 6
# The share of BANDED laps (valid + excluded) above which the strip stops whispering. Below it the
# excluded set is the odd stray lap and the muted one-liner is the right weight; above it the
# session's timing is substantially wrong (QA L3-06 measured 24 of 49 laps excluded — 49% — reported
# in the same 28px muted line as a single stray lap), so the strip states the ratio, compares the
# kept vs excluded distances and wears the attention amber the rest of the app warns in.
EXCLUDED_WARN_RATIO = 0.20
# ...and a floor on the COUNT, because a share alone would shout on a short recording: one stray
# out-lap of four is 25% but it is still one stray out-lap — the documented common case this strip
# was built for. Both conditions, or the warning voice stops meaning anything.
EXCLUDED_WARN_MIN = 3
# The ZERO-VALID-LAP wording, shared by the Laps grid's placeholder AND the Corners page's (QA
# L3-08: Corners showed the generic "Select a lap to see its corners." on a recording that HAS no
# selectable lap — an instruction that cannot be followed, beside a sibling placeholder in the same
# panel that stated the fact). One string, so the two pages can never drift.
#
# IT IS NOW THE APP'S string rather than this file's. `NO_LAPS_ACTION` used to live here and said
# "Open another recording with ⌘O." on the argument that "that call-to-action already lives on the
# map". It did — and both were on screen at once on every zero-lap recording, 523 px apart, telling
# the user to do two different things (QA D2-01). data_quality.no_laps_body() states both, in one
# order, everywhere; the ⌘O sentence is its second half now (NO_LAPS_ALT_ACTION).
NO_LAPS_HEADLINE = data_quality.NO_LAPS_HEADLINE
NO_LAPS_TEXT = f"{NO_LAPS_HEADLINE}\n\n{data_quality.no_laps_body()}"


def is_selection_click() -> bool:
    """True while ⌘, ⌃ or ⇧ is held: a click with one of them is a SELECTION gesture (add a lap,
    extend a range), never a request to play a pass — on a Quickest row, a Corners row, a Stats
    cell or the slow-lap cue alike (cool/play-every-pass review)."""
    return bool(QApplication.keyboardModifiers()
                & (Qt.ControlModifier | Qt.MetaModifier | Qt.ShiftModifier))


def _with_star(star_tip: str, tip: str) -> str:
    """The ★ meaning above whatever trust note the cell already carries, blank line between, so
    neither answer is lost (a dropout lap that is also the best lap has two things to say)."""
    return f"{star_tip}\n\n{tip}" if tip else star_tip


def slow_note_tip(note) -> str:
    """A slow lap's Lap/Time tooltip head (cool/slow-lap-why): where its time went, on the row's
    terms (`story.row_text`), then the rule that called it slow — so the label states its own
    default, a paragraph of its own (a bare line break vanished into the wrapped note above it).
    Like the ★ legend it goes ABOVE the cell's trust note, never instead of it."""
    return f"{story.row_text(note)}\n\n{note.rule}"


# THE SLOW-LAP FINDER (cool/slow-lap-finder): a one-line footer under the grid, "2 slow laps marked
# ▼" on the left and "next ›" on the right, shown only while some row wears a culprit cue. The
# table opens centred on the best lap, so on a long session the cue rows can all sit out of view:
# tests/test_lap_table_affordances.py plants four cue rows on the demo session, scrolls a short
# grid to its last lap, and finds 0 of 4 in view — the cue was there and nothing said so.
#
# IT COUNTS THE ROWS THAT WEAR THE CUE, not every slow lap. "next ›" lands on a row, and only a cue
# row shows on its face why it was landed on; a slow lap with no single culprit (`partial`,
# `spread`) wears nothing and says where its time went only on hover. The label names what it
# counts ("marked ▼"), and the tooltip names the cueless slow laps it leaves out, so neither count
# is hidden. The rule that called them slow is story.py's own `SlowLapNote.rule`, quoted, never
# re-worded here.
#
# IT SCROLLS, IT DOES NOT SELECT. A Laps pick moves the charts, the map and the video, and during
# a comparison it LEAVES compare (#575). A finder is a way to look, and it would be wrong for one
# to end a comparison or move the video behind the reader's back: the row lands in the middle of
# the grid with its cue in view, and a click on it is the pick, as it always was.
SLOW_FINDER_NEXT = "next ›"
SLOW_FINDER_NEXT_NAME = "Next slow lap"
#: What ⌘K and the status line say when "next ›" has nowhere to go: its bar is hidden with no cue row.
SLOW_FINDER_NONE = ("Next slow lap: no lap here lost its time mostly at one or two corners, so there "
                    "is no slow lap to walk to")


def slow_finder_text(n: int) -> str:
    """The footer's count: "1 slow lap marked ▼" / "6 slow laps marked ▼"."""
    return f"{plural(n, 'slow lap')} marked {story.BEHIND_MARK}"


def slow_finder_tip(rule: str, uncued: int) -> str:
    """What the footer counts, what "next ›" does, then the rule, story.py's own words."""
    tip = (f"Slow laps whose time went mostly at one or two corners: their Lap cell names the "
           f"corner ({story.BEHIND_MARK} C5) and hovering it says where the time went. "
           f"{SLOW_FINDER_NEXT} scrolls to the next one, from the top again after the last; it "
           "does not select the lap, so the charts, the video and a comparison stay as they are. "
           "Click the row to pick it.")
    if uncued:
        verb = "has" if uncued == 1 else "have"
        tip += (f" Not counted: {plural(uncued, 'other slow lap')}, whose time no one or two "
                f"corners hold; {'it' if uncued == 1 else 'they'} {verb} no cue, and the note is on "
                "the Time cell.")
    return f"{tip}\n\n{rule}"


def note_trust_lines(note, verified: bool, degraded: bool, estimated_note: str) -> str:
    """The trust lines under a slow lap's note, as text: which states hold is
    `story.note_trust_states` (the Laps table's and the exported report's one rule — provisional
    while the start line is unconfirmed, estimated when the note says so or the recording's timing
    is degraded at all), worded here in the table's own tooltips, once each. The cue cells and the
    finder footer both read this, so the footer never speaks with more confidence than its rows."""
    states = story.note_trust_states(note.caveat if note is not None else (),
                                     verified=verified, degraded=degraded)
    return "\n\n".join(
        [PROVISIONAL_TOOLTIP] * (story.CAVEAT_PROVISIONAL in states)
        + [estimated_note] * (note is not None and story.CAVEAT_ESTIMATED in states))


def too_brief_count(session, laps: int) -> int:
    """Start/finish crossings the segmenter cut that are in NEITHER lap list — slivers the coarse
    gate rejected (`_signal._banded_out_lap_ids`: under MIN_LAP_SAMPLES points or MIN_LAP_TIME).
    `laps` is valid + excluded, "the laps found"; the remainder of the CLOSED pieces
    (`_signal.closed_lap_ids`) is not a lap, and the Laps tab's strip, the DATA TRUST card and the
    lap-strip card name it as a crossing (LOOK-6). The last piece of `lap_count()` is not one: it
    is opened by the crossing that finishes the last lap and never closes, and counting it made
    every recording that crosses the line report one brief crossing it never had. 0 on a session
    double with no lap_count()."""
    lap_count = getattr(session, "lap_count", None)
    return max(0, len(closed_lap_ids(lap_count())) - laps) if callable(lap_count) else 0


# L3: the most laps that can be overlaid on the speed/Δ charts at once. Beyond this the speed-plot
# legend silently overflows/truncates (laps past ~13 get no entry) and the curves blanket each other,
# so a larger selection is TRIMMED to the fastest MAX_COMPARE_LAPS — a visible cap in the table (the
# excess rows deselect), never a silent chart-side drop. 6 is the sensible side-by-side count.
MAX_COMPARE_LAPS = 6
PROVISIONAL_COLOR = QColor(theme.PROVISIONAL_COLOR)  # muted text for unverified timing
# A short, non-duplicative hint: the actionable "drag the start/finish line" call-to-action lives
# once on the map (the on-canvas cue + the trust strip), so the table tooltip just points there
# rather than repeating the whole sentence a third time.
PROVISIONAL_TOOLTIP = "Provisional timing — see the map to set the start/finish line."
# Degraded TIMING ACCURACY (the data-quality axis, orthogonal to the start-line trust above): the
# start line is fine but the per-sample clock is estimated (media-clock fallback) or many fixes
# were rejected, so the lap Time / S-split cells are demoted — muted like provisional, but the
# best/purple authority is NOT suppressed (the bests are still valid RELATIVE to each other; only
# the absolute timing accuracy is degraded). The tooltip copy is CLOCK-AWARE and derives from the
# SHARED data_quality.TimingQuality.detail() (the same source the map banner + header chip read),
# so the table and map can never disagree and the wording doesn't overclaim "estimated" on a
# true-clock recording whose only concern is rejected fixes (M3). A blank fallback keeps the lighter
# test doubles (which expose no timing_quality) working.
_ESTIMATED_TIMING_FALLBACK = ("Timing accuracy degraded — these times may be less accurate "
                              "(see the data-quality note over the map).")


def durations_muted(session) -> bool:
    """Whether this table mutes its lap-time (duration) cells: provisional timing (the stronger
    demotion) or a degraded clock — the two cases `refresh` mutes them in. Read by the fullscreen
    readout's lap clock too, so the two never treat the same time differently."""
    return (not getattr(session, "timing_verified", True)
            or bool(getattr(getattr(session, "timing_quality", None), "degraded", False)))


def estimated_timing_tooltip(timing_quality) -> str:
    """The degraded-timing Time/footer tooltip for `timing_quality`, from the shared clock-aware
    detail() so the table matches the map banner + header chip. Falls back to a generic line if a
    (test-double) session exposes no detail()/summary()."""
    detail = getattr(timing_quality, "detail", None)
    text = detail() if callable(detail) else ""
    return text or _ESTIMATED_TIMING_FALLBACK
COLUMNS = ["Lap", "Time", "Δbest", "Dist (m)", "Entry (km/h)"]
_TIME_COL = 1
# THE TIMING-TOWER COLUMN (cool/lap-tower). A racer reads a lap list for "how far off the best,
# at a glance"; the grid left the reader to subtract one lap time from another, row by row.
# Written
# CLOSED like the Corners table's "Δbest" (see CORNER_COLUMNS), so the two tabs name one quantity
# one way. Computed from the millisecond the Time column PRINTS (`printed_ms`), so every row adds
# up on screen, with a bar in the same cell (_TowerDelegate) rather than a column of its own: the
# default quadrant could not afford one. BLANK while timing is provisional: the table withholds
# the ★ and the green there ("a best against an arbitrary start line is meaningless"), and a gap
# to that best is the same claim.
_DELTA_COL = 2
_DIST_COL = 3
_ENTRY_COL = len(COLUMNS) - 1  # the Entry-speed column (last base column); its header names the unit
# What the Δ cell's bar data says about the gap's colour (DELTA_BAR_ROLE's third field).
TONE_BEHIND = "behind"   # a gap the timing can resolve: the palette's behind hue
TONE_LEVEL = "level"     # inside timing precision: neutral, NOT coloured as a difference
TONE_FLAGGED = "flagged"  # a ⚠ lap's gap, any size: neutral (`data_quality.gap_is_neutral`)
# The bar's full width, as a rule (delta_bar_scale): the slowest CLEAN lap inside Tukey's upper
# fence, Q3 + 1.5 x IQR of the clean laps' gaps. A plain max lets one slow lap (a spin, traffic,
# the lap the kart coasted into the pits on) shrink every honest bar to a sliver; a fixed
# percentile clips laps that are merely the slow end of a tight session. The fence clips only what
# is out of family, and a clipped bar draws a break mark at its end so it never reads as exact.
# Fewer than DELTA_FENCE_MIN clean laps cannot estimate quartiles: the max is the scale then.
DELTA_FENCE_K = 1.5
DELTA_FENCE_MIN = 4


DELTA_HEADER_TIP = (
    "Gap to the session's best lap (seconds; the best lap reads —). The bar's full width is the "
    "slowest counted lap that is not an outlier — a slower lap's bar ends in a break mark. "
    f"A gap under {PB_PRECISION_S:.2f} s is inside timing precision, so it is not coloured as a "
    f"difference. {data_quality.FLAGGED_GAP_WHY} Blank while timing is provisional: there is no best lap to measure from until "
    "the start/finish line is confirmed.")


def delta_bar_scale(gaps: list[float]) -> float | None:
    """The gap (s) a FULL bar stands for — see DELTA_FENCE_K. `gaps` are the CLEAN laps' gaps to
    the best (no ⚠ dropout lap; excluded laps are not rows at all). None when no gap is positive,
    i.e. there is nothing for a bar to show."""
    pos = sorted(g for g in gaps if math.isfinite(g) and g >= 0)
    if not pos or pos[-1] <= 0:
        return None
    if len(pos) < DELTA_FENCE_MIN:
        return pos[-1]
    q1, _, q3 = statistics.quantiles(pos, n=4, method="inclusive")
    fence = q3 + DELTA_FENCE_K * (q3 - q1)
    inside = [g for g in pos if g <= fence]
    return inside[-1] if inside and inside[-1] > 0 else pos[-1]


def delta_tip(gap: float, clipped: bool) -> str:
    """The Δ cell's own sentence: the gap in words, and the two things the cell cannot print —
    that a sub-precision gap is level, and that a clipped bar is not to scale."""
    if gap < 0:
        return (f"{fmt_signed(gap, 3)} s: quicker than the best lap, which this one cannot be "
                "(its ⚠ GPS dropout keeps it out of the bests).")
    words = f"{gap:.3f} s slower than the best lap."
    if within_timing_precision(gap):
        words += (f" Within timing precision (under {PB_PRECISION_S:.2f} s apart): level with the "
                  "best as far as the timing can tell.")
    if clipped:
        words += " Bar clipped: this lap is far outside the session's spread."
    return words


def _lap_col_tips(unit: str | None) -> list[str]:
    """Full meaning + units per base header, shown on hover (1:1 with COLUMNS). A narrow panel
    ELIDES a header (see _fit_columns), so every header must carry its own full text somewhere —
    the same contract the Corners table has had since its headers were abbreviated."""
    u = units.speed_label(unit)
    return [
        f"Lap number (▶ playing · ★ session best · ⚠ GPS dropout or a lap that left the line, "
        f"kept out of the bests · {story.BEHIND_MARK} C5 on a slow "
        f"lap: the corner marked {story.BEHIND_MARK} against your typical pass (CORNERS BY LAP); "
        "hover it for the note)",
        "Lap time, measured between start/finish crossings",
        DELTA_HEADER_TIP,
        # the odometer's shortfall, in the one sentence every distance surface carries
        "Lap distance (m), measured between start/finish crossings.\n\n"
        f"{stats_service.ODOMETER_NOTE}",
        f"Speed at the start/finish crossing ({u})",
    ]
# COLUMN SIZING (P5). The data columns are CONTENT-TIGHT and one blank trailing SPACER column
# absorbs every leftover pixel, so a wide panel keeps the real columns adjacent + left-packed
# instead of flinging the last one to the far right across a dead band (what setStretchLastSection
# did: on a wide panel the Entry column ballooned past 300px with its values pinned right).
# The spacer holds no cells; it exists purely to eat the slack (and to carry the alternating row
# stripe + row selection across the full table width). It is ALWAYS the last column, so it moves
# as the dynamic S-split columns come and go — see _n_real_cols / _apply_column_sizing.
SPACER_HEADER = ""
# The header's minimum section size. Qt's default (~17px here) is enough to push a table that would
# otherwise just fit into a horizontal scrollbar; it only floors hand-dragged sections (the data
# columns size themselves), so a few pixels is safe. It is NOT the spacer's collapsed width any
# more: a spacer with less than theme.HIT_MIN of slack to hold is HIDDEN, not collapsed, because a
# 4x29 clickable header section is a pointer target four pixels wide (QA D4-12, see _fit_columns).
MIN_SECTION_PX = 4
# The Lap column is Interactive with a fixed start width (the CornerTable precedent below), NOT
# ResizeToContents: its text carries the ▶ current-lap marker, which appears/disappears every lap
# during playback and would make a content-sized column visibly jitter. The width fits the widest
# decorated label — "▶ ★ 100 ⚠" — with room to spare. It is the row IDENTITY column, so the squeeze
# pass below never takes a pixel off it; only the GROW pass lets it share a wide panel's surplus.
LAP_COL_PX = 92
# COLUMN FITTING (QA L2-06 / L3-03 / L3-04). Content-tight columns alone fail at BOTH ends of the
# size range:
#   * too wide — a maximized Laps panel parked 1050 of its 1432px in the blank spacer, leaving a
#     78.6% empty screen (four columns totalling 382px);
#   * too narrow — the default 447px quadrant could not hold the Corners table's 501px of columns
#     (the "Grip (est)" header painted "Gr", 0 of 12 grip cells readable) nor the 609px the app's
#     own "Add sector" button creates (S2 and S3 at ZERO visible pixels).
# So both tables now FIT their columns to the panel: grow into surplus width up to MAX_DATA_COL_PX,
# and give slack back down to each column's own CELL width when the panel is short. Headers elide
# before values do — every header carries its full text as a tooltip (_lap_col_tips /
# _corner_col_tips), a cell's value has nowhere else to go.
# The cap is what keeps P5's finding fixed: the old stretched-last-section ballooned ONE column past
# 300px with its values pinned to the far right. 240px is wide enough to fill a maximized quadrant
# and narrow enough to keep every header over its own number.
MAX_DATA_COL_PX = 240
# How far a caption printed ABOVE or BELOW a grid has to be inset to start on the same pixel as the
# grid's own first column of text. It is not a chosen gap: the table reserves FOCUS_RING_PX of
# border so a keyboard ring can be painted without re-laying the grid out, and the QSS then pads
# every cell and every header section by SPACE_S — so the text a caption has to line up with begins
# at exactly their sum. Shipped as a hand-written 10 in both places that need it, which is that sum,
# and read as a nudge because nothing said so. Written as the derivation (theme.focus_pad's bargain:
# derive the number, keep the scale), it also survives a change to either half.
GRID_TEXT_INSET = theme.FOCUS_RING_PX + theme.SPACE_S


# How many of its OWN glyphs a header must keep once it elides. Two, because that is the number at
# which "Δbest" and "Δapex" stop being the same string — the pair this whole budget was re-tuned
# around (#163) — and it is the same threshold tests/test_lap_table_columns.py's elide guard has
# always used to decide when its own check applies.
HEADER_STEM_CHARS = 2
ELLIPSIS = "…"


def header_keeps_stem(fm: QFontMetrics, text: str, px: int,
                      chars: int = HEADER_STEM_CHARS) -> bool:
    """Does `text`, elided into a `px`-wide label box, still show `chars` of its OWN glyphs?

    The question `header_stem_px` answers, asked of Qt directly instead of predicted — the two are
    a pair, and the second is what makes the first's claim checkable rather than asserted."""
    shown = fm.elidedText(text, Qt.ElideRight, px)
    kept = shown[:-1] if shown.endswith(ELLIPSIS) else shown
    return len(kept) >= min(chars, len(text))


def header_stem_px(fm: QFontMetrics, text: str, chars: int = HEADER_STEM_CHARS) -> int:
    """The narrowest label width at which `text` still shows `chars` of its own glyphs.

    THIS WAS ONE PIXEL SHORT, and the pixel was not a rounding slip — it was a strict inequality
    read as a loose one. The docstring here used to claim the answer "is exactly the advance of
    `text[:k] + '…'` — no search, and exact against the same metrics Qt will elide with". Qt's
    ElideRight (QTextEngine::elidedText) walks the string accumulating glyph advances and stops at
    the first prefix whose width is NOT LESS THAN `width - ellipsisWidth`, then returns the prefix
    BEFORE it. So `advance(text[:k] + "…")` is the widest box at which the k-th glyph is LOST, not
    the narrowest at which it survives: the survivor needs one more pixel. `header_floors` asked
    for that width, the column was granted exactly it, and "Δbest" painted a bare "Δ…" beside a
    km/h column reading "Δa…" — A52's symptom, one pixel wide, over a 30 px band of window width
    (QA W14-02).

    Both terms are also ROUNDED integers of a fixed-point (1/64 px) metric, so "advance + 1" is
    guaranteed sufficient but can be a pixel generous. So the arithmetic is the STARTING POINT and
    `header_keeps_stem` — Qt's own elide, the one the header will run — is the answer: step up
    while the stem is not there yet, down while the pixel below still holds it. Monotone in `px`,
    so the walk terminates at the true minimum and normally does not step at all. Never more than
    a hair over the full string's advance (for a short label the ellipsis can cost more than the
    letters it replaces, and a rounded-down advance can still elide)."""
    if not text:
        return 0
    full = fm.horizontalAdvance(text)
    if len(text) <= chars:
        px = full
    else:
        px = min(full, fm.horizontalAdvance(text[:chars] + ELLIPSIS) + 1)
    # `full + 2` clears the rounding in either direction, so the ceiling always shows the whole
    # string and the upward walk cannot run away.
    lo, hi = 1, max(1, full + 2)
    px = max(lo, min(px, hi))
    while px < hi and not header_keeps_stem(fm, text, px, chars):
        px += 1
    while px > lo and header_keeps_stem(fm, text, px - 1, chars):
        px -= 1
    return px


def _header_pad_px(hdr) -> int:
    """The chrome a header section spends on everything that is not its text, from the STYLE.

    Read as `section - SE_HeaderLabel` off a nominal section rather than from the QSS literal:
    the padding is a stylesheet value, the sort indicator is a style metric, and the column budget
    has to reason about the box the text actually gets. Measured at 16 px on the shipped theme."""
    probe = 200
    opt = QStyleOptionHeader()
    hdr.initStyleOption(opt)
    opt.section = 0
    opt.rect = QRect(0, 0, probe, max(hdr.height(), 1))
    label = hdr.style().subElementRect(QStyle.SE_HeaderLabel, opt, hdr)
    return max(0, probe - label.width())


def header_floors(table, floors: list[int], natural: list[int], avail: int) -> list[int]:
    """`floors` raised so that every header still NAMES its column — while the table has the room.

    WHAT THIS CLOSES. This budget deliberately lets a squeezed header elide into its tooltip, and
    #163 made that safe for the one pair it is not safe for by naming them "Δbest"/"Δapex" — two
    labels whose elisions, "Δb…" and "Δa…", still differ. What was never true is that the table
    HAD those pixels: at 1280x800 the eight corner columns sit above their cell floors with 118 px
    of collective slack, and `_shrink_to` hands that slack out in PROPORTION. So the "b" in "Δb…"
    was never allocated to anything — it was change from a division. The design wave spent 2 px of
    table viewport (443 -> 441) on chrome, the division came out 1 px differently, and the column
    carrying lap-time deltas started painting a bare "Δ…": a header with no information in it
    beyond "this is a delta", next to a km/h column still reading "Δa…".

    So the stem is ASKED FOR instead of hoped for. Each column's floor is raised to the width its
    own header needs to keep HEADER_STEM_CHARS of itself (a font metric — see header_stem_px —
    plus the style's header chrome), capped at what the column naturally wants. The pixels come
    from the other columns' slack ABOVE THEIR OWN CELL FLOORS, which `_shrink_to` already refuses
    to cross, so no VALUE is squeezed to buy a header: this table's contract is unchanged.

    AND IT YIELDS RATHER THAN OVERFLOWS. A panel genuinely too narrow to honour every stem would
    otherwise push the sum past the viewport and summon the horizontal scrollbar that QA L3-03 was
    about. So the guarantee is "while there is room", stated, rather than "always", broken — and
    what "room" means is the three cases below.

    THE YIELD USED TO BE ALL-OR-NOTHING, AND THAT IS THE HALF THIS BUDGET GOT WRONG. One column
    the viewport could not afford dropped the stems of all EIGHT, which is how 973-1191 px of
    window — 174 px of it at and below the app's own minimum — painted a seconds column and a
    km/h column as the same bare "…". Measured on the shipped corner table (GX010062, dark theme,
    1 dpr): only three of the eight columns cost anything at all (Δbest +9, Δapex +8, "Grip (est)"
    +2 over their cell floors — the other five already stand above their own stems), the raised set
    wants 19 px more than the cell floors, and the viewport hands out between -2 and +105 px of
    slack across the band. So the yield is now GRADED, in three stated cases:

      1. Every stem fits — grant them all. Unchanged.
      2. The CELL floors alone already exceed the viewport. The horizontal scrollbar this budget
         yields to avoid is up ALREADY, for reasons that have nothing to do with headers (at 973 px
         the corner table's cell floors want 429 px of a 392 px viewport), so withholding the stems
         buys nothing whatsoever — it only costs every column its name. Grant them all; the scroll
         range grows by those 19 px and the scrollbar that was going to be there is there.

         THAT 429 WAS 394 WHEN THIS WAS WRITTEN, and re-measuring it is the point: the number is
         the CELL floors' and this function cannot move it, so it drifts under any change to what
         a cell prints. It has grown 35 px across the design wave — the corner-direction icon
         moving into column 0's decoration slot (#189) and tabular figures making every digit take
         the widest advance (#196/#197, where `1` went 5.281 -> 8.422 px, so a 1-heavy value is
         now the WIDEST rather than the narrowest). Case 2 therefore covers more of the size range
         than it did: 973-1243 px of window on GX010062 with a non-selected-best lap, against the
         973-1146 recorded below. See CornerTable._column_budget for what that costs and what is
         left to spend.
      3. There is slack, just not enough. Spend it, AMBIGUITY FIRST: a header whose label shares a
         prefix with another column's is the one whose elision can be mistaken for its neighbour's
         ("Δbest"/"Δapex" — the pair this whole budget was re-tuned around), so it is served before
         a header that is unmistakable however far it elides; among equals, the cheapest first, so
         the slack names as many columns as it can buy.

    WHAT CASE 3 STILL CANNOT DO, stated rather than papered over. Sweeping the corner table over
    every window width the app permits, 973 to 1440: the two Δ headers painted the same string
    over 1147-1168 px and nowhere else — 22 px of window, down from 227 — because there the
    viewport's slack was 0-7 px and the cheaper of the two Δ stems costs 8. Closing that band would
    mean summoning the horizontal scrollbar ~50 px of window earlier than today to buy two glyphs,
    which is L3-03's defect traded for A52's, and the scrollbar is the more expensive of the two.
    Above it, 1169-1193 kept the two apart ("…"/"Δa…") while Δbest was still short of its own stem,
    and from 1200 px up EVERY header in the table kept its two glyphs. Below it, case 2 names all
    eight, where the old all-or-nothing yield named none.

    RE-SWEPT AFTER THE DESIGN WAVE, that band is 0 px wide: at every one of the 468 widths the app
    permits, at least one of the two Δ headers keeps its stem, because the wider cell floors put
    the whole 973-1243 range into case 2 — which grants all eight. The collision case 3 was tuned
    for is currently unreachable on this fixture, and the reason is the same growth that widened
    the scrollbar band, so the two move together and neither number may be quoted without the
    other. The scrollbar band is unchanged BY THIS FUNCTION, which is the invariant that matters
    here and still holds: it is decided by the CELL floors alone (`sum(floors) > avail`), and this
    function only ever hands out slack that exists above them."""
    hdr = table.horizontalHeader()
    fm = QFontMetrics(hdr.font())
    pad = _header_pad_px(hdr)
    labels, raised = [], []
    for c, floor in enumerate(floors):
        item = table.horizontalHeaderItem(c)
        text = item.text() if item is not None else ""
        labels.append(text)
        stem = (header_stem_px(fm, text) + pad) if text else 0
        raised.append(min(max(floor, stem), natural[c]))
    if sum(raised) <= avail or sum(floors) > avail:
        return raised                                   # cases 1 and 2
    budget = avail - sum(floors)                        # case 3
    out = list(floors)
    for c in sorted(range(len(floors)),
                    key=lambda c: (-_shared_prefix_chars(labels, c), raised[c] - floors[c])):
        cost = raised[c] - floors[c]
        if 0 < cost <= budget:
            out[c] = raised[c]
            budget -= cost
    return out


def _shared_prefix_chars(labels: list[str], c: int) -> int:
    """How many leading characters column `c`'s label shares with the LONGEST-matching other label
    in the same table — the priority key for a partial yield.

    Two headers can only be confused for each other once BOTH have eroded past what tells them
    apart, and the longer the prefix they share the sooner that happens: "Δbest"/"Δapex" become one
    string at one glyph, "Corner"/"Time" never do at any width. So this ranks the columns by how
    much they need the pixels, and it is a property of the LABELS — no widths, no layout, nothing
    circular."""
    best = 0
    for i, other in enumerate(labels):
        if i == c or not other or not labels[c]:
            continue
        n = 0
        for a, b in zip(labels[c], other, strict=False):   # a shared PREFIX: stop at the shorter
            if a != b:
                break
            n += 1
        best = max(best, n)
    return best


def _shrink_to(widths: list[int], floors: list[int], excess: int):
    """Take `excess` px off `widths` in place, proportionally to each column's slack above its
    floor, never below the floor. Stops early when every column is at its floor (the panel is
    genuinely too narrow — the horizontal scrollbar covers the rest)."""
    while excess > 0:
        idx = [i for i in range(len(widths)) if widths[i] > floors[i]]
        if not idx:
            return
        pool = sum(widths[i] - floors[i] for i in idx)
        moved = 0
        for i in idx:
            take = min(widths[i] - floors[i], max(1, round(excess * (widths[i] - floors[i]) / pool)),
                       excess - moved)
            widths[i] -= take
            moved += take
            if moved == excess:
                break
        if not moved:
            return
        excess -= moved


def _grow_to(widths: list[int], caps: list[int], surplus: int):
    """Share `surplus` px across `widths` in place, evenly, each column capped at its own cap.
    Leftover (every column capped) is the caller's — the lap table parks it in the blank spacer."""
    while surplus > 0:
        idx = [i for i in range(len(widths)) if widths[i] < caps[i]]
        if not idx:
            return
        moved = 0
        for i in idx:
            give = min(caps[i] - widths[i], max(1, surplus // len(idx)), surplus - moved)
            widths[i] += give
            moved += give
            if moved == surplus:
                break
        if not moved:
            return
        surplus -= moved


def fit_columns(natural: list[int], floors: list[int], caps: list[int], avail: int) -> list[int]:
    """The widths `natural` columns should take in `avail` px: grown (capped) when there is spare
    room, squeezed toward `floors` when there is not, unchanged when it already fits. Pure
    arithmetic — no Qt — so the layout contract is unit-testable."""
    widths = list(natural)
    total = sum(widths)
    if total > avail:
        _shrink_to(widths, floors, total - avail)
    elif total < avail:
        _grow_to(widths, caps, avail - total)
    return widths


def fit_columns_staged(natural: list[int], tiers: list[list[int]], caps: list[int],
                       avail: int) -> list[int]:
    """`fit_columns` with an ORDER to the squeeze: each list in `tiers` is a set of floors, and a
    tier is spent to the pixel before the next is touched. `fit_columns` takes slack from every
    column in proportion, which is right when all slack is alike; in the lap grid it is not — the
    Δbest bar is decoration, a header's text is a label, and the two must not yield together (see
    LapTable._squeeze_tiers). Each tier is clamped to never sit above the one before it."""
    widths = list(natural)
    total = sum(widths)
    if total < avail:
        _grow_to(widths, caps, avail - total)
        return widths
    prev = list(natural)
    for floors in tiers:
        prev = [min(f, p) for f, p in zip(floors, prev, strict=True)]
        excess = sum(widths) - avail
        if excess <= 0:
            break
        _shrink_to(widths, prev, excess)
    return widths


def _columns(unit: str | None) -> list[str]:
    """The base column headers with the Entry column named in the current speed unit
    ("Entry (km/h)" / "Entry (mph)"). Length is invariant, so every len(COLUMNS) offset holds."""
    cols = list(COLUMNS)
    cols[_ENTRY_COL] = f"Entry ({units.speed_label(unit)})"
    return cols
# Columns 1.. (everything but the Lap column) hold numerics: right-align + tabular font so the
# digits column-align. The Lap column stays left/default.
NUMERIC_COL_START = 1


def align_headers_over_their_columns(table: QTableWidget, numeric_from: int = NUMERIC_COL_START):
    """Give every header the alignment of the COLUMN it labels — numbers right, identity left.

    Qt's ``QHeaderView.defaultAlignment`` is ``AlignCenter``, and a centred header over
    right-aligned digits does not label them. Measured FROM THE PIXELS of the shipped lap panel at
    1440x900: the ink of "Time" / "Dist (m)" / "Entry (km/h)" ended 39 / 40 / 42 px short of its
    section while the digits under it ended 13 / 12 / 12 px short — 26, 28 and 30 px of drift. And
    the drift is half the slack, so it GROWS with the column: at a maximized lap panel every data
    column takes MAX_DATA_COL_PX and each label floats ~100 px from its own numbers.

    The app already knew this and only half-applied it: the coaching table
    aligns each header to its own column and tests/test_coaching_panel_layout.py pins it with
    "a centred header floats off its data", so these two tables were disagreeing with a rule the
    app had already written down.

    Only the SIDE is taken from the column; the vertical centring is the header's own. Deliberately
    derived from the same ``numeric_from`` boundary the CELLS use rather than from a per-column
    table: the two tables here already right-align every cell from column 1 on, so a new column
    cannot arrive with its header and its values disagreeing.

    (tests/test_design_system.py::test_no_table_header_floats_off_its_data is where the rule lives
    for the app as a whole — it measures the lap, corner, coaching and library tables on the real
    view, which is the only place a FOURTH table's drift could be caught. A shared helper here
    would not have caught it: each of those tables builds its headers differently.)"""
    for c in range(table.columnCount()):
        item = table.horizontalHeaderItem(c)
        if item is None:
            continue
        side = Qt.AlignRight if c >= numeric_from else Qt.AlignLeft
        item.setTextAlignment(side | Qt.AlignVCenter)
# NUM_ROLE is imported from studio.widgets (which owns the shared numeric-sort cell) rather than
# re-declared: the role a cell STORES its key under and the role the comparison READS have to be
# the same value, and they were two independent `Qt.UserRole` literals in two files.
LAP_ROLE = Qt.UserRole + 1  # the lap id (stable across sorts), stored on the Lap cell
# On a Δbest cell: (fraction 0..1 of the bar track, clipped?, TONE_*), or None for no bar (the
# best lap itself, a blank cell). Written by _apply_highlights, read by _TowerDelegate.paint.
DELTA_BAR_ROLE = Qt.UserRole + 2
# True on a cell whose "best" ink must survive selection (the best lap's cells, a ★ split): the
# stylesheet's `::item:selected { color }` otherwise repaints it in plain text, and the app
# pre-selects the best lap at launch — so on first open the best lap read like any other row.
KEEP_INK_ROLE = Qt.UserRole + 3
# On a slow lap's Lap cell: its culprit cue ("▼ C5"), which the item TEXT also ends with (after
# CUE_SEP) for accessibility and copy. _TowerDelegate paints the text without it and the cue after
# it in muted ink, shortened to the room left (cue_forms) — Qt's own elision would eat the lap
# number first — and measures the cell without it, so a cue never moves a column.
CUE_ROLE = Qt.UserRole + 4
CUE_SEP = "  "


def cue_forms(cue: str) -> list[str]:
    """The cue's forms, longest first, for the room a cell has left: "▼ C5 C6" → "▼ C5…" → "▼".
    The corner names go first, the mark last; past the mark there is no cue (the tooltip stays)."""
    mark, *names = cue.split(" ")
    forms = [cue]
    if len(names) > 1:
        forms.append(f"{mark} {names[0]}…")
    if names:
        forms.append(mark)
    return forms


def cueless(text: str, cue: str | None) -> str:
    """A Lap cell's text without its trailing cue (unchanged when it carries none)."""
    tail = f"{CUE_SEP}{cue}" if cue else ""
    return text[:-len(tail)] if tail and text.endswith(tail) else text


class _TowerDelegate(QStyledItemDelegate):
    """The lap grid's delegate: the Δbest cell's bar, and best-lap ink that survives selection.

    PER-PAINT COST: a Python delegate on every cell put a Python call in front of all ~180 cell
    paints and ~500 size hints per refresh (measured on a synthetic 37-lap grid: refresh 4.3 ->
    10.4 ms). So it is installed only where it has work: on the Δbest COLUMN, and on the
    few ROWS carrying best ink (`LapTable._route_delegate`); every other cell keeps Qt's C++ default
    delegate. Every pen, brush and width is built in `restyle` (once per `_apply_highlights`), never
    in `paint`. The bar lives LEFT of the right-aligned digits, in a track `restyle` reserves from
    the widest gap text, so it never runs under them; the column budget adds that track
    (LAP_BAR_MIN_PX) rather than a sizeHint override, which would cost a Python call per cell."""

    _BREAK_PX = 7   # the clipped end: the bar stops this short of the track and two slashes follow

    def __init__(self, parent):
        super().__init__(parent)
        self._text_px = 0
        self._sel_brush = QBrush()
        self._bar = {}
        self._break_pen = QPen()
        self._cue_pen = self._cue_sel_pen = QPen()
        self.last_cue: dict[int, str] = {}

    def restyle(self, font, texts) -> None:
        """Re-resolve the palette-dependent colours and the digits' reserved width: the widest
        gap text in the column now, so the track gets every pixel the digits do not need."""
        fm = QFontMetrics(font)
        self._text_px = max((fm.horizontalAdvance(t) for t in texts), default=0) + theme.SPACE_L
        self._sel_brush = QBrush(QColor(theme.C.sel_bg))
        self._bar = {}
        for tone, hexcol in ((TONE_BEHIND, theme.behind_colour()), (TONE_LEVEL, theme.C.text_dim),
                             (TONE_FLAGGED, theme.C.text_dim)):
            col = QColor(hexcol)
            col.setAlpha(theme.LAP_BAR_ALPHA)
            self._bar[tone] = QBrush(col)
        self._break_pen = QPen(QColor(theme.C.text_dim), theme.BORDER_PX * 1.5)
        self._break_pen.setCapStyle(Qt.FlatCap)
        # The cue's ink: muted, a quiet annotation beside the lap number. On the selection band
        # it takes the band's own text colour, as Qt does for every selected item (the guard in
        # tests/test_contrast.py: PROVISIONAL_COLOR is never painted on sel_bg).
        self._cue_pen = QPen(QColor(theme.PROVISIONAL_COLOR))
        self._cue_sel_pen = QPen(QColor(theme.C.text))

    def initStyleOption(self, option, index):
        super().initStyleOption(option, index)
        if index.column() == 0:
            # The cue is painted by `_paint_cue`, never by Qt: measured and drawn without it, the
            # Lap cell is the cell it was before the cue existed.
            option.text = cueless(option.text, index.data(CUE_ROLE))

    def _paint_cue(self, painter, option, index, cue: str) -> None:
        """The cue after the lap's own text, in the room left in the cell: the longest of
        `cue_forms` that fits, else nothing. Recorded in `last_cue` (row -> form) for the tests."""
        opt = QStyleOptionViewItem(option)
        self.initStyleOption(opt, index)
        widget = opt.widget
        style = widget.style() if widget is not None else QApplication.style()
        rect = style.subElementRect(QStyle.SE_ItemViewItemText, opt, widget)
        margin = style.pixelMetric(QStyle.PM_FocusFrameHMargin, None, widget) + 1
        fm = QFontMetrics(opt.font)
        used = fm.horizontalAdvance(opt.text)
        x = rect.left() + margin + used
        room = rect.right() - margin - x
        form = next((f for f in cue_forms(cue)
                     if fm.horizontalAdvance(f"{CUE_SEP}{f}") <= room), "")
        self.last_cue[index.row()] = form
        if not form:
            return
        painter.save()
        painter.setFont(opt.font)
        painter.setPen(self._cue_sel_pen if option.state & QStyle.State_Selected
                       else self._cue_pen)
        painter.drawText(QRectF(x, rect.top(), room + 1, rect.height()),
                         int(Qt.AlignLeft | Qt.AlignVCenter), f"{CUE_SEP}{form}")
        painter.restore()

    def paint(self, painter, option, index):
        if option.state & QStyle.State_Selected and index.data(KEEP_INK_ROLE):
            # Paint it as an UNSELECTED cell on the selection's own fill: the item's foreground
            # then reaches the text (the stylesheet's selected colour would replace it), and the
            # row still reads as one selected band. A copy, for at most one row's cells.
            option = QStyleOptionViewItem(option)
            option.state &= ~QStyle.State_Selected
            painter.fillRect(option.rect, self._sel_brush)
        super().paint(painter, option, index)
        if index.column() == 0:
            cue = index.data(CUE_ROLE)
            if cue:
                self._paint_cue(painter, option, index, cue)
            return
        if index.column() != _DELTA_COL:
            return
        bar = index.data(DELTA_BAR_ROLE)
        if not bar:
            return
        frac, clipped, tone = bar
        r = option.rect
        x0 = r.left() + theme.SPACE_S
        track = r.right() - self._text_px - x0
        if track <= self._BREAK_PX:
            return                      # a column squeezed past its floor: the digits win
        length = max(theme.BORDER_PX * 2, round(frac * track))
        h = theme.LAP_BAR_H
        y = r.top() + (r.height() - h) / 2
        painter.save()
        painter.setRenderHint(QPainter.Antialiasing, True)
        painter.setPen(Qt.NoPen)
        painter.setBrush(self._bar[tone])
        solid = length - self._BREAK_PX if clipped else length
        painter.drawRoundedRect(QRectF(x0, y, solid, h), 1.5, 1.5)
        if clipped:
            # The axis-break mark: "//" past the end of the bar — the bar does not stop here.
            painter.setPen(self._break_pen)
            for dx in (solid + 2, solid + 5):
                painter.drawLine(QLineF(x0 + dx - 1.5, y + h + 1, x0 + dx + 1.5, y - 1))
        painter.restore()

# The two stitched targets that used to sit in a SESSION-BESTS footer below this table
# (theoretical best / best rolling) now live on the Stats page, each beside the data it is derived
# from: `t_theoretical` in the IDEAL LAP block (beside `t_gap`, stats_ideal.IdealSection) and
# `t_rolling` in PACE. It sat inside SECTORS when this note was written; the note did not move.
# The footer cost this grid 63px — two lap rows — on every recording, could not be collapsed or
# hidden, and repeated numbers the Stats page was already the home for.


class _NumItem(NumItem):
    """The lap grid's numeric-sort cell: `widgets.NumItem`, subclassed for one reason.

    `_descending` is a CLASS attribute that LapTable writes before every sort, and the Library
    dialog's table sorts the same kind of cell. Sharing one class would have let the lap table's
    last sort direction decide where the Library put its blanks; a subclass gives each table its
    own copy of the flag and no other difference. The comparison itself — blanks last in BOTH
    directions — lives once, in widgets.NumItem, where it used to live twice.

    The module-level `_is_blank` moved with it (`widgets.is_blank`); tests/test_studio_features.py
    reads both this name and its `_descending` flag."""


# The keys that sort the focused column, i.e. the two a focused control is expected to activate on.
_SORT_KEYS = (Qt.Key_Space, Qt.Key_Return, Qt.Key_Enter)


class _KeyboardSortHeader(QHeaderView):
    """The Laps grid's horizontal header, usable from the KEYBOARD (QA U9-02).

    Sorting was a mouse-only feature: QHeaderView is `Qt.NoFocus`, so the focus ring never reached
    the header, and it has no key handling of its own — Space/Return/Enter/Right/Home left the
    indicator at (0, Ascending) even with focus forced onto it, while a real mouse press moved it
    in the same process. Nothing else in the app offered a way in either: no menu action mentions
    sort order and the header has no context menu.

    So the header becomes a real tab stop after the grid: ←/→ (and Home/End) walk the sortable
    sections, Space/Return/Enter sorts by the focused one — same column flips the direction, a new
    column starts ascending, exactly what `QHeaderView::mouseReleaseEvent` does — and the focused
    section paints the app's own focus ring, so a keyboard user can see which column they are about
    to sort by before they commit to it.

    `sortable(i)` is injected by the owner: the blank trailing SPACER column holds no cells, so
    walking onto it would park the ring on a header that cannot order anything (the same case
    `LapTable._on_sorted` bounces a mouse click out of)."""

    #: Which half of the split repaint is in flight (see paintSection), or None. Read by
    #: initStyleOptionForIndex, which is the only hook Qt offers for "draw this section without
    #: its sort arrow / without its label".
    _paint_pass = None

    def __init__(self, sortable):
        super().__init__(Qt.Horizontal)
        self._sortable = sortable
        self._focus_section = 0
        # QTableView builds its own header with both of these on; a replacement must carry them or
        # the MOUSE route (clickable sections) and the selected-column emphasis quietly disappear.
        self.setSectionsClickable(True)
        self.setHighlightSections(True)
        self.setFocusPolicy(Qt.StrongFocus)

    def _sections(self) -> list[int]:
        """The sections the keyboard may land on: visible, and able to order something."""
        return [c for c in range(self.count())
                if not self.isSectionHidden(c) and self._sortable(c)]

    def focusInEvent(self, event):
        # Arrive on the column that IS sorted, so the first Space flips the direction the user is
        # looking at instead of jumping to wherever the ring was left last time.
        if self.sortIndicatorSection() in self._sections():
            self._focus_section = self.sortIndicatorSection()
        super().focusInEvent(event)
        self.viewport().update()

    def focusOutEvent(self, event):
        super().focusOutEvent(event)
        self.viewport().update()

    def _move_focus(self, to):
        """Walk the ring to `to` ('first'/'last'/±1), clamped to the sortable sections."""
        cols = self._sections()
        if not cols:
            return
        if to == "first":
            i = 0
        elif to == "last":
            i = len(cols) - 1
        else:
            here = cols.index(self._focus_section) if self._focus_section in cols else 0
            i = min(max(here + to, 0), len(cols) - 1)
        self._focus_section = cols[i]
        self.viewport().update()

    def _sort_focused(self):
        """Sort by the focused section, exactly as a click on it would: the same column flips
        direction, a new one starts ascending. `setSortIndicator` is what actually re-orders the
        rows (QTableView listens to `sortIndicatorChanged`); `sectionClicked` follows so anything
        wired to a header click sees the keyboard route as one."""
        if self._focus_section not in self._sections():
            return
        flip = (self.sortIndicatorSection() == self._focus_section
                and self.sortIndicatorOrder() == Qt.AscendingOrder)
        self.setSortIndicator(self._focus_section,
                              Qt.DescendingOrder if flip else Qt.AscendingOrder)
        self.sectionClicked.emit(self._focus_section)

    def event(self, event):
        # Space is a WINDOW-level QShortcut (video play/pause). Shortcuts are matched BEFORE the
        # key event reaches the focused widget, so without claiming the ShortcutOverride the press
        # would toggle the video instead of sorting the column the ring is on. A focused control
        # owning its own activation key is the standard Qt answer to exactly this.
        if (event.type() == QEvent.ShortcutOverride and self.hasFocus()
                and event.key() in _SORT_KEYS):
            event.accept()
            return True
        return super().event(event)

    def keyPressEvent(self, event):
        key = event.key()
        if key in _SORT_KEYS:
            self._sort_focused()
        elif key in (Qt.Key_Left, Qt.Key_Right):
            self._move_focus(-1 if key == Qt.Key_Left else 1)
        elif key in (Qt.Key_Home, Qt.Key_End):
            self._move_focus("first" if key == Qt.Key_Home else "last")
        else:
            super().keyPressEvent(event)
            return
        event.accept()

    def _section_option(self, rect, logicalIndex) -> QStyleOptionHeader:
        """A style option describing ONE section of this header, carrying the live sort indicator.
        (Qt maps AscendingOrder to SortDown — the arrow points at where the smallest value went.)"""
        opt = QStyleOptionHeader()
        self.initStyleOption(opt)
        opt.rect = rect
        opt.section = logicalIndex
        opt.orientation = Qt.Horizontal
        opt.state |= QStyle.State_Horizontal
        opt.sortIndicator = (QStyleOptionHeader.SortIndicator.SortDown
                             if self.sortIndicatorOrder() == Qt.AscendingOrder
                             else QStyleOptionHeader.SortIndicator.SortUp)
        return opt

    def _crowded_sort_arrow(self, rect, logicalIndex):
        """The sort indicator's rect when it would be painted ON TOP of this section's label —
        else None, which is every section this header had before the labels moved.

        THE DEFECT, in the two style paths that make it. Qt's own header keeps the arrow and the
        label apart in QCommonStyle::subElementRect(SE_HeaderLabel), which subtracts the arrow's
        width from the label's rect whenever a section carries the indicator. That subtraction is
        NOT REACHED under a stylesheet: QStyleSheetStyle answers SE_HeaderLabel with the section's
        CONTENTS rect the moment the section rule has a box, and this app's QHeaderView::section
        rule has padding and a bottom border. Centred labels never noticed — they are nowhere near
        either edge. A RIGHT-aligned label ends exactly where the arrow starts: measured on the
        shipped theme, "Time" in a 100 px section painted 161..191 with the arrow at 182..195, so
        the glyph landed across the last third of the word.

        Only the sorted section can collide, and only when its label is right-aligned; everything
        else takes the untouched path below."""
        if not self.isSortIndicatorShown() or logicalIndex != self.sortIndicatorSection():
            return None
        model = self.model()
        align = (model.headerData(logicalIndex, Qt.Horizontal, Qt.TextAlignmentRole)
                 if model is not None else None)
        if align is None or not int(align) & int(Qt.AlignRight):
            return None
        arrow = self.style().subElementRect(
            QStyle.SE_HeaderArrow, self._section_option(rect, logicalIndex), self)
        return arrow if arrow.isValid() else None

    def initStyleOptionForIndex(self, option, logicalIndex):
        """Qt's hook for "what does this section look like", used here to draw it in two passes."""
        super().initStyleOptionForIndex(option, logicalIndex)
        if self._paint_pass is not None:
            # The arrow is ours to place in this repaint; the style must not also draw it.
            option.sortIndicator = QStyleOptionHeader.SortIndicator.None_
            if self._paint_pass == "chrome":
                option.text = ""

    def paintSection(self, painter, rect, logicalIndex):
        arrow = self._crowded_sort_arrow(rect, logicalIndex)
        if arrow is None:
            super().paintSection(painter, rect, logicalIndex)
        else:
            # TWO PASSES OVER ONE SECTION, so that nothing here re-types a colour, a font or a
            # border that theme.py owns. Pass 1 draws the section with NO label: full-width
            # background and the bottom hairline, exactly as the stylesheet paints them. Pass 2
            # draws the same section into a rect that stops short of the arrow, which is what moves
            # the right-aligned label — and it re-paints identical background pixels on the way, so
            # the overdraw is invisible by construction rather than by luck. Then the arrow itself,
            # through the style's own PE_IndicatorHeaderArrow at the rect the style chose for it:
            # the indicator does not move, the label does.
            label = QRect(rect)
            label.setRight(arrow.left() - 1 - theme.SPACE_XXS)
            try:
                self._paint_pass = "chrome"
                super().paintSection(painter, rect, logicalIndex)
                self._paint_pass = "label"
                # An invalid (negative-width) rect is a no-op in Qt: a section too narrow to hold
                # both loses the label, never the indicator that says how the grid is ordered.
                super().paintSection(painter, label, logicalIndex)
            finally:
                self._paint_pass = None
            opt = self._section_option(rect, logicalIndex)
            opt.rect = arrow
            self.style().drawPrimitive(QStyle.PE_IndicatorHeaderArrow, opt, painter, self)
        # The app's one focus language (theme's FOCUS_RING_PX accent_hover ring), drawn on the
        # SECTION rather than the whole header: which column Space would sort by is the thing a
        # keyboard user needs to see. Inset so the ring sits inside the section it marks.
        if self.hasFocus() and logicalIndex == self._focus_section:
            painter.save()
            painter.setPen(QPen(QColor(theme.C.accent_hover), theme.FOCUS_RING_PX))
            half = theme.FOCUS_RING_PX // 2
            painter.drawRect(rect.adjusted(half, half, -half - 1, -half - 1))
            painter.restore()


class _GlyphLabel(QLabel):
    """One themed Phosphor glyph rendered as a pixmap INSIDE a run of text.

    The app already had a mechanism for icons (`theme.icon` -> a QIcon on a control) and it is the
    one part of the glyph vocabulary that is uniform: every live icon control paints at ICON_PX
    inside ICON_BTN, ink centred within 0.5 px of its box at DPR 1 and DPR 2. What it had NO
    mechanism for was a glyph that sits beside words in a label — those sites reached for a literal
    codepoint instead, and Qt then picked a face per character (see EXCLUDED_ICON's note). This is
    that missing mechanism: the same `theme.icon()`, at the same `ICON_PX`, in a QLabel.

    `set_colour` re-renders rather than re-tints, because a QPixmap carries no tint: the strip's
    header escalates to the attention amber above EXCLUDED_WARN_RATIO and the glyph has to escalate
    with the words it belongs to, or the amber would read as a colour applied to half a line.

    HiDPI needs no special case here: `QIcon.pixmap(QSize)` already renders at the application's
    device pixel ratio, so ICON_PX logical pixels come back as a 32x32 pixmap tagged dpr 2.0 on a
    2x panel — measured, with exactly 2x the ink and a LOWER anti-aliased fraction than at 1x."""

    def __init__(self, name: str, tooltip: str = "", accessible: str = ""):
        super().__init__()
        self._name = name
        self._colour = theme.C.text_dim
        self.setToolTip(tooltip)
        # The mark carries meaning that used to be in the label's TEXT, so it has to stay in the
        # accessibility tree — a pixmap has no text for a screen reader to read.
        self.setAccessibleName(accessible or name)
        self.setFixedSize(QSize(theme.ICON_PX, theme.ICON_PX))
        self.setAlignment(Qt.AlignCenter)
        self._render()

    def set_glyph(self, name: str, tooltip: str = "", accessible: str = ""):
        if tooltip:
            self.setToolTip(tooltip)
        if accessible:
            self.setAccessibleName(accessible)
        if name != self._name:
            self._name = name
            self._render()

    def set_colour(self, colour: str):
        if colour != self._colour:
            self._colour = colour
            self._render()

    def glyph_name(self) -> str:
        """The Phosphor name this label is painting (the guard test reads it)."""
        return self._name

    def _render(self):
        self.setPixmap(theme.icon(self._name, color=self._colour)
                       .pixmap(QSize(theme.ICON_PX, theme.ICON_PX)))


class _ExcludedStrip(QWidget):
    """The excluded-laps strip container whose WHOLE surface is a click target: a left-click
    toggles it between the collapsed one-liner and the full list (via the injected ``on_click``).
    A plain, muted info strip — deliberately NOT a sortable lap row (a short excluded lap injected
    as a row would sort to the top as the 'fastest')."""

    def __init__(self, on_click):
        super().__init__()
        # The strip's only chrome is the top hairline QWidget#LapExcludedStrip declares, and a
        # QWidget SUBCLASS does not paint the QSS box unless told to (see the note in
        # widgets.PanelHeader.__init__): the rule was matching and the separator was simply absent,
        # so the strip ran into the lap grid above it with nothing between them.
        self.setAttribute(Qt.WA_StyledBackground, True)
        self._on_click = on_click
        self.setCursor(Qt.PointingHandCursor)

    def mousePressEvent(self, event):
        if event.button() == Qt.LeftButton:
            self._on_click()
            event.accept()
            return
        super().mousePressEvent(event)


def cap_notice(kept: list[int], requested: int, *, fastest: bool = True) -> str:
    """The one sentence that says a selection was trimmed to MAX_COMPARE_LAPS: the cap, how many
    were asked for, and WHICH laps stayed, by their displayed (1-based) numbers. `fastest` is False
    only for a session with no lap_time, where the trim is a head slice."""
    which = "fastest" if fastest else "first"
    return (f"The charts overlay at most {MAX_COMPARE_LAPS} laps — showing the {len(kept)} "
            f"{which} of {requested} selected: laps {', '.join(lap_label(i) for i in kept)}")


class _LandedOutline(QWidget):
    """The slow-lap finder's "this row" mark: an outline round one grid row, painted on a
    transparent, mouse-transparent overlay over the table's viewport. An OUTLINE in the primary
    text ink at FOCUS_RING_PX, because every fill a row can wear already means something — the
    selection band (sel_bg), the hover (surface_hover), the alternating rows — and the best lap's
    green ink is text, which an outline round the row never covers. `strength` (0..1) scales its
    alpha for the fade; -1 / 0 paints nothing."""

    def __init__(self, table: QTableWidget):
        super().__init__(table.viewport())
        self._table = table
        self.row = -1
        self.strength = 0.0
        self.setAttribute(Qt.WA_TransparentForMouseEvents, True)
        self.setAttribute(Qt.WA_NoSystemBackground, True)
        self.hide()

    def show_row(self, row: int, strength: float) -> None:
        self.row, self.strength = row, strength
        on = row >= 0 and strength > 0
        if on:
            self.setGeometry(self._table.viewport().rect())
            self.raise_()
        self.setVisible(on)
        self.update()

    def set_strength(self, strength: float) -> None:
        self.strength = strength
        self.update()

    def row_rect(self) -> QRect:
        """The outlined row's rect in viewport coordinates (empty when nothing is outlined)."""
        if self.row < 0 or self.strength <= 0:
            return QRect()
        tb = self._table
        y, h = tb.rowViewportPosition(self.row), tb.rowHeight(self.row)
        return QRect(0, y, self.width(), h)

    def paintEvent(self, event):
        rect = self.row_rect()
        if rect.isEmpty():
            return
        col = QColor(theme.C.text)
        col.setAlphaF(max(0.0, min(1.0, self.strength)))
        pen = QPen(col, theme.FOCUS_RING_PX)
        pen.setJoinStyle(Qt.MiterJoin)
        half = theme.FOCUS_RING_PX / 2
        painter = QPainter(self)
        painter.setPen(pen)
        painter.setBrush(Qt.NoBrush)
        painter.drawRect(QRectF(rect).adjusted(half, half, -half, -half))
        painter.end()


class LapTable(QWidget):
    laps_selected = Signal(object)  # list[int]
    # A click on a slow lap's Lap cell, which wears its culprit cue ("▼ C5"): that corner's cid,
    # for the map's ring. The click selects the lap as any click does; this only adds the corner.
    slow_corner_clicked = Signal(int)
    # ...and the same click as (lap id, cid): CentralView PLAYS that lap's pass through the corner
    # the cue names (a plain row click still goes to the lap's start).
    slow_pass_requested = Signal(int, int)
    # U2: emitted with `cap_notice` when a selection was TRIMMED. Deselecting the excess rows was
    # the only sign, and measured on both D24 recordings a Select All over 38 / 65 laps kept 6 with
    # nothing said anywhere; CentralView forwards it to the window's status bar.
    selection_capped = Signal(str)

    def __init__(self, session: Session, *, render: bool = True):
        """`render=False` leaves the first `refresh()` to the owner, as `OpportunitiesPanel` does:
        `CentralView.rebuild_derived_views` refreshes this table right after building it, so its
        render here was done twice on every open (~11 ms CPU of a window build on the demo
        recording, 2026-12-13), the first copy replaced before anything could show it."""
        super().__init__()
        self.session = session
        self._current_lap = None  # the lap on the video (independent of selection)
        # Speed display unit (km/h default); the app pushes the persisted choice via set_speed_unit.
        # Drives the Entry column header + the Entry value conversion (a display-only concern —
        # session.lap_rows still returns km/h).
        self._speed_unit = units.DEFAULT_UNIT
        # Highlight caches filled by refresh(): per-column best splits + dropout lap ids + the
        # overall-best lap id (so the ★ best-lap mark on the Lap cell survives sorts/current-lap
        # rewrites, which go through _lap_cell_text).
        self._best_split: list = []
        self._dropout_ids: set = set()
        # lap id -> why a lap that left the line is out of the bests (Session.lap_warnings): it
        # wears the same ⚠ as a dropout lap (and is in `_dropout_ids`), with this as its hover.
        self._off_line_tips: dict = {}
        self._best_lap_id = None
        # The laps wearing the best-lap ★ and ink: the best lap and any lap whose time PRINTS as
        # its time (see _apply_highlights). `_best_lap_id` stays the one best lap.
        self._best_mark_ids: set = set()
        # lap id -> story.SlowLapNote, read ONCE per refresh / trust flip (_read_slow_notes), never
        # per hover, sort or paint: the session's memo still rebuilds its key on every call.
        self._slow_notes: dict = {}
        # The lap the slow-lap finder last scrolled to (lap id, or None): its "next ›" anchor.
        self._finder_lap = None
        # How many S-split columns the last refresh() drew, so a NEW one can be scrolled into view
        # once (L3-04) without every other refresh yanking the horizontal scroll.
        self._n_splits_shown = 0

        self.table = QTableWidget(0, len(COLUMNS))
        # U9-02: the sort header is a KEYBOARD control too (see _KeyboardSortHeader). Installed
        # before anything else configures the header, so every setting below lands on this one;
        # `sortable` keeps the keyboard walk off the blank trailing spacer column.
        self.table.setHorizontalHeader(_KeyboardSortHeader(lambda c: c < self._n_real_cols()))
        # ...and Tab must be able to LEAVE the grid to reach it. Qt's default cell-wise Tab
        # navigation swallowed every Tab press inside the table, which is why a focusable header
        # alone would still have been unreachable. A read-only grid (NoEditTriggers) has nothing to
        # tab between cells for; the arrow keys still walk the rows.
        self.table.setTabKeyNavigation(False)
        self._delegate = _TowerDelegate(self.table)
        self.table.setItemDelegateForColumn(_DELTA_COL, self._delegate)
        self._ink_rows: set[int] = set()   # rows routed through the delegate (_route_delegate)
        # The Δbest bar's scale (delta_bar_scale) for the rows on screen, set by refresh().
        self._delta_scale: float | None = None
        # Whether any Δbest cell holds a gap (False under provisional timing: all dashes), so the
        # column budget reserves the bar's track only when there is a bar to draw.
        self._delta_has_gaps = False
        self.table.setHorizontalHeaderLabels(_columns(self._speed_unit))
        align_headers_over_their_columns(self.table)
        self.table.verticalHeader().setVisible(False)
        self.table.setSelectionBehavior(QAbstractItemView.SelectRows)
        self.table.setSelectionMode(QAbstractItemView.ExtendedSelection)
        # ← / → are the window's video step, not a cell walk along a row (widgets.pass_step_arrows).
        pass_step_arrows(self.table)
        self.table.setEditTriggers(QAbstractItemView.NoEditTriggers)
        # P5: no stretched last section — the data columns are content-tight and the blank trailing
        # spacer column takes the slack (see SPACER_HEADER / _apply_column_sizing). The Lap column's
        # start width is set once here so a later user drag survives every refresh().
        self.table.horizontalHeader().setStretchLastSection(False)
        self.table.horizontalHeader().setMinimumSectionSize(MIN_SECTION_PX)
        # QHeaderView defaults to ElideNone, so a squeezed header CENTRE-CLIPS its own label
        # ("Dist (m)" -> "ist (m", "Grip (est)" -> "rip (est") with no cue that anything is
        # missing — the exact silent-truncation shape L3-03 filed. Elide it instead; the full text
        # is on the header tooltip (_lap_col_tips / _corner_col_tips).
        self.table.horizontalHeader().setTextElideMode(Qt.ElideRight)
        # Qt falls back to the DEFAULT section size for a Stretch section when there's nothing left
        # to stretch (a table already wide enough to scroll), which would append a phantom 100px of
        # empty scroll range past the last data column. Every data column sizes itself, so the
        # default only ever applies to the spacer — make it collapse instead.
        self.table.horizontalHeader().setDefaultSectionSize(MIN_SECTION_PX)
        self.table.horizontalHeader().setSectionResizeMode(0, QHeaderView.Interactive)
        self.table.horizontalHeader().resizeSection(0, LAP_COL_PX)
        self.table.setAlternatingRowColors(True)
        # theme.GRID_ROW_H, not a bare 28: this grid's ROW is the app's primary seek target (a
        # click jumps the video to that lap), so its height is the control height by argument
        # rather than by coincidence. See the token's note in theme.py.
        self.table.verticalHeader().setDefaultSectionSize(theme.GRID_ROW_H)
        self._num_font = theme.mono_font(theme.TABLE)
        # Default sort = lap# ascending; remembered across refreshes, re-applied after each sort.
        self._sort_col = 0
        self._sort_order = Qt.AscendingOrder
        self.table.setSortingEnabled(True)
        hdr = self.table.horizontalHeader()
        hdr.setSortIndicatorShown(True)
        hdr.setSortIndicator(self._sort_col, self._sort_order)
        hdr.sortIndicatorChanged.connect(self._on_sorted)
        self.table.itemSelectionChanged.connect(self._on_selection)
        self.table.cellClicked.connect(self._on_cell_clicked)
        # Right-click a Time or S-split cell → "Inspect this number…" (provenance_panel). Wired on
        # the table rather than on a cell, because the cell items are rebuilt on every refresh and
        # the menu has to survive that; `_on_context_menu` resolves what was clicked at click time.
        self.table.setContextMenuPolicy(Qt.CustomContextMenu)
        self.table.customContextMenuRequested.connect(self._on_context_menu)
        self.table.viewport().installEventFilter(self)   # re-fit on every real width change

        # Empty state: zero valid laps would show a blank grid, so stack a placeholder and flip to
        # it in refresh(). The app's ONE empty-state object (widgets.EmptyState) — headline in its
        # own slot, body at the app's one measure, card surface — where this was a single wrapped
        # QLabel fusing both into one string with "\n\n" and setting 72 characters per line.
        self._empty = EmptyState(NO_LAPS_HEADLINE, data_quality.no_laps_body())
        self._stack = QStackedWidget()
        self._stack.addWidget(self.table)   # index 0: the populated table
        self._stack.addWidget(self._empty)  # index 1: the empty-state placeholder

        lay = QVBoxLayout(self)
        lay.setContentsMargins(0, 0, 0, 0)
        lay.setSpacing(0)
        # Stretch 1 on the lap grid: the excluded strip keeps its compact size and every extra
        # pixel of panel height becomes visible lap rows (without this, Qt split spare height
        # between them and the grid never grew).
        lay.addWidget(self._stack, 1)
        lay.addWidget(self._build_slow_finder())
        lay.addWidget(self._build_excluded_strip())
        if render:
            self.refresh()
        else:
            # What the skipped render would have recorded: the S-columns it drew. The owner's
            # first refresh then draws the same count and, as after the render it replaces, does
            # not scroll the newest one into view (`_reveal_last_split` is for a column ADDED).
            self._n_splits_shown = self._n_split_cols()

    # ------------------------------------------------------------------ build
    def _build_slow_finder(self) -> QWidget:
        """The slow-lap finder footer (see SLOW_FINDER_NEXT): the count in the excluded strip's
        BarLabel voice and insets, and "next ›" as a flat HIT_MIN text button. Hidden with no cue
        row, so a session without one pays no pixel; with one it costs the grid 24 px, under one
        28 px row, which is the price of the cue rows being findable at all."""
        bar = QWidget()
        bar.setObjectName("LapSlowFinder")      # the top hairline is the theme's rule
        bar.setAttribute(Qt.WA_StyledBackground, True)
        row = QHBoxLayout(bar)
        row.setContentsMargins(GRID_TEXT_INSET, 0, GRID_TEXT_INSET - theme.SPACE_S, 0)
        row.setSpacing(theme.SPACE_XS)
        self._slow_finder_label = QLabel("")
        self._slow_finder_label.setProperty("role", "BarLabel")
        self._slow_finder_next = QPushButton(SLOW_FINDER_NEXT)
        self._slow_finder_next.setObjectName("LapSlowFinderNext")
        self._slow_finder_next.setCursor(Qt.PointingHandCursor)
        # TAB focus, not strong: Tab reaches it (the grid gives Tab back, setTabKeyNavigation
        # False), but a mouse click leaves the keyboard on the grid, so ↑/↓ go on walking laps
        # from the row it landed on. StrongFocus took the focus on every click and the walk died.
        self._slow_finder_next.setFocusPolicy(Qt.TabFocus)
        self._slow_finder_next.setAccessibleName(SLOW_FINDER_NEXT_NAME)
        self._slow_finder_next.clicked.connect(self._next_slow_lap)
        row.addWidget(self._slow_finder_label)
        row.addStretch(1)
        row.addWidget(self._slow_finder_next)
        self._slow_finder = bar
        bar.setVisible(False)
        # The landed row's outline: a transparent overlay on the grid's viewport (see
        # _LandedOutline), so it needs no delegate on rows that have none and never touches a
        # cell's fill — the selection band, the hover fill and the best lap's ink stay as they were.
        self._landed = _LandedOutline(self.table)
        self._landed_tr = None                 # the running fade (motion.Transition), if any
        self._finder_scrolling = False         # True while _next_slow_lap moves the scroll itself
        self.table.verticalScrollBar().valueChanged.connect(self._on_grid_scrolled)
        # ...and so does any move of the grid's current row or selection: ↑/↓, Home/End, a pick
        # from the charts. A scroll and a press were the only exits, so with motion off ↓ moved
        # the selection to the next lap and the outline stayed on the old one — two rows marked.
        # _next_slow_lap's own setCurrentIndex lands here too, before it draws the new outline.
        sm = self.table.selectionModel()
        sm.currentChanged.connect(self._on_grid_moved)
        sm.selectionChanged.connect(self._on_grid_moved)
        return bar

    def _cue_rows(self) -> list[int]:
        """The rows wearing a culprit cue, top to bottom in the current sort."""
        return [r for r in range(self.table.rowCount()) if self._cue(self._lap_id(r))]

    def _refresh_slow_finder(self) -> None:
        """Count and word the finder from the rows the walk can land on (`_cue_rows`), so the label
        and the walk can never disagree; the notes are the ones already read (`_slow_notes`), no
        story is recomputed here. Hidden at zero cue rows and over the empty state. The tooltip
        carries the same trust lines the cue cells do (`note_trust_lines`)."""
        self._clear_landed()
        cue_rows = self._cue_rows()
        show = bool(cue_rows) and self._stack.currentIndex() == 0
        self._slow_finder.setVisible(show)
        if not show:
            self._finder_lap = None
            return
        cued = [self._slow_notes[self._lap_id(r)] for r in cue_rows]
        on_rows = {self._lap_id(r) for r in range(self.table.rowCount())}
        uncued = sum(1 for lap in self._slow_notes if lap in on_rows) - len(cued)
        text = slow_finder_text(len(cued))
        tip = slow_finder_tip(cued[0].rule, uncued)
        trust = note_trust_lines(cued[0], self.session.timing_verified,
                                 self.session.timing_quality.degraded,
                                 estimated_timing_tooltip(self.session.timing_quality))
        if trust:
            tip = f"{tip}\n\n{trust}"
        self._slow_finder_label.setText(text)
        for w in (self._slow_finder_label, self._slow_finder_next):
            w.setToolTip(tip)
        self._slow_finder_next.setAccessibleDescription(f"{text}. {tip}")

    def _next_slow_lap(self) -> None:
        """Scroll the next cue row below the anchor to the grid's middle, wrapping to the first,
        and outline it. The anchor is the row this last landed on while it is still in view;
        otherwise the row above the top of the view, so a cue row already on screen is the first
        stop. It moves the grid's CURRENT index there (not the selection), so ↓ walks on from it;
        no selection, no `laps_selected`, so the charts, the video and a comparison are untouched."""
        rows = self._cue_rows()
        if not rows:
            return
        tb = self.table
        vp = tb.viewport().rect()
        last = self._row_for_lap(self._finder_lap) if self._finder_lap is not None else -1
        if last >= 0 and vp.intersects(tb.visualRect(tb.model().index(last, 0))):
            anchor = last
        else:
            top = tb.rowAt(0)
            anchor = (top if top >= 0 else 0) - 1
        target = next((r for r in rows if r > anchor), rows[0])
        self._finder_lap = self._lap_id(target)
        idx = tb.model().index(target, 0)
        h = tb.horizontalScrollBar().value()
        self._finder_scrolling = True
        try:
            tb.scrollTo(idx, QAbstractItemView.PositionAtCenter)
            tb.horizontalScrollBar().setValue(h)
        finally:
            self._finder_scrolling = False
        tb.selectionModel().setCurrentIndex(idx, QItemSelectionModel.NoUpdate)
        self._show_landed(target)

    def _show_landed(self, row: int) -> None:
        """Outline `row`. With motion on, the outline fades out over `motion.FINDER_OUTLINE_MS`;
        with it off (View ▸ Reduce motion, the system's, headless) it stays, static, until the
        grid is scrolled or clicked, the table refreshes, or the next press moves it."""
        self._clear_landed()
        self._landed.show_row(row, 1.0)
        if motion.enabled():
            self._landed_tr = motion.start(
                self._landed, motion.FINDER_OUTLINE_MS,
                lambda p: self._landed.set_strength(1.0 - p), self._clear_landed)

    def _clear_landed(self) -> None:
        tr, self._landed_tr = self._landed_tr, None
        if tr is not None:
            tr.cancel()
        self._landed.show_row(-1, 0.0)

    def _on_grid_scrolled(self, _value) -> None:
        """A scroll the reader made (wheel, bar, keys) ends the outline: the row it named moved."""
        if not self._finder_scrolling:
            self._clear_landed()

    def _on_grid_moved(self, *_args) -> None:
        """The grid's current row or selection moved (keys, a pick elsewhere): the outline named
        the row the finder landed on, and the reader has gone on from it."""
        if self._landed_tr is not None or self._landed.row >= 0:
            self._clear_landed()

    def _build_excluded_strip(self) -> QWidget:
        """A muted strip listing laps LEFT OUT of the times/bests by the median band (see
        EXCLUDED_ICON). COLLAPSED by default to a single muted one-liner (the prohibit mark, "N
        excluded of M laps found", a caret); a click on the header expands it to the full per-lap list and
        back. Hidden entirely when there are none (the clean, common case), so it adds no chrome to
        a normal recording. Kept OUT of the sortable table on purpose — a short excluded lap
        injected as a row would sort to the top as the 'fastest' and re-create the very confusion
        the band filter removes.

        The header is a click target (a plain muted info strip, NOT a sortable lap row): clicking it
        toggles the collapse. The whole strip's VISIBILITY is a separate, orthogonal concern — the
        View ▸ Show excluded laps menu toggle (set_excluded_visible) and the auto-hide when there
        are no excluded laps — so a menu-hidden strip stays hidden regardless of collapse state."""
        strip = _ExcludedStrip(self._toggle_excluded_collapsed)
        strip.setObjectName("LapExcludedStrip")   # the top hairline is the theme's rule now
        box = QVBoxLayout(strip)
        # GRID_TEXT_INSET horizontally, so the mark starts on the same pixel as the lap numbers
        # directly above it — the same derivation the corner captions take, and the reason the
        # shipped 10 was never really a nudge.
        #
        # SPACE_XS vertically, top and bottom. It shipped 6/8, a chosen gap with nothing choosing
        # it, and the obvious tidy — one symmetric SPACE_S inset — was measured before it was
        # believed: it grows the strip 28 -> 30 px and the lap grid loses a visible row (14 -> 13 at
        # a 465 px panel). Every pixel this strip takes is a lap row, and it is a collapsed one-line
        # footnote about laps that are NOT in the table, so the tightest step between two separate
        # things is the right one: the strip goes 28 -> 22 px and the grid 437 -> 443, which keeps
        # its 14 rows with 6 px to spare.
        #
        # THE HEADER ROW IS ICON_PX (16) TALL, NOT THE 14 PX THE TEXT ALONE WANTED, and this is the
        # one place the glyph fix spends pixels out of the budget the comment above banked: the ⊘
        # and the ▸ are ICON_PX pixmaps, so the row is the glyph's height rather than the caption's
        # and the strip goes 72 -> 74 px in the warning state (22 -> 24 collapsed).
        #
        # MEASURED, not waved away. Swept in 1 px steps over window heights 700..1100 on F.D, the
        # lap grid's viewport loses exactly 2 px at every height, and a fully-visible lap row costs
        # 28 — so the row count drops by one at 26 of those 401 heights (6.5%, i.e. the 2-in-28
        # band where the grid was already within 2 px of its next row) and is identical at the other
        # 375. That is the price of a mark that is not cut off and an affordance bigger than 4x4 px,
        # and it is stated here rather than discovered later. Buying it back by shrinking this
        # inset to SPACE_XXS was considered and refused: it would make the strip's outer breathing
        # room equal to the gap between its own stacked parts, which is the distinction SPACE_XS is
        # here to draw.
        box.setContentsMargins(GRID_TEXT_INSET, theme.SPACE_XS, GRID_TEXT_INSET, theme.SPACE_XS)
        box.setSpacing(theme.SPACE_XXS)
        # The collapsed one-liner header: the ⊘ mark, "N excluded of M laps found", and the disclosure
        # caret saying which way a click goes — a ROW of three items rather than one string,
        # because two of the three are now theme.icon() pixmaps (see EXCLUDED_ICON / EXPAND_ICON
        # for the measurements that took them out of the text).
        #
        # The WORDS keep the objectName and the BarLabel role, so the theme still owns their type
        # and the [tone="warn"] escalation; the two glyphs escalate alongside them via set_colour,
        # since a pixmap cannot inherit a QSS colour. Text (and the tone) is set by _refresh_excluded.
        self._excluded_mark = _GlyphLabel(EXCLUDED_ICON, EXCLUDED_TOOLTIP, "excluded laps")
        self._excluded_header = QLabel("")
        self._excluded_header.setObjectName("LapExcludedHeader")
        self._excluded_header.setProperty("role", "BarLabel")
        self._excluded_header.setToolTip(EXCLUDED_TOOLTIP)
        self._excluded_caret = _GlyphLabel(EXPAND_ICON, EXCLUDED_TOOLTIP, "expand")
        header_row = QWidget()
        row = QHBoxLayout(header_row)
        row.setContentsMargins(0, 0, 0, 0)
        # SPACE_XS between the mark, the words and the caret: the gap WITHIN one line, matching the
        # single space the string used to carry (a CAPTION-sized space advances 3.1 px, and each
        # glyph box already carries ~3 px of its own padding around the ~10 px of ink).
        row.setSpacing(theme.SPACE_XS)
        row.addWidget(self._excluded_mark)
        row.addWidget(self._excluded_header)
        row.addWidget(self._excluded_caret)
        # The caret follows the WORDS rather than sitting at the far right of a 495 px strip: it is
        # the one-liner's own disclosure cue, and 480 px from the sentence it discloses it would
        # read as an unrelated control.
        row.addStretch(1)
        # The WARNING-tier note (hidden below the ratio threshold): the kept-vs-excluded distance
        # comparison and the count reconciliation, ON the strip rather than only in its tooltip —
        # at 49% excluded the one number that explains the session is not hover-only detail.
        self._excluded_note = QLabel("")
        self._excluded_note.setWordWrap(True)
        self._excluded_note.setToolTip(EXCLUDED_TOOLTIP)
        self._excluded_note.setVisible(False)
        self._excluded_body = QLabel("")
        self._excluded_body.setWordWrap(True)
        self._excluded_body.setAlignment(Qt.AlignTop)
        self._excluded_body.setToolTip(EXCLUDED_TOOLTIP)
        # Muted + italic — the provisional/degraded treatment used everywhere else for
        # de-emphasised timing, so "not counted" reads consistently. It is the theme's
        # QLabel#LapExcludedBody rule, which reads PROVISIONAL_COLOR instead of re-spelling it.
        self._excluded_body.setObjectName("LapExcludedBody")
        # The expanded list SCROLLS (L3-09): every excluded lap is listed, but the strip's height
        # stays bounded at EXCLUDED_MAX_SHOWN lines so expanding it costs the lap grid the same few
        # rows whether 6 laps were excluded or 60. Frameless + no horizontal bar: it must read as
        # part of the strip, not as a widget dropped into it.
        self._excluded_scroll = QScrollArea()
        self._excluded_scroll.setObjectName("LapExcludedList")
        self._excluded_scroll.setWidget(self._excluded_body)
        self._excluded_scroll.setWidgetResizable(True)
        self._excluded_scroll.setFrameShape(QFrame.NoFrame)
        self._excluded_scroll.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
        self._excluded_scroll.setSizeAdjustPolicy(QAbstractScrollArea.AdjustToContents)
        self._excluded_scroll.viewport().setAutoFillBackground(False)
        self._excluded_header_row = header_row
        box.addWidget(header_row)
        box.addWidget(self._excluded_note)
        box.addWidget(self._excluded_scroll)
        self._excluded_strip = strip
        # Two orthogonal flags: the median band produced excluded laps AND the user hasn't hidden the
        # strip via the View menu. Default collapsed (the one-liner) + shown (when there are any).
        self._excluded_collapsed = True     # the "N excluded" one-liner (click to expand)
        self._excluded_has_rows = False     # set by _refresh_excluded; a click needs a lap to list
        self._excluded_menu_visible = True  # the View ▸ Show excluded laps toggle
        strip.setVisible(False)
        return strip

    def _toggle_excluded_collapsed(self):
        """Header-click handler: flip the excluded strip between the collapsed one-liner and the
        full per-lap list, then re-render. A plain info-strip affordance — it never selects a lap
        or touches the sortable table. With no excluded lap (the strip is only the brief-crossing
        note) there is nothing to expand: the click does nothing and changes no state, so a later
        session with excluded laps still opens collapsed."""
        if not self._excluded_has_rows:
            return
        self._excluded_collapsed = not self._excluded_collapsed
        self._refresh_excluded()

    def set_excluded_visible(self, on: bool):
        """View ▸ Show excluded laps: fully show/hide the excluded strip (header included). Kept
        distinct from the header's own collapse: this is the "hide it entirely" menu toggle, so a
        hidden strip stays hidden regardless of collapse state (and the strip is still auto-hidden
        when the session has no excluded laps). Driven by the window's persisted choice."""
        self._excluded_menu_visible = bool(on)
        self._refresh_excluded()

    def _unbanded_count(self, banded: int) -> int:
        """Detected laps that are in NEITHER list: start/finish crossings too brief to clear the
        coarse gate (`_signal._banded_out_lap_ids`: fewer than MIN_LAP_SAMPLES points or shorter
        than MIN_LAP_TIME). QA L3-06: the panel showed 25 valid rows and "24 excluded" on a
        recording whose lap_count() is 50, so the two visible numbers did not add up to the third
        and the missing one was unexplained. getattr-guarded for the lighter test doubles."""
        return too_brief_count(self.session, banded)

    def _excluded_headline(self, n: int, found: int, warn: bool) -> str:
        """The one-liner's WORDS: the count RECONCILED against the laps the segmenter FOUND (so
        "24 excluded" is visibly 24 of everything detected, not 24 of the 25 rows above it), plus
        the share once the strip escalates.

        `found` is valid + excluded — THE LAPS — and the Stats page's DATA TRUST card divides by the
        same count, because the two state one fact about one segmentation. They once disagreed
        (D24 0060, start line dragged to 15 % round the lap: "33 of the 81 laps found" against "36
        excluded of 69 laps"), which moved both onto `Session.lap_count()`; but that count includes
        the start/finish crossings too brief to be a lap, so on MK_18_09 "2 excluded of 22 laps
        found" sat over 19 rows with the 22nd a crossing "too brief to count as a lap" (LOOK-6, QA
        2026-09-26). Both surfaces now count laps as laps and name the crossings as crossings
        (`too_brief_note`), so 19 + 2 = 21 on both and the crossing is said beside it.

        The SHARE moves onto the same denominator for the same reason — a percentage of a number
        the line does not print is unreadable. It does not change where the strip escalates on
        either recording: the warn tier fired (or didn't) identically at all ten placements swept
        on 0060, the closest call being 4 excluded at 12.1 % of 33 against 10.5 % of 38, both well
        under EXCLUDED_WARN_RATIO.

        The ⊘ mark and the disclosure caret used to be in this string and are now the two
        _GlyphLabels either side of it (EXCLUDED_ICON / EXPAND_ICON) — so this returns the sentence
        a screen reader should read, and nothing a font has to be asked to draw."""
        share = f" ({n / found:.0%})" if warn else ""
        return f"{n} excluded of {plural(found, 'lap')} found{share}"

    def _excluded_warning(self, kept: list, rows: list, unbanded: int) -> str:
        """The warning-tier note: the kept-vs-excluded DISTANCE comparison — the one measurement
        that says whether the start/finish line is in the wrong place (QA L3-06 measured a kept
        median of 203 m against an excluded median of 536 m, 2.6x, nowhere on screen and not even
        in the tooltip) — plus the leftover brief crossings, so every detected lap is accounted for.
        Ends on the map's own recovery action, the wording this strip's tooltip already uses."""
        parts = []
        if kept:
            parts.append(f"Counted laps run ~{statistics.median([r['dist'] for r in kept]):.0f} m; "
                         f"these run ~{statistics.median([r['dist'] for r in rows]):.0f} m.")
        parts.append(too_brief_note(unbanded) if unbanded else "")
        parts.append("If a real lap was dropped, drag the start/finish line on the map.")
        return " ".join(p for p in parts if p)

    def excluded_strip(self) -> QWidget:
        """The excluded-laps strip under the grid — for an overlay that must not cover it (the PB
        card, `LibraryController._pb_card_keepout`)."""
        return self._excluded_strip

    def _refresh_excluded(self, kept: list | None = None):
        """Populate / hide the excluded-laps strip from Session.excluded_lap_rows (getattr-guarded
        so the lighter test doubles, which don't expose it, simply show no strip). COLLAPSED (the
        default) shows just the "N excluded of M laps found" one-liner; EXPANDED adds one line per
        excluded lap ("Lap 47 — 0:59.091 · 921 m") in a scroll viewport EXCLUDED_MAX_SHOWN lines
        tall. Past the warning tier (EXCLUDED_WARN_MIN + EXCLUDED_WARN_RATIO) the header switches
        to the warning voice and the note below it becomes visible in BOTH states. With no excluded
        lap but crossings too brief to be laps, the strip is that one note, headline hidden. The
        whole strip hides when there are neither OR when the View-menu toggle hid it. `kept` is refresh()'s already-fetched valid-lap rows (the ratio's
        denominator); None re-reads them."""
        rows = getattr(self.session, "excluded_lap_rows", lambda: [])()
        kept = self.session.lap_rows() if kept is None else kept
        banded = len(kept) + len(rows)
        unbanded = self._unbanded_count(banded)
        # Shown only when there ARE excluded laps, or crossings too brief to be laps, AND the user
        # hasn't hidden the strip via the menu. The lap-strip card states the brief crossings
        # whether or not a lap was left out (`share_lapstrip.lapstrip_data`), so the window does
        # too, here and nowhere new: what leaves the app says what the window says.
        self._excluded_strip.setVisible(bool(rows or unbanded) and self._excluded_menu_visible)
        self._excluded_header_row.setVisible(bool(rows))
        # Note-only (brief crossings, no lap left out) is a plain sentence: its own true tooltip,
        # the arrow cursor, and no click (`_toggle_excluded_collapsed`).
        self._excluded_has_rows = bool(rows)
        self._excluded_strip.setCursor(Qt.PointingHandCursor if rows else Qt.ArrowCursor)
        self._excluded_note.setToolTip(EXCLUDED_TOOLTIP if rows else BRIEF_CROSSINGS_TOOLTIP)
        if not rows:
            self._excluded_header.setText("")
            note = too_brief_note(unbanded)
            self._excluded_note.setText(note)
            self._excluded_note.setVisible(bool(note))
            self._excluded_body.clear()
            self._excluded_scroll.setVisible(False)
            return
        # The laps FOUND are the laps — kept + excluded — and the DATA TRUST card divides by the
        # same count (see _excluded_headline). The brief crossings are NOT laps and are named as
        # crossings in the note below (LOOK-6, QA 2026-09-26: "2 excluded of 22 laps found" over
        # 19 rows, the 22nd being "too brief to count as a lap").
        found = banded
        # TIER: the odd stray lap whispers; a session losing several laps AND more than
        # EXCLUDED_WARN_RATIO of them warns. The share is ALWAYS in the words as well as the colour,
        # so the escalation survives greyscale and colour blindness.
        warn = len(rows) >= EXCLUDED_WARN_MIN and len(rows) / found > EXCLUDED_WARN_RATIO
        self._excluded_header.setText(self._excluded_headline(len(rows), found, warn))
        # A STATE, so a dynamic property + a re-polish rather than a stylesheet swapped in and out:
        # see the theme's QLabel#LapExcludedHeader[tone="warn"] rule.
        set_tone(self._excluded_header, "warn" if warn else None)
        # The two glyphs are pixmaps, so the QSS tone rule above cannot reach them — they are
        # re-rendered in the same colour the words just took, and the caret flips to say which way
        # the next click goes.
        tint = theme.C.accent if warn else theme.C.text_dim
        self._excluded_mark.set_colour(tint)
        self._excluded_caret.set_colour(tint)
        self._excluded_caret.set_glyph(
            EXPAND_ICON if self._excluded_collapsed else COLLAPSE_ICON,
            accessible="expand" if self._excluded_collapsed else "collapse")
        # The header carries the amber; the note stays PRIMARY text, following #ProvisionalBanner's
        # convention (the container signals, the sentence reads) — three amber lines would shout
        # over the map's actual call-to-action.
        # Below the warn tier the note is the ONE sentence that closes the gap the headline now
        # opens: it divides by the laps found, so a session carrying brief crossings shows fewer
        # rows than its own denominator, and the reader is told why instead of being left to
        # subtract. The warning voice already contains that sentence, so it simply wins.
        note = self._excluded_warning(kept, rows, unbanded) if warn else too_brief_note(unbanded)
        self._excluded_note.setText(note)
        self._excluded_note.setVisible(bool(note))
        # The full list shows only when expanded; collapsed, the header (+ any warning) is all.
        # Every excluded lap is listed — the viewport height, not the list, is what is capped.
        self._excluded_scroll.setVisible(not self._excluded_collapsed)
        if self._excluded_collapsed:
            self._excluded_body.clear()
            return
        # 1-based lap number (lap_label) so the excluded strip matches the table's Lap column, then
        # WHY it was left out (Session.excluded_lap_rows' `why`; the lighter doubles carry none).
        self._excluded_body.setText("\n".join(
            f"Lap {lap_label(r['idx'])} — {fmt_time(r['time'])} · {r['dist']:.0f} m"
            + (f" · {r['why']}" if r.get("why") else "")
            for r in rows))
        # Bound the strip to EXCLUDED_MAX_SHOWN lines; a shorter list keeps its natural height, so
        # the scrollbar only appears when there is genuinely more to reach.
        line = QFontMetrics(self._excluded_body.font()).lineSpacing()
        self._excluded_scroll.setMaximumHeight(line * EXCLUDED_MAX_SHOWN + 4)


    def _n_split_cols(self) -> int:
        """Number of S-split columns: sector_count()+1 if any sector lines, else 0."""
        n = self.session.sector_count()
        return n + 1 if n else 0

    def _n_real_cols(self) -> int:
        """The DATA columns: the base COLUMNS + today's S-splits. The blank spacer column sits at
        exactly this index (it's always last), so every caller stays right as sectors change."""
        return len(COLUMNS) + self._n_split_cols()

    def _apply_column_sizing(self):
        """Panel-fitted data columns + a blank spacer holding whatever they leave. Re-applied after
        every column-count change: Qt gives newly-added sections the header's default mode, so a
        fresh S-column (or a shifted spacer) would otherwise keep the old sizing.

        EVERY section is Interactive, spacer included, so _fit_columns can set an explicit width (a
        ResizeToContents section refuses one, and a Stretch spacer falls back to its own size hint
        — 42-53px of dead scroll range — exactly when the data columns are already overflowing)."""
        hdr = self.table.horizontalHeader()
        for c in range(self._n_real_cols() + 1):
            hdr.setSectionResizeMode(c, QHeaderView.Interactive)
            # ...and UNHIDE, because _fit_columns hides the spacer when it would fall below the
            # pointer floor and the spacer's INDEX moves as S-columns come and go. Without this, a
            # new sector line turns yesterday's hidden spacer into today's hidden DATA column.
            self.table.setColumnHidden(c, False)
        self._fit_columns()

    def _column_budget(self) -> tuple[list[int], list[int], list[int]]:
        """(natural, floors, caps) for the data columns.

        `natural` is what a column needs to show its header AND its values uncut;
        `floors` is what its VALUES alone need (a squeezed header elides and falls back to the
        tooltip _lap_col_tips gives it — a number has no such fallback);
        `caps` bound the grow pass. The Lap column is the row identity: pinned at LAP_COL_PX so
        the ▶/★/⚠ markers never jitter or clip, and never squeezed."""
        hdr = self.table.horizontalHeader()
        real = self._n_real_cols()
        cells = [self.table.sizeHintForColumn(c) if self.table.rowCount() else 0
                 for c in range(real)]
        # The Δbest cell's natural width is its digits PLUS the bar's track; its floor (below) is
        # the digits alone. No gaps (provisional timing: every cell a dash) means no bar to make
        # room for — the track was reserved anyway, 45-85 px of blank column (REG-1).
        has_delta = real > _DELTA_COL
        bar = theme.LAP_BAR_MIN_PX if has_delta and cells[_DELTA_COL] and self._delta_has_gaps \
            else 0
        if bar:
            cells[_DELTA_COL] += bar
        natural = [max(hdr.sectionSizeHint(c), cells[c]) for c in range(real)]
        floors = [max(MIN_SECTION_PX, cells[c]) for c in range(real)]
        natural[0] = floors[0] = LAP_COL_PX
        caps = [max(n, MAX_DATA_COL_PX) for n in natural]
        # The Δbest bar is decoration, not a value: a squeezed panel gives up its track (the
        # delegate then draws no bar) before any column's DIGITS are cut or pushed off screen.
        if bar:
            floors[_DELTA_COL] = max(MIN_SECTION_PX, cells[_DELTA_COL] - bar)
        elif has_delta and self.table.rowCount():
            # BLANK Δbest (provisional): COLLAPSED, not hidden, to its header's own width — no bar
            # track for bars that cannot be drawn. Hiding would move the keyboard sort walk and
            # orphan a remembered Δ sort; a collapsed column keeps both, and refills in place when
            # the line is confirmed. It WANTS the whole word, like every other column (it used to
            # want only the stem, so an unknown track's first open read "Δb…" at 1280x800 while
            # every other column grew into the surplus); only a squeezed panel elides it now.
            text = self.table.horizontalHeaderItem(_DELTA_COL).text()
            fm, pad = QFontMetrics(hdr.font()), _header_pad_px(hdr)
            floors[_DELTA_COL] = max(cells[_DELTA_COL], header_stem_px(fm, text) + pad)
            natural[_DELTA_COL] = caps[_DELTA_COL] = \
                max(cells[_DELTA_COL], header_stem_px(fm, text, len(text)) + pad)
        return natural, floors, caps

    def _lap_col_floor(self) -> int:
        """The Lap column's squeeze floor: the widest label THIS session can paint, ▶ assumed on
        every row (bold, as the playing row is), ★ on the best lap, ⚠ on each dropout lap. Capped
        at LAP_COL_PX, which is sized for the worst label ANY session can paint ("▶ ★ 100 ⚠").

        A width that holds every row's worst case does not move as the ▶ walks the laps during
        playback, so it keeps the reason LAP_COL_PX is fixed (no jitter) while giving back the
        20-odd px a 14- or 37-lap session without dropouts never paints into.

        A slow lap's culprit cue ("▼ C5") is left OUT of the floor and of every measure here: it is
        a pointer to the tooltip, painted in whatever room the cell has left (_TowerDelegate,
        cue_forms), so no column width ever depends on it — the 20 px it would claim at a 300 px
        panel would otherwise come out of the data columns as a sideways scroll."""
        tb = self.table
        if not tb.rowCount():
            return LAP_COL_PX
        painted, worst = 0, 0
        for r in range(tb.rowCount()):
            item = tb.item(r, 0)
            if item is None:
                continue
            # Cue-less, like the delegate's own size hint: the two measures round differently, so
            # a cue in one of them moved every column by a pixel.
            painted = max(painted, QFontMetrics(item.font()).horizontalAdvance(
                cueless(item.text(), item.data(CUE_ROLE))))
            bold = item.font()
            bold.setBold(True)
            worst = max(worst, QFontMetrics(bold).horizontalAdvance(
                self._lap_cell_text(self._lap_id(r), True, cue=False)))
        # The cell's own chrome (padding, focus inset), read off Qt's hint rather than the QSS.
        chrome = max(0, tb.sizeHintForColumn(0) - painted)
        return min(LAP_COL_PX, worst + chrome)

    def _squeeze_tiers(self, natural: list[int], floors: list[int], final: list[int]):
        """The ORDER a too-narrow panel takes pixels in (REG-1), each tier spent before the next:

          1. dead slack: every column down to its full header label (and the Δbest bar intact) —
             the room a section keeps for a sort arrow it is not showing;
          2. the Δbest bar's track, down to the gap's digits (the bar was designed to yield);
          3. the Lap column's unused marker room, down to `_lap_col_floor`;
          4. headers elide toward their two-glyph stems (`final`, from header_floors) — the
             v0.7.0 behaviour, now reached only after 1-3 are spent.

        A proportional squeeze (fit_columns) took the bar, the headers and the lap identity
        together, so at 1280x800 with S1/S2 the headers had elided to "Dis…"/"Ent…" while the
        grid still overflowed its viewport by 17 px — the 92 px Lap column painted 70 px of
        label and the cell floors, which nothing could cross, summed to 499 of 482."""
        hdr = self.table.horizontalHeader()
        fm = QFontMetrics(hdr.font())
        pad = _header_pad_px(hdr)
        label = []
        for c in range(len(natural)):
            item = self.table.horizontalHeaderItem(c)
            text = item.text() if item is not None else ""
            label.append(header_stem_px(fm, text, len(text)) + pad if text else 0)
        t1 = [min(n, max(f, lab)) for n, f, lab in zip(natural, floors, label, strict=True)]
        if natural[_DELTA_COL] > floors[_DELTA_COL]:          # a bar track to give up
            t1[_DELTA_COL] = natural[_DELTA_COL]
        t2 = list(t1)
        t2[_DELTA_COL] = min(natural[_DELTA_COL], max(floors[_DELTA_COL], label[_DELTA_COL]))
        t3 = list(t2)
        t3[0] = self._lap_col_floor()
        return [[max(t, f) for t, f in zip(tier, final, strict=True)] for tier in (t1, t2, t3)] \
            + [final]

    def _fit_columns(self):
        """Size the data columns to the panel (see MAX_DATA_COL_PX). Runs after every refresh and
        on every viewport resize, so maximizing the panel widens the DATA instead of the blank
        spacer (L2-06) and a narrow panel keeps its S-split columns on screen (L3-04)."""
        hdr = self.table.horizontalHeader()
        real = self._n_real_cols()
        width = self.table.viewport().width()
        if width <= 0 or real <= 0:
            return
        natural, floors, caps = self._column_budget()
        # The Lap column's last-resort floor is the widest label this session paints, not the
        # fixed LAP_COL_PX (tier 3 of _squeeze_tiers spends the difference).
        cell_floors = list(floors)
        if real > 0:
            cell_floors[0] = self._lap_col_floor()
        # ...with every column at least wide enough for its header to keep naming it, while the
        # panel can afford that (header_floors). The spacer is not in these lists and has no label.
        final = header_floors(self.table, cell_floors, natural, width)
        fitted = fit_columns_staged(natural, self._squeeze_tiers(natural, floors, final), caps,
                                    width)
        for c, w in enumerate(fitted):
            hdr.resizeSection(c, w)
        # The spacer takes EXACTLY the slack the capped data columns left (P5: keep them adjacent
        # and left-packed instead of flinging the last one across a dead band) — AND IT IS HIDDEN
        # RATHER THAN COLLAPSED when that slack is under the app's pointer floor (QA D4-12).
        #
        # It used to floor at MIN_SECTION_PX, which is what a SQUEEZED panel always produces: the
        # data columns were fitted to `width - MIN_SECTION_PX` and the fit fills its budget exactly,
        # so at every size where the columns do not all reach their caps — the shipped default among
        # them — the panel's right edge carried a 4x29 px enabled, clickable header section. That is
        # 4 px of pointer target against a declared floor of theme.HIT_MIN = 24, and it was the only
        # interactive surface under the floor anywhere in the app's first look. A section this small
        # is not a control that is merely hard to hit; it is one nobody meant to ship.
        #
        # Fitting to the FULL width instead of reserving those 4 px is what makes hiding it free:
        # the squeezed case now lands exactly on the viewport, so there is nothing left over to
        # show and nothing left behind. The spacer never summoned the scrollbar before and cannot
        # now — a hidden section has no width at all.
        slack = width - sum(fitted)
        self.table.setColumnHidden(real, slack < theme.HIT_MIN)
        if slack >= theme.HIT_MIN:
            hdr.resizeSection(real, slack)

    def eventFilter(self, obj, event):
        # The table's VIEWPORT, not this widget: the Corners/Laps pages are laid out inside a tab
        # stack, so a page can be given its real width without this container ever seeing a
        # resizeEvent — which is how the corner columns came to be fitted to Qt's stock 640px
        # default and overflowed the 447px quadrant by MORE than before the fit existed.
        # getattr, not self.table: a dropped LapTable can be FINALIZED (its Python attributes
        # cleared) while its C++ widget is still alive and still installed as this filter, and the
        # AttributeError that follows surfaces inside whatever override Qt was dispatching.
        table = getattr(self, "table", None)
        if table is not None and obj is table.viewport() and event.type() == QEvent.Resize:
            self._fit_columns()
            self._keep_selection_visible()
            landed = getattr(self, "_landed", None)
            if landed is not None and landed.isVisible():
                landed.setGeometry(table.viewport().rect())
        elif (table is not None and obj is table.viewport()
              and event.type() == QEvent.MouseButtonPress
              and getattr(self, "_landed", None) is not None):
            self._clear_landed()       # a press on the grid is the reader's own next move
        return super().eventFilter(obj, event)

    def set_speed_unit(self, unit: str):
        """Switch the Entry-speed display unit live: re-header + re-fill (converts the Entry cells).
        No-op if unchanged."""
        unit = units.normalize_unit(unit)
        if unit == self._speed_unit:
            return
        self._speed_unit = unit
        self.refresh()

    def refresh(self):
        rows = self.session.lap_rows()

        # E1: flip to the centred empty-state placeholder when there are no laps to show (else the
        # populated table). Done first so the panel never flashes a blank grid; the footer below
        # the stack refreshes to em-dashes on its own (every accessor returns None with no laps).
        if not rows:   # the body names a single crossing when that is the cause (data_quality)
            self._empty.set_state(NO_LAPS_HEADLINE, data_quality.no_laps_body_for(self.session))
        self._stack.setCurrentIndex(1 if not rows else 0)

        # N sector lines split each lap into N+1 sub-sectors; show one split column per
        # sub-sector (none by default = today's 4 columns). Column count depends on this,
        # so set the headers here — refresh() runs on selection and after sectors change.
        # The blank SPACER column is appended LAST (after any S-splits) — it absorbs the panel's
        # leftover width so the data columns stay adjacent and left-packed (P5).
        n_splits = self._n_split_cols()
        headers = [*_columns(self._speed_unit),
                   *(f"S{i + 1}" for i in range(n_splits)), SPACER_HEADER]

        # Per-lap splits + per-column session-best (same accessor the footer sums, so cells/footer agree).
        splits_by_lap = {row["idx"]: self.session.lap_sector_splits(row["idx"]) for row in rows}
        best_split = self.session.session_best_splits()
        # THE ⚠ SET (Session.lap_warnings): a GPS dropout, or a lap that left the line the other
        # laps drive (a cut) — out of the bests for the same reason, it cannot be compared — so
        # every rule below keys on it (no ★, no purple, not the Δ bar scale, no slow-lap note),
        # and only the hover differs: an off-line lap says its own sentence.
        warned = data_quality.lap_warnings(self.session)
        self._off_line_tips = {i: why for i, why in warned.items() if why}
        dropout_ids = set(warned)

        # Sorting must be OFF while we populate (else rows reorder mid-fill and setItem(r,…)
        # lands on the wrong row); re-enabled after, preserving the user's chosen sort.
        self.table.setSortingEnabled(False)
        self.table.blockSignals(True)
        self.table.setColumnCount(len(headers))
        self.table.setHorizontalHeaderLabels(headers)
        # setHorizontalHeaderLabels REPLACES the header items, so the alignment (like the tooltips
        # below) has to be re-applied on every refresh, not only at construction.
        align_headers_over_their_columns(self.table)
        self.table.setRowCount(len(rows))
        for r, row in enumerate(rows):
            lap_id = row["idx"]
            splits = splits_by_lap[lap_id]
            # (text, numeric-sort-key) per column. The Lap cell DISPLAYS the 1-based lap number
            # (lap_label) but KEEPS the 0-based lap id as its numeric sort key, so the column
            # still sorts by true lap order and the ★/▶/⚠ markers (keyed on lap_id) are unchanged.
            cells: list[tuple[str, float]] = [
                (lap_label(lap_id), float(lap_id)),
                (fmt_time(row["time"]), float(row["time"])),
                ("", float("nan")),                             # Δbest: _fill_delta writes it
                # DIST_DECIMALS / SPEED_DECIMALS, not literals: the exported report's Laps table
                # prints these cells at the same constants (export_data.laps_table, display=True).
                (f"{row['dist']:.{DIST_DECIMALS}f}", float(row["dist"])),
                # Entry speed: convert km/h → the display unit for BOTH the shown text and the
                # numeric sort key so ordering matches what's on screen (identity for km/h).
                (f"{units.convert_speed(row['entry'], self._speed_unit):.{SPEED_DECIMALS}f}",
                 units.convert_speed(float(row["entry"]), self._speed_unit)),
            ]
            for i in range(n_splits):
                if i < len(splits):
                    # PRINT_DECIMALS, not a literal: `_apply_highlights` decides this cell's ★ by
                    # rounding to the same constant, so the text and the mark cannot drift apart.
                    cells.append((f"{splits[i]:.{PRINT_DECIMALS}f}", float(splits[i])))
                else:  # a partial lap may have fewer splits than columns — blank (NaN key),
                    cells.append(("", float("nan")))  # sorts LAST in both directions (_NumItem)
            for c, (text, key) in enumerate(cells):
                item = _NumItem(text)
                item.setData(NUM_ROLE, key)
                if c >= NUMERIC_COL_START:
                    item.setTextAlignment(Qt.AlignRight | Qt.AlignVCenter)
                    item.setFont(self._num_font)
                self.table.setItem(r, c, item)
            # Stash the lap id on the Lap cell so row<->lap stays correct across any sort.
            self.table.item(r, 0).setData(LAP_ROLE, lap_id)
        self._fill_delta(dropout_ids)
        # Losing sector lines SHRINKS the column count, and setColumnCount only drops the TRAILING
        # sections — so the old S-column items can survive in what is now the blank spacer column
        # (the fill above writes the data columns only). Empty it, or stale splits would show under
        # a blank header.
        spacer = self._n_real_cols()
        for r in range(self.table.rowCount()):
            if self.table.item(r, spacer) is not None:
                self.table.takeItem(r, spacer)
        self.table.blockSignals(False)
        # Full header text lives on the header itself (a narrow panel elides the label — L3-04).
        for c, tip in enumerate(_lap_col_tips(self._speed_unit)):
            self.table.horizontalHeaderItem(c).setToolTip(tip)
        for i in range(n_splits):
            self.table.horizontalHeaderItem(len(COLUMNS) + i).setToolTip(
                f"Sector {i + 1} split (s) — time between this lap's sector lines. "
                f"{BEST_SPLIT_TIP}")
        # Set the section RESIZE MODES now that the rows are in; the widths themselves are fitted
        # at the end of refresh(), once _apply_highlights has finished rewriting the S-split text.
        self._apply_column_sizing()
        # Re-apply the user's chosen sort (lap-ascending by default) on the freshly-filled rows.
        # A remembered S-column can VANISH when sector lines are removed (and must never be the
        # blank spacer) — fall back to lap order rather than sorting a gone/blank column.
        if self._sort_col >= self._n_real_cols():
            self._sort_col, self._sort_order = 0, Qt.AscendingOrder
        # Tell _NumItem the direction first so blanks land LAST after any descending reversal.
        _NumItem._descending = self._sort_order == Qt.DescendingOrder
        self.table.setSortingEnabled(True)
        self.table.sortByColumn(self._sort_col, self._sort_order)
        self._best_split = best_split  # cached so re-highlight after a sort needn't recompute
        # ⚠ lap ids (dropout or off the line), keyed by lap id so the flag follows the lap across sorts
        self._dropout_ids = dropout_ids
        # laps whose splits are timed as measured (a refused receiver shift): their S cells say so
        self._as_measured_ids = getattr(self.session, "sector_as_measured_ids", frozenset)()
        self._read_slow_notes()
        self._refresh_slow_finder()
        self._apply_highlights()
        # Fit AFTER the highlights: they append the ★ best-sector mark to S-split cells, which is
        # part of the width those columns need.
        self._fit_columns()
        if n_splits > self._n_splits_shown:
            self._reveal_last_split()
        self._n_splits_shown = n_splits
        # The excluded-laps strip follows every refresh — i.e. also after a timing-line edit
        # re-segments the laps (which shifts both the valid and the excluded sets). The valid rows
        # are handed over rather than re-read: they are the excluded SHARE's denominator.
        self._refresh_excluded(rows)

    # --------------------------------------------------- "inspect this number" (provenance)
    # TWO of the app's three inspectable numbers live in this one grid — the lap Time cell and the
    # S-split cells — the DURATIONS `_clock_cols` names, less Δbest, which is a difference of two
    # Time cells (each inspectable on its own) rather than a measurement with fixes behind it.
    # Deriving the set rather than re-listing the columns is what keeps the menu from appearing on
    # a column the inspector has nothing to say about, on a table whose column COUNT changes every
    # time a sector line is added or removed.

    def _inspectable_cols(self) -> set[int]:
        return self._clock_cols() - {_DELTA_COL}

    def _provenance_at(self, r: int, c: int):
        """The `Provenance` for the number in cell (r, c), or None when that cell is not one of
        the inspectable numbers (or the lap behind it is too degenerate to explain)."""
        session = self.session
        if session is None or r < 0 or c not in self._inspectable_cols():
            return None
        lap_id = self._lap_id(r)
        if c == _TIME_COL:
            return session.lap_time_provenance(lap_id)
        return session.sector_split_provenance(lap_id, c - len(COLUMNS))

    def _on_context_menu(self, pos) -> None:
        """Right-click → inspect. The menu is built only when there IS something to inspect: an
        empty context menu on a Dist cell would advertise a capability the panel cannot serve."""
        item = self.table.itemAt(pos)
        if item is None:
            return
        prov = self._provenance_at(item.row(), item.column())
        if prov is None:
            return
        menu = QMenu(self)
        act = menu.addAction(provenance_panel.MENU_LABEL)
        act.setToolTip("Show the raw GPS fixes, the method and the window this number came from")
        chosen = menu.exec(self.table.viewport().mapToGlobal(pos))
        menu.deleteLater()    # parented to this table: left alone, one QMenu per right-click stays
        if chosen is act:
            # Parented to this table, not its window: the panel then dies with the view that
            # stated the number (CentralView.close_inspect_panels), never outliving the recording.
            provenance_panel.open_for(prov, self)

    # ------------------------------------------------------------- highlights
    def _lap_id(self, r: int) -> int:
        return int(self.table.item(r, 0).data(LAP_ROLE))

    def _row_for_lap(self, lap_id) -> int:
        if lap_id is None:
            return -1
        for r in range(self.table.rowCount()):
            if self._lap_id(r) == lap_id:
                return r
        return -1

    # Two DIFFERENT column sets, for the two orthogonal trust axes (they used to be one, which is
    # how Dist and Entry came to render at full confidence on a session whose start line was a
    # guess — QA L3-02):
    #
    #  * _start_line_cols — every value the start/finish line places: the lap Time AND the S-splits
    #    (durations between crossings), Dist (the distance BETWEEN crossings) and Entry (the speed
    #    AT a crossing). Move the line and all four change. So PROVISIONAL timing demotes all four.
    #  * _clock_cols — the DURATIONS only. The degraded-clock axis is about how well time itself is
    #    measured; it has no bearing on an odometer distance or a GPS speed sample, so it must not
    #    demote Dist/Entry.
    def _start_line_cols(self) -> set[int]:
        return set(range(1, self._n_real_cols()))

    def _clock_cols(self) -> set[int]:
        # Δbest is a duration too (a difference of two lap times), so a degraded clock demotes it.
        return {_TIME_COL, _DELTA_COL, *(len(COLUMNS) + i for i in range(self._n_split_cols()))}

    def delta_scale(self) -> float | None:
        """The gap (s) a full Δbest bar stands for on the rows shown (delta_bar_scale)."""
        return self._delta_scale

    def _apply_highlights(self):
        """Re-apply ALL row/cell highlights keyed by lap id, so they survive any sort:
          * green foreground on every cell of the overall best lap,
          * purple foreground+bold on each per-column session-best split cell (F5),
          * the ▶ prefix + bold Lap cell for the current (playing) lap.
        The blue selection is Qt's own row background and is left to the selection model.

        TIMING TRUST: when the session's timing is PROVISIONAL (start line auto-fitted, not
        user-confirmed — see Session.timing_verified) EVERY start-line-derived cell — lap Time, the
        S-splits, Dist and Entry (see _start_line_cols) — is de-emphasized (muted + italic, with the
        'provisional' tooltip) and BOTH "best" authority cues are suppressed — no purple
        session-best splits and no green best-lap — since a 'best' measured against an arbitrary
        start line is meaningless. Only the Lap number, which the line cannot move, stays normal.
        Verified timing renders as before.

        DATA QUALITY (orthogonal — Session.timing_quality): a media-clock-fallback recording or one
        whose GPS quality gate rejected many fixes ALSO mutes the DURATION cells (_clock_cols: Time
        + the S-splits) with an 'estimated' tooltip, but leaves Dist/Entry alone (an odometer
        distance and a GPS speed sample don't get worse when the clock does) and does NOT suppress
        the bests — the start line is trusted, so the bests stay valid RELATIVE to each other; only
        the absolute timing accuracy is degraded. A normal GPS9, clean-fix recording (the common
        case) leaves both axes untouched."""
        rows = self.table.rowCount()
        if not rows:
            return
        verified = self.session.timing_verified
        degraded = self.session.timing_quality.degraded
        # The degraded-timing cell tooltip, from the shared clock-aware copy (matches the map banner
        # + header chip); computed once — it's the same for every estimated cell.
        estimated_note = estimated_timing_tooltip(self.session.timing_quality)
        # Overall best lap = the valid lap with the min time (foreground green on all cells) —
        # suppressed entirely while the timing is provisional (but NOT for a merely-degraded clock).
        best_lap = self.session.best_lap_id() if verified else None
        # Cache the best-lap id so the ★ mark on the Lap cell (applied via _lap_cell_text) tracks it;
        # None while provisional so no ★ paints a meaningless "best" against an arbitrary start line.
        self._best_lap_id = best_lap
        n_splits = self._n_split_cols()
        best_split = self._best_split
        start_line_cols = self._start_line_cols()
        clock_cols = self._clock_cols()
        # Palette-dependent "best" foregrounds, resolved per-refresh so a colour-blind-palette flip
        # recolours the cells (green→blue best lap, purple→teal best sector) on the next refresh().
        best_color = QColor(theme.best_lap_colour())
        best_sector_color = QColor(theme.best_sector_colour())
        # The bar's colours follow the palette too; its track ends where the widest gap begins.
        self._delegate.restyle(self._num_font, [self.table.item(r, _DELTA_COL).text()
                                                for r in range(rows)
                                                if self.table.item(r, _DELTA_COL) is not None])

        dropout_ids = self._dropout_ids
        # A ⚠ lap is not eligible for the purple session-best split. `session_best_splits` is a
        # minimum over the DROPOUT-FREE laps precisely so a reconstructed-distance lap cannot OWN
        # a purple cell (bests.session_best_splits), and reading the mark at print resolution
        # would otherwise let one wear it by TYING — a back door into the rule the exact compare
        # closed by accident. Unlike the thousandth-of-a-second distinction this commit removes,
        # this one is DISCLOSED: the row already carries the ⚠, whose tooltip says those laps are
        # left out of the bests. Lifted only in the degenerate session where every lap is flagged
        # — there `best_candidate_ids` falls back to the flagged set, so the splits really were
        # computed over these laps and suppressing every mark would hide a real answer.
        candidates_clean = any(self._lap_id(r) not in dropout_ids for r in range(rows))
        # THE LAP ★ BY THE SAME TIE RULE AS THE SPLIT AND CORNER ★: everything that PRINTS as the
        # best wears the mark. A lap time prints to the millisecond (`printed_ms`, the Time
        # column's own rounding), so 45.0001 and 45.0004 both read 0:45.000; starring only the
        # raw minimum drew a distinction the page cannot show, beside a Δbest that already reads
        # "0.000" and a Moments row that calls the two level. The best lap ITSELF does not move:
        # `best_lap` stays the one Δ reference, and only it reads "—" in Δbest. A ⚠ lap printing
        # the same time stays unmarked for the reason its splits do (`candidates_clean` above).
        # The rule is `_signal.best_lap_mark_ids`, shared with the Stats PER LAP grid and the
        # exported report's Laps table.
        best_marks = best_lap_mark_ids(
            {self._lap_id(r): self.table.item(r, _TIME_COL).data(NUM_ROLE) for r in range(rows)},
            best_lap, dropout_ids)
        self._best_mark_ids = best_marks
        ink_rows: set[int] = set()
        self.table.blockSignals(True)
        for r in range(rows):
            lap_id = self._lap_id(r)
            is_best = lap_id in best_marks
            is_dropout = lap_id in dropout_ids
            note = self._slow_notes.get(lap_id)
            note_tip = slow_note_tip(note) if note is not None else ""
            if self._cue(lap_id):
                ink_rows.add(r)     # the cue is the delegate's to paint (CUE_ROLE)
            # A note's trust lines are EVERY state that holds, once each (its `caveat` is a tuple):
            # a recording both provisional and on an estimated clock says both under the note,
            # where a bare time cell keeps the one stronger line. The Lap cell wearing the cue has
            # no trust note of its own and borrows these, as it borrowed the Time cell's. Which
            # states hold is `story.note_trust_states`, the exported report's rule too.
            note_trust = note_trust_lines(note, verified, degraded, estimated_note)
            for c in range(self.table.columnCount()):
                item = self.table.item(r, c)
                if item is None:
                    continue
                provisional_cell = not verified and c in start_line_cols
                # A degraded-clock DURATION cell mutes too, but only when NOT already provisional
                # (provisional is the stronger demotion + suppresses the bests; degraded keeps them).
                estimated_cell = verified and degraded and c in clock_cols
                muted_cell = provisional_cell or estimated_cell
                # base off-white; green (best lap) / muted (provisional or estimated timing) / purple.
                # BEST-LAP wins the COLOUR over degraded muting: on a degraded (but verified)
                # recording the estimated grey would otherwise repaint the best lap's Time cell —
                # the one cell answering "which lap was fastest" — so it reads like every other row.
                # Keep the best-lap green there (the italic + estimated tooltip below still carry the
                # accuracy cue). Provisional muting still wins: it suppresses the bests entirely, so
                # `is_best` is already False under provisional (best_lap is None while unverified).
                keep_ink = False
                if muted_cell and not (estimated_cell and is_best):
                    item.setForeground(PROVISIONAL_COLOR)
                else:
                    item.setForeground(best_color if is_best else BASE_COLOR)
                    keep_ink = is_best
                item.setData(KEEP_INK_ROLE, keep_ink)
                if keep_ink:
                    ink_rows.add(r)
                # Muted+italic on any demoted timing cell (the best-lap cell stays green but still
                # italic, keeping the estimated cue); the dropout tooltip wins (it flags a per-lap
                # issue), else the provisional note, else the estimated-timing note, else clear.
                theme.apply_provisional_style(item, muted_cell)
                tip = (self._off_line_tips.get(lap_id, DROPOUT_TOOLTIP) if is_dropout
                       else PROVISIONAL_TOOLTIP if provisional_cell
                       else estimated_note if estimated_cell else "")
                # IA-07: the ★ this row's Lap cell wears is a glyph with no legend anywhere unless
                # the cell carrying it says what it means. Set every pass (the mark moves with the
                # best lap), and above — never instead of — the trust note.
                # A slow lap's note, the same way, on its Time and on the Lap cell wearing its cue
                # — which carries no trust note of its own, so it borrows the Time cell's: the
                # note is about the lap's time, and the table's caveat on that time goes with it.
                if note_tip and c in (0, _TIME_COL):
                    item.setToolTip(_with_star(note_tip, note_trust))
                elif is_best and c == 0:
                    item.setToolTip(_with_star(self.star_tip(lap_id), tip))
                elif is_best and c == _TIME_COL and lap_id != best_lap:
                    # The tied lap's green time says why it is green, in the Lap cell's words;
                    # the best lap's own Time cell keeps the hover it always had.
                    item.setToolTip(_with_star(self.star_tip(lap_id), tip))
                else:
                    item.setToolTip(tip)
                if c == _DELTA_COL:
                    self._apply_delta_bar(item, tip,
                                          data_quality.gap_is_neutral(lap_id, dropout_ids))
            # per-sector best → purple+bold + a ★ mark (outranks green for this cell) — but ONLY on
            # verified timing; a "validated best" on an arbitrary start line would mislead. The ★ is
            # the NON-COLOUR redundancy (bold alone is weak); the split text is rebuilt from the
            # stored numeric key each pass so the mark toggles cleanly across sorts (no double-★).
            #
            # THE TIE RULE IS `_signal.is_best_at_print`, THE SAME ONE THE STATS GRID USES. These
            # cells and the Stats page's SPLITS grid render the same laps x sectors numbers with
            # the same glyph; this site compared the raw doubles at 1e-9 while the grid compared
            # what it printed, so on the owner's 0062 recording with five sector lines the grid
            # starred 18 cells and this table 13 — five of them printing text IDENTICAL to a
            # starred neighbour's. See the helper for the measurement.
            for i in range(n_splits):
                c = len(COLUMNS) + i
                item = self.table.item(r, c)
                if item is None:
                    continue
                key = item.data(NUM_ROLE)
                target = best_split[i] if i < len(best_split) else None
                font = item.font()
                eligible = not (is_dropout and candidates_clean)
                is_best_split = verified and eligible and is_best_at_print(key, target)
                if key is not None and math.isfinite(float(key)):
                    base = f"{float(key):.{PRINT_DECIMALS}f}"
                    item.setText(base + BEST_SECTOR_MARK if is_best_split else base)
                if is_best_split:
                    item.setForeground(best_sector_color)
                    item.setData(KEEP_INK_ROLE, True)
                    ink_rows.add(r)
                    font.setBold(True)
                    # ...and the same legend on the same glyph (IA-07). The loop above has just
                    # rewritten this cell's tooltip, so there is nothing stale to append to.
                    item.setToolTip(_with_star(BEST_SPLIT_TIP, item.toolTip()))
                else:
                    font.setBold(False)
                if lap_id in getattr(self, "_as_measured_ids", ()):
                    item.setToolTip(" ".join(x for x in (
                        item.toolTip(), stats_service.SPLIT_AS_MEASURED_NOTE) if x))
                item.setFont(font)
        self.table.blockSignals(False)
        self._route_delegate(ink_rows)
        self._apply_current_lap()

    def _route_delegate(self, rows: set[int]) -> None:
        """Send exactly `rows` (the ones carrying best ink or a slow lap's cue) through
        _TowerDelegate; the rest of
        the grid keeps Qt's C++ default delegate (see _TowerDelegate's per-paint note). Rows are
        positions, so this re-runs after every sort, like the highlights it follows."""
        for r in self._ink_rows - rows:
            self.table.setItemDelegateForRow(r, None)
        for r in rows - self._ink_rows:
            self.table.setItemDelegateForRow(r, self._delegate)
        self._ink_rows = set(rows)

    def _fill_delta(self, dropout_ids: set) -> None:
        """Write every row's Δbest text + sort key, and the bar scale, from the Time cells.

        The reference is the session's best lap (dropout-aware, bests.best_lap_id) — and there is
        NONE while timing is provisional: every cell then reads a dash (sorting last), with no bar,
        and _apply_highlights mutes it under the provisional tooltip like the rest of the row.

        The bar scale comes from the CLEAN laps (no ⚠). On a session where EVERY lap is flagged,
        `best_candidate_ids` falls back to the flagged set and the ★/purple marks are lifted for
        that case (_apply_highlights' `candidates_clean`); the scale falls back the same way, so the
        bars and the marks answer from the same laps."""
        rows = self.table.rowCount()
        best_fn = getattr(self.session, "best_lap_id", None)
        verified = getattr(self.session, "timing_verified", True)
        best_id = best_fn() if callable(best_fn) and rows and verified else None
        times = {self._lap_id(r): float(self.table.item(r, _TIME_COL).data(NUM_ROLE))
                 for r in range(rows)}
        gaps = delta_best_gaps(times, best_id)
        clean = [g for lid, g in gaps.items() if lid not in dropout_ids] or list(gaps.values())
        self._delta_scale = delta_bar_scale(clean) if gaps else None
        self._delta_has_gaps = bool(gaps)
        for r in range(rows):
            lid = self._lap_id(r)
            item = self.table.item(r, _DELTA_COL)
            if lid not in gaps:
                item.setText(SELF_DELTA if rows else "")
                item.setData(NUM_ROLE, float("nan"))   # sorts LAST, like a blank split
            elif lid == best_id:
                item.setText(SELF_DELTA)
                item.setData(NUM_ROLE, 0.0)
            else:
                item.setText(fmt_signed(gaps[lid], 3))
                item.setData(NUM_ROLE, gaps[lid])

    def _apply_delta_bar(self, item, trust_tip: str, flagged: bool = False) -> None:
        """One Δbest cell's bar (DELTA_BAR_ROLE) and tooltip, from the gap it stores as its key.

        The tone is decided HERE, once, so the bar can never colour what the tooltip calls level:
        TONE_LEVEL under PB_PRECISION_S, else TONE_BEHIND (provisional timing has no bars at all —
        _fill_delta leaves no gap to draw). A ⚠ lap (`flagged`) still gets its bar against the
        clean scale — it just never set that scale — in TONE_FLAGGED, the neutral ink, whatever its
        size: its gap is no loss (`data_quality.gap_is_neutral`, the rule its exported clip burns).
        The digits keep the row's own colour in every case.

        A cell that carries a TRUST note (dropout / provisional / estimated) keeps exactly that
        note, the way the dropout note already wins over the others: the gap's own sentence would
        speak with an authority the note has just withdrawn."""
        gap = item.data(NUM_ROLE)
        scale = self._delta_scale
        finite = gap is not None and math.isfinite(float(gap))
        if not finite or float(gap) <= 0 or not scale:
            item.setData(DELTA_BAR_ROLE, None)
            if finite and float(gap) < 0 and not trust_tip:
                item.setToolTip(delta_tip(float(gap), False))
            return
        gap = float(gap)
        clipped = gap > scale * (1 + 1e-9)
        tone = (TONE_FLAGGED if flagged
                else TONE_LEVEL if within_timing_precision(gap) else TONE_BEHIND)
        item.setData(DELTA_BAR_ROLE, (min(gap / scale, 1.0), clipped, tone))
        if not trust_tip:
            item.setToolTip(delta_tip(gap, clipped))

    def refresh_timing_trust(self):
        """Re-render everything this table keys on the session's TRUST/QUALITY flags — the muted
        italic start-line cells, the ★ best-lap mark, the green best lap and the purple session-best
        splits — without re-reading the laps.

        The rows themselves cannot have moved: the trust flags say how authoritative the existing
        times are, not what they are. So this is _apply_highlights (which rewrites every cell's
        foreground/font/tooltip AND, via _apply_current_lap, every Lap cell's text), not refresh().

        Exists because the flags CAN flip with no re-segmentation behind it: File ▸ Save as track…
        promotes the current lines into a named track, which makes the session Verified while the
        table's rows stay identical. That path left the lap in provisional italics with the ★
        withheld, contradicting the map's already-cleared trust strip (QA W7-03). Driven by
        CentralView.refresh_timing_trust.

        Δbest is the one column whose CONTENT follows the flag (blank while provisional), so it is
        re-filled first, with sorting off, and re-sorted if it is the sort column."""
        if self.table.rowCount():
            self.table.setSortingEnabled(False)
            self._fill_delta(self._dropout_ids)
            self.table.setSortingEnabled(True)
            self.table.sortByColumn(self._sort_col, self._sort_order)
        self._read_slow_notes()   # each note's caveat (and its gap to a best) follows the flag
        self._refresh_slow_finder()
        self._apply_highlights()
        # ...and re-fitted: the Δbest column's WIDTH follows the flag too (collapsed while blank).
        self._fit_columns()

    def _lap_cell_text(self, lap_id, on: bool, cue: bool = True) -> str:
        """The Lap-cell text for `lap_id`: a '▶ ' prefix when it's the current (playing) lap, a '★ '
        mark when it's the overall best lap (the NON-COLOUR redundancy for the green best-lap row —
        reads without hue), and a trailing ' ⚠' low-confidence marker on a GPS-dropout lap. The ▶
        current marker leads the ★ so the playing lap is always identifiable first."""
        prefix = CURRENT_PREFIX if on else ""
        best = BEST_LAP_MARK if lap_id in self._best_mark_ids else ""
        suffix = DROPOUT_SUFFIX if lap_id in self._dropout_ids else ""
        if cue and self._cue(lap_id):
            suffix += f"{CUE_SEP}{self._cue(lap_id)}"
        return f"{prefix}{best}{lap_label(lap_id)}{suffix}"  # 1-based display number

    def slow_note_text(self, lap_id) -> str:
        """Where a slow lap's time went, in the words its cue cell's hover leads with
        (`story.row_text`, via `slow_note_tip`), or "" for a lap with no note."""
        note = self._slow_notes.get(lap_id)
        return story.row_text(note) if note is not None else ""

    def star_words(self, lap_id) -> str:
        """What the ★ on `lap_id` means, in a few words: "session best" on the best lap, and on a
        lap whose time only PRINTS as its time, level with it (BEST_LAP_TIE_WORDS). "" for a lap
        without the ★. The video ruler's hover reads this, so the two never word it apart."""
        if lap_id not in self._best_mark_ids:
            return ""
        if lap_id == self._best_lap_id or self._best_lap_id is None:
            return "session best"
        return BEST_LAP_TIE_WORDS.format(lap=lap_label(self._best_lap_id))

    def star_tip(self, lap_id) -> str:
        """The ★'s hover legend on `lap_id`'s Lap cell (and a tied lap's green Time cell)."""
        if lap_id == self._best_lap_id or self._best_lap_id is None:
            return BEST_LAP_TIP
        words = self.star_words(lap_id)
        return BEST_LAP_TIE_TIP.format(words=words[:1].upper() + words[1:],
                                       lap=lap_label(self._best_lap_id))

    def ruler_marks(self) -> dict[int, str]:
        """lap id → the mark its Lap cell wears: "★" (the best lap, withheld while timing is
        provisional) or its culprit cue ("▼ C5"). The video's lap ruler reads THIS, so the two
        surfaces cannot mark different laps."""
        marks = {lap: cue for lap in self._slow_notes if (cue := self._cue(lap))}
        for lap in self._best_mark_ids:     # the best lap and any lap whose time prints as it
            marks[lap] = BEST_LAP_MARK.strip()
        return marks

    def _cue(self, lap_id) -> str:
        """The lap's culprit cue ("▼ C5"), or "" (no note, or a note with no culprit)."""
        note = self._slow_notes.get(lap_id)
        return story.culprit_cue(note) if note is not None else ""

    def _read_slow_notes(self) -> None:
        """Cache where each slow lap's time went (`Session.slow_lap_notes`), keyed by lap id so the
        cue and the tooltip follow the lap across sorts. One read per call: refresh() and
        refresh_timing_trust() only. A session double without the read has no notes."""
        read = getattr(self.session, "slow_lap_notes", None)
        notes = read() if callable(read) and self.table.rowCount() else []
        # The core never notes a ⚠ lap (it is no row of the grid); held here too, at the surface.
        self._slow_notes = {n.lap_id: n for n in notes if n.lap_id not in self._dropout_ids}

    def _on_cell_clicked(self, row: int, col: int) -> None:
        """A click on a Lap cell wearing a culprit cue also rings that corner on the map (the
        worst one first) and plays the lap's pass through it; every other click is only the row
        selection it always was."""
        note = self._slow_notes.get(self._lap_id(row)) if col == 0 else None
        # Only when the click left the row SELECTED: a ⌘-click that deselects the lap is not a
        # request to look at its corner.
        if note is not None and story.culprit_cue(note) and \
                self.table.selectionModel().isRowSelected(row):
            self.slow_corner_clicked.emit(note.corners[0].cid)
            if not is_selection_click():   # ⌘/⇧-click: the lap joins the selection, nothing plays
                self.slow_pass_requested.emit(self._lap_id(row), note.corners[0].cid)

    def _set_row_current(self, r: int, on: bool):
        """Apply/clear the ▶ prefix + bold on ONE row's Lap cell (the only per-lap-change cue)."""
        if r < 0:
            return
        item = self.table.item(r, 0)
        if item is None:
            return
        item.setText(self._lap_cell_text(self._lap_id(r), on))
        item.setData(CUE_ROLE, self._cue(self._lap_id(r)) or None)
        font = item.font()
        font.setBold(on)
        item.setFont(font)

    def _apply_current_lap(self):
        """Full-rebuild path: rewrite every Lap cell's ▶ prefix/bold for the current lap (after
        refresh/sort, where row identities may have changed). set_current_lap has the per-tick
        two-row fast path."""
        target = self._row_for_lap(self._current_lap)
        self.table.blockSignals(True)
        for r in range(self.table.rowCount()):
            self._set_row_current(r, r == target)
        self.table.blockSignals(False)

    def _on_sorted(self, col, order):
        # The blank trailing SPACER column holds no cells, so a click on it can't order anything —
        # it would just park the sort indicator on an empty header and forget the user's sort.
        # Bounce the indicator back to the live sort column (which re-applies that sort).
        if col >= self._n_real_cols():
            self.table.horizontalHeader().setSortIndicator(self._sort_col, self._sort_order)
            return
        # A header click re-ordered the rows; remember the chosen column/direction so a later
        # refresh() (e.g. a sector edit) keeps the user's sort, and re-apply the highlights
        # keyed by lap id so they follow the laps to their new rows.
        self._sort_col = col
        self._sort_order = order
        self._clear_landed()       # the outlined row just moved; the lap it named is elsewhere
        # Qt's header-click sort ran with the PREVIOUS direction flag, which can mis-place blank
        # cells (they must stay LAST in both directions). Set the flag to the new direction and
        # re-sort so blanks land at the bottom whichever way the column is now ordered. Guarded so
        # the re-sort's own sortIndicatorChanged (same col/order) doesn't recurse.
        descending = order == Qt.DescendingOrder
        if _NumItem._descending != descending:
            _NumItem._descending = descending
            self.table.sortByColumn(col, order)
        self._apply_highlights()

    def set_current_lap(self, lap_id):
        """Mark the lap playing on the video (no effect on selection). Fast path: only the old and
        new current-lap rows are touched."""
        if lap_id == self._current_lap:
            return
        old_row = self._row_for_lap(self._current_lap)
        self._current_lap = lap_id
        new_row = self._row_for_lap(lap_id)
        self.table.blockSignals(True)
        if old_row != new_row:
            self._set_row_current(old_row, False)  # clear the prefix/bold off the previous lap row
        self._set_row_current(new_row, True)       # mark the new current lap row
        self.table.blockSignals(False)
        # The ▶ landing on a SELECTED row out of sight: the playhead's select ran a moment before
        # this mark (CentralView._apply_readout), and a compare's pair is selected before its pane
        # A is played, so `_keep_selection_visible` could not yet tell which row is the ▶ one. A ▶
        # on an unselected row scrolls nothing, nor does one within a lap: no fight with the user.
        tb = self.table
        if new_row >= 0 and tb.selectionModel().isRowSelected(new_row, QModelIndex()):
            rect = tb.visualRect(tb.model().index(new_row, 0))
            if not (rect.isValid() and tb.viewport().rect().contains(rect)):
                self._keep_selection_visible()

    def select(self, idxs: list[int]):
        # Build ONE QItemSelection over every matching row and apply it in a single model call.
        # A per-row selectRow() loop would REPLACE the selection each call under ExtendedSelection
        # (each acts like a plain click), leaving only the last row selected — so a multi-lap
        # select() must go through the selection model at once (L3: the cap re-applies via this).
        want = set(idxs)
        model = self.table.model()
        sel = QItemSelection()
        first = None
        for r in range(self.table.rowCount()):
            if self._lap_id(r) in want:
                idx = model.index(r, 0)
                sel.select(idx, idx)
                if first is None:
                    first = idx
        self.table.blockSignals(True)
        sm = self.table.selectionModel()
        sm.clearSelection()
        if not sel.isEmpty():
            sm.select(sel, QItemSelectionModel.Select | QItemSelectionModel.Rows)
        self._sync_cursor(first)
        self.table.blockSignals(False)
        self._keep_selection_visible()

    def _sync_cursor(self, first) -> None:
        """Put the table's keyboard CURRENT index on the first selected row, so ↑ / ↓ move from the
        lap the user is looking at.

        Selection and current are two different things in a QTableView, and every programmatic
        road here (the best lap at load, ⌘K, a map or lap-strip click, the compare partner) set
        only the selection: measured from a cold start with lap 13 selected, the current index was
        −1 and ↓ landed on lap 2. A current row that is ALREADY selected is left alone — the user
        put it there (⌘↓ then ⌘Space builds a non-adjacent pair from it). NoUpdate, so the selection
        just built is not touched; the column and the horizontal scroll are kept, because moving the
        cursor scrolls to it and the row's identity is the only thing that changed.

        The VERTICAL scroll is kept too: where the selection lands on screen is
        `_keep_selection_visible`'s call alone (centred, laps either side). A visible view scrolls
        to a new current index by itself (EnsureVisible: the row pinned to the bottom edge) and a
        hidden one does not, so the cursor got there first only while the Laps page was showing:
        measured at 1100×720 with laps 12-13 selected by a reference load, the grid stopped 2 rows
        short of where the same load left it behind another page, and the ▶ row under the cursor
        row was cut 16 px by the viewport's bottom edge."""
        if first is None:
            return
        tb = self.table
        cur = tb.currentIndex()
        if cur.isValid() and tb.selectionModel().isRowSelected(cur.row(), QModelIndex()):
            return
        col = cur.column() if cur.isValid() else 0
        h, v = tb.horizontalScrollBar().value(), tb.verticalScrollBar().value()
        tb.selectionModel().setCurrentIndex(tb.model().index(first.row(), col),
                                            QItemSelectionModel.NoUpdate)
        tb.horizontalScrollBar().setValue(h)
        tb.verticalScrollBar().setValue(v)

    def _reveal_last_split(self):
        """L3-04: the map's "Add sector" button silently created columns that landed ENTIRELY off
        the default quadrant (S2 and S3 at zero visible pixels), with nothing but a 1.55:1
        scrollbar to say so. The fit above claws most of that back; scroll only when the newest S
        column is STILL completely off screen, because every pixel of that scroll comes off the Lap
        column — trading the row's identity for a split that is already partly readable is a bad
        deal. Fires once per column-count increase: a refresh from a sort or a selection must never
        yank the horizontal scroll."""
        last = self._n_real_cols() - 1
        if not self.table.rowCount() or last < 0:
            return
        x = self.table.columnViewportPosition(last)
        if x < self.table.viewport().width():
            return                                          # already at least partly on screen
        v = self.table.verticalScrollBar().value()          # a purely HORIZONTAL scroll
        self.table.scrollTo(self.table.model().index(0, last), QAbstractItemView.EnsureVisible)
        self.table.verticalScrollBar().setValue(v)

    def _keep_selection_visible(self):
        """IA-02: a PROGRAMMATIC selection has to be scrolled to, or it isn't a selection the user
        can see. The app pre-selects the best lap at launch and draws four panels from it, but on a
        21-lap session that row sat 150px BELOW the viewport at every window size, with the vertical
        scrollbar still at 0 — the panel that OWNS the selection painted no highlighted row at all.

        Centre it: the laps either side are the context that makes the selected one mean something.
        Only when some selected row is not already fully visible: a re-fit or a resize that leaves
        the whole selection in view never moves the table. One that runs while the user has
        scrolled the kept row (below) out of view brings it back, as any programmatic select does —
        and the horizontal offset is restored afterwards, because scrolling to a column-0 cell
        would otherwise undo the S-column scroll refresh() just made.

        The row it keeps is the ▶ lap's when the selection holds it, not merely the top one: playback
        selects [▶ lap, best lap], and with the best lap above, the top row stayed in view while
        the ▶ walked off the bottom — on a 45-lap session at 1125×720, 35 of 45 laps played with
        their row out of sight (a compare from those laps the same). The other selected rows join
        it when the whole selection fits; when it cannot, the ▶ row wins."""
        tb = self.table
        rows = sorted({i.row() for i in tb.selectionModel().selectedRows()})
        if not rows:
            return
        vp = tb.viewport().rect()

        def shown(row):
            rect = tb.visualRect(tb.model().index(row, 0))
            return rect.isValid() and vp.contains(rect)

        if all(shown(r) for r in rows):
            return
        cur = self._row_for_lap(self._current_lap)
        anchor = cur if cur in rows else rows[0]
        h = tb.horizontalScrollBar().value()
        if not shown(anchor):
            tb.scrollTo(tb.model().index(anchor, 0), QAbstractItemView.PositionAtCenter)
        span = tb.rowViewportPosition(rows[-1]) + tb.rowHeight(rows[-1]) - tb.rowViewportPosition(rows[0])
        if span <= vp.height():
            # The least scroll that brings the rows the centring left out in: the far end to the
            # edge it is beyond. The span fits, so the anchor (inside it) stays in view.
            for far in (rows[-1], rows[0]):
                if not shown(far):
                    tb.scrollTo(tb.model().index(far, 0), QAbstractItemView.EnsureVisible)
        tb.horizontalScrollBar().setValue(h)

    def selected_lap_ids(self) -> list[int]:
        """The lap ids of the currently-selected rows (sorted). Read-only — used to restore the
        chart overlay to the table's selection when compare mode is turned off."""
        return sorted({self._lap_id(idx.row())
                       for idx in self.table.selectionModel().selectedRows()})

    def _capped_selection(self, ids: list[int]) -> list[int]:
        """L3: trim an over-large selection to the fastest MAX_COMPARE_LAPS laps so the charts never
        overlay more than can legibly draw (the legend truncates past ~13, and the curves blanket
        each other). Fewer than the cap passes through unchanged. Falls back to a plain head-slice if
        a (test-double) session exposes no lap_time."""
        if len(ids) <= MAX_COMPARE_LAPS:
            return ids
        lap_time = getattr(self.session, "lap_time", None)
        if callable(lap_time):
            # Keep the fastest cap laps (ties broken by lap id for a stable, deterministic pick).
            ranked = sorted(ids, key=lambda lid: (lap_time(lid), lid))
            return sorted(ranked[:MAX_COMPARE_LAPS])
        return ids[:MAX_COMPARE_LAPS]

    def _on_selection(self):
        ids = self.selected_lap_ids()
        capped = self._capped_selection(ids)
        if capped != ids:
            # Re-apply the trimmed selection so the deselected rows visibly clear (no silent
            # chart-side drop). select() blocks signals, so re-emit the capped set ourselves.
            self.select(capped)
            self.selection_capped.emit(cap_notice(
                capped, len(ids), fastest=callable(getattr(self.session, "lap_time", None))))
        self.laps_selected.emit(capped)


# ===================================================================== Corners mode
# Rows = detected corners (track order), cols = the selected lap's per-corner metrics vs the best
# lap (session.lap_corner_stats). A separate widget stacked with LapTable; shares only the module
# display constants. Headers are abbreviated so all 8 columns fit the narrow panel — dropped units
# move to per-column header tooltips (_corner_col_tips).
# The two Δ headers are written CLOSED ("Δbest", not "Δ best"), matching the app's own "Δideal".
# Not cosmetic: this budget lets a squeezed header elide into its tooltip, which is sound for a
# label nothing can be confused with — but these two shared a "Δ " prefix, and Qt elides the TAIL,
# so the words that told them apart were the first thing destroyed. Measured at 1280×800 (below
# the 1440×900 the budget was tuned for) both painted "Δ …": a column of seconds and a column of
# km/h rendered as the same string, separable only by a hover tooltip a keyboard user cannot
# reach. Closed, they elide to "Δb…" and "Δa…" — still abbreviated at 1280, but no longer the SAME
# abbreviation, which is the whole defect. (Whole is not on offer there: at 1280 the eight columns
# sum to the viewport exactly, and rendering both labels in full would cost 26 px this table does
# not have. At 1440 they render in full, as they always did.)
#
# Flooring the two columns at their header width was the obvious alternative and does not work:
# all eight are already at their floors at 1280 (they sum to the viewport exactly), so the width
# has to come from a floor, and every remaining floor is a CELL width. This table's contract is
# that headers elide and values never do.
CORNER_COLUMNS = ["Corner", "Time", "Δbest", "Apex", "Δapex", "Entry", "Exit",
                  theme.estimated_label("Grip")]
# Column 2's header when a cross-recording REFERENCE is the Δ baseline (QA-W2R-03). The whole
# column is then measured against another recording's lap and "Δbest" is simply false — the legend
# on the chart beside it already spells the recording out, and this table's own header tooltip
# names it (see _corner_col_tips). Written CLOSED for the reason above, and it elides to "Δr…"
# against "Δapex"'s "Δa…", so it keeps the property the elide guard exists to protect; it is also
# 8 px NARROWER than "Δbest", so it cannot squeeze the seven columns beside it.
CORNER_DELTA_COL = 2
CORNER_DELTA_REF_HEADER = "Δref"
# What the Δ column's colour means, on its header tooltip (both baselines), and what the step covers.
CORNER_DELTA_LEVEL_NOTE = (f"A gap under {PB_PRECISION_S:.2f} s is inside timing precision, so it "
                           f"is not coloured as a difference. {stats_service.STEP_COVERS_PASS}")
# The two Δ columns (Δbest/Δref, Δapex) whose past-the-step cells are bold (`mark_gap_past_step`),
# and what the weight means — said on both Δ headers, before the step it is drawn from.
CORNER_GAP_COLS = (CORNER_DELTA_COL, 4)
CORNER_GAP_MARK_NOTE = "A bold figure is a gap past the step; a regular one is level."
# ...and against another recording's lap, whose step is `stats.corner_delta_step(True)` (the same
# step at the one reference: one lap's corner time against another recording's reads less apart).
# The bound is said ONCE, by STEP_COVERS_REFERENCE (0.21.0 QA: a second "reads up to that far
# apart" of the step itself gave the hover two bounds, 0.07 and 0.06 s, for one difference).
CORNER_DELTA_REF_LEVEL_NOTE = (
    f"A gap under {stats_service.corner_delta_step(True):.2f} s is not coloured as a difference. "
    f"{stats_service.STEP_COVERS_REFERENCE}")


def corner_delta_colour(delta: float, step: float = PB_PRECISION_S) -> str | None:
    """The Corners table's Δ (time) colour: neutral (None) under `step`, else the shared
    ahead/behind colour (cool/corner-delta-neutral).

    `theme.delta_colour`'s 5 ms dead band painted −0.01 s green and +0.02 s red beside the Laps
    table's Δbest bar and the export's corner cards ("≈ best"), which call the same figure level
    under `library.PB_PRECISION_S` — so one corner gap read as gained, lost and level at once.
    Decided on the PRINTED value (`fmt_signed(d, 2)`, as the corner cards decide): 0.0674 prints
    "+0.07", and a "+0.07" in neutral beside a card's "+0.07 s vs best" in loss colour would be two
    readings of one string. `step` is `stats.corner_delta_step`: the timing step against a lap of
    this recording, the wider reference-lap corner step against another recording's (Δref, and the
    corner cards' "≈ ref" — cool/reference-lap-corner-floor measured that difference's noise)."""
    if abs(float(fmt_signed(delta, 2).replace("−", "-"))) < step:
        return None
    return theme.delta_colour(delta)


def _apex_gate(unit: str | None) -> float:
    """The speed-gap step (`chart_stats.GAIN_GATE_KMH`) in the display unit, AS THE HOVER PRINTS IT
    (two decimals)."""
    return round(units.convert_speed(chart_stats.GAIN_GATE_KMH, unit), 2)


def _apex_prints_past_gate(printed: float, unit: str | None) -> bool:
    """Does every gap that the Δapex cell prints as `printed` (`SPEED_DECIMALS`, display unit) lie
    at or past `chart_stats.GAIN_GATE_KMH`? The one rule the cell's colour and the header's "from"
    figure are both read from (cool/apex-gate-mph).

    A printed figure stands for every gap within half its last digit. In km/h the gate, 1.75, is
    where 1.7 meets 1.8, so the figure and the gate agree exactly. In mph it is 1.087, inside the
    figure 1.1, which covers 1.05–1.15 mph (1.69–1.85 km/h): colouring every printed 1.1 coloured
    a Δapex of +1.1 that may be under the speed chart's 1.09 mph threshold. A figure is coloured
    only when ALL the gaps it stands for are past the gate, so a coloured cell's gap is always past
    the threshold, and one printed string always wears one colour."""
    half = 0.5 * 10.0 ** -SPEED_DECIMALS
    return abs(printed) - half >= units.convert_speed(chart_stats.GAIN_GATE_KMH, unit) - 1e-9


def _apex_first_coloured(unit: str | None) -> float:
    """The smallest |Δapex| figure the cell colours in `unit` (`_apex_prints_past_gate`): 1.8 km/h,
    1.2 mph. Stated by the header, so the first coloured figure is never a surprise."""
    step = 10.0 ** -SPEED_DECIMALS
    figure = round(math.ceil(units.convert_speed(chart_stats.GAIN_GATE_KMH, unit) / step) * step,
                   SPEED_DECIMALS)
    while not _apex_prints_past_gate(figure, unit):
        figure = round(figure + step, SPEED_DECIMALS)
    return figure


def apex_level_note(unit: str | None) -> str:
    """The Δapex header's note: the speed-gap step in the display unit, where it is from, and the
    first figure coloured. One step for both baselines: an apex speed's noise is at most one fix's."""
    u = units.speed_label(unit)
    return (f"A gap under {_apex_gate(unit):.2f} {u} is not coloured: two speed readings differ "
            "by up to that from the GPS alone (measured on a real recording), the same threshold "
            f"the speed chart shades from. So the first coloured figure is "
            f"{_apex_first_coloured(unit):.1f} {u}.")


def apex_delta_colour(delta_kmh: float, unit: str | None) -> str | None:
    """The Corners table's Δapex colour: neutral (None) under the speed-gap step, else the shared
    ahead/behind colour for a FASTER (green) or slower (red) apex (cool/apex-delta-at-noise).

    It was `theme.delta_colour(-Δ)`, whose 0.005 dead band is a TIME tolerance in seconds applied
    to km/h, so "+0.0" could print green. The step is the speed chart's gain gate,
    `chart_stats.GAIN_GATE_KMH` (1.75 km/h, the house rule on the speed noise measured on a real
    recording), against a lap of this recording or another's: an apex speed is the lowest fix in
    the corner, so its noise is at most one fix's. Decided on the PRINTED value (`fmt_signed` at
    `SPEED_DECIMALS` in the display unit, as the cell prints it): coloured only when every gap that
    prints as it is past the gate (`_apex_prints_past_gate`), so "0.0" is never coloured, one
    printed figure never wears two colours, and in mph a printed 1.1 (1.69–1.85 km/h) is neutral."""
    printed = float(fmt_signed(units.convert_speed(delta_kmh, unit),
                               SPEED_DECIMALS).replace("−", "-"))
    if not _apex_prints_past_gate(printed, unit):
        return None
    return theme.delta_colour(-delta_kmh)


def mark_gap_past_step(item) -> None:
    """Set a coloured (past-its-step) Δ cell's figure BOLD, so "measurable" vs "level" is not hue
    alone (cool/corners-gap-beyond-hue).

    Both Δ columns print a signed figure either side of their step, and the sign already says which
    way; what only the hue said was whether the gap is past the step at all — and under simulated
    deuteranopia / protanopia (Machado 2009) the ahead green sits 1.46 / 1.28:1 from the neutral
    ink. So "bold" = "past the step" in any colour vision. WEIGHT, NOT A ▲/▼ PREFIX: Inter's tabular
    figures keep their advance in bold (+0.42: 37.17 px regular, 37.11 bold), while a "▼ " prefix
    is 16.6 px a column and this grid's cell floors have no slack (tests/test_corner_grid_budget.py
    measured 462 px against its 446). Called with the hue, so a muted cell loses both together."""
    font = item.font()
    font.setBold(True)
    item.setFont(font)


def reference_from_another_recording(session) -> bool:
    """Is the Δ baseline a lap of ANOTHER recording — a reference loaded, and not this recording's
    own? getattr-guarded for the lighter test doubles (no reference seam: no reference)."""
    has_reference = getattr(session, "has_reference", None)
    if not (callable(has_reference) and has_reference()):
        return False
    own = getattr(session, "reference_is_own_recording", None)
    return not (callable(own) and own())


def _corner_col_tips(unit: str | None, ref_label: str | None = None) -> list[str]:
    """Full meaning + units per header, shown on hover (1:1 with CORNER_COLUMNS). The four speed
    tips name the current display unit ("km/h" / "mph"); the rest are unit-independent.

    `ref_label` is the cross-recording reference's source label when one is the Δ baseline: the two
    Δ tips then name THAT recording, which is the only place in this table with room to spell it
    out (the headers abbreviate to "Δref"/"Δapex")."""
    u = units.speed_label(unit)
    # The two Δ tips, per baseline. Written out rather than interpolated so the no-reference
    # wording stays exactly what it has always been, and the reference wording reads as English.
    if ref_label:
        delta_tip = (f"Δ vs the same corner on the reference recording's lap — {ref_label} "
                     f"(seconds; − is faster). {CORNER_GAP_MARK_NOTE} {CORNER_DELTA_REF_LEVEL_NOTE}")
        apex_tip = (f"Δ apex speed vs the reference recording's lap — {ref_label} "
                    f"({u}; + is faster). {CORNER_GAP_MARK_NOTE} {apex_level_note(unit)}")
    else:
        delta_tip = ("Δ vs the best lap's same corner (seconds; − is faster). "
                     f"{CORNER_GAP_MARK_NOTE} {CORNER_DELTA_LEVEL_NOTE}")
        apex_tip = (f"Δ apex speed vs the best lap ({u}; + is faster). {CORNER_GAP_MARK_NOTE} "
                    f"{apex_level_note(unit)}")
    return [
        "Detected corner in track order, with an arrow for its direction — anticlockwise is a "
        "left-hander, clockwise a right. Click a row to play this lap's pass through that corner "
        "(and ring it on the map).",
        f"Time spent in the corner (seconds). {BEST_CORNER_TIP} Muted italic, in any column: that "
        "value was read off a corner edge not matched on track, so it is interpolated (hover it).",
        delta_tip,
        f"Apex (minimum) speed through the corner ({u})",
        apex_tip,
        f"Corner entry speed ({u})",
        f"Corner exit speed ({u})",
        # ESTIMATED, not measured: the friction circle mixes the noisier longitudinal axis, so this is
        # lateral-dominant. Numerator and divisor share the SAME validated axes (clean GPS-derived
        # longitudinal + IMU lateral). Normalised to the SESSION envelope (not each lap's own peak) so a
        # slow lap reads genuinely lower; ~100% means at this session's grip limit (it can read a little
        # over when a corner sits just past the robust p98 envelope). The last sentence is the one
        # comparison it supports (theme.GRIP_COMPARE_NOTE, shared with Stats ▸ CORNERS and the map).
        "Grip utilisation (ESTIMATED): median combined |g| in the corner vs the session friction-circle "
        "envelope (%). Estimated from the clean GPS-derived longitudinal + IMU lateral g; ~100% = at the "
        "session's grip limit. Normalised session-wide so a slower lap reads lower. "
        + theme.GRIP_COMPARE_NOTE,
    ]


def _corner_unit_caption(unit: str | None) -> str:
    """The Corners table's UNIT LINE (QA L3-10). Seven of its eight columns are unit-bearing
    numbers and the abbreviated headers name not one of them — the units live in the header
    tooltips above, which is hover-only, while the Stats page captions the very same data on
    screen ("CORNERS · speeds in mph"). This borrows that solution, for the reason the Stats page
    has it: a caption follows the display unit for free and never elides, where naming the unit in
    the headers ("Apex (mph)") would widen four columns that are already squeezed at the default
    quadrant width and then elide the unit away first (see MAX_DATA_COL_PX / _fit_columns).

    Grip's % is here rather than in its cells for the same measured reason: "77 %" instead of "77"
    raises that column's FLOOR by 16 px (39 -> 55 px), and L3-03 is the finding that these eight
    columns already wanted 501 px in a 447 px quadrant with 0 of 12 grip cells readable. One
    caption line states all three unit families and costs the columns nothing."""
    return f"Times in seconds · speeds in {units.speed_label(unit)} · grip %"
# CORNER DIRECTION — the turn sense, as the tables paint it.
#
# CORNER_DIR_ICON is what the three TABLES paint (Corners, Stats ▸ CORNERS, Coaching): a Phosphor
# pixmap in the cell's icon slot, with the cell text left as the bare "C1". It replaced ⟲/⟳
# (U+27F2/U+27F3), which Inter does not contain, so macOS resolved them to Apple Symbols at 8x7 px
# of ink — 3 px shorter than the digits they sit beside and 1.5 px below their optical centre,
# while the header tooltip promised the reader could tell the two apart (D1-05). They differ in 30
# of 32 ink pixels and at 8x7 both read as the same grey smudge. The lap card, the last surface
# that printed the codepoints, names its corner bare since W46 (share_card._top_opportunity).
CORNER_DIR_ICON = {1: "ph.arrow-counter-clockwise", -1: "ph.arrow-clockwise"}
# What the arrow means, on the cell that wears it — the direction was previously only spelled out
# in the column header's tooltip, i.e. nowhere the mark itself could be hovered.
CORNER_DIR_TIP = {1: "Left-hander (anticlockwise)", -1: "Right-hander (clockwise)"}


def set_corner_direction(item: QTableWidgetItem, direction: int) -> QTableWidgetItem:
    """Put the corner's direction arrow in `item`'s ICON SLOT (and name it on hover). Returns the
    item, so a cell builder can wrap its own construction.

    It DECORATES rather than builds because the three tables that render this cell need three
    different item classes — the Stats page sorts its corner column by a numeric key (`NumItem`),
    the other two are plain read-only cells — and the one thing they must share is the mark.

    Qt gives a QTableWidgetItem exactly one icon slot and paints it to the LEFT of the text, so the
    arrow now leads the label instead of trailing it. Checked free on all three tables before this
    relied on it: nothing else sets an icon on any of their column 0s. A direction of 0/None (a
    corner with no measured turn sense) leaves the cell as bare text, exactly as the glyph
    mapping's `.get(..., "")` default did."""
    name = CORNER_DIR_ICON.get(direction)
    if name:
        item.setIcon(theme.icon(name))
        item.setToolTip(CORNER_DIR_TIP[direction])
    return item
# The Δ columns when the shown lap IS the Δ baseline (QA L3-05). `corner_model.lap_corner_stats`
# passes ref=None for the baseline and `corners.lap_corner_stats`'s docstring documents the result
# — "None for the reference lap itself -> deltas 0" — so on the app's own post-load selection (the
# best lap) 24 of 24 Δ cells read "+0.00"/"+0.0": 2 of 8 columns, a quarter of the table, carrying
# no measurement and nothing on the page saying why. A dash reads as "no value here" the way it does
# on the Stats page; the caption below names the lap.
SELF_DELTA = "—"
# The caption that names the baseline. Shown ONLY in that state, so it costs a normal lap nothing.
SELF_DELTA_TOOLTIP = ("The Δ columns compare each corner against the session-best lap. This IS "
                      "that lap, so select another one to see a Δ.")
# ...and the same state reached through the REFERENCE path (QA-W2R-04): a reference loaded from the
# recording already open makes the baseline THIS lap, so every Δ is again a self-zero rather than a
# measurement. set_reference_session refuses that today; this wording exists because the dashes must
# not depend on the refusal being there.
SELF_REFERENCE_TOOLTIP = ("The Δ columns compare each corner against the reference recording's lap "
                          "— but that reference is this same recording, so this lap is being "
                          "compared with itself. Load a different recording as the reference.")
# Corner identity column start width: the direction arrow + "C12" + the "Corner" header, fully
# readable (C3 — the old Stretch mode crushed this row-identity column to a 42px sliver at default
# width). Unchanged by the move to an icon: the arrow's ICON_PX slot is 3 px wider than the 13 px
# the "⟳ " it replaced advanced, and the column's measured natural width stays inside the 88.
CORNER_NAME_COL_PX = 88


class CornerTable(QWidget):
    """Corners-mode table: one row per detected corner for the selected lap.

    Session-best corner time is purple+bold; the Δ time column is coloured only outside its step
    (`corner_delta_colour`: timing precision, or the reference-lap corner step for Δref), Δapex
    only at or past the speed chart's gain gate (`apex_delta_colour`).
    Read-only/unsorted — track order is the meaning. A row click emits ``corner_clicked``
    so the app can ring that corner's apex on the map (B4: the Stats CORNERS and Coaching
    rows already did this — these rows were the odd surface out)."""

    # Clicked corner cid -> the map apex-ring highlight (wired in central_view).
    corner_clicked = Signal(object)

    def __init__(self, session: Session):
        super().__init__()
        self.session = session
        self._lap_id: int | None = None
        self._cids: list[int] = []   # row -> corner cid, set in refresh() (B4 map-ring click)
        # Speed display unit (km/h default); app pushes the persisted choice via set_speed_unit.
        # Drives the Apex/Δ apex/Entry/Exit value conversion + the per-column tooltips' unit name.
        self._speed_unit = units.DEFAULT_UNIT
        self._hover_row = -1         # the row under the pointer (L3-07), -1 for none
        self.table = QTableWidget(0, len(CORNER_COLUMNS))
        self.table.setTabKeyNavigation(False)   # Tab leaves the grid (see LapTable): no cell trap
        self.table.setHorizontalHeaderLabels(CORNER_COLUMNS)
        # Once: this table never re-labels its headers (see _apply_corner_tips, which rewrites the
        # Δ column's TEXT on the existing item precisely to keep the tooltips), so the alignment
        # set here survives every refresh.
        align_headers_over_their_columns(self.table)
        self.table.verticalHeader().setVisible(False)
        self.table.setSelectionMode(QAbstractItemView.NoSelection)
        self.table.setEditTriggers(QAbstractItemView.NoEditTriggers)
        # The corner-direction arrow (set_corner_direction) paints at the SAME ICON_PX every other
        # glyph in the app does. Stated rather than inherited: a view's default icon size is the
        # style's PM_SmallIconSize, i.e. a number the platform picks — which is the exact shape of
        # problem the literal ⟲/⟳ had.
        self.table.setIconSize(QSize(theme.ICON_PX, theme.ICON_PX))
        # Column sizing (UI-scrutiny C3+B5): the old col-0 Stretch let Qt crush the row's
        # IDENTITY column to a 42px "orne" sliver at the default panel width (the "all 8 fit"
        # assumption rotted as columns grew) and balloon it to a 959px void when maximized.
        # Now: col 0 starts at a readable CORNER_NAME_COL_PX (fits the arrow + "C12" + the header)
        # and every column is Interactive so _fit_columns can size the set to the panel.
        # QA L3-03: leaving the overflow to the h-scrollbar was not enough — at the DEFAULT 447px
        # quadrant these 8 columns wanted 501px, so "Grip (est)" started at x=422 and 0 of 12 grip
        # cells rendered a readable value, behind a scrollbar handle at 1.55:1 contrast. The fit
        # gives the slack back (headers elide to their tooltips; values never do).
        hdr = self.table.horizontalHeader()
        for c in range(len(CORNER_COLUMNS)):
            hdr.setSectionResizeMode(c, QHeaderView.Interactive)
        hdr.resizeSection(0, CORNER_NAME_COL_PX)
        hdr.setTextElideMode(Qt.ElideRight)   # never centre-clip a squeezed header — see LapTable
        self.table.cellClicked.connect(self._on_cell_clicked)
        # L3-07: every one of these rows is a click target — it rings the corner on the map and,
        # from a maximized lap panel, restores the 2x2 grid on the way (deliberate: the map the
        # ring paints on needs pixels, see central_view._on_stats_corner_clicked). That was
        # invisible: no cursor change, no hover, nothing in the header, and the panel collapsing
        # 5.2x smaller was the first feedback a click produced. The strip below the lap grid
        # already declares itself with a pointing hand; the same declaration here, plus a row-wide
        # hover fill so the ROW (not the cell) reads as the target it is.
        self.table.viewport().setCursor(Qt.PointingHandCursor)
        self.table.viewport().setAttribute(Qt.WA_Hover, True)   # else Qt sends no hover events
        # ...and one filter for both: the real width changes AND the hovered row.
        self.table.viewport().installEventFilter(self)
        # B6: the table is deliberately unsortable (track order IS the meaning) — no pressed
        # feedback on headers that do nothing.
        hdr.setSectionsClickable(False)
        self.table.setAlternatingRowColors(True)
        # Same token as the lap grid above, and for the same reason: hovering a corner row ring-
        # highlights it on the map and the rows track the pointer (see the viewport event filter).
        self.table.verticalHeader().setDefaultSectionSize(theme.GRID_ROW_H)
        self._num_font = theme.mono_font(theme.TABLE)
        # Empty state (was a bare header grid — the one surface without one): says WHY there
        # are no rows (no lap selected vs no corners detected) instead of a silent void. Same
        # object as the Laps grid's, so the two pages of one panel cannot present the same fact
        # two ways; refresh() sets both slots at once through set_state.
        self.empty = EmptyState("")
        self.empty.setVisible(False)
        # The Δ-baseline caption (L3-05) — visible only on the lap the Δ columns measure against,
        # where every Δ is a dash. Muted, one line, above the grid it explains.
        self.baseline_note = QLabel("")
        self.baseline_note.setProperty("role", "BarLabel")
        self.baseline_note.setWordWrap(True)
        self.baseline_note.setContentsMargins(GRID_TEXT_INSET, theme.SPACE_XS,
                                              GRID_TEXT_INSET, theme.SPACE_XXS)
        self.baseline_note.setToolTip(SELF_DELTA_TOOLTIP)
        self.baseline_note.setVisible(False)
        # The UNIT caption (L3-10) — see _corner_unit_caption. Directly above the grid it names,
        # muted, one line, and only while there is a grid to name; text comes from
        # _apply_corner_tips so the CONSTRUCTOR seam (central_view writes _speed_unit and re-tips
        # without a unit-changed signal) sets it as surely as the View ▸ Units action does.
        self.unit_note = QLabel("")
        self.unit_note.setProperty("role", "BarLabel")
        self.unit_note.setContentsMargins(GRID_TEXT_INSET, theme.SPACE_XXS,
                                          GRID_TEXT_INSET, theme.SPACE_XXS)
        self.unit_note.setVisible(False)
        self._apply_corner_tips()
        lay = QVBoxLayout(self)
        lay.setContentsMargins(0, 0, 0, 0)
        lay.addWidget(self.baseline_note)
        lay.addWidget(self.unit_note)
        lay.addWidget(self.table)
        lay.addWidget(self.empty, 1)

    def _on_cell_clicked(self, row: int, _col: int):
        """B4: ring the clicked row's corner on the map — the same corner_clicked pathway the
        Stats CORNERS and Coaching rows use, so all three surfaces behave identically."""
        if 0 <= row < len(self._cids):
            self.corner_clicked.emit(self._cids[row])

    def cid_at(self, row: int) -> int | None:
        """Corner id of row `row` (track order), or None."""
        return self._cids[row] if 0 <= row < len(self._cids) else None

    def _column_budget(self) -> tuple[list[int], list[int], list[int]]:
        """(natural, floors, caps) for the corner columns — see LapTable._column_budget. Column 0
        is the row identity, so it opens at CORNER_NAME_COL_PX; unlike the lap number it carries no
        moving marker, so it may be squeezed back to its own cell width (arrow + "C12") when the panel
        is short — 24 of the 54px the default quadrant is missing come from there, the rest from
        the "Grip (est)" header, whose full wording is already in its tooltip. That trade needs
        every header to stay unambiguous once elided, which is why the two Δ columns are named
        without a space — see CORNER_COLUMNS.

        THE FLOORS ARE A DIGIT BUDGET, AND THEY HAVE NO SLACK IN THEM. Measured at 1 px from the
        window composite, narrowing any one of the eight sections by a single pixel below the
        floor this returns elides that column's widest VALUE — over-charge 0 px on all eight
        (tests/test_corner_grid_budget.py). So when the eight floors outgrow the pane there is
        nothing here to give back: every pixel is either a glyph or the style's own box
        (`QTableView::item` padding + the view's text margin + the grid line, ~24 px per column).
        The only levers left are outside this method — what a cell PRINTS, and the cell padding
        in theme.py.

        WHICH MAKES THE DIGIT COUNT A LAYOUT INPUT, so it is stated. Under tabular figures every
        digit takes the widest advance, so a column's floor is set by its longest STRING and no
        longer by which digits are in it — and the direction inverted: `1` was the narrowest digit
        (5.281 px) and is now the widest (8.422 px), so the 1-heavy values a fast circuit produces
        were the CHEAP case before #196 and are the expensive one now. On GX010062 (2-digit corner
        speeds) the eight floors want 429 px; give `Entry` a third digit — any circuit quicker than
        Daytona MK — and they want 438; give apex, entry and exit all three and they want 456. The
        default quadrant hands this table 441 px at a 1280 px window, so the second of those three
        is the last one that fits, and the third scrolls. Case 2 in `header_floors` is what makes
        that legible rather than anonymous."""
        hdr = self.table.horizontalHeader()
        n = self.table.columnCount()
        cells = [self.table.sizeHintForColumn(c) if self.table.rowCount() else 0 for c in range(n)]
        natural = [max(hdr.sectionSizeHint(c), cells[c]) for c in range(n)]
        floors = [max(MIN_SECTION_PX, cells[c]) for c in range(n)]
        if natural:
            natural[0] = max(natural[0], CORNER_NAME_COL_PX)
        return natural, floors, [max(x, MAX_DATA_COL_PX) for x in natural]

    def _fit_columns(self):
        """Size the 8 corner columns to the panel — every column on screen at the default quadrant,
        every column sharing the width when the panel is maximized."""
        hdr = self.table.horizontalHeader()
        avail = self.table.viewport().width()
        if avail <= 0 or not self.table.columnCount():
            return
        natural, floors, caps = self._column_budget()
        # ...with every header's stem asked for rather than left to the rounding of the squeeze —
        # this is the table the two Δ columns live in. See header_floors.
        floors = header_floors(self.table, floors, natural, avail)
        for c, w in enumerate(fit_columns(natural, floors, caps, avail)):
            hdr.resizeSection(c, w)

    def eventFilter(self, obj, event):
        # See LapTable.eventFilter: this page lives in a tab stack, so the container's own
        # resizeEvent is not a reliable signal that the table finally has its real width — and the
        # same finalized-instance guard applies.
        table = getattr(self, "table", None)
        if table is not None and obj is table.viewport():
            if event.type() == QEvent.Resize:
                self._fit_columns()
            elif event.type() in (QEvent.HoverMove, QEvent.HoverEnter):
                self._set_hover_row(table.indexAt(event.position().toPoint()).row())
            elif event.type() == QEvent.HoverLeave:
                self._set_hover_row(-1)
        return super().eventFilter(obj, event)

    def _set_hover_row(self, row: int):
        """Fill the hovered row (L3-07). Qt's own :hover state on an item view is per-CELL, and a
        cell-wide fill would advertise the wrong target: any of the eight cells does the same one
        thing. Painted through the items' BackgroundRole, which clears back to the view's
        alternating colours — no per-row widgets, nothing for refresh() to unwind beyond the reset
        below (it rebuilds every item, so the old row's fill goes with it)."""
        if row == self._hover_row:
            return
        fill = QColor(theme.C.surface_hover)
        for r in (self._hover_row, row):
            for c in range(self.table.columnCount()):
                item = self.table.item(r, c) if r >= 0 else None
                if item is not None:
                    item.setData(Qt.BackgroundRole, fill if r == row else None)
        self._hover_row = row

    def _reference_label(self) -> str | None:
        """The active cross-recording reference's source label, or None when the Δ baseline is this
        session's own best lap. getattr-guarded for the lighter test doubles."""
        has_reference = getattr(self.session, "has_reference", None)
        if not (callable(has_reference) and has_reference()):
            return None
        label = getattr(self.session, "reference_label", None)
        return (label() if callable(label) else None) or "reference recording"

    def _apply_corner_tips(self):
        """(Re)apply the baseline- and unit-dependent chrome: the Δ column's HEADER, the per-column
        header tooltips AND the unit caption above the grid. Called from set_speed_unit, from
        refresh() (the reference can change under a live table), and, for the constructor seam that
        writes `_speed_unit` directly, from central_view. setText on the existing header item, never
        setHorizontalHeaderLabels — the latter replaces the items and drops the tooltips below."""
        ref_label = self._reference_label()
        self.table.horizontalHeaderItem(CORNER_DELTA_COL).setText(
            CORNER_DELTA_REF_HEADER if ref_label else CORNER_COLUMNS[CORNER_DELTA_COL])
        for c, tip in enumerate(_corner_col_tips(self._speed_unit, ref_label)):
            if tip:
                self.table.horizontalHeaderItem(c).setToolTip(tip)
        self.unit_note.setText(_corner_unit_caption(self._speed_unit))

    def set_speed_unit(self, unit: str):
        """Switch the corner speed display unit live: re-tooltip + re-fill the speed cells. No-op
        if unchanged."""
        unit = units.normalize_unit(unit)
        if unit == self._speed_unit:
            return
        self._speed_unit = unit
        self._apply_corner_tips()
        self.refresh()

    def set_lap(self, lap_id: int | None):
        """Show the corners of `lap_id` (None clears). No-op when unchanged — called per
        selection change AND from the auto-follow edge, so it must be cheap when idle."""
        if lap_id == self._lap_id:
            return
        self._lap_id = lap_id
        self.refresh()

    def _has_selectable_laps(self) -> bool:
        """Whether this recording has ANY lap a user could select. getattr-guarded so the lighter
        test doubles (which expose no valid_lap_ids) keep their "nothing selected yet" wording."""
        valid = getattr(self.session, "valid_lap_ids", None)
        return bool(valid()) if callable(valid) else True

    def _shows_the_baseline(self, stats: list) -> bool:
        """True when the shown lap IS the Δ baseline, so every delta in `stats` is a self-zero
        rather than a measurement.

        Both halves of that sentence are checked. The lap rule mirrors corner_model's baseline
        choice and nothing else: the CROSS-RECORDING reference lap when one is loaded, else the
        session best. The exact-zero test is `ref=None`'s own signature
        (`corners.lap_corner_stats`: "None for the reference lap itself -> deltas 0"), so a caller
        that hands us a real measurement always keeps it. Both are getattr-guarded for the lighter
        test doubles.

        QA-W2R-04: this used to return False the moment `has_reference()` was true, on the stated
        assumption that a reference is always a DIFFERENT recording — "then no local lap is ever
        compared with itself". That is an assumption, not a guard, and a reference loaded from this
        session's own footage falsified it: the dashes and the caption switched off and twelve rows
        of "+0.00" rendered as real numbers. So ask the session whether its reference is its own
        recording (Session.reference_is_own_recording) instead of assuming it is not."""
        if self._lap_id is None or not stats:
            return False
        if not all(st.delta == 0.0 and st.apex_speed_delta == 0.0 for st in stats):
            return False
        has_reference = getattr(self.session, "has_reference", None)
        if callable(has_reference) and has_reference():
            return self._reference_lap_is_this_lap()
        best_lap_id = getattr(self.session, "best_lap_id", None)
        return callable(best_lap_id) and self._lap_id == best_lap_id()

    def _reference_lap_is_this_lap(self) -> bool:
        """True when the active cross-recording reference is a lap of THIS recording and it is the
        lap on screen — i.e. the reference baseline is this very lap. False (the shipped state) for
        a reference from another recording, so nothing here is dashed."""
        own = getattr(self.session, "reference_is_own_recording", None)
        if not (callable(own) and own()):
            return False
        ref_lap_id = getattr(self.session, "reference_lap_id", None)
        return callable(ref_lap_id) and ref_lap_id() == self._lap_id

    def _unmatched_tip(self, col: int, label: str, counted: bool, edges: list) -> str:
        """Why this cell is not counted, or "" when it is. An Entry/Exit cell answers for its own
        edge (falling back to the corner's verdict when the session reports no edges); every other
        numeric cell is measured over the window and answers for the corner."""
        if col in _CORNER_EDGE_COLS:
            offset, word = _CORNER_EDGE_COLS[col]
            ok = bool(edges[offset]) if len(edges) == 2 else counted
            return "" if ok else UNMATCHED_EDGE_TIP.format(
                label=label, edge=word, unit=units.speed_label(self._speed_unit))
        return "" if counted else UNMATCHED_CORNER_TIP.format(label=label)

    def refresh(self):
        """Rebuild the rows from the session's corner model (e.g. after a timing-line edit
        re-segmented the laps and the corner set/stats were recomputed)."""
        # Range-guard the lap id: a re-segmentation can shrink the lap count while this view
        # still holds the previous selection (app re-selects right after; until then, empty).
        ok = self._lap_id is not None and 0 <= self._lap_id < self.session.lap_count()
        stats = self.session.corners.lap_corner_stats(self._lap_id) if ok else []
        # Name the Δ baseline on the column header itself: "Δbest" is false while a cross-recording
        # reference is the baseline (QA-W2R-03). Re-applied every refresh because a reference can be
        # loaded or cleared under a live table, and it re-tooltips with it so the header's
        # abbreviation always has the recording behind it.
        self._apply_corner_tips()
        # Every Δ on the baseline lap is a self-zero (see SELF_DELTA) — dash the two Δ columns and
        # caption which lap they would have compared against.
        baseline = self._shows_the_baseline(stats)
        self.baseline_note.setVisible(baseline)
        if baseline:
            self_ref = self._reference_lap_is_this_lap()
            # On an auto-fitted start/finish line the Laps grid names no best lap (no ★, no green)
            # and the exports name it by its time, never its number (`export_data.best_lap_cue`):
            # this caption keeps saying which lap the Δ is against, in the exports' words, and its
            # hover carries the grid's provisional line.
            provisional = not self_ref and not getattr(self.session, "timing_verified", True)
            self.baseline_note.setText(
                f"Lap {lap_label(self._lap_id)} is the reference lap — Δ is against itself."
                if self_ref else
                f"The best lap, {fmt_time(self.session.lap_time(self._lap_id))}, is this lap — "
                "Δ is against itself."
                if provisional else
                f"Lap {lap_label(self._lap_id)} is the session best — Δ is against itself.")
            self.baseline_note.setToolTip(
                SELF_REFERENCE_TOOLTIP if self_ref else
                f"{SELF_DELTA_TOOLTIP}\n\n{PROVISIONAL_TOOLTIP}" if provisional else
                SELF_DELTA_TOOLTIP)
        # Empty state: name the reason — a bare grid reads as broken. THREE cases, because "nothing
        # is selected" and "there is nothing selectable" are different recordings: on a session with
        # no valid lap at all, "Select a lap" is an instruction that cannot be followed (L3-08), so
        # that case borrows the Laps grid's own wording + reason. The table hides so the message
        # owns the pane.
        self.table.setVisible(bool(stats))
        # The unit caption belongs to the GRID: no grid, nothing to caption — the placeholder owns
        # the pane. (The rows are about to be rebuilt, so any hovered row's fill goes with them.)
        self.unit_note.setVisible(bool(stats))
        self._hover_row = -1
        self.empty.setVisible(not stats)
        if not stats:
            # WHAT HAPPENED in the title, WHY + WHAT NEXT in the body — the same split the Laps
            # grid, the charts panel, the map and the Library dialog now make, so the three cases
            # differ in their words and in nothing else.
            self.empty.set_state(*(
                (NO_LAPS_HEADLINE, data_quality.no_laps_body_for(self.session))
                if not self._has_selectable_laps() else
                ("No lap selected.",
                 "Pick a lap in the Laps tab to see its corner times, apex speeds and grip.")
                if not ok else
                ("No corners detected yet.",
                 "Corner analysis needs a few clean laps of track shape for this session.")))
        corner_list = self.session.corners.corner_list() if stats else []
        bests = self.session.corners.corner_session_bests() if stats else []
        # Which of this lap's corners, and corner edges, were matched on track
        # (UNMATCHED_CORNER_TIP / UNMATCHED_EDGE_TIP). getattr-guarded for the lighter test
        # doubles: without them every corner counts, as before.
        resolved_fn = getattr(self.session.corners, "lap_corner_resolved", None)
        resolved = resolved_fn(self._lap_id) if (stats and callable(resolved_fn)) else []
        edges_fn = getattr(self.session.corners, "lap_edge_resolved", None)
        edges = edges_fn(self._lap_id) if (stats and callable(edges_fn)) else []
        # Per-corner grip utilisation (%); [] when there's no g signal → the column shows a dash.
        grip = self.session.driving.lap_corner_grip(self._lap_id) if stats else []
        # The Δ column's level step: wider against another recording's lap (Δref).
        step = stats_service.corner_delta_step(reference_from_another_recording(self.session))
        # A ⚠ lap's corner gaps are no gain or loss, as its clip's corner cards burn them
        # (`data_quality.gap_is_neutral`): the time Δ, and the apex-speed Δ too — a gap of the same
        # untrusted lap (a dropout through a corner reconstructs exactly that apex).
        flagged = bool(stats) and data_quality.gap_is_neutral(
            self._lap_id, data_quality.not_counted_ids(self.session))
        self.table.setRowCount(len(stats))
        self._cids = [c.cid for c in corner_list]  # row -> cid for the map-ring click (B4)
        for r, st in enumerate(stats):
            c = corner_list[r]
            grip_pct = f"{grip[r] * 100:.0f}" if r < len(grip) else "–"
            # Speeds convert km/h → the display unit at the cell boundary (identity for km/h);
            # apex Δ is a speed difference so it scales by the same factor. Δ COLOURS keep the raw
            # km/h delta (sign/magnitude threshold is unit-agnostic — a factor never flips it).
            u = self._speed_unit
            conv = units.convert_speed
            cells: list[tuple[str, str | None]] = [
                (c.label, None),
                # PRINT_DECIMALS: `is_best` below decides this cell's ★ at exactly this
                # resolution, so the printed time and the mark cannot disagree.
                (f"{st.time:.{PRINT_DECIMALS}f}", None),
                ((SELF_DELTA, theme.PROVISIONAL_COLOR) if baseline else
                 (fmt_signed(st.delta, 2),
                  None if flagged else corner_delta_colour(st.delta, step))),
                (f"{conv(st.apex_speed, u):.{SPEED_DECIMALS}f}", None),
                # Apex-speed Δ: FASTER through the corner is better (green), coloured only at
                # or past the speed-gap step, on the printed figure (`apex_delta_colour`).
                ((SELF_DELTA, theme.PROVISIONAL_COLOR) if baseline else
                 (fmt_signed(conv(st.apex_speed_delta, u), SPEED_DECIMALS),
                  None if flagged else apex_delta_colour(st.apex_speed_delta, u))),
                (f"{conv(st.entry_speed, u):.{SPEED_DECIMALS}f}", None),
                (f"{conv(st.exit_speed, u):.{SPEED_DECIMALS}f}", None),
                (grip_pct, None),
            ]
            # Same tie rule as the split ★ and the Stats grid (`_signal.is_best_at_print`): this
            # cell prints two decimals, so a corner time that READS as the session best wears the
            # mark. It used to compare the raw doubles — on D24 0062, C1's best is 2.7478 and laps
            # 34, 42 and 51 all print 2.75, and only lap 34 was starred. The Corners page shows one
            # lap at a time, so that contradiction was served to the reader lap by lap.
            #
            # C4: and only a corner MATCHED on track can wear it. `bests` already counts matched
            # cells only, so without this an interpolated time quicker than that best would read
            # as the best at print — the error a minimum over interpolated windows selects for.
            counted = r >= len(resolved) or bool(resolved[r])
            is_best = (counted and bool(bests) and r < len(bests)
                       and is_best_at_print(st.time, bests[r]))
            for col, (text, colour) in enumerate(cells):
                # session-best corner time also carries the ★ non-colour mark (matches the lap
                # table's session-best split cells) so "this is the best" reads without the hue.
                if col == 1 and is_best:
                    text = text + BEST_SECTOR_MARK
                item = QTableWidgetItem(text)
                item.setFlags(item.flags() & ~Qt.ItemIsEditable)
                # Column 0 is the corner IDENTITY: the label plus its turn sense, the latter in the
                # cell's icon slot rather than appended to the text (see set_corner_direction).
                if col == 0:
                    set_corner_direction(item, c.direction)
                unmatched = ""
                if col >= NUMERIC_COL_START:
                    item.setTextAlignment(Qt.AlignRight | Qt.AlignVCenter)
                    item.setFont(self._num_font)
                    unmatched = self._unmatched_tip(col, c.label, counted, edges[2 * r:2 * r + 2])
                # session-best corner time: palette best-sector colour + bold, outranks the Δ colour
                if col == 1 and is_best:
                    item.setForeground(QColor(theme.best_sector_colour()))
                    font = item.font()
                    font.setBold(True)
                    item.setFont(font)
                    item.setToolTip(BEST_CORNER_TIP)   # the ★'s legend, on the ★ (IA-07)
                elif unmatched:
                    # Read off an interpolated window or edge: the Δ hues go with it.
                    item.setForeground(PROVISIONAL_COLOR)
                    theme.apply_provisional_style(item)
                    item.setToolTip(unmatched)
                elif colour:
                    item.setForeground(QColor(colour))
                    # A Δ past its step is also bold, so the hue is never its only cue — set
                    # here, with the hue, so a muted (unmatched) cell loses both together.
                    if col in CORNER_GAP_COLS and not baseline:
                        mark_gap_past_step(item)
                else:
                    item.setForeground(BASE_COLOR)
                self.table.setItem(r, col, item)
        # Fit once the rows are in — the column widths depend on the values just written.
        self._fit_columns()


# ------------------------------------------------------------------ the Corners tab's two views
# The Corners tab answers two questions: "how did THIS lap take each corner?" (CornerTable, the
# "Lap N" view) and "where was I quickest through each corner, and show me" (QuickestPassTable).
# CornersPage puts them behind one pair of buttons, remembered in prefs.CORNERS_VIEW.
#
# A QUICKEST PASS IS USUALLY A TIE (refused-2026-09 §32): on the demo, six corners of seven have
# 6-11 passes within the 0.07 s timing step. So a row names the quickest lap and how many are
# level with it, never "the fastest", and activating the same row again plays the next level lap.
CORNERS_VIEW_LAP, CORNERS_VIEW_QUICKEST = prefs.CORNERS_VIEWS
QUICKEST_COLUMNS = ["Corner", "Quickest", "Lap", "Level with", "", "Every lap"]
QUICKEST_LEVEL_COL = 3
QUICKEST_PLAY_COL = 4
# The strip column (`_PassStripDelegate`): every counted lap's time through the corner. LOGICALLY
# last, so every other column keeps its index (the menus, ⌘K and the tests address cells by it);
# the header moves it between the words and ▶, so the words never move when it shows or hides.
#
# IT SHOWS ONLY WHERE THE WORDS KEEP THEIR ROOM. Measured on the demo at 1×, the docked panel gives
# "Level with" and the strip 275 px between them at a 1280×800 window and 292 px at 1440×900. The
# longest words a row prints there are a cycled row's, "playing lap 14 (2.68) · 11 of 11" (200 px
# measured as Qt paints them, with the cell's box), and 254 px once Loop adds " · looping". So the
# strip takes what is left after the longest words THIS session can print without Loop — 75 px at
# 1280×800, 92 px at 1440×900, STRIP_MAX_PX in a maximised panel — hides below STRIP_MIN_PX, and
# steps aside while Loop runs (the video is the subject then; the words widen into its place).
# A 60-lap session's wider digits need 214 px: hidden at 1280×800 docked, 78 px at 1440×900.
# Never a horizontal scrollbar, never an elided word.
QUICKEST_STRIP_COL = 5
STRIP_MIN_PX = 3 * theme.SPACE_XL   # 72: the demo's tightest band (C1, 0.07 of 0.44 s) still 8 px
STRIP_MAX_PX = 12 * theme.SPACE_L   # 192: wider adds no reading, only distance from the words
STRIP_ROLE = Qt.UserRole + 5        # (the row's stats.PassStrip, the lap wearing ★ or None)
STRIP_PLAYING_ROLE = Qt.UserRole + 6   # the lap the row's cycle names (ringed), or None
LOOPING_SUFFIX = " · looping"
QUICKEST_BTN = "Quickest passes"
QUICKEST_BTN_TIP = ("Your quickest pass through each corner (and each sector you drew on the map), "
                    "the lap it was on and the laps level with it. Click a row (or ↑/↓ and "
                    "Return) to play that pass; click it again for the next level lap.")
LAP_VIEW_TIP = "This lap's time, speeds and grip through each corner."
QUICKEST_NEEDS_LAPS = "Needs more laps"
QUICKEST_PLAY_TIP = "Play this pass, from just before the {what} to just after it (Return)"
# A sector row whose quickest lap's splits were timed as measured (stats.SPLIT_AS_MEASURED_NOTE).
QUICKEST_AS_MEASURED_TIP = ("Its quickest pass, lap {lap}, was timed as measured: this lap ran too "
                            "far off the session's line to take its receiver drift off.")
QUICKEST_STAR_TIP = ("★ Quickest by more than {step_name}: no other lap took this {what} within "
                     "{step:.2f} s of it.")
QUICKEST_COL_TIPS = [
    "Detected corner in track order, with an arrow for its direction.",
    "Your quickest time through the corner (seconds), over the passes matched on track at both "
    "edges: the same figure as Best on the Stats page's CORNERS table.",
    "The lap that quickest pass was on.",
    "How many other laps took the corner level with it (within the timing step). Hover a cell "
    "for the laps.",
    "Play the pass.",
    "Every counted lap's time through the corner, one dot each, quickest at the left. The shaded "
    "band is the timing step from the quickest: the dots inside it are level with it. Dashed: the "
    "corner's typical pass. Each row has its own scale, so a wide band is a tight corner. Hover a "
    "dot for its lap.",
]
# ...and what the first two headers add while sector rows are listed.
QUICKEST_SECTOR_COL_TIPS = {
    0: " Then your own sectors, S1, S2…, between the sector lines you drew.",
    1: " For a sector: its quickest split, the same figure as the Stats page's SPLITS best.",
    QUICKEST_LEVEL_COL: " For a sector: within the step for sector splits, the legend's sectors "
                        "figure.",
    QUICKEST_STRIP_COL: " For a sector the band is the step for sector splits.",
}
# What a row's level step is called: a corner's is the timing step (the legend's first figure), a
# sector's is wider (SECTOR_LEVEL_NOTE_TIP) and is never called the timing step beside it.
CORNER_STEP_NAME = "the timing step"
SECTOR_STEP_NAME = "the step for sector splits"
LEVEL_NOTE_TIP = ("Two passes closer than this are level: the timing cannot tell them apart. "
                  f"{stats_service.STEP_COVERS_PASS}")
# A split is timed at two sector lines and carries more GPS noise than a lap time (docs/ACCURACY.md):
# its step is wider (stats.SECTOR_LEVEL_S, set by the noisiest line placement measured), and on the
# sessions it was measured on most sectors are a tie, which the legend says rather than leaving a
# row of "N more laps" unexplained.
SECTOR_LEVEL_NOTE_TIP = ("A sector split carries more GPS noise than a corner time: σ about "
                         "{mid:.2f} s with lines mid-straight, up to {sigma:.2f} s at slow corners "
                         "(docs/ACCURACY.md). Two splits closer than {step:.2f} s read level. "
                         "{covers}")


def level_note(level_s: float, sector_s: float | None = None) -> str:
    """The view's one-line legend for "level" (and the sectors' wider step, when listed)."""
    note = f"Level = within {level_s:.2f} s"
    return note if sector_s is None else f"{note} · sectors {sector_s:.2f} s"


def stretch_noun(qp) -> str:
    """"sector" for a sector row (stats.sector_key), else "corner"."""
    return "corner" if stats_service.sector_col(qp.cid) is None else "sector"


def step_name(qp) -> str:
    """What row `qp`'s level step is called in its hovers (CORNER_STEP_NAME / SECTOR_STEP_NAME)."""
    return SECTOR_STEP_NAME if stretch_noun(qp) == "sector" else CORNER_STEP_NAME


def not_counted_tip(session, left, sectors: bool) -> str:
    """The "N laps not counted" hover: each lap in `left` under its OWN reason — ⊘ excluded
    (`excluded_lap_ids`), its ⚠ kind's words (`data_quality.lap_warning_kinds`: a GPS dropout,
    left the line, timed across a missing chapter), else a corner edge not matched on track (or,
    with `sectors`, a sector split missing). A list of every possible reason sent a reader hunting for a cut lap
    under "GPS dropout" (release QA, wave 21)."""
    excluded = set(getattr(session, "excluded_lap_ids", list)() or ())
    kinds = data_quality.lap_warning_kinds(session)
    rest = ("a corner edge not matched on track or a sector split missing" if sectors else
            "a corner edge not matched on track")
    groups: dict[str, list[int]] = {}
    for i in left:
        why = (f"{EXCLUDED_MARK} excluded" if i in excluded else
               f"{DROPOUT_MARK} {data_quality.WARN_REASON[kinds[i]]}" if i in kinds else rest)
        groups.setdefault(why, []).append(i)
    parts = "; ".join(f"{'lap' if len(ids) == 1 else 'laps'} {', '.join(map(lap_label, ids))} "
                      f"({why})" for why, ids in groups.items())
    where = (" or sector" if sectors else "", "CORNERS BY LAP and SPLITS" if sectors
             else "CORNERS BY LAP")
    return (f"Not counted at one corner{where[0]} or more: {parts} — as in the Stats page's "
            f"{where[1]}.")


def quickest_level_text(qp) -> str:
    """The "Level with" cell for a `stats.QuickestPass`."""
    if qp.lap_id is None:
        return "not timed"
    if qp.level_laps:
        return plural(len(qp.level_laps), "more lap")
    if qp.next_gap_s is None:
        return "no other lap counted"
    return f"none · next +{qp.next_gap_s:.3f}"


def quickest_level_tip(qp, level_s: float) -> str:
    """The "Level with" cell's hover: the level laps themselves, quickest first."""
    if qp.lap_id is None:
        if stretch_noun(qp) == "sector":
            return "No lap's split through this sector is counted, so there is no time to name."
        return ("No lap's pass through this corner was matched on track at both its entry and "
                "exit, so there is no time to name.")
    if not qp.level_laps:
        if qp.next_gap_s is None:
            return f"Only this lap's pass through the {stretch_noun(qp)} is counted."
        return (f"No other lap is within {level_s:.2f} s here: the next quickest is "
                f"{qp.next_gap_s:.3f} s slower.")
    laps = ", ".join(lap_label(lap) for lap in qp.level_laps)
    return (f"Level with lap {lap_label(qp.lap_id)} (within {level_s:.2f} s, {step_name(qp)}), "
            f"quickest first: {'lap' if len(qp.level_laps) == 1 else 'laps'} {laps}. Which of "
            "them comes out on top is down to timing noise. Click the row again to play the next.")


def quickest_no_star_tip(qp, level_s: float) -> str:
    """The Quickest cell's hover on a tie: why it wears no star. The Lap view's star means
    something else (that lap's time prints as the quickest), so the difference is said here."""
    n = len(qp.level_laps)
    if n == 0:   # clear of the step, not of the step plus the quickest pass's luck (`qp.alone`)
        # The bound and the luck to the millisecond, as the gap beside them prints.
        passes = plural(qp.n_counted, "pass", "passes")
        bound = stats_service.with_luck(level_s, qp.luck_s)
        return (f"The next quickest is {qp.next_gap_s:.3f} s slower, within {bound:.3f} s: with "
                f"{passes}, the quickest's gap to the next is expected to read about "
                f"{qp.luck_s:.3f} s larger than it truly is, by luck alone, so no ★.")
    return (f"{plural(n, 'more lap')} {'is' if n == 1 else 'are'} level within {level_s:.2f} s, "
            "so no ★: here it marks a quickest pass no other lap matches.")


def quickest_wants_no_star_tip(qp) -> bool:
    """A named quickest that wears no ★ for a reason the row can say: laps level with it, or a gap
    to the next that the quickest of this many passes could read by luck alone."""
    return qp.lap_id is not None and qp.next_gap_s is not None and not qp.alone


def quickest_status(label: str, qp, k: int) -> str:
    """The status line for playing pass `k` of `qp.play_order()` through corner `label`."""
    order = qp.play_order()
    lap = f"{lap_label(order[k])} ({qp.pass_time(k):.{PRINT_DECIMALS}f})"
    if len(order) == 1:
        clear = "" if qp.next_gap_s is None else f", {qp.next_gap_s:.3f} s clear of the next"
        return f"Playing lap {lap} through {label}: your quickest pass here{clear}"
    if k == 0:
        more = len(order) - 1
        verb = "is" if more == 1 else "are"
        return (f"Playing lap {lap} through {label} — {plural(more, 'more lap')} {verb} level "
                f"here: click {label} again for the next")
    again = "to start over" if k == len(order) - 1 else "for the next"
    return (f"Playing lap {lap} through {label}, level pass {k + 1} of {len(order)}: "
            f"click {label} again {again}")


def quickest_cycle_text(qp, k: int | None, running: bool, looping: bool,
                        with_time: bool = True) -> str:
    """The "Level with" cell: its count, or — for the row last played (`k`, its place in
    `qp.play_order()`) — which level lap that is, "playing" while its clip runs. `with_time` False
    leaves out that lap's own time (a sector row too narrow for it: the status line names it)."""
    text = quickest_level_text(qp)
    if k is not None and qp.level_laps:
        order = qp.play_order()
        took = f"({qp.pass_time(k):.{PRINT_DECIMALS}f}) " if with_time else ""
        text = (f"{'playing ' if running else ''}lap {lap_label(order[k])} "
                f"{took}· {k + 1} of {len(order)}")
    if k is not None and looping:
        text += LOOPING_SUFFIX
    return text


def strip_words(label: str, qp, strip, level_s: float, piled: int = 0) -> str:
    """The strip cell's words (its hover and accessible text): what the dots say. `piled`: marks
    the cell is too narrow to give a place of their own (see strip_geometry), said in words."""
    n = len(strip.marks)
    level = sum(1 for m in strip.marks if m.level)
    words = f"{plural(n, 'counted lap')} through {label}: "
    if level > 1:
        words += f"{level} level with the quickest (within {level_s:.2f} s)"
    elif qp.next_gap_s is not None:
        words += f"the quickest alone, the next {qp.next_gap_s:.3f} s slower"
    else:
        words += "only one"
    if qp.typical_s is not None:
        words += f"; typical {qp.typical_s:.{PRINT_DECIMALS}f}"
    off = sum(1 for m in strip.marks if m.behind)
    if off:
        words += f"; {plural(off, 'lap')} ▼ far slower, off the scale at the right"
    if piled:
        words += (f"; {plural(piled, 'lap')} drawn on top of another dot here: hover a pile "
                  "for its laps")
    return words + "."


def strip_mark_tip(mark, qp, pile=(), level_s: float = PB_PRECISION_S) -> str:
    """A hovered dot: its lap and its own time, what it is on the strip, and the other laps drawn
    in the same place (`pile`, when the cell is too narrow to part them). "The quickest" only for
    a lone one: on a tie the timing cannot tell which pass is quicker, so each is "level" — and
    each mark says what is true of IT: the lap the Quickest column names says so and how many
    more are level, every other level lap is level with that one (within `level_s`)."""
    named = mark.lap_id == qp.lap_id
    if named and qp.alone:
        what = "the quickest"
    elif mark.behind:
        what = "▼ off the scale"
    elif named and mark.level:
        what = "the lap the Quickest column names"
        if qp.level_laps:
            what += f"; {len(qp.level_laps)} more {'is' if len(qp.level_laps) == 1 else 'are'} level"
    elif mark.level:
        what = f"level with lap {lap_label(qp.lap_id)} (within {level_s:.2f} s)"
    else:
        what = "slower than the band"
    tip = f"Lap {lap_label(mark.lap_id)}: {mark.time_s:.{PRINT_DECIMALS}f} · {what}"
    if pile:
        tip += (f"\n{plural(len(pile) + 1, 'lap')} here: "
                + ", ".join(lap_label(lap) for lap in (mark.lap_id, *pile)))
    return tip


STRIP_DOT_R = 2.0                    # a mark's radius at 1× (4 px dots: 14 laps in 60 px stay apart)
STRIP_PILE_R = 1.5                   # ...and when a pile overflows STRIP_STACK at STRIP_DOT_R
STRIP_RING_PX = 1.5                  # the ring round the lap the row's cycle names
STRIP_STAR_SCALE = 1.5               # the lone ★ quickest's dot: 4 px of purple read as grey at 1×
# Where a dot that would cover another goes, in that order, one dot's width apart: five places at
# STRIP_DOT_R fit a 28 px row with the ring; a pile that overflows them (a 60-lap session's tight
# corner) gets STRIP_PILE_STACK's nine at STRIP_PILE_R. Only past that are dots drawn on top of
# each other, and the cell's words and hover then say how many laps sit there.
STRIP_STACK = (0, -1, 1, -2, 2)
STRIP_PILE_STACK = (0, -1, 1, -2, 2, -3, 3, -4, 4)
# The band is a quiet ground under the dots, well under the lap bar's LAP_BAR_ALPHA: at that alpha
# the level dots (C.text) lost their edge against it; on the selection fill it still shows.
STRIP_BAND_ALPHA = 64


@dataclass(frozen=True)
class StripLayout:
    """`strip_geometry`'s result: the level band, the typical's x (None without one), (mark,
    centre) per mark in lap order, the dot radius used, and `piles` — for each mark drawn on top of
    another, the laps under it (empty when every mark has a place of its own)."""

    band: QRectF
    typical: float | None
    marks: list
    r: float
    piles: dict

    @property
    def piled(self) -> int:
        return len(self.piles)

    def pile_at(self, centre: QPointF, lap_id: int) -> tuple[int, ...]:
        """The OTHER laps drawn within one dot of `centre` (a hover on a pile names them all)."""
        return tuple(m.lap_id for m, c in self.marks if m.lap_id != lap_id
                     and math.hypot(c.x() - centre.x(), c.y() - centre.y()) < 2 * self.r - 1e-9)


def strip_geometry(strip, rect: QRectF) -> StripLayout:
    """Where `_PassStripDelegate` puts a row's strip inside cell `rect`. The scale runs over the
    cell less its padding and one ringed dot at each end, and less a gutter at the right when the
    row has a ▼ to put there, so the ▼ never sits on the slowest dot. A pass that is NOT level
    (the row's `is_level` rule, never the pixel) is pushed clear of the band — at most one dot's
    radius, the millisecond the rule rounds — so no position contradicts the rule. Dots that would
    cover each other stack above and below the line, in time order (see STRIP_STACK)."""
    pad = theme.SPACE_XS + STRIP_DOT_R + STRIP_RING_PX
    gutter = 2 * STRIP_DOT_R + theme.SPACE_XS if any(m.behind for m in strip.marks) else 0.0
    left, width = rect.left() + pad, max(rect.width() - 2 * pad - gutter, 1.0)
    inset = theme.SPACE_XS
    band = QRectF(left, rect.top() + inset, strip.band_x * width, rect.height() - 2 * inset)
    typical = None if strip.typical_x is None else left + strip.typical_x * width
    mid = rect.center().y()
    order = sorted(range(len(strip.marks)), key=lambda j: (strip.marks[j].x, j))
    layout = None
    for r, stack in ((STRIP_DOT_R, STRIP_STACK), (STRIP_PILE_R, STRIP_PILE_STACK)):
        centres: dict[int, QPointF] = {}
        piles: dict[int, tuple[int, ...]] = {}
        # The dots placed so far, sorted on x, so a candidate place is tested only against those
        # within reach on x: a dot nearer than 2r is within 2r on x, so the nearest one is always
        # in the window whenever it decides anything (it is < 2r away), and the result is the
        # same as against every dot — at 70 laps it was ~480,000 distances per refresh.
        xs: list[float] = []
        placed: list[tuple[float, float]] = []
        reach = 2 * r + 1.0   # a pixel beyond 2r: no rounding at the window's edge can matter
        for i in order:
            m = strip.marks[i]
            if m.behind:
                x = left + width + gutter
            else:
                x = left + m.x * width
                if not m.level:
                    x = max(x, band.right() + r)
            near = placed[bisect.bisect_left(xs, x - reach):bisect.bisect_right(xs, x + reach)]

            def clear(lv, x=x, r=r, near=near):
                y = mid + lv * 2 * r
                return min((math.hypot(cx - x, cy - y) for cx, cy in near), default=math.inf)
            lv = next((lv for lv in stack if clear(lv) >= 2 * r - 1e-9), None)
            if lv is None:
                lv = max(stack, key=clear)
                piles[i] = ()
            centres[i] = QPointF(x, mid + lv * 2 * r)
            at = bisect.bisect_right(xs, x)
            xs.insert(at, x)
            placed.insert(at, (centres[i].x(), centres[i].y()))
        layout = StripLayout(band, typical, [(m, centres[i]) for i, m in enumerate(strip.marks)],
                             r, piles)
        if not piles:
            break
    assert layout is not None
    return StripLayout(layout.band, layout.typical, layout.marks, layout.r,
                       {strip.marks[i].lap_id: layout.pile_at(c, strip.marks[i].lap_id)
                        for i, c in ((i, layout.marks[i][1]) for i in layout.piles)})


GROUP_ROW_ROLE = Qt.UserRole + 7   # True on the first sector row: the rule above it is painted


def paint_group_rule(painter, option, index) -> None:
    """A hairline along the top of the first SECTOR row (GROUP_ROW_ROLE), so S1…Sn read as their
    own group under the corners. Painted, not a header row: every row stays one pass, so the
    row-indexed paths (menus, the walk, ⌘K, `row_of`) are untouched."""
    if not index.siblingAtColumn(0).data(GROUP_ROW_ROLE):
        return
    painter.save()
    painter.setPen(QPen(QColor(theme.C.border_strong), theme.BORDER_PX))
    y = option.rect.top() + theme.BORDER_PX / 2
    painter.drawLine(QLineF(option.rect.left(), y, option.rect.right() + 1, y))
    painter.restore()


class _GroupRuleDelegate(QStyledItemDelegate):
    """The table's plain cells: Qt's own paint, then the sector group's rule (paint_group_rule)."""

    def paint(self, painter, option, index):
        super().paint(painter, option, index)
        paint_group_rule(painter, option, index)

    def updateEditorGeometry(self, editor, option, index):
        # The ▶ at its cell's own top-left, not at the text rect (the cell padding put it 8 px right
        # and 4 px low, flush with the edge): its column's spare SPACE_S is then the lane at the
        # right edge where the table's overlaid scrollbar runs (QuickestPassTable._place_bar).
        editor.setGeometry(option.rect)


class _PassStripDelegate(QStyledItemDelegate):
    """Paints the Quickest passes strip (see QUICKEST_STRIP_COL / stats.pass_strip) and nothing
    else: installed on that one column, seven cells. Colours are resolved per paint through the
    palette accessors, so the colour-blind switch reaches it with no restyle step.

    WHAT EACH MARK IS. The band: the timing step from the quickest, at its true width on the row's
    own scale. A pass LEVEL with the quickest is a filled dot, and every one is drawn alike, the
    quickest among them: the timing cannot order them, so the strip does not either. A pass that
    is not level is a hollow ring, outside the band — shape and colour both, not a shade of grey
    alone. The quickest takes the purple only when it stands alone AND timing is verified, the ★'s
    own rule beside it. Dashed: the typical pass (the corner's median, Coaching's). A ▼ cell is a
    triangle in the gutter at the right edge, off the scale. The lap the row's cycle names wears
    the accent ring: "2 of 6" visible on the strip."""

    def __init__(self, parent):
        super().__init__(parent)
        self.paints = 0   # cells painted, for the repaint-cost test
        self.layouts = 0  # strip layouts computed (strip_geometry), for the layout-cache test
        # id(strip) -> (strip, {(w, h): its StripLayout in a cell at (0, 0)}). The strip is held so
        # its id cannot be reused while cached; a rebuild (QuickestPassTable.refresh: load,
        # re-segment, sector edit) makes new strips and `retain`s only theirs; a new size, a new key.
        self._layouts: dict[int, tuple[object, dict]] = {}

    def layout(self, strip, w: float, h: float) -> StripLayout:
        """`strip`'s layout in a `w`×`h` cell at (0, 0): computed once per strip and cell size,
        then reused by every paint, hover and the cell's words. It was recomputed on every paint
        of every cell — O(laps²): ~80 ms per repaint of the table at 70 laps, a splitter drag at
        ~5 fps — breaking the "each tick is a cheap lookup" invariant (studio/README.md)."""
        held = self._layouts.get(id(strip))
        if held is None or held[0] is not strip:
            held = self._layouts[id(strip)] = (strip, {})
        sizes = held[1]
        lay = sizes.get((w, h))
        if lay is None:
            if len(sizes) >= 4:   # a resize drag walks through widths: keep only the recent ones
                sizes.clear()
            lay = sizes[(w, h)] = strip_geometry(strip, QRectF(0, 0, w, h))
            self.layouts += 1
        return lay

    def retain(self, strips) -> None:
        """The rows were rebuilt: keep only the layouts of `strips`, the ones they show now (a
        resize while the rows were being replaced may have laid out a strip just dropped)."""
        held = {id(s): self._layouts.get(id(s)) for s in strips}
        self._layouts = {k: v for k, v in held.items() if v is not None}

    def initStyleOption(self, option, index):
        super().initStyleOption(option, index)
        option.text = ""

    def paint(self, painter, option, index):
        super().paint(painter, option, index)   # the row's band, selection and alternate fill
        paint_group_rule(painter, option, index)
        data = index.data(STRIP_ROLE)
        if not data:
            return
        self.paints += 1
        strip, star_lap = data
        playing = index.data(STRIP_PLAYING_ROLE)
        painter.save()
        painter.setClipRect(option.rect)
        painter.translate(QPointF(option.rect.topLeft()))   # the cached layout is cell-local
        w, h = option.rect.width(), option.rect.height()
        self.draw(painter, self.layout(strip, w, h), QRectF(0, 0, w, h), star_lap, playing)
        painter.restore()

    @staticmethod
    def draw(painter, lay: StripLayout, rect: QRectF, star_lap, playing) -> None:
        """Paint strip layout `lay`, laid out in `rect`, in `painter`'s coordinates."""
        painter.setRenderHint(QPainter.Antialiasing, True)
        fill = QColor(theme.C.text_dim)
        fill.setAlpha(STRIP_BAND_ALPHA)
        painter.fillRect(lay.band, fill)
        level_ink, other_ink = QColor(theme.C.text), QColor(theme.C.text_dim)
        best_ink, behind_ink = QColor(theme.best_sector_colour()), QColor(theme.behind_colour())
        ring_pen = QPen(other_ink, theme.BORDER_PX)
        r = lay.r
        for mark, c in lay.marks:
            if mark.behind:
                painter.setPen(Qt.NoPen)
                painter.setBrush(behind_ink)
                painter.drawPolygon(QPolygonF([QPointF(c.x() - r, c.y() - r - 0.5),
                                               QPointF(c.x() + r, c.y()),
                                               QPointF(c.x() - r, c.y() + r + 0.5)]))
            elif not mark.level:
                painter.setPen(ring_pen)
                painter.setBrush(Qt.NoBrush)
                painter.drawEllipse(c, r - theme.BORDER_PX / 2, r - theme.BORDER_PX / 2)
            else:
                star = mark.lap_id == star_lap   # alone in its band: nothing else to tell it from
                painter.setPen(Qt.NoPen)
                painter.setBrush(best_ink if star else level_ink)
                painter.drawEllipse(c, r * STRIP_STAR_SCALE if star else r,
                                    r * STRIP_STAR_SCALE if star else r)
        if lay.typical is not None:
            # Over the dots and taller than their stack: under them it hid behind the cluster it
            # sits in (the demo's C2, C4, C6).
            painter.setPen(QPen(QColor(theme.C.text_dim), theme.BORDER_PX, Qt.DashLine))
            painter.drawLine(QLineF(lay.typical, rect.top() + theme.SPACE_XXS, lay.typical,
                                    rect.bottom() - theme.SPACE_XXS))
        ringed = next((c for mark, c in lay.marks if mark.lap_id == playing), None)
        if ringed is not None:
            painter.setBrush(Qt.NoBrush)
            painter.setPen(QPen(QColor(theme.C.accent), STRIP_RING_PX))
            painter.drawEllipse(ringed, r + STRIP_RING_PX, r + STRIP_RING_PX)


class QuickestPassTable(QWidget):
    """The Corners tab's "Quickest passes" view: one row per corner — its quickest counted pass
    (`Session.quickest_passes`), the lap, how many laps are level with it, and ▶. Activating a row
    (click, ▶, or Return) emits `pass_requested(lap_id, cid, status)`; activating the SAME row
    again moves to the next level lap, wrapping. The ★ and purple go only on a quickest that stands
    clear of every other pass, and never while lap timing is provisional (the Laps table's rule).
    The row's Lap cell keeps naming the quickest lap, beside its time; the "Level with" cell of
    the row being cycled names the lap playing ("playing lap 9 · 2 of 6")."""

    pass_requested = Signal(int, int, str)

    def __init__(self, session: Session):
        super().__init__()
        self.session = session
        self.result = None          # the last stats.QuickestPasses (None: no grid)
        self.sectors = None         # ...and its sector rows (Session.quickest_sectors), below them
        self._labels: dict[int, str] = {}
        self._cycle: tuple[int, int] | None = None   # (cid, k) of the pass last played
        self._running = False   # that pass's clip is still playing (set_clip_running)
        self._looping = False   # ...and the video's Loop is replaying it (set_looping)
        self.not_counted = QLabel("")
        self.not_counted.setProperty("role", "BarLabel")
        self.not_counted.setContentsMargins(GRID_TEXT_INSET, theme.SPACE_XXS,
                                            GRID_TEXT_INSET, theme.SPACE_XXS)
        self.not_counted.setVisible(False)
        self.table = QTableWidget(0, len(QUICKEST_COLUMNS))
        self.table.setTabKeyNavigation(False)   # Tab leaves the grid (see LapTable): no cell trap
        self.table.setHorizontalHeaderLabels(QUICKEST_COLUMNS)
        for c, tip in enumerate(QUICKEST_COL_TIPS):
            self.table.horizontalHeaderItem(c).setToolTip(tip)
        align_headers_over_their_columns(self.table)
        # ...but "Level with" is words, left-aligned in its cells: its header sits over them.
        self.table.horizontalHeaderItem(QUICKEST_LEVEL_COL).setTextAlignment(
            Qt.AlignLeft | Qt.AlignVCenter)
        self.table.verticalHeader().setVisible(False)
        self.table.verticalHeader().setDefaultSectionSize(theme.GRID_ROW_H)
        self.table.setSelectionBehavior(QAbstractItemView.SelectRows)
        self.table.setSelectionMode(QAbstractItemView.SingleSelection)
        pass_step_arrows(self.table)   # ← / → step the video (widgets.pass_step_arrows)
        self.table.setEditTriggers(QAbstractItemView.NoEditTriggers)
        self.table.setIconSize(QSize(theme.ICON_PX, theme.ICON_PX))
        self.table.setAlternatingRowColors(True)
        self.table.viewport().setCursor(Qt.PointingHandCursor)
        hdr = self.table.horizontalHeader()
        hdr.setSectionsClickable(False)
        hdr.setTextElideMode(Qt.ElideRight)
        for c in range(len(QUICKEST_COLUMNS)):
            hdr.setSectionResizeMode(c, QHeaderView.ResizeToContents)
        hdr.setSectionResizeMode(QUICKEST_LEVEL_COL, QHeaderView.Stretch)
        hdr.setSectionResizeMode(QUICKEST_PLAY_COL, QHeaderView.Fixed)
        hdr.resizeSection(QUICKEST_PLAY_COL, theme.ICON_BTN.width() + theme.SPACE_S)
        # The strip: after the words, before ▶ (see QUICKEST_STRIP_COL), sized by `_fit_strip`.
        self.table.horizontalHeaderItem(QUICKEST_STRIP_COL).setTextAlignment(
            Qt.AlignLeft | Qt.AlignVCenter)
        hdr.setSectionResizeMode(QUICKEST_STRIP_COL, QHeaderView.Fixed)
        hdr.moveSection(hdr.visualIndex(QUICKEST_STRIP_COL), hdr.visualIndex(QUICKEST_PLAY_COL))
        self.table.setColumnHidden(QUICKEST_STRIP_COL, True)
        self.table.setItemDelegate(_GroupRuleDelegate(self.table))
        self.strip_delegate = _PassStripDelegate(self.table)
        self.table.setItemDelegateForColumn(QUICKEST_STRIP_COL, self.strip_delegate)
        self._level_need_px = 0   # the longest "Level with" text this session can print, boxed
        self.table.cellClicked.connect(self._on_cell_clicked)
        self.table.installEventFilter(self)
        self.table.viewport().installEventFilter(self)
        # The rows' scrollbar is OVERLAID on the ▶ column's right-edge lane instead of taking a
        # column of its own: a laid-out bar takes its 12 px from the viewport, and with sector rows
        # at 1280×800 docked that is the corners' Every lap strip (75 → 63 px, under STRIP_MIN_PX).
        # Hidden it was no answer either (0.18.0 QA: the last sector row cut, nothing saying there
        # was more). So the table's own bar stays off — it still scrolls by wheel, trackpad, ↑/↓
        # and a played row — and this one, in the theme's scrollbar look, mirrors it whenever
        # the rows overflow, and only then.
        self.table.setVerticalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
        own = self.table.verticalScrollBar()
        self.rows_bar = QScrollBar(Qt.Vertical, self.table)
        self.rows_bar.setVisible(False)
        own.rangeChanged.connect(self._sync_bar)
        own.valueChanged.connect(self.rows_bar.setValue)
        self.rows_bar.valueChanged.connect(own.setValue)
        self._num_font = theme.mono_font(theme.TABLE)
        self.empty = EmptyState("")
        self.empty.setVisible(False)
        lay = QVBoxLayout(self)
        lay.setContentsMargins(0, 0, 0, 0)
        lay.addWidget(self.not_counted)
        lay.addWidget(self.table)
        lay.addWidget(self.empty, 1)

    def eventFilter(self, obj, event):
        # Return / Enter plays the current row (↑/↓ move it: the table's own keys). Nothing else in
        # the window binds them (see widgets.ActionChip).
        table = getattr(self, "table", None)
        if (obj is table and event.type() == QEvent.KeyPress
                and event.key() in (Qt.Key_Return, Qt.Key_Enter)):
            self.activate(self.table.currentRow())
            return True
        if table is not None and obj is table.viewport():
            if event.type() == QEvent.Resize:
                self._fit_strip()
                self._place_bar()
            elif event.type() == QEvent.Move:
                self._place_bar()
            elif event.type() == QEvent.ToolTip and self._strip_tip(event):
                return True
        return super().eventFilter(obj, event)

    def _sync_bar(self, low: int, high: int) -> None:
        """The overlaid bar takes the table's own range and page, and shows only while there is
        more to reach."""
        own = self.table.verticalScrollBar()
        self.rows_bar.setRange(low, high)
        self.rows_bar.setValue(own.value())
        self._place_bar()
        self.rows_bar.setVisible(high > low)

    def _copy_steps(self) -> None:
        own = self.table.verticalScrollBar()
        self.rows_bar.setPageStep(own.pageStep())
        self.rows_bar.setSingleStep(own.singleStep())

    def _place_bar(self) -> None:
        """The bar over the viewport's right edge, beside the ▶ (at its cell's left, see
        _GroupRuleDelegate), on the table's frame: its track spans the ▶ column's spare SPACE_S
        and the frame, and its grip, inset SPACE_XXS, paints in that lane beside the buttons. The
        track's first SPACE_XXS would lie over each ▶'s last pixels and take their clicks, so the
        bar's mask leaves that inset out: a masked-out pixel passes its click to the ▶ under it,
        and the grip keeps its full theme width (the column, and so the strip, pays nothing)."""
        port = self.table.viewport().geometry()
        w = self.rows_bar.sizeHint().width()
        self.rows_bar.setGeometry(QRect(self.table.width() - w, port.top(), w, port.height()))
        self.rows_bar.setMask(QRegion(theme.SPACE_XXS, 0, w - theme.SPACE_XXS, port.height()))
        self.rows_bar.raise_()
        # The page step follows once the layout has settled: Qt sets the table's AFTER its range,
        # and a viewport resize reaches this filter before the table relays it out, so a copy made
        # here was one layout behind (7 rows for 10 after a rebuild, 12 for 8 after a resize).
        QTimer.singleShot(0, self, self._copy_steps)

    def _strip_tip(self, event) -> bool:
        """A hover on a strip names the lap and time of the dot nearest the pointer."""
        index = self.table.indexAt(event.pos())
        data = index.data(STRIP_ROLE) if index.column() == QUICKEST_STRIP_COL else None
        passes = self.passes()
        if not data or not 0 <= index.row() < len(passes):
            return False
        cell = self.table.visualRect(index)
        lay = self.strip_delegate.layout(data[0], cell.width(), cell.height())
        p = QPointF(event.pos() - cell.topLeft())   # the layout is cell-local
        mark, c = min(lay.marks, key=lambda mc: (mc[1] - p).manhattanLength())
        qp = passes[index.row()]
        tip = strip_mark_tip(mark, qp, lay.pile_at(c, mark.lap_id), self.row_level_s(qp))
        QToolTip.showText(event.globalPos(), f"{tip}\n{index.data(Qt.ToolTipRole)}",
                          self.table.viewport())
        return True

    def _fit_strip(self) -> None:
        """Show the strip column only with room for it once the "Level with" words have theirs,
        and not while Loop runs (see QUICKEST_STRIP_COL), at most STRIP_MAX_PX; the words' column
        takes the rest."""
        t = self.table
        others = sum(t.columnWidth(c) for c in range(QUICKEST_LEVEL_COL)) + \
            t.columnWidth(QUICKEST_PLAY_COL)
        room = t.viewport().width() - others - self._level_need_px
        show = t.rowCount() > 0 and room >= STRIP_MIN_PX and not self._looping
        if show:
            t.horizontalHeader().resizeSection(QUICKEST_STRIP_COL, min(room, STRIP_MAX_PX))
            self._strip_words_at_width()
        if t.isColumnHidden(QUICKEST_STRIP_COL) == show:
            t.setColumnHidden(QUICKEST_STRIP_COL, not show)

    def _strip_words_at_width(self) -> None:
        """Each strip's words at the width it now has: a pile too dense to part is said in them
        (strip_geometry). Written only when they change: a write is a repaint."""
        t = self.table
        w = t.columnWidth(QUICKEST_STRIP_COL)
        for r, qp in enumerate(self.passes()):
            item = t.item(r, QUICKEST_STRIP_COL)
            data = item.data(STRIP_ROLE) if item is not None else None
            if not data:
                continue
            words = strip_words(self.corner_label(qp.cid), qp, data[0], self.row_level_s(qp),
                                self.strip_delegate.layout(data[0], w, theme.GRID_ROW_H).piled)
            if item.toolTip() != words:
                item.setToolTip(words)
                item.setData(Qt.AccessibleTextRole, words)

    def _measure_level_need(self) -> int:
        """The widest "Level with" cell this session can print beside the strip — any row cycled
        to any of its level laps and playing; not looping, when the strip steps aside — with the
        cell's own box (QSS padding + Qt's text margin)."""
        # The CORNER rows only: a sector's split runs to two figures of seconds, and a sector row
        # whose words would not fit this leaves its lap's time out (`_paint_playing`) rather than
        # take the corners' strip away (drawing lines must not cost the corners anything).
        texts = [QUICKEST_COLUMNS[QUICKEST_LEVEL_COL]]
        for qp in self.result.passes if self.result is not None else ():
            texts.append(quickest_level_text(qp))
            texts += [quickest_cycle_text(qp, k, True, False)
                      for k in range(len(qp.play_order()))]
        return self._level_px(texts)

    def _hold_words_width(self) -> None:
        """The table never narrower than its "Level with" words need whole, looping included (the
        longest state, which the strip steps aside for). The grid's lap column opened at whatever
        the docked panel's pages asked for, and this page asked for none: it was the Coaching
        headline's length that kept the demo's words whole at 1280x800 (cool/coaching-ranks-past-
        the-step: "0.36 s in your worst corner" made the column 468 px and cut "· looping")."""
        passes = self.result.passes if self.result is not None else ()
        need = max(self._level_need_px, self._level_px(
            [quickest_cycle_text(qp, k, True, True) for qp in passes
             for k in range(len(qp.play_order()))]))
        t = self.table
        others = sum(t.columnWidth(c) for c in range(QUICKEST_LEVEL_COL)) + \
            t.columnWidth(QUICKEST_PLAY_COL)
        t.setMinimumWidth(others + need + 2 * t.frameWidth() if need else 0)

    def _level_px(self, texts) -> int:
        """The width a "Level with" cell needs to print the widest of `texts` whole (0: no rows)."""
        t = self.table
        item = t.item(0, QUICKEST_LEVEL_COL)
        if item is None or not texts:
            return 0
        # Measured the way Qt paints the cell: the text is laid out at its FRACTIONAL advance and
        # elided when that passes the style's text rect less its text margin. An integer
        # QFontMetrics advance (176.25 → 176) and a box read off the size hint left the demo's
        # longest words 1 px short ("… · 11 of…", the review of #627). So: the float advance,
        # rounded up, plus the box the style really takes round a cell's text, plus a hairline.
        opt, w = self._level_option(item, 1000)
        style = t.style()
        text_rect = style.subElementRect(QStyle.SE_ItemViewItemText, opt, t)
        margin = style.pixelMetric(QStyle.PM_FocusFrameHMargin, None, t) + 1
        box = w - (text_rect.width() - 2 * margin)
        fm = QFontMetricsF(opt.font)
        return math.ceil(max(fm.horizontalAdvance(s) for s in texts)) + box + theme.BORDER_PX

    def _level_option(self, item, width: int):
        """A "Level with" cell's style option as the delegate paints it, `width` px wide."""
        t = self.table
        idx = t.indexFromItem(item)
        opt = QStyleOptionViewItem()
        opt.initFrom(t.viewport())
        opt.widget = t
        t.itemDelegateForIndex(idx).initStyleOption(opt, idx)
        opt.rect = QRect(0, 0, width, t.rowHeight(idx.row()) or theme.GRID_ROW_H)
        return opt, width

    def _on_cell_clicked(self, row: int, _col: int) -> None:
        if not is_selection_click():
            self.activate(row)

    def _on_play_clicked(self) -> None:
        btn = self.sender()
        if btn is not None:
            self.activate(int(btn.property("row")))

    def level_s(self) -> float:
        return self.result.level_s if self.result is not None else PB_PRECISION_S

    def sector_level_s(self) -> float | None:
        """The sectors' level step while sector rows are listed, else None."""
        return self.sectors.level_s if self.sectors is not None else None

    def row_level_s(self, qp) -> float:
        """The level step of row `qp`: a sector's own (stats.SECTOR_LEVEL_S) or the corners'."""
        sector = self.sector_level_s()
        return sector if sector is not None and stretch_noun(qp) == "sector" else self.level_s()

    def passes(self) -> list:
        """The rows: every corner, then every sector (when sector lines are drawn)."""
        if self.result is None:
            return []
        return self.result.passes + (self.sectors.passes if self.sectors is not None else [])

    def row_of(self, cid: int) -> int:
        """The row of corner `cid` (or sector key, stats.sector_key), or -1."""
        return next((r for r, qp in enumerate(self.passes()) if qp.cid == cid), -1)

    def activate(self, row: int) -> bool:
        """Play row `row`'s pass: the quickest, or — when this row was the last one played — the
        next level lap (wrapping). False when the row has nothing to play."""
        passes = self.passes()
        if not 0 <= row < len(passes) or passes[row].lap_id is None:
            return False
        qp = passes[row]
        order = qp.play_order()
        k = 0
        if self._cycle is not None and self._cycle[0] == qp.cid:
            k = (self._cycle[1] + 1) % len(order)
        self._play(row, k)
        return True

    def play_named(self, row: int) -> bool:
        """Play row `row`'s QUICKEST pass, whatever was cycled before: the command "Quickest C3 —
        lap 13" names that lap, so it never moves on to a level one. The cycle restarts there."""
        passes = self.passes()
        if not 0 <= row < len(passes) or passes[row].lap_id is None:
            return False
        self._play(row, 0)
        return True

    def shown_lap(self, row: int) -> int | None:
        """The lap row `row` names now: the level lap its cycle is on ("playing lap 8 · 3 of 6"),
        else its quickest. The right-click menu's pass — the same one ⌘K's export row names."""
        passes = self.passes()
        if not 0 <= row < len(passes) or passes[row].lap_id is None:
            return None
        qp = passes[row]
        if self._cycle is not None and self._cycle[0] == qp.cid:
            return qp.play_order()[self._cycle[1]]
        return qp.lap_id

    def play_shown(self, row: int) -> bool:
        """Play the pass row `row` names now (`shown_lap`), without moving its cycle on."""
        passes = self.passes()
        if not 0 <= row < len(passes) or passes[row].lap_id is None:
            return False
        k = self._cycle[1] if self._cycle is not None and self._cycle[0] == passes[row].cid else 0
        self._play(row, k)
        return True

    def _play(self, row: int, k: int) -> None:
        qp = self.passes()[row]
        self._cycle = (qp.cid, k)
        self._running = False   # until the view that plays it says the clip runs
        self.table.selectRow(row)
        self.table.scrollToItem(self.table.item(row, 0))   # a walk or ⌘K to a row under the fold
        self._paint_playing()
        self.pass_requested.emit(qp.play_order()[k], qp.cid,
                                 quickest_status(self.corner_label(qp.cid), qp, k))

    def corner_label(self, cid: int) -> str:
        """Corner `cid`'s label ("C3") as this view names it."""
        return self._labels.get(cid, f"C{cid}")

    def set_clip_running(self, on: bool) -> None:
        """Whether the pass last played is still playing (its clip has not ended or been left):
        its row says "playing lap 7 …" only while it is."""
        if bool(on) != self._running:
            self._running = bool(on)
            self._paint_playing()

    def set_looping(self, on: bool) -> None:
        """Whether the video's Loop is replaying that pass: its row ends "· looping", and the strip
        steps aside for those words (see QUICKEST_STRIP_COL)."""
        if bool(on) != self._looping:
            self._looping = bool(on)
            self._fit_strip()
            self._paint_playing()

    def forget_cycle(self) -> None:
        """The driver went somewhere else (another lap picked): the row goes back to its count, and
        the next click on it starts from the quickest again."""
        if self._cycle is not None:
            self._cycle = None
            self._running = False
            self._paint_playing()

    def highlight_pass(self, lap_id: int, cid: int) -> None:
        """Highlight the row whose pass this is — lap `lap_id` through `cid` is its quickest or one
        of its level laps — and no row when none names it. Plays nothing: a compare started from
        a row's menu or ⌘K, whose pass the highlight must name, not the pass played before it."""
        row = self.row_of(cid)
        if row >= 0 and lap_id in self.passes()[row].play_order():
            self.table.selectRow(row)
            self.table.scrollToItem(self.table.item(row, 0))
        else:
            self.table.clearSelection()

    def focus_first(self) -> None:
        """Keyboard-ready: focus the table and, with nothing selected yet, make row 0 current, so
        the arrow keys and Return work at once. Plays nothing."""
        if self.table.rowCount() == 0 or not self.table.isVisibleTo(self):
            return
        if not self.table.selectionModel().hasSelection():
            self.table.selectRow(0)
        self.table.setFocus(Qt.OtherFocusReason)

    def playing(self) -> tuple[int, int] | None:
        """(cid, lap_id) of the pass last played from this view, or None."""
        if self._cycle is None:
            return None
        row = self.row_of(self._cycle[0])
        if row < 0:
            return None
        return self._cycle[0], self.passes()[row].play_order()[self._cycle[1]]

    def _paint_playing(self) -> None:
        """The "Level with" cell of the row last played names WHICH level lap is playing, and its
        strip rings that lap. Only a cell whose value changes is written: a write is a repaint."""
        for r, qp in enumerate(self.passes()):
            item = self.table.item(r, QUICKEST_LEVEL_COL)
            if item is None:
                continue
            mine = self._cycle is not None and self._cycle[0] == qp.cid
            k = self._cycle[1] if mine else None
            text = quickest_cycle_text(qp, k, self._running, self._looping)
            if (k is not None and stretch_noun(qp) == "sector" and self._level_need_px
                    and self._level_px([text]) > self._level_need_px):
                text = quickest_cycle_text(qp, k, self._running, self._looping, with_time=False)
            if item.text() != text:
                item.setText(text)
            strip = self.table.item(r, QUICKEST_STRIP_COL)
            ringed = qp.play_order()[k] if k is not None and qp.play_order() else None
            if strip is not None and strip.data(STRIP_PLAYING_ROLE) != ringed:
                strip.setData(STRIP_PLAYING_ROLE, ringed)

    def refresh(self) -> None:
        """Rebuild from the session (load, re-segment, a reference change)."""
        corner_list = self.session.corners.corner_list()
        self._labels = {c.cid: c.label for c in corner_list}
        self.result = self.session.quickest_passes() if corner_list else None
        read = getattr(self.session, "quickest_sectors", None)
        self.sectors = read() if self.result is not None and read is not None else None
        for qp in self.sectors.passes if self.sectors is not None else ():
            self._labels[qp.cid] = f"S{stats_service.sector_col(qp.cid) + 1}"
        for c, extra in QUICKEST_SECTOR_COL_TIPS.items():
            self.table.horizontalHeaderItem(c).setToolTip(
                QUICKEST_COL_TIPS[c] + (extra if self.sectors is not None else ""))
        passes = self.passes()
        row = self.row_of(self._cycle[0]) if self._cycle is not None else -1
        # A re-segment can drop the corner or change its level laps: keep k inside the new order.
        self._cycle = (None if row < 0 else
                       (self._cycle[0], self._cycle[1] % len(passes[row].play_order() or (0,))))
        self.table.setVisible(bool(passes))
        self.empty.setVisible(not passes)
        self.not_counted.setVisible(False)
        if not passes:
            self.table.setRowCount(0)
            self.strip_delegate.retain(())
            self.empty.set_state(QUICKEST_NEEDS_LAPS, self._needs_laps_body())
            return
        left = self.result.not_counted
        if self.sectors is not None:
            left = tuple(sorted(set(left) | set(self.sectors.not_counted)))
        if left:
            self.not_counted.setText(f"{plural(len(left), 'lap')} not counted")
            self.not_counted.setToolTip(
                not_counted_tip(self.session, left, self.sectors is not None))
            self.not_counted.setVisible(True)
        verified = getattr(self.session, "timing_verified", True)
        as_measured = getattr(self.session, "sector_as_measured_ids", frozenset)()
        direction = {c.cid: c.direction for c in corner_list}
        self.table.setRowCount(len(passes))
        for r, qp in enumerate(passes):
            label = self._labels.get(qp.cid, f"C{qp.cid}")
            level_s = self.row_level_s(qp)
            star = verified and qp.alone
            time = "–" if qp.time_s is None else f"{qp.time_s:.{PRINT_DECIMALS}f}"
            cells = [label, time + (BEST_SECTOR_MARK if star else ""),
                     "–" if qp.lap_id is None else lap_label(qp.lap_id), quickest_level_text(qp)]
            for col, text in enumerate(cells):
                item = QTableWidgetItem(text)
                item.setFlags(item.flags() & ~Qt.ItemIsEditable)
                item.setForeground(BASE_COLOR)
                if col == 0:
                    set_corner_direction(item, direction.get(qp.cid, 0))
                    if self.sectors is not None and r == len(self.result.passes):
                        item.setData(GROUP_ROW_ROLE, True)   # the rule above S1
                elif col == QUICKEST_LEVEL_COL:
                    item.setToolTip(quickest_level_tip(qp, level_s))
                    if not qp.level_laps:
                        item.setForeground(PROVISIONAL_COLOR)
                else:
                    item.setTextAlignment(Qt.AlignRight | Qt.AlignVCenter)
                    item.setFont(self._num_font)
                if col == 1 and quickest_wants_no_star_tip(qp):
                    item.setToolTip(quickest_no_star_tip(qp, level_s))
                if col == 1 and star:
                    item.setForeground(QColor(theme.best_sector_colour()))
                    font = item.font()
                    font.setBold(True)
                    item.setFont(font)
                    item.setToolTip(QUICKEST_STAR_TIP.format(
                        step=level_s, what=stretch_noun(qp), step_name=step_name(qp)))
                if col in (1, 2) and qp.cid < 0 and qp.lap_id in as_measured:
                    # its quickest pass counts like any other (the SPLITS grid's best is the same
                    # lap) and says it carries the receiver drift the others had taken off
                    item.setToolTip(" ".join(x for x in (item.toolTip(), QUICKEST_AS_MEASURED_TIP.format(
                        lap=lap_label(qp.lap_id))) if x))
                self.table.setItem(r, col, item)
            self.table.setItem(r, QUICKEST_STRIP_COL, self._strip_item(label, qp, star))
            btn = icon_button("ph.play-fill",
                              tooltip=QUICKEST_PLAY_TIP.format(what=stretch_noun(qp)))
            btn.setFocusPolicy(Qt.NoFocus)
            btn.setEnabled(qp.lap_id is not None)
            btn.setAccessibleName(f"Play the quickest pass through {label}")
            # A bound method and the row on the button, NOT a lambda over `self`: a lambda held by
            # the connection makes view → button → lambda → view a cycle only the GC can break, and
            # the GC can run on a load worker's thread, where deleting these widgets crashed
            # test_studio_features (a bus error in test_reentrant_load_applies_only_latest).
            btn.setProperty("row", r)
            btn.clicked.connect(self._on_play_clicked)
            self.table.setCellWidget(r, QUICKEST_PLAY_COL, btn)
        self.strip_delegate.retain(
            data[0] for r in range(len(passes))
            if (data := self.table.item(r, QUICKEST_STRIP_COL).data(STRIP_ROLE)))
        self._level_need_px = self._measure_level_need()
        self._hold_words_width()
        self._paint_playing()
        self._fit_strip()
        if row >= 0:
            self.table.selectRow(row)

    def _strip_item(self, label: str, qp, star: bool) -> QTableWidgetItem:
        """Row `qp`'s strip cell: the stats.PassStrip the delegate paints, and its words."""
        item = QTableWidgetItem("")
        item.setFlags(item.flags() & ~Qt.ItemIsEditable)
        item.setTextAlignment(Qt.AlignLeft | Qt.AlignVCenter)
        strip = stats_service.pass_strip(qp, self.row_level_s(qp))
        if strip is not None:
            item.setData(STRIP_ROLE, (strip, qp.lap_id if star else None))
            words = strip_words(label, qp, strip, self.row_level_s(qp))
            item.setToolTip(words)
            item.setData(Qt.AccessibleTextRole, words)
        return item

    def _needs_laps_body(self) -> str:
        if not self.session.corners.corner_list():
            return "Corner analysis needs a few clean laps of track shape for this session."
        counted = len(self.session.consistency_lap_ids())
        return (f"Quickest passes are read off the Stats page's CORNERS BY LAP, which needs "
                f"{stats_service.MATRIX_MIN_LAPS} clean laps; this session has {counted}. The "
                "Lap view still shows each lap's corners.")


class CornersPage(QWidget):
    """The Corners tab: a two-button switch ("Lap N" · "Quickest passes") over CornerTable and
    QuickestPassTable. The choice is remembered (prefs.CORNERS_VIEW); with no corner detected the
    switch hides and the Lap view's own empty state explains, whatever was remembered."""

    view_changed = Signal(str)

    def __init__(self, session: Session):
        super().__init__()
        self.session = session
        self.lap_view = CornerTable(session)
        self.quickest = QuickestPassTable(session)
        # Two chips, one exclusive pair: the same pill as the charts' "vs ideal" chip, amber on.
        self.lap_btn = ToggleButton("Lap corners", tooltip=LAP_VIEW_TIP)
        self.lap_btn.setProperty("role", "Chip")
        self.quickest_btn = ToggleButton(QUICKEST_BTN, tooltip=QUICKEST_BTN_TIP)
        self.quickest_btn.setProperty("role", "Chip")
        self._group = QButtonGroup(self)
        self._group.setExclusive(True)
        for btn in (self.lap_btn, self.quickest_btn):
            btn.setAutoDefault(False)
            self._group.addButton(btn)
        self.level_label = QLabel(level_note(PB_PRECISION_S))
        self.level_label.setProperty("role", "BarLabel")
        self.level_label.setToolTip(LEVEL_NOTE_TIP)
        self.bar = QWidget()
        bar = QHBoxLayout(self.bar)
        bar.setContentsMargins(GRID_TEXT_INSET, theme.SPACE_XS, GRID_TEXT_INSET, theme.SPACE_XS)
        bar.setSpacing(theme.SPACE_S)
        bar.addWidget(self.lap_btn)
        bar.addWidget(self.quickest_btn)
        bar.addStretch(1)
        bar.addWidget(self.level_label)
        self.stack = QStackedWidget()
        self.stack.addWidget(self.lap_view)
        self.stack.addWidget(self.quickest)
        lay = QVBoxLayout(self)
        lay.setContentsMargins(0, 0, 0, 0)
        lay.setSpacing(0)
        lay.addWidget(self.bar)
        lay.addWidget(self.stack, 1)
        self._view = prefs.corners_view()
        (self.quickest_btn if self._view == CORNERS_VIEW_QUICKEST else self.lap_btn).setChecked(True)
        self.lap_btn.clicked.connect(self._on_lap_clicked)
        self.quickest_btn.clicked.connect(self._on_quickest_clicked)
        if self._view == CORNERS_VIEW_QUICKEST:
            self.quickest.refresh()
        self._apply()

    def _on_lap_clicked(self) -> None:
        self.set_view(CORNERS_VIEW_LAP)

    def _on_quickest_clicked(self) -> None:
        self.set_view(CORNERS_VIEW_QUICKEST)

    def has_corners(self) -> bool:
        return bool(self.session.corners.corner_list())

    def view(self) -> str:
        """The view on screen: "quickest" only while there are corners to list."""
        return self._view if self.has_corners() else CORNERS_VIEW_LAP

    def set_view(self, view: str, remember: bool = True) -> None:
        """Show the "lap" or "quickest" view; `remember` persists the choice (a user's click), and
        False is navigation (a Coaching Jump showing the Lap view) that must not overwrite it."""
        if view not in prefs.CORNERS_VIEWS:
            return
        changed = view != self._view
        self._view = view
        btn = self.quickest_btn if view == CORNERS_VIEW_QUICKEST else self.lap_btn
        if not btn.isChecked():
            btn.setChecked(True)
        if remember:
            prefs.set_corners_view(view)
        if view == CORNERS_VIEW_QUICKEST and self.quickest.result is None:
            self.quickest.refresh()
        self._apply()
        if view == CORNERS_VIEW_QUICKEST:
            self.quickest.focus_first()
        if changed:
            self.view_changed.emit(view)

    def set_lap_text(self, lap_id: int | None) -> None:
        """The Lap button names the lap its view shows."""
        self.lap_btn.setText("Lap corners" if lap_id is None
                             else f"Lap {lap_label(lap_id)} corners")

    def refresh_quickest(self) -> None:
        """Rebuild the Quickest view (the Lap view refreshes on its own path) and re-decide
        whether the switch shows: a re-segment can find or lose every corner. Off screen it is
        only marked stale (no grid read on a rebuild nobody sees); `set_view` rebuilds it."""
        if self._view == CORNERS_VIEW_QUICKEST:
            self.quickest.refresh()
        else:
            self.quickest.result = None
        self._apply()

    def _apply(self) -> None:
        corners_on = self.has_corners()
        self.bar.setVisible(corners_on)
        quick = corners_on and self._view == CORNERS_VIEW_QUICKEST
        self.stack.setCurrentWidget(self.quickest if quick else self.lap_view)
        self.level_label.setVisible(quick and self.quickest.result is not None)
        sector_s = self.quickest.sector_level_s()
        self.level_label.setText(level_note(self.quickest.level_s(), sector_s))
        self.level_label.setToolTip(LEVEL_NOTE_TIP if sector_s is None else (
            LEVEL_NOTE_TIP + " " + SECTOR_LEVEL_NOTE_TIP.format(
                mid=stats_service.SPLIT_MID_STRAIGHT_S, sigma=stats_service.SPLIT_SIGMA_S,
                step=sector_s, covers=stats_service.split_covers_note())))
