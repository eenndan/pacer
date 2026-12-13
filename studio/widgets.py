"""Shared Qt widget primitives — one home for the small behaviours more than one view needs.

Pacer-free and view-agnostic (Qt only, no telemetry / session / app imports), so anything here is
safe to reuse from any dialog or panel without dragging that surface's dependencies along with it.
"""

from __future__ import annotations

import shiboken6
from PySide6.QtCore import QEvent, QObject, QSize, Qt, Signal
from PySide6.QtWidgets import (
    QAbstractButton,
    QAbstractItemView,
    QAbstractScrollArea,
    QApplication,
    QHBoxLayout,
    QLabel,
    QPushButton,
    QSizePolicy,
    QTableWidgetItem,
    QVBoxLayout,
    QWidget,
)

from . import theme
from ._signal import DASH as _DASH

#: The numeric sort key a `NumItem` cell compares on (see below). One role for both tables.
NUM_ROLE = Qt.UserRole

#: The "no signal" value — an em-dash, never a fake 0. The app-wide convention the Stats page
#: established and every `Tile` now inherits by default. Re-exported from `_signal`, which is
#: where it had to live once the Qt-free export writers started printing the same mark for the
#: same absent accessors (a report showing "0.00" where the page shows "—" is the whole rule
#: inverted, and two constants is how that happens).
DASH = _DASH


#: Every mark a `Tile` value can print, in one string, so the value row is measured on the TYPE
#: STEP rather than on whichever tile happens to be the tallest today. The digits and separators
#: are what ~30 of them print; `⊘ ⚠ ★` are the status marks the Stats page prints beside a count
#: (tests/test_glyph_vocabulary.py owns the rule that they stay TEXT in the app's own face, which
#: is why they are part of this run and not pixmaps); the letters carry the unit suffixes and are
#: here for their ascender and descender. See `Tile._claim_ink_height`.
VALUE_INK = "0123456789:.,+-—·%gkmh⊘⚠★"

#: `VALUE_INK`'s ink height per resolved font — a `tightBoundingRect` over 25 glyphs is not free
#: and every `Tile.set()` would otherwise re-measure a constant.
_VALUE_INK_H: dict[str, int] = {}


def _longest_word_px(label: QLabel) -> int:
    """The narrowest a word-wrapped label can be set without breaking a word — a font metric.

    What `QLabel.minimumSizeHint()` reports for an UNPINNED wrapping label, measured from the
    label's live font (the QSS one, after polish) so it cannot drift from what the app ships.
    See `EmptyState.minimumSizeHint` for why the pinned label can no longer be asked."""
    fm = label.fontMetrics()
    return max((fm.horizontalAdvance(word) for word in label.text().split()), default=0)


def space_at_least(px: float) -> int:
    """The smallest spacing step that is at least `px` — a MEASURED gap, snapped to the scale.

    The scale exists so nobody picks 5 or 9 by nudging. But some gaps are not chosen at all: they
    are the size a third-party item needs in order not to paint outside its own box, and that size
    is a font metric, discovered at runtime (see PlotsView._budget_axis_gutters). Rounding such a
    measurement UP to a declared step is what keeps the two ideas compatible — the number comes
    from the widget, the value that lands in the layout is still one of the app's eight.

    The same shape as theme.focus_pad: a derivation of the scale, not a fourth kind of number."""
    for step in (theme.SPACE_XXS, theme.SPACE_XS, theme.SPACE_S, theme.SPACE_M,
                 theme.SPACE_L, theme.SPACE_XL, theme.SPACE_2XL, theme.SPACE_3XL):
        if step >= px:
            return step
    return theme.SPACE_3XL


class WrapLabel(QLabel):
    """A word-wrapping QLabel that claims the height its wrapped text actually needs.

    QLabel implements ``heightForWidth``, but a layout's MINIMUM is built from each item's
    ``minimumSizeHint`` — which for a wrapping label is its ONE-LINE height. So a layout hands a
    wrapping label one line's worth of room and every further line paints outside it: sliced
    through the letterforms and over whatever sits below, with the widget's own minimum never
    growing to say so. Re-asserting an explicit ``minimumHeight`` on each resize is what the layout
    does read, and it makes the fix width-independent: a longer string, a bigger system font or a
    translation grows the box instead of clipping it. Converges — ``heightForWidth`` depends only
    on the width, which the extra height does not change.

    This trap has bitten three separate surfaces in this app — the Help shortcut/About/privacy
    cards (#135), the map's refused-reference notice (#170) and the Library dialog's privacy note
    (#172) — which is why the wrapper lives here rather than in any one of them. Use it instead of
    ``QLabel`` + ``setWordWrap(True)`` for any paragraph a layout has to make room for.
    """

    def __init__(self, text: str = "", parent=None):
        super().__init__(text, parent)
        self.setWordWrap(True)
        policy = self.sizePolicy()
        policy.setHeightForWidth(True)
        self.setSizePolicy(policy)

    def resizeEvent(self, event):
        super().resizeEvent(event)
        # MEASURE FROM A CLEARED MINIMUM, and that is not tidiness — it is what stops the line
        # above from becoming a one-way RATCHET.
        #
        # ``QLabel.heightForWidth`` is clamped by the widget's OWN minimum: QLabelPrivate::
        # sizeForWidth ends in ``expandedTo(q->minimumSize())``. So asking for the height while
        # the PREVIOUS answer is still installed can only ever return that answer or more — a
        # label that once wrapped to two lines claims two lines at every later width, forever,
        # however wide the pane becomes. Measured on the shipped widget: 1178 px wide -> 14 px,
        # narrowed to 258 -> 28, widened back to 1178 -> still 28 (14 again the moment the
        # minimum is cleared). That is the whole of the Stats DATA TRUST card's third row
        # "always wrapping at any width" — 421 px of ink in 470 px of column, laid out two lines
        # tall and painted vertically centred in it, because the page had once been 445 px wide.
        #
        # Same shape as the EmptyState measure that became a pane's minimum (tests/
        # test_measure_floors.py): a number a widget computed about itself must not become the
        # floor of the next computation.
        if self.minimumHeight():
            self.setMinimumHeight(0)
        need = self.heightForWidth(self.width())
        if need > 0 and need != self.minimumHeight():
            self.setMinimumHeight(need)


# ====================================================================== the control vocabulary
def _resolve(colour) -> str | None:
    """A colour that may be a token string, a zero-argument ACCESSOR, or None (the default tint).

    Callable is not a convenience: `theme.best_sector_colour` and friends are a CALL-TIME contract
    (see the palette block in theme.py). A toggle that captured `theme.best_sector_colour()` at
    construction would freeze the hue the colour-blind flip is supposed to move — which is exactly
    the defect tests/test_contrast.py::test_ideal_star_icon_and_ideal_line_share_one_accessor was
    written for, on this very button."""
    return colour() if callable(colour) else colour


def icon_button(glyph: str, *, tooltip: str = "", size: QSize | None = None,
                glyph_px: int | None = None, checkable: bool = False,
                parent=None) -> QPushButton:
    """A SQUARE button whose whole label is one Phosphor glyph, at the app's one icon-button size.

    Two families shipped, and neither was declared anywhere: `central_view._HDR_ICON_BTN` (26x24, a
    15 px glyph, plus a `setFlat(True)` that this theme's QPushButton rule made a no-op) and
    `video_view._ICON_BTN` (32x30, an 18 px glyph). Each was applied by its own three-or-four-line
    block at nine call sites, and the 26x24 one did not even survive contact with the stylesheet:
    a `min-height` on a blanket selector REPLACES a widget's own minimum, so the four ⛶ buttons
    stood at 26x28 — a size no line of code asked for.

    So the size is `theme.ICON_BTN` and the glyph `theme.ICON_PX`, both declared, and the role
    carries the padding that makes a 16 px glyph fit a 28 px box (see the [role="IconButton"] rule).
    `size` exists for a control that has a MEASURED reason to differ, not as a convenience — pass a
    named token, never a literal."""
    btn = QPushButton(parent)
    btn.setProperty("role", "IconButton")
    box = size or theme.ICON_BTN
    px = theme.ICON_PX if glyph_px is None else glyph_px
    btn.setIconSize(QSize(px, px))
    btn.setFixedSize(box)
    btn.setSizePolicy(QSizePolicy.Fixed, QSizePolicy.Fixed)
    btn.setIcon(theme.icon(glyph))
    if checkable:
        btn.setCheckable(True)
    if tooltip:
        btn.setToolTip(tooltip)
    return btn


