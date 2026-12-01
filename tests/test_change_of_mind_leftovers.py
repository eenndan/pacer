"""Backing out puts you where you were: four gestures the change-of-mind sweep (#799) left alone.

WHY. Each of these is a user trying something and taking it back, and each left the app somewhere
other than where they started. Measured on the real widgets (offscreen, jailed, synthetic
recordings of the demo circuit, 14 laps):
  1. COMPARE ON → OFF left the compared pair selected. Lap id 4 picked, C, C: the Laps table and
     the charts read [11, 12]. Turning compare off now puts back the pick from when it was turned
     on (if those laps still exist). Only the user's own toggle does: a lap pick that ends compare
     keeps the lap picked, and a forced exit (a timing edit, a race, a seek between laps) keeps
     today's rule, the pair stays.
  2. CANCEL ON THE LOADING CARD rebuilt the open recording on its best lap: lap id 4 picked and the
     playhead 12.5 s into it, open another recording, Cancel → lap 12 picked, playhead at lap 12's
     start. The pick and the playhead now come back.
  3. THE LIBRARY DIALOG lost its row to a filter: select a row, type a search (or pick a track)
     that hides it, clear it — the filter's stand-in row stayed selected. The row you picked is now
     selected again the moment it shows, and Open / Session record… follow it.
  4. SAVE ON AN EMPTY SESSION-RECORD FORM for a recording that never had a record wrote the store
     and said "session record cleared". It now writes nothing and says nothing; a record that DID
     exist still goes through `session_record.remove_and_save` (tests/test_restore_never_loses.py).

Run: python tests/test_change_of_mind_leftovers.py   (~40 s)
"""
import contextlib
import json
import os
import sys
import tempfile
import time

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from test_change_of_mind import _pick, _picked, _session_window  # noqa: E402
from test_debrief_landing import _APP, _open, _settle  # noqa: E402


# ------------------------------------------------------------------ 1. compare on → off
def test_compare_off_puts_the_pick_from_before_compare_back():
    with _session_window() as win:
        _pick(win, [4])
        win.toggle_compare()                                # C
        _settle(0.3)
        assert win.view._comparing()
        pair = sorted(win.view.table.selected_lap_ids())
        assert pair != [4], pair
        win.toggle_compare()                                # C again
        _settle(0.3)
        assert not win.view._comparing()
        assert _picked(win) == ([4], [4]), f"compare off left the pair selected: {_picked(win)}"

        _pick(win, [4, 7])                                  # the button, a two-lap pick
        win.view.video.compare_btn.click()
        _settle(0.3)
        win.view.video.compare_btn.click()
        _settle(0.3)
        table, plots = _picked(win)
        assert table == [4, 7] and sorted(plots) == [4, 7], \
            f"compare off replaced a two-lap pick: {_picked(win)}"
    print("ok compare: C on, C off puts lap 5 (and a two-lap pick) back")


def test_the_pick_compare_off_put_back_survives_the_next_frame():
    """Release QA (0.38.0): `exit` frees the auto-follow, so the first frame after compare off —
    ▶ with the playhead in the restored lap — read as a lap edge and re-picked that lap + the
    best: lap 5 picked, C, C, then one frame 33 ms on gave [4, 12]."""
    with _session_window() as win:
        _pick(win, [4])
        view = win.view
        view._on_position(win.session.lap_window(4)[0] + 12.5)
        view.tick()
        win.toggle_compare()
        _settle(0.3)
        win.toggle_compare()
        _settle(0.3)
        assert _picked(win) == ([4], [4]), _picked(win)
        view._on_position(view._playback.applied_t + 0.033)   # the next frame of playback
        view.tick()
        assert _picked(win) == ([4], [4]), \
            f"the first frame after compare off re-picked: {_picked(win)}"
    print("ok compare: the pick compare off puts back survives the next frame in its lap")


