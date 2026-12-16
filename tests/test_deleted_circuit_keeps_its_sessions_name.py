"""A deleted circuit's sessions keep its name in the Library when they are opened again.

WHY THIS FILE EXISTS. `track_db.remove_track` promises that deleting a saved circuit "removes
future AUTO-DETECTION and nothing else … every analysed session keeps the name it was driven
under" (and `LibraryController._delete_track` repeats it). A synthetic study found the opposite in
the Library store: save a circuit from recording U1, open U2 (which detects it), delete the
circuit, and on each recording's NEXT open its row's `track` became None — the reopen re-ran the
library upsert with the freshly detected name (none), and a row of the same chapters is replaced
whole. The circuit's PB history lost a row per reopen.

The ruling (the coordinator's, reversible): a row keeps the circuit name it was analysed under
when the same recording is opened again and no circuit is detected; every figure is the reopen's
own measurement, trust flags included. A name the reopen DOES detect still replaces it.

  * U1 times on its own sidecar line (the line its owner placed, then saved as the circuit): its
    reopen re-measures the same verified best, under the name.
  * U2 was timed on the circuit's line; with the circuit gone its reopen auto-fits one and
    measures 0:45.103 provisional. Its verified 0:45.082 row stays whole (a later ruling,
    cool/a-verified-best-survives-an-unverified-reopen), until a line placed in its window
    confirms the timing and writes what that line measures, under the name. A timing edit always
    writes what the session now measures: Revert start/finish line stores provisional again.

Real `StudioWindow`s on two `synth_gopro` recordings (one chapter each, their own numbers and
start clocks), every store in this file's own temp folder; plus the store rule itself, Qt-free.

Run: QT_QPA_PLATFORM=offscreen python tests/test_deleted_circuit_keeps_its_sessions_name.py
"""
import datetime as dt
import os
import sys
import tempfile

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")
_HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(_HERE))
sys.path.insert(0, _HERE)

from _qtapp import themed_app  # noqa: E402

_APP = themed_app()

from _qtwait import pump_until, settle  # noqa: E402
from PySide6.QtWidgets import QInputDialog  # noqa: E402

from studio import app_support, library, track_db  # noqa: E402

_TMP = tempfile.TemporaryDirectory(prefix="deleted_circuit_")
_W: dict = {}
CIRCUIT, NEW_CIRCUIT = "Testring", "Otherring"
# (recording number, day, seed, laps), at an origin no built-in circuit covers
_RECS = {"U1": (7661, 21, 601, 6), "U2": (7662, 22, 602, 5)}
_ORIGIN = (45.2, -29.6)


def _rec(key: str) -> str:
    from studio.dev import synth_gopro as sg
    folder = os.path.join(_TMP.name, "recs", key)
    if not os.path.isdir(folder):
        n, day, seed, laps = _RECS[key]
        saved = (sg.RECORDING_NUMBER, sg.START_UTC)
        try:
            sg.RECORDING_NUMBER = n
            sg.START_UTC = dt.datetime(2026, 10, day, 10, 0, tzinfo=dt.UTC)
            sg.generate(folder, seed, laps, chapters=1, origin=_ORIGIN)
        finally:
            sg.RECORDING_NUMBER, sg.START_UTC = saved
    return os.path.join(folder, sorted(f for f in os.listdir(folder) if f.endswith(".MP4"))[0])


class _Stores:
    """This file's own app-support folder for the duration of a block (the window, the library,
    the track database and the sidecars' neighbours all resolve through it)."""

    def __enter__(self):
        self.was = os.environ.get(app_support.DIR_ENV)
        os.environ[app_support.DIR_ENV] = os.path.join(_TMP.name, "support")
        os.makedirs(os.environ[app_support.DIR_ENV], exist_ok=True)
        self.ask = QInputDialog.getText
        return self

    def __exit__(self, *exc):
        QInputDialog.getText = self.ask
        if self.was is None:
            os.environ.pop(app_support.DIR_ENV, None)
        else:
            os.environ[app_support.DIR_ENV] = self.was


def _open(key: str):
    """A fresh window on recording `key` — a reopen is a new window, as after a quit."""
    from studio.app import StudioWindow
    w = StudioWindow([])
    w.resize(1280, 800)
    w.show()
    settle(0.1)
    done = {"v": False}
    w.loadFinished.connect(lambda: done.__setitem__("v", True))
    w._open_recordings([_rec(key)])
    pump_until(lambda: done["v"], 120, f"{key} to load")
    settle(0.2)
    return w


