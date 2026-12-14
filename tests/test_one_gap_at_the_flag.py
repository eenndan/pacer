"""At a lap's flag every surface states ONE gap to the best: the difference of the printed times.

WHY. A finished lap's gap to the best was stated from two sources that disagreed in the printed
digits. The Laps table, Broadcast's LAST line, the lap strip and the race ladder print the
difference of the two PRINTED lap times (integer milliseconds); the hero, the chart readout and
the burned finish frame printed the running Δ sampled at the lap's end — the raw time difference,
up to a millisecond off it — and the 2-decimal ones through `%.2f` of a binary double. On the
demo, lap 5 read "+0.895" in the table and on the LAST line, "+0.89" on the hero and on the burned
finish frame: one exported clip said "+0.89" up to the line and "LAST 0:45.845 Δbest +0.895"
after it. The PB sentences, the card's NEW PB mark and the Lap race readout printed a raw float
difference to 2 dp beside the two printed times.

WHAT THIS HOLDS.
  * Rule B, Qt-free: a whole-millisecond gap shown with fewer decimals rounds the INTEGER half
    away from zero (895 → 0.90, 15 → 0.02, −895 → −0.90), one formatter (`_signal.ms_text`), and
    `printed_ms` has one home (`_signal`; `lap_table` re-exports it, `story` keeps no copy).
  * Rule C, at the flag (`Session.at_flag`: the lap's end, the app's 1 µs lap-end park included):
    on two synthetic sessions built on the half-way cases (gaps 5, 15, 25, 895, 995, 1005 ms, and
    negative ones against a later "best"), the hero's Δ (its source through its formatter), the
    chart readout, the burned Classic tail and Broadcast's Δ at the finish frame, the LAST line,
    the ladder and the table agree to the digits each prints — a 2-dp surface is the table's
    3-dp figure rounded by rule B, with no zero band (cool/one-figure-for-a-5ms-gap: the ±5 ms
    band stays on the raw running Δ only).
  * One figure at ±5 ms: for every gap of −7…+7 ms each 2-dp surface (hero, burned tail,
    Broadcast, lap strip, compare seam, race readout) prints the same digits and sign, and the
    level wording and colour follow the print.
  * The same on the demo in ONE real window (laps 1, 5, 12): hero, chart readout and table at the
    flag, the export's finish-frame texts (no encode), and the lap strip's gaps. Mid-lap the
    running Δ is unchanged (20 ms before lap 5's flag the hero still reads +0.89).
  * The PB sentences, the card's NEW PB mark and the race readout print the printed gap by rule B.

Run: python tests/test_one_gap_at_the_flag.py
"""
import contextlib
import os
import sys
import tempfile
import time
from decimal import ROUND_HALF_UP, Decimal
from types import SimpleNamespace

import numpy as np

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
sys.path.insert(0, HERE)

from studio.dev._jail import divert_app_support  # noqa: E402

_JAIL = divert_app_support("pacer-test-one-gap-at-the-flag-")

from _qtapp import themed_app  # noqa: E402
from _qtwait import settle as _qtwait_settle  # noqa: E402

_APP = themed_app()

from _synthetic import bare_session, odometer  # noqa: E402

from studio import _signal, lap_table, library, race_ladder, share_card, story, theme  # noqa: E402
from studio import export_video as ev  # noqa: E402
from studio import media_clock as mc  # noqa: E402
from studio._signal import fmt_signed, fmt_time  # noqa: E402
from studio.overlay import broadcast  # noqa: E402
from studio.plots_view import DELTA_BASELINE_BEST, PlotsView  # noqa: E402
from studio.race_controller import PackRow  # noqa: E402
from studio.session import Session  # noqa: E402

PARK_S = 1e-6        # `timeline.LAP_END_INSIDE_S`: where the app parks a lap played to its end
BAND_MS = 5          # `theme.DELTA_EVEN_EPS_S`: the RAW running Δ's zero band, in ms
HALF_WAY_MS = (5, 15, 25, 895, 995, 1005)
LAP_N = 451          # odometer samples per synthetic lap


# ---------------------------------------------------------------- the rule, independently
def rule_b(ms: int, decimals: int, band_ms: int = 0) -> str:
    """The expected text of a whole-ms gap at `decimals`: decimal half-away-from-zero on the
    integer, U+2212, an unsigned zero, and (for the hero/burned Δ) its zero band applied first."""
    if abs(ms) <= band_ms:
        ms = 0
    q = (Decimal(ms) / 1000).quantize(Decimal(1).scaleb(-decimals), rounding=ROUND_HALF_UP)
    text = f"{abs(q):.{decimals}f}"
    if q != 0:
        text = ("+" if q > 0 else "−") + text
    return text


def _ms(text_3dp: str) -> int:
    """A table cell's "+0.895" back to 895."""
    return int(round(float(text_3dp.replace("−", "-").replace(" s", "")) * 1000))


