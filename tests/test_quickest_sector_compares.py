"""Corners ▸ Quickest passes, a sector row's menu and compares: play, export and Compare from the
menu and ⌘K, the typical pass beside the quickest (the corners' rule over the SPLITS grid), both
panes landing at the sector with the anchored readout, the row the compare highlights, Export
this pass on the sector, and a line edit dropping a studied sector that is gone.

Moved unchanged out of tests/test_quickest_sectors.py (cool/ci-under-45s-each), whose docstring
says what the sector rows are and what the rest pins. WHY A FILE OF ITS OWN: test_quickest_sectors
was the third-largest registration in CI (56 s at -j3, ~27 s alone on the dev Mac, 2026-12-13),
and CI bin-packs registrations, not tests. The window, the demo and the lines come from that
file's helpers, imported: every window here is a fresh one, as there.

Run: QT_QPA_PLATFORM=offscreen python tests/test_quickest_sector_compares.py
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ["PACER_NO_MEDIA"] = "1"
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from PySide6.QtCore import Qt  # noqa: E402
from PySide6.QtTest import QTest  # noqa: E402
from PySide6.QtWidgets import QApplication  # noqa: E402
from test_quickest_sectors import (  # noqa: E402
    _DEMO,
    CONFIGS,
    DEMO_OFFERS,
    _close,
    _level_reason,
    _record_plays,
    _rows,
    _settle,
    _splits,
    _window,
    _with_lines,
)

from studio import prefs, stats, theme  # noqa: E402


def test_the_menu_plays_and_exports_a_sector_and_greys_out_a_level_compare_and_cmd_k_lists_it():
    from studio import command_palette
    prefs.set_corners_view("quickest")
    win = _window(3)
    try:
        view, s = win.view, win.session
        plays = _record_plays(view)
        q = view.corners_page.quickest
        pos = q.table.visualRect(q.table.model().index(10, 1)).center()   # S4
        menu = view.pass_menu(view._quickest_menu_pass(q.table, pos))
        play, export, compare = menu.actions()
        assert play.isEnabled() and export.isEnabled() and not compare.isEnabled()
        # S4's quickest is level with its typical split under the split's step (plus the luck a
        # quickest pass carries, where only that makes it level): the true reason
        lap = s.split_matrix().best_lap[3]
        assert compare.toolTip() == _level_reason(lap, "S4", s.pass_vs_typical(
            lap, stats.sector_key(3))), compare.toolTip()
        play.trigger()
        lap = s.split_matrix().best_lap[3]
        assert plays[-1] == s.stretch_clip(lap, stats.sector_key(3))
        titles = [e.title for e in command_palette.entries(win)]
        quick = [t for t in titles if t.startswith("Quickest ")]
        assert quick[7:] == [f"Quickest S{c + 1} — lap {s.split_matrix().best_lap[c] + 1}"
                             for c in range(4)], quick
        # ⌘K exports the sector pass being studied, as it does a corner's; no compare row for it,
        # S4's quickest being level with its typical split (the others' are: the compare test)
        assert f"Export the S4 pass — lap {lap + 1}…" in titles, titles
        assert not any(" through S" in t for t in titles), titles
        # a lap the SPLITS grid does not count (a blank row) is refused, with the reason
        m = s.split_matrix()
        lap = m.lap_ids[3]
        blank = [[float("nan")] * m.columns if i == lap else s.lap_sector_splits(i)
                 for i in m.lap_ids]
        s.split_matrix = lambda: stats.split_matrix(m.lap_ids, blank, columns=m.columns)
        notices = []
        view.statusNotice.connect(notices.append)
        assert not view.play_lap_pass(lap, stats.sector_key(1))
        assert f"Lap {lap + 1} has no counted S2 split" in notices[-1], notices
    finally:
        _close(win)
        prefs.set_corners_view("lap")


def test_a_sector_pass_beside_its_typical_follows_the_corners_rule():
    """`SplitMatrix.pass_vs_typical` is `CornerMatrix.pass_vs_typical` over a column of splits:
    the same typical lap, gap, tie and is-typical on the same numbers (one rule,
    `stats.pass_vs_typical_of`), keyed by the sector's stretch key, under the step it is given."""
    rows = [[10.00, 20.0], [10.50, 20.1], [10.40, 20.2], [10.20, 20.3], [10.30, 20.4],
            [float("nan"), 20.5]]
    m = _splits(rows)
    corners = stats.corner_matrix(range(6), [1], [[r[0]] for r in rows], [[True]] * 6)
    for lap in range(5):
        v, c = m.pass_vs_typical(0, lap, 0.30), corners.pass_vs_typical(1, lap, 0.30)
        assert (v.lap_id, v.pass_s, v.typical_lap_id, v.typical_pass_s, v.gap_s, v.level,
                v.is_typical) == (c.lap_id, c.pass_s, c.typical_lap_id, c.typical_pass_s,
                                  c.gap_s, c.level, c.is_typical), (lap, v, c)
        assert v.cid == stats.sector_key(0) and v.level_s == 0.30
    # lap 0's 10.00 against the typical 10.30 (lap 4). Lap 0 is the QUICKEST of 5, so the step
    # carries the quickest's luck (`stats.quickest_luck_s`, 0.030 s for a sector at n = 5, fitted
    # at the split step's own placement, cool/sector-dedrift): 0.30 apart is level under
    # 0.30 + 0.030, and exactly the step plus the luck apart is NOT level
    v = m.pass_vs_typical(0, 0, 0.30)
    assert (v.typical_lap_id, v.gap_s, v.luck_s, v.level) == (4, 0.3, 0.03, True), v
    assert not m.pass_vs_typical(0, 0, 0.270).level            # 0.270 + 0.030 = 0.300
    assert m.pass_vs_typical(0, 0, 0.271).level                # the step decides it
    # a pass that is not the quickest carries no luck: lap 3's 10.20, 0.10 under the typical
    assert m.pass_vs_typical(0, 3, 0.10).luck_s == 0.0 and not m.pass_vs_typical(0, 3, 0.10).level
    assert m.pass_vs_typical(0, 4, 0.30).is_typical
    assert m.pass_vs_typical(0, 5, 0.30) is None, "a blank row is not counted"
    assert m.pass_vs_typical(2, 0, 0.30) is None, "no such column"


