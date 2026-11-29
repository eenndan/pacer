"""Two cameras on one heat are one heat to the personal-best decision too (cool/two-cameras-one-heat).

WHY. Two recordings of the SAME heat (two cameras on one kart: same track, same direction, starts
seconds apart) were, to the PB comparison, an earlier and a later session. Opening the second
camera's file after the first measured it against the first: "level with your personal best"
(its twin's lap), "0.10 s off your personal best there" when its best lap was a little slower,
"New personal best!" over its twin when it was quicker, and, when the second camera had been
switched on a few seconds EARLIER, the first camera's file read as back-catalogue ("before your
later sessions"). #747 already skipped such a row for the "than your previous session" clause.

RULING (coordinator, wave 28): a Library row that starts within 60 s of this session's start at the
same track and direction is the same heat. It is neither the previous best to beat nor a session to
be behind: the standing is computed against the best of the OTHER heats, and the sentence does not
mention the twin. One definition, `library.same_heat`, serves the clause and the PB decision.

Pinned here:
  1. `same_heat`: within 60 s, same track, not known to run the other way; a row or a session with
     no clock is never one;
  2. the standing, the moment and the previous-PB row skip the twin in every case it used to decide
     (a few ms quicker, 0.10 s quicker, slower, equal, started later, the only other row), and a
     heat 61 s away still decides;
  3. on the real window, jailed: an earlier heat, then two cameras of a later heat opened in both
     orders: each camera's sentence is the same sentence, against the earlier heat; File ▸ Library…
     lists the twins as two rows.

Run: python tests/test_two_cameras_one_heat.py
"""
import datetime as dt
import os
import shutil
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")

from studio import library  # noqa: E402
from studio._signal import fmt_time  # noqa: E402

DAY = "2026-06-01"
T10, T12 = 1780308000000, 1780315200000      # 10:00 and 12:00 UTC on 1 Jun 2026


def _row(fp, best, start_ms, track="Stadium", **kw):
    e = {"fingerprint": fp, "stem": fp, "track": track, "date": DAY, "lap_count": 12,
         "best": best, "theoretical": best - 0.3, "verified": True, "degraded": False,
         "dropout": False, "paths": [f"/nowhere/{fp}.MP4"], **kw}
    if start_ms is not None:
        e["start_ms"] = start_ms
    return e


def _standing(rows, best, start_ms, fp="CAM2"):
    return library.pb_standing_for(True, {"entries": rows}, "Stadium", best, fingerprint_key=fp,
                                   date=DAY, start_ms=start_ms)


# ------------------------------------------------------------------------- 1. one definition
def test_same_heat_is_one_minute_one_track_one_way():
    twin = _row("CAM1", 45.0, T12)
    assert library.same_heat(twin, "Stadium", T12 + 20_000)
    assert library.same_heat(twin, "Stadium", T12 - 60_000, 1)          # 60 s exactly: one heat
    assert not library.same_heat(twin, "Stadium", T12 + 60_001)         # a minute and a ms
    assert not library.same_heat(twin, "Elsewhere", T12 + 20_000)
    assert not library.same_heat({**twin, "rotation": -1}, "Stadium", T12 + 20_000, 1)
    assert library.same_heat({**twin, "rotation": -1}, "Stadium", T12 + 20_000, None)
    assert not library.same_heat(_row("CAM1", 45.0, None), "Stadium", T12), "no clock, no twin"
    assert not library.same_heat(twin, "Stadium", None)
    print("ok same_heat: 60 s, one track, one way; no clock, no twin")


