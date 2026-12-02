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

Run: python tests/test_mark_jump_follows_the_playhead.py   (~10 s)
"""
import os
import sys

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from test_change_of_mind import _pick, _session_window  # noqa: E402
from test_recut_follows_the_playhead import _hero_lap, _land, _table_current_lap  # noqa: E402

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
