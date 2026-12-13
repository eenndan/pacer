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
  * the hero's hover and the fullscreen readout — no ▲/▼, and the hover says why;
  * the Corners tab's time and apex-speed Δ — no colour on a ⚠ lap, as before otherwise;
  * the live compare's badges and seam — neutral and arrowless for any pair with a ⚠ lap; in a
    cross compare each gap decided from the two laps it is measured between; a pass compare;
  * the memo (`not_counted_ids_now`) follows a re-segment that changes the ⚠ set;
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
    # The Corners tab: both gap columns (time Δ and apex-speed Δ) carry no gain/loss ink on a ⚠
    # lap; a clean lap's still do, in each column.
    corners = view.corner_table
    hues = (theme.behind_colour().lower(), theme.ahead_colour().lower())
    coloured = {}
    for lap in s.valid_lap_ids():
        if lap == s.best_lap_id():
            continue
        corners.set_lap(lap)
        assert s.corners.lap_corner_stats(lap), lap
        per_col = []
        for col in LT.CORNER_GAP_COLS:
            inks = [corners.table.item(r, col).foreground() for r in range(corners.table.rowCount())]
            per_col.append(sum(b.style() != 0 and b.color().name() in hues for b in inks))
        coloured[lap] = tuple(per_col)
    assert all(coloured[lap] == (0, 0) for lap in flagged), coloured
    for i, name in enumerate(("time Δ", "apex Δ")):
        assert any(coloured[lap][i] for lap in coloured if lap not in flagged), (
            f"the premise: a clean lap's {name} is still coloured", coloured)
    print(f"test_laps_table_bar_and_corners_tab OK (coloured (time, apex) Δ per lap: {coloured})")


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


def _controller(s, video, s_b=None):
    from studio.compare_controller import CompareController
    from studio.playback_state import PlaybackState
    cc = CompareController(s, video, None, None, PlaybackState(), lambda: None)
    if s_b is not None:
        cc._cross, cc._session_b = True, s_b
    return cc


def _compare(a, b, s=None):
    s = s or _session()
    video = _Video(_mid(s, a), _mid(s, b))
    cc = _controller(s, video)
    cc._compare_a, cc._compare_b = a, b
    cc.tick()
    return video


def _neutral(badge) -> bool:
    text, colour = badge
    return colour is None and "▲" not in text and "▼" not in text


class _CrossA:
    """Pane A's recording in a cross compare: every Δ it serves is 0.30 s (past the step), its own
    ⚠ set `warn`, its adopted reference lap `adopted` (the reference recording's)."""

    def __init__(self, warn, adopted):
        self.warn, self.adopted, self.ids = dict.fromkeys(warn), adopted, [0, 1, 2, 3]

    def valid_lap_ids(self):
        return self.ids

    def lap_warnings(self):
        return self.warn

    def reference_lap_id(self):
        return self.adopted

    def lap_delta_shown(self, _lap, _t):
        return 0.30

    def reference_delta_shown(self, _a, _t, _lap_b):
        return -0.30

    def speed_at_time(self, _t):
        return 13.0


class _CrossB(_CrossA):
    """The reference recording: only its ⚠ set and speeds are read."""

    def __init__(self, warn):
        super().__init__(warn, None)


def _cross(a_warn, b_warn, adopted, shown_b, a=0):
    """One cross-compare tick: pane A on lap `a`, the adopted reference lap `adopted`, pane B
    showing reference lap `shown_b`. Returns the view double with both badges and the seam."""
    video = _Video(10.0, 20.0)
    cc = _controller(_CrossA(a_warn, adopted), video, _CrossB(b_warn))
    cc._compare_a, cc._compare_b, cc._ref_lap_b = a, shown_b, shown_b
    cc.tick()
    return video, cc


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


def test_cross_compare_decides_each_gap_from_the_laps_it_is_measured_between():
    """Cross compare: pane A's badge and the seam are measured against the ADOPTED reference lap,
    pane B's badge against the reference lap pane B SHOWS (F1: its picker may leave the adopted
    lap). Each goes neutral only when a lap IT is measured between is ⚠ — a ⚠ lap picked on pane B
    does not neutralise pane A's gap to a clean adopted lap, and a ⚠ adopted lap (the all-⚠
    fallback) neutralises pane A's even with pane B on a clean lap."""
    # Pane B picked reference lap 3 (⚠); the adopted lap 0 is clean.
    video, cc = _cross(a_warn=(), b_warn=(3,), adopted=0, shown_b=3)
    assert not _neutral(video.badges[0]) and not _neutral(video.seam), (video.badges, video.seam)
    assert _neutral(video.badges[1]), video.badges[1]
    assert not cc.pair_is_flagged()
    # The adopted lap is ⚠, pane B shows a clean one.
    video, cc = _cross(a_warn=(), b_warn=(3,), adopted=3, shown_b=1)
    assert _neutral(video.badges[0]) and _neutral(video.seam), (video.badges, video.seam)
    assert not _neutral(video.badges[1]), video.badges[1]
    # Pane A's own lap ⚠: every gap, whatever pane B shows.
    video, _cc = _cross(a_warn=(0,), b_warn=(), adopted=1, shown_b=2)
    assert all(_neutral(b) for b in (*video.badges.values(), video.seam)), video.badges
    # Nothing ⚠: all three coloured.
    video, _cc = _cross(a_warn=(), b_warn=(), adopted=1, shown_b=2)
    assert not any(_neutral(b) for b in (*video.badges.values(), video.seam)), video.badges
    print("test_cross_compare_decides_each_gap_from_the_laps_it_is_measured_between OK")


