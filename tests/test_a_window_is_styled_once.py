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

Counted, not timed: a timing under a loaded suite flakes, a count does not.

Run: python tests/test_a_window_is_styled_once.py   (~3 s)
"""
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

from studio import central_view, coaching_panel, stats_panel  # noqa: E402
from studio.app import StudioWindow  # noqa: E402


class _Census(QObject):
    """While on: which widgets were styled (QEvent.Polish), and how many times a widget ALREADY
    styled was handed a StyleChange — Qt's re-styling of it."""

    def __init__(self):
        super().__init__()
        self.on = False
        self.styled: set[int] = set()
        self.restyled = 0

    def eventFilter(self, obj, event):  # noqa: N802 (Qt override)
        if self.on:
            if event.type() == QEvent.Polish:
                self.styled.add(id(obj))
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
    calls = {"stats": 0, "coaching": 0}
    build = central_view.CentralView.__init__
    stats_refresh = stats_panel.StatsView.refresh
    coaching_refresh = coaching_panel.OpportunitiesPanel.refresh

    def counted_build(self, *a, **k):
        census.on = True
        try:
            build(self, *a, **k)
        finally:
            census.on = False

    def counted_stats(self, *a, **k):
        calls["stats"] += 1
        return stats_refresh(self, *a, **k)

    def counted_coaching(self, *a, **k):
        calls["coaching"] += 1
        return coaching_refresh(self, *a, **k)

    _APP.installEventFilter(census)
    central_view.CentralView.__init__ = counted_build
    stats_panel.StatsView.refresh = counted_stats
    coaching_panel.OpportunitiesPanel.refresh = counted_coaching
    try:
        win = StudioWindow([HERO6])
        deadline = time.time() + 60
        while win.view is None and time.time() < deadline:
            _APP.processEvents()
        assert win.view is not None, "the sample did not load"
        built = dict(calls)
    finally:
        central_view.CentralView.__init__ = build
        stats_panel.StatsView.refresh = stats_refresh
        coaching_panel.OpportunitiesPanel.refresh = coaching_refresh
        _APP.removeEventFilter(census)
        for k, v in boxes.items():
            setattr(QMessageBox, k, v)
    return win, census, built


def _close(win):
    win.close()
    win.deleteLater()
    _APP.processEvents()


def test_the_view_does_not_restyle_what_it_already_styled():
    """Each styled widget is re-styled at most three times on its way into the grid (2.0-2.2
    measured; 6.6-7.8 when the grid was assembled bottom-up)."""
    win, census, _built = _open_counted()
    try:
        assert census.styled, "the census saw no widget styled: is the event filter installed?"
        per = census.restyled / len(census.styled)
        assert per <= 3.0, (
            f"the view build re-styled {census.restyled} times over {len(census.styled)} styled "
            f"widgets ({per:.1f} each): a styled subtree is being moved into the grid after it was "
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


if __name__ == "__main__":
    test_the_view_does_not_restyle_what_it_already_styled()
    test_no_page_renders_what_the_first_rebuild_redoes()
    print("ALL OK")
