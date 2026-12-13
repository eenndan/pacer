"""A ⚠ lap's gap has ONE colour meaning, in the app and in every export: none.

WHY THIS FILE EXISTS (cool/a-flagged-laps-gap-has-one-colour). A ⚠ lap — a GPS dropout its time can
feel, a lap that left the line, a lap timed across a missing chapter — is kept out of the bests.
The exports drew its gap neutral from #711 on ("a green −0.73 would say it beat a best it is kept
out of"), while the app kept colouring the same number: on the six-lap dropout synthetic below
(`_synthetic.write_dropout_gopro`, laps 3 and 4 ⚠), lap 4's hero read "Δbest +0.20 s ▼" in the
loss colour and its Laps-table bar was the behind hue, while its clip's strip and Broadcast's LAST
line burned the figure white. The rule is now one function, `data_quality.gap_is_neutral`, and
every surface that colours a lap's gap asks it.

What is pinned, on the REAL loader's session (one load, ~2 s):
  * the hero (Δbest lead, mid-lap) — neutral and arrowless on a ⚠ lap; on a clean lap exactly the
    colour and arrow it had before (the behind/ahead hue past the timing step);
  * the Laps table's Δbest bar — TONE_FLAGGED on a ⚠ lap, the old level/behind tone otherwise;
  * the Corners tab's Δ column — no colour on a ⚠ lap, `corner_delta_colour` otherwise;
  * the live compare's badges and seam — neutral and arrowless for any pair with a ⚠ lap;
  * the Classic strip (a whole-recording export, every frame) and Broadcast's LAST line — the
    export's own colours, checked against the same rule for the same laps;
  * and that each of them ASKS the rule: swapping `gap_is_neutral` flips them all.

Run: python tests/test_flagged_lap_gap_colour.py
"""
import os
import sys
import tempfile

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")
_HERE = os.path.dirname(os.path.abspath(__file__))
_REPO = os.path.dirname(_HERE)
sys.path.insert(0, _REPO)
sys.path.insert(0, _HERE)

from _qtapp import themed_app  # noqa: E402

_APP = themed_app()

from studio import data_quality as dq  # noqa: E402
from studio import export_video as ev  # noqa: E402
from studio import lap_table as LT  # noqa: E402
from studio import theme  # noqa: E402
from studio.export_palette import EXPORT  # noqa: E402
from studio.overlay import broadcast  # noqa: E402

_TMP = tempfile.TemporaryDirectory(prefix="flagged_gap_")
_STATE: dict = {}


def _session():
    """The six-lap dropout recording (0-based laps 2 and 3 ⚠), loaded once per process."""
    if "s" not in _STATE:
        from _synthetic import write_dropout_gopro

        from studio.session import Session
        paths, _holes = write_dropout_gopro(os.path.join(_TMP.name, "dropout"))
        _STATE["s"], _STATE["paths"] = Session.load(paths), paths
    return _STATE["s"]


def _view():
    if "view" not in _STATE:
        from studio.central_view import CentralView
        _STATE["view"] = CentralView(_session(), _STATE["paths"], sidecar_path=None)
    return _STATE["view"]


def _mid(s, lap, frac=0.6):
    t0, t1 = s.lap_window(lap)
    return t0 + frac * (t1 - t0)


def _hero(lap):
    view = _view()
    view.ideal_readout_btn.setChecked(False)
    view._update_diff_box(_mid(view.session, lap), 50.0, lap)
    return view.diff_box.text(), view.diff_box.delta_colour()


def _old_hero_colour(d):
    """What the hero coloured a Δ before this change, on every lap: the gain/loss hue past the
    printed timing step, else neutral (`_level_readout` with no ⚠ clause)."""
    return None if broadcast.is_level(d) else theme.delta_colour(d)


def test_the_recording_has_flagged_and_clean_laps():
    """The premise: two ⚠ laps, both off the best, and the best a clean lap — so a ⚠ lap's gap is a
    real, coloured-before number. A ⚠ lap is never the best here (it can be only when EVERY lap is
    ⚠: the bests then fall back to a dropout-only lap, `bests.Bests.best_candidate_ids`)."""
    s = _session()
    flagged = dq.not_counted_ids(s)
    assert flagged == {2, 3}, flagged
    assert s.best_lap_id() not in flagged
    print("test_the_recording_has_flagged_and_clean_laps OK")


