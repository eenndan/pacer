"""WEB-92: the HTML report's two drawn figures, the lap card and the lap strip — fixtures/report_figures.json.

The desktop's report opens on the lap card (`export_controller.report_card_png` →
`StudioWindow._build_share_card` → `share_card.card_data` + `lap_map_png` + `render_card`) and closes
its Stats on the lap strip (`report_lapstrip_png` → `share_lapstrip.lapstrip_data` +
`render_lapstrip`). Both are QPainter renders of their own (no widget grab). This records what the
REAL painters draw through a paint-device shim: `QPainter` and `QFontMetrics` in the two modules'
namespaces are replaced by recording subclasses (every call still goes to Qt and paints the QImage),
and `_draw_text` by a recorder around the real one, so each line, rect, ellipse, text and image the
painter lays out is kept with its geometry, pen, brush, font and colour — and every text advance and
elision the layout asked QFontMetrics for, which check.mjs hands the web's layout as its measure so
the two layouts are compared on the same metrics (the browser's own metrics draw the real figure,
WEB-91.2).

`sessions`: the four synthetic sessions (dump_tiles.py's loads): the card's and the strip's data
(card_data / lapstrip_data, as plain values), and their ops when the desktop would draw them (the
card under its own gate, the strip under `offered`). `seeded`: CardData / LapStripData built
directly for the branches no session reaches (a stamp, a PB, a tie, no opportunity, a ⚠ best, no
ideal; excluded, dropout, quicker and clipped bars, 30 laps, a median, a too-brief line).
`focus` (WEB-94), per session: the card map's corner marks with each corner in turn as the
opportunity, so its label is placed among others: `label_rect` picks between equally cheap sides on
rounding noise, and one map per session was too few to show it.

Run from the repo root, jailed:
  QT_QPA_PLATFORM=offscreen PACER_APP_SUPPORT_JAIL=1 .pixi/envs/default/bin/python \
      web/src/analysis/dump_report_figures.py [out.json]
"""

import dataclasses
import json
import os
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_oracle  # noqa: E402, F401  (repo root on sys.path, the jail asserted)
import dump_tiles as dt  # noqa: E402

os.environ["TZ"] = "UTC"
time.tzset()

UNIT = "kmh"
OPS: list = []
MEASURE: dict = {}
ELIDE: dict = {}
_IN_TEXT = [False]


def _r(v):
    return round(float(v), 3)


def _font_key(f):
    w = f.weight()
    return f"{f.pixelSize()}|{getattr(w, 'value', w)}"


def _pen(p):
    pen = p.pen()
    from PySide6.QtCore import Qt
    if pen.style() == Qt.NoPen:
        return None
    c = pen.color()
    return [c.name(), _r(c.alphaF()), _r(pen.widthF()), 1 if pen.style() == Qt.DashLine else 0,
            1 if pen.capStyle() == Qt.RoundCap else 0]


def _brush(p):
    from PySide6.QtCore import Qt
    b = p.brush()
    if b.style() == Qt.NoBrush:
        return None
    c = b.color()
    if b.style() == Qt.LinearGradientPattern:
        return ["gradient", 1.0, "gradient"]
    return [c.name(), _r(c.alphaF()), "hatch" if b.style() == Qt.BDiagPattern else "solid"]


