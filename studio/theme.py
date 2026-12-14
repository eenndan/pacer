"""Pacer Studio design system — single source of truth for the dark theme.

Pacer-free (no telemetry imports); font handling degrades gracefully to the system
font stack when the bundled Inter TTFs are unavailable. Public surface: C (colour/scale
tokens), register_fonts, apply_theme, ui_font, mono_font, delta_colour, LAP_SEEK_NUDGE_S.
"""

from __future__ import annotations

import html
import logging
import os
import tempfile

from PySide6.QtCore import QSize, Qt
from PySide6.QtGui import (
    QColor,
    QFont,
    QFontDatabase,
    QGuiApplication,
    QIcon,
    QPainter,
    QPainterPath,
    QPalette,
    QPen,
    QPixmap,
)

from . import units
from ._signal import PrintedGap, fmt_signed, prints_level

_log = logging.getLogger(__name__)


# ====================================================================== tokens
class C:
    """Locked design tokens. Hex strings only — do not add ad-hoc colours elsewhere."""

    # --- neutrals ---
    canvas = "#15181E"          # window background (behind everything)
    bg = "#1A1D23"              # behind panels / table viewport
    surface = "#21252E"         # panels, cards, table, plot background
    surface_hover = "#272C36"
    surface_active = "#2E3440"
    surface_alt = "#1E222A"     # table alternating row (a hair off surface)
    border = "#2D323C"          # hairlines, gridlines, panel borders
    border_strong = "#3A414D"   # interactive/hover border, focus base

    text = "#DDE1E8"            # PRIMARY off-white (never pure white)
    text_dim = "#9AA1AD"        # secondary — the dimmest tier still allowed to carry ENABLED text
    # DISABLED / INACTIVE chrome ONLY (disabled buttons + menu items), plus non-text furniture
    # (scrollbar hover, drop glyph). 3.17:1 on `surface` — below WCAG AA, which is legitimate only
    # because WCAG 1.4.3 exempts inactive components. Any ENABLED text reads `text_dim` or better;
    # see the QSS roles below and tests/test_contrast.py, which enforces exactly that split.
    text_muted = "#6B7280"

    # --- accent (amber) ---
    accent = "#F5A623"
    accent_hover = "#FFB838"
    accent_press = "#D98E12"
    accent_tint = "rgba(245,166,35,0.16)"   # menu/combo selection bg / fills
    on_accent = "#15181E"                   # text/icon ON an amber fill
    sel_bg = "#3A3326"                       # subtle warm-amber selected table row (solid)

    # --- semantics ---
    ahead = "#5DD6A0"           # ahead / success / best lap green
    behind = "#E8746B"          # behind / danger red
    best = "#B794F6"            # best-sector purple

    # --- data: the MIDDLE of what a measurement says, never what the user picked ---
    # The accent above is SELECTION: the start/finish line the user drags, the lap the map is
    # following, the primary lap's curve and brake glyphs (CHART_SERIES[0]), the scrub bar's
    # current-lap bracket. Until this token existed the default palette also used it as the
    # MIDDLE of every data scale — the map ramp's mid anchor, the GPS-quality strip's "moderate"
    # band, the derived "warn" marks — so the app said "you picked this" and "the data is
    # middling" in one hue. On the map the two sit on top of each other: measured on the owner's
    # Sandown Park recordings (every chapter), the start line crossed a ramp bucket within CIE76
    # dE 10 of its own colour on 35 of 37 laps (SD_30_08_26), 43 of 62 (Sandown 3h 2026) and 30
    # of 36 (SD_19_09_26) — 17, 18 and 9 of them at dE 2.62, barely over the 2.3 JND — and 14-26 %
    # of the amber brake glyphs landed on such a bucket, on all four recordings the owner has.
    # Afterwards: none, on any of them. A light yellow is the textbook middle of a red -> yellow
    # -> green scale (ColorBrewer RdYlGn), and this one was picked by measurement, not taste: every
    # bucket of the default ramp now clears the accent by >= 23.8 dE (14.6 deuteranopic), up from
    # 2.62 (1.97), and the ramp's weakest step IMPROVES in both views (5.91 -> 6.66 normal,
    # 1.44 -> 1.60 at the deuteranopic handover). It is >= 31 dE from every other hue in the app
    # (every neutral, semantic and CHART_SERIES token; lime is the nearest). A darker, duller
    # yellow buys more distance from amber but costs a third of the deuteranopic span; this is the
    # measured balance. tests/test_contrast.py holds the separation and the steps.
    data_mid = "#EFE45A"

    # --- the video position: WHERE THE PICTURE IS, drawn on top of the data ---
    # The map's video-position marker was C.behind, and C.behind is the default ramp's bucket 0
    # EXACTLY — so in every data line mode (Speed, Δ, Δ rate, Grip, Pedal, Elevation) the one dot
    # that says "the video is here" was the colour of "slowest / most behind / full brake" under
    # it. Measured on the present recordings (Sandown 3h 2026, MK_18_09_26), the median lap spends
    # 20-24 % of its time in that bucket under Pedal and 3-7 % under Speed, Δ, Δ rate and
    # Elevation. The ramps between them run red -> yellow -> green and orange -> light -> blue, so
    # the one family NEITHER palette passes through is magenta, and this one was picked by
    # measurement: >= 59.2 CIE76 dE (15.6 deuteranopic) from all 32 buckets of both palettes —
    # 26.0 / 10.3 in CIEDE2000, so the margin is not a CIE76 chroma artefact — and >= 67.8 (11.9)
    # from every other ink the map draws, at 4.6:1 on C.surface. Palette-INDEPENDENT on purpose: it
    # clears both ramps as it is, so it needs no accessor and cannot freeze on a flip.
    # tests/test_contrast.py::test_no_map_marker_is_the_colour_of_any_line_mode holds it — and
    # every other map marker — against every mode's colours, off the live widget.
    position = "#E650BE"


# ====================================================================== spatial tokens
# The DIMENSIONAL half of the design system, and the newer half. The colour tokens above were
# always a locked set with a test behind them; every spacing, radius and control height in the app
# was a literal chosen at its own call site. Measured before this block existed, the stylesheet
# alone carried 21 distinct px values, 6 border radii and 12 different padding pairs — among them
# `5px 11px` and `4px 9px`, which nobody chooses. You arrive at those by nudging, and a UI built
# out of nudges reads as assembled rather than designed however good its colours are.
#
# The rule is the same one `class C` has: pick a token, or make the case here for a new step.
# tests/test_design_system.py fails the build on an off-scale value in this file's stylesheet.
#
# THE SCALE IS 4 px BASED WITH ONE 2 px SUB-STEP, and the sub-step is a role, not an escape hatch.
# Four pixels is the least air two SEPARATE things can have and still read as separate at this type
# size, so SPACE_XS is the floor for a gap BETWEEN elements. SPACE_XXS is for the gap WITHIN one
# element — a value and its own caption, a bar and its own segments, a chip's text and its own
# tint — where 4 px already reads as a break and 2 px reads as "these are one thing". Every step
# is a whole multiple of SPACE_XXS.
SPACE_XXS, SPACE_XS, SPACE_S, SPACE_M = 2, 4, 8, 12
SPACE_L, SPACE_XL, SPACE_2XL, SPACE_3XL = 16, 24, 32, 48
#  XXS  2  intra-component: value↔its caption, an accent rule's weight, a chip's vertical padding
#  XS   4  the tightest gap between two separate things; a control's VERTICAL padding
#  S    8  the default gap inside a row or bar; a control's tight horizontal padding
#  M   12  a control's HORIZONTAL padding; the default gutter inside a panel
#  L   16  separation between GROUPS inside one surface
#  XL  24  a page's own breathing room (empty states, dialog bodies)
#  2XL 32  } the two large-surface insets — the welcome drop zone is the only thing wide enough
#  3XL 48  } to need them, and it needs both (48 across, 32 down)

# Corner radii, by what the thing IS rather than by how big it looks: a control, a card, a large
# surface. Three steps replace six, and the mapping is mechanical — if you are styling something
# the pointer can press, it is RADIUS_S.
RADIUS_S, RADIUS_M, RADIUS_L = 4, 8, 16   # controls · cards & chips · large surfaces

# --- sizes ---
# Heights that are DECLARED rather than emergent. Before this, the app had two icon-button size
# families (26x24 and 32x30) and four panel headers whose heights were whatever their tallest
# child happened to be.
BORDER_PX = 1                # the app's hairline: every control border, every panel rule
CTRL_H = 28                  # every button and combo in a header or a toolbar
ICON_BTN = QSize(28, 28)     # square icon button — replaces the 26x24 / 32x30 split (Phase 3)
ICON_PX = SPACE_L            # the GLYPH inside an icon button (see widgets.icon_button)
PANEL_HDR_H = 36             # a panel's identity row, declared not emergent (Phase 2)
TOOLBAR_H = 32               # a panel's control row, where it has one (Phase 2)
HIT_MIN = 24                 # pointer-target floor — nothing clickable may be smaller
SPLITTER_HANDLE_PX = 8       # divider hit area (see the splitter section of the stylesheet)
FOCUS_RING_PX = 2            # keyboard focus ring width (see the focus-ring section)
GRID_ROW_H = CTRL_H          # 28 — a grid whose ROW is the primary click/seek target
GRID_ROW_DENSE_H = HIT_MIN   # 24 — a report grid; still a legal pointer target
EMPTY_MEASURE_PX = 440       # the widest a column of PROSE may be set (widgets.EmptyState)
WELCOME_CARD_W = 640         # the welcome card's width: a calm card, not the whole screen (2A)
# The Laps tab's Δbest bar (lap_table._TowerDelegate): sizes of a THING, so they sit here.
LAP_BAR_H = 6                # the bar's thickness, centred on the row
LAP_BAR_MIN_PX = 56          # the bar's track, added to the Δ column's own text width
LAP_BAR_ALPHA = 150          # 0-255: the bar is a cue under the digits, not a second number

# EMPTY_MEASURE_PX is an EXTENT, not a gap, which is why it sits with the sizes and not with the
# SPACE scale — the same argument tests/test_design_system.py's `_CALLS` preamble makes for a
# dialog's 560 px measure and the busy bar's 220 px length: those are sizes of THINGS.
#
# WHAT IT IS FOR. Sixteen "nothing to show" states were measured at one type size and ran from 19
# to 138 characters per line — a 7x spread — because not one of them set a maximum width, so each
# state's measure was really the width of whatever pane it happened to land in (QA D2-12). The
# charts panel's zero-lap sentence set 134 characters across an 869 px pane while the map's set 57
# across 372, in the same window, in the same frame. Typography's readable band is ~45-75
# characters; 440 px lands mid-band at BODY in the shipped face, and
# tests/test_state_surfaces.py asserts that from the LIVE font metrics rather than from this
# comment, so a font change surfaces here instead of in a screenshot six months later.

# THE TWO GRID ROWS ARE DERIVATIONS, NOT A NEW SCALE, and the distinction matters because a
# DENSITY_* ladder was the obvious thing to reach for here and it was measured down.
#
# Every repeating unit in the app was censused: the tile is one number (35, all 28 of them), the
# panel header one (36 x4), the toolbar one (32 x2), the control one (CTRL_H everywhere), the table
# header row one (29 x9). SIX of the app's seven repeating kinds were already exactly one value.
# The entire spread lived in the GRID ROW — 28 (Laps, Corners), 22 (the five Stats report tables),
# 30 (the Library dialog) — and two of those three were not decisions at all: Library's 30 is Qt's
# own default, written by nobody, and Stats' 22 was documented at its call site as "the
# consistency-table convention" for a panel DELETED in PR #111. A new ladder bought to preserve
# numbers nobody chose is precisely the argument tests/test_design_system.py already makes, in its
# own prose, against buying a PROSE_* step.
#
# So the two names are aliases of tokens that already exist, and what they add is the SENTENCE:
#   * GRID_ROW_H is CTRL_H because a row you click is a control. Laps and Corners spelled it as a
#     bare 28 in two files and passed the dimension guard only because 28 happens to be in its
#     SIZES set — the number was right and it was a coincidence.
#   * GRID_ROW_DENSE_H is HIT_MIN because a report grid may be denser than a control, but not
#     denser than the floor: three of the five Stats tables ARE row click targets (SelectRows +
#     SingleSelection + ClickFocus, wired to the map's corner ring), and 35 of their rows shipped
#     at 22 px, two pixels under the floor this file declares two lines above. The probe every
#     earlier hit-target sweep used enumerates buttons, combos, sliders and header sections — it
#     has no `row` kind, so a clickable table row had never been in scope.
# A grid whose rows are NOT a target and whose content is wrapped prose (Coaching's
# ResizeToContents opportunities list) is a different kind of row and takes neither.
# tests/test_design_system.py::test_every_grid_row_is_one_of_the_two_declared_heights measures both
# halves on the real view.

# ICON_PX is a SEPARATE decision from ICON_BTN, and both halves shipped hand-picked: the four ⛶
# panel buttons drew a 15 px glyph in a 26x24 box, the five video-transport buttons an 18 px glyph
# in a 32x30 one. Neither ratio was chosen — they are 0.60 and 0.58 of the button — so one glyph
# step that lands between them changes what either family reads like by about a pixel while making
# "how big is the picture inside a button" a thing the app decides ONCE. SPACE_L in the ICON_BTN
# box leaves ctrl_content_h(28, SPACE_XXS) = 22 px of content, i.e. SPACE_XXS of air on every side
# of the glyph after the button's own padding and border — more room than the shipped transport
# button had (1 px), which is why the smaller box does not read as tighter.


def ctrl_content_h(total: int = CTRL_H, pad_v: int = SPACE_XS,
                   border_v: int = 2 * BORDER_PX) -> int:
    """A control's QSS `min-height` so that its OUTER height is `total`.

    `border_v` is the rule's TOTAL vertical border, so it reads straight off the rule it belongs
    to: a boxed control (`border: 1px`) charges 2 * BORDER_PX — the default, since most do — a menu
    row charges 0, and a tab, whose only border is its SPACE_XXS underline, charges SPACE_XXS.

    Qt's stylesheet box model reads `min-height` as the CONTENT rectangle and then adds the rule's
    own padding and borders on top, so a rule that wants a 28 px control cannot just say 28.

    This helper is the whole reason CTRL_H can BE 28. A QPushButton in this theme has a 16 px
    content height (Inter at BODY), so padding alone lands it on 24 (SPACE_XS) or 32 (SPACE_S) and
    nothing between — 28 is simply not reachable by choosing a spacing step, which is why the
    shipped button carried an off-scale 6 px padding and stood 30 px tall. Declare the height, then
    derive the stylesheet number from it, and every button, combo and tab shares one measurement.

    tests/test_design_system.py reconstructs the outer height of every min-height rule in the
    stylesheet — value + that rule's own padding + that rule's own border — and requires the result
    to be a declared size token, so a later nudge to EITHER half fails the build."""
    return total - 2 * pad_v - border_v


def pill_radius(size: int) -> int:
    """The `border-radius` that makes a `size`-px control a CIRCLE / a full pill.

    Half the box, by definition — a derivation, not a fourth radius step, in the same sense
    that focus_pad (below) is not a fourth padding step. The stylesheet already contained this relation without saying so: the scrub
    knob is SPACE_L across at RADIUS_M, which is a circle only because RADIUS_M happens to be half
    of SPACE_L. The video transport's own scrub handle needed the same shape at HIT_MIN and could
    not spell it, so it shipped as a hand-written `border-radius: 12px` in a stylesheet string
    inside video_view.py — off the scale, and out of reach of the guard.

    tests/test_design_system.py accepts a radius that is pill_radius() of a declared size token,
    which is why a circle no longer has to be an exemption."""
    return size // 2


def focus_pad(v: int) -> int:
    """A padding step minus the pixel the focus ring's extra border takes.

    The ring is FOCUS_RING_PX where the resting border is BORDER_PX, so a `:focus` rule that kept
    its base padding would grow its control by 2 px in each axis every time the keyboard landed on
    it. Handing that pixel back out of the padding keeps the OUTER box identical, which is the
    contract tests/test_focus_cues.py pins ("nothing may change size or position between the two
    states").

    The shipped `5px 11px` and `4px 9px` — the two paddings in the whole stylesheet that look most
    obviously nudged — were exactly this compensation, computed by hand off two different bases.
    They are not off-scale values; they are a scale value minus a known constant, and saying so in
    code is what lets the guard verify the relationship instead of exempting the numbers."""
    return v - (FOCUS_RING_PX - BORDER_PX)