class ElidedLabel(QLabel):
    """A track label (a welcome row's, the session-record form's context line): elides its NAME to
    the room it is given and keeps `keep` (on a welcome row the way and the trust tag,
    `library.track_text`) whole — the Library's Track cell does the same
    (cool/pb-per-direction). When even the kept part does not fit beside the name's first letters,
    the name keeps those letters and the kept part is elided too, never clipped. The full label
    stays on the row's tooltip and accessible name.

    `hover` puts the full label on THIS label's tooltip while (and only while) it is elided — for a
    surface with no row tooltip to carry it (the session-record form's context line)."""

    def __init__(self, text: str, keep: str = "", hover: bool = False):
        super().__init__(text)
        self._full, self._keep, self._hover = text, keep, hover
        self.setMinimumWidth(0)
        self.setSizePolicy(QSizePolicy.Ignored, QSizePolicy.Preferred)

    def fitted(self, room: int) -> str:
        """The label as it is drawn in `room` px."""
        fm = self.fontMetrics()
        if fm.horizontalAdvance(self._full) <= room:
            return self._full
        name = self._full[:len(self._full) - len(self._keep)]
        least = fm.horizontalAdvance(name[:5] + "…")
        left = room - fm.horizontalAdvance(self._keep)
        if left >= least:
            return fm.elidedText(name, Qt.ElideRight, left) + self._keep
        shown = fm.elidedText(name, Qt.ElideRight, least)
        return shown + fm.elidedText(self._keep, Qt.ElideRight,
                                     max(0, room - fm.horizontalAdvance(shown)))

    def resizeEvent(self, event):
        self.setText(self.fitted(self.width()))
        if self._hover:
            self.setToolTip("" if self.text() == self._full else self._full)
        super().resizeEvent(event)


class ToggleButton(QPushButton):
    """A checkable button whose GLYPH tracks its checked state — the app's one two-state control.

    THE PATTERN THIS REPLACES appeared seven times, in four files, always as the same four lines:
    build a QPushButton, `setCheckable(True)`, connect `toggled`, and re-tint (sometimes re-choose)
    the icon inside the handler. Six of the seven also disagreed about something:

      * HEIGHT. The stylesheet's `min-height` can push a control UP but never hold it down, and an
        icon makes a button taller than its text does — so the three toggles that carry both a
        label and a glyph asked for 31 px against a CTRL_H of 28, and each then landed wherever its
        container happened to leave it (28 in the map header, 30 in the taller charts one). Pinning
        `iconSize` to ICON_PX and the height to CTRL_H here makes that impossible rather than
        merely fixed.
      * THE OFF TINT. Four sites passed `C.text` and two passed `None` — which is `theme.icon`'s
        default of `C.text` plus an ACTIVE state of `C.accent`, i.e. a different hover behaviour,
        chosen by whichever call site was written last.
      * THE ON COLOUR'S BINDING TIME. `ideal_btn` must read `theme.best_sector_colour()` at paint
        time or it freezes out of the colour-blind palette; the others take the amber accent, which
        is palette-independent. `on_colour` therefore accepts a token OR an accessor (see _resolve).

    `glyph_on` is for the two buttons whose glyph is not merely re-tinted but REPLACED when on (⤢
    becomes "contract"), so the state is legible without colour.

    The TOOLTIP is deliberately not managed here. Three of the seven rewrite theirs on toggle and
    two of those consult state this class cannot see (whether compare is available, whether the
    gesture is refused); a `tooltip_on`/`tooltip_off` pair would have covered five sites and lied
    about the other two, so the callers keep their own `toggled` connections for that."""

    def __init__(self, text: str = "", *, glyph: str | None = None, glyph_on: str | None = None,
                 on_colour=None, off_colour=None, tooltip: str = "", checked: bool = False,
                 icon_only: bool = False, parent=None):
        super().__init__(text, parent)
        self._glyph = glyph
        self._glyph_on = glyph_on
        self._on_colour = theme.C.accent if on_colour is None else on_colour
        self._off_colour = off_colour
        self.setCheckable(True)
        if tooltip:
            self.setToolTip(tooltip)
        if icon_only:
            self.setProperty("role", "IconButton")
            self.setFixedSize(theme.ICON_BTN)
            self.setSizePolicy(QSizePolicy.Fixed, QSizePolicy.Fixed)
        else:
            # One control height, declared. A PanelToolbar re-asserts this for its own children;
            # the video transport is not a toolbar and would otherwise keep the 30/31 px it had.
            self.setFixedHeight(theme.CTRL_H)
        if glyph is not None:
            self.setIconSize(QSize(theme.ICON_PX, theme.ICON_PX))
        # setChecked BEFORE connecting, then one explicit refresh: a `checked=True` default must not
        # look like a user toggle to whatever the caller connects next.
        if checked:
            self.setChecked(True)
        # A bound method, not a lambda closing over `self`: a lambda held by the connection keeps
        # a PARENTLESS button (one built but never mounted — the report's throwaway charts and
        # maps build theirs and never mount them) alive forever, and through its other
        # connections the view that built it (PR #591 review: ~8 MB per report export).
        self.toggled.connect(self._on_toggled_glyph)
        self.refresh_glyph()

    def _on_toggled_glyph(self, _on: bool) -> None:
        self.refresh_glyph()

    def refresh_glyph(self) -> None:
        """Re-apply the glyph for the CURRENT checked state.

        Public because two callers reflect an authoritative state onto the button with signals
        blocked (video_view's compare/fullscreen buttons, whose checked state is owned by a
        controller) and would otherwise never repaint the icon. Also the hook a palette flip needs
        for an accessor-coloured toggle."""
        if self._glyph is None:
            return
        on = self.isChecked()
        name = self._glyph_on if (on and self._glyph_on) else self._glyph
        self.setIcon(theme.icon(name, color=_resolve(self._on_colour if on else self._off_colour)))


def chip(text: str = "", *, tone: str | None = None, parent=None) -> QLabel:
    """A STATIC chip — a small pill that qualifies the thing beside it, and is not clickable.

    The interactive twin is a `ToggleButton` carrying `role="Chip"`; the two share every pixel of
    the [role="Chip"] rule and differ only in the half a stylesheet cannot decide (focus, hit
    target, the role assistive tech announces). See that rule in theme.py for why the split is the
    point rather than a compromise.

    `tone="warn"` is the amber trust tint. A chip that has somewhere to TAKE you is an `ActionChip`."""
    label = QLabel(text, parent)
    label.setProperty("role", "Chip")
    if tone:
        label.setProperty("tone", tone)
    return label


class ActionChip(QPushButton):
    """A chip with ONE action behind it: the static `chip`'s pill, as a button that takes you to
    the place that explains it (the lap panel's data-quality chip opens DATA TRUST).

    NOT A TOGGLE. `ToggleButton` with `role="Chip"` is the two-state twin; this one is never
    checkable, so assistive tech announces a plain button and there is no ON state for the amber
    to be confused with — its amber is the static `tone`, exactly as on the label chip.

    IT OWNS ITS ACTIVATION KEYS WHILE FOCUSED, and that is the whole reason this is a class rather
    than a `QPushButton` with a property. The window binds Space to play/pause as a WindowShortcut,
    and a QShortcut outranks a focused QPushButton: measured offscreen, a focused plain button in a
    window carrying that shortcut received nothing on Space, Return or Enter while the shortcut
    fired. A chip you can Tab to and then cannot press is the "button that does nothing" the static
    chip was built to avoid being. So a focused ActionChip accepts the ShortcutOverride for those
    three keys, which hands them to the button; unfocused, it takes nothing and Space is play/pause
    as it always was. Return and Enter click as well as Space, because nothing else in the window
    binds them and a chip reads as a link as much as a button.

    INSIDE A WINDOW WITH A `KeyboardPress` (the main window) the window's rule decides instead:
    the chip takes the keys only while the keyboard put the focus on it (Tab / ⇧Tab). Claiming them
    on any focus let Space press the chip after Qt moved a mouse user's focus there — clicking the
    Coaching tab left it on the focus-list chip (#739 review, F1). A held Return clicks once."""

    _ACTIVATE = (Qt.Key_Space, Qt.Key_Return, Qt.Key_Enter)

    def __init__(self, text: str = "", *, tone: str | None = None, parent=None):
        super().__init__(text, parent)
        self.setProperty("role", "Chip")
        if tone:
            self.setProperty("tone", tone)
        self.setAutoDefault(False)
        self.setCursor(Qt.PointingHandCursor)

    @classmethod
    def _is_activation(cls, event) -> bool:
        # KeypadModifier is how the numeric keypad's Enter arrives; it is still Enter.
        plain = (event.modifiers() & ~Qt.KeypadModifier) == Qt.NoModifier
        return plain and event.key() in cls._ACTIVATE

    def _owns_keys(self) -> bool:
        press = getattr(self.window(), "_keyboard_press", None)
        return press is None or press.owns(self)

    def event(self, event):
        if (event.type() == QEvent.ShortcutOverride and self._is_activation(event)
                and self._owns_keys()):
            event.accept()
            return True
        return super().event(event)

    def keyPressEvent(self, event):
        if self._is_activation(event) and event.key() != Qt.Key_Space and self._owns_keys():
            if not event.isAutoRepeat():
                self.click()      # Space goes through QAbstractButton's own press/release
            event.accept()
            return
        super().keyPressEvent(event)


