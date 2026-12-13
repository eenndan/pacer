"""The docked Coaching tab's Jump / Compare pair on the real window, checked at EVERY width of THE
SWITCH (wave 10, design 1A): moved out of tests/test_coaching.py, unchanged, as a registration of
its own (cool/ci-under-45s-each).

WHY A FILE OF ITS OWN. It is one real-window journey over 140 widths, ~9.4 s alone (2026-12-13,
warm synthetic cache) of test_coaching's ~26.6 s, and it builds nothing the rest of that file
shares (its own recording with three planted habits, its own window). In one file it made
test_coaching the second-largest registration in CI (57 s at -j3); apart, each half bin-packs on
its own. It stays a PER-PR test in full: the every-width sweep is the point (a 3 px glitch slipped
two 10 px cuts, tests/README.md's sweep rule (d)), so it never moves to the slow tier.

Run: QT_QPA_PLATFORM=offscreen python tests/test_coaching_docked_page.py
"""
import os
import sys

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from _qtapp import themed_app  # noqa: E402

_APP = themed_app()

from test_coaching import _land_compare_at_c1, _widget_count  # noqa: E402

# THE SWITCH's widths, 500-639 px of the docked tab, every one of them on every pull request: a
# glitch a few px wide between two sampled widths (512-514 planted, 2026-12-13) slipped a 10 px cut
# and only the every-width sweep caught it, which is the whole reason the sweep exists.
SWITCH_WIDTHS = range(500, 640)


def test_the_docked_page_jumps_and_compares_without_widening():
    """The journey below, checking THE SWITCH at every one of SWITCH_WIDTHS."""
    _docked_page(lambda check: [check(w) for w in SWITCH_WIDTHS])


