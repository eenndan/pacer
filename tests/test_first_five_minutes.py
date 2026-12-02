"""What a stranger reads in the first five minutes is whole on screen, not cut by a plot's edge.

Wave 37 walked the journey a visitor takes (`pixi run studio -- --demo`: the debrief, Esc to the
grid, each lap-panel tab, a lap picked, the chart and map hovered, play, compare, Lap race, the
g-meter, the Library, the export dialog, the help cards) in the real window at 1280x800 and
1440x900, plus one recording of another circuit shape, and read every picture. Two pieces of text
the app puts INSIDE a plot were cut by that plot's edge, because each hung on one fixed side of
the point it labels:

  * the Δ chart's hover readout ("lap 4  Δ +0.549 s / @ 600 m"), the one number the chart offers
    under the mouse, sat above and right of the hovered sample. A lap's Δ climbs to the top of its
    own autoranged plot and holds there, so over most of a slow lap the view box clipped the label:
    the Δ line was gone and half of "@ 600 m" was left; past ~800 m it also ran off the right edge
    (`PlotsView._keep_hover_label_inside` now flips it below and/or left only when it must);
  * on a track Pacer does not know, the map's one instruction ("drag to set start/finish / lap
    timing provisional") hung under the auto-fitted start line. MAP-05 slid it sideways to stay in;
    on a circuit whose start line sits on the map's bottom straight its lower half was still cut
    (`MapView._clamp_provisional_label` now also puts it above the line when below does not fit).

Pinned on the real window, jailed, one window per test, each closed: a synthetic of the demo (its
circuit, 14 laps and planted habit) with a slower lap picked and the hover driven through the
scene's own `sigMouseMoved` (what a mouse move emits) at the Δ curve's highest, last and first
samples; and a 4-lap mirrored synthetic circuit at an unknown place. At 1280x800 and 1440x900 each
label is shown and lies wholly inside its plot's view box.

Run: QT_QPA_PLATFORM=offscreen python tests/test_first_five_minutes.py
"""
import datetime as dt
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")

import numpy as np  # noqa: E402
from PySide6.QtCore import QPointF  # noqa: E402
from test_debrief_landing import _fresh_app_support, _open, _settle  # noqa: E402

SIZES = ((1280, 800), (1440, 900))
PICKED_ROW = 3          # lap 4 of the demo: +0.54 s on the best, a Δ that climbs and holds


def _generate(folder: str, name: str, number: int, hour: int, **kw) -> str:
    """One synthetic recording under its own recording number and start clock (two on default
    settings would share a fingerprint)."""
    from studio.dev import synth_gopro as sg
    keep = (sg.RECORDING_NUMBER, sg.START_UTC)
    try:
        sg.RECORDING_NUMBER, sg.START_UTC = number, dt.datetime(2026, 6, 4, hour, 0, tzinfo=dt.UTC)
        return sg.generate(os.path.join(folder, name), chapters=1, **kw).paths[0]
    finally:
        sg.RECORDING_NUMBER, sg.START_UTC = keep


def _window(path: str):
    """The real window on `path`, the first open's debrief left for the grid."""
    from studio.app import StudioWindow
    win = StudioWindow([])
    win.resize(*SIZES[0])
    win.show()
    _open(win, path)
    if win.view._maximized_panel is not None:
        win._escape_out()
        _settle(0.3)
    return win


def _close(win) -> None:
    win.close()
    win.deleteLater()
    _settle(0.2)


def _outside(vb, label) -> list:
    """How far `label` reaches past each edge of the view box `vb`, in scene px."""
    box, lab = vb.sceneBoundingRect(), label.sceneBoundingRect()
    over = {"top": box.top() - lab.top(), "bottom": lab.bottom() - box.bottom(),
            "left": box.left() - lab.left(), "right": lab.right() - box.right()}
    return [(edge, round(px, 1)) for edge, px in over.items() if px > 0.5]


def _no_sidecars(test):
    """Run `test` with the sidecar writer stubbed: nothing is written beside the recordings."""
    def run():
        from studio import sidecar
        saved = sidecar.save
        sidecar.save = lambda *a, **k: None
        try:
            test()
        finally:
            sidecar.save = saved
    run.__name__ = test.__name__
    return run


@_no_sidecars
def test_the_delta_hover_readout_stays_inside_its_chart():
    from studio._signal import lap_label
    from studio.dev import make_demo as md
    failures, seen = [], []
    with tempfile.TemporaryDirectory(prefix="first_five_") as folder, _fresh_app_support():
        path = _generate(folder, "demo", 9711, 9, seed=md.DEMO_SEED, laps=md.DEMO_LAPS,
                         origin=md.DEMO_ORIGIN, habit=md.DEMO_HABIT)
        win = _window(path)
        try:
            win.view.select_lap_tab(0)
            win.view.table.table.selectRow(PICKED_ROW)
            _settle(0.3)
            plots = win.view.plots
            vb = plots.p_delta.getViewBox()
            for size in SIZES:
                win.resize(*size)
                _settle(0.3)
                lid, xs, ys = plots._delta_curves[0]
                for name, j in (("highest", int(np.argmax(ys))), ("last", len(xs) - 1),
                                ("first", 0)):
                    where = (f"{size[0]}x{size[1]} lap {lap_label(lid)} {name} sample "
                             f"({xs[j]:.0f}, {ys[j]:+.3f})")
                    plots.p_delta.scene().sigMouseMoved.emit(
                        vb.mapViewToScene(QPointF(float(xs[j]), float(ys[j]))))
                    _settle(0.05)
                    seen.append(where)
                    if not plots.hover_label.isVisible():
                        failures.append((where, "no readout"))
                        continue
                    failures += [(where, "past the " + edge, px)
                                 for edge, px in _outside(vb, plots.hover_label)]
        finally:
            _close(win)
    assert not failures, "\n".join(map(str, failures))
    assert len(seen) == 3 * len(SIZES), seen
    print(f"ok: the Δ hover readout is whole inside its chart at {len(seen)} hovers")


@_no_sidecars
def test_the_start_line_cue_stays_inside_the_map():
    failures, seen = [], []
    with tempfile.TemporaryDirectory(prefix="first_five_") as folder, _fresh_app_support():
        path = _generate(folder, "mirror", 9712, 13, seed=7, laps=4, mirror=True)
        win = _window(path)
        try:
            mv = win.view.map
            for size in SIZES:
                win.resize(*size)
                _settle(0.3)
                where = f"{size[0]}x{size[1]}"
                label = mv._provisional_label
                seen.append(where)
                if label is None or not label.isVisible():
                    failures.append((where, "no start-line cue on an unknown track"))
                    continue
                failures += [(where, "past the " + edge, px)
                             for edge, px in _outside(mv.plot.getViewBox(), label)]
        finally:
            _close(win)
    assert not failures, "\n".join(map(str, failures))
    assert len(seen) == len(SIZES), seen
    print(f"ok: the start-line cue is whole inside the map at {', '.join(seen)}")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} FIRST-FIVE-MINUTES TESTS PASSED")
