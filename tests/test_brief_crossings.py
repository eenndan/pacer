"""The lap-strip card, the report it is embedded in and the window say the same thing about the
start/finish crossings that are not laps — and none of them counts the piece every recording ends on.

THE DEFECT (wave 41, measured through the real export actions): on the demo, which has no
excluded lap, the lap-strip card (File ▸ Export) and the copy of it in the HTML session report said
"1 other start/finish crossing was too brief to count as a lap.", and no label in the window did.
The piece it counted is not a crossing at all. `pacer::Laps::Update` opens a piece at every
crossing and closes the one before it there, so the crossing that finishes the last lap also opens
a piece that never closes: 2 samples, 0.000 s, 0 m. Measured on the demo, the 1- and 2-chapter
14-lap synthetics, a one-lap synthetic and the 1-chapter one cut 0.5 s and 3 s past the line,
0.3 s short of it and halfway round a lap: that piece, once, on every one — so the sentence was
noise about how a recording ends, printed on every card. `_signal.closed_lap_ids` leaves it out of
the count every surface shares (`lap_table.too_brief_count`) and of the Lap race's field.

  * Qt-free, on real `pacer.Laps` segmentations of a seeded loop: whatever the trace does after its
    last crossing, there is one unclosed piece and no brief crossing on the card; a stop on the line whose GPS
    jitters across it four times cuts four genuine slivers, and the card names exactly four.
  * One real widget: on that jittering session the Laps tab's strip says the card's sentence, word
    for word, though no lap was left out.
  * One real card widget (wave 45): DATA TRUST counted the slivers only inside its `if excluded:`
    branch, so with no ⊘ lap it was the one surface silent about them. On all four combinations
    (excluded lap yes/no × brief crossings yes/no) it now says the card's sentence exactly when
    there are slivers — ending "Statistics use" as before, else on a NEUTRAL row of its own (no ⚠:
    a sliver times nothing) that opens the provenance — and no other row moves.
  * One real window: on the demo and on a synthetic with a lap the kart stopped on (⊘ excluded),
    the card's sentence, the Laps strip's note and the DATA TRUST row agree, and none says "too
    brief"; on the demo the Lap race's card no longer lists the open piece either.

Run: python tests/test_brief_crossings.py   (~15 s; the pixi env's ffmpeg writes the video traks)
"""
import math
import os
import struct
import sys
import tempfile
import time

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402
from _qtwait import settle as _qtwait_settle  # noqa: E402

import pacer  # noqa: E402
from studio import share_lapstrip, tracks  # noqa: E402
from studio._signal import closed_lap_ids  # noqa: E402
from studio.lap_table import too_brief_count  # noqa: E402
from studio.session import Session  # noqa: E402

_CLAT, _CLON, _R, _V = 47.0, -32.0, 100.0, 15.0     # a 628 m circle at 15 m/s: 42 s laps
_M_PER_DEG = 111_320.0
_CIRC = 2 * math.pi * _R
_LAPS = 6


def _gps(x, y):
    return pacer.GPSSample(lat=_CLAT + y / _M_PER_DEG,
                           lon=_CLON + x / (_M_PER_DEG * math.cos(math.radians(_CLAT))),
                           altitude=0.0, full_speed=_V, ground_speed=_V)


