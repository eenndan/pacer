"""A compare's two pictures get the biggest size the video panel can give them (cool/compare-biggest-
picture).

WHY. The compare is the product's evidence, and its two pictures were the smallest thing on the
screen: the two-pane stage always split the panel side by side, so in a tall, narrow window each
16:9 picture filled a third of its pane (1100x1300: 242x136 in a 242x378 video surface, 64 %
letterbox), and at the window's minimum the panel's own minimum was its chrome alone, so the left
column's splitter could leave the strips and the seam on screen with no picture between them.

WHAT IS PINNED.
  * `compare_layout.choose`, the pure rule: whichever orientation's picture is larger for the
    footage's aspect in the stage's rectangle, each pane's own chrome counted; on the six window
    sizes of the discovery (16:9 and 4:3), on a grid of rectangles (never the smaller picture), and
    its hysteresis (no flip back and forth around break-even; a band between the two flips).
  * The real window, demo, inert media: 1100x1300 stacks with the seam Δ between the two pictures
    and pane A on top; 1440x900 and 1280x800 stay side by side at their tuned pane widths; a
    resize back flips back, and leaving a stacked compare keeps the seam alive for the next one.
  * Review round: a hidden seam stops counting (the stacked pictures still match), a dragged
    split survives a flip, and 1440x900 stacks once the video panel is dragged tall.
  * At the window's minimum the compare keeps `MIN_PICTURE_H` of picture per pane even with the
    left column's handle dragged all the way up, and the window's minimum does not grow.

Run: QT_QPA_PLATFORM=offscreen python tests/test_compare_orientation.py
"""
import dataclasses
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")

from studio import compare_layout as CL  # noqa: E402

# The stage's chrome as the real window measures it under the shipped theme (`compare_chrome`):
# the 8 px handle, the video's 4 px inset each side, the 31 px seam at the stage's 6 px gap, the
# strip at 36 px on one row and 48 on two, two rows below a 390 px cell (the demo's pickers). The
# window test below checks these against the live widgets, so the pure tests cannot drift from the
# app; the strip's width need is font-dependent, so it is held to the range in which every answer
# below is the same (two rows in a side-by-side pane, one row across the panel).
CHROME = CL.Chrome(handle=8, inset=4, seam_h=31, seam_gap=6, strip_one_h=36, strip_two_h=48,
                   strip_need=390)

# The video panel's STAGE (the rectangle the two panes and the seam share) at each window size of
# the discovery, measured on the demo with the lap column at its opening width, before this change.
STAGES = {(1069, 546): (508, 112), (1100, 1300): (508, 463), (1280, 800): (508, 230),
          (1440, 900): (515, 277), (1728, 1117): (619, 378), (2560, 1400): (918, 509)}


def test_fit_keeps_the_aspect():
    assert CL.fit(242, 378, 16 / 9) == (242, 136)          # letterboxed top and bottom
    assert CL.fit(500, 176, 16 / 9) == (312, 176)          # pillarboxed left and right
    assert CL.fit(0, 100, 16 / 9) == (0, 0) and CL.fit(100, -3, 4 / 3) == (0, 0)
    print("test_fit_keeps_the_aspect OK")