# ====================================================================== accessible palette
# The three semantic colours that carry MEANING BY HUE — ahead/behind on the Δ readout + rainbow,
# and the two "best" cues in the lap table (best lap, best sector) — are the accessibility hazard:
# ~8% of males can't tell the default red/green apart. So they live behind a PALETTE SELECTOR (one
# source of truth) rather than as raw hex sprinkled through the views. The default palette is the
# original red/green/purple (no change for existing users); the "colour-blind-safe" palette swaps
# in a blue/orange deuteranopia-safe axis (+ a distinct teal best-sector). Views read these through
# the accessor functions below (ahead_colour / behind_colour / best_lap_colour / best_sector_colour
# / ramp_mid_colour / delta_colour / rainbow_colors), NEVER C.ahead / C.behind / C.best directly,
# so flipping the palette recolours every surface at once.
#
# THIS IS A CALL-TIME CONTRACT, and a MODULE CONSTANT silently breaks it: a name bound once at
# import (`SERIES_BEST = C.ahead`) captures the palette that was active at import and can never
# move again, so the surface it feeds freezes on the flip while every accessor-fed surface beside
# it changes. That is exactly what happened to the charts' best-lap curve, and
# tests/test_contrast.py::test_no_module_constant_freezes_a_palette_hue now fails the build if any
# module in studio/ re-introduces one.
PALETTE_STANDARD = "standard"
PALETTE_COLORBLIND = "colorblind"

# blue = ahead/faster/success, orange = behind/slower — the standard deuteranopia-safe pair (they
# stay distinct under red-green colour blindness AND in greyscale, unlike red/green). Best lap reads
# as "success" so it shares the ahead blue; the best-sector cue needs to differ from the best-lap
# cue, so it takes a distinct teal (also CB-safe against both blue and orange).
#
# "mid" is the map ramp's MIDDLE anchor (see rainbow_colors) and is PER-PALETTE for a measured
# reason. The default ramp is red -> C.data_mid -> green: its own data hue, NOT the accent, so the
# selection chrome drawn ON the ramp (the start line, the primary lap's brake glyphs) never
# dissolves into it (see the note on C.data_mid). It was red -> amber accent -> green until then.
# Reusing that amber in the colour-blind palette killed the ramp's whole lower half: amber
# #F5A623 sits right next to the CB "behind" orange #F0902B, so buckets 0..7 spanned deuteranopic
# CIE76 dE 7.5 with per-bucket steps of 0.90-1.16 — below the ~2.3 JND, i.e. a flat orange bar over
# half the speed range, and 5.4x WORSE than the same half of the DEFAULT ramp (40.3). The CB
# palette therefore diverges through a light warm neutral instead, which is the textbook CB-safe
# orange -> light -> blue diverging scheme: lower half 58.3, upper 69.0, minimum step 7.01 (3x JND).
_PALETTES = {
    PALETTE_STANDARD:  {"ahead": C.ahead, "behind": C.behind, "best": C.best, "mid": C.data_mid},
    PALETTE_COLORBLIND: {"ahead": "#4C9BFF", "behind": "#F0902B", "best": "#38C7C7",
                         "mid": "#EDE7DC"},
}

# The active palette name. Set once at startup from the persisted pref (see set_palette / the app);
# defaults to STANDARD so nothing changes for an existing user and every not-yet-migrated call site
# renders as before.
_active_palette = PALETTE_STANDARD


def set_palette(name: str) -> None:
    """Select the active semantic palette (PALETTE_STANDARD / PALETTE_COLORBLIND). Unknown names
    fall back to STANDARD. Changes what ahead_colour / behind_colour / best_*_colour /
    ramp_mid_colour / delta_colour / rainbow_colors return, so the caller re-renders the delta
    readout, lap table, charts and rainbow map afterwards. The single toggle for the colour-blind-
    safe option."""
    global _active_palette
    _active_palette = name if name in _PALETTES else PALETTE_STANDARD


def active_palette() -> str:
    """The active palette name — for the app to reflect the current View-menu checkmark / persist."""
    return _active_palette


def ahead_colour() -> str:
    """The 'ahead / faster / success' hue for the ACTIVE palette (green by default, blue in the
    colour-blind palette). The one place the ahead colour is resolved."""
    return _PALETTES[_active_palette]["ahead"]


def behind_colour() -> str:
    """The 'behind / slower' hue for the active palette (red by default, orange colour-blind)."""
    return _PALETTES[_active_palette]["behind"]


def best_lap_colour() -> str:
    """The overall-best-lap foreground for the active palette. Reads as 'success', so it shares the
    ahead hue (green / blue) — matching the lap-table best-lap cells to the chart's best-lap curve."""
    return ahead_colour()


def best_sector_colour() -> str:
    """The per-sector session-best foreground for the active palette (purple by default, teal in the
    colour-blind palette). Distinct from best_lap_colour so the two 'best' cues never collide."""
    return _PALETTES[_active_palette]["best"]


def ramp_mid_colour() -> str:
    """The MIDDLE of every data scale for the active palette: C.data_mid by default, a light warm
    neutral in the colour-blind palette — see _PALETTES for the measured reason. The map ramp's mid
    anchor (via rainbow_colors), the GPS-quality strip's "moderate" band and the derived "warn"
    marks all read it. Never the accent, in either palette: amber is what the USER picked. It is
    an accessor, not a constant, so none of those surfaces can freeze mid-flip."""
    return _PALETTES[_active_palette]["mid"]


def verdict_colour(tone: str) -> str:
    """The ink for a DATA TRUST VERDICT of `tone` (data_quality.TONE_*): the GPS-quality strip's
    own three verdict hues — good, moderate, poor — so a verdict and the bar it points at agree in
    colour, in either palette (accessors, resolved per render). NEUTRAL takes the primary text: a
    verdict that judges nothing is set apart by weight alone, never by a hue."""
    hue = {"good": ahead_colour, "caution": ramp_mid_colour, "bad": behind_colour}.get(tone)
    return hue() if hue is not None else C.text


#: The MARK a caution / bad verdict is drawn behind, so tone is never carried by colour alone
#: BETWEEN tones either: in the colour-blind palette caution's hue sits 1.07:1 from the neutral
#: text. Two different marks, both in the UI face (tests/test_glyph_vocabulary.py's ledger): ⚠ is
#: the app's flagged-lap mark; × is the failed-check cross. Good and neutral carry none. Drawn,
#: never part of a row's text: the card's `text()` and accessible strings stay the words alone.
VERDICT_MARK = {"caution": "⚠", "bad": "×"}


def verdict_html(words: str, tone: str) -> str:
    """A verdict's words as the rich-text run a DATA TRUST row leads with: `verdict_colour` at
    semibold, behind its tone's `VERDICT_MARK` if it has one. Escaped here, so a caller cannot
    forget; the words are the row's own, unchanged."""
    mark = VERDICT_MARK.get(tone)
    return (f'<span style="color:{verdict_colour(tone)}; font-weight:600">'
            + (f"{mark} " if mark else "")
            + f"{html.escape(words, quote=False)}</span>")


# ---- heat shades: a cell background graded in the ahead / behind hue (CORNERS BY LAP). Opacity
# of the ACTIVE palette's hue over C.surface per |level| 1..2 (stats.MATRIX_HEAT_STEPS), measured
# both ways: the top is capped by legibility (C.text on it ≥ 4.61:1 in both palettes; the standard
# green binds, 0.42 fell to 4.43), and the two steps are told apart — each is ≥ 1.35:1 against the
# step below it (the surface, then the lighter shade), where 0.16 had sat at 1.27:1.
HEAT_ALPHAS = (0.20, 0.40)


def heat_fill(level: int) -> str | None:
    """The opaque background for a heat level (−2 … +2; negative = quicker, the ahead hue), or None
    at 0 — short of the first step a cell keeps the table's own row tone. Call-time, like every palette
    accessor, so a colour-blind flip re-shades the grid on its next render."""
    if not level:
        return None
    hue = ahead_colour() if level < 0 else behind_colour()
    a = HEAT_ALPHAS[min(abs(level), len(HEAT_ALPHAS)) - 1]
    f, b = QColor(hue), QColor(C.surface)
    return QColor(round(f.red() * a + b.red() * (1 - a)), round(f.green() * a + b.green() * (1 - a)),
                  round(f.blue() * a + b.blue() * (1 - a))).name().upper()


# Categorical lap-curve palette (amber accent first). These are IDENTITY colours (which lap is
# which), not the ahead/behind SEMANTIC hues, so they are palette-independent — the map already
# carries no red/green meaning here. The best lap is NOT in this list: it is drawn in
# best_lap_colour() at draw time so it always matches the lap table, in either palette.
CHART_SERIES = [
    C.accent,    # amber  — primary / first lap (also the app accent)
    "#5BC8E0",   # cyan
    C.best,      # purple
    "#7FA8F5",   # soft blue
    "#E89B6B",   # coral / soft orange
    "#9FD66B",   # lime-leaning green (distinct from the best-lap C.ahead green)
]

# The MARK palette (studio/marks.py) — the hues a mark's stored colour NAME resolves to.
#
# A mark stores a name, never a hex: a frozen hex would opt every mark out of the colour-blind
# palette the rest of the app switches with one menu item, and a hand-edited file is far easier to
# read as "coral" than as "#E89B6B".
#
# The five IDENTITY names are CHART_SERIES slots 1-5 verbatim, because those already carry the
# measured deuteranopia separation work above and there is no reason for the app to own a SECOND
# categorical set. SLOT 0 (the amber accent) IS NOT OFFERED: the scrub bar this palette is painted
# over already spends the accent on the current-lap bracket 10 px below, and the accent means what
# the user SELECTED, which a note is not. (It was also, until C.data_mid, the very hue `warn`
# resolved to in the standard palette — one colour wearing two labels.) `grey` is the NEUTRAL the default "note" type opens with, and `warn` / `bad` are the two
# SEMANTIC hues reserved for the derived marks: a mark that says "the GPS dropped out here" must
# wear the hue the surfaces reporting that already wear, or the marks band and the quality strip a
# sub-step below it would disagree in colour about one fact.
#
# The two semantic names resolve through the palette ACCESSORS at call time — a module constant
# would freeze the hue at import and never move again (see the note over _PALETTES, and
# tests/test_contrast.py::test_no_module_constant_freezes_a_palette_hue).
_MARK_SERIES = {"cyan": 1, "purple": 2, "blue": 3, "coral": 4, "lime": 5}


def mark_colour(name: str) -> str:
    """The hue for one mark colour NAME (studio/marks.py `COLOURS`). Unknown names fall back to the
    neutral rather than raising — a garbage colour in a hand-edited store must cost the note its
    hue, never its existence."""
    slot = _MARK_SERIES.get(name)
    if slot is not None:
        return CHART_SERIES[slot]
    if name == "warn":
        return ramp_mid_colour()
    if name == "bad":
        return behind_colour()
    return C.text_dim


# A THIRD identity channel, for the layers that are filled GLYPHS rather than stroked lines. #156
# gave the curves and the legend a per-slot dash pattern (plots_view.SERIES_DASH), but a brake
# marker has no stroke to dash: it was one filled triangle in six hues, so on that layer hue was
# still the only cue. Two CHART_SERIES pairs do not survive deuteranopia — measured CIE76 under the
# Machado-2009 severity-1.0 matrix tests/test_contrast.py uses (JND 2.3):
#     slot 2 #B794F6 vs slot 3 #7FA8F5 = 1.27   (26.27 to normal vision) — BELOW the JND
#     slot 4 #E89B6B vs slot 5 #9FD66B = 7.90   (60.97 to normal vision) — weak
# Every other pair is >= 20.01, so colour already separates them and the shape budget is spent
# where colour is weakest: slots 2/3 get the most distinct pair in the set (square vs diamond,
# mask distance 1-IoU = 0.56 at the 9 px worst case) and slots 4/5 the next (0.41).
#
# All six are FILLED shapes with the same bounding box, because glyph SIZE is already spent
# encoding peak decel (brake_glyph_size, 9-18 px): pyqtgraph scales every symbol into the same
# box, so extent — which is what the eye reads as "bigger" — is identical across shapes (measured
# 10x10 at size 9 and 19x19 at size 18 for all of them) and the decel ramp still reads. Slot 0
# stays "t", so the one-lap default and the map's single-lap trace draw exactly what they drew.
#
# A SLOT'S SHAPE IS NOT FREE: the brake glyphs share a canvas with marker classes that are not
# laps, and those own shapes of their own (RESERVED_SYMBOLS). The first cut of this list handed
# slot 1 the circle — which is the map's corner-apex dot, in the SAME hue, because
# map_view.CORNER_LEFT_COLOR *is* CHART_SERIES[1]. Hue had never separated those two classes;
# shape was the only thing that did, and giving the lap glyphs a shape channel spent it. Slot 1
# is a star instead: mask distance 1-IoU 0.645 from the circle at the 9 px worst case — more
# separation than the 0.60 the shape-only slot 2/3 pair gets — and >= 0.45 from every other slot,
# above this list's own 0.41 floor. Measured with the same rasterized-mask method as the pairs
# above, on the very QPainterPaths pyqtgraph draws.
SERIES_SYMBOL = [
    "t",     # slot 0  triangle-down (the shipped glyph)
    "star",  # slot 1  5-point star (NOT the circle — see RESERVED_SYMBOLS)
    "s",     # slot 2  square   ┐ the deuteranopic dE 1.27 pair: this is the one that
    "d",     # slot 3  diamond  ┘ has to be carried by shape alone
    "t1",    # slot 4  triangle-up ┐ the dE 7.90 pair
    "p",     # slot 5  pentagon    ┘
]

# Shapes that belong to a NON-lap marker class and are therefore not available to SERIES_SYMBOL.
# A lap glyph that takes one of these is separated from that class by hue alone — and on the map
# the hues are the same value, so it is separated by nothing at all. Both entries are the round
# silhouette: the corner-apex dots and the apex highlight ring are plain ScatterPlotItems (default
# symbol "o"), and the video-position marker is a pg.TargetItem, whose "crosshair" path fills to
# the same circle. tests/test_charts_panel.py fails the build on any overlap.
RESERVED_SYMBOLS = ("o", "crosshair")


def series_slot(colour) -> int:
    """The CHART_SERIES identity slot a lap glyph colour belongs to (0 when it is not an identity
    colour — the always-on BEST lap, which is drawn in best_lap_colour()).

    Derived from the colour rather than plumbed alongside it on purpose: the glyph's shape and its
    hue then come from the same value and can never disagree, and the shape automatically matches
    the dash pattern of the curve it rides (both key off the same slot). The best lap falling back
    to slot 0's triangle is safe by measurement — its hue is >= 17.0 deuteranopic dE from every
    identity colour in BOTH palettes, so colour separates it from a slot-0 lap on its own."""
    try:
        want = QColor(colour).name().upper()
    except Exception:
        return 0
    for i, c in enumerate(CHART_SERIES):
        if QColor(c).name().upper() == want:
            return i
    return 0


def series_symbol(colour) -> str:
    """The pyqtgraph glyph symbol for a lap colour (see SERIES_SYMBOL / series_slot)."""
    return SERIES_SYMBOL[series_slot(colour) % len(SERIES_SYMBOL)]


# --- the MAP's brake glyphs: one hue of their own (cool/map-hero) ---
# The map's brake glyphs used to wear their LAP's colour — the best lap's green, which is the Speed
# ramp's own "fast" end (and the Pedal ramp's "throttle" end), so a brake point painted the colour
# of flat-out. On the map they now share ONE violet, and lap identity in compare is carried by the
# SERIES_SYMBOL shape alone (the shapes were built to carry it without hue). Picked by measurement
# (CIE76, the Machado deuteranopia matrix tests/test_contrast.py uses): >= 52.1 dE (18.2
# deuteranopic) from all 32 buckets of BOTH ramps and both best-lap hues, >= 41.0 (34.7) from every
# other ink the map draws (marker magenta, accent, greys, CHART_SERIES), 3.69:1 on C.surface.
# Palette-INDEPENDENT on purpose, like C.position. The speed chart keeps lap-coloured glyphs: there
# each glyph rides its own lap's curve, which is what its colour names.
MAP_BRAKE_COLOR = "#8A5CFF"


# Track-map current lap coloured by a channel (speed / Δ-vs-best), quantized into MAP_RAINBOW_N
# buckets through the behind → mid → ahead ramp so it matches the Δ readout. The ramp anchors
# follow the ACTIVE palette (see rainbow_colors), so the colour-blind option recolours the map too.
MAP_RAINBOW_N = 16  # rainbow buckets (one PlotCurveItem each); smooth enough, cheap enough


def _hex_rgb(h: str) -> tuple[int, int, int]:
    h = h.lstrip("#")
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def qcolor(token: str, alpha: int | None = None) -> QColor:
    """A `QColor` from a theme hex token, with an optional alpha override (0-255). The one shared
    home for this primitive — the g-meter overlay and the video-export compositor both had a
    byte-identical local `_c`."""
    col = QColor(token)
    if alpha is not None:
        col.setAlpha(alpha)
    return col


