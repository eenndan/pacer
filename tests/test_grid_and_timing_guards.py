"""Regression tests for the three QA-sweep HIGHs in studio/central_view.py (batch B01).

  * L2-01 — one splitter drag DELETED a whole column. Qt's default childrenCollapsible turns an
    overshoot past a section's minimum into a collapse to 0 px rather than a clamp, so a +740 px
    drag of the main handle took [515, 917] to [1432, 0]; the 400 ms debounce persisted that to
    prefs.json and every relaunch reopened with MAP + CHARTS gone. Two guards now: the splitters
    are non-collapsible, and _apply_grid_sizes refuses a stored zero so a prefs file written by an
    older build cannot resurrect the deletion. The maximize gesture legitimately WANTS a 0, so it
    goes through _collapse_sizes — pinned here too, because making the splitters non-collapsible
    silently clamps a plain setSizes([full, 0]) to [1076, 360] and would leave a "maximized" panel
    still sharing the window with its sibling.

  * MAP-02 — a start/finish drag that left zero valid laps was written to the sidecar (replacing
    the user's last good saved line with 221 bytes that Session.apply_timing_lines_latlon's revert
    guard rejects on every subsequent open) AND pushed onto the undo stack (where
    Session.undo_timing_lines deliberately refuses to consume a snapshot the same guard rejects,
    so Cmd+Z became a permanent no-op). Both writers are now gated on the same predicate the
    loader applies: a segmentation with no valid lap is never recorded anywhere.

  * CODE-1 (QA r4) — the same _on_lines confirmed the timing on EVERY edit, so Add sector at an
    unknown circuit confirmed the auto-fitted start line it never moved. Only a moved start line
    (> _START_MOVED_M, either way round) confirms now; the real-window journey is in
    test_debrief_lands_right.

  * L3-01 — the Corners table's four speed tooltips said km/h over cells holding mph (wrong by
    1.61x). CentralView.__init__ seeds each sub-view's unit by direct field assignment and then
    re-applies the ONE side effect that the rebuild does not re-run, plots._apply_speed_axis_label;
    CornerTable._apply_corner_tips was never re-applied. VERIFICATION TRAP: the tips self-heal on
    any real unit CHANGE, so a test that toggles units — or that drives the View menu when the
    persisted preference already differs from the unit requested — passes on the broken code. The
    test below therefore exercises the CONSTRUCTOR seam directly, which is where the persisted
    preference actually arrives, and never touches a unit action.

Run: QT_QPA_PLATFORM=offscreen python tests/test_grid_and_timing_guards.py
"""
import json
import os
import sys
import tempfile
from types import SimpleNamespace

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

os.environ["PACER_NO_MEDIA"] = "1"
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from PySide6.QtCore import QEvent, QPoint, QPointF, Qt  # noqa: E402
from PySide6.QtGui import QGuiApplication, QMouseEvent  # noqa: E402
from PySide6.QtWidgets import QApplication  # noqa: E402

_APP = QApplication.instance() or QApplication([])

# The real production CentralView over the deterministic stadium-loop synthetic — the same fixture
# the rest of the real-Qt view tests build on.
from test_central_view_realqt import _real_central_view  # noqa: E402

from studio.central_view import CentralView, UndoOutcome, undo_summary  # noqa: E402
from studio.map_view import MapView  # noqa: E402


def _settle(n=6):
    for _ in range(n):
        _APP.processEvents()


def _user_drag(splitter, index, dx=0, dy=0, steps=12):
    """A FAITHFUL handle drag. QSplitterHandle.mouseMoveEvent reads e.globalPosition(), so the
    6-arg QMouseEvent form is mandatory — the 5-arg form leaves globalPosition() at the origin and
    the divider snaps to the top/left, manufacturing a collapse that no user could produce. >=10
    move steps, because a single jump can be undone by the next layout pass."""
    handle = splitter.handle(index)
    loc0 = QPointF(handle.width() / 2.0, handle.height() / 2.0)
    gp0 = QPointF(handle.mapToGlobal(QPoint(int(loc0.x()), int(loc0.y()))))
    _APP.sendEvent(handle, QMouseEvent(QEvent.MouseButtonPress, loc0, gp0, Qt.LeftButton,
                                       Qt.LeftButton, Qt.NoModifier))
    for k in range(1, steps + 1):
        off = QPointF(dx * k / steps, dy * k / steps)
        _APP.sendEvent(handle, QMouseEvent(
            QEvent.MouseMove, loc0 + off, gp0 + off, Qt.NoButton, Qt.LeftButton, Qt.NoModifier))
        _APP.processEvents()
    _APP.sendEvent(handle, QMouseEvent(
        QEvent.MouseButtonRelease, loc0 + QPointF(dx, dy), gp0 + QPointF(dx, dy),
        Qt.LeftButton, Qt.NoButton, Qt.NoModifier))
    _settle()
    return splitter.sizes()