# ← / → (1 s), ⇧ (5 s) and ⌥⇧ (one frame): the step family StudioWindow.keyPressEvent answers.
_STEP_MODS = (Qt.NoModifier, Qt.ShiftModifier, Qt.AltModifier | Qt.ShiftModifier)


class _StepArrowsUp(QObject):
    """The event filter behind `pass_step_arrows` (see there). A child of its table, so it goes
    with it."""

    _KEYS = (Qt.Key_Left, Qt.Key_Right)

    def eventFilter(self, obj, event):
        if event.type() == QEvent.KeyPress and event.key() in self._KEYS:
            mods = event.modifiers() & ~Qt.KeypadModifier
            if mods in _STEP_MODS and self._passes(obj):
                # Ignored AND filtered: the table never sees the press, and an ignored key event
                # travels up the parent chain to StudioWindow.keyPressEvent, the step's home.
                event.ignore()
                return True
        return False

    @staticmethod
    def _passes(obj) -> bool:
        if isinstance(obj, QAbstractItemView):
            return (obj.selectionBehavior() == QAbstractItemView.SelectRows
                    and obj.state() != QAbstractItemView.EditingState)
        # A scroll area (the Stats page's): it scrolls sideways on ← / →, and accepts the key even
        # with nothing to scroll. Only while it HAS a sideways range does the key keep that job.
        bar = obj.horizontalScrollBar()
        return bar.maximum() <= bar.minimum()


def pass_step_arrows(table: QAbstractScrollArea) -> None:
    """Let ← / → (and ⇧← / ⇧→, ⌥⇧← / ⌥⇧→) leave a ROW-SELECT table for the window, where they
    step the video.

    The window steps the video ±1 s (⇧ ±5 s) in `StudioWindow.keyPressEvent`, which only runs for a
    key the focused widget did not use. A QTableView uses ← / → to walk a CELL cursor along the row
    — and in a table that selects whole rows that cursor is invisible and carries no meaning, so the
    keys simply vanished: measured on the real window, after clicking a lap in column 2 it took
    three → presses before a step fired, and ← stepped only from column 0. With this installed
    the table never sees those two keys while it selects rows, so they always reach the step.

    ↑ / ↓, Home / End, Page keys, ⌘↓ / ⌘Space / ⇧↓ (multi-select) and type-ahead are untouched,
    and so is ⌥← / ⌥→ (the corner walk, a menu shortcut that fires before any key event). Checked
    at KEY time, not install time: a table that selects cells, or is editing a cell, keeps its
    arrows — the editor has the keys then, and ← must move its caret.

    Also for a plain SCROLL AREA a focused widget sits inside (the Stats page): QAbstractScrollArea
    takes ← / → to scroll sideways and accepts them even when there is nothing to scroll, so every
    press from a Stats table died there. It passes them while it has no sideways range, and keeps
    them for scrolling while it has one (its rare narrow-pane fallback)."""
    table.installEventFilter(_StepArrowsUp(table))


#: The keys that press a keyboard-focused button: the platform's (Space), plus Return / Enter,
#: which nothing in the main window binds. See `KeyboardPress`.
PRESS_KEYS = (Qt.Key_Space, Qt.Key_Return, Qt.Key_Enter)


def _plain_press(event) -> bool:
    # KeypadModifier is how the numeric keypad's Enter arrives; it is still Enter.
    return ((event.modifiers() & ~Qt.KeypadModifier) == Qt.NoModifier
            and event.key() in PRESS_KEYS)


class KeyboardPress(QObject):
    """Which button the KEYBOARD put the focus on — the one button Space / Return / Enter press.

    Space is play/pause as a window QShortcut, and a QShortcut outranks a focused button, so on all
    fifteen tab stops of the main window a Tab-focused button could not be pressed at all (Return
    did nothing either). The ruling: Space stays play/pause EXCEPT while the user has moved the
    focus onto a button with Tab or ⇧Tab; then Space, Return and Enter press THAT button.

    HOW THE FOCUS ARRIVED is the whole rule, so it is tracked here, once, for every button in the
    window (including ones built after this, a table cell's "Jump" among them). It cannot be read
    off the focus-in REASON: Qt also hands out `TabFocusReason` when it moves the focus off a
    widget it is hiding or disabling (clicking the "Corners" tab moved a mouse user's focus from the
    Laps grid onto "Lap 13 corners", and Space pressed it). Nor off the focus POLICY: a click on a
    StrongFocus button (Fusion's default; macOS gives TabFocus) leaves the focus there. So the
    window routes its Tab navigation through `tab()`, and a button counts only when the focus
    landed on it inside a Tab move that started from a widget still visible and enabled — a real
    key press, not Qt clearing up. Any other arrival (a click, a window activation, a popup or
    dialog closing, a programmatic setFocus) forgets the button again, and Space plays.

    Return / Enter are taken by an event filter on the button itself (installed the first time the
    keyboard lands on it), so the key stops THERE: a "Jump" button in a table cell fires once, never
    also the table's own `activated`; and a held key presses once, its auto-repeats are swallowed.
    Space goes through QAbstractButton's own press / release, which already ignores repeats."""

    def __init__(self, parent: QObject):
        super().__init__(parent)
        self._tabbing = False
        self._button: QAbstractButton | None = None
        QApplication.instance().focusChanged.connect(self._on_focus_changed)

    def tab(self, move, focus: QWidget | None) -> bool:
        """Run the window's Tab move `move()`; `focus` is the focus widget it starts from."""
        self._tabbing = focus is not None and focus.isVisible() and focus.isEnabled()
        try:
            return move()
        finally:
            self._tabbing = False

    def _on_focus_changed(self, _old, new) -> None:
        if self._tabbing and isinstance(new, QAbstractButton):
            self._hold(new)
            if not new.property("_keyboardPress"):
                new.setProperty("_keyboardPress", True)
                new.installEventFilter(self)
        else:
            self._hold(None)

    def _hold(self, button: QAbstractButton | None) -> None:
        """Remember (or forget) the Tab-reached button. While one is held, an APPLICATION-level
        filter watches for a mouse press: the map, the charts, the video and every panel background
        take no focus, so a click there changes no focus and nothing else would tell this object
        the user had moved on (N1 of the #739 re-review: Tab onto Brake/Throttle, click the map,
        Space pressed the toggle). Installed only while a button is held, so the app pays a Python
        call per event only in that state, never during ordinary playback."""
        app = QApplication.instance()
        if (button is None) != (self._button is None):
            if button is None:
                app.removeEventFilter(self)
            else:
                app.installEventFilter(self)
        self._button = button

    def _mouse_pressed(self, obj) -> None:
        """A press anywhere forgets the button. When the press lands where no widget will take the
        focus (Qt gives it to the clicked widget or the first ancestor with ClickFocus), the button
        gives its focus up as well: a ring left on a button Space no longer presses would say the
        opposite of what the key does. A press on the button itself is just a click."""
        held = self._current()
        self._hold(None)
        if held is None or obj is held or held.isAncestorOf(obj):
            return
        w = obj
        while w is not None:
            if w.isEnabled() and w.focusPolicy() & Qt.ClickFocus:
                return                       # Qt moves the focus there itself
            if w.isWindow():
                break
            w = w.parentWidget()
        held.clearFocus()

    def _current(self) -> QAbstractButton | None:
        b = self._button
        if b is None or not shiboken6.isValid(b):
            return None
        if QApplication.focusWidget() is b and b.isEnabled() and b.isVisible():
            return b
        return None

    def owns(self, button: QAbstractButton) -> bool:
        """True while the keyboard has put the focus on `button` (see the class note)."""
        return self._current() is button

    def target(self, event) -> QAbstractButton | None:
        """The button a plain Space / Return / Enter should press instead of reaching the window's
        shortcuts, or None (then Space is play/pause, as ever)."""
        return self._current() if _plain_press(event) else None

    def eventFilter(self, obj, event):
        # A QWidget only: the platform delivers a press to the window's QWindow first, and only
        # the widget it is then routed to says where the click landed.
        if (event.type() == QEvent.MouseButtonPress and self._button is not None
                and isinstance(obj, QWidget)):
            self._mouse_pressed(obj)
            return False
        if (event.type() == QEvent.KeyPress and event.key() != Qt.Key_Space
                and _plain_press(event) and obj is self._current()):
            if not event.isAutoRepeat():
                obj.click()
            return True          # handled here: never the table's activated, never a repeat
        return False