def rainbow_colors(n: int = MAP_RAINBOW_N) -> list[str]:
    """`n` hex colours low→high along the behind → mid → ahead ramp (index 0 = slow/losing,
    n-1 = fast/gaining). ALL THREE anchors follow the ACTIVE palette, so the map ramp matches the Δ
    readout in both the default (red→yellow→green) and colour-blind (orange→neutral→blue) palettes —
    and the colour-blind ramp keeps a usable lower half, which a shared amber mid anchor destroyed
    (see _PALETTES["mid"])."""
    anchors = [_hex_rgb(behind_colour()), _hex_rgb(ramp_mid_colour()), _hex_rgb(ahead_colour())]
    out = []
    for i in range(n):
        t = i / (n - 1) * (len(anchors) - 1)
        k = min(int(t), len(anchors) - 2)
        f = t - k
        a, b = anchors[k], anchors[k + 1]
        rgb = (round(a[c] + (b[c] - a[c]) * f) for c in range(3))
        out.append("#{:02X}{:02X}{:02X}".format(*rgb))
    return out


# Dead band: |Δ| <= half a displayed centisecond reads as 'even', not ahead/behind.
DELTA_EVEN_EPS_S = 0.005


def reads_even(d: float) -> bool:
    """Whether Δ `d` is 'even' for its colour and arrow — decided on what is PRINTED.
    A raw running Δ: inside the DELTA_EVEN_EPS_S band (float noise). A `PrintedGap` (a finished
    lap's gap at its flag): exactly when it prints 0.00 (`prints_level`), as `format_delta_value`
    prints it with no band — so a 5 ms gap printing "+0.01" takes the colour and arrow 6 ms's
    "+0.01" takes, never a neutral one beside identical digits (cool/one-figure-for-a-5ms-gap)."""
    if isinstance(d, PrintedGap):
        return prints_level(d)
    return abs(d) <= DELTA_EVEN_EPS_S


def delta_colour(d: float | None) -> str | None:
    """Three-way Δ colour for the ACTIVE palette: ahead_colour() if ahead, behind_colour() if
    behind, None (neutral) for no/even delta (`reads_even`). Routes through the palette accessors
    so the colour-blind-safe option recolours every Δ surface (readout, chart, corner table) at
    once."""
    if d is None or reads_even(d):
        return None
    return ahead_colour() if d < 0 else behind_colour()


# Non-colour redundancy for the Δ ahead/behind cue: a small directional arrow paired with the
# already-signed number so "am I ahead or behind" reads WITHOUT hue (survives greyscale / colour
# blindness). Ahead (faster, Δ < 0) → ▲ "gaining"; behind (slower, Δ > 0) → ▼ "losing"; even → none.
# The sign (−/+) and the arrow agree, so the cue is doubly non-colour.
#
# THESE TWO CODEPOINTS WERE NEVER THE DEFECT, AND CHANGING THEM WOULD MAKE ONE. On #DiffBox the
# arrow's ink once stood 14x14 px, 2 px BELOW the centre of the 18 px digits beside it. What moved
# it was the SURFACE: #DiffBox and #PaneBadge declared `font-family: {MONO_STACK}` in the QSS,
# which out-ranks the view's own setFont, and Menlo (the first name in that stack that exists on
# macOS) centres every geometric shape on the x-height. Eight candidate marks across four Unicode
# blocks were measured: every one Menlo carries sits low, and the three that centre (⬆⬇ ▴▾ ▵▿) are
# not in Menlo at all — they arrive from .AppleJapaneseFont / .AppleSystemUIFont /
# .AppleKoreanFont, a NEW borrowed face, the defect PR #189 removed.
# So the QSS family is gone from both rules and the labels paint the mono_font their views set
# (Inter + tnum, which survives the stylesheet's font merge): the arrow now stands at the digits'
# height and centre. tests/test_charts_header_budget.py measures that from the window composite,
# and tests/test_glyph_vocabulary.py's module docstring keeps the history.
DELTA_AHEAD_ARROW = "▲"   # ahead / gaining (negative Δ)
DELTA_BEHIND_ARROW = "▼"  # behind / losing (positive Δ)


def delta_arrow(d: float | None) -> str:
    """The non-colour direction glyph for a Δ: ▲ ahead, ▼ behind, '' even/None. Pairs with the
    signed number so ahead-vs-behind never depends on hue alone (the accessibility redundancy).
    Even by `reads_even`, as `delta_colour` is."""
    if d is None or reads_even(d):
        return ""
    return DELTA_AHEAD_ARROW if d < 0 else DELTA_BEHIND_ARROW


# --- trust tier: how an UNVERIFIED / estimated value reads ---------------------------------
# A value the product can't fully stand behind (provisional lap timing on an unconfirmed start
# line today; grip "est"/estimated channels next) is rendered MUTED + ITALIC so it visibly
# carries less authority than a validated figure, without hiding it. One source so every
# unverified surface (lap table, future estimate labels) reads identically. Apply via
# apply_provisional_style(item) on a QTableWidgetItem, or the [trust="provisional"] QSS role on
# a styled QLabel.
PROVISIONAL_COLOR = C.text_dim  # muted (not muted-most: still legible, just demoted)


def apply_provisional_style(item, on: bool = True) -> None:
    """De-emphasize a QTableWidgetItem as PROVISIONAL (muted + italic) when `on`, else restore a
    non-italic font (the caller sets the real foreground). Font-only here so callers keep owning
    the colour rules (best/dropout/base); colour is applied by the caller via PROVISIONAL_COLOR.
    Pacer-free, Qt-only — the single visual treatment for an unverified table value."""
    font = item.font()
    font.setItalic(bool(on))
    item.setFont(font)


# A separate, lighter trust tier from PROVISIONAL: an ESTIMATED value is a real inferred reading the
# product DOES stand behind as an estimate (grip utilisation, the brake/throttle band, the
# brake-point model's bound), not an unverified one to demote. It carries the same
# "(est)"/ESTIMATED wording the inferred brake/throttle band + Stats ▸ BRAKING's bound already use,
# so every estimate reads identically; the cell stays full-strength (no muting/italic) because it
# IS a value to trust as an estimate — the label is what signals the tier.
# The ONE canonical short form for an inline "estimated" badge/suffix. Everything user-facing that
# marks a value as estimated uses this (grip column, BRAKING's bound, the brake/throttle legend),
# so the app never spells it four ways ("(est)"/"(EST)"/"ESTIMATED"/"(est.)"). Longer explanatory
# tooltip PROSE may still say the full word "estimated"; only the short chips/suffixes unify here.
#
# IT IS THE IN-APP HALF OF A TWO-HALF VOCABULARY. `studio/data_quality.py` carries the other half
# — the UK Government Analysis Function's standard table symbols ([e] estimated, [p] provisional,
# [u] low reliability, [b] break in series) — and the per-marker decision about which of them
# pacer adopts, which it refuses, and why. The split is by SURFACE: a live cell has hover, colour
# and weight, so "(est)" (a word, no key needed) beats "[e]" there; an exported table has none of
# those, so the codes win there. This constant stays the app's, and the codes stop at the app's
# edge. Read that note before adding any new mark to either side.
ESTIMATED_MARK = "(est)"      # the bare canonical inline marker
ESTIMATED_SUFFIX = f" {ESTIMATED_MARK}"   # appended to a column/label title carrying an estimated value


def estimated_label(title: str) -> str:
    """`title` with the shared ESTIMATED marker appended — the one place the "(est)" wording lives,
    so the grip column, future estimate labels, etc. all read the same."""
    return f"{title}{ESTIMATED_SUFFIX}"


# WHAT A GRIP READING CAN BE COMPARED WITH — one sentence, shared verbatim by every surface that
# shows one: the "Grip (est)" column on the Corners tab and on the Stats page's CORNERS table (both
# `driving.corner_grip`, the median of the per-sample value over the corner) and the map's Grip line
# (`driving.grip_utilization`, that per-sample value, over the SAME session divisor). #346 measured
# it on four recordings (studio/docs/grip-regrounding-2026-09.md): WITHIN one corner, across laps,
# the reading tracks the corner's own time, and survives the lap's pace being removed. BETWEEN
# corners the test has no power with one track's handful of corners, so a low corner is NOT a
# corner shown to have grip to spare, and a sortable column of corners invites exactly that
# reading. No figure goes in
# this sentence: the measured values live in the probe and the doc, where they can be re-derived,
# and a number typed into shipping copy is right on one recording and quietly wrong on the next.
GRIP_COMPARE_NOTE = ("Compare it lap to lap within the same corner, not corner to corner: a lower "
                     "reading does not mean that corner has more grip to spare.")


# Δ/speed text formatters: single source for the live #DiffBox and the burned-in export.
# Composable fragments so the two readouts can't drift.


# --- brake-glyph size ramp (shared by the map + speed-chart brake markers, so the two glyphs
# can't drift): peak decel (g) maps linearly between a floor and a cap. ---
BRAKE_MARKER_MIN_PX = 9      # glyph px at/below BRAKE_DECEL_LO (a light dab)
BRAKE_MARKER_MAX_PX = 18     # glyph px at/above BRAKE_DECEL_HI (a hard stomp)
BRAKE_DECEL_LO = 0.10        # g: floor of the size ramp
BRAKE_DECEL_HI = 0.45        # g: cap of the size ramp


def brake_glyph_size(peak_decel: float) -> float:
    """Brake-event peak decel (g) -> marker glyph size (px), clamped to the ramp ends.

    Returned in LOGICAL px and used as is: a pxMode=True ScatterPlotItem's `size` is already
    device-independent (measured: size=18 draws a 19x19 logical box at DPR 1 and 2 alike), unlike
    the pen widths next to it — see line_width."""
    frac = (float(peak_decel) - BRAKE_DECEL_LO) / max(BRAKE_DECEL_HI - BRAKE_DECEL_LO, 1e-6)
    return BRAKE_MARKER_MIN_PX + min(max(frac, 0.0), 1.0) * (BRAKE_MARKER_MAX_PX - BRAKE_MARKER_MIN_PX)


# ================================================================= HiDPI chart/map line weights
# pyqtgraph's mkPen sets `pen.setCosmetic(True)` unconditionally (0.14.0), and a COSMETIC pen's
# width is in DEVICE pixels — Qt does NOT multiply it by the painter's devicePixelRatio. So a
# `width=1` gridline is one DEVICE pixel at every DPR: full weight on a normal display and HALF
# weight on a Retina panel, while the plain Qt widgets beside it scale correctly. Measured on the
# shipped charts at a fixed 1512x982 LOGICAL screen: the delta plot's gridlines are 1.0 logical px
# at DPR 1 and 0.5 at DPR 2, and the always-on best-lap trace (deliberately the thinnest line in
# the app, width=1) degrades to a 0.5-logical-px hairline — in the window AND in the grabs the
# HTML report and the share card embed.
#
# So every chart/map pen width is a LOGICAL px design value that must be multiplied by the DPR
# before it reaches mkPen. `setCosmetic(False)` is NOT the fix: a non-cosmetic pen's width is in
# SCENE units, so it would then scale with the ViewBox zoom — a plot zoomed 4x would draw
# 4x-fat traces, which is a different behaviour, not a corrected one.
#
# THIS IS A CALL-TIME CONTRACT, exactly like the palette accessors above, and for the same reason:
# the DPR is a property of the SCREEN THE WINDOW IS ON, and it changes when the user drags the
# window from the Retina panel to an external monitor. A pen built once at import freezes the
# ratio that happened to be current at startup. Views therefore build their pens at draw time and
# re-resolve on QEvent.DevicePixelRatioChange (see plots_view/map_view/stats_panel `event` and
# library_dialog `showEvent`), and tests/test_charts_panel.py fails the build if a `width=` literal
# reaches mkPen directly — in EVERY studio module that imports pyqtgraph, found by walking the
# package rather than by a list of file names. The list of names was the bug: it held
# plots_view.py and map_view.py, so the Stats page and the Library's PB chart kept drawing one
# device pixel while the guard reported green.
#
# A BARE COLOUR IS A WIDTH TOO. `axis.setPen(C.border)` looks like it sets no width, but pyqtgraph
# builds a width-1 COSMETIC pen from it — the same half-weight hairline, and the one that draws the
# GRIDLINES (AxisItem falls back from tickPen() to pen()). The guard rejects those as well.
_pen_scale = 1.0


def pen_scale() -> float:
    """The device-pixel ratio chart/map pen widths are currently scaled by."""
    return _pen_scale


def set_pen_scale(dpr: float) -> bool:
    """Point the chart/map line weights at a new device-pixel ratio. Returns True when it actually
    moved, so a caller can skip an expensive re-draw on the (common) no-op."""
    global _pen_scale
    new = float(dpr) if dpr and float(dpr) > 0 else 1.0
    if abs(new - _pen_scale) < 1e-6:
        return False
    _pen_scale = new
    return True


def line_width(logical_px: float) -> float:
    """A design line weight in LOGICAL px -> the DEVICE-px width a cosmetic pyqtgraph pen needs.

    Every `pg.mkPen(..., width=...)` in the charts and the map goes through this. Dash patterns do
    NOT need it: Qt specifies a dash pattern in units of the PEN WIDTH, so scaling the width scales
    the pattern with it (measured: the [5,3] pattern draws 5/3 device px at width 1 and 12/4 at
    width 2 — multiplying the pattern too would double-scale it)."""
    return float(logical_px) * _pen_scale


def format_delta_value(d: float | None) -> str:
    """Δ number alone, no glyph/units: em dash for None, else signed 2dp (e.g. −0.31).

    A Δ inside the DELTA_EVEN_EPS_S dead band is snapped to 0 FIRST, so float noise can never
    print the meaningless `-0.00`: `f"{-1.8e-15:+.2f}"` is `-0.00`, which reads as "you are behind"
    on a lap where you are dead level, and the export burns it into the delivered MP4 where the
    recipient cannot correct it. The same dead band already drives delta_colour() and delta_arrow(),
    so all three now agree on what counts as 'even'.

    ONE MINUS (QA REG-3): through `_signal.fmt_signed`, so a Δ behind prints U+2212 like every
    other signed number — this was the ASCII hyphen the hero, the compare badges and every exported
    overlay burned in ("Δ -0.31") — and a dead-even Δ is the unsigned "0.00" (a sign on zero
    invites a direction the number does not have).

    A `PrintedGap` (a finished lap's gap at its flag, `Session.flag_gap`) prints its own digits
    with NO band, as `format_ideal_run` prints the gap to the ideal: it is a whole number of
    milliseconds, so there is no float noise for the band to hide, and it reads level exactly
    when it PRINTS 0.00 (`prints_level`). With the band first, a 5 ms gap read "0.00" on the hero
    and the burned finish frame and "+0.01" in the lap strip's legend and the race readout: one gap,
    two figures at the same two decimals (cool/one-figure-for-a-5ms-gap). Its colour and arrow
    follow the print too (`reads_even`): where a surface colours a ±0.01 gap at all (the compare
    pane badges; the hero tooltip's arrow), 5 ms now wears 6 ms's colour and arrow; the hero, the
    seam and every burned Δ stay neutral and arrow-less under the timing step
    (`overlay.broadcast.is_level`) as before."""
    if d is None:
        return "—"
    if isinstance(d, PrintedGap):
        return fmt_signed(d, 2)
    return fmt_signed(0.0 if abs(d) <= DELTA_EVEN_EPS_S else d, 2)


def format_delta_run(d: float | None, *, units: bool = True, arrow: bool = True,
                     sigil: bool = True) -> str:
    """Δ <v> with an optional trailing ' s' (units=True live box, False export) and an optional
    trailing direction arrow (▲ ahead / ▼ behind). The arrow is the NON-COLOUR redundancy so the
    ahead/behind meaning survives greyscale / colour blindness; the signed value (−/+) already
    agrees with it. `arrow=False` for plain-number contexts (tooltips that name the direction in
    words).

    `sigil=False` DROPS THE LEADING Δ, for a caller whose own sentence already said it (§5.6). The
    hero tooltip read "Δ to your best lap here: Δ +0.00 s" — the glyph twice in one line, once as
    prose and once as notation."""
    v = format_delta_value(d)
    a = f" {delta_arrow(d)}" if (arrow and delta_arrow(d)) else ""
    head = "Δ " if sigil else ""
    if d is None:
        return f"{head}{v}".strip()
    return f"{head}{v} s{a}" if units else f"{head}{v}{a}"


def format_speed_run(speed_kmh: float | None, lap: int | None,
                     unit: str | None = None) -> str:
    """<n> <unit> while a lap is current, else '— <unit>' (no misleading speed outside a lap).
    `unit` (km/h default) converts at the DISPLAY boundary only — `speed_kmh` stays km/h."""
    label = units.speed_label(unit)
    if speed_kmh is None or lap is None:
        return f"— {label}"
    return f"{units.convert_speed(speed_kmh, unit):.0f} {label}"


def speed_number(speed_kmh: float | None, lap: int | None,
                 unit: str | None = None) -> str:
    """Speed number alone (no unit), same no-lap gate as format_speed_run: the rounded speed in
    `unit` (km/h default) or an em dash."""
    if speed_kmh is None or lap is None:
        return "—"
    return f"{units.convert_speed(speed_kmh, unit):.0f}"


