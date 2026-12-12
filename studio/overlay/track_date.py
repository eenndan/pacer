"""WHERE AND WHEN: one static line naming the track and the date, under the lap strip (or the tower).

A clip sent to someone says "LAP 6  0:51.128  Δbest +6.18" — a lap, a time and a gap, from nowhere
(wave 46). This element adds the one line the lap card heads itself with: the track name and the
recording's date, `export_data.track_date_line` — "Synthetic demo circuit · 2026-11-14", the date
alone where the session has no track name, the name alone where it has no date, and NOTHING where it
has neither (no "Unknown track", no guessed day: nothing invented).

STATIC FOR THE WHOLE CLIP (refusals #24–#28: no fade, no slide-in, no timed appearance). It is
rendered ONCE in `prepare` to an image and blitted per frame: the same pixels on the first frame,
the last and every one between, run-up and run-off included, as the honesty stamp is.

WHERE IT SITS. Under the top-left block — the Classic strip and its honesty stamp, or Broadcast's
tower (with its LAST line's room) and its stamp, or, in portrait Broadcast, the full-width Δ bar
under them — at the strip's own text indent, so it reads as that block's last line. Its width is
whatever the row leaves: the safe area's right edge, or the near edge of a plate sharing the row
(the g-meter, in every frame this app offers); a plate it would sit on moves it down past it. Where
even the shortest form cannot fit the frame (`export_data.track_date_shortest`) it sits the export out with `SKIPPED`,
which the finished box shows. It publishes its rect (`occupies[TITLE]`) so the corner cards, which
rise from the bottom-left, keep clear of it.

ELIDED AS THE LAP CARD ELIDES ITS TITLE: the TRACK NAME is cut at its end with an ellipsis
(`Qt.ElideRight`, the card's `_fit_title` last step) where the row is too short for it; the date is
never cut (" · 2026-11-14" is kept whole, and a name that cannot keep even one letter leaves the
date alone). The card can also shrink its title first; a burned overlay has one size per frame
(the plates are fractions of the short side), so this line keeps its size and only elides.

SIZE: the strip's own label face and size (Classic) — so its capitals are exactly the pill's
capitals — or the tower header's (Broadcast), whichever is larger there. THE LOOK follows each
style's own rule: Classic draws it like the honesty stamp beside it, haloed with no backing (a third
box in the top-left corner would make Classic read as boxed again, `export_video._paint_stamp`);
Broadcast puts every text on a plate (`broadcast._plate`), so this one gets one too.
"""
from __future__ import annotations

import math

from PySide6.QtCore import QPointF, QRectF, Qt
from PySide6.QtGui import QFontMetricsF, QPainter

from studio import export_data
from studio.export_palette import EXPORT
from studio.overlay import LAYER_TOP, STAMP, TITLE, ElementContext, layout
from studio.overlay.broadcast import BroadcastElement, _image, _plate

SKIPPED = "The track and date line did not fit this frame size, so this export has none."


def place(x: float, top: float, h: float, min_w: float, plates, safe: QRectF,
          gap: float) -> QRectF | None:
    """The line's rect: at `x`, from `top` down, `h` tall, as wide as its row leaves — the safe
    area's right edge, or `gap` short of a plate sharing the row with at least `min_w` before it.
    A plate starting closer than that moves the line below it. None when it would leave the safe
    area (the frame is too short for it) or the row is narrower than `min_w`."""
    y = top
    for _ in range(len(plates) + 1):
        band = QRectF(x, y, max(0.0, safe.right() - x), h)
        if band.bottom() > safe.bottom() + 1e-6 or band.width() < min_w:
            return None
        right, below = safe.right(), None
        for q in plates:
            if q.isEmpty() or not q.intersects(band.adjusted(0, -gap, gap, gap)):
                continue
            if q.left() - gap >= x + min_w:
                right = min(right, q.left() - gap)
            else:
                below = max(below or q.bottom(), q.bottom())
        if below is None:
            return QRectF(x, y, right - x, h)
        y = below + gap
    return None


class TrackDateElement:
    name = "track_date"
    layer = LAYER_TOP
    skipped: str | None = None

    def prepare(self, ctx: ElementContext) -> bool:
        from studio import export_video as ev  # deferred: export_video imports this package
        track, date = export_data.track_date_parts(ctx.session)
        if not (track or date):
            return False
        cfg = ctx.spec.config
        u = float(min(ctx.out_w, ctx.out_h))
        sh = max(cfg.strip_h_frac * u, ev._MIN_STRIP_H_PX)       # the Classic strip's height
        styled = BroadcastElement.name in cfg.elements
        px = sh * 0.54                                            # the strip label's face
        if styled:
            px = max(px, layout.TOWER_HEAD * u * 0.62)            # the tower header's
        self.px = px
        font = ev._font(px, bold=True)
        fm = QFontMetricsF(font)
        k = sh / 44.0                                             # the strip's own stroke scale
        strip, stamp = ctx.plates["strip"], ctx.plates[STAMP]
        top = max(strip.bottom(), stamp.bottom() if not stamp.isEmpty() else strip.bottom())
        if styled:
            pad_h, pad_v, gap = layout.TOWER_PAD * u, 0.25 * px, layout.GAP * u
            text_x = strip.x() + pad_h
        else:
            # Classic: the text starts at the strip label's own indent, as the stamp's does.
            pad_h, pad_v, gap = 0.0, 0.0, sh * ev._STAMP_GAP_FRAC
            text_x = strip.x() + sh * ev._STRIP_PAD_L_FRAC
        h = fm.height() + 2 * pad_v
        plates = [q for n, q in ctx.plates.items() if n not in ("strip", STAMP)]
        x0 = strip.x() if styled else text_x
        min_w = fm.horizontalAdvance(export_data.track_date_shortest(track, date)) + 2 * pad_h
        box = place(x0, top + gap, h, min_w, plates, ctx.safe, gap)
        text = "" if box is None else export_data.fit_track_date(
            track, date, box.width() - 2 * pad_h, fm.horizontalAdvance,
            lambda t, w: fm.elidedText(t, Qt.ElideRight, max(0.0, w)))
        if not text:
            self.skipped = SKIPPED
            return False
        w = fm.horizontalAdvance(text) + 2 * pad_h
        self.rect = QRectF(box.x(), box.y(), w, h)
        self.text = text
        self.drawn = export_data.track_date_drawn(text, date)   # left to right, whatever script
        # Once: the line as an image (the halo and shadow reach past the advance), blitted per frame.
        reach = math.ceil(2.2 * k + 2.0)
        img, p = _image(w + 2 * reach, h + 2 * reach)
        if styled:
            _plate(p, QRectF(1 + reach, 1 + reach, w, h), k)
        ev._draw_text(p, QPointF(1 + reach + pad_h, 1 + reach + pad_v + fm.ascent()), self.drawn,
                      font, EXPORT.text, halo=2.2 * k)
        p.end()
        self._img = img
        self._at = QPointF(box.x() - 1 - reach, box.y() - 1 - reach)
        self.occupies = {TITLE: QRectF(self.rect)}
        return True

    def paint(self, p: QPainter, vals) -> None:
        p.drawImage(self._at, self._img)
