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
    """The camera that is the heat's best is judged against the OTHER heats, exactly as if its twin
    were not in the Library, and the twin is never quoted."""
    earlier, twin = _row("H1", 45.40, T10), _row("CAM1", 45.00, T12)
    got = _standing([earlier, twin], 44.90, T12 + 20_000)       # 0.10 s quicker than its twin
    assert got == _standing([earlier], 44.90, T12 + 20_000), got
    assert got["kind"] == "beat" and got["prior"] == 45.40, got
    text = library.pb_standing_text(got, fmt_time)
    assert f"({fmt_time(45.00)})" not in text, text
    # The twin was switched on 40 s LATER and is the slower one: this file is not back-catalogue.
    got = _standing([earlier, _row("CAM1", 45.10, T12 + 40_000)], 45.00, T12)
    assert got["kind"] == "beat" and got["prior"] == 45.40, got
    # The only other row is a slower twin: this heat is the track's first session, said once.
    assert _standing([_row("CAM1", 45.10, T12)], 45.00, T12 + 20_000)["kind"] == "first"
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
    print("ok twin skipped:", text)


def test_one_heat_celebrates_once():
    """RULING R1 (coordinator, wave 28 review): when a twin of this heat is already in the Library
    with a best lap as good as this file's (quicker, or within the 0.07 s step), the heat has said
    it: no card, no "first session", no standing, no last-session clause, as a re-open. Only a
    file quicker than every twin by more than the step is the heat's best and says it again.
    Before: the slower camera (45.10 after 45.00) raised "New personal best! … 0.40 s faster"
    over a Library whose best was already 45.00, and two cameras each said "First session"."""
    earlier, twin = _row("H1", 45.50, T10), _row("CAM1", 45.00, T12)
    for best in (45.10, 45.05, 45.00, 44.95, 44.931):   # slower, within the step either side
        rows = [earlier, twin]
        assert _standing(rows, best, T12 + 20_000) is None, best
        assert library.pb_moment_for(True, {"entries": rows}, "Stadium", best, fingerprint_key="CAM2",
                                     date=DAY, start_ms=T12 + 20_000) is None, best
        assert _standing([twin], best, T12 + 20_000) is None, ("no second 'first'", best)
    # Quicker than its twin past the step: the heat's best, said once more against the other heats.
    got = _standing([earlier, twin], 44.92, T12 + 20_000)
    assert got["kind"] == "beat" and got["prior"] == 45.50, got
    assert _standing([twin], 44.92, T12 + 20_000)["kind"] == "first"
    # A twin the timing does not trust has said nothing: it silences nothing.
    got = _standing([earlier, _row("CAM1", 45.00, T12, verified=False)], 45.10, T12 + 20_000)
    assert got["kind"] == "beat" and got["prior"] == 45.50, got
    print("ok one heat, one celebration: the slower camera says nothing")


def test_three_cameras_are_one_rule_on_the_chart_and_in_the_debrief():
    """L4: a heat is the rows within 60 s of its EARLIEST row. Three rows at T, T+50 s, T+100 s are
    two heats ({T, T+50}, {T+100}) for the chart AND for the debrief: the debrief no longer calls
    T+50 a twin of T+100 while the chart chains all three into one."""
    rows = [_row("H1", 45.50, T10), _row("A", 45.30, T12), _row("B", 45.20, T12 + 50_000),
            _row("C", 45.00, T12 + 100_000)]
    assert library.pb_heats({"entries": rows}, "Stadium") == [0, 1, 1, 3]
    # C opened after A and B: B (50 s before it) is not its twin, so C's standing is against all
    # three others, a PB over B's 45.20.
    got = _standing(rows[:3], 45.00, T12 + 100_000, fp="C")
    assert got["kind"] == "beat" and got["prior"] == 45.20, got
    assert library.pb_standing_text(got, fmt_time).endswith(
        "0.20 s faster than your previous best (0:45.200)."), library.pb_standing_text(got, fmt_time)
    # ...and the chart counts the same two steps: the {A, B} heat's 45.20, then C's 45.00.
    summary = library.track_summary({"entries": rows}, "Stadium")
    assert summary["pb_count"] == 2, summary
    assert library.heat_rows({"entries": rows}, "Stadium", "C", T12 + 100_000) == []
    assert [e["fingerprint"] for e in
            library.heat_rows({"entries": rows}, "Stadium", "B", T12 + 50_000)] == ["A"]
    print("ok three cameras: one anchored rule for the chart and the debrief")


def test_the_ring_lands_on_the_row_that_holds_the_heat_s_best():
    """L2: twins 45.30 (started first) and 45.10 after a 45.50 heat: the ring is on 45.10."""
    idx = {"entries": [_row("H1", 45.50, T10), _row("A", 45.30, T12), _row("B", 45.10, T12 + 20_000)]}
    bests = [b for _d, _s, b in library.pb_points(idx, "Stadium")]
    assert library.pb_steps(bests, library.pb_heats(idx, "Stadium")) == [2]
    print("ok ring on the heat's best row")


