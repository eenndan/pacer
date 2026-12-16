"""PlotsView: speed (top) and lap-vs-best delta (bottom) on one shared, x-linked x-axis.

The best lap is always drawn green as the Δ baseline (added to a draw set at refresh time only;
the selection `self._lap_ids` is never mutated) — except when it is the ONLY lap drawn, where its
Δ against itself is a flat zero line, so the lower chart switches to Δ-to-IDEAL and says so on its
y-axis + legend (see `_delta_series`). Distance mode x = normalized-distance ×
best-lap distance; time mode x = time-into-lap. A draggable cursor on both plots scrubs the
video; the delta plot also shows a hover dot riding the delta curve. Stays pacer-free — emits
raw plot-x + axis mode; app.py owns session/video and all conversion.

THE THREE INSTRUMENT GESTURES sit on top of that and share one readout strip under the charts:

  * a DATUM (second) cursor — `D` — and the interval statistics between the two cursors, the
    gesture every professional tool binds (MoTeC calls the second one a datum and puts it on the
    spacebar; WinDarab has the same). Braking distance, corner duration, speed decay rate and
    "how long did that take" become one keystroke instead of an export;
  * WINDOW STATISTICS over whatever x-range is currently visible, per channel, switchable
    current / min / max / mean / range / delta (Circuit Tools · i2 · WinDarab all ship this);
  * the LOSS TOUR — `N` — which walks the biggest local rises in the Δ trace, worst first. This
    is the one move every published analysis workflow makes ("look for the steepest slope in the
    variance line, then zoom in there"); it is a NAVIGATION control, so it moves the cursor,
    zooms the charts and lets the ScrubController fan the seek out to the map and video.

The maths for all three lives in `chart_stats` (Qt-free, pacer-free) — including the measured
1.0 s floor under which a slope over 10 Hz GPS is mostly noise and is refused rather than printed.
"""

from __future__ import annotations

from typing import TYPE_CHECKING

import numpy as np
import pyqtgraph as pg
from PySide6.QtCore import QEvent, QRectF, Qt, QTimer, Signal
from PySide6.QtGui import QFontMetrics, QPainterPath
from PySide6.QtWidgets import (
    QComboBox,
    QGraphicsPathItem,
    QLabel,
    QSizePolicy,
    QStackedWidget,
    QVBoxLayout,
    QWidget,
)

from . import chart_stats, data_quality, map_render, theme, units
from ._signal import fmt_signed, fmt_time, lap_label
from .session import REFERENCE_ID  # sentinel id of the cross-recording reference curve (F7)
from .theme import C
from .widgets import (
    NO_PLOT_MENU,
    EmptyState,
    ToggleButton,
    budget_plot_gutters,
    budget_plot_min_height,
)

if TYPE_CHECKING:  # the injected session — typed for readers, not imported at runtime
    from .session import Session

# Antialias off: the cursor re-renders every visible curve each ~30Hz tick. Turning it on was
# measured and refused: studio/docs/refused-2026-09.md §23 (~8 -> ~15 ms a cursor step).
pg.setConfigOptions(antialias=False)

# Lap-curve palette: best is recoloured green at draw time (matches the lap table); rest cycle.
PALETTE = theme.CHART_SERIES
# L6-03: a SECOND, palette-independent identity channel. CHART_SERIES is deliberately not swapped by
# set_palette (it encodes WHICH LAP, not ahead/behind — theme.py:144-147, and U10-01 left it alone on
# purpose), but hue was until now the ONLY thing mapping a legend row to a curve, and two of the six
# hues collapse for a deuteranope: #B794F6 vs #7FA8F5 is CIE76 dE 1.27 under the Machado-1.0 matrix
# tests/test_contrast.py already uses (JND ~2.3), and #5BC8E0 vs #7FA8F5 is 2.8 under the Vienot-style
# one. So each palette slot also owns a dash pattern (Qt's units-of-pen-width form), which pyqtgraph
# strokes into its 20 px legend sample as well as the curve — the legend keeps mapping to a curve with
# no colour vision at all. Periods are kept under ~20 px at the drawn width 2 so every pattern is
# still distinguishable inside that sample. Slot 0 stays SOLID, so the one-lap default draws exactly
# what it always drew; the best lap is solid too (it is the baseline, and its hue is the one that
# DOES follow the palette).
SERIES_DASH = [
    None,                 # slot 0  solid
    [5, 3],               # slot 1  long dash
    [1, 2],               # slot 2  dot
    [5, 2, 1, 2],         # slot 3  dash-dot
    [2, 2],               # slot 4  short dash
    [1, 2, 1, 2, 5, 2],   # slot 5  dot-dot-dash
]


def _apply_series_dash(pen, k: int) -> None:
    """Give an identity pen the dash pattern of its palette slot (L6-03). No-op on the solid slot."""
    dash = SERIES_DASH[k % len(SERIES_DASH)]
    if dash:
        pen.setDashPattern(dash)
# Every pen below is a FUNCTION, not a module constant, for the same reason the palette hues are
# accessors: a pyqtgraph pen width is in DEVICE pixels (theme.line_width), so a pen built once at
# import freezes the device-pixel ratio that happened to be current at startup and draws at half
# weight the moment the window is on a Retina panel. Built at call time, they follow both.
# Scrub cursor: thin neutral dashed (quiet); brighter accent + thicker on hover so it reads as
# grabbable.
def cursor_pen():
    return pg.mkPen(C.text_dim, width=theme.line_width(1), style=Qt.DashLine)


def cursor_hover_pen():
    return pg.mkPen(C.accent, width=theme.line_width(2), style=Qt.DashLine)
# Hover dot rides the delta curve: accent fill with a dark canvas outline so it pops on any curve.
HOVER_DOT_BRUSH = pg.mkBrush(C.accent)


def hover_dot_pen():
    return pg.mkPen(C.canvas, width=theme.line_width(1))
# Legend plate: near-opaque surface fill (alpha 230) + hairline border so it reads as a card on
# the chart.
_sr, _sg, _sb = theme._hex_rgb(C.surface)
LEGEND_BRUSH = pg.mkBrush(_sr, _sg, _sb, 230)


def legend_pen():
    return pg.mkPen(C.border, width=theme.line_width(1))
# F2: sector boundary guide lines — neutral grey dashed (so they never clash with the amber
# current-lap curve), behind everything (zValue -5).
def sector_line_pen():
    return pg.mkPen(C.text_muted, width=theme.line_width(1), style=Qt.DashLine)
SECTOR_LABEL_COLOR = C.text_dim
# The map labels every corner C1…; the speed chart, which a racer reads corner by corner, named
# none, and the only grey bands on it are COAST spans (see _draw_driving), which read as corners.
# So each corner gets its map label along the speed plot's TOP edge, centred on the SAME point the
# map puts it: the corner's geometric apex (`corners.Corner.apex`, the curvature-weighted centre of
# the bend on the best lap's odometer). That is not the lap's slowest point: on a long compound bend
# it can sit tens of metres before the speed minimum. The top edge is used because a corner is
# where the trace dips, so it is usually clear there. Quiet text hue, like the sector labels. An
# InfLineLabel on an unstroked line keeps it pinned to that edge through
# any pan or zoom with no per-tick work; _declutter_corner_labels drops (never overlaps) the ones
# that would collide, re-run only when the x-range or the size changes.
CORNER_LABEL_COLOR = C.text_dim
CORNER_LABEL_OPTS = {"position": 0.995, "anchors": [(0.5, 0), (0.5, 0)], "movable": False}
CORNER_LABEL_GAP_PX = 6   # the air kept between two labels (and a label and a sector caption)
# The corner that is hovered here, on the map, or rung from a Corners/Stats/Coaching row (one state,
# owned by CentralView): its label goes from the quiet hue to the map ring's own near-primary text
# colour, and a faint dotted guide drops from it through the speed plot so the eye finds that apex
# on the trace. Colour only — never bold — so the label keeps the width the declutter measured.
CORNER_LABEL_HOT_COLOR = C.text
CORNER_HOVER_PAD_PX = 3   # px of slack around a label's box for the hover hit-test


def corner_guide_pen():
    return pg.mkPen(C.text_muted, width=theme.line_width(1), style=Qt.DotLine)
# The delta plot's y=0 reference line — a faint hairline, same weight as the gridlines.
def zero_line_pen():
    return pg.mkPen(C.border, width=theme.line_width(1))
# D1: the SYNTHETIC ideal-lap baseline (the corner/straight partition composite). It wears the
# palette's SYNTHESIZED-BEST hue — the same one the lap table's per-sector session bests use —
# because it is the same kind of value: a per-piece minimum taken across laps, not a lap. Dashed so
# it never reads as a real driven lap. Built at DRAW time (not frozen at import) so it follows the
# active palette (purple → teal in the colour-blind palette), matching those cells.
def _ideal_line_pen():
    return pg.mkPen(theme.best_sector_colour(), width=theme.line_width(1), style=Qt.DashLine)
# F5: brake glyphs (sized by peak decel) ride the speed curve; coast spans shade a neutral band.
# ------------------------------------------------------------- the GAIN shading (compare)
# Between two laps' speed traces, on the DISTANCE axis only: green where the first lap is quicker
# at that place, red where it is slower. Distance only because only there is a speed gap a time
# gap: at the same place on track dt/dx = 1/v, so the faster lap is the one gaining there. At the
# same TIME the two karts stand at different places, and a speed gap there says nothing about who
# gains — so in time mode it is not drawn, and the legend says why.
#
# The SIGN is not this module's: it is `map_render.delta_rate` — the function the map's Δ-rate
# line paints with — over the pair's Δ (Δ_this − Δ_other on the chart's one baseline, which is
# the map's own Δ curve when the other lap is the baseline). The speed gap only GATES it: no fill
# while |Δv| is within twice the noise of two traces (GAIN_GATE_KMH), and none where the 0.4 s-
# smoothed rate and the instantaneous gap disagree about the direction — on SD_19_09 7.8 % of the
# samples past both floors disagree (0.8 % on the demo), and without the rule each would paint the
# opposite of the visible gap. Built once per refresh (a selection, axis or palette change), never
# on the tick.
GAIN_FILL_ALPHA = 110
# THE GATE IS TWICE THE NOISE OF A DIFFERENCE OF TWO TRACES. `chart_stats.SPEED_SIGMA_KMH` is ONE trace's
# residual sigma; the gap between two independent noisy traces has sigma * sqrt(2), so a gate at
# one trace's sigma passes about half of pure-noise samples. Two sigma of the difference
# (1.75 km/h) is the floor. Measured on noise-only pairs (`tests/_synthetic.drift_noise_laps`,
# one recipe, ten seed pairs): a gate of SPEED_SIGMA_KMH filled a median 18 % of the lap, all noise.
# The gate is `chart_stats.GAIN_GATE_KMH`, the app's one speed-gap step (the Corners table's Δapex
# reads it too); imported, never redefined here.
# A Δ-rate under this has no sign: the map's own floor for "no rate worth painting"
# (`map_render.RATE_FLAT_EPS_SS`, the display floor of its legend). Without it, two laps with
# identical motion carry a Δ-rate of float round-off (|rate| ~ 1e-14), whose sign the gap then
# "agrees" with half the time.
GAIN_RATE_FLOOR_SS = map_render.RATE_FLAT_EPS_SS
# `{lap}` is the lap's legend name (`PlotsView._lap_name`): "lap 13", or PROVISIONAL_BEST_NAME.
GAIN_LEGEND_FASTER = "{lap} quicker here"
GAIN_LEGEND_SLOWER = "{lap} slower here"
# The best lap's legend name on provisional timing: its time follows, its number never does.
PROVISIONAL_BEST_NAME = "best lap"
GAIN_TIME_MODE_NOTE = "gain shading: x = distance only"


def gain_tip(unit: str | None = None) -> str:
    """The gain shading's hover, its gate in the chart's own speed unit (km/h default): the shading
    is drawn on the converted curves, so its hover speaks their unit."""
    gate = units.convert_speed(chart_stats.GAIN_GATE_KMH, unit)
    return ("Shaded where the speed gap is beyond twice the noise of two traces "
            f"(±{gate:.2f} {units.speed_label(unit)}) and the Δ-rate agrees: green "
            "where this lap is quicker at that place, red where slower. It shows SPEED; the Δ "
            "chart below shows time — a gain made by line (a tighter line at a lower speed) can "
            "stay unshaded. Distance axis only: at the same time the two karts are at different "
            "places.")


def gain_signs(t_this, d_this, d_other, v_this, v_other):
    """Per sample of the shared x grid: +1 where THIS lap gains on the other, −1 where it loses,
    0 where nothing is shaded. `t_this` is this lap's elapsed time at each sample (non-decreasing),
    `d_*` the two laps' Δ on the chart's baseline, `v_*` their speeds in km/h — all on one grid."""
    rate = map_render.delta_rate(t_this, np.asarray(d_this, float) - np.asarray(d_other, float))
    # Δ falling = gaining (the map's sign); a rate under the floor has no sign at all.
    sign = np.where(rate < -GAIN_RATE_FLOOR_SS, 1, np.where(rate > GAIN_RATE_FLOOR_SS, -1, 0))
    dv = np.asarray(v_this, float) - np.asarray(v_other, float)
    shade = (np.abs(dv) > chart_stats.GAIN_GATE_KMH) & (np.sign(dv) == sign)
    return np.where(shade, sign, 0).astype(int)


def _gain_path(x, upper, lower, mask) -> QPainterPath:
    """One path of closed polygons between two traces over every run of `mask`. A run is closed
    one sample past its end so neighbouring runs meet instead of leaving a sliver of canvas."""
    path = QPainterPath()
    idx = np.flatnonzero(mask)
    if idx.size == 0:
        return path
    for run in np.split(idx, np.flatnonzero(np.diff(idx) > 1) + 1):
        i, j = int(run[0]), min(int(run[-1]) + 1, len(x) - 1)
        path.moveTo(float(x[i]), float(upper[i]))
        for k in range(i + 1, j + 1):
            path.lineTo(float(x[k]), float(upper[k]))
        for k in range(j, i - 1, -1):
            path.lineTo(float(x[k]), float(lower[k]))
        path.closeSubpath()
    return path


COAST_FILL_ALPHA = 38                  # 0-255: a subtle shaded band, under the curves
COAST_PEN = pg.mkPen(None)
COAST_LEGEND_LABEL = "coasting"
# D3: the SYNTHETIC brake/throttle band — a thin sub-track in dedicated space BELOW the speed
# curves. Brake fills toward red (C.behind), throttle toward green (C.ahead); subtle alpha so it
# reads as a secondary backdrop, never competing with the speed curves. ESTIMATED (legend-labelled).
# M8: the band no longer overlays the data range (where the speed trace legitimately dips into it at
# every braking trough). Instead refresh() drops the speed plot's y lower bound so the band lives in
# reserved empty space UNDER the lowest speed trough — the curve can never enter it.
BT_FILL_ALPHA = 110                    # 0-255: the filled pedal band (more present than coast, still quiet)
BT_TRACK_FRAC = 0.16                   # the reserved band's height as a fraction of the SPEED-curve y-span
BT_GAP_FRAC = 0.04                     # a small clear gap between the lowest speed trough and the band top
# Brake fills toward the "behind" hue, throttle toward the "ahead" hue. Resolved at DRAW time via
# the palette accessors (not frozen at import) so the band follows the active palette — red/green by
# default, orange/blue in the colour-blind palette (matching the Δ readout + rainbow map).
BT_PEN = pg.mkPen(None)  # a NO-pen: carries no width, so nothing to scale
def bt_baseline_pen():                 # the band's zero (lift/cruise) line
    return pg.mkPen(C.border, width=theme.line_width(1), style=Qt.DotLine)
# L6-06: the speed legend is a near-opaque plate INSIDE the plot, so wherever it sits it hides trace.
# It used to sit top-left, which is the worst corner on every fixture measured (the start of a lap is
# flat out, so the trace is high and to the left): at a full 6-lap selection it covered 413 of 2800
# plotted samples (14.8%) on F.A, 11.9% on F.D, 7.8% on F.C. Top-RIGHT measured best or equal-best in
# all six of those states — 9.6% / 0.0% / 0.0% — so that is where it is anchored (a negative offset
# anchors to the far edge and follows resizes). The plate is also draggable, which nothing said: see
# the cursor + tooltip in __init__.
LEGEND_OFFSET = (-8, 8)
# ...but top-right is only the emptiest corner on AVERAGE. At 1280x800 on MK_18_09 the plate sat
# on the lap's top-speed stretch (~830-900 m) — the one place on that lap where the trace is at the
# top of the plot — and covered 6 of its 411 plotted samples plus a brake glyph (LOOK-8, QA
# 2026-09-26). So the plate is placed per refresh and per resize (`_place_speed_legend`): in the
# first of the corners below that is already clear of every curve and brake glyph under it, else
# in the one that needs the least headroom added to the frozen y-range to clear them. Top-right
# stays first, as measured. The bottom corners are skipped while the pedal band owns that strip.
LEGEND_CORNERS = (((1, 0), (1, 0), (-8, 8)), ((0, 0), (0, 0), (8, 8)),
                  ((1, 1), (1, 1), (-8, -8)), ((0, 1), (0, 1), (8, -8)))
# Clearance kept between the plate and a curve: a brake glyph rides the curve centred on it, so
# half the largest glyph, plus air.
LEGEND_CLEAR_PX = theme.BRAKE_MARKER_MAX_PX / 2 + 3
# ...and past this many rows it is hidden outright rather than blanketing the chart. 7 = the lap
# table's own MAX_COMPARE_LAPS (6) plus the always-on best lap, i.e. the largest legend the app can
# legitimately produce; the previous 8 sat one row ABOVE that ceiling, so the guard could never fire.
LEGEND_MAX_ROWS = 7
# ...and the headroom a corner may add is bounded, as a share of the data's own span. The speed
# chart exists to show the traces; the headroom needed to clear a plate covering a share r of the
# plot grows as r / (1 − r), so on a short chart (the window's 1069x546 minimum, or the charts pane
# dragged short) it was unbounded: a 2-lap compare at the minimum read −677 to 103 km/h, the traces
# in 8 of 114 px. Measured on the demo, the sizes the app is tuned at need at most 0.14 of the span
# (a 2-lap compare at 1280x800, bottom-right, r = 0.50; 0 single at 1280x800 and 1440x900 and in a
# compare at 1440x900), while the minimum needs 0.71 single (r = 0.54) and 11.9 compare (r = 0.94).
# The adversarial pin — a trace crossing all four corners in the 1280x800 charts pane
# (test_fits_his_screen) — needs 0.26 (r = 0.26). 0.4 keeps all of those with 0.14 to spare and
# leaves the traces at least 1 / 1.4 = 71 % of the axis; past it the legend yields (`place_legend`).
LEGEND_MAX_HEADROOM = 0.4


def _cleared_range(under, r, y0, y1, bottom):
    """The frozen range (y0, y1) widened just enough that the samples `under` a plate covering a
    share `r` of the plot height, from the top or `bottom` edge, sit outside it; None when r >= 1."""
    if r >= 1:
        return None
    if bottom:
        return min(y0, (float(under.min()) - r * y1) / (1 - r)), y1
    return y0, max(y1, (float(under.max()) - r * y0) / (1 - r))