def _loop_session(tail_m: float, jitter_lap: int | None = None,
                  stop_lap: int | None = None) -> Session:
    """A real Session over a real `pacer.Laps`: `_LAPS` laps of the circle from 30 m before the
    line, then `tail_m` metres more. On `jitter_lap` the kart stands on the line while its fix
    jumps 2 m either side of it four times, 0.5 s apart — a stop on the line under GPS noise. On
    `stop_lap` it stands 6 s halfway round (speed 0): a lap the validity rule leaves out ⊘."""
    laps = pacer.Laps()
    t, s = 0.0, -30.0
    stopped = False
    while s <= _LAPS * _CIRC + tail_m:
        x, y = _R * math.sin(s / _R), _R - _R * math.cos(s / _R)    # heading +x through (0, 0)
        laps.add_point(_gps(x, y), t)
        lap = math.floor(s / _CIRC)
        if lap == jitter_lap and abs(s - lap * _CIRC) < _V * 0.1:
            for dx in (2.0, -2.0, 2.0, -2.0):
                t += 0.5
                laps.add_point(_gps(x + dx, y), t)
        if lap == stop_lap and not stopped and s - lap * _CIRC > _CIRC / 2:
            stopped = True
            for _ in range(60):
                t += 0.1
                still = _gps(x, y)
                still.full_speed = still.ground_speed = 0.0
                laps.add_point(still, t)
        t += 0.1
        s += _V * 0.1
    mn, mx = laps.min_max()
    cs = pacer.CoordinateSystem(pacer.GPSSample(lat=(mn.y + mx.y) / 2, lon=(mn.x + mx.x) / 2,
                                                altitude=0.0))
    laps.set_coordinate_system(cs)
    a, b = cs.local(_gps(0.0, -10.0)), cs.local(_gps(0.0, 10.0))
    laps.sectors = pacer.Sectors(start_line=tracks.make_segment(a[0], a[1], b[0], b[1]),
                                 sector_lines=[])
    laps.update()
    return Session(laps, cs, None)


def _brief(s) -> int:
    return too_brief_count(s, len(s.valid_lap_ids()) + len(s.excluded_lap_ids()))


# ------------------------------------------------------------------------------ Qt-free
def test_the_piece_a_recording_ends_on_is_no_crossing_however_it_ends():
    """Ends 1 m past the line, halfway round, 1 m short of it: one unclosed piece every time,
    and the card says nothing about it (on main it said "1 other start/finish crossing…")."""
    for tail in (1.0, _CIRC / 2, _CIRC - 1.0):
        s = _loop_session(tail)
        n = s.lap_count()
        last = n - 1
        # Non-vacuous: the piece is there, and is what the comment says it is.
        assert (s.laps.sample_count(last), s.laps.lap_time(last)) == (2, 0.0), (tail, last)
        assert len(s.valid_lap_ids()) == len(closed_lap_ids(n)), (tail, n, s.valid_lap_ids())
        assert _brief(s) == 0, f"ends {tail:.0f} m on: {_brief(s)} brief crossing(s) counted"
        assert share_lapstrip.lapstrip_data(s).too_brief == "", tail
    print("test_the_piece_a_recording_ends_on_is_no_crossing_however_it_ends OK")


def test_slivers_between_two_crossings_are_counted_exactly():
    """A stop on the line under GPS jitter: four slivers between crossings, under the lap gate.
    They are crossings too brief to be laps, and the card counts four (main counted five)."""
    s = _loop_session(50.0, jitter_lap=3)
    n = s.lap_count()
    listed = set(s.valid_lap_ids()) | set(s.excluded_lap_ids())
    slivers = [i for i in closed_lap_ids(n) if i not in listed]
    assert len(slivers) == 4 and all(s.laps.lap_time(i) < 1.0 for i in slivers), slivers
    assert _brief(s) == 4, _brief(s)
    assert share_lapstrip.lapstrip_data(s).too_brief == \
        "4 other start/finish crossings were too brief to count as a lap.", \
        share_lapstrip.lapstrip_data(s).too_brief
    print("test_slivers_between_two_crossings_are_counted_exactly OK")