def _docked_page(sweep_switch):
    """Wave 10, design 1A (owner-approved 2026-11-18, Q1 (a)), on the demo circuit (three planted habits) in the real
    window, offscreen. At 1280x800 the docked Coaching tab (508 px) gives no row its Jump or
    Compare; on main the page offered neither without a widen or a maximize. Now the focus list's
    line carries "Jump to C1" (the one primary) and "Compare C1", nothing selected for the driver:
    each lands exactly what C1's own row button lands; picking the C2 row re-aims both; Return in
    the table is the Jump; the debrief has no pair; at 1440x900 the list keeps to its chip and one
    click shows it whole; a pixel sweep of the tab's width never shows the pair beside a row's
    Jump, nor neither; and 30 activations leave no widget behind."""
    import tempfile

    from PySide6.QtCore import Qt
    from PySide6.QtTest import QTest
    from test_debrief_landing import _fresh_app_support, _open, _settle

    from studio import coaching_panel as cp
    from studio import sidecar
    from studio.app import StudioWindow
    from studio.dev import make_demo as md
    saved = sidecar.save
    sidecar.save = lambda *a, **k: None
    with tempfile.TemporaryDirectory(prefix="coach_pair_") as folder, _fresh_app_support():
        path = os.path.join(folder, "demo", "GX019001.MP4")
        # The demo's circuit with THREE planted habits (`test_debrief_landing.three_habits`):
        # since Coaching ranks only past the timing step the demo itself ranks C1 alone, and this
        # page needs a second ranked row to pick.
        from test_debrief_landing import three_habits

        from studio.dev import synth_gopro as sg
        rec = sg.generate(os.path.join(folder, "gen"), md.DEMO_SEED, md.DEMO_LAPS, chapters=1,
                          origin=md.DEMO_ORIGIN, habit=three_habits())
        os.makedirs(os.path.dirname(path))
        os.replace(rec.paths[0], path)
        win = StudioWindow([])
        win.resize(1280, 800)
        win.show()
        try:
            _open(win, path)
            v, s = win.view, win.session
            page, t = v.opportunities, v.opportunities.table
            jump, cmp_ = page.jump_button, page.compare_button
            # THE DEBRIEF IS UNCHANGED: its rows carry their Jumps; the line carries no pair.
            assert page.is_debrief() and not t.isColumnHidden(cp._PANEL_COL_GO)
            assert not jump.isVisibleTo(page) and not cmp_.isVisibleTo(page)
            # ...and Return on its table jumps nowhere: the debrief gains no key either.
            debrief_jumps = []
            page.jump_requested.connect(lambda cid, d: debrief_jumps.append(cid))
            t.setFocus()
            QTest.keyClick(t, Qt.Key_Return)
            _settle(0.1)
            assert debrief_jumps == [] and page.is_debrief(), debrief_jumps
            win._escape_out()
            _settle(0.3)
            v.select_lap_tab(3)
            _settle(0.4)
            best = s.best_lap_id()

            def whole_rows() -> int:
                vp = t.viewport().height()
                return sum(1 for r in range(min(cp.PANEL_TOP_N, t.rowCount()))
                           if 0 <= t.rowViewportPosition(r)
                           and t.rowViewportPosition(r) + t.rowHeight(r) <= vp)

            def back_to_page():
                if c.active:
                    win.toggle_compare()
                v.select_lap_tab(3)
                _settle(0.3)

            # DOCKED, 1280x800: no row action, the pair on the chip's line, aimed at C1.
            c = v.compare
            # The column's own width (`LAP_COLUMN_MIN_W`, 508 px), not this recording's: the
            # headline strip rounds its reserve once (this recording opened 499 px when its
            # headline's advance ended in .34 where the demo's ended in .64) and reserves a
            # three-digit lap count whatever the session's (tests/test_lap_column_width.py).
            assert page.width() == 508 and t.isColumnHidden(cp._PANEL_COL_GO), page.width()
            assert jump.isVisible() and cmp_.isVisible() and jump.isEnabled() and cmp_.isEnabled()
            assert (jump.text(), cmp_.text()) == ("Jump to C1", "Compare C1")
            assert (jump.accessibleName(), cmp_.accessibleName()) == ("Jump to C1", "Compare at C1")
            assert jump.property("variant") == "primary"
            assert page.focus_line.isVisible() and page.focus_line.text() == (
                "Focus list: C1 · C5 · C6")
            assert page.focus_line.geometry().right() < jump.geometry().left()
            assert not t.selectionModel().selectedRows() and v.map.pinned_corner() is None, (
                "nothing is selected, and nothing ringed, on the driver's behalf")
            assert whole_rows() == cp.PANEL_TOP_N, whole_rows()
            assert cmp_.toolTip() == t.cellWidget(0, cp._PANEL_COL_CMP).toolTip()

            # JUMP lands what C1's own Jump lands: the same emission, the best lap at C1's entry,
            # C1 ringed, the Corners page.
            jumps = []
            page.jump_requested.connect(lambda cid, d: jumps.append((cid, d)))
            seeks = []
            real_seek = v.video.seek
            v.video.seek = lambda sec: (seeks.append(sec), real_seek(sec))
            try:
                for button in (jump, t.cellWidget(0, cp._PANEL_COL_GO).jump):
                    v.map.highlight_corner(None)
                    button.click()
                    _settle(0.2)
                    assert v.map.pinned_corner() == "C1" and v.tab_bar.currentIndex() == 1
                    assert seeks[-1] == s.corners.corner_entry_media_time(best, 1), seeks
                    back_to_page()
            finally:
                v.video.seek = real_seek
            assert jumps[0] == jumps[1] and jumps[0][0] == 1, jumps

            # COMPARE lands what C1's own Compare lands (the v0.14.0 assertions, reused).
            compares = []
            page.compare_requested.connect(lambda tp, lost: compares.append((tp, lost)))
            # This recording's C1 compare: lap 5's typical pass against the best lap's.
            at_c1 = {"typical": 4, "status": (
                "C1 · lap 5 3.45 s vs lap 13 3.07 s (best lap) as timed — lap 5's is your typical "
                "pass here (median of 14: 3.46 s); typical loss through C1: +0.39 s · C or Esc: "
                "back to one video")}
            took_ms = _land_compare_at_c1(v, s, cmp_, **at_c1)
            back_to_page()
            _land_compare_at_c1(v, s, t.cellWidget(0, cp._PANEL_COL_CMP), **at_c1)
            back_to_page()
            assert compares[0] == compares[1], compares

            # PICKING THE C5 ROW re-aims both, and Return in the table is its Jump.
            t.selectRow(1)
            _settle(0.1)
            assert (jump.text(), cmp_.text()) == ("Jump to C5", "Compare C5")
            assert cmp_.accessibleName() == "Compare at C5"
            assert cmp_.toolTip() == t.cellWidget(1, cp._PANEL_COL_CMP).toolTip()
            jumps.clear()
            compares.clear()
            jump.click()
            back_to_page()
            t.cellWidget(1, cp._PANEL_COL_GO).jump.click()
            back_to_page()
            t.setFocus()
            QTest.keyClick(t, Qt.Key_Return)
            back_to_page()
            assert len(jumps) == 3 and len(set(jumps)) == 1 and jumps[0][0] == 5, jumps
            cmp_.click()
            back_to_page()
            t.cellWidget(1, cp._PANEL_COL_CMP).click()
            back_to_page()
            assert len(compares) == 2 and compares[0] == compares[1], compares
            assert compares[0][0].cid == 5, compares
            t.clearSelection()
            _settle(0.1)
            assert jump.text() == "Jump to C1", "an empty selection aims the pair back at the top"

            # 1440x900 (Q1 (a)): the list keeps to its chip while the pair is up; one click on
            # the chip shows it whole, full-window, where the rows carry their own and the pair
            # is gone.
            win.resize(1440, 900)     # a resize keeps the grid's proportions: put the 1440x900
            _settle(0.3)              # default's 515 px tab back (as a fresh window lays it out)
            total = sum(v._main_splitter.sizes())
            v._main_splitter.setSizes([515, total - 515])
            _settle(0.5)
            assert page.width() == 515 and jump.isVisible(), page.width()
            assert page.focus_block.isHidden() and page.focus_line.isVisible()
            assert whole_rows() == cp.PANEL_TOP_N, whole_rows()
            page.focus_line.click()
            _settle(0.4)
            assert not page.focus_block.isHidden() and not jump.isVisible()
            assert not t.isColumnHidden(cp._PANEL_COL_CMP)
            v._toggle_panel_maximized(v._table_panel)
            _settle(0.4)
            assert jump.isVisible()

            # THE SWITCH, pixel by pixel across the threshold: never both, never neither.
            seen = {True: 0, False: 0}

            def check(w):
                v._main_splitter.setSizes([w, total - w])
                for _ in range(6):
                    _APP.processEvents()
                pair, go = jump.isVisibleTo(page), not t.isColumnHidden(cp._PANEL_COL_GO)
                assert pair != go and cmp_.isVisibleTo(page) == pair, (page.width(), pair, go)
                seen[pair] += 1
                return pair
            sweep_switch(check)
            assert seen[True] and seen[False], seen
            v._main_splitter.setSizes([515, total - 515])
            _settle(0.3)

            # 30 activations of the pair add no widget (each compare tears the last one down).
            jump.click()
            cmp_.click()
            _settle(0.2)
            before = _widget_count()
            for i in range(30):
                (cmp_ if i % 2 else jump).click()   # ends on a Compare, as `before` did
                _settle(0.02)
            _settle(0.2)
            assert c.active and _widget_count() == before, (_widget_count(), before)
            win.toggle_compare()
            print(f"ok docked pair: Jump to C1 / Compare C1 at 508 and 515 px, C5 on a pick, "
                  f"Return jumps; compare {took_ms:.0f} ms; switch at "
                  f"{seen[True]}/{seen[False]} widths; {before} widgets after 30")
        finally:
            sidecar.save = saved
            win.close()
            win.deleteLater()
            _APP.processEvents()


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} DOCKED COACHING PAGE TESTS PASSED")
