"""Two small things wave 37's sweep of the demo found, each pinned where it is drawn (cool/grid-polish).

WHY.
  1. THE CHART HERO NAMES ITS LAP. The hero over the charts follows the lap under the playhead and,
     before the first move, reads that lap's whole-lap total, but nothing on it said which lap: with
     lap 4 picked and the playhead still in lap 13 it read "Δideal +0.30 s whole lap", lap 13's
     total, over a chart drawing lap 4, and the sweep read that as a wrong number. Only the status
     line under the chart named the lap. Now the hero leads with it in the status line's words
     ("lap 13 · Δideal +0.30 s"), painted as the hero's tags are, outside `text()` so every reader
     of the readout still reads the Δ first. Not while a corner compare's "since C4 entry" tag shows
     (the seam's caption under the videos names both laps there): with the lap, that line would be
     the widest the hero paints and would raise the charts column's floor past the toolbar's, which
     costs every window drag range. Pinned on the real CentralView over the two-lap synthetic: the
     lap at speed, at rest and absent, its pixels, and the header's widths at 1280x800 and 1440x900.
  2. THE DEMO'S EMPTY LIBRARY IS ONE STATE. ⌘L on the demo showed the empty card, then 74 px of
     three empty per-row lines, then the progression chart's own empty state with its axis: two
     empty states stacked. With no rows the lines and the chart are hidden and the card takes the
     room; over the demo the card's body leads with the debrief's own sentence about the demo
     saving nothing. A Library with rows is untouched (its grabs were compared byte for byte at one
     and three rows; here, every part of it is still shown).

The third item of that pull request — no frame of a sideways scrollbar on Stats right after a
resize — is asserted where the page's sideways range already is: tests/test_stats_no_sideways_scroll.py.

Run: QT_QPA_PLATFORM=offscreen python tests/test_grid_polish.py
"""
import os
import sys
import tempfile
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

os.environ["PACER_NO_MEDIA"] = "1"
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from _qtapp import themed_app  # noqa: E402

_APP = themed_app()

from test_central_view_realqt import _real_central_view  # noqa: E402

from studio import central_view as cv  # noqa: E402

SIZES = ((1280, 800), (1440, 900))


def _settle(n=8):
    for _ in range(n):
        _APP.processEvents()


def _view(size):
    view, session = _real_central_view()[:2]
    view.resize(*size)
    view.show()
    _settle()
    return view, session


def _close(view):
    view.hide()
    view.deleteLater()
    _settle(2)


# ================================================================ 1. the hero names its lap
def test_the_hero_names_the_lap_it_reads_at_speed_at_rest_and_not_in_a_corner_compare():
    view, s = _view(SIZES[0])
    try:
        hero = view.diff_box
        for lid in (0, 1):
            w0, w1 = s.lap_window(lid)
            view._hero_rest_t = None
            view._update_diff_box((w0 + w1) / 2, 42.0, lid)
            want = f"lap {lid + 1} · "
            assert hero.lap_prefix() == want, (lid, hero.lap_prefix(), hero.text())
            assert hero.text().startswith("Δ"), f"the readout's text must still lead with its Δ: " \
                                                f"{hero.text()!r}"
            # At rest: the lap's whole-lap total, and now whose it is.
            view._hero_rest_t = w0
            view._update_diff_box(w0, 42.0, lid)
            assert hero.text().endswith(cv.HERO_AT_REST_TAG), hero.text()
            assert hero.lap_prefix() == want, ("at rest", lid, hero.lap_prefix())
        view._hero_rest_t = None
        view._update_diff_box(0.0, None, None)
        assert hero.lap_prefix() == "", f"no lap, no name: {hero.lap_prefix()!r}"
        # A corner compare's readout names its datum in its tag, and the seam's caption names the
        # laps: no lap before it (the floor is not sized for one there).
        view._corner_readout = lambda _t: ("C1", 0.12, False, False)
        try:
            view._update_diff_box(sum(s.lap_window(1)) / 2, 42.0, 1)
            assert hero.text().endswith("since C1 entry"), hero.text()
            assert hero.lap_prefix() == "", hero.lap_prefix()
        finally:
            del view._corner_readout
    finally:
        _close(view)
    print("test_the_hero_names_the_lap_it_reads_at_speed_at_rest_and_not_in_a_corner_compare OK")


