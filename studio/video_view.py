"""VideoView: transport chrome (play/pause/mute/g-meter/compare + global-ms scrub slider + readout)
around ONE PlayerPane, or TWO equal panes in a QSplitter (compare mode), side by side or stacked,
whichever shows the larger picture in the panel's rectangle (`compare_layout.choose`).

The single-lap player stack (decode/seek/auto-advance/g-meter overlay) lives in
`player_pane.PlayerPane`; VideoView is the shell and re-exposes the public API the app drives
(seek/play/pause/set_g/set_readout/positionChanged/...).

Compare mode (behind an explicit toggle, enabled only with >=2 valid laps): the PRIMARY (left) pane
is `self.pane` and drives ALL telemetry; the SECONDARY (right) is created lazily, is video-only (its
positionChanged is never forwarded), always muted, and disposed on exit/reload. Each pane shows a
fixed ROLE caption + a lap picker (the SOLE home of lap identity, emits paneRepointRequested) + a
"Δ vs other" badge. Play/pause/mute fan out to both panes.

VideoView is a DUMB layout renderer for compare: it holds NO 'are we comparing' flag. CompareController
is the single source of truth for that semantic state; the view derives its own layout fact (is the
two-pane stage mounted?) from the live widget tree (_panes_mounted) and is driven by the imperative
verbs set_compare(pane_a, pane_b) (enter/re-seed) and exit_compare() (leave). A user toggle of the
compare button only EMITS compareToggled (the intent); the controller decides and calls those verbs
back, which also reflect the authoritative checked/appearance state onto the button (no two-way sync).

The slider + emitted position are GLOBAL session ms (multi-chapter summed); the pane maps
global<->chapter and switches sources under the hood. In compare mode the slider spans lap A's
window via the primary pane's clamp.

Transport layout: TWO BARS under the video, both on the app's bar system (`PanelHeader`'s surface
+ hairline, `SPACE_S` gutters, `TOOLBAR_H`) — the scrub bar has a row to itself (a media-player
transport, not a control squeezed in beside five buttons) and the transport is a `PanelToolbar`
holding two GROUPS around its stretch: playback (▶ 🔇 + the SPEED picker) and the timecode on the
left, the view toggles (g-meter · Compare · ⤢) on the right. The speed picker is the shell's, not a
pane's: it fans one rate out to every live pane (`set_playback_rate`) and seeds a lazily-created
compare secondary with it, so two side-by-side laps can never run at different speeds. Before this,
the video panel was the only control zone in the window that was not on a bar: three rows at
26/28/21 px painted on the window canvas with a 0 px gutter, against six other bars that agreed to
the pixel.

Every piece of chrome here is width-budgeted rather than assumed to fit — see
`_LapRulerSlider.tick_plan` (the ruler decimates to the pixels it has) and `_PaneStrip` (the
compare strip picks a form that fits instead of letting Qt overlap the boxes).
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
from PySide6.QtCore import QEvent, QRectF, Qt, QTimer, Signal
from PySide6.QtGui import (
    QBrush,
    QColor,
    QFontMetrics,
    QImage,
    QKeySequence,
    QPainter,
    QPen,
    QShortcut,
)
from PySide6.QtWidgets import (
    QComboBox,
    QGridLayout,
    QHBoxLayout,
    QLabel,
    QSizePolicy,
    QSlider,
    QSplitter,
    QStyle,
    QStyleOptionSlider,
    QToolTip,
    QVBoxLayout,
    QWidget,
)

from . import chapters, compare_layout, data_quality, gmeter_overlay, theme
from . import marks as marks_model
from ._signal import fmt_clock, plural
from .player_pane import _WINDOW_STOP_TOL_S, PlayerPane, ReadoutLines
from .timeline import LAP_END_INSIDE_S
from .widgets import PanelToolbar, ToggleButton, icon_button

# The g-meter toggle's own line. The dial's two SENTENCES — the felt-force convention and the axis
# provenance — are appended to it by set_gmeter_source, because the dial's face no longer carries
# them (review §6.5) and the overlay window itself is transparent to the mouse, so it can never
# host a tooltip of its own.
_GMETER_TOOLTIP = "Show/hide the g-meter overlay (G)"

# The transport bar's own icon-button size constants (_ICON_PX 18 / _ICON_BTN 32x30) are gone: the
# app has ONE icon button now (widgets.icon_button, theme.ICON_BTN, theme.ICON_PX), and these were
# one of the two families it replaced. The transport row loses 4x2 px of button and gains agreement
# with the "Compare" label beside it, which the 30 px height had been silently overriding to 30
# while every other control in the app stood at CTRL_H.

# 0 = primary (left, drives telemetry); 1 = secondary (right, video-only). Used by the lap-picker
# repoint signal so app knows which side to repoint.
PRIMARY, SECONDARY = 0, 1

# ---------------------------------------------------------------- playback rate (slow motion)
# The offered rates, slowest first, and the labels the picker paints. A LADDER rather than a free
# number: the point of the control is "quarter speed to read the inputs", and a spin box over a
# continuum would make every value equally reachable and none of them one click away. 1.0 must be
# a member (it is the resting state the ladder steps back to) and `×` is deliberate — Inter carries
# it, while `¼` / `½` fall out of the app's own face (tests/test_glyph_vocabulary.py).
PLAYBACK_RATES: tuple[float, ...] = (0.25, 0.5, 1.0, 2.0)
_RATE_LABELS = ("0.25×", "0.5×", "1×", "2×")
_RATE_INDEX = PLAYBACK_RATES.index(1.0)
_RATE_TOOLTIP = ("Playback speed — slow motion for reading inputs ([ slower · ] faster).\n"
                 "Both videos take the rate together while comparing.")
# The pass toggles (VideoView.loop_btn / slow_btn), on the bar only while a pass plays.
SLOW_RATE = PLAYBACK_RATES[0]
# A WORD on a CHIP, measured. The bar was 498 px at 1280×800 and at the window's minimum (508
# since the lap column's floor rose: 10 px more than this budget was measured in), and
# its timecode grows to "178:12.000" on a three-hour recording (+7 px): that leaves ~50 px for
# this toggle. As a button "Slow" takes 56 and "0.25×" 62 (either pushes the g-meter, Compare
# and ⤢ right); "¼×" falls out of the app's face (see the ladder above). The chip pill ("vs
# ideal" on the charts' bar is the other toggle wearing it) takes 44. The rate itself shows in
# the speed menu beside it.
SLOW_LABEL = "Slow"
_LOOP_TOOLTIP = ("Loop this pass (L): play it again from its lead-in each time it ends; in a "
                 "compare at a corner, both videos, restarting together.\n"
                 "One video: stays on for the next pass you pick; a seek, a lap pick or Compare "
                 "stops it.\nA compare: L again, Esc, a lap pick or leaving the compare stops it.")
_SLOW_TOOLTIP = (f"Slow motion: play the pass at {_RATE_LABELS[0]}.\n"
                 "Stays on for the next pass you pick; leaving the pass gives back your speed.")


# A slow lap narrower than the ▼ glyph (a 40-lap session docked at 1280x800: 10-12 px laps) still
# shows on the ruler, as a short tick in the ▼'s ink on the same plate: the Laps table marks it, so
# the bar does too. The hover is the lap's own, as for ▼.
RULER_SLOW_TICK = "tick"
_SLOW_TICK_W = 3          # px: the tick's width ...
_SLOW_TICK_H = 8          # ... and height (the groove's), on a plate 1 px wider each side


def ruler_mark_colour(glyph: str) -> str:
    """The ink of a lap-ruler mark: ★ the best-lap colour (palette-aware, the Laps table's), ▼ and
    its reduced tick (RULER_SLOW_TICK) text."""
    return theme.best_lap_colour() if glyph == "★" else theme.C.text


def ruler_mark_plate() -> str:
    """The plate under every lap-ruler mark, so it reads on the amber played groove and the grey
    unplayed one alike (tests/test_contrast.py)."""
    return theme.C.canvas


def nearest_rate(rate: float) -> float:
    """The declared rate closest to `rate` — so a caller (a restored preference, a rounding) can
    never put the picker into a state that is not one of its own items."""
    return min(PLAYBACK_RATES, key=lambda r: abs(r - float(rate)))

# The scrub bar is the video panel's primary hit target and the lap ruler's canvas: it gets its own
# full-width row under the video, a HIT_MIN handle and a widget one sub-step taller (the 24px hit
# floor), which also buys the ruler the travel it needs to stay readable on a 65-lap session. The
# HANDLE's geometry moved to the theme (QSlider#ScrubBar) with the rest of the slider chrome; it was
# the app's one dimensional stylesheet built inside a view.
_SLIDER_H = theme.HIT_MIN + theme.SPACE_XXS
# Seek tooltip; the ruler appends what the ticks mean (see _LapRulerSlider._refresh_tooltip).
_SEEK_TIP = "Seek — click or drag · ←/→ step 1 s · Shift+←/→ 5 s"


@dataclass
class PaneSpec:
    """Per-side bundle for one compare pane.

      * lap_id        — picker entry to select (never emitting a repoint).
      * window        — (start, end) on this pane's clock; pane A's also confines the scrub slider.
      * caption       — rich lap text, shown as the caption TOOLTIP (the fixed ROLE word is the label).
      * source        — this pane's media source (ChapterMap/path). None reuses the PRIMARY source
                        (`self._source`); an explicit source plays a DIFFERENT recording (cross-
                        recording compare). Pane A's source is conventionally None.
      * choices       — the lap ids the picker lists (cross-recording locks pane B to the reference).
      * choice_labels — parallel labels for `choices` (None -> "lap {id}").
    """
    lap_id: int
    window: tuple[float, float]
    caption: str
    source: object = None
    choices: list[int] = field(default_factory=list)
    choice_labels: list[str] | None = None


def _ordinal(n: int) -> str:
    """1st / 2nd / 3rd / 5th — for the lap ruler's "every Nth lap" tooltip."""
    suffix = "th" if n % 100 in (11, 12, 13) else {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")
    return f"{n}{suffix}"


class _LapRulerSlider(QSlider):
    """Horizontal QSlider that also paints lap-boundary tick marks over the groove (MoTeC-style lap
    ruler). Ticks are global-ms boundaries fed via `set_lap_ticks`; only painting is extended — seek
    wiring is the base slider's. Each tick maps to x via the style's groove rect +
    sliderPositionFromValue (the handle's own geometry), so ticks and handle agree.

    The ruler is DECIMATED to the width it has (`tick_plan`): a long session (65 laps over ~500 px)
    painted one line per boundary collapses into a 4 px-pitch hatch where no lap is identifiable, so
    the plan drops to every 2nd/5th/10th... lap until the ticks are at least `_MIN_PITCH` apart,
    promotes every `_MAJOR_EVERY`-th survivor to a taller major tick, and brackets the lap the
    playhead is inside in accent. The tooltip says which of those you are looking at.

    The bracket is drawn only when a lap is WIDER than the handle plus a margin: on a 65-lap session
    one lap is ~7 px, so the two accent lines would be painted under the 24 px handle, marking
    nothing while claiming to. There the ruler stays a ruler and the readout keeps naming the lap."""

    _TICK_H = 10        # minor tick, centred on the groove (a touch taller than the 8px groove)
    _MAJOR_H = 16       # every _MAJOR_EVERY-th drawn tick, so the eye can count laps along the bar
    _BRACKET_H = 18     # the current lap's two boundaries, in accent
    _MIN_PITCH = 9      # px: closer than this and the ruler reads as a hatch, so decimate
    _MAJOR_EVERY = 5    # promote every 5th DRAWN tick
    # Decimation steps, in laps. Kept "nice" so a tick is always every Nth lap a driver can count.
    _STEPS = (1, 2, 5, 10, 20, 25, 50, 100, 200)

    def __init__(self, orientation):
        super().__init__(orientation)
        self._lap_ticks: list[int] = []  # boundary values in slider units (ms), sorted/unique
        # Every lap as (start ms, end ms, mark, hover line): the ★ / ▼ the Laps table's Lap cells
        # wear (LapTable.ruler_marks, "" for none) and "Lap 7 · 0:45.298 …" for the hover.
        self._segments: list[tuple[int, int, str, str]] = []
        self._mark_font = theme.ui_font(theme.CAPTION, theme.W_SEMIBOLD)
        self._span_note = ""             # what this bar currently spans, when that is not obvious
        # The decimation step (and so the tooltip) is a function of the range and the width; both
        # change under the ruler as chapters load and the panel is resized.
        self.rangeChanged.connect(lambda *_: self._refresh_tooltip())
        self._refresh_tooltip()

    def set_span_note(self, note: str) -> None:
        """Say WHAT THIS BAR MEASURES when that changes under the user (empty = the obvious case).

        Entering compare re-ranges the slider from the whole session to one lap — 1729 s to 68.7 s
        on the fixture — and clears every one of its 22 ruler ticks, and the bar looked identical
        before and after: same length, same handle, same groove, and the only visible difference
        was that the tooltip's "the ticks mark every lap boundary" clause quietly disappeared. This
        is the smallest honest fix and it uses the instrument the ruler already uses for exactly
        this job: the tooltip is where this bar says what it is showing. The decimation ladder and
        the `bracketable` gate are untouched — they are measured and correct."""
        note = str(note or "")
        if note != self._span_note:
            self._span_note = note
            self._refresh_tooltip()

    def set_lap_ticks(self, values: list[int]) -> None:
        """Set lap-boundary ticks (global ms); out-of-range values clamp at paint, empty clears.
        Repaints."""
        self._lap_ticks = sorted({int(v) for v in values})
        self._refresh_tooltip()
        self.update()

    # THE SESSION'S SHAPE ON THE BAR YOU SEEK WITH (discovery C-craft candidate 4, glyph-only). The
    # best lap's segment wears ★ and each slow lap the Laps table cues wears ▼ — the SAME laps, read
    # off the table (`LapTable.ruler_marks`), so ★ is withheld on provisional timing here exactly
    # as there. Glyphs on the groove, not the mock's 12-14 px bar band: the video is already the
    # smallest panel, and these cost it nothing. No quickest-pass marks: they tie (§32).
    def set_lap_segments(self, segments: list[tuple[int, int, str, str]]) -> None:
        """Every lap as (start ms, end ms, mark, hover line); mark is "★", "▼ C5" or ""."""
        self._segments = sorted(segments)
        self.update()

    def segments(self) -> list[tuple[int, int, str, str]]:
        return list(self._segments)

    def mark_plan(self) -> list[tuple[int, str]]:
        """(x, glyph) for every mark paintEvent draws: ★ always (one lap, the one that matters), ▼
        where its lap is wider than the glyph, and where it is not (a 65-lap session's 7 px laps
        would smear the glyph) the reduced tick, RULER_SLOW_TICK — down to a lap of the tick's
        plate + 2 px. Narrower still (~120 laps docked) the plate would spill into its neighbours
        and two slow laps merge into one bar, so nothing is drawn there, as before; nor where the
        tick's plate would meet the ★'s."""
        if not self._segments or self.maximum() <= self.minimum():
            return []
        fm = QFontMetrics(self._mark_font)
        out = []
        for a, b, mark, _tip in self._segments:
            if not mark:
                continue
            glyph = mark.split()[0]
            xa, xb = self._x_for(a), self._x_for(b)
            if glyph != "★" and xb - xa < fm.horizontalAdvance(glyph) + 2:
                if xb - xa < _SLOW_TICK_W + 2 + 2:
                    continue
                glyph = RULER_SLOW_TICK
            out.append(((xa + xb) // 2, glyph))
        stars = [self._mark_rect(x, g) for x, g in out if g == "★"]
        return [(x, g) for x, g in out if g != RULER_SLOW_TICK
                or not any(self._mark_rect(x, g).intersects(s.adjusted(-1, 0, 1, 0)) for s in stars)]

    def _mark_rect(self, x: int, glyph: str, cy: int | None = None):
        """The plate a mark is painted on, centred on (x, groove centre)."""
        fm = QFontMetrics(self._mark_font)
        if cy is None:
            cy = self._groove_rect().center().y()
        if glyph == RULER_SLOW_TICK:
            h = _SLOW_TICK_H + 2
            return QRectF(x - _SLOW_TICK_W / 2 - 1, cy - h / 2, _SLOW_TICK_W + 2, h)
        h = fm.height()
        w = max(fm.horizontalAdvance(glyph) + 4, h)
        return QRectF(x - w / 2, cy - h / 2, w, h)

    def _handle_rect(self):
        opt = QStyleOptionSlider()
        self.initStyleOption(opt)
        return self.style().subControlRect(QStyle.CC_Slider, opt, QStyle.SC_SliderHandle, self)

    def painted_marks(self) -> list[tuple[int, str]]:
        """mark_plan less every mark whose plate would touch the handle: the playhead is on (or
        beside) that lap, and a glyph on the handle's edge reads as a badge on it."""
        handle = self._handle_rect()
        return [(x, g) for x, g in self.mark_plan()
                if not (self._mark_rect(x, g).right() >= handle.left()
                        and self._mark_rect(x, g).left() <= handle.right() + 1)]

    def segment_at(self, x: int) -> tuple[int, int, str, str] | None:
        """The lap under pixel `x`, or None between laps."""
        for seg in self._segments:
            if self._x_for(seg[0]) <= x <= self._x_for(seg[1]):
                return seg
        return None

    def event(self, ev):  # noqa: N802 (Qt override)
        # Hover: the lap under the pointer, its time and its mark, above what the bar does.
        if ev.type() == QEvent.ToolTip and self._segments:
            seg = self.segment_at(int(ev.pos().x()))
            if seg is not None:
                QToolTip.showText(ev.globalPos(), f"{seg[3]}\n{self.toolTip()}", self)
                return True
        return super().event(ev)

    def _groove_rect(self):
        """The style's groove rect for this slider — the band the handle travels in. Used to map a
        boundary value to an x pixel exactly as the handle is placed, so ticks and handle agree."""
        opt = QStyleOptionSlider()
        self.initStyleOption(opt)
        return self.style().subControlRect(
            QStyle.CC_Slider, opt, QStyle.SC_SliderGroove, self)

    def _travel(self):
        """(x0, span, handle_w): where value `minimum()` sits and how many pixels the handle travels
        — the mapping every x below is built on, taken from the handle's own style geometry."""
        groove = self._groove_rect()
        opt = QStyleOptionSlider()
        self.initStyleOption(opt)
        handle = self.style().subControlRect(QStyle.CC_Slider, opt, QStyle.SC_SliderHandle, self)
        return groove.x() + handle.width() // 2, groove.width() - handle.width(), handle.width()

    def _x_for(self, value: int) -> int:
        """A slider value as an x pixel, exactly where the handle would place it."""
        lo, hi = self.minimum(), self.maximum()
        x0, span, _ = self._travel()
        opt = QStyleOptionSlider()
        self.initStyleOption(opt)
        return x0 + QStyle.sliderPositionFromValue(lo, hi, min(max(value, lo), hi), span,
                                                   opt.upsideDown)

    def _tick_xs(self) -> list[int]:
        """Every lap boundary as an x pixel (clamped into range, de-duplicated, ascending)."""
        if not self._lap_ticks or self.maximum() <= self.minimum():
            return []
        return sorted({self._x_for(v) for v in self._lap_ticks})

    def tick_plan(self) -> dict:
        """What paintEvent will actually draw, as x pixels — the single source for the painting, the
        tooltip and the regression test:

          {"step": every Nth lap boundary kept, "minor": [x...], "major": [x...],
           "current": (x_start, x_end) | None, "bracketable": bool}

        `minor`/`major` are disjoint and at least `_MIN_PITCH` apart, so the drawn tick count can
        never exceed span/_MIN_PITCH however many laps the session has. `bracketable` is whether a
        typical lap is wide enough for the current-lap bracket to clear the handle (it is a property
        of the session + width, not of the playhead, so the tooltip can rely on it)."""
        xs = self._tick_xs()
        plan = {"step": 1, "minor": [], "major": [], "current": None, "bracketable": False}
        if not xs:
            return plan
        spans = [b - a for a, b in zip(xs, xs[1:], strict=False)]
        # A bracket is only honest when its two lines fall OUTSIDE the handle covering the playhead.
        _, _, handle_w = self._travel()
        room = handle_w + 2 * self._MIN_PITCH
        plan["bracketable"] = bool(spans) and sorted(spans)[len(spans) // 2] >= room
        # The lap the playhead is inside: the boundary pair bracketing the current value.
        cur = None
        if plan["bracketable"]:
            vx = self._x_for(self.value())
            for a, b in zip(xs, xs[1:], strict=False):
                if a <= vx <= b and b - a >= room:
                    cur = (a, b)
                    break
        plan["current"] = cur
        # Smallest "nice" step whose kept ticks clear _MIN_PITCH (the last step is the fallback).
        step = self._STEPS[-1]
        for cand in self._STEPS:
            kept = xs[::cand]
            pitches = [b - a for a, b in zip(kept, kept[1:], strict=False)]
            if not pitches or min(pitches) >= self._MIN_PITCH:
                step = cand
                break
        plan["step"] = step
        # Greedy pitch guarantee on top of the index decimation (laps are not equally long, and a
        # chapter seam or an out-of-range clamp can still bunch two survivors together).
        drawn: list[int] = []
        for x in xs[::step]:
            if drawn and x - drawn[-1] < self._MIN_PITCH:
                continue
            if cur is not None and min(abs(x - cur[0]), abs(x - cur[1])) < self._MIN_PITCH:
                continue        # the accent bracket already marks this spot
            drawn.append(x)
        plan["minor"] = [x for i, x in enumerate(drawn) if i % self._MAJOR_EVERY]
        plan["major"] = [x for i, x in enumerate(drawn) if not i % self._MAJOR_EVERY]
        return plan

    def _refresh_tooltip(self) -> None:
        """Say what the ticks ARE — a bare hatch of lines over a seek bar reads as decoration, and
        at a decimated step the user has to be told they are not seeing every lap. The bracket
        clause is added only when a bracket can actually be drawn at this width."""
        tip = _SEEK_TIP
        if self._span_note:
            tip = f"{tip} · {self._span_note}"
        if self._lap_ticks:
            plan = self.tick_plan()
            step = plan["step"]
            which = "every lap boundary" if step == 1 else f"every {_ordinal(step)} lap boundary"
            tip = f"{tip} · the ticks mark {which}"
            if plan["bracketable"]:
                tip = f"{tip}; the lap you are in is bracketed in amber"
        if tip != self.toolTip():
            self.setToolTip(tip)

    def resizeEvent(self, ev):
        super().resizeEvent(ev)
        self._refresh_tooltip()   # the decimation step is a function of the width

    def paintEvent(self, ev):
        super().paintEvent(ev)  # base groove + sub/add-page fill + handle (themed QSS) first
        plan = self.tick_plan()
        marks = self.painted_marks()
        if not (plan["minor"] or plan["major"] or plan["current"] or marks):
            return
        cy = self._groove_rect().center().y()
        painter = QPainter(self)
        if marks:
            # On the groove, centred in the lap, each on its own small CANVAS plate: the groove is
            # amber where it has been played and grey where it has not, and ★ / ▼ straight on the
            # amber read 1.12:1 / 1.55:1. On the plate both clear 3:1 on either side
            # (tests/test_contrast.py). Left out wherever the plate would touch the handle.
            painter.setRenderHint(QPainter.Antialiasing, True)
            painter.setRenderHint(QPainter.TextAntialiasing, True)
            painter.setFont(self._mark_font)
            fm = QFontMetrics(self._mark_font)
            for x, glyph in marks:
                plate = self._mark_rect(x, glyph, cy)
                painter.setPen(Qt.NoPen)
                painter.setBrush(QColor(ruler_mark_plate()))
                if glyph == RULER_SLOW_TICK:     # the reduced ▼: a tick on a square-ended plate
                    painter.drawRect(plate)
                    painter.fillRect(plate.adjusted(1, 1, -1, -1), QColor(ruler_mark_colour(glyph)))
                    continue
                painter.drawRoundedRect(plate, plate.height() / 2, plate.height() / 2)
                painter.setPen(QColor(ruler_mark_colour(glyph)))
                w = fm.horizontalAdvance(glyph)
                painter.drawText(x - w // 2, cy + (fm.ascent() - fm.descent()) // 2, glyph)
        painter.setRenderHint(QPainter.Antialiasing, False)

        def bars(xs, height, colour, opacity, width=1):
            pen = QPen(QColor(colour))
            pen.setWidth(width)
            painter.setPen(pen)
            painter.setOpacity(opacity)
            for x in xs:
                painter.drawLine(x, cy - height // 2, x, cy + height // 2)

        bars(plan["minor"], self._TICK_H, theme.C.text_dim, 0.55)
        bars(plan["major"], self._MAJOR_H, theme.C.text_dim, 0.85)
        if plan["current"] is not None:
            bars(plan["current"], self._BRACKET_H, theme.C.accent, 1.0, width=2)
        painter.end()


# What each verdict's SHAPE is (`_QualityStrip._hatch`), on the strip's resting tooltip.
STRIP_SHAPES = "Full bar: good · lower half: moderate · hatched: poor · gap: no fix."


class _QualityStrip(QWidget):
    """A continuous band of GPS quality under the scrub bar — the app's first LOCATABLE data-trust
    surface.

    WHAT IT ADDS TO A CARD THAT ALREADY SAYS THIS. The Stats page's DATA TRUST card gives one
    verdict for a whole recording ("1 % of moving fixes rejected"), and one verdict cannot answer
    the question a driver actually asks, which is WHERE. Measured on the owner's own 0062 trio: all
    482 rejected fixes fall inside the first 48.2 seconds, before the kart has moved — a receiver
    acquiring a lock, not a receiver failing. The same percentage scattered through the session
    would be a different fact and the card would print the same sentence for it. Here they are
    different pictures: a red block at the head of the bar against red flecks through the middle of
    it.

    IT SHARES THE SLIDER'S TRAVEL, not its own width. Every x here comes from
    `_LapRulerSlider._travel()` — the same groove rect and handle geometry the ruler ticks and the
    playhead are placed with — so a cell sits under the instant it grades, rather than under an
    approximation of it that drifts by half a handle at the ends. It follows the slider's RANGE
    too, so entering compare (which re-ranges the bar from the session to one lap) re-scales the
    strip to that lap for free.

    WORST-WINS, EVERYWHERE. A pixel column covers ~6 seconds on a 2,900 s recording at the app's
    default width, and it paints the worst of them. Averaging would let the one bad second vanish
    into the five good ones either side — which is the whole defect, since a strip that can lose a
    dropout is a strip that vouches for one. `Session.lap_quality` folds a lap's cells the same
    way, so "a lap inherits its worst cell" is one rule with one implementation.

    ITS PIXELS CROSS TWO CLOCKS BY LABEL, and it is the app's one SHORT-window consumer of the
    strip. The slider's ms are telemetry seconds (`PlayerPane` emits `to_telemetry`); the cells
    are the naive media seconds the loader binned. Measured through this widget
    (`studio/dev/probes/p5_clock_crossing_scale.py`), putting the slider's seconds on the strip's
    axis first — `media_clock.without_gps_lag()`, never `media_time`, which adds the GPS lag —
    changes 0-2 columns of a 484-1384 px whole-session bar (0060; none on 0062). In compare mode a
    column is 0.05-0.14 s, and it moves 18-55 columns over 12-16 of 38 laps on 0060 (none on 0062),
    no class edge by more than 2 px, with 11-21 % of hover pixels naming the neighbouring second
    rather than a different class. It is deliberately
    NOT converted: this band paints a class and gates nothing, and ±0.05 s of that offset is
    payload packing that no map removes, a pixel at these scales. A consumer that ACTS on a short
    window's class is the other case — see `Session.quality_timeline`.

    THE HONEST DEGRADED STATE. A GPS5-era camera writes no per-sample fix type and no DOP at all
    (`data_quality.UNREPORTED`), and the one thing this surface must never do is paint a confident
    green over a stream that carries nothing to be confident about. Such a recording gets a
    NEUTRAL band and a tooltip saying the camera does not report it — visibly a different state
    from "good", not a quieter version of it.

    Not a click target: the seek bar one sub-step above is, and a second interactive band inside
    the same gesture zone would fight it. This one is read, and hovered."""

    #: The painted band's own height, and the widget's. `SPACE_XS` is the scale's floor for a
    #: thing that has to read as separate; the SPACE_XXS gap above it is the sub-step for a gap
    #: WITHIN one element ("a bar and its own segments" — theme.py's own words), which is what the
    #: strip and the groove are.
    INK_H = theme.SPACE_XS

    def __init__(self, slider: _LapRulerSlider, parent=None):
        super().__init__(parent)
        self._slider = slider
        self._timeline = data_quality.empty_timeline()
        # The timeline's seconds -> the footage's, for the hover's PRINTED span only (`set_timeline`).
        self._footage = None
        self.setFixedHeight(self.INK_H)
        self.setSizePolicy(QSizePolicy.Expanding, QSizePolicy.Fixed)
        self.setMouseTracking(True)   # the hover readout is the exact-numbers half of the surface
        # The strip is a function of the slider's RANGE as much as of its own width, and the range
        # moves under it: a chapter's real duration arrives as it loads, and entering compare
        # re-ranges the bar from the session to one lap. Neither sends this widget a paint event.
        # A BOUND METHOD, not a lambda: Qt tracks a QObject receiver and drops the connection when
        # this widget dies, where a lambda would keep calling `update()` on a deleted C++ object.
        slider.rangeChanged.connect(self._on_slider_range_changed)
        self._refresh_tooltip()

    def _on_slider_range_changed(self, *_args) -> None:
        self.update()

    def set_timeline(self, timeline, footage=None) -> None:
        """Adopt a `data_quality.QualityTimeline` (None / empty clears the band). `footage` maps
        its (telemetry) seconds to the footage position the hover PRINTS, the clock of the
        transport timecode beside it (`marks.with_footage_times`); the band itself is drawn and
        graded on the slider's own axis, unchanged. None prints the timeline's seconds."""
        self._timeline = timeline if timeline is not None else data_quality.empty_timeline()
        self._footage = footage
        self._refresh_tooltip()
        self.update()

    @property
    def timeline(self):
        return self._timeline

    def has_data(self) -> bool:
        return bool(len(self._timeline))

    # ------------------------------------------------------------------ geometry (the slider's)
    def _span_s(self) -> tuple[float, float]:
        """The (t0, t1) seconds the bar above currently spans — the slider's own ms range, so
        compare mode's one-lap confinement re-scales this strip with it."""
        return self._slider.minimum() / 1000.0, self._slider.maximum() / 1000.0

    def runs(self) -> list[tuple[int, int, int]]:
        """What `paintEvent` will draw, as `(x, width, class)` runs in THIS widget's coordinates —
        the single source for the painting, the hover and the regression test.

        One column per pixel of slider travel, each folded WORST-FIRST over the cells it covers,
        then equal neighbours merged into runs (a 500 px bar over 2,925 one-second cells is 500
        `drawRect`s at most, and usually a handful). Columns outside the timeline are omitted
        entirely rather than painted a colour, so a recording shorter than the video leaves the
        bar empty there instead of extending its last class over the gap."""
        tl = self._timeline
        n = len(tl)
        t0, t1 = self._span_s()
        x0, span, _handle = self._slider._travel()
        if n == 0 or span <= 0 or t1 <= t0:
            return []
        starts = t0 + (t1 - t0) * np.arange(span, dtype=float) / span
        # `minimum.reduceat` over the per-column START cell: segment i runs [lo[i], lo[i+1]), and
        # where two columns land in the SAME cell (a bar spanning one lap is ~7 px per second)
        # numpy's documented degenerate case returns that one cell — exactly the value wanted.
        #
        # THE SLICE IS LOAD-BEARING. `reduceat`'s LAST segment runs to the end of the array, not to
        # the end of the visible span, so a bar confined to the first minute of a two-minute
        # recording folded the whole second minute into its rightmost pixel — the compare-mode bar
        # painted one red column that belonged to a lap it was not showing. Cutting the array at
        # the span's own end cell is what makes the last column mean what the other 499 mean.
        lo = np.clip((starts / tl.cell_s).astype(np.int64), 0, n - 1)
        hi = min(max(int(np.ceil(t1 / tl.cell_s)), int(lo[-1]) + 1), n)
        worst = np.minimum.reduceat(tl.cls[:hi], lo).astype(np.int64)
        worst[(starts < 0.0) | (starts >= tl.span_s)] = -1     # no timeline here: paint nothing
        out: list[tuple[int, int, int]] = []
        edges = np.flatnonzero(np.diff(worst)) + 1
        for a, b in zip(np.r_[0, edges], np.r_[edges, span], strict=True):
            cls = int(worst[a])
            if cls >= 0:
                out.append((int(x0 + a), int(b - a), cls))
        return out

    @staticmethod
    def class_colour(cls: int) -> str | None:
        """The band colour for one class, or None for NO_FIX — which is drawn as a HOLE in the bar
        rather than a colour of its own. A gap reads as "nothing was recorded here" on sight, and
        it is the one state where that is exactly right; giving it a hue would make it compete with
        the two states that are verdicts.

        Every hue is an ACCESSOR call, resolved at paint: the strip follows the colour-blind
        palette like every other semantic surface. Measured separation between the three verdict
        colours under a severity-1.0 deuteranopia simulation is CIE76 dE 20.3 at worst (standard
        palette) and 62.5 at worst (colour-blind) against a ~2.3 JND — see
        tests/test_quality_strip.py."""
        if cls == data_quality.GOOD:
            return theme.ahead_colour()
        if cls == data_quality.MODERATE:
            return theme.ramp_mid_colour()
        if cls == data_quality.POOR:
            return theme.behind_colour()
        if cls == data_quality.UNREPORTED:
            return theme.C.text_dim      # a NEUTRAL, deliberately not a verdict hue
        return None

    # ------------------------------------------------------------------------ hover + tooltip
    def describe_at(self, x: int) -> str:
        """The hover line for a pixel: the class WORD first, then the numbers behind it.

        The word leads because the GNSS convention is that a non-expert acts on the class and an
        expert checks the DOP — printing "DOP 8.2" alone tells most drivers nothing, and printing
        "Moderate" alone tells the one who knows what DOP is less than they need."""
        tl = self._timeline
        if not len(tl):
            return ""
        t0, t1 = self._span_s()
        x0, span, _handle = self._slider._travel()
        if span <= 0 or t1 <= t0:
            return ""
        px = min(max(int(x) - x0, 0), span - 1)
        a = t0 + (t1 - t0) * px / span
        b = t0 + (t1 - t0) * (px + 1) / span
        if a < 0 or a >= tl.span_s:
            return ""
        st = tl.stats_between(a, min(b, tl.span_s))
        if st is None:
            return ""
        cls = st["cls"]
        hole = cls == data_quality.NO_FIX and st["hole"]
        meaning = data_quality.DROPOUT_HOLE_MEANING if hole else data_quality.QUALITY_MEANING[cls]
        shown = self._footage or (lambda s: s)
        # the end is the start plus the span (`marks.with_footage_times`): the map clamps at the
        # first frame, and converting the end alone shortened a span from the start by the lag
        start = shown(st["t0"])
        head = (f"{fmt_clock(start)}–{fmt_clock(start + st['t1'] - st['t0'])} · "
                f"{data_quality.QUALITY_LABEL[cls]}"
                f" — {meaning}")
        if cls == data_quality.NO_FIX:
            # A dropout hole still says what landed around it: "no fix arrived" would be false.
            return f"{head} ({plural(st['n'], 'fix', 'fixes')} around it)" if hole else head
        # A hover over one second (CELL_S) of degraded GPS can count a single fix — the very case
        # this hover exists for.
        fixes = plural(st["n"], "fix", "fixes")
        if cls == data_quality.UNREPORTED:
            return f"{head} ({fixes})"
        bits = [fixes]
        if np.isfinite(st["dop"]):
            bits.append(f"worst DOP {st['dop']:.1f}")
        bits.append(f"{st['dropped']} rejected" if st["dropped"] else "none rejected")
        return f"{head} · " + " · ".join(bits)

    def _refresh_tooltip(self) -> None:
        """The resting tooltip — what the band IS, plus this recording's own one-line verdict. The
        per-pixel numbers replace it on hover and it comes back on leave."""
        tl = self._timeline
        if not len(tl):
            self.setToolTip("")
            return
        self.setToolTip("GPS quality, one cell per second of recording — hover for the numbers.\n"
                        + (STRIP_SHAPES + "\n" if tl.reports_quality else "") + tl.summary())
        self.setAccessibleDescription(tl.summary())

    def mouseMoveEvent(self, ev):
        text = self.describe_at(int(ev.position().x()))
        if text and text != self.toolTip():
            self.setToolTip(text)
        super().mouseMoveEvent(ev)

    def leaveEvent(self, ev):
        self._refresh_tooltip()
        super().leaveEvent(ev)

    def paintEvent(self, ev):
        runs = self.runs()
        if not runs:
            return
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing, False)
        painter.setPen(Qt.NoPen)
        painter.setBrushOrigin(0, 0)    # the hatch is anchored to the widget, not to each run
        for x, w, cls in runs:
            colour = self.class_colour(cls)
            if colour is None:
                continue
            ink = QColor(colour)
            if cls == data_quality.MODERATE:
                low = self.INK_H // 2
                painter.fillRect(x, self.INK_H - low, w, low, ink)
            elif cls == data_quality.POOR:
                painter.fillRect(x, 0, w, self.INK_H, self._hatch(ink))
            else:
                painter.fillRect(x, 0, w, self.INK_H, ink)
        painter.end()

    #: The poor hatch's period in px: a diagonal hole every HATCH_PX along each row, so every column
    #: of the INK_H band keeps at least INK_H - 2 pixels of ink — a one-second dropout still paints.
    HATCH_PX = 3

    @classmethod
    def _hatch(cls, ink: QColor) -> QBrush:
        """`ink` with a diagonal break in it: the poor class's SHAPE (cool/gps-strip-beyond-hue).

        Poor / moderate / good were told apart by hue alone, and under simulated deuteranopia
        (Machado 2009, severity 1) poor and good sit 1.37:1 apart in luminance, moderate and good
        1.22:1 under protanopia — while DATA TRUST tells the reader "the bar under the scrubber
        shows where". So inside the same INK_H each verdict has a shape: good the full band
        (unchanged, so an all-good recording looks exactly as before), moderate its lower half,
        poor the full band broken by this hatch, no fix a hole."""
        n = cls.HATCH_PX
        tile = QImage(n, n, QImage.Format_ARGB32)
        tile.fill(Qt.transparent)
        for i in range(n):
            for j in range(n):
                if (i + j) % n:
                    tile.setPixelColor(i, j, ink)
        return QBrush(tile)


class _MarksBand(QWidget):
    """The driver's own annotations, drawn ABOVE the scrub groove — the mirror of the quality strip.

    THE SCRUB ROW IS NOW THREE BANDS, and the groove is in the middle on purpose: what the DATA says
    about a second of recording is graded under it (`_QualityStrip`), and what the DRIVER concluded
    about that second is pinned over it. Foxglove's Events, the reference implementation, puts its
    bookmarks above the playback bar for the same reason — a mark is an annotation ON the timeline,
    not a property of it.

    WHAT IT COST, MEASURED — and the guess was wrong, which is why it was measured. The scrub row
    was `TOOLBAR_H + SPACE_XXS + _QualityStrip.INK_H` = 38 px, laid out as an 8 px groove with 9 px
    of EMPTY band above and below it inside the 26 px slider. Drawing into that empty band would
    have put pins under the 24 px handle and through the ruler's own 18 px lap bracket, so the band
    is its own widget and the row grows by `SPACE_XXS + INK_H` = 10 px, to 48.

    That was expected to cost the window's minimum HEIGHT 10 px (588 -> 598). It costs ZERO: the
    minimum is 588 before and after, because the video column is not what sets it — the charts and
    the lap panel are taller floors than the video panel plus its two bars. And the minimum WIDTH is
    untouched, which is the budget this wave has already moved twice.

    IT SHARES THE SLIDER'S TRAVEL, not its own width — every x comes from `_LapRulerSlider._travel()`,
    the same groove rect and handle geometry the ruler ticks, the playhead and the quality strip are
    placed with, so a pin sits under the instant it annotates. It follows the slider's RANGE too, so
    entering compare (which re-ranges the bar to one lap) re-scales the band for free.

    HOW MANY PINS CAN LAND HERE — counted before the presentation was chosen, because a picket fence
    would make this worse than nothing. Over the owner's two recordings opened every way the app
    allows (both full chains, all five single chapters), the derived marks come to at most ONE, and
    the raw candidate count before the length cut is 23 (see `marks.MIN_DEGRADED_S`). Hand-authored
    marks are by definition few. So there is no clustering machinery here and none is warranted:
    each mark is its own pin, and at the app's default width one pixel is ~6 s of a 2,900 s
    recording — two marks closer together than that overlap into one pin, which reads as exactly
    what it is.

    A RANGE IS DRAWN AS ITS SPAN, a moment as a pin of `_PIN_W`. A one-second range would otherwise
    paint sub-pixel and vanish, so a span is floored at the pin width: a mark may never be invisible
    because it was short.

    Not a click target, for the reason the quality strip gives: the seek bar one sub-step below is,
    and a second interactive band inside the same gesture zone would fight it. This one is read, and
    hovered; the Marks page is where a mark is selected, edited and jumped to."""

    #: The band's own height, and the widget's. One step up from the quality strip's `SPACE_XS`
    #: because the two bands carry different SHAPES: the strip is continuous, so 4 px of ink is a
    #: solid ribbon at any length, while a mark is a single ~3 px column and 12 px² of ink is dust.
    #: `SPACE_S` is the next step on the scale, not a nudge.
    INK_H = theme.SPACE_S

    #: A moment's pin width. Odd, so it centres exactly on its own x rather than straddling.
    _PIN_W = 3

    def __init__(self, slider: _LapRulerSlider, parent=None):
        super().__init__(parent)
        self._slider = slider
        self._marks: list[dict] = []
        self.setFixedHeight(self.INK_H)
        self.setSizePolicy(QSizePolicy.Expanding, QSizePolicy.Fixed)
        self.setMouseTracking(True)   # the hover readout is how a pin says what it is
        # Same reason as the quality strip: the slider's RANGE moves under this widget (a chapter's
        # duration arrives as it loads, compare re-ranges the bar to one lap) and neither sends a
        # paint event here. A BOUND METHOD, not a lambda — Qt drops the connection when this widget
        # dies, where a lambda would keep calling `update()` on a deleted C++ object.
        slider.rangeChanged.connect(self._on_slider_range_changed)
        self._refresh_tooltip()

    def _on_slider_range_changed(self, *_args) -> None:
        self.update()

    def set_marks(self, marks: list[dict] | None) -> None:
        """Adopt the merged mark list (`marks.merge`) — None / empty clears the band. Unplaceable
        marks (a chapter this open does not hold) are filtered out HERE rather than at the source,
        because the LIST still shows them: a note is not lost just because it cannot be drawn."""
        self._marks = [m for m in (marks or []) if m.get("placed") and m.get("t") is not None]
        self._refresh_tooltip()
        self.update()

    @property
    def marks(self) -> list[dict]:
        return self._marks

    def has_data(self) -> bool:
        return bool(self._marks)

    # ------------------------------------------------------------------ geometry (the slider's)
    def _span_s(self) -> tuple[float, float]:
        """The (t0, t1) seconds the bar above currently spans — the slider's own ms range, so
        compare mode's one-lap confinement re-scales this band with it."""
        return self._slider.minimum() / 1000.0, self._slider.maximum() / 1000.0

    def runs(self) -> list[tuple[int, int, dict]]:
        """What `paintEvent` will draw, as `(x, width, mark)` in THIS widget's coordinates — the
        single source for the painting, the hover and the regression test.

        A mark entirely outside the shown span is omitted (compare mode shows one lap); a RANGE
        that overlaps the span is clipped to it, so a lap-long excluded mark still shows its part
        of a one-lap bar instead of disappearing or overrunning the groove."""
        t0, t1 = self._span_s()
        x0, span, _handle = self._slider._travel()
        if span <= 0 or t1 <= t0 or not self._marks:
            return []

        def px(t: float) -> float:
            return (float(t) - t0) / (t1 - t0) * span

        out: list[tuple[int, int, dict]] = []
        for m in self._marks:
            a, b = float(m["t"]), float(m["t_end"] if m.get("t_end") is not None else m["t"])
            if b < t0 or a > t1:
                continue
            xa, xb = px(max(a, t0)), px(min(b, t1))
            left = int(round(xa)) - (self._PIN_W // 2 if b <= a else 0)
            width = max(int(round(xb - xa)), self._PIN_W)
            left = min(max(left, 0), max(span - width, 0))
            out.append((int(x0 + left), width, m))
        return out

    # ------------------------------------------------------------------------ hover + tooltip
    def describe_at(self, x: int) -> str:
        """The hover line for a pixel: every mark whose ink covers it, timecode first then its own
        words. Plural because two marks CAN share a pixel column on a long recording, and a tooltip
        that silently picked one of them would be the surface claiming there is only one."""
        hits = [m for left, width, m in self.runs() if left <= int(x) < left + width]
        if not hits:
            return ""
        lines = []
        for m in hits:
            when = marks_model.when_text(m)
            lines.append(f"{when} · {marks_model.TYPE_LABEL.get(m['type'], 'Mark')} — "
                         f"{marks_model.summary(m)}")
        return "\n".join(lines)

    def _refresh_tooltip(self) -> None:
        """The resting tooltip — what the band IS, plus this recording's own count. The per-pin
        text replaces it on hover and it comes back on leave."""
        if not self._marks:
            self.setToolTip("")
            self.setAccessibleDescription("")
            return
        n = len(self._marks)
        auto = sum(1 for m in self._marks if m["kind"] == marks_model.KIND_AUTO)
        detail = (f"{n} mark{'' if n == 1 else 's'} on this recording"
                  + (f" ({auto} found by Pacer)" if auto else ""))
        self.setToolTip(f"Marks — hover one for what it says. {detail}. "
                        "B adds one at the playhead; , and . jump between them.")
        self.setAccessibleDescription(detail)

    def mouseMoveEvent(self, ev):
        text = self.describe_at(int(ev.position().x()))
        if text and text != self.toolTip():
            self.setToolTip(text)
        elif not text:
            self._refresh_tooltip()
        super().mouseMoveEvent(ev)

    def leaveEvent(self, ev):
        self._refresh_tooltip()
        super().leaveEvent(ev)

    def paintEvent(self, ev):
        runs = self.runs()
        if not runs:
            return
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing, False)
        painter.setPen(Qt.NoPen)
        # Derived marks paint UNDER hand-authored ones: where a note and a detector land on the same
        # pixel the driver's own colour is the one that survives, which is the same precedence
        # `marks.merge` gives the list.
        for want_auto in (True, False):
            for x, width, m in runs:
                if (m["kind"] == marks_model.KIND_AUTO) != want_auto:
                    continue
                painter.fillRect(x, 0, width, self.INK_H,
                                 QColor(theme.mark_colour(m["colour"])))
        painter.end()


class _PaneStrip(QWidget):
    """One compare pane's IDENTITY BAR: the role word · the lap picker · the Δ badge.

    It is the compare-mode twin of `widgets.PanelHeader` and wears exactly its chrome — the themed
    `role="PanelHeader"` surface + bottom hairline, `SPACE_S / SPACE_XXS` margins, `SPACE_S`
    spacing, every child vertically centred, a DECLARED height. Before this it was two loose labels
    and a combo dropped into a bare grid: `QLabel#PaneCaption` wore a square surface fill,
    `QLabel#PaneBadge` beside it composited the window CANVAS, the three children stood 21/28/21 px
    tall with no vertical alignment, and the container's 5 px inset / 6 px spacing were off the
    spacing scale — one strip, two backgrounds, three heights and two invented numbers.

    WHY IT IS NOT LITERALLY A `PanelHeader`, which is what the measurement proposed. PanelHeader is
    ONE declared row, and these three children do not fit one row at any width the app can be
    driven to except maximized. Measured under the shipped theme, with the app's own labels:
    `THIS LAP` 50 px + the lap picker's 168 px content + `Δ -0.19 s` 83 px + 5 x SPACE_S of margins
    and spacing = **333 px** (347 for `REFERENCE`), against a compare cell of **253 px** at the
    app's default 1440x900, **224** at 1280x800 and **200** at the window's own 973x528 minimum.
    Only the maximized panel (713 px) fits. Deleting the width budget in favour of one row would
    have restored exactly the L8-01 defect it was written for — Qt resolves a shortfall by
    OVERLAPPING the boxes, painting the Δ on top of the lap time — or, if the picker's minimum is
    capped to the deficit instead, elided the lap TIME out of the one control that carries it, at
    every window size the app ships at.

    So the budget survives, and it is now the only thing that varies: two DECLARED forms, chosen
    ONCE for both panes (see `VideoView._fit_strips`) so the two videos always start at the same y.

      * one row  — `theme.PANEL_HDR_H`, the height of the panel header this is the pane-level twin
        of, which also clears the CTRL_H picker inside it.
      * two rows — role + Δ on a label row, the picker full-width beneath it: the same SPACE_XXS
        margins and row gap, plus one CTRL_H control. A derivation, not a constant, so the label
        row is whatever this app's font stack actually resolves (the shape `theme.focus_pad` and
        `widgets.space_at_least` already use).

    The lap time and the Δ never yield; the role word yields to its short form, then the pane's
    speed goes, then the role word (it is always in the tooltip, and pane A is always the left one).

    THE SPEED sits beside the Δ, on the Δ's row in both forms (cool/each-pane-says-its-speed): the
    coaching reason a compare is opened for is usually a speed ("carry more apex speed (−7.6
    km/h)"), and lap B's speed was on no surface but a chart curve.
    """

    #: Columns: 0 role · 1 picker · 2 elastic gap · 3 speed · 4 Δ (pinned right). Which cells are
    #: occupied is `set_two_row`'s call; the gap column carries the stretch in both forms.
    _GAP_COL = 2

    def __init__(self, role_label: QLabel, picker: QComboBox, badge: QLabel,
                 speed: QLabel | None = None, parent=None):
        super().__init__(parent)
        # The themed bar: surface + the bottom hairline every other bar in the window wears...
        self.setProperty("role", "PanelHeader")
        # ...AND THE BAR HAS TO BE TOLD TO PAINT IT. QStyleSheetStyle::polish sets
        # WA_StyledBackground only for a BARE QWidget (`metaObject() == QWidget::staticMetaObject`);
        # a subclass — which this is — honours neither the background nor the border and says
        # nothing. That silently flattened four panel headers and both toolbars once (#185).
        self.setAttribute(Qt.WA_StyledBackground, True)
        self.role_label, self.picker, self.badge = role_label, picker, badge
        self.speed = speed if speed is not None else QLabel()
        grid = QGridLayout(self)
        grid.setContentsMargins(theme.SPACE_S, theme.SPACE_XXS, theme.SPACE_S, theme.SPACE_XXS)
        grid.setHorizontalSpacing(theme.SPACE_S)
        grid.setVerticalSpacing(theme.SPACE_XXS)
        grid.setColumnStretch(self._GAP_COL, 1)
        self._grid = grid
        self._two_row: bool | None = None
        self.set_two_row(False)

    def height_for(self, two_row: bool) -> int:
        """The strip's DECLARED height in each form — see the class prose for why there are two."""
        if not two_row:
            return theme.PANEL_HDR_H
        return (2 * theme.SPACE_XXS + self.role_label.sizeHint().height()
                + theme.SPACE_XXS + theme.CTRL_H)

    def set_two_row(self, two_row: bool) -> None:
        """Mount the three children in the one-row or two-row form and pin the matching height.
        Idempotent, so a resize storm re-parents nothing."""
        if two_row == self._two_row:
            return
        self._two_row = two_row
        for wdg in (self.role_label, self.picker, self.speed, self.badge):
            self._grid.removeWidget(wdg)
        # AlignVCenter is load-bearing, for the reason PanelHeader._add gives: without it a grid
        # stretches any child whose vertical policy allows it to the full row height, which is how
        # a 21 px caption, a 28 px combo and a 21 px badge shipped as three different heights on
        # what is meant to be one line.
        self._grid.addWidget(self.role_label, 0, 0, Qt.AlignVCenter)
        self._grid.addWidget(self.speed, 0, 3, Qt.AlignVCenter)
        self._grid.addWidget(self.badge, 0, 4, Qt.AlignVCenter)
        if two_row:
            self._grid.addWidget(self.picker, 1, 0, 1, 5, Qt.AlignVCenter)
        else:
            self._grid.addWidget(self.picker, 0, 1, Qt.AlignVCenter)
        self.setFixedHeight(self.height_for(two_row))

    @property
    def two_row(self) -> bool | None:
        return self._two_row


class _PaneCell(QWidget):
    """Compare-pane chrome: a `_PaneStrip` identity bar above the PlayerPane. Owns no playback
    state. The lap identity lives ONLY in the picker; the role label is a fixed word, the badge
    yields width first. Selecting a lap emits `repointRequested(lap_id)`.

    THE STRIP IS FULL-BLEED IN THE CELL and the VIDEO is what carries the horizontal inset, which
    is a change of which child pays for what. The inset exists so the native QVideoWidget surface
    (which on macOS composites above sibling chrome) cannot swallow the splitter handle's mouse
    events — that is a property of the VIDEO, never of a QLabel — and while the strip paid it too,
    pane A's role word sat 5 px from the panel edge against the `VIDEO` label's 8 px directly above
    it. Full-bleed, each pane's strip is a panel header one level down: its identity is SPACE_S
    from its own pane's left edge and its Δ SPACE_S from the right, exactly as `VIDEO` and ⛶ are.
    """

    repointRequested = Signal(int)  # the newly-picked lap id for this side

    # Role caption per side: (full, short). The short form is used only when the full one cannot fit
    # beside the Δ badge; the full role is always in the caption's tooltip.
    _ROLES = {PRIMARY: ("THIS LAP", "THIS"), SECONDARY: ("REFERENCE", "REF")}

    def __init__(self, pane: PlayerPane, side: int, speed_unit: str | None = None):
        super().__init__()
        self.pane = pane
        self.side = side
        self._lap_ids: list[int] = []
        self._labels: list[str] = []   # last-applied picker item labels (guards the repopulate)
        self._caption_text = ""        # last lap text, so a role change can re-render the tooltip
        self._role_full, self._role_short = self._ROLES[side]


        # The fixed role word. A BarLabel — the app's "a label inside a bar" role, transparent,
        # because the bar behind it now provides the surface. It was a `#PaneCaption`, whose rule
        # painted a surface-coloured square around the word while the identically-typed Δ beside it
        # was transparent and composited canvas: one strip, two backgrounds.
        self.caption = QLabel(self._role_full)
        self.caption.setProperty("role", "BarLabel")
        self.caption.setAlignment(Qt.AlignVCenter | Qt.AlignLeft)
        self.caption.setSizePolicy(QSizePolicy.Fixed, QSizePolicy.Preferred)
        # BOTH panes' role words reserve the width of the WIDEST of them, so the two strips share
        # one column grid: in a side-by-side comparison the pickers beside them then start at the
        # same x and end at the same x, instead of pane A's floating 14 px right of pane B's
        # because "THIS LAP" is shorter than "REFERENCE".
        self.caption.setMinimumWidth(max(
            self.caption.fontMetrics().horizontalAdvance(full)
            for full, _short in self._ROLES.values()))
        self.caption.setToolTip(self._role_full)

        # sole home of lap identity; the width floor is re-derived in set_lap_choices from its own
        # content AND from the cell it has to fit inside (see picker_room).
        self.picker = QComboBox()
        self.picker.setToolTip("Pick the lap shown in this pane")
        self.picker.setSizeAdjustPolicy(QComboBox.AdjustToContents)
        self.picker.setSizePolicy(QSizePolicy.Preferred, QSizePolicy.Fixed)
        self.picker.currentIndexChanged.connect(self._on_pick)

        # app-driven Δ; Fixed, yields width first (can't push the lap text out)
        self.badge = QLabel("Δ —")
        self.badge.setObjectName("PaneBadge")
        self.badge.setFont(theme.mono_font(theme.CAPTION, theme.W_SEMIBOLD))
        self.badge.setAlignment(Qt.AlignVCenter | Qt.AlignRight)
        self.badge.setSizePolicy(QSizePolicy.Fixed, QSizePolicy.Preferred)
        self.badge.setToolTip("This lap against the other pane at the same point")
        self._badge_colour: str | None = None
        self._badge_text = "Δ —"   # last-applied badge text (guards the per-tick setText)

        # This pane's speed at its own position, app-driven per tick beside the Δ — PLAIN TEXT, the
        # role's own ink: a speed has no ahead/behind meaning of its own (the Δ beside it does), so
        # it carries no colour and reads the same in greyscale (the BarLabel role's dim ink and
        # size; the tabular face, so its digits line up). Its width is RESERVED for the widest
        # reading the unit can print (`set_speed_unit`): a per-tick width would re-fit the strip on
        # every change of digit count and walk the role word left and right as the kart slows.
        self.speed = QLabel()
        self.speed.setProperty("role", "BarLabel")
        self.speed.setFont(theme.mono_font(theme.CAPTION, theme.W_REGULAR))
        self.speed.setAlignment(Qt.AlignVCenter | Qt.AlignRight)
        self.speed.setSizePolicy(QSizePolicy.Fixed, QSizePolicy.Preferred)
        self.speed.setToolTip("This pane's speed at the point on screen")
        self._speed_text = ""
        self._speed_room = True    # False once the ladder in apply_strip_form has dropped it
        self.set_speed_unit(speed_unit)

        self.strip = _PaneStrip(self.caption, self.picker, self.badge, self.speed)

        lay = QVBoxLayout(self)
        lay.setContentsMargins(0, 0, 0, 0)
        lay.setSpacing(0)
        lay.addWidget(self.strip)
        # The VIDEO carries the handle inset, not the whole cell (see the class prose). A LAYOUT,
        # not a wrapper widget: the theme's base rule paints every bare QWidget canvas-coloured.
        #
        # THE TWO LINES BELOW ARE IN THIS ORDER ON PURPOSE, and swapping them crashed the app.
        # `QLayout::addWidget` delegates the move to `QLayout::addChildWidget`, which does TWO
        # things: it pulls the widget out of whatever layout currently holds it
        # (`removeWidgetRecursively`), and it reparents it onto `parentWidget()`. On a row that has
        # not been mounted yet that second half CANNOT RUN — a free-standing QLayout has no
        # parentWidget — so the call did only the first half: it silently deleted the PRIMARY
        # pane's item out of the LIVE `_stage_lay` (measured: `indexOf(pane)` 0 -> -1,
        # `_stage_lay.count()` 1 -> 0) and left the pane still parented to the old stage, in no
        # layout at all, until `addLayout`'s `reparentChildWidgets` finished the move a few
        # statements later. Qt prints nothing. Entering compare 200 times through that half-move
        # SIGSEGVd 5 of 6 processes, inside PySide's per-type metaobject lookup, on the next
        # `PlayerPane(...)` (S5-01); mounting the row first is 0 of 12. Adding the pane to a row
        # that already knows its parent is one atomic, complete move — which is exactly what this
        # line did before the row existed.
        video_row = QHBoxLayout()
        video_row.setContentsMargins(theme.SPACE_XS, 0, theme.SPACE_XS, 0)
        video_row.setSpacing(0)
        lay.addLayout(video_row, 1)
        video_row.addWidget(self.pane)
        self._lay = lay   # pane A's cell holds the seam under its video while stacked (hold_seam)

    def hold_seam(self, seam: QWidget) -> None:
        """Mount the seam Δ under this cell's video: stacked, it sits BETWEEN the two pictures, where
        the eye crosses from one to the other. The cell's layout is live (it has its parent widget),
        so this is one complete move — see the order note above."""
        if self._lay.indexOf(seam) == -1:
            self._lay.addWidget(seam)

    def release_seam(self, seam: QWidget) -> None:
        """Take the seam back out of this cell's layout (it is re-mounted by `VideoView`)."""
        self._lay.removeWidget(seam)

    def set_role_cross_recording(self, cross: bool) -> None:
        """Name pane B for what it IS (§5.6). "REFERENCE" is the word every other surface in the
        app reserves for ANOTHER RECORDING — the status-bar chip, the Δ guides, the trust card — so
        wearing it over a second lap of the recording already on screen reads as a load that did not
        happen. Same-recording compare says "LAP B"; a real cross-recording compare keeps REFERENCE.

        Pane A is always "THIS LAP", so this is a no-op for it. The strip re-fits on the next layout
        pass (`apply_strip_form` picks the full or short word against the width it has), which is
        why `set_compare` calls this BEFORE `_fit_strips`: the budget has to measure the word it
        will actually paint."""
        if self.side == PRIMARY:
            return
        self._role_full, self._role_short = (("REFERENCE", "REF") if cross else ("LAP B", "B"))
        self.caption.setText(self._role_full)
        # Re-render the tooltip from the caption this cell is already showing: it is composed as
        # "<role> — <lap text>", so changing the role must rewrite it, not replace it with the bare
        # word and drop the lap identity behind it.
        self.set_caption(self._caption_text)


    # ------------------------------------------------------------------ the strip's width budget
    @property
    def two_row(self) -> bool | None:
        return self.strip.two_row

    def _caption_w(self, text: str) -> int:
        """What the role label would be WIDE if it carried `text` — never below the reserved
        widest-role width, which is the column both panes share."""
        return max(self.caption.fontMetrics().horizontalAdvance(text),
                   self.caption.minimumWidth())

    def _speed_need(self) -> int:
        """What the speed costs a row: its reserved width plus the one spacing beside it."""
        return self.speed.minimumWidth() + theme.SPACE_S

    def strip_need(self) -> int:
        """The width this cell's strip needs to hold all four children on ONE row: the role word,
        the picker's own content, the speed, the Δ, and the bar's SPACE_S gaps (two margins + four
        spacings, the one beside the elastic column collapsed). `VideoView._fit_strips` takes
        the max over both panes so the two never disagree about the form."""
        return (self._caption_w(self._role_full) + self.picker.sizeHint().width()
                + self.badge.sizeHint().width() + 5 * theme.SPACE_S + self._speed_need())

    def apply_strip_form(self, two_row: bool) -> None:
        """Mount the form `VideoView` chose for BOTH panes, and walk the label row's ladder when
        even the two-row strip cannot spare the width: the role word drops to its short form, then
        the speed goes, then the role word. The Δ never yields, and neither does the floor
        (`floor_width` is the last rung, unchanged by the speed)."""
        gaps = 5 * theme.SPACE_S
        avail = self.width()
        badge = self.badge.sizeHint().width()
        speed = self._speed_need()
        if avail >= self._caption_w(self._role_full) + badge + gaps + speed:
            role, shown, room = self._role_full, True, True
        elif avail >= self._caption_w(self._role_short) + badge + gaps + speed:
            role, shown, room = self._role_short, True, True
        elif avail >= self._caption_w(self._role_short) + badge + gaps:
            role, shown, room = self._role_short, True, False
        else:
            role, shown, room = self._role_short, False, False   # too narrow even for "REF" + Δ
        if self.caption.text() != role:
            self.caption.setText(role)
        if self.caption.isVisibleTo(self) != shown:
            self.caption.setVisible(shown)
        self._speed_room = room
        if self.speed.isVisibleTo(self) != room:
            self.speed.setVisible(room)
        self.strip.set_two_row(two_row)

    def floor_width(self) -> int:
        """The narrowest this pane can be and still SAY WHAT IT IS: the short role word beside the
        Δ, inside the bar's own five gaps — the last rung of `apply_strip_form`'s ladder, below
        which the role word is hidden and the pane stops identifying itself.

        WIDTH-INDEPENDENT on purpose (font metrics and the badge's own hint, nothing else), which
        `minimumSizeHint` is not: the strip's minimum SHRINKS as the cell narrows, because
        `fit_alone` re-derives the picker's floor from `picker_room`, which is a function of the
        cell's current width. Clamping a drag against that ratchets — measured, a pane walked down
        to 63 px against a 187 px hint, one drag step at a time. See `VideoView._clamp_panes`."""
        return (self._caption_w(self._role_short) + self.badge.sizeHint().width()
                + 5 * theme.SPACE_S)

    def picker_room(self) -> int:
        """How much width THIS cell can give its picker — the cap that replaced a constant.

        The shipped floor was `max(150, min(sizeHint, 260))` and Qt honours an explicit
        `minimumWidth` OVER the space the layout has (qSmartMinSize takes it in place of
        minimumSizeHint), so in cross-recording compare the combo stood 260 px wide inside a 254 px
        pane: it painted 21 px past its own cell with the drop-arrow sliced off by the panel edge,
        and at 1280x800 its minimum dragged the whole strip wider than the cell and clipped
        `REFERENCE` to `REFEREN` and the Δ badge to `ame lap`. A constant cannot know how much room
        a pane has; the pane can. Below its content width the combo ELIDES its current item, which
        is a QComboBox's own graceful behaviour and leaves the full label in the popup and in the
        tooltip — where the QLabels beside it would have silently clipped mid-word."""
        if self.strip.two_row:
            # the picker owns a row of its own: only the bar's two margins are spent on it
            return max(self.width() - 2 * theme.SPACE_S, 0)
        return max(self.width() - (5 * theme.SPACE_S + self.badge.sizeHint().width()
                                   + (self._caption_w(self.caption.text())
                                      if self.caption.isVisibleTo(self) else 0)
                                   + (self._speed_need() if self.speed.isVisibleTo(self) else 0)),
                   0)

    def set_picker_width(self, floor: int) -> None:
        """Pin the picker's width floor to the one `VideoView` derived for BOTH panes."""
        if self.picker.minimumWidth() != floor:
            self.picker.setMinimumWidth(floor)

    def fit_alone(self) -> None:
        """Re-fit this cell against its own width — the resize path, before the sibling cell is
        known to exist (a secondary is created lazily). VideoView._fit_strips re-runs across the
        pair as soon as there is a pair."""
        self.apply_strip_form(bool(self.strip.two_row))
        self.set_picker_width(min(self.picker.sizeHint().width(), self.picker_room()))

    def resizeEvent(self, ev):
        super().resizeEvent(ev)
        self.fit_alone()

    def showEvent(self, ev):
        super().showEvent(ev)
        self.fit_alone()

    # ------------------------------------------------------------------ content
    def set_lap_choices(self, lap_ids: list[int], current: int,
                        labels: list[str] | None = None):
        """(Re)populate the picker with `lap_ids`/`labels` (labels default "lap {id}") and select
        `current` WITHOUT emitting a repoint. Skips the clear+repopulate when ids+labels are
        unchanged (avoids per-repoint QComboBox churn)."""
        ids = list(lap_ids)
        labels = list(labels) if labels is not None else [f"lap {lid}" for lid in ids]
        self.picker.blockSignals(True)
        if ids != self._lap_ids or labels != self._labels:
            self._lap_ids = ids
            self._labels = labels
            self.picker.clear()
            for lid, text in zip(ids, labels, strict=True):  # parallel by construction
                self.picker.addItem(text, lid)
        if current in self._lap_ids:
            idx = self._lap_ids.index(current)
            if self.picker.currentIndex() != idx:
                self.picker.setCurrentIndex(idx)
        self.picker.blockSignals(False)
        # AdjustToContents sizes the HINT to the widest item (frame + arrow included) — the width at
        # which the lap time stops being elided — and picker_room caps that against the cell. The
        # tooltip carries the current item in full, so an elided combo is still readable without
        # opening it.
        self.picker.setToolTip(f"Pick the lap shown in this pane — {self.picker.currentText()}"
                               if self.picker.currentText() else "Pick the lap shown in this pane")
        self.fit_alone()

    def set_caption(self, text: str):
        """Compat shim: the app passes rich "lap N · time" text (cross-recording compare prefixes
        the reference RECORDING); show it as the role label's TOOLTIP — the label stays the fixed
        role word, identity lives in the picker. The tooltip also carries the FULL role word, which
        the label itself drops at narrow widths."""
        self._caption_text = text or ""
        self.caption.setToolTip(f"{self._role_full} — {text}" if text else self._role_full)

    def set_badge(self, text: str, colour: str | None):
        """Set the Δ badge text/colour (app-driven per tick), guarded: re-apply only on an actual
        change so a stable compare view does zero per-tick label work (setText relayout / QSS
        re-parse). A changed Δ can change the badge's width, so re-fit the picker beside it."""
        if text != self._badge_text:
            self._badge_text = text
            self.badge.setText(text)
            self.fit_alone()
        if colour != self._badge_colour:
            self._badge_colour = colour
            # ONE call, both branches: an empty sheet clears any previous tint back to the themed
            # #PaneBadge colour. (A per-tick colour MERGE over a role is one of the handful of
            # setStyleSheet calls the control-vocabulary phase deliberately kept — see
            # tests/test_inline_styles.py, which lists them by owner.)
            self.badge.setStyleSheet(
                f"QLabel#PaneBadge {{ color: {colour}; }}" if colour else "")

    def set_speed_unit(self, unit: str | None) -> None:
        """Reserve the speed's width for the widest reading `unit` prints — three digits, by the
        app's own formatter (`theme.format_speed_run`) — and show the no-reading dash in the new
        unit until the next tick."""
        # Measured POLISHED: the role's rule sets the size and weight the label paints in. And on
        # the widest digit of the face actually resolved, not on an assumed one, in case the
        # tabular feature did not apply (theme.mono_font says when it cannot).
        self.speed.ensurePolished()
        fm = self.speed.fontMetrics()
        digit = max("0123456789", key=fm.horizontalAdvance)
        w = max(fm.horizontalAdvance(theme.format_speed_run(888.0, 0, unit).replace("8", digit)),
                fm.horizontalAdvance(theme.format_speed_run(None, None, unit)))
        if self.speed.minimumWidth() != w or self.speed.maximumWidth() != w:
            self.speed.setFixedWidth(w)
        self.set_speed(theme.format_speed_run(None, None, unit))

    def set_speed(self, text: str) -> None:
        """Set this pane's speed reading (app-driven per tick), guarded like the Δ badge: a still
        compare does no label work. The width is reserved (`set_speed_unit`), so a change of
        reading never re-fits the strip."""
        if text != self._speed_text:
            self._speed_text = text
            self.speed.setText(text)

    def _on_pick(self, index: int):
        if 0 <= index < len(self._lap_ids):
            self.repointRequested.emit(self._lap_ids[index])


class _SeamValue(QLabel):
    """The seam's Δ number: a QLabel that paints its own text in a per-datum colour.

    Painted rather than styled because the colour moves with the Δ, and a per-tick
    `setStyleSheet` is a QSS re-parse (tests/test_inline_styles.py keeps that list short). None
    leaves the label to QLabel, in the theme's own text colour."""

    def __init__(self, text: str):
        super().__init__(text)
        self._colour: str | None = None

    def colour(self) -> str | None:
        return self._colour

    def set_colour(self, colour: str | None):
        if colour != self._colour:
            self._colour = colour
            self.update()

    def paintEvent(self, event):  # noqa: N802 (Qt override)
        if not self._colour:
            super().paintEvent(event)
            return
        p = QPainter(self)
        p.setFont(self.font())
        p.setPen(QColor(self._colour))
        p.drawText(self.contentsRect(), self.alignment(), self.text())
        p.end()


class _SeamDelta(QWidget):
    """Compare mode's LIVE Δ, on the seam under the two panes: what pane A's lap is up or down on
    pane B's at the same place on track, in the hero's type size, naming the pair it measures.

    It is the number `CompareController.tick` already computes for pane A's badge — nothing here
    measures anything, and the controller formats it (`theme.format_delta_run`), so the two can
    never disagree about the value. The badges were the only home of it: 11 px in the corner of
    each strip, while the two pictures above them were the size of the panel.

    One row, centred on the panel and therefore on the splitter handle while the split is even:
    `lap 4 vs lap 9` (the pair, in the pickers' own lap labels) and the Δ beside it. A themed bar
    (`role="PanelHeader"`, the strips' own surface), so it reads as compare chrome rather than as
    a caption floating on the canvas; mounted only while the two-pane stage is. With the panes
    STACKED (a tall, narrow panel: `compare_layout`) it sits between the two pictures instead, under
    pane A's video, where the eye crosses from one to the other."""

    def __init__(self, parent=None):
        super().__init__(parent)
        self.setProperty("role", "PanelHeader")
        self.setAttribute(Qt.WA_StyledBackground, True)   # a subclass must ask (see _PaneStrip)
        self.caption = QLabel("")
        self.caption.setProperty("role", "BarLabel")
        self.caption.setAlignment(Qt.AlignVCenter | Qt.AlignRight)
        self.value = _SeamValue("Δ —")
        self.value.setFont(theme.mono_font(theme.HERO, theme.W_SEMIBOLD))
        self.value.setAlignment(Qt.AlignVCenter | Qt.AlignLeft)
        lay = QHBoxLayout(self)
        lay.setContentsMargins(theme.SPACE_S, theme.SPACE_XXS, theme.SPACE_S, theme.SPACE_XXS)
        lay.setSpacing(theme.SPACE_S)
        lay.addStretch(1)
        lay.addWidget(self.caption, 0, Qt.AlignVCenter)
        lay.addWidget(self.value, 0, Qt.AlignVCenter)
        lay.addStretch(1)
        self.setFixedHeight(self.value.sizeHint().height() + 2 * theme.SPACE_XXS)
        self._text = "Δ —"

    def set_pair(self, caption: str, tip: str):
        self.caption.setText(caption)
        self.setToolTip(tip)

    def set_delta(self, text: str, colour: str | None):
        """Per tick, guarded: a setText (and its relayout) only when the formatted string moved."""
        if text != self._text:
            self._text = text
            self.value.setText(text)
        self.value.set_colour(colour)


class VideoView(QWidget):
    positionChanged = Signal(float)  # GLOBAL seconds on the session clock (forwarded from the pane)
    chapterChanged = Signal(int)     # current chapter index (forwarded from the PRIMARY pane)
    clipEnded = Signal()             # PRIMARY pane: a pass's clip ended or was dropped (play_clip)
    clipStarted = Signal()           # ...its twin: a clip end armed (a pass played, Loop replayed it)
    loopChanged = Signal(bool)       # PRIMARY pane: Loop on / off (the toggle, L, or the pass ended)
    seamLoading = Signal(bool)       # PRIMARY pane is reopening the next chapter at a seam (app hint)
    # (side, sentence): that pane's chapter file would not open, or "" once it has a picture again
    # (PlayerPane.unopenedChanged, both panes: a compare's lap B says so the same way).
    videoUnopened = Signal(int, str)
    compareToggled = Signal(bool)    # user INTENT: the compare button flipped (CompareController owns
                                     # the decision and calls back set_compare / exit_compare)
    # A pane's lap picker was used: (side, lap_id) — app repoints that side (lap+window+caption+
    # chart overlay + badge). side is PRIMARY (0) or SECONDARY (1).
    paneRepointRequested = Signal(int, int)
    # User asked to toggle "video focus" — make the video fill the whole screen (the ⤢ transport
    # button OR a double-click on the video content). CentralView owns the enter/exit; the shell only
    # forwards the intent (mirrors compareToggled's input-only contract).
    videoFocusRequested = Signal()
    # ...and that request refused (F or ⌘K on a disabled ⤢: compare owns the stage), with the
    # button's own tooltip as the reason, for the shell's status line (app._press_or_say's voice).
    videoFocusRefused = Signal(str)
    # The two-pane stage was mounted / dropped — a LAYOUT fact, emitted on the transition only, for
    # the shell to reflect in the panel's identity row (the COMPARING chip) and in the tab chain.
    # Not a state mirror: CompareController remains the single source of truth for 'are we
    # comparing', and this says only what the view now holds.
    compareModeChanged = Signal(bool)
    # The live readout needs its lines NOW: it just came on (video focus, I), or what it names
    # changed with no position change (a pass ended while paused, Loop flipped).
    liveReadoutShown = Signal()

    # The primary pane's mute choice for THIS RUN of the app (QA 2026-09-26, LIFE-4). Opening another
    # recording rebuilds the whole view, and with it a fresh, muted PlayerPane, so an un-mute reset
    # on every open; toggle_mute records it here and each new view starts from it. Per process, so per
    # window (the app opens one), and never persisted: a launch starts muted on purpose. Un-muting a
    # pane as it is built is safe because its output is primed against the renderer-teardown hazard
    # at construction (player_pane._resolve_notify_overrides).
    _audio_on = False

    def __init__(self, source: str | chapters.ChapterMap | None):
        super().__init__()
        # Remembered so the lazy secondary pane can open the SAME ChapterMap.
        self._source = source
        # The PRIMARY pane owns the decode/overlay stack and is ALWAYS the telemetry driver.
        self.pane = PlayerPane(source)
        self.pane.positionChanged.connect(self._on_pane_position)
        self.pane.chapterChanged.connect(self.chapterChanged)
        self.pane.playbackStateChanged.connect(self._on_state)
        # Forward only the PRIMARY pane's seam-reopen hint (the secondary is video-only).
        self.pane.seamLoading.connect(self.seamLoading)
        self.pane.unopenedChanged.connect(lambda text: self.videoUnopened.emit(PRIMARY, text))
        self.pane.clipEnded.connect(self.clipEnded)
        self.pane.clipStarted.connect(self.clipStarted)
        self.pane.passChanged.connect(self._on_pass_changed)
        self.pane.loopChanged.connect(self._on_loop_changed)
        # A double-click on the PRIMARY video content requests video focus (make the video fill the
        # screen). Only the primary drives it; the secondary is video-only and never toggles focus.
        # Gated on the ⤢ button's enabled state so the gesture and the button agree about when the
        # request is even available (compare mode refuses it).
        self.pane.videoDoubleClicked.connect(self._on_video_double_clicked)
        # Every frame-step seek pane A sends goes to pane B too, in a compare (step_frame).
        self.pane.frameStepSent.connect(self._on_frame_step_sent)

        # PRIMARY pane's lap window while in compare mode, else None. Confines the scrub slider to
        # lap A; the pair stays in sync only via _compare_seek_fanout (the window alone doesn't).
        self._lap_window: tuple[float, float] | None = None
        # compare-mode seek fan-out to pane B (app-set); None outside compare. See _on_slider_moved.
        self._compare_seek_fanout: object = None
        # A frame step's compare bound (pane A's corner clip, app-set; step_frame).
        self._compare_step_clip: object = None
        # observed per-chapter video-track durations (ms); the slider ranges to the larger of these
        # and the GPMF total (see _on_duration / _whole_session_max_ms).
        self._chapter_video_ms: dict[int, int] = {}
        # last g-meter visibility, so a lazily-created secondary pane is seeded on entry. (The
        # dial's axis PROVENANCE is not pane state any more — it is one sentence on the toggle's
        # tooltip; see set_gmeter_source.)
        self._gmeter_visible = False
        # The shell owns the playback rate for the SAME reason it owns mute and the g-meter flag:
        # a lazily-created secondary pane has to be born at it. A rate held per pane would enter
        # compare at 1x on the right while the left ran at 0.25x — two videos playing the same lap
        # at different speeds, side by side, which is the one thing compare mode must not do.
        self._rate = 1.0
        self.secondary: PlayerPane | None = None
        # the source the live secondary opened on (normally self._source; the reference ChapterMap
        # for cross-recording compare); a source change rebuilds the secondary.
        self._secondary_source: object = None
        self._cell_a: _PaneCell | None = None   # primary cell wrapper (compare mode)
        self._cell_b: _PaneCell | None = None   # secondary cell wrapper (compare mode)
        # The display unit the compare strips reserve their speed width in (`set_speed_unit`); the
        # readings themselves arrive formatted from CompareController, as the Δ does.
        self._speed_unit: str | None = None
        self._splitter: QSplitter | None = None
        # Which way the two panes are laid out while comparing (compare_layout.SIDE_BY_SIDE or
        # STACKED), None outside a compare: re-chosen from the stage's rectangle on every resize of
        # it (`_choose_orientation`), with compare_layout's hysteresis against this one.
        self._orientation: str | None = None
        # The user's own pane split, as pane A's share of the two PICTURES' length along the split,
        # once he has dragged the handle off even; None while the split is even. A flip of
        # orientation carries it into the new direction (`_resplit`) rather than throw it away.
        self._user_split: float | None = None
        # The compare LIVE Δ under the two panes (see _SeamDelta); built once, mounted in the stage
        # only while the two-pane stage is.
        self.seam = _SeamDelta()
        self.seam.hide()
        # lap-boundary positions (seconds) for the slider's lap ruler; re-applied on range changes.
        self._lap_boundaries_s: list[float] = []

        # Phosphor-icon transport buttons; icons set once per state change, never on the playback tick.
        # Play and mute are plain icon buttons (a press, not a state you can see in the button);
        # the other three are ToggleButtons, which own the "recolour the glyph on toggled" wiring
        # that used to be re-written at each of these call sites.
        self.play_btn = icon_button(
            "ph.play-fill", tooltip="Play / pause (Space); at a corner compare's end, it replays "
                                    "the corner")
        self.play_btn.clicked.connect(self.toggle)

        # mute/unmute toggle. speaker-x while muted (default), speaker-high while audible. NOT a
        # ToggleButton: it is not checkable — muted is the default state, so a checked-when-muted
        # button would open latched amber, and the glyph swap already says which state it is in.
        self.mute_btn = icon_button("ph.speaker-simple-x",
                                    tooltip="Audio muted — click to unmute (M)")
        self.mute_btn.clicked.connect(self.toggle_mute)
        if VideoView._audio_on:          # un-muted earlier in this run: the new recording is too
            self.pane.set_muted(False)
            self._sync_mute_button()
        # Each chapter's load says whether it has a sound track (`PlayerPane.has_sound`).
        self.pane.soundChanged.connect(self._on_sound_changed)

        # Playback-speed picker, in the PLAYBACK group beside ▶ and 🔇 rather than with the view
        # toggles: it changes what the transport does, not what the panel shows. A QComboBox and
        # not a menu button — it is the same control the compare panes use to pick a lap, it is
        # themed by the app's own QComboBox rule, and its current item IS the readout ("am I still
        # in slow motion?"), which a glyph-only button could only answer by being opened.
        # AdjustToContents pins its width to the WIDEST label, so stepping the rate cannot resize
        # the transport under the pointer.
        self.rate_combo = QComboBox()
        self.rate_combo.setToolTip(_RATE_TOOLTIP)
        self.rate_combo.setSizeAdjustPolicy(QComboBox.AdjustToContents)
        for rate, label in zip(PLAYBACK_RATES, _RATE_LABELS, strict=True):
            self.rate_combo.addItem(label, rate)
        self.rate_combo.setCurrentIndex(_RATE_INDEX)
        self.rate_combo.currentIndexChanged.connect(self._on_rate_picked)

        # THE PASS TOGGLES — Loop and Slow, shown only while a pass (Corners ▸ Quickest passes) is
        # what the video is playing, from its click until the driver goes somewhere else; there is
        # nothing to loop or slow down otherwise, and a hidden control costs the bar no width.
        # Icon-only, the g-meter's vocabulary: the 1280 px bar has ~90 px between the timecode
        # and the view toggles, and two worded buttons need ~150. A group of their own, right of
        # the stretch, so appearing moves nothing that was already on the bar.
        self.loop_btn = ToggleButton(glyph="ph.repeat", icon_only=True, tooltip=_LOOP_TOOLTIP)
        self.loop_btn.toggled.connect(self._on_loop_toggled)
        # Slow says what it does: its label IS the rate, in the speed menu's own notation.
        self.slow_btn = ToggleButton(SLOW_LABEL, tooltip=_SLOW_TOOLTIP)
        self.slow_btn.setProperty("role", "Chip")
        self.slow_btn.toggled.connect(self._on_slow_toggled)
        self.loop_btn.setAccessibleName("Loop this pass")
        self.slow_btn.setAccessibleName(f"Slow motion for this pass, {_RATE_LABELS[0]}")
        # The rate Slow replaced, restored exactly when Slow goes off or the pass ends; None while
        # Slow is off. A rate the driver picks himself while Slow is on is his: Slow lets go of it.
        self._slow_restore: float | None = None
        # True inside play_pass: the old pass ending there must not turn Slow off.
        self._carrying_pass = False
        for b in (self.loop_btn, self.slow_btn):
            b.setVisible(False)

        # g-meter show/hide toggle. Checkable: QSS :checked tints the button; the glyph also goes accent.
        # Its tooltip is also where the DIAL'S OWN two sentences live now — the felt-force
        # convention and the axis provenance — appended by set_gmeter_source once a session is
        # loaded (see there). Until then the toggle just says what it does.
        self.gmeter_btn = ToggleButton(glyph="ph.gauge", icon_only=True,
                                       tooltip=_GMETER_TOOLTIP)
        self.gmeter_btn.toggled.connect(self.set_gmeter_visible)

        # Icon-only compare toggle (same transport vocab as g-meter). Off by default, enabled only
        # with >=2 laps. The button is a pure INPUT: a user click just emits compareToggled (the
        # intent), and CompareController — the single source of truth for 'are we comparing' — calls
        # back set_compare / exit_compare, which render the layout AND reflect the authoritative
        # checked/appearance state onto this button (see _set_compare_visual). The button never holds
        # or mirrors compare state itself.
        # It carries a TEXT LABEL, not just a glyph: compare is one of the app's three headline
        # capabilities and "compare" appeared in no visible string anywhere in the window — only in
        # this button's tooltip, which a user has to already suspect the feature exists to find.
        self.compare_btn = ToggleButton("Compare", glyph="ph.columns")
        self.compare_btn.setEnabled(False)
        self.compare_btn.toggled.connect(self._sync_compare_tooltip)        # wording follows checked
        self.compare_btn.toggled.connect(self.compareToggled)               # emit the user intent
        self._sync_compare_tooltip(False)

        # "Fullscreen video" toggle (⤢): make the video fill the whole screen, like a normal player.
        # A pure INPUT (mirrors compare_btn): a click just emits videoFocusRequested; CentralView owns
        # the enter/exit and reflects the resulting on/off appearance back via set_video_focus_visual.
        # It is DISABLED while the compare stage is mounted, because CentralView refuses the gesture
        # there: a checkable button whose click is silently refused latches into a checked state it
        # did not earn (indistinguishable from a genuinely-on toggle).
        # `glyph_on` rather than a re-tint: `ph.arrows-in` (contract) reads as "exit fullscreen"
        # while on and `ph.arrows-out` (expand) as "enter", so the state survives without colour.
        self.fullscreen_btn = ToggleButton(glyph="ph.arrows-out", glyph_on="ph.arrows-in",
                                           icon_only=True)
        self.fullscreen_btn.clicked.connect(self.videoFocusRequested)  # a genuine click = the intent
        self._sync_fullscreen_tooltip()
        # F is the ⤢ button's key (it had none anywhere in the app — only a click or a double-click
        # on the video). Routed through the BUTTON, like app.py's G/C, so a disabled button (compare
        # mode) makes the key a no-op instead of a silently-refused state change.
        self._focus_shortcut = QShortcut(QKeySequence(Qt.Key_F), self)
        self._focus_shortcut.setContext(Qt.WindowShortcut)
        self._focus_shortcut.activated.connect(self._on_focus_shortcut)

        # global-ms scrub slider over the whole session (multi-chapter summed); _LapRulerSlider
        # paints lap ticks.
        self.slider = _LapRulerSlider(Qt.Horizontal)
        self.slider.setRange(0, 0)
        self.slider.setSingleStep(1000)   # wheel/←→ step 1s
        self.slider.setPageStep(5000)     # page step 5s
        # The panel's primary hit target: a HIT_MIN handle in a widget one sub-step taller clears the
        # pointer floor. The handle's own geometry is the theme's QSlider#ScrubBar rule now (the
        # themed groove/colours already cascaded); it was the last dimensional stylesheet the app
        # built inside a view, and the one number in it that could not be a token — half of 24 — is
        # theme.pill_radius(HIT_MIN).
        self.slider.setObjectName("ScrubBar")
        self.slider.setMinimumHeight(_SLIDER_H)
        self.slider.sliderMoved.connect(self._on_slider_moved)
        # groove clicks are actionTriggered not sliderMoved — route them through the same clamped seek.
        self.slider.actionTriggered.connect(self._on_slider_action)
        # the press pauses the picture under the handle; the release lands it and resumes.
        self.slider.sliderPressed.connect(self._on_slider_pressed)
        self.slider.sliderReleased.connect(self._on_slider_released)
        self._slider_was_playing = False
        if self.pane.total_duration > 0:
            self.slider.setRange(0, int(self.pane.total_duration * 1000))
        self.pane.durationChanged.connect(self._on_duration)

        # The transport controls must never take keyboard focus, or they'd swallow Space/arrows and
        # break the window-level shortcuts (mouse interaction needs no focus).
        for w in (self.play_btn, self.mute_btn, self.rate_combo, self.gmeter_btn,
                  self.compare_btn, self.fullscreen_btn, self.slider, self.loop_btn,
                  self.slow_btn):
            w.setFocusPolicy(Qt.NoFocus)

        self.readout = QLabel("")  # the media TIMECODE, driven by the app
        self.readout.setObjectName("Readout")  # caption style, dimmed, tabular (global QSS)
        # LEFT, not centred: it is now inline beside the ▶ it describes, not a full-width footer
        # band whose centre drifted to x=716 of a 1432 px bar when the panel was maximized.
        self.readout.setAlignment(Qt.AlignVCenter | Qt.AlignLeft)

        # The scrub bar gets its OWN full-width row under the video, the way every media player lays
        # a transport out. Sharing one row with the buttons cost it ~200px of travel (16.4 s per
        # pixel on a 65-lap session, an unreadable lap ruler) and left no width for a text label on
        # the compare button. That row is now A BAR: it wears the same themed surface + hairline,
        # the same SPACE_S gutter and the same TOOLBAR_H as the map's and the charts' toolbars, so
        # the groove and its HIT_MIN handle stop running edge to edge against the panel border while
        # the `VIDEO` label 36 px above sits inset 8.
        self.scrub_row = QWidget()
        self.scrub_row.setProperty("role", "PanelHeader")
        # Redundant TODAY — a BARE QWidget gets WA_StyledBackground from QStyleSheetStyle::polish —
        # and set anyway, because the day this becomes a subclass it silently stops painting and
        # nothing says so. That is how four panel headers and both toolbars went flat in #185.
        self.scrub_row.setAttribute(Qt.WA_StyledBackground, True)
        # …and it is a THREE-band row now: the driver's marks, the groove, the GPS-quality strip.
        # Both bands belong INSIDE this bar rather than beside it — each annotates the very axis the
        # groove seeks along, and a band of its own would put a hairline between a thing and its own
        # annotation. The groove sits BETWEEN them because they annotate it from opposite directions:
        # what the data says about a second is graded below, what the driver concluded about it is
        # pinned above (see _MarksBand). SPACE_XXS between bands is the scale's WITHIN-one-element
        # step (theme.py: "a bar and its own segments"); the row pays for exactly that plus each
        # band's own ink — 38 px before the marks band, 48 with it, which is +10 px on the window's
        # 588 px minimum height and nothing at all on its minimum WIDTH.
        self.scrub_row.setFixedHeight(theme.TOOLBAR_H + 2 * theme.SPACE_XXS
                                      + _MarksBand.INK_H + _QualityStrip.INK_H)
        scrub_lay = QVBoxLayout(self.scrub_row)
        scrub_lay.setContentsMargins(theme.SPACE_S, theme.SPACE_XXS,
                                     theme.SPACE_S, theme.SPACE_XXS)
        scrub_lay.setSpacing(theme.SPACE_XXS)
        # Both bands are built WITH the slider, not fed one: every x they paint comes from that
        # slider's own travel geometry, so the three can never disagree about where a second of
        # recording is.
        self.marks_band = _MarksBand(self.slider)
        scrub_lay.addWidget(self.marks_band)
        scrub_lay.addWidget(self.slider)
        self.quality_strip = _QualityStrip(self.slider)
        scrub_lay.addWidget(self.quality_strip)

        # The transport, as ONE PanelToolbar with TWO GROUPS around its stretch. Shipped, the five
        # buttons sat at a uniform SPACE_XS in a bare layout at x=0 on the window canvas, so two
        # PLAYBACK controls and three VIEW toggles read as one undifferentiated 4 px run — and
        # maximized they stayed a 211 px cluster in the bottom-left corner of a 1432 px panel with
        # the timecode centred 716 px away. Grouped, the gap says which controls belong together:
        # SPACE_XS within a group, the bar's own SPACE_S between them.
        self.transport = PanelToolbar(
            (self.loop_btn, self.slow_btn),
            (self.gmeter_btn, self.compare_btn, self.fullscreen_btn),
            leading=((self.play_btn, self.mute_btn, self.rate_combo), self.readout))

        # The STAGE holds the video surface(s): one pane normally, a 2-pane splitter in compare
        # mode. Its layout is rebuilt on enter/exit compare; everything else (the two bars) is
        # untouched. In single mode the primary pane sits directly in the stage layout.
        self._stage = QWidget()
        self._stage_lay = QVBoxLayout(self._stage)
        self._stage_lay.setContentsMargins(0, 0, 0, 0)
        self._stage_lay.addWidget(self.pane, 1)
        # The compare's orientation is a function of the STAGE's rectangle, so it is re-chosen when
        # the stage itself has its new geometry (see eventFilter), and when the footage's own shape
        # becomes known from its first decoded frame (16:9 until then; the inert stand-in has no
        # sink and stays at 16:9).
        self._stage.installEventFilter(self)
        sink_of = getattr(self.pane.video, "videoSink", None)
        sink = sink_of() if sink_of is not None else None
        if sink is not None and hasattr(sink, "videoSizeChanged"):
            sink.videoSizeChanged.connect(self._on_video_size_changed)

        lay = QVBoxLayout(self)
        lay.setContentsMargins(0, 0, 0, 0)
        # ZERO, because the bands meet at their own hairlines now, exactly as a panel's header meets
        # its toolbar meets its content. The 4 px it was put canvas between four bands that had no
        # rule between any of them.
        lay.setSpacing(0)
        lay.addWidget(self._stage, 1)
        lay.addWidget(self.scrub_row)
        lay.addWidget(self.transport)

    # ------------------------------------------------------------- public API (drives the pane)
    def _panes_mounted(self) -> bool:
        """True iff the two-pane compare stage is currently mounted — DERIVED from the live widget
        tree (the splitter is in the stage layout), not a mirrored flag. The secondary pane + cells
        exist only while this is on; the splitter is built and stage-swapped on enter, dropped on
        exit. CompareController owns the SEMANTIC 'are we comparing' state; this is purely the view's
        own layout fact, read by the fan-out/g-meter helpers that act on whichever panes are live."""
        return (self._splitter is not None
                and self._stage_lay.indexOf(self._splitter) != -1)

    @property
    def stage(self) -> QWidget:
        """The video panel's BODY — the picture (one pane, or the two-pane compare splitter), with
        none of this view's own chrome in it.

        Public because a transient overlay has to be able to ask for it. `CentralView.overlay_anchor`
        hands the PB toast a panel's body, and for map and charts that is `self.map` / `self.plots`
        — the content widget, headers and toolbars excluded by construction. `self.video` is not the
        equivalent: it is the panel body PLUS the transport, so a card placed SPACE_M above its
        bottom edge lands on the transport bar. (It always did — on 87 px of scrub row, buttons and
        readout — but none of those was a declared `PanelToolbar`, so nothing could see it.)"""
        return self._stage

    @property
    def is_multi(self) -> bool:
        return self.pane.is_multi

    def current_chapter(self) -> int:
        return self.pane.current_chapter()

    def is_playing(self) -> bool:
        return self.pane.is_playing()

    def play(self):
        """Play — fans out to BOTH panes in compare mode (each rolls from its own lap start)."""
        self.pane.play()
        if self.secondary is not None:
            self.secondary.play()

    def pause(self):
        self.pane.pause()
        if self.secondary is not None:
            self.secondary.pause()

    def pause_if_playing(self):
        """Pause each pane only if actually playing — the compare reset's pause, before each pane's
        seek parks it (shown, paused) at its lap start. (That pause() on a never-played pane makes
        play() restart from 0 was measured false on Qt 6.11's FFmpeg backend, 2026-09-25.)"""
        if self.pane.is_playing():
            self.pane.pause()
        if self.secondary is not None and self.secondary.is_playing():
            self.secondary.pause()

    def toggle(self):
        # Drive both panes from the PRIMARY's state so they stay in lockstep. While the handle is
        # held they wait under it, and Space decides what the release does.
        if self.slider.isSliderDown():
            self._slider_was_playing = not self._slider_was_playing
        elif self.pane.is_playing():
            self.pause()
        else:
            self.play()

    def seek(self, seconds: float, end: float | None = None):
        """Seek to global session time via the primary pane's chapter-aware seek; `end`, the end
        of the window it is aimed into, which it lands before (PlayerPane.seek)."""
        if end is None:
            self.pane.seek(seconds)
        else:
            self.pane.seek(seconds, end)

    def play_clip(self, start: float, end: float):
        """Play GLOBAL [start, end] on the primary pane and pause at `end` (PlayerPane.set_clip_end):
        the Corners tab's Quickest passes. Normal mode only — its caller leaves compare first. The
        driver's next seek, play or pause drops the end. The pass becomes the subject the Loop and
        Slow toggles act on (PlayerPane.set_clip)."""
        self.pane.seek(start)
        self.pane.play()
        self.pane.set_clip(start, end)

    def play_pass(self, start: float, end: float):
        """`play_clip`, for a pass picked from a Quickest passes row. Loop and Slow are LIGHT
        SWITCHES: a pass picked while another is still the subject — the same row again for the
        next level lap, or another corner's row — loops / plays slow as the last one did. Only
        leaving the pass (a seek, a lap pick, compare, the Lap race…) turns them off. Not a reel
        (refused-2026-09 §31): every pass is one deliberate click, and nothing advances by itself."""
        carry = self.pane.pass_clip() is not None
        loop = carry and self.pane.is_looping()
        self._carrying_pass = carry    # Slow survives the old pass ending inside play_clip
        try:
            self.play_clip(start, end)
        finally:
            self._carrying_pass = False
        if loop:
            self.pane.set_loop(True)

    def end_pass(self):
        """The pass stops being the subject (Loop off, Slow's rate back, the toggles hidden), and
        playback goes on as it was: Esc's "back to the whole lap"."""
        self.pane.end_pass()

    def leave_pass(self):
        """Pause, and the pass stops being the subject (Loop off, Slow's rate back): the Lap race
        takes the map, so a paused loop must not wait under it to resume on the next Space."""
        self.pause()
        self.pane.end_pass()

    def toggle_pass_loop(self) -> bool:
        """L: Loop on / off for the pass playing. False (nothing changes) when no pass is."""
        if self.pane.pass_clip() is None:
            return False
        self.loop_btn.toggle()
        return True

    def _on_pass_changed(self, on: bool):
        """The pass became the subject, or stopped being it: the toggles come and go with it, and
        Slow gives the rate back (unless the next pass picked carries it on: play_pass)."""
        if not on and not self._carrying_pass:
            if self._slow_restore is not None:
                self._release_slow(restore=True)
        for b in (self.loop_btn, self.slow_btn):
            b.setVisible(on)
        self._refresh_live_readout()   # the readout's pass line follows the pass at once

    def _on_loop_toggled(self, on: bool):
        if self.pane.is_looping() != on and not self.pane.set_loop(on):
            self._reflect(self.loop_btn, False)   # no pass to loop: the click is refused

    def _on_loop_changed(self, on: bool):
        self._reflect(self.loop_btn, on)
        self.loopChanged.emit(on)
        self._refresh_live_readout()   # ...and its "· looping"

    def _on_slow_toggled(self, on: bool):
        if on:
            self._slow_restore = self._rate
            self.set_playback_rate(SLOW_RATE)
        elif self._slow_restore is not None:
            self._release_slow(restore=True)

    def _release_slow(self, restore: bool):
        """Slow lets go: the rate it replaced comes back (`restore`), or stays the driver's own."""
        rate, self._slow_restore = self._slow_restore, None
        self._reflect(self.slow_btn, False)
        if restore and rate is not None:
            self.set_playback_rate(rate)

    @staticmethod
    def _reflect(btn: ToggleButton, on: bool):
        """Put a toggle's checked state right without it reading as a click."""
        if btn.isChecked() != on:
            btn.blockSignals(True)
            btn.setChecked(on)
            btn.blockSignals(False)
            btn.refresh_glyph()

    def step(self, seconds: float):
        """Step ±`seconds`, clamped to the slider range, through the slider-move seek path (so
        compare-window confinement applies). Not while the handle is held: the pointer owns the
        transport then, and a step would queue a target the handle does not show for the release
        to land (see _on_pane_position)."""
        if self.slider.isSliderDown():
            return
        lo, hi = self._slider_ends()
        t = int((self.pane.current_global_time() + seconds) * 1000) / 1000.0
        self._slider_seek(min(max(t, lo), hi))

    def step_frame(self, frames: int) -> bool:
        """Step `frames` (±1) video frames of pane A's own clip — its media's frame rate, not an
        assumed 30 fps — through the step's distance-locked path: pane A to the frame, pane B to
        pane A's new place on track (`_compare_seek_fanout`), so the Δ badges, seam, readout and
        map marker follow as they do for ←/→. True when a step was sent.

        BOUNDED, NEVER QUEUED: one frame-step seek in flight on pane A (`PlayerPane.step_frames`,
        the frame step's own flag), and a press made while it is still decoding is ignored — so
        holding the key steps as fast as the footage decodes. Each frame-step seek pane A sends is
        fanned out to pane B (`_on_frame_step_sent`).

        IT STOPS, IT DOES NOT WRAP: past the slider's range (the session, or lap A's window in a
        compare) or the end of a corner compare's clip (`set_compare_step_clip`), nothing moves.
        Not while the handle is held, for `step`'s reason."""
        if self.slider.isSliderDown():
            return False
        lo, hi = self._slider_ends()
        clip = (self._compare_step_clip() if self.secondary is not None
                and self._compare_step_clip is not None else None)
        if clip is not None:
            lo, hi = max(lo, clip[0]), min(hi, clip[1])
        return self.pane.step_frames(frames, lo, hi)

    def _on_frame_step_sent(self, t: float) -> None:
        """Pane A sent a frame-step seek: pane B goes to pane A's new place on track, through B's
        drag path."""
        if self.secondary is not None and self._compare_seek_fanout is not None:
            self._compare_seek_fanout(t, dragged=True)

    def set_compare_step_clip(self, fn) -> None:
        """Inject the hook a frame step reads its compare bound from: `fn()` -> pane A's clip
        (start, end) while a compare is at a corner, else None (CompareController.pass_clips)."""
        self._compare_step_clip = fn

    def seek_pane(self, side: int, seconds: float):
        """Seek ONE pane (PRIMARY/SECONDARY) to a global time — used by the distance-locked scrub
        and the picker repoint so each pane parks on its own lap's track position independently."""
        pane = self._pane_for(side)
        if pane is not None:
            pane.seek(seconds)

    def seek_dragged(self, seconds: float, end: float | None = None):
        """A drag's seek on the PRIMARY pane: one in flight, the latest wins (PlayerPane.seek_dragged)."""
        if end is None:
            self.pane.seek_dragged(seconds)
        else:
            self.pane.seek_dragged(seconds, end)

    def seek_pane_dragged(self, side: int, seconds: float):
        """A drag's seek on ONE pane (the distance-locked scrub's pane B) — see seek_dragged."""
        pane = self._pane_for(side)
        if pane is not None:
            pane.seek_dragged(seconds)

    def current_pane_time(self, side: int) -> float:
        """The current global time of one pane (PRIMARY/SECONDARY), for the per-tick badge/g feed."""
        pane = self._pane_for(side)
        return pane.current_global_time() if pane is not None else 0.0

    def _pane_for(self, side: int) -> PlayerPane | None:
        if side == PRIMARY:
            return self.pane
        return self.secondary

    def _cell_for(self, side: int) -> _PaneCell | None:
        """The compare-mode cell wrapper for a side (mirrors _pane_for). None outside compare."""
        return self._cell_a if side == PRIMARY else self._cell_b

    def _panes(self) -> list[PlayerPane]:
        """The live panes: primary always, plus the secondary while in compare mode (for fan-outs
        that treat both identically)."""
        return [p for p in (self.pane, self.secondary) if p is not None]

    def stop_all(self):
        """Fully dispose both panes for a reload (the whole VideoView is replaced after): dispose()
        not stop(), or the FFmpeg decoder + audio device leak — player/audio are plain attrs, not Qt
        children of the discarded widget tree."""
        self._teardown_secondary()
        self.pane.dispose()

    def set_readout(self, text: str):
        self.readout.setText(text)

    def set_lap_ticks(self, boundaries_s: list[float]) -> None:
        """Store the lap-boundary ruler ticks (global seconds) and (re)apply them — re-applied on
        range changes. Shown only in single-video mode (cleared in compare; see _apply_lap_ticks)."""
        self._lap_boundaries_s = list(boundaries_s)
        self._apply_lap_ticks()

    def set_quality_timeline(self, timeline, footage=None) -> None:
        """Feed the scrub bar's GPS-quality strip (`data_quality.QualityTimeline`, or None) and the
        map its hover prints the footage position through (`_QualityStrip.set_timeline`)."""
        self.quality_strip.set_timeline(timeline, footage)

    def set_marks(self, marks: list[dict] | None) -> None:
        """Feed the scrub bar's marks band the merged mark list (`marks.merge`, or None)."""
        self.marks_band.set_marks(marks)

    def _apply_lap_ticks(self) -> None:
        """(Re)push the stored lap boundaries onto the slider as ms ticks — but only in single-video
        mode (the whole-session range). In compare mode the slider is confined to lap A's window, so
        clear the ruler there."""
        if self._panes_mounted() or not getattr(self, "_lap_boundaries_s", None):
            self.slider.set_lap_ticks([])
            self.slider.set_lap_segments([])
        else:
            self.slider.set_lap_ticks([int(round(s * 1000)) for s in self._lap_boundaries_s])
            self.slider.set_lap_segments([(int(round(a * 1000)), int(round(b * 1000)), m, tip)
                                          for a, b, m, tip in getattr(self, "_lap_segments", [])])

    def set_lap_segments(self, segments: list[tuple[float, float, str, str]]) -> None:
        """Every lap as (start s, end s, mark, hover line) on the global clock — the ruler's ★ / ▼
        and its per-lap hover (`_LapRulerSlider.set_lap_segments`). Cleared in compare with the
        ticks."""
        self._lap_segments = list(segments)
        self._apply_lap_ticks()

    # ------------------------------------------------------------- compare toggle / enablement
    def set_compare_enabled(self, enabled: bool):
        """Enable the "Compare videos" toggle only when ≥2 valid laps exist (app drives this).
        When it goes disabled while compare is ON (e.g. a reload to a session with <2 laps), the
        button un-checks, which emits compareToggled(False) so CompareController tears compare down
        (and calls back exit_compare to restore the single-pane layout)."""
        self.compare_btn.setEnabled(bool(enabled))
        if not enabled and self.compare_btn.isChecked():
            self.compare_btn.setChecked(False)  # -> compareToggled(False) -> controller exits

    def _sync_compare_tooltip(self, on: bool):
        """Drive the compare toggle's OFF/ON WORDING to track its checked state. The glyph's accent
        is the ToggleButton's own job now; only the sentence is left here, because it names the
        gesture rather than the state. Wired to `toggled` and re-applied by _set_compare_visual;
        never per tick."""
        self.compare_btn.setToolTip(
            "Comparing two laps' videos side-by-side — click to exit (C)" if on else
            "Compare two laps' videos side-by-side (C) — needs ≥2 valid laps")

    def _set_compare_visual(self, on: bool):
        """Reflect CompareController's compare state onto the button WITHOUT re-emitting compareToggled
        — a live emit would re-enter the controller's on_toggled and run a conflicting second
        enter/exit (the PR#81 re-entrancy that corrupted cross-recording pane B). Called only from the
        layout verbs (set_compare / exit_compare), i.e. when the controller — the single source of
        truth — drives the layout; a genuine user click reaches the controller via the button's own
        live `toggled`. This is the controller→view reflection, not a view-owned flag mirror."""
        if self.compare_btn.isChecked() != on:
            self.compare_btn.blockSignals(True)
            self.compare_btn.setChecked(on)
            self.compare_btn.blockSignals(False)
            # blockSignals suppressed the ToggleButton's own `toggled`-driven repaint, so the glyph
            # is re-applied explicitly here — the reflection path is the one place a checked state
            # changes without the button hearing about it.
            self.compare_btn.refresh_glyph()
        self._sync_compare_tooltip(on)

    # ------------------------------------------------------------- fullscreen-video toggle
    def _sync_fullscreen_tooltip(self):
        """Drive the ⤢ button's tooltip to track video-focus state (the glyph swap + accent is the
        ToggleButton's). While the gesture is unavailable (compare mode) the tooltip says WHY, in
        the same shape as the compare button's own "— needs ≥2 valid laps"."""
        on = self.fullscreen_btn.isChecked()
        if not self.fullscreen_btn.isEnabled():
            tip = "Make the video fill the screen (F) — not while comparing two laps"
        elif on:
            tip = "Exit fullscreen video (F, Esc, or double-click the video)"
        else:
            tip = "Make the video fill the screen (F, or double-click the video)"
        self.fullscreen_btn.setToolTip(tip)

    def _sync_fullscreen_enabled(self):
        """The ⤢ gesture is single-video only (CentralView refuses it while comparing — compare owns
        the two-pane stage). Reflect that as the button's ENABLED state, so a refused click can no
        longer leave the button latched checked: Qt toggles a checkable button before anyone can
        refuse the intent, and the resulting checked tint is pixel-identical to a genuinely-on
        toggle. Also drops any stale checked state on the way in (no re-emit)."""
        available = not self._panes_mounted()
        if self.fullscreen_btn.isEnabled() != available:
            self.fullscreen_btn.setEnabled(available)
        if not available and self.fullscreen_btn.isChecked():
            self.fullscreen_btn.blockSignals(True)
            self.fullscreen_btn.setChecked(False)
            self.fullscreen_btn.blockSignals(False)
            self.fullscreen_btn.refresh_glyph()   # blockSignals suppressed the button's own repaint
        self._sync_fullscreen_tooltip()

    def request_video_focus(self):
        """Ask for the "make the video fill the screen" toggle, THROUGH the ⤢ button — so a
        refused gesture (compare mode disables the button) is a no-op rather than a silently
        ignored state change. Public because the request has three doors now: the button, a
        double-click on the video, and the window's F key / command palette, and the last two must
        not reach past the button's enabled state to get in. Refused, it says why: the disabled
        button's tooltip (`_sync_fullscreen_tooltip`, the one place the reason is written) goes out
        on videoFocusRefused — F and ⌘K did nothing and said nothing while comparing."""
        if self.fullscreen_btn.isEnabled():
            self.fullscreen_btn.click()
        else:
            self.videoFocusRefused.emit(self.fullscreen_btn.toolTip())

    def _on_focus_shortcut(self):
        """F → the ⤢ button's own click (so the disabled state gates the key too)."""
        self.request_video_focus()

    def _on_video_double_clicked(self):
        """Double-click on the video (either pane) = the same intent as ⤢ and F, through the same
        door: refused while comparing, it says why as F does instead of nothing."""
        self.request_video_focus()

    def set_video_focus_visual(self, on: bool):
        """Reflect CentralView's video-focus state onto the ⤢ button WITHOUT re-emitting
        videoFocusRequested (a live emit would re-enter the toggle). Called only by the shell when it
        drives the enter/exit — mirrors _set_compare_visual's controller→view reflection."""
        if self.fullscreen_btn.isChecked() != on:
            self.fullscreen_btn.blockSignals(True)
            self.fullscreen_btn.setChecked(on)
            self.fullscreen_btn.blockSignals(False)
            self.fullscreen_btn.refresh_glyph()   # blockSignals suppressed the button's own repaint
        self._sync_fullscreen_tooltip()
        self._focused = bool(on)
        self._sync_live_readout()

    # ------------------------------------------------------------- live readout (fullscreen video)
    # THE VIDEO FILLING THE SCREEN (F) HIDES EVERY NUMBER: the charts, the map, the hero Δ and the
    # Laps table all go with the grid, and the picture is all that is left (discovery B-workflow
    # candidate 4). So while — and only while — the video fills the screen, the primary pane shows
    # a numbers-only readout over it (PlayerPane.LiveReadout): the lap and its clock, the hero's own
    # Δ and speed, and the pass being played. In the normal layout the panels beside the video
    # already show all of it, so it stays off there. I hides it (and brings it back); the choice
    # lasts the run, like the mute choice.
    _readout_wanted = True

    def live_readout_shown(self) -> bool:
        """True while the readout is meant to be on the video: video focus, the I choice on, and
        one video (compare refuses focus, so this is belt and braces). The central view asks this
        before it formats the lap line — nothing is computed for a readout nobody can see."""
        return (getattr(self, "_focused", False) and VideoView._readout_wanted
                and not self._panes_mounted())

    def toggle_live_readout(self) -> bool:
        """I: the readout off / on (it shows only while the video fills the screen). Returns the
        new choice."""
        VideoView._readout_wanted = not VideoView._readout_wanted
        self._sync_live_readout()
        return VideoView._readout_wanted

    def set_live_delta(self, text: str, colour: str | None):
        """The hero readout's text and Δ colour, as the hero paints them (CentralView._set_diff_text,
        after its level rule): split at the formatters' five-space join into the Δ run and its tail
        (the speed, or "whole lap"). Stored every time (two assignments); pushed only when shown."""
        head, _sep, tail = text.partition("     ")
        self._live_delta = (head, colour, tail.strip())
        if self.live_readout_shown():
            self._push_live_readout()

    def set_live_lap(self, lap: str, dim: bool, pass_line: str = ""):
        """The lap line ("LAP 7   0:23.415" / "No lap"), muted on provisional timing, and the pass
        line during a played pass. Called by the central view only while the readout is shown."""
        self._live_lap = (lap, bool(dim), pass_line)
        self._push_live_readout()

    def _push_live_readout(self):
        lap, dim, pass_line = getattr(self, "_live_lap", ("", False, ""))
        delta, colour, tail = getattr(self, "_live_delta", ("", None, ""))
        self.pane.set_live_readout(ReadoutLines(lap=lap, lap_dim=dim, delta=delta,
                                                delta_colour=colour, tail=tail, pass_=pass_line))

    def _refresh_live_readout(self):
        """Something the readout's lines name changed with no position change (a pass ended while
        paused, Loop flipped): ask the central view for fresh lines now, not on the next move."""
        if self.live_readout_shown():
            self.liveReadoutShown.emit()

    def _sync_live_readout(self):
        """Show or hide the readout to match live_readout_shown(); the central view refills its lap
        line on the next tick (liveReadoutShown asks it for one at once)."""
        on = self.live_readout_shown()
        if on != self.pane.is_live_readout_on():
            self.pane.set_live_readout_visible(on)
            if on:
                self._push_live_readout()
                self.liveReadoutShown.emit()

    def set_compare(self, pane_a: PaneSpec, pane_b: PaneSpec):
        """Enter or re-seed compare mode: swap the single pane for a 2-pane QSplitter. pane_a is the
        existing self.pane (telemetry driver); the SECONDARY is created lazily, muted, video-only.
        pane_b.source None = same recording, else a DIFFERENT recording in pane B (a source change
        rebuilds the secondary); its choices/labels drive pane B's picker (cross-recording locks it
        to the reference). Each pane gets its window + caption + picker; the app seeks each to its
        lap start. Re-calling in compare mode just re-seeds (after a repoint), no splitter rebuild."""
        # The secondary pane's media source: an explicit cross-recording source, else the primary's.
        sec_source = pane_b.source if pane_b.source is not None else self._source
        # ...which is also what pane B's ROLE WORD depends on (§5.6): an explicit source means a
        # genuine cross-recording REFERENCE; None means a second lap of the recording on screen,
        # which is "LAP B".
        cross_recording = pane_b.source is not None
        # If the live secondary opened on a DIFFERENT source (same-recording ↔ cross-recording, or
        # a primary reload), tear it (and its splitter cell) down so it is rebuilt on the new
        # footage below. `_teardown_secondary` only drops the pane; drop the stale _cell_b too.
        if self.secondary is not None and self._secondary_source is not sec_source:
            self._teardown_secondary()
            if self._cell_b is not None and self._splitter is not None:
                self._cell_b.setParent(None)
                self._cell_b.deleteLater()
                self._cell_b = None
        # Lazily create the secondary pane on first entry (or after a source-change teardown).
        if self.secondary is None:
            self.secondary = PlayerPane(sec_source)
            self._secondary_source = sec_source
            self.secondary.set_muted(True)  # secondary audio ALWAYS muted (telemetry tool)
            # A double-click on pane B is the ⤢ intent too: refused while comparing, said why.
            self.secondary.videoDoubleClicked.connect(self._on_video_double_clicked)
            self.secondary.unopenedChanged.connect(
                lambda text: self.videoUnopened.emit(SECONDARY, text))
            # IMPORTANT: do NOT connect the secondary's positionChanged to _on_pane_position —
            # it must NEVER reach the app's telemetry sync. It is video-only.
            # Seed the fresh secondary with the ACTIVE g-meter visibility so toggling the g-meter
            # ON *then* entering compare shows the overlay on BOTH panes (the secondary missed the
            # earlier set_gmeter_visible). The axis provenance no longer needs seeding — the dial
            # does not carry it; it is on the shared toggle's tooltip (see set_gmeter_source).
            self.secondary.set_gmeter_visible(self._gmeter_visible)
            # ...and with the ACTIVE playback rate, for the same reason and with a sharper failure:
            # entering compare while reviewing at 0.25x would otherwise put lap B on screen at 1x,
            # so the two videos would drift apart by a factor of four with nothing on screen
            # saying so (the picker shows one number for both panes).
            self.secondary.set_playback_rate(self._rate)
            # Wire the secondary's playback state so the transport glyph reflects BOTH panes (they
            # auto-pause at different lap ends; the glyph must not lie — see _on_state).
            self.secondary.playbackStateChanged.connect(self._on_state)
            # ...and its footage's shape, which can differ from pane A's in a cross-recording
            # compare: the orientation is weighed on the smaller of the two pictures.
            sink_of = getattr(self.secondary.video, "videoSink", None)
            sink = sink_of() if sink_of is not None else None
            if sink is not None and hasattr(sink, "videoSizeChanged"):
                sink.videoSizeChanged.connect(self._on_video_size_changed)
        # The secondary's cell wrapper: (re)created here when missing — either first entry (with the
        # splitter below) or after a source-change rebuilt the secondary while the splitter lives.
        if self._cell_b is None and self._splitter is not None:
            self._cell_b = _PaneCell(self.secondary, SECONDARY, self._speed_unit)
            self._cell_b.repointRequested.connect(
                lambda lid: self.paneRepointRequested.emit(SECONDARY, lid))
            self._splitter.insertWidget(SECONDARY, self._cell_b)
            self._apply_cell_policies()
            self._equalize_panes()
            self._cell_b.show()
        if self._splitter is None:
            self._cell_a = _PaneCell(self.pane, PRIMARY, self._speed_unit)
            self._cell_b = _PaneCell(self.secondary, SECONDARY, self._speed_unit)
            self._cell_a.repointRequested.connect(
                lambda lid: self.paneRepointRequested.emit(PRIMARY, lid))
            self._cell_b.repointRequested.connect(
                lambda lid: self.paneRepointRequested.emit(SECONDARY, lid))
            self._splitter = QSplitter(Qt.Horizontal)
            self._splitter.addWidget(self._cell_a)
            self._splitter.addWidget(self._cell_b)
            # Real drag handle, no collapse, opaque resize. Ignored/Expanding cells stop the
            # QVideoWidget aspect hint pinning the split; 1:1 stretch keeps 50/50. The width is the
            # TOKEN, not the literal 8 it duplicated — the QSS draws this handle's grip from
            # theme.SPLITTER_HANDLE_PX, so a literal here is a second copy of one number.
            self._splitter.setHandleWidth(theme.SPLITTER_HANDLE_PX)
            # setChildrenCollapsible(False) is kept for what it does say — no double-click collapse
            # — but it does NOT carry the floor on its own here; `_clamp_panes` does. See there.
            self._splitter.setChildrenCollapsible(False)
            self._splitter.setOpaqueResize(True)
            self._apply_cell_policies()
            self._splitter.setStretchFactor(0, 1)
            self._splitter.setStretchFactor(1, 1)
            self._equalize_panes()
            # also re-pin overlays on handle drag (belt-and-braces; the native surface may not emit a Move).
            self._splitter.splitterMoved.connect(self._on_splitter_moved)
            # ...and keep an even split even when the STAGE resizes — see eventFilter for why the
            # hook is the splitter's own resize and not this view's.
            self._splitter.installEventFilter(self)

        # Swap the stage layout to the splitter (the primary pane re-parents into _cell_a). Guarded on
        # the DERIVED mounted state so a re-seed (already two-pane) doesn't re-swap.
        entering = not self._panes_mounted()
        if entering:
            self._stage_lay.removeWidget(self.pane)
            self._stage_lay.addWidget(self._splitter, 1)
            self._stage_lay.addWidget(self.seam)   # the live Δ, on the seam under both panes
            self.seam.set_delta("Δ —", None)        # a new compare starts with no stale number
            self.seam.show()
            self.secondary.show()
            self._splitter.show()
            # A new compare chooses its orientation outright, below (no hysteresis: nothing is on
            # screen yet to flip), and starts even.
            self._orientation = None
            self._user_split = None
        # equalize now and again next event-loop turn (setSizes needs a real width — see _equalize_panes)
        self._equalize_panes()
        QTimer.singleShot(0, self._equalize_panes)
        # Reflect the controller's compare-ON state onto the button (no re-emit; see _set_compare_visual).
        self._set_compare_visual(True)
        # The panel now holds TWO videos where it held one, its scrub bar spans a lap instead of the
        # session and its lap ruler is empty — say so in the identity row. On the TRANSITION only:
        # a re-seed after a picker repoint is not a mode change.
        if entering:
            self.compareModeChanged.emit(True)

        # Seed each pane's window + caption + picker from its spec (the app seeks the panes to their starts).
        self.pane.set_lap_window(*pane_a.window)
        self.secondary.set_lap_window(*pane_b.window)
        # Pane B's role word depends on WHAT is in it (§5.6), and it is set BEFORE the captions
        # because the caption tooltip is composed as "<role> — <lap text>" — and before
        # `_fit_strips` below, so the strip budget measures the word it will actually paint.
        self._cell_b.set_role_cross_recording(cross_recording)
        self._cell_a.set_caption(pane_a.caption)
        self._cell_b.set_caption(pane_b.caption)
        self._cell_a.set_lap_choices(pane_a.choices, pane_a.lap_id, pane_a.choice_labels)
        self._cell_b.set_lap_choices(pane_b.choices, pane_b.lap_id, pane_b.choice_labels)
        self._fit_strips()   # the picker contents just changed -> re-pick ONE form for both panes
        # Side by side or stacked, whichever shows the larger picture in this panel, measured with
        # the strips' real content (hence after the pickers are filled).
        self._choose_orientation()
        # Confine the global scrub slider to lap A's window so a drag can't escape the lap.
        self._set_slider_window(pane_a.window)
        self._apply_lap_ticks()  # confined to one lap now -> the whole-session lap ruler is cleared
        self._sync_fullscreen_enabled()  # the ⤢ gesture is refused while comparing — say so

    def set_seam_pair(self, caption: str, tip: str):
        """Name the pair the seam Δ measures (CompareController, once per pair change)."""
        self.seam.set_pair(caption, tip)

    def set_seam_shown(self, shown: bool):
        """Show or hide the seam inside the two-pane stage (CompareController, per pair change):
        hidden while a cross compare's pane B plays a lap off the Δ baseline. Stacked, the seam's
        31 px are part of pane A's cell, so showing or hiding it re-splits the panes (even, or the
        user's own split) to keep the two pictures matched, and the orientation is re-weighed with
        the seam's true height."""
        visible = bool(shown) and self._panes_mounted()
        if self.seam.isHidden() == visible:
            self.seam.setVisible(visible)
            if self._panes_mounted():
                self._choose_orientation()
                self._resplit()

    def set_seam_delta(self, text: str, colour: str | None):
        """The seam's live Δ (CompareController.tick); re-set only when the string changes."""
        self.seam.set_delta(text, colour)

    def reseed_pane(self, side: int, spec: PaneSpec):
        """Repoint ONE pane (after its lap picker was used) from its new `PaneSpec`: update its lap
        window + caption + keep the picker selection in sync. The app re-seeks this pane to its new
        lap start and refreshes the chart overlay + Δ badge. Used so a repoint never disturbs the
        other pane. F8b: takes the same per-side `PaneSpec` as `set_compare` (only the side's lap/
        window/caption/picker change — never the media source, which a repoint keeps)."""
        pane = self._pane_for(side)
        cell = self._cell_for(side)
        if pane is None or cell is None:
            return
        pane.set_lap_window(*spec.window)
        cell.set_caption(spec.caption)
        cell.set_lap_choices(spec.choices, spec.lap_id, spec.choice_labels)
        self._fit_strips()   # a new widest item can change which strip form both panes take
        # A PRIMARY repoint changes lap A's window — re-confine the global scrub to the new window
        # so the slider keeps tracking the (telemetry-driving) primary pane within its lap.
        if side == PRIMARY:
            self._set_slider_window(spec.window)

    def exit_compare(self):
        """Leave compare mode: tear the secondary pane down (stop + deleteLater player+audio,
        .close() overlay) and restore the single-pane stage at the PRIMARY's current position.
        The primary pane keeps decoding the whole session again (its lap window is cleared)."""
        if not self._panes_mounted():
            return
        # Reflect the controller's compare-OFF state onto the button (no re-emit; see _set_compare_visual).
        self._set_compare_visual(False)
        self.pane.cancel_frame_step()   # frames still to go were steps OF THE PAIR: not after it
        # Restore the single-pane stage: pull the primary pane out of its cell, drop the splitter.
        self._stage_lay.removeWidget(self._splitter)
        self._stage_lay.removeWidget(self.seam)
        if self._cell_a is not None:
            # Stacked, the seam lives in pane A's cell, which is deleted below: take it back to the
            # stage first, or it would be deleted with its parent.
            self._cell_a.release_seam(self.seam)
            self.seam.setParent(self._stage)
        self.seam.hide()
        self._orientation = None
        self._user_split = None
        # Reparent the primary pane back into the stage (out of _cell_a) BEFORE deleting the cells.
        self._stage_lay.addWidget(self.pane, 1)
        self.pane.show()
        self.pane.clear_lap_window()  # whole session again — normal mode, behaviour unchanged
        # Drop the slider's lap-A confinement and restore the whole-session range. D6: use the
        # reconciled video/GPMF max (not the GPMF total alone) so the handle still spans the whole
        # playable video after leaving compare.
        self._lap_window = None
        full_ms = self._whole_session_max_ms()
        if full_ms > 0:
            self.slider.setRange(0, full_ms)
        self.slider.set_span_note("")    # the whole session again, which needs no saying
        self._apply_lap_ticks()  # whole-session range again -> restore the lap ruler
        self._teardown_secondary()
        # Drop the cell wrappers + splitter (the primary pane has been reparented out of _cell_a).
        for w in (self._cell_a, self._cell_b, self._splitter):
            if w is not None:
                w.setParent(None)
                w.deleteLater()
        self._cell_a = self._cell_b = self._splitter = None
        self._sync_fullscreen_enabled()  # single video again -> the ⤢ gesture is back
        self.compareModeChanged.emit(False)  # drop the identity row's COMPARING chip

    def _teardown_secondary(self):
        """STOP + close the secondary pane's overlay and schedule the pane (its player+audio) for
        deletion, so no decoder or detached top-level overlay window leaks. No-op if there is no
        secondary. Leaves self.secondary None so the next enter-compare creates a fresh one."""
        sec = self.secondary
        self.secondary = None
        self._secondary_source = None  # the next (re)create re-records the source it opens on
        if sec is None:
            return
        self.videoUnopened.emit(SECONDARY, "")   # whatever lap B said about its file is moot now
        sec.dispose()         # stop decoder + detach sinks + deleteLater player/audio/overlay
        sec.setParent(None)
        sec.deleteLater()     # schedule the pane widget itself for deletion on the event loop

    def compare_pickers(self) -> tuple[QComboBox | None, QComboBox | None]:
        """The two compare lap pickers, or (None, None) outside compare — so the shell can put them
        in the tab chain right after the video panel's own ⛶ instead of wherever Qt appended them.
        The cells are built LAZILY and Qt adds a new child at the END of the top-level focus chain,
        which made these the LAST two of seventeen tab stops in the window: sixteen presses to reach
        a control 40 px below where the user started."""
        if self._cell_a is None or self._cell_b is None:
            return None, None
        return self._cell_a.picker, self._cell_b.picker

    def _fit_strips(self) -> None:
        """Choose ONE strip form and apply it to BOTH panes, from whichever needs more room.

        Per-cell fitting is exactly how the two panes came to disagree: the form depends on the role
        word's width (`THIS LAP` 50 px against `REFERENCE` 64) and on each picker's own widest item
        (166 against 150), so at some widths pane A sat on one row while pane B sat on two — two
        side-by-side videos starting at different y, in a UI whose entire job is that they line up.
        Decided here, from data that does not depend on the current form (font metrics and content
        size hints), so it converges in one pass and cannot oscillate."""
        cells = [c for c in (self._cell_a, self._cell_b) if c is not None]
        if len(cells) < 2:
            return
        two_row = any(c.width() < c.strip_need() for c in cells)
        for c in cells:
            c.apply_strip_form(two_row)
        # ...and ONE picker width for both, for the same reason. Each picker used to floor on its
        # OWN widest item, so pane A (which lists the ★ best lap) stood 166 px against pane B's 150
        # — a 16 px difference between two controls that are the same control on either side of a
        # comparison, and 164 px in cross-recording compare. The pair takes the wider content need,
        # capped by the tighter pane's room.
        want = min(max(c.picker.sizeHint().width() for c in cells),
                   min(c.picker_room() for c in cells))
        for c in cells:
            c.set_picker_width(want)
        self._floor_pictures()

    def _floor_pictures(self) -> None:
        """Keep a real picture in each pane however short the panel gets: the splitter's minimum
        height is a pane's tallest strip plus `compare_layout.MIN_PICTURE_H`.

        Without it the cells (Ignored / Expanding around a QVideoWidget whose minimum is 0) gave
        the video panel a minimum of its chrome alone, so the left column's vertical splitter could
        leave the strips and the seam on screen with 0 px of picture between them. ONE number for
        both orientations, the side-by-side need: stacked is only chosen when each picture clears
        the floor (`compare_layout.choose`), and its own minimum (no seam in the stage, the cells
        Ignored along the split) is no larger, so the orientation never moves the window's
        minimum. The floor itself is sized to leave that minimum where it was (MIN_PICTURE_H)."""
        cells = [c for c in (self._cell_a, self._cell_b) if c is not None]
        if self._splitter is None or not cells:
            return
        floor = max(c.strip.height_for(True) for c in cells) + compare_layout.MIN_PICTURE_H
        if self._splitter.minimumHeight() != floor:
            self._splitter.setMinimumHeight(floor)

    # ------------------------------------------------------------- compare orientation
    def compare_chrome(self) -> compare_layout.Chrome | None:
        """What the two-pane stage spends besides the pictures, measured off the live widgets —
        the input `compare_layout.choose` weighs the two orientations with. None outside a compare."""
        cells = [c for c in (self._cell_a, self._cell_b) if c is not None]
        if self._splitter is None or len(cells) < 2:
            return None
        return compare_layout.Chrome(
            handle=self._splitter.handleWidth(),
            inset=theme.SPACE_XS,                       # _PaneCell's video_row margins
            # The seam's declared (fixed) height and the stage's gap above it — both 0 while the
            # controller hides it: a hidden widget takes no room, and its layout gap goes with it.
            seam_h=0 if self.seam.isHidden() else self.seam.minimumHeight(),
            seam_gap=0 if self.seam.isHidden() else max(self._stage_lay.spacing(), 0),
            strip_one_h=max(c.strip.height_for(False) for c in cells),
            strip_two_h=max(c.strip.height_for(True) for c in cells),
            strip_need=max(c.strip_need() for c in cells))

    def video_aspect(self, side: int = PRIMARY) -> float | None:
        """A pane's footage width / height, once its first frame has told the video sink; None
        before that, for a pane that does not exist, and on the inert media stand-in (the choice
        then gives pane B pane A's shape, and pane A 16:9)."""
        pane = self._pane_for(side)
        sink_of = getattr(pane.video, "videoSink", None) if pane is not None else None
        size = sink_of().videoSize() if sink_of is not None else None
        if size is None or size.width() <= 0 or size.height() <= 0:
            return None
        return size.width() / size.height()

    def compare_orientation(self) -> str | None:
        """compare_layout.SIDE_BY_SIDE or STACKED while comparing, None otherwise."""
        return self._orientation if self._panes_mounted() else None

    def _on_video_size_changed(self) -> None:
        self._choose_orientation()   # the footage's real shape replaces the 16:9 assumption

    def _choose_orientation(self) -> None:
        """Lay the panes out the way that shows the larger picture in the stage's current
        rectangle, with compare_layout's hysteresis against the orientation already on screen."""
        chrome = self.compare_chrome()
        if chrome is None or not self._panes_mounted():
            return
        choice = compare_layout.choose(self._stage.width(), self._stage.height(),
                                       self.video_aspect(PRIMARY), chrome,
                                       current=self._orientation,
                                       aspect_b=self.video_aspect(SECONDARY))
        self._set_orientation(choice.orientation)

    def _set_orientation(self, orientation: str) -> None:
        """Apply `orientation` to the splitter, the cells' size policies and the seam's place.
        Idempotent against the LIVE widgets (the splitter's orientation, where the seam is), so a
        resize storm re-parents nothing."""
        self._orientation = orientation
        stacked = orientation == compare_layout.STACKED
        want = Qt.Vertical if stacked else Qt.Horizontal
        sp = self._splitter
        if sp is None or self._cell_a is None:
            return
        moved = False
        if sp.orientation() != want:
            sp.setOrientation(want)
            self._apply_cell_policies()
            moved = True
        # The seam: under both panes side by side; between the two pictures stacked (pane A's cell,
        # under its video). Its visibility is the controller's (set_seam_shown), kept across the move.
        in_cell = self._seam_in_cell()
        if stacked != in_cell:
            shown = not self.seam.isHidden()
            if stacked:
                self._stage_lay.removeWidget(self.seam)
                self._cell_a.hold_seam(self.seam)
            else:
                self._cell_a.release_seam(self.seam)
                self._stage_lay.addWidget(self.seam)
            self.seam.setVisible(shown)
            moved = True
        if moved:
            # A flip keeps the split the user chose (his share of the two pictures, in the new
            # direction), or even if he never dragged — now, and again once the layout has given
            # the splitter its geometry in the new direction, as on entry.
            self._resplit()
            QTimer.singleShot(0, self._resplit)
            for pane in self._panes():
                pane.sync_gmeter()

    def _seam_in_cell(self) -> bool:
        return self._cell_a is not None and self._cell_a._lay.indexOf(self.seam) != -1

    def _apply_cell_policies(self) -> None:
        """Ignored ALONG the split, Expanding across it: Ignored stops the native QVideoWidget's
        aspect hint pinning the split (see _clamp_panes), in whichever direction the split runs."""
        stacked = self._splitter is not None and self._splitter.orientation() == Qt.Vertical
        for cell in (self._cell_a, self._cell_b):
            if cell is not None:
                if stacked:
                    cell.setSizePolicy(QSizePolicy.Expanding, QSizePolicy.Ignored)
                else:
                    cell.setSizePolicy(QSizePolicy.Ignored, QSizePolicy.Expanding)

    def _along(self) -> int:
        """The splitter's length along its split: its width side by side, its height stacked."""
        sp = self._splitter
        return sp.height() if sp.orientation() == Qt.Vertical else sp.width()

    def _cell_extra(self) -> int:
        """What pane A's cell holds along the split besides strip and picture: the seam, stacked
        (it sits in that cell), so an even split gives pane A's CELL that much more."""
        return (self.seam.minimumHeight()
                if self._seam_in_cell() and not self.seam.isHidden() else 0)

    def resizeEvent(self, ev):
        super().resizeEvent(ev)
        self._fit_strips()   # the cells' width changed with the panel's

    def eventFilter(self, obj, event):
        """An EVEN split stays even across a resize.

        `_equalize_panes` ran only on ENTRY, so from then on Qt redistributed the stage's width
        delta by its own rules and the two panes drifted: swept at 1 px from the window's own 973
        minimum to 1500, 30 of 528 widths left the panes 2 px apart rather than the 1 px that is
        unavoidable arithmetic (two integers cannot sum to an odd number and be equal).

        THE HOOK IS THE SPLITTER'S OWN RESIZE, not this view's. `VideoView.resizeEvent` runs before
        the layout has given the splitter its new width, so equalizing there divides the OLD width
        and Qt then redistributes the difference — measured, doing it there turned 30 bad widths
        into 264 of 528. Here the splitter already has its new geometry.

        Gated on the panes CURRENTLY being even, so a deliberate drag to 30/70 survives every later
        resize (measured: 0.299 / 0.301 / 0.300 / 0.301 across 1000-1500 px). Re-equalizing
        unconditionally would throw the user's own split away, which is a worse defect than the
        pixel it fixes."""
        if obj is self._splitter and event.type() == QEvent.Resize and self._panes_even():
            self._equalize_panes()
        elif obj is self._stage and event.type() == QEvent.Resize:
            # The STAGE's new rectangle (not this view's: see above) decides side by side or
            # stacked; a no-op outside a compare.
            self._choose_orientation()
        return super().eventFilter(obj, event)

    def _panes_even(self) -> bool:
        """Are the two panes still on the 50/50 split the stage opens at (within the odd pixel)?
        The question `eventFilter` asks before re-imposing it. Stacked, "even" is the two PICTURES'
        split: pane A's cell also holds the seam (`_cell_extra`)."""
        if self._splitter is None or self._splitter.count() < 2:
            return False
        sizes = self._splitter.sizes()
        return len(sizes) == 2 and abs(sizes[0] - self._cell_extra() - sizes[1]) <= 1

    def _clamp_panes(self) -> None:
        """Keep a dragged pane at or above its own minimum — the floor `setChildrenCollapsible`
        cannot carry here.

        `setChildrenCollapsible(False)` refuses to collapse a child below its MINIMUM SIZE, and the
        cells are `QSizePolicy.Ignored` (deliberately: it is what stops the native QVideoWidget's
        aspect hint pinning the split). `qSmartMinSize` reads Ignored as "this widget has no width
        opinion" and returns 0 before it consults anything else, so the promise was vacuous and one
        real handle drag put a pane at 0 px — measured [253, 254] -> [507, 0] at 1440x900 — with no
        window resize, maximize, restore or repoint bringing it back.

        A CLAMP rather than `setMinimumWidth` on the cells, because a minimum propagates: pinning
        the cells at a 199 px floor raised the video panel's minimum width from 312 to 406 and the
        central widget's from 873 to 967, spent for a floor the user only meets at the very end of
        a drag. The clamp costs the layout nothing — measured, the panel's minimum is the same 312
        comparing as it is with one video — and cannot make a window un-resizable.

        The floor is each cell's `floor_width` — the width at which its identity bar stops being
        able to name the pane — and NOT its `minimumSizeHint`, which is a function of the cell's
        current width and therefore ratchets under a drag (measured: a pane walked down to 63 px
        against a 187 px hint). It yields when the whole stage cannot afford both floors (the panes
        then just split what there is), so this can never demand width that does not exist.

        STACKED, the drag runs along the height, and each cell's floor is its strip plus
        `compare_layout.MIN_PICTURE_H` of picture (plus the seam, in pane A's cell)."""
        sp = self._splitter
        if sp is None or sp.count() < 2 or self._cell_a is None or self._cell_b is None:
            return
        sizes = sp.sizes()
        if len(sizes) != 2:
            return
        total = sizes[0] + sizes[1]
        if sp.orientation() == Qt.Vertical:
            lo = (self._cell_a.strip.height() + compare_layout.MIN_PICTURE_H
                  + self._cell_extra())
            hi = self._cell_b.strip.height() + compare_layout.MIN_PICTURE_H
        else:
            lo = max(self._cell_a.floor_width(), 0)
            hi = max(self._cell_b.floor_width(), 0)
        a = total // 2 if lo + hi > total else min(max(sizes[0], lo), total - hi)
        if [a, total - a] != sizes:
            sp.setSizes([a, total - a])   # setSizes does not re-emit splitterMoved: no recursion

    def _equalize_panes(self):
        """Split the two panes 50/50 from the splitter's live width (falls back to a [1000,1000]
        ratio before any width is known).

        THE ODD PIXEL IS ARITHMETIC, NOT A CHOICE: two integer widths cannot sum to an odd number
        and be equal, so at a splitter width where `w - handle` is odd one pane is 1 px wider than
        the other. Measured, that is the whole of the panes' geometric asymmetry — the 16 px the
        two PICKERS used to differ by was not arithmetic at all (each floored on its own widest
        item) and is fixed at its source, in _PaneCell.

        Along the split: the width side by side, the height stacked — where pane A's cell also
        holds the seam, so the even split is of what is left, and the two pictures match."""
        if self._splitter is None or self._splitter.count() < 2:
            return
        w = self._along()
        if w > 0:
            handle = self._splitter.handleWidth()
            extra = self._cell_extra()
            half = max((w - handle - extra) // 2, 1)
            self._splitter.setSizes([half + extra, w - handle - extra - half])
            self._fit_strips()
        else:
            self._splitter.setSizes([1000, 1000])

    def _picture_share(self) -> float | None:
        """Pane A's share of the two pictures' length along the split (0.5 = even), or None."""
        if self._splitter is None or self._splitter.count() < 2:
            return None
        sizes = self._splitter.sizes()
        if len(sizes) != 2:
            return None
        extra = self._cell_extra()
        avail = sizes[0] + sizes[1] - extra
        return (sizes[0] - extra) / avail if avail > 0 else None

    def _resplit(self) -> None:
        """Split the panes the way the user last left them (`_user_split`), or evenly."""
        if self._user_split is None:
            self._equalize_panes()
            return
        sp = self._splitter
        if sp is None or sp.count() < 2:
            return
        along = self._along()
        if along <= 0:
            return
        extra = self._cell_extra()
        avail = along - sp.handleWidth() - extra
        a = round(avail * self._user_split)
        sp.setSizes([a + extra, avail - a])
        self._clamp_panes()
        self._fit_strips()

    def _on_splitter_moved(self, _pos: int, _index: int):
        """Re-pin BOTH g-meter overlays after a splitter-handle drag (each pane re-pins its own
        overlay to its video corner; cheap no-op when an overlay is hidden), and re-fit the strips
        for the cells' new widths. Records the user's split (`_user_split`), or forgets it when he
        drags back to even."""
        self._clamp_panes()   # first: the strips below fit to whatever width survives the clamp
        self._user_split = None if self._panes_even() else self._picture_share()
        for pane in self._panes():
            pane.sync_gmeter()
        self._fit_strips()

    # ------------------------------------------------------------- playback rate (slow motion)
    def playback_rate(self) -> float:
        """The rate BOTH panes are playing at (1.0 = real time)."""
        return self._rate

    def set_playback_rate(self, rate: float):
        """Set the playback rate on every live pane and reflect it on the picker.

        FANS OUT, unconditionally, over `_panes()` — the same shape play/pause take. In compare
        mode the two panes are two decoders playing two laps against each other; a rate applied to
        one of them turns the comparison into a lie that still looks like a comparison, and the
        `_reset_pair_to_start` realign would not correct it (both panes would still be at their
        own lap starts, just running at different speeds from there). `_rate` is what a lazily
        created secondary is born at — see set_compare."""
        rate = nearest_rate(rate)
        self._rate = rate
        for pane in self._panes():
            pane.set_playback_rate(rate)
        index = PLAYBACK_RATES.index(rate)
        if self.rate_combo.currentIndex() != index:
            # reflection, not a user pick: blocked so it cannot re-enter _on_rate_picked
            self.rate_combo.blockSignals(True)
            self.rate_combo.setCurrentIndex(index)
            self.rate_combo.blockSignals(False)

    def step_playback_rate(self, direction: int):
        """Move ONE rung down (-1, slower) or up (+1, faster) the declared ladder, clamped at both
        ends — the [ / ] keys' path, and the palette's. Clamped rather than wrapping: a key held at
        the bottom of the ladder must not jump the video to 2x."""
        i = PLAYBACK_RATES.index(self._rate) + int(direction)
        if self._slow_restore is not None:
            self._release_slow(restore=False)   # [ / ] while Slow is on: the rate is his now
        self.set_playback_rate(PLAYBACK_RATES[min(max(i, 0), len(PLAYBACK_RATES) - 1)])

    def _on_rate_picked(self, index: int):
        """The picker was used (a genuine user pick) — apply that rung to the panes."""
        if self._slow_restore is not None:
            self._release_slow(restore=False)   # a pick on the speed menu: the rate is his now
        if 0 <= index < len(PLAYBACK_RATES):
            self.set_playback_rate(PLAYBACK_RATES[index])

    # ------------------------------------------------------------- audio (mute)
    def toggle_mute(self):
        """F4: flip the PRIMARY audio mute state and update the button icon/tooltip. The secondary
        pane stays ALWAYS muted (a telemetry tool — never two audio streams at once). The choice
        carries to the next recording opened in this run (see _audio_on).

        A chapter with no sound track refuses (the button is disabled and says so, and M puts that
        on the status line): un-muting there played nothing, and it would have overwritten the
        choice the user made on a recording that has sound."""
        if self.pane.has_sound() is False:
            return
        muted = not self.pane.is_muted()
        self.pane.set_muted(muted)
        VideoView._audio_on = not muted
        # Secondary is always muted; never unmute it.
        if self.secondary is not None:
            self.secondary.set_muted(True)
        self._sync_mute_button()

    def _on_sound_changed(self, _has) -> None:
        self._sync_mute_button()

    def _sync_mute_button(self):
        """The mute button's glyph + tooltip, from the PRIMARY pane's actual state — and, when the
        chapter on screen has no sound track (`PlayerPane.has_sound`, known once its file loads),
        disabled, muted-looking, and saying so. A chapter whose file would not open is the same
        case and says the same sentence: the status line already says "Couldn't open <file>, so
        this chapter has no video", and in that same sense it has no sound — nothing of it plays.
        Re-decided on every load and failed open (`soundChanged`), so a
        chapter with sound gives the control back in the state the user left it; the pane's own
        mute state and `_audio_on` are never touched here. Only the PRIMARY: a compare's pane B is
        always muted and has no control of its own."""
        if self.pane.has_sound() is False:
            self.mute_btn.setEnabled(False)
            self.mute_btn.setIcon(theme.icon("ph.speaker-simple-x"))
            several = len(getattr(self._source, "chapters", ()) or ()) > 1
            self.mute_btn.setToolTip(f"This {'chapter' if several else 'recording'} has no sound")
            return
        self.mute_btn.setEnabled(True)
        muted = self.pane.is_muted()
        self.mute_btn.setIcon(theme.icon("ph.speaker-simple-x" if muted
                                         else "ph.speaker-simple-high"))
        self.mute_btn.setToolTip("Audio muted — click to unmute (M)" if muted
                                 else "Audio on — click to mute (M)")

    # ------------------------------------------------------------- g-meter overlay (drives pane)
    # `_on_gmeter_toggled` (recolour the glyph to the accent while the overlay is on) is gone: that
    # is what a ToggleButton IS, and it was one of the seven copies of it.
    def set_gmeter_visible(self, on: bool):
        """Show/hide the friction-circle g-meter overlay (the toggle button). Applies PER-PANE:
        both panes' overlays toggle together (each defaults off); the secondary's stays muted.
        The visible state is remembered so a LAZILY-created secondary (entering compare AFTER the
        toggle was switched on) is seeded with it on creation (see set_compare)."""
        self._gmeter_visible = bool(on)
        for pane in self._panes():
            pane.set_gmeter_visible(on)

    def is_gmeter_visible(self) -> bool:
        """True if the g-meter overlay is currently shown (the toggle is on). Lets the app SKIP the
        per-tick g_at_time lookup entirely when nothing consumes it (the overlay is off by default)."""
        return self._gmeter_visible

    def set_g(self, g, settle: bool = False):
        """Feed the current g to the PRIMARY pane's overlay (None blanks the dot). A no-op when the
        overlay is hidden, so the app can call it every tick. The SECONDARY pane's g is fed
        separately by the app (set_pane_g) from its own lap position in compare mode. `settle`:
        see `DialFilter.set_g`."""
        self.pane.set_g(g, settle)

    def set_pane_g(self, side: int, g, settle: bool = False):
        """Feed one pane's g overlay (compare mode: the app feeds the secondary its own-lap g)."""
        pane = self._pane_for(side)
        if pane is not None:
            pane.set_g(g, settle)

    def set_gmeter_source(self, source: str, long_source: str | None = None,
                          refusal: str | None = None):
        """State the dial's g provenance — on the TOGGLE'S TOOLTIP, which is where it lives now.

        It used to be a 6.5 px tag burned onto the dial's own face, one of eleven text items in a
        120x140 card (review §6.5). The dial does not carry it any more, so this no longer reaches
        into the panes at all: the fact is about the RECORDING, one per window, and a tooltip can
        say it in a sentence where the face could only whisper an abbreviation. The overlay itself
        cannot host a tooltip — it is `WA_TransparentForMouseEvents`, so a pointer never enters it.

        `source` is the lateral-axis id ("accl"/"gps"), `long_source` the longitudinal one (the GPS
        speed-derivative on the usual meter); `source_sentence` composes the felt-force convention
        and the mixed provenance from the pair. `refusal` is why the recording's accelerometer was
        refused (`gmeter.AxisCheck.refusal`), or None — a refused IMU and an absent one are
        different reasons for the same GPS meter. `central_view` calls this before it disables the
        button on a recording with no g at all, so its own tooltip wins there."""
        self.gmeter_btn.setToolTip(
            f"{_GMETER_TOOLTIP}\n"
            f"{gmeter_overlay.source_sentence(source, long_source, refusal)}")

    def set_gmeter_lap(self, lap_id):
        """Tell the PRIMARY overlay which lap is being driven (per-lap max-G envelope scope). In
        compare mode the panes' lap scope is fixed for the session, so the app pins each pane's
        lap via set_pane_gmeter_lap once on enter/repoint rather than per tick."""
        self.pane.set_gmeter_lap(lap_id)

    def set_pane_gmeter_lap(self, side: int, lap_id):
        pane = self._pane_for(side)
        if pane is not None:
            pane.set_gmeter_lap(lap_id)

    def set_pane_badge(self, side: int, text: str, colour: str | None):
        """Set a pane's "Δ vs other" badge (compare mode, app-driven per tick)."""
        cell = self._cell_for(side)
        if cell is not None:
            cell.set_badge(text, colour)

    def set_pane_speed(self, side: int, text: str):
        """Set a pane's speed reading beside its Δ badge (compare mode, app-driven per tick)."""
        cell = self._cell_for(side)
        if cell is not None:
            cell.set_speed(text)

    def set_speed_unit(self, unit: str | None):
        """The display unit the compare strips reserve their speed width in. Live: the cells re-
        reserve and both strips re-fit, since the reserved width is part of their budget."""
        self._speed_unit = unit
        cells = [c for c in (self._cell_a, self._cell_b) if c is not None]
        for c in cells:
            c.set_speed_unit(unit)
        if cells:
            self._fit_strips()

    # ------------------------------------------------------------- pane <-> shell wiring
    def _on_pane_position(self, global_s: float):
        """The PRIMARY pane advanced (global seconds): track the slider and forward the position to
        the app for the telemetry sync. ONLY the primary pane is connected here — the secondary's
        positionChanged is never wired, so it can never drive the map/cursor/readout.

        A HELD handle belongs to the pointer, so the playhead leaves it alone until the release (QA
        2026-09-26 round 3, JOURNEY-2). setValue moves the handle as well as the value, and a drag's
        playhead runs behind the pointer: one seek in flight, the newest target held behind it
        (PlayerPane.seek_dragged). A report after the last move left the handle on the lagging
        playhead, up to 102 s from the pointer, and the release then landed, rightly, at the
        pointer: "a minute past where he let go". Since the press pauses the panes
        (_on_slider_pressed), the only reports are the drag's own seeks; this stays as defence in
        depth. The telemetry — map, charts, readout — still follows the picture."""
        if not self.slider.isSliderDown():
            self.slider.blockSignals(True)
            self.slider.setValue(int(global_s * 1000))
            self.slider.blockSignals(False)
        self.positionChanged.emit(global_s)

    def _set_slider_window(self, window: tuple[float, float]):
        """Confine the global-ms scrub slider to [start, end] (compare lap A) and re-pin the current
        value. An inverted/empty window collapses to a point so the slider stays valid."""
        self._lap_window = (float(window[0]), float(window[1]))
        lo = int(window[0] * 1000)
        hi = max(int(window[1] * 1000), lo)
        self.slider.blockSignals(True)
        self.slider.setRange(lo, hi)
        self.slider.setValue(min(max(self.slider.value(), lo), hi))
        self.slider.blockSignals(False)
        # ...and say so: this bar now spans ONE LAP, not the session (see set_span_note).
        self.slider.set_span_note("this bar spans the compared lap, not the whole session")

    def set_compare_seek_fanout(self, fn) -> None:
        """Inject the compare-mode fan-out hook: called from _on_slider_moved as `fn(t, dragged=…)`
        with the primary's new global time, so the seek is distance-locked to pane B — through B's
        drag path while the handle is dragged. None disables it (single-video mode)."""
        self._compare_seek_fanout = fn

    def _slider_ends(self) -> tuple[float, float]:
        """THE SLIDER'S ENDS, in telemetry seconds: the lowest and highest place any slider door —
        a groove click, a handle drag, ←/→ and ⇧←/→, the frame step — can send pane A.

        In a compare they ARE lap A's ends: its exact start, and a hair inside its end
        (`LAP_END_INSIDE_S`, where a compare played to the end parks, #831). Not the slider's
        integer range, which is lap A's window FLOORED to whole milliseconds: its minimum sits up to
        1 ms before lap A's start, in the lap before, and a ← near the start or a drag past the left
        end sent pane A there — the hero and the map on the lap before, under a seam saying "lap A
        vs …" (wave 44, A2). Outside a compare, the slider's own range."""
        win = self._lap_window
        if win is not None:
            return win[0], max(win[1] - LAP_END_INSIDE_S, win[0])
        return self.slider.minimum() / 1000.0, self.slider.maximum() / 1000.0

    def _on_slider_moved(self, ms: int):
        # The slider value is GLOBAL ms — route it through the PRIMARY pane's chapter-aware seek.
        self._slider_seek(ms / 1000.0)

    def _slider_seek(self, t: float):
        """A slider door's seek to telemetry `t`, then fanned out to pane B. In compare mode held
        to `_slider_ends` — lap A — so a drag can't escape the lap or step the primary past it."""
        if self._lap_window is not None:
            lo, hi = self._slider_ends()
            t = min(max(t, lo), hi)
        # A HANDLE drag takes the drag path the chart scrub has had since #417: one seek in flight
        # per pane, the newest target held behind it (PlayerPane.seek_dragged). A seek per move was
        # superseded before its frame existed, so the picture sat still for the whole drag: 0 frames
        # in a 2.6 s, 120-move drag on MK's 4K footage, both panes in compare (QA 2026-09-26,
        # LIFE-2). Groove clicks, wheel steps and the arrow keys stay exact seeks.
        dragged = self.slider.isSliderDown()
        if dragged:
            self.pane.seek_dragged(t)
        else:
            self.seek(t)  # PRIMARY pane
        # fan the same move out to pane B (distance-locked); only in compare mode, after the primary seek.
        if self.secondary is not None and self._compare_seek_fanout is not None:
            self._compare_seek_fanout(t, dragged=dragged)

    def _on_slider_action(self, action: int):
        """Route a groove click / wheel step (actionTriggered — never reaches sliderMoved) through
        the same clamped seek as a drag. A HANDLE drag triggers an action too: while the handle is
        down, every setSliderPosition emits sliderMoved AND triggerAction(SliderMove) — two seeks
        per move, measured 240 for 120 moves (QA 2026-09-26, LIFE-5) — so that one is dropped here:
        _on_slider_moved has already taken the move. (Qt delivers the action as a plain int.)"""
        if action == QSlider.SliderAction.SliderMove.value and self.slider.isSliderDown():
            return
        self._on_slider_moved(self.slider.sliderPosition())

    def _on_slider_pressed(self):
        """The handle is taken: both panes wait under it, and the release resumes iff they played
        here, the chart scrub's contract (ScrubController.on_started). Left playing, the picture ran
        on under a still pointer: 1.21 s past the handle after a hold on MK (QA 2026-09-28, REG2-2)."""
        self._slider_was_playing = self.is_playing()
        self.pause_if_playing()

    def _on_slider_released(self):
        """The handle is let go: a pane whose drag still holds a newer target behind its in-flight
        seek lands it NOW, as an exact seek, rather than after the in-flight frame it would only
        replace (PlayerPane.finish_drag). Pane B's is its own distance-locked target. Play then
        resumes iff it did at the press, but not at lap A's end in compare, where PlayerPane.play
        would rewind the parked panes (read off the HANDLE: pane A's clock can lag a seek)."""
        for pane in self._panes():
            pane.finish_drag()
        resume, self._slider_was_playing = self._slider_was_playing, False
        win = self._lap_window
        if resume and (win is None or self.slider.value() / 1000.0 < win[1] - _WINDOW_STOP_TOL_S):
            self.play()

    def _on_duration(self, ms: int):
        """A per-chapter real video-track duration arrives as each source loads (durationChanged,
        ms). Record it and keep the slider spanning the whole session (see _whole_session_max_ms);
        in compare mode the range is pinned to lap A's window, so don't widen it."""
        if self._lap_window is not None:
            return  # compare mode: the range is pinned to lap A's window (see _set_slider_window)
        # Record the real video duration for whichever chapter just loaded (current source).
        if ms > 0:
            self._chapter_video_ms[self.pane.current_chapter()] = ms
        if self.pane.total_duration <= 0:
            # Lone file with no known GPMF duration: the observed video duration is the whole span.
            self.slider.setMaximum(ms)
            return
        self.slider.setMaximum(self._whole_session_max_ms())

    def _whole_session_max_ms(self) -> int:
        """Whole-session slider max (ms) = max(GPMF metadata total, observed video total). Observed
        sums each chapter's real video duration, falling back to its GPMF duration when not yet
        loaded. The max means the handle spans the whole playable video even when the telemetry track
        is shorter than the video (the early-pin case), without regressing a longer telemetry track."""
        gpmf_total_ms = int(self.pane.total_duration * 1000)
        n = max(self.pane.chapter_count(), 1)
        observed_total_ms = sum(
            self._chapter_video_ms.get(i, int(self.pane.chapter_duration(i) * 1000))
            for i in range(n))
        return max(gpmf_total_ms, observed_total_ms)

    def _on_state(self, _state):
        # Glyph follows EITHER pane (they auto-pause at different lap ends, so following only the
        # primary would lie). _state is ignored — recompute from both.
        playing = self.pane.is_playing() or (
            self.secondary is not None and self.secondary.is_playing())
        self.play_btn.setIcon(theme.icon("ph.pause-fill" if playing else "ph.play-fill"))
