"""A recording's window is built in the place it will stay, and pays for no render nobody sees.

WHY. Every open builds a fresh `CentralView` on the UI thread, while the loading card waits. Two
costs in that build bought nothing:

  1. RE-STYLING. The app runs under one application-wide stylesheet, and Qt re-runs it over a
     subtree's already-styled widgets every time that subtree gets a new parent. The grid used to
     be assembled bottom-up (page -> stack -> panel -> column -> main splitter -> view), so the
     Stats page was re-styled five times and the whole view three: on the bundled hero6 sample,
     as this file opens it, 2,784-3,278 re-stylings of ~420 styled widgets (6.6-7.8 each), and
     the widget adds that cause them took 185 ms of a 342 ms build. Built top-down
     (`CentralView._build_grid`) it is 823-899 (2.0-2.2 each) and 42 ms.
  2. RENDERS THAT WERE ALWAYS REDONE. The view's first `rebuild_derived_views` runs inside its
     constructor, renders the Coaching page and marks the hidden Stats page stale, so the render
     each of those pages did in its own constructor was thrown away unseen (Stats ~70 ms and
     Coaching ~30 ms on the demo recording). Stats now waits for its first show (or
     `view.stats_view`), Coaching renders once.

  3. WORK BUILT TO BE DROPPED (2026-12-13, measured on the demo recording, CPU): every pyqtgraph
     plot built its ViewBox right-click menu only for `setMenuEnabled(False)` to drop it (1.3 ms a
     plot; `widgets.NO_PLOT_MENU`); the Laps table rendered in its constructor and again in the
     first rebuild (~11 ms); the map's corner labels were laid out twice; the Stats page was
     re-styled whole when `addWidget` moved it into its stack (13.6 ms), and is now built there.

Counted, not timed: a timing under a loaded suite flakes, a count does not. The figures in (1)
were counted by a census that lost track of widgets and so drifted with the heap (`_Census`);
counted right, today's build re-styles 837 times over 730 styled widgets, 1.15 each.

THE LIMIT, 1.3 (`_RESTYLE_LIMIT`, both counting tests). Measured 2026-12-17 on the held-wrapper
census, each defect planted alone in `CentralView`; the clean build is 837/730 = 1.147 in every
run, loaded or not:

    the whole built grid moved into the view once more    1,941/734  2.64   fails
    the lap stack's subtree given a style sheet             1,323/730  1.81   fails
    the Stats page built unparented, moved into its stack   1,193/730  1.63   fails
    the Laps table given a style sheet three times          1,035/730  1.42   fails
    the Laps table given a style sheet once                   877/730  1.20   passes

1.3 sits 13 % over the clean build, and fails every planted defect but the last: one re-styling
of one ~40-widget table is under the step this count can see. The earlier limits (3.0 and 1.5)
let the first and the fourth through.

Run: python tests/test_a_window_is_styled_once.py   (~4 s)
"""
import ast
import os
import sys
import time

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from _samples import require_file  # noqa: E402

HERO6 = require_file("samples/hero6.mp4")

from PySide6.QtCore import QEvent, QObject  # noqa: E402
from PySide6.QtWidgets import QApplication, QMessageBox  # noqa: E402

from studio import theme  # noqa: E402

_APP = QApplication.instance() or QApplication([])
theme.apply_theme(_APP)

from pyqtgraph.graphicsItems.ViewBox.ViewBoxMenu import ViewBoxMenu  # noqa: E402

from studio import central_view, coaching_panel, lap_table, map_view, stats_panel  # noqa: E402
from studio.app import StudioWindow  # noqa: E402

_STUDIO = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "studio")
# Re-stylings per styled widget the view build may cost: 1.147 measured, every planted defect but
# one table's single re-styling over it (the module docstring's table).
_RESTYLE_LIMIT = 1.3


