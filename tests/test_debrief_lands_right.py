"""Where the first-open debrief lands, and when (QA round 2, 2026-09-26: LOOK-1, NEW-3b, NEW-4, NEW-6;
round 3: EVAL-2; round 4: CODE-1).

WHY, finding by finding, each measured on the owner's own recordings:
  * LOOK-1: leaving the debrief by a TAB click ended the debrief but kept the lap panel maximized,
    so "Laps" gave a full-window table with no video, map or charts, and the "Esc returns…" line
    had gone with the lead. A tab click now leaves it the way Esc does.
  * NEW-3b: at a circuit Pacer does not know, the loader fits the start line itself. On his MK
    layout that fit sat where the track crosses itself (laps off by up to ±2.6 s, a 1:49.5 "lap"
    valid), and the first open still landed maximized over the one map that could fix it. The
    verdict now waits for trusted timing, as it waits for the whole recording (#420): the map and
    its cue stay on screen, and the status bar says what waits.
  * NEW-4: once he placed the line and saved the track, nothing was decided again: no PB line, no
    "first session", no focus list, so the between-sessions loop never started at a new circuit.
    The drag is now the verdict's moment (the debrief lands, once), and the name completes it (the
    PB standing against the OTHER recordings at that track, and the focus promotion) without a
    second landing. A re-open lands nowhere (pinned once, by test_library's verdict table and
    test_debrief_landing's journey).
  * CODE-1: Add sector (or Clear sectors) re-segments through the same path as the drag, and it
    confirmed the loader's line unmoved: a verified Library row and the debrief, decided on the fit
    NEW-3b had just stopped trusting. Only a start line that moved confirms now.
  * NEW-6: Open demo wrote "First session logged at Synthetic demo circuit", a Library row, a focus
    list and an Open Recent entry. The demo is not his driving.
  * EVAL-2: that fix (#424) returned before the first-open flag was set, so the demo never showed the
    debrief, the loop an evaluator opens it to see (measured on v0.5.0: tab "Laps", both doors). It
    lands there on every open now and still keeps nothing: its lead says so, its focus list lives
    in memory, and his own list at the same circuit is neither read nor written.

The journeys drive the real StudioWindow over synthetic recordings of the built-in demo circuit,
jailed in a fresh app-support directory; "a circuit Pacer does not know" is that circuit taken out
of `track_db.SEED` in this process only, which is how the QA lane simulated a new track.

Run: python tests/test_debrief_lands_right.py   (~25 s)
"""
import contextlib
import os
import shutil
import sys
import tempfile

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from _qtwait import pump_until  # noqa: E402
from test_debrief_landing import (  # noqa: E402
    _APP,
    _fresh_app_support,
    _open,
    _settle,
    _two_recordings,
    three_habits,
)

_DEMO_CIRCUIT = "Synthetic demo circuit"


@contextlib.contextmanager
def _window():
    from PySide6.QtWidgets import QMessageBox

    from studio.app import StudioWindow

    def _no_modal(*args, **_kwargs):
        raise AssertionError(f"a modal opened: {args[1:3]}")

    boxes = {k: getattr(QMessageBox, k) for k in ("critical", "warning", "information", "question")}
    for k in boxes:
        setattr(QMessageBox, k, staticmethod(_no_modal))
    win = StudioWindow([])
    win.resize(1440, 900)
    win.show()
    try:
        yield win
    finally:
        win.close()
        win.deleteLater()
        _APP.processEvents()
        for k, fn in boxes.items():
            setattr(QMessageBox, k, fn)


@contextlib.contextmanager
def _unknown_circuit():
    """The demo circuit taken out of the built-in seed: its recordings open on the loader's own
    auto-fitted start line, as a circuit Pacer has never seen does."""
    from studio import track_db
    seed = list(track_db.SEED)
    line = next(e["start"] for e in seed if e["name"] == _DEMO_CIRCUIT)
    track_db.SEED[:] = [e for e in seed if e["name"] != _DEMO_CIRCUIT]
    try:
        yield line
    finally:
        track_db.SEED[:] = seed


def _grid_visible(view) -> bool:
    """Video, map and charts all have pixels: nothing is maximized and no splitter is collapsed."""
    sizes = [view._main_splitter.sizes(), view._left_splitter.sizes(), view._right_splitter.sizes()]
    return view._maximized_panel is None and all(s > 0 for row in sizes for s in row)


def _rows():
    from studio import library
    return {e["fingerprint"]: e for e in library.load().get("entries", [])}