# ---------------------------------------------------------------- Qt-free: the rule and its home
def test_rule_b_rounds_the_integer_half_away_from_zero():
    """The half-way table, both signs: `%.2f` of the double rounded 0.015 down and 0.895 up."""
    from studio._signal import PrintedGap, fmt_signed_ms, ms_text
    want = {5: "+0.01", 15: "+0.02", 25: "+0.03", 895: "+0.90", 995: "+1.00", 1005: "+1.01",
            4: "0.00", 0: "0.00", 994: "+0.99", 1257: "+1.26"}
    for ms, text in list(want.items()):
        if ms:
            want[-ms] = "−" + text[1:] if text != "0.00" else text
    for ms, text in want.items():
        assert fmt_signed_ms(ms, 2) == text == rule_b(ms, 2), (ms, fmt_signed_ms(ms, 2), text)
        assert fmt_signed(PrintedGap.of_ms(ms), 2) == text, ms     # the one formatter, dispatched
        assert fmt_signed(PrintedGap.of_ms(ms), 3) == rule_b(ms, 3), ms
        assert ms_text(ms, 2) == text.lstrip("+−"), ms
    # The mechanism the rule ends: the double's own rounding goes both ways on the same half.
    assert f"{0.015:.2f}" == "0.01" and f"{0.895:.2f}" == "0.90"
    # A gap stays a gap under the two operations a sentence applies (−improvement, |gap|).
    g = PrintedGap.of_ms(895)
    assert isinstance(-g, PrintedGap) and isinstance(abs(-g), PrintedGap) and (-g).ms == -895


def test_the_zero_band_is_for_the_running_delta_only():
    """The hero's ±5 ms band (`theme.DELTA_EVEN_EPS_S`) stays on the RAW running Δ, where it hides
    float noise: a raw 0.005 still reads the unsigned "0.00". A finished gap (`PrintedGap`) is whole
    milliseconds and prints by rule B with no band (cool/one-figure-for-a-5ms-gap): 4 ms "0.00",
    5 ms "+0.01" — as the strip's legend (`fmt_signed`) always printed it. MOVED: #855 pinned
    (5, "0.00") and (−5, "0.00") here, the band applied first; that was the hero reading 0.00
    beside the strip's +0.01 for one gap. The arrow and colour follow the print the same way
    (`theme.reads_even`): a PrintedGap's from 0.01 on (5 ms now ▼ like 6 ms; MOVED from #855's
    "the arrow of the raw value"), a raw Δ's outside the band as before."""
    from studio._signal import PrintedGap
    for ms, hero in ((4, "0.00"), (5, "+0.01"), (6, "+0.01"), (-4, "0.00"), (-5, "−0.01"),
                     (-6, "−0.01"), (15, "+0.02"), (-15, "−0.02")):
        assert theme.format_delta_value(PrintedGap.of_ms(ms)) == hero == rule_b(ms, 2), ms
        arrow = "" if hero == "0.00" else ("▼" if ms > 0 else "▲")
        assert theme.delta_arrow(PrintedGap.of_ms(ms)) == arrow, ms
        assert (theme.delta_colour(PrintedGap.of_ms(ms)) is None) == (arrow == ""), ms
    for raw, hero in ((0.005, "0.00"), (-0.005, "0.00"), (0.0051, "+0.01"), (-1.8e-15, "0.00")):
        assert theme.format_delta_value(raw) == hero, raw
        assert (theme.delta_arrow(raw) == "") == (theme.delta_colour(raw) is None) == (
            hero == "0.00"), raw
    assert fmt_signed(PrintedGap.of_ms(5), 2, "s") == "+0.01 s"


def test_printed_ms_has_one_home():
    """`printed_ms` / `delta_best_gaps` live in the Qt-free `_signal`: the Qt `lap_table` re-exports
    them, `story` imports them (its copy is gone), and the lap strip reads the table's gaps."""
    from studio import share_lapstrip
    assert lap_table.printed_ms is _signal.printed_ms is story.printed_ms
    assert lap_table.delta_best_gaps is _signal.delta_best_gaps is share_lapstrip.delta_best_gaps
    assert "def printed_ms" not in open(story.__file__, encoding="utf-8").read()


