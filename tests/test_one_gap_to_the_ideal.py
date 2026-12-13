"""Every surface states ONE gap to the ideal lap: the difference of the two printed times.

WHY. #855 ("one gap at the flag") made a finished lap's gap to the BEST lap the difference of the
two printed lap times (`_signal.printed_gap_ms`), a 2-decimal print rounding those milliseconds
half up (`ms_text`). The gap to the IDEAL lap was left on the old rule. The ideal has a printed
time — the Stats tile, the report and laps.csv print it (0:44.650 on the demo) — yet the hero's
Δideal at a lap's flag, and the Δ-to-ideal chart's readout there, printed the running Δ sampled at
the line through `%.2f` of a double: demo lap 5 (0:45.845) read "Δideal +1.19 s" and lap 12
(0:45.165) "+0.51 s" where the printed times differ by 1.195 and 0.515. The headline — "on the
table" on the Stats tile and in the report, the CORNERS sentence, the share card — printed `%.2f`
of the raw best − ideal: right on the demo and both synthetic recordings measured (0.30, 0.21,
0.13), wrong on any session whose two printed times differ by a half-way figure.

WHAT THIS HOLDS, on the demo's telemetry (`make_demo`, no picture) through the real loader:
  * at every valid lap's flag the hero's Δideal (`Session.ideal_delta_shown` through
    `theme.format_ideal_run`, its display clamp at 0 kept) and the Δ-to-ideal chart readout's
    value (`PlotsView._flag_delta`) are the lap's printed time less the ideal's printed time,
    rounded by rule B — laps 5 and 12 are the two that read otherwise before;
  * the headline, on the demo as loaded AND with its ideal nudged 4.9 ms (to 0:44.655, a half-way
    gap of 0.295) — the Stats "on the table" tile, the report's IDEAL LAP row, the Stats/report
    CORNERS sentence, the share card's Δ line and the hero at the best lap's flag all print 0.30;
  * mid-lap the running Δideal is unchanged (it is not a printed-time quantity).

Run: python tests/test_one_gap_to_the_ideal.py
"""
import dataclasses
import os
import sys
import tempfile
from decimal import ROUND_HALF_UP, Decimal
from types import SimpleNamespace

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
sys.path.insert(0, HERE)

from studio.dev._jail import divert_app_support  # noqa: E402

_JAIL = divert_app_support("pacer-test-one-gap-to-the-ideal-")

from _qtapp import themed_app  # noqa: E402

_APP = themed_app()

from studio import coaching, export_data, share_card, theme  # noqa: E402
from studio._signal import fmt_time  # noqa: E402
from studio.plots_view import DELTA_BASELINE_IDEAL, PlotsView  # noqa: E402
from studio.session import Session  # noqa: E402
from studio.stats_ideal import IdealSection  # noqa: E402

PARK_S = 1e-6        # `timeline.LAP_END_INSIDE_S`: where the app parks a lap played to its end