def test_the_six_window_sizes():
    """Side by side where the discovery says it wins (1280x800 and 1440x900 among them); stacked
    only in the tall, narrow window, and there only for 16:9 — a 4:3 picture is taller for its
    width, and side by side still gives it more (242x181 against 234x176)."""
    want = {16 / 9: {(1100, 1300): CL.STACKED}, 4 / 3: {}}
    seen = {}
    for aspect, stacked_at in want.items():
        for size, (w, h) in STAGES.items():
            c = CL.choose(w, h, aspect, CHROME)
            expect = stacked_at.get(size, CL.SIDE_BY_SIDE)
            assert c.orientation == expect, (aspect, size, c)
            assert c.picture == (c.stacked if expect == CL.STACKED else c.side), (aspect, size, c)
            seen[(round(aspect, 2), size)] = (c.side, c.stacked, c.orientation)
    assert seen[(1.78, (1100, 1300))][:2] == ((242, 136), (312, 176)), seen[(1.78, (1100, 1300))]
    assert seen[(1.33, (1100, 1300))][:2] == ((242, 181), (234, 176)), seen[(1.33, (1100, 1300))]
    # The two the ruling pins: side by side wins there by a wide margin, not by a hair.
    for size in ((1280, 800), (1440, 900)):
        side, stacked, _o = seen[(1.78, size)]
        assert side[0] > 1.5 * stacked[0], (size, side, stacked)
    assert CL.choose(508, 230, None, CHROME) == CL.choose(508, 230, 16 / 9, CHROME)  # unknown: 16:9
    print("test_the_six_window_sizes OK: " + "; ".join(
        f"{a} {w}x{h} side {s[0]}x{s[1]} stacked {k[0]}x{k[1]} -> {o}"
        for (a, (w, h)), (s, k, o) in seen.items()))


def test_never_the_smaller_picture_on_a_grid():
    """Opening a compare (no current orientation), the picture chosen is never smaller than the
    other orientation's, except where stacked would fall under the picture floor."""
    n = 0
    for aspect in (16 / 9, 4 / 3, 9 / 16):
        for w in range(200, 2001, 90):
            for h in range(100, 1601, 75):
                c = CL.choose(w, h, aspect, CHROME)
                n += 1
                if c.stacked[1] >= CL.MIN_PICTURE_H:
                    assert c.score(c.orientation) >= max(c.score(CL.SIDE_BY_SIDE),
                                                         c.score(CL.STACKED)), (aspect, w, h, c)
                else:
                    assert c.orientation == CL.SIDE_BY_SIDE, (aspect, w, h, c)
    print(f"test_never_the_smaller_picture_on_a_grid OK: {n} rectangles")


def test_hysteresis_holds_the_orientation_through_a_drag():
    """A window edge dragged taller then back, 1 px at a time, through the break-even height: the
    panes flip once each way, the flip back happens LOWER than the flip up (a band, not a point),
    and jiggling ±1 px at break-even never flips."""
    w = 508
    ups, downs, cur = [], [], CL.SIDE_BY_SIDE
    for h in range(200, 701):
        nxt = CL.choose(w, h, 16 / 9, CHROME, current=cur).orientation
        if nxt != cur:
            ups.append((h, nxt))
        cur = nxt
    for h in range(700, 199, -1):
        nxt = CL.choose(w, h, 16 / 9, CHROME, current=cur).orientation
        if nxt != cur:
            downs.append((h, nxt))
        cur = nxt
    assert [o for _h, o in ups] == [CL.STACKED] and [o for _h, o in downs] == [CL.SIDE_BY_SIDE], (
        ups, downs)
    up_h, down_h = ups[0][0], downs[0][0]
    assert down_h < up_h, (up_h, down_h)
    even = next(h for h in range(200, 701)
                if CL.choose(w, h, 16 / 9, CHROME).orientation == CL.STACKED)
    for start in (CL.SIDE_BY_SIDE, CL.STACKED):
        cur = start
        for h in (even, even - 1) * 15:
            cur = CL.choose(w, h, 16 / 9, CHROME, current=cur).orientation
        assert cur == start, (start, even, cur)
    print(f"test_hysteresis_holds_the_orientation_through_a_drag OK: at {w} px wide the panes "
          f"stack at {up_h} px tall, go back side by side at {down_h} (break-even {even})")