def set_tone(widget: QWidget, tone: str | None) -> None:
    """Change a widget's `tone` property AND make Qt repaint for it.

    A dynamic property that takes part in a selector is only re-evaluated on a style re-polish, so
    the naive `setProperty` alone changes the state and nothing on screen. The one caller that
    flips a tone at runtime is the excluded-lap strip's warning escalation."""
    widget.setProperty("tone", tone or "")
    widget.style().unpolish(widget)
    widget.style().polish(widget)


def is_blank(v) -> bool:
    """A numeric sort key is "blank" when it is absent or NaN (a partial lap with fewer splits,
    a library entry with no theoretical best)."""
    return v is None or (isinstance(v, float) and v != v)


class NumItem(QTableWidgetItem):
    """A table cell that sorts by a numeric key (`NUM_ROLE`), not by its text, with blanks LAST.

    Two byte-similar copies of this shipped — `lap_table._NumItem` and `library_dialog._NumItem` —
    which had already drifted: one treated NaN as blank and the other only None, and the library's
    "None compares as +inf" trick quietly reverses under a descending sort while the lap table's
    explicit `_descending` flip does not. This is the lap table's (stricter) behaviour, and the
    library keeps its own because it never sets the flag: with `_descending` False, blanks sort last
    ascending and first descending, which is exactly what +inf did there.

    `_descending` IS A CLASS ATTRIBUTE and that is why each owner subclasses rather than shares.
    LapTable sets it on its own subclass before every sort; if both tables sat on this one class,
    the lap table's last sort direction would silently decide how the Library dialog orders its
    blanks the next time it is opened."""

    _descending = False  # the active sort direction, set by the owner before each sort

    def __lt__(self, other: QTableWidgetItem) -> bool:  # noqa: D401 (Qt sort hook)
        a = self.data(NUM_ROLE)
        b = other.data(NUM_ROLE)
        a_blank, b_blank = is_blank(a), is_blank(b)
        if a_blank or b_blank:
            if a_blank and b_blank:
                return False  # two blanks: equal, stable order
            # Flip the blank ordering by direction so blanks land LAST after Qt's descending reversal.
            if a_blank:        # self is the blank
                return self._descending
            return not self._descending  # other is the blank, self is real
        return float(a) < float(b)


# A pyqtgraph plot built WITHOUT its ViewBox right-click menu: `pg.PlotWidget(**NO_PLOT_MENU)`,
# `addPlot(..., **NO_PLOT_MENU)`. Every plot in the app turns pyqtgraph's menus off
# (`setMenuEnabled(False)`: developer chrome, not ours), and pyqtgraph builds the ViewBox's menu
# (two axis-control forms, ~1.3 ms) in its constructor unless told not to — only for the switch to
# drop it again. The end state is the same (`vb.menu is None`, menus disabled); it is just never
# built. Measured 2026-12-13: 4.0 -> 2.6 ms CPU per plot, eleven plots per open window + Stats.
NO_PLOT_MENU = {"enableMenu": False}


def budget_plot_gutters(view, layout, plots, *, inset: int) -> tuple[int, int]:
    """Give a pyqtgraph plot's AXIS TITLES the room they measure. Returns the (left, bottom) applied.

    THE DEFECT THIS EXISTS FOR, in pyqtgraph's own numbers. `AxisItem._updateWidth` reserves room
    for a title with ``w += self.label.boundingRect().height() * 0.8`` — the ``* 0.8`` carries the
    comment "bounding rect is usually an overestimate" — and `AxisItem.resizeEvent` then places that
    title a further ``nudge = 5`` px OUTSIDE the axis (``p.setX(-nudge)`` on a left axis;
    ``size().height() - br.height() + nudge`` on a bottom one). Reserving four fifths of a box and
    then pushing the box further out than you reserved overhangs by construction. Measured on the
    shipped app: `speed (km/h)` and `Δ to ideal (s)` lost their left 2 px and `distance (m)` its
    bottom 5.8 px at EVERY window size, from 1440x900 down to the app's own 845x414 minimum,
    because the overhang is a font metric and not a layout pressure.

    A SECOND, UNRELATED DEFICIT rides on the bottom edge. pyqtgraph's GraphicsView sizes its SCENE
    from the widget (``autoPixelRange`` reads ``self.size()``) but only the VIEWPORT is visible, and
    this app puts a 2 px border on every QGraphicsView so a keyboard focus ring can be painted
    without re-laying the plot out (see the QGraphicsView rule in theme.py — the reservation is
    deliberate, and paid in the resting state). Scene origin and viewport origin coincide, so the
    whole difference lands at the bottom: a 917x456 scene inside a 913x452 viewport draws its last
    four rows where nothing can show them. Both deficits are absorbed here because the measurement
    below is taken against what the viewport can SHOW, which is the only rectangle that matters.

    WHY MEASURED AND NOT A FIXED RESERVE. The overhang is `nudge` plus a fifth of the title's own
    bounding height: it does not move when the text does (`speed (km/h)` -> `speed (mph)`,
    `Δ to best` -> `Δ to ref`), but it moves with the FACE those strings are set in — and the app
    ships a font STACK, so the metrics depend on which of Inter / the system UI font a machine
    resolves. A constant chosen against Inter 11 on one box silently starts clipping on the next.

    THE MEASUREMENT IS MARGIN-INVARIANT, which is what makes one pass enough. It asks for
    ``current_margin + (how far past the visible edge the title paints)``: each pixel of margin
    moves the title exactly one pixel back inside, so that sum is the same number whatever the
    current margin is — and it can come out SMALLER than the current margin, so a title that later
    needs less gets its pixels back instead of keeping a stale reserve.

    `space_at_least` then rounds it up to a declared step, so the value that reaches the layout is
    still one of the app's eight (the same bargain theme.focus_pad strikes: derive the number, keep
    the scale). Snapping a margin-invariant quantity is itself stable, so this cannot oscillate.

    `view` is the pg.GraphicsView (GraphicsLayoutWidget / PlotWidget); `layout` is the
    QGraphicsGridLayout whose margins position those plots — ``glw.ci.layout`` for a layout widget,
    ``plotItem.layout`` for a bare PlotWidget; `plots` are the PlotItems to inspect. Idempotent: it
    only writes when the margins would change, so it is safe to call from refresh() and resize()."""
    viewport = view.viewport()
    margins = layout.getContentsMargins()
    if viewport is None:
        return int(margins[0]), int(margins[3])
    left_need = bottom_need = None
    for plot in plots:
        for side in ("left", "bottom"):
            axis = plot.getAxis(side)
            label = getattr(axis, "label", None)
            # An axis with no TITLE still has a label item — an empty 8 px box that would measure
            # as an overhang and buy a gutter for nothing (the Stats sparkline is exactly this).
            if (axis is None or not axis.isVisible() or label is None
                    or not label.isVisible() or not getattr(axis, "labelText", "")):
                continue
            r = label.mapRectToScene(label.boundingRect())
            if side == "left":
                need = margins[0] + (0.0 - r.left())
                left_need = need if left_need is None else max(left_need, need)
            else:
                need = margins[3] + (r.bottom() - viewport.height())
                bottom_need = need if bottom_need is None else max(bottom_need, need)
    left = space_at_least(max(float(inset), left_need)) if left_need is not None \
        else int(margins[0])
    bottom = space_at_least(max(float(inset), bottom_need)) if bottom_need is not None \
        else int(margins[3])
    if (round(margins[0]), round(margins[3])) != (left, bottom):
        layout.setContentsMargins(left, margins[1], margins[2], bottom)
    return left, bottom


