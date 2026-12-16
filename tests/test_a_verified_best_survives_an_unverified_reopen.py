"""A verified, named Library row is not replaced by a provisional reopen that found no circuit.

WHY THIS FILE EXISTS. The track manager promises, when a circuit is deleted, "Your analysed
recordings and their personal-best history are kept either way". A recording timed on that
circuit's own line is re-timed on an AUTO-FITTED line at its next open (there is no circuit to
take a line from), and the reopen replaced its row: measured by review, a row holding the circuit's
best, 0:44.950 verified, became provisional, the circuit's PB moved to another session's 0:45.047
and the verified point left the chart. Nothing measured that day had changed, only the line the app
could find.

The ruling (the coordinator's, reversible): a same-recording measurement that is UNVERIFIED and
detects NO circuit does not replace a stored row that is VERIFIED and NAMED — the whole stored row
stays. Everything else replaces as before, and each of those is pinned here, because a rule one
condition wider would silently freeze rows that must move: a verified reopen, a reopen that detects
a circuit, a stored row that was itself unverified, a stored row with no name — and a TIMING EDIT
in the open session (`upsert` without `reopen`), which writes what the session now measures: a
drag then Revert start/finish line once left a disowned line's verified best in the row for good.
Library ▸ Update re-measures through the same rule and says when it kept the row
(`library.REMEASURE_KEPT`); its summary line and its not-offering-again are in
tests/test_library_truth.py.

The window side — a line the user places in the reopened window writes the row — is in
tests/test_deleted_circuit_keeps_its_sessions_name.py, on real windows.

Qt-free. Run: python tests/test_a_verified_best_survives_an_unverified_reopen.py
"""
import json
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from studio import library  # noqa: E402

CIRCUIT, OTHER = "Testring", "Otherring"


def _entry(track, *, best, verified, chapters=("GX017662.MP4",), ideal_version=None):
    e = {"fingerprint": "GX7662", "stem": "GX017662", "track": track, "date": "2026-10-22",
         "lap_count": 5, "best": best, "theoretical": best - 0.1, "verified": verified,
         "paths": [f"/x/{c}" for c in chapters]}
    if ideal_version is not None:
        e["ideal_version"] = ideal_version
    return e


def _after(stored: dict, new: dict, *, reopen: bool = True) -> dict:
    idx = {"entries": []}
    library.upsert(idx, stored)
    library.upsert(idx, new, reopen=reopen)
    (row,) = idx["entries"]
    return row


PROVISIONAL_NO_CIRCUIT = _entry(None, best=45.103, verified=False)


def test_the_verified_row_is_kept_whole():
    stored = _entry(CIRCUIT, best=44.950, verified=True)
    row = _after(stored, PROVISIONAL_NO_CIRCUIT)
    # #906 alone: ('Testring', 45.103, False) — the name kept, the figures replaced.
    assert (row["track"], row["best"], row["verified"], row["theoretical"]) == (
        CIRCUIT, 44.950, True, 44.850), row
    # …and as a superset (Load full recording after a chapter) it is kept the same way.
    two = _entry(None, best=45.2, verified=False, chapters=("GX017662.MP4", "GX027662.MP4"))
    assert _after(stored, two)["best"] == 44.950
    print("test_the_verified_row_is_kept_whole OK")


def test_nothing_of_the_provisional_measurement_is_mixed_into_the_kept_row():
    """Whole means whole: a provisional entry that differs from the stored row in EVERY field it
    measures leaves the stored row as it was (its paths aside, which follow a moved file)."""
    stored = dict(_entry(CIRCUIT, best=44.950, verified=True, ideal_version=2),
                  start_ms=1_792_658_400_000, rotation=1, degraded=False, dropout=False)
    new = {"fingerprint": "GX7662", "stem": "GX017662", "track": None, "date": "2026-10-23",
           "start_ms": 1_792_744_800_000, "rotation": -1, "lap_count": 7, "best": 45.103,
           "theoretical": 44.701, "ideal_version": 3, "verified": False, "degraded": True,
           "dropout": True, "paths": ["/moved/GX017662.MP4"]}
    norm = library._norm_entry(stored)
    assert all(new[k] != norm[k] for k in norm if k not in ("fingerprint", "stem")), (new, norm)
    row = _after(stored, new)
    assert {**row, "paths": None} == {**norm, "paths": None}, (row, norm)
    assert row["paths"] == ["/moved/GX017662.MP4"]
    print("test_nothing_of_the_provisional_measurement_is_mixed_into_the_kept_row OK")