def test_the_hysteresis_band_costs_at_most_five_percent_of_picture():
    """THE BOUND (review round): whichever orientation the band keeps on screen, its picture is
    never more than 1 - 1/1.05 = 4.8 % smaller in area than the other's, on a grid of rectangles
    entered from either orientation. The first cut's 10 % per dimension let 1069x1080, shrunk from
    taller, keep 222x125 stacked where side by side gave 242x136 (16 % less)."""
    worst, n = 1.0, 0
    for aspect in (16 / 9, 4 / 3):
        for w in range(300, 1401, 50):
            for h in range(150, 1401, 25):
                for cur in (CL.SIDE_BY_SIDE, CL.STACKED):
                    c = CL.choose(w, h, aspect, CHROME, current=cur)
                    other = CL.STACKED if c.orientation == CL.SIDE_BY_SIDE else CL.SIDE_BY_SIDE
                    if c.orientation == CL.STACKED or c.stacked[1] >= CL.MIN_PICTURE_H:
                        kept, best = c.score(c.orientation), c.score(other)
                        if best > 0:
                            worst = min(worst, kept / best if kept < best else 1.0)
                    n += 1
    assert worst >= 1 / (1 + CL.HYSTERESIS) - 1e-9, worst
    print(f"test_the_hysteresis_band_costs_at_most_five_percent_of_picture OK: {n} cases, the "
          f"worst kept picture {100 * (1 - worst):.1f} % smaller in area than the other's")


def test_two_shapes_are_weighed_on_the_smaller_picture():
    """A cross-recording compare can put footage of another shape in pane B. At a 508x420 stage,
    pane A's 16:9 alone says stack (273x154 against 242x136); with an 8:7 pane B, stacking would
    cut B to 176x154 against the 242x211 side by side gives it, so the layout that leaves the
    SMALLER picture bigger is side by side. One unknown aspect falls back to the other's."""
    a_only = CL.choose(508, 420, 16 / 9, CHROME)
    mixed = CL.choose(508, 420, 16 / 9, CHROME, aspect_b=8 / 7)
    assert a_only.orientation == CL.STACKED, a_only
    assert mixed.orientation == CL.SIDE_BY_SIDE, mixed
    assert (mixed.side, mixed.side_b, mixed.stacked, mixed.stacked_b) == (
        (242, 136), (242, 211), (273, 154), (176, 154)), mixed
    assert mixed.score(CL.SIDE_BY_SIDE) > mixed.score(CL.STACKED)
    assert CL.choose(508, 420, 16 / 9, CHROME, aspect_b=None) == a_only
    assert CL.choose(508, 420, None, CHROME, aspect_b=None) == a_only          # both unknown: 16:9
    # Taller, stacking wins even for the 8:7 pane's sake: its 198x174 beats A's side 242x136.
    tall = CL.choose(508, 460, 16 / 9, CHROME, aspect_b=8 / 7)
    assert tall.orientation == CL.STACKED and tall.score(CL.STACKED) > tall.score(
        CL.SIDE_BY_SIDE), tall
    print("test_two_shapes_are_weighed_on_the_smaller_picture OK")


def test_a_hidden_seam_takes_no_room_in_either_orientation():
    """The chrome a hidden seam hands `choose` is 0 px tall with no gap: both orientations get
    the room back (stacked gains half of it per pane)."""
    shown, hidden = CHROME, dataclasses.replace(CHROME, seam_h=0, seam_gap=0)
    assert CL.stacked_picture(508, 463, 16 / 9, hidden)[1] == (
        CL.stacked_picture(508, 463, 16 / 9, shown)[1] + 15), "stacked: half of 31 px per pane"
    assert CL.side_by_side_picture(1400, 300, 16 / 9, hidden)[1] == (
        CL.side_by_side_picture(1400, 300, 16 / 9, shown)[1] + 37), "side: the seam and its gap"
    print("test_a_hidden_seam_takes_no_room_in_either_orientation OK")


# ----------------------------------------------------------------------------- the real window
def _picture(cell, aspect=16 / 9) -> tuple[int, int]:
    v = cell.pane.video
    return CL.fit(v.width(), v.height(), aspect)


def _top(widget, win) -> int:
    return widget.mapTo(win, widget.rect().topLeft()).y()