def _quickest_compare(view, q, row):
    pos = q.table.visualRect(q.table.model().index(row, 1)).center()
    return view.pass_menu(view._quickest_menu_pass(q.table, pos)).actions()[2]


def test_compare_with_the_typical_pass_is_offered_on_a_sector_row_only_past_the_split_step():
    """The demo with 2, 3 and 4 lines: each sector row's Compare item is enabled exactly where its
    quickest split and its typical split are NOT level under 0.15 s plus the luck (S1 alone with 2, 3
    and 4 lines, a true gap of 0.45-0.52 s on the demo's truth; S2's 0.18 s with 2 lines sits a
    long way inside 0.15 + its 0.043 luck), and greyed with its own computed reason
    everywhere else. On main every sector row was greyed "Not for sectors yet"."""
    prefs.set_corners_view("quickest")
    win = _window(2)
    try:
        view, s = win.view, win.session
        _record_plays(view)
        q = view.corners_page.quickest
        for n in CONFIGS:
            _with_lines(s, n)
            view.rebuild_derived_views()
            _settle()
            m = s.split_matrix()
            enabled = []
            for c in range(n + 1):
                key, lap = stats.sector_key(c), m.best_lap[c]
                compare = _quickest_compare(view, q, q.row_of(key))
                v = s.pass_vs_typical(lap, key)
                assert v.level_s == stats.SECTOR_LEVEL_S and v.typical_lap_id != lap
                assert compare.isEnabled() == (not v.level), (n, c, v)
                if compare.isEnabled():
                    enabled.append(f"S{c + 1}")
                    assert v.gap_s >= stats.SECTOR_LEVEL_S, v      # typical − quickest
                    assert compare.toolTip() == (
                        f"Lap {lap + 1} and your typical pass through S{c + 1}, lap "
                        f"{v.typical_lap_id + 1}, side by side from the lead-in")
                else:
                    assert compare.toolTip() == _level_reason(lap, f"S{c + 1}", v), \
                        compare.toolTip()
            assert enabled == DEMO_OFFERS[n], (n, enabled)
    finally:
        _close(win)
        prefs.set_corners_view("lap")


def _panes_at(view, t_a, t_b):
    """Both compare panes at telemetry times (t_a, t_b), the tick run: (seam, badge A, badge B,
    caption, seam colour)."""
    view.video.pane.current_global_time = lambda: t_a
    view.video.secondary.current_global_time = lambda: t_b
    view.compare._compare_last_t = None
    view.compare.tick()
    v = view.video
    return (v.seam.value.text(), v._cell_a.badge.text(), v._cell_b.badge.text(),
            v.seam.caption.text())


