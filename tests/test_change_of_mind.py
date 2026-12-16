"""A sector-line edit, and the Undo that takes it back, keep the lap you were looking at (wave 35,
"the user changes their mind").

WHY. Adding a sector line, clearing the sector lines, and ⌘Z on either re-segment through the same
path as a start-line drag (`CentralView._on_lines` / `undo_timing_lines`), and that path re-selected
the default pair — the two fastest laps — on every edit, because a start-line move shifts lap ids.
A sector line moves no lap: the lap set, every lap's window and every lap id are the same before and
after. Measured in the real window on a synthetic recording of the demo circuit (14 laps): with lap 5
picked in the Laps table, Add sector re-selected laps 12 and 13, Undo left them there, and the
charts then drew two laps the playhead was not in while the video and the map marker stayed in lap
5. Changing your mind about a sector line took the lap you were studying away with it.

Pinned here, on the real StudioWindow (offscreen, jailed):
  1. a sector added and then undone, and a sector added and then cleared, leave the user's lap
     picked in the Laps table and drawn on the charts;
  2. a multi-lap pick survives a sector edit the same way;
  3. a START-line drag, which re-times every lap, still re-selects the default pair (lap ids can
     shift under it, so a kept pick could name a different lap) — shown as such while the
     playhead is in no lap; inside one, the charts follow it (wave 43);
  4. changing your mind WHILE comparing two videos: ⌘Z back to a line with fewer laps, and Edit ▸
     Revert, leave compare before the laps change — no exception, compare off, and the Laps table
     (rows and pick) the same as a fresh window's on that timing. An Undo or Revert with nothing
     to take back leaves compare on, on its pair; and leaving compare redraws the brake glyphs,
     coast shading and brake/throttle band of the single lap shown, not the pair's.

Run: python tests/test_change_of_mind.py   (~15 s)
"""
import contextlib
import os
import sys
import tempfile

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from test_debrief_landing import (  # noqa: E402
    _APP,
    _fresh_app_support,
    _open,
    _settle,
    _two_recordings,
)

_DEMO_CIRCUIT = "Synthetic demo circuit"


@contextlib.contextmanager
def _session_window():
    """The real window on one synthetic recording of the demo circuit, on the grid (the first open
    lands on the debrief; Esc leaves it), with any modal failing the test instead of blocking it."""
    from PySide6.QtWidgets import QMessageBox

    from studio.app import StudioWindow

    def _no_modal(*args, **_kwargs):
        raise AssertionError(f"a modal opened: {args[1:3]}")

    boxes = {k: getattr(QMessageBox, k) for k in ("critical", "warning", "information", "question")}
    for k in boxes:
        setattr(QMessageBox, k, staticmethod(_no_modal))
    with tempfile.TemporaryDirectory(prefix="change_of_mind_") as folder, _fresh_app_support():
        a, _b = _two_recordings(folder)
        win = StudioWindow([])
        win.resize(1440, 900)
        win.show()
        try:
            _open(win, a)
            win._escape_out()
            _settle(0.3)
            yield win
        finally:
            win.close()
            win.deleteLater()
            _APP.processEvents()
            for k, fn in boxes.items():
                setattr(QMessageBox, k, fn)


def _pick(win, ids):
    """A Laps-table pick the way a click makes it (the view's user-select path, which also seeks)."""
    win.view.table.select(ids)
    win.view._on_user_select(ids)
    _settle(0.2)


def _picked(win):
    return win.view.table.selected_lap_ids(), win.view.plots.selected_lap_ids()


def _fastest_two(win):
    rows = sorted(win.session.lap_rows(), key=lambda r: r["time"])
    return sorted(r["idx"] for r in rows[:2])


def test_a_sector_edit_and_its_undo_keep_the_picked_lap():
    with _session_window() as win:
        lap = 4                                   # "lap 5": not one of the two fastest
        assert lap not in _fastest_two(win), _fastest_two(win)
        _pick(win, [lap])
        assert _picked(win) == ([lap], [lap]), _picked(win)
        windows = [win.session.lap_window(i) for i in win.session.valid_lap_ids()]

        win.view.map._add_sector()
        _settle(0.3)
        assert win.session.sector_count() == 1
        assert [win.session.lap_window(i) for i in win.session.valid_lap_ids()] == windows
        assert _picked(win) == ([lap], [lap]), f"Add sector dropped the picked lap: {_picked(win)}"

        win._undo_timing()
        _settle(0.3)
        assert win.session.sector_count() == 0
        assert _picked(win) == ([lap], [lap]), f"Undo dropped the picked lap: {_picked(win)}"

        win.view.map._add_sector()
        _settle(0.3)
        win.reset_sectors()
        _settle(0.3)
        assert win.session.sector_count() == 0
        assert _picked(win) == ([lap], [lap]), \
            f"Clear sectors dropped the picked lap: {_picked(win)}"
    print("ok sector edit: lap 5 stays picked through Add sector, Undo and Clear sectors")


