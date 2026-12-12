"""The lap card's text, read where the renderer puts it: every line's ink rect, measured (W46).

The lap card is the image that leaves the app and is read cold by someone else, at phone size. W46
looked at it on the demo, in mph, with a 3-digit lap and a >10-minute time, with the 72-character
track name, on a one-lap session and on a session whose only other lap is excluded, and found it
never said which lap its time was, set its opportunity baseline at 24 px, and left a band of empty
canvas under the opportunity row when there was none to show. This file renders those shapes
(stamped, with a PB mark and a ⚠ best too, the widest header row) and asserts, on the ink rect of
every line the card draws (`QFontMetrics.tightBoundingRect` at the drawn position):

  * nothing is clipped — all ink inside the content box [pad, CARD_W − pad] and the canvas;
  * no two lines touch, and no line sits on the map plate;
  * the lap is named, in the lap table's words (`best_lap_tag`), on the time's baseline, whole;
  * the fine print is no smaller than it should be: the footer 28 px, the opportunity baseline the
    heading's 28 px beside one corner, nothing under the card's smallest step (22 px);
  * a card with no opportunity row (or no Δ-to-ideal) leaves no more canvas under its last row
    than a card with every row does — the room went to the map.

The lap-strip card names its lap with the same function (checked here by swapping it out).
Runs offscreen. Run: python tests/test_lap_card_layout.py
"""
import dataclasses
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from PySide6.QtCore import QRect  # noqa: E402
from PySide6.QtGui import QFontMetrics  # noqa: E402
from PySide6.QtWidgets import QApplication  # noqa: E402

_APP = QApplication.instance() or QApplication([])

from test_share_card import FakeSession  # noqa: E402

from studio import coaching, share_card, theme  # noqa: E402

theme.register_fonts()

PAD = 72
RIGHT = share_card.CARD_W - PAD
LONG_NAME = "Prokart Raceland Wackersdorf International Kartbahn - Sunday club heat 3"
assert len(LONG_NAME) == 72
# The longest stand-in line a no-opportunity card prints in the W46 study (the Coaching headline
# on the excluded-lap session) — the row's widest real content.
EXCL_HEADLINE = ("Whole session · C5 +0.17 s: only your best lap was that quick "
                 "(median of 4 clean laps)")
FEW = coaching.Opportunities(enough=False, n_laps=1, median_lap_id=None, rows=[])


def _clean(session):
    from studio import data_quality
    session.timing_quality = data_quality.TimingQuality()   # the clean clock: a footer claim
    return session


def _cases() -> dict:
    demo = share_card.card_data(_clean(FakeSession(track="Synthetic demo circuit", best_id=12,
                                                   best_time=44.950, ideal=44.650,
                                                   ideal_laps=14)), unit="kmh")
    return {
        "demo": demo,
        "mph": share_card.card_data(_clean(FakeSession(track="Synthetic demo circuit", best_id=12,
                                                       best_time=44.950, ideal=44.650)),
                                    unit="mph"),
        # a 3-digit lap, a >10-minute time and a 3-digit ideal sample
        "lap 123, 10 minutes": share_card.card_data(
            _clean(FakeSession(best_id=122, best_time=644.950, ideal=644.350, ideal_laps=999)),
            unit="kmh"),
        "72-char name": share_card.card_data(_clean(FakeSession(track=LONG_NAME)), unit="kmh"),
        # the widest header and label rows at once: a stamp beside the long name, a PB mark and a
        # ⚠ cue on the BEST LAP row, a 3-digit lap beside a >10-minute time
        "everything at once": dataclasses.replace(
            share_card.card_data(FakeSession(track=LONG_NAME, degraded=True, best_id=122,
                                             best_time=644.950, ideal=644.350), unit="kmh"),
            pb="NEW PB · −0.10 s vs 30 Aug", best_warn="⚠ GPS dropout"),
        # one lap: no Δ-to-ideal (one donor) and too few laps to coach
        "one lap": share_card.card_data(_clean(FakeSession(best_id=0, ideal_donor=0, opps=FEW)),
                                        unit="kmh"),
        # the only other lap excluded: a Δ-to-ideal, and the Coaching headline in the opportunity's
        # place
        "excluded lap": dataclasses.replace(
            share_card.card_data(_clean(FakeSession(best_id=4)), unit="kmh"),
            top_opp=None, no_opp=EXCL_HEADLINE),
    }


def _draws(data) -> list[dict]:
    """Render `data` (no map: the plate is then exactly its room) and return every line drawn, with
    its font size and its INK rect at the drawn position."""
    out = []
    real = share_card._draw_text

    def spy(p, x, y, text, font, colour, *, align_right_at=None):
        fm = QFontMetrics(font)
        x0 = align_right_at - fm.horizontalAdvance(text) if align_right_at is not None else x
        out.append(dict(text=text, px=font.pixelSize(), x0=x0, base=y,
                        ink=fm.tightBoundingRect(text).translated(x0, y)))
        return real(p, x, y, text, font, colour, align_right_at=align_right_at)

    share_card._draw_text = spy
    try:
        share_card.render_card(data, None, palette=theme.PALETTE_STANDARD)
    finally:
        share_card._draw_text = real
    return out


def _one(draws, text) -> dict:
    hits = [d for d in draws if d["text"] == text]
    assert len(hits) == 1, (text, [d["text"] for d in draws])
    return hits[0]