def _drag_start_line(win, line) -> None:
    """Place the start line the way a drag's release commits it: the map's own handles moved onto
    `line` (lat/lon), then the map emits its current lines (CentralView._on_lines)."""
    import pacer
    from studio.session import Seg
    pts = []
    for lat, lon in line:
        v = win.session.cs.local(pacer.GPSSample(lat=lat, lon=lon, altitude=0))
        pts.append((float(v[0]), float(v[1])))
    (x1, y1), (x2, y2) = pts
    win.view.map._rebuild(Seg(x1, y1, x2, y2), [])
    win.view.map._emit()
    _settle(0.3)


def _load(win, path: str) -> None:
    """Load one file the way Open demo does (`StudioWindow._load`, not the GoPro-recording door)."""
    done = {"v": False}
    conn = win.loadFinished.connect(lambda: done.__setitem__("v", True))
    win._load([path])
    pump_until(lambda: done["v"], 120, f"{path} to load")   # the 12000 x 0.01 s it replaces
    win.loadFinished.disconnect(conn)
    assert done["v"], f"{path} did not load"
    _settle(0.4)


def _count_landings(win) -> list:
    """Wrap the view's show_debrief so every landing is counted (the view is rebuilt per load)."""
    calls = []
    real = win.view.show_debrief

    def counted(*args, **kwargs):
        calls.append(args)
        return real(*args, **kwargs)
    win.view.show_debrief = counted
    return calls


# ------------------------------------------------------------------------------------ LOOK-1
def test_a_tab_click_leaves_the_debrief_for_the_grid():
    with tempfile.TemporaryDirectory(prefix="landsright_") as folder, _fresh_app_support(), \
            _window() as win:
        a, _b = _two_recordings(folder)
        _open(win, a)
        view = win.view
        assert view.is_debrief() and view._maximized_panel is view._table_panel, "no landing"
        view.tab_bar.setCurrentIndex(0)             # a click on "Laps"
        _settle(0.2)
        assert not view.is_debrief(), "the tab click did not end the debrief"
        assert _grid_visible(view), (
            "a tab click left the lap panel full-window: no video, map or charts",
            view._maximized_panel, view._main_splitter.sizes(), view._left_splitter.sizes())
        assert view.tab_bar.currentIndex() == 0, "the page the driver chose"
    print("ok LOOK-1: a tab click leaves the debrief for the grid, on the tab clicked")


# --------------------------------------------------------------------------- NEW-3b / NEW-4
def test_an_unknown_circuit_waits_for_the_line_then_lands_once():
    from PySide6.QtWidgets import QInputDialog

    from studio import focus
    from studio.library_controller import NAME_WAIT_LINE
    name = "Test circuit"
    ask = QInputDialog.getText
    QInputDialog.getText = staticmethod(lambda *a, **k: (name, True))
    try:
        with tempfile.TemporaryDirectory(prefix="landsright_") as folder, _fresh_app_support(), \
                _unknown_circuit() as line, _window() as win:
            a, _b = _two_recordings(folder)
            _open(win, a)
            view = win.view
            landings = _count_landings(win)
            assert not win.session.timing_verified and win.session.track_name is None
            # 1. The first open decides nothing on the loader's own line: the grid, the map and its
            #    cue, and a notice that says what waits.
            assert not view.is_debrief() and _grid_visible(view), (
                "the first open on an auto-fitted line landed over the map", view._maximized_panel)
            assert "your PB and debrief wait for it" in win.statusBar().currentMessage(), \
                win.statusBar().currentMessage()
            assert win.library_ctl.waiting_for_line and not _rows(), _rows()
            assert win._pb_toast is None
            # 1b. A SECTOR edit is not that answer (CODE-1, QA r4). Add sector and Clear sectors
            #     re-segment through the same _on_lines as a drag, and each used to confirm the
            #     loader's own line: a verified row, the debrief, the verdict decided on it. The
            #     start line did not move, so nothing is decided and the notice still says why.
            for gesture in (view.map._add_sector, view.map._reset_sectors):
                gesture()
                _settle(0.3)
                name_ = gesture.__name__
                assert not win.session.timing_verified, f"{name_} confirmed the fitted start line"
                assert win.library_ctl.waiting_for_line and not _rows(), (name_, _rows())
                assert landings == [] and not view.is_debrief(), (name_, landings)
                assert "your PB and debrief wait for it" in win.statusBar().currentMessage(), \
                    (name_, win.statusBar().currentMessage())
            # 2. The drag that places the line is the verdict's moment: it lands, once.
            _drag_start_line(win, line)
            assert win.session.timing_verified and win.session.track_name is None
            assert len(landings) == 1 and view.is_debrief(), (landings, view.is_debrief())
            assert view._maximized_panel is view._table_panel
            lead = view.opportunities.debrief_block.full_text()
            assert NAME_WAIT_LINE in lead, lead
            (row,) = _rows().values()
            assert row["verified"] and row["track"] is None, row
            assert row["best"] == win.session.lap_time(win.session.best_lap_id()), row
            assert "unnamed circuit" in win.statusBar().currentMessage()
            assert focus.load()["lists"] == [], "a focus list with no track to keep it under"
            short = view.opportunities.shortlist_cids()
            # A second edit is not a second verdict.
            _drag_start_line(win, line)
            assert len(landings) == 1, landings
            # 3. Save as track names it: the PB standing and the focus list, no second landing.
            win._save_as_track()
            _settle(0.2)
            assert len(landings) == 1, ("Save as track landed a second time", landings)
            lead = view.opportunities.debrief_block.full_text()
            assert f"First session logged at {name}" in lead, lead
            assert [i.cid for i in focus.for_track(focus.load(), name)] == short, short
            assert _rows()[row["fingerprint"]]["track"] == name
            # A re-open is not a first open: no step here (FIRST-OPEN-LOOP-17). The row above is
            # keyed by the load's own `_keyed_entry`; the rule is test_library's verdict table
            # (REOPEN even unverified), on the real window test_debrief_landing's journey.
    finally:
        QInputDialog.getText = ask
    print(f"ok NEW-3b/NEW-4/CODE-1: grid + cue on the fitted line through Add and Clear sector, "
          f"one landing on the drag, "
          f"'First session logged at {name}' and {short} on the name")