def _shown_view():
    view, _s, _t0, _t1 = _real_central_view()
    view.resize(1440, 900)
    view.show()
    _settle(8)
    return view


# ------------------------------------------------------------------ L2-01: the drag
def test_no_drag_can_delete_a_panel():
    view = _shown_view()
    for name in ("_main_splitter", "_left_splitter", "_right_splitter"):
        splitter = getattr(view, name)
        assert splitter.childrenCollapsible() is False, name

    # The measured defect: +740 was the threshold, and everything above it deleted the column.
    for dx in (700, 740, 800, 900):
        view._main_splitter.setSizes([515, 917])
        _settle()
        sizes = _user_drag(view._main_splitter, 1, dx=dx, steps=1)
        assert sizes[1] > 0, f"+{dx} px deleted the right column: {sizes}"
        assert sizes[1] >= 360, f"+{dx} px pushed the right column under its 360 px floor: {sizes}"

    # ...and the same gesture on the left column's handle, which used to delete VIDEO.
    view._left_splitter.setSizes([390, 450])
    _settle()
    sizes = _user_drag(view._left_splitter, 1, dy=-700)
    assert sizes[0] > 0, f"the upward drag deleted the video panel: {sizes}"
    assert view._video_panel.height() > 0 and view._video_panel.y() >= 0, \
        f"video panel off screen at {view._video_panel.geometry().getRect()}"
    view.hide()
    print("test_no_drag_can_delete_a_panel OK")


# ------------------------------------------- L2-01: maximize still needs a REAL zero
def test_maximize_still_fills_the_window_and_leaves_the_grid_uncollapsible():
    view = _shown_view()
    full_w = sum(view._main_splitter.sizes())
    for panel_attr, column_attr in (("_map_panel", "_right_splitter"),
                                    ("_table_panel", "_left_splitter"),
                                    ("_video_panel", "_left_splitter"),
                                    ("_plots_panel", "_right_splitter")):
        panel = getattr(view, panel_attr)
        view._toggle_panel_maximized(panel)
        _settle()
        main = view._main_splitter.sizes()
        column = getattr(view, column_attr).sizes()
        assert 0 in main, f"{panel_attr}: the other column was not collapsed ({main})"
        assert 0 in column, f"{panel_attr}: the sibling panel was not collapsed ({column})"
        assert panel.width() >= full_w - 8, \
            f"{panel_attr} is {panel.width()}px wide in a {full_w}px window — not maximized"

        # The collapse must survive a window resize (Qt re-runs doResize on every one of them)
        # AND must not have left the grid collapsible behind it.
        view.resize(1441, 900)
        _settle()
        assert 0 in view._main_splitter.sizes(), f"{panel_attr}: the resize un-maximized the panel"
        view.resize(1440, 900)
        _settle()
        for name in ("_main_splitter", "_left_splitter", "_right_splitter"):
            assert getattr(view, name).childrenCollapsible() is False, \
                f"{panel_attr} left {name} collapsible — a drag could delete a panel again"

        view._toggle_panel_maximized(panel)   # restore
        _settle()
        assert view._maximized_panel is None
        assert all(s > 0 for s in view._main_splitter.sizes()), view._main_splitter.sizes()
        assert all(s > 0 for s in view._left_splitter.sizes()), view._left_splitter.sizes()
        assert all(s > 0 for s in view._right_splitter.sizes()), view._right_splitter.sizes()
    view.hide()
    print("test_maximize_still_fills_the_window_and_leaves_the_grid_uncollapsible OK")


