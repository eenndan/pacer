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
     playhead is in no lap; inside one, the charts follow it (wave 43).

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


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} CHANGE-OF-MIND TESTS PASSED")