def format_delta_speed(d: float | None, speed_kmh: float | None,
                       lap: int | None, unit: str | None = None) -> tuple[str, str | None]:
    """Combined live readout: (text, colour). text = 'Δ <v> s<5 spaces><n> <unit>'; colour =
    delta_colour(d). `unit` (km/h default) applies to the speed number only."""
    text = f"{format_delta_run(d)}     {format_speed_run(speed_kmh, lap, unit)}"
    return text, delta_colour(d)


# The hero readout LEADS with Δ-to-IDEAL — the product's moat number ("how far off your own
# achievable lap are you, right here") — rather than Δ-to-best. Labelled "Δideal" so it can never be
# read as the plain best-lap Δ.
#
# THE DISPLAY CLAMPS AT ZERO, AND THAT IS A DECISION, NOT AN INVARIANT. This comment used to assert
# that "the IDEAL gap is always >= 0 (you can't beat the envelope you helped form)". Since the ideal
# became the corner/straight partition composite (`Session.ideal_segment_bests`) that is true at
# every partition EDGE and at the flag — the minimum was taken over the clean laps there — but NOT
# pointwise. Inside a segment the ideal replays its DONOR lap's pace, and a lap that carries more
# speed into the same corner is transiently ahead of that donor. Swept at 25 ms of media clock over
# every valid lap of the working set's four recordings; "prints a minus sign" is what the readout
# printed before the clamp below existed, a raw Δ under -DELTA_EVEN_EPS_S. Re-measured on the working
# set on 2026-09-23 (T16b), after the edition measured on D24 and Sandown_09_05_2026 went stale when
# #335 changed corner matching and those recordings left the owner's machine (that edition is kept in
# studio/docs/coaching-tables-on-d24.md), again the same day once Q2 made Sandown Park a built-in
# track, and on 2026-09-30 by TRUTH-10, when the lap side moved from equal odometer fraction onto
# its on-track warp. That took the floor from -0.255 s (SD_30_08, 8.32 % negative) to -0.050 s: most
# of the old wobble was the two frames disagreeing about where the lap was, not the donor's pace.
# The C1 split (cool/a-sweeper-and-a-hairpin-are-two-corners, 2026-12-12) gave Sandown Park's ideal
# one more partition edge, and SD_19_09's two rows, re-measured, went from -0.050 / -0.035 s to
# -0.017 s each:
#
# ⚠ PRE-SPLIT — measured before the C1 split of v0.52.0 (7-corner numbering); not re-measured: the
# Sandown 3h and SD_30_08 rows. (MK_18_09's are on the 12-corner MK track, which the split leaves
# at 12 corners on its centreline; not re-measured on its laps either.)
#
#   recording              laps  samples     floor   raw Δ < 0   prints a minus sign
#   Sandown 3h 1 chapter     17    42921  -0.015 s     0.27 %        0.19 %
#   Sandown 3h 3 chapters    62   125212  -0.017 s     0.14 %        0.07 %
#   SD_19_09 1 chapter       26    49666  -0.017 s     0.19 %        0.10 %
#   SD_19_09 2 chapters      36    68632  -0.017 s     0.11 %        0.08 %
#   SD_30_08                 23    44408  -0.022 s     1.17 %        0.41 %
#   MK_18_09 1 chapter       11    31623  -0.014 s     0.54 %        0.20 %
#   MK_18_09 2 chapters      19    53682  -0.009 s     0.20 %        0.08 %
#   and on the start line the owner saved beside the recording (its .pacer.json), as the app opens it:
#   SD_30_08 †               23    44408  -0.022 s     1.17 %        0.41 %
#
# The first seven rows are each circuit's built-in line as the loader places it — Daytona Milton
# Keynes', and Sandown Park's, which since Q2 is the owner's own saved line — so every row is the
# line the app opens its recording on unless a saved track overrides it. Only SD_30_08 has a line
# saved beside it; † restores the saved one. On SD_30_08 the two lines now count the same 23 laps,
# and they are one line to within a micrometre, so the two rows are identical. Until Q2 the Sandown
# rows were the loader's own auto-fitted line, as #211 first measured this table: SD_30_08's read
# -0.262 s with 10.75 % of samples negative, and cut the laps in different places from its saved
# line. Until T13 the two did not even count the same laps: the loader's line cut each 46 s Sandown
# Park lap into a 13.3 s and a 34 s piece and counted 25 of the short ones, and the unmarked row read
# -0.039 s over those. Recordings, all read-only on the owner's Desktop: Sandown 3h is GX010064 alone and with
# GX020064 + GX030064 (Sandown 3h 2026); SD_19_09 is GX010068 alone and with GX020068 (SD_19_09_26);
# SD_30_08 is GX010065 (SD_30_08_26); MK_18_09 is GX010067 alone and with GX020067 (MK_18_09_26) —
# the one recording not at Sandown, and the one driven anticlockwise. tests/test_measured_figures.py
# re-measures every row from them.
#
# against end-of-lap values of +0.50 … +43.82 s. So it is a wobble of at most 0.02 s (0.02 s on the
# owner's saved line) on a number whose job is to read 0 … +1.5 s, and the next partition edge always
# takes it back: over a segment, and over the lap, you cannot be ahead of the ideal. A two-way ramp
# would flash the "ahead" hue on the app's LARGEST text for a tenth of a second to report something
# that is not true at any granularity the ideal is defined on — so the DISPLAYED value is clamped
# at 0 (`format_ideal_run`) and the ramp stays one-way. Same shape as the DELTA_EVEN_EPS_S dead
# band above: a clamp that exists, is stated, and is applied at the display boundary only.
# `Session.delta_to_ideal_at` keeps returning the raw signed number, and the Δ chart draws it
# unclamped — there a sub-zero excursion has a track position to belong to, which is the whole
# point of the overlay.
def format_ideal_run(d_ideal: float | None) -> str:
    """'Δideal <v> s' (em dash and no unit when there is no value) — the ONE rendering of the
    Δ-to-ideal scalar, so the hero readout and the tooltip that carries it on the other reference
    can never print the same number two ways. A negative `d_ideal` is CLAMPED to 0 first (see the
    note above); that also makes `Δideal -0.00` unreachable by construction.

    A `PrintedGap` (`Session.ideal_delta_shown` at a lap's flag: the lap's printed time less the
    ideal's) prints its own digits, with no ±5 ms band: it is level exactly when it PRINTS 0.00
    (`prints_level`), as the Stats tile and the share card read it. The band stays for the raw
    running Δ mid-lap."""
    if isinstance(d_ideal, PrintedGap):
        shown = d_ideal if d_ideal.ms > 0 else PrintedGap.of_ms(0)
        return f"Δideal {fmt_signed(shown, 2)} s"
    shown = 0.0 if (d_ideal is not None and d_ideal < 0.0) else d_ideal
    return f"Δideal {format_delta_value(shown)}" + (" s" if shown is not None else "")


def ideal_on_the_table(d_ideal: float | None) -> bool:
    """Whether a Δ-to-ideal is real time still on the table (the hero's behind colour): above the
    even band for a raw running Δ, and not `prints_level` for a printed gap at the flag."""
    if d_ideal is None:
        return False
    if isinstance(d_ideal, PrintedGap):
        return d_ideal.ms > 0 and not prints_level(d_ideal)
    return d_ideal > DELTA_EVEN_EPS_S


def format_ideal_readout(d_ideal: float | None, speed_kmh: float | None,
                         lap: int | None, unit: str | None = None) -> tuple[str, str | None]:
    """Hero #DiffBox readout (text, colour): 'Δideal <v> s<5 spaces><n> <unit>', leading with the
    Δ-to-ideal scalar. `d_ideal` is `Session.delta_to_ideal_at` (None outside a lap / before an
    ideal exists; slightly negative inside a segment, clamped for display — see the note above).
    Colour = `C.behind` when there's real time on the table, else neutral: the ramp is one-way
    because the clamped value has no "ahead" side. `unit` (km/h default) applies to the speed
    number only."""
    text = f"{format_ideal_run(d_ideal)}     {format_speed_run(speed_kmh, lap, unit)}"
    # behind_colour(), NOT the raw C.behind token: this is the app's LARGEST text and it carries
    # the ahead/behind meaning, so it must follow the colour-blind palette like every other Δ
    # surface. Read as a constant it stayed the standard red in BOTH palettes (max per-channel
    # |Δ| = 0 over the whole readout) while the Corners table 130 px below painted the same
    # meaning in the palette's orange.
    colour = behind_colour() if ideal_on_the_table(d_ideal) else None
    return text, colour


# Seek a few ms INTO a lap: an exact-boundary seek rounds down to the previous lap. Shared by the
# lap-table and compare seeks.
LAP_SEEK_NUDGE_S = 0.010


# --- type scale (px) ---
# FOUR steps, FOUR roles: 11 / 13 / 15 / 22. It used to be 11/12/13/22, with three of the four
# sizes inside two pixels of each other and the 12 doing no job the 11 or the 13 was not already
# doing — so what actually separated a value from the label about it was colour, not size, and the
# hierarchy vanished for anyone reading in greyscale. CAPTION moved 12 -> 11 (it joins the small-
# caps chrome it always sat beside) and EMPHASIS 15 was promoted out of stats_panel, which had
# discovered on its own that a tile value needs a step between BODY and HERO.
HERO = 22          # the one live number read at a glance while driving (the Δideal readout)
EMPHASIS = 15      # a VALUE that must outrank its own label (the Stats tiles)
BODY = 13          # prose, table cells, button labels — the app default (apply_theme's setFont)
TABLE = 13         # table cell text — BODY's role inside a grid
CAPTION = 11       # a label ABOUT a value, and running notes (banners, readouts, tile captions)
PANEL_HEADER = 11  # small-caps panel identity — CAPTION's step, its own role (Phase 2 may move it)
TABLE_HEADER = 11  # column headers and badges — likewise

# --- display (cool/debrief-hero) ---
# One figure per screen, outside the four-step scale above: the best lap leading the first-open
# debrief (coaching_panel.DebriefHero). A landing's headline number, read from across the room.
DISPLAY = 48

# --- weights ---
W_REGULAR = QFont.Weight.Normal     # 400
W_SEMIBOLD = QFont.Weight.DemiBold  # 600

# --- font stacks ---
# ONE list per face, in fallback order, used BOTH by the QFont builders below (setFamilies) and by
# the QSS font-family declarations (*_STACK). They were two hand-kept copies; nothing painted the
# UI stack from QSS any more (see the base rule in _build_qss), so a drift between them would have
# been invisible.
#
# D1-01: THE NAMES THIS MAC DOES NOT HAVE STAY AS THE STATED PREFERENCE — BUT A MISSING NAME IS NOT
# FREE WHERE QT HAS TO LOOK IT UP. QFontDatabase.hasFamily is False here (macOS 26, PySide6
# 6.11.1) for "-apple-system", "SF Pro Text", "sans-serif", "SF Mono", "JetBrains Mono" and
# "monospace"; what actually paints is the bundled Inter and, for the mono stack, Menlo. The first
# lookup of a family Qt does not have starts a one-off scan of every font's aliases on the GUI
# thread — "Populating font family aliases took 59 ms. Replace uses of missing font family "SF Mono"
# with one that exists", in the owner's log on 5 launches of 5 (53-64 ms), during the first paint of
# the loaded session (HEALTH-5, 2026-09-25). A missing name that LEADS is looked up at once. One
# AFTER a present face is not free either, though this block once said so: Qt falls back PER
# CHARACTER, so a glyph the leading face lacks walks on down the stack. Inter has no ▸ (the
# menu-path connector: "File ▸ Save as track…"), ✕, ⟳ or ⟲, and the first of them painted in the UI
# face (ui_font, and so the app default) cost the same scan, 62-73 ms, naming "-apple-system"
# (APP-POLISH-2, 2026-09-29; ▶ ◀ ● ◆ ✓ ⚠ ⌘ ⇧ ▲ ▼ Δ − cost nothing). So `register_fonts` narrows
# BOTH stacks once to the faces this machine has, keeping their order: Inter then Helvetica Neue,
# and Menlo, here; Menlo on the CI runner too; "SF Mono" first on a machine that has it, as the
# preference always said. The dropped names were never painted from, since Qt skipped them to the
# same fallback, so the pixels are unchanged: md5-identical for 13 glyph strings × 3 fonts (ui_font
# BODY, ui_font CAPTION semibold, the app default), and tests/test_font_stack.py holds a label of
# all four glyphs to it. The mono exposure was already small: no live NUMBER reads the mono stack
# since U1 (#DiffBox and #PaneBadge paint mono_font), only the timecode #Readout, the Shortcuts
# KeyCap and _mono_stack_font's Inter-absent fallback.
_UI_PREFERENCE = ("Inter", "-apple-system", "SF Pro Text", "Helvetica Neue", "sans-serif")
_MONO_PREFERENCE = ("SF Mono", "JetBrains Mono", "Menlo", "monospace")
# Both narrowed by register_fonts() to the faces this Mac has — always from the preference, never
# from an already-narrowed tuple, which could not give back a face an earlier call dropped
# (test_contrast re-registers).
UI_FAMILIES = _UI_PREFERENCE
MONO_FAMILIES = _MONO_PREFERENCE
UI_STACK = ",".join(f'"{f}"' for f in UI_FAMILIES)
MONO_STACK = ",".join(f'"{f}"' for f in MONO_FAMILIES)

_FONTS_DIR = os.path.join(os.path.dirname(__file__), "assets", "fonts")
# rsms/inter OFL static TTFs bundled under assets/fonts/.
_INTER_FILES = ("Inter-Regular.ttf", "Inter-Medium.ttf", "Inter-SemiBold.ttf")

# Set by register_fonts() so a second call (apply_theme's) is a cheap no-op.
_fonts_registered = False
# Set by register_fonts(): True once Inter is registered with the Qt font DB.
_inter_available = False
# Set by register_fonts(): does the installed Qt support per-feature tags (tnum)? Qt ≥ 6.7.
_supports_feature = False


# ====================================================================== fonts
def _tnum_tags():
    """The forms the 'tnum' tag can take across PySide6 builds, most specific first.

    6.7 documents `setFeature(tag: QFont.Tag | str, value: int)`, but the two arms are not equally
    reliable — see `_qt_supports_feature`. Try the typed one first and keep the string as the
    fallback so an older build that only accepts a str still works."""
    tag_cls = getattr(QFont, "Tag", None)
    if tag_cls is not None:
        try:
            yield tag_cls("tnum")
        except (TypeError, ValueError):
            pass
    yield "tnum"


def _apply_tnum(f: QFont) -> bool:
    """Set tabular figures on `f`, returning whether the font ACTUALLY carries the feature after.

    The round trip is the point: a `setFeature` that raises, or that silently records nothing, must
    not be reported as success."""
    for tag in _tnum_tags():
        try:
            f.setFeature(tag, 1)
        except (TypeError, ValueError):
            continue
        if f.featureTags():
            return True
    return False


def _qt_supports_feature() -> bool:
    """Can this Qt actually APPLY an OpenType feature tag (tnum) to a QFont?

    This used to check the PySide version and `hasattr(QFont, "setFeature")` and stop — an API
    PRESENCE check, not a capability check. On PySide6 6.11.1 the attribute exists and the signature
    is documented as `setFeature(tag: QFont.Tag | str, value: int)`, but passing the plain string
    raises `ValueError: called with wrong argument values`; only `QFont.Tag("tnum")` binds. The one
    call site swallowed that in a bare `except: pass`, so every "tabular" surface in the app — every
    lap time, split, sector and delta — shipped PROPORTIONAL figures while `register_fonts()`
    printed "tabular figures via tnum feature". The banner asserted the opposite of the truth.

    So probe the round trip rather than the version: set the feature on a scratch font and believe
    `featureTags()`."""
    if not hasattr(QFont, "setFeature"):
        return False
    return _apply_tnum(QFont())


def _narrow_stacks() -> None:
    """Narrow both stacks to the faces this machine has, keeping their order (the block over
    UI_FAMILIES says why). `families()` lists the installed names without the alias scan a missing
    family triggers. It must run AFTER Inter's addApplicationFont, or "Inter" is not in it and every
    UI surface loses its face. A stack none of whose faces is here keeps its preference, and Qt
    falls back as it always did."""
    global UI_FAMILIES, UI_STACK, MONO_FAMILIES, MONO_STACK
    installed = set(QFontDatabase.families())
    UI_FAMILIES = tuple(f for f in _UI_PREFERENCE if f in installed) or _UI_PREFERENCE
    MONO_FAMILIES = tuple(f for f in _MONO_PREFERENCE if f in installed) or _MONO_PREFERENCE
    UI_STACK = ",".join(f'"{f}"' for f in UI_FAMILIES)
    MONO_STACK = ",".join(f'"{f}"' for f in MONO_FAMILIES)