# ------------------------------------------------- L2-01: the persisted-layout half
def test_apply_grid_sizes_refuses_a_stored_deleted_panel():
    view = _shown_view()
    default = ([515, 917], [390, 450], [320, 520])
    for splitter, sizes in zip((view._main_splitter, view._left_splitter, view._right_splitter),
                               default, strict=True):
        splitter.setSizes(sizes)
    _settle()

    # Qt rescales a setSizes list to the splitter's real extent, so compare RATIOS, not pixels.
    def ratio(sizes):
        return sizes[0] / float(sum(sizes))

    # Exactly what the pre-fix build wrote to prefs.json after one +900 px drag. The main list is
    # rejected; the other two are independently sound and must still restore.
    view._apply_grid_sizes([[1432, 0], [393, 453], [322, 524]])
    _settle()
    assert view._main_splitter.sizes()[1] > 0, \
        f"a stored zero resurrected the deleted column: {view._main_splitter.sizes()}"
    assert abs(ratio(view._main_splitter.sizes()) - ratio([515, 917])) < 0.02, \
        f"the rejected list should leave the default in place: {view._main_splitter.sizes()}"
    assert abs(ratio(view._left_splitter.sizes()) - ratio([393, 453])) < 0.02, \
        view._left_splitter.sizes()
    assert abs(ratio(view._right_splitter.sizes()) - ratio([322, 524])) < 0.02, \
        view._right_splitter.sizes()

    # A sound layout still applies — the guard must not have become "reject everything".
    view._apply_grid_sizes([[600, 832], [400, 446], [330, 516]])
    _settle()
    assert abs(ratio(view._main_splitter.sizes()) - ratio([600, 832])) < 0.02, \
        view._main_splitter.sizes()

    # And the other malformed shapes the guard has always rejected.
    for bad in ([[1432, 0, 7], None, None], [["a", "b"], None, None], [[-5, 900], None, None]):
        before = view._main_splitter.sizes()
        view._apply_grid_sizes(bad)
        _settle()
        assert view._main_splitter.sizes() == before, f"{bad} was applied"
    view.hide()
    print("test_apply_grid_sizes_refuses_a_stored_deleted_panel OK")