# ------------------------------------------------------------------------------ one real widget
def test_the_laps_tab_says_the_cards_sentence_with_no_lap_left_out():
    """The card states the slivers whether or not a lap was left out; the Laps strip used to speak
    only beside an excluded lap, so on this session the file said what the window did not.

    Note-only, the strip is a sentence and nothing more: a tooltip true of brief crossings (the
    excluded-laps one says laps were left out), the arrow cursor, and a click that changes nothing
    — it used to flip the collapse, so the next session with excluded laps opened expanded."""
    from _qtapp import themed_app
    from PySide6.QtCore import Qt
    from PySide6.QtTest import QTest
    from test_lap_closure import _mixed_session

    from studio.lap_table import BRIEF_CROSSINGS_TOOLTIP, EXCLUDED_TOOLTIP, LapTable
    app = themed_app()
    s = _loop_session(50.0, jitter_lap=3)
    assert s.excluded_lap_ids() == [], "non-vacuous: no lap is left out here"
    table = LapTable(s)
    table.resize(900, 420)
    table.show()
    app.processEvents()
    try:
        card = share_lapstrip.lapstrip_data(s).too_brief
        assert card, "the card names no sliver: this check tests nothing"
        assert table._excluded_strip.isVisible(), "the Laps tab says nothing the card says"
        assert table._excluded_note.isVisible() and table._excluded_note.text() == card, \
            table._excluded_note.text()
        assert not table._excluded_header_row.isVisible(), "an excluded-laps headline with none"
        assert table._excluded_note.toolTip() == BRIEF_CROSSINGS_TOOLTIP, table._excluded_note.toolTip()
        strip = table._excluded_strip
        assert strip.cursor().shape() == Qt.ArrowCursor, strip.cursor().shape()
        QTest.mouseClick(strip, Qt.LeftButton)
        app.processEvents()
        assert table._excluded_collapsed, "a click on a note with nothing to expand flipped it"
        assert not table._excluded_scroll.isVisible() and table._excluded_note.text() == card
        # A re-cut that leaves laps out (the hairpin's ten pieces, a real segmentation): the strip
        # opens as it does on main — collapsed, the headline, the excluded-laps tooltip, a hand.
        table.session = _mixed_session()
        table.refresh()
        app.processEvents()
        assert table._excluded_header_row.isVisible(), "no headline over ten excluded laps"
        assert table._excluded_collapsed and not table._excluded_scroll.isVisible(), \
            "the strip opened expanded after a click on the note-only strip"
        assert table._excluded_note.toolTip() == EXCLUDED_TOOLTIP
        assert strip.cursor().shape() == Qt.PointingHandCursor, strip.cursor().shape()
    finally:
        table.close()
        table.deleteLater()
        app.processEvents()
    print("test_the_laps_tab_says_the_cards_sentence_with_no_lap_left_out OK")