def budget_plot_min_height(view, layout, plots) -> int:
    """The smallest widget height at which stacked plots can each NAME their y axis. Applies it.

    THE DEFECT THIS EXISTS FOR. A pyqtgraph left-axis title is ROTATED and centred on its axis,
    with no length check anywhere — `AxisItem.resizeEvent` sets the label's position from the axis
    height and lets it overhang both ends when the string is longer than the axis. Two stacked
    plots therefore do not merely clip; they overprint EACH OTHER. Measured on the shipped charts
    quadrant at the app's own 845x414 minimum: `speed (km/h)` is 93.5 px of rotated text on a
    35.9 px axis, `Δ to ideal (s)` is 88.9 px on the same, and the two titles shared 24 x 49.5 px
    of one gutter — an unreadable mash of two alphabets — while the top 26.5 px of `speed (km/h)`
    was outside the viewport entirely. `budget_plot_gutters` cannot see any of this: it measures
    the axis-PERPENDICULAR direction, and this is a length along the axis.

    WHY A MINIMUM AND NOT A DEGRADATION. The honest reading of the measurement is that 414 px is
    not a height two stacked labelled charts fit in — at the point they stop colliding the window
    is ~530 px tall — so the choice is between a window minimum that admits that and a charts
    panel that drops or shortens its titles under pressure. This is the second: hiding a title on
    a condition evaluated mid-layout was built in an earlier phase and reverted, because the
    condition fired transiently at a SHIPPED size and took the friction circle's y-title with it
    (see .claude/design-system-2026-09-04.md §8). A minimum has no condition to misfire: it is
    declared once, Qt enforces it, and every size the app can then be driven at is a size where
    both charts are named in full.

    THE NUMBER IS MEASURED, for the same reason the gutters are: the overhang is a font metric of
    whichever face of this app's font STACK a machine resolves, not a layout pressure, so a
    constant chosen against Inter 11 on one box is wrong on the next. Each plot is asked for two
    quantities that are both independent of the current height — its title's length along the axis
    (`mapRectToScene(...).height()` of the rotated label) and its non-axis CHROME (everything in
    the plot that is not the left axis: the bottom axis and its labels). Verified height-invariant
    across a 414 -> 800 px sweep: the two titles stayed 93.5 / 88.9 px and the chrome 1.5 / 40.7 px
    at every step. One pass is therefore enough, and re-running it can only produce the same
    answer — it cannot ratchet.

    The condition it enforces is the strict one, `every axis is at least as long as its own title`,
    which is ~8 px stricter than "the two titles do not touch" and does not depend on the row
    stretch, on which plot owns the shared x axis, or on how many plots there are.

    Returns the minimum height applied to `view` (0 if nothing could be measured). Idempotent: it
    only writes when the value would change, so it is safe to call from resize()."""
    margins = layout.getContentsMargins()
    need = float(margins[1]) + float(margins[3])
    rows = 0
    for plot in plots:
        axis = plot.getAxis("left")
        label = getattr(axis, "label", None)
        if (axis is None or not axis.isVisible() or label is None
                or not label.isVisible() or not getattr(axis, "labelText", "")):
            continue
        title = label.mapRectToScene(label.boundingRect()).height()
        chrome = max(0.0, plot.boundingRect().height() - axis.boundingRect().height())
        need += title + chrome
        rows += 1
    if rows == 0:
        return int(view.minimumHeight())
    need += layout.verticalSpacing() * (rows - 1)
    # The scene is sized from the WIDGET and only the VIEWPORT is visible — this app puts a
    # FOCUS_RING_PX border on every QGraphicsView so a focus ring costs no re-layout — so the
    # widget has to be that much taller than the height the scene needs. Same accounting as the
    # bottom gutter in budget_plot_gutters, from the other side.
    border = max(0, view.height() - view.viewport().height()) if view.viewport() is not None else 0
    applied = int(need) + border
    if view.minimumHeight() != applied:
        view.setMinimumHeight(applied)
    return applied


