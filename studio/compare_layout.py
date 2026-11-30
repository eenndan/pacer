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

WHICH PICTURE IS "LARGER". Each orientation is scored by the SMALLER of its two pictures' areas:
the two panes can carry footage of different shapes (a cross-recording compare), and the layout
that makes one picture much bigger while shrinking the other is not the better comparison. With
one aspect known (pane A's), both panes are given it; with none, 16:9.

THE HYSTERESIS. With `current` given (a resize of a compare already on screen), the orientation
changes only when the other one's score is more than `HYSTERESIS` (5 %) larger in AREA, so
dragging a window edge back and forth across the break-even point does not flip the panes on every
pixel; with no `current` (a compare opening), the larger score wins outright and a tie stays side
by side. THE BOUND, by construction: inside the band the picture left on screen is never more than
1 - 1/1.05 = 4.8 % smaller in area than the other orientation's. (The first cut used 10 % in each
dimension, i.e. 21 % in area, and a 1069x1080 window shrunk from taller kept 222x125 stacked
where side by side gave 242x136: 16 % less picture.) No timer: the rule is a pure function of the
rectangle and the orientation on screen. Stacked is also never chosen when it would leave a picture
under `MIN_PICTURE_H`: at that size neither layout shows much, and side by side is the one the
rest of the app's layout was tuned around.

Qt-free and pacer-free (plain ints and floats), so the choice is testable without a window.
"""
from __future__ import annotations

from dataclasses import dataclass

SIDE_BY_SIDE = "side"
STACKED = "stacked"

#: A 16:9 picture when the footage's own shape is not known yet (no frame decoded, no media).
DEFAULT_ASPECT = 16 / 9

#: The other orientation must beat the current one's score by MORE than this fraction of AREA
#: before a resize flips the panes (the rule and its bound in the module prose).
HYSTERESIS = 0.05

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
    seam_h: int          # the seam Δ bar's declared height (0 while the controller hides it)
    seam_gap: int        # the stage layout's gap above the seam, side by side (0 while hidden)
    strip_one_h: int     # a pane strip's height on one row
    strip_two_h: int     # ...and on two rows
    strip_need: int      # the cell width below which the strip takes two rows

    def strip_h(self, cell_w: int) -> int:
        return self.strip_one_h if cell_w >= self.strip_need else self.strip_two_h


@dataclass(frozen=True)
class Choice:
    """The orientation to lay the panes out in, and the pictures it gives. `side` / `stacked` are
    pane A's picture in each orientation, `side_b` / `stacked_b` pane B's (the same unless pane B's
    footage has a shape of its own)."""
    orientation: str                 # SIDE_BY_SIDE or STACKED
    picture: tuple[int, int]         # (w, h) of pane A's picture in that orientation
    side: tuple[int, int]
    stacked: tuple[int, int]
    side_b: tuple[int, int]
    stacked_b: tuple[int, int]

    def score(self, orientation: str) -> int:
        """The orientation's score: the smaller of its two pictures' areas, in px²."""
        a, b = ((self.stacked, self.stacked_b) if orientation == STACKED
                else (self.side, self.side_b))
        return min(a[0] * a[1], b[0] * b[1])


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
           current: str | None = None, aspect_b: float | None = None) -> Choice:
    """The orientation whose smaller picture is larger in this stage, with the hysteresis against
    `current` the module prose states. `aspect` is pane A's footage shape (w / h), `aspect_b` pane
    B's; an unknown B takes A's, and an unknown A is 16:9."""
    a = aspect if aspect and aspect > 0 else DEFAULT_ASPECT
    b = aspect_b if aspect_b and aspect_b > 0 else a
    side, stacked = (side_by_side_picture(width, height, a, chrome),
                     stacked_picture(width, height, a, chrome))
    side_b, stacked_b = (side_by_side_picture(width, height, b, chrome),
                         stacked_picture(width, height, b, chrome))
    probe = Choice(SIDE_BY_SIDE, side, side, stacked, side_b, stacked_b)
    s_side, s_stacked = probe.score(SIDE_BY_SIDE), probe.score(STACKED)
    stacked_ok = min(stacked[1], stacked_b[1]) >= MIN_PICTURE_H
    if current == STACKED and stacked_ok:
        orientation = SIDE_BY_SIDE if s_side > s_stacked * (1 + HYSTERESIS) else STACKED
    elif current == SIDE_BY_SIDE:
        flip = stacked_ok and s_stacked > s_side * (1 + HYSTERESIS)
        orientation = STACKED if flip else SIDE_BY_SIDE
    else:
        orientation = STACKED if stacked_ok and s_stacked > s_side else SIDE_BY_SIDE
    return Choice(orientation, stacked if orientation == STACKED else side, side, stacked,
                  side_b, stacked_b)