def test_no_line_is_clipped_and_no_two_lines_touch():
    for name, data in _cases().items():
        draws = _draws(data)
        top, h = share_card.map_room(data)
        plate = QRect(PAD, top, RIGHT - PAD, h)          # no map: the plate is its whole room
        for d in draws:
            r = d["ink"]
            assert r.left() >= PAD and r.right() <= RIGHT, (name, d["text"], r)
            assert r.top() >= 0 and r.bottom() < share_card.CARD_H, (name, d["text"], r)
            assert not r.intersects(plate), (name, "on the map plate", d["text"], r, plate)
        for i, a in enumerate(draws):
            for b in draws[i + 1:]:
                assert not a["ink"].intersects(b["ink"]), (name, a["text"], b["text"])
    print(f"test_no_line_is_clipped_and_no_two_lines_touch OK ({len(_cases())} cards)")


def test_the_card_names_its_lap_beside_its_time():
    """The lap, whole, on the time's baseline and to its right, in the best-lap hue's words."""
    for name, data in _cases().items():
        draws = _draws(data)
        # The table's words, spelled out here (`best_lap_tag` is what the card calls).
        want = f"★ lap {data.best_lap_id + 1}"
        tag = _one(draws, want)
        assert share_card.best_lap_tag(data.best_lap_id) == want
        time = _one(draws, data.best_time)
        assert tag["base"] == time["base"], (name, tag["base"], time["base"])
        assert tag["ink"].left() >= time["ink"].right() + 16, (name, tag["ink"], time["ink"])
        assert tag["px"] == 38, (name, "the lap took a fallback size", tag["px"])
    print("test_the_card_names_its_lap_beside_its_time OK")


def test_the_fine_print_is_set_at_the_cards_secondary_size():
    """Footer 28 px on every card (the size it already had; now in plain words, no "GPS9"); the
    opportunity's baseline at the heading's 28 px beside one corner. The ideal sublabel stays 24:
    at 28 it is 937 px on the demo's "over 14 laps" in a 936 px box, so it cannot be raised whole."""
    for name, data in _cases().items():
        draws = _draws(data)
        foot = [d for d in draws if d["base"] == share_card.CARD_H - 56 and d["text"] != "pacer"]
        assert len(foot) == 1 and foot[0]["px"] == 28, (name, foot)
        assert "GPS9" not in foot[0]["text"], (name, foot[0]["text"])
        assert foot[0]["text"] == share_card.card_footer(data.provenance), (name, foot[0]["text"])
        assert min(d["px"] for d in draws) >= 22, (name, sorted((d["px"], d["text"])
                                                                for d in draws)[:2])
        if data.top_opp is not None and data.top_opp.tied_low_s is None:
            base = _one(draws, share_card.opp_baseline(data.top_opp))
            assert base["px"] == 28, (name, base["px"])
    fm28 = QFontMetrics(share_card._font(28))
    assert fm28.horizontalAdvance(share_card.ideal_sublabel(14)) > RIGHT - PAD
    print("test_the_fine_print_is_set_at_the_cards_secondary_size OK")


def test_a_card_without_a_row_leaves_no_band_under_its_last_line():
    """W46 measured ~170 px of empty canvas between the one-lap card's stand-in line and its
    footer, against 58 px under the full card's reason line. The space under the last body line
    must be no larger than the full card's."""
    cases = _cases()

    def band(data) -> int:
        draws = _draws(data)
        foot = _one(draws, "pacer")
        body = [d for d in draws if d["base"] < foot["base"] - 40]
        return foot["ink"].top() - max(d["ink"].bottom() for d in body)

    full = band(cases["demo"])
    for name in ("one lap", "excluded lap"):
        got = band(cases[name])
        assert got <= full + 8, f"{name}: {got} px of canvas under its last line, the full card {full}"
    print(f"test_a_card_without_a_row_leaves_no_band_under_its_last_line OK (full card {full} px)")


def test_the_lap_strip_card_names_its_lap_with_the_same_function():
    """One function words the lap on both cards, so they cannot drift apart."""
    from test_share_lapstrip import long_session

    from studio import share_lapstrip
    data = share_lapstrip.lapstrip_data(long_session(), unit="kmh")
    assert data.best_lap_id is not None
    drawn = []
    real_tag, real_draw = share_card.best_lap_tag, share_lapstrip._draw_text
    share_card.best_lap_tag = lambda lap_id: f"SENTINEL {lap_id}"
    share_lapstrip._draw_text = lambda p, x, y, text, *a, **k: (drawn.append(text),
                                                                real_draw(p, x, y, text, *a, **k))
    try:
        share_lapstrip.render_lapstrip(data, palette=theme.PALETTE_STANDARD)
    finally:
        share_card.best_lap_tag, share_lapstrip._draw_text = real_tag, real_draw
    assert f"SENTINEL {data.best_lap_id}" in drawn, drawn
    print("test_the_lap_strip_card_names_its_lap_with_the_same_function OK")


if __name__ == "__main__":
    test_no_line_is_clipped_and_no_two_lines_touch()
    test_the_card_names_its_lap_beside_its_time()
    test_the_fine_print_is_set_at_the_cards_secondary_size()
    test_a_card_without_a_row_leaves_no_band_under_its_last_line()
    test_the_lap_strip_card_names_its_lap_with_the_same_function()
    print("\nAll lap-card layout tests passed.")