class EmptyState(QWidget):
    """The app's ONE not-loaded / nothing-here surface: icon? · title · body, one rhythm, one measure.

    WHAT WAS MEASURED. Sixteen states that answer the question "why is there nothing here?" were
    driven in the real app (QA D2). They shared exactly ONE property — the 13 px body size. An icon
    appeared at 1 of 16 sites and a title slot at 1; alignment was centred at 15 sites and left at
    one, and the outlier used the SAME QSS role as five of the centred ones; the measure ran from
    19 to 138 characters at that one type size because nothing anywhere set a maximum width; and
    the same pane changed colour when you switched tab (`#21252E` card on Laps, `#15181E` canvas on
    Coaching, identical rectangle). Spacing was NOT the finding: every internal gap was already on
    the scale. The space system was finished and the composition system had never been started.

    THE THREE SLOTS ARE THE OBJECT.

      * `title` — WHAT HAPPENED, one sentence, at `theme.EMPHASIS` (15). Not HERO 22: that step is
        the welcome WORDMARK (`role="Title"`, shared with the About and privacy cards), a brand
        lockup rather than a state title. Not BODY 13 either, or there is no title. EMPHASIS is the
        existing rung for "a value that must outrank its own label" and it is the only free step on
        11/13/15/22 — no new type size was bought for this.
      * `body` — WHY, then WHAT NEXT, in that order, wrapped at `theme.EMPTY_MEASURE_PX`.
      * `icon` — optional, a `theme.icon()` NAME (never a literal Unicode mark: see
        tests/test_glyph_vocabulary.py), rendered at ICON_PX in `C.text_muted`.

    ABSENT SLOTS ARE NOT CONSTRUCTED. A zero-height ghost label is not free: the Coaching panel's
    stray 11 px gap was an empty 7x14 header label nobody could see and nobody had removed.

    NO `busy` SLOT AND NO `action` SLOT, and both omissions are decisions rather than oversights.
    The object D2 §8.1 proposed carried both, for the LOADING CARD (`app.py`) and for a window-sized
    state's single button. Measured after PR #191 landed, the loading card is deliberately NOT this
    object: it is the SECOND FRAME OF THE WELCOME SCREEN and #191 built it on the welcome drop
    zone's own column, with the wordmark's 22 px `role="Title"` headline, precisely so the first
    click does not restyle the screen under the user. Adopting a 15 px state title there would undo
    that. With the loading card out, no site in the app passes `busy`, and the ACTION RULE — a state
    that owns a WINDOW may carry a button, a state that owns a PANEL gets a sentence, because a
    467 px lap pane cannot carry a button without competing with the panel's own toolbar — leaves
    every state this object serves as prose. The one window-sized candidate (the empty Library) can
    only offer "open a recording" through a seam `library_dialog` does not have. A slot with no
    caller is a slot with no proof, so the two go in with the caller that needs them.

    THE ACTION SLOT CAME WITH ITS CALLER: the Δ chart's one-lap state ("One lap: nothing to compare
    it against yet") offers the one comparison that would mean something there, "Compare with your
    previous PB" — the gesture the PB card and the debrief already carry, not a new one. It sits in
    the charts pane, the widest of the four, under a prose body that stands on its own when the
    button is absent. `set_action` builds the button on its first use (an absent slot is still not
    constructed) and shows or hides it with its own gap; a click emits `actionTriggered`.

    `owns_pane` decides the SURFACE, and it is the whole of D2-07: True paints the card (the
    `card="true"` dynamic property → `QWidget#EmptyState[card="true"]`), False leaves the canvas
    showing. It is a property of the SITE — does this state replace a panel's content, or float on
    the window? — so two tabs of one panel can no longer disagree about it by accident.

    `Qt.WA_StyledBackground` IS SET EXPLICITLY and the line is load-bearing. QStyleSheetStyle sets
    it for you only when `metaObject() == QWidget::staticMetaObject` — a BARE QWidget — so a QWidget
    SUBCLASS silently stops painting its QSS background while `palette()` cheerfully reports the
    rule's colour. That cost three widgets in PR #185; `PanelHeader.__init__` above carries the full
    note. The card is proved from the WINDOW COMPOSITE in tests/test_state_surfaces.py, never from a
    child `grab()`, because a child grab reads the colour out of the palette and would report
    success against a widget that composited nothing.

    THE MEASURE CAP IS ON THE LABELS, not on a wrapper widget, for the reason `PanelToolbar._mount`
    gives for using a nested LAYOUT: the theme's base rule paints every bare `QWidget` with the
    CANVAS colour, so a wrapper column inside the card would punch a canvas-coloured hole in it.
    """

    actionTriggered = Signal()

    def __init__(self, title: str, body: str = "", *, icon: str | None = None,
                 owns_pane: bool = True, parent=None):
        super().__init__(parent)
        self.action_button: QPushButton | None = None
        self._action_gap = None
        self.setObjectName("EmptyState")
        # See the class prose: a QWidget SUBCLASS paints its QSS box only when told to.
        self.setAttribute(Qt.WA_StyledBackground, True)
        # The app's own dynamic-property idiom (app.py._set_dragover): the string, or None to
        # remove the property entirely, so the [card="true"] selector simply stops matching.
        self.setProperty("card", "true" if owns_pane else None)

        column = QVBoxLayout(self)
        # SPACE_XL is documented as "a page's own breathing room (empty states, dialog bodies)" —
        # this is the surface that sentence was written about. It was already what the QSS rule
        # this object replaces spent as `padding`, so no state's inset moves.
        column.setContentsMargins(theme.SPACE_XL, theme.SPACE_XL, theme.SPACE_XL, theme.SPACE_XL)
        # Every gap is stated below, one addSpacing per boundary, so the rhythm cannot drift as
        # slots come and go — a layout `spacing` would silently apply itself to whichever pairs
        # happened to exist.
        column.setSpacing(0)
        column.setAlignment(Qt.AlignCenter)

        # EVERY GAP IS A SPACER ITEM WITH A HANDLE, and the handles are why. Both gaps sit next to a
        # slot that a LIVE surface hides and shows — the Library dialog's two senses differ by
        # exactly the icon, and "Forget all recordings" flips between them with the dialog open — so
        # the air has to go with the slot or the object leaves the hole it exists to prevent
        # (Coaching's stray 11 px gap was a 7x14 empty header label nobody could see).
        #
        # The obvious spelling, giving each slot its gap as its own contentsMargins, was tried and
        # MEASURED WRONG: a QSS rule that reaches a QLabel rewrites that label's contents margins
        # from the rule's own box, and it does not do so uniformly. On the shipped render four
        # panels kept `[0, 8, 0, 0]` on the body while the map's floating card — same object, same
        # rule — came back `[0, 0, 0, 0]` and stood its title directly on its body. Suspect the
        # stylesheet first: a spacer item is layout state, and no rule can reach it.
        self.icon_label = None
        self._icon_gap = None
        if icon:
            self.icon_label = QLabel(self)
            self.icon_label.setPixmap(theme.icon(icon, color=theme.C.text_muted)
                                      .pixmap(theme.ICON_PX, theme.ICON_PX))
            self.icon_label.setAlignment(Qt.AlignCenter)
            # A pixmap has no text for a screen reader; the title says the same thing, so the mark
            # is decorative and named after it rather than left anonymous.
            self.icon_label.setAccessibleName(title)
            column.addWidget(self.icon_label, 0, Qt.AlignHCenter)
            column.addSpacing(theme.SPACE_M)
            self._icon_gap = column.itemAt(column.count() - 1)

        self.title = QLabel(title, self)
        self.title.setProperty("role", "EmptyTitle")
        self.title.setAlignment(Qt.AlignCenter)
        self.title.setWordWrap(True)
        self.title.setMaximumWidth(theme.EMPTY_MEASURE_PX)
        column.addWidget(self.title, 0, Qt.AlignHCenter)

        self.body = WrapLabel(body, self)
        self.body.setProperty("role", "EmptyBody")
        self.body.setAlignment(Qt.AlignCenter)
        self.body.setMaximumWidth(theme.EMPTY_MEASURE_PX)
        column.addSpacing(theme.SPACE_S)
        self._body_gap = column.itemAt(column.count() - 1)
        column.addWidget(self.body, 0, Qt.AlignHCenter)
        self._show_body(bool(body))

    def resizeEvent(self, event):
        """Set both text slots to the measure: everything the pane can give, up to the cap.

        THE CAP ALONE DOES NOT PRODUCE A MEASURE, which is what measuring the ported states showed.
        `setMaximumWidth` is a ceiling; the FLOOR is the label's own size hint, and a word-wrapped
        QLabel's hint is `QLabelPrivate::sizeForWidth`'s heuristic — it wraps the text into a
        roughly square block rather than a line. Under a centring layout (which gives an aligned
        item `min(available, maximum, sizeHint)`) that heuristic wins, so the Coaching panel's
        two-sentence body set 30 characters per line inside a 440 px allowance: capped at one
        number and still not set to one measure, 30 characters being as far below the readable
        band as 138 was above it.

        Pinning the width here is what makes the cap a measure. It is width-driven and monotone —
        the value depends only on this widget's own width — so it cannot oscillate, and in a pane
        narrower than the cap it simply yields the pane. That last clause is only true because of
        `minimumSizeHint` below: `setFixedWidth` pins a MINIMUM as well as a maximum, and a
        minimum is what a pane cannot shrink past."""
        super().resizeEvent(event)
        room = max(0, self.width() - 2 * theme.SPACE_XL)
        measure = min(room, theme.EMPTY_MEASURE_PX)
        for label in (self.title, self.body):
            if label.width() != measure:
                label.setFixedWidth(measure)

    def minimumSizeHint(self):
        """The narrowest this state can be — WITHOUT the measure, which is not a minimum.

        THE MEASURE WAS A ONE-WAY RATCHET, and this is the line that stops it. `resizeEvent` pins
        the labels with `setFixedWidth`, which sets `minimumWidth` as well as `maximumWidth`;
        `qSmartMinSize` reads an explicit minimum straight through, so the layout's minimum became
        `measure + 2*SPACE_XL` — up to 488 px — and a pane cannot shrink below its child's
        minimum. The measure therefore only ever went UP: on a zero-lap recording, opening at
        1440 and dragging back to 1280 left the lap pane at 488 px where a window OPENED at 1280
        gives 457, and the window's own resize floor moved 1018 -> 1049 px and never returned.
        One recording, three minimums (929 / 1018 / 1049), decided by resize history. The Stats
        tab — the one zero-lap surface #195 deliberately kept off this object — ratcheted 0 px,
        which is what named the object as the cause.

        A CAP BOUNDS CONTENT; IT MUST NOT BOUND THE WIDGET. So the width reported here is the
        narrowest the SLOTS can wrap to — the LONGEST WORD, which is what a word-wrapped QLabel
        reports for itself when nobody has pinned it, and exactly what the plain QLabels this
        object replaced reported before #195 — plus the state's own inset. `resizeEvent` then
        re-derives the measure at whatever width the pane hands over, so the promise the docstring
        above makes ("in a pane narrower than the cap it simply yields the pane") is now true at
        every width, not only at widths the pane has never exceeded.

        The longest word is measured HERE rather than read off `QLabel.minimumSizeHint()`, and
        that is not a preference: `QLabelPrivate::sizeForWidth` opens with
        `if (q->minimumWidth() > 0) w = qMax(w, q->minimumWidth())`, so once `setFixedWidth` has
        pinned the label its own `sizeForWidth(0)` — the call that would answer "longest word" —
        is answered at the PINNED width instead, and the label reports the measure back as its
        minimum. Asking Qt would have returned the ratchet.

        The HEIGHT is taken from the real layout minimum: the wrapped body's height is genuinely a
        minimum (`WrapLabel` re-asserts it on every resize) and nothing about the measure inflates
        it. Only the width is the ratchet.

        Neither `setMaximumWidth` alone nor a stretch policy is the answer here, and both were
        measured: under a centring layout an aligned item takes `min(available, maximum,
        sizeHint)`, and a wrapping QLabel's `sizeHint` is `sizeForWidth`'s roughly-square block —
        which is how the first port of this object set 196 px inside a 440 px allowance. The pin
        stays; what goes is its leak into the minimum."""
        hint = super().minimumSizeHint()
        wrapped = max(_longest_word_px(self.title),
                      _longest_word_px(self.body) if self.body.isVisible() else 0,
                      self.icon_label.minimumSizeHint().width()
                      if self.icon_label is not None and self.icon_label.isVisible() else 0)
        return QSize(min(hint.width(), wrapped + 2 * theme.SPACE_XL), hint.height())

    def _show_slot(self, widget, gap, gap_px: int, on: bool) -> None:
        """Show/hide one optional slot AND its own gap, so neither can outlive the other."""
        widget.setVisible(on)
        if gap is not None:
            gap.changeSize(0, gap_px if on else 0)
            self.layout().invalidate()

    def _show_body(self, on: bool) -> None:
        self._show_slot(self.body, self._body_gap, theme.SPACE_S, on)

    def set_icon_visible(self, on: bool) -> None:
        """Show/hide the mark and the air under it together. The Library dialog is the one caller:
        its empty-INDEX sense is about the app and carries the folder, its no-filter-match sense is
        about the filter and does not."""
        if self.icon_label is not None:
            self._show_slot(self.icon_label, self._icon_gap, theme.SPACE_M, on)

    def set_state(self, title: str, body: str = "") -> None:
        """Rewrite both slots. One call, because a state is a PAIR — a title with a stale body is
        how the Corners page came to tell a user to select a lap on a recording that has none."""
        self.title.setText(title)
        self.body.setText(body)
        self._show_body(bool(body))

    def set_action(self, text: str | None, tooltip: str = "") -> None:
        """Offer one action under the body (`text`), or take it away (None). See the class prose:
        the button is built on the first offer, and hidden with its gap, never left as a ghost."""
        if text is None:
            if self.action_button is not None:
                self._show_slot(self.action_button, self._action_gap, theme.SPACE_M, False)
            return
        if self.action_button is None:
            column = self.layout()
            column.addSpacing(theme.SPACE_M)
            self._action_gap = column.itemAt(column.count() - 1)
            self.action_button = QPushButton(text, self)
            self.action_button.setAutoDefault(False)
            self.action_button.setDefault(False)
            self.action_button.clicked.connect(self.actionTriggered)
            column.addWidget(self.action_button, 0, Qt.AlignHCenter)
        self.action_button.setText(text)
        self.action_button.setToolTip(tooltip)
        self._show_slot(self.action_button, self._action_gap, theme.SPACE_M, True)

    def text(self) -> str:
        """Everything this state SAYS, as one string — the shape the QLabel placeholders it
        replaced had, so a guard (and the tests that predate the object) can read a state's whole
        copy without knowing how many labels it is made of."""
        return f"{self.title.text()}\n\n{self.body.text()}" if self.body.text() \
            else self.title.text()


