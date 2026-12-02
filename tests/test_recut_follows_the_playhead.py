"""After a re-cut, every lap-relative surface is re-read at the playhead's own instant (wave 43, "one
playhead, every surface").

WHY. A start-line drag, an Undo of one, a sector edit or a reference change re-segments the
session, but the video does not move, so the ~30 Hz tick — which acts only when the playhead moved
(`latest_t != applied_t`) — never re-applied it. Everything the tick drives kept what it had
derived under the OLD cut. Measured through the real handlers on the two-chapter synthetic: lap 4
picked and paused 80 % into it, the start line translated about half a lap so the playhead is now
in lap 5. The charts and the Corners tab showed the new laps, while the hero still read "lap 4 ·
Δideal +0.52 s" (lap 5 at that instant reads +0.15 s) and the Laps table's ▶ mark and the map's
current-lap highlight stayed on lap 4 — until the video next moved. ⌘Z put them in the same state
the other way round.

Pinned here, on the real StudioWindow (offscreen, jailed, the stand-in player; one window):
  1. after a start-line drag that renumbers the playhead's lap, the hero names that lap with ITS
     Δ, the Laps table's ▶ row and the map highlight are on it, and the marker has not moved;
  2. the charts, the Corners tab and the readout strip agree with each other: the cursor is shown
     exactly when the playhead's lap is drawn, and then the strip is about that lap;
  3. ⌘Z puts every one of those back on the old lap at once.

WHICH laps the charts draw after a start-line drag is DECISIONS §41 (a) (the two fastest) and is
not asserted here beyond their agreeing with each other.

Run: python tests/test_recut_follows_the_playhead.py   (~12 s)
"""
import os
import re
import sys

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from test_change_of_mind import _pick, _session_window  # noqa: E402
from test_debrief_landing import _settle  # noqa: E402


def _land(win, t: float) -> None:
    """The player reporting the playhead at `t` (the stand-in player reports nothing itself): the
    same `positionChanged` path a decoder takes, applied by the window's own tick."""
    win.view._on_position(t)
    _settle(0.25)


def _hero_lap(win) -> int | None:
    m = re.match(r"lap (\d+)", win.view.diff_box.lap_prefix())
    return int(m.group(1)) if m else None


def _table_current_lap(win) -> int | None:
    """The 1-based lap of the Laps-table row painted with the ▶ current-lap prefix."""
    from studio.lap_table import CURRENT_PREFIX
    tv = win.view.table.table
    rows = [tv.item(r, 0).text() for r in range(tv.rowCount()) if tv.item(r, 0) is not None]
    marked = [t for t in rows if t.startswith(CURRENT_PREFIX)]
    assert len(marked) <= 1, marked
    return int(re.search(r"\d+", marked[0]).group(0)) if marked else None


def _map_highlight_is(win, lap_id: int) -> bool:
    """The map's current-lap highlight draws `lap_id`'s own trace (its first painted point)."""
    items = win.view.map._current_overlay._items
    segs = list(win.session.lap_trace_segments(lap_id))
    if not items or not segs:
        return False
    xs, ys = items[0].getData()
    return abs(xs[0] - segs[0].xs[0]) < 1e-6 and abs(ys[0] - segs[0].ys[0]) < 1e-6


def _marker_at(win, t: float) -> float:
    from studio.timeline import trace_point_at
    s = win.session
    p = win.view.map.marker.pos()
    q = trace_point_at(s.tt, s.tx, s.ty, t)
    return ((p.x() - q[0]) ** 2 + (p.y() - q[1]) ** 2) ** 0.5


def _charts_agree(win, playhead_lap: int) -> str:
    """The chart group's own consistency: the Corners tab names the charts' primary lap; the cursor
    is shown iff the playhead's lap is drawn; the strip is about that lap when it is."""
    v = win.view
    drawn = v.plots.selected_lap_ids()
    assert drawn, "no lap on the charts"
    tab = v.tab_bar.tabText(1)
    assert tab == f"Corners · L{drawn[0] + 1}", (tab, drawn)
    shown = v.plots.cur_speed.isVisible()
    strip = v.plots.window_label.text()
    if playhead_lap in drawn:
        assert shown, f"cursor hidden with the playhead's lap {playhead_lap + 1} drawn {drawn}"
        assert strip.startswith(f"lap {playhead_lap + 1} "), strip
    else:
        assert not shown, f"cursor shown with lap {playhead_lap + 1} not drawn {drawn}"
    return f"{tab}, strip {strip[:7]!r}, cursor {'shown' if shown else 'hidden'}"


def _surfaces(win, t: float, lap_id: int) -> None:
    s, v = win.session, win.view
    assert _hero_lap(win) == lap_id + 1, \
        f"hero says {v.diff_box.lap_prefix()!r} with the playhead in lap {lap_id + 1}"
    d = s.delta_to_ideal_at(lap_id, t)
    assert f"{abs(d):.2f}" in v.diff_box.text(), (d, v.diff_box.text())
    assert _table_current_lap(win) == lap_id + 1, \
        f"Laps-table ▶ on lap {_table_current_lap(win)}, playhead in lap {lap_id + 1}"
    assert _map_highlight_is(win, lap_id), \
        f"map highlight is not lap {lap_id + 1}'s trace"
    assert _marker_at(win, t) < 0.5, f"marker {_marker_at(win, t):.2f} m off the playhead"


def test_a_start_line_recut_and_its_undo_re_read_every_surface_at_the_playhead():
    from studio.session import Seg
    with _session_window() as win:
        s, v = win.session, win.view
        old = s.valid_lap_ids()[3]                  # "lap 4"
        _pick(win, [old])
        w = s.lap_window(old)
        t = w[0] + 0.3 * (w[1] - w[0])
        _land(win, t)
        _surfaces(win, t, old)

        # Put the start line across the trace half a lap on (same length, square to the trace):
        # every lap boundary moves about half a lap, and the playhead's lap is renumbered.
        first = s.lap_window(s.valid_lap_ids()[0])
        i = s.index_at_time(first[0] + 0.5 * (first[1] - first[0]))
        cx, cy = float(s.tx[i]), float(s.ty[i])
        ux, uy = float(s.tx[i + 1] - s.tx[i - 1]), float(s.ty[i + 1] - s.ty[i - 1])
        norm = (ux * ux + uy * uy) ** 0.5
        seg = v.map._start.seg()
        half = 0.5 * ((seg.x2 - seg.x1) ** 2 + (seg.y2 - seg.y1) ** 2) ** 0.5
        nx, ny = -uy / norm * half, ux / norm * half
        v.map._rebuild(Seg(cx - nx, cy - ny, cx + nx, cy + ny), [])
        v.map._emit()
        _settle(0.6)
        new = s.lap_at_time(t)
        assert new is not None and new != old, \
            f"precondition: the re-cut must renumber the playhead's lap (was {old + 1}, now {new})"
        assert v._playback.applied_t == t, "the playhead moved on an edit"
        _surfaces(win, t, new)
        agree = _charts_agree(win, new)
        print(f"ok re-cut: playhead lap {old + 1} -> {new + 1}; hero "
              f"{v.diff_box.lap_prefix()}{v.diff_box.text().split('  ')[0]}, ▶ row, map on it; "
              f"{agree}")

        win._undo_timing()
        _settle(0.6)
        assert s.lap_at_time(t) == old
        _surfaces(win, t, old)
        agree = _charts_agree(win, old)
        print(f"ok undo: back on lap {old + 1} on every surface at once; {agree}")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} RE-CUT TESTS PASSED")