def test_save_as_track_on_the_fitted_line_decides_it_all_at_once():
    """Naming the circuit without a drag trusts the line the loader fitted (the prompt says so), so
    it is the verdict's moment on its own: one landing, with the PB line and the focus list."""
    from PySide6.QtWidgets import QInputDialog

    from studio import focus
    name = "Named at once"
    ask = QInputDialog.getText
    QInputDialog.getText = staticmethod(lambda *a, **k: (name, True))
    try:
        with tempfile.TemporaryDirectory(prefix="landsright_") as folder, _fresh_app_support(), \
                _unknown_circuit(), _window() as win:
            a, _b = _two_recordings(folder)
            _open(win, a)
            landings = _count_landings(win)
            assert not win.view.is_debrief()
            win._save_as_track()
            _settle(0.2)
            assert len(landings) == 1 and win.view.is_debrief(), landings
            lead = win.view.opportunities.debrief_block.full_text()
            assert f"First session logged at {name}" in lead, lead
            assert focus.for_track(focus.load(), name), "no focus list at the named circuit"
            assert not win.library_ctl.waiting_for_name
    finally:
        QInputDialog.getText = ask
    print("ok NEW-4: Save as track on the fitted line lands once, PB line and focus list included")


def test_a_refused_write_at_the_drag_keeps_the_verdict_for_the_next_one():
    """CODE-6 (QA r4, FIRST-OPEN-LOOP-6). The drag that placed the line decided the verdict, and the
    disk refused its row: every flag was already reset, so the NEXT drag took the plain refresh and
    wrote the row with no verdict. The recording was known from then on and never got its debrief.
    The refusal is a state now (WRITE_FAILED): the notice says the library is unwritable, nothing
    lands, and the next drag decides it again, once, writing the row."""
    from studio import library
    from studio.library import Verdict
    # What the notice says for the disk's ENOSPC (wave 48: the cause the errno gives, not
    # "check permissions").
    LIBRARY_UNWRITABLE_NOTICE = ("this session couldn't be added to your library — no space left "
                                 "on the disk; the Library and PB history won't include it")
    real = library.upsert_and_save
    refusals = []

    def refuse_once(*args, **kwargs):
        if not refusals:
            refusals.append(args)
            raise OSError(28, "No space left on device")
        return real(*args, **kwargs)
    with tempfile.TemporaryDirectory(prefix="landsright_") as folder, _fresh_app_support(), \
            _unknown_circuit() as line, _window() as win:
        a, _b = _two_recordings(folder)
        _open(win, a)
        landings = _count_landings(win)
        assert win.library_ctl.waiting_for_line and not _rows()
        library.upsert_and_save = refuse_once
        try:
            _drag_start_line(win, line)
            assert refusals and not _rows(), _rows()
            assert not win.library_ctl.opened_new
            assert LIBRARY_UNWRITABLE_NOTICE in (win.statusBar().currentMessage() or ""), \
                win.statusBar().currentMessage()
            assert landings == [] and not win.view.is_debrief(), landings
            assert win._pb_toast is None
            _drag_start_line(win, line)
        finally:
            library.upsert_and_save = real
        assert len(landings) == 1 and win.view.is_debrief(), (
            "the verdict the refused write held never landed", landings,
            getattr(win.library_ctl, "verdict", None))
        (row,) = _rows().values()
        assert row["verified"], row
        assert win.library_ctl.verdict is Verdict.WAIT_NAME, win.library_ctl.verdict
        assert win.library_ctl.opened_new and win.library_ctl.waiting_for_name
        assert LIBRARY_UNWRITABLE_NOTICE not in (win.statusBar().currentMessage() or "")
        _drag_start_line(win, line)
        assert len(landings) == 1, ("a third drag landed again", landings)
    print("ok CODE-6: a refused row at the drag says so, lands nothing, and the next drag lands once")


