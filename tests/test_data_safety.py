"""Data-safety tests: timing-line UNDO + the library privacy controls (forget / clear).

Two blind spots the CPO review surfaced, covered here as offscreen/pure tests:

A. UNDO the start/finish-line edit — dragging the line re-segments AND overwrites the sidecar
   with no confirm/history, so a slightly-wrong nudge silently destroys the good lap timing +
   the PB/session-best baseline. Session now keeps a bounded per-session stack of PRIOR timing
   lines (pushed BEFORE each edit) and restores the latest through the SAME
   apply_timing_lines_latlon path, so the segmentation + PB baseline recompute identically.
     * an undo restores the previous lines + segmentation (edit twice, undo, lines/laps match
       the first state);
     * undo is a no-op with no history;
     * a restore of a previously-confirmed state stays confirmed (timing_verified consistency);
     * the stack outlives the Session it was built on — a re-open of the same recording adopts it
       (QA W3-01: a reload used to grey Undo out with the mis-drag already saved to the sidecar);
     * the loader's own placement is a STANDING way back that no reload can expire, offered only
       when it would move the line, undoable, and leaving hand-placed sector lines alone;
     * a track NAME certifies only the geometry it was attached to (QA W3-02: Save-as-track then
       Undo left every "verified" surface lit on the auto-fitted line it had just called
       provisional, 5 m from the line actually stored in tracks.json).
   Built on a REAL pacer.Laps (the test_sidecar circle construction) — no Qt, no media file.

B. Library privacy — forget one recording (drop its index entry + delete its .pacer.json
   sidecar) and clear the whole index (media + sidecars untouched):
     * library.remove drops exactly the matching fingerprint (index half of forget);
     * library.clear empties the on-disk index but leaves a co-located sidecar file on disk
       (media/sidecars untouched), via the _app_support_dir seam (never the real dir);
     * the forget FILE op (os.remove behind an existence check) unlinks a temp sidecar and is
       safe when the file is already gone;
     * the offscreen LibraryDialog routes a forget / clear through the injected callbacks and
       re-renders from the returned index (the DI wiring the app relies on).

Run: python tests/test_data_safety.py   (pacer for the undo half; Qt offscreen for the dialog)
"""
import math
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
from PySide6.QtGui import QKeySequence  # noqa: E402
from PySide6.QtWidgets import QApplication, QMessageBox  # noqa: E402

_APP = QApplication.instance() or QApplication([])


def _auto_confirm(monkeypatch):
    """Stub QMessageBox.question to auto-answer Yes (the confirm dialogs are modal — a headless run
    must never block on one). Restored by the monkeypatch shim after the test."""
    monkeypatch.setattr(QMessageBox, "question",
                        staticmethod(lambda *a, **k: QMessageBox.Yes))

import pacer  # noqa: E402
from studio import library, sidecar  # noqa: E402
from studio.library_dialog import (  # noqa: E402
    _COL_DATE,
    FP_ROLE,
    LibraryDialog,
)
from studio.session import Seg, Session  # noqa: E402

# ============================================================ A. timing-line undo
# A real pacer.Laps driving clean laps around a circle, segmented by a start line — the same
# construction test_sidecar uses (points -> coordinate system -> sectors -> update).
_CLAT, _CLON = 52.0, -0.78
_RADIUS_M = 100.0
_PER_LAP = 314
_N_LAPS = 3
_M_PER_DEG_LAT = 111_320.0
_THETA_START = 2.0 * math.pi * (10.5 / _PER_LAP)
_THETA_ALT = 2.0 * math.pi * (40.5 / _PER_LAP)  # a DIFFERENT start line (still crosses the circle)


def _circle_gps(theta, radius=_RADIUS_M):
    lat = _CLAT + (radius * math.cos(theta)) / _M_PER_DEG_LAT
    lon = _CLON + (radius * math.sin(theta)) / (_M_PER_DEG_LAT * math.cos(math.radians(_CLAT)))
    return pacer.GPSSample(lat=lat, lon=lon, altitude=0.0, full_speed=20.0, ground_speed=20.0)


def _start_line_at(cs, theta) -> Seg:
    a = cs.local(_circle_gps(theta, _RADIUS_M - 40.0))
    b = cs.local(_circle_gps(theta, _RADIUS_M + 40.0))
    return Seg(a[0], a[1], b[0], b[1])


def _make_session() -> Session:
    laps = pacer.Laps()
    n = _N_LAPS * _PER_LAP + 1
    for i in range(n):
        theta = 2.0 * math.pi * (i / _PER_LAP)
        laps.add_point(_circle_gps(theta), i * 0.1)
    mn, mx = laps.min_max()
    cs = pacer.CoordinateSystem(
        pacer.GPSSample(lat=(mn.y + mx.y) / 2, lon=(mn.x + mx.x) / 2, altitude=0))
    laps.set_coordinate_system(cs)
    session = Session(laps, cs, None)
    session.set_timing_lines(_start_line_at(cs, _THETA_START), [])
    return session


def _line_tuple(seg: Seg):
    return (seg.x1, seg.y1, seg.x2, seg.y2)


def test_undo_restores_previous_lines_and_segmentation():
    """Edit the start line twice (each preceded by a history push, as the view does), undo once,
    and the lines + valid laps + lap times must match the FIRST edit's state exactly."""
    s = _make_session()
    # State 1: the first user edit. Snapshot the pre-edit lines, then edit.
    s.push_timing_history()
    s.set_timing_lines(_start_line_at(s.cs, _THETA_START), [])
    lines1 = _line_tuple(s.start_line)
    valid1 = s.valid_lap_ids()
    times1 = [s.lap_time(i) for i in valid1]
    assert len(valid1) >= 2, valid1

    # State 2: a second edit to a DIFFERENT start line (snapshot state 1 first).
    s.push_timing_history()
    s.set_timing_lines(_start_line_at(s.cs, _THETA_ALT), [])
    assert _line_tuple(s.start_line) != lines1  # the edit actually moved the line

    # Undo -> back to state 1: same lines, same laps, same times. The restore round-trips through
    # lat/lon (apply_timing_lines_latlon), so the local-metre endpoints wobble ~µm — pin sub-mm
    # (far below GPS noise), and the derived lap times to µs.
    assert s.undo_timing_lines() is True
    for a, b in zip(_line_tuple(s.start_line), lines1, strict=True):
        assert abs(a - b) < 1e-3, (s.start_line, lines1)
    assert s.valid_lap_ids() == valid1
    for t0, t1 in zip([s.lap_time(i) for i in s.valid_lap_ids()], times1, strict=True):
        assert abs(t0 - t1) < 1e-6, (t0, t1)


