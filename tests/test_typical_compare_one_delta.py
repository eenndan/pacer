"""A compare of a pass with its typical pass: the big readout and the number under the videos are ONE quantity (cool/typical-compare-one-delta).

WHY. In "Compare with my typical pass" (Corners ▸ Quickest passes) the seam under the videos counts
the gap to the TYPICAL pass since the corner's entry (`compare_controller.PassAnchor`), while the
hero above the charts kept reading the lap-start Δ to the best lap (or the ideal): on the demo,
lap 7 through C1 against typical lap 4, two different numbers side by side, and only the seam's
caption and hover said which was which (0.31.0's known gap). A Coaching row's Compare already had
the hero read the seam's number (`CentralView._corner_readout`); now the typical-pass compare does
too, named "Δtyp" (`central_view.HERO_TYPICAL_NAME`) so it is never read as a Δbest.

Pinned on the demo's real window at 1280x800, with PACER_NO_MEDIA's player made stateful (the
`test_compare_pass_clips` harness): every position is pushed by the test and followed by the view's
own tick, nothing sleeps.
  1. through C1, playing and paused, the hero's Δ run is the seam's to the character, named Δtyp,
     tagged "since C1 entry", the box keeps its width, the hover names the typical pass; parked at
     the clips' ends both hold the two passes' printed gap; Esc gives the lap-start readout back;
  2. a Coaching row's Compare still reads "Δbest" since the corner's entry, and a whole-lap compare
     (C) never shows a tag or Δtyp.

Run: python tests/test_typical_compare_one_delta.py
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from test_compare_pass_clips import (  # noqa: E402  (sets PACER_NO_MEDIA, the stateful player)
    _APP,
    FRAME_S,
    _close,
    _corner_compare,
    _play_on,
    _report,
    _window,
)


def _head_tail(v):
    head, _sep, tail = v.diff_box.text().partition("     ")
    return head, tail


def _esc(win):
    from PySide6.QtCore import Qt
    from PySide6.QtTest import QTest
    QTest.keyClick(win, Qt.Key_Escape)
    _APP.processEvents()


def test_the_hero_reads_the_seam_s_gap_to_the_typical_pass_playing_paused_and_parked():
    from studio.central_view import HERO_TYPICAL_NAME
    win = _window()
    try:
        v, s = win.view, win.session
        width = v.diff_box.width()
        a, cid = 6, 1                      # the demo's lap 7 through C1, typical lap 4
        assert v.compare_pass_with_typical(a, cid)
        v.tick()
        b = v.compare.lap_b
        (ea, xa), (eb, xb) = s.stretch_edges(a, cid), s.stretch_edges(b, cid)
        pa, pb = v.video.pane, v.video.secondary
        seen = []

        def agree(state):
            v.tick()
            head, tail = _head_tail(v)
            seam = v.video.seam._text
            assert tail == f"since C{cid} entry", (state, v.diff_box.text())
            assert head == HERO_TYPICAL_NAME + seam[1:], (state, head, seam)
            assert v.diff_box.width() == width, (state, v.diff_box.width(), width)
            seen.append(head)

        assert pa.is_playing() and pb.is_playing()        # the compare plays from the lead-in
        for frac in (0.1, 0.3, 0.5, 0.7, 0.9):
            v.video.seek_pane(1, eb + frac * (xb - eb))
            v.video.seek_pane(0, ea + frac * (xa - ea))
            agree("playing")
        for _ in range(3):                                 # three real frames of play
            for pane in (pa, pb):
                _report(pane, pane.current_global_time() + FRAME_S)
            agree("playing")
        win.toggle_playback()                              # Space: the pair pauses
        v.tick()
        assert not pa.is_playing() and not pb.is_playing()
        for frac in (0.2, 0.6, 0.95):
            v.video.seek_pane(0, ea + frac * (xa - ea))
            agree("paused")
        assert len(set(seen)) > 3, seen                    # a number that moves, not a constant
        tip = v.diff_box.toolTip()
        assert tip.startswith(f"{HERO_TYPICAL_NAME}: Δ to your typical pass through C{cid}, "
                              f"typical lap {b + 1}"), tip
        # Parked: each pane at its own clip end, both holding the passes' printed gap.
        (_sa, end_a), (_sb, end_b) = v.compare.pass_clips()
        _report(pa, end_a - 4 * FRAME_S)
        _report(pb, end_b - 4 * FRAME_S)
        win.toggle_playback()
        v.tick()
        _play_on(v, 12)
        assert not pa.is_playing() and not pb.is_playing()
        agree("parked")
        pass_a, pass_b = v.compare.anchor.pass_s
        held = round(pass_a, 2) - round(pass_b, 2)
        assert _head_tail(v)[0].startswith(f"{HERO_TYPICAL_NAME} {held:+.2f} s".replace("-", "−")
                                           ), (_head_tail(v), held)
        _esc(win)                                          # Esc leaves: the lap-start readout
        v._playback.latest_t = v._playback.applied_t + 0.5
        v.tick()
        text = v.diff_box.text()
        assert not v._comparing() and "since" not in text and HERO_TYPICAL_NAME not in text, text
    finally:
        _close(win)
    print(f"ok: lap 7 vs typical lap 4 at C1, hero = seam at {len(seen)} positions, "
          f"parked at {held:+.2f} s")


def test_a_coaching_row_compare_and_a_whole_lap_compare_read_as_before():
    from studio.central_view import HERO_TYPICAL_NAME
    win = _window()
    try:
        v, tp, cid = _corner_compare(win)
        s = win.session
        for side, lap in ((1, tp.best_lap_id), (0, tp.lap_id)):
            entry, exit_ = s.stretch_edges(lap, cid)
            v.video.seek_pane(side, entry + 0.5 * (exit_ - entry))
        v.tick()
        head, tail = _head_tail(v)
        assert tail == f"since C{cid} entry" and head == "Δbest" + v.video.seam._text[1:], (
            head, tail, v.video.seam._text)
        assert v.diff_box.toolTip().startswith(f"Δ to your best lap since C{cid}'s entry"), \
            v.diff_box.toolTip()
        _esc(win)
        assert not v._comparing()
        win.toggle_compare()                               # C: a whole-lap compare
        _APP.processEvents()
        assert v._comparing() and v.compare.pass_anchor() is None
        v._playback.latest_t = v._playback.applied_t + 1.0
        v.tick()
        text = v.diff_box.text()
        assert "since" not in text and HERO_TYPICAL_NAME not in text, text
    finally:
        _close(win)
    print("ok: a Coaching row's Compare reads Δbest since the entry; C's compare shows no tag")


# (review of #767) Entering either compare renders the hero AT ONCE, from the playhead as it was:
# the panes' seeks to the corner have not landed. With that playhead past the corner's exit the
# hero read the HELD gap ("Δtyp −0.39 s since C1 entry") while the seam still read "Δ —"; one tick
# later both "—". Pane A outside its clip now reads nothing, as the seam does.

def _past_the_exit(v, s, lap, cid):
    """Lap `lap` current, the playhead 15 s past its exit from `cid`, the view ticked there."""
    v._on_laps_selected([lap])
    _APP.processEvents()
    v.video.seek_pane(0, s.stretch_edges(lap, cid)[1] + 15.0)
    v.tick()
    _APP.processEvents()
    assert "since" not in v.diff_box.text(), v.diff_box.text()


def _hero_is_the_seam(v, name, cid):
    head, tail = _head_tail(v)
    seam = v.video.seam._text
    assert tail == f"since C{cid} entry", v.diff_box.text()
    assert head == name + seam[1:], (head, seam)
    return head, seam


def test_a_typical_compare_opened_past_the_exit_reads_no_number_until_the_corner():
    from studio.central_view import HERO_TYPICAL_NAME
    win = _window()
    try:
        v, s = win.view, win.session
        _past_the_exit(v, s, 6, 1)
        assert v.compare_pass_with_typical(6, 1)
        head, seam = _hero_is_the_seam(v, HERO_TYPICAL_NAME, 1)      # before any tick
        assert seam == "Δ —", seam
        v.tick()
        _hero_is_the_seam(v, HERO_TYPICAL_NAME, 1)
    finally:
        _close(win)
    print(f"ok: opened past C1's exit, the hero reads '{head}' with the seam's '{seam}'")


def test_a_coaching_row_compare_opened_past_the_exit_reads_no_number_until_the_corner():
    from studio import coaching
    win = _window()
    try:
        v, s = win.view, win.session
        rows = [o for o in v.opportunities._all_rows if o.evidence.ranked]
        passes = s.typical_passes()
        top = next(o for o in rows if passes[o.cid].lap_id != passes[o.cid].best_lap_id)
        tp = passes[top.cid]
        _past_the_exit(v, s, tp.lap_id, top.cid)
        assert v.compare_at_corner(tp, coaching.lost_text(top))
        head, seam = _hero_is_the_seam(v, "Δbest", top.cid)           # before any tick
        assert seam == "Δ —", seam
        v.tick()
        _hero_is_the_seam(v, "Δbest", top.cid)
    finally:
        _close(win)
    print(f"ok: a Coaching row opened past the exit reads '{head}' with the seam's '{seam}'")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} TYPICAL-COMPARE ONE-DELTA TESTS PASSED")