def test_a_refused_write_at_the_load_shows_its_card_once():
    """CODE-6's other door (review of #529): a first open on a KNOWN circuit whose row the disk
    refused at load. QA W4 REG-2: that load showed "First session logged here" beside the notice
    that the session couldn't be added to the library, and again on every refused open — a claim
    the row was logged when it was not. A refused load now shows NO card; the moment belongs to the
    row, so the retry that writes it (here a drag, with nothing ranked: no debrief to carry it)
    shows the card ONCE. (REG-3, the load's card left over the retry's debrief, goes with it.) Its
    own window: the circuit is known here, where the journey above needs it unknown."""
    from studio import library
    from studio.library import Verdict
    real = library.upsert_and_save
    refusals = []

    def refuse_twice(*args, **kwargs):
        if len(refusals) < 2:
            refusals.append(args)
            raise OSError(28, "No space left on device")
        return real(*args, **kwargs)
    from studio import track_db
    line = next(e["start"] for e in track_db.SEED if e["name"] == _DEMO_CIRCUIT)
    with tempfile.TemporaryDirectory(prefix="landsright_") as folder, _fresh_app_support(), \
            _window() as win:
        a, _b = _two_recordings(folder)
        ctl = win.library_ctl
        cards = []
        real_card = ctl.show_pb_moment
        ctl.show_pb_moment = lambda moment: (cards.append(moment), real_card(moment))[1]
        library.upsert_and_save = refuse_twice
        try:
            for n in (1, 2):                                 # every refused open, not only the first
                _open(win, a)
                assert len(refusals) == n and not _rows(), (refusals, _rows())
                assert ctl.verdict is Verdict.WRITE_FAILED and win._library_unwritable, ctl.verdict
                assert not cards and win._pb_toast is None and not win.view.is_debrief(), (
                    "a refused load claimed the session was logged", n, cards)
        finally:
            library.upsert_and_save = real
        win.view.opportunities.shortlist_cids = lambda: []    # nothing ranked: no debrief
        _drag_start_line(win, line)
        assert len(_rows()) == 1 and ctl.verdict is Verdict.DECIDED, (_rows(), ctl.verdict)
        assert len(cards) == 1 and cards[0]["kind"] == "first", (
            "the retry that wrote the row did not show its card once", cards)
        # ...and it is still up: the edit ends the card it outdated BEFORE the retry raises this
        # one (W52: `clear_pb_card` is connected ahead of `refresh_library_entry`).
        assert _card_up(win), "the drag's own edit took down the card its verdict raised"
        _drag_start_line(win, line)                           # decided now: nothing again
        assert len(cards) == 1, cards
    print("ok CODE-6: a refused load shows no card; the retry that writes the row shows it once")


# ------------------------------------------------------------------------------ NEW-6 / EVAL-2
def _files(root: str) -> list[str]:
    """Every file under `root`, relative: the jail's whole state, not just the stores we thought of."""
    return sorted(os.path.relpath(os.path.join(d, n), root)
                  for d, _dirs, names in os.walk(root) for n in names)