# --------------------------------------------------- D4-04: the restore has to beat the paint
def test_the_persisted_layout_is_on_the_first_painted_frame():
    """D4-04. A returning user — anyone who has ever dragged a splitter — used to watch the
    BUILT-IN DEFAULT grid paint first, fully rendered with their real data, and then every panel
    jump. Measured on the real three-chapter drop, sampling the window composite and all three
    splitters on the wall clock at a 0.10 ms median interval from `loadFinished`: two distinct
    layouts, the default held for 78 ms (left column +185 px, video -94 px, map +185 px right and
    +180 px taller, charts +180 px down). Both restore passes were on timers, and the
    `singleShot(0)` did not run until +108 ms because a zero-timer still queues behind the first
    layout/paint burst of a freshly installed view.

    THE ASSERTION IS THE ABSENCE OF AN EVENT-LOOP TURN. `show()` delivers the ShowEvent
    synchronously (QWidget::setVisible activates the widget's layout first, which is why the
    splitters have real extents by then), so reading the sizes with no `processEvents()` in
    between reads exactly what the first paint would carry. A test that settles first passes on
    the old code."""
    _built, session, _t0, _t1 = _real_central_view()
    stored = [[700, 732], [297, 543], [498, 342]]

    def ratio(sizes):
        return sizes[0] / float(sum(sizes))

    for w, h in ((1440, 900), (1280, 800)):
        view = CentralView(session, ["/tmp/stadium.MP4"], sidecar_path=None, grid_sizes=stored)
        view.resize(w, h)
        view.show()          # <- ShowEvent, synchronously. NOT ONE processEvents() below.
        first = [view._main_splitter.sizes(), view._left_splitter.sizes(),
                 view._right_splitter.sizes()]
        for name, got, want in zip(("main", "left", "right"), first, stored, strict=True):
            assert abs(ratio(got) - ratio(want)) < 0.02, (
                f"{w}x{h}: the FIRST painted frame carries {name}={got} "
                f"(ratio {ratio(got):.3f}), not the persisted {want} ({ratio(want):.3f}) — the "
                f"restore is behind the paint again")

        # ...and the two deferred passes are still there, still idempotent: after the event loop
        # has run them both, nothing has moved. (They are the net for a view shown before its
        # top-level activated a layout; deleting them is not what this fix does.)
        _settle(10)
        settled = [view._main_splitter.sizes(), view._left_splitter.sizes(),
                   view._right_splitter.sizes()]
        assert settled == first, f"{w}x{h}: a deferred pass moved the grid {first} -> {settled}"
        view.hide()
        view.dispose()

    # The deferred passes are load-bearing, so pin their existence structurally rather than
    # trusting the idempotence check above to notice if someone deletes them.
    import ast
    source = open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                               "studio", "central_view.py"), encoding="utf-8").read()
    show = next(n for n in ast.walk(ast.parse(source))
                if isinstance(n, ast.FunctionDef) and n.name == "showEvent")
    # Both spellings count. The delays used to be two static `QTimer.singleShot(ms, lambda)` calls
    # and are OWNED `QTimer(self)` + `.start(ms)` now (§3.9: the static form outlives the widget, so
    # a reload inside 120 ms fired the lambda into a deleted C++ object). What this guard is for is
    # that BOTH passes exist — not which API schedules them — so it reads either, including the
    # `for delay in (0, 120)` loop the owned version uses.
    def _scheduled_delays(fn):
        found = []
        for call in ast.walk(fn):
            if not isinstance(call, ast.Call):
                continue
            name = getattr(call.func, "attr", "")
            if name in ("singleShot", "start") and call.args and isinstance(call.args[0],
                                                                           ast.Constant):
                found.append(call.args[0].value)
        for node in ast.walk(fn):   # ...or the literal tuple a loop starts them from
            if isinstance(node, ast.For) and isinstance(node.iter, (ast.Tuple, ast.List)):
                if any(isinstance(c, ast.Call) and getattr(c.func, "attr", "") == "start"
                       for c in ast.walk(node)):
                    found += [e.value for e in node.iter.elts if isinstance(e, ast.Constant)]
        return sorted({d for d in found if isinstance(d, int)})

    delays = _scheduled_delays(show)
    assert delays == [0, 120], (
        f"CentralView.showEvent schedules {delays} ms restores; the 0 ms pass cures min-size "
        f"clamping and the 120 ms one survives the deferred top-level layout passes (which is "
        f"the same 120 ms overlays.PBToast waits out). Both stay.")

    # ...and the timers must be OWNED by the widget, not scheduled statically (§3.9). A static
    # `QTimer.singleShot` keeps its lambda — and the `self` it captured — alive with no connection
    # to the widget's lifetime: a reload inside 120 ms destroys the C++ object and the timer then
    # calls `_apply_grid_sizes` on it, raising RuntimeError into the crash reporter. Structural,
    # because the race needs a reload inside 120 ms of a first show to reproduce.
    # AST, not text: `showEvent`'s own docstring discusses the old `singleShot(0)` behaviour, and a
    # substring search cannot tell prose about a bug from the bug.
    static_calls = [c for c in ast.walk(show)
                    if isinstance(c, ast.Call)
                    and getattr(c.func, "attr", "") == "singleShot"
                    and getattr(getattr(c.func, "value", None), "id", "") == "QTimer"]
    assert not static_calls, (
        "showEvent schedules a STATIC QTimer.singleShot again — it outlives the widget whose "
        "`self` it captured, so a reload inside 120 ms fires it into a deleted C++ object. Use an "
        "owned QTimer(self), like overlays.py's auto-dismiss timer.")
    owned = [c for c in ast.walk(show)
             if isinstance(c, ast.Call) and getattr(c.func, "id", "") == "QTimer"
             and any(getattr(a, "id", "") == "self" for a in c.args)]
    assert owned, ("the deferred restores must run on timers parented to this widget, so "
                   "destroying it cancels them")

    print("test_the_persisted_layout_is_on_the_first_painted_frame OK")


