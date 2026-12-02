"""The map key stays pinned to the canvas's corner when the canvas changes height inside a panel
that does not (wave 43).

WHY. The speed legend under the map hides while the playhead is in no lap and comes back with
one, so the CANVAS grows and shrinks by its height (25 px) while the map panel keeps its size.
The key was re-placed only on the panel's resize. Measured on the real window over the
two-chapter synthetic: a groove click into the tail left the key 25 px above its corner (canvas
217 → 242 px, key top still 103), and a start-line move whose first handle drop leaves no lap
(the map re-fits on the taller canvas, key top 143) left the key 25 px OFF the bottom edge once
the second drop brought the laps and the legend back (canvas 232 px) — clipped at 1440×900.

Pinned here, on the real StudioWindow (offscreen, jailed, the stand-in player; one window), at
1440×900 and 1280×800: in the tail, back in a lap, and after the two-drop move through zero laps,
the key is wholly inside the canvas at its corner's normal offset.

Run: python tests/test_map_key_follows_the_canvas.py   (~12 s)
"""
import os
import sys

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from test_change_of_mind import _session_window  # noqa: E402
from test_debrief_landing import _settle  # noqa: E402
from test_recut_follows_the_playhead import _land  # noqa: E402


def _key_at_its_corner(win, where: str) -> str:
    from studio import map_render
    from studio.map_view import _CHROME_INSET
    m = win.view.map
    key, host = m._map_key, m.widget
    g = key.geometry()
    assert g.top() >= 0 and g.left() >= 0 and g.bottom() < host.height() \
        and g.right() < host.width(), \
        f"{where}: key {g.getRect()} not inside the {host.width()}x{host.height()} canvas"
    left, top, _r, _b = map_render.key_rect(getattr(m, "_key_corner", "bottom-left"),
                                            host.width(), host.height(), key.width(),
                                            key.height(), _CHROME_INSET)
    assert (g.left(), g.top()) == (int(left), int(top)), \
        f"{where}: key at {(g.left(), g.top())}, its corner is {(int(left), int(top))} " \
        f"on the {host.width()}x{host.height()} canvas"
    return f"{where}: key {g.getRect()} on {host.width()}x{host.height()}"


def _drop(win, x1, y1, x2, y2) -> None:
    """One handle's release: the map's start line put at (x1, y1)-(x2, y2) and emitted."""
    from studio.session import Seg
    win.view.map._rebuild(Seg(x1, y1, x2, y2), [])
    win.view.map._emit()
    _settle(0.6)


def test_the_map_key_stays_at_its_corner_as_the_canvas_changes_height():
    with _session_window() as win:
        s = win.session
        for size in ((1440, 900), (1280, 800)):
            win.resize(*size)
            _settle(0.5)
            ids = s.valid_lap_ids()
            mid = 0.5 * sum(s.lap_window(ids[3]))
            _land(win, mid)
            print("ok", _key_at_its_corner(win, f"{size} in lap 4"))
            _land(win, s.lap_window(ids[-1])[1] + 10.0)
            assert s.lap_at_time(win.view._playback.applied_t) is None
            print("ok", _key_at_its_corner(win, f"{size} in the tail"))
            _land(win, mid)
            print("ok", _key_at_its_corner(win, f"{size} back in lap 4"))

            # Endpoint 1 half a lap on leaves no complete lap; endpoint 2 following it restores
            # them (on the shifted line): the two drops of a translated start line.
            first = s.lap_window(ids[0])
            i0 = s.index_at_time(first[0])
            i1 = s.index_at_time(first[0] + 0.5 * (first[1] - first[0]))
            dx, dy = float(s.tx[i1] - s.tx[i0]), float(s.ty[i1] - s.ty[i0])
            seg = win.view.map._start.seg()
            _drop(win, seg.x1 + dx, seg.y1 + dy, seg.x2, seg.y2)
            assert not s.valid_lap_ids(), "precondition: the first drop leaves no complete lap"
            _drop(win, seg.x1 + dx, seg.y1 + dy, seg.x2 + dx, seg.y2 + dy)
            assert s.valid_lap_ids(), "precondition: the second drop brings laps back"
            print("ok", _key_at_its_corner(win, f"{size} after a two-drop move through zero laps"))
            win._undo_timing()     # the zero-lap drop pushed nothing: one undo is the whole move
            _settle(0.6)
            assert s.valid_lap_ids() == ids


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} MAP-KEY TESTS PASSED")