def _close(w) -> None:
    w.close()
    w.deleteLater()
    settle(0.2)


def _save_as(w, name: str) -> None:
    QInputDialog.getText = staticmethod(lambda *a, **k: (name, True))
    w._save_as_track()
    settle(0.3)


def _row(fp: str) -> dict:
    return next(e for e in library.load()["entries"] if e["fingerprint"] == fp)


def _world() -> dict:
    """U1 places its line and saves it as CIRCUIT; U2 detects it; the circuit is deleted from U2's
    window. Built once; returns each row as it stood just before the reopens."""
    if _W:
        return _W
    w = _open("U1")
    m = w.view.map
    _, sectors = m._current()
    m._rebuild(w.session._sector_seg_at(0.15), sectors)      # the drag, as the map commits it
    m._emit()
    settle(0.3)
    _save_as(w, CIRCUIT)
    _close(w)
    w = _open("U2")
    assert w.session.track_name == CIRCUIT, w.session.track_name   # detected
    w.library_ctl._delete_track(CIRCUIT)
    settle(0.2)
    _close(w)
    assert CIRCUIT not in track_db.user_names()
    _W.update(before={fp: dict(_row(fp)) for fp in ("GX7661", "GX7662")})
    return _W


def test_u1_on_its_own_line_keeps_the_name():
    with _Stores():
        before = _world()["before"]
        u1, u2 = before["GX7661"], before["GX7662"]
        assert u1["track"] == u2["track"] == CIRCUIT and u1["verified"] and u2["verified"], before
        # U1: its own sidecar line. main: track None after this open.
        w = _open("U1")
        assert w.session.track_name is None and w.session.timing_verified
        _close(w)
        row = _row("GX7661")
        assert row["track"] == CIRCUIT, row
        assert row["verified"] and abs(row["best"] - u1["best"]) < 1e-6, (row, u1)
    print("test_u1_on_its_own_line_keeps_the_name OK")


def test_u2_on_the_deleted_circuits_line_keeps_the_name():
    with _Stores():
        u2 = _world()["before"]["GX7662"]
        # U2: it was timed on the deleted circuit's line; now auto-fitted. main: track None.
        w = _open("U2")
        assert w.session.track_name is None and not w.session.timing_verified
        _close(w)
        row = _row("GX7662")
        assert row["track"] == CIRCUIT, row
        # This open measured only provisional times on an auto-fitted line, and the stored row is
        # verified: it stays WHOLE (`library._verified_row_outlives`, cool/a-verified-best-
        # survives-an-unverified-reopen). #906 alone stored 0:45.103 provisional here.
        assert row == u2, (row, u2)
        idx = library.load()
        assert library.pb_left_out(idx, CIRCUIT)["provisional"] == 0, library.pb_left_out(
            idx, CIRCUIT)
    print("test_u2_on_the_deleted_circuits_line_keeps_the_name OK")


def test_a_line_placed_in_the_reopened_window_still_writes_the_row():
    """The user drags U2's line into place: the timing is confirmed (verified), so the drag's
    `refresh_library_entry` replaces the kept row with what that line measures, under the name."""
    with _Stores():
        u2 = _world()["before"]["GX7662"]
        w = _open("U2")
        m = w.view.map
        _, sectors = m._current()
        m._rebuild(w.session._sector_seg_at(0.4), sectors)
        m._emit()
        settle(0.3)
        assert w.session.timing_verified
        best = w.session.lap_time(w.session.best_lap_id())
        _close(w)
        row = _row("GX7662")
        assert row["track"] == CIRCUIT and row["verified"], row
        assert abs(row["best"] - best) < 1e-6 and abs(row["best"] - u2["best"]) > 1e-3, (row, best)
    print("test_a_line_placed_in_the_reopened_window_still_writes_the_row OK")