# ------------------------------------------------------------- 2. the PB decision skips the twin
def test_the_twin_is_never_the_bar_nor_a_session_to_be_behind():
    earlier, twin = _row("H1", 45.40, T10), _row("CAM1", 45.00, T12)
    said = {}
    for best in (44.97, 44.90, 45.10, 45.00):     # a few ms quicker, 0.10 quicker, slower, equal
        got = _standing([earlier, twin], best, T12 + 20_000)
        # exactly what it says with the twin not in the Library at all
        assert got == _standing([earlier], best, T12 + 20_000), (best, got)
        assert got["kind"] == "beat" and got["prior"] == 45.40, (best, got)
        text = library.pb_standing_text(got, fmt_time)
        assert f"({fmt_time(45.00)})" not in text, text     # the twin is never quoted
        said[best] = text
    # The twin was switched on 40 s LATER: this session is not back-catalogue.
    got = _standing([earlier, _row("CAM1", 45.00, T12 + 40_000)], 45.10, T12)
    assert got["kind"] == "beat" and got["prior"] == 45.40, got
    # The only other row is the twin: this heat is the track's first session.
    assert _standing([twin], 45.10, T12 + 20_000)["kind"] == "first"
    # The PB card's moment and the "Compare with your PB" row skip it too.
    moment = library.pb_moment_for(True, {"entries": [earlier, twin]}, "Stadium", 44.90,
                                   fingerprint_key="CAM2", date=DAY, start_ms=T12 + 20_000)
    assert moment["kind"] == "beat" and moment["prior"] == 45.40, moment
    prev = library.previous_pb({"entries": [earlier, twin]}, "Stadium", "CAM2", DAY, T12 + 20_000)
    assert prev["fingerprint"] == "H1", prev
    # A heat 61 s away is another heat, and still the bar.
    got = _standing([earlier, _row("H2", 45.00, T12 - 61_000)], 45.10, T12)
    assert got["kind"] == "behind" and got["prior"] == 45.00, got
    # A re-open of this recording stays silent (its own row is not a twin to drop).
    assert _standing([earlier, twin, _row("CAM2", 44.90, T12 + 20_000)], 44.90,
                     T12 + 20_000) is None
    print("ok twin skipped:", said[44.90])


def test_the_clause_and_the_decision_share_the_definition():
    """`previous_session` skips exactly what `same_heat` names: a camera 59 s before is skipped, a
    heat 61 s before is the previous session."""
    near, far = _row("CAM1", 45.0, T12 - 59_000), _row("H2", 45.2, T12 - 61_000)
    got = library.previous_session({"entries": [near, far]}, "Stadium", "CAM2", DAY, T12)
    assert got["fingerprint"] == "H2", got
    assert library.same_heat(near, "Stadium", T12) and not library.same_heat(far, "Stadium", T12)
    print("ok one definition: the clause skips what same_heat names")


def test_the_library_counts_a_heat_once():
    """The Library keeps both rows (two dots on the PB chart: two recordings), but a heat sets a PB
    once and the trend reads the heat against the OTHER heats. Before: twins 0.10 s apart (two
    cameras disagreeing) were "2 PBs" with two rings, and agreeing twins read a 0.45 s improvement
    on the earlier heat as "level" (the latest camera against its own twin)."""
    from test_debrief_landing import _APP

    from studio.library_dialog import LibraryDialog
    for b, word in ((44.95, "improving"), (44.85, "improving")):
        idx = {"version": library.VERSION, "entries": [
            _row("H1", 45.40, T10), _row("CAM1", 44.95, T12), _row("CAM2", b, T12 + 20_000)]}
        assert len(library.pb_points(idx, "Stadium")) == 3
        assert library.pb_heats(idx, "Stadium") == [0, 1, 1]
        summary = library.track_summary(idx, "Stadium")
        assert (summary["pb_count"], summary["trend"]) == (1, word), (b, summary)
        dlg = LibraryDialog(idx, lambda paths: None)
        try:
            dlg._show_pb("Stadium")
            rings = dlg._pb_rings.getData()[0]
            assert rings is not None and len(rings) == 1, (b, rings)
            assert "1 PB ringed" in dlg._pb_title.text(), dlg._pb_title.text()
        finally:
            dlg.close()
            dlg.deleteLater()
            _APP.processEvents()
    # A heat 61 s away is another heat: its PB counts.
    idx = {"entries": [_row("H1", 45.40, T10), _row("H2", 44.95, T12), _row("H3", 44.85, T12 + 61_000)]}
    assert library.track_summary(idx, "Stadium")["pb_count"] == 2
    print("ok library: two rows, one heat, one PB ring; trend against the other heats")