def register_fonts() -> None:
    """Register the bundled Inter TTFs (assets/fonts/); skip to the system font fallback if absent.
    Also records Qt tnum support.

    Idempotent, and called by apply_theme() — the two belong together (the QSS and ui_font() both
    name "Inter", which only exists once the TTFs are in the font DB), and six test files proved
    they can drift apart: they called apply_theme alone, so Qt substituted a family for the one the
    theme names and they measured a layout 7 px narrower than the shipped one."""
    global _fonts_registered, _inter_available, _supports_feature
    if _fonts_registered:
        return
    _fonts_registered = True
    _supports_feature = _qt_supports_feature()

    have_files = all(os.path.exists(os.path.join(_FONTS_DIR, f)) for f in _INTER_FILES)
    if not have_files:
        # A WARNING, not a note: the TTFs ship in the repo and in the .app, so a build without
        # them is a packaging fault, and every figure on screen then sets in another face.
        _inter_available = False
        _narrow_stacks()
        _log.warning("Inter not bundled — using system font fallback (%s).", UI_STACK)
        return

    registered = 0
    for f in _INTER_FILES:
        fid = QFontDatabase.addApplicationFont(os.path.join(_FONTS_DIR, f))
        if fid != -1:
            registered += 1
    _inter_available = registered > 0
    _narrow_stacks()   # only now: "Inter" is an installed family once the TTFs are in the DB
    if _inter_available:
        _log.info("Inter registered (bundled, %d/%d faces); tabular figures via %s.", registered,
                  len(_INTER_FILES), "tnum feature" if _supports_feature else "mono stack")
    else:
        _log.warning("Inter TTFs present but failed to register — using system fallback.")


def ui_font(size: int = BODY, weight: QFont.Weight = W_REGULAR) -> QFont:
    """The UI sans face. Prefers bundled Inter; otherwise the first available system fallback."""
    family = UI_FAMILIES[0]   # Inter once registered; else the first installed fallback
    f = QFont(family, size)
    f.setWeight(weight)
    # The fallbacks, walked per CHARACTER for a glyph `family` lacks (the block over UI_FAMILIES).
    f.setFamilies(list(UI_FAMILIES))
    f.setPixelSize(size)
    return f


def _mono_stack_font(size: int, weight: QFont.Weight) -> QFont:
    """The fallback: a real monospaced face, whose digits are tabular by construction."""
    f = QFont(MONO_FAMILIES[0], size)
    f.setWeight(weight)
    f.setFamilies(list(MONO_FAMILIES))
    f.setPixelSize(size)
    return f


def mono_font(size: int = TABLE, weight: QFont.Weight = W_REGULAR) -> QFont:
    """Tabular-figures face for column-aligning digits: Inter+tnum where Qt can apply the feature,
    Inter alone where it cannot, and the mono stack only when Inter is not there at all.

    THE FALLBACK ORDER IS LOAD-BEARING, and getting it wrong is how the first version of this fix
    broke CI. When the tnum round trip fails, switching to the mono stack changes the FACE, and
    every fitted width in the app is derived from Inter's metrics. The mono stack's preference
    leads with "SF Mono" and "JetBrains Mono", neither of which exists on macOS 26 or on the CI
    runner, so what paints is whatever this machine has — and the compare strip's picker, whose floor is budgeted against
    its pane, stood 24 px outside a 152 px pane at view width 311
    (`test_video_view_compare::test_l8_01_...`). Degrading from "aligned digits" to "misaligned
    digits" costs a column its tidiness; degrading to a different typeface costs the layout its
    budget. Prefer the narrower, known face and say so in the log.

    The mono stack is still the right answer when Inter is genuinely absent, because then there is
    no known face to preserve."""
    if _inter_available:
        f = ui_font(size, weight)
        if _supports_feature:
            _apply_tnum(f)   # best effort; `_supports_feature` already proved the round trip once
        return f
    return _mono_stack_font(size, weight)


# ====================================================================== icons
def icon(name: str, color: str | None = None) -> QIcon:
    """Themed QIcon from qtawesome's Phosphor set (e.g. 'ph.play-fill'), tinted to color
    (default C.text). ACTIVE tint: when the caller chose an explicit color, keep it for the
    active state too — the old unconditional C.accent turned an explicitly-tinted glyph
    invisible on an accent background the moment its button was focused/default (B10: the
    coaching Jump arrow — C.on_accent on the amber primary — went amber-on-amber). The
    default-tinted case keeps the accent active state. Lazy import: blank QIcon if qtawesome
    is missing."""
    try:
        import qtawesome as qta
    except Exception as exc:  # missing dep / font load failure — degrade, don't crash
        _log.warning("qtawesome unavailable (%s); icon '%s' will be blank. Install it via "
                     "`pixi install` (the qtawesome pypi dependency)", exc, name)
        return QIcon()
    return qta.icon(name, color=color or C.text, color_active=color or C.accent)


# ====================================================================== the brand mark
# THE SPEED CHEVRON — the app's own mark, and the ONE piece of geometry the product draws that is
# not a Phosphor glyph. Two right-pointing chevrons, a darker one behind for depth and a brighter
# one in front, on a 1024 design grid: exactly what studio/dev/make_icon.py packs into
# studio/assets/pacer.icns (the Dock/window icon) and what docs/index.html traces by hand.
#
# IT LIVES HERE BECAUSE IT IS NOW WORN IN TWO PLACES. The welcome screen's drop zone used to open
# with `ph.download-simple` — a generic download-tray glyph, i.e. the app's one brand moment spent
# on a stock icon that also says the wrong thing (nothing is downloading; a file is being dropped).
# A second copy of these numbers in overlays.py would be a mark that drifts from the icon the
# moment either is touched, so the icon generator reads them from here too and
# tests/test_welcome_first_touch.py pins that they are the same numbers.
BRAND_GRID = 1024.0                              # the design grid the coordinates below are on
# (centre x, stroke width) per chevron, back to front.
BRAND_CHEVRONS = ((452.0, 92.0), (596.0, 100.0))
# One chevron's three points on that grid, relative to its centre x: in, out, in.
BRAND_CHEVRON_POINTS = ((-96.0, 336.0), (128.0, 512.0), (-96.0, 688.0))


def brand_chevron_path(cx: float) -> QPainterPath:
    """One chevron of the mark as a QPainterPath on the BRAND_GRID, centred on `cx`."""
    path = QPainterPath()
    (x0, y0), (x1, y1), (x2, y2) = BRAND_CHEVRON_POINTS
    path.moveTo(cx + x0, y0)
    path.lineTo(cx + x1, y1)
    path.lineTo(cx + x2, y2)
    return path


def brand_mark(px: int, front: str | None = None, back: str | None = None) -> QPixmap:
    """The speed-chevron mark as a QPixmap `px` square, tile-free and transparent.

    The .icns wears the mark on a rounded gradient TILE because a Dock icon needs a body; at
    36 px on the welcome canvas that tile is a 36 px dark rectangle on a dark background — the
    mark's own strokes are the only ink that survives, so the tile is dropped and only the
    chevrons are drawn. Colours default to the icon's own pair (accent in front, accent_press
    behind), and both are parameters so a surface that needs the mark muted can ask for it.

    Device-pixel-ratio aware: the pixmap is rendered at the ratio Qt is compositing at and carries
    it, so the strokes are crisp on a Retina panel instead of a 1x bitmap scaled up.
    """
    app = QGuiApplication.instance()
    dpr = float(app.devicePixelRatio()) if app is not None else 1.0
    pm = QPixmap(int(px * dpr), int(px * dpr))
    pm.setDevicePixelRatio(dpr)
    pm.fill(Qt.transparent)
    # The mark's own bounding box on the grid (the strokes' half-widths included), so the pixmap is
    # filled edge to edge rather than carrying the icon tile's margins as invisible padding.
    half = max(w for _cx, w in BRAND_CHEVRONS) / 2.0
    xs = [cx + x for cx, _w in BRAND_CHEVRONS for x, _y in BRAND_CHEVRON_POINTS]
    ys = [y for _x, y in BRAND_CHEVRON_POINTS]
    span = max(max(xs) - min(xs), max(ys) - min(ys)) + 2 * half
    # `px`, not `px * dpr`: a QPainter on a DPR-tagged pixmap already paints in device-independent
    # pixels (its base transform carries the ratio), so a second dpr here drew the mark dpr times
    # too big and a Retina panel showed only its top-left 1/dpr (QA3-BRANDMARK).
    k = px / span
    p = QPainter(pm)
    p.setRenderHint(QPainter.Antialiasing, True)
    p.scale(k, k)
    p.translate(-(min(xs) - half), -(min(ys) - half))
    pairs = zip(BRAND_CHEVRONS, (back or C.accent_press, front or C.accent), strict=True)
    for (cx, w), colour in pairs:
        pen = QPen(QColor(colour))
        pen.setWidthF(w)
        pen.setCapStyle(Qt.RoundCap)
        pen.setJoinStyle(Qt.RoundJoin)
        p.setPen(pen)
        p.drawPath(brand_chevron_path(cx))
    p.end()
    return pm


# THE GENERATED CHEVRON IS PROCESS SCRATCH, NOT A REPO ASSET — and it used to be both.
#
# QSS `image:` takes a URL, so the only way to hand QComboBox::down-arrow a Phosphor glyph is to
# put a PNG on disk first. That PNG was written to studio/assets/caret-down.png — a TRACKED file —
# on every single apply_theme, so merely starting the app dirtied the working copy. Measured on
# this machine, one boot each:
#
#     env                      bytes  IHDR   pHYs           vs the file that was committed
#     offscreen, DPR 1           321  24x24  3780 (96 dpi)   IDENTICAL
#     cocoa,     DPR 1           321  24x24  3937 (100 dpi)  8 bytes differ (the pHYs chunk)
#     offscreen, QT_SCALE_FACTOR=2  570  48x48  3780         a different image entirely
#
# So "only write when the bytes would change" is not a fix, it is the same bug with a smaller
# window: the committed bytes are reproducible ONLY offscreen at 96 dpi, which is exactly how the
# suite runs, which is the only reason this survived. On the platform the user actually runs
# (cocoa) the render never equals the committed file, and on a Retina panel it is not even the same
# size — no single committed byte string can be clean in all three, and a rasterizer or Qt bump
# moves all three at once.
#
# The file is also not a CACHE, which is what settled where it goes: nothing ever reads it back.
# This function re-renders unconditionally on every boot and `_caret_asset_path` is a per-PROCESS
# memo, so the bytes on disk have never once been loaded by a later run. Its real lifetime is one
# process — exactly a temp dir's — and putting it there also means two pacer windows open at
# different device pixel ratios cannot fight over one file, and a frozen .app (whose own
# studio/assets lives inside a read-only signed bundle) can still write it. The app-support seam
# the library/prefs/track_db/demo caches use would work too, but it would make ~30 test files that
# theme a QApplication write into the user's real ~/Library/Application Support/pacer — the suite
# is deliberately hermetic there (tests/_qtapp.py).
#
# tests/test_repo_write_safety.py boots the theme at BOTH device pixel ratios with a tripwire on
# every write path Python and Qt expose, and fails if any of them lands in the source tree.
_caret_tmp_dir: tempfile.TemporaryDirectory | None = None
# Cached path of the generated combobox-chevron PNG (set on first _caret_down_asset() success).
_caret_asset_path: str | None = None


def _caret_down_asset() -> str | None:
    """Render ph.caret-down tinted to C.text_dim to a PNG for QComboBox::down-arrow, because QSS
    has no transform so the old border arrow renders as an L-bracket. Returns None → native arrow
    (qtawesome missing / render fails).

    The PNG goes in a per-process temp dir that is removed when the interpreter exits — NEVER in
    studio/assets/, which is tracked; see the block above for the measurement that settled that."""
    global _caret_asset_path, _caret_tmp_dir
    if _caret_asset_path is not None:
        return _caret_asset_path
    try:
        import qtawesome as qta
        # @2x source so the down-scaled 12px arrow stays crisp on HiDPI displays.
        px = qta.icon("ph.caret-down", color=C.text_dim).pixmap(QSize(24, 24))
        # Held at module scope: TemporaryDirectory cleans itself up via a weakref finalizer, so
        # dropping this reference would delete the directory out from under the live stylesheet.
        if _caret_tmp_dir is None:
            _caret_tmp_dir = tempfile.TemporaryDirectory(prefix="pacer-ui-")
        path = os.path.join(_caret_tmp_dir.name, "caret-down.png")
        if not px.save(path, "PNG"):
            return None
    except Exception as exc:  # missing dep / render / IO — degrade to the native arrow
        _log.warning("caret-down asset unavailable (%s); using native combo arrow", exc)
        return None
    _caret_asset_path = path
    return path


def remove_temp_files() -> None:
    """Remove the per-process temp dir now — for an exit that skips the interpreter's own cleanup
    (`app._leave_without_destroying`'s ``os._exit``). Best effort: an exit must never fail here."""
    if _caret_tmp_dir is not None:
        try:
            _caret_tmp_dir.cleanup()
        except Exception as exc:  # noqa: BLE001
            _log.warning("could not remove the UI temp dir (%r)", exc)


# ====================================================================== palette
def _palette() -> QPalette:
    """A dark QPalette so framework-drawn chrome (native dialogs, default widget bits not covered
    by the QSS) matches the theme rather than the OS light defaults."""
    p = QPalette()
    window = QColor(C.canvas)
    base = QColor(C.surface)
    text = QColor(C.text)
    surface = QColor(C.surface)
    muted = QColor(C.text_muted)

    p.setColor(QPalette.ColorRole.Window, window)
    p.setColor(QPalette.ColorRole.Base, base)
    p.setColor(QPalette.ColorRole.AlternateBase, QColor(C.surface_alt))
    p.setColor(QPalette.ColorRole.WindowText, text)
    p.setColor(QPalette.ColorRole.Text, text)
    p.setColor(QPalette.ColorRole.ButtonText, text)
    p.setColor(QPalette.ColorRole.Button, surface)
    p.setColor(QPalette.ColorRole.BrightText, QColor(C.behind))
    p.setColor(QPalette.ColorRole.Highlight, QColor(C.sel_bg))
    p.setColor(QPalette.ColorRole.HighlightedText, QColor(C.text))
    p.setColor(QPalette.ColorRole.ToolTipBase, QColor(C.surface_hover))
    p.setColor(QPalette.ColorRole.ToolTipText, text)
    # Placeholder text is ENABLED prose in an enabled field, so it takes text_dim (5.90:1), not
    # text_muted (3.17:1, WCAG-exempt only because it is reserved for DISABLED chrome below).
    p.setColor(QPalette.ColorRole.PlaceholderText, QColor(C.text_dim))
    p.setColor(QPalette.ColorRole.Link, QColor(C.accent))

    # Disabled states read muted everywhere text/foreground is drawn.
    for role in (QPalette.ColorRole.Text, QPalette.ColorRole.WindowText,
                 QPalette.ColorRole.ButtonText):
        p.setColor(QPalette.ColorGroup.Disabled, role, muted)
    return p


# ====================================================================== QSS
# Every dimension below comes from the spatial-token block at the top of this file (SPACE_*,
# RADIUS_*, CTRL_H, ctrl_content_h, focus_pad). SPLITTER_HANDLE_PX and FOCUS_RING_PX used to be
# declared right here, beside the two sections that read them; they moved up so that all of the
# app's dimensional tokens live in one place, the way all of its colours do.


def _splitter_grip(orientation: str, colour: str) -> str:
    """`background` value painting a thin `colour` grip bar centred across an otherwise-canvas
    splitter handle. A gradient paints INSIDE the handle box, so unlike a border/margin grip it
    adds nothing to the handle's size hint."""
    axis = "x2:1, y2:0" if orientation == "horizontal" else "x2:0, y2:1"
    return (f"qlineargradient(x1:0, y1:0, {axis}, "
            f"stop:0 {C.canvas}, stop:0.374 {C.canvas}, stop:0.375 {colour}, "
            f"stop:0.625 {colour}, stop:0.626 {C.canvas}, stop:1 {C.canvas})")