def test_a_revert_in_the_reopened_window_writes_what_the_session_measures():
    """Drag, then Edit ▸ Revert start/finish line: the window is back on the auto-fitted line,
    provisional, and so is the row — the keep rule is a LOAD's, never a timing edit's. Without
    that, the drag's verified best stayed in the row through every later reopen, a line the user
    disowned counted as a verified PB. A reopen after it replaces the (now provisional) row again."""
    from studio import corner_model
    with _Stores():
        _world()
        w = _open("U2")
        m = w.view.map
        _, sectors = m._current()
        m._rebuild(w.session._sector_seg_at(0.4), sectors)
        m._emit()
        settle(0.3)
        assert _row("GX7662")["verified"]
        w._revert_timing_to_fitted()
        settle(0.3)
        assert not w.session.timing_verified
        best = w.session.lap_time(w.session.best_lap_id())
        _close(w)
        row = _row("GX7662")
        assert row["verified"] is False and row["track"] == CIRCUIT, row
        assert abs(row["best"] - best) < 1e-6, (row, best)
        # The next reopen replaces it as any reopen of a provisional row does: an old ideal stamp
        # planted in the row is the reopen's own again.
        library.save({"entries": [dict(e, ideal_version=1) if e["fingerprint"] == "GX7662" else e
                                   for e in library.load()["entries"]]})
        w = _open("U2")
        again = w.session.lap_time(w.session.best_lap_id())
        row = _row("GX7662")       # as the load wrote it
        # Leave U2 as the test before left it, a line placed (Revert kept the auto-fitted line in
        # its sidecar, which would outrank the circuit the next test saves).
        m = w.view.map
        _, sectors = m._current()
        m._rebuild(w.session._sector_seg_at(0.4), sectors)
        m._emit()
        settle(0.3)
        _close(w)
        assert row["ideal_version"] == corner_model.IDEAL_VERSION and not row["verified"], row
        assert row["track"] == CIRCUIT and abs(row["best"] - again) < 1e-6, (row, again)
    print("test_a_revert_in_the_reopened_window_writes_what_the_session_measures OK")


def test_a_circuit_the_reopen_detects_still_names_the_row():
    """A new circuit saved there (from U1's line) is what U2's next open detects: that name
    replaces the kept one, and U2 is timed on the circuit's line again, verified."""
    with _Stores():
        _world()
        w = _open("U1")
        _save_as(w, NEW_CIRCUIT)
        _close(w)
        assert _row("GX7661")["track"] == NEW_CIRCUIT
        w = _open("U2")
        assert w.session.track_name == NEW_CIRCUIT
        _close(w)
        row = _row("GX7662")
        assert row["track"] == NEW_CIRCUIT and row["verified"], row
    print("test_a_circuit_the_reopen_detects_still_names_the_row OK")


def _entry(track, *, best=45.0, chapters=("GX017661.MP4",), verified=True):
    return {"fingerprint": "GX7661", "stem": "GX017661", "track": track, "date": "2026-10-21",
            "lap_count": 6, "best": best, "theoretical": best - 0.3, "verified": verified,
            "paths": [f"/x/{c}" for c in chapters]}


def test_the_store_rule():
    """`library.upsert`, Qt-free: a same-recording replacement with no circuit keeps the row's
    name and takes every other field; a detected name replaces it; a row with no name stays
    nameless; a strict subset still never displaces the row (`_keeps`, unchanged). (A verified
    named row is not replaced by a provisional, circuit-less one at all:
    tests/test_a_verified_best_survives_an_unverified_reopen.py.)"""
    idx = {"entries": []}
    library.upsert(idx, _entry(CIRCUIT, best=45.047))
    library.upsert(idx, _entry(None, best=45.103))                 # verified, no circuit
    (row,) = idx["entries"]
    assert (row["track"], row["best"], row["verified"]) == (CIRCUIT, 45.103, True), row
    library.upsert(idx, _entry(NEW_CIRCUIT, best=45.082))
    assert idx["entries"][0]["track"] == NEW_CIRCUIT
    nameless = {"entries": []}
    library.upsert(nameless, _entry(None))
    library.upsert(nameless, _entry(None, best=44.9))
    assert nameless["entries"][0]["track"] is None and nameless["entries"][0]["best"] == 44.9
    two = {"entries": []}
    library.upsert(two, _entry(CIRCUIT, chapters=("GX017661.MP4", "GX027661.MP4")))
    library.upsert(two, _entry(None, best=44.0))               # chapter 1 alone: kept whole
    assert (two["entries"][0]["track"], two["entries"][0]["best"]) == (CIRCUIT, 45.0)
    print("test_the_store_rule OK")


def _run_all():
    fns = [v for k, v in globals().items() if k.startswith("test_") and callable(v)]
    for fn in fns:
        fn()
    print(f"\n{len(fns)} deleted-circuit tests passed")


if __name__ == "__main__":
    _run_all()
