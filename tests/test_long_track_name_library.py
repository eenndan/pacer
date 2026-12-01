"""A long track name never takes the Library's search box away, nor sets the dialog's width.

A track is named by the user: File ▸ Save as track… asks for a name and offers the recording's file
name, so a track called "Sunday practice — heat 3 (wet, new tyres) GX010123 copy 2.MP4" is one
Return away. On 0.36.0 the Library dialog let that name lay out its filter row. The track filter is
a QComboBox, which sizes itself to its LONGEST item, and the search box beside it took what was
left: at the dialog's default 740 px an 80-character name left the search box 27 px (a
120-character one 19 px, the placeholder cut to "S…"), and a 120-character name also widened the
dialog to 974 px, through the chart's one-line title "Best lap by session — <track> (…)".

Now the filter is capped (`library_dialog.TRACK_FILTER_MAX_PX`), its shown pick is elided with the
full name on its hover, and the chart title wraps. A list of names up to 36 characters is laid out
exactly as before (the cap is above their width), which is the demo's case.

Real dialogs, offscreen, on synthetic library rows over empty files in a temp folder; the stores
are jailed. Run: QT_QPA_PLATFORM=offscreen python tests/test_long_track_name_library.py
"""
import os
import sys
import tempfile

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from _qtapp import themed_app  # noqa: E402

_APP = themed_app()

from PySide6.QtWidgets import QComboBox  # noqa: E402

from studio import library  # noqa: E402
from studio.dev import _jail  # noqa: E402

_jail.divert_app_support("long-track-name-")
from studio import library_dialog as ld  # noqa: E402

_FOLDER = tempfile.mkdtemp(prefix="long-track-name-")
SHORT = "Synthetic demo circuit"
N36 = "Ünterwald Karting Club — long layout"
N80 = "Ünterwald Karting Club — long layout, reverse direction (2026 club championship)"
N120 = ("Ünterwald Karting Club — long layout, reverse direction with the chicane (2026 club "
        "championship, round 4, wet practice)")
FILE_NAME = "Sunday practice — heat 3 (wet, new tyres) GX010123 copy 2 – Ünterwald.MP4"


def _index(*tracks):
    rows = []
    for i, track in enumerate(tracks):
        path = os.path.join(_FOLDER, f"GX01{9100 + i}.MP4")
        open(path, "a").close()
        rows.append({"fingerprint": f"GX{9100 + i}", "stem": f"GX01{9100 + i}", "track": track,
                     "date": f"2026-06-{i + 1:02d}", "lap_count": 14, "best": 44.95,
                     "theoretical": 44.65, "verified": True, "degraded": False, "dropout": False,
                     "paths": [path]})
    return {"version": library.VERSION, "entries": rows}


def _settle():
    for _ in range(10):
        _APP.processEvents()


def _shown(*tracks):
    dlg = ld.LibraryDialog(_index(*tracks), lambda _paths: None)
    dlg.show()
    _settle()
    return dlg


def _close(dlg):
    dlg.close()
    dlg.deleteLater()
    _settle()


def test_a_long_track_name_leaves_the_search_box_its_room():
    """The search box keeps room for its own placeholder whatever the user named a track, and the
    dialog opens at the width it opens at with a short name. On 0.36.0: 27 px at 80 characters,
    19 px at 120 with the dialog at 974 px."""
    short = _shown(SHORT)
    default_w = short.width()
    _close(short)
    for name in (N80, FILE_NAME, N120):
        dlg = _shown(SHORT, name)
        try:
            need = dlg.search.fontMetrics().horizontalAdvance(dlg.search.placeholderText())
            assert dlg.search.width() >= need, (len(name), dlg.search.width(), need)
            assert dlg.width() == default_w, (len(name), dlg.width(), default_w)
            assert dlg.track_filter.width() <= ld.TRACK_FILTER_MAX_PX, dlg.track_filter.width()
        finally:
            _close(dlg)
    print(f"test_a_long_track_name_leaves_the_search_box_its_room OK (dialog {default_w} px)")


def test_a_short_track_list_keeps_the_width_it_had():
    """The cap binds only past it: a list of names up to 36 characters gets the combo's natural
    width (a plain QComboBox of the same items), so the demo's filter row does not move."""
    for names in ((SHORT,), (SHORT, "Daytona Milton Keynes"), (N36,)):
        dlg = _shown(*names)
        try:
            plain = QComboBox()
            for i in range(dlg.track_filter.count()):
                plain.addItem(dlg.track_filter.itemText(i))
            natural = plain.sizeHint().width()
            assert natural <= ld.TRACK_FILTER_MAX_PX, (names, natural)
            assert dlg.track_filter.width() == natural, (names, dlg.track_filter.width(), natural)
            assert dlg.track_filter.toolTip() == "", dlg.track_filter.toolTip()
        finally:
            _close(dlg)
    print("test_a_short_track_list_keeps_the_width_it_had OK")


def test_a_long_pick_is_elided_in_the_box_and_named_on_hover():
    """Picking the long track: the box shows it elided (the capped combo would otherwise cut it
    mid-letter at its edge), its hover names it in full, and the drop-down list is wide enough to
    read every item whole. Back on "All tracks", the hover goes."""
    dlg = _shown(SHORT, N120)
    try:
        combo = dlg.track_filter
        combo.setCurrentIndex(combo.findText(N120))
        _settle()
        assert combo.currentText() == N120          # the filter still matches on the full name
        assert combo.toolTip() == N120, combo.toolTip()
        assert combo.fontMetrics().horizontalAdvance(N120) > combo.width()   # elided in the box
        view = combo.view()
        combo.showPopup()
        _settle()
        try:
            assert view.width() >= view.sizeHintForColumn(0), (view.width(),
                                                                view.sizeHintForColumn(0))
        finally:
            combo.hidePopup()
            _settle()
        visible = [r for r in range(dlg.table.rowCount()) if not dlg.table.isRowHidden(r)]
        assert len(visible) == 1, visible
        combo.setCurrentIndex(0)
        _settle()
        assert combo.toolTip() == "", combo.toolTip()
    finally:
        _close(dlg)
    print("test_a_long_pick_is_elided_in_the_box_and_named_on_hover OK")


def test_the_chart_title_wraps_instead_of_widening_the_dialog():
    """With the long track's row selected the chart title names it in full on two lines, and the
    dialog's minimum width stays under its default (936 px on 0.36.0 against 740)."""
    short = _shown(SHORT)
    default_w = short.width()
    _close(short)
    dlg = _shown(N120)
    try:
        dlg.table.selectRow(0)
        _settle()
        title = dlg._pb_title
        assert N120 in title.text(), title.text()
        assert dlg.minimumSizeHint().width() <= default_w, (dlg.minimumSizeHint().width(),
                                                            default_w)
        assert title.width() <= dlg.width()
        assert title.height() >= 2 * title.fontMetrics().lineSpacing(), title.height()
    finally:
        _close(dlg)
    print("test_the_chart_title_wraps_instead_of_widening_the_dialog OK")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} LONG TRACK NAME LIBRARY TESTS PASSED")