@contextlib.contextmanager
def _demo_env(path: str):
    saved = os.environ.get("PACER_DEMO_MP4")
    os.environ["PACER_DEMO_MP4"] = path
    try:
        yield
    finally:
        if saved is None:
            os.environ.pop("PACER_DEMO_MP4", None)
        else:
            os.environ["PACER_DEMO_MP4"] = saved


def test_the_demo_lands_on_its_debrief_and_keeps_nothing():
    """Both places the demo resolves from, the app-support cache and PACER_DEMO_MP4: every open
    lands on the debrief, and the jail holds nothing afterwards but the demo it was given."""
    from studio import demo, focus
    from studio import library_controller as lc
    with tempfile.TemporaryDirectory(prefix="landsright_") as folder, \
            _fresh_app_support() as support:
        a, b = _two_recordings(folder)
        cached = demo.demo_cache_path()
        os.makedirs(os.path.dirname(cached), exist_ok=True)
        shutil.copyfile(a, cached)
        given = _files(support)
        with _demo_env(b):
            for path in (cached, b):
                with _window() as win:
                    _load(win, path)
                    view, opp = win.view, win.view.opportunities
                    short = opp.shortlist_cids()
                    assert short and view.is_debrief(), ("the demo did not land on its debrief",
                                                         path, view.tab_bar.currentIndex())
                    assert view._maximized_panel is view._table_panel
                    lead = opp.debrief_block.full_text()
                    assert lead.startswith(lc.DEMO_DEBRIEF_LINE), lead
                    assert "logged" not in lead and "for next time" not in lead, lead
                    assert opp.focus_block.cids() == short, (opp.focus_block.cids(), short)
                    assert win._pb_toast is None
                    # The list's gestures work on the demo, in memory, and the lead follows them.
                    win.library_ctl.focus_remove(short[0])
                    assert opp.focus_block.cids() == short[1:], opp.focus_block.cids()
                    assert f"C{short[0]}" not in opp.debrief_block.full_text()
                    win.library_ctl.sync_record_action()
                    assert not win._record_action.isEnabled()
                    assert win._record_action.toolTip() == lc.LibraryController._DEMO_RECORD_REASON
                    # A re-open is a first open again, from nothing: the Remove above is gone.
                    _load(win, path)
                    assert win.view.is_debrief(), "a re-open of the demo did not land"
                    assert win.view.opportunities.focus_block.cids() == short
                    assert _files(support) == given, ("the demo wrote into app-support",
                                                      _files(support))
                    assert not _rows() and win.library_ctl._recent_entries() == []
                    assert focus.load()["lists"] == [], focus.load()
    print(f"ok EVAL-2: the demo (cache and env) lands on its debrief, {short} in memory, again on a "
          "re-open; no row, PB, focus list, record or Open Recent entry")


def test_the_demo_opened_from_the_welcome_never_reaches_the_library():
    """cool/welcome-screen review: the welcome's demo button on a first visit (the clip cached, so
    nothing is fetched), then the gesture that re-writes a row — Save as track and a line drag call
    `refresh_library_entry`. That later write is guarded only by `_library_excludes`' demo check
    (the load path returns before it), and no test reached it: the demo must still have no row, and
    the welcome it hands back must still be the first-visit one."""
    from studio import demo, library
    with tempfile.TemporaryDirectory(prefix="landsright_") as folder, _fresh_app_support():
        a, _b = _two_recordings(folder)
        cached = demo.demo_cache_path()
        os.makedirs(os.path.dirname(cached), exist_ok=True)
        shutil.copyfile(a, cached)
        with _window() as win:
            welcome = win.centralWidget()
            assert welcome.recent_rows == [] and welcome.primary_btn is welcome.demo_btn
            done = {"v": False}
            conn = win.loadFinished.connect(lambda: done.__setitem__("v", True))
            welcome.demo_btn.click()
            pump_until(lambda: done["v"], 120, "the demo to load from the welcome")
            win.loadFinished.disconnect(conn)
            assert done["v"], "the demo did not load from the welcome"
            _settle(0.4)
            win.library_ctl.refresh_library_entry()
            assert not _rows(), ("the demo reached the Library", list(_rows()))
            assert not os.path.exists(library.library_path()) or \
                library.load()["entries"] == []
            win._show_welcome()
            assert win.centralWidget().recent_rows == [], "the welcome gained the demo"
    print("ok: the demo opened from the welcome, then re-written by a gesture, keeps no row")