def test_the_pb_copy_and_the_race_readout_print_the_printed_gap():
    """Prior best 0:45.845 (raw 45.8446), new best 0:44.950 (raw 44.9504): the raw difference is
    0.8942 and printed "0.89 s faster"; the two printed times are 0.895 apart, so "0.90"."""
    from studio.race_controller import CardModel, readout_text
    entry = {"track": "T", "best": 45.8446, "fingerprint": "old", "verified": True,
             "degraded": False, "dropout": False, "date": "2026-01-01"}
    index = {"entries": [entry]}
    moment = library.pb_moment(index, "T", 44.9504, fingerprint_key="new", date="2026-02-01")
    assert moment and moment["kind"] == "beat", moment
    title, body = library.pb_moment_text(moment, fmt_time)
    assert "0:44.950, 0.90 s faster than your previous best (0:45.845)" in body, body
    assert "0.90 s faster" in library.pb_standing_text(moment, fmt_time)
    assert share_card.pb_mark(moment, 44.9504).startswith("NEW PB · −0.90 s"), \
        share_card.pb_mark(moment, 44.9504)
    behind = library.pb_standing_for(True, {"entries": [dict(entry, best=44.9504)]}, "T", 45.8446,
                                     fingerprint_key="new", date="2026-02-01")
    assert behind and behind["kind"] == "behind", behind
    assert "0:45.845 at T, 0.90 s off your personal best" in library.pb_standing_text(
        behind, fmt_time), library.pb_standing_text(behind, fmt_time)
    # The race readout's finished gap (`RaceController.model` hands it a `printed_gap_ms`).
    gap = _signal.PrintedGap.of_ms(_signal.printed_gap_ms(45.8446, 44.9504))
    model = CardModel(t=0.0, duration=1.0, over=True, playing=False, speed=1.0, rows=(),
                      hidden_packs=0, selected=4, best=12, to_best=gap, tie_s=0.07,
                      unranked_reason=None, clock_estimated=False, excluded=(), follow=False)
    assert readout_text(model) == "L5 vs best L13: +0.90 s", readout_text(model)


# ---------------------------------------------------------------- synthetic sessions at the flag
class _VerifiedSession(Session):
    timing_verified = True


def _synthetic(lap_times: list[float], best: int):
    """A REAL bare Session whose laps share one odometer shape over `lap_times`: `delta_at_lap`
    at a lap's end is its raw time difference to the best, as on a recording."""
    t0, laps, windows = 1801.0, {}, {}
    for i, lt in enumerate(lap_times):
        laps[i] = odometer(LAP_N, lt / (LAP_N - 1), t0, 1180.0)
        windows[i] = (t0, t0 + lt)
        t0 += lt
    s = bare_session(laps, best=best, valid=range(len(lap_times)))
    s.__class__ = _VerifiedSession                   # a confirmed line: the table has a best
    s.lap_window = windows.get
    s.lap_time = dict(enumerate(lap_times)).__getitem__
    s.lap_rows = lambda: [{"idx": i, "time": t} for i, t in enumerate(lap_times)]
    s.chapters = SimpleNamespace(media_clock=mc.IDENTITY)
    s.index_at_time = lambda _t: None
    s.tv = []
    return s


def _halfway_times(signs: int = 1) -> tuple[list[float], int]:
    """Best printed 0:45.000 from raw 45.0004; each other lap printed 0:45.000 + gap from a raw
    0.4 ms UNDER it, so the running Δ at the flag is the gap − 0.8 ms: 894.2 for 895, which the
    2-dp hero printed "+0.89" and the 3-dp readout "+0.894". `signs` −1 puts the laps BEFORE a
    later, slower "best" (a ⚠ lap's case: the table prints "−0.600" for it)."""
    if signs > 0:
        return [45.0004] + [45.0 + g / 1000 - 0.0004 for g in HALF_WAY_MS], 0
    later = [45.0 - g / 1000 - 0.0004 for g in (5, 15, 895, 1005)] + [45.0004]
    return later + [45.0 + g / 1000 - 0.0004 for g in (25, 995)], 4


def _surfaces_at_flag(s, lid: int) -> dict[str, str]:
    """What each surface prints for lap `lid` at its flag, through each surface's own code."""
    ls, le = s.lap_window(lid)
    best = s.best_lap_id()
    shown = getattr(s, "lap_delta_shown", None) or s.delta_at_lap      # central_view's source
    out = {"hero (park)": theme.format_delta_value(shown(lid, le - PARK_S)),
           "hero (rest)": theme.format_delta_value(shown(lid, le))}
    flag = getattr(PlotsView, "_flag_delta", None)
    view = SimpleNamespace(_cursor_t=le - PARK_S, _lap_at_cursor=lambda: lid, session=s,
                           _delta_baseline_kind=DELTA_BASELINE_BEST)
    running = s.delta_at_lap(lid, le - PARK_S)
    out["chart readout"] = PlotsView._fmt_seconds(
        flag(view, lid, running) if flag else running).replace(" s", "")
    spec = SimpleNamespace(lap_id=lid, lap_t0=ls, lap_t1=le, follow_laps=False, pass_subject=None)
    vals = ev.overlay_values_at(s, le, spec)
    assert vals.lap_finished, lid
    tail, _colour = ev.strip_tail(vals.delta_s, lid == best, None, ev.delta_name(s))
    out["burned Classic tail"] = tail.replace("Δbest ", "")
    out["Broadcast Δ"] = broadcast.tower_texts(f"LAP {lid + 1}   0:00.000", tail,
                                               broadcast.baseline_name(s))[2].replace("Δbest ", "")
    out["LAST line"] = broadcast.last_lap_rows(s, None)[lid][1]
    times = {i: s.lap_time(i) for i in range(len(s.lap_rows()))}
    out["table"] = fmt_signed(lap_table.delta_best_gaps(times, best)[lid], 3)
    return out