def rule(lap_s: float, ideal_s: float) -> str:
    """The expected 2-dp gap, independently: the two strings `fmt_time` prints, subtracted in
    decimal, rounded half up — no `_signal` helper involved."""
    def printed(s: float) -> Decimal:
        m, sec = fmt_time(s).split(":")
        return int(m) * 60 + Decimal(sec)
    q = (printed(lap_s) - printed(ideal_s)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return f"{abs(q):.2f}"


_SESSION = None
_TMP = tempfile.TemporaryDirectory(prefix="one_gap_ideal_")   # the demo file, for the process


def _demo() -> Session:
    global _SESSION
    if _SESSION is None:
        from studio.dev import make_demo as md
        demo = os.path.join(_TMP.name, "GX019000.MP4")
        md.make(demo, render=False)
        _SESSION = Session.load_whole([demo])
        assert fmt_time(_SESSION.lap_time(4)) == "0:45.845", "not the demo"
        assert fmt_time(_SESSION.ideal_total()) == "0:44.650", "not the demo's ideal"
    return _SESSION


def _hero(s, lid: int, t: float):
    """The hero's Δideal source, looked up as `CentralView._update_diff_box` looks it up."""
    return (getattr(s, "ideal_delta_shown", None) or s.delta_to_ideal_at)(lid, t)


def _chart_readout(s, lid: int, t: float, running: float):
    """`PlotsView._flag_delta` on the Δ-to-ideal chart with the cursor at `t` in lap `lid`."""
    view = SimpleNamespace(_cursor_t=t, session=s, _lap_at_cursor=lambda: lid,
                           _delta_baseline_kind=DELTA_BASELINE_IDEAL)
    return PlotsView._flag_delta(view, lid, running)


def test_every_lap_at_the_flag_states_its_printed_gap_to_the_ideal():
    s = _demo()
    ideal = s.ideal_total()
    checked, moved = 0, []
    for lid in s.valid_lap_ids():
        end = s.lap_window(lid)[1] - PARK_S
        want = rule(s.lap_time(lid), ideal)
        if s.lap_time(lid) < ideal:
            want = "0.00"                     # the hero's display clamp (`format_ideal_run`)
        hero = theme.format_ideal_run(_hero(s, lid, end))
        assert hero == f"Δideal +{want} s" or (want == "0.00" and hero == "Δideal 0.00 s"), (
            f"demo lap {lid + 1} ({fmt_time(s.lap_time(lid))} vs the ideal's "
            f"{fmt_time(ideal)}): hero at the flag {hero!r}, printed times say +{want}")
        running = s.delta_to_ideal_at(lid, end)
        chart = theme.format_delta_value(_chart_readout(s, lid, end, running))
        assert chart.lstrip("+−") == rule(s.lap_time(lid), ideal), (
            f"demo lap {lid + 1}: Δ-to-ideal chart readout at the flag {chart!r}, printed times "
            f"say {rule(s.lap_time(lid), ideal)}")
        if f"{running:.2f}" != want:
            moved.append(lid + 1)
        checked += 1
    assert checked >= 7, checked
    # The two laps the running Δ misprinted: the test reads the case it was written for.
    assert {5, 12} <= set(moved), moved
    # Mid-lap the running Δideal stands (20 ms before lap 5's flag).
    mid = s.lap_window(4)[1] - 0.02
    assert _hero(s, 4, mid) == s.delta_to_ideal_at(4, mid)
    assert _chart_readout(s, 4, mid, 1.23) == 1.23


def _headline(s) -> dict[str, str]:
    """The ideal-gap figure as each headline surface prints it (the number alone)."""
    out = {}
    sec = IdealSection(lambda _cid: None)
    sec.refresh(s)
    out["Stats tile"] = sec.t_gap.value.text().removesuffix(" s")
    ideal = next(g for g in export_data.stats_summary(s) if g.title == "IDEAL LAP")
    out["report row"] = dict(ideal.rows)[export_data.IDEAL_GAP_ROW].removesuffix(" s")
    sentence = coaching.ideal_gap_sentence(coaching.ideal_gap_s(s))
    out["CORNERS sentence"] = sentence.split(" is ")[1].split(" s ")[0]
    card = share_card.hero_delta_line(share_card.card_data(s).delta_to_ideal_s)
    out["share card"] = card.removeprefix("+").split(" s ")[0]
    best = s.best_lap_id()
    hero = theme.format_ideal_run(_hero(s, best, s.lap_window(best)[1] - PARK_S))
    out["hero at the best lap's flag"] = hero.removeprefix("Δideal +").removesuffix(" s")
    return out


def test_the_headline_gap_to_the_ideal_is_one_figure():
    s = _demo()
    best_s, ideal = s.lap_time(s.best_lap_id()), s.ideal_total()
    want = rule(best_s, ideal)
    got = _headline(s)
    assert want == "0.30" and set(got.values()) == {want}, (want, got)

    # The same session with its ideal 4.9 ms slower in one segment: 0:44.655 printed, a printed
    # gap of 0.295 — the half-way figure `%.2f` of the raw 0.2949 rounded to 0.29.
    sb = s.ideal_segment_bests()
    k = max(range(len(sb.bests)), key=lambda j: float(sb.times[sb.lap_ids.index(s.best_lap_id()),
                                                                  j]) - sb.bests[j])
    bests = list(sb.bests)
    bests[k] += 44.6554 - sb.total
    nudged = dataclasses.replace(sb, bests=bests)
    assert fmt_time(nudged.total) == "0:44.655" and f"{best_s - nudged.total:.2f}" == "0.29"
    saved = {n: getattr(s, n) for n in ("ideal_segment_bests", "ideal_total", "theoretical_best")}
    s.ideal_segment_bests = lambda: nudged
    s.ideal_total = lambda: nudged.total
    s.theoretical_best = lambda: nudged.total
    try:
        want = rule(best_s, nudged.total)
        got = _headline(s)
    finally:
        for n in saved:
            delattr(s, n)
    assert want == "0.30" and set(got.values()) == {want}, (
        f"best {fmt_time(best_s)} less the ideal's 0:44.655 is 0.295 → {want}; the surfaces "
        f"print {got}")


if __name__ == "__main__":
    import time
    t0 = time.time()
    for fn in (test_every_lap_at_the_flag_states_its_printed_gap_to_the_ideal,
               test_the_headline_gap_to_the_ideal_is_one_figure):
        fn()
        print(f"PASS {fn.__name__}")
    print(f"all passed in {time.time() - t0:.1f} s")