# ------------------------------------------------------------------- 3. the real window, jailed
def _recordings(folder):
    """An earlier heat (10:00, a seed of its own) and the later heat filmed twice: one recording
    under two GoPro numbers and two clocks, 12:00:00 and 12:00:20."""
    from studio.dev import make_demo as md
    from studio.dev import synth_gopro as sg
    keep = (sg.RECORDING_NUMBER, sg.START_UTC)
    out = {}
    try:
        for name, number, seed, start in (
                ("heat1", 9401, md.DEMO_SEED + 3, dt.datetime(2026, 6, 1, 10, 0, 0, tzinfo=dt.UTC)),
                ("camA", 9402, md.DEMO_SEED, dt.datetime(2026, 6, 1, 12, 0, 0, tzinfo=dt.UTC)),
                ("camB", 9403, md.DEMO_SEED, dt.datetime(2026, 6, 1, 12, 0, 20, tzinfo=dt.UTC))):
            sg.RECORDING_NUMBER, sg.START_UTC = number, start
            rec = sg.generate(os.path.join(folder, "gen", name), seed, md.DEMO_LAPS, chapters=1,
                              origin=md.DEMO_ORIGIN, habit=md.DEMO_HABIT)
            path = os.path.join(folder, name, os.path.basename(rec.paths[0]))
            os.makedirs(os.path.dirname(path))
            shutil.move(rec.paths[0], path)
            out[name] = path
    finally:
        sg.RECORDING_NUMBER, sg.START_UTC = keep
    return out


def test_two_cameras_opened_in_either_order_read_one_heat():
    from PySide6.QtWidgets import QMessageBox
    from test_debrief_landing import _APP, _fresh_app_support, _open

    from studio import sidecar
    from studio.app import StudioWindow
    from studio.library_dialog import LibraryDialog

    boxes = {k: getattr(QMessageBox, k) for k in ("critical", "warning", "information", "question")}
    for k in boxes:
        setattr(QMessageBox, k, staticmethod(lambda *a, **_kw: (_ for _ in ()).throw(
            AssertionError(f"a modal opened: {a[1:3]}"))))
    saved = sidecar.save
    sidecar.save = lambda *a, **k: None
    seen = {}
    try:
        with tempfile.TemporaryDirectory(prefix="twin_rec_") as folder:
            recs = _recordings(folder)
            for order in (("heat1", "camA", "camB"), ("heat1", "camB", "camA")):
                with _fresh_app_support():
                    win = StudioWindow([])
                    win.resize(1440, 900)
                    win.show()
                    try:
                        lines, prev = {}, {}
                        for name in order:
                            _open(win, recs[name])
                            ctl = win.library_ctl
                            lines[name] = ctl.debrief_pb_line()
                            prev[name] = (ctl.previous_pb or {}).get("fingerprint")
                            if name == "heat1":
                                first = fmt_time(win.session.lap_time(win.session.best_lap_id()))
                        seen[order] = lines
                        # Each camera says the same sentence, against heat 1, never its twin.
                        assert lines["camA"] == lines["camB"], lines
                        assert f"({first})" in lines["camB"], (first, lines)
                        assert prev["camA"] == prev["camB"] == "GX9401", prev
                        rows = library.load()["entries"]
                        assert sorted(e["fingerprint"] for e in rows) == [
                            "GX9401", "GX9402", "GX9403"], rows
                        dlg = LibraryDialog(library.load(), lambda paths: None)
                        try:
                            dlg.show()
                            _APP.processEvents()
                            assert dlg.table.rowCount() == 3, dlg.table.rowCount()   # two rows kept
                        finally:
                            dlg.close()
                            dlg.deleteLater()
                            _APP.processEvents()
                    finally:
                        win.close()
                        win.deleteLater()
                        _APP.processEvents()
    finally:
        sidecar.save = saved
        for k, fn in boxes.items():
            setattr(QMessageBox, k, fn)
    print("ok real window, both orders:", seen[("heat1", "camA", "camB")]["camB"])


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} TWO-CAMERA TESTS PASSED")