def test_the_lap_is_painted_before_the_delta_in_the_tags_colour():
    view, s = _view(SIZES[0])
    try:
        hero = view.diff_box
        lid = 1
        view._hero_rest_t = None
        view._update_diff_box(sum(s.lap_window(lid)) / 2, 42.0, lid)
        named = hero.grab().toImage()
        hero.set_lap_prefix("")
        bare = hero.grab().toImage()
        hero.set_lap_prefix(f"lap {lid + 1} · ")
        from PySide6.QtGui import QFontMetricsF
        lead = int(QFontMetricsF(hero._label_font).horizontalAdvance(hero.lap_prefix()))
        indent, _m = hero._text_inset()
        left = hero.contentsRect().left() + indent
        differs = sum(named.pixel(x, y) != bare.pixel(x, y)
                      for x in range(left, left + lead) for y in range(named.height()))
        assert differs > 20, f"nothing painted where the lap goes ({differs} px differ)"
    finally:
        _close(view)
    print("test_the_lap_is_painted_before_the_delta_in_the_tags_colour OK")


def test_the_named_hero_fits_its_box_and_costs_the_charts_column_nothing():
    """The floor is the widest line the hero paints, the lap included: a three-digit lap before
    "Δbest −88.88 s ▼     188 km/h" and every other template stays inside it, so the box never
    grows mid-session. And the charts header that holds it still needs no more than the toolbar
    under it, so the column's floor (the user's drag range) is the toolbar's, as before."""
    widest = cv.HERO_LAP_PREFIX.format(lap=cv.lap_label(cv._HERO_WIDEST_LAP_ID))
    for size in SIZES:
        view, _s = _view(size)
        try:
            hero = view.diff_box
            floor = hero.minimumWidth()
            shown, prefix = hero.text(), hero.lap_prefix()
            try:
                for text in cv._hero_templates():
                    hero.setText(text)
                    hero.set_lap_prefix(cv._hero_lap_prefix(cv._HERO_WIDEST_LAP_ID, text))
                    assert hero.sizeHint().width() <= floor, (size, text, hero.lap_prefix(),
                                                              hero.sizeHint().width(), floor)
                    if not cv._is_hero_tag(text.partition("     ")[2]) or \
                            text.endswith(cv.HERO_AT_REST_TAG):
                        assert hero.lap_prefix() == widest, (text, hero.lap_prefix())
            finally:
                hero.setText(shown)
                hero.set_lap_prefix(prefix)
            header = view._plots_header.minimumSizeHint().width()
            toolbar = view._plots_toolbar.minimumSizeHint().width()
            assert header <= toolbar, (
                f"{size}: the charts header needs {header} px with the lap in the hero, past the "
                f"toolbar's {toolbar}: the column's floor would rise")
            assert hero.geometry().right() < view._plots_max_btn.geometry().x(), (
                size, hero.geometry(), view._plots_max_btn.geometry())
            assert view._plots_label.isVisible(), size
        finally:
            _close(view)
    print("test_the_named_hero_fits_its_box_and_costs_the_charts_column_nothing OK")


# ================================================================ 2. the empty Library
_ROW_PARTS = ("_summary", "_record_line", "_compare_line", "_pb_title", "pb_plot")


def _dialog(entries, **kw):
    from studio import library
    from studio.library_dialog import LibraryDialog
    dlg = LibraryDialog({"version": library.VERSION, "entries": entries}, lambda _p: None, **kw)
    dlg.resize(880, 740)
    dlg.show()
    _settle()
    return dlg


def _shut(dlg):
    dlg.close()
    dlg.deleteLater()
    _settle(2)