def test_the_walkthrough_says_what_the_demo_keeps_in_the_apps_words():
    """docs/FIRST_LAP.md tells a reader what the demo's debrief will say it keeps; the app's line is
    the source, so an edit to one cannot leave the other promising something else."""
    from studio.library_controller import DEMO_DEBRIEF_LINE
    kept = DEMO_DEBRIEF_LINE.split("nothing is saved: ", 1)[1].rstrip(".")
    guide = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "docs",
                         "FIRST_LAP.md")
    with open(guide, encoding="utf-8") as f:
        text = " ".join(f.read().split())   # the guide wraps its lines at 100 columns
    assert f"keeps nothing: {kept}." in text, (kept, "docs/FIRST_LAP.md no longer says it")
    print(f"ok EVAL-2: the walkthrough says the demo keeps nothing: {kept!r}")


def test_the_demo_never_reads_or_writes_his_focus_list():
    """His own recording of the same circuit first: its debrief writes his list and he keeps two of
    the three. The demo then promotes its own three, reading nothing of his, and a gesture on its
    list leaves his store byte for byte; back on his recording, the list is his two."""
    from studio import demo, focus
    with tempfile.TemporaryDirectory(prefix="landsright_") as folder, _fresh_app_support():
        mine, other = _two_recordings(folder)
        cached = demo.demo_cache_path()
        os.makedirs(os.path.dirname(cached), exist_ok=True)
        shutil.copyfile(other, cached)
        with _window() as win:
            _load(win, mine)
            short = win.view.opportunities.shortlist_cids()
            assert win.view.is_debrief() and len(short) > 1, short
            win.library_ctl.focus_remove(short[0])
            his = [i.cid for i in focus.for_track(focus.load(), _DEMO_CIRCUIT)]
            assert his == short[1:], his
            with open(focus.focus_path(), "rb") as f:
                stored = f.read()
            _load(win, cached)
            assert win.view.is_debrief(), "the demo did not land on its debrief"
            assert win.view.opportunities.focus_block.cids() == short, (
                "the demo's list is not its own three: it read his",
                win.view.opportunities.focus_block.cids())
            win.library_ctl.focus_remove(short[1])
            with open(focus.focus_path(), "rb") as f:
                assert f.read() == stored, "a gesture on the demo's list wrote his focus.json"
            _load(win, mine)
            assert not win.view.is_debrief(), "his re-open landed"
            assert win.view.opportunities.focus_block.cids() == his, (
                "his list after the demo", win.view.opportunities.focus_block.cids(), his)
    print(f"ok EVAL-2: his list {his} at the demo's circuit, untouched by the demo's own {short}")


# ------------------------------------------------------------ the PB card and a timing edit
def _unranked_recording(folder: str) -> str:
    """A first open that lands on the CARD, not the debrief: seven laps of the demo circuit with
    no habit, so no corner is ranked (`LibraryController.landing` is None) and the load's tail
    raises "First session logged here" instead. Its own recording number and start clock."""
    import datetime as dt

    from studio.dev import make_demo
    from studio.dev import synth_gopro as sg
    keep = (sg.RECORDING_NUMBER, sg.START_UTC)
    try:
        sg.RECORDING_NUMBER = 7521
        sg.START_UTC = dt.datetime(2026, 10, 2, 10, 0, tzinfo=dt.UTC)
        return sg.generate(folder, 501, 7, chapters=1, origin=make_demo.DEMO_ORIGIN).paths[0]
    finally:
        sg.RECORDING_NUMBER, sg.START_UTC = keep


def _move_start_line(win, frac: float) -> None:
    """A start-line drag's commit, onto the racing line `frac` of the way round the lap: the map's
    handle rebuilt there and the map's lines emitted (CentralView._on_lines), sectors kept."""
    m = win.view.map
    _, sectors = m._current()
    m._rebuild(win.view.session._sector_seg_at(frac), sectors)
    m._emit()
    _settle(0.4)


def _card_up(win) -> bool:
    import shiboken6
    card = win._pb_toast
    return card is not None and shiboken6.isValid(card) and card.isVisible()