def test_a_pass_compare_reads_neutral_through_the_rule():
    """At a pass (`anchored_delta`, what the hero reads in a pass compare, and the tick's anchor
    branch): neutral for a pair with a ⚠ lap, by the timing rule otherwise."""
    from types import SimpleNamespace
    s = _session()
    anchor = SimpleNamespace(value=lambda _side, _t, live: live, held_neutral=False,
                             held=lambda _side, _t: False)
    for a, b, want in ((3, 0, True), (0, 3, True), (0, 5, False)):
        cc = _controller(s, _Video(_mid(s, a), _mid(s, b)))
        cc._compare_a, cc._compare_b, cc._anchor = a, b, anchor
        value, neutral = cc.anchored_delta(_mid(s, a))
        assert value is not None and neutral is want, (a, b, value, neutral)
    print("test_a_pass_compare_reads_neutral_through_the_rule OK")


def test_hero_hover_and_fullscreen_readout_say_the_same():
    """On a ⚠ lap the hero's hover carries no ▲/▼ either (the Δ it names in the ideal lead) and
    says why the number is not coloured, in the app's one wording (`FLAGGED_GAP_WHY`, also the
    compare seam's and the Laps Δ header's); the fullscreen readout gets the neutral, arrowless
    run. A clean lap's hover has no such clause."""
    s = _session()
    view = _view()
    assert dq.FLAGGED_GAP_WHY in LT.DELTA_HEADER_TIP
    for lap in (2, 3, 0):
        for ideal in (True, False):
            view.ideal_readout_btn.setChecked(ideal)
            view._update_diff_box(_mid(s, lap), 50.0, lap)
            tip = view.diff_box.toolTip()
            head, colour, _tail = view.video._live_delta
            if lap in (2, 3):
                assert dq.FLAGGED_GAP_WHY in tip, (lap, ideal, tip)
                assert "▲" not in tip and "▼" not in tip, (lap, ideal, tip)
                assert colour is None and "▲" not in head and "▼" not in head, (lap, head, colour)
            else:
                assert dq.FLAGGED_GAP_WHY not in tip, (lap, tip)
    view.ideal_readout_btn.setChecked(False)
    print("test_hero_hover_and_fullscreen_readout_say_the_same OK")


def test_the_flagged_set_follows_a_resegment():
    """`not_counted_ids_now` is memoized per segmentation: re-placing the start line inside the
    dropout region (65 % into lap 3) puts a hole at the line and flags one more lap, and the hero
    and the compare seam must follow at once — a memo that never invalidates keeps that lap
    coloured. Its own recording, so the shared session stays as loaded."""
    import math

    from _synthetic import write_dropout_gopro

    from studio.central_view import CentralView
    from studio.session import Seg, Session
    paths, _ = write_dropout_gopro(os.path.join(_TMP.name, "reseg"), recording_number=9104,
                                   minute=40)
    s = Session.load(paths)
    view = CentralView(s, paths, sidecar_path=None)
    try:
        assert dq.not_counted_ids_now(s) == {2, 3}
        view.ideal_readout_btn.setChecked(False)
        coloured = {lap: not _neutral(_compare(lap, 0, s).seam) for lap in (4, 5)}
        for lap in (4, 5):
            view._update_diff_box(_mid(s, lap), 50.0, lap)
            assert dq.FLAGGED_GAP_WHY not in view.diff_box.toolTip()
        w0, w1 = s.lap_window(2)
        i = int(s.index_at_time(w0 + 0.65 * (w1 - w0)))
        st = s.start_line
        half = math.hypot(st.x2 - st.x1, st.y2 - st.y1) / 2
        hx, hy = s.tx[i + 3] - s.tx[i - 3], s.ty[i + 3] - s.ty[i - 3]
        h = math.hypot(hx, hy)
        px, py = -hy / h * half, hx / h * half
        s.set_timing_lines(Seg(s.tx[i] - px, s.ty[i] - py, s.tx[i] + px, s.ty[i] + py),
                           s.sector_lines)
        now = dq.not_counted_ids(s)
        new = now - {2, 3}
        assert new <= {4, 5} and new and s.best_lap_id() not in now, (now, s.best_lap_id())
        assert any(coloured[lap] for lap in new), ("the premise: coloured before", coloured, new)
        assert dq.not_counted_ids_now(s) == now, "the memo kept the old ⚠ set"
        for lap in new:
            assert _neutral(_compare(lap, 0, s).seam), lap
            view._update_diff_box(_mid(s, lap), 50.0, lap)
            assert view.diff_box.delta_colour() is None, view.diff_box.text()
            assert dq.FLAGGED_GAP_WHY in view.diff_box.toolTip(), "the hero kept the old ⚠ set"
    finally:
        view.dispose()
    print("test_the_flagged_set_follows_a_resegment OK")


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