def install():
    from PySide6.QtCore import QPointF, QRectF
    from PySide6.QtGui import QFontMetrics, QPainter

    from studio import share_card, share_lapstrip

    class RecFM(QFontMetrics):
        def __init__(self, font):
            super().__init__(font)
            self._k = _font_key(font)

        def horizontalAdvance(self, text, *a):
            v = super().horizontalAdvance(text, *a)
            MEASURE[f"{self._k}|{text}"] = v
            return v

        def ascent(self):
            v = super().ascent()
            MEASURE[f"{self._k}|^ascent"] = v
            return v

        def height(self):
            v = super().height()
            MEASURE[f"{self._k}|^height"] = v
            return v

        def elidedText(self, text, mode, width, *a):
            v = super().elidedText(text, mode, width, *a)
            ELIDE[f"{self._k}|{int(width)}|{text}"] = v
            return v

    def pts(a):
        if len(a) == 2 and isinstance(a[0], QPointF):
            return [_r(a[0].x()), _r(a[0].y()), _r(a[1].x()), _r(a[1].y())]
        return [_r(x) for x in a[:4]]

    def rect(a):
        r = a[0] if isinstance(a[0], QRectF) else QRectF(*a[:4])
        return [_r(r.x()), _r(r.y()), _r(r.width()), _r(r.height())]

    class RecPainter(QPainter):
        def fontMetrics(self):
            return RecFM(self.font())

        def drawLine(self, *a):
            OPS.append({"op": "line", "g": pts(a), "pen": _pen(self)})
            return super().drawLine(*a)

        def drawRect(self, *a):
            OPS.append({"op": "rect", "g": rect(a), "pen": _pen(self), "brush": _brush(self)})
            return super().drawRect(*a)

        def drawRoundedRect(self, *a):
            g = rect(a)
            OPS.append({"op": "rrect", "g": g + [_r(a[1] if isinstance(a[0], QRectF) else a[4])],
                        "pen": _pen(self), "brush": _brush(self)})
            return super().drawRoundedRect(*a)

        def drawEllipse(self, *a):
            c = a[0]
            OPS.append({"op": "ellipse", "g": [_r(c.x()), _r(c.y()), _r(a[1])], "pen": _pen(self),
                        "brush": _brush(self)})
            return super().drawEllipse(*a)

        def drawPixmap(self, *a):
            pm = a[2]
            OPS.append({"op": "image", "g": [_r(a[0]), _r(a[1]), pm.width(), pm.height()]})
            return super().drawPixmap(*a)

        def drawText(self, *a):
            if not _IN_TEXT[0]:
                if isinstance(a[0], QRectF):
                    OPS.append({"op": "textbox", "g": rect(a), "text": a[2], "font": _font_key(self.font()),
                                "color": self.pen().color().name()})
                else:
                    OPS.append({"op": "text", "text": a[-1], "x": _r(a[0].x()), "y": _r(a[0].y()), "right": None,
                                "font": _font_key(self.font()), "color": self.pen().color().name()})
            return super().drawText(*a)

        def drawPolyline(self, *a):
            OPS.append({"op": "polyline", "n": len(a[0]) if hasattr(a[0], "__len__") else a[1]})
            return super().drawPolyline(*a)

        def drawPath(self, *a):
            OPS.append({"op": "path", "pen": _pen(self), "brush": _brush(self)})
            return super().drawPath(*a)

        def drawPolygon(self, *a):
            OPS.append({"op": "polygon", "g": [v for q in a[0] for v in (_r(q.x()), _r(q.y()))], "pen": _pen(self),
                        "brush": _brush(self)})
            return super().drawPolygon(*a)

    real_draw_text = share_card._draw_text

    def rec_text(p, x, y, text, font, colour, *, align_right_at=None):
        OPS.append({"op": "text", "text": text, "x": _r(x), "y": _r(y), "right": align_right_at,
                    "font": _font_key(font), "color": colour})
        _IN_TEXT[0] = True
        try:
            real_draw_text(p, x, y, text, font, colour, align_right_at=align_right_at)
        finally:
            _IN_TEXT[0] = False

    for mod in (share_card, share_lapstrip):
        mod.QPainter = RecPainter
        mod.QFontMetrics = RecFM
        mod._draw_text = rec_text
    from studio import trace_paint
    trace_paint.QFontMetrics = RecFM


def plain(obj):
    if dataclasses.is_dataclass(obj):
        return {f.name: plain(getattr(obj, f.name)) for f in dataclasses.fields(obj)}
    if isinstance(obj, (list, tuple)):
        return [plain(x) for x in obj]
    if isinstance(obj, float):
        return float(obj)
    return obj


def take():
    out = list(OPS)
    OPS.clear()
    return out