def test_a_timing_edit_ends_the_pb_card():
    """W52: the card quotes the best lap the load timed ("… best lap 0:45.195, the time to beat
    next time"). A start-line drag while it was up re-timed every lap — the Laps table's ★ moved to
    0:45.190 — and the card went on stating the old best for the rest of its 6 s, indefinitely
    while the pointer rested on it (its clock holds). An edit now ends the card as a load does —
    measured both ways on copies of one recording. The card an edit itself RAISES (a retried
    verdict) must outlive that edit: `test_a_refused_write_at_the_load_shows_its_card_once`."""
    from PySide6.QtCore import QPointF
    from PySide6.QtGui import QEnterEvent
    from PySide6.QtWidgets import QApplication
    with tempfile.TemporaryDirectory(prefix="landsright_") as folder:
        made = _unranked_recording(os.path.join(folder, "made"))
        copies = []
        for name in ("plain", "held"):
            shutil.copytree(os.path.dirname(made), os.path.join(folder, name))
            copies.append(os.path.join(folder, name, os.path.basename(made)))
        for path, held in ((copies[0], False), (copies[1], True)):
            with _fresh_app_support(), _window() as win:
                _open(win, path)
                assert not win.view.is_debrief() and _card_up(win), "no card at the first open"
                card, best = win._pb_toast, win.session.best_lap_id()
                if held:
                    QApplication.sendEvent(card, QEnterEvent(QPointF(5, 5), QPointF(5, 5),
                                                             QPointF(5, 5)))
                    assert not card._timer.isActive(), "the pointer did not hold the clock"
                _move_start_line(win, 0.15)
                assert win.session.best_lap_id() != best, "the drag did not move the best lap"
                assert not _card_up(win), (
                    f"the card still says the load's best after the edit moved the ★ "
                    f"(lap {best} -> {win.session.best_lap_id()}; pointer on it: {held})")
    print("ok W52: a timing edit ends the PB card it outdated, with the pointer on it or not")


# ------------------------------------------------------------- the debrief and a timing edit
def _open_the_grid_by_hand(win) -> None:
    """How a start line is reachable while the debrief is up: the maximized grid keeps its 8 px
    main handle at the window's edge, and a mouse drag of it brings the map column back into view
    with the debrief still on."""
    from PySide6.QtCore import QPoint, Qt
    from PySide6.QtTest import QTest
    view = win.view
    handle = view._main_splitter.handle(1)
    at = handle.rect().center()
    QTest.mousePress(handle, Qt.LeftButton, Qt.NoModifier, at)
    for dx in range(40, 640, 40):
        QTest.mouseMove(handle, at - QPoint(dx, 0))
    QTest.mouseRelease(handle, Qt.LeftButton, Qt.NoModifier, at - QPoint(600, 0))
    _settle(0.2)
    assert view.is_debrief() and view.map.width() > 300, (
        "the handle did not bring the map back beside the debrief", view._main_splitter.sizes())


def _five_lap_recording(folder: str) -> str:
    """Five laps of the demo circuit with `three_habits` planted: its first open ranks ONE corner
    (C5), and a start line moved 30 % of the way round the lap leaves none ranked — the recording
    would then open on the ordinary view, not on a debrief. Its own number and start clock."""
    import datetime as dt

    from studio.dev import make_demo as md
    from studio.dev import synth_gopro as sg
    keep = (sg.RECORDING_NUMBER, sg.START_UTC)
    try:
        sg.RECORDING_NUMBER = 7522
        sg.START_UTC = dt.datetime(2026, 10, 2, 11, 0, tzinfo=dt.UTC)
        return sg.generate(folder, md.DEMO_SEED, 5, chapters=1, origin=md.DEMO_ORIGIN,
                           habit=three_habits()).paths[0]
    finally:
        sg.RECORDING_NUMBER, sg.START_UTC = keep


def _coaching_texts(win) -> set[str]:
    """Every visible text on the Coaching page: labels, buttons, the ranking's cells."""
    from PySide6.QtWidgets import QAbstractButton, QLabel, QTableWidget
    page = win.view.opportunities
    out = {w.text() for w in page.findChildren(QLabel) + page.findChildren(QAbstractButton)
           if w.isVisible() and w.text()}
    for table in page.findChildren(QTableWidget):
        if table.isVisible():
            out |= {table.item(r, c).text() for r in range(table.rowCount())
                    for c in range(table.columnCount()) if table.item(r, c) is not None}
    return out


def _ranking(win) -> list[tuple[str, ...]]:
    """The shortlist's rows as the page draws them: corner, time on offer, laps matched."""
    page = win.view.opportunities
    n = len(page.shortlist_cids())
    return [tuple(page.table.item(r, c).text() for c in range(3)) for r in range(n)]