def _assert_one_number(s, lid: int, ladder: bool, label: str) -> None:
    got = _surfaces_at_flag(s, lid)
    ms = _ms(got["table"])
    want = {"hero (park)": rule_b(ms, 2), "hero (rest)": rule_b(ms, 2),
            "chart readout": rule_b(ms, 3), "burned Classic tail": rule_b(ms, 2),
            "Broadcast Δ": rule_b(ms, 2), "LAST line": rule_b(ms, 3),
            "table": rule_b(ms, 3)}
    if ladder:
        times = {i: s.lap_time(i) for i in range(len(s.lap_rows()))}
        row = PackRow(position=2, laps=(lid,), chips=(lid,), more=0, interval_s=0.0,
                      spread_s=0.0, selected=True)
        got["ladder"] = race_ladder.interval_text(row, True, times).replace(" s", "")
        want["ladder"] = rule_b(ms, 3)
    bad = {k: (got[k], want[k]) for k in want if got[k] != want[k]}
    assert not bad, f"{label} lap {lid + 1} (table {got['table']}): surface (printed, rule) {bad}"


def test_synthetic_half_way_gaps_print_one_number_on_every_surface():
    s = _synthetic(*_halfway_times())
    for lid in range(1, 1 + len(HALF_WAY_MS)):
        _assert_one_number(s, lid, ladder=True, label="half-way session")


def test_synthetic_negative_gaps_against_a_later_best_print_one_number():
    """The ladder measures from the race WINNER (the quickest lap), not the session best, so it
    is not on this session's list: its laps beat the "best"."""
    times, best = _halfway_times(-1)
    s = _synthetic(times, best)
    for lid in range(len(times)):
        if lid != best:
            _assert_one_number(s, lid, ladder=False, label="negative session")


def test_every_two_decimal_surface_prints_one_figure_for_a_few_ms():
    """ONE FIGURE AT ±5 ms (cool/one-figure-for-a-5ms-gap). For every gap of −7…+7 ms to the best,
    each surface that prints it to 2 dp — the hero at park and at rest, the burned Classic tail,
    Broadcast's Δ, the lap strip's legend, the Lap race readout — prints the same digits and sign,
    rule B's (`printed_gap_ms`, half up, no band). Before, ±5 ms read "0.00" on the hero, the
    burned tail and Broadcast (the ±5 ms band applied first) and "±0.01" on the strip and the race
    readout. And "level" agrees with the print: every one of these is under the timing step, so the
    hero and the burned tail are neutral and arrow-less, the readout says "≈" and the PB sentence
    "level"; at ±70 ms, the first printed figure ON the step, all colour. The compare surfaces:
    `test_the_compare_surfaces_print_one_figure_and_colour_it_by_the_print`; the hero's own
    window and tooltip: the demo-window test."""
    from studio._signal import prints_level
    from studio.central_view import _level_readout
    from studio.race_controller import CardModel, readout_text
    gaps = list(range(-7, 8)) + [-70, 70]
    times = [45.0004] + [45.0 + g / 1000 - 0.0004 for g in gaps]
    s = _synthetic(times, 0)
    table = lap_table.delta_best_gaps({i: s.lap_time(i) for i in range(len(times))}, 0)
    entry = {"track": "T", "best": 45.0004, "fingerprint": "old", "verified": True,
             "degraded": False, "dropout": False, "date": "2026-01-01"}
    split = []
    for lid, g in enumerate(gaps, start=1):
        gap = table[lid]
        assert gap.ms == g, (g, gap.ms)
        want = rule_b(g, 2)
        got = {k: v for k, v in _surfaces_at_flag(s, lid).items()
               if k in ("hero (park)", "hero (rest)", "burned Classic tail", "Broadcast Δ")}
        got["lap strip"] = fmt_signed(gap, 2)
        readout = readout_text(CardModel(
            t=0.0, duration=1.0, over=True, playing=False, speed=1.0, rows=(), hidden_packs=0,
            selected=lid, best=0, to_best=gap, tie_s=0.07, unranked_reason=None,
            clock_estimated=False, excluded=(), follow=False)).split(": ", 1)[1]
        got["race readout"] = readout.removeprefix("≈ ").removesuffix(" s")
        bad = {k: v for k, v in got.items() if v != want}
        if bad:
            split.append((g, want, bad))
            continue
        # "Level" is decided on what is printed: an unsigned 0.00 exactly when `prints_level`.
        assert (want == "0.00") == prints_level(gap), g
        on_step = abs(g) >= 70
        le = s.lap_window(lid)[1]
        v = s.lap_delta_shown(lid, le - PARK_S)
        text, colour = _level_readout(theme.format_delta_run(v), theme.delta_colour(v), v)
        arrowed = theme.DELTA_AHEAD_ARROW in text or theme.DELTA_BEHIND_ARROW in text
        ls = s.lap_window(lid)[0]
        vals = ev.overlay_values_at(s, le, SimpleNamespace(
            lap_id=lid, lap_t0=ls, lap_t1=le, follow_laps=False, pass_subject=None))
        tail_colour = ev.strip_tail(vals.delta_s, False, None, ev.delta_name(s))[1]
        assert (colour is not None, arrowed, tail_colour != ev.EXPORT.neutral,
                readout.startswith("≈ ")) == (on_step, on_step, on_step, not on_step), (
            g, text, colour, tail_colour, readout)
        if g < 0:
            m = library.pb_moment({"entries": [entry]}, "T", s.lap_time(lid),
                                  fingerprint_key="new", date="2026-02-01")
            words = library.pb_moment_text(m, fmt_time)[1]
        else:
            m = library.pb_standing_for(True, {"entries": [entry]}, "T", s.lap_time(lid),
                                        fingerprint_key="new", date="2026-02-01")
            words = library.pb_standing_text(m, fmt_time)
        assert ("level with" in words) != on_step, (g, words)
    assert not split, f"one gap, two figures (gap ms, rule B, surfaces off it): {split}"
    # The half-way case is the one the band decided: with it applied first ±BAND_MS read 0.00.
    assert rule_b(BAND_MS, 2) != rule_b(BAND_MS, 2, BAND_MS)
    print(f"ok one figure for gaps {gaps[0]}…{gaps[14]} ms (+ ±70) on every 2-dp surface")