def card_of(session, synthetic=False):
    from studio import share_card, theme
    data = share_card.card_data(session, unit=UNIT, synthetic=synthetic)
    rec = {"data": plain(data), "room": list(share_card.map_room(data))}
    if data.blocked:
        return rec
    take()
    png = share_card.lap_map_png(session, data.best_lap_id, unit=UNIT,
                                 focus=data.top_opp.cids if data.top_opp else (),
                                 plate_h_max=share_card.map_room(data)[1])
    rec["mapOps"] = take()
    if png:
        from PySide6.QtGui import QImage
        im = QImage.fromData(png)
        rec["map"] = [im.width(), im.height()]
    share_card.render_card(data, png, palette=theme.active_palette())
    rec["ops"] = take()
    return rec


def focus_of(session):
    """The card map's rings and names, from the first ring on, with each corner ringed in turn."""
    from studio import share_card, trace_paint
    data = share_card.card_data(session, unit=UNIT, synthetic=False)
    if data.blocked:
        return []
    out = []
    for cid in sorted(trace_paint.corner_apexes(session.corners.corner_map_markers())):
        d = dataclasses.replace(data, top_opp=share_card.TopOpp(f"C{cid}", 0.1, "", None, (cid,), False))
        take()
        share_card.lap_map_png(session, d.best_lap_id, unit=UNIT, focus=(cid,), plate_h_max=share_card.map_room(d)[1])
        ops = take()
        out.append({"cid": cid, "ops": ops[next(k for k, o in enumerate(ops) if o["op"] == "ellipse"):]})
    return out


def strip_of(session, synthetic=False):
    from studio import share_lapstrip, theme
    data = share_lapstrip.lapstrip_data(session, unit=UNIT, synthetic=synthetic)
    rec = {"data": plain(data), "offered": data.offered}
    if data.offered:
        take()
        share_lapstrip.render_lapstrip(data, palette=theme.active_palette())
        rec["ops"] = take()
    return rec


def seeded_strips():
    from studio import share_lapstrip as sl
    B = sl.StripBar

    def bars(spec):
        return tuple(B(*s) for s in spec)
    base = dict(track="Kart Planet", date="2026-06-01", best_time="0:44.869", stamp="", provenance="",
                blocked=False, best_warning="", synthetic=False, excluded_note="", too_brief="")
    cases = [
        ("excluded, dropout, quicker, clipped, a median, too brief, estimated", dict(
            bars=bars([(0, "1", sl.KIND_EXCLUDED, None, "", 0.0, False),
                       (1, "2", sl.KIND_LAP, 0.62, sl.TONE_BEHIND, 0.62 / 1.2, False),
                       (2, "3", sl.KIND_LAP, 0.0, sl.TONE_BEST, 0.0, False),
                       (3, "4", sl.KIND_LAP, 0.03, sl.TONE_LEVEL, 0.025, False),
                       (4, "5", sl.KIND_DROPOUT, 0.9, sl.TONE_BEHIND, 0.75, False),
                       (5, "6", sl.KIND_DROPOUT, -0.6, sl.TONE_QUICKER, 0.0, False),
                       (6, "7", sl.KIND_LAP, 3.4, sl.TONE_BEHIND, 1.0, True),
                       (7, "8", sl.KIND_OFF_LINE, 0.4, sl.TONE_BEHIND, 0.4 / 1.2, False),
                       (8, "9", sl.KIND_LAP, 1.1, sl.TONE_BEHIND, 1.1 / 1.2, False),
                       (9, "10", sl.KIND_GAP, 0.5, sl.TONE_BEHIND, 0.5 / 1.2, False)]),
            best_lap_id=2, scale_s=1.2, median_gap_s=0.62, clean_laps=6, stamp="estimated timing",
            excluded_note="1 doesn't end where it started",
            too_brief="1 other start/finish crossing was too brief to count as a lap.")),
        ("30 laps, a ⚠ best, the provenance footer", dict(
            bars=bars([(i, str(i + 1), sl.KIND_LAP, 0.0 if i == 17 else 0.05 * ((i * 7) % 11),
                        sl.TONE_BEST if i == 17 else sl.TONE_BEHIND, 0.0 if i == 17 else ((i * 7) % 11) / 11, False)
                       for i in range(30)]),
            best_lap_id=17, scale_s=0.55, median_gap_s=None, clean_laps=29,
            best_warning="⚠ GPS dropout — not counted in your bests",
            provenance="verified start line · GPS9 true clock")),
    ]
    out = []
    for name, over in cases:
        data = sl.LapStripData(**{**base, **over})
        take()
        sl.render_lapstrip(data)
        out.append({"name": name, "data": plain(data), "ops": take()})
    return out