def test_a_timing_edit_ends_the_debrief_it_outdated():
    """W52: the debrief's lead quotes the best lap the load timed ("First session logged at … best
    lap 0:44.949") and names the corners it put on the focus list. With the map dragged back beside
    it, a start line moved 15 % round the lap re-timed every lap (best 0:45.113) and renumbered
    every corner, and the debrief went on saying 0:44.949 and "C1, C5 and C6" until Esc; a first
    open of the edited recording says 0:45.113 and ranks C7, C4 and C5. The edit now ends the
    debrief as Esc does, and nothing on the page contradicts that first open: no old best, the
    same ranking. A sector line moves no lap, and the debrief stays (live == fresh, measured)."""
    from studio.session import fmt_time
    with tempfile.TemporaryDirectory(prefix="landsright_") as folder:
        a, _b = _two_recordings(folder)
        with _fresh_app_support(), _window() as win:
            _open(win, a)
            view = win.view
            old = fmt_time(win.session.lap_time(win.session.best_lap_id()))
            assert view.is_debrief() and old in view.opportunities.debrief_block.full_text()
            _open_the_grid_by_hand(win)
            win.add_sector()                            # moves no lap: the debrief stays
            _settle(0.3)
            assert view.is_debrief(), "a sector line ended a debrief it changed nothing on"
            _move_start_line(win, 0.15)
            new = fmt_time(win.session.lap_time(win.session.best_lap_id()))
            assert new != old, "the drag did not move the best lap"
            stale = [t for t in _coaching_texts(win) if old in t]
            assert not view.is_debrief() and not stale, (
                f"the debrief still states the load's best {old} after the edit made it {new}",
                stale)
            assert view._maximized_panel is None and view.tab_bar.currentIndex() == 3, (
                "not left as Esc leaves it: the grid back, on the Coaching page")
            live = _ranking(win)
        with _fresh_app_support(), _window() as win:
            _open(win, a)                                # the edit's sidecar is beside it
            assert win.view.is_debrief(), "the edited recording no longer lands on its debrief"
            lead = win.view.opportunities.debrief_block.full_text()
            assert f"best lap {new}" in lead, lead
            assert live == _ranking(win), (live, _ranking(win))
    print(f"ok W52: a start-line edit ends the debrief ({old} -> {new}); the ranking left on the "
          f"page is the edited recording's first open's, {live}")


def test_an_edit_after_which_it_would_not_land_ends_the_debrief():
    """W52: on five laps one corner is ranked and the first open lands on the debrief; a start line
    moved 30 % round the lap leaves no corner past the step, so a first open of the edited
    recording opens on the ordinary view. The debrief must not stay up over a page it would not
    have landed on, still stating the load's best lap."""
    with tempfile.TemporaryDirectory(prefix="landsright_") as folder:
        path = _five_lap_recording(os.path.join(folder, "five"))
        with _fresh_app_support(), _window() as win:
            _open(win, path)
            view = win.view
            assert view.is_debrief() and view.opportunities.shortlist_cids(), "no landing"
            _open_the_grid_by_hand(win)
            _move_start_line(win, 0.3)
            assert not view.opportunities.shortlist_cids(), "the edit left a corner ranked"
            assert not view.is_debrief(), (
                "the debrief stays up after an edit that leaves nothing ranked",
                view.opportunities.debrief_block.full_text())
        with _fresh_app_support(), _window() as win:
            _open(win, path)
            assert not win.view.is_debrief(), "the edited recording lands on a debrief after all"
    print("ok W52: an edit that leaves nothing ranked ends the debrief; a first open lands nowhere")


def test_undoing_the_drag_that_landed_the_debrief_ends_it():
    """W52: at a circuit Pacer does not know, the drag that places the line lands the debrief
    (NEW-4), and Edit ▸ Undo (⌘Z, no map needed) or Edit ▸ Revert puts the loader's own line back
    while it is up: the timing is provisional again, a first open on it lands nowhere (NEW-3b),
    and the debrief stayed. Each gesture now ends it."""
    for gesture in ("_undo_timing", "_revert_timing_to_fitted"):
        with tempfile.TemporaryDirectory(prefix="landsright_") as folder, _fresh_app_support(), \
                _unknown_circuit() as line, _window() as win:
            a, _b = _two_recordings(folder)
            _open(win, a)
            _drag_start_line(win, line)
            assert win.view.is_debrief(), "the drag did not land the debrief"
            getattr(win, gesture)()
            _settle(0.3)
            assert not win.session.timing_verified, gesture
            assert not win.view.is_debrief(), (
                f"{gesture} put the fitted line back and the debrief stayed up over it")
    print("ok W52: Undo and Revert of the drag that landed the debrief end it")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} LANDING TESTS PASSED")