def test_a_lap_pick_or_a_forced_exit_from_compare_is_not_a_restore():
    with _session_window() as win:
        _pick(win, [4])
        win.toggle_compare()
        _settle(0.3)
        _pick(win, [6])                                     # a pick ends compare: the pick stands
        assert not win.view._comparing()
        assert _picked(win) == ([6], [6]), _picked(win)

        win.toggle_compare()
        _settle(0.3)
        pair = sorted(win.view.table.selected_lap_ids())
        win.view.map._add_sector()                          # a timing edit force-exits compare
        _settle(0.3)
        assert not win.view._comparing()
        assert win.view.table.selected_lap_ids() == pair, _picked(win)
    print("ok compare: a lap pick keeps its lap; a timing edit's forced exit keeps the pair")


def test_opening_another_recording_from_compare_lands_on_its_default():
    from test_debrief_landing import _two_recordings

    with _session_window() as win, tempfile.TemporaryDirectory(prefix="com_left_") as folder:
        _pick(win, [4])
        win.toggle_compare()
        _settle(0.3)
        _a, b = _two_recordings(folder)
        _open(win, b)
        assert not win.view._comparing()
        # A first open lands on the debrief, on the best lap: B's own landing, nothing of A's.
        assert win.view.table.selected_lap_ids() == [win.session.best_lap_id()], _picked(win)
    print("ok compare: another recording opens on its own landing, not A's pick")


# ------------------------------------------------------------------ 2. Cancel on the loading card
def test_cancel_on_the_loading_card_keeps_the_pick_and_the_playhead():
    from PySide6.QtWidgets import QPushButton
    from test_debrief_landing import _two_recordings

    with _session_window() as win, tempfile.TemporaryDirectory(prefix="com_left_") as folder:
        _pick(win, [4])
        view = win.view
        t = win.session.lap_window(4)[0] + 12.5
        view._on_position(t)                               # the frame the decoder reports
        view.tick()
        assert view._playback.applied_t == t
        _a, b = _two_recordings(folder)
        win._open_recordings([b])
        # The deferred card's own slot, fired now (a real load outruns LOAD_PLACEHOLDER_MS on a
        # loaded Mac only sometimes); no event runs between it and the click, so the in-flight
        # result cannot land first.
        win._on_placeholder_due(win._load_token, [b])
        cancel = win.centralWidget().findChild(QPushButton, "LoadingCancel")
        assert cancel is not None, "the loading card is not up"
        cancel.click()
        end = time.time() + 60
        while win._load_workers and time.time() < end:
            _APP.processEvents()
            time.sleep(0.01)
        _settle(0.3)
        view = win.view
        assert win.session.lap_at_time(view._playback.applied_t) == 4, \
            f"Cancel moved the playhead to {view._playback.applied_t:.2f} s"
        assert view._playback.applied_t == t
        assert _picked(win) == ([4], [4]), f"Cancel dropped the picked lap: {_picked(win)}"
    print("ok cancel: the loading card's Cancel keeps lap 5 picked and the playhead in it")


# ------------------------------------------------------------------ 3. the Library dialog's filter
@contextlib.contextmanager
def _library_dialog():
    from test_library import _entry, _OpenSpy

    from studio import library
    from studio.library_dialog import LibraryDialog

    with tempfile.TemporaryDirectory(prefix="com_left_lib_") as d:
        present = []
        for n in (0, 2):
            p = os.path.join(d, f"GX01006{n}.MP4")
            open(p, "wb").close()
            present.append(p)
        idx = library.empty_index()
        library.upsert(idx, _entry("GX010060", track="Alpha", date="2024-05-01",
                                   paths=[present[0]]))
        library.upsert(idx, _entry("GX010061", track="Beta", date="2024-05-02",
                                   paths=[os.path.join(d, "missing", "GX010061.MP4")]))
        library.upsert(idx, _entry("GX010062", track="Alpha", date="2024-05-03",
                                   paths=[present[1]]))
        dlg = LibraryDialog(idx, _OpenSpy(), edit_record=lambda _e: {"records": {}})
        dlg.show()
        _APP.processEvents()
        try:
            yield dlg
        finally:
            dlg.close()
            dlg.deleteLater()
            _APP.processEvents()