def test_like_for_like_never_compares_a_row_with_its_own_twin():
    """L3: the Library's "Comparable with / Not like-for-like vs your best here" sentence. The
    twin holding the track's best is this row's own heat, so the sentence says nothing; when another
    heat holds the best, it is compared as before."""
    from test_debrief_landing import _APP

    from studio import session_record as sr
    from studio.library_dialog import LibraryDialog
    dry = {**sr.blank_record(), "conditions": "dry"}
    wet = {**sr.blank_record(), "conditions": "wet"}
    a, b = _row("A", 45.00, T12), _row("B", 45.10, T12 + 20_000)
    store = sr.put(sr.put(sr.empty_store(), "A", dry), "B", wet)
    for rows, want in (([_row("H1", 45.50, T10), a, b], ""),
                       ([_row("H1", 44.80, T10), a, b], "Not like-for-like")):
        sr.put(store, "H1", dry)
        dlg = LibraryDialog({"version": library.VERSION, "entries": rows}, lambda p: None,
                            records=store)
        try:
            line = dlg._comparability_text(b, sr.get(store, "B"))
            assert line.startswith(want) and (want or line == ""), (want, line)
        finally:
            dlg.close()
            dlg.deleteLater()
            _APP.processEvents()
    print("ok like-for-like: never against its own twin")


def test_the_clause_and_the_decision_share_the_definition():
    """`previous_session` skips exactly the rows `heat_rows` names: a camera 30 s before is
    skipped, a heat 2 min before is the previous session. Anchored (L4): rows 61 s and 59 s before
    are one heat anchored 61 s before, so this session is a heat of its own and the 59 s row is its
    previous session, as the chart groups them."""
    near, far = _row("CAM1", 45.0, T12 - 30_000), _row("H2", 45.2, T12 - 120_000)
    got = library.previous_session({"entries": [near, far]}, "Stadium", "CAM2", DAY, T12)
    assert got["fingerprint"] == "H2", got
    assert library.heat_rows({"entries": [near, far]}, "Stadium", "CAM2", T12) == [near]
    a, b = _row("H3", 45.2, T12 - 61_000), _row("H4", 45.0, T12 - 59_000)
    assert library.heat_rows({"entries": [a, b]}, "Stadium", "CAM2", T12) == []
    got = library.previous_session({"entries": [a, b]}, "Stadium", "CAM2", DAY, T12)
    assert got["fingerprint"] == "H4", got
    assert library.pb_heats({"entries": [a, b, _row("CAM2", 44.9, T12)]}, "Stadium") == [0, 0, 2]
    print("ok one definition: the clause skips what heat_rows names, as the chart groups")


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
    """The real window, jailed: an earlier heat, then the two cameras of a later heat in either
    order. The first camera opened states the heat's standing against the earlier heat; the second,
    as good as its twin, says nothing (R1). Then the cameras disagreeing: the stored twin made 0.20 s
    slower, the second camera IS the heat's best and says it once more, against the earlier heat."""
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

    def card_up(win):
        toast = getattr(win, "_pb_toast", None)
        return toast is not None and toast.isVisible()

    try:
        with tempfile.TemporaryDirectory(prefix="twin_rec_") as folder:
            recs = _recordings(folder)
            for order in (("heat1", "camA", "camB"), ("heat1", "camB", "camA"), "disagree"):
                names = ("heat1", "camA", "camB") if order == "disagree" else order
                with _fresh_app_support():
                    win = StudioWindow([])
                    win.resize(1440, 900)
                    win.show()
                    try:
                        lines, prev = {}, {}
                        for name in names:
                            if order == "disagree" and name == "camB":
                                # the first camera's stored best, 0.20 s slower: the two disagree
                                row = next(e for e in library.load()["entries"]
                                           if e["fingerprint"] == "GX9402")
                                library.upsert_and_save({**row, "best": row["best"] + 0.20})
                            _open(win, recs[name])
                            ctl = win.library_ctl
                            lines[name] = ctl.debrief_pb_line()
                            prev[name] = (ctl.previous_pb or {}).get("fingerprint")
                            if name == "heat1":
                                first = fmt_time(win.session.lap_time(win.session.best_lap_id()))
                        seen[order] = lines
                        said, quiet = names[1], names[2]
                        assert f"({first})" in (lines[said] or ""), (first, lines)
                        if order == "disagree":
                            # the quicker camera says it again, against heat 1, never its twin
                            assert lines[quiet] == lines[said], lines
                            assert prev[quiet] == "GX9401", prev
                        else:
                            assert lines[quiet] is None, lines
                            assert win.library_ctl.pb_standing is None
                            assert not card_up(win), "a second card for one heat"
                            status = win.statusBar().currentMessage() or ""
                            assert "personal best" not in status and " session" not in status, status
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
    print("ok real window, both orders and disagreeing:", seen[("heat1", "camA", "camB")])


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} TWO-CAMERA TESTS PASSED")
