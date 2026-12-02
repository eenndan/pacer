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

A start-line drag WITHOUT renumbering did the other half: lap 6 picked, paused mid lap 6, a 6 m
drag re-selected the two fastest laps (DECISIONS §41 (a)), so the charts, the Corners tab and the
readout strip went to lap 13 with the cursor hidden while the video, the hero and the ▶ row stayed
in lap 6 — until the first play or seek re-followed. Wave 43 amends §41 (a)'s VISIBLE outcome: the
selection step still picks the two fastest, and in the same pass the surfaces that follow the
playhead follow it into its lap, as that first play or seek did.

Pinned here, on the real StudioWindow (offscreen, jailed, the stand-in player; one window):
  1. a ~6 m start-line drag with the playhead paused mid lap 6: every surface on lap 6 — the
     charts' first lap with the cursor at the playhead, "Corners · L6", the strip, the hero, the
     ▶ row, the map highlight and marker — and ⌘Z: the same;
  2. a drag that renumbers the playhead's lap: every one of them on the NEW lap number, and ⌘Z
     puts them all back on the old one at once;
  3. the playhead in the out-lap: the hold presentation, as on main — the two fastest laps drawn,
     cursor hidden, the Corners tab and strip naming the faster, no ▶ row, no lap on the hero.

Run: python tests/test_recut_follows_the_playhead.py   (~15 s)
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


def _charts_follow(win, lap_id: int) -> str:
    """The surfaces that follow the playhead are on `lap_id`: the charts draw it first with the
    cursor shown, the Corners tab and the readout strip name it, the Laps table selects it."""
    v = win.view
    want = lap_id + 1
    drawn = v.plots.selected_lap_ids()
    assert drawn[:1] == [lap_id], f"charts draw {[i + 1 for i in drawn]}, playhead in lap {want}"
    assert v.plots.cur_speed.isVisible(), "chart cursor hidden"
    assert v.tab_bar.tabText(1) == f"Corners · L{want}", v.tab_bar.tabText(1)
    strip = v.plots.window_label.text()
    assert strip.startswith(f"lap {want} "), strip
    assert lap_id in v.table.selected_lap_ids(), v.table.selected_lap_ids()
    return f"charts {[i + 1 for i in drawn]}, {v.tab_bar.tabText(1)}, strip {strip[:7]!r}"


def _shift_start_line(win, metres: float) -> None:
    """Both endpoints of the start line moved `metres` along the trace's direction there (one
    drop: a re-time that moves every lap boundary a little and renumbers none)."""
    from studio.session import Seg
    s, m = win.session, win.view.map
    i = s.index_at_time(s.lap_window(s.valid_lap_ids()[0])[0])
    ux, uy = float(s.tx[i + 1] - s.tx[i - 1]), float(s.ty[i + 1] - s.ty[i - 1])
    n = (ux * ux + uy * uy) ** 0.5
    dx, dy = metres * ux / n, metres * uy / n
    seg = m._start.seg()
    m._rebuild(Seg(seg.x1 + dx, seg.y1 + dy, seg.x2 + dx, seg.y2 + dy), [])
    m._emit()
    _settle(0.6)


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

        # 1. ~6 m, no renumbering, playhead paused mid lap 6 (lap 6 picked).
        six = s.valid_lap_ids()[5]
        _pick(win, [six])
        w = s.lap_window(six)
        t = 0.5 * (w[0] + w[1])
        _land(win, t)
        _shift_start_line(win, 6.0)
        assert s.lap_at_time(t) == six and len(s.valid_lap_ids()) == 14, "precondition"
        _surfaces(win, t, six)
        got = _charts_follow(win, six)
        print(f"ok 6 m drag, paused mid lap 6: every surface on lap 6; {got}")
        win._undo_timing()
        _settle(0.6)
        _surfaces(win, t, six)
        got = _charts_follow(win, six)
        print(f"ok ⌘Z: every surface on lap 6; {got}")

        # 2. A re-cut that renumbers the playhead's lap, and its undo.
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
        got = _charts_follow(win, new)
        print(f"ok re-cut: playhead lap {old + 1} -> {new + 1}; hero "
              f"{v.diff_box.lap_prefix()}{v.diff_box.text().split('  ')[0]}, ▶ row, map; {got}")
        win._undo_timing()
        _settle(0.6)
        assert s.lap_at_time(t) == old
        _surfaces(win, t, old)
        got = _charts_follow(win, old)
        print(f"ok undo: back on lap {old + 1} on every surface at once; {got}")

        # 3. The playhead in the out-lap: the hold presentation, as on main.
        _pick(win, [six])
        out = s.lap_window(s.valid_lap_ids()[0])[0] - 8.0
        _land(win, out)
        assert s.lap_at_time(out) is None
        _shift_start_line(win, 6.0)
        rows = sorted(s.lap_rows(), key=lambda r: r["time"])
        fastest = [r["idx"] for r in rows[:2]]
        drawn = v.plots.selected_lap_ids()
        assert drawn == fastest, (drawn, fastest)
        assert not v.plots.cur_speed.isVisible()
        assert v.tab_bar.tabText(1) == f"Corners · L{fastest[0] + 1}", v.tab_bar.tabText(1)
        assert v.plots.window_label.text().startswith(f"lap {fastest[0] + 1} ")
        assert _table_current_lap(win) is None and _hero_lap(win) is None
        print(f"ok out-lap: hold — charts {[i + 1 for i in drawn]}, cursor hidden, "
              f"{v.tab_bar.tabText(1)}, no ▶ row, hero {v.diff_box.text().split('  ')[0]!r}")
        win._undo_timing()
        _settle(0.6)


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} RE-CUT TESTS PASSED")