def test_undo_restores_sector_lines():
    """A sector line added in the second edit is gone after undoing back to the no-sector state."""
    s = _make_session()
    s.push_timing_history()  # snapshot the no-sector state
    theta_sector = 2.0 * math.pi * ((_PER_LAP // 2) + 0.5) / _PER_LAP
    a = s.cs.local(_circle_gps(theta_sector, _RADIUS_M - 40.0))
    b = s.cs.local(_circle_gps(theta_sector, _RADIUS_M + 40.0))
    s.set_timing_lines(s.start_line, [Seg(a[0], a[1], b[0], b[1])])
    assert s.sector_count() == 1
    assert s.undo_timing_lines() is True
    assert s.sector_count() == 0


def test_undo_noop_with_no_history():
    """Undo with an empty stack is a no-op (returns False), leaving the segmentation untouched."""
    s = _make_session()
    assert s.can_undo_timing() is False
    valid = s.valid_lap_ids()
    lines = _line_tuple(s.start_line)
    assert s.undo_timing_lines() is False
    assert s.valid_lap_ids() == valid
    assert _line_tuple(s.start_line) == lines


def test_undo_walks_back_one_edit_at_a_time():
    """Two pushes -> two undos available; the restore itself is not re-pushed (repeated undo walks
    the history back, then stops)."""
    s = _make_session()
    s.push_timing_history()
    s.set_timing_lines(_start_line_at(s.cs, _THETA_ALT), [])
    assert s.can_undo_timing() is True
    assert s.undo_timing_lines() is True   # consumes the one snapshot
    assert s.can_undo_timing() is False    # the restore was NOT re-pushed
    assert s.undo_timing_lines() is False  # now a no-op


def test_undo_keeps_confirmed_state():
    """Restoring a previously-confirmed state stays confirmed (timing_verified consistency): a
    manual edit confirms the timing; undoing back to a confirmed snapshot must not demote it."""
    s = _make_session()
    s.track_name = None  # unknown track: trust rides purely on the user-confirmation flag
    s.set_timing_lines(s.start_line, s.sector_lines)  # the drag's call: it confirms the timing
    assert s.timing_verified is True
    s.push_timing_history()  # snapshots confirmed=True
    s.set_timing_lines(_start_line_at(s.cs, _THETA_ALT), [])  # a fresh user edit stays confirmed
    assert s.timing_verified is True
    assert s.undo_timing_lines() is True
    assert s.timing_verified is True  # the restored confirmed state is preserved


def _loaded_session() -> Session:
    """A session whose LOADER placement has been recorded, as Session.load does before app.py
    restores any sidecar over it. _make_session() builds a Session directly (no load pipeline), so
    the one line the loader would have run is called explicitly here."""
    s = _make_session()
    # A real load segments inside load.py — it never goes through Session.set_timing_lines, so a
    # freshly-loaded unknown-track session is UNCONFIRMED. _make_session builds its circle through
    # the confirming path, so clear the flag to model the state the app actually opens in.
    s._timing_user_confirmed = False
    s._record_fitted_lines()
    return s


def test_revert_puts_the_start_line_back_on_the_loaders_placement():
    """W3-01. The undo stack dies with the Session, so re-opening a recording used to lock a
    mis-dragged start line in for good: no action or button in the window offered the auto-fitted
    line back, while the bad line was already in the sidecar. The loader recomputes its placement on
    EVERY load, so reverting to it cannot expire — and it demotes the timing back to Provisional,
    because an auto-fitted line the user has not re-confirmed is exactly what the loader produces."""
    s = _loaded_session()
    fitted = _line_tuple(s.start_line)
    s.push_timing_history()
    s.set_timing_lines(_start_line_at(s.cs, _THETA_ALT), [])  # the "mis-drag"
    assert _line_tuple(s.start_line) != fitted
    assert s.timing_verified is True          # a drag IS a confirmation

    assert s.revert_timing_to_fitted() is True
    for a, b in zip(_line_tuple(s.start_line), fitted, strict=True):
        assert abs(a - b) < 1e-3, (s.start_line, fitted)
    assert s.timing_user_confirmed is False
    assert s.timing_verified is False, "an auto-fitted line nobody confirmed is Provisional"


def test_revert_leaves_hand_placed_sector_lines_alone():
    """It is the START/FINISH line's way back, not a reset: the map's own 'Reset sectors' owns the
    sector lines and promises in its tooltip that the start/finish line is not affected — this is
    the exact complement, so neither gesture can destroy the other's work."""
    s = _loaded_session()
    theta_sector = 2.0 * math.pi * ((_PER_LAP // 2) + 0.5) / _PER_LAP
    a = s.cs.local(_circle_gps(theta_sector, _RADIUS_M - 40.0))
    b = s.cs.local(_circle_gps(theta_sector, _RADIUS_M + 40.0))
    sector = Seg(a[0], a[1], b[0], b[1])
    s.set_timing_lines(_start_line_at(s.cs, _THETA_ALT), [sector])
    assert s.sector_count() == 1

    assert s.revert_timing_to_fitted() is True
    assert s.sector_count() == 1, "the revert cleared a hand-placed sector line"


def test_revert_is_never_offered_when_it_would_do_nothing():
    """The enablement predicate behind the Edit item: False on a pristine session (the line IS the
    loader's), False again once a revert has landed, and False on a Session with no recorded
    placement at all (the direct-construction path) — never a lit control that does nothing."""
    assert _make_session().can_revert_timing() is False, "no recorded placement -> nothing to revert"
    s = _loaded_session()
    assert s.can_revert_timing() is False
    s.set_timing_lines(_start_line_at(s.cs, _THETA_ALT), [])
    assert s.can_revert_timing() is True
    assert s.revert_timing_to_fitted() is True
    assert s.can_revert_timing() is False
    assert s.revert_timing_to_fitted() is False, "a second revert must be a no-op"


def test_revert_is_itself_undoable():
    """The revert snapshots the line it replaced, so one Cmd+Z brings the user's own placement back
    — the revert is a way OUT of a bad edit, not a second way to lose a good one."""
    s = _loaded_session()
    s.set_timing_lines(_start_line_at(s.cs, _THETA_ALT), [])
    placed = _line_tuple(s.start_line)
    assert s.revert_timing_to_fitted() is True
    assert s.can_undo_timing() is True
    assert s.undo_timing_lines() is True
    for a, b in zip(_line_tuple(s.start_line), placed, strict=True):
        assert abs(a - b) < 1e-3, (s.start_line, placed)


def test_undo_history_is_handed_to_a_reloaded_session():
    """W3-01, the other half: re-opening the SAME recording carries the stack across, so Cmd+Z still
    reaches the line that was on screen before the edit. Copied, not aliased, and refused onto a
    session that already has history of its own (one recording's edits can never land on another's
    stack)."""
    old = _loaded_session()
    old.push_timing_history()
    old.set_timing_lines(_start_line_at(old.cs, _THETA_ALT), [])
    pre_edit = old._timing_history()[-1]

    fresh = _loaded_session()
    assert fresh.can_undo_timing() is False       # a new Session starts with nothing to undo
    fresh.adopt_timing_history(old)
    assert fresh.can_undo_timing() is True
    assert fresh._timing_history() == [pre_edit]
    assert fresh._timing_history() is not old._timing_history(), "the stack was aliased, not copied"

    busy = _loaded_session()
    busy.push_timing_history()
    own = list(busy._timing_history())
    busy.adopt_timing_history(old)
    assert busy._timing_history() == own, "adopting clobbered a session's own history"


def test_a_track_name_only_verifies_the_line_it_was_attached_to():
    """W3-02. `Save as track…` + one Undo left the app claiming VERIFIED timing on a line it had
    called provisional two gestures earlier and 5 m from the one stored in tracks.json — because
    `timing_verified` was satisfied by a track NAME alone. It now certifies the geometry the name
    was attached to. Note the name is kept: the recording still belongs to its track (its PB
    progression, its reference admission) — only the trust claim tracks the line in use."""
    s = _loaded_session()
    s.push_timing_history()
    s.set_timing_lines(_start_line_at(s.cs, _THETA_ALT), [])   # the user places a line
    s.adopt_track("kart-circuit")                              # File ▸ Save as track…
    assert s.timing_verified is True

    assert s.undo_timing_lines() is True     # …and takes that very placement back
    assert s.track_name == "kart-circuit"
    assert s.timing_user_confirmed is False
    assert s.timing_verified is False, "a named track certified a line that is not the track's"

    # Put the track's own line back under it and the name certifies again.
    s.set_timing_lines(_start_line_at(s.cs, _THETA_ALT), [], user_confirm=False)
    assert s.timing_verified is True


def test_a_track_name_with_no_recorded_geometry_is_still_trusted():
    """The unchanged path: a Session that carries a track name but no record of the track's lines
    (built directly rather than loaded — the fake/test path every trust surface is exercised
    through) trusts the name on its own, exactly as before. Uncomparable is not disproven."""
    s = _make_session()
    s._timing_user_confirmed = False   # so the verdict can only come from the name
    s.track_name = "Daytona MK"
    assert s._track_lines is None
    assert s.timing_verified is True


def test_undo_history_is_bounded():
    """The stack can't grow without bound: > _UNDO_DEPTH pushes keep only the newest _UNDO_DEPTH."""
    s = _make_session()
    for _ in range(Session._UNDO_DEPTH + 5):
        s.push_timing_history()
    assert len(s._timing_history()) == Session._UNDO_DEPTH


# A start line FAR north of the circle — it never crosses the trace, so a replay of it yields NO
# valid laps and apply_timing_lines_latlon's revert guard REJECTS it (returns False).
_FAR_START = [[_CLAT + 1000.0 / _M_PER_DEG_LAT, _CLON],
              [_CLAT + 1000.0 / _M_PER_DEG_LAT + 1e-3, _CLON]]


def test_undo_rejected_replay_keeps_history_and_state():
    """SEAM: undo must honour apply_timing_lines_latlon's revert guard. If the popped snapshot
    replays to NO valid laps (a corrupt / mismatched snapshot), undo_timing_lines must:
      * return False (so the caller doesn't re-persist a broken segmentation),
      * NOT consume the history entry (Undo stays available for a later good undo), and
      * leave the session on its prior GOOD lines + laps."""
    s = _make_session()
    good_start, _good_sectors = s.timing_lines_latlon()
    good_valid = s.valid_lap_ids()
    assert len(good_valid) >= 2
    # Inject a BAD snapshot directly onto the stack (stands in for a corrupt persisted state);
    # a normal push snapshots the current good lines, which wouldn't be rejected.
    s._timing_history().append((_FAR_START, [], True))
    assert s.can_undo_timing() is True

    assert s.undo_timing_lines() is False       # the guard rejected the replay
    assert s.can_undo_timing() is True          # the snapshot was NOT consumed
    assert s.valid_lap_ids() == good_valid       # still on the prior good segmentation
    assert s.timing_lines_latlon()[0] == good_start


def test_undo_accepted_replay_after_a_rejected_one():
    """After a rejected undo leaves the (bad) snapshot in place, popping it explicitly and undoing a
    GOOD snapshot beneath it still works — the rejected path didn't corrupt the stack."""
    s = _make_session()
    # Good snapshot underneath (the state to restore), then a bad one on top.
    s.push_timing_history()                       # snapshots the current good lines
    good_after_push = s.timing_lines_latlon()[0]
    s.set_timing_lines(_start_line_at(s.cs, _THETA_ALT), [])  # move away so the undo is observable
    s._timing_history().append((_FAR_START, [], True))        # a bad snapshot on top

    assert s.undo_timing_lines() is False         # rejects, leaves the bad snapshot
    del s._timing_history()[-1]                    # user/app discards the un-appliable snapshot
    assert s.undo_timing_lines() is True          # the good one beneath restores cleanly
    for a, b in zip(s.timing_lines_latlon()[0], good_after_push, strict=True):
        assert abs(a[0] - b[0]) < 1e-3 and abs(a[1] - b[1]) < 1e-3


# ============================================================ B. library privacy: forget / clear
def _entry(stem, *, track="Daytona MK", date="2024-05-01", laps=12,
           best=68.4, theo=67.9, paths=None):
    return {
        "fingerprint": library.fingerprint(stem),
        "stem": stem,
        "track": track,
        "date": date,
        "lap_count": laps,
        "best": best,
        "theoretical": theo,
        "paths": paths if paths is not None else [f"/media/{stem}.MP4"],
    }


def test_remove_drops_matching_fingerprint_only():
    """library.remove drops exactly the matching fingerprint (the index half of forget); a
    non-matching key is a no-op returning False."""
    index = {"version": library.VERSION,
             "entries": [_entry("GX010001"), _entry("GX010002"), _entry("GX010003")]}
    fp = library.fingerprint("GX010002")
    assert library.remove(index, fp) is True
    fps = [e["fingerprint"] for e in index["entries"]]
    assert fp not in fps and len(fps) == 2
    # Removing a fingerprint that isn't present changes nothing.
    assert library.remove(index, "GX9999") is False
    assert len(index["entries"]) == 2


def test_remove_persists_via_save(monkeypatch):
    """The forget index write survives a round trip: remove -> save -> load has the entry gone."""
    with tempfile.TemporaryDirectory() as d:
        monkeypatch.setattr(library, "_app_support_dir", lambda: d)
        library.save({"version": library.VERSION,
                      "entries": [_entry("GX010001"), _entry("GX010002")]})
        index = library.load()
        assert library.remove(index, library.fingerprint("GX010001")) is True
        library.save(index)
        reloaded = library.load()
        stems = [e["fingerprint"] for e in reloaded["entries"]]
        assert stems == [library.fingerprint("GX010002")], stems


def test_clear_empties_index_but_leaves_sidecar(monkeypatch):
    """library.clear wipes the on-disk index to empty, but a real .pacer.json sidecar sitting next
    to a video is UNTOUCHED (clear only removes the app-support history, never media/sidecars)."""
    with tempfile.TemporaryDirectory() as d:
        monkeypatch.setattr(library, "_app_support_dir", lambda: d)
        library.save({"version": library.VERSION, "entries": [_entry("GX010001")]})
        assert library.load()["entries"]  # non-empty first
        # A sidecar file elsewhere on disk (stands in for one next to a user's MP4).
        side = os.path.join(d, "GX010001.pacer.json")
        with open(side, "w") as f:
            f.write("{}")
        library.clear()
        assert library.load()["entries"] == []          # index wiped
        assert os.path.exists(side)                      # sidecar left untouched


def test_forget_sidecar_unlink_is_guarded():
    """The forget FILE op mirrors the app: os.remove behind an existence check, safe when the file
    is already gone (never raises). Uses a real temp sidecar file, asserts it's unlinked."""
    with tempfile.TemporaryDirectory() as d:
        # Resolve the sidecar the way the app does (sidecar_path off the first chapter path).
        media = os.path.join(d, "GX010042.MP4")
        side = sidecar.sidecar_path(media)
        with open(side, "w") as f:
            f.write("{}")
        assert os.path.exists(side)

        # The app's guarded deletion body.
        def _delete(path):
            try:
                if os.path.exists(path):
                    os.remove(path)
            except OSError:
                pass

        _delete(side)
        assert not os.path.exists(side)  # unlinked
        _delete(side)                     # idempotent — no raise when already gone
        assert not os.path.exists(side)


# ------------------------------------------------ the LibraryDialog forget / clear wiring (offscreen)
def test_dialog_forget_routes_through_callback_and_rerenders(monkeypatch):
    """Right-click forget: the dialog's forget path confirms, calls the injected callback with the
    row's entry, and re-renders from the returned (shrunken) index. Drives _forget_row directly
    (the context-menu handler just resolves the row then calls it)."""
    _auto_confirm(monkeypatch)
    index = {"version": library.VERSION,
             "entries": [_entry("GX010001", date="2024-05-01"),
                         _entry("GX010002", date="2024-05-02")]}
    forgotten = []

    def forget(entry):
        forgotten.append(entry["fingerprint"])
        library.remove(index, entry["fingerprint"])
        return index

    dlg = LibraryDialog(index, open_recording=lambda _p: None,
                        forget_recording=forget, clear_library=lambda: index)
    assert dlg.table.rowCount() == 2
    # Forget the newest row (row 0 after the Descending date sort).
    date_item = dlg.table.item(0, _COL_DATE)
    fp = date_item.data(FP_ROLE)
    dlg._forget_row(date_item)
    # The callback fired for exactly that fingerprint and the table shrank to 1 row.
    assert forgotten == [fp], forgotten
    assert dlg.table.rowCount() == 1


def test_dialog_forget_declined_leaves_index(monkeypatch):
    """Declining the forget confirm (No) is a no-op: the callback never fires, the row stays."""
    monkeypatch.setattr(QMessageBox, "question",
                        staticmethod(lambda *a, **k: QMessageBox.No))
    index = {"version": library.VERSION, "entries": [_entry("GX010001")]}
    forgotten = []
    dlg = LibraryDialog(index, open_recording=lambda _p: None,
                        forget_recording=lambda e: forgotten.append(e) or index,
                        clear_library=lambda: index)
    dlg._forget_row(dlg.table.item(0, _COL_DATE))
    assert forgotten == []
    assert dlg.table.rowCount() == 1


def _answer_modal(press, act) -> dict:
    """Run `press()` (a real key) and, if it puts up a modal QMessageBox, record it and let `act`
    answer it from inside its own event loop, where a user's keys land. {} when nothing opened."""
    from PySide6.QtCore import QTimer
    got: dict = {}

    def tick():
        m = QApplication.activeModalWidget()
        if isinstance(m, QMessageBox) and "title" not in got:
            got.update(title=m.windowTitle(), text=m.text(),
                       default_no=m.defaultButton() is m.button(QMessageBox.No))
            act(m)
    timer = QTimer()
    timer.setInterval(10)
    timer.timeout.connect(tick)
    timer.start()
    try:
        press()
    finally:
        timer.stop()
    _APP.processEvents()
    return got


def test_backspace_and_delete_forget_the_selected_row_from_the_keyboard(monkeypatch):
    """cool/library-forget-from-the-keyboard: "Forget this recording" lived only on the table's
    right-click menu, so a Mac keyboard had no way to it. With a row selected and the focus in the
    table, ⌫ and Delete ask the menu's own confirmation (default No: Return answers No) and Yes
    forgets that row through the injected callback, against a library saved in the jail. ⌫ in the
    search field edits the text, nothing selected does nothing, and during a running Update the key
    stops it first, as the menu item does (#733). The menu item names ⌫ beside itself."""
    from PySide6.QtCore import Qt
    from PySide6.QtTest import QTest
    from PySide6.QtWidgets import QMenu
    with tempfile.TemporaryDirectory() as d:
        monkeypatch.setattr(library, "_app_support_dir", lambda: d)
        library.save({"version": library.VERSION,
                      "entries": [_entry("GX010001", date="2024-05-01"),
                                  _entry("GX010002", date="2024-05-02"),
                                  _entry("GX010003", date="2024-05-03")]})
        order: list[str] = []

        def forget(entry):
            order.append(f"forget {entry['stem']}")
            idx = library.load()
            library.remove(idx, entry["fingerprint"])
            library.save(idx)
            return idx

        class _Updater:                       # a running Update: the seam the menu item stops
            on = False

            def running(self):
                return self.on

            def cancel(self):
                order.append("cancel")
                self.on = False

        updater = _Updater()
        dlg = LibraryDialog(library.load(), open_recording=lambda _p: None,
                            forget_recording=forget, clear_library=library.empty_index)
        dlg._updater = updater
        dlg.show()
        dlg.activateWindow()
        try:
            t = dlg.table

            def fp(r):
                return t.item(r, _COL_DATE).data(FP_ROLE)

            def focus(w):
                # Offscreen, a closed modal hands the focus back to nobody (on a Mac it returns to
                # the table): put it where the user's is, and prove it is there, so a key that does
                # nothing because nothing had the focus can never pass for "asks nothing".
                dlg.activateWindow()
                w.setFocus()
                _APP.processEvents()
                assert QApplication.focusWidget() is w, QApplication.focusWidget()
            t.selectRow(0)                    # newest first: GX010003
            focus(t)
            first = fp(0)
            # ⌫, then Return on the confirmation: No, the default. Nothing forgotten.
            got = _answer_modal(lambda: QTest.keyClick(t, Qt.Key_Backspace),
                                lambda m: QTest.keyClick(m, Qt.Key_Return))
            # The menu item's own question (its title is not shown on a Mac: the text is the tell).
            assert got.get("text", "").startswith("Forget “GX010003"), got
            assert got["default_no"], got
            assert order == [] and t.rowCount() == 3, (order, t.rowCount())
            # Delete, Yes: that row goes, from the table and from the saved library.
            focus(t)
            got = _answer_modal(lambda: QTest.keyClick(t, Qt.Key_Delete),
                                lambda m: m.button(QMessageBox.Yes).click())
            assert got.get("text", "").startswith("Forget “GX010003"), got
            assert order == ["forget GX010003"], order
            assert t.rowCount() == 2 and first not in {fp(r) for r in range(2)}
            assert first not in {e["fingerprint"] for e in library.load()["entries"]}
            # ⌫ in the search field edits the text and asks nothing.
            focus(dlg.search)
            QTest.keyClicks(dlg.search, "GX")
            got = _answer_modal(lambda: QTest.keyClick(dlg.search, Qt.Key_Backspace),
                                lambda m: m.button(QMessageBox.No).click())
            assert got == {} and dlg.search.text() == "G", (got, dlg.search.text())
            dlg.search.clear()
            # Nothing selected: nothing asked.
            t.clearSelection()
            focus(t)
            got = _answer_modal(lambda: QTest.keyClick(t, Qt.Key_Backspace),
                                lambda m: m.button(QMessageBox.No).click())
            assert got == {} and order == ["forget GX010003"], (got, order)
            # During an Update: Yes stops it first, then forgets — the menu item's order.
            t.selectRow(0)
            focus(t)
            updater.on = True
            order.clear()
            _answer_modal(lambda: QTest.keyClick(t, Qt.Key_Backspace),
                          lambda m: m.button(QMessageBox.Yes).click())
            assert order == ["cancel", "forget GX010002"], order
            # The menu item names its key: ⌫ painted beside "Forget this recording…".
            from PySide6.QtCore import QTimer
            shown = {}

            def capture():
                menu = QApplication.activePopupWidget()
                if isinstance(menu, QMenu) and not shown:
                    shown.update({a.text(): (a.shortcut(), a.isShortcutVisibleInContextMenu())
                                  for a in menu.actions()})
                    menu.close()
            timer = QTimer()
            timer.setInterval(10)
            timer.timeout.connect(capture)
            timer.start()
            try:
                dlg._on_context_menu(t.visualItemRect(t.item(0, 1)).center())
            finally:
                timer.stop()
            seq, visible = shown["Forget this recording…"]
            assert seq.matches(QKeySequence(Qt.Key_Backspace)) == QKeySequence.ExactMatch \
                and visible, shown
        finally:
            dlg._updater = None               # the stub has no signals for done() to disconnect
            dlg.close()
            dlg.deleteLater()
            _APP.processEvents()


def test_a_second_backspace_never_stacks_a_second_forget_confirmation(monkeypatch):
    """Review of #745: offscreen the confirmation does not take the focus, so a second ⌫ reached
    the table and opened a second "Forget …?" on top of the first; Yes on both forgot the row and
    then forgot it AGAIN from a stale item. `_forget_row` (the menu item's path too) now refuses to
    start while its own confirmation is open: two presses, one box, one forget, no error."""
    from PySide6.QtCore import QEvent, Qt, QTimer
    from PySide6.QtGui import QKeyEvent
    with tempfile.TemporaryDirectory() as d:
        monkeypatch.setattr(library, "_app_support_dir", lambda: d)
        library.save({"version": library.VERSION,
                      "entries": [_entry("GX010001", date="2024-05-01"),
                                  _entry("GX010002", date="2024-05-02")]})
        forgotten: list[str] = []

        def forget(entry):
            forgotten.append(entry["stem"])
            idx = library.load()
            assert library.remove(idx, entry["fingerprint"]), f"{entry['stem']} forgotten twice"
            library.save(idx)
            return idx

        errors: list = []
        monkeypatch.setattr(sys, "excepthook", lambda *exc: errors.append(exc))
        dlg = LibraryDialog(library.load(), open_recording=lambda _p: None,
                            forget_recording=forget, clear_library=library.empty_index)
        dlg.show()
        dlg.activateWindow()
        t = dlg.table
        boxes: list = []

        def tick():
            m = QApplication.activeModalWidget()
            if not isinstance(m, QMessageBox) or m in boxes:
                return
            boxes.append(m)
            m.button(QMessageBox.Yes).click()
        timer = QTimer()
        timer.setInterval(10)
        timer.timeout.connect(tick)
        try:
            t.selectRow(0)
            t.setFocus()
            _APP.processEvents()
            assert QApplication.focusWidget() is t, QApplication.focusWidget()
            timer.start()
            # Two presses queued before the first box can take the focus: the second is delivered
            # from inside the first confirmation's own event loop, to the table that still has it.
            for _ in range(2):
                for kind in (QEvent.KeyPress, QEvent.KeyRelease):
                    QApplication.postEvent(t, QKeyEvent(kind, Qt.Key_Backspace, Qt.NoModifier))
            _APP.processEvents()
            _APP.processEvents()
        finally:
            timer.stop()
            dlg.close()
            dlg.deleteLater()
            _APP.processEvents()
        assert len(boxes) == 1, f"{len(boxes)} confirmations stacked"
        assert forgotten == ["GX010002"] and not errors, (forgotten, errors)
        assert [e["stem"] for e in library.load()["entries"]] == ["GX010001"]


def test_dialog_clear_routes_through_callback_and_empties(monkeypatch):
    """Clear library: the dialog confirms, calls the injected clear callback, and re-renders to the
    empty state (0 rows), the Clear button disabling itself when empty."""
    _auto_confirm(monkeypatch)
    index = {"version": library.VERSION, "entries": [_entry("GX010001")]}
    cleared = []

    def clear():
        cleared.append(True)
        return library.empty_index()

    dlg = LibraryDialog(index, open_recording=lambda _p: None,
                        forget_recording=lambda e: index, clear_library=clear)
    assert dlg.clear_btn.isEnabled() is True
    dlg._on_clear_library()
    assert cleared == [True]
    assert dlg.table.rowCount() == 0
    assert dlg.clear_btn.isEnabled() is False


def test_dialog_without_privacy_callbacks_is_browse_only():
    """Injecting no forget/clear callbacks degrades cleanly: no Clear button, browse-only (the
    bare construction the pre-existing test_library uses must keep working)."""
    index = {"version": library.VERSION, "entries": [_entry("GX010001")]}
    dlg = LibraryDialog(index, open_recording=lambda _p: None)
    assert getattr(dlg, "clear_btn", None) is None
    assert dlg.table.rowCount() == 1


def test_the_app_wires_the_way_back_from_clear_library():
    """W7-04 follow-through. PR #168 gave `library` a backup on clear and a `restore()` — but the
    dialog only BUILDS its Restore… when the app injects `restore_library` and `backup_info`, and
    the app did not. A backup the app can write and never read is the half-feature that module's
    own docstring names, so this asserts the wiring, not the module.

    Driven through the real `open_library` with the dialog constructor captured, because the two
    injections are the entire fix and a test of `_restore_library` alone would pass with them
    still missing. The constructor is captured on `studio.library_controller`, the module that
    builds the dialog since §7.1 — patching `studio.app` would patch nothing and exec the real
    dialog modally."""
    from studio import library_controller
    win = _stub_window()
    captured = {}

    class _Dlg:
        def __init__(self, index, **kw):
            captured.update(kw)

        def exec(self):
            return 0

        def deleteLater(self):      # open_library frees the real dialog after exec
            pass

    real = library_controller.LibraryDialog
    library_controller.LibraryDialog = _Dlg
    try:
        _stub_ctl(win).open_library()
    finally:
        library_controller.LibraryDialog = real

    assert callable(captured.get("restore_library")), \
        "the library dialog is built with no restore_library, so it renders no Restore… at all " \
        "and library.restore() is unreachable from the UI"
    assert callable(captured.get("backup_info")), \
        "no backup_info: the Restore… confirm cannot say what it is about to put back"
    # `library.backup_summary` plus what the records' and marks' own restore plans would put back
    # (the confirm names a store only then: test_the_restore_confirm_names_only_what_comes_back).
    assert captured["backup_info"] is library_controller.LibraryController._restore_summary


def test_restore_is_guarded_and_always_returns_an_index():
    """`_restore_library` mirrors `_clear_library`: an OSError must never reach the dialog, and the
    caller must always get an index to re-render."""
    win = _stub_window()
    from PySide6.QtWidgets import QApplication, QMainWindow
    _app = QApplication.instance() or QApplication([])
    QMainWindow.__init__(win)       # a refused Restore… now says so on the status bar (wave 45)
    real = library.restore_plan     # the index's half of the one act `_run_stores` writes (wave 45)
    library.restore_plan = lambda *a, **k: (_ for _ in ()).throw(OSError("read-only volume"))
    try:
        got = _stub_ctl(win)._restore_library()
    finally:
        library.restore_plan = real
    assert isinstance(got, dict) and "entries" in got, got
    said = win.statusBar().currentMessage()
    assert said == "Restore library stopped: read-only volume, so nothing was restored.", said
    win.hide()


def test_the_privacy_note_names_the_file_holding_your_circuits():
    """W7-05: the note enumerated local storage and omitted `tracks.json` — the one file holding
    every circuit's coordinates. It also survives "Clear library" and is not in "Back up…", so a
    reader who acted on the old wording would believe both had covered it.

    Since board review UX-9d the Library's note is one line and a link, and these two facts are
    said where they are acted on: on the "Clear library" and "Back up…" buttons themselves."""
    from studio.library_dialog import LibraryDialog
    dlg = LibraryDialog({"version": 3, "entries": []}, lambda paths: None,
                        clear_library=lambda: {"entries": []}, backup_library=lambda: None)
    try:
        clear, backup = dlg.clear_btn.toolTip().lower(), dlg.backup_btn.toolTip().lower()
    finally:
        dlg.deleteLater()
    assert "tracks.json" in clear and "leaves tracks.json untouched" in clear, \
        "Clear library must say it does not remove the saved tracks"
    assert "does not copy" in backup and "your saved tracks (tracks.json)" in backup, \
        "Back up… must say it does not include the saved tracks"


def test_back_up_says_it_holds_the_index_and_not_the_records_or_marks(monkeypatch):
    """W53: "Back up…" copies library.json and nothing else (measured: the copy is byte-identical
    to the index, rows only), yet its tooltip named only tracks.json as left out — a reader would
    take his session records and marks to be in the backup. The tooltip names what the copy holds
    and all three files it does not; the done-message says "the index only", before the path. W57:
    File ▸ "Back up library…" — the same backup — shows the same words."""
    from studio import app as studio_app
    from studio.library_dialog import LibraryDialog
    dlg = LibraryDialog({"version": 3, "entries": []}, lambda paths: None,
                        backup_library=lambda: None)
    try:
        tip = dlg.backup_btn.toolTip()
    finally:
        dlg.deleteLater()
    assert tip == ("Save a copy of your library index (library.json), the list of recordings and "
                   "their lap times, to a location you choose. \"Back up…\" does not copy your "
                   "session records (session_records.json), your marks (marks.json), your focus "
                   "list (focus.json) or your saved tracks (tracks.json)"), tip
    # W57: File ▸ "Back up library…" runs the SAME backup, yet its hover still read "Save a copy of
    # your library index (library.json) to a location you choose" — nothing about what it leaves
    # out. Built through the real `_build_menu` (no `__init__`, no recording), as the palette's
    # tests build it; both stores are diverted because the menu primes Open Recent from the index.
    from PySide6.QtWidgets import QMainWindow

    from studio import prefs, units
    from studio.export_controller import ExportController
    with tempfile.TemporaryDirectory() as d:
        monkeypatch.setattr(library, "_app_support_dir", lambda: d)
        monkeypatch.setattr(prefs, "_app_support_dir", lambda: d)
        win = studio_app.StudioWindow.__new__(studio_app.StudioWindow)
        QMainWindow.__init__(win)
        win._excluded_visible, win._colorblind, win._speed_unit = True, False, units.KMH
        win.exports = ExportController(win, studio_app.STATUS_MS)
        _stub_ctl(win)
        try:
            win._build_menu()
            menu_tip = win._backup_library_action.toolTip()
        finally:
            win.deleteLater()
    assert menu_tip == tip, f"File ▸ Back up library… hover differs from the dialog's: {menu_tip!r}"
    with tempfile.TemporaryDirectory() as d:
        monkeypatch.setattr(library, "_app_support_dir", lambda: d)
        library.save({"version": library.VERSION, "entries": [_entry("GX010001")]})
        dest = os.path.join(d, "backup_copy.json")
        monkeypatch.setattr(studio_app.QFileDialog, "getSaveFileName",
                            staticmethod(lambda *a, **k: (dest, "")))
        win = _stub_window()
        said = []
        win.statusBar = lambda: type(
            "SB", (), {"showMessage": staticmethod(lambda m, *_a: said.append(m))})()
        _stub_ctl(win).backup_library()
    assert said == [f"library backed up — the index only, not your session records or marks — "
                    f"to {dest}"], said


def test_a_folder_is_named_from_home_not_by_its_full_path(monkeypatch):
    """W56: a folder a notice names is written from home ("~/…"), as the app's other store notices
    name one (`_jsonstore.shown`) — on main the reveal's both outcomes, the library folder's
    refusal (which added `str(exc)`, the full path a second time), the backup's success line and
    the carried-lines notice that STAYS on the status bar each printed "/Users/<name>/…".

    Nothing is created or opened: `openUrl` and `os.makedirs` are stand-ins, so the folders under
    the real home are only named. What is REVEALED is still the full path (`opened`)."""
    import errno
    from pathlib import Path

    from PySide6.QtGui import QDesktopServices

    from studio import _jsonstore
    from studio import app as studio_app
    home = str(Path.home())
    folder = os.path.join(home, "Movies", "pacer-shown-probe")
    monkeypatch.setattr(library, "library_path", lambda: os.path.join(folder, "library.json"))
    win = _stub_window()
    said, opened = [], []
    win.statusBar = lambda: type(
        "SB", (), {"showMessage": staticmethod(lambda m, *_a: said.append(m))})()
    ctl = _stub_ctl(win)
    monkeypatch.setattr(os, "makedirs", lambda *_a, **_k: None)
    for answer in (True, False):
        monkeypatch.setattr(QDesktopServices, "openUrl",
                            staticmethod(lambda url, a=answer: opened.append(url.toLocalFile()) or a))
        ctl.reveal_library()

    def refuse(path, *_a, **_k):
        raise OSError(errno.EACCES, "Permission denied", path)
    monkeypatch.setattr(os, "makedirs", refuse)
    ctl.reveal_library()
    monkeypatch.setattr(os, "makedirs", lambda *_a, **_k: None)
    said.append(studio_app.lines_carried_notice(os.path.join(folder, "GX010001.pacer.json")))
    with tempfile.TemporaryDirectory() as d:     # the backup's copy goes to a temp; it is NAMED
        monkeypatch.setattr(library, "library_path", lambda: os.path.join(d, "library.json"))
        with open(library.library_path(), "w") as f:
            f.write("{}")
        dest = os.path.join(folder, "backup.json")
        monkeypatch.setattr(_jsonstore, "copy_file", lambda _src, _dst: None)
        monkeypatch.setattr(studio_app.QFileDialog, "getSaveFileName",
                            staticmethod(lambda *a, **k: (dest, "")))
        ctl.backup_library()
    assert opened == [folder, folder], opened
    assert said == ["revealed ~/Movies/pacer-shown-probe in Finder",
                    "could not open ~/Movies/pacer-shown-probe in Finder",
                    "could not open ~/Movies/pacer-shown-probe — permission denied",
                    "brought this recording's timing lines over from ~/Movies/pacer-shown-probe",
                    "library backed up — the index only, not your session records or marks — "
                    "to ~/Movies/pacer-shown-probe/backup.json"], said
    assert not any(home in m for m in said), said


def test_the_restore_confirm_names_only_what_comes_back(monkeypatch):
    """W53: Clear's confirm names the three stores it wipes and copies (the index, the session
    records, the marks), and Restore… swaps each back whose copy holds something (measured in a
    jail: 6 marks before the Clear, 0 after it, 6 after Restore…) — but its confirm said only
    "Your session records are put back with it." Each store's `restore_plan` SKIPS a missing or
    empty backup, so the confirm names the records and the marks each only when the plan puts
    them back: both, one, or neither, over real stores in a temp folder."""
    from test_marks import _mark

    from studio import marks, session_record
    from studio.library_controller import LibraryController
    asked = []
    monkeypatch.setattr(QMessageBox, "question",
                        staticmethod(lambda *a, **k: asked.append(a[2]) or QMessageBox.No))
    index = {"version": library.VERSION, "entries": [_entry("GX010001")]}
    said = {}
    for case, stores in (("both", ("records", "marks")), ("records", ("records",)),
                         ("marks", ("marks",)), ("neither", ())):
        with tempfile.TemporaryDirectory() as d:
            for mod in (library, session_record, marks):
                monkeypatch.setattr(mod, "_app_support_dir", lambda d=d: d)
            library.save(index)
            if "records" in stores:
                session_record.put_and_save("GX010001", {"tyre_set": "MG Red"})
            if "marks" in stores:
                marks.put_and_save("GX010001", _mark(note="baulked at 4"))
            library.clear()
            session_record.clear()
            marks.clear()
            info = LibraryController._restore_summary()
        dlg = LibraryDialog(index, open_recording=lambda _p: None,
                            clear_library=lambda: library.empty_index(),
                            restore_library=lambda: index, backup_info=lambda i=info: i)
        try:
            dlg._on_restore_library()
        finally:
            dlg.deleteLater()
        said[case] = asked.pop().split("\n\n", 1)[1].partition("The library you have now")[0].strip()
    assert said == {"both": "Your session records and your marks are put back with it.",
                    "records": "Your session records are put back with it.",
                    "marks": "Your marks are put back with it.",
                    "neither": ""}, said


# =============================================== C. forget-the-OPEN-recording sidecar seam (app)
def _stub_window():
    """A bare StudioWindow (no __init__) for exercising the pure forget/sidecar seam methods with a
    fabricated view — the same idiom test_library uses for update_library."""
    from studio import app as studio_app
    return studio_app.StudioWindow.__new__(studio_app.StudioWindow)


def _stub_ctl(win):
    """The library controller over a stub window, as the real `__init__` attaches it (§7.1): the
    forget / restore / back-up methods live there now and reach the window through `.win`."""
    from studio import app as studio_app
    from studio.library_controller import LibraryController
    win.library_ctl = LibraryController(win, studio_app.STATUS_MS)
    return win.library_ctl


def test_forget_open_recording_clears_live_sidecar_and_blocks_renudge():
    """SEAM: forgetting the CURRENTLY-OPEN recording must null the live sidecar path (window + view)
    so a subsequent passive timing nudge can't RE-CREATE the just-deleted .pacer.json. Drives the
    app's _disable_sidecar_if_open against a real temp sidecar, then replays CentralView._save_sidecar's
    guard to prove a nudge no-ops on the cleared path."""
    from studio import sidecar as sc
    with tempfile.TemporaryDirectory() as d:
        media = os.path.join(d, "GX010042.MP4")
        side = sc.sidecar_path(media)
        with open(side, "w") as f:
            f.write("{}")

        win = _stub_window()
        win._sidecar_path = side
        win.view = type("V", (), {})()          # a stand-in central view holding the same path
        win.view._sidecar_path = side

        # Forget THIS open recording: clear the live link, then the app deletes the file.
        _stub_ctl(win)._disable_sidecar_if_open(side)
        assert win._sidecar_path is None
        assert win.view._sidecar_path is None
        os.remove(side)                          # the app's guarded deletion (already tested elsewhere)
        assert not os.path.exists(side)

        # A subsequent passive nudge = CentralView._save_sidecar's guard: it no-ops on an empty path,
        # so the forgotten sidecar is NOT resurrected.
        def save_sidecar_guard(view):
            path = getattr(view, "_sidecar_path", None)
            if not path:
                return False
            with open(path, "w") as f:            # would re-create the file
                f.write("{}")
            return True

        assert save_sidecar_guard(win.view) is False
        assert not os.path.exists(side)          # still gone — no resurrection


def test_forget_a_different_recording_leaves_open_sidecar_intact():
    """Forgetting a DIFFERENT recording must NOT clear the open session's sidecar path (only a
    path match clears it) — the live session keeps persisting its own edits."""
    with tempfile.TemporaryDirectory() as d:
        open_side = os.path.join(d, "GX010042.pacer.json")
        other_side = os.path.join(d, "GX010099.pacer.json")
        win = _stub_window()
        win._sidecar_path = open_side
        win.view = type("V", (), {})()
        win.view._sidecar_path = open_side
        _stub_ctl(win)._disable_sidecar_if_open(other_side)
        assert win._sidecar_path == open_side        # untouched — different recording
        assert win.view._sidecar_path == open_side


# =============================================== D. reveal / back-up DI wiring (dialog + app)
def test_dialog_reveal_and_backup_route_through_callbacks(monkeypatch):
    """The reveal / back-up controls are dependency-injected (like forget/clear): the dialog exposes
    the buttons only when the callbacks are wired, and clicking each fires exactly that callback."""
    index = {"version": library.VERSION, "entries": [_entry("GX010001")]}
    revealed, backed_up = [], []
    dlg = LibraryDialog(index, open_recording=lambda _p: None,
                        forget_recording=lambda e: index, clear_library=lambda: index,
                        reveal_library=lambda: revealed.append(True),
                        backup_library=lambda: backed_up.append(True))
    assert dlg.reveal_btn is not None and dlg.backup_btn is not None
    dlg.reveal_btn.click()
    dlg.backup_btn.click()
    assert revealed == [True] and backed_up == [True]


def test_dialog_without_portability_callbacks_hides_those_buttons():
    """No reveal/backup callbacks → no reveal/backup buttons (browse-only degrades cleanly, matching
    the forget/clear DI contract)."""
    index = {"version": library.VERSION, "entries": [_entry("GX010001")]}
    dlg = LibraryDialog(index, open_recording=lambda _p: None)
    assert getattr(dlg, "reveal_btn", None) is None
    assert getattr(dlg, "backup_btn", None) is None


def test_app_backup_library_copies_index_to_chosen_path(monkeypatch):
    """The app's backup_library copies library.json to the QFileDialog-chosen path via shutil.copy2.
    Drives the method on a stub window with the save dialog + library path stubbed."""
    from studio import app as studio_app
    with tempfile.TemporaryDirectory() as d:
        monkeypatch.setattr(library, "_app_support_dir", lambda: d)
        library.save({"version": library.VERSION, "entries": [_entry("GX010001")]})
        src = library.library_path()
        assert os.path.exists(src)
        dest = os.path.join(d, "backup_copy.json")
        # Stub the modal save dialog to return our destination, and the status bar to a sink.
        monkeypatch.setattr(studio_app.QFileDialog, "getSaveFileName",
                            staticmethod(lambda *a, **k: (dest, "")))
        win = _stub_window()
        win.statusBar = lambda: type("SB", (), {"showMessage": staticmethod(lambda *a: None)})()
        _stub_ctl(win).backup_library()
        assert os.path.exists(dest)
        with open(dest) as f, open(src) as g:
            assert f.read() == g.read()          # a faithful copy of the index


def test_app_backup_library_noop_when_no_library(monkeypatch):
    """backup_library is a gentle no-op (no dialog, a status note) when there's no library yet —
    it must never raise on a fresh install with nothing analyzed."""
    from studio import app as studio_app
    with tempfile.TemporaryDirectory() as d:
        monkeypatch.setattr(library, "_app_support_dir", lambda: d)  # empty dir, no library.json
        opened = []
        monkeypatch.setattr(studio_app.QFileDialog, "getSaveFileName",
                            staticmethod(lambda *a, **k: opened.append(True) or ("", "")))
        win = _stub_window()
        messages = []
        win.statusBar = lambda: type(
            # (the app passes a STATUS_MS timeout — swallow it: this asserts the TEXT)
            "SB", (), {"showMessage": staticmethod(lambda m, *_a: messages.append(m))})()
        _stub_ctl(win).backup_library()
        assert opened == []                       # the save dialog was never opened
        assert messages and "no library" in messages[0]


# ============================================================ runner
def _run_with_monkeypatch(fn):
    saved = []

    class _MP:
        def setattr(self, obj, name, value):
            saved.append((obj, name, getattr(obj, name)))
            setattr(obj, name, value)

    try:
        fn(_MP())
    finally:
        for obj, name, old in reversed(saved):
            setattr(obj, name, old)


def _run_all():
    import inspect
    fns = [v for k, v in sorted(globals().items())
           if k.startswith("test_") and callable(v)]
    for fn in fns:
        if "monkeypatch" in inspect.signature(fn).parameters:
            _run_with_monkeypatch(fn)
        else:
            fn()
        print(f"ok  {fn.__name__}")
    print(f"\n{len(fns)} data-safety tests passed")


if __name__ == "__main__":
    _run_all()