def legend_headroom(under, r, r_bare, y0, y1, bottom, floor=-np.inf):
    """The y-range that puts the legend plate at one corner clear of the samples `under` it, or
    None when that corner cannot hold it within bounds. `r` is the plate plus its glyph clearance as
    a share of the plot height, `r_bare` the plate alone. A corner fails when the plate is taller
    than the plot, when clearing it would add more than LEGEND_MAX_HEADROOM of the data's span, or
    when a bottom corner would push the axis below `floor` (0 for a speed: never a negative-speed
    axis) — unless the plate alone still clears at the floor, where the clearance gives way first."""
    if r_bare >= 1 or y1 <= y0:
        return None
    if under.size == 0:
        return y0, y1
    floor = min(floor, y0)
    rng = _cleared_range(under, r, y0, y1, bottom)
    if rng is not None and bottom and rng[0] < floor:
        bare = _cleared_range(under, r_bare, y0, y1, bottom)
        rng = (floor, y1) if bare[0] >= floor else None
    if rng is None or (rng[1] - rng[0]) - (y1 - y0) > LEGEND_MAX_HEADROOM * (y1 - y0) + 1e-9:
        return None
    return rng


def place_legend(xs, ys, x_range, y_range, size, plate, row=0.0, skip_bottom=False, floor=-np.inf):
    """Where the speed legend goes: (LEGEND_CORNERS index, y-range, anchor offset). `size` is the
    plot's (width, height) in px, `plate` the legend's, `row` the corner-label row a TOP plate starts
    below; `skip_bottom` while the pedal band owns the bottom strip. The first corner already clear
    of every sample under it wins, else the one needing the least bounded headroom
    (`legend_headroom`). When no corner qualifies the legend YIELDS: the y-range stays the data's
    own and the plate overlaps the trace at the corner covering the fewest samples. It stays shown
    because nothing else on screen maps a hue or dash to a lap or names the gain shading. None
    when there is nothing to place."""
    (x0, x1), (y0, y1) = x_range, y_range
    (width, height), (pw, ph) = size, plate
    if min(width, height, pw, ph) <= 0 or x1 <= x0 or y1 <= y0:
        return None
    best = fallback = None
    for k, (_item, parent, (ox, oy)) in enumerate(LEGEND_CORNERS):
        bottom = parent[1] == 1
        if bottom and skip_bottom:
            continue
        if not bottom:
            oy += row
        left = ox if parent[0] == 0 else width + ox - pw
        lo = x0 + (left - LEGEND_CLEAR_PX) / width * (x1 - x0)
        hi = x0 + (left + pw + LEGEND_CLEAR_PX) / width * (x1 - x0)
        under = ys[(xs >= lo) & (xs <= hi)]
        # The plate (plus its clearance) as a fraction of the plot's height from its own edge.
        r_bare = (abs(oy) + ph) / height
        r = r_bare + LEGEND_CLEAR_PX / height
        rng = legend_headroom(under, r, r_bare, y0, y1, bottom, floor)
        if rng is not None:
            grow = (rng[1] - rng[0]) - (y1 - y0)
            if best is None or grow < best[0] - 1e-9:
                best = (grow, k, rng, (ox, oy))
            if grow <= 0:
                break
        elif best is None:
            # The yield's measure: samples the bare plate covers on the data's own range.
            reach = min(r_bare, 1.0) * (y1 - y0)
            covered = int(np.count_nonzero(under <= y0 + reach if bottom else under >= y1 - reach))
            if fallback is None or covered < fallback[0]:
                fallback = (covered, k, (y0, y1), (ox, oy))
    if best is not None:
        return best[1], best[2], best[3]
    if fallback is not None:
        return fallback[1], fallback[2], fallback[3]
    return None


# P7 / F7: the lower chart's THREE possible baselines. Δ-to-best is the normal one; when the BEST
# lap is the only thing drawn its Δ against itself is identically zero — a flat, empty chart — so
# that one case re-references the curve to the SYNTHETIC ideal-lap envelope (the same Δideal the
# hero readout leads with); and with a cross-recording reference loaded the baseline is that other
# recording's lap (see refresh()). The y-axis label always names the active baseline, so the three
# can't be confused; the legend entry (see _delta_curve_label / _curve_label) repeats it on the
# curve itself, naming the recording.
#
# QA-W2R-03: the reference case used to paint DELTA_LABEL_BEST — the same panel named two different
# baselines with the same word, three inches apart. The wording is deliberately SHORT: this is a
# left-axis label, so pyqtgraph rotates it and its length is consumed VERTICALLY, where the only
# thing above it is the speed plot's own "speed (km/h)". Spelling the recording out here
# ("Δ to ref recording 0059 · 3 chapters") measures 218 px against a 90 px Δ-plot label slot and
# collides with it; "Δ to ref (s)" is NARROWER than the Δ-to-best label it replaces, so it cannot
# make that worse, and the recording is named in full by the legend on the same chart, by the
# status chip, and by the charts-header tooltip.
DELTA_LABEL_BEST = "Δ to best (s)"
DELTA_LABEL_IDEAL = "Δ to ideal (s)"
DELTA_LABEL_REF = "Δ to ref (s)"
# The Δ baseline the lower chart is drawing, as a KIND — the value deltaBaselineChanged carries and
# the key of the labels above. A bool could only ever say best-or-ideal, which is why the reference
# case had no caption of its own.
DELTA_BASELINE_BEST = "best"
DELTA_BASELINE_IDEAL = "ideal"
DELTA_BASELINE_REFERENCE = "reference"
DELTA_AXIS_LABELS = {
    DELTA_BASELINE_BEST: DELTA_LABEL_BEST,
    DELTA_BASELINE_IDEAL: DELTA_LABEL_IDEAL,
    DELTA_BASELINE_REFERENCE: DELTA_LABEL_REF,
}
# L6-04: the strip's own caption, drawn INSIDE the reserved band. The left axis is titled
# "speed (km/h)" and it is the only thing that used to say anything about this region — but the band
# is a pedal ESTIMATE derived from the speed derivative, not a speed.
BT_CAPTION = theme.estimated_label("brake / throttle")
# L6-07 / L6-02: the reasons the three chart controls go dead. APPENDED to whatever the control
# already said (see _set_control_enabled) rather than replacing it — the charts header elides these
# controls to their icons and recovers the label from the tooltip (L2-02), so a disabled control has
# to keep saying what it is as well as why it cannot be used.
NO_DATA_TIP = "Unavailable: this recording has no complete laps, so there is nothing to plot."


def no_data_tip(session) -> str:
    """The dead controls' reason, then the zero-lap body the panel's own card states
    (`data_quality.no_laps_body_for`): its cause, and the drag only where that body offers it. It
    used to end on "Drag the start/finish line…" whatever the cause, so four controls advised the
    drag the card beside them had just said would not help (a trusted line the trace ends before
    passing again)."""
    return f"{NO_DATA_TIP} {data_quality.no_laps_body_for(session)}"
IDEAL_IS_BASELINE_TIP = (
    "Unavailable here: with only the best lap drawn, the lower chart is ALREADY Δ to the ideal — "
    "the y = 0 line IS the ideal lap and the curve above it is your gap to it, so this overlay "
    "would draw the same comparison mirrored. Select a second lap and it overlays the ideal on "
    "the Δ-to-best chart.")
# ...and the state where there is no ideal to overlay because it is not a composite at all. The
# ideal is the per-segment minimum over the clean laps; when ONE lap is quickest through every
# corner and every straight, that minimum is just that lap, so `ideal − best` is a flat zero line.
# Drawing it — or swapping the whole chart's baseline to it, which is what used to happen on a
# single-valid-lap recording — states "you are exactly on your ideal lap, all lap", which is the
# defect this whole feature was fixed for, surviving in one state.
IDEAL_IS_ONE_LAP_TIP = (
    "Unavailable here: one lap was quickest through every corner and every straight, so your "
    "ideal lap IS that lap — there is nothing stitched to overlay. It returns as soon as a "
    "different lap is quickest somewhere.")
# ...and the FOURTH dead end, which the three above did not cover: a session with laps to plot and
# no ideal AT ALL. `_draw_ideal` early-returns on `ideal_delta_to_best() is None` — no corner
# partition, or no baseline curve to express one against — while none of `plotted`,
# `_delta_ideal_mode` or `_ideal_is_one_lap` is true, so the toggle stayed live and latched amber
# over a chart it could not change. That is §A47's shape ("the charts panel promised series it
# could not draw", fixed by #156) surviving in one more state, and it is the same fact the hero's
# `vs ideal` chip and the Stats IDEAL LAP block already withhold on.
NO_IDEAL_TIP = (
    "Unavailable here: Pacer found no corners on this recording, so there is no corner/straight "
    "partition to stitch an ideal lap from and nothing to overlay.")
# L6-07: the empty state names the cause AND the way out. It used to say so in this file's OWN
# words ("No lap data to plot." + a charts-specific reason), which made it the third of four
# phrasings of one fact in one frame (QA D2-01/D2-02). The panel it sits in is captioned
# "SPEED · Δ TO IDEAL", so naming the panel again in its own empty state bought nothing that the
# divergence did not cost: headline and body are the app's, from data_quality.
EMPTY_HEADLINE = data_quality.NO_LAPS_HEADLINE
EMPTY_TEXT = f"{EMPTY_HEADLINE}\n\n{data_quality.no_laps_body()}"
# A ONE-LAP SESSION'S Δ IS THE LAP AGAINST ITSELF, and a flat zero line under "Δ to best (s)" read as
# a measurement ("you were exactly on your best lap, all lap") on a session with nothing to compare.
# The HTML report already drops the Δ chart there and says so in these words (`document_caption`);
# the live chart now says the same over the Δ plot only — the speed chart above it is real data and
# keeps drawing. "Yet": a second lap, a reference or the previous PB each give it a baseline, and
# `Session.has_delta_baseline` is the one place that decides there is none.
DELTA_ONE_LAP_TITLE = "One lap: nothing to compare it against yet"
DELTA_ONE_LAP_BODY = ("A second lap, or a reference recording (Coaching ▸ Load reference "
                      "recording…), gives it something to compare.")
# The chart block's inset from the panel — the FLOOR on all four edges. Left and bottom are then
# widened to whatever the rotated axis titles measure (see PlotsView._budget_axis_gutters).
PLOT_INSET = theme.SPACE_XXS

# ------------------------------------------------------------------ the datum (second) cursor
# A SOLID, BRIGHT, NEUTRAL line, against the scrub cursor's thin dashed `text_dim`. The two are
# different KINDS of thing and have to read that way: the scrub cursor is a value that moves with
# the video, the datum is a mark you left. Neutral (C.text, not the accent) because the accent is
# already what the scrub cursor turns when you hover it as "grabbable", and a mark is not a state.
def datum_pen():
    return pg.mkPen(C.text, width=theme.line_width(1))


def datum_hover_pen():
    return pg.mkPen(C.accent, width=theme.line_width(2))
# The two ends are LABELLED on the chart, because the readout under it talks about "A" and "B" and
# a reader has to be able to find them. A rides the datum; B rides the scrub cursor and exists only
# while the datum is armed (with one cursor there is nothing to be the other end of).
DATUM_LABEL_OPTS = {"color": C.text, "position": 0.06, "movable": False}
# The readout strip's own inset. SPACE_XS on the sides matches the plot block's gutter budget;
# SPACE_XXS top/bottom keeps the strip to the two text lines it carries.
READOUT_MARGIN_H = theme.SPACE_XS
READOUT_MARGIN_V = theme.SPACE_XXS
# The short name of each Δ baseline for the READOUT, where the axis label's "(s)" is redundant (the
# value is printed with its own unit two characters later) and the width is horizontal, not the
# vertical slot DELTA_LABEL_REF had to survive. Keyed by the same DELTA_BASELINE_* kinds.
DELTA_SHORT_LABELS = {
    DELTA_BASELINE_BEST: "Δ to best",
    DELTA_BASELINE_IDEAL: "Δ to ideal",
    DELTA_BASELINE_REFERENCE: "Δ to ref",
}
# What the strip says when there is nothing to say yet — and, because this app's interaction model
# is otherwise undiscoverable (see help_dialog's module docstring), the two keys that make it do
# something. Kept SHORT: this line shares a row with the window statistics.
READOUT_HINT = "D: datum cursor · N: next Δ loss"
# ...and while a played corner pass holds the charts on its corner (`hold_frame`), the way back.
HELD_FRAME_HINT = "Esc: whole lap"
# The strip's hover, carrying what the one line has no room for — its slope note quotes a speed, so
# it is built in the chart's unit and re-set when the unit flips (`set_speed_unit`).
READOUT_TIP_HEAD = (
    "Chart readout. The left half is the statistic chosen beside it, over the x-range currently "
    "VISIBLE — zoom or pan and it follows. Press D to drop a datum (second) cursor: the right "
    "half then reports the interval between the two cursors — elapsed time, distance, the value "
    "at each end, their difference, the mean, the min, the max and the rate of change. Press N to "
    "walk the biggest Δ losses of the lap, worst first.")


def readout_tip(unit: str | None = None) -> str:
    """The readout strip's hover in `unit` (km/h default)."""
    return f"{READOUT_TIP_HEAD}\n\n{chart_stats.slope_floor_note(unit)}"


# The window-statistic selector's entries, in `chart_stats.WINDOW_STATS` order. The "stat:" prefix
# mirrors the x-axis combo's "x:" — in a toolbar of four controls a bare "mean" says nothing about
# what it is the mean OF.
STAT_COMBO_TIP = (
    "Which statistic the readout shows for each channel, over the x-range currently VISIBLE on "
    "the charts:\n"
    + "\n".join(f"  · {chart_stats.STAT_SHORT[s]} — {chart_stats.STAT_LABELS[s]}"
                for s in chart_stats.WINDOW_STATS)
    + "\nRange and delta are not the same number: through one corner, range is the whole "
      "entry-to-apex drop and delta is only what you never got back.")


def _axis_title_style() -> dict:
    """The CSS the axis TITLES are set in — the colour, spelled at every call site that writes one.

    An axis title is not styled by the same call as its tick labels, and pyqtgraph gives THREE
    different calls a claim on it. `AxisItem.labelString` bakes `self.labelStyle` into the label's
    HTML, and both `setPen` (the axis LINE) and `setTextPen` (the tick TEXT) end with
    `self.labelStyle['color'] = <their own pen>.color().name()` and re-render it. So whichever of
    the two ran LAST decides what the title paints in.

    Here the line pen ran last (`_apply_axis_pens`, itself re-run on every device-pixel-ratio
    change), so all three titles took C.border — a HAIRLINE colour — and painted rgb(45,50,60) on
    the rgb(33,37,46) plot background: 1.19:1, against 5.7:1 for the tick labels 20 px away and
    8.5:1 for the legend. Functionally invisible; the axis stopped being named.

    Passing the colour EXPLICITLY at every `setLabel` is half the fix, and it is the half that
    documents itself — the other half is `_apply_axis_pens` re-asserting the text pen after the
    line pen, because a kwarg-less `setPen` will otherwise overwrite this again on the next
    palette or screen change. A read, not a constant: `C` is a live palette accessor."""
    return {"color": C.text_dim}