def test_the_real_window_lays_the_panes_out_by_measurement():
    from test_debrief_landing import _fresh_app_support, _open, _settle

    from studio import sidecar
    from studio.app import StudioWindow
    from studio.dev import make_demo as md
    saved = sidecar.save
    sidecar.save = lambda *a, **k: None
    with tempfile.TemporaryDirectory(prefix="compare_orient_") as folder, _fresh_app_support():
        path = os.path.join(folder, "demo", "GX019001.MP4")
        md.make(path, render=False)
        win = StudioWindow([])
        win.show()
        try:
            def compare_at(size):
                """A fresh open at `size`, out of the debrief, into a compare."""
                win.resize(*size)
                _settle(0.3)
                _open(win, path)
                if win.view._maximized_panel is not None:
                    win._escape_out()
                    _settle(0.3)
                win.toggle_compare()
                _settle(0.3)
                assert win.view.compare.active
                return win.view.video

            # 1440x900 and 1280x800: side by side, the panes at their tuned widths.
            vv = compare_at((1440, 900))
            assert vv.compare_orientation() == CL.SIDE_BY_SIDE
            live = vv.compare_chrome()
            assert dataclasses.replace(live, strip_need=CHROME.strip_need) == CHROME, live
            assert 254 < live.strip_need <= 508, live
            assert vv._splitter.sizes() == [253, 254], vv._splitter.sizes()
            a, b = vv._cell_a, vv._cell_b
            side_pic = _picture(a)
            assert side_pic == (245, 137) and _picture(b) == (246, 138), (side_pic, _picture(b))
            assert _top(vv.seam, win) >= _top(a.pane.video, win) + a.pane.video.height()
            assert a.mapTo(win, a.rect().topLeft()).x() < b.mapTo(win, b.rect().topLeft()).x()
            win.toggle_compare()
            _settle(0.2)
            vv = compare_at((1280, 800))
            assert vv.compare_orientation() == CL.SIDE_BY_SIDE
            assert vv._splitter.sizes() == [250, 250], vv._splitter.sizes()
            win.toggle_compare()
            _settle(0.2)

            # 1100x1300: stacked, pane A on top, the seam between the two pictures.
            vv = compare_at((1100, 1300))
            a, b = vv._cell_a, vv._cell_b
            assert vv.compare_orientation() == CL.STACKED, (vv.compare_orientation(),
                                                            vv.stage.size().toTuple())
            pa, pb = _picture(a), _picture(b)
            assert pa == pb and pa[0] >= 312 and pa[1] >= 176, (pa, pb)
            a_bottom = _top(a.pane.video, win) + a.pane.video.height()
            seam_top = _top(vv.seam, win)
            assert vv.seam.isVisible() and a_bottom <= seam_top, (a_bottom, seam_top)
            assert seam_top + vv.seam.height() <= _top(b.pane.video, win), (seam_top,
                                                                             _top(b.pane.video, win))
            # pane A top, pane B below: and the tab chain still offers A's picker before B's.
            assert vv.compare_pickers() == (a.picker, b.picker)
            # Back to 1440x900 with the compare on: side by side again, the seam under both.
            win.resize(1440, 900)
            _settle(0.3)
            assert vv.compare_orientation() == CL.SIDE_BY_SIDE, vv.stage.size().toTuple()
            assert vv._stage_lay.indexOf(vv.seam) != -1 and vv.seam.isVisible()
            # ...and tall again, then LEAVE while stacked: the seam lives in pane A's cell, which
            # is deleted on exit, so the next compare must still find a live seam.
            win.resize(1100, 1300)
            _settle(0.3)
            assert vv.compare_orientation() == CL.STACKED, vv.stage.size().toTuple()
            win.toggle_compare()
            _settle(0.3)
            vv.seam.height()                      # a deleted C++ object raises here
            assert vv.compare_orientation() is None
            win.toggle_compare()
            _settle(0.3)
            assert vv.compare_orientation() == CL.STACKED and vv.seam.isVisible()
            win.toggle_compare()
            _settle(0.2)
            print("test_the_real_window_lays_the_panes_out_by_measurement OK: 1440x900 side by "
                  f"side {side_pic}; 1100x1300 stacked {pa} per pane, seam at y={seam_top} "
                  f"between {a_bottom} and the next picture")
        finally:
            sidecar.save = saved
            win.close()
            win.deleteLater()
            _settle(0.2)