def test_a_gap_that_prints_as_zero_carries_no_sign():
    """A2. The race readout put its own sign before `fmt_unsigned`: a lap tied in print with the
    best read "≈ +0.00 s", one 4 ms quicker "≈ −0.00 s". The exported CORNERS row's Med loss
    prefixed "+" the same way ("+0.00" where the printed Median equals the printed Best) — as
    did the Stats table's cell, by the same format string — and the report's "median − best".
    A printed zero is unsigned on every one; a figure that prints is signed as before."""
    from studio import export_data
    from studio.race_controller import CardModel, readout_text
    from studio.stats import CornerReport

    def readout(gap):
        return readout_text(CardModel(t=0.0, duration=1.0, over=True, playing=False, speed=1.0,
                                      rows=(), hidden_packs=0, selected=4, best=12, to_best=gap,
                                      tie_s=0.07, unranked_reason=None, clock_estimated=False,
                                      excluded=(), follow=False))
    gap_of = _signal.PrintedGap.of_ms
    for gap, want in ((gap_of(0), "≈ 0.00 s"), (gap_of(-4), "≈ 0.00 s"), (gap_of(4), "≈ 0.00 s"),
                      (gap_of(-5), "≈ −0.01 s"), (-0.004, "≈ 0.00 s"), (gap_of(70), "+0.07 s")):
        assert readout(gap) == f"L5 vs best L13: {want}", (gap, readout(gap))
    row = CornerReport(cid=1, direction=1, n=3, best_s=3.2, median_s=3.2, sigma_s=0.05,
                       median_loss_s=0.003, apex_best_kmh=62.0, apex_median_kmh=60.0,
                       grip_median=0.9, score=0.0, n_laps=3, middle_half_s=None)
    cells = export_data._corner_cells(row, False, "kmh")
    assert "<td>0.00</td>" in cells and "+0.00" not in cells, cells
    assert "<td>+0.10</td>" in export_data._corner_cells(
        CornerReport(**{**row.__dict__, "median_s": 3.3}), False, "kmh")
    assert export_data._sec(0.0, lambda v: fmt_signed(v, 2, "s")) == "0.00 s"
    print("ok a printed zero is unsigned: race readout, CORNERS Med loss, median − best")


def _cross(lap_times: list[float], ref_time: float):
    """The `_synthetic` primary with a REFERENCE LAP loaded from a second synthetic recording (one
    lap of `ref_time`): `flag_gap`, `lap_delta_shown` and pane B's `reference_delta_shown` all read
    it through the session's real reference paths (`_ref`, `reference_session`)."""
    from studio import cross_reference
    s = _synthetic(lap_times, int(min(range(len(lap_times)), key=lap_times.__getitem__)))
    ref_sess = _synthetic([ref_time], 0)
    _t, dist, elapsed = ref_sess._dist_cache[0]
    s._reference = cross_reference.build(dist=dist, speed_kmh=np.full(len(dist), 94.0),
                                         elapsed=elapsed, loop_xy=None, primary_loop_xy=None,
                                         source_label="REF", lap_id=0)
    s._reference_session = ref_sess
    return s, ref_sess