class _Census(QObject):
    """While on: which widgets were styled (QEvent.Polish), and how many times a widget ALREADY
    styled was handed a StyleChange — Qt's re-styling of it.

    It HOLDS the wrapper of every widget it saw styled. A widget Qt builds in C++ (a scroll
    area's bars and viewport, a table's headers) reaches Python as a wrapper made for that one
    call and freed after it, and the next such wrapper often lands at the same address: keyed by
    a bare `id()`, the census merged hundreds of widgets into one, and counted a StyleChange as a
    re-styling whenever its passing wrapper happened to reuse a remembered address. That count
    followed the heap, not the build (2026-12-17, the same tree: 473-572 re-stylings over
    397-404 "widgets" run alone, 490-800 beside one busy test process, so 1.17-2.00 each against
    the 1.5 below). A held wrapper is the one Qt hands back for that widget until it is
    destroyed, so its `id()` names that widget alone: 837 over 730, every run, loaded or not."""

    def __init__(self):
        super().__init__()
        self.on = False
        self.styled: dict[int, QObject] = {}
        self.restyled = 0

    def eventFilter(self, obj, event):  # noqa: N802 (Qt override)
        if self.on:
            if event.type() == QEvent.Polish:
                self.styled[id(obj)] = obj
            elif event.type() == QEvent.StyleChange and id(obj) in self.styled:
                self.restyled += 1
        return False


def _open_counted():
    """Open the sample in a real window; count the view build's styling and its page renders."""
    # Put back in the finally below: a box patched for good answers every later file's
    # confirmations too when files share a process (tests/_bundle.py).
    boxes = {k: QMessageBox.__dict__[k] for k in ("critical", "warning", "information", "question")}
    for k in boxes:
        setattr(QMessageBox, k, staticmethod(lambda *a, **_kw: QMessageBox.Ok))
    census = _Census()
    calls = {"stats": 0, "coaching": 0, "laps": 0, "corners": 0, "plot_menus": 0}
    build = central_view.CentralView.__init__
    # (owner, name, key): each call of owner.name during the open is counted under calls[key]
    counted = ((stats_panel.StatsView, "refresh", "stats"),
               (coaching_panel.OpportunitiesPanel, "refresh", "coaching"),
               (lap_table.LapTable, "refresh", "laps"),
               (map_view.MapView, "set_corners", "corners"),
               # a pyqtgraph ViewBox's right-click menu, built by its constructor unless told not to
               (ViewBoxMenu, "__init__", "plot_menus"))
    real = {(owner, name): owner.__dict__[name] for owner, name, _key in counted}

    def counted_build(self, *a, **k):
        census.on = True
        try:
            build(self, *a, **k)
        finally:
            census.on = False

    def counter(fn, key):
        def wrapper(self, *a, **k):
            calls[key] += 1
            return fn(self, *a, **k)
        return wrapper

    _APP.installEventFilter(census)
    central_view.CentralView.__init__ = counted_build
    for owner, name, key in counted:
        setattr(owner, name, counter(real[(owner, name)], key))
    try:
        win = StudioWindow([HERO6])
        deadline = time.time() + 60
        while win.view is None and time.time() < deadline:
            _APP.processEvents()
        assert win.view is not None, "the sample did not load"
        built = dict(calls)
    finally:
        central_view.CentralView.__init__ = build
        for (owner, name), fn in real.items():
            setattr(owner, name, fn)
        _APP.removeEventFilter(census)
        for k, v in boxes.items():
            setattr(QMessageBox, k, v)
    return win, census, built


def _close(win):
    win.close()
    win.deleteLater()
    _APP.processEvents()


def test_the_view_does_not_restyle_what_it_already_styled():
    """Each styled widget is re-styled at most 1.3 times on its way into the grid (1.15 today;
    the built grid moved into the view once more, 2.64 — which the 3.0 this used to allow let
    through; 6.6-7.8 by the earlier census when the grid was assembled bottom-up)."""
    win, census, _built = _open_counted()
    try:
        assert census.styled, "the census saw no widget styled: is the event filter installed?"
        per = census.restyled / len(census.styled)
        assert per <= _RESTYLE_LIMIT, (
            f"the view build re-styled {census.restyled} times over {len(census.styled)} styled "
            f"widgets ({per:.2f} each): a styled subtree is being moved into the grid after it was "
            f"built — mount its container first (CentralView._build_grid)")
    finally:
        _close(win)
    print("test_the_view_does_not_restyle_what_it_already_styled OK")


def test_no_page_renders_what_the_first_rebuild_redoes():
    """At open the hidden Stats page owes its render (paid on show, or by `view.stats_view`) and the
    Coaching page renders exactly once."""
    win, _census, built = _open_counted()
    try:
        assert built["stats"] == 0, f"the Stats page rendered {built['stats']}x while unseen"
        assert built["coaching"] == 1, f"the Coaching page rendered {built['coaching']}x at open"
        stats = win.view.__dict__["_stats"]
        assert stats._stale, "the unseen Stats page must owe its render, or nothing pays it"
        # The accessor pays the debt before handing the page over.
        assert win.view.stats_view is stats and not stats._stale
    finally:
        _close(win)
    print("test_no_page_renders_what_the_first_rebuild_redoes OK")