def test_the_rule():
    """`gap_is_neutral` is membership of the ⚠ set, None never; `not_counted_ids_now` is the same
    set, memoized on the `valid_lap_ids` list it was read from."""
    assert dq.gap_is_neutral(3, frozenset({3})) and not dq.gap_is_neutral(2, frozenset({3}))
    assert not dq.gap_is_neutral(None, frozenset({3}))
    s = _session()
    first = dq.not_counted_ids_now(s)
    assert first == dq.not_counted_ids(s) and dq.not_counted_ids_now(s) is first
    print("test_the_rule OK")


def test_hero_is_neutral_on_a_flagged_lap_and_unchanged_on_a_clean_one():
    s = _session()
    flagged = dq.not_counted_ids(s)
    for lap in s.valid_lap_ids():
        if lap == s.best_lap_id():
            continue
        text, colour = _hero(lap)
        d = s.lap_delta_shown(lap, _mid(s, lap))
        arrow = theme.delta_arrow(d)
        if lap in flagged:
            assert colour is None, (f"⚠ lap {lap + 1}'s hero is coloured", text, colour)
            assert not arrow or arrow not in text, (f"⚠ lap {lap + 1}'s hero has an arrow", text)
        else:
            want = _old_hero_colour(d)
            assert colour == want, (f"clean lap {lap + 1}", text, colour, want)
            assert (bool(arrow) and arrow in text) == (want is not None), (lap, text)
    # Lap 4 is the study's lap: a gap past the step, coloured before this change.
    assert _old_hero_colour(s.lap_delta_shown(3, _mid(s, 3))) == theme.behind_colour()
    print("test_hero_is_neutral_on_a_flagged_lap_and_unchanged_on_a_clean_one OK")


def test_laps_table_bar_and_corners_tab():
    s = _session()
    view = _view()
    flagged = dq.not_counted_ids(s)
    tbl = view.table
    seen = 0
    for r in range(tbl.table.rowCount()):
        lap = tbl._lap_id(r)
        bar = tbl.table.item(r, LT._DELTA_COL).data(LT.DELTA_BAR_ROLE)
        if bar is None:
            continue
        gap = float(tbl.table.item(r, LT._DELTA_COL).data(LT.NUM_ROLE))
        old = LT.TONE_LEVEL if LT.within_timing_precision(gap) else LT.TONE_BEHIND
        assert bar[2] == (LT.TONE_FLAGGED if lap in flagged else old), (lap, gap, bar)
        seen += lap in flagged
    assert seen == 2, "both ⚠ laps carry a bar"
    corners = view.corner_table
    coloured = {}
    for lap in s.valid_lap_ids():
        if lap == s.best_lap_id():
            continue
        corners.set_lap(lap)
        stats = s.corners.lap_corner_stats(lap)
        assert stats, lap
        inks = []
        for r in range(corners.table.rowCount()):
            item = corners.table.item(r, LT.CORNER_DELTA_COL)
            inks.append(item.foreground().color().name() if item.foreground().style() else None)
        coloured[lap] = sum(i in (theme.behind_colour().lower(), theme.ahead_colour().lower())
                            for i in inks)
    assert all(coloured[lap] == 0 for lap in flagged), coloured
    assert any(coloured[lap] for lap in coloured if lap not in flagged), (
        "the premise: a clean lap's corner gap is still coloured", coloured)
    print(f"test_laps_table_bar_and_corners_tab OK (coloured corner gaps per lap: {coloured})")


class _Video:
    """The compare view's calls `CompareController.tick` makes on the same-recording path."""

    def __init__(self, t_a, t_b):
        self.t = (t_a, t_b)
        self.badges, self.seam = {}, None

    def current_pane_time(self, side):
        return self.t[side]

    def is_gmeter_visible(self):
        return False

    def is_playing(self):
        return False

    def set_pane_speed(self, side, text):
        pass

    def set_pane_badge(self, side, text, colour):
        self.badges[side] = (text, colour)

    def set_seam_delta(self, text, colour):
        self.seam = (text, colour)