class _CompareView:
    """The two calls `CompareController` paints its badges and seam through, recorded."""

    def __init__(self):
        self.badge, self.seam = {}, None

    def set_pane_badge(self, side, text, colour):
        self.badge[side] = (text, colour)

    def set_seam_delta(self, text, colour):
        self.seam = (text, colour)


def _arrow(text: str) -> str:
    return "".join(a for a in (theme.DELTA_AHEAD_ARROW, theme.DELTA_BEHIND_ARROW) if a in text)


def test_the_compare_surfaces_print_one_figure_and_colour_it_by_the_print():
    """The compare surfaces at a few ms, each through its REAL text: pane A's badge (the controller's
    `_at_flag_gap` → `_set_pane_badge`), the seam (`_set_seam`), pane B's cross-recording Δref
    (`Session.reference_delta_shown` → the badge) and the compare export's finish frame
    (`export_compare.build_frames` at fraction 1, lap A against lap B). Each prints rule B's digits
    — so at exactly ±5 ms the cross Δref and the compare export, which are NOT gaps to the best,
    print ±0.01 where they printed 0.00 too.

    COLOUR AND ARROW FOLLOW THE PRINT (`theme.reads_even`). The badges colour a gap from the first
    printed hundredth: 5 ms wears 6 ms's colour and ▼ (−5: −6's ▲), never a neutral "+0.01"
    beside a coloured "+0.01"; 4 ms, printing 0.00, is neutral and arrow-less. The seam and the
    export's pill stay neutral and arrow-less under the timing step, coloured at ±70 ms."""
    from studio import compare_controller as cc
    from studio import export_compare as ec
    gaps = list(range(-7, 8)) + [-70, 70]
    ctl = object.__new__(cc.CompareController)
    ctl.video, ctl._anchor = _CompareView(), None
    best = 45.0004
    times = [45.0 + g / 1000 - 0.0004 for g in gaps]
    cross, ref_sess = _cross(times, best)
    t_ref_end = ref_sess.lap_window(0)[1]
    n = len(gaps)
    frames = ec.build_frames(
        SimpleNamespace(config=ec.CompareConfig(), label_a="LAP 7", label_b="LAP 13"),
        SimpleNamespace(fraction=np.ones(n), delta=np.full(n, 0.123), speed_a=np.full(n, 60.0),
                        speed_b=np.full(n, 60.0), elapsed_a=np.asarray(times),
                        elapsed_b=np.full(n, best)))
    looks = {}
    for i, g in enumerate(gaps):
        want, level = rule_b(g, 2), rule_b(g, 2) == "0.00"
        arrow = "" if level else (theme.DELTA_BEHIND_ARROW if g > 0 else theme.DELTA_AHEAD_ARROW)
        ctl.session = SimpleNamespace(at_flag=lambda _lap, _t: True,
                                      lap_time={0: best, 1: times[i]}.__getitem__)
        d_a = ctl._at_flag_gap(1, 0, 0.0, 0.123)
        ctl._set_pane_badge(0, d_a)
        ctl._set_seam(d_a)
        ctl._set_pane_badge(1, cross.reference_delta_shown(i, t_ref_end - PARK_S))
        a_text, a_col = ctl.video.badge[0]
        b_text, b_col = ctl.video.badge[1]
        seam_text, seam_col = ctl.video.seam
        on_step = abs(g) >= 70
        assert a_text == f"Δ {want} s" + (f" {arrow}" if arrow else ""), (g, a_text)
        assert (a_col is None) == level, (g, a_col)
        mirror = rule_b(-g, 2)
        b_arrow = _arrow(b_text)
        assert b_text.split()[1] == mirror and (b_col is None) == level == (not b_arrow), (
            g, b_text, b_col)
        assert seam_text == f"Δ {want} s" + (f" {arrow}" if on_step else ""), (g, seam_text)
        assert (seam_col is None) != on_step, (g, seam_col)
        f = frames[i]
        assert f.delta_run == f"Δ {want}" + (f" {arrow}" if on_step else ""), (g, f.delta_run)
        assert (ec.burned_delta_colour(f.delta) == ev.EXPORT.neutral) != on_step, g
        looks[g] = (a_text.split()[1], a_col, _arrow(a_text))
    # Identical digits, identical colour and arrow: 5 and 6 ms (and −5, −6) are one look.
    for g in (5, -5):
        assert looks[g] == looks[g + (1 if g > 0 else -1)], (looks[g], looks[g + 1])
    assert looks[4][1:] == (None, "") and looks[-4][1:] == (None, ""), (looks[4], looks[-4])
    print(f"ok compare surfaces: one figure and one look for {gaps[0]}…{gaps[14]} ms (+ ±70)")