def test_data_trust_names_the_brief_crossings_whether_or_not_a_lap_is_excluded():
    """DATA TRUST computed the brief crossings only inside its `if excluded:` branch, so a session
    with slivers and no ⊘ lap was the one surface silent about them while the Laps strip and the
    card said them. All four combinations, read back from the real card widget: the sentence is
    there exactly when the session has brief crossings, in the card's words, and every OTHER row is
    what the card shows with the slivers taken away (the same session, `lap_count` cut to the laps)."""
    from _qtapp import themed_app

    from studio.stats_trust import BRIEF_CROSSINGS_TERM, NEUTRAL, TIMING_TERM, TrustSection
    themed_app()
    four = {"neither": {}, "brief only": dict(jitter_lap=3), "excluded only": dict(stop_lap=2),
            "both": dict(jitter_lap=3, stop_lap=1)}
    for name, kw in four.items():
        s = _loop_session(50.0, **kw)
        # Non-vacuous: the combination is the one named.
        assert bool(s.excluded_lap_ids()) == ("stop_lap" in kw), (name, s.excluded_lap_reasons())
        assert (_brief(s) > 0) == ("jitter_lap" in kw), (name, _brief(s))
        sentence = share_lapstrip.lapstrip_data(s).too_brief
        trust = TrustSection()
        trust.refresh(s)
        rows = trust.card.rows()
        said = [v for _t, v, _c in rows if "too brief" in v]
        if sentence:
            assert len(said) == 1 and said[0].endswith(sentence), (name, rows)
        else:
            assert said == [], (name, rows)
        # Nothing else on the card moves: the rows of the same session with no sliver counted.
        cut = s.lap_count() - _brief(s)
        s.lap_count = lambda cut=cut: cut
        assert _brief(s) == 0
        bare = TrustSection()
        bare.refresh(s)
        if s.excluded_lap_ids():
            # The sentence ends the "Statistics use" row, as on main; that row is otherwise the same.
            expect = [(t, v + (f" {sentence}" if sentence and t == "Statistics use" else ""), c)
                      for t, v, c in bare.card.rows()]
            assert rows == expect, (name, rows, expect)
            assert BRIEF_CROSSINGS_TERM not in {t for t, _v, _c in rows}, (name, rows)
        else:
            # No lap left out: its own row, and the rest unchanged and in order. On main this
            # session's card had no such row. NEUTRAL, not ⚠ (coordinator's ruling): a crossing
            # too brief to be a lap times nothing, so the row is no caveat and leads none — it
            # opens the provenance, right after the caveats and before the Timing row.
            own = [r for r in rows if r[0] == BRIEF_CROSSINGS_TERM]
            assert own == ([(BRIEF_CROSSINGS_TERM, sentence, False)] if sentence else []), \
                (name, rows)
            assert [r for r in rows if r[0] != BRIEF_CROSSINGS_TERM] == bare.card.rows(), name
            if own:
                at = rows.index(own[0])
                assert all(c for _t, _v, c in rows[:at]), (name, "a caveat below it", rows)
                assert rows[at + 1][0] == TIMING_TERM, (name, rows)
                verdict = trust.card.verdicts()[at]
                assert verdict is not None and verdict.tone == NEUTRAL, (name, verdict)
                # As the widget draws it: no ⚠ on the term, the sentence intact in the value.
                term_w, value_w = trust.card.row_widgets(BRIEF_CROSSINGS_TERM)
                assert term_w.text() == BRIEF_CROSSINGS_TERM, term_w.text()
                assert value_w.accessibleName() == sentence, value_w.accessibleName()
    print("test_data_trust_names_the_brief_crossings_whether_or_not_a_lap_is_excluded OK")


# ------------------------------------------------------------------------------ one real window
def _write_stopped_gopro(out_dir: str) -> list[str]:
    """Six laps of `synth_gopro`, the kart standing 6 s at C5 on the third (the fix held, speed 0):
    a lap the validity rule leaves out with a stop. Its own recording number and start clock."""
    from studio.dev import synth_gopro as sg
    saved = (sg._gps_rows, sg.START_UTC, sg.RECORDING_NUMBER, sg.SLOW_LAP)
    gps_rows = sg._gps_rows

    def rows_with_stop(truth, rng, gps_noise):
        media, rows = gps_rows(truth, rng, gps_noise)
        c5 = next(c for c in truth.circuit.corners if c.cid == 5)
        apexes, line = truth.times_at(c5.apex_s), truth.times_at(1.0)
        t0 = apexes[apexes > line[2]][0]
        tk = (np.asarray(media) - truth.gps_lag_s) / (1.0 + truth.media_ppm * 1e-6)
        held, out = None, []
        for r, t in zip(rows, tk, strict=True):
            v = list(struct.unpack(">7i2H", r))
            if t0 <= t <= t0 + 6.0:
                held = held or (v[0], v[1])
                v[0], v[1], v[3], v[4] = held[0], held[1], 0, 0
            out.append(struct.pack(">7i2H", *v))
        return media, out

    try:
        sg._gps_rows = rows_with_stop
        sg.START_UTC = sg.START_UTC.replace(hour=13, minute=5)
        sg.RECORDING_NUMBER = 9415
        sg.SLOW_LAP = 99
        return sg.generate(out_dir, seed=3, laps=6, chapters=1, origin=(46.0, -31.0)).paths
    finally:
        sg._gps_rows, sg.START_UTC, sg.RECORDING_NUMBER, sg.SLOW_LAP = saved