def _compare(a, b):
    from studio.compare_controller import CompareController
    from studio.playback_state import PlaybackState
    s = _session()
    video = _Video(_mid(s, a), _mid(s, b))
    cc = CompareController(s, video, None, None, PlaybackState(), lambda: None)
    cc._compare_a, cc._compare_b = a, b
    cc.tick()
    return video


def test_live_compare_badges_and_seam():
    """A pair with a ⚠ lap on either side reads neutral and arrowless on both badges and the seam,
    as the compare export's pill does (`export_compare.build_frames`); a clean pair is unchanged."""
    s = _session()
    for a, b, flagged in ((3, 0, True), (0, 3, True), (0, 5, False)):
        video = _compare(a, b)
        for text, colour in (*video.badges.values(), video.seam):
            if flagged:
                assert colour is None and "▲" not in text and "▼" not in text, (a, b, text, colour)
        if not flagged:   # lap 1 vs lap 6: 0.39 s apart at this place, coloured as before
            d = s.delta_between(a, b, _mid(s, a))
            assert video.seam[1] == theme.delta_colour(d) is not None, (video.seam, d)
    print("test_live_compare_badges_and_seam OK")


def test_the_exports_burn_the_same_rule():
    """The Classic strip on a whole-recording export (every 0.5 s of every lap) and Broadcast's
    LAST line: a ⚠ lap's Δ is EXPORT.neutral wherever it prints; a clean lap's keeps
    `burned_delta_colour`."""
    s = _session()
    flagged = dq.not_counted_ids(s)
    spec = ev.build_session_spec(s, os.path.join(_TMP.name, "out.mp4"))
    try:
        assert spec.not_counted == flagged
        tails = {}
        for t in ev.frame_times(spec.t0, spec.t1, 2.0):
            vals = ev.overlay_values_at(s, float(t), spec)
            runs = ev._frame_strip_runs(s, vals, spec, None)
            if runs is None or not runs[1].startswith("Δ"):
                continue
            want = (EXPORT.neutral if vals.lap_id in flagged
                    else ev.burned_delta_colour(vals.delta_s, None))
            assert runs[2] == want, (vals.lap_id, runs, want)
            tails.setdefault(vals.lap_id, set()).add(runs[2])
        assert flagged <= set(tails), tails
    finally:
        spec.source.cleanup()
    rows = broadcast.last_lap_rows(s, None)
    for lap in flagged:
        assert rows[lap][2] == EXPORT.neutral, (lap, rows[lap])
    assert any(rows[lap][2] == EXPORT.behind for lap in rows if lap not in flagged), rows
    print("test_the_exports_burn_the_same_rule OK")


def test_every_surface_asks_the_one_rule():
    """Swap `data_quality.gap_is_neutral` for "nothing is ⚠" and every surface above colours lap
    4's gap again — the hero, the Laps bar, the compare seam, the Classic strip and the LAST line —
    so none of them keeps a private copy of the rule."""
    s = _session()
    keep = dq.gap_is_neutral
    dq.gap_is_neutral = lambda _lap, _ids: False
    try:
        assert _hero(3)[1] == theme.behind_colour()
        view = _view()
        view.table.refresh_timing_trust()
        bars = {view.table._lap_id(r): view.table.table.item(r, LT._DELTA_COL).data(
            LT.DELTA_BAR_ROLE) for r in range(view.table.table.rowCount())}
        assert bars[3][2] == LT.TONE_BEHIND, bars[3]
        assert _compare(3, 0).seam[1] is not None
        assert broadcast.last_lap_rows(s, None)[3][2] == EXPORT.behind
    finally:
        dq.gap_is_neutral = keep
        _view().table.refresh_timing_trust()
    assert _hero(3)[1] is None
    print("test_every_surface_asks_the_one_rule OK")


def _run_all():
    fns = [v for k, v in globals().items() if k.startswith("test_") and callable(v)]
    for fn in fns:
        fn()
    if "view" in _STATE:
        _STATE["view"].dispose()
    print(f"\n{len(fns)} flagged-lap gap colour tests passed")


if __name__ == "__main__":
    _run_all()