# --------------------------------------------------------------- MAP-02: both writers
def _fake_view(valid_lap_ids, path, start_line=None):
    """The duck-typed slice of CentralView that _save_sidecar / _on_lines actually touch, so the
    two guards can be driven with no widget tree at all. `start_line` is the session's line BEFORE
    the edit; every re-segmentation records the user_confirm it was handed."""
    calls = SimpleNamespace(pushed=0, resegmented=0, rebuilt=0, emitted=0, confirms=[])
    session = SimpleNamespace(
        valid_lap_ids=lambda: list(valid_lap_ids),
        track_name="Daytona MK",
        timing_user_confirmed=True,
        timing_lines_latlon=lambda: ([[51.376, -0.360], [51.377, -0.361]], []),
        push_timing_history=lambda: setattr(calls, "pushed", calls.pushed + 1),
        start_line=start_line,
    )

    def set_timing_lines(_start, _sectors, user_confirm=True):
        calls.resegmented += 1
        calls.confirms.append(user_confirm)

    session.set_timing_lines = set_timing_lines
    view = SimpleNamespace(
        session=session, _sidecar_path=path, calls=calls,
        _comparing=lambda: False,
        video=SimpleNamespace(set_compare_enabled=lambda _on: None),
        rebuild_derived_views=lambda reselect=False: setattr(calls, "rebuilt", calls.rebuilt + 1),
        timingEdited=SimpleNamespace(emit=lambda: setattr(calls, "emitted", calls.emitted + 1)),
    )
    view._save_sidecar = lambda: CentralView._save_sidecar(view)
    # The rebuild seam `_on_lines` goes through (keeping a lap pick a sector edit cannot move);
    # every call still counts as one rebuild here.
    view._lap_windows = lambda: []
    view._rebuild_keeping_pick = lambda _laps_before: view.rebuild_derived_views(reselect=True)
    view._retime = lambda *a, **k: CentralView._retime(view, *a, **k)  # the real ordered road
    return view


def test_a_zero_lap_placement_is_never_written_to_the_sidecar():
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "GX010099.pacer.json")

        # A placement that leaves at least one lap is persisted, as it always was.
        CentralView._save_sidecar(_fake_view([0, 1], path))
        assert os.path.exists(path)
        good = open(path, "rb").read()
        assert json.loads(good)["confirmed"] is True

        # One that leaves none is refused — and, critically, the last good file is left INTACT
        # rather than overwritten with 221 bytes the loader's revert guard always throws away.
        CentralView._save_sidecar(_fake_view([], path))
        assert open(path, "rb").read() == good, "the zero-lap placement overwrote the good sidecar"

        # With no sidecar on disk, a zero-lap placement must not create one either.
        os.remove(path)
        CentralView._save_sidecar(_fake_view([], path))
        assert not os.path.exists(path), "a zero-lap placement created a sidecar the loader rejects"
    print("test_a_zero_lap_placement_is_never_written_to_the_sidecar OK")


def test_a_zero_lap_state_is_never_pushed_onto_the_undo_stack():
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "GX010099.pacer.json")

        # Edit 1 of a two-handle drag: the PRE-edit state still has a lap, so it is snapshotted —
        # that snapshot is the one Cmd+Z restores.
        view = _fake_view([0], path)
        CentralView._on_lines(view, None, [])
        assert view.calls.pushed == 1, view.calls
        assert view.calls.resegmented == 1 and view.calls.rebuilt == 1 and view.calls.emitted == 1

        # Edit 2: the first release already emptied the lap set, so the pre-edit state is itself
        # unrestorable. Pushing it is what made Undo a permanent no-op (Session.undo_timing_lines
        # peeks it, the revert guard refuses it, and it is deliberately never consumed).
        view = _fake_view([], path)
        CentralView._on_lines(view, None, [])
        assert view.calls.pushed == 0, "a zero-lap state was pushed onto the undo stack"
        # The edit itself still applies on screen — only the RECORD of it is refused.
        assert view.calls.resegmented == 1 and view.calls.rebuilt == 1 and view.calls.emitted == 1
    print("test_a_zero_lap_state_is_never_pushed_onto_the_undo_stack OK")