def test_a_cross_compare_states_one_gap_in_both_panes_at_the_flag():
    """A1. Laps 0:45.995 and 0:46.005 (raw 0.4 ms under each) against a loaded reference lap of
    0:44.950 (raw 44.9504), both panes parked at the finish. Pane A (`lap_delta_shown`) states the
    printed gap from its flag; pane B (`reference_delta_shown`) kept the raw difference and read
    "Δ −1.04 s" / "Δ −1.05 s" beside "Δ +1.05 s" / "Δ +1.06 s". Both now print one gap, mirrored,
    and the reference — not the session's best lap — is what both measure from."""
    times = [45.995 - 0.0004, 46.005 - 0.0004]
    s, ref_sess = _cross(times, 44.9504)
    t_ref_end = ref_sess.lap_window(0)[1]
    got = []
    for lid, want_ms in ((0, 1045), (1, 1055)):
        le = s.lap_window(lid)[1]
        gap = s.flag_gap(lid)
        assert gap is not None and gap.ms == want_ms, (lid, gap)   # from the reference, not lap 1
        a = theme.format_delta_run(s.lap_delta_shown(lid, le - PARK_S))
        shown_b = getattr(s, "reference_delta_shown", None) or s.reference_delta_vs_lap
        b = theme.format_delta_run(shown_b(lid, t_ref_end - PARK_S))
        want_a, want_b = rule_b(want_ms, 2), rule_b(-want_ms, 2)
        assert want_a in a and want_b in b, (f"lap {lid + 1}: pane A {a!r}, pane B {b!r}; "
                                              f"want {want_a} / {want_b}")
        got.append((a, b))
        # Mid-lap pane B still reads the running Δ (one second before the reference's flag).
        mid = s.reference_delta_vs_lap(lid, t_ref_end - 1.0)
        assert shown_b(lid, t_ref_end - 1.0) == mid, lid
    print(f"ok cross compare at the flag: panes {got}")


# ---------------------------------------------------------------- the demo, one real window
def _settle(seconds: float) -> None:
    # What a fixed wait this long would have run, and no longer (tests/_qtwait.py): a deferred
    # pass or debounce due inside it still fires; nothing due after it is waited for.
    _qtwait_settle(seconds)


@contextlib.contextmanager
def _demo_window():
    from PySide6.QtWidgets import QMessageBox

    from studio.app import StudioWindow
    from studio.dev import make_demo as md
    boxes = {k: getattr(QMessageBox, k) for k in ("critical", "warning", "information", "question")}
    for k in boxes:
        setattr(QMessageBox, k, staticmethod(lambda *a, **_kw: (_ for _ in ()).throw(
            AssertionError(f"a modal opened: {a[1:3]}"))))
    with tempfile.TemporaryDirectory(prefix="one_gap_") as folder:
        demo = os.path.join(folder, "GX019000.MP4")
        md.make(demo, render=False)     # the published demo's telemetry under a flat picture
        win = StudioWindow([])
        win.resize(1440, 900)
        win.show()
        try:
            done = {"v": False}
            conn = win.loadFinished.connect(lambda: done.__setitem__("v", True))
            win._open_recordings([demo])
            deadline = time.time() + 60
            while not done["v"] and time.time() < deadline:
                _settle(0.01)
            win.loadFinished.disconnect(conn)
            assert done["v"], "the demo did not load"
            _settle(0.4)
            yield win
        finally:
            win.close()
            win.deleteLater()
            _APP.processEvents()
            for k, fn in boxes.items():
                setattr(QMessageBox, k, fn)


def _table_cell(view, lid: int) -> str:
    from PySide6.QtWidgets import QTableWidget
    t = view.table if isinstance(view.table, QTableWidget) else view.table.findChild(QTableWidget)
    for r in range(t.rowCount()):
        if t.item(r, 0) is not None and t.item(r, 0).text().split()[-1] == str(lid + 1):
            return t.item(r, lap_table._DELTA_COL).text()
    raise AssertionError(f"no Laps row for lap {lid + 1}")