def _build_qss() -> str:
    """Assemble the global stylesheet from tokens, in editable sections.

    GOTCHA: a QPushButton/QToolButton custom `background` only renders if `border` is ALSO set —
    every button rule below sets border explicitly.

    NOTE: QVideoWidget is intentionally NOT styled here. A global opaque background on its native
    video surface can blank the frame on macOS; we leave it to the palette.
    """
    # Down-chevron rule for QComboBox (see _caret_down_asset); falls back to native arrow when the
    # PNG is unavailable.
    caret = _caret_down_asset()
    if caret:
        caret_url = caret.replace(os.sep, "/")  # QSS url() wants forward slashes on every OS
        caret_arrow_rule = f"""QComboBox::down-arrow {{
    image: url({caret_url});
    width: {SPACE_M}px; height: {SPACE_M}px;
    margin-right: {SPACE_XS}px;
}}
QComboBox::down-arrow:on {{  /* open: nudge so it reads as pressed, no flip */
    top: {BORDER_PX}px;
}}"""
    else:
        caret_arrow_rule = "/* QComboBox::down-arrow: native arrow (asset unavailable) */"
    return f"""
/* ---------------------------------------------------------------- base
   COLOURS ONLY — the default FONT is set once, in apply_theme, with app.setFont(ui_font(BODY)).

   NEVER put `font-family` / `font-size` back on this blanket QWidget rule. A stylesheet font is
   resolved OVER the widget's own font on every polish (QStyleSheetStyle::updateStyleSheetFont
   does `rule.font.resolve(w->font())`), so a rule that matches every widget silently discards the
   size and family of EVERY programmatic setFont in the app — a call that looks like it works,
   reads like it works, and paints 13px. That is exactly what it did: the Stats page's 29 tiles
   asked for mono_font(15, semibold) over ui_font(12) and painted (13, 13) — value and caption the
   same size, hierarchy gone — while three caption labels asked for 12 and got 13, the coaching
   PhaseBar numbers asked for 12 and got 13, and the Library dialog's summary/privacy notes asked
   for 11 and got 13. Nothing could see it: setFont() reported success and font() echoed back the
   font that was thrown away. #DiffBox below is the scar tissue from the first time this bit —
   the hero Δ readout had to re-declare its own setFont in QSS to survive.

   app.setFont gives the identical default (Inter/UI_STACK at BODY px) and LOSES to setFont, which
   is the whole point; a widget that wants a different size may still take a rule of its own (the
   role/objectName rules further down), it just no longer has to. */
QWidget {{
    background-color: {C.canvas};
    color: {C.text};
}}
QMainWindow, QWidget#centralwidget {{
    background-color: {C.canvas};
}}

/* ---------------------------------------------------------------- menus */
QMenuBar {{
    background-color: {C.surface};
    color: {C.text};
    border-bottom: {BORDER_PX}px solid {C.border};
}}
QMenuBar::item {{
    background: transparent;
    padding: {SPACE_XS}px {SPACE_M}px;
}}
QMenuBar::item:selected {{
    background-color: {C.accent_tint};
    color: {C.text};
}}
QMenu {{
    background-color: {C.surface};
    color: {C.text};
    border: {BORDER_PX}px solid {C.border};
    padding: {SPACE_XS}px;
}}
/* a menu row is a control: same CTRL_H as every button and combo, declared the same way (see
   ctrl_content_h — the row has no border of its own, so all of its chrome is the padding). */
QMenu::item {{
    padding: {SPACE_XS}px {SPACE_L}px;
    min-height: {ctrl_content_h(CTRL_H, SPACE_XS, border_v=0)}px;
    border-radius: {RADIUS_S}px;
}}
QMenu::item:selected {{
    background-color: {C.accent_tint};
    color: {C.text};
}}
QMenu::item:disabled {{
    color: {C.text_muted};
}}
QMenu::separator {{
    height: {BORDER_PX}px;
    background: {C.border};
    margin: {SPACE_XS}px {SPACE_S}px;
}}

/* ---------------------------------------------------------------- splitter
   An {SPLITTER_HANDLE_PX}px hit area with a grip bar centred in it, so every divider — the
   video/table split, the map/plots split, the left/right split — reads as draggable (the user
   "couldn't resize the video" partly because the old 6px hairline was hard to grab). Hover turns
   the grip amber.

   NEVER give a handle rule a `margin` or `padding`. Qt's stylesheet box model adds them to BOTH
   axes of the handle's sizeHint, and QSplitter lays the handle out at that sizeHint — not at
   handleWidth(). The previous rule used `margin: 24px 3px` purely to inset a short grip
   vertically; those 48px landed in the WIDTH as well and turned the left/right divider into a
   67px dead band down the middle of the window. Nothing in code could see it: handleWidth() and
   PM_SplitterWidth both kept reporting 19. Draw the grip with a gradient instead (_splitter_grip)
   — it paints inside the box and costs no size. Pinned by
   tests/test_central_view_realqt.py::test_splitter_handles_stay_thin_under_the_theme. */
QSplitter {{
    background-color: {C.canvas};
}}
QSplitter::handle:horizontal {{
    width: {SPLITTER_HANDLE_PX}px;
    border: none; margin: 0; padding: 0;
    background: {_splitter_grip("horizontal", C.border_strong)};
}}
QSplitter::handle:vertical {{
    height: {SPLITTER_HANDLE_PX}px;
    border: none; margin: 0; padding: 0;
    background: {_splitter_grip("vertical", C.border_strong)};
}}
QSplitter::handle:horizontal:hover {{
    background: {_splitter_grip("horizontal", C.accent)};
}}
QSplitter::handle:vertical:hover {{
    background: {_splitter_grip("vertical", C.accent)};
}}

/* ---------------------------------------------------------------- scrollbars */
/* The track is SPACE_M wide with a SPACE_XXS inset, so the grip itself is SPACE_S — the same
   weight as the splitter grip and the scrub groove, which is what makes them read as one family.
   RADIUS_S on an 8 px grip is exactly a pill (the old 5 px radius on a 6 px grip was one too). */
QScrollBar:vertical {{
    background: transparent;
    width: {SPACE_M}px;
    margin: 0;
}}
QScrollBar:horizontal {{
    background: transparent;
    height: {SPACE_M}px;
    margin: 0;
}}
QScrollBar::handle:vertical {{
    background: {C.border_strong};
    min-height: {CTRL_H}px;
    border-radius: {RADIUS_S}px;
    margin: {SPACE_XXS}px;
}}
QScrollBar::handle:horizontal {{
    background: {C.border_strong};
    min-width: {CTRL_H}px;
    border-radius: {RADIUS_S}px;
    margin: {SPACE_XXS}px;
}}
QScrollBar::handle:hover {{
    background: {C.text_muted};
}}
QScrollBar::add-line, QScrollBar::sub-line {{
    width: 0; height: 0; background: none; border: none;
}}
QScrollBar::add-page, QScrollBar::sub-page {{
    background: transparent;
}}

/* ---------------------------------------------------------------- buttons
   Height is DECLARED (CTRL_H), not inferred from whatever padding looked right: see
   ctrl_content_h for why a `min-height` is the only way to reach 28 px with a scale-step padding,
   and why every button, combo, tab and menu row in the app can therefore be the same height.

   A `min-height` ON A BLANKET SELECTOR IS THE SIZE VERSION OF THE FONT TRAP AT THE TOP OF THIS
   FILE, and it is worth knowing before you add another one. QStyleSheetStyle::setGeometry pushes
   the rule's height straight into the widget with `w->setMinimumHeight(...)` and marks it with a
   `_q_stylesheet_minh` property — it does not merge with the widget's own minimum, it REPLACES
   it, and it does not consult the widget's MAXIMUM at all. Measured under this rule:

       setMinimumSize(24, 24)  ->  minimumHeight 28   (the widget's own 24 is gone)
       setFixedSize(26, 24)    ->  minimumHeight 28 with maximumHeight 24 — and it paints 26x28
       setFixedSize(32, 30)    ->  unaffected (30 already clears 28)

   So a widget that needs to be SHORTER than a control has to say so in the stylesheet, where this
   rule can lose to it, and not in Python, where it cannot. The PB toast's three action buttons are
   exactly that case and take their HIT_MIN in rules of their own further down. The four ⛶ panel
   buttons were the other case — hand-sized to setFixedSize(26, 24), i.e. below both CTRL_H and
   ICON_BTN, so this rule stood them at 26x28 and nothing in Python could see it. They are icon
   buttons now and take the [role="IconButton"] rule below, which declares BOTH axes here where
   this one can lose to them. */
QPushButton {{
    background-color: {C.surface};
    color: {C.text};
    border: {BORDER_PX}px solid {C.border};
    border-radius: {RADIUS_S}px;
    padding: {SPACE_XS}px {SPACE_M}px;
    min-height: {ctrl_content_h()}px;
}}
QPushButton:hover {{
    background-color: {C.surface_hover};
    border-color: {C.border_strong};
}}
QPushButton:pressed {{
    background-color: {C.surface_active};
}}
QPushButton:disabled {{
    color: {C.text_muted};
    border-color: {C.border};
    background-color: {C.surface};
}}
/* checked toggle: amber tint + accent border (glyph also recoloured in code) */
QPushButton:checked {{
    background-color: {C.accent_tint};
    border: {BORDER_PX}px solid {C.accent};
    color: {C.accent};
}}
/* PRIMARY variant via dynamic property: setProperty("variant","primary") */
QPushButton[variant="primary"] {{
    background-color: {C.accent};
    color: {C.on_accent};
    border: {BORDER_PX}px solid {C.accent};
}}
QPushButton[variant="primary"]:hover {{
    background-color: {C.accent_hover};
    border-color: {C.accent_hover};
}}
QPushButton[variant="primary"]:pressed {{
    background-color: {C.accent_press};
    border-color: {C.accent_press};
}}

/* ---------------------------------------------------------------- icon button
   A SQUARE control whose whole label is one glyph — the four ⛶ panel-maximize buttons and the
   video transport's play / mute / g-meter / ⤢. Two families shipped (26x24 with a 15 px glyph,
   32x30 with an 18 px glyph), each assembled by a hand-rolled setIconSize + setFixedSize + a
   setFlat that this stylesheet made a no-op anyway; see widgets.icon_button, which is now the only
   way to build one.

   IT NEEDS ITS OWN PADDING, and that is the part a size token alone cannot fix. The base
   QPushButton rule charges SPACE_M either side for a TEXT label, which on a 28 px-wide button
   leaves a 2 px content box for a 16 px glyph — Qt centres the icon in that box rather than
   clipping it, so the button paints correctly while the style believes it has almost no room, and
   any later change that consults the content rect gets a nonsense answer. SPACE_XXS all round
   leaves ctrl_content_h(28, SPACE_XXS) = 22 px, which is the honest number.

   min-width AND min-height, because ICON_BTN is square and the base rule declares neither: the
   width is what the Python side used to have to pin, in the one place a stylesheet could silently
   overrule it. */
QPushButton[role="IconButton"] {{
    padding: {SPACE_XXS}px;
    border: {BORDER_PX}px solid {C.border};
    min-width: {ctrl_content_h(ICON_BTN.width(), SPACE_XXS)}px;
    min-height: {ctrl_content_h(ICON_BTN.height(), SPACE_XXS)}px;
}}

/* ---------------------------------------------------------------- chip
   A CHIP is a small pill that QUALIFIES the thing next to it: the lap panel's data-quality badge
   ("ESTIMATED" beside the tabs), the status bar's cross-recording reference, and the charts
   toolbar's "vs ideal", which names which baseline the hero readout is measuring against.

   ONE LOOK, TWO WIDGET CLASSES, ON PURPOSE. A chip is a STYLE, not a widget: what it is made of
   has to follow what it DOES. The reference chip and the video panel's COMPARING chip are not
   interactive — as QPushButtons they would each add a tab stop that does nothing, announce
   themselves to assistive tech as buttons, and need a focus ring for an action they do not have —
   so they are QLabels. "vs ideal" is a genuine two-state control with a keyboard path and a hit
   target, so it stays a checkable QPushButton. The lap panel's data-quality chip was a QLabel for
   the first reason until it had somewhere to take you: it now opens the DATA TRUST row that
   explains it (widgets.ActionChip), so it is a button with that one action. Giving all of them the
   same padding, radius, type and tint is what makes them one vocabulary; giving them the same
   CLASS would have broken one of them either way.

   Shipped, neither was really a chip: "vs ideal" was a plain QPushButton borrowing the generic
   `:checked` amber, and the reference chip padded itself with LITERAL SPACES inside its own text
   string. RADIUS_M rather than the RADIUS_S every other control wears is the cue that reads as
   "this is a state, not an action". */
QLabel[role="Chip"], QPushButton[role="Chip"] {{
    background-color: {C.surface};
    color: {C.text_dim};
    border: {BORDER_PX}px solid {C.border};
    border-radius: {RADIUS_M}px;
    padding: {SPACE_XXS}px {SPACE_S}px;
    font-size: {TABLE_HEADER}px;
    font-weight: 700;
}}
/* ON: the amber trust tint the rest of the app warns/affirms in. Every chip reaches it, by a static
   tone (a chip that is only ever shown while the thing it warns about is true) or by a checked
   state. The THIRD selector is the tone on a BUTTON — the lap panel's data-quality chip, which
   warns exactly as the static badge did and now also opens the DATA TRUST row explaining it. A
   `QLabel[…]` selector does not reach a QPushButton, so without its own entry here that chip
   would have silently dropped to the resting grey pill. */
QLabel[role="Chip"][tone="warn"], QPushButton[role="Chip"]:checked,
QPushButton[role="Chip"][tone="warn"] {{
    background-color: {C.accent_tint};
    color: {C.accent};
    border: {BORDER_PX}px solid {C.accent};
}}
/* An INTERACTIVE chip is still a CONTROL, so it stands at CTRL_H like everything else in a toolbar
   — the pill is its look, not its box. Declared here and not left to the base QPushButton rule,
   whose min-height is derived against the base rule's OWN padding: recomputed against the chip's
   tighter SPACE_XXS inset it came out at 24, so the one chip in a toolbar sat 4 px shorter than the
   three buttons beside it. A QLabel chip is not a control and keeps its natural ~20 px pill. */
QPushButton[role="Chip"] {{
    padding: {SPACE_XXS}px {SPACE_S}px;
    border: {BORDER_PX}px solid {C.border};
    min-height: {ctrl_content_h(CTRL_H, SPACE_XXS)}px;
}}
QPushButton[role="Chip"]:hover {{
    background-color: {C.surface_hover};
    border-color: {C.border_strong};
}}
QPushButton[role="Chip"]:checked:hover, QPushButton[role="Chip"][tone="warn"]:hover {{
    background-color: {C.accent_tint};
    border-color: {C.accent_hover};
}}

/* ---------------------------------------------------------------- combo box */
QComboBox {{
    background-color: {C.surface};
    color: {C.text};
    border: {BORDER_PX}px solid {C.border};
    border-radius: {RADIUS_S}px;
    padding: {SPACE_XS}px {SPACE_M}px;
    min-height: {ctrl_content_h()}px;
}}
QComboBox:hover {{
    border-color: {C.border_strong};
}}
/* SPACE_L for the chevron well (SPACE_M of caret + SPACE_XS of air), which with the SPACE_M text
   padding either side costs a combo EXACTLY the 40 px of chrome the shipped 20/10/10 did — so the
   scale migration buys a combo no width at all. That is not a coincidence, it is a budget: this
   theme's combos live in the charts and map header bars, which are already over-subscribed, and
   the first cut of this rule (a SPACE_XL well) spent 8 px there and dropped the charts bar past
   the tier that still NAMES its baseline at 1280x800. tests/test_charts_header_budget.py caught
   it; do not widen this without re-running that file. */
QComboBox::drop-down {{
    border: none;
    width: {SPACE_L}px;
}}
{caret_arrow_rule}
QComboBox QAbstractItemView {{
    background-color: {C.surface};
    color: {C.text};
    border: {BORDER_PX}px solid {C.border};
    selection-background-color: {C.accent_tint};
    selection-color: {C.text};
    outline: none;
}}

/* ---------------------------------------------------------------- focus ring
   ONE focus language for every place the keyboard can land: a {FOCUS_RING_PX}px {C.accent_hover}
   ring. It lives here, after the button/combo sections, so it also wins over :hover. Two
   properties of it are load-bearing and easy to lose again:

   (1) THE RING IS RESERVED IN BOTH STATES — each rule below either takes the extra border pixel
       back out of the padding (buttons, combos) or reserves an invisible border in the resting
       state (tables, plot canvases), so arriving only ever RECOLOURS pixels. The obvious
       one-liner — a bare `:focus {{ border: … }}` over a `border: none` base — is not a fix: on
       the lap table it painted exactly 189 px down the LEFT EDGE ONLY (the header covers the
       top, the scrollbar the right, and the frame is only 1 px wide) and it resized the content
       box under the user every time focus arrived.

   (2) IT IS {FOCUS_RING_PX}px {C.accent_hover}, NOT the 1px {C.accent} that `QPushButton:checked`
       already owns. While the two matched, all four checkable toggles in the app changed by
       exactly ZERO pixels on focus — the controls that are ON were the one class a keyboard user
       could not see they had landed on, while the same buttons unchecked moved 222-512 px.

   tests/test_focus_cues.py pins both halves: every tab stop must change pixels when focused,
   checked included, and nothing may change size or position between the two states. */
QPushButton:focus, QPushButton:checked:focus {{
    border: {FOCUS_RING_PX}px solid {C.accent_hover};
    /* the base padding minus the extra border px — identical outer box; see focus_pad */
    padding: {focus_pad(SPACE_XS)}px {focus_pad(SPACE_M)}px;
}}
/* The two control-vocabulary roles pay for the ring out of THEIR OWN padding, not the base rule's:
   a bare `QPushButton:focus` would hand an icon button SPACE_M of horizontal padding on focus and
   shove its glyph off centre inside a box that (being setFixedSize) cannot grow to absorb it. Same
   trade as above, computed against each role's own resting step. */
QPushButton[role="IconButton"]:focus, QPushButton[role="IconButton"]:checked:focus {{
    border: {FOCUS_RING_PX}px solid {C.accent_hover};
    padding: {focus_pad(SPACE_XXS)}px;
}}
QPushButton[role="Chip"]:focus, QPushButton[role="Chip"]:checked:focus,
QPushButton[role="Chip"][tone="warn"]:focus {{
    border: {FOCUS_RING_PX}px solid {C.accent_hover};
    padding: {focus_pad(SPACE_XXS)}px {focus_pad(SPACE_S)}px;
}}
/* an amber ring on the amber primary fill is invisible, so that one variant rings in its own
   ink colour instead (the same dark the label already uses). */
QPushButton[variant="primary"]:focus {{
    border: {FOCUS_RING_PX}px solid {C.on_accent};
    padding: {focus_pad(SPACE_XS)}px {focus_pad(SPACE_M)}px;
}}
/* flat text buttons (the PB toast) have no border to ring — they take the hover treatment. */
QPushButton#PBToastLink:focus, QPushButton#PBToastClose:focus {{
    color: {C.accent_hover};
    text-decoration: underline;
}}
/* ...and the toast's PRIMARY action needs its ring spelled out AT ITS OWN ID, which is the whole
   point of this rule and the reason the guard below it exists.

   An ID selector is (1,0,0) in Qt's stylesheet cascade; `QPushButton[variant="primary"]:focus`
   above is (0,2,1). Specificity beats everything else, so the moment `QPushButton#PBToastShare`
   (added later, to make this button the same height as the two flat links beside it; the rule is
   `#PBToastPrimary` now, whichever action is the card's primary) declared a
   `border`, it out-ranked the primary ring and the ring stopped being painted — measured at ZERO
   changed pixels on focus, against 656 and 36 for its two siblings in the same row. A keyboard
   user could see they had landed on the ✕ and on the progression link but not on the button the
   card exists for, on a card that deletes itself after six seconds.

   The rule itself is the ordinary one: {FOCUS_RING_PX}px in {C.on_accent} (an amber ring on the
   amber primary fill is invisible), paid for out of the button's OWN resting padding — SPACE_S
   here, not the base rule's SPACE_M — so the outer box is identical in both states.

   tests/test_focus_cues.py::test_every_id_rule_that_borders_a_control_also_rings_it is the
   general form: any `#Name` rule that sets a border on a focusable control must carry its own
   `:focus`, because the shared ring can never reach it. */
QPushButton#PBToastPrimary:focus {{
    border: {FOCUS_RING_PX}px solid {C.on_accent};
    padding: {focus_pad(SPACE_XS)}px {focus_pad(SPACE_S)}px;
}}
QComboBox:focus {{
    border: {FOCUS_RING_PX}px solid {C.accent_hover};
    padding: {focus_pad(SPACE_XS)}px {focus_pad(SPACE_M)}px;   /* same trade */
}}
QTableView:focus, QTableWidget:focus {{
    border: {FOCUS_RING_PX}px solid {C.accent_hover};
}}
/* the pyqtgraph canvases (charts, map, the stats spark/g-g, the library PB plot) are QGraphicsView
   subclasses and full tab stops, and they painted nothing at all when focused. They reserve the
   ring in {C.surface} rather than `transparent`: pyqtgraph paints its background INSIDE the
   viewport, so a transparent frame would expose the {C.canvas} window colour as a dark gutter.
   The reservation costs each canvas {FOCUS_RING_PX}px of viewport per side — paid once, in the
   resting state, so that focus never re-lays the plot out. */
QGraphicsView {{
    border: {FOCUS_RING_PX}px solid {C.surface};
}}
QGraphicsView:focus {{
    border: {FOCUS_RING_PX}px solid {C.accent_hover};
}}

/* scrub bar = primary seek target: a SPACE_S groove (the app's one bar weight, shared with the
   splitter grip, the scrollbar grip and the load bar) under a SPACE_L knob, for grabbability and
   lap-ruler tick room. The knob's numbers are all derived from those two: RADIUS_M is exactly half
   of SPACE_L so it is a circle, and the negative margin is half the difference so the circle sits
   centred on the groove. Shipped it was 18/9/-5 — the same three relations, off the scale. */
QSlider::groove:horizontal {{
    height: {SPACE_S}px;
    background: {C.border};
    border-radius: {RADIUS_S}px;
}}
QSlider::sub-page:horizontal {{
    background: {C.accent};
    border-radius: {RADIUS_S}px;
}}
QSlider::add-page:horizontal {{
    background: {C.border};
    border-radius: {RADIUS_S}px;
}}
QSlider::handle:horizontal {{
    background: {C.text};
    width: {SPACE_L}px;
    height: {SPACE_L}px;
    margin: -{(SPACE_L - SPACE_S) // 2}px 0;
    border-radius: {RADIUS_M}px;
}}
QSlider::handle:horizontal:hover {{
    background: {C.accent};
}}
/* THE VIDEO SCRUB BAR is the app's primary seek target and takes a HIT_MIN knob rather than the
   SPACE_L one above — it is the control you drag while looking at the video, not at the control.
   The three numbers are the same three relations the generic rule states (a circle, centred on the
   groove), re-derived at the bigger size; shipped they were a `24 / -8 / 12` stylesheet string
   built inside video_view.py, where the 12 could not be a token because half of 24 is not a radius
   step (see pill_radius). */
QSlider#ScrubBar::handle:horizontal {{
    width: {HIT_MIN}px;
    height: {HIT_MIN}px;
    margin: -{(HIT_MIN - SPACE_S) // 2}px 0;
    border-radius: {pill_radius(HIT_MIN)}px;
}}

/* ---------------------------------------------------------------- header view */
QHeaderView::section {{
    background-color: {C.surface};
    color: {C.text_dim};
    font-size: {TABLE_HEADER}px;
    font-weight: 600;
    /* the HORIZONTAL step is load-bearing and unchanged: every column's fitted width is measured
       through it (tests/test_lap_table_columns.py). Only the vertical padding moved onto the
       scale, which brings the header row down beside the rows it labels. */
    padding: {SPACE_XS}px {SPACE_S}px;
    border: none;
    border-bottom: {BORDER_PX}px solid {C.border};
}}
QHeaderView::section:hover {{
    color: {C.text};
}}

/* ---------------------------------------------------------------- tables */
QTableView, QTableWidget {{
    background-color: {C.surface};
    alternate-background-color: {C.surface_alt};
    gridline-color: {C.border};
    color: {C.text};
    selection-background-color: {C.sel_bg};
    selection-color: {C.text};
    /* the focus ring, reserved: transparent shows the table's own background through it, so the
       resting table looks exactly as it did while the :focus rule in the focus-ring section above
       has a frame to colour in. Was `border: none`, which left the ring nowhere to paint. */
    border: {FOCUS_RING_PX}px solid transparent;
    /* Qt's dotted current-item rect is unreadable on the dark palette, so it is replaced rather
       than merely suppressed: a hairline in the accent, drawn INSIDE the cell (negative offset)
       so it can't overlap the row above. It only paints while the view has focus, which is what
       makes it a current-CELL cue on top of the whole-table ring. */
    outline: {BORDER_PX}px solid {C.accent};
    outline-offset: -{BORDER_PX}px;
}}
QTableView::item, QTableWidget::item {{
    padding: {SPACE_XS}px {SPACE_S}px;
}}
QTableView::item:selected, QTableWidget::item:selected {{
    background-color: {C.sel_bg};
    color: {C.text};
}}
QTableCornerButton::section {{
    background-color: {C.surface};
    border: {BORDER_PX}px solid {C.border};
}}

/* ---------------------------------------------------------------- tooltip */
QToolTip {{
    background-color: {C.surface_hover};
    color: {C.text};
    border: {BORDER_PX}px solid {C.border};
    border-radius: {RADIUS_S}px;
    padding: {SPACE_XS}px {SPACE_S}px;
}}

/* ---------------------------------------------------------------- labels & roles */
QLabel {{
    background: transparent;
    color: {C.text};
}}
/* panel section header: small uppercase dimmed label flush above each panel */
QLabel.PanelHeader, QLabel[role="PanelHeader"] {{
    background-color: {C.surface};
    color: {C.text_dim};
    font-size: {PANEL_HEADER}px;
    font-weight: 600;
    padding: {SPACE_XS}px {SPACE_M}px;
    border-bottom: {BORDER_PX}px solid {C.border};
}}
/* a header-strip container holding widgets (map header / charts' consolidated bar): same
   surface bg + bottom hairline as a text PanelHeader, but it lays out child widgets itself. */
QWidget[role="PanelHeader"] {{
    background-color: {C.surface};
    border-bottom: {BORDER_PX}px solid {C.border};
}}
/* the lap panel's tab bar (Laps · Corners · Stats · Coaching · Marks) — lives INSIDE a PanelHeader
   bar, so no base/bg of its own; tabs use the header type scale with the selected tab lifted
   to full text + an accent underline (the app's one selected-state cue). Functional styling:
   Qt's default tab chrome is illegible on the dark palette. */
QTabBar {{
    background: transparent;
}}
/* A tab takes SPACE_S horizontally, not the SPACE_M a button takes, because the two paddings do
   different jobs: a button's separates its label from its own BORDER, while a borderless tab's is
   really the GAP to the next tab, and SPACE_S is the gap step. It also stands at CTRL_H like every
   other control in a header bar — the underline is the tab's only border, so it is all the chrome
   ctrl_content_h has to allow for. */
QTabBar::tab {{
    background: transparent;
    color: {C.text_dim};
    font-size: {PANEL_HEADER}px;
    font-weight: 600;
    padding: {SPACE_XS}px {SPACE_S}px;
    min-height: {ctrl_content_h(CTRL_H, SPACE_XS, border_v=SPACE_XXS)}px;
    border: none;
    border-bottom: {SPACE_XXS}px solid transparent;
    margin-right: {SPACE_XXS}px;
}}
QTabBar::tab:hover {{
    color: {C.text};
}}
QTabBar::tab:selected {{
    color: {C.text};
    border-bottom: {SPACE_XXS}px solid {C.accent};
}}
/* THE SCROLL ARROWS, when the tabs do not fit. They should never be reachable — the lap panel's
   own minimum width is now derived from this bar rather than replaced by a smaller number (see
   CentralView._layout_panels) — but "never" here is a property of five English tab names in
   whichever face of this app's font STACK a machine resolves, which is exactly the kind of
   constant budget_plot_gutters exists because you cannot pick. So the fallback is declared rather
   than left to the style.

   `width` on ::scroller is the width of BOTH buttons: QStyleSheetStyle returns half of it for
   PM_TabBarScrollButtonWidth. Unstyled it came back 16 while the buttons PAINTED 21 and Qt placed
   them 10 px apart — two 21x28 arrows overlapping by 11x28, each under the 24 px pointer floor,
   in the one control that reaches a tab the reader can no longer see. Two HIT_MIN targets plus the
   single pixel Qt's own PM_TabBar_ScrollButtonOverlap makes them share, so each arrow owns HIT_MIN
   of itself. */
QTabBar::scroller {{
    width: {2 * (HIT_MIN + BORDER_PX)}px;
}}
/* section label that sits INSIDE a widget header bar — the dimmed small header type, but no
   bg/border of its own (the parent bar already provides them). */
QLabel[role="BarLabel"] {{
    background: transparent;
    color: {C.text_dim};
    font-size: {PANEL_HEADER}px;
    font-weight: 600;
}}
/* A KEY CAP — one keyboard shortcut in the Shortcuts reference's left gutter. BarLabel's dimmed
   small-header type in the MONO face, so the glyphs of ⌘⇧S and ⌥→ line up into a column instead of
   drifting on a proportional face.

   It is a role rather than the one-line `font-family` patch it shipped as, for the reason the
   UI_STACK / MONO_STACK block above already documents in prose: that patch was a hand-typed COPY of
   MONO_STACK, and this file has been bitten once by exactly that duplication. It is also not a
   one-off — #Readout and #PaneBadge are both "dimmed small type in the mono face" and both have
   names; this was another instance of a pattern the theme had already role-ified, and the only one
   that spelled its font out in a view file. */
QLabel[role="KeyCap"] {{
    background: transparent;
    color: {C.text_dim};
    font-family: {MONO_STACK};
    font-size: {PANEL_HEADER}px;
    font-weight: 600;
}}
/* ---- the two prose roles ---------------------------------------------------------------
   NOTE is the app's SECONDARY TEXT: a caption, a summary line, a privacy paragraph, a dialog's
   explanatory sentence — anything that reads at the primary size but ranks below the thing it is
   about. It was the single most-copied line in the app: fourteen labels across six files each set
   `color: <text_dim>` in a stylesheet string of their own, which is also how one of them (the
   export dialog's hint) drifted onto the DISABLED-chrome token and stayed there.

   HINT ranks below NOTE and does it with SIZE rather than with a dimmer colour, because the tier
   below text_dim is text_muted and text_muted is 3.17:1 — reserved for inactive controls by the
   contract at the top of this file. A caption step keeps the hierarchy and clears WCAG AA.

   Neither declares a font FAMILY or WEIGHT: several of these labels set their own mono/size font in
   Python and the rule must not take it away (see the base-rule warning at the top). */
QLabel[role="Note"] {{
    background: transparent;
    color: {C.text_dim};
}}
QLabel[role="Hint"] {{
    background: transparent;
    color: {C.text_dim};
    font-size: {CAPTION}px;
}}
/* The DATA TRUST row a reader was SENT to (stats_trust._TrustCard.set_highlight — the lap panel's
   data-quality chip opens it). Type only, no box: the term takes the chip's own amber so the row
   visibly answers the chip that was clicked, and the value steps up from the Note's dim ink to the
   primary text. Nothing here changes a size, so marking a row cannot move the card. */
QLabel[role="Note"][highlight="term"] {{
    color: {C.accent};
}}
QLabel[role="Note"][highlight="value"] {{
    color: {C.text};
}}
/* A TITLE is the largest line on a surface that has no live number: the welcome wordmark, the
   About card's app name, the privacy card's heading. Those three shipped as HERO/700 via a role,
   22px/700 inline and 18px/700 inline — one treatment, three spellings, and the 18 was a fifth type
   step that no scale declared. HERO is the step; one rule serves all three. */
QLabel[role="Title"] {{
    background: transparent;
    color: {C.text};
    font-size: {HERO}px;
    font-weight: 700;
}}
/* the product's one-line promise on the About card — the only place a whole line is accent-coloured
   prose, and the reason it is a role is that it was the last inline `color:` left in that file. */
QLabel[role="Tagline"] {{
    background: transparent;
    color: {C.accent};
    font-weight: 600;
}}
/* hero Δ/speed readout — emphasized centre element of the charts' consolidated header bar
   (mono/tabular, hero size). No bg/border of its own: the bar provides them, so the readout
   sits inline between the section label and the x-mode toggle. Only the Δ-value COLOUR is
   driven per-tick (a merged `color:` rule); everything else is set once here. */
QLabel#DiffBox {{
    background: transparent;
    color: {C.text};
    font-size: {HERO}px;
    font-weight: 600;
    padding: {SPACE_XXS}px {SPACE_S}px;
}}
/* trust strip over the map — one strip, two tiers. The ACTIONABLE line (place the start/finish
   line, #ProvisionalBanner) wears the amber call-to-action treatment: amber left-rule + tint so it
   reads as "do this to fix it". The INFORMATIONAL line (data-quality FYI, #InfoBanner) is a CALMER
   style — no amber, a quiet surface tint + a muted left-rule + dimmed text — so a pure "for your
   information" note never mis-signals a call to action. Single-sourced here; both clear once their
   concern resolves. The container (#TrustStrip) carries only the shared bottom hairline so the two
   lines read as one strip. */
QWidget#TrustStrip {{
    background: transparent;
    border-bottom: {BORDER_PX}px solid {C.border};
}}
/* SPACE_XXS is the app's ACCENT-RULE weight — it is what the selected tab underlines itself with
   — so the two trust lines and the chapter banner below now share it. Shipped, the same cue was
   drawn at three different weights (3 px, 3 px, 2 px) for no reason anyone could state. */
QLabel#ProvisionalBanner {{
    background-color: {C.accent_tint};
    color: {C.text};
    font-size: {CAPTION}px;
    font-weight: 600;
    padding: {SPACE_XS}px {SPACE_M}px;
    border-left: {SPACE_XXS}px solid {C.accent};
}}
QLabel#InfoBanner {{
    background-color: {C.surface};
    color: {C.text_dim};
    font-size: {CAPTION}px;
    font-weight: 500;
    padding: {SPACE_XS}px {SPACE_M}px;
    border-left: {SPACE_XXS}px solid {C.border_strong};
}}
/* "new personal best!" celebration toast — a transient, tasteful card overlaid on the window when a
   freshly-analysed session beats the track's prior PB (verified timing only). Amber accent so it
   reads as a positive moment, not an error; auto-dismisses. The link inside opens the PB progression. */
QWidget#PBToast {{
    background-color: {C.surface_active};
    border: {BORDER_PX}px solid {C.accent};
    border-radius: {RADIUS_M}px;
}}
QLabel#PBToastTitle {{
    background: transparent;
    color: {C.accent};
    font-size: {BODY}px;
    font-weight: 700;
}}
QLabel#PBToastBody {{
    background: transparent;
    color: {C.text};
    font-size: {CAPTION}px;
}}
/* the "see your progress" link + the dismiss ×: flat text buttons that don't look like the chunky
   panel QPushButtons — so they take HIT_MIN rather than CTRL_H, and they must take it HERE.
   A stylesheet min-height REPLACES the widget's own minimum (see the note on QPushButton above):
   these two call setMinimumSize(MIN_HIT_PX, MIN_HIT_PX) in overlays.py and were silently getting
   22 px from the base rule's CTRL_H derivation instead — under the pointer floor, on the one card
   in the app you have to hit before it deletes itself. tests/test_pb_toast.py caught it. */
QPushButton#PBToastLink, QPushButton#PBToastClose {{
    background: transparent;
    border: none;
    color: {C.accent};
    font-size: {CAPTION}px;
    font-weight: 600;
    padding: {SPACE_XXS}px {SPACE_S}px;
    min-height: {ctrl_content_h(HIT_MIN, SPACE_XXS, border_v=0)}px;
}}
QPushButton#PBToastLink:hover {{
    color: {C.accent_hover};
    text-decoration: underline;
}}
QPushButton#PBToastClose {{
    color: {C.text_dim};
}}
QPushButton#PBToastClose:hover {{
    color: {C.text};
}}
/* The multi-chapter banner strip (#ChapterBanner) is GONE, and so is #PaneCaption.

   The banner was a full-width fifth band above the video that printed the recording label and the
   current chapter — the label the window TITLE already carries, and the chapter the transport
   timecode already printed 300 px below it. It is a `widgets.chip` in the video panel's identity
   row now, in the `status` slot PanelHeader has for exactly this, beside the word it qualifies.

   #PaneCaption was the compare pane's role word, and its `background-color: surface` painted a
   filled square around `THIS LAP` while the identically-typed Δ badge beside it was transparent
   and composited the window canvas — one strip, two backgrounds. The strip is a themed bar now
   (video_view._PaneStrip) and the role word is a plain [role="BarLabel"], like every other label
   that sits inside a bar this app draws. */
/* video TIMECODE readout — inline in the transport toolbar, so like #DiffBox in the charts header
   it has no background of its own: the bar provides the surface. It had one, because it used to be
   a full-width band of its own under the buttons. */
QLabel#Readout {{
    background: transparent;
    color: {C.text_dim};
    font-family: {MONO_STACK};
    font-size: {CAPTION}px;
}}
/* per-pane "Δ vs other" badge in compare mode: tabular, transparent so it sits inline in the
   pane's identity bar; only its Δ-value COLOUR is driven per-tick (a merged `color:` rule).

   No padding, for the same reason [role="BarLabel"] has none: the bar around it already spends
   SPACE_S on its own margin, and a second SPACE_S here stood the Δ 16 px from the pane's right
   edge while the ⛶ in the panel header directly above stood at 8. */
QLabel#PaneBadge {{
    background: transparent;
    color: {C.text_dim};
    font-size: {CAPTION}px;
    font-weight: 600;
}}
/* in-panel empty state: shown when a recording has zero complete laps, when a filter matches
   nothing, when a page has nothing selected. ONE rule set for all of them (widgets.EmptyState),
   where there used to be one `role="EmptyState"` producing three different presentations — the
   Laps and Charts panes as a card, the Coaching panel as canvas (the same rectangle changing
   colour on a tab switch, QA D2-07) and the Stats page LEFT-aligned while five siblings sharing
   this exact role were centred (D2-06).

   The CONTAINER carries the surface, so the state's whole box is the card rather than the text's
   own padding: `card` is a dynamic property, so a state that floats on the canvas simply does not
   set it. WA_StyledBackground has to be set in Python for either to paint at all — the container
   is a QWidget SUBCLASS (see widgets.EmptyState / PanelHeader).

   text_dim, NOT text_muted, on the body: this is the panel's ONLY content, so it is enabled prose
   and has to clear WCAG AA (5.90:1 here; text_muted was 3.17:1). text_muted is for disabled chrome
   — and for the state's ICON, which is decoration beside prose that already says it. */
QWidget#EmptyState {{
    background: transparent;
}}
QWidget#EmptyState[card="true"] {{
    background-color: {C.surface};
    border-radius: {RADIUS_M}px;
}}
QLabel[role="EmptyTitle"] {{
    background: transparent;
    color: {C.text};
    font-size: {EMPHASIS}px;
    font-weight: 600;
}}
/* A NOTE UNDER A TABLE: the sentence that says what the column above is measured against. Muted
   and caption-sized so it reads as apparatus rather than as another number, and a role rather than
   an inline stylesheet so it lands in the one place the app's type scale lives (the CORNERS
   reconciliation line is the first of these; see stats_corners.CORNERS_TOOLTIP for why it exists).

   text_dim, NOT text_muted: this is ENABLED prose a reader is meant to read, and text_muted is
   reserved for DISABLED chrome (3.17:1 on surface — WCAG-exempt only because nothing enabled uses
   it). tests/test_contrast.py caught exactly that when this rule first shipped muted: 3.68:1 on
   canvas and 3.17:1 on surface, both under AA's 4.5. */
QLabel[role="TableNote"] {{
    background: transparent;
    color: {C.text_dim};
    font-size: {CAPTION}px;
}}
QLabel[role="EmptyBody"] {{
    background: transparent;
    color: {C.text_dim};
    font-size: {BODY}px;
}}
/* first-run welcome DROP ZONE: a dashed-border rounded rect framing the wordmark/invitation/
   buttons, so the drag-and-drop affordance is VISIBLE (a user reads "drop a file here"). Restrained
   — a dashed hairline over the canvas, not a heavy box; the buttons inside keep their own styling. */
QFrame#WelcomeDropZone {{
    background: transparent;
    border: {SPACE_XXS}px dashed {C.border_strong};
    border-radius: {RADIUS_L}px;
}}
/* ...and the state it never had. Measured across seven payloads at two cursor positions, a drag
   over the window changed ZERO pixels of the composite (QA D4-03): the zone advertised a target
   and then gave no feedback that the target had been hit. The border takes the attention accent
   and the box fills to the surface colour — no new hue, and the dashes stay, because the invitation
   is still "drop it here". The whole shorthand is restated rather than a lone `border-color`, so
   the dashed style and width cannot be inherited from a rule someone later edits. Set from
   StudioWindow._set_dragover, which pairs it with style().unpolish/polish — a dynamic property
   alone does not repaint under QSS. */
QFrame#WelcomeDropZone[dragover="true"] {{
    background-color: {C.surface};
    border: {SPACE_XXS}px dashed {C.accent};
    border-radius: {RADIUS_L}px;
}}
/* first-run welcome empty state (no recording loaded): a large wordmark (role="Title", shared with
   the About/privacy cards) + a muted invitation. */
QLabel[role="WelcomeSubtitle"] {{
    background: transparent;
    color: {C.text_dim};
    font-size: {BODY}px;
}}
/* the failed-load message. It used to be the marketing subtitle's EXACT colour one pixel smaller,
   i.e. the faintest, smallest text on a screen where (on the "Open demo" path) it is the only
   response the click produces. It now outranks the invitation instead of hiding under it: the
   attention amber the rest of the app warns in, at BODY size, semibold, paired with the ⚠ glyph
   WelcomeView prefixes — so the ranking survives greyscale and colour blindness, not just hue.
   Amber is deliberately NOT a palette-swapped semantic hue: this text is styled once at startup by
   the QSS and would freeze if it were (the SERIES_BEST failure mode). 9.35:1 on canvas. */
QLabel[role="WelcomeError"] {{
    background: transparent;
    color: {C.accent};
    font-size: {BODY}px;
    font-weight: 600;
}}
/* the welcome's RECENT SESSIONS (cool/welcome-screen): a small-caps header, flat rows that take
   the button hover and ring, and two text links (Library…, the demo) in the PB toast's link dress.
   No new colour: a missing-footage row is disabled, and its cells take the muted ink. */
QLabel#WelcomeSection {{
    background: transparent;
    color: {C.text_dim};
    font-size: {PANEL_HEADER}px;
    font-weight: 600;
}}
QPushButton#WelcomeRow {{
    background: transparent;
    border: {BORDER_PX}px solid transparent;
    text-align: left;
}}
QPushButton#WelcomeRow:hover {{
    background-color: {C.surface_hover};
    border-color: {C.border};
}}
QPushButton#WelcomeRow:focus {{
    border: {FOCUS_RING_PX}px solid {C.accent_hover};
    padding: {focus_pad(SPACE_XS)}px {focus_pad(SPACE_M)}px;
}}
QPushButton#WelcomeRow:disabled {{
    background: transparent;
    border-color: transparent;
}}
QPushButton#WelcomeRow QLabel {{
    background: transparent;
}}
QPushButton#WelcomeRow QLabel:disabled {{
    color: {C.text_muted};
}}
QPushButton#WelcomeLink {{
    background: transparent;
    border: none;
    color: {C.accent};
    font-size: {CAPTION}px;
    font-weight: 600;
    padding: {SPACE_XXS}px {SPACE_S}px;
    min-height: {ctrl_content_h(HIT_MIN, SPACE_XXS, border_v=0)}px;
}}
QPushButton#WelcomeLink:hover, QPushButton#WelcomeLink:focus {{
    color: {C.accent_hover};
    text-decoration: underline;
}}
QPushButton#WelcomeLink:disabled {{
    color: {C.text_muted};
}}
/* load busy state: a muted "Loading telemetry…" title over an INDETERMINATE bar (QProgressBar
   range 0,0) — a multi-second GoPro ingest reads as "working", not frozen. The bar self-animates,
   so there's no timer to leak; it dies when _build_ui swaps in the real UI. */
QLabel[role="LoadingTitle"] {{
    background: transparent;
    color: {C.text_dim};
    font-size: {BODY}px;
}}
QProgressBar#LoadingBar {{
    background-color: {C.surface};
    border: none;
    border-radius: {RADIUS_S}px;
    max-height: {SPACE_S}px;   /* the app's one bar weight: groove, splitter grip, scrollbar grip */
}}
QProgressBar#LoadingBar::chunk {{
    background-color: {C.accent};
    border-radius: {RADIUS_S}px;
}}
/* the load card's escape hatch. It had an objectName and NO rule at all, so it painted as an
   ordinary panel button in the middle of an otherwise typographic card; quiet chrome, because
   cancelling a load you asked for is a recovery, not the card's purpose. */
QPushButton#LoadingCancel {{
    background: transparent;
    color: {C.text_dim};
    border: {BORDER_PX}px solid {C.border};
    padding: {SPACE_XS}px {SPACE_L}px;
    min-height: {ctrl_content_h()}px;
}}
QPushButton#LoadingCancel:hover {{
    color: {C.text};
    border-color: {C.border_strong};
    background-color: {C.surface};
}}
/* ...and its ring, for the same reason #PBToastPrimary needs one: the `border` above is an ID-level
   declaration, so it beats the shared `QPushButton:focus` ring on specificity and the ring is
   never painted (measured: 0 changed pixels of 186x28 on focus). This card has exactly ONE
   control, so a keyboard user had nothing on screen to see at all. Padding traded against the
   thicker ring off this rule's OWN steps, so the box does not move. */
QPushButton#LoadingCancel:focus {{
    border: {FOCUS_RING_PX}px solid {C.accent_hover};
    padding: {focus_pad(SPACE_XS)}px {focus_pad(SPACE_L)}px;
}}

/* ---------------------------------------------------------------- excluded-lap strip
   The muted "⊘ N excluded ▸" strip below the lap table (lap_table._build_excluded_strip). All
   three names carried an objectName and were styled from Python anyway — a border in one string,
   a transparent scroll-area background in a second, the provisional muted+italic treatment in a
   third — which is how the strip ended up being the one surface that re-spelled PROVISIONAL_COLOR
   instead of reading the token. */
QWidget#LapExcludedStrip {{
    border-top: {BORDER_PX}px solid {C.border};
}}
QScrollArea#LapExcludedList {{
    background: transparent;
    border: none;
}}
QLabel#LapExcludedBody {{
    background: transparent;
    color: {PROVISIONAL_COLOR};
    font-style: italic;
}}
/* the one-liner header escalates to amber ONLY above EXCLUDED_WARN_RATIO — a state, so it is a
   dynamic `tone` property rather than a stylesheet swapped in and out at runtime. It sits after
   [role="BarLabel"] (which it also wears) so it wins on tone, and inherits the size/weight. */
QLabel#LapExcludedHeader[tone="warn"] {{
    color: {C.accent};
}}
/* the slow-lap finder footer ("2 slow laps marked ▼" … "next ›", lap_table._build_slow_finder): the
   excluded strip's hairline, and "next ›" as a flat text button at HIT_MIN, the PB toast link's
   shape in the table's own ink (it finds a row; it warns of nothing, so no amber). Focus takes
   the hover treatment: a flat button has no border to ring. */
QWidget#LapSlowFinder {{
    border-top: {BORDER_PX}px solid {C.border};
}}
QPushButton#LapSlowFinderNext {{
    background: transparent;
    border: none;
    color: {C.text};
    font-size: {CAPTION}px;
    font-weight: 600;
    padding: {SPACE_XXS}px {SPACE_S}px;
    min-height: {ctrl_content_h(HIT_MIN, SPACE_XXS, border_v=0)}px;
}}
QPushButton#LapSlowFinderNext:hover, QPushButton#LapSlowFinderNext:focus {{
    text-decoration: underline;
}}

/* the map's transient action confirmation ("Sector added", "Sectors reset") — a small plate over
   the canvas's top-left. It shipped as the app's ONLY whole-card stylesheet built in a view file,
   with its own 6 px radius and 6px/10px padding; the card is unchanged in kind, only in the fact
   that its numbers are now the same ones every other card uses. */
QLabel#MapNotice {{
    background-color: {C.surface_active};
    color: {C.text_dim};
    border: {BORDER_PX}px solid {C.border};
    border-radius: {RADIUS_M}px;
    padding: {SPACE_XS}px {SPACE_M}px;
    font-size: {CAPTION}px;
}}

/* the PB toast's PRIMARY action — "Compare with your previous PB →" when the card offers it, else
   "Share your PB →" — beside or above HIT_MIN flat links. As `#PBToastShare` it had an objectName
   and no rule, so it took the base QPushButton's CTRL_H and stood 4 px taller than the two buttons
   beside it in a 3-button row. Same floor, same caption type; the amber fill is still the
   [variant="primary"] rule's, which is what makes it read as primary.
   THE `border` HERE IS WHY #PBToastPrimary:focus EXISTS — an ID selector out-specifies the shared
   [variant="primary"]:focus ring, so this rule silently deleted it. See the focus-ring section. */
QPushButton#PBToastPrimary {{
    font-size: {CAPTION}px;
    font-weight: 600;
    padding: {SPACE_XS}px {SPACE_S}px;
    border: {BORDER_PX}px solid {C.accent};
    min-height: {ctrl_content_h(HIT_MIN, SPACE_XS)}px;
}}
"""


# ====================================================================== apply
def apply_theme(app) -> None:
    """Apply the full theme to a QApplication: default font, dark palette, global QSS, and the
    pyqtgraph background/foreground (the latter MUST run before any plot widget is created so the
    charts adopt the dark surface). Does not otherwise style pyqtgraph internals — that's Phase 2.
    """
    # The pair, never one alone: ui_font() and the QSS both name "Inter", which is only a real
    # family once the bundled TTFs are in the font DB. Idempotent, so an app (or a test) that
    # already registered them pays nothing.
    register_fonts()
    # The app-wide DEFAULT font — deliberately here and not in the QSS, so that any widget's own
    # setFont still wins. See the base rule in _build_qss for what a blanket QSS font costs.
    app.setFont(ui_font(BODY, W_REGULAR))
    app.setPalette(_palette())
    app.setStyleSheet(_build_qss())

    # Charts adopt the dark surface bg + dimmed foreground (Phase 1). Set before any PlotWidget.
    try:
        import pyqtgraph as pg
        pg.setConfigOption("background", C.surface)
        pg.setConfigOption("foreground", C.text_dim)
    except Exception as exc:
        _log.warning("pyqtgraph config skipped (%s)", exc)