# ------------------------------------------ CODE-1: only a moved start line confirms
def test_only_a_start_line_that_moved_confirms_the_timing():
    """Add sector and Clear sectors re-segment through _on_lines with the start line exactly where
    it was, and every _on_lines call used to confirm the timing (set_timing_lines' default). At a
    circuit Pacer does not know, that turned a sector edit into the start line's confirmation: a
    verified Library row and the first-open verdict, decided on the loader's own auto-fit (QA r4
    CODE-1). The confirmation is now what the user actually did: move the start line."""
    from studio.session import Seg
    line = Seg(10.0, 20.0, 18.0, 26.0)
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "GX010099.pacer.json")

        def confirm_for(prior, start):
            view = _fake_view([0, 1], path, start_line=prior)
            CentralView._on_lines(view, start, [line])
            assert view.calls.resegmented == 1, view.calls
            return view.calls.confirms[0]

        # A sector edit hands _on_lines the unmoved start line (a fresh Seg, equal by value).
        assert confirm_for(line, Seg(10.0, 20.0, 18.0, 26.0)) is False, \
            "a sector-only edit confirmed the start line it never moved"
        # A µm lat/lon round-trip wobble is not a move; the same line drawn end-to-start is not.
        assert confirm_for(line, Seg(10.0, 20.0000004, 18.0, 26.0)) is False
        assert confirm_for(line, Seg(18.0, 26.0, 10.0, 20.0)) is False
        # A handle dragged half a metre is.
        assert confirm_for(line, Seg(10.5, 20.0, 18.0, 26.0)) is True
        # No prior line to compare with (a stand-in session, or none yet): keep today's rule.
        assert confirm_for(None, line) is True

    from studio.central_view import _START_MOVED_M, _start_seg_moved
    assert _start_seg_moved(line, None) is True and _start_seg_moved(None, line) is True
    assert not _start_seg_moved(line, Seg(10.0, 20.0 + 0.9 * _START_MOVED_M, 18.0, 26.0))
    assert _start_seg_moved(line, Seg(10.0, 20.0 + 1.1 * _START_MOVED_M, 18.0, 26.0))
    print("test_only_a_start_line_that_moved_confirms_the_timing OK")


# -------------------------------------------------- W1-latency: the busy affordance
def _cursor_during_rebuild(view_valid_ids, boom=False):
    """Run CentralView._on_lines over the duck-typed view and report the override cursor Qt was
    showing at the moment of the expensive rebuild — plus what it is once the call returns."""
    with tempfile.TemporaryDirectory() as tmp:
        view = _fake_view(view_valid_ids, os.path.join(tmp, "GX010099.pacer.json"))
        seen = {}

        def rebuild(reselect=False):
            cur = QGuiApplication.overrideCursor()
            seen["shape"] = None if cur is None else cur.shape()
            if boom:
                raise RuntimeError("re-segmentation blew up")

        view.rebuild_derived_views = rebuild
        try:
            CentralView._on_lines(view, None, [])
        except RuntimeError:
            pass
        seen["after"] = QGuiApplication.overrideCursor()
        return seen


def test_a_timing_edit_is_acknowledged_while_it_blocks():
    """A start/finish drag release, Add sector, Reset sectors and Cmd+Z all funnel through
    _on_lines, which re-segments the session synchronously: measured 450-527 ms on a 66-lap
    three-chapter recording, with the window frozen and NOTHING on screen changing. U11 puts
    >250 ms with no busy affordance at MEDIUM. The cursor must be the acknowledgement, and it must
    be up DURING the work — asserting it afterwards would pass on code that sets it too late."""
    assert QGuiApplication.overrideCursor() is None, "a previous test stranded an override cursor"
    seen = _cursor_during_rebuild([0, 1])
    assert seen["shape"] == Qt.CursorShape.WaitCursor, (
        f"no wait cursor during the re-segmentation (saw {seen['shape']}) — the user gets half a "
        f"second of frozen window with no acknowledgement at all")
    assert seen["after"] is None, "the wait cursor outlived the operation"
    print("test_a_timing_edit_is_acknowledged_while_it_blocks OK")


def test_a_failed_timing_edit_does_not_strand_the_wait_cursor():
    """setOverrideCursor/restoreOverrideCursor is a STACK. A raise between the two leaves the whole
    application in a permanent wait cursor with no way back — a worse bug than the one the cursor
    fixes. The restore is in a finally; this is the test that keeps it there."""
    assert QGuiApplication.overrideCursor() is None
    seen = _cursor_during_rebuild([0, 1], boom=True)
    assert seen["shape"] == Qt.CursorShape.WaitCursor
    assert seen["after"] is None, (
        "an exception during the re-segmentation left the app stuck in a wait cursor")
    print("test_a_failed_timing_edit_does_not_strand_the_wait_cursor OK")


# ------------------------------------------------------------------------- L3-01
def _unit_tips(corner_table):
    """The Corners header tooltips that name a speed unit, in column order."""
    table = corner_table.table
    return [table.horizontalHeaderItem(c).toolTip()
            for c in range(table.columnCount())
            if "km/h" in table.horizontalHeaderItem(c).toolTip()
            or "mph" in table.horizontalHeaderItem(c).toolTip()]


