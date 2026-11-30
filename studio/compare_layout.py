"""Which way a compare lays its two videos out: side by side or stacked, by measurement.

THE COMPARE IS THE PRODUCT'S EVIDENCE, and its two pictures used to be the smallest thing on the
screen. The two-pane stage always split the video panel side by side, so in a tall, narrow panel
each 16:9 picture filled a third of its pane (1100x1300: 242x136 in 242x378, 64 % letterbox) while
stacking the two would have given each 313x176. This module answers, from the panel's rectangle,
the footage's aspect ratio and the stage's own chrome, which orientation gives the LARGER picture,
and how large it is — so `VideoView` lays the panes out the way that measures bigger, not by habit.

WHAT A PANE COSTS, in each orientation (the numbers are `VideoView`'s, handed in as `Chrome`):

  * side by side — the panel is split across its width by the splitter handle; each pane spends
    its identity strip's height (one row or two, by the strip's own width budget) and the video's
    horizontal handle inset; the seam Δ sits under both panes, at the stage's layout gap.
  * stacked — each pane is the panel's full width (so its strip usually fits on one row); the
    height is split by the handle, and the seam Δ sits between the two pictures (inside pane A's
    cell, under its video: where the eye crosses from one picture to the other).

THE HYSTERESIS. With `current` given (a resize of a compare already on screen), the orientation
changes only when the other one's picture is more than `HYSTERESIS` (10 %) larger in each
dimension, so dragging a window edge back and forth across the break-even point does not flip the
panes on every pixel; with no `current` (a compare opening), the larger picture wins outright and
a tie stays side by side. Stacked is also never chosen when it would leave a picture under
`MIN_PICTURE_H`: at that size neither layout shows much, and side by side is the one the rest of
the app's layout was tuned around.

Qt-free and pacer-free (plain ints and floats), so the choice is testable without a window.
"""
from __future__ import annotations

from dataclasses import dataclass

SIDE_BY_SIDE = "side"
STACKED = "stacked"

#: A 16:9 picture when the footage's own shape is not known yet (no frame decoded, no media).
DEFAULT_ASPECT = 16 / 9

#: The other orientation must beat the current one's picture by MORE than this fraction, in each
#: dimension, before a resize flips the panes (the rule in the module prose).
HYSTERESIS = 0.10

#: THE FLOOR UNDER EACH COMPARE PICTURE, in px of height. Without one the panes' cells are
#: `Ignored`/`Expanding` around a QVideoWidget whose minimum is 0, so the video panel's minimum is
#: its chrome alone (scrub bar, transport, the strips and the seam) and the left column's vertical
#: splitter could hand it exactly that: the strips and the seam on screen, and 0 px of picture
#: between them. 54 px is a 96x54 16:9 picture (72x54 at 4:3): the most the window's own minimum
#: can afford without growing — at that minimum (1069x544 on the demo) the left column needs 441
#: px against the 498 the map and charts column already holds the window to, 57 px of slack, and
#: this spends 54 of it (measured: 56 keeps the minimum, 60 raises it to 547).
MIN_PICTURE_H = 54


@dataclass(frozen=True)
class Chrome:
    """What the two-pane stage spends besides the pictures, in px — `VideoView` measures these
    from its live widgets (`VideoView.compare_chrome`)."""
    handle: int          # the splitter handle between the panes
    inset: int           # the video's horizontal inset on EACH side, inside its cell
    seam_h: int          # the seam Δ bar's declared height
    seam_gap: int        # the stage layout's gap between the splitter and the seam (side by side)
    strip_one_h: int     # a pane strip's height on one row
    strip_two_h: int     # ...and on two rows
    strip_need: int      # the cell width below which the strip takes two rows

    def strip_h(self, cell_w: int) -> int:
        return self.strip_one_h if cell_w >= self.strip_need else self.strip_two_h


@dataclass(frozen=True)
class Choice:
    """The orientation to lay the panes out in, and the picture each pane then shows."""
    orientation: str                 # SIDE_BY_SIDE or STACKED
    picture: tuple[int, int]         # (w, h) of each pane's picture in that orientation
    side: tuple[int, int]            # what side by side would show
    stacked: tuple[int, int]         # what stacked would show


def fit(width: int, height: int, aspect: float) -> tuple[int, int]:
    """The largest `aspect` picture (w / h) inside a `width` x `height` box, aspect kept: what a
    video surface paints, letterboxed or pillarboxed."""
    if width <= 0 or height <= 0 or aspect <= 0:
        return 0, 0
    if width / height > aspect:
        return int(height * aspect), height
    return width, int(width / aspect)


def side_by_side_picture(width: int, height: int, aspect: float, chrome: Chrome) -> tuple[int, int]:
    """Each pane's picture with the panes side by side in a `width` x `height` stage."""
    cell_w = (width - chrome.handle) // 2
    box_w = cell_w - 2 * chrome.inset
    box_h = height - chrome.seam_h - chrome.seam_gap - chrome.strip_h(cell_w)
    return fit(box_w, box_h, aspect)


def stacked_picture(width: int, height: int, aspect: float, chrome: Chrome) -> tuple[int, int]:
    """Each pane's picture with the panes stacked in a `width` x `height` stage. The seam is in
    pane A's cell, so the two cells are split to give the two PICTURES the same height."""
    box_w = width - 2 * chrome.inset
    box_h = (height - chrome.handle - chrome.seam_h) // 2 - chrome.strip_h(width)
    return fit(box_w, box_h, aspect)


def choose(width: int, height: int, aspect: float | None, chrome: Chrome,
           current: str | None = None) -> Choice:
    """The orientation whose picture is larger in this stage, with the hysteresis against
    `current` the module prose states. `aspect` None means the footage's shape is not known:
    16:9."""
    a = aspect if aspect and aspect > 0 else DEFAULT_ASPECT
    side = side_by_side_picture(width, height, a, chrome)
    stacked = stacked_picture(width, height, a, chrome)
    stacked_ok = stacked[1] >= MIN_PICTURE_H
    if current == STACKED and stacked_ok:
        flip = side[0] > stacked[0] * (1 + HYSTERESIS)
        orientation = SIDE_BY_SIDE if flip else STACKED
    elif current == SIDE_BY_SIDE:
        flip = stacked_ok and stacked[0] > side[0] * (1 + HYSTERESIS)
        orientation = STACKED if flip else SIDE_BY_SIDE
    else:
        orientation = STACKED if stacked_ok and stacked[0] > side[0] else SIDE_BY_SIDE
    return Choice(orientation, stacked if orientation == STACKED else side, side, stacked)