def seeded_cards():
    from studio import share_card as sc
    T = sc.TopOpp
    base = dict(track="A very long circuit name that will not fit at fifty-eight pixels wide", date="2026-06-01",
                best_time="1:04.869", best_lap_id=12, delta_to_ideal_s=None, ideal_laps=None, unit=UNIT,
                top_opp=None, blocked=False, stamp="", pb="", provenance="", no_opp="", best_warn="")
    cases = [
        ("a tie, a stamp, a PB, no ideal", dict(
            top_opp=T("C5 · C2 · C8 · 2 more", 0.13, "", 0.06, (5, 2, 8), True), stamp="estimated timing",
            pb="NEW PB · −0.10 s vs 30 Aug")),
        ("no opportunity, a ⚠ best, the ideal", dict(
            delta_to_ideal_s=0.32, ideal_laps=14, no_opp="Drive a few more clean laps for coaching tips.",
            best_warn="⚠ GPS dropout — not counted in your bests", track="Lonato")),
        ("one corner sized to its second pass", dict(
            top_opp=T("C4", 0.31, "brake later / shorter (~0.50 s longer on the brakes), and it carries to the apex",
                      None, (4,), True), delta_to_ideal_s=0.0, ideal_laps=5, track="Kart Planet",
            provenance="verified start line · GPS9 true clock")),
    ]
    out = []
    for name, over in cases:
        data = sc.CardData(**{**base, **over})
        take()
        sc.render_card(data, None)
        out.append({"name": name, "data": plain(data), "room": list(sc.map_room(data)), "ops": take()})
    return out


def real_of(s, paths):
    """For `dump_oracle.py --real` only."""
    install()
    return {"sessions": {"real": {"card": card_of(s), "strip": strip_of(s), "focus": focus_of(s)}},
            "seeded": {"cards": [], "strips": []},
            "measure": MEASURE,
            "elide": ELIDE}


def main(out_path):
    from studio.dev._jail import divert_app_support
    divert_app_support("pacer-web-report-figures-")
    from PySide6.QtWidgets import QApplication
    _app = QApplication.instance() or QApplication([])  # noqa: F841
    install()
    from studio import theme
    colours = {k: getattr(theme.C, k) for k in ("canvas", "surface", "border", "text", "text_dim", "text_muted",
                                                 "accent")}
    colours.update(best=theme.best_lap_colour(), behind=theme.behind_colour(), ahead=theme.ahead_colour())

    def one(name, s):
        s._build_gmeter(None, None, None)
        s.driving.invalidate()
        s.stats.invalidate()
        return {"card": card_of(s), "strip": strip_of(s), "focus": focus_of(s)}

    with tempfile.TemporaryDirectory() as tmp:
        sessions = dt.load_sessions(tmp, one)
    seeded = {"strips": seeded_strips(), "cards": seeded_cards()}
    with open(out_path, "w") as f:
        json.dump({"generator": "web/src/analysis/dump_report_figures.py", "colours": colours, "sessions": sessions,
                   "seeded": seeded, "measure": MEASURE, "elide": ELIDE}, f, indent=None, ensure_ascii=False)
    n = sum(len(v["card"].get("ops", [])) + len(v["strip"].get("ops", [])) for v in sessions.values())
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): {len(sessions)} sessions, {n} session ops, "
          f"{len(MEASURE)} advances, {len(ELIDE)} elisions")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "report_figures.json"))
