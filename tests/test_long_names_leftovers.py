"""A user-named track, a long file name or an unknown track never makes text unreadable or sets a
dialog's width (the four leftovers of the long-names sweep, after the Library's fix).

WHY. A track's name is the user's own: File ▸ Save as track… offers the recording's file name, and
one Return saves it, so 80 and 120 characters are one keystroke away. Measured on synthetic data:

  1. the session-record form's one-line context line set the dialog's minimum width — 369 px for
     the demo, 710 px at 80 characters, 931 at 120. Now the track NAME elides (the date, laps and
     best stay whole, as on the welcome rows) with the full line on its hover while it is cut, and
     the form keeps the demo's 373 px;
  2. the saved-tracks list cut such a name at the dialog's 533 px edge behind a sideways scrollbar
     (139 px of scroll at 80 characters). Now the row elides, its full text on the row's hover;
  3. the welcome error line breaks only at spaces, so a file name with none, wider than the card,
     was cut at BOTH edges (it is centred). Now it elides in the middle, the full path on hover;
  4. on an unknown track's first open the blank (provisional) Δbest column was collapsed to its
     header's two-glyph stem, "Δb…" (45 px), while every other column grew into the surplus. Now
     it wants its whole header (52 px) like every other column, eliding only on a panel too narrow
     for it.

The demo's surfaces are byte-identical before and after (compared as grabs when this was written,
not re-pinned here: a pixel pin would also catch every unrelated theme change).

Run: QT_QPA_PLATFORM=offscreen python tests/test_long_names_leftovers.py
"""
import datetime as dt
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")

from PySide6.QtCore import Qt  # noqa: E402
from PySide6.QtGui import QFontMetrics  # noqa: E402
from PySide6.QtWidgets import QLabel  # noqa: E402
from test_debrief_landing import _APP, _fresh_app_support, _open, _settle  # noqa: E402

_STEM = "Sunday practice heat 3 wet new tyres GX010123 copy 2 Unterwald long name x"
N80, N120 = (_STEM * 3)[:80], (_STEM * 3)[:120]


def _context_label(dlg, track: str):
    """The form's context line: the one label that names the track (shown or on its hover)."""
    labels = [lab for lab in dlg.findChildren(QLabel)
              if track[:12] in lab.text() or track[:12] in lab.toolTip()]
    assert len(labels) == 1, [lab.text() for lab in dlg.findChildren(QLabel)]
    return labels[0]


def test_a_long_track_name_does_not_widen_the_session_record_form():
    from studio import session_record as sr
    from studio.session_record_dialog import SessionRecordDialog
    from studio.track_db import DEMO_TRACK_NAME
    seen = {}
    for track in (DEMO_TRACK_NAME, N80, N120):
        entry = {"track": track, "date": "2026-06-03", "lap_count": 14, "best": 44.951}
        dlg = SessionRecordDialog(sr._norm_record({}), entry=entry, name="GX019611.MP4")
        dlg.show()
        _APP.processEvents()
        try:
            lab = _context_label(dlg, track)
            seen[track] = (dlg.minimumSizeHint().width(), dlg.width(), lab.text(), lab.toolTip())
        finally:
            dlg.close()
            dlg.deleteLater()
            _APP.processEvents()
    demo_min, demo_w, demo_text, demo_tip = seen[DEMO_TRACK_NAME]
    assert demo_text.startswith(DEMO_TRACK_NAME) and demo_tip == "", seen[DEMO_TRACK_NAME]
    for track in (N80, N120):
        min_w, w, text, tip = seen[track]
        assert min_w <= demo_w and w == demo_w, (len(track), min_w, w, demo_w)
        assert text != tip and tip.startswith(track), (text, tip)
        assert text.endswith("  ·  2026-06-03  ·  14 laps  ·  best 0:44.951"), text
    print(f"ok record form: {demo_w} px for the demo and for 80/120-character names "
          f"(minimum {seen[N120][0]}); the name elides, the facts stay")