def test_a_multi_lap_pick_survives_a_sector_edit():
    with _session_window() as win:
        _pick(win, [4, 7])
        table, plots = _picked(win)
        assert table == [4, 7] and sorted(plots) == [4, 7], _picked(win)
        win.view.map._add_sector()
        _settle(0.3)
        table, plots = _picked(win)
        assert table == [4, 7] and sorted(plots) == [4, 7], \
            f"Add sector replaced a two-lap pick: {_picked(win)}"
    print("ok sector edit: a two-lap pick is kept")


def test_a_start_line_drag_still_reselects_the_default_pair():
    from test_debrief_lands_right import _drag_start_line

    from studio import track_db
    seed_line = next(e["start"] for e in track_db.SEED if e["name"] == _DEMO_CIRCUIT)
    with _session_window() as win:
        _pick(win, [4])
        # The playhead in the out-lap, so nothing follows it (wave 43: with the playhead paused
        # INSIDE a lap the charts follow that lap in the same pass — test_recut_follows_the_playhead).
        # Before, the playhead was wherever the poster left it, and the pick read the two fastest
        # only because that lap happened to be one of them.
        out = win.session.lap_window(win.session.valid_lap_ids()[0])[0] - 8.0
        win.view._on_position(out)
        _settle(0.25)
        assert win.session.lap_at_time(out) is None
        _drag_start_line(win, [(lat, lon + 0.0003) for lat, lon in seed_line])
        assert win.view.table.selected_lap_ids() == _fastest_two(win), _picked(win)
    print("ok drag: a re-timed lap set re-selects the two fastest laps (playhead in no lap)")


def _seg_across(xs, ys, frac, lo, hi):
    """A start line across the best lap's trace at `frac` of it, from `lo` to `hi` metres along the
    normal: (0.0, 0.6) at 0.1 is a short line off the racing line that closes only 7 of the 14."""
    import numpy as np
    i = int(len(xs) * frac)
    dx, dy = xs[i + 1] - xs[i - 1], ys[i + 1] - ys[i - 1]
    n = float(np.hypot(dx, dy))
    nx, ny = -dy / n, dx / n
    return (xs[i] + nx * lo, ys[i] + ny * lo, xs[i] + nx * hi, ys[i] + ny * hi)


def _laps_table(win):
    """The Laps table as the user reads it: every row's cell texts, and the laps picked."""
    t = win.view.table.table
    rows = [tuple((t.item(r, c).text() if t.item(r, c) else "") for c in range(t.columnCount()))
            for r in range(t.rowCount())]
    return rows, win.view.table.selected_lap_ids()


def _driving_marks(view):
    """What the pair-dependent driving marks paint: the map's brake ▼ glyphs (one set per drawn
    lap, by position), and how many laps the speed chart shades for coasting and for the
    estimated brake/throttle band."""
    glyphs = tuple(tuple(round(float(c), 2) for xy in it.getData() for c in xy)
                   for it in view.map._brake_markers._items)
    return glyphs, len(view.plots._coast_data), len(view.plots._brake_throttle_data)


def _fresh_twin_table(path, t):
    """The Laps table of a FRESH window on `path` (its sidecar holds the timing on screen), with
    its playhead moved to `t` (a fresh open lands it in the best lap)."""
    from studio.app import StudioWindow
    twin = StudioWindow([])
    twin.resize(1440, 900)
    twin.show()
    try:
        _open(twin, path)
        twin._escape_out()
        twin.view._on_position(t)
        _settle(0.1)
        return _laps_table(twin)
    finally:
        twin.close()
        twin.deleteLater()
        _APP.processEvents()