def test_a_persisted_mph_preference_reaches_the_corner_tooltips():
    view, session, _t0, _t1 = _real_central_view()
    view.hide()

    # The km/h default: unchanged, and the baseline for "these tips name a unit at all".
    kmh_tips = _unit_tips(view.corner_table)
    assert len(kmh_tips) == 4, kmh_tips
    assert all("km/h" in t for t in kmh_tips), kmh_tips

    # The defect's own path: the unit arrives through the CONSTRUCTOR (a persisted mph preference),
    # so no unit-changed signal ever fires and nothing re-applies the tips.
    mph_view = CentralView(session, ["/tmp/stadium.MP4"], sidecar_path=None, speed_unit="mph")
    _settle()
    assert mph_view.corner_table._speed_unit == "mph"
    mph_tips = _unit_tips(mph_view.corner_table)
    assert len(mph_tips) == 4, mph_tips
    bad = [t for t in mph_tips if "km/h" in t]
    assert not bad, f"{len(bad)} of 4 Corners tooltips say km/h over mph cells: {bad}"

    # ...and the sibling side effect on the same seam stays applied (the charts y-axis label).
    assert "mph" in mph_view.plots.p_speed.getAxis("left").labelText, \
        mph_view.plots.p_speed.getAxis("left").labelText
    # ...and the readout strip's hover, the third (cool/mph-means-mph-everywhere): its slope note
    # quotes the speed noise, set once at construction in km/h unless the seam re-says it.
    from studio import chart_stats, units
    noise = f"±{units.convert_speed(chart_stats.SPEED_SIGMA_KMH, units.MPH):.2f} mph"   # ±0.39
    for label in (mph_view.plots.window_label, mph_view.plots.datum_label):
        assert noise in label.toolTip() and "km/h" not in label.toolTip(), label.toolTip()
    mph_view.dispose()
    mph_view.hide()
    print("test_a_persisted_mph_preference_reaches_the_corner_tooltips OK")


# ------------------------------------- W3-03/W3-04: an undo that says what it actually restored
def test_the_undo_confirmation_names_what_came_back():
    """W3-03: ONE literal string confirmed every undo — 'reverted the last start/finish-line edit'
    — including the undos that only put SECTOR lines back and never touched the start line. The
    sentence is now composed from what the restore measurably changed."""
    assert undo_summary(UndoOutcome(start_moved=True, sector_delta=0)) == \
        "reverted the last start/finish-line edit"
    assert undo_summary(UndoOutcome(start_moved=False, sector_delta=2)) == "put back 2 sector lines"
    assert undo_summary(UndoOutcome(start_moved=False, sector_delta=1)) == "put back 1 sector line"
    assert undo_summary(UndoOutcome(start_moved=False, sector_delta=-1)) == "removed 1 sector line"
    # Both kinds in one restore, and the degenerate "nothing visibly moved": the generic sentence,
    # which is the only one of the four that is true of every undo.
    assert undo_summary(UndoOutcome(start_moved=True, sector_delta=2)) == \
        "reverted the last timing-line edit"
    assert undo_summary(UndoOutcome(start_moved=False, sector_delta=0)) == \
        "reverted the last timing-line edit"
    print("test_the_undo_confirmation_names_what_came_back OK")


def _notice_plate(showing: bool):
    """The duck-typed slice of MapView that retract_notice touches: a plate that knows whether it is
    hidden, and the fire-and-forget poster it delegates to."""
    posted = []
    plate = SimpleNamespace(isHidden=lambda: not showing)
    mp = SimpleNamespace(_notice=plate, _post_notice=posted.append)
    return mp, posted


def test_a_stale_map_notice_is_retracted_but_a_quiet_canvas_stays_quiet():
    """W3-04: 'Reset sectors' posts '2 sector lines cleared — Edit ▸ Undo timing-line edit (⌘Z)
    puts them back.' on a 6 s timer; the ⌘Z it asks for lands in 45 ms, and the plate then spent
    ~5.95 s instructing a key the user had already pressed. Retracting REPLACES a live plate — and
    stays silent when there is none, so an undo nobody was told to make adds no new chatter."""
    mp, posted = _notice_plate(showing=True)
    MapView.retract_notice(mp, "Put back 2 sector lines.")
    assert posted == ["Put back 2 sector lines."], posted

    mp, posted = _notice_plate(showing=False)
    MapView.retract_notice(mp, "Put back 2 sector lines.")
    assert posted == [], posted

    MapView.retract_notice(SimpleNamespace(), "x")  # a view with no plate at all: a no-op
    print("test_a_stale_map_notice_is_retracted_but_a_quiet_canvas_stays_quiet OK")