def test_a_hidden_seam_a_dragged_split_and_a_tall_video_panel():
    """Review round, on the real window.
      * P2-1: stacked, the seam sits in pane A's cell; hidden (a cross compare's pane B off the Δ
        baseline) it must stop counting, or pane A's picture grows by its 31 px and the two stop
        matching (seen: A 368x207, B 312x176). Hidden and shown again, the pictures match.
      * A split the user dragged survives a flip, as his share of the two pictures (it was thrown
        away: 30/70 -> stacked even -> side by side even); dragged back to even, it is forgotten.
      * P2-2: 1440x900 stays side by side at the OPENING split, not always — with the video panel
        dragged to 65 % of its column, stacking gives the bigger picture, and it stacks."""
    from test_debrief_landing import _fresh_app_support, _open, _settle

    from studio import sidecar
    from studio.app import StudioWindow
    from studio.dev import make_demo as md
    saved = sidecar.save
    sidecar.save = lambda *a, **k: None
    with tempfile.TemporaryDirectory(prefix="compare_round_") as folder, _fresh_app_support():
        path = os.path.join(folder, "demo", "GX019001.MP4")
        md.make(path, render=False)
        win = StudioWindow([])
        win.show()
        try:
            def compare_at(size):
                win.resize(*size)
                _settle(0.3)
                _open(win, path)
                if win.view._maximized_panel is not None:
                    win._escape_out()
                    _settle(0.3)
                win.toggle_compare()
                _settle(0.3)
                assert win.view.compare.active
                return win.view.video

            def heights(vv):
                return [c.pane.video.height() for c in (vv._cell_a, vv._cell_b)]

            vv = compare_at((1100, 1300))
            assert vv.compare_orientation() == CL.STACKED
            assert len(set(heights(vv))) == 1, heights(vv)
            vv.set_seam_shown(False)
            _settle(0.2)
            hidden = heights(vv)
            assert not vv.seam.isVisible() and abs(hidden[0] - hidden[1]) <= 1, (
                f"stacked with the seam hidden, the pictures are {hidden} px tall")
            assert vv._panes_even()
            vv.set_seam_shown(True)
            _settle(0.2)
            assert vv.seam.isVisible() and len(set(heights(vv))) == 1, heights(vv)

            # The user drags pane A to 30 % of the two pictures, stacked.
            sp = vv._splitter
            extra, total = vv._cell_extra(), sum(sp.sizes())
            a = round((total - extra) * 0.3)
            sp.setSizes([a + extra, total - extra - a])
            sp.splitterMoved.emit(a + extra, 1)     # what a real handle drag emits
            _settle(0.2)
            share = vv._picture_share()
            assert abs(share - 0.3) < 0.01 and vv._user_split is not None, share
            win.resize(1440, 900)
            _settle(0.3)
            assert vv.compare_orientation() == CL.SIDE_BY_SIDE
            side_share = vv._picture_share()
            assert abs(side_share - 0.3) < 0.02, (side_share, sp.sizes())
            win.resize(1100, 1300)
            _settle(0.3)
            assert vv.compare_orientation() == CL.STACKED
            back_share = vv._picture_share()
            assert abs(back_share - 0.3) < 0.02, (back_share, sp.sizes())
            # Dragged back to even: forgotten, and a flip starts even again.
            extra, total = vv._cell_extra(), sum(sp.sizes())
            half = (total - extra) // 2
            sp.setSizes([half + extra, total - extra - half])
            sp.splitterMoved.emit(half + extra, 1)
            _settle(0.2)
            assert vv._user_split is None
            win.toggle_compare()
            _settle(0.2)

            # 1440x900, the video panel dragged to 65 % of the left column: it stacks.
            vv = compare_at((1440, 900))
            assert vv.compare_orientation() == CL.SIDE_BY_SIDE
            opening = _picture(vv._cell_a)
            left = win.view._left_splitter
            col = sum(left.sizes())
            left.setSizes([round(col * 0.65), col - round(col * 0.65)])
            _settle(0.3)
            tall = _picture(vv._cell_a)
            assert vv.compare_orientation() == CL.STACKED, (vv.stage.size().toTuple(), tall)
            tall_b = _picture(vv._cell_b)
            # the two pictures match to the odd pixel of the split (1 px of height = 2 px of width)
            assert tall[0] > opening[0] and abs(tall[1] - tall_b[1]) <= 1, (opening, tall, tall_b)
            win.toggle_compare()
            _settle(0.2)
            print(f"test_a_hidden_seam_a_dragged_split_and_a_tall_video_panel OK: hidden-seam "
                  f"pictures {hidden} px tall; a 30 % split held at {side_share:.3f} side by side "
                  f"and {back_share:.3f} stacked; 1440x900 with the video at 65 % stacks, "
                  f"{opening} -> {tall}")
        finally:
            sidecar.save = saved
            win.close()
            win.deleteLater()
            _settle(0.2)


