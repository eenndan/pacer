"""A jump to a mark in another lap takes the charts there, as playing across the boundary does
(wave 43, "one playhead, every surface").

WHY. The `.` / `,` mark keys and a Marks-row click seek to the mark and used to seed the charts'
auto-follow with the mark's lap — a line copied from the lap-pick doors, where the charts already
draw that lap. A mark jump has drawn nothing yet, so the seed spent the follow's lap-change edge
and nothing ever re-pointed the charts. Measured through the real handlers on the demo circuit:
lap 2 picked, `.` to a mark in lap 12 — the hero, the Laps table's ▶ row and the map followed to
lap 12, while the charts, the Corners tab ("Corners · L2") and the table selection stayed on lap 2
with the chart cursor gone; playing on inside lap 12 did not fix it.

Pinned here, on the real StudioWindow (offscreen, jailed, the stand-in player; one window): after
`.` into another lap, and after a Marks-row click into it, the charts draw that lap first with the
cursor on it, the Corners tab and the readout strip name it, the Laps table selects it and marks
it ▶, and the hero is about it — and they stay there while the video plays on inside the lap.

A jump into a lap the charts ALREADY DRAW keeps the user's pick (coordinator's ruling on #830): with
laps 4 and 9 picked, a mark in lap 9 left the pick [4, 9] on main but its Corners tab and strip
said lap 4, and the first cut of this fix replaced the pick with [9, best]. Pinned too: the pick
and its order stay, the cursor is on the mark's lap, and the Corners tab, strip, hero, ▶ row and
map highlight all name it — for a mark in lap 9 and for one in lap 4.

Run: python tests/test_mark_jump_follows_the_playhead.py   (~10 s)
"""
import os
import sys

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from test_change_of_mind import _pick, _session_window  # noqa: E402
from test_recut_follows_the_playhead import (  # noqa: E402
    _hero_lap,
    _land,
    _map_highlight_is,
    _table_current_lap,
)

from studio import theme  # noqa: E402


def _follows(win, lap_id: int, door: str) -> str:
    v = win.view
    want = lap_id + 1
    drawn = v.plots.selected_lap_ids()
    assert drawn[:1] == [lap_id], f"{door}: charts draw {[i + 1 for i in drawn]}, playhead in {want}"
    assert v.plots.cur_speed.isVisible(), f"{door}: chart cursor hidden"
    assert v.tab_bar.tabText(1) == f"Corners · L{want}", f"{door}: {v.tab_bar.tabText(1)!r}"
    strip = v.plots.window_label.text()
    assert strip.startswith(f"lap {want} "), f"{door}: readout strip {strip!r}"
    assert lap_id in v.table.selected_lap_ids(), \
        f"{door}: Laps table selects {[i + 1 for i in v.table.selected_lap_ids()]}"
    assert _table_current_lap(win) == want, f"{door}: ▶ on lap {_table_current_lap(win)}"
    assert _hero_lap(win) == want, f"{door}: hero {v.diff_box.lap_prefix()!r}"
    return f"{v.tab_bar.tabText(1)}, strip {strip[:7]!r}, charts {[i + 1 for i in drawn]}"


def test_a_mark_jump_into_another_lap_takes_the_charts_with_it():
    from studio import marks as marks_model
    with _session_window() as win:
        s, v = win.session, win.view
        picked = s.valid_lap_ids()[1]                # "lap 2"
        target = s.valid_lap_ids()[-2]
        w = s.lap_window(target)
        anchor = marks_model.anchor_from_global(s.chapters, 0.5 * (w[0] + w[1]))
        mark = marks_model.new_mark(anchor[0], anchor[1])
        win._save_mark(mark, "mark added")
        _settle_pick(win, picked)

        win._jump_to_mark(+1)
        t = win._mark_by_id(mark["id"])["t"]
        assert s.lap_at_time(t) == target
        _land(win, t)
        got = _follows(win, target, "'.'")
        _land(win, t + 1.0)                          # playing on inside the lap
        _follows(win, target, "'.' then 1 s on")
        print(f"ok '.': lap {picked + 1} picked -> mark in lap {target + 1}: {got}")

        _settle_pick(win, picked)
        v.marks_panel.markActivated.emit(mark["id"])
        _land(win, t)
        got = _follows(win, target, "Marks row")
        print(f"ok Marks row: lap {picked + 1} picked -> mark in lap {target + 1}: {got}")

        # A two-lap pick [4, 9]: a jump into either drawn lap keeps it.
        four, nine = s.valid_lap_ids()[3], s.valid_lap_ids()[8]
        inside = {}
        for lap in (four, nine):
            w = s.lap_window(lap)
            a = marks_model.anchor_from_global(s.chapters, w[0] + 0.6 * (w[1] - w[0]))
            m = marks_model.new_mark(a[0], a[1])
            win._save_mark(m, "mark added")
            inside[lap] = m["id"]
        _pick(win, [four, nine])
        _land(win, s.lap_window(four)[0] + theme.LAP_SEEK_NUDGE_S)
        pick = (v.table.selected_lap_ids(), v.plots.selected_lap_ids())
        assert sorted(pick[0]) == [four, nine] and sorted(pick[1]) == [four, nine], pick
        for lap in (nine, four):
            v.marks_panel.markActivated.emit(inside[lap])
            t = win._mark_by_id(inside[lap])["t"]
            _land(win, t)
            got = _in_the_pick(win, lap, pick, f"two-lap pick, mark in lap {lap + 1}")
            print(f"ok two-lap pick [{four + 1}, {nine + 1}] -> mark in lap {lap + 1}: {got}")


def _in_the_pick(win, lap_id: int, pick, door: str) -> str:
    """The user's pick and its order unchanged; every lap-naming surface on `lap_id`."""
    v = win.view
    want = lap_id + 1
    now = (v.table.selected_lap_ids(), v.plots.selected_lap_ids())
    assert now == pick, f"{door}: the pick went from {pick} to {now}"
    assert v.plots.cur_speed.isVisible(), f"{door}: chart cursor hidden"
    assert v.plots._lap_at_cursor() == lap_id, f"{door}: cursor not on lap {want}"
    assert v.tab_bar.tabText(1) == f"Corners · L{want}", f"{door}: {v.tab_bar.tabText(1)!r}"
    strip = v.plots.window_label.text()
    assert strip.startswith(f"lap {want} "), f"{door}: readout strip {strip!r}"
    assert _hero_lap(win) == want, f"{door}: hero {v.diff_box.lap_prefix()!r}"
    assert _table_current_lap(win) == want, f"{door}: ▶ on lap {_table_current_lap(win)}"
    assert _map_highlight_is(win, lap_id), f"{door}: map highlight is not lap {want}"
    return (f"pick {[i + 1 for i in now[1]]}, cursor on {want}, {v.tab_bar.tabText(1)}, "
            f"strip {strip[:7]!r}, hero {v.diff_box.lap_prefix()!r}, ▶ {want}, map {want}")


def _settle_pick(win, lap_id: int) -> None:
    """A Laps-table pick, and the player reporting the seek it made (the lap's nudged start)."""
    _pick(win, [lap_id])
    _land(win, win.session.lap_window(lap_id)[0] + theme.LAP_SEEK_NUDGE_S)
    assert win.view.tab_bar.tabText(1) == f"Corners · L{lap_id + 1}"


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} MARK-JUMP TESTS PASSED")
