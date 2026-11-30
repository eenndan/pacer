"""A session with ONE valid lap has nothing to compare it against: no Δ chart of the lap against itself, no "Δbest 0.00 s" (cool/one-lap-no-self-delta).

WHY. On a one-lap session the lower chart drew a flat zero line under "Δ to best (s)" and the hero
read "Δbest 0.00 s" in the app's largest type: the lap compared with itself, presented as a
measurement. The ideal lap is no escape there — it is the per-segment minimum over the clean laps,
which is that same lap. The app's own HTML report already said so ("No Δ chart: with one lap there
is nothing to compare it against."), and the one comparison that would mean something, the previous
personal best, was offered only on the PB card.

THE RULE. `Session.has_delta_baseline()` — a reference loaded, or a second valid lap — decides it.
Without one, the best lap drawn alone shows the app's empty-state card over the Δ plot (the speed
chart keeps drawing: speed is real data), the readout reads "Δ to best —", and the hero prints the
no-value form "Δbest —". When the PB card would offer "Compare with your previous PB", the card
offers the same gesture, through the same slot. Any baseline brings today's chart back unchanged.

Pinned:
  1. the chart over a stub session: the card, no Δ curve, "Δ to best —"; the action shows only when
     offered and emits `deltaActionRequested`; two laps (even a single-donor ideal) and a loaded
     reference draw as before;
  2. the real window on a synthetic one-lap recording of the built-in circuit, jailed: the card
     and "Δbest —" with no previous PB (no action), then with a slower prior row at the track the
     card's action makes the same call the PB card's does; then the 14-lap demo in the same window
     reads as before (no card, a Δ curve, a Δ number in the hero).

Run: python tests/test_one_lap_no_self_delta.py
"""
import json
import os
import shutil
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ["PACER_NO_MEDIA"] = "1"
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from _qtapp import themed_app  # noqa: E402

_APP = themed_app()

from test_charts_panel import _laps, _StubSession  # noqa: E402
from test_debrief_landing import _fresh_app_support, _open, _settle  # noqa: E402

from studio import plots_view  # noqa: E402


class _Session(_StubSession):
    """The charts stub plus the one question this change asks of a Session."""

    def __init__(self, laps, *, baseline: bool, **kw):
        super().__init__(laps, **kw)
        self._baseline = baseline

    def has_delta_baseline(self):
        return self._baseline or self.has_reference()


def _chart(n, *, baseline, select=(0,), **kw):
    v = plots_view.PlotsView(_Session(_laps(n), best=0, baseline=baseline, **kw))
    v.resize(900, 520)
    v.show()
    v.set_laps(list(select))
    for _ in range(4):
        _APP.processEvents()
    return v


def _close(*widgets):
    for w in widgets:
        w.close()
        w.deleteLater()
    _APP.processEvents()


def test_one_lap_shows_the_card_and_no_delta_curve():
    v = _chart(1, baseline=False, ideal_donor=0)
    try:
        assert v._delta_curves == [], f"a Δ of the lap against itself was drawn: {v._delta_curves}"
        card = v._delta_empty
        assert v.delta_is_empty() and card.isVisible(), "no one-lap card over the Δ plot"
        assert card.title.text() == plots_view.DELTA_ONE_LAP_TITLE, card.text()
        assert 0 in v._speed_curves, "the speed chart must keep drawing the lap"
        assert "Δ to best —" in v.window_label.text(), v.window_label.text()
        # Over the Δ plot, not over the speed chart above it.
        top = v.glw.mapFromScene(v.p_delta.sceneBoundingRect().topLeft()).y()
        assert card.geometry().top() >= top - 1, (card.geometry(), top)
        # No action until one is offered; offered, it is a button that emits the request.
        assert card.action_button is None or card.action_button.isHidden()
        asked = []
        v.deltaActionRequested.connect(lambda: asked.append(True))
        v.set_delta_action("Compare with your previous PB", "tip")
        _APP.processEvents()
        assert card.action_button is not None and card.action_button.isVisible()
        card.action_button.click()
        assert asked == [True], asked
        v.set_delta_action(None)
        assert card.action_button.isHidden()
    finally:
        _close(v)
    print("test_one_lap_shows_the_card_and_no_delta_curve OK")


def test_any_baseline_draws_the_chart_as_before():
    # Two laps, the best alone with a single-donor ideal: still the honest Δ-to-best zero, drawn.
    two = _chart(2, baseline=True, ideal_donor=0)
    # Two laps selected: a real comparison.
    both = _chart(2, baseline=True, select=(0, 1))
    # One lap, but a reference recording loaded: the lap against that lap.
    ref = _chart(1, baseline=False, reference="GX0060 · best lap 1:08.200")
    try:
        for name, v in (("two laps, best alone", two), ("two laps", both), ("reference", ref)):
            assert v._delta_curves, f"{name}: no Δ curve drawn"
            assert not v.delta_is_empty() and v._delta_empty.isHidden(), f"{name}: card shown"
        assert ref.delta_baseline_kind() == plots_view.DELTA_BASELINE_REFERENCE
    finally:
        _close(two, both, ref)
    print("test_any_baseline_draws_the_chart_as_before OK")