def _row(dlg, date):
    from studio.library_dialog import _COL_DATE
    return next(r for r in range(dlg.table.rowCount())
                if dlg.table.item(r, _COL_DATE).text() == date)


def _shown(dlg):
    item = dlg._selected_date_item()
    return (None if item is None else item.text()), dlg.open_btn.isEnabled()


def test_a_library_row_hidden_by_a_filter_is_selected_again_when_it_shows():
    with _library_dialog() as dlg:
        dlg.table.selectRow(_row(dlg, "2024-05-02"))        # the missing one: Open greyed
        _APP.processEvents()
        assert _shown(dlg) == ("2024-05-02", False), _shown(dlg)

        dlg.search.setText("05-03")
        _APP.processEvents()
        assert _shown(dlg) == ("2024-05-03", True), _shown(dlg)
        dlg.search.setText("")
        _APP.processEvents()
        assert _shown(dlg) == ("2024-05-02", False), \
            f"clearing the search lost the selected row: {_shown(dlg)}"

        dlg.track_filter.setCurrentIndex(dlg.track_filter.findText("Alpha"))
        _APP.processEvents()
        assert _shown(dlg)[0] != "2024-05-02", _shown(dlg)
        dlg.track_filter.setCurrentIndex(0)
        _APP.processEvents()
        assert _shown(dlg) == ("2024-05-02", False), \
            f"clearing the track filter lost the selected row: {_shown(dlg)}"
    print("ok library: a row a filter hid is selected again, Open following it")


def test_a_row_picked_while_filtered_is_the_one_that_stands():
    with _library_dialog() as dlg:
        dlg.table.selectRow(_row(dlg, "2024-05-02"))
        _APP.processEvents()
        dlg.search.setText("Alpha")
        _APP.processEvents()
        dlg.table.selectRow(_row(dlg, "2024-05-01"))        # the user's own pick in the filter
        _APP.processEvents()
        dlg.search.setText("")
        _APP.processEvents()
        assert _shown(dlg) == ("2024-05-01", True), _shown(dlg)
    print("ok library: a pick made while filtered is not overridden")


# ------------------------------------------------------------------ 4. an empty first save
def test_saving_an_empty_form_for_a_recording_with_no_record_writes_nothing():
    from PySide6.QtWidgets import QMainWindow
    from test_restore_never_loses import _entry, _own_stores

    from studio import session_record
    from studio import session_record_dialog as srd
    from studio.library_controller import LibraryController

    def _untouched_save(dlg):
        dlg.save_btn.click()
        return dlg.result()

    with _own_stores() as d:
        win = QMainWindow()
        ctl = LibraryController(win, 0)
        orig = srd.SessionRecordDialog.exec
        srd.SessionRecordDialog.exec = _untouched_save
        try:
            ctl._edit_session_record(_entry("GX9001"))
        finally:
            srd.SessionRecordDialog.exec = orig
        written = sorted(f for f in os.listdir(d) if f.startswith("session_records"))
        assert written == [], f"an empty first save wrote {written}"
        said = win.statusBar().currentMessage()
        assert said == "", f"an empty first save said {said!r}"

        # A record that DID exist and was emptied still goes through Delete's backup.
        session_record.put_and_save("GX9002", {**session_record.blank_record(), "notes": "x"})
        srd.SessionRecordDialog.exec = lambda dlg: (dlg.notes.clear(), _untouched_save(dlg))[1]
        try:
            ctl._edit_session_record(_entry("GX9002"))
        finally:
            srd.SessionRecordDialog.exec = orig
        with open(session_record.delete_backup_path(), encoding="utf-8") as f:
            assert "GX9002" in json.load(f)["records"]
        assert session_record.load()["records"] == {}
        assert win.statusBar().currentMessage() == ctl._RECORD_DELETED
        win.deleteLater()
        _APP.processEvents()
    print("ok record: an empty first save writes and says nothing; an emptied one is a Delete")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} CHANGE-OF-MIND LEFTOVER TESTS PASSED")