def test_a_long_saved_track_elides_instead_of_scrolling_sideways():
    from studio.track_db import DEMO_TRACK_NAME
    from studio.track_dialog import TrackManagerDialog
    rows = [{"name": DEMO_TRACK_NAME, "builtin": True, "editable": False},
            {"name": N120, "editable": True, "sectors": 2}]
    dlg = TrackManagerDialog(rows, rename_track=lambda *a: rows, delete_track=lambda *a: rows)
    dlg.show()
    _APP.processEvents()
    try:
        lst = dlg.list
        bar = lst.horizontalScrollBar()
        assert bar.maximum() == 0 and not bar.isVisible(), (bar.maximum(), bar.isVisible())
        item = lst.item(1)
        assert item.toolTip() == item.text() and item.text().startswith(N120), item.toolTip()
        assert QFontMetrics(lst.font()).horizontalAdvance(item.text()) > lst.viewport().width()
    finally:
        dlg.close()
        dlg.deleteLater()
        _APP.processEvents()
    print("ok saved tracks: no sideways range, the 120-character row named on its hover")


def test_a_file_name_with_no_spaces_fits_the_welcome_error_line():
    from studio.app import VIEW_BUILD_FAILURE_MESSAGE
    from studio.overlays import WelcomeView
    name = ("Sunday_practice_heat_3_wet_new_tyres_GX010123_copy_2_Unterwald_" * 2)[:110] + ".MP4"
    path = os.path.join(os.sep, "videos", name)
    view = WelcomeView(lambda: None, lambda: None, VIEW_BUILD_FAILURE_MESSAGE, error_path=path)
    view.resize(1280, 800)
    view.show()
    _APP.processEvents()
    try:
        lab = view.error_label
        last = lab.text().split("\n")[-1]
        need = QFontMetrics(lab.font()).horizontalAdvance(last)
        assert need <= lab.contentsRect().width(), ("the file name is cut", need,
                                                    lab.contentsRect().width())
        assert last.startswith(name[:10]) and last.endswith(".MP4") and "…" in last, last
        assert lab.toolTip() == path, lab.toolTip()
    finally:
        view.close()
        view.deleteLater()
        _APP.processEvents()
    print(f"ok welcome error: the file name takes {need} of {lab.contentsRect().width()} px")


def test_an_unknown_tracks_lap_table_names_every_column_whole():
    """The real window on a synthetic recording no built-in track matches (its first open, so the
    timing is provisional and Δbest holds only dashes), at 1280x800 and 1440x900."""
    from studio import sidecar
    from studio.app import StudioWindow
    from studio.dev import make_demo as md
    from studio.dev import synth_gopro as sg
    from studio.lap_table import _header_pad_px
    saved = sidecar.save
    sidecar.save = lambda *a, **k: None
    elided, seen = [], []
    try:
        with tempfile.TemporaryDirectory(prefix="long_names_") as folder, _fresh_app_support():
            keep = (sg.RECORDING_NUMBER, sg.START_UTC)
            try:
                sg.RECORDING_NUMBER, sg.START_UTC = 9612, dt.datetime(2026, 6, 3, 11, 0,
                                                                      tzinfo=dt.UTC)
                path = sg.generate(os.path.join(folder, "unk"), md.DEMO_SEED, md.DEMO_LAPS,
                                   chapters=1).paths[0]
            finally:
                sg.RECORDING_NUMBER, sg.START_UTC = keep
            win = StudioWindow([])
            win.resize(1280, 800)
            win.show()
            try:
                _open(win, path)
                if win.view._maximized_panel is not None:
                    win._escape_out()
                    _settle(0.3)
                win.view.select_lap_tab(0)
                _settle(0.3)
                assert not win.session.timing_verified, "the recording matched a track"
                for size in ((1280, 800), (1440, 900)):
                    win.resize(*size)
                    _settle(0.4)
                    tb = win.view.table.table
                    hdr = tb.horizontalHeader()
                    fm, pad = QFontMetrics(hdr.font()), _header_pad_px(hdr)
                    for c in range(tb.columnCount()):
                        item = tb.horizontalHeaderItem(c)
                        if tb.isColumnHidden(c) or item is None or not item.text():
                            continue
                        shown = fm.elidedText(item.text(), Qt.ElideRight, hdr.sectionSize(c) - pad)
                        seen.append((size, item.text(), hdr.sectionSize(c)))
                        if shown != item.text():
                            elided.append((size, item.text(), shown, hdr.sectionSize(c)))
            finally:
                win.close()
                win.deleteLater()
                _settle(0.2)
    finally:
        sidecar.save = saved
    assert not elided, elided
    assert any(text == "Δbest" for _s, text, _w in seen), seen
    print(f"ok lap table: {len(seen)} headers whole at 1280x800 and 1440x900 on provisional timing")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} LONG-NAMES LEFTOVERS TESTS PASSED")