def test_a_sector_compare_lands_both_panes_at_the_sector_and_anchors_its_readout():
    from studio.central_view import typical_compare_status
    from studio.stats import printed_gap_s
    prefs.set_corners_view("quickest")
    win = _window(3)
    try:
        view, s = win.view, win.session
        _record_plays(view)
        seeks = []
        real_seek = view.video.seek_pane
        view.video.seek_pane = lambda side, t: (seeks.append((side, t)), real_seek(side, t))
        q = view.corners_page.quickest
        key = stats.sector_key(0)
        a = s.split_matrix().best_lap[0]
        v = s.pass_vs_typical(a, key)
        b = v.typical_lap_id
        compare = _quickest_compare(view, q, q.row_of(key))
        assert compare.isEnabled()
        compare.trigger()
        _settle()
        assert view._comparing() and (view.compare.lap_a, view.compare.lap_b) == (a, b)
        # both panes at their own lead-in into S1, each pausing at its own clip end
        clip_a, clip_b = s.stretch_clip(a, key), s.stretch_clip(b, key)
        assert seeks[-2:] == [(0, clip_a[0]), (1, clip_b[0])], seeks[-2:]
        assert view.video.pane.clip_end() == clip_a[1]
        assert view.video.secondary.clip_end() == clip_b[1]
        assert view.pass_zoomed()
        assert view.compare.pass_anchor() == "S1"
        cap = f"lap {a + 1} ({v.pass_s:.2f}) vs typical lap {b + 1} ({v.typical_pass_s:.2f}) · S1"
        assert view.video.seam.caption.text() == cap
        msg = win.statusBar().currentMessage()
        assert msg == typical_compare_status(v, "S1") and " quicker through S1 as timed " in msg
        assert "fastest" not in msg.lower()
        tip = view.video.seam.toolTip()
        assert "±0.15 s" in tip and "the whole sector" in tip, tip   # the sector's own step
        # the held figure is a measurement of these two passes, not a verdict: the tip says so
        assert "the difference between these two passes as timed" in tip, tip
        assert "partly luck" in tip and "Coloured only beyond timing precision" not in tip, tip
        # the readout rule at the sector's two lines (`Session.stretch_edges`)
        (ea, xa), (eb, xb) = s.stretch_edges(a, key), s.stretch_edges(b, key)
        assert abs((xa - ea) - v.pass_s) < 1e-9 and abs((xb - eb) - v.typical_pass_s) < 1e-9
        seam, ba, bb, cap_now = _panes_at(view, clip_a[0] + 0.05, clip_b[0] + 0.05)
        assert (seam, ba, bb) == ("Δ —", "Δ —", "Δ —") and cap_now == cap, (seam, ba, bb)
        seam, ba, bb, _ = _panes_at(view, ea, eb)
        assert "0.00" in seam and "0.00" in ba and "0.00" in bb, (seam, ba, bb)
        held = printed_gap_s(v.pass_s, v.typical_pass_s)
        assert held == -v.gap_s and abs(held) >= stats.SECTOR_LEVEL_S
        for ta, tb in ((xa + 0.2, xb + 0.2), (clip_a[1] + 0.03, clip_b[1] + 0.05)):
            seam, ba, bb, _ = _panes_at(view, ta, tb)
            # held after the exit: the printed gap as measured, neutral, without ▲/▼
            assert ba == theme.format_delta_run(held, arrow=False), ba
            assert bb == theme.format_delta_run(-held, arrow=False), bb
            assert seam == theme.format_delta_run(held, arrow=False), seam
            assert (view.video._cell_a._badge_colour, view.video._cell_b._badge_colour,
                    view.video.seam.value.colour()) == (None, None, None)
        # inside the sector a Δ under the split's step is shown neutral, without its arrow
        anchor = view.compare._anchor
        assert anchor.level_s == stats.SECTOR_LEVEL_S and anchor.noun == "sector"
        view.compare._set_pane_badge(0, 0.1)
        view.compare._set_seam(0.1)
        assert view.video._cell_a.badge.text() == theme.format_delta_run(0.1, arrow=False)
        assert view.video._cell_a._badge_colour is None, "neutral: no colour, not just no arrow"
        assert view.video.seam.value.text() == theme.format_delta_run(0.1, arrow=False)
        assert view.video.seam.value.colour() is None
        # a pane scrubbed out of its clip: the anchor goes, the whole-lap Δ under the plain caption
        seam, ba, _bb, cap_now = _panes_at(view, clip_a[1] + 10.0, xb + 0.2)
        assert view.compare.pass_anchor() is None and cap_now == f"lap {a + 1} vs lap {b + 1}"
        # Esc leaves it: lap a alone again
        view.video.compare_btn.click()
        _settle()
        assert compare.isEnabled() and view.compare_pass_with_typical(a, key)
        _settle()
        assert view.compare.pass_anchor() == "S1"
        QTest.keyClick(win, Qt.Key_Escape)
        _settle()
        assert not view._comparing() and view.table.selected_lap_ids() == [a]
        assert view.compare.pass_anchor() is None and win.statusBar().currentMessage() == ""
        # an ordinary lap-vs-lap compare (C) keeps its colour rule and its wording
        win.toggle_compare()
        _settle()
        assert view._comparing() and view.compare.pass_anchor() is None
        tip = view.video.seam.toolTip()
        assert "Coloured only beyond timing precision (±0.07 s)" in tip and "luck" not in tip, tip
        view.compare._set_pane_badge(0, 0.5)
        assert view.video._cell_a._badge_colour == theme.delta_colour(0.5) is not None
        win.toggle_compare()
        _settle()
        # ⌘K: with S1's quickest pass studied, the compare is a row beside its export, and runs
        q.activate(q.row_of(key))
        _settle()
        rows = {t: c for t, c in win.quickest_pass_commands() if t.startswith("Compare")}
        title = f"Compare lap {a + 1} through S1 with typical lap {b + 1}"
        assert list(rows) == [title], list(rows)
        rows[title]()
        _settle()
        assert view._comparing() and view.compare.pass_anchor() == "S1"
        assert (view.compare.lap_a, view.compare.lap_b) == (a, b)
    finally:
        _close(win)
        prefs.set_corners_view("lap")