def test_the_demo_window_hero_chart_and_table_agree_at_the_flag():
    from studio import share_lapstrip
    with _demo_window() as win:
        s, v = win.session, win.view
        assert s.best_lap_id() == 12 and fmt_time(s.lap_time(4)) == "0:45.845", "not the demo"
        v.ideal_readout_btn.setChecked(False)          # the hero leads with Δbest
        strip = {b.lap_id: b for b in share_lapstrip.lapstrip_data(s).bars}
        for lid in (4, 0, 11):          # demo lap 5 first: the study's case
            ls, le = s.lap_window(lid)
            table = _table_cell(v, lid)
            ms = _ms(table)
            v._hero_rest_t = None
            v._apply_position(le - PARK_S)              # the app's lap-end park
            _settle(0.1)
            hero = v.diff_box.text().split()[1]          # "Δbest +0.90 s ▼     93 km/h"
            chart = v.plots.window_label.text().split("Δ to best ")[1].split()[0]
            assert (hero, chart) == (rule_b(ms, 2), rule_b(ms, 3)), (
                f"demo lap {lid + 1} at the flag: hero {hero}, chart readout {chart}, table "
                f"{table} (rule B: {rule_b(ms, 2)})")
            # The export's finish frame, through its text functions (no encode).
            spec = SimpleNamespace(lap_id=lid, lap_t0=s.media_time(ls), lap_t1=s.media_time(le),
                                   follow_laps=False, pass_subject=None)
            vals = ev.overlay_values_at(s, spec.lap_t1, spec)
            tail = ev.strip_tail(vals.delta_s, False, None, ev.delta_name(s))[0]
            last = broadcast.last_lap_rows(s, None)[lid]
            assert (tail, last[1]) == (f"Δbest {rule_b(ms, 2)}", table), (
                f"demo lap {lid + 1}: burned finish frame {tail!r}, LAST line {last[1]!r}, "
                f"table {table}")
            # The lap strip: its bar's gap is the table's, its legend's 2 dp is rule B's.
            assert fmt_signed(strip[lid].gap_s, 3) == table
            assert fmt_signed(strip[lid].gap_s, 2) == rule_b(ms, 2), (lid, strip[lid].gap_s)
        # Mid-lap nothing moved: 20 ms before lap 5's flag the hero reads the running Δ.
        v._apply_position(s.lap_window(4)[1] - 0.02)
        _settle(0.1)
        assert v.diff_box.text().split()[1] == "+0.89", v.diff_box.text()
        _hero_at_a_few_ms(s, v)


def _hero_at_a_few_ms(s, v) -> None:
    """The hero and its tooltip, in the real window, for a finished gap of a few ms: lap 5's
    `lap_delta_shown` answers each gap in turn (the source the hero reads at the flag), and the
    window renders it. The hero leading with Δbest prints rule B's digits, NEUTRAL and arrow-less
    under the timing step (`broadcast.is_level`) — unchanged by `theme.reads_even`, coloured with
    its ▼ at 70 ms. In the default ideal-leading mode the tooltip's Δbest prints the same digits,
    with the arrow from the first printed hundredth (5 ms as 6 ms), none at 0.00."""
    from studio._signal import PrintedGap
    le = s.lap_window(4)[1]
    try:
        for ms in (-6, -5, -4, 4, 5, 6, 70):
            gap = PrintedGap.of_ms(ms)
            s.lap_delta_shown = lambda _lid, _t, _g=gap: _g
            want = rule_b(ms, 2)
            arrow = "" if want == "0.00" else (theme.DELTA_BEHIND_ARROW if ms > 0
                                               else theme.DELTA_AHEAD_ARROW)
            v.ideal_readout_btn.setChecked(False)
            v._hero_rest_t = None
            v._apply_position(le - PARK_S)
            text, colour = v.diff_box.text(), v.diff_box.delta_colour()
            coloured = abs(ms) >= 70
            assert text.split()[1] == want and (colour is not None) == coloured \
                and (_arrow(text) == (arrow if coloured else "")), (ms, text, colour)
            v.ideal_readout_btn.setChecked(True)
            v._apply_position(le - PARK_S)
            assert v.diff_box.text().startswith("Δideal"), v.diff_box.text()
            tip = v.diff_box.toolTip()
            run = tip.split("Δ to your best lap here: ", 1)[1]
            shown = f"{want} s" + (f" {arrow}" if arrow else "")
            assert run.startswith(shown) and _arrow(run[len(shown):len(shown) + 2]) == "", (
                ms, tip)
    finally:
        del s.lap_delta_shown
        v.ideal_readout_btn.setChecked(False)


def _run_all():
    for fn in (test_rule_b_rounds_the_integer_half_away_from_zero,
               test_the_zero_band_is_for_the_running_delta_only,
               test_printed_ms_has_one_home,
               test_the_pb_copy_and_the_race_readout_print_the_printed_gap,
               test_synthetic_half_way_gaps_print_one_number_on_every_surface,
               test_synthetic_negative_gaps_against_a_later_best_print_one_number,
               test_every_two_decimal_surface_prints_one_figure_for_a_few_ms,
               test_a_gap_that_prints_as_zero_carries_no_sign,
               test_the_compare_surfaces_print_one_figure_and_colour_it_by_the_print,
               test_a_cross_compare_states_one_gap_in_both_panes_at_the_flag,
               test_the_demo_window_hero_chart_and_table_agree_at_the_flag):
        fn()
    print("test_one_gap_at_the_flag: all ok")


if __name__ == "__main__":
    _run_all()