class _SpeedAxis(pg.AxisItem):
    """The speed plot's left axis, with the ESTIMATED pedal strip's slice of the range de-ticked.

    L6-04: with the brake/throttle band on, `_reserve_brake_throttle_space` widens the speed y-range
    downward to give the strip its own empty space — but the axis kept ticking that space in km/h, so
    pyqtgraph printed a `20` label straight through a pedal trace, BELOW the lap's true 28.5 km/h
    minimum. Ticks at or under `band_top` are dropped here, which removes the mark and its label
    together and keeps working after a user pan/zoom (a fixed `setTicks()` list would not).
    `band_top = None` (the toggle off) leaves pyqtgraph's own tick choice completely untouched."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.band_top: float | None = None

    def tickValues(self, minVal, maxVal, size):  # noqa: N802 (pyqtgraph override)
        levels = super().tickValues(minVal, maxVal, size)
        if self.band_top is None:
            return levels
        return [(spacing, [v for v in vals if v > self.band_top]) for spacing, vals in levels]
class PlotsView(QWidget):
    # Scrub signals (pacer-free: emit raw plot-x; app converts/seeks).
    scrubStarted = Signal()
    scrubMoved = Signal(float, str)  # (plot_x, mode) — mode in {'time','distance'} (shared axis)
    scrubEnded = Signal()
    # Fired when the shared x-axis mode flips; app re-pushes sector positions for the new mode (F2).
    modeChanged = Signal(str)  # the new mode: 'time' | 'distance'
    # Which baseline the lower chart is now drawing: one of the DELTA_BASELINE_* kinds. The panel
    # HEADER must follow it, or the bar claims "Δ TO BEST" over an axis that reads "Δ to ideal (s)"
    # (P7) or over a curve measured against another recording entirely (F7 / QA-W2R-03). It carries
    # the KIND rather than an `ideal: bool` for exactly that reason: a two-state flag has nowhere
    # to put the third baseline, so the reference case silently reported itself as "best".
    deltaBaselineChanged = Signal(str)
    # The corner label under the pointer ("C3"), or None when it leaves them — emitted on CHANGE
    # only, from mouse moves (never the playhead tick). CentralView owns the hovered-corner state
    # and pushes it back here (set_corner_emphasis) and to the map; no view talks to another.
    cornerHovered = Signal(object)
    # The frame `hold_frame` held ended because the driver took the x-range over (a pan, a wheel
    # zoom, `N`) or flipped the axis. CentralView ends the pass zoom on the map too.
    heldFrameTaken = Signal()
    # The action the one-lap Δ empty state offers (`set_delta_action`) was clicked. The window
    # decides what it is and does it — the view only knows it was asked.
    deltaActionRequested = Signal()

    def __init__(self, session: Session):
        super().__init__()
        # Before ANY pen is built: pyqtgraph pen widths are in device pixels, so point theme at
        # this widget's device-pixel ratio first (see theme.line_width and `event` below).
        theme.set_pen_scale(self.devicePixelRatioF())
        self.session = session
        # Speed-axis display unit (km/h default); the app pushes the persisted choice via
        # set_speed_unit. Speed VALUES stay km/h — the y-axis label is the only conversion here
        # (the plotted curves are the raw km/h arrays; only the axis LABEL names the unit).
        self._speed_unit = units.DEFAULT_UNIT
        self._lap_ids: list[int] = []
        self._curves: list[tuple[object, object]] = []
        self._delta_curves: list[tuple] = []  # [(lid, xs, ys)] cached for the hover-dot snap
        self._speed_curves: dict = {}  # {lid: (sx, spd)} cached so F5 brake glyphs ride the curve
        # THE OTHER MODE'S x FOR THE SAME 400 SAMPLES, per drawn lap: metres while the charts are in
        # time mode, elapsed-into-lap seconds while they are in distance mode. `session.delta`
        # builds both off ONE normalized-distance grid, so index i is the same piece of track in
        # both — which makes `np.interp(x, sx, cx)` a fractional-index lookup and gives the datum
        # readout the interval's TRUE elapsed time (from the GPS clock via `_lap_arrays`' elapsed
        # column) and its distance, in either mode, with no second conversion API and no ∫ds/v
        # reconstruction of a clock the recording already carries.
        self._companion_x: dict = {}  # {lid: xs in the OTHER axis mode}
        self._time_mode = False  # shared x-axis: distance (default) vs time-into-lap (both plots)
        self._cursor_t: float | None = None  # last applied position; re-placed after refresh()
        self._user_dragging = False  # True between grab and release of either cursor
        self._suppress = False  # guard programmatic setValue from re-emitting a scrub
        # F2: sector boundary guide lines on both plots; positions are (label, x) for the current
        # axis mode, pushed by app via set_sector_lines.
        self._sector_items: list = []
        self._sector_positions: list[tuple[str, float]] = []
        # ...and the corner labels (apex x per corner, same axis), pushed by app via
        # set_corner_labels; the lines they ride, in track order, for the declutter pass.
        self._corner_positions: list[tuple[str, float]] = []
        self._corner_items: list = []
        self._corner_hot: str | None = None      # the emphasised corner (pushed by CentralView)
        self._corner_hovered: str | None = None  # the label under the pointer, last emitted
        # F5 driving channels (brake glyphs + coast bands); data pushed by app, redrawn on fitted axes.
        self._brake_items: list = []
        self._coast_items: list = []
        self._coast_sample = None  # the legend's "coasting" swatch while bands are drawn
        # The compare gain shading between two speed traces (see GAIN_FILL_ALPHA): its two path
        # items, its legend swatches, and the per-sample sign it was built from (for the tests).
        self._gain_items: list = []
        self._gain_samples: list = []
        self._gain_pair: tuple | None = None
        self._gain_x = None
        self._gain_sign = None
        self._brake_data: list = []  # [(positions=[(x,decel)], colour)]
        self._coast_data: list = []  # [(spans=[(x0,x1)], colour)]
        # D3 synthetic brake/throttle band: per-lap (plot_x, intensity[-1..1]); drawn as a sub-track
        # at the bottom of the speed plot when the toggle is on.
        self._brake_throttle_items: list = []
        self._brake_throttle_data: list = []  # [(xs, intensity)]
        # (No ideal-trough slot: the P3 "_keep_ideal_visible" clamp this comment used to describe
        # was deleted with the attribute it cached — see the note beside autoRange() in refresh(),
        # which _draw_ideal now runs before, so the trough is inside the natural fit.)
        # M8: the reserved (band_bottom, band_top) y-range the brake/throttle strip draws into,
        # computed in refresh() from the fitted SPEED-curve span and sitting BELOW the lowest speed
        # trough (None until refresh() has run with the toggle on).
        self._bt_band_range: tuple[float, float] | None = None
        # L6-07/L6-02: the tooltip each chart control carried before _set_control_enabled swapped in
        # a REASON, so the original comes back when the control does. Stashing the live value (rather
        # than a copy of the constructor's string) keeps a tooltip set by whoever mounts the control.
        self._saved_tips: dict = {}
        # --- the instrument layer (see the module docstring) ---
        self._datum_x: float | None = None       # the datum cursor's x, or None while disarmed
        self._window_stat = chart_stats.STAT_CURRENT
        # Cached window statistics, {lid: {"speed": v, "delta": v}}: the five REDUCTIONS do not
        # change on the ~30 Hz tick (the visible range does not move), so they are recomputed only
        # when the range or the curves do — see _recompute_window. `current` is the one that has to
        # follow the playhead, and it is two np.interps.
        self._window_values: dict = {}
        self._window_range: tuple[float, float] | None = None
        # The loss tour: the ranked spans and where in the walk we are. -1 is the resting state —
        # the whole lap in view, no span targeted — and it is also the step AFTER the last span, so
        # one key both walks the tour and gets you back out of it.
        self._loss_spans: list = []
        self._loss_index = -1
        self._loss_dirty = True   # rebuild the ranking on the next press (set by every refresh)
        # The x-range refresh() last FITTED, so leaving the tour can put the whole lap back without
        # re-running a fit that would also move y (see _reset_x_range).
        self._fit_x_range: tuple[float, float] | None = None
        # The corner window a played pass holds the charts on (`hold_frame`), re-framed after every
        # refresh() until released: a lap-boundary crossing in the clip's lead-in re-draws the laps.
        # (x0, x1, context): see frame_span.
        self._held_frame: tuple[float, float, float] | None = None
        # The frozen y-range refresh() fitted, BEFORE any legend headroom — what every legend
        # placement starts from, so a resize re-derives the headroom rather than compounding it.
        self._fit_y_range: tuple[float, float] | None = None
        # Set once the user drags the plate, or pans/zooms the speed chart: from then until the
        # next refresh the placement is theirs, and nothing re-anchors it or re-ranges the axis.
        self._legend_pinned = False
        self._legend_corner = 0       # LEGEND_CORNERS index the plate is anchored at
        self._legend_offset = LEGEND_OFFSET   # ...and the offset it was anchored with

        # x-axis toggle (distance/time). Exposed but mounted by app.py in its consolidated bar.
        self.x_mode_combo = QComboBox()
        self.x_mode_combo.addItems(["x: distance", "x: time"])
        self.x_mode_combo.currentIndexChanged.connect(self._on_mode_changed)

        # The window-statistic selector, same deal: built here (it drives this widget's readout),
        # mounted by central_view next to the x-axis combo it is the sibling of — one says what the
        # x-range MEANS, the other what to report over it.
        self.stat_combo = QComboBox()
        self.stat_combo.addItems([f"stat: {chart_stats.STAT_SHORT[s]}"
                                  for s in chart_stats.WINDOW_STATS])
        self.stat_combo.setToolTip(STAT_COMBO_TIP)
        self.stat_combo.currentIndexChanged.connect(self._on_stat_changed)

        # D1 opt-in: overlay the synthetic IDEAL-lap baseline (lower envelope of the clean laps)
        # on the Δ plot. Default off so the standard Δ-to-best view stays uncluttered. Exposed;
        # central_view mounts it in the charts header next to the x-mode toggle.
        self._show_ideal = False
        # `on_colour` is the ACCESSOR, not a colour: the star has to be the palette's best-sector hue
        # — the same accessor _ideal_line_pen() draws the line with — resolved at paint time, or it
        # freezes out of the colour-blind flip (tests/test_contrast.py pins exactly this pairing).
        self.ideal_btn = ToggleButton(
            "Ideal lap", glyph="ph.star-four", on_colour=theme.best_sector_colour,
            tooltip="Ideal lap: overlay the SYNTHETIC ideal lap's Δ — your quickest time "
                    "through each corner and each straight, stitched together (dashed; it drops "
                    "below the y=0 best-lap line and finishes there, by the whole gap). Not a "
                    "single drivable lap; it shows WHERE your achievable lap is faster than your "
                    "best, and by how much.")
        self.ideal_btn.toggled.connect(self._on_ideal_toggled)

        # D3 opt-in: a SYNTHETIC brake/throttle band under the speed curve. Default off so the
        # speed chart stays clean; mounted by central_view in the charts header next to the
        # ideal-lap toggle. ESTIMATED (we have no pedal sensors — it's the speed-derived g).
        self._show_brake_throttle = False
        self.brake_throttle_btn = ToggleButton(
            "Brake/Throttle", glyph="ph.gauge",
            tooltip="Brake/Throttle band (ESTIMATED): a pedal-style trace under the speed curve, "
                    "inferred from the GPS speed-derivative — Pacer has no pedal sensors. Red "
                    "fills below the line while braking, green above while on power. Derived from "
                    "the same signal as the brake points; not measured.")
        self.brake_throttle_btn.toggled.connect(self._on_brake_throttle_toggled)

        self.glw = pg.GraphicsLayoutWidget()
        # Tight margins so the charts fill the panel. The LEFT and BOTTOM are a floor, not the
        # final value: _budget_axis_gutters measures what the axis titles actually need and
        # widens those two edges (see there).
        self.glw.ci.layout.setContentsMargins(PLOT_INSET, PLOT_INSET, PLOT_INSET, PLOT_INSET)
        self.glw.ci.layout.setSpacing(theme.SPACE_XS)
        # L6-04: the speed plot's own left axis, so the reserved pedal strip can be de-ticked.
        self._speed_axis = _SpeedAxis(orientation="left")
        self.p_speed = self.glw.addPlot(row=0, col=0, axisItems={"left": self._speed_axis},
                                        **NO_PLOT_MENU)
        self.p_delta = self.glw.addPlot(row=1, col=0, **NO_PLOT_MENU)
        # Speed 58 / delta 42 row stretch - delta legible, speed dominant.
        self.glw.ci.layout.setRowStretchFactor(0, 58)
        self.glw.ci.layout.setRowStretchFactor(1, 42)
        self._apply_speed_axis_label()
        # Hide the speed plot's bottom axis: the shared x ticks/label live on the Δ plot only.
        self.p_speed.hideAxis("bottom")
        # Faint gridlines (alpha 0.10) so they read as a quiet backdrop, not a foreground grid.
        self.p_speed.showGrid(x=True, y=True, alpha=0.10)
        leg = self.p_speed.addLegend(offset=LEGEND_OFFSET)  # L6-06: top-RIGHT, the measured-emptiest corner
        self._speed_legend = leg  # L3: kept so refresh() can hide it past LEGEND_MAX_ROWS curves
        # D1: a legend on the Δ plot too, used ONLY by the synthetic ideal-lap entry (lap Δ curves
        # are drawn unnamed there, so it stays a single quiet line item explaining the dashed line).
        self._delta_legend = self.p_delta.addLegend(offset=(8, 8))
        # True while THIS session's ideal has a single donor — one lap quickest through every
        # segment, so the "ideal" is that lap and neither the baseline swap nor the overlay has a
        # stitched curve to show (see IDEAL_IS_ONE_LAP_TIP). Refreshed on every plotted refresh().
        self._ideal_is_one_lap = False
        # ...and True while there is no ideal to overlay AT ALL — `ideal_delta_to_best` is the
        # exact thing `_draw_ideal` needs, so this asks it rather than re-deriving the condition
        # from a second accessor that could drift from it (see NO_IDEAL_TIP). Refreshed on every
        # plotted refresh(), never on the ~30 Hz tick.
        self._ideal_missing = False
        # P7: True while the Δ chart is referenced to the ideal lap instead of the best lap
        # (decided per refresh() — never on the ~30 Hz tick). Drives the y-label + legend wording.
        self._delta_ideal_mode = False
        # ...and the same decision as a KIND, covering the cross-recording reference the bool
        # cannot express (see DELTA_BASELINE_*). Refresh-time only; emitted on change.
        self._delta_baseline_kind = DELTA_BASELINE_BEST
        self.p_delta.setLabel("left", DELTA_LABEL_BEST, **_axis_title_style())
        self.p_delta.setLabel("bottom", "distance (m)", **_axis_title_style())
        # Sub-second deltas otherwise auto-scale to a "(x0.001)" SI prefix; keep plain seconds.
        self.p_delta.getAxis("left").enableAutoSIPrefix(False)
        self.p_delta.showGrid(x=True, y=True, alpha=0.10)
        # Permanently x-linked: same x basis in both modes, so cursors/pan/zoom track.
        self.p_delta.setXLink(self.p_speed)
        self.p_delta.addLine(y=0, pen=zero_line_pen())
        # The one-lap state (DELTA_ONE_LAP_TITLE): the app's empty-state card laid over the Δ plot's
        # axis and view box, leaving the x-axis under it — the speed chart above has none of its
        # own. A child of the view's viewport, so it covers the plot and takes the pointer there (no
        # hover dot on a curve that is not drawn), placed from the plot's scene geometry whenever
        # that moves. Hidden unless refresh() decides there is no baseline.
        self._delta_empty = EmptyState(DELTA_ONE_LAP_TITLE, DELTA_ONE_LAP_BODY,
                                       parent=self.glw.viewport())
        self._delta_empty.actionTriggered.connect(self.deltaActionRequested)
        # The card lies over ONE plot, not a whole pane: 101 px tall at 1280x800 and 138 px in a
        # 900x520 charts pane, against the 48 px the object's pane-sized SPACE_XL inset alone takes
        # top and bottom. SPACE_M there, and the body yields to the room (`_place_delta_empty`).
        self._delta_empty.layout().setContentsMargins(theme.SPACE_XL, theme.SPACE_M,
                                                      theme.SPACE_XL, theme.SPACE_M)
        self._delta_empty.hide()
        self._no_delta_baseline = False
        self.p_delta.geometryChanged.connect(self._place_delta_empty)
        self.p_delta.getViewBox().sigResized.connect(self._place_delta_empty)

        # Axis styling, set once: dim tokens, tabular mono font, fewer ticks.
        for plot, sides in ((self.p_speed, ("left",)), (self.p_delta, ("left", "bottom"))):
            for side in sides:
                ax = plot.getAxis(side)
                ax.setTextPen(C.text_dim)      # the tick labels (see _axis_title_style for the title)
                ax.setTickFont(theme.mono_font(11))  # tabular figures so digits column-align
                ax.setStyle(maxTickLevel=1, hideOverlappingLabels=True)  # fewer, cleaner ticks
        self._apply_axis_pens()
        # Legend: dimmed text on a surface plate (both the speed legend and the Δ ideal-lap one).
        for lg in (leg, self._delta_legend):
            if lg is not None:
                lg.setLabelTextColor(C.text_dim)
                lg.setBrush(LEGEND_BRUSH)
                lg.setPen(legend_pen())
                # L6-06: pyqtgraph implements mouseDragEvent on LegendItem, so the plate has always
                # been movable — but the cursor never changed and nothing said so, which makes the
                # one escape from a plate over your trace completely unhinted.
                lg.setCursor(Qt.OpenHandCursor)
                lg.setToolTip("Drag to move this legend")
        # The speed plate is placed per refresh and per resize (LEGEND_CORNERS) until the user
        # takes it over — by dragging it, or by panning/zooming the chart under it.
        # A resize re-places it once the layout has settled — deferred and coalesced, because the
        # placement can move the y-range, which can re-width the axis, which resizes the plot.
        speed_vb = self.p_speed.getViewBox()
        self._legend_timer = QTimer(self)
        self._legend_timer.setSingleShot(True)
        self._legend_timer.timeout.connect(self._place_speed_legend)
        speed_vb.sigResized.connect(lambda *_: self._legend_timer.start(0))
        speed_vb.sigResized.connect(lambda *_: self._declutter_corner_labels())
        speed_vb.sigRangeChangedManually.connect(self._pin_speed_legend)
        for plot in (self.p_speed, self.p_delta):   # x-linked: a pan on either moves both
            plot.getViewBox().sigRangeChangedManually.connect(self._take_held_frame)
        if leg is not None:
            self._legend_drag = leg.mouseDragEvent
            leg.mouseDragEvent = self._on_legend_drag
        for plot in (self.p_speed, self.p_delta):
            plot.titleLabel.setAttr("color", C.text_dim)
            # P3: drop pyqtgraph's own chrome — the little "A" auto-range button (refresh()
            # FREEZES the range with disableAutoRange, which is exactly what makes pyqtgraph
            # reveal that button on hover) and the right-click plot menu. Mouse pan/zoom stays
            # ON: dragging/scrolling into a corner of the trace is intentional here.
            plot.hideButtons()
            plot.setMenuEnabled(False)

        # Draggable scrub cursors; hoverPen makes the thin dashed line easy to grab.
        self.cur_speed = pg.InfiniteLine(angle=90, movable=True, pen=cursor_pen(),
                                         hoverPen=cursor_hover_pen())
        self.cur_delta = pg.InfiniteLine(angle=90, movable=True, pen=cursor_pen(),
                                         hoverPen=cursor_hover_pen())
        for ln in (self.cur_speed, self.cur_delta):
            ln.setVisible(False)
            ln.setCursor(Qt.SizeHorCursor)  # resize cursor on hover signals "drag me"
        self.p_speed.addItem(self.cur_speed)
        self.p_delta.addItem(self.cur_delta)

        # sigDragged->scrubMoved; sigPositionChangeFinished->scrubEnded. setValue doesn't emit sigDragged.
        self.cur_speed.sigDragged.connect(self._on_speed_dragged)
        self.cur_delta.sigDragged.connect(self._on_delta_dragged)
        self.cur_speed.sigPositionChangeFinished.connect(self._on_drag_finished)
        self.cur_delta.sigPositionChangeFinished.connect(self._on_drag_finished)

        # The DATUM cursor (one line per plot, x-linked like the scrub pair). Movable, but its drag
        # does NOT scrub: a datum is a mark, so dragging it re-measures the interval and seeks
        # nothing — which is also why it needs no coalescing (no video work happens on its moves).
        self.cur_speed_datum = pg.InfiniteLine(angle=90, movable=True, pen=datum_pen(),
                                               hoverPen=datum_hover_pen(),
                                               label="A", labelOpts=dict(DATUM_LABEL_OPTS))
        self.cur_delta_datum = pg.InfiniteLine(angle=90, movable=True, pen=datum_pen(),
                                               hoverPen=datum_hover_pen())
        for ln in (self.cur_speed_datum, self.cur_delta_datum):
            ln.setVisible(False)
            ln.setZValue(10)          # over the curves, under the hover dot
            ln.setCursor(Qt.SizeHorCursor)
            ln.sigDragged.connect(self._on_datum_dragged)
        self.p_speed.addItem(self.cur_speed_datum)
        self.p_delta.addItem(self.cur_delta_datum)
        # ...and the far end's label, which rides the SCRUB cursor and only exists while there is a
        # datum for it to be the other end of. Built once (an InfLineLabel parents itself to its
        # line and follows it) and shown/hidden with the datum.
        self._b_label = pg.InfLineLabel(self.cur_speed, "B", **DATUM_LABEL_OPTS)
        self._b_label.setVisible(False)

        # Hover dot: rides the delta curve under the mouse, showing the delta value (see _on_delta_hover).
        self.hover_dot = pg.ScatterPlotItem(size=9, brush=HOVER_DOT_BRUSH, pen=hover_dot_pen())
        self.hover_dot.setZValue(20)
        self.hover_dot.setVisible(False)
        # On the legends' plate: a label kept inside the plot can land on a curve (wave 37).
        self.hover_label = pg.TextItem(color=C.accent, anchor=(0, 1), fill=LEGEND_BRUSH)
        self.hover_label.setZValue(19)          # under the dot, so its plate never hides it
        self.hover_label.setVisible(False)
        self.p_delta.addItem(self.hover_dot)
        self.p_delta.addItem(self.hover_label)
        self.p_delta.scene().sigMouseMoved.connect(self._on_delta_hover)
        self.p_speed.scene().sigMouseMoved.connect(self._on_corner_hover)

        # E1: empty-state placeholder shown (via the stack) when there are no laps to plot. L6-07:
        # it names the recovery action too, and refresh() switches the three chart controls off with
        # it — they were staying live and inert over a chart that cannot draw anything.
        # The app's ONE empty-state object. This pane is the widest of the four, which is exactly
        # why it needed the object: unbounded, its sentence set 134 characters per line against the
        # map's 57 in the same frame (QA D2-12).
        self._empty = EmptyState(EMPTY_HEADLINE, data_quality.no_laps_body())

        # ---- the readout strip, under the charts ----------------------------------------------
        # UNDER the charts, not on them. Every other numeric surface this panel has tried inside the
        # plot rectangle (the legend plate, the pedal-band caption) hides trace, and L6-06 measured
        # exactly what that costs; a two-line strip in its own space hides none. It also only pays
        # for what it shows: the datum line is hidden until a datum exists, so the resting cost is
        # one text line.
        #
        # `role="Note"` because these ARE the app's secondary text and the role exists for it — and
        # it deliberately declares no font family, so the mono face set here survives it (a readout
        # of columns of digits has to be tabular or the numbers dance as they change).
        self.window_label = QLabel(READOUT_HINT)
        self.datum_label = QLabel("")
        for lb in (self.window_label, self.datum_label):
            lb.setProperty("role", "Note")
            lb.setFont(theme.mono_font(theme.CAPTION))
            lb.setTextInteractionFlags(Qt.TextSelectableByMouse)  # a number you can copy out
            # THE READOUT MUST NEVER WIDEN THE PANEL. A non-wrapping QLabel's minimumSizeHint is
            # its whole text, so left alone these two would push the charts panel's minimum width
            # out by whatever the longest line happened to be — a readout deciding how small the
            # window may get, which is the inversion `central_view` spent a whole ladder undoing.
            # `Ignored` says "give me what is left"; `_fit` then composes to that width.
            lb.setMinimumWidth(0)
            lb.setSizePolicy(QSizePolicy.Ignored, QSizePolicy.Preferred)
        self._apply_readout_tip()   # their hover (re-said on a unit flip)
        self.datum_label.setVisible(False)
        self._readout = QWidget()
        rl = QVBoxLayout(self._readout)
        rl.setContentsMargins(READOUT_MARGIN_H, READOUT_MARGIN_V,
                              READOUT_MARGIN_H, READOUT_MARGIN_V)
        rl.setSpacing(theme.SPACE_XXS)
        rl.addWidget(self.window_label)
        rl.addWidget(self.datum_label)

        # The charts page = the plots plus their readout. A plain QWidget (not a subclass) so the
        # theme's base rule paints it, and no styling of its own.
        page = QWidget()
        pl = QVBoxLayout(page)
        pl.setContentsMargins(0, 0, 0, 0)
        pl.setSpacing(0)
        pl.addWidget(self.glw, 1)
        pl.addWidget(self._readout, 0)

        # The view is now JUST the charts; the x-mode toggle lives in app.py's consolidated bar.
        self._stack = QStackedWidget()
        self._stack.addWidget(page)         # index 0: the charts + their readout
        self._stack.addWidget(self._empty)  # index 1: the empty-state placeholder
        lay = QVBoxLayout(self)
        lay.setContentsMargins(0, 0, 0, 0)
        lay.addWidget(self._stack)

        # LAST, on purpose: the visible x-range drives the window statistics, and `_on_x_range_changed`
        # renders into the two labels above. Subscribing any earlier would let a range change raised
        # by an `addItem` (pyqtgraph autoranges as items arrive) reach a handler whose labels do not
        # exist yet. The two plots are permanently x-linked, so ONE subscription covers both.
        self.p_speed.getViewBox().sigXRangeChanged.connect(self._on_x_range_changed)

    def _on_mode_changed(self, index):
        # CARRY THE DATUM ACROSS THE AXIS FLIP. Its x is in the OLD mode's units — a datum at
        # "620 m" would become "620 s" and land off the chart — but the companion array is exactly
        # the same 400 track positions expressed in the new mode, so one interp moves the mark to
        # where it already was. Done BEFORE the flip, while the old arrays are still the live ones.
        if self._datum_x is not None:
            moved = self._companion_at(self._lap_at_cursor(), self._datum_x)
            self._datum_x = moved  # None (nothing drawn to convert against) disarms it honestly
        self._time_mode = index == 1
        self._take_held_frame()   # its window is in the old axis's units: the whole lap comes back
        self.refresh()
        # Sector positions are mode-dependent; ask app to re-push them for the new mode (F2).
        self.modeChanged.emit(self._axis_mode())

    def _on_stat_changed(self, index):
        """The window-statistic selector moved: re-reduce the visible range and re-render."""
        stats = chart_stats.WINDOW_STATS
        self._window_stat = stats[index] if 0 <= index < len(stats) else stats[0]
        self._recompute_window()
        self._update_readouts()

    def _apply_ideal_icon(self):
        """Re-apply the ideal-lap button's star for the CURRENT palette.

        The tint itself is the ToggleButton's (it holds the best_sector_colour ACCESSOR, so it
        resolves the hue every time it paints the glyph). This stays as the palette-flip hook: the
        window flips the palette and re-renders, and the button has no `toggled` to hear."""
        self.ideal_btn.refresh_glyph()

    def _on_ideal_toggled(self, on: bool):
        """D1: toggle the synthetic ideal-lap baseline overlay on the Δ plot."""
        self._show_ideal = on
        self.refresh()

    def _on_brake_throttle_toggled(self, on: bool):
        """D3: toggle the synthetic brake/throttle band under the speed curve. A full refresh() (not
        just _draw_brake_throttle) because M8 reserves dedicated y-space below the curves for the
        band — the y-range has to be re-fitted (widened when on, tightened back when off), which only
        happens in refresh()'s autorange step."""
        self._show_brake_throttle = on
        self.refresh()

    # ------------------------------------------------------- chart-control enablement
    def _set_control_enabled(self, widget, enabled: bool, reason: str):
        """Enable/disable one chart control, APPENDING `reason` to its tooltip while it is off and
        restoring exactly what it said before when it comes back. Appending, not replacing: the
        charts header elides these controls to their icons and recovers the label from the tooltip,
        so a dead control still has to say what it is."""
        if enabled:
            if widget in self._saved_tips:
                widget.setToolTip(self._saved_tips.pop(widget))
        else:
            base = self._saved_tips.setdefault(widget, widget.toolTip())
            widget.setToolTip(f"{base}\n\n{reason}" if base else reason)
        widget.setEnabled(enabled)

    def _sync_chart_controls(self, *, plotted: bool):
        """The ONE owner of the chart controls' enabled state (called from refresh(), both
        branches), so a control is live exactly when clicking it would change the chart.

        L6-07: with the empty-state placeholder up, all three stayed enabled and latched on over a
        page that cannot redraw — the whole panel was byte-identical after toggling both buttons and
        switching the axis. L6-02: the `Ideal lap` toggle is the same dead end in ONE more state —
        when the best lap is drawn alone the lower chart is ALREADY referenced to the ideal, so
        `_draw_ideal` early-returns and the click changed 0 of 441 077 pixels while the button lit
        amber. And a THIRD: a session whose ideal has a single donor has no stitched curve to draw
        at all, so the overlay would be a flat zero line on top of the baseline. The FOURTH is a
        session with laps and no ideal at all (NO_IDEAL_TIP) — the state the first three left live.
        All four go grey and say why in their own tooltip.

        The four are ordered most-specific-cause first, so a session that is BOTH (say) empty and
        ideal-less names the reason the user can act on."""
        no_data = no_data_tip(self.session) if not plotted else ""
        self._set_control_enabled(self.x_mode_combo, plotted, no_data)
        self._set_control_enabled(self.brake_throttle_btn, plotted, no_data)
        # The window-statistic selector is the same shape of dead end as the x-axis combo: with the
        # empty state up there is no visible range and no channel, so every entry reports "—".
        self._set_control_enabled(self.stat_combo, plotted, no_data)
        if not plotted:
            reason = no_data
        elif self._delta_ideal_mode:
            reason = IDEAL_IS_BASELINE_TIP
        elif self._ideal_is_one_lap:
            reason = IDEAL_IS_ONE_LAP_TIP
        else:
            reason = NO_IDEAL_TIP
        self._set_control_enabled(
            self.ideal_btn,
            plotted and not self._delta_ideal_mode and not self._ideal_is_one_lap
            and not self._ideal_missing, reason)

    # ----------------------------------------------------------- cursor scrub
    def is_dragging(self) -> bool:
        """True while a cursor is being dragged (app suppresses the playback tick then)."""
        return self._user_dragging

    def _axis_mode(self) -> str:
        """The shared x-axis mode: 'time' or 'distance' (the s×best_distance axis)."""
        return "time" if self._time_mode else "distance"

    def _axis_unit(self) -> str:
        """The bare unit for the current x-axis mode ('s' for time, 'm' for distance)."""
        return "s" if self._time_mode else "m"

    def _axis_label(self) -> str:
        """The Δ-plot bottom-axis title for the current mode, e.g. 'time (s)' / 'distance (m)'."""
        return f"{self._axis_mode()} ({self._axis_unit()})"

    def axis_mode(self) -> str:
        """Public read of the current shared-axis mode ('time'|'distance')."""
        return self._axis_mode()

    def _on_speed_dragged(self, *_):
        self._emit_scrub(self.cur_speed.value(), self._axis_mode())

    def _on_delta_dragged(self, *_):
        # Shared axis with the speed plot, so the delta cursor's x converts with the same mode.
        self._emit_scrub(self.cur_delta.value(), self._axis_mode())

    def _emit_scrub(self, x: float, mode: str):
        # _suppress guards a programmatic re-place from looking like a drag.
        if self._suppress:
            return
        if not self._user_dragging:
            self._user_dragging = True
            self.scrubStarted.emit()
        self.scrubMoved.emit(float(x), mode)

    def _on_drag_finished(self, *_):
        if self._user_dragging:
            self._user_dragging = False
            self.scrubEnded.emit()

    def set_laps(self, lap_ids):
        self._lap_ids = list(lap_ids)
        self.refresh()

    def selected_lap_ids(self) -> list[int]:
        """Copy of the lap ids overlaid on the charts."""
        return list(self._lap_ids)

    # ----------------------------------------------------------- the report's still
    def set_document_still(self, *, name_best: bool = True):
        """Make THIS instance a still for a document — the HTML report's chart: no readout strip.
        The strip is the app talking to the person at the keyboard (the "D: datum cursor · N: next
        Δ loss" hint, the live window statistic, the datum interval), and a page has no keyboard
        and no playhead; the report embedded all of it (discovery 3, K3). Called on a throwaway
        copy built for the grab, never on the live chart, so there is nothing to undo.

        `name_best` False is the page's provisional-timing rule (`export_data.best_lap_cue`): the
        best lap's curve is labelled "best lap 0:44.953", by its time, never by its number — the
        report's header withholds which lap that is, so the picture under it must not say."""
        self._readout.setVisible(False)
        self._name_best = name_best

    def drop_delta_pane(self):
        """Take the lower (Δ) chart out of this still: drawn, it would be a flat zero line titled
        with a comparison it is not making (a one-lap session has nothing to compare against).
        The speed chart takes its place and carries the x-axis the Δ chart was carrying."""
        self.glw.ci.removeItem(self.p_delta)
        self.p_delta.hide()
        self._delta_empty.hide()       # the live chart's one-lap card: not part of a still
        self.p_speed.showAxis("bottom")
        self.p_speed.setLabel("bottom", self._axis_label(), **_axis_title_style())
        self._delta_dropped = True

    # ----------------------------------------------------------- the one-lap Δ state
    def delta_is_empty(self) -> bool:
        """True while the Δ plot shows the one-lap state instead of a curve (see refresh())."""
        return self._no_delta_baseline

    def set_delta_action(self, text: str | None, tooltip: str = "") -> None:
        """Offer one action on the one-lap Δ state (None: none). The window offers "Compare with
        your previous PB" exactly when the PB card and the debrief would; a click emits
        `deltaActionRequested`. Kept across refreshes: it is a fact about the library, not the
        selection, and it only shows while the state does."""
        self._delta_empty.set_action(text, tooltip)

    def _place_delta_empty(self, *_args) -> None:
        """Lay the one-lap card over the Δ plot's left axis and view box — not its x-axis, which
        is the only one the two charts have."""
        if not self._delta_empty.isVisibleTo(self.glw.viewport()):
            return
        whole = self.p_delta.sceneBoundingRect()
        box = self.p_delta.getViewBox().sceneBoundingRect()
        area = QRectF(whole.left(), whole.top(), whole.width(), box.bottom() - whole.top())
        card = self._delta_empty
        rect = self.glw.mapFromScene(area).boundingRect()
        card.setGeometry(rect)
        # The title says why and the action (when offered) is the way on, so the body — the other
        # ways on — is what yields when the plot is too short for all three.
        card.set_state(DELTA_ONE_LAP_TITLE, DELTA_ONE_LAP_BODY)
        lay = card.layout()
        if lay.hasHeightForWidth() and lay.totalHeightForWidth(rect.width()) > rect.height():
            card.set_state(DELTA_ONE_LAP_TITLE)

    def delta_baseline_kind(self) -> str:
        """The baseline the lower chart drew at the last refresh: a DELTA_BASELINE_* kind."""
        return self._delta_baseline_kind

    def document_caption(self) -> str:
        """What this chart draws, in its own words, for the line under a still of it: the speed
        legend's lap entries (the laps, their times, which is the baseline), the gain shading as a
        sentence, and the Δ axis's hover (the baseline spelled out). Read from what refresh()
        drew, so it cannot name a lap or a baseline the picture does not show."""
        leg = self._speed_legend
        shading = {GAIN_LEGEND_FASTER.format(lap=self._lap_name(lid))
                   for lid in (self._gain_pair or ())}
        shading |= {GAIN_LEGEND_SLOWER.format(lap=self._lap_name(lid))
                    for lid in (self._gain_pair or ())}
        names = [label.text for _sample, label in (leg.items if leg is not None else [])
                 if label.text not in shading and label.text != GAIN_TIME_MODE_NOTE]
        text = f"Speed of {'; '.join(names) if names else 'no lap'}."
        if self._gain_pair is not None and self._gain_sign is not None:
            this, other = (self._curve_label(lid, False) for lid in self._gain_pair)
            # Only the shadings the chart drew (one legend row per colour that is on it).
            where = [w for s_val, w in ((1, "quicker"), (-1, "slower"))
                     if (self._gain_sign == s_val).any()]
            if where:
                text += (f" The shading between the two traces marks where {this} is "
                         f"{' and where it is '.join(where)} than {other}.")
        if getattr(self, "_delta_dropped", False):
            return text + " No Δ chart: with one lap there is nothing to compare it against."
        return f"{text} Lower chart: {self._delta_axis_tip()}"

    # ----------------------------------------------------------- sector lines (F2)
    def set_sector_lines(self, positions):
        """Set sector guide lines on both charts. positions = [(label, plot-x)] in the current
        mode; [] clears."""
        self._sector_positions = list(positions or [])
        self._draw_sectors()

    def set_corner_labels(self, positions):
        """Label each corner on the speed chart. positions = [(label, apex plot-x)] in the current
        mode, from `Session.corner_plot_positions`; [] clears. Pushed with the sector lines (a
        re-segment or an axis flip), never per tick."""
        positions = list(positions or [])
        if [lb for lb, _x in positions] == [lb for lb, _x in self._corner_positions]:
            # The same corners on a new axis (an x-mode flip): move the lines, build nothing.
            self._corner_positions = positions
            for ln, (_label, x) in zip(self._corner_items, positions, strict=True):
                ln.setValue(float(x))
            self._declutter_corner_labels()
            return
        self._corner_positions = positions
        for item in self._corner_items:
            self.p_speed.removeItem(item)
        self._corner_items = []
        for label, x in self._corner_positions:
            ln = pg.InfiniteLine(pos=float(x), angle=90, pen=pg.mkPen(None), label=label,
                                 labelOpts={"color": CORNER_LABEL_COLOR, **CORNER_LABEL_OPTS})
            ln.setZValue(-5)  # with the sector guides: behind the curves, the cursor, the legend
            # Built ONCE per push and kept across refresh(): `ignoreBounds` keeps them out of the
            # fit the sector lines have to be torn down for, so a lap switch rebuilds nothing.
            self.p_speed.addItem(ln, ignoreBounds=True)
            self._corner_items.append(ln)
        # New items: re-apply the emphasis to the corner that still carries the label, if any.
        hot, self._corner_hot = self._corner_hot, None
        self.set_corner_emphasis(hot)
        self._declutter_corner_labels()

    def set_corner_emphasis(self, label: str | None):
        """Emphasise one corner's label ("C3"; None / unknown clears): the hot colour plus a dotted
        guide down through the speed plot. Pushed by CentralView on a hover or a corner-row ring —
        display-only, and a no-op when nothing changes. A label the declutter dropped stays
        dropped: the emphasis rides the item, so it shows if a zoom brings the label back."""
        if label == self._corner_hot:
            return
        self._corner_hot = label
        for ln in self._corner_items:
            hot = ln.label.toPlainText() == label
            ln.label.setColor(CORNER_LABEL_HOT_COLOR if hot else CORNER_LABEL_COLOR)
            ln.setPen(corner_guide_pen() if hot else pg.mkPen(None))
        self._fit_corner_guide()

    def _fit_corner_guide(self):
        """Run the hot corner's guide from just under its own label (it must not strike its
        label through) to the bottom of the speed plot — stopping short of the legend plate where
        the plate sits across it. Re-fitted wherever the labels are re-decluttered (a resize, an
        x-range change, a legend placement), so the span follows the plate; never per tick."""
        hot = next((ln for ln in self._corner_items
                    if ln.label.toPlainText() == self._corner_hot), None)
        if hot is None:
            return
        box = self.p_speed.getViewBox().sceneBoundingRect()
        if box.height() <= 0:
            return
        lab = hot.label.sceneBoundingRect()
        top, bottom = lab.bottom() + 2.0, box.bottom()
        leg = self._speed_legend
        if leg is not None and leg.isVisible():
            plate = leg.sceneBoundingRect()
            if plate.left() <= lab.center().x() <= plate.right():
                if plate.center().y() < box.center().y():
                    top = max(top, plate.bottom() + 2.0)
                else:
                    bottom = min(bottom, plate.top() - 2.0)
        # A vertical InfiniteLine's span is a fraction of the view's height, from the bottom up.
        lo = min(max((box.bottom() - bottom) / box.height(), 0.0), 1.0)
        hi = min(max((box.bottom() - top) / box.height(), lo), 1.0)
        for ln in self._corner_items:
            span = (lo, hi) if ln is hot else (0, 1)
            if ln.span != span:
                ln.setSpan(*span)
                # setSpan keeps the cached bounding rect, which is what the line paints along:
                # without this the span is stored and never drawn.
                ln.viewTransformChanged()

    def corner_emphasis(self) -> str | None:
        """The corner label currently emphasised (see set_corner_emphasis)."""
        return self._corner_hot

    def corner_at(self, scene_pos) -> str | None:
        """The PAINTED corner label under `scene_pos` (a scene point), or None. O(corners), and
        cheaper still off the label row: a point outside the speed plot is rejected first."""
        if not self._corner_items or not self.p_speed.sceneBoundingRect().contains(scene_pos):
            return None
        pad = CORNER_HOVER_PAD_PX
        for ln in self._corner_items:
            if ln.isVisible() and ln.label.sceneBoundingRect().adjusted(
                    -pad, -pad, pad, pad).contains(scene_pos):
                return ln.label.toPlainText()
        return None

    def forget_corner_hover(self):
        """Forget what cornerHovered last said, without emitting (CentralView's state was just
        reset by a rebuild): the next move over a corner names it again."""
        self._corner_hovered = None

    def _set_corner_hovered(self, label: str | None):
        if label != self._corner_hovered:
            self._corner_hovered = label
            self.cornerHovered.emit(label)

    def _on_corner_hover(self, scene_pos):
        self._set_corner_hovered(self.corner_at(scene_pos))

    def _clear_sectors(self):
        for plot, item in self._sector_items:
            plot.removeItem(item)
        self._sector_items = []

    def corner_labels_shown(self) -> list[tuple[str, float]]:
        """(label, x) of every corner label currently painted (after the declutter)."""
        return [(ln.label.toPlainText(), float(ln.value()))
                for ln in self._corner_items if ln.isVisible()]

    def _declutter_corner_labels(self):
        """Show a corner label only where it is inside the view and clear of the labels already
        kept, of every sector caption and of the legend plate when it sits on the top edge, walking
        in track order; the rest are hidden, never overlapped or nudged off their apex. Pixel
        widths come from the labels themselves (a TextItem ignores the view transform, so its
        bounding rect IS pixels). Runs on a corner push, a refresh, an x-range change, a resize and
        a legend placement — never on the playhead tick."""
        if not self._corner_items:
            return
        vb = self.p_speed.getViewBox()
        (x0, x1), width = vb.viewRange()[0], vb.boundingRect().width()
        if x1 <= x0 or width <= 0:
            return
        px = width / (x1 - x0)
        taken = []   # [(left_px, right_px)] already occupied along the top edge
        for plot, ln in self._sector_items:
            if plot is self.p_speed and getattr(ln, "label", None) is not None:
                left = (float(ln.value()) - x0) * px      # sector captions sit RIGHT of the line
                taken.append((left, left + ln.label.boundingRect().width()))
        leg = self._speed_legend
        if leg is not None and leg.isVisible():
            # The plate is opaque: a label under it is a label nobody can read (C7 under the
            # top-right plate on a real 7-corner lap). Only while the plate reaches the label row.
            box, plate = vb.sceneBoundingRect(), leg.sceneBoundingRect()
            row = max((ln.label.boundingRect().height() for ln in self._corner_items), default=0)
            if plate.top() < box.top() + row + CORNER_LABEL_GAP_PX:
                taken.append((plate.left() - box.left(), plate.right() - box.left()))
        for ln in self._corner_items:
            half = ln.label.boundingRect().width() / 2
            mid = (float(ln.value()) - x0) * px
            box = (mid - half - CORNER_LABEL_GAP_PX, mid + half + CORNER_LABEL_GAP_PX)
            ok = (box[0] >= -CORNER_LABEL_GAP_PX and box[1] <= width + CORNER_LABEL_GAP_PX
                  and all(box[1] <= a or box[0] >= b for a, b in taken))
            ln.setVisible(ok)
            if ok:
                taken.append((box[0] + CORNER_LABEL_GAP_PX, box[1] - CORNER_LABEL_GAP_PX))
        self._fit_corner_guide()

    def _draw_sectors(self):
        """(Re)draw cached sector lines: label on the speed plot top only, behind the cursor. The
        corner labels share that edge, so they are re-decluttered against the new captions."""
        self._clear_sectors()
        self._draw_sector_lines()
        self._declutter_corner_labels()

    def _draw_sector_lines(self):
        if not self._sector_positions:
            return
        for label, x in self._sector_positions:
            for plot in (self.p_speed, self.p_delta):
                # Label on the speed plot only (delta panel is too small).
                text = label if plot is self.p_speed else None
                ln = pg.InfiniteLine(
                    pos=float(x), angle=90, pen=sector_line_pen(), label=text,
                    labelOpts={"color": SECTOR_LABEL_COLOR, "position": 0.96, "movable": False},
                )
                ln.setZValue(-5)  # behind the curves + cursor; a subtle backdrop
                plot.addItem(ln)
                self._sector_items.append((plot, ln))

    # ----------------------------------------------------- driving channels (F5)
    def set_brake_markers(self, brake_data):
        """Set brake glyphs. brake_data = [(positions=[(x,decel)], colour[, lap_id])]; [] clears.

        L4: each entry MAY carry the lap id it belongs to (3-tuple). When present the glyphs ride
        THAT lap's own cached speed curve, so in a multi-lap overlay every lap's glyphs sit on their
        own line (a glyph can't land on a neighbour's trough). Without the id (2-tuple, legacy /
        single-lap) they fall back to the nearest cached curve as before."""
        self._brake_data = list(brake_data or [])
        self._draw_driving()

    def set_coasting_spans(self, coast_data):
        """Set coast bands. coast_data = [(spans=[(x0,x1)], colour)]; [] clears."""
        self._coast_data = list(coast_data or [])
        self._draw_driving()

    def set_brake_throttle(self, bt_data):
        """D3: set the synthetic brake/throttle band data. bt_data = [(xs, intensity[-1..1])] per
        lap (xs on the shared axis); [] clears. Only rendered while the toggle is on."""
        self._brake_throttle_data = list(bt_data or [])
        # M8: while the band is ON, new data changes the reserved-space decision (empty ↔ present),
        # so re-fit the y-range via refresh() to (re)reserve the strip. Off: a cheap draw no-op.
        if self._show_brake_throttle:
            self.refresh()
        else:
            self._draw_brake_throttle()

    def _clear_driving(self):
        for item in self._brake_items:
            self.p_speed.removeItem(item)
        for item in self._coast_items:
            self.p_speed.removeItem(item)
        self._brake_items = []
        self._coast_items = []
        if self._coast_sample is not None and self._speed_legend is not None:
            self._speed_legend.removeItem(self._coast_sample)
        self._coast_sample = None

    def _draw_driving(self):
        """(Re)draw brake glyphs (riding the speed curve) + coast bands from cached data."""
        self._clear_driving()
        # Coast bands first so the brake glyphs draw above them.
        fill = pg.mkColor(C.text_muted)
        fill.setAlpha(COAST_FILL_ALPHA)
        for spans, _colour in self._coast_data:
            for x0, x1 in spans:
                region = pg.LinearRegionItem(
                    values=(float(x0), float(x1)), orientation="vertical",
                    brush=pg.mkBrush(fill), pen=COAST_PEN, movable=False)
                region.setZValue(-4)  # above sector lines, below the curves
                self.p_speed.addItem(region)
                self._coast_items.append(region)
        # The bands are NAMED in the legend: unnamed grey columns on a speed trace read as the
        # corners (the cooler-2026-11 tour read them exactly so), and they are where the lap
        # coasted. A square swatch in their own fill, only while there is a band to explain.
        if self._coast_items and self._speed_legend is not None:
            self._coast_sample = pg.BarGraphItem(x=[0], height=[0], width=0,
                                                 brush=pg.mkBrush(fill), pen=COAST_PEN)
            self._speed_legend.addItem(self._coast_sample, COAST_LEGEND_LABEL)
            self._legend_timer.start(0)  # the plate grew a row: re-place it
        for entry in self._brake_data:
            # L4: entries are (positions, colour) or (positions, colour, lap_id). With a lap id the
            # glyphs ride THAT lap's own cached curve; without one they fall back to the nearest curve.
            positions, colour = entry[0], entry[1]
            lap_id = entry[2] if len(entry) > 2 else None
            if not positions:
                continue
            spots = []
            for x, decel in positions:
                # Glyph y = speed at this x, on this lap's own curve (or nearest as a fallback).
                y = self._speed_at_x(float(x), lap_id=lap_id)
                if y is None:
                    continue
                spots.append({"pos": (float(x), y), "size": theme.brake_glyph_size(decel)})
            if not spots:
                continue
            # U10: the glyph carries the lap's identity in SHAPE as well as hue (theme.SERIES_SYMBOL)
            # — #156 gave the curves and the legend a per-slot dash, but a filled marker has no
            # stroke to dash, so on this layer hue was the only cue and two of the six identity
            # colours are one colour for a deuteranope. The canvas-coloured outline is the other
            # half of it: with pen=None, glyphs from different laps fuse edge-to-edge in a braking
            # zone into a single blob, and shape can only be read if the edges are.
            dots = pg.ScatterPlotItem(
                symbol=theme.series_symbol(colour), brush=pg.mkBrush(colour), pxMode=True,
                pen=pg.mkPen(C.canvas, width=theme.line_width(1)))
            dots.addPoints(spots)
            dots.setZValue(8)  # above curves + coast band, below the cursor
            self.p_speed.addItem(dots)
            self._brake_items.append(dots)

    def _clear_gain_shading(self):
        for item in self._gain_items:
            self.p_speed.removeItem(item)
        if self._speed_legend is not None:
            for sample in self._gain_samples:
                self._speed_legend.removeItem(sample)
        self._gain_items, self._gain_samples = [], []
        self._gain_pair = self._gain_x = self._gain_sign = None

    def gain_pair(self, draw_ids=None) -> tuple | None:
        """The two laps the gain shading compares, THIS lap first: the selected pair (compare pins
        exactly two), else the two curves drawn when there are exactly two (one lap + its
        baseline). Anything else is not a pair, and is not shaded."""
        if len(self._lap_ids) == 2:
            return tuple(self._lap_ids)
        if draw_ids is not None and len(draw_ids) == 2:
            return tuple(draw_ids)
        return None

    def _add_gain_sample(self, colour, label: str):
        if self._speed_legend is None:
            return
        sample = pg.BarGraphItem(x=[0], height=[0], width=0,
                                 brush=pg.mkBrush(colour) if colour is not None else None,
                                 pen=pg.mkPen(None))
        self._speed_legend.addItem(sample, label)
        self._gain_samples.append(sample)

    def _draw_gain_shading(self, draw_ids, speed, delta, x_mode: str, companion=None):
        """Shade between the pair's speed traces where the first lap gains (green) or loses (red)
        — see GAIN_FILL_ALPHA for the one-source rule and why this is distance-only.

        `companion` is refresh()'s `delta()` result in the OTHER axis mode. In time mode the
        signs are still worked out — on the distance grid, where they are honest — only to decide
        whether the legend says why nothing is drawn: the note appears when distance mode WOULD
        shade something, never as a fixture of every two-curve chart."""
        pair = self.gain_pair(draw_ids)
        if x_mode == "distance":
            dist, t_src = (speed, delta), self._companion_x
        else:
            if companion is None:
                return
            dist = (companion[1], companion[2])
            t_src = {lid: xs for lid, (xs, _v) in speed.items()}   # time mode's x IS the time
        sign = self._pair_signs(pair, *dist, t_src)
        if sign is None or not sign.any():
            return
        this = pair[0]
        if x_mode != "distance":
            # Hidden, and SAID: a blank swatch row naming why, so the shading's absence is a rule
            # the reader can see rather than a feature that silently went away.
            self._add_gain_sample(None, GAIN_TIME_MODE_NOTE)
            return
        sx = speed[this][0]
        self._gain_pair, self._gain_x, self._gain_sign = pair, np.asarray(sx, float), sign
        # The displayed curves (the unit conversion is applied once, in refresh) bound the fill.
        a, b = self._speed_curves[this][1], self._speed_curves[pair[1]][1]
        upper, lower = np.maximum(a, b), np.minimum(a, b)
        for s_val, colour, label in ((1, theme.ahead_colour(), GAIN_LEGEND_FASTER),
                                     (-1, theme.behind_colour(), GAIN_LEGEND_SLOWER)):
            if not (sign == s_val).any():
                continue   # a legend row only for a colour that is on the chart
            fill = pg.mkColor(colour)
            fill.setAlpha(GAIN_FILL_ALPHA)
            item = QGraphicsPathItem(_gain_path(sx, upper, lower, sign == s_val))
            item.setBrush(pg.mkBrush(fill))
            item.setPen(pg.mkPen(None))
            item.setZValue(-3)   # above the coast bands (-4), under every curve
            item.setToolTip(gain_tip(self._speed_unit))
            self.p_speed.addItem(item, ignoreBounds=True)
            self._gain_items.append(item)
            self._add_gain_sample(fill, label.format(lap=self._lap_name(this)))

    @staticmethod
    def _pair_signs(pair, speed, delta, t_src):
        """`gain_signs` for `pair` on one distance grid, or None when the pair is not on one."""
        if pair is None or any(lid not in speed or lid not in delta for lid in pair):
            return None
        this, other = pair
        sx, v_this = speed[this]
        ox, v_other = speed[other]
        t_this = t_src.get(this)
        if t_this is None or len(t_this) != len(sx) or len(ox) != len(sx) \
                or len(delta[this][1]) != len(sx) or len(delta[other][1]) != len(sx) \
                or not np.allclose(ox, sx):
            return None   # not one shared grid: nothing honest to shade
        return gain_signs(t_this, delta[this][1], delta[other][1], v_this, v_other)

    def _clear_brake_throttle(self):
        for item in self._brake_throttle_items:
            self.p_speed.removeItem(item)
        self._brake_throttle_items = []

    def _pin_speed_legend(self, *_):
        self._legend_pinned = True

    def _on_legend_drag(self, ev):
        self._legend_pinned = True
        self._legend_drag(ev)

    def _place_speed_legend(self, *_):
        """Anchor the speed legend where `place_legend` says — the first corner clear of every
        curve and brake glyph under it, else the one needing the least BOUNDED headroom, else (the
        legend yields) the one covering the fewest samples on the data's own range — and set the
        frozen y-range to match. Refresh- and resize-time only, never per tick; a no-op once the
        user has moved the plate or the chart (`_legend_pinned`)."""
        leg = self._speed_legend
        if (leg is None or not leg.isVisible() or self._legend_pinned
                or self._fit_y_range is None or not self._speed_curves):
            return
        vb = self.p_speed.getViewBox()
        box, plate = vb.boundingRect(), leg.boundingRect()
        xs = np.concatenate([np.asarray(c[0], float) for c in self._speed_curves.values()])
        ys = np.concatenate([np.asarray(c[1], float) for c in self._speed_curves.values()])
        ok = np.isfinite(xs) & np.isfinite(ys)
        # The corner labels own the top edge's first row: a TOP-corner plate starts below it, so
        # it can never blanket them (an opaque plate over C5-C7 hid three of seven at grid size).
        row = (max(ln.label.boundingRect().height() for ln in self._corner_items)
               if self._corner_items else 0.0)
        placed = place_legend(xs[ok], ys[ok], vb.viewRange()[0], self._fit_y_range,
                              (box.width(), box.height()), (plate.width(), plate.height()),
                              row=row, skip_bottom=self._bt_band_range is not None, floor=0.0)
        if placed is None:
            return
        k, rng, offset = placed
        item, parent, _offset = LEGEND_CORNERS[k]
        if (k, offset) != (self._legend_corner, self._legend_offset):
            self._legend_corner, self._legend_offset = k, offset
            leg.anchor(item, parent, offset)
        now = vb.viewRange()[1]
        if abs(now[0] - rng[0]) > 1e-6 or abs(now[1] - rng[1]) > 1e-6:
            vb.setYRange(*rng, padding=0)
        self._declutter_corner_labels()   # the plate may have moved onto (or off) a label

    def _reserve_brake_throttle_space(self):
        """M8: when the brake/throttle band is on, drop the speed plot's y lower bound so the band
        gets its OWN empty strip below the lowest speed trough — the speed curve can never enter it.

        Runs on the freshly-fitted (autoRange'd) speed range, so `smin` is the true speed minimum
        (plus pyqtgraph's small padding). Reserves a gap + a band-height slice, both fractions of the
        FITTED speed span, and widens the view down to `smin - gap - height`. Caches the reserved
        (band_bottom, band_top) window for _draw_brake_throttle. No-op (and clears the cache) when the
        toggle is off or there's nothing to draw, so a normal refresh keeps the tight autorange fit."""
        self._bt_band_range = None
        self._speed_axis.band_top = None  # L6-04: no strip -> pyqtgraph's own ticks, untouched
        if not self._show_brake_throttle or not self._brake_throttle_data:
            return
        vb = self.p_speed.getViewBox()
        (smin, smax) = vb.viewRange()[1]
        span = smax - smin
        if span <= 0:
            return
        gap = BT_GAP_FRAC * span
        height = BT_TRACK_FRAC * span
        band_top = smin - gap          # a clear gap under the lowest speed trough
        band_bottom = band_top - height
        self._bt_band_range = (band_bottom, band_top)
        # L6-04: the strip is a pedal estimate, not a speed — stop the km/h axis ticking through it.
        self._speed_axis.band_top = band_top
        # Widen the frozen view down to include the reserved strip; keep the top pinned to smax.
        vb.setYRange(band_bottom, smax, padding=0)

    def _draw_brake_throttle(self):
        """D3: (re)draw the synthetic brake/throttle band as a sub-track in its OWN reserved strip
        below the speed curves (see _reserve_brake_throttle_space, M8). Intensity in [-1,1] maps onto
        the strip: brake fills DOWN from the strip's mid-line toward red, throttle fills UP toward
        green, so it reads like a pedal trace under the speed curve. No-op when the toggle is off or
        there's no data. Drawn after the reservation + autorange freeze (called from refresh) so the
        strip is placed in the frozen reserved window; re-pinned each refresh."""
        self._clear_brake_throttle()
        if not self._show_brake_throttle or not self._brake_throttle_data:
            return
        band = self._bt_band_range
        if band is None:
            return
        band_bottom, band_top = band
        # The strip: the reserved [band_bottom, band_top] window, with its zero (lift/cruise) line
        # through the middle so brake fills below it and throttle above. half spans mid→edge.
        y0 = band_bottom
        half = 0.5 * (band_top - band_bottom)
        mid = y0 + half
        # Resolve the fill hues from the ACTIVE palette at draw time so the band follows a
        # colour-blind flip (behind=red/orange, ahead=green/blue) — matching the Δ readout + rainbow.
        brake_fill = pg.mkColor(theme.behind_colour())
        brake_fill.setAlpha(BT_FILL_ALPHA)
        thr_fill = pg.mkColor(theme.ahead_colour())
        thr_fill.setAlpha(BT_FILL_ALPHA)
        for xs, intensity in self._brake_throttle_data:
            xs = np.asarray(xs, float)
            inten = np.asarray(intensity, float)
            n = min(len(xs), len(inten))
            if n < 2:
                continue
            xs, inten = xs[:n], inten[:n]
            ys = mid + np.clip(inten, -1.0, 1.0) * half  # -1 -> y0 (full brake), +1 -> mid+half (full throttle)
            base = pg.PlotDataItem(xs, np.full(n, mid), pen=BT_PEN)
            curve = pg.PlotDataItem(xs, ys, pen=BT_PEN)
            # Two fills off the same mid baseline: red below (braking), green above (throttle).
            for thresh, fill in ((np.minimum(ys, mid), brake_fill),
                                 (np.maximum(ys, mid), thr_fill)):
                edge = pg.PlotDataItem(xs, thresh, pen=BT_PEN)
                region = pg.FillBetweenItem(base, edge, brush=pg.mkBrush(fill))
                region.setZValue(-3)  # above coast bands, below the speed curves
                self.p_speed.addItem(region)
                self._brake_throttle_items.append(region)
            curve.setZValue(-2)
            self.p_speed.addItem(curve)
            self._brake_throttle_items.append(curve)
        # The band's zero/cruise reference line.
        zero = pg.InfiniteLine(pos=mid, angle=0, pen=bt_baseline_pen())
        zero.setZValue(-3)
        self.p_speed.addItem(zero)
        self._brake_throttle_items.append(zero)
        # L6-04: caption the strip in its own space, now that the de-ticked axis no longer labels it.
        # Anchored bottom-left INSIDE the band, on the same surface plate the legend uses so it stays
        # readable over the fills. Positioned in view coords on the already-frozen range.
        x0, x1 = self.p_speed.getViewBox().viewRange()[0]
        caption = pg.TextItem(BT_CAPTION, color=C.text_dim, anchor=(0, 1), fill=LEGEND_BRUSH)
        caption.setPos(x0 + 0.015 * (x1 - x0), band_bottom)
        caption.setZValue(-1)  # above the fills + the band curve, below the speed traces
        self.p_speed.addItem(caption)
        self._brake_throttle_items.append(caption)

    def _speed_at_x(self, x: float, lap_id: int | None = None):
        """Interpolated speed-curve y at plot-x x. L4: with a lap_id, anchor to THAT lap's own cached
        curve (so a multi-lap overlay's glyphs each ride their own line, not a neighbour's trough);
        without one, fall back to the nearest cached curve. None if the target curve isn't drawn."""
        if lap_id is not None:
            sx_spd = self._speed_curves.get(lap_id)
            if sx_spd is None or len(sx_spd[0]) < 2:
                return None
            sx, spd = sx_spd
            return float(np.interp(x, sx, spd))
        best_y = None
        best_dx = None
        for sx, spd in self._speed_curves.values():
            if len(sx) < 2:
                continue
            # np.interp clamps to ends; pick the curve whose x-range is closest.
            dx = 0.0 if sx[0] <= x <= sx[-1] else min(abs(x - sx[0]), abs(x - sx[-1]))
            if best_dx is None or dx < best_dx:
                best_dx = dx
                best_y = float(np.interp(x, sx, spd))
        return best_y

    def _apply_speed_axis_label(self):
        """Name the speed y-axis in the current display unit ('speed (km/h)' / 'speed (mph)')."""
        self.p_speed.setLabel("left", f"speed ({units.speed_label(self._speed_unit)})",
                              **_axis_title_style())

    def _apply_readout_tip(self):
        """Say the readout strip's hover in the current display unit: the one unit-bearing text set
        once at construction (its slope note quotes the speed noise) that no refresh rebuilds. The
        gain shading's hover needs nothing: its items are redrawn, in the new unit, by every
        refresh."""
        for lb in (self.window_label, self.datum_label):
            lb.setToolTip(readout_tip(self._speed_unit))

    def set_speed_unit(self, unit: str):
        """Switch the speed display unit live: re-label the y-axis and re-plot so the curves carry
        the converted values. Called by the window's Units toggle. No-op if unchanged."""
        unit = units.normalize_unit(unit)
        if unit == self._speed_unit:
            return
        self._speed_unit = unit
        self._apply_speed_axis_label()
        self._apply_readout_tip()
        self.refresh()

    def refresh_palette(self):
        """Re-render the charts after a colour-blind-palette flip so the SEMANTIC-hue surfaces follow
        it: the BEST-LAP curve, the brake/throttle band (behind/ahead fills) and the synthetic
        ideal-lap line (best-sector hue) all read the palette accessors at draw time, so a plain
        refresh() re-pens them. The identity lap-curve palette (CHART_SERIES) is palette-independent
        BY DESIGN — it says which lap, not who is faster — so those curves are just redrawn; their
        accessibility comes from the per-slot dash pattern instead (SERIES_DASH, L6-03), which needs
        no palette at all. The ideal-button star is an ICON, not a drawn item, so it needs its own
        re-tint."""
        self._apply_ideal_icon()
        self.refresh()

    # ------------------------------------------------------- axis gutters (the clipped titles)
    def _budget_axis_gutters(self) -> tuple[int, int]:
        """Reserve what `speed (km/h)`, `Δ to ideal (s)` and `distance (m)` actually measure.

        All the reasoning — pyqtgraph's 0.8-of-the-bounding-box reserve, its 5 px outward nudge, the
        scene-vs-viewport slice the focus-ring border costs, and why the number is measured rather
        than fixed — is in widgets.budget_plot_gutters, which the Stats page's friction circle
        shares. Both surfaces were clipped by the same arithmetic, so both read it from one place."""
        return budget_plot_gutters(self.glw, self.glw.ci.layout,
                                   (self.p_speed, self.p_delta), inset=PLOT_INSET)

    def _budget_min_height(self) -> int:
        """Declare the height at which BOTH y-axis titles still fit their own axis.

        The gutter budget above buys the titles room ACROSS the axis; this buys them room ALONG
        it. Without it the two rotated titles overprinted each other in one 24x49.5 px column at
        the app's own window minimum, and half of `speed (km/h)` was outside the viewport — a
        title-vs-axis LENGTH problem no margin can fix. The reasoning, the measurement and why it
        is a minimum rather than a degradation ladder are in widgets.budget_plot_min_height.

        The cost is stated: it takes the app's minimum window height from 414 px to ~530. That is
        the honest reading of the measurement — 414 px is not a height two stacked labelled charts
        fit in — and it is a size no display is."""
        return budget_plot_min_height(self.glw, self.glw.ci.layout,
                                      (self.p_speed, self.p_delta))

    def resizeEvent(self, event):
        """Re-budget the axis gutters once the charts have a real size.

        The overhang itself is size-independent, but the FIRST measurement is not trustworthy: at
        construction the scene has not been laid out, so the axes report a nominal height and the
        titles have not been placed against it yet. Re-asking after every resize is what makes the
        first painted frame correct as well as the second, and it costs nothing — the write is
        guarded on the value actually changing."""
        super().resizeEvent(event)
        self._budget_axis_gutters()
        self._budget_min_height()
        # The readout lines are composed to the width they actually have (see `_fit`), so a resize
        # is exactly when the optional segments come back or go away.
        self._update_readouts()

    def _apply_axis_pens(self):
        """Pen the axis lines, ticks and GRIDLINES at the current device-pixel ratio.

        An explicit width, not the bare colour token: handed a colour, pyqtgraph builds its own
        width-1 COSMETIC pen — i.e. one DEVICE pixel — and that same pen draws the grid (AxisItem
        falls back from tickPen() to pen() and only re-alphas it per level). That is why the grid
        measured 0.5 logical px on a Retina panel while the axis numerals beside it scaled."""
        for plot, sides in ((self.p_speed, ("left",)), (self.p_delta, ("left", "bottom"))):
            for side in sides:
                ax = plot.getAxis(side)
                ax.setPen(pg.mkPen(C.border, width=theme.line_width(1)))
                # ...and then re-assert the TEXT pen, which is not decoration here: AxisItem.setPen
                # ends by writing ITS pen's colour into `labelStyle` and re-rendering the label, so
                # the line above has just repainted the axis TITLE in the hairline colour (1.19:1 —
                # see _axis_title_style). setTextPen writes the same key from the text colour, so
                # running it second is what puts the title back at the tick labels' 5.7:1. Runs on
                # every DPR change, which is exactly when this used to be undone again.
                ax.setTextPen(C.text_dim)

    def event(self, ev):
        """Re-pen when the window moves to a screen with a different device-pixel ratio.

        A pyqtgraph pen width is in DEVICE pixels (theme.line_width), so the correct width depends
        on the screen the window is currently on — drag the window from the Retina panel to an
        external monitor and every chart line would otherwise stay at the old screen's weight
        (double on the way out, half on the way back). Qt delivers DevicePixelRatioChange on that
        move; point theme at the new ratio and redraw. The cursor pens are re-applied explicitly
        because refresh() does not rebuild the InfiniteLines, only the curves."""
        if ev.type() == QEvent.Type.DevicePixelRatioChange:
            if theme.set_pen_scale(self.devicePixelRatioF()):
                self._apply_axis_pens()
                for ln in (self.cur_speed, self.cur_delta):
                    ln.setPen(cursor_pen())
                    ln.setHoverPen(cursor_hover_pen())
                for ln in (self.cur_speed_datum, self.cur_delta_datum):
                    ln.setPen(datum_pen())
                    ln.setHoverPen(datum_hover_pen())
                self.hover_dot.setPen(hover_dot_pen())
                hot, self._corner_hot = self._corner_hot, None   # re-pen the corner guide
                self.set_corner_emphasis(hot)
                self.refresh()
        return super().event(ev)

    def refresh(self):
        for plot, curve in self._curves:
            plot.removeItem(curve)
        self._curves = []
        # D1: clear + hide the Δ ideal-lap legend; _draw_ideal re-adds + reveals it only when on.
        self._delta_legend.clear()
        self._delta_legend.setVisible(False)
        self._hide_hover()
        self._delta_curves = []  # [(lid, xs, ys)] for the hover-dot nearest-sample snap
        self._speed_curves = {}  # {lid: (sx, spd)} rebuilt below; F5 brake glyphs ride these
        self._companion_x = {}   # {lid: the same samples' x in the OTHER mode} rebuilt below
        # The selection / axis / baseline may all have changed, so the loss ranking is stale and the
        # tour is back at its resting step. Re-ranked lazily on the next `N`, never here: refresh()
        # runs on every lap-table click and the ranking is only ever read by that key.
        self._loss_spans = []
        self._loss_index = -1
        self._loss_dirty = True
        # Clear sector lines + driving items up front: a stale item left in place would be caught
        # by the autoRange fit below (like the cursor) and stretch the frozen range; both are
        # redrawn at the end on the fitted axes.
        self._clear_sectors()
        self._clear_driving()
        self._clear_brake_throttle()
        self._clear_gain_shading()

        x_mode = self._axis_mode()
        # The shared x label lives on the Δ plot (the speed plot's bottom axis is hidden).
        self.p_delta.setLabel("bottom", self._axis_label(), **_axis_title_style())

        # Hide the cursors before fitting: a visible InfiniteLine still holding the previous mode's
        # x would contribute that stale value to autoRange. Re-placed after the fit. The datum pair
        # goes with them, and for the same reason.
        self.cur_speed.setVisible(False)
        self.cur_delta.setVisible(False)
        self.cur_speed_datum.setVisible(False)
        self.cur_delta_datum.setVisible(False)
        # The corner labels sit out the refit too (they are out of the fit already — ignoreBounds —
        # but a visible label re-lays itself out on every range step of it); the declutter at the
        # end of this refresh puts back exactly the ones that fit.
        for ln in self._corner_items:
            ln.setVisible(False)

        # Re-enable autorange so the new selection's curves are fit before we freeze it again.
        self.p_speed.enableAutoRange()
        self.p_delta.enableAutoRange()

        # Always draw the delta baseline (green) even if unselected, without mutating _lap_ids.
        # F7: baseline = the cross-recording REFERENCE lap when loaded, else the local best.
        if self.session.has_reference():
            baseline = REFERENCE_ID
        else:
            baseline = self.session.best_lap_id()
        draw_ids = list(self._lap_ids)
        best_always_on = baseline is not None and baseline not in draw_ids
        if best_always_on:
            draw_ids.append(baseline)

        # One delta() call yields both plots' series on the same x basis, so they stay x-linked.
        result = self.session.delta(draw_ids, x_mode=x_mode)
        if not result:
            self._empty.set_state(EMPTY_HEADLINE, data_quality.no_laps_body_for(self.session))
            self._stack.setCurrentIndex(1)  # E1: no laps -> empty-state placeholder
            self._sync_chart_controls(plotted=False)  # L6-07: nothing to toggle on a blank page
            self._datum_x = None
            self._sync_datum_items()
            self._set_label(self.window_label, READOUT_HINT)
            self._set_datum_text("")
            self._no_delta_baseline = False
            self._delta_empty.hide()
            return
        self._stack.setCurrentIndex(0)
        # The SAME 400 samples in the other axis mode, for the datum readout's elapsed/distance
        # (see `_companion_x`). One extra `delta()` — an np.interp per lap — on the refresh path
        # only, which runs on a selection or axis change and never on the ~30 Hz tick.
        companion = self.session.delta(draw_ids,
                                       x_mode="distance" if self._time_mode else "time")
        companion_speed = companion[1] if companion else {}
        # Decided ONCE per plotted refresh, before anything reads it: both the baseline swap and
        # the overlay refuse a single-donor ideal, and the toggle's reason has to agree with them.
        self._ideal_is_one_lap = self.session.ideal_donor_lap_id() is not None
        # The same decision for the fourth dead end. One 400-point interp per plotted refresh —
        # the same order of cost as the `delta_to_ideal` call _delta_series already makes here, and
        # refresh() runs on a selection / axis change, not on the tick.
        self._ideal_missing = self.session.ideal_delta_to_best(x_mode=x_mode) is None
        best, speed, delta = result
        # P7: pick the lower chart's baseline for THIS selection (Δ-to-best, or Δ-to-ideal when the
        # best lap is alone and its Δ to itself would be a flat zero line). Refresh-time only — the
        # ~30 Hz tick only moves cursors — and presentation-only: both series come from the
        # session's existing accessors, so no computed value changes.
        was_kind = self._delta_baseline_kind
        delta, self._delta_ideal_mode = self._delta_series(draw_ids, baseline, delta, x_mode)
        # The ONE-LAP state: the best lap drawn alone, on its own best-lap baseline (no ideal swap,
        # no reference), on a session that has nothing else to compare it with. Its Δ is the lap
        # against itself, so no Δ curve is drawn — nothing reads a zero off it (the readout, the
        # datum, the `N` tour) — and the card says why. A second lap, a reference or a stitched
        # ideal each make it a measurement again, and then nothing here changes.
        has_baseline = getattr(self.session, "has_delta_baseline", None)
        self._no_delta_baseline = (
            not self._delta_ideal_mode and baseline != REFERENCE_ID
            and draw_ids == [baseline] and has_baseline is not None and not has_baseline())
        self._delta_empty.setVisible(self._no_delta_baseline)
        self._place_delta_empty()
        # The three baselines are mutually exclusive and decided in this order: the ideal swap only
        # happens when the baseline is a LOCAL lap (see _delta_series, which refuses it outright for
        # REFERENCE_ID), so a reference is never mislabelled as the ideal.
        self._delta_baseline_kind = (
            DELTA_BASELINE_IDEAL if self._delta_ideal_mode else
            DELTA_BASELINE_REFERENCE if baseline == REFERENCE_ID else
            DELTA_BASELINE_BEST)
        self.p_delta.setLabel("left", DELTA_AXIS_LABELS[self._delta_baseline_kind],
                              **_axis_title_style())
        # The axis label is short by necessity (see DELTA_LABEL_REF); the recording it abbreviates
        # is on the axis's own hover.
        self.p_delta.getAxis("left").setToolTip(self._delta_axis_tip())
        if self._delta_baseline_kind != was_kind:
            self.deltaBaselineChanged.emit(self._delta_baseline_kind)
        # L6-02: the ideal toggle is inert exactly while that baseline is active — decided here, with
        # the mode, so the button can never disagree with the chart under it.
        self._sync_chart_controls(plotted=True)
        for k, lid in enumerate(draw_ids):
            # Best lap in the palette's best-lap hue (matches the lap table in BOTH palettes —
            # resolved HERE, at draw time, so a colour-blind flip + refresh() repens it); others
            # cycle CHART_SERIES. Always-on best drawn thinner so a selected lap reads primary.
            is_best = lid == best
            color = theme.best_lap_colour() if is_best else PALETTE[k % len(PALETTE)]
            width = 1 if (is_best and best_always_on) else 2
            pen = pg.mkPen(color, width=theme.line_width(width))
            # L6-03: identity slots also carry their slot's dash pattern, so the legend still maps
            # to a curve for a deuteranope (two of the six hues are under the JND for one). The best
            # lap stays solid: it is the baseline, and its hue is the one that follows the palette.
            if not is_best:
                _apply_series_dash(pen, k)
            # Legend label folds in the lap time (see _curve_label).
            name = self._curve_label(lid, is_best)
            if lid in speed:
                sx, spd = speed[lid]
                # Convert km/h → the display unit at the plot boundary (identity for km/h). The
                # CACHED curve is the displayed one so the brake/throttle band + hover-snap ride
                # the visible line; analysis math elsewhere keeps the raw km/h.
                spd = units.convert_speed(spd, self._speed_unit)
                c = self.p_speed.plot(sx, spd, pen=pen, name=name)
                # Monotonic x -> downsample + clip-to-view is valid; cuts per-tick re-render.
                c.setDownsampling(auto=True)
                c.setClipToView(True)
                self._curves.append((self.p_speed, c))
                self._speed_curves[lid] = (sx, spd)  # F5: brake glyphs ride this curve
                other = companion_speed.get(lid)
                if other is not None and len(other[0]) == len(sx):
                    self._companion_x[lid] = other[0]
            if lid in delta and not self._no_delta_baseline:
                dd, dl = delta[lid]
                # Δ curves are normally unnamed (the speed legend already identifies every lap).
                # P7 ideal mode names this one, so the swapped baseline is stated on the curve
                # itself and not only on the y-axis.
                d_name = self._delta_curve_label(lid) if self._delta_ideal_mode else None
                c = self.p_delta.plot(dd, dl, pen=pen, name=d_name)
                c.setDownsampling(auto=True)
                c.setClipToView(True)
                self._curves.append((self.p_delta, c))
                self._delta_curves.append((lid, dd, dl))
        if self._delta_ideal_mode:
            self._delta_legend.setVisible(True)  # reveal the "· Δ to ideal" entry added above
        self._draw_gain_shading(draw_ids, speed, delta, x_mode, companion)

        # L3: hide the speed legend once it would blanket the x=0 curve region / overflow the plot
        # (past LEGEND_MAX_ROWS named curves). Under the threshold — the common capped case — it
        # stays visible; the lap-table cap keeps a legitimate multi-select below it.
        if self._speed_legend is not None:
            n_named = sum(1 for lid in draw_ids if lid in speed)
            self._speed_legend.setVisible(n_named <= LEGEND_MAX_ROWS)

        # D1: optional synthetic ideal-lap baseline, drawn on the SAME Δ-to-best axis (it dips
        # below the y=0 best-lap line). Drawn before the fit so its trough is in the y-range; not
        # added to _delta_curves so the scrub hover-dot stays on real laps.
        self._draw_ideal(x_mode)

        # Fit once, then freeze autorange so per-tick cursor moves don't recompute the range.
        self.glw.scene().update()
        self.p_speed.autoRange()
        self.p_delta.autoRange()
        # (The old P3 "_keep_ideal_visible" clamp was DELETED: its inequality was inverted — it
        # exploded the fitted Δ range whenever the ideal was already comfortably visible (forcing
        # the trough to exactly 18% of a hugely padded span, squashing the content into the top
        # ~18%) and did nothing in the squashed case it was written for. _draw_ideal runs before
        # the autoRange above, so the trough is always inside the natural fit.)
        # M8: with the brake/throttle band on, reserve dedicated empty space BELOW the fitted speed
        # range so the strip never overlaps the curves (the speed trace legitimately dips into the
        # old bottom-16% strip at every braking trough). Extend the speed y lower bound down by a
        # small gap + the band height (fractions of the fitted speed span), and remember that
        # reserved (bottom, top) window for _draw_brake_throttle to fill. Done BEFORE freezing so the
        # widened range is what gets frozen; a plain refresh with the toggle off leaves the fit as-is.
        self._reserve_brake_throttle_space()
        self.p_speed.disableAutoRange()
        self.p_delta.disableAutoRange()
        self._fit_x_range = self._visible_x_range()  # what the loss tour's exit restores
        self._fit_y_range = tuple(self.p_speed.getViewBox().viewRange()[1])
        if self._held_frame is not None:
            self.frame_span(*self._held_frame)
        self._legend_pinned = False

        # Re-place the cursors on the now-frozen axes (also covers the paused-toggle case).
        if self._cursor_t is not None:
            self.set_playhead_time(self._cursor_t)
        # ...and the datum with them: it is a position on an axis whose fit has just been redone.
        # Clamped rather than dropped, so an axis flip or a lap change keeps the mark the user set.
        if self._datum_x is not None:
            span = self._x_span()
            if span is not None:
                self._datum_x = float(min(max(self._datum_x, span[0]), span[1]))
        self._sync_datum_items()
        # Redraw the cached sector lines + driving items on the freshly-fit axes. The
        # brake/throttle band is pinned to the now-frozen y-range, so it draws last.
        self._draw_sectors()
        self._draw_driving()
        self._draw_brake_throttle()
        self._place_speed_legend()
        # The Δ axis's TITLE changes with the baseline (best / ideal / ref) and the speed axis's
        # with the unit, so the gutter is re-budgeted here as well as on resize.
        self._budget_axis_gutters()
        # The curves and the range are both new, so the window reductions are stale.
        self._recompute_window()
        self._update_readouts()

    def _delta_series(self, draw_ids, baseline, delta, x_mode: str):
        """P7: the Δ series the lower chart draws + whether it is the IDEAL-referenced one.

        Normally `delta()`'s Δ-to-best. But when the ONLY curve drawn is the baseline itself, every
        Δ is `lap − lap` ≡ 0: a flat line on an otherwise empty chart (a third of the charts panel
        saying nothing — the common case, since clicking the session best is exactly what a driver
        does). That one case returns `delta_to_ideal` instead — the SAME lap on the SAME shared
        x-axis, referenced to the synthetic ideal lap the session already computes (the Δideal the
        hero readout leads with), so it is a baseline swap, not new math.

        This swap only started paying since the ideal became the corner/straight composite. Against
        the old envelope the best lap's Δ-to-ideal was itself near-flat (0.159 s peak on D24,
        returning to exactly 0 at the flag), so the escape from one empty chart landed on another;
        it now ends at the whole gap, 1.37 s on D24 one chapter and 1.49 s on three.

        Falls back silently to Δ-to-best when a second lap is selected, when the ideal can't be
        built (too few clean laps), when the baseline is the cross-recording REFERENCE — a local
        lap already reads a real curve against that, and the sentinel has no local lap arrays — and
        when the ideal has a SINGLE DONOR. That last one is the case this escape hatch was written
        to avoid: on a one-valid-lap recording the ideal is that lap, so the swap traded a flat zero
        line for an identical flat zero line and relabelled the axis "Δ to ideal" and the legend
        "· Δ to ideal (synthetic)" over it — a comparison the chart was not making. Δ-to-best is
        also zero there, and on a session with no second lap that zero is no measurement either:
        refresh() then draws no Δ curve and shows the one-lap card (DELTA_ONE_LAP_TITLE) instead.
        With a second lap the best lap alone still reads its honest zero, one click from a curve
        that moves."""
        if len(draw_ids) != 1 or draw_ids[0] != baseline or baseline == REFERENCE_ID:
            return delta, False
        ideal = self.session.delta_to_ideal(draw_ids, x_mode=x_mode)
        if not ideal or self._ideal_is_one_lap:
            return delta, False
        return ideal, True

    def _delta_axis_tip(self) -> str:
        """The Δ axis's hover: the baseline SPELLED OUT, including the reference recording the
        short axis label can only abbreviate as "ref"."""
        if self._delta_baseline_kind == DELTA_BASELINE_IDEAL:
            return ("Δ against the SYNTHETIC ideal lap — your quickest corners and straights "
                    "stitched together, shown because the best lap alone would be a flat zero "
                    "line against itself.")
        if self._delta_baseline_kind == DELTA_BASELINE_REFERENCE:
            tag = self.session.reference_label() or "the reference recording"
            return f"Δ against the reference recording's best lap ({tag}), not this session's best."
        return "Δ against this session's best lap (seconds; − is ahead)."

    def _delta_curve_label(self, lid: int) -> str:
        """P7 legend text for the ideal-referenced Δ curve: the normal lap label plus the baseline
        it is measured against, so the swap is legible without reading the y-axis."""
        return f"{self._curve_label(lid, False)} · Δ to ideal lap"

    def _draw_ideal(self, x_mode: str):
        """D1: draw the synthetic ideal-lap curve on the Δ plot when the toggle is on.

        `ideal_delta_to_best` returns the ideal expressed on delta()'s own Δ-to-best axis
        (ideal − best ≤ 0), so it lays under the existing curves in the same reference frame and
        honors both x-modes. Dashed + a clearly-synthetic legend entry so it can't be mistaken for
        a real driven lap. No-op (and no legend entry) when the ideal can't be built (e.g. no clean
        lap). P7: also skipped in ideal mode — there the y=0 line already IS the ideal, so this
        overlay would draw the same comparison mirrored — and skipped when the ideal has a single
        donor, where `ideal − best` is a flat zero line (see IDEAL_IS_ONE_LAP_TIP).

        THE CURVE NOW LANDS SOMEWHERE. Against the old envelope it dipped a little and came back to
        exactly 0 at the flag — by construction, since that ideal's value at the flag WAS the best
        lap time — so the one thing a reader took from it ("how much is on the table") was zero on
        every recording. It now ends at the whole gap: −1.37 s on D24 one chapter and −1.49 s on
        three (−1.14 s on Sandown as last measured, before #300), drawn against a y=0 line that is
        the best lap.

        The legend entry does NOT restate that end value, and that is a measurement, not an
        oversight. Adding it ("ideal lap (synthetic) −0.94 s") widened the legend plate from 162 to
        207 px and the plate is opaque, so it blanketed part of the curve the user actually
        selected: on D24 the selected lap's Δ trace went from 0 of 400 samples covered to 19 at
        1440x900, and from 50 to 75 (12.5 % → 18.75 %) at 1280x800. The hero readout already shows
        this gap continuously and reaches exactly this value at the flag, so the plate was buying a
        second copy of a number with a slice of the one curve the chart is for."""
        if not self._show_ideal or self._delta_ideal_mode or self._ideal_is_one_lap:
            return
        series = self.session.ideal_delta_to_best(x_mode=x_mode)
        if series is None:
            return
        ix, iy = series
        c = self.p_delta.plot(ix, iy, pen=_ideal_line_pen(), name="ideal lap")
        c.setDownsampling(auto=True)
        c.setClipToView(True)
        self._curves.append((self.p_delta, c))
        self._delta_legend.setVisible(True)

    def _curve_label(self, lid: int, is_baseline: bool) -> str:
        """Legend label for a curve: 'lap N m:ss.mmm' (+ ' · best' on the baseline), or
        'ref <label> ...' for the F7 reference curve."""
        if lid == REFERENCE_ID:
            t = self.session.reference_lap_time() or 0.0
            tag = self.session.reference_label() or "reference"
            # A reference named by its day already says its best lap (Session.reference_name):
            # "ref 2026-11-15 16:00 · best lap 0:46.808", not that time twice.
            if tag.endswith(f"best lap {fmt_time(t)}"):
                return f"ref {tag}"
            return f"ref {tag} {fmt_time(t)} · best"
        lap = self._lap_name(lid)
        name = f"{lap} {fmt_time(self.session.lap_time(lid))}"
        if lap == PROVISIONAL_BEST_NAME:
            return name     # the time, not the number (and "best" said once)
        return name + (" · best" if is_baseline else "")

    def _lap_name(self, lid: int) -> str:
        """How the legend names lap `lid`: "lap N", or "best lap" for the best lap on PROVISIONAL
        timing (an auto-fitted start/finish line) — the Laps table names no best lap there, and the
        report's still asks for the same (set_document_still). ONE name for every legend row that
        speaks of the lap: its curve (`_curve_label`) and the gain shading's two rows (and their
        filter in `document_caption`), so no row names a lap no curve is called."""
        name_best = (getattr(self, "_name_best", True)
                     and getattr(self.session, "timing_verified", True))
        if not name_best and lid == self.session.best_lap_id():
            return PROVISIONAL_BEST_NAME
        return f"lap {lap_label(lid)}"

    def set_playhead_time(self, t: float, *, force: bool = False):
        """Place both cursors from TELEMETRY time t. No-op mid-drag unless force=True (used during a
        scrub to snap the dragged line to the clamped time)."""
        if self._user_dragging and not force:
            return
        self._place(t)

    def _lap_at_cursor(self) -> int | None:
        """The SELECTED lap the playhead is currently inside, or None.

        The same containment walk `_place` has always done, lifted out because the readouts and the
        loss tour need the same answer: every number under the charts is about one lap, and it is
        the lap the video is in — which is the lap the ScrubController scopes a drag to, so the
        readout and a seek can never be talking about different laps."""
        t = self._cursor_t
        if t is None:
            return None
        for lid in self._lap_ids:
            window = self.session.lap_window(lid)
            if window and window[0] <= t <= window[1]:
                return lid
        return None

    def _place(self, t: float):
        """Place both cursors at TELEMETRY time t on the shared x-axis. Caches t for refresh()
        re-placement; _suppress prevents a re-emit."""
        self._cursor_t = t
        x = None
        mode = self._axis_mode()
        # Distance mode: scale by the active baseline total (same basis as delta()'s x-grid).
        # Time mode skips it.
        best_d = None if mode == "time" else self.session.active_baseline_total_distance()
        lid = self._lap_at_cursor()
        if lid is not None:
            x = self.session.plot_x_at_media_time(lid, t, mode, best_distance=best_d)
        self._suppress = True
        try:
            # One x for both — the plots are x-linked, so the same value lines the cursors up.
            self.cur_speed.setVisible(x is not None)
            self.cur_delta.setVisible(x is not None)
            if x is not None:
                self.cur_speed.setValue(x)
                self.cur_delta.setValue(x)
        finally:
            self._suppress = False
        self._update_readouts()

    # ==================================================================== the instrument layer
    # ------------------------------------------------------------- the datum (second) cursor
    def toggle_datum(self):
        """`D`: drop a datum cursor at the playhead, or clear the one that is there.

        Dropping it AT THE PLAYHEAD rather than at a fixed place is what makes it one keystroke:
        you park the video where the interval starts, press D, then scrub away and the readout
        measures as you go — which is the MoTeC datum gesture exactly."""
        if self._datum_x is not None:
            self.clear_datum()
            return
        if not self.cur_speed.isVisible():
            # No live cursor means the playhead is not inside a drawn lap, so there is no position
            # to mark. Say so rather than dropping a mark at x=0.
            self._set_datum_text("no datum: the playhead is not inside one of the plotted laps")
            return
        self._set_datum(float(self.cur_speed.value()))

    def clear_datum(self):
        """Take the datum away and put the readout back to its window-statistics-only state."""
        self._datum_x = None
        self._sync_datum_items()
        self._update_readouts()

    def datum_x(self) -> float | None:
        """Public read of the datum's position on the shared x-axis (None while disarmed)."""
        return self._datum_x

    def _set_datum(self, x: float):
        self._datum_x = float(x)
        self._sync_datum_items()
        self._update_readouts()

    def _sync_datum_items(self):
        """Show/hide/place the two datum lines and the scrub cursor's "B" cap from `_datum_x`."""
        on = self._datum_x is not None
        for ln in (self.cur_speed_datum, self.cur_delta_datum):
            ln.setVisible(on)
            if on:
                ln.setValue(self._datum_x)
        self._b_label.setVisible(on)

    def _on_datum_dragged(self, line):
        """The datum was dragged: re-measure, seek nothing.

        A datum is a mark, not a playhead — dragging it must not move the video (that is what the
        OTHER cursor is for), so this deliberately does not go anywhere near the scrub signals. It
        also mirrors the drag onto the sibling plot's line, since the two are separate items on
        x-linked plots and only the dragged one moves itself."""
        self._datum_x = float(line.value())
        for ln in (self.cur_speed_datum, self.cur_delta_datum):
            if ln is not line:
                ln.setValue(self._datum_x)
        self._update_readouts()

    # ---------------------------------------------------- window statistics (the visible range)
    def window_stat(self) -> str:
        """Public read of the active window statistic (one of chart_stats.WINDOW_STATS)."""
        return self._window_stat

    def _visible_x_range(self) -> tuple[float, float]:
        lo, hi = self.p_speed.getViewBox().viewRange()[0]
        return float(lo), float(hi)

    def _on_x_range_changed(self, *_):
        """Pan/zoom moved the x-range: re-reduce the channels over the new window.

        Cheap by construction — the reductions run over the CACHED curve arrays (`_speed_curves` /
        `_delta_curves`, the very arrays that were plotted), never back through the session."""
        self._recompute_window()
        self._update_readouts()
        self._declutter_corner_labels()  # a zoom changes which corner labels fit

    def _readout_lap(self) -> int | None:
        """The ONE lap the readout strip is about: the lap the playhead is in.

        The same lap the hero Δ box, the scrub and the hover dot are all about — this app's readouts
        have always been about the followed lap, and a strip that quietly picked a different one in a
        six-lap overlay would be the only surface that did. Falls back to the first drawn selection
        so the strip still says something with the playhead out in the lead-in."""
        lid = self._lap_at_cursor()
        if lid is not None and lid in self._speed_curves:
            return lid
        return next((i for i in self._lap_ids if i in self._speed_curves), None)

    def _recompute_window(self):
        """Reduce the readout lap's two channels over the visible x-range and cache the result.

        Called on a range change, on refresh, and when the statistic changes — NOT on the ~30 Hz
        tick, because none of min/max/mean/range/delta can move while the range and the curves
        stand still. `current` is the exception and is read live in `_channel_values`.

        MEASURED on the real window over D24, 400-point curves, for the WHOLE path (reduce, compose
        both lines to their width, write them): 134 us with one lap drawn and 172 us at the app's
        seven-curve ceiling — 1.0% of one 60 Hz frame. Reducing every drawn lap rather than the
        readout lap cost 293 us there, for six laps of numbers the one-line strip has no room to
        print; the residual growth with lap count is `_readout_lap`'s own containment walk."""
        self._window_values = {}
        self._window_range = self._visible_x_range()
        if self._window_stat == chart_stats.STAT_CURRENT:
            return  # read live off the playhead instead; nothing to cache
        lid = self._readout_lap()
        sx_spd = self._speed_curves.get(lid) if lid is not None else None
        if sx_spd is None:
            return
        lo, hi = self._window_range
        row = {"speed": chart_stats.window_stat(sx_spd[0], sx_spd[1], lo, hi, self._window_stat)}
        for did, xs, ys in self._delta_curves:
            if did == lid:
                row["delta"] = chart_stats.window_stat(xs, ys, lo, hi, self._window_stat)
                break
        self._window_values[lid] = row

    def _channel_values(self, lid: int) -> dict:
        """The two channels' values for `lid` under the active statistic."""
        if self._window_stat != chart_stats.STAT_CURRENT:
            return self._window_values.get(lid, {})
        at = float(self.cur_speed.value()) if self.cur_speed.isVisible() else None
        if at is None:
            return {}
        out = {}
        sx_spd = self._speed_curves.get(lid)
        if sx_spd is not None:
            # The playhead's speed is the session's, not the drawn curve's: see `_speed_at_time`.
            here = self._speed_at_time(lid, self._cursor_t)
            out["speed"] = (here if here is not None else chart_stats.window_stat(
                *sx_spd, 0.0, 0.0, chart_stats.STAT_CURRENT, at=at))
        for did, xs, ys in self._delta_curves:
            if did == lid:
                here = self._delta_at_time(lid, self._cursor_t)
                out["delta"] = (here if here is not None else chart_stats.window_stat(
                    xs, ys, 0.0, 0.0, chart_stats.STAT_CURRENT, at=at))
                break
        if "delta" in out:
            out["delta"] = self._flag_delta(lid, out["delta"])
        return out

    def _delta_at_time(self, lid: int, t: float | None) -> float | None:
        """Lap `lid`'s Δ against the chart's baseline at telemetry time `t`, as the hero reads it
        (`Session.ideal_delta_shown` on the Δ-to-ideal chart, else `Session.lap_delta_shown`,
        which is against the reference when one is loaded, as the chart is), or None.

        The Δ curve is resampled like the speed curve, and the same split showed up there: on a
        noisy synthetic recording the strip said "Δ to ideal +0.254 s" under a hero "Δideal
        +0.26 s" (session 0.2567, curve 0.2541): 3 of 96 seek positions on the best lap and 4 of
        96 by scrub disagreed by more than a rounding tie. Over every lap, 40 positions each, the
        curve sat up to 13.7 ms from the session there (99th percentile 4.7 ms), and up to 4.9 ms
        on the demo.

        SAME SOURCE, NOT ALWAYS THE SAME PRINT: the hero clamps a negative Δ-to-ideal to "0.00"
        (`theme.format_ideal_run`) where this prints it signed, and at rest after a load the hero
        reads the lap's total while this reads the playhead. Both predate the shared source."""
        if t is None:
            return None
        window = self.session.lap_window(lid)
        if not window or not window[0] <= t <= window[1]:
            return None
        name = ("ideal_delta_shown" if self._delta_baseline_kind == DELTA_BASELINE_IDEAL
                else "lap_delta_shown")
        shown = getattr(self.session, name, None)
        return None if shown is None else shown(lid, t)

    def _speed_at_time(self, lid: int, t: float | None) -> float | None:
        """Lap `lid`'s speed at telemetry time `t` in the display unit, as `Session.speed_at_time`
        gives it — the nearest 10 Hz sample, the figure the hero, the compare panes and the export
        overlay print — or None (no `t`, `t` outside that lap, or off the trace).

        ONE SPEED AT THE PLAYHEAD. The drawn curve is the lap resampled onto ~400 points, and
        between two of them it is a chord, not a sample: read there, the strip said "speed 68.7
        km/h" under a hero saying "67 km/h" for the same instant (demo best lap: 22 of 96 seek
        positions disagreed by more than a rounding tie, worst "70" against "72.0"). A reading AT
        the playhead (or at the datum the playhead dropped) is the session's; everything BETWEEN
        cursors — window reductions, the interval's interior, the hover dot — stays the drawn
        line's, because that is the line the reader is looking at. One bisect, no array work.

        TWO PRECISIONS OF ONE VALUE STILL ROUND APART AT A TIE: 91.476 is "91" on the hero and
        "91.5" here, both right. About one position in twenty does it on the recordings measured;
        nothing short of printing the whole number from the tenth would close it.

        THE PRICE IS THE LINE. The figure is no longer read off the line the cursor crosses: up to
        2.8 km/h from it outside GPS holes (synthetic recordings, every lap), and inside a hole, where
        the nearest sample can be 1.6 s away, about 15 km/h (15.2 km/h, 53 px at 1440x900, stepping
        every 0.1 s through a 3.2 s hole) — a hole's readout is the hero's sample, not the drawn
        chord. Open: what a hole should print."""
        speed_at = getattr(self.session, "speed_at_time", None)
        if t is None or speed_at is None:
            return None
        window = self.session.lap_window(lid)
        if not window or not window[0] <= t <= window[1]:
            return None
        v = speed_at(t)
        return None if v is None else float(units.convert_speed(v, self._speed_unit))

    def _flag_delta(self, lid: int, running: float | None) -> float | None:
        """The readout's current Δ for `lid`: the running curve value, or — with the playhead at
        or past that lap's finish (`Session.at_flag`, the instant the hero switches at) — the lap's
        FINISHED gap, the Laps table's Δbest (`Session.flag_gap`) — or, on the Δ-to-ideal chart,
        the lap's printed time less the ideal's (`Session.ideal_gap`), the hero's Δideal there.
        The ideal HAS a printed time (the Stats tile, the report, laps.csv): demo lap 5's readout
        said +1.19 at the flag where 0:45.845 − 0:44.650 is +1.195."""
        t = self._cursor_t
        at_flag = getattr(self.session, "at_flag", None)
        if (running is None or t is None or at_flag is None or lid != self._lap_at_cursor()
                or not at_flag(lid, t)):
            return running
        if self._delta_baseline_kind == DELTA_BASELINE_IDEAL:
            ideal_gap = getattr(self.session, "ideal_gap", None)
            gap = ideal_gap(lid) if ideal_gap is not None else None
        else:
            gap = self.session.flag_gap(lid)
        return running if gap is None else gap

    # ------------------------------------------------------------------- the Δ-loss tour (`N`)
    def loss_spans(self) -> list:
        """Public read of the ranked loss spans (rebuilt lazily; see `jump_to_next_loss`)."""
        self._ensure_loss_spans()
        return list(self._loss_spans)

    def loss_index(self) -> int:
        """Which step of the tour is showing: -1 = the whole lap, else the 0-based span."""
        return self._loss_index

    def _ensure_loss_spans(self):
        """(Re)rank the losses from the CURRENTLY DRAWN Δ curves, once per refresh.

        Preferring the lap the playhead is in, when that lap is drawn and lost time somewhere: the
        gesture ends in a seek, and the ScrubController scopes a seek to that same lap, so touring
        another lap's losses would move the video to the right PLACE in the wrong lap. With the
        playhead outside every drawn lap (or on a lap that only gained), the ranking falls back to
        every drawn curve so a multi-lap overlay still has a worst moment."""
        if not self._loss_dirty:
            return
        self._loss_dirty = False
        here = self._lap_at_cursor()
        mine = [(lid, xs, ys) for lid, xs, ys in self._delta_curves if lid == here]
        self._loss_spans = chart_stats.steepest_losses(mine) if mine else []
        if not self._loss_spans:
            self._loss_spans = chart_stats.steepest_losses(self._delta_curves)

    def jump_to_next_loss(self):
        """`N`: walk to the next-biggest local Δ loss — cursor, charts and the whole app.

        The delta trace is a NAVIGATION control, not an answer: every published workflow reads it
        the same way ("look for the steepest slope or the biggest jump in the variance line, then
        zoom in on that area"), and this is that move as one key. Each press takes the next-worst
        span; after the last one the walk returns to the whole lap, so the same key is also the way
        out — six states for one binding, and the readout says which one you are in.

        WHAT MOVES: the charts zoom to the span (x only — refitting y would fight the frozen range
        the pedal band's reserved strip lives in), a datum is dropped at the span's END, and the
        playhead is scrubbed to its START through the normal `scrubStarted/Moved/Ended` signals.
        Going through the scrub signals rather than reaching into the map or video is the whole
        point: ScrubController already converts, clamps, coalesces and fans a scrub out to both,
        and in compare mode it distance-locks the second pane too."""
        self._take_held_frame()   # the tour is the driver's own zoom: a pass's frame lets go
        self._ensure_loss_spans()
        if not self._loss_spans:
            self._loss_index = -1
            self._update_readouts()
            return
        self._loss_index += 1
        if self._loss_index >= len(self._loss_spans):
            self._loss_index = -1
            self.clear_datum()
            self._reset_x_range()
            self._update_readouts()
            return
        span = self._loss_spans[self._loss_index]
        self.frame_span(span.x0, span.x1)
        self._set_datum(span.x1)
        self._scrub_to(span.x0)
        self._update_readouts()

    def frame_span(self, x0: float, x1: float, context: float = 1.0) -> None:
        """Zoom the charts (x only, as `N` does) onto plot-x [x0, x1] with the span's own width of
        context on each side, so the approach and the exit are both on screen: the answer to
        "where did I lose it" is rarely inside the loss itself. `N` and a Coaching row's Compare
        (a corner's window) frame through this one rule; `N`'s walk back out restores the lap.
        `context` scales that margin (a long sector's own width either side is most of the lap)."""
        pad = (x1 - x0) * context
        self.p_speed.setXRange(x0 - pad, x1 + pad, padding=0)

    def hold_frame(self, x0: float, x1: float, context: float = 1.0) -> None:
        """`frame_span` a corner window and HOLD it — a played pass's zoom: kept across a refresh
        (the clip's lead-in can cross a lap boundary, which re-draws the laps) until
        `release_frame`, or until the driver takes the x-range (`heldFrameTaken`)."""
        self._held_frame = (float(x0), float(x1), float(context))
        self.frame_span(x0, x1, context)
        self._place_speed_legend()   # the corner it chose was clear of the WHOLE lap's curves
        self._update_readouts()

    def release_frame(self) -> bool:
        """Put the whole lap back after `hold_frame`. False when nothing was held."""
        if self._held_frame is None:
            return False
        self._held_frame = None
        self._reset_x_range()
        self._place_speed_legend()
        self._update_readouts()
        return True

    def frame_held(self) -> bool:
        return self._held_frame is not None

    def _take_held_frame(self, *_):
        """The driver moved the x-range (or the axis) under a held frame: the range is theirs from
        here — nothing re-frames it — and the pass zoom ends everywhere."""
        if self._held_frame is None:
            return
        self._held_frame = None
        self.heldFrameTaken.emit()

    def _reset_x_range(self):
        """Put the whole lap back in view — refresh()'s own fitted x-range, replayed.

        NOT `enableAutoRange(XAxis)` + `disableAutoRange()`: pyqtgraph SCHEDULES an auto-range and
        the immediate disable cancels it before it runs, which left the tour's exit sitting on the
        last span's zoom (measured: 45→201 m of a 1000 m lap). And not `autoRange()` either — that
        refits Y as well, which would undo the empty strip `_reserve_brake_throttle_space` widened
        the y-range to make. So refresh() remembers what it fitted and this replays exactly that."""
        if self._fit_x_range is None:
            return
        self.p_speed.setXRange(*self._fit_x_range, padding=0)

    def _scrub_to(self, x: float):
        """Park the playhead at plot-x `x` by driving one whole scrub gesture.

        Start/move/end rather than a bare move: `on_started` is what captures the lap the drag is
        scoped to and pauses playback, and `on_ended` is what issues the final seek and resumes —
        a lone `scrubMoved` would coalesce into a tick that never comes."""
        mode = self._axis_mode()
        self.scrubStarted.emit()
        self.scrubMoved.emit(float(x), mode)
        self.scrubEnded.emit()

    # ----------------------------------------------------------------- the readout strip
    def _companion_at(self, lid: int | None, x: float) -> float | None:
        """`x` on lap `lid` expressed in the OTHER axis mode (see `_companion_x`).

        Distance mode in -> elapsed seconds into the lap out; time mode in -> metres on the shared
        distance axis out. Both arrays are the same 400 normalized-distance samples, so this is a
        fractional-index lookup written as one interp. None when that lap is not drawn."""
        if lid is None:
            return None
        sx_spd = self._speed_curves.get(lid)
        cx = self._companion_x.get(lid)
        if sx_spd is None or cx is None or len(cx) < 2 or len(sx_spd[0]) != len(cx):
            return None
        return float(np.interp(x, sx_spd[0], cx))

    def _interval(self, lid: int | None, xa: float, xb: float):
        """The datum interval's statistics for lap `lid`'s SPEED channel, with its true elapsed
        time and distance. None when the lap is not drawn.

        `xa` is the datum and `xb` the playhead, and each end's speed is the session's at that
        instant (`_speed_at_time`): B is the speed the hero prints for the same playhead, and A is
        what it printed when the datum was dropped there. Demo: "B 75.9" under a hero "75 km/h"."""
        sx_spd = self._speed_curves.get(lid) if lid is not None else None
        if sx_spd is None:
            return None
        best_d = (None if self._axis_mode() == "time"
                  else self.session.active_baseline_total_distance())
        ya = self._speed_at_time(lid, self.session.media_time_at_plot_x(
            lid, xa, self._axis_mode(), best_distance=best_d))
        yb = self._speed_at_time(lid, self._cursor_t)
        if xa > xb:
            ya, yb = yb, ya
        lo, hi = (xa, xb) if xa <= xb else (xb, xa)
        if self._time_mode:
            dt = hi - lo                                  # x IS elapsed-into-lap here
            d0, d1 = self._companion_at(lid, lo), self._companion_at(lid, hi)
            dd = None if d0 is None or d1 is None else d1 - d0
        else:
            dd = hi - lo                                  # x IS the shared distance axis
            t0, t1 = self._companion_at(lid, lo), self._companion_at(lid, hi)
            dt = None if t0 is None or t1 is None else t1 - t0
        return chart_stats.interval_stats(sx_spd[0], sx_spd[1], lo, hi, dt=dt, dd=dd, ya=ya, yb=yb)

    def _delta_between(self, lid: int | None, xa: float, xb: float) -> float | None:
        """How much time lap `lid` gave away (or won) against the chart's baseline between the two
        cursors — the one number a racing readout cannot leave out."""
        for did, xs, ys in self._delta_curves:
            if did == lid and len(xs) >= 2:
                return float(np.interp(xb, xs, ys) - np.interp(xa, xs, ys))
        return None

    def _fmt_x(self, x: float) -> str:
        """One x-axis position in the current mode's unit."""
        return f"{x:.2f} s" if self._time_mode else f"{x:.0f} m"

    @staticmethod
    def _fmt_seconds(v: float | None) -> str:
        """A signed seconds value for the readout — and NEVER "-0.000".

        Measured in the app: with the best lap selected alone the Δ-to-ideal curve starts at
        −4e-16, which `:+.3f` prints as `-0.000 s`. A minus sign in a readout whose whole job is
        ahead-vs-behind is not a rounding artefact the reader can be asked to ignore, so anything
        under half a millisecond — below what a 10 Hz clock can even resolve — prints as 0.000, and
        a minus is U+2212, the app's one minus (`fmt_signed`, QA REG-3)."""
        if v is None:
            return "—"
        return fmt_signed(0.0 if abs(v) < 5e-4 else v, 3, "s")

    def _fit(self, label: QLabel, *segments: str) -> str:
        """Join `segments` with a separator, dropping trailing ones that do not fit `label`.

        A QLabel does not elide, it CLIPS — and a clipped number is a wrong number, not a shorter
        one. Every line here is built most-important-first, so the honest degradation is to stop
        early; the last resort (a single segment still too wide for the panel) is Qt's own ellipsis,
        which at least shows that something was cut. Re-run on every resize (see resizeEvent)."""
        fm = QFontMetrics(label.font())
        avail = max(0, label.width())
        text = segments[0] if segments else ""
        for seg in segments[1:]:
            candidate = f"{text}   ·   {seg}"
            if fm.horizontalAdvance(candidate) > avail:
                break
            text = candidate
        if avail and fm.horizontalAdvance(text) > avail:
            text = fm.elidedText(text, Qt.ElideRight, avail)
        return text

    @staticmethod
    def _set_label(label: QLabel, text: str):
        """Write `text` only when it CHANGED.

        `QLabel.setText` is not free even with identical text — it re-lays-out and schedules a
        repaint — and these two labels are re-rendered on every ~30 Hz tick and every pan event, most
        of which re-derive a string identical to the one already up (the window line only changes
        when the range or the statistic does). The whole tick path with a datum armed measures
        424-533 us against the 33 300 us a 30 Hz frame has."""
        if label.text() != text:
            label.setText(text)

    def _set_datum_text(self, text: str):
        self._set_label(self.datum_label, text)
        self.datum_label.setVisible(bool(text))

    def _sync_datum_caps(self):
        """Cap the two cursors "A" and "B" BY POSITION, left to right.

        Not by role. The readout always reports the interval in x order, so labelling the datum a
        permanent "A" made the chart read B…A whenever the datum ended up on the right — which is
        the loss tour's own default, since it parks the playhead at a loss's ENTRY (press Space and
        you watch it happen) and drops the datum at its exit. Measured on the real app at 1440x900:
        "B" at 900 m and "A" at 931.8 m under a readout line reading "A→B", i.e. the two halves of
        one gesture disagreeing about which end was which."""
        if self._datum_x is None:
            return
        datum_first = (not self.cur_speed.isVisible()
                       or self._datum_x <= float(self.cur_speed.value()))
        d_cap, c_cap = ("A", "B") if datum_first else ("B", "A")
        for label, cap in ((getattr(self.cur_speed_datum, "label", None), d_cap),
                           (self._b_label, c_cap)):
            if label is not None and label.format != cap:
                label.format = cap      # the template a line move re-renders from
                label.setText(cap)      # ...and the text right now, visible or not

    def _update_readouts(self):
        """Re-render both readout lines. Cheap enough for the ~30 Hz tick — see `_recompute_window`
        for the measurement and for what is cached rather than recomputed."""
        self._sync_datum_caps()
        self._render_window_line()
        self._render_datum_line()

    def _render_window_line(self):
        lid = self._readout_lap()
        if lid is None:
            self._set_label(self.window_label, READOUT_HINT)
            return
        lo, hi = self._window_range or self._visible_x_range()
        whole = self._x_span()
        if whole is not None and hi - lo >= 0.999 * (whole[1] - whole[0]):
            window = "window whole lap"
        else:
            window = f"window {self._fmt_x(lo)} → {self._fmt_x(hi)}"
        vals = self._channel_values(lid)
        stat = chart_stats.STAT_SHORT[self._window_stat]
        unit = units.speed_label(self._speed_unit)
        speed = vals.get("speed")
        delta = vals.get("delta")
        speed_txt = "—" if speed is None else f"{speed:,.1f} {unit}"
        # A DELTA-OF-A-DELTA IS SIGNED AND THE OTHERS ARE NOT: "range" and "delta" of the Δ channel
        # are differences, where a leading + or − is the meaning; min/max/mean/current are positions
        # on a signed axis, where it is also the meaning. So the Δ column is always signed and the
        # speed column never is — a speed cannot be negative and a leading + on one would read as a
        # gain.
        base = DELTA_SHORT_LABELS.get(self._delta_baseline_kind, "Δ")
        # The KEY HINT IS THE LAST SEGMENT, so it is the first thing dropped when the panel narrows.
        # Measured at the app's 1440x900 default the whole line wants 570 px in a 909 px label, and
        # at the window's own minimum width the panel gives the label 570 px against a 596 px line —
        # i.e. the hint is exactly what does not fit there, and the statistics are what must.
        self._set_label(self.window_label, self._fit(
            self.window_label,
            f"lap {lap_label(lid)} · {window} · {stat}   speed {speed_txt}   "
            f"{base} {self._fmt_seconds(delta)}",
            HELD_FRAME_HINT if self._held_frame is not None else READOUT_HINT))

    def _x_span(self) -> tuple[float, float] | None:
        """The full x extent of the drawn curves — what "the whole lap" means on this axis."""
        spans = [(float(sx[0]), float(sx[-1])) for sx, _spd in self._speed_curves.values()
                 if len(sx) >= 2]
        if not spans:
            return None
        return min(s[0] for s in spans), max(s[1] for s in spans)

    def _render_datum_line(self):
        if self._datum_x is None:
            self._set_datum_text("")
            return
        if not self.cur_speed.isVisible():
            self._set_datum_text("A dropped — move the playhead into this lap to measure from it")
            return
        lid = self._lap_at_cursor()
        if lid is None or lid not in self._speed_curves:
            self._set_datum_text("A dropped — the playhead is not inside a plotted lap")
            return
        xb = float(self.cur_speed.value())
        if xb == self._datum_x:
            # The two cursors coincide — the state the datum is BORN in, since it is dropped at the
            # playhead. Named, because "nothing to measure" is what an empty chart says and this is
            # a chart with everything on it and an interval of zero.
            self._set_datum_text(
                f"A dropped at {self._fmt_x(self._datum_x)} — scrub the cursor away from it, or "
                "drag A, to measure the interval")
            return
        iv = self._interval(lid, self._datum_x, xb)
        if iv is None:
            self._set_datum_text("A dropped — nothing plotted to measure")
            return
        unit = units.speed_label(self._speed_unit)
        dt = "—" if iv.dt is None else f"{iv.dt:.2f} s"
        dd = "—" if iv.dd is None else f"{iv.dd:,.1f} m"
        base = DELTA_SHORT_LABELS.get(self._delta_baseline_kind, "Δ")
        gained = self._fmt_seconds(self._delta_between(lid, iv.x0, iv.x1))
        if iv.slope is None:
            got = "" if iv.dt is None else f", got {iv.dt:.2f} s"
            slope = f"slope — needs ≥ {chart_stats.SLOPE_MIN_INTERVAL_S:.1f} s{got}"
        else:
            slope = f"slope {fmt_signed(iv.slope, 2)} {unit}/s"
        head = f"A→B   Δt {dt}   Δd {dd}   {base} over it {gained}"
        if 0 <= self._loss_index < len(self._loss_spans):
            span = self._loss_spans[self._loss_index]
            head = (f"Δ loss {self._loss_index + 1} of {len(self._loss_spans)} · lap "
                    f"{lap_label(span.lap_id)} · {fmt_signed(span.loss, 3, 's')}   {head}")
        # SLOPE BEFORE MIN/MAX on the second line, because `_fit` drops from the right: the rate of
        # change is the number the datum gesture exists for (and the one that carries the honesty
        # note when it is refused), while min and max are context the chart itself already shows.
        self._set_datum_text(self._fit(self.datum_label, head) + "\n" + self._fit(
            self.datum_label,
            f"speed   A {iv.y0:,.1f} → B {iv.y1:,.1f} {unit}   Δ {fmt_signed(iv.diff, 1)}   {slope}",
            f"mean {iv.mean:,.1f}   min {iv.minimum:,.1f}   max {iv.maximum:,.1f}"))

    # --------------------------------------------------------------- hover dot
    def _hide_hover(self):
        self.hover_dot.setVisible(False)
        self.hover_label.setVisible(False)

    def _on_delta_hover(self, scene_pos):
        """Snap the hover dot to the nearest delta-curve sample at the hovered x and label its
        delta value."""
        vb = self.p_delta.getViewBox()
        if vb is None or not self._delta_curves:
            self._hide_hover()
            return
        # Only react when the cursor is actually inside the delta plot's scene rect.
        if not self.p_delta.sceneBoundingRect().contains(scene_pos):
            self._hide_hover()
            return
        mp = vb.mapSceneToView(scene_pos)
        mx, my = float(mp.x()), float(mp.y())
        # Find the curve + sample nearest the hovered x; if several laps are shown, prefer the
        # one whose y at that x is closest to the cursor (so hovering near a curve picks it).
        best = None  # (dx_to_y_dist, lid, xi, yi)
        for lid, xs, ys in self._delta_curves:
            if len(xs) == 0:
                continue
            j = int(np.argmin(np.abs(xs - mx)))
            xi, yi = float(xs[j]), float(ys[j])
            score = abs(yi - my)
            if best is None or score < best[0]:
                best = (score, lid, xi, yi)
        if best is None:
            self._hide_hover()
            return
        _, lid, xi, yi = best
        self.hover_dot.setData([xi], [yi])
        unit = self._axis_unit()
        self.hover_label.setText(f"lap {lap_label(lid)}  Δ {fmt_signed(yi, 3, 's')}\n"
                                 f"@ {xi:.0f} {unit}")
        self.hover_label.setPos(xi, yi)
        self._keep_hover_label_inside(vb, xi, yi)
        self.hover_dot.setVisible(True)
        self.hover_label.setVisible(True)

    def _keep_hover_label_inside(self, vb, xi: float, yi: float):
        """Put the readout on the side of the sample that keeps it inside the Δ plot.

        Its home is above and to the right of the dot. But a lap's Δ climbs to the top of its own
        autoranged plot and holds there, so over most of a slow lap "above" was past the top edge
        and the view box clipped it — the Δ line gone, half of "@ 600 m" left — and past ~800 m it
        also ran off the right edge (wave 37, tests/test_first_five_minutes.py). It flips below
        and/or left only when the home side does not fit; a TextItem ignores the view transform,
        so its bounding rect is pixels and compares straight against the scene."""
        box = vb.sceneBoundingRect()
        at = vb.mapViewToScene(pg.Point(xi, yi))
        size = self.hover_label.boundingRect()
        left = at.x() + size.width() > box.right()
        below = at.y() - size.height() < box.top()
        self.hover_label.setAnchor((1 if left else 0, 0 if below else 1))

    def leaveEvent(self, event):  # noqa: N802 (Qt override)
        # The widget lost the mouse — hide the hover dot (sigMouseMoved may not fire on exit).
        self._hide_hover()
        self._set_corner_hovered(None)
        super().leaveEvent(event)