def test_the_window_minimum_keeps_a_picture():
    """At the window's minimum, with the left column's handle dragged all the way up (the lap
    panel given every pixel it will take), each compare picture keeps MIN_PICTURE_H — and the
    window's minimum is no larger than the one it had before the compare opened (1069x546 on the
    demo; comparing, it is 1069x544, as it was before the floor)."""
    from test_debrief_landing import _fresh_app_support, _open, _settle

    from studio import sidecar
    from studio.app import StudioWindow
    from studio.dev import make_demo as md
    saved = sidecar.save
    sidecar.save = lambda *a, **k: None
    with tempfile.TemporaryDirectory(prefix="compare_min_") as folder, _fresh_app_support():
        path = os.path.join(folder, "demo", "GX019001.MP4")
        md.make(path, render=False)
        win = StudioWindow([])
        win.resize(1440, 900)
        win.show()
        try:
            _open(win, path)
            if win.view._maximized_panel is not None:
                win._escape_out()
                _settle(0.3)
            win.view.select_lap_tab(0)
            _settle(0.2)
            before = win.minimumSizeHint().toTuple()
            win.toggle_compare()
            _settle(0.3)
            vv = win.view.video
            win.resize(400, 300)                  # clamped to the window's minimum
            _settle(0.3)
            assert win.size().toTuple() == before, (win.size().toTuple(), before)
            left = win.view._left_splitter
            total = sum(left.sizes())
            left.setSizes([0, total])             # the handle dragged all the way up
            _settle(0.3)
            heights = [c.pane.video.height() for c in (vv._cell_a, vv._cell_b)]
            assert min(heights) >= CL.MIN_PICTURE_H, (
                f"at the window minimum {win.size().toTuple()} the compare pictures are "
                f"{heights} px tall, under the {CL.MIN_PICTURE_H} px floor")
            assert vv.compare_orientation() == CL.SIDE_BY_SIDE
            now = win.minimumSizeHint().toTuple()
            assert now[0] <= before[0] and now[1] <= before[1], (now, before)
            pic = _picture(vv._cell_a)
            win.toggle_compare()
            _settle(0.2)
            print(f"test_the_window_minimum_keeps_a_picture OK: {win.size().toTuple()} window, "
                  f"video surfaces {heights} px tall, a 16:9 picture {pic[0]}x{pic[1]}, minimum "
                  f"{now}, against {before} with one video")
        finally:
            sidecar.save = saved
            win.close()
            win.deleteLater()
            _settle(0.2)


if __name__ == "__main__":
    test_fit_keeps_the_aspect()
    test_the_six_window_sizes()
    test_never_the_smaller_picture_on_a_grid()
    test_hysteresis_holds_the_orientation_through_a_drag()
    test_the_hysteresis_band_costs_at_most_five_percent_of_picture()
    test_two_shapes_are_weighed_on_the_smaller_picture()
    test_a_hidden_seam_takes_no_room_in_either_orientation()
    test_the_real_window_lays_the_panes_out_by_measurement()
    test_a_hidden_seam_a_dragged_split_and_a_tall_video_panel()
    test_the_window_minimum_keeps_a_picture()