class Tile(QWidget):
    """One STAT TILE: a value in the mono face over a dim caption naming it. `set()` rewrites both.

    Promoted out of `stats_panel._Tile`, where the app's whole "a number and what it is" pattern had
    been living privately. It is the Stats page's unit of composition — ~30 of them — and it is the
    shape the Library and Coaching pages want too, so it belongs with the rest of the vocabulary
    rather than inside the one page that got there first.

    THE TYPE PAIR IS THE POINT, and it is why the value carries `theme.EMPHASIS`: a tile is legible
    only if the value outranks its own caption, and before the type scale had a step between BODY
    and HERO both painted at 13 px (the base QSS `font-size` outranks a `setFont`), so nothing but
    colour separated "1:08.771" from "best lap". EMPHASIS was discovered here and named in theme;
    this is where the discovery is now spent.

    The value-to-caption gap is SPACE_XXS — the sub-step, which exists for exactly this: a gap
    WITHIN one element, where anything larger would read as two stacked things instead of one."""

    def __init__(self, caption: str, parent=None):
        super().__init__(parent)
        self.value = QLabel(DASH)
        self.value.setFont(theme.mono_font(theme.EMPHASIS, theme.W_SEMIBOLD))
        self.caption = QLabel(caption)
        self.caption.setFont(theme.ui_font(theme.CAPTION))
        self.caption.setProperty("role", "Note")
        lay = QVBoxLayout(self)
        lay.setContentsMargins(0, 0, 0, 0)
        lay.setSpacing(theme.SPACE_XXS)
        lay.addWidget(self.value)
        lay.addWidget(self.caption)
        self._claim_ink_height()

    def set(self, value: str | None, caption: str | None = None):
        self.value.setText(value if value else DASH)
        self._claim_ink_height()
        if caption is not None:
            self.caption.setText(caption)

    def _claim_ink_height(self) -> int:
        """Give the value label the height this TYPE STEP's ink needs — one number for every tile.

        THE RESIDUAL PR #189 COULD NOT REACH, in numbers. That PR's rule is about FALLBACK — a
        character in a user-visible string must be drawn by the app's own face — and it measured
        that Inter genuinely carries ⊘ (U+2298), so the mark stays TEXT. What it could not fix from
        there is that Inter's ⊘ is TALLER THAN ITS OWN LINE BOX at every step of the type scale:
        at EMPHASIS its tight bounding rect is 21 px against a 19 px line (ascent 15 + descent 4),
        and it overshoots by exactly one pixel at each end. Everywhere else in the app that costs
        nothing, because every other ⊘ sits in a 24 or 28 px table row. The Stats laps tile is the
        one surface whose box IS the line height with nothing around it, so it was the one place
        the apex and base arcs were sliced off — measured from the window composite, ink filling
        rows 0..18 of a 19 px box for a glyph that wants 21.

        A QLabel's sizeHint takes `QFontMetrics::height()`, which is a FONT property (ascent +
        descent) and knows nothing about the string. `tightBoundingRect` is the string's real ink.
        Taking the larger of the two is the whole fix, and it is general: it does not name ⊘, it
        does not care which mark a future tile prints, and it costs nothing (the max is the line
        box) for the ~30 tiles whose value is digits.

        It deliberately does NOT split the run across two mechanisms. `25 · 24 ⊘ · 3 ⚠` is one ink
        run in one face; turning the ⊘ into an icon pixmap while the ⚠ two characters later stayed
        text would make one line out of two vocabularies, which is the defect #189 exists to
        prevent, not a fix for it.

        AND IT IS CLAIMED ON THE TYPE STEP, NOT ON THE STRING, which is the half PR #194 got
        wrong. Measured per string, the height is whatever THIS tile happens to print: on a
        recording whose laps tile reads `25 · 24 ⊘` that tile asked for 37 px while its two
        row-mates asked for 35, and a shared grid row is as tall as its tallest member — so the
        ⊘ tile's caption sat 2 px below both neighbours' and `Tile.sizeHint` stopped being one
        number (28 of 28 tiles at 35 px was a measured property of this class, and #194 made it
        false). The row is a ROW; its height cannot depend on which of its cells has data.

        So the ink is measured over `VALUE_INK`, every mark the tile vocabulary can print, once
        per font rather than once per string. Every tile then claims the same height whatever it
        is showing, the 2 px is paid by all of them or by none, and a tile that later starts
        printing a ⊘ cannot move its neighbours. It stays a MEASUREMENT — on a face whose marks
        fit their own line box the max is `fm.height()` and nothing is spent."""
        fm = self.value.fontMetrics()
        key = self.value.font().toString()
        need = _VALUE_INK_H.get(key)
        if need is None:
            need = max(fm.height(), fm.tightBoundingRect(VALUE_INK).height())
            _VALUE_INK_H[key] = need
        if self.value.minimumHeight() != need:
            self.value.setMinimumHeight(need)
        return need