def test_undo_and_revert_while_comparing_leave_compare_before_the_laps_change():
    """⌘Z and Edit ▸ Revert while two videos are compared (W56). Both used to re-segment FIRST and
    only then force compare off, so the exit restored the charts against laps that were gone:
    drag to a 7-lap line, Revert (14 laps), C (laps 13 and 12), ⌘Z -> `IndexError: LapTime: index
    11 >= size 11` at the excepthook, compare left half torn down. Now all three edits share
    `CentralView._retime`, which leaves compare while the pair still exists.

    Revert REMOVING laps is not reachable on this recording: it holds 14 laps, the fitted line
    closes all 14, and no placement tried closes more (22 tried, W56). So the Revert half pins the
    ORDER itself: compare is already off when the session re-segments."""
    import traceback

    import numpy as np

    from studio.session import Seg
    caught = []
    keep_hook = sys.excepthook
    sys.excepthook = lambda t, v, tb: caught.append("".join(traceback.format_exception(t, v, tb)))
    try:
        with _session_window() as win:
            s, v = win.session, win.view
            path = win._paths[0]

            # Nothing to undo, nothing to revert (a fresh open): the press changes nothing, so it
            # must not leave compare either — `_retime` would tear it down before the session said no.
            single = _driving_marks(v)
            v.video.compare_btn.click()
            _settle(0.1)
            pair = (v.compare.lap_a, v.compare.lap_b)
            assert v.compare.active and not s.can_undo_timing() and not s.can_revert_timing()
            assert _driving_marks(v) != single, "compare drew no pair glyphs: nothing to restore"
            win._undo_timing()
            win._revert_timing_to_fitted()
            _settle(0.1)
            assert v.compare.active and (v.compare.lap_a, v.compare.lap_b) == pair, \
                f"a no-op Undo/Revert changed compare: active={v.compare.active} " \
                f"pair={(v.compare.lap_a, v.compare.lap_b)}, was {pair}"
            # ...and leaving it puts the single-lap brake ▼ / coast / band marks back on the map and
            # the speed chart, not the pair's (the shown lap is the same one as before compare).
            # Left by a seek to before the first lap (a Marks row there): the road on which the
            # exit itself is the only redraw — the button's own toggle-off redraws once more when
            # it restores the pick from before compare, and that would hide a missing one.
            assert s.lap_at_time(0.0) not in s.valid_lap_ids()
            v.leave_compare_for_seek(0.0)
            _settle(0.1)
            assert not v.compare.active
            assert _driving_marks(v) == single, (f"after compare: {_driving_marks(v)[0]}\n"
                                                 f"before it: {single[0]}")

            xs, ys = (np.array(z) for z in s.lap_trace_xy(s.best_lap_id()))
            v.map._rebuild(Seg(*_seg_across(xs, ys, 0.1, 0.0, 0.6)), [])
            v.map._emit()
            _settle(0.1)
            assert len(s.valid_lap_ids()) == 7, s.valid_lap_ids()

            # Revert, comparing: the session must be asked only once compare is off.
            v.video.compare_btn.click()
            _settle(0.1)
            assert v.compare.active
            real_revert, seen = s.revert_timing_to_fitted, []
            s.revert_timing_to_fitted = lambda: (seen.append(v.compare.active), real_revert())[1]
            try:
                win._revert_timing_to_fitted()
            finally:
                del s.revert_timing_to_fitted
            _settle(0.1)
            assert seen == [False], f"Revert re-segmented while comparing: active={seen}"
            assert len(s.valid_lap_ids()) == 14 and not v.compare.active

            # Undo, comparing the last two laps, back to the 7-lap line: those laps are gone.
            v.video.compare_btn.click()
            _settle(0.1)
            assert v.compare.active and max(v.compare.lap_a, v.compare.lap_b) >= 7
            win._undo_timing()
            _settle(0.1)
            assert not caught, caught[0]
            assert len(s.valid_lap_ids()) == 7 and not v.compare.active
            assert v.video.compare_btn.isEnabled()
            edited = _laps_table(win)
            fresh = _fresh_twin_table(path, v._playback.latest_t)   # inside: the recording and its jail live till here
    finally:
        sys.excepthook = keep_hook
    assert not caught, caught[0]
    assert edited == fresh, f"after the Undo: {edited}\nfresh window: {fresh}"
    print("ok compare: Revert and Undo leave compare first; no exception; table = a fresh window")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} CHANGE-OF-MIND TESTS PASSED")