def test_nothing_at_open_is_built_twice_or_built_to_be_dropped():
    """(3) The Laps table renders once and the map's corner labels are laid out once at open; no
    plot builds a right-click menu, and every plot still offers none (the state the dropped menu
    left); the Stats page is not re-styled on its way into its stack."""
    win, census, built = _open_counted()
    try:
        assert built["laps"] == 1, f"the Laps table rendered {built['laps']}x at open"
        assert built["corners"] == 1, f"the map's corner labels were laid out {built['corners']}x"
        assert built["plot_menus"] == 0, (
            f"{built['plot_menus']} pyqtgraph ViewBox menus were built at open, for plots that "
            f"switch their menus off: build them with **widgets.NO_PLOT_MENU")
        import pyqtgraph as pg
        plots = [w.getPlotItem() for w in win.findChildren(pg.PlotWidget)]
        plots += [item for glw in win.findChildren(pg.GraphicsLayoutWidget)
                  for item in glw.ci.items if isinstance(item, pg.PlotItem)]
        assert len(plots) >= 6, f"found {len(plots)} plots: is the census looking at the window?"
        for plot in plots:
            vb = plot.getViewBox()
            # a right-click on any of them opens nothing, as when the menu was built and dropped
            assert vb.menu is None and not vb.menuEnabled() and not plot.menuEnabled(), plot
            assert vb.getContextMenus(None) == [] and plot.getContextMenus(None) is None, plot
        # The Stats page is ~360 of the 730 styled widgets. Built inside its stack the build
        # re-styles 837 times, 1.15 per styled widget; moved into it after it was built
        # (`parent=None`), 1,193, 1.63 (2026-12-17, the held-wrapper census; the same every run;
        # the limit's other planted defects: the module docstring).
        per = census.restyled / len(census.styled)
        assert per <= _RESTYLE_LIMIT, (
            f"the view build re-styled {census.restyled} times over {len(census.styled)} styled "
            f"widgets ({per:.2f} each): is the Stats page moved into its stack after it was "
            f"built? Construct it there (CentralView._construct_panels)")
    finally:
        _close(win)
    print("test_nothing_at_open_is_built_twice_or_built_to_be_dropped OK")


def test_every_plot_in_the_app_is_built_without_its_menu():
    """(3), statically: every `PlotWidget(...)` / `addPlot(...)` in studio/, and every PlotWidget
    subclass's `super().__init__(...)`, passes `**NO_PLOT_MENU` — so a plot added later, on a page
    the open never builds (the Library's PB chart), cannot quietly bring the menu back."""
    missing, found = [], 0
    for fn in sorted(os.listdir(_STUDIO)):
        if not fn.endswith(".py"):
            continue
        tree = ast.parse(open(os.path.join(_STUDIO, fn), encoding="utf-8").read(), fn)
        builds = [n for n in ast.walk(tree) if isinstance(n, ast.Call)
                  and getattr(n.func, "attr", getattr(n.func, "id", "")) in ("PlotWidget", "addPlot")]
        for cls in ast.walk(tree):
            if isinstance(cls, ast.ClassDef) and any(
                    getattr(b, "attr", getattr(b, "id", "")) == "PlotWidget" for b in cls.bases):
                builds += [n for n in ast.walk(cls) if isinstance(n, ast.Call)
                           and getattr(n.func, "attr", "") == "__init__"
                           and isinstance(n.func.value, ast.Call)
                           and getattr(n.func.value.func, "id", "") == "super"]
        found += len(builds)
        for call in builds:
            if not any(k.arg is None and getattr(k.value, "id", "") == "NO_PLOT_MENU"
                       for k in call.keywords):
                missing.append(f"{fn}:{call.lineno}")
    # map 1, charts 2, Stats 3 (sparkline, friction circle, the band charts' class), Library 1
    assert found >= 7, f"found {found} plot constructions: is the scan reading studio/?"
    assert not missing, f"plots built with their ViewBox menu (pass **NO_PLOT_MENU): {missing}"
    print("test_every_plot_in_the_app_is_built_without_its_menu OK")


if __name__ == "__main__":
    test_the_view_does_not_restyle_what_it_already_styled()
    test_no_page_renders_what_the_first_rebuild_redoes()
    test_nothing_at_open_is_built_twice_or_built_to_be_dropped()
    test_every_plot_in_the_app_is_built_without_its_menu()
    print("ALL OK")