def test_a_timing_edit_in_the_open_session_still_replaces():
    """`refresh_library_entry` (a drag, a Revert, Save as track) writes what the session now
    measures, provisional or not: the keep rule is a LOAD's (`reopen=True`), never an edit's."""
    row = _after(_entry(CIRCUIT, best=45.204, verified=True), PROVISIONAL_NO_CIRCUIT, reopen=False)
    assert (row["track"], row["best"], row["verified"]) == (CIRCUIT, 45.103, False), row
    print("test_a_timing_edit_in_the_open_session_still_replaces OK")


def test_a_kept_row_follows_its_recording_to_a_new_folder():
    """The row stays whole but for WHERE it is: the same chapter files reopened from another
    folder re-point it (else the Library says "Footage not found" for the file just opened); a
    superset's paths are not taken, since a row's paths are also the chapters it covered."""
    stored = _entry(CIRCUIT, best=44.950, verified=True)
    moved = dict(PROVISIONAL_NO_CIRCUIT, paths=["/moved/GX017662.MP4"])
    row = _after(stored, moved)
    assert row["paths"] == ["/moved/GX017662.MP4"] and row["best"] == 44.950, row
    more = _entry(None, best=45.2, verified=False, chapters=("GX017662.MP4", "GX027662.MP4"))
    assert _after(stored, more)["paths"] == ["/x/GX017662.MP4"]
    print("test_a_kept_row_follows_its_recording_to_a_new_folder OK")


def test_a_verified_reopen_still_replaces():
    """The user placed the line again (or a drag confirmed it): what it measures is the truth."""
    row = _after(_entry(CIRCUIT, best=44.950, verified=True), _entry(None, best=45.01,
                                                                      verified=True))
    assert (row["track"], row["best"], row["verified"]) == (CIRCUIT, 45.01, True), row
    print("test_a_verified_reopen_still_replaces OK")


def test_a_reopen_that_detects_a_circuit_still_replaces():
    """Even a provisional one: a detected circuit names the place, and the row follows it."""
    row = _after(_entry(CIRCUIT, best=44.950, verified=True), _entry(OTHER, best=45.2,
                                                                      verified=False))
    assert (row["track"], row["best"], row["verified"]) == (OTHER, 45.2, False), row
    print("test_a_reopen_that_detects_a_circuit_still_replaces OK")


def test_an_unverified_stored_row_is_still_replaced():
    """No trusted figure to protect: #906's rule, the name kept and the figures replaced."""
    row = _after(_entry(CIRCUIT, best=44.950, verified=False), PROVISIONAL_NO_CIRCUIT)
    assert (row["track"], row["best"], row["verified"]) == (CIRCUIT, 45.103, False), row
    print("test_an_unverified_stored_row_is_still_replaced OK")


def test_an_unnamed_stored_row_is_still_replaced():
    """A verified row at a circuit never named (a line placed, never saved as a track) is not on
    any circuit's history: a re-measurement replaces it as it always did."""
    row = _after(_entry(None, best=44.950, verified=True), PROVISIONAL_NO_CIRCUIT)
    assert (row["track"], row["best"], row["verified"]) == (None, 45.103, False), row
    print("test_an_unnamed_stored_row_is_still_replaced OK")


def test_library_update_uses_the_same_rule_and_says_so():
    """Library ▸ Update writes a row as a re-open does (`remeasure_and_save`). A provisional,
    circuit-less re-measurement of a verified named row writes nothing and returns the reason the
    Update summary lists — not "updated" with nothing new in it; a verified one is written."""
    with tempfile.TemporaryDirectory() as d:
        path = os.path.join(d, "library.json")
        stored = _entry(CIRCUIT, best=44.950, verified=True, ideal_version=1)
        library.upsert_and_save(stored, path)
        before = open(path, "rb").read()
        assert library.remeasure_and_save("GX7662", PROVISIONAL_NO_CIRCUIT, path) == \
            library.REMEASURE_KEPT
        assert open(path, "rb").read() == before
        wrote = library.remeasure_and_save("GX7662", _entry(None, best=45.01, verified=True), path)
        assert isinstance(wrote, tuple), wrote
        row = json.load(open(path))["entries"][0]
        assert (row["track"], row["best"], row["verified"]) == (CIRCUIT, 45.01, True), row
    print("test_library_update_uses_the_same_rule_and_says_so OK")


def _run_all():
    fns = [v for k, v in globals().items() if k.startswith("test_") and callable(v)]
    for fn in fns:
        fn()
    print(f"\n{len(fns)} verified-row tests passed")


if __name__ == "__main__":
    _run_all()