def _undo_view(before, after, restored=True):
    """The duck-typed slice of CentralView that undo_timing_lines touches, with the session's
    timing lines stepping from `before` to `after` across the restore."""
    calls = SimpleNamespace(lines=[before, after], notices=[], emitted=0)

    def lines():
        """The pre-restore read, then the post-restore one (the last state repeats)."""
        return calls.lines.pop(0) if len(calls.lines) > 1 else calls.lines[0]

    # can_undo_timing True even when the replay is refused: the history is there, the guard says no.
    session = SimpleNamespace(undo_timing_lines=lambda: restored,
                              can_undo_timing=lambda: True,
                              valid_lap_ids=lambda: [0, 1],
                              timing_lines_latlon=lines)
    view = SimpleNamespace(
        session=session, calls=calls, _comparing=lambda: False,
        video=SimpleNamespace(set_compare_enabled=lambda _on: None),
        map=SimpleNamespace(reload_timing_lines=lambda: None,
                            retract_notice=calls.notices.append),
        rebuild_derived_views=lambda reselect=False: None,
        _lap_windows=lambda: [],
        _rebuild_keeping_pick=lambda _laps_before: None,
        _save_sidecar=lambda: None,
        timingEdited=SimpleNamespace(emit=lambda: setattr(calls, "emitted", calls.emitted + 1)),
    )
    view._retime = lambda *a, **k: CentralView._retime(view, *a, **k)  # the real ordered road
    return view


_L_A = [[52.0, -0.78], [52.001, -0.781]]
_L_B = [[52.002, -0.78], [52.003, -0.781]]   # ~220 m away: unmistakably moved


def test_undo_reports_a_sector_restore_as_a_sector_restore():
    """End-to-end over the seam: sectors 0 -> 2 with the start line untouched must produce an
    outcome that names the sector lines, and must put THAT sentence on the map's plate."""
    view = _undo_view((_L_A, []), (_L_A, [_L_B, _L_B]))
    outcome = CentralView.undo_timing_lines(view)
    assert outcome == (False, 2), outcome
    assert undo_summary(outcome) == "put back 2 sector lines"
    assert view.calls.notices == ["Put back 2 sector lines."], view.calls.notices
    assert view.calls.emitted == 1

    # A real start-line undo still reads exactly as it always did.
    view = _undo_view((_L_A, []), (_L_B, []))
    outcome = CentralView.undo_timing_lines(view)
    assert outcome == (True, 0), outcome
    assert undo_summary(outcome) == "reverted the last start/finish-line edit"

    # Nothing to undo: falsy, so `if view.undo_timing_lines():` reads as before, and the canvas is
    # left alone rather than told about a restore that never happened.
    view = _undo_view((_L_A, []), (_L_A, []), restored=False)
    assert CentralView.undo_timing_lines(view) is None
    assert view.calls.notices == [] and view.calls.emitted == 0
    print("test_undo_reports_a_sector_restore_as_a_sector_restore OK")


def _run_all():
    test_the_undo_confirmation_names_what_came_back()
    test_a_stale_map_notice_is_retracted_but_a_quiet_canvas_stays_quiet()
    test_undo_reports_a_sector_restore_as_a_sector_restore()
    test_a_persisted_mph_preference_reaches_the_corner_tooltips()
    test_no_drag_can_delete_a_panel()
    test_maximize_still_fills_the_window_and_leaves_the_grid_uncollapsible()
    test_apply_grid_sizes_refuses_a_stored_deleted_panel()
    test_the_persisted_layout_is_on_the_first_painted_frame()
    test_a_zero_lap_placement_is_never_written_to_the_sidecar()
    test_a_zero_lap_state_is_never_pushed_onto_the_undo_stack()
    test_only_a_start_line_that_moved_confirms_the_timing()
    test_a_timing_edit_is_acknowledged_while_it_blocks()
    test_a_failed_timing_edit_does_not_strand_the_wait_cursor()
    print("ALL OK")


if __name__ == "__main__":
    _run_all()