class PanelHeader(QWidget):
    """A panel's IDENTITY row — what this panel IS, what it is showing right now, and ⛶.

    WHY THIS EXISTS. Every panel header in the app already went through one shared builder, and the
    four panels still stood at four different heights (32 / 38 / 43 / 43 before the spatial tokens,
    36 / 36 / 36 / 38 after them), because the builder set MARGINS and never a HEIGHT: the bar was
    as tall as whichever control happened to be tallest — a ``QTabBar`` here, a ``QPushButton``
    there, the 30 px hero ``#DiffBox`` in the charts panel. Four panels, four heights, by accident,
    and nothing in the code you could point at and call wrong. So the height is DECLARED here
    (``theme.PANEL_HDR_H``) and every child is vertically centred inside it: adding a control to a
    header can no longer move the header.

    THREE SLOTS, NOT TWO, and the middle one is the point. The charts panel's hero Δ readout is a
    live VALUE, not a control — it is the number you read while the video plays — so it belongs
    with the identity that names it ("SPEED · Δ TO IDEAL" followed by the Δ it is talking about),
    not in a row of buttons. The lap panel's quality badge is the same kind of thing: a status chip
    about the data under the tabs. Both sit in ``status``, immediately after the identity they
    qualify, which is why this class does not simply take ``*widgets``.

        identity · status* · ‹stretch› · trailing

    Everything that ACTS goes in a `PanelToolbar` below instead. That separation is what let the
    charts panel's four-tier degradation ladder (a measured width budget, an ``eventFilter`` and a
    label that could vanish entirely) be deleted rather than maintained: identity and controls no
    longer share one width budget, so identity never has to lose.

    `identity` is a string (wrapped in a BarLabel) or a widget (the lap panel's `QTabBar`, whose
    tabs ARE its identity). `trailing` is the panel's ⛶ maximize button, right-aligned in all four
    panels by construction rather than by four call sites agreeing.
    """

    #: Height available to a child once the row's own vertical margins are paid.
    CONTENT_H = theme.PANEL_HDR_H - 2 * theme.SPACE_XXS

    def __init__(self, identity, *, status=(), trailing=None, parent=None):
        super().__init__(parent)
        # The existing themed role: surface background + the bottom hairline every panel header has
        # worn since the app had panels.
        self.setProperty("role", "PanelHeader")
        # ...AND THE BAR HAS TO BE TOLD TO PAINT IT. QStyleSheetStyle::polish sets
        # WA_StyledBackground for you only when `w->metaObject() == &QWidget::staticMetaObject` —
        # a BARE QWidget. A QWidget SUBCLASS honours neither the background nor the border, and
        # says nothing: the role is set, the rule matches, `palette()` even reports the rule's
        # colour, and the bar composites the canvas behind it. That is what happened here. These
        # bars were bare `QWidget()`s built by `central_view._header_bar` and DID paint; promoting
        # them to this class silently flattened all four panel headers and both toolbars to canvas
        # — no surface, no hairline, no visible extent for the "double-click the header" target.
        # Anything QLabel/QPushButton-derived draws its own box and never needs this line, which is
        # why every other #Name rule in the app just works (the dialogs' QLabel PanelHeaders among
        # them). tests/test_inline_styles.py's check 5 now holds every QWidget subclass the QSS
        # gives a box to this rule.
        self.setAttribute(Qt.WA_StyledBackground, True)
        # DECLARED. setFixedHeight also pins the vertical size policy, so a QVBoxLayout can neither
        # stretch this row nor squeeze it.
        self.setFixedHeight(theme.PANEL_HDR_H)
        # SPACE_XXS vertically, not SPACE_XS: the hero readout is 31 px tall in Inter at HERO/600
        # (its font, not a padding we could trim), and a SPACE_XS inset would leave 28 and clip the
        # live number top and bottom. SPACE_XXS leaves CONTENT_H = 32, which
        # clears the tallest thing any header carries and still centres a CTRL_H control.
        row = QHBoxLayout(self)
        row.setContentsMargins(theme.SPACE_S, theme.SPACE_XXS, theme.SPACE_S, theme.SPACE_XXS)
        row.setSpacing(theme.SPACE_S)

        if isinstance(identity, str):
            label = QLabel(identity)
            label.setProperty("role", "BarLabel")
            identity = label
        self.identity = identity
        self.status = tuple(status)
        self.trailing = trailing

        for w in (identity, *self.status):
            self._add(row, w)
        row.addStretch(1)
        if trailing is not None:
            self._add(row, trailing)

    @staticmethod
    def _add(row: QHBoxLayout, w: QWidget) -> None:
        """Add one child at its own natural height, vertically centred.

        The alignment is load-bearing, not cosmetic. Without it a QBoxLayout stretches any child
        whose vertical policy allows it to the full row height — which is how the quality badge, a
        CHIP with its own tint, border and radius, shipped as a 28 px slab in a 36 px bar instead of
        the 20 px pill the stylesheet draws. Aligned, every child paints the size it asks for and
        the row's declared height is the only thing that decides how tall the header is."""
        row.addWidget(w, 0, Qt.AlignVCenter)


class PanelToolbar(QWidget):
    """A panel's CONTROL row — the things you click, under the header.

    Three panels have one (map: line channel · snap · add/reset sector; charts: the hero's
    reference toggle · the two chart toggles · the x-axis mode; video: the transport), and a panel
    without controls does not get an empty strip.

    TWO GROUPS AROUND THE STRETCH, not one right-aligned run. The map and charts toolbars are pure
    right-aligned control runs, which is why this class began as `addStretch(1)` then everything.
    A media transport is not that shape: ▶ and 🔇 act on the picture and belong under its left
    edge, while the view toggles belong opposite them — and the app's only control zone that was
    NOT on a bar was the one that could not be expressed here. `leading` is the group before the
    stretch; `*controls` stays the group after it, so the two existing toolbars are unchanged.

    A GROUP IS A TUPLE, and it is a LAYOUT rather than a wrapper widget. Passing a tuple of
    widgets puts them in a nested row at SPACE_XS — "these are one idea" — while everything else
    in the bar stays SPACE_S apart, which is what stops five transport buttons reading as one
    undifferentiated run. It is not a wrapper QWidget because the theme's base rule paints every
    BARE QWidget with the canvas colour (a wrapper would punch a canvas hole in the bar's own
    surface) and a QWidget SUBCLASS silently paints nothing at all — see the long note in
    PanelHeader.__init__. A layout has no box, so it has neither problem.

    Every child is pinned to ``theme.CTRL_H`` and to its own sizeHint width:

      * HEIGHT, because "one control height" is otherwise only true by coincidence. Measured under
        the shipped theme, a plain QPushButton and a QComboBox stand at 28 while the three ICONED
        toggles ask for 31 — the icon is taller than the text and the stylesheet's ``min-height``
        can only push a control up, never hold it down. Shipped, `snap_btn` was already being
        silently squeezed from 31 to 28 by the map header's margins while the identical
        `brake_throttle_btn` sat at 30 in the taller charts header. Declaring it makes the three
        agree instead of each landing wherever its container left it.
      * WIDTH (``QSizePolicy.Fixed``), because a QPushButton does not elide — it CENTRE-CLIPS, and
        "Reset sectors" clipped to "et sec" is a destructive action rendered as a non-word. A Fixed
        policy makes the toolbar's honest need part of the panel's minimum width, so the layout
        refuses the squeeze instead of resolving it by clipping. The toolbars need ~509 px (map) and
        ~326 px (charts) against a panel minimum the charts HEADER already sets at ~569, so this
        costs the layout nothing it was not already paying.
    """

    def __init__(self, *controls, leading=(), parent=None):
        super().__init__(parent)
        # Reuses the header's themed role — surface + bottom hairline — so the two rows read as one
        # block of panel chrome with a rule between identity and actions. A `PanelToolbar` role of
        # its own belongs with the rest of the control vocabulary, in the phase that owns theme.py.
        self.setProperty("role", "PanelHeader")
        # A QWidget subclass paints the QSS box only when told to — see the long note in
        # PanelHeader.__init__ for the mechanism and what it cost.
        self.setAttribute(Qt.WA_StyledBackground, True)
        self.setFixedHeight(theme.TOOLBAR_H)
        row = QHBoxLayout(self)
        row.setContentsMargins(theme.SPACE_S, theme.SPACE_XXS, theme.SPACE_S, theme.SPACE_XXS)
        row.setSpacing(theme.SPACE_S)
        #: every control before the stretch, flat (a group's members counted individually)
        self.leading = self._mount(row, leading)
        row.addStretch(1)
        #: every control after the stretch, flat — the original right-aligned run
        self.controls = self._mount(row, controls)

    def _mount(self, row: QHBoxLayout, items) -> tuple:
        """Add each item to `row` and return every control that landed there, FLAT.

        An item is a control, or a TUPLE of controls that are one idea (see the class docstring).
        The flat return is what lets a guard assert "every control in a toolbar shares one height"
        without having to know which of them were grouped."""
        flat = []
        for item in items:
            if isinstance(item, (tuple, list)):
                group = QHBoxLayout()
                group.setContentsMargins(0, 0, 0, 0)
                group.setSpacing(theme.SPACE_XS)
                # MOUNT THE GROUP BEFORE FILLING IT. `QLayout::addWidget` -> `addChildWidget` does
                # two things: drop the widget from whatever layout currently holds it, AND reparent
                # it onto `parentWidget()`. A free-standing QHBoxLayout has no `parentWidget()`, so
                # only the first half runs — the widget is orphaned from its old layout and given no
                # new parent. Qt prints nothing and the tree looks correct once __init__ returns,
                # which is exactly why it is invisible to a structural test. The identical shape in
                # `_PaneCell.__init__` half-moved the LIVE primary PlayerPane and SIGSEGVd the
                # compare toggle after a few dozen cycles (5 of 6 processes; PR #200), crashing in
                # `SignalManager::retrieveMetaObject` while constructing an unrelated QObject.
                # Here it is latent only because every caller today passes a fresh, unparented
                # control — but the signature accepts any widget, so the first caller that hands
                # over a mounted one gets that crash. One line's position is the whole fix.
                row.addLayout(group)
                for c in item:
                    self._pin(c)
                    group.addWidget(c, 0, Qt.AlignVCenter)
                    flat.append(c)
            else:
                self._pin(item)
                row.addWidget(item, 0, Qt.AlignVCenter)
                flat.append(item)
        return tuple(flat)

    @staticmethod
    def _pin(c: QWidget) -> None:
        """One control at the one control height and its own honest width (see the class prose)."""
        c.setFixedHeight(theme.CTRL_H)
        c.setSizePolicy(QSizePolicy.Fixed, QSizePolicy.Fixed)