def test_the_highlighted_row_is_the_pass_being_compared_from_the_menu_or_cmd_k():
    """A compare with the typical pass highlights the row whose pass it compares, whatever was
    highlighted before (DECISIONS §21: S4 stayed highlighted while S1 was compared). Two doors:
    ⌘K's row for the pass studied after ↓ moved the highlight off it, and the row's menu opened
    with no press on the row first (as an accessibility "show menu" opens it). A pass that is no
    row's quickest or level lap leaves no row highlighted; Esc keeps the compared row."""
    prefs.set_corners_view("quickest")
    win = _window(3)
    try:
        view = win.view
        _record_plays(view)
        q = view.corners_page.quickest
        s1, s4 = q.row_of(stats.sector_key(0)), q.row_of(stats.sector_key(3))

        def selected():
            return [i.row() for i in q.table.selectionModel().selectedRows()]
        # ⌘K: S1 played from its row, then ↓ ↓ moves the highlight; the compare row is S1's
        q.activate(s1)
        _settle()
        q.table.setFocus()
        QTest.keyClick(q.table, Qt.Key_Down)
        QTest.keyClick(q.table, Qt.Key_Down)
        assert selected() == [s1 + 2]
        rows = [c for t, c in win.quickest_pass_commands() if t.startswith("Compare")]
        assert len(rows) == 1
        rows[0]()
        _settle()
        assert view._comparing() and view.compare.pass_anchor() == "S1"
        assert selected() == [s1], (selected(), s1)
        QTest.keyClick(win, Qt.Key_Escape)
        _settle()
        assert not view._comparing() and selected() == [s1]
        # the menu: S4 played and highlighted, S1's Compare fired with no press on S1's row
        q.activate(s4)
        _settle()
        assert selected() == [s4]
        _quickest_compare(view, q, s1).trigger()
        _settle()
        assert view._comparing() and view.compare.pass_anchor() == "S1"
        assert selected() == [s1], (selected(), s1)
        # a lap that is not the row's quickest nor level with it: no row names that pass
        lap, cid = next((lap, qp.cid) for qp in q.passes()
                        for lap in win.session.valid_lap_ids() if lap not in qp.play_order()
                        and view.typical_compare_refusal(lap, qp.cid) is None)
        assert view.compare_pass_with_typical(lap, cid)
        _settle()
        assert selected() == [], selected()
    finally:
        _close(win)
        prefs.set_corners_view("lap")


