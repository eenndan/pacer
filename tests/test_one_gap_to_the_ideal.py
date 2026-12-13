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

LEVEL IS DECIDED BY THE PRINTED DIGITS (review of #883). A printed gap of exactly 5 ms prints
"0.01" under half up, but the card's even band and the hero's ±5 ms band called it level: the
tile said 0.01 s, the card "level with your ideal lap", the hero "Δideal 0.00 s". A gap to the
ideal is level exactly when it PRINTS 0.00 (`_signal.prints_level`), on every surface.

WHAT THIS HOLDS, on the demo's telemetry (`make_demo`, no picture) in ONE real `StudioWindow`:
  * at every valid lap's flag the REAL hero's Δideal (`CentralView.diff_box`) and the Δ-to-ideal
    chart readout's value (`PlotsView._flag_delta`) are the lap's printed time less the ideal's,
    rounded half up — laps 5 and 12 are the two that read otherwise before; mid-lap the running
    Δideal is unchanged;
  * the headline — Stats tile, report row, CORNERS sentence, share card, real hero at the best
    lap's flag — prints one figure on the demo and with the ideal nudged to print a gap of 0.295
    (raw `%.2f` 0.29), 0.285 (half EVEN would say 0.28), and 4 / 5 / 6 ms (level / 0.01 / 0.01);
  * an ideal printed SLOWER than the best lap (a lap faster than the ideal): the card says level
    and `format_ideal_run` / the hero floor at 0.00.

Run: python tests/test_one_gap_to_the_ideal.py   (~5 s: one demo window)
"""
import contextlib
import dataclasses
import os
import sys
import tempfile
import time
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
from _qtwait import settle  # noqa: E402

_APP = themed_app()

from studio import coaching, export_data, share_card, theme  # noqa: E402
from studio._signal import fmt_time  # noqa: E402
from studio.plots_view import DELTA_BASELINE_IDEAL, PlotsView  # noqa: E402
from studio.stats_ideal import IdealSection  # noqa: E402

PARK_S = 1e-6        # `timeline.LAP_END_INSIDE_S`: where the app parks a lap played to its end
LEVEL_CARD = "level with your ideal lap"


def rule(lap_s: float, ideal_s: float) -> str:
    """The expected 2-dp gap, independently: the two strings `fmt_time` prints, subtracted in
    decimal, rounded half up — no `_signal` helper involved. Unsigned."""
    def printed(s: float) -> Decimal:
        m, sec = fmt_time(s).split(":")
        return int(m) * 60 + Decimal(sec)
    q = (printed(lap_s) - printed(ideal_s)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return f"{abs(q):.2f}"


# ---------------------------------------------------------------- one real window on the demo
_WIN = None
_TMP = tempfile.TemporaryDirectory(prefix="one_gap_ideal_")   # the demo file, for the process
_BOXES = {}


def _window():
    global _WIN
    if _WIN is None:
        from PySide6.QtWidgets import QMessageBox

        from studio.app import StudioWindow
        from studio.dev import make_demo as md
        for k in ("critical", "warning", "information", "question"):
            _BOXES[k] = getattr(QMessageBox, k)
            setattr(QMessageBox, k, staticmethod(lambda *a, **_kw: (_ for _ in ()).throw(
                AssertionError(f"a modal opened: {a[1:3]}"))))
        demo = os.path.join(_TMP.name, "GX019000.MP4")
        md.make(demo, render=False)
        _WIN = StudioWindow([])
        _WIN.resize(1440, 900)
        _WIN.show()
        done = {"v": False}
        conn = _WIN.loadFinished.connect(lambda: done.__setitem__("v", True))
        _WIN._open_recordings([demo])
        deadline = time.time() + 60
        while not done["v"] and time.time() < deadline:
            settle(0.01)
        _WIN.loadFinished.disconnect(conn)
        assert done["v"], "the demo did not load"
        settle(0.3)
        s = _WIN.session
        assert fmt_time(s.lap_time(4)) == "0:45.845", "not the demo"
        assert fmt_time(s.ideal_total()) == "0:44.650", "not the demo's ideal"
        assert _WIN.view.ideal_readout_btn.isChecked(), "the hero does not lead with Δideal"
    return _WIN


def teardown_module(_module=None):
    """Close what this file showed, and put the message boxes back."""
    global _WIN
    if _WIN is not None:
        _WIN.close()
        _WIN.deleteLater()
        _APP.processEvents()
        _WIN = None
    from PySide6.QtWidgets import QMessageBox
    for k, fn in _BOXES.items():
        setattr(QMessageBox, k, fn)


def _hero(win, lid: int, t: float) -> str:
    """The REAL hero's Δ run (`CentralView.diff_box`) with the playhead parked at `t` in `lid`
    — via a point inside the lap first, so every park is a fresh render."""
    v, s = win.view, win.session
    ls, le = s.lap_window(lid)
    for at in ((ls + le) / 2, t):
        v._hero_rest_t = None
        v._apply_position(at)
        settle(0.02)
    return v.diff_box.text().split("     ")[0]


def _chart_readout(s, lid: int, t: float, running: float):
    """`PlotsView._flag_delta` on the Δ-to-ideal chart with the cursor at `t` in lap `lid`."""
    view = SimpleNamespace(_cursor_t=t, session=s, _lap_at_cursor=lambda: lid,
                           _delta_baseline_kind=DELTA_BASELINE_IDEAL)
    return PlotsView._flag_delta(view, lid, running)


def test_every_lap_at_the_flag_states_its_printed_gap_to_the_ideal():
    win = _window()
    s = win.session
    ideal = s.ideal_total()
    checked, moved = 0, []
    for lid in s.valid_lap_ids():
        end = s.lap_window(lid)[1] - PARK_S
        want = rule(s.lap_time(lid), ideal)
        faster = fmt_time(s.lap_time(lid)) < fmt_time(ideal)
        expect = "Δideal 0.00 s" if faster or want == "0.00" else f"Δideal +{want} s"
        hero = _hero(win, lid, end)
        assert hero == expect, (
            f"demo lap {lid + 1} ({fmt_time(s.lap_time(lid))} vs the ideal's "
            f"{fmt_time(ideal)}): the hero at the flag reads {hero!r}, printed times say {expect!r}")
        running = s.delta_to_ideal_at(lid, end)
        chart = theme.format_delta_value(_chart_readout(s, lid, end, running))
        assert chart.lstrip("+−") == want, (
            f"demo lap {lid + 1}: Δ-to-ideal chart readout at the flag {chart!r}, printed times "
            f"say {want}")
        if f"{running:.2f}" != want:
            moved.append(lid + 1)
        checked += 1
    assert checked >= 7, checked
    # The two laps the running Δ misprinted: the test reads the case it was written for.
    assert {5, 12} <= set(moved), moved
    # Mid-lap the running Δideal stands (20 ms before lap 5's flag): hero and chart.
    mid = s.lap_window(4)[1] - 0.02
    assert _hero(win, 4, mid) == theme.format_ideal_run(s.delta_to_ideal_at(4, mid))
    assert _chart_readout(s, 4, mid, 1.23) == 1.23


def _headline(win) -> dict[str, str]:
    """Each headline surface's text, the number alone ("0.30"), or "level" for a card that says
    so and a hero that reads its unsigned zero."""
    s = win.session
    out = {}
    sec = IdealSection(lambda _cid: None)
    sec.refresh(s)
    out["Stats tile"] = sec.t_gap.value.text().removesuffix(" s")
    ideal = next(g for g in export_data.stats_summary(s) if g.title == "IDEAL LAP")
    out["report row"] = dict(ideal.rows)[export_data.IDEAL_GAP_ROW].removesuffix(" s")
    sentence = coaching.ideal_gap_sentence(coaching.ideal_gap_s(s))
    out["CORNERS sentence"] = sentence.split(" is ")[1].split(" s ")[0]
    out.update(_card_and_hero(win))
    return out


def _card_and_hero(win) -> dict[str, str]:
    s = win.session
    card = share_card.hero_delta_line(share_card.card_data(s).delta_to_ideal_s)
    best = s.best_lap_id()
    hero = _hero(win, best, s.lap_window(best)[1] - PARK_S)
    return {"share card": "level" if card == LEVEL_CARD else card.removeprefix("+").split(" s ")[0],
            "hero at the best lap's flag": "level" if hero == "Δideal 0.00 s"
            else hero.removeprefix("Δideal +").removesuffix(" s")}


@contextlib.contextmanager
def _ideal_printed_as(s, target_s: float):
    """`s` with its ideal lap moved to the raw `target_s`: the move spread over the segments in
    proportion to the best lap's gain in each (a pure display fixture — every surface reads the
    total), restored on the way out."""
    sb = s.ideal_segment_bests()
    row = sb.times[sb.lap_ids.index(s.best_lap_id())]
    gains = [float(row[j]) - b for j, b in enumerate(sb.bests)]
    shift = target_s - sb.total
    bests = [b + shift * g / sum(gains) for b, g in zip(sb.bests, gains, strict=True)]
    nudged = dataclasses.replace(sb, bests=bests)
    assert abs(nudged.total - target_s) < 1e-9
    names = ("ideal_segment_bests", "ideal_total", "theoretical_best")
    s.ideal_segment_bests = lambda: nudged
    s.ideal_total = lambda: nudged.total
    s.theoretical_best = lambda: nudged.total
    try:
        yield nudged.total
    finally:
        for n in names:
            delattr(s, n)


def test_the_headline_gap_to_the_ideal_is_one_figure():
    win = _window()
    s = win.session
    best_s = s.lap_time(s.best_lap_id())
    assert fmt_time(best_s) == "0:44.950"
    got = _headline(win)
    assert set(got.values()) == {"0.30"}, got

    # (raw ideal, the printed gap, what every surface prints) — the raw ideal sits 0.4 ms above
    # its printed value, so the RAW best − ideal is 0.4 ms under the printed gap.
    cases = (
        (44.6554, "0.295", "0.30"),     # half-way: `%.2f` of the raw 0.2949 said 0.29
        (44.6654, "0.285", "0.29"),     # half-way over an EVEN digit: half-even says 0.28
        (44.9464, "0.004", "level"),    # prints 0.00 → level, on every surface
        (44.9454, "0.005", "0.01"),     # prints 0.01 → NOT level (the card and hero said level)
        (44.9444, "0.006", "0.01"),
    )
    assert f"{Decimal('0.285').quantize(Decimal('0.01'))}" == "0.28"   # half-even differs here
    for raw, gap, want in cases:
        with _ideal_printed_as(s, raw) as ideal:
            assert f"{Decimal(fmt_time(best_s)[2:]) - Decimal(fmt_time(ideal)[2:])}" == gap
            got = _headline(win)
        number = "0.00" if want == "level" else want
        expect = {"Stats tile": number, "report row": number, "CORNERS sentence": number,
                  "share card": want, "hero at the best lap's flag": want}
        assert got == expect, (
            f"best 0:44.950 less the ideal's {fmt_time(ideal)} is a printed {gap}: every surface "
            f"should print {want}; they print {got}")


def test_an_ideal_printed_slower_than_the_lap_is_floored_at_zero():
    """A lap printed FASTER than the ideal (here: the ideal moved 10.4 ms past the best lap): the
    card says level and the hero floors at an unsigned 0.00 — never a minus on "time on the
    table"."""
    win = _window()
    s = win.session
    with _ideal_printed_as(s, 44.9604) as ideal:
        assert fmt_time(ideal) == "0:44.960"
        best = s.best_lap_id()
        gap = s.ideal_gap(best)
        assert gap is not None and gap.ms == -10, gap
        assert theme.format_ideal_run(gap) == "Δideal 0.00 s"
        got = _card_and_hero(win)
    assert got == {"share card": "level", "hero at the best lap's flag": "level"}, got


if __name__ == "__main__":
    t0 = time.time()
    try:
        for fn in (test_every_lap_at_the_flag_states_its_printed_gap_to_the_ideal,
                   test_the_headline_gap_to_the_ideal_is_one_figure,
                   test_an_ideal_printed_slower_than_the_lap_is_floored_at_zero):
            fn()
            print(f"PASS {fn.__name__}")
    finally:
        teardown_module()
    print(f"all passed in {time.time() - t0:.1f} s")