def _settle(app, seconds: float) -> None:
    # What a fixed wait this long would have run, and no longer (tests/_qtwait.py): a deferred
    # pass or debounce due inside it still fires; nothing due after it is waited for.
    _qtwait_settle(seconds)


def _open(app, win, paths: list[str]) -> None:
    done = {"v": False}
    conn = win.loadFinished.connect(lambda: done.__setitem__("v", True))
    win._open_recordings(paths)
    deadline = time.time() + 120
    while not done["v"] and time.time() < deadline:
        app.processEvents()
        time.sleep(0.01)
    win.loadFinished.disconnect(conn)
    assert done["v"], f"{paths} did not load"
    _settle(app, 0.4)


def _said(win) -> dict:
    """What each surface says about the crossings that are not laps, on the open session."""
    v, s = win.view, win.session
    v.table._refresh_excluded()
    trust = dict((t, val) for t, val, _c in v.stats_view.trust.card.rows())
    return dict(card=share_lapstrip.lapstrip_data(s).too_brief,
                strip=v.table._excluded_note.text() if v.table._excluded_note.isVisibleTo(v) else "",
                trust=trust.get("Statistics use", ""),
                header=v.table._excluded_header.text())


def test_the_card_and_the_window_agree_on_the_real_window():
    from _qtapp import themed_app
    from test_debrief_landing import _fresh_app_support

    from studio import race_controller, sidecar
    from studio.app import StudioWindow
    from studio.dev import make_demo as md
    app = themed_app()
    saved = sidecar.save
    sidecar.save = lambda *a, **k: None
    with tempfile.TemporaryDirectory(prefix="brief_") as folder, _fresh_app_support():
        demo = os.path.join(folder, "demo", "GX019001.MP4")
        os.makedirs(os.path.dirname(demo))
        md.make(demo, render=False)
        stopped = _write_stopped_gopro(os.path.join(folder, "stopped"))
        win = StudioWindow([])
        win.resize(1440, 900)
        win.show()
        try:
            _open(app, win, [demo])
            s = win.session
            # Non-vacuous: the demo ends on the open piece and leaves no lap out.
            assert s.lap_count() == len(s.valid_lap_ids()) + 1 and not s.excluded_lap_ids()
            said = _said(win)
            assert said == dict(card="", strip="", trust="", header=""), said
            # The Lap race's card read the open piece as a lap not raced, then as a brief crossing.
            tr = s.race_tracks()
            assert tr is not None and s.lap_count() - 1 not in tr.excluded, tr and tr.excluded
            assert race_controller.excluded_line(tr.excluded, set(s.valid_lap_ids())) is None
            assert not win.view.table._excluded_strip.isVisibleTo(win.view)

            _open(app, win, stopped)
            s = win.session
            assert s.excluded_lap_reasons() == {2: "stopped"}, s.excluded_lap_reasons()
            said = _said(win)
            laps = len(s.valid_lap_ids()) + 1
            assert said["header"] == f"1 excluded of {laps} laps found", said
            assert said["trust"].startswith(f"{laps - 1} of the {laps} laps found"), said
            assert said["card"] == said["strip"] == "", said
            for text in said.values():
                assert "too brief" not in text, said
        finally:
            sidecar.save = saved
            win.close()
            win.deleteLater()
            app.processEvents()
    print("test_the_card_and_the_window_agree_on_the_real_window OK")


if __name__ == "__main__":
    test_the_piece_a_recording_ends_on_is_no_crossing_however_it_ends()
    test_slivers_between_two_crossings_are_counted_exactly()
    test_the_laps_tab_says_the_cards_sentence_with_no_lap_left_out()
    test_data_trust_names_the_brief_crossings_whether_or_not_a_lap_is_excluded()
    test_the_card_and_the_window_agree_on_the_real_window()