def test_an_empty_library_is_one_state_and_says_why_over_the_demo():
    from studio.library_controller import DEMO_DEBRIEF_LINE
    drop = "Drop a GoPro .MP4 on the main window"
    for lead in (None, DEMO_DEBRIEF_LINE):
        dlg = _dialog([], empty_lead=lead)
        try:
            note = dlg._empty_note
            assert note.isVisible() and not dlg.table.isVisible()
            shown = [n for n in _ROW_PARTS if getattr(dlg, n).isVisible()]
            assert not shown, f"an empty Library still shows {shown} under its card"
            # Nothing between the card and the privacy line but the layout's own spacing.
            from PySide6.QtWidgets import QWidget
            below = min(w.geometry().top() for w in dlg.findChildren(QWidget)
                        if w.isVisible() and w.parentWidget() is dlg
                        and w.geometry().top() > note.geometry().bottom())
            gap = below - note.geometry().bottom() - 1
            assert gap <= dlg.layout().spacing(), f"{gap} px of nothing under the empty card"
            body = note.body.text()
            assert body.startswith(lead or drop) and drop in body, body
        finally:
            _shut(dlg)
    print("test_an_empty_library_is_one_state_and_says_why_over_the_demo OK")


def test_a_library_with_rows_keeps_every_part():
    with tempfile.TemporaryDirectory(prefix="grid_polish_rows_") as folder:
        rows = []
        for stem, date, best in (("GX010064", "2026-07-19", 47.076),
                                 ("GX010065", "2026-08-30", 46.912),
                                 ("GX010068", "2026-09-19", 46.808)):
            path = os.path.join(folder, f"{stem}.MP4")
            open(path, "a").close()      # present footage: a missing row is disabled
            rows.append({"fingerprint": stem, "stem": stem, "track": "Sandown Park", "date": date,
                         "lap_count": 37, "best": best, "theoretical": best - 0.4,
                         "verified": True, "degraded": False, "dropout": False, "paths": [path]})
        for n in (1, 3):
            dlg = _dialog(rows[:n])
            try:
                assert dlg.table.isVisible() and not dlg._empty_note.isVisible()
                hidden = [p for p in _ROW_PARTS if not getattr(dlg, p).isVisible()]
                assert not hidden, f"{n} rows: {hidden} hidden"
            finally:
                _shut(dlg)
    print("test_a_library_with_rows_keeps_every_part OK")


def test_the_window_hands_the_demo_s_sentence_to_the_library():
    """⌘L's own path: the Library opened over the demo is told why it is empty."""
    from PySide6.QtWidgets import QMessageBox
    from test_debrief_landing import _fresh_app_support

    from studio.app import StudioWindow
    from studio.dev import make_demo as md
    from studio.library_controller import DEMO_DEBRIEF_LINE
    from studio.library_dialog import LibraryDialog
    for k in ("critical", "warning", "information"):
        setattr(QMessageBox, k, staticmethod(lambda *a, **_kw: QMessageBox.Ok))
    seen = {}
    saved_exec, saved_env = LibraryDialog.exec, os.environ.get("PACER_DEMO_MP4")
    LibraryDialog.exec = lambda self: seen.update(body=self._empty_note.body.text(),
                                                  chart=not self.pb_plot.isHidden()) or 0
    try:
        with tempfile.TemporaryDirectory(prefix="grid_polish_") as folder, _fresh_app_support():
            demo = os.path.join(folder, "GX019000.MP4")
            md.make(demo, render=False)
            os.environ["PACER_DEMO_MP4"] = demo
            win = StudioWindow([demo])
            loaded = {"v": win.view is not None}
            conn = win.loadFinished.connect(lambda: loaded.__setitem__("v", True))
            deadline = time.time() + 120
            while not loaded["v"] and time.time() < deadline:
                _APP.processEvents()
            win.loadFinished.disconnect(conn)
            assert win.view is not None, "the demo did not load"
            win.resize(*SIZES[0])
            win.show()
            _settle()
            try:
                win.library_ctl.open_library()
            finally:
                win.close()
                win.deleteLater()
                _settle(4)
    finally:
        LibraryDialog.exec = saved_exec
        if saved_env is None:
            os.environ.pop("PACER_DEMO_MP4", None)
        else:
            os.environ["PACER_DEMO_MP4"] = saved_env
    assert seen.get("body", "").startswith(DEMO_DEBRIEF_LINE), seen
    assert seen["chart"] is False, seen
    print("test_the_window_hands_the_demo_s_sentence_to_the_library OK")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} GRID POLISH TESTS PASSED")