def _one_lap_recording(folder):
    """One flying lap (out-lap, one timed lap, in-lap) at the built-in demo circuit, so the
    timing is verified and the library decides a PB."""
    from studio.dev import make_demo as md
    from studio.dev import synth_gopro as sg
    keep = sg.RECORDING_NUMBER
    sg.RECORDING_NUMBER = 9321
    try:
        rec = sg.generate(os.path.join(folder, "gen"), seed=5, laps=1, chapters=1,
                          origin=md.DEMO_ORIGIN)
    finally:
        sg.RECORDING_NUMBER = keep
    return rec.paths[0]


def _surfaces(win):
    v = win.view
    if v.is_debrief():
        v._end_debrief(restore_tab=False)
    v.tab_bar.setCurrentIndex(0)
    _settle(0.3)
    return v, v.plots


def test_the_real_window_one_lap_then_a_previous_pb_then_the_demo():
    from studio import library
    from studio.app import StudioWindow
    from studio.dev import make_demo as md
    with tempfile.TemporaryDirectory(prefix="one_lap_") as folder, _fresh_app_support() as jail:
        path = _one_lap_recording(folder)
        win = StudioWindow([])
        win.resize(1280, 800)
        win.show()
        try:
            # 1. No previous PB: the card says why, no action; the hero has no Δ to print.
            _open(win, path)
            assert len(win.session.valid_lap_ids()) == 1, win.session.valid_lap_ids()
            v, pv = _surfaces(win)
            hero = v.diff_box.text()
            assert hero.startswith("Δbest —"), f"the hero measures the lap against itself: {hero!r}"
            assert "0.00" not in hero, hero
            assert not pv._delta_curves, "the Δ chart draws the lap against itself"
            assert not win.session.has_delta_baseline()
            assert pv.delta_is_empty() and pv._delta_empty.isVisible()
            assert pv._delta_empty.action_button is None or pv._delta_empty.action_button.isHidden()

            # 2. A slower prior row at this track: the same recording is a first open again and
            # beats it, so the PB card offers the compare — and so does the chart's card.
            idx = library.load()
            row = next(e for e in idx["entries"] if path in (e.get("paths") or []))
            prior_file = os.path.join(folder, "prior", "GX019320.MP4")
            os.makedirs(os.path.dirname(prior_file))
            shutil.copyfile(path, prior_file)
            prior = {**row, "fingerprint": "GX9320", "stem": "GX019320", "paths": [prior_file],
                     "best": row["best"] + 0.3, "start_ms": row["start_ms"] - 3_600_000}
            with open(os.path.join(jail, "library.json"), "w") as f:
                json.dump({**idx, "entries": [prior]}, f)
            _open(win, path)
            assert win.library_ctl.previous_pb is not None, "setup: no PB beat decided"
            v, pv = _surfaces(win)
            btn = pv._delta_empty.action_button
            assert pv.delta_is_empty() and btn is not None and btn.isVisible(), \
                "the one-lap card does not offer the previous PB"
            toast = getattr(win, "_pb_toast", None)
            assert toast is not None and toast.compare_btn is not None, "setup: no PB card offer"
            calls = []
            win._start_reference_load = lambda paths: calls.append(("load", list(paths))) or False
            toast.compare_btn.click()
            _settle(0.1)
            btn.click()
            _settle(0.1)
            assert calls == [("load", [prior_file])] * 2, calls

            # 3. The demo in the same window: a baseline, so the chart and the hero as before.
            demo = os.path.join(folder, "demo", "GX019001.MP4")
            md.make(demo, render=False)
            _open(win, demo)
            v, pv = _surfaces(win)
            assert win.session.has_delta_baseline()
            assert not pv.delta_is_empty() and pv._delta_empty.isHidden()
            assert pv._delta_curves, "the demo's Δ curve is gone"
            assert "—" not in v.diff_box.text().split("     ")[0], v.diff_box.text()
        finally:
            win.close()
            win.deleteLater()
            _settle(0.1)
    print("test_the_real_window_one_lap_then_a_previous_pb_then_the_demo OK")


def _run_all():
    test_one_lap_shows_the_card_and_no_delta_curve()
    test_any_baseline_draws_the_chart_as_before()
    test_the_real_window_one_lap_then_a_previous_pb_then_the_demo()
    print("\nAll one-lap Δ tests passed.")


if __name__ == "__main__":
    _run_all()