def test_export_this_pass_on_a_sector_row_opens_the_picker_on_that_sector_and_exports_it():
    """The S3 row's right-click "Export this pass…", fired as the real QAction: the overlay picker
    opens under its real exec() (a timer reads it, then accepts), on "This pass — S3, lap N", with
    the sector's own words and no corner cards; the save panel proposes `_lapN_S3_overlay.mp4` and
    the render is handed the sector's pass (captured, not run)."""
    from PySide6.QtCore import QTimer
    from PySide6.QtWidgets import QCheckBox, QDialog, QFormLayout, QLabel

    from studio import export_video as ev
    from studio.overlay import corner_cards
    prefs.set_corners_view("quickest")
    win = _window(3)
    ctl = win.exports
    orig = ctl._export_save_path, ctl._run_video_export
    try:
        view, s = win.view, win.session
        win._share_card_blocked = lambda: False    # the trust prompt is not what is under test
        q = view.corners_page.quickest
        pos = q.table.visualRect(q.table.model().index(9, 1)).center()   # S3
        target = view._quickest_menu_pass(q.table, pos)
        lap, key = target[0], target[1]
        assert key == stats.sector_key(2)
        export = view.pass_menu(target).actions()[1]
        assert export.text() == "Export this pass…" and export.isEnabled(), export.toolTip()
        seen, opened = {}, []

        def read_and_accept():
            dlg = QApplication.activeModalWidget()
            if not isinstance(dlg, QDialog) or opened:
                return
            form = dlg.findChild(QFormLayout)
            rows = {form.itemAt(r, QFormLayout.ItemRole.LabelRole).widget().text():
                    form.itemAt(r, QFormLayout.ItemRole.FieldRole).widget()
                    for r in range(form.rowCount())
                    if form.itemAt(r, QFormLayout.ItemRole.LabelRole) is not None}
            cards = next(b for b in rows["Extras"].findChildren(QCheckBox)
                         if b.text() == ctl._CARDS_LABEL)
            opened.append({
                "title": dlg.windowTitle(), "scope": rows["Export"].currentText(),
                "notes": [w.text() for w in dlg.findChildren(QLabel) if w.property("role") == "Note"],
                "hint": " ".join(w.text() for w in dlg.findChildren(QLabel)
                                 if w.property("role") == "Hint"),
                "cards": (cards.isEnabled(), cards.toolTip())})
            dlg.accept()

        def save(_title, suffix, _filt):
            seen["save"] = suffix
            return os.path.join(_DEMO["dir"].name, "out" + suffix)

        def run(specs, **_kw):
            seen["specs"] = specs
            for spec in specs:
                spec.source.cleanup()
        ctl._export_save_path, ctl._run_video_export = save, run
        timer = QTimer()
        timer.setInterval(20)
        timer.timeout.connect(read_and_accept)
        timer.start()
        try:
            export.trigger()
            _settle(0.1)
        finally:
            timer.stop()
        (got,) = opened
        split = s.stretch_time(lap, key)
        assert got["title"] == "Export overlay video" and \
            got["scope"] == f"This pass — S3, lap {lap + 1}", got
        assert f"Lap {lap + 1}  ·  S3  ·  {split:.2f} s" in got["notes"], got["notes"]
        assert any("the lap and the sector, with the sector's time" in n for n in got["notes"])
        assert f"lap {lap + 1}'s pass through S3" in got["hint"] and "sector's time" in got["hint"]
        assert got["cards"] == (False, f"Off here: {corner_cards.SECTOR_PASS_REASON}"), got["cards"]
        assert seen["save"] == f"_lap{lap + 1}_S3_overlay.mp4", seen
        (spec,) = seen["specs"]
        assert spec.pass_subject == ev.PassSubject(key, "S3", split), spec.pass_subject
        assert (spec.t0, spec.t1) == ev.pass_window_for_export(s, lap, key)[::3]
    finally:
        ctl._export_save_path, ctl._run_video_export = orig
        _close(win)
        prefs.set_corners_view("lap")


def test_a_line_edit_refreshes_the_rows_and_drops_a_studied_sector_that_is_gone():
    prefs.set_corners_view("quickest")
    win = _window(3)
    try:
        view, s = win.view, win.session
        _record_plays(view)
        q = view.corners_page.quickest
        q.activate(10)                             # S4
        _settle()
        assert view.pass_subject()[1] == stats.sector_key(3)
        view._save_sidecar = lambda: None          # the edit's sidecar write: not in a test
        # the map's own signal, as a drag or Reset sectors sends it: one line fewer
        view.map.timing_lines_changed.emit(s.start_line, list(s.sector_lines)[:2])
        _settle()
        assert [r[0] for r in _rows(q.table)][7:] == ["S1", "S2", "S3"]
        assert view.pass_subject() is None and q.playing() is None
        # ...and with no line left, the view is the corners' alone again
        view.map.timing_lines_changed.emit(s.start_line, [])
        _settle()
        assert q.table.rowCount() == 7 and q.sectors is None
        assert view.corners_page.level_label.text() == "Level = within 0.07 s"
    finally:
        _close(win)
        prefs.set_corners_view("lap")




if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
            print(f"{name} OK")
