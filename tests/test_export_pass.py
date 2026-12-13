"""Export ONE CORNER PASS as a clip (`export_video.SCOPE_PASS`, W12 D1).

Corners ▸ Quickest passes plays a pass from its lead-in to 1 s after the corner's exit; this scope
renders that same window, with an overlay that cannot be misread. Before it, the exporter had lap
and session scopes only (discovery 6: market #25, workflow candidate 8). What is pinned:

  * THE WINDOW IS THE PLAYED CLIP: `pass_window_for_export` is `CornerModel.pass_clip` (the one
    definition) on the media clock, for every quickest pass of the demo, with the corner's entry
    and exit inside it — and the spec's timed span is that entry and exit;
  * THE FILE NAMES THE LAP AND THE CORNER: `GX…_lap13_C3_overlay.mp4`, like a lap export names
    its lap;
  * WHAT THE FRAME SAYS, before / in / after the corner: "LAP 13   C3", then from the exit frame
    "LAP 13   C3 · 2.32 s" (the row's own time). No lap clock (mid-lap it reads as a lap time),
    no lap Δ (it would read as this corner's gap), no `★ BEST`, never "fastest" — so a pass level
    with others claims nothing. In Classic and in Broadcast; the corner cards keep to this
    corner, and the ghost (whose gap is the lap's running Δ) sits a pass out;
  * LAP AND SESSION EXPORTS ARE UNTOUCHED: their strip runs are `_strip_runs`' own on every frame
    (the release A/B is a painter digest; the PR carries it);
  * THE DIALOG: opened from the pass on "This pass — C3, lap 13", the run-up row off (a pass has
    its own lead-in), the ghost off with its reason, never remembered as the next export's scope;
    from File ▸ Export the row is offered while Quickest passes names a pass; ⌘K lists
    "Export the C3 pass — lap 13…" only then;
  * THE CHAPTER SEAM: a real render of a pass whose lead-in straddles a two-chapter recording's
    seam (synth_gopro, a picture that codes its own source frame): every output frame is the
    source frame at its media time, across the seam; the corner time appears on exactly the
    planned exit frame; the file's frame count and duration are the plan's and its sound starts
    with its picture;
  * A SECTOR'S PASS (cool/export-sector-pass): the same scope over `Session.stretch_clip`, the
    clip a sector row plays — 2 s before its first line to 1 s after its last, the instants its
    SPLITS cell is timed between — "LAP 13   S2 · 5.93 s" from the last line's frame,
    `…_lap13_S2_overlay.mp4`, no corner card; a split the grid does not count refuses with the
    sector's name; a real render of one on the demo is its plan frame for frame, and one that
    straddles the synthetic seam (closing on the finish line) passes the seam checks above;
  * THE FIRST FRAME, EVERY KIND (cool/export-first-frame): a lap, a lap across the seam, a corner
    pass, a sector pass and both panes of a pass compare, each started across a whole source frame
    period: output frame i is the source frame SHOWING at clip_start + i/fps from i = 0, and a
    start on a source frame decodes byte for byte as before.

Run: python tests/test_export_pass.py
"""
import json
import os
import subprocess
import sys
import tempfile
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from _qtwait import settle as _qtwait_settle  # noqa: E402

os.environ["PACER_NO_MEDIA"] = "1"
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

import numpy as np  # noqa: E402
from PySide6.QtCore import Qt  # noqa: E402
from PySide6.QtGui import QColor, QImage  # noqa: E402
from PySide6.QtTest import QTest  # noqa: E402
from PySide6.QtWidgets import (  # noqa: E402
    QApplication,
    QCheckBox,
    QComboBox,
    QDialog,
    QFormLayout,
    QLabel,
    QMessageBox,
)

_APP = QApplication.instance() or QApplication([])
from studio import chapters, prefs, theme  # noqa: E402
from studio import export_video as ev  # noqa: E402
from studio._signal import fmt_time  # noqa: E402
from studio.overlay import broadcast, corner_cards, ghost  # noqa: E402

theme.apply_theme(_APP)
theme.register_fonts()

_DEMO: dict = {}
FPS = 30.0


def _demo_path() -> str:
    if "path" not in _DEMO:
        from studio.dev import make_demo as md
        _DEMO["dir"] = tempfile.TemporaryDirectory(prefix="pass_export_demo_")
        _DEMO["path"] = os.path.join(_DEMO["dir"].name, "GX019000.MP4")
        _DEMO["truth"] = md.make(_DEMO["path"], render=False)
    return _DEMO["path"]


def _session():
    if "session" not in _DEMO:
        from studio.session import Session
        _DEMO["session"] = Session.load([_demo_path()])
    return _DEMO["session"]


def _c3():
    """The demo's C3 quickest pass: (lap, cid). Level with six other laps (a tie, §32)."""
    s = _session()
    qp = next(q for q in s.quickest_passes().passes if q.cid == 3)
    assert qp.level_laps, "the demo's C3 was a tie when this test was written"
    return qp.lap_id, 3


def _spec(lap, cid, style=broadcast.STYLE_CLASSIC, elements=()):
    cfg = broadcast.styled(ev.OverlayConfig(out_height=720, elements=elements), style)
    return ev.build_pass_spec(_session(), os.path.join(_DEMO["dir"].name, "p.mp4"), lap, cid,
                              config=cfg)


# ------------------------------------------------------------------ the window
def test_the_pass_window_is_the_clip_the_quickest_row_plays():
    s = _session()
    for qp in s.quickest_passes().passes:
        for lap in qp.play_order():
            clip = s.corners.pass_clip(lap, qp.cid)
            win = ev.pass_window_for_export(s, lap, qp.cid)
            assert clip is not None and win is not None, (lap, qp.cid)
            t0, t_in, t_out, t1 = win
            assert (t0, t1) == (ev._media_time(s, clip[0]), ev._media_time(s, clip[1])), (win, clip)
            assert t_in == ev._media_time(s, s.corners.corner_edge_media_time(lap, qp.cid, "enter"))
            assert t_out == ev._media_time(s, s.corners.corner_edge_media_time(lap, qp.cid, "exit"))
            assert t0 < t_in < t_out < t1 and abs((t1 - t_out) - 1.0) < 0.01, win
    lap, cid = _c3()
    spec = _spec(lap, cid)
    t0, t_in, t_out, t1 = ev.pass_window_for_export(s, lap, cid)
    assert (spec.t0, spec.t1, spec.lap_id) == (t0, t1, lap)
    assert abs(spec.lap_t0 - t_in) < 1e-9 and abs(spec.lap_t1 - t_out) < 1e-9
    # no finish frame: the clip is exactly the played window's frames
    assert ev.with_finish_frame(spec, FPS) == spec and not spec.ends_on_finish
    assert ev.scope_lap_ids(s, ev.SCOPE_PASS, lap) == [lap]
    (built,) = ev.build_scope_specs(s, spec.out_path, ev.SCOPE_PASS, lap_id=lap, cid=cid, lead=5.0)
    assert (built.t0, built.t1, built.pass_subject) == (spec.t0, spec.t1, spec.pass_subject)
    spec.source.cleanup()
    built.source.cleanup()


def test_the_file_names_the_lap_and_the_corner():
    cfg = ev.OverlayConfig()
    assert ev.overlay_output_name("GX019000", 12, cfg, "C3") == "GX019000_lap13_C3_overlay.mp4"
    alpha = ev.OverlayConfig(overlay_only=True, alpha_codec=ev.ALPHA_PRORES)
    assert ev.overlay_output_name("GX019000", 12, alpha, "C3") == \
        "GX019000_lap13_C3_overlay_alpha.mov"
    png = ev.OverlayConfig(overlay_only=True, alpha_codec=ev.ALPHA_PNG)
    assert ev.overlay_output_name("GX019000", 12, png, "C3") == "GX019000_lap13_C3_overlay_png"
    # a lap export's name is unchanged
    assert ev.overlay_output_name("GX019000", 12, cfg) == "GX019000_lap13_overlay.mp4"


# ------------------------------------------------------------------ what the frame says
def _marks(spec):
    """Frame times before the entry, inside the corner and from the exit frame on."""
    times = ev.frame_times(spec.t0, spec.t1, FPS)
    i_out = int(np.searchsorted(times, spec.lap_t1 - ev.ON_LINE_S))
    return {"before": times[2], "in": (spec.lap_t0 + spec.lap_t1) / 2,
            "last_in": times[i_out - 1], "exit": times[i_out], "after": times[-1]}


def test_the_strip_names_the_corner_and_its_time_from_the_exit_frame_only():
    s = _session()
    lap, cid = _c3()
    spec = _spec(lap, cid)
    st = next(x for x in s.corners.lap_corner_stats(lap) if x.cid == cid)
    text = f"{st.time:.2f} s"
    m = _marks(spec)
    runs = {k: ev._frame_strip_runs(s, ev.overlay_values_at(s, t, spec), spec, None)
            for k, t in m.items()}
    head = f"LAP {lap + 1}   C3"
    assert runs["before"] == (head, "", "", 0.0), runs["before"]
    assert runs["in"][0] == head and 0.0 < runs["in"][3] < 1.0, runs["in"]
    assert runs["last_in"][0] == head, runs["last_in"]
    assert runs["exit"] == (f"{head} · {text}", "", "", 1.0), runs["exit"]
    assert runs["after"][0] == f"{head} · {text}"
    for t in ev.frame_times(spec.t0, spec.t1, FPS):
        vals = ev.overlay_values_at(s, float(t), spec)
        label, tail, _c, _f = ev._frame_strip_runs(s, vals, spec, None)
        # no lap clock, no lap Δ, no ★ BEST (the demo's lap 13 is its best lap), no "fastest"
        assert ":" not in label and "Δ" not in label + tail and "★" not in label + tail, label
        assert "fastest" not in label.lower() and vals.delta_s is None
    # Broadcast's tower reads the same runs: "LAP 13" over "C3 · 2.32 s", no Δ row, no Δ bar
    assert broadcast.tower_texts(runs["exit"][0], "", "Δbest") == (f"LAP {lap + 1}",
                                                                     f"C3 · {text}", "")
    spec_b = _spec(lap, cid, broadcast.STYLE_BROADCAST)
    painter = ev.OverlayPainter(s, spec_b, 1280, 720, FPS)
    tower = next(e for e in painter.elements if e.name == broadcast.BroadcastElement.name)
    st_exit = tower.state(ev.overlay_values_at(s, m["exit"], spec_b))
    assert st_exit[:3] == (f"LAP {lap + 1}", f"C3 · {text}", "") and st_exit[5] is None, st_exit
    spec.source.cleanup()
    spec_b.source.cleanup()


def test_corner_cards_keep_to_the_pass_and_the_ghost_sits_it_out():
    s = _session()
    lap, cid = 3, 4      # not the best lap: its card carries a Δ to the best lap's same corner
    spec = _spec(lap, cid, elements=(ghost.GhostElement.name, corner_cards.CornerCardsElement.name))
    painter = ev.OverlayPainter(s, spec, 1280, 720, FPS)
    names = [e.name for e in painter.elements]
    assert ghost.GhostElement.name not in names, names
    cards = next(e for e in painter.elements if e.name == corner_cards.CornerCardsElement.name)
    assert [c.cid for c in cards.cards] == [cid], cards.cards
    # the previous corner's card would have opened the clip: its exit is at or before frame 0
    every = corner_cards.card_rows(s, lap, None, None)
    prev = [c for c in every if c.cid == cid - 1]
    assert prev and ev._media_time(s, prev[0].t_exit) <= spec.t0 + 1e-6
    spec.source.cleanup()


def _strip_ink(img: QImage, rect) -> int:
    """White glyph pixels inside the strip pill."""
    a = np.frombuffer(bytes(img.constBits()), np.uint8).reshape(img.height(), img.width(), 3)
    x, y, w, h = (int(round(v)) for v in (rect.x(), rect.y(), rect.width(), rect.height()))
    return int((a[y:y + h, x:x + w].min(axis=2) > 200).sum())


def test_the_painted_strip_gains_the_corner_time_on_the_exit_frame():
    s = _session()
    lap, cid = _c3()
    spec = _spec(lap, cid)
    painter = ev.OverlayPainter(s, spec, 1280, 720, FPS)
    ink = {}
    for k, t in _marks(spec).items():
        vals = ev.overlay_values_at(s, t, spec)
        img = QImage(1280, 720, QImage.Format_RGB888)
        img.fill(QColor(96, 110, 90))
        painter.paint_frame_with_state(img, vals, painter.advance_and_snapshot(vals))
        ink[k] = _strip_ink(img, painter._strip_rect)
    # (the corner's fill moves under the label: a pixel or two of its edge may cross the threshold)
    assert abs(ink["before"] - ink["last_in"]) <= 4 and ink["exit"] > 1.5 * ink["last_in"], ink
    spec.source.cleanup()


def test_lap_and_session_exports_keep_the_lap_strip():
    s = _session()
    best = s.best_lap_id()
    other = next(i for i in s.valid_lap_ids() if i != best)
    for spec in (ev.build_lap_spec(s, "x.mp4", other, lead_in=5.0, lead_out=5.0),
                 ev.build_lap_spec(s, "x.mp4", best), ev.build_session_spec(s, "x.mp4")):
        assert spec.pass_subject is None
        times = ev.frame_times(spec.t0, spec.t1, FPS)
        for t in times[:: max(1, len(times) // 40)]:
            vals = ev.overlay_values_at(s, float(t), spec)
            assert ev._frame_strip_runs(s, vals, spec, None) == ev._strip_runs(
                s, vals, spec.lap_t0, spec.is_best_at(vals.lap_id), None)
            # ...and they keep their lap Δ: only a pass clip drops it
            if vals.lap_started and vals.lap_id is not None:
                assert vals.delta_s is not None, (spec.lap_id, t)
        spec.source.cleanup()


def test_the_window_stops_at_the_end_of_the_footage():
    s = _session()
    lap, cid = _c3()
    t0, t_in, t_out, t1 = ev.pass_window_for_export(s, lap, cid)
    real = ev.footage_duration
    ev.footage_duration = lambda _session: t_out + 0.4     # the recording ends 0.4 s after the exit
    try:
        win = ev.pass_window_for_export(s, lap, cid)
        spec = _spec(lap, cid)
    finally:
        ev.footage_duration = real
    assert win == (t0, t_in, t_out, t_out + 0.4), win
    assert spec.t1 == t_out + 0.4 and abs(spec.lead_out - 0.4) < 1e-9, (spec.t1, spec.lead_out)
    spec.source.cleanup()


def test_the_broadcast_tower_ends_under_the_corner_time():
    s = _session()
    lap, cid = _c3()
    from studio.overlay import layout
    towers = {}
    for name, spec in (("pass", _spec(lap, cid, broadcast.STYLE_BROADCAST)),
                       ("lap", ev.build_lap_spec(s, "x.mp4", lap, config=broadcast.styled(
                           ev.OverlayConfig(out_height=720), broadcast.STYLE_BROADCAST)))):
        painter = ev.OverlayPainter(s, spec, 1280, 720, FPS)
        towers[name] = next(e for e in painter.elements
                            if e.name == broadcast.BroadcastElement.name).tower
        spec.source.cleanup()
    u = 720.0
    assert abs(towers["lap"].height() - layout.BROADCAST["tower"].h * u) < 1.0, towers
    # no Δ row on a pass: the tower is its header, progress line and time row, plus a margin
    want = (layout.TOWER_HEAD * 1.25 + layout.TOWER_PROGRESS + layout.TOWER_TIME) * u
    assert abs(towers["pass"].height() - want) < 1.0, (towers["pass"], want)
    assert towers["lap"].height() - towers["pass"].height() > 0.6 * layout.TOWER_DELTA * u


# ------------------------------------------------------------------ the dialog, ⌘K
def _settle(seconds=0.1):
    # What a fixed wait this long would have run, and no longer (tests/_qtwait.py): a deferred
    # pass or debounce due inside it still fires; nothing due after it is waited for.
    _qtwait_settle(seconds)


def _window():
    if "win" not in _DEMO:
        from studio.app import StudioWindow
        for k in ("critical", "warning", "information"):
            setattr(QMessageBox, k, staticmethod(lambda *a, **_kw: QMessageBox.Ok))
        win = StudioWindow([_demo_path()])
        deadline = time.time() + 60
        while win.view is None and time.time() < deadline:
            _settle(0.02)
        assert win.view is not None, "the demo did not load"
        win.resize(1440, 900)
        win.show()
        _settle(0.2)
        QTest.keyClick(win, Qt.Key_Escape)   # leave the debrief landing
        _settle(0.1)
        win._share_card_blocked = lambda: False
        # The inert player does not move, but it still TAKES the pass (`set_clip`, play_clip's
        # last step): the pass being studied is the one the player holds (cool/play-every-pass).
        win.view.video.play_clip = lambda start, end: win.view.video.pane.set_clip(start, end)
        _DEMO["win"] = win
    return _DEMO["win"]


def _play_c3(win):
    page = win.view.corners_page
    page.set_view("quickest", remember=False)
    page.quickest.play_named(page.quickest.row_of(3))
    _settle(0.05)
    return page.quickest.playing()


def _level_cell(win, cid=3) -> str:
    from studio.lap_table import QUICKEST_LEVEL_COL
    q = win.view.corners_page.quickest
    return q.table.item(q.row_of(cid), QUICKEST_LEVEL_COL).text()


def test_a_repeat_click_exports_the_level_lap_the_row_names():
    win = _window()
    q = win.view.corners_page.quickest
    win.view.corners_page.set_view("quickest", remember=False)
    q.forget_cycle()
    q.activate(q.row_of(3))
    q.activate(q.row_of(3))                      # again: the next level lap
    _settle(0.05)
    lap = q.playing()[1]
    assert lap == 6 and "lap 7 (2.35)" in _level_cell(win), (lap, _level_cell(win))
    assert win.exports.pass_subject() == (6, 3, "C3")
    assert win.statusBar().currentMessage().endswith("· ⌘K: export this pass"), \
        win.statusBar().currentMessage()
    title = "Export the C3 pass — lap 7…"
    commands = dict(win.quickest_pass_commands())
    assert title in commands, list(commands)
    seen = _export(win, commands[title], lambda _dlg, _rows: QDialog.Accepted)
    (spec,) = seen["specs"]
    assert spec.lap_id == 6 and seen["save"] == "_lap7_C3_overlay.mp4", (spec.lap_id, seen)
    assert (spec.t0, spec.t1) == ev.pass_window_for_export(win.session, 6, 3)[::3]
    exit_frame = ev.overlay_values_at(win.session, spec.lap_t1, spec)
    label = ev._frame_strip_runs(win.session, exit_frame, spec, None)[0]
    assert label == "LAP 7   C3 · 2.35 s", label


def test_the_palette_exports_the_pass_the_quickest_row_names_whatever_the_route():
    """⌘K's export subject is the pass being studied (`CentralView.pass_subject`, cool/play-every-
    pass); played from a Quickest row it is ALWAYS the pass that row names (its "Level with" cell),
    and there is no export row when nothing is being studied — after the view forgets it (a lap
    pick, a Jump), or before anything played."""
    win = _window()
    q = win.view.corners_page.quickest
    win.view.corners_page.set_view("quickest", remember=False)

    def check(route):
        playing = q.playing()
        subject = win.exports.pass_subject()
        rows = [t for t, _c in win.quickest_pass_commands() if t.startswith("Export the")]
        if playing is None:
            assert subject is None and not rows, (route, subject, rows)
            return
        cid, lap = playing
        assert subject is not None and subject[:2] == (lap, cid), (route, subject, playing)
        assert f"lap {lap + 1} (" in _level_cell(win, cid), (route, _level_cell(win, cid))
        assert rows == [f"Export the C{cid} pass — lap {lap + 1}…"], (route, rows)
    win.view._forget_quickest_cycle()                 # what a lap pick / a Jump does
    check("nothing played")
    q.activate(q.row_of(3))
    q.activate(q.row_of(3))
    _settle(0.05)
    check("a repeat click")
    win.view.table.select([2])                        # the Laps table's selection, set directly
    _settle(0.05)
    check("the Laps table's selection")
    win.view._on_laps_selected([2])                   # the lap pick the table reports
    _settle(0.05)
    check("a lap picked")


def test_the_dialog_names_the_pass_and_says_why_run_up_is_off():
    win = _window()
    lap, _cid = _c3()
    _play_c3(win)
    got = {}

    def lines(dlg):
        notes = [lab.text() for lab in dlg.findChildren(QLabel) if lab.property("role") == "Note"]
        return notes

    def act(dlg, rows):
        got["pass"] = (lines(dlg), rows["Run-up / run-off"].toolTip())
        rows["Export"].setCurrentIndex(0)             # back to "This lap"
        got["lap"] = (lines(dlg), rows["Run-up / run-off"].toolTip())
        return QDialog.Rejected
    _export(win, lambda: win.exports.export_pass_video(lap, 3, "C3"), act)
    pass_notes, pass_tip = got["pass"]
    lap_notes, lap_tip = got["lap"]
    assert f"Lap {lap + 1}  ·  C3  ·  2.32 s" in pass_notes, pass_notes
    assert not any("Δ" in n or "Selected lap" in n for n in pass_notes), pass_notes
    assert pass_tip == "A pass carries its own lead-in and 1 s after the exit.", pass_tip
    # switched back to a lap scope: the lines are the lap export's own, exactly
    # ...the Track and date line on, as a footage export opens (wave 46): named in the description
    assert lap_notes == [win.exports._EXPORT_STYLE_DESC[broadcast.STYLE_CLASSIC]
                         + win.exports._track_date_note(win.session),
                         f"Selected lap {lap + 1}  ·  0:44.950"], lap_notes
    assert lap_tip == "", lap_tip


def test_the_dialog_names_the_lap_the_export_row_renders():
    """The line above the form names what WILL render, from the same `scope_lap_ids` as the
    hint's "Renders …". It said "Selected lap 1 · …" whatever the Export row, so on "Best lap"
    it showed another lap's time above "Renders lap 13." (discovery 11)."""
    win = _window()
    s = win.session
    best = s.best_lap_id()
    other = next(i for i in s.valid_lap_ids() if i != best)
    before, primary = win.view.table.selected_lap_ids(), win.view._corner_lap
    win.view.table.select([other])
    win.view._on_laps_selected([other])               # the lap pick the table reports
    _settle(0.05)
    got = {}

    def act(dlg, rows):
        combo = rows["Export"]
        for i in range(combo.count()):
            combo.setCurrentIndex(i)
            got[combo.itemText(i)] = [
                lab.text() for lab in dlg.findChildren(QLabel) if lab.property("role") == "Note"]
        return QDialog.Rejected
    try:
        _export(win, win.exports.export_overlay_video, act)
    finally:
        win.view.table.select(before)
        win.view._corner_lap = primary
        _settle(0.05)
    texts = {k: v[1] for k, v in got.items()}
    keys = list(texts)
    this, best_row, every, session = (texts[k] for k in keys[:4])
    assert this == f"Selected lap {other + 1}  ·  {fmt_time(s.lap_time(other))}", texts
    assert best_row == f"Best lap {best + 1}  ·  {fmt_time(s.lap_time(best))}", texts
    n = len(s.valid_lap_ids())
    assert every == f"All laps  ·  {n} laps, one file each", texts
    assert session.startswith("Full session  ·  "), texts
    assert not any("Selected lap" in t for t in (best_row, every, session)), texts


def _rows(dlg):
    form = dlg.findChild(QFormLayout)
    rows = {}
    for r in range(form.rowCount()):
        label = form.itemAt(r, QFormLayout.ItemRole.LabelRole)
        field = form.itemAt(r, QFormLayout.ItemRole.FieldRole)
        if label is not None and field is not None:
            rows[label.widget().text()] = field.widget()
    return rows


def _export(win, call, act):
    """Run an export entry with the options dialog answered by `act(dlg, rows)`; the save panel
    answers a path under the demo's temp dir, and the render is captured, not run."""
    seen = {"specs": None, "save": None}
    orig_exec = QDialog.exec
    ctl = win.exports
    orig_save, orig_run = ctl._export_save_path, ctl._run_video_export

    def save(_title, suffix, _filt):
        seen["save"] = suffix
        return os.path.join(_DEMO["dir"].name, "out" + suffix)

    def run(specs, **_kw):
        seen["specs"] = specs
        for spec in specs:
            spec.source.cleanup()
    QDialog.exec = lambda dlg: act(dlg, _rows(dlg))
    ctl._export_save_path, ctl._run_video_export = save, run
    try:
        call()
    finally:
        QDialog.exec = orig_exec
        ctl._export_save_path, ctl._run_video_export = orig_save, orig_run
    return seen


def test_the_pass_command_opens_the_dialog_on_this_pass_and_exports_it():
    win = _window()
    lap, _cid = _c3()
    prefs.set(win.exports._PREF_EXPORT_SCOPE, 1)          # the owner's last scope: Best lap
    assert _play_c3(win) == (3, lap)
    opened = {}

    def act(dlg, rows):
        scope = rows["Export"]
        opened["scope"] = scope.currentText()
        opened["items"] = [scope.itemText(i) for i in range(scope.count())]
        opened["lead"] = rows["Run-up / run-off"].isEnabled()
        box = next(b for b in rows["Extras"].findChildren(QCheckBox)
                   if b.text() == win.exports._GHOST_LABEL)
        opened["ghost"] = (box.isEnabled(), box.toolTip())
        opened["hint"] = " ".join(lab.text() for lab in dlg.findChildren(QLabel)
                                  if lab.property("role") == "Hint")
        return QDialog.Accepted
    seen = _export(win, lambda: win.exports.export_pass_video(lap, 3, "C3"), act)
    assert opened["scope"] == f"This pass — C3, lap {lap + 1}", opened
    assert opened["items"][-1] == opened["scope"] and len(opened["items"]) == 5
    assert opened["lead"] is False and opened["ghost"][0] is False
    assert opened["ghost"][1] == f"Off here: {ghost.PASS_REASON}", opened["ghost"]
    assert f"lap {lap + 1}'s pass through C3" in opened["hint"], opened["hint"]
    assert seen["save"] == f"_lap{lap + 1}_C3_overlay.mp4", seen["save"]
    (spec,) = seen["specs"]
    assert spec.pass_subject is not None and spec.pass_subject.cid == 3 and spec.lap_id == lap
    assert (spec.t0, spec.t1) == ev.pass_window_for_export(win.session, lap, 3)[::3]
    # a pass is the subject of one export: the remembered scope is still Best lap
    assert prefs.get(win.exports._PREF_EXPORT_SCOPE, None) == 1


def test_file_export_offers_the_named_pass_and_the_palette_lists_it():
    win = _window()
    lap, _cid = _c3()
    prefs.set(win.exports._PREF_EXPORT_SCOPE, 0)
    _play_c3(win)
    titles = [t for t, _call in win.quickest_pass_commands()]
    assert f"Export the C3 pass — lap {lap + 1}…" in titles, titles
    opened = {}

    def act(dlg, rows):
        scope: QComboBox = rows["Export"]
        opened["scope"] = scope.currentText()
        opened["last"] = scope.itemText(scope.count() - 1)
        return QDialog.Rejected
    _export(win, win.exports.export_overlay_video, act)
    assert opened == {"scope": "This lap", "last": f"This pass — C3, lap {lap + 1}"}, opened
    # the command runs the pass's export
    called = []
    orig = win.exports.export_pass_video
    win.exports.export_pass_video = lambda *a: called.append(a)
    try:
        dict(win.quickest_pass_commands())[f"Export the C3 pass — lap {lap + 1}…"]()
    finally:
        win.exports.export_pass_video = orig
    assert called == [(lap, 3, "C3")], called
    # another lap picked: the view forgets the pass, and so do the dialog and the palette
    win.view._forget_quickest_cycle()                 # what a lap pick does (cool/play-every-pass)
    assert win.exports.pass_subject() is None
    assert not any(t.startswith("Export the") for t, _c in win.quickest_pass_commands())
    _export(win, win.exports.export_overlay_video, act)
    assert "pass" not in opened["last"], opened


# ------------------------------------------------------------------ the chapter seam, real render
SW, SH = 640, 360
CYCLE = 12          # the picture codes its global source frame modulo this, as a flat grey level


def _level(k):
    # 12 levels apart: the gray -> yuv420p -> rgb24 round trip moves a flat level by up to ~3
    return 24 + 12 * (k % CYCLE)


def _coded_picture(path, truth, first_payload, n_payloads, ffmpeg):
    """`synth_gopro.generate(video=)`: one chapter whose every frame is flat grey at
    `_level(global frame)`, 29.97 fps, so a decoded frame says which source frame it is."""
    g0 = first_payload * 30
    raw = np.concatenate([np.full((SH, SW), _level(g0 + i), np.uint8).ravel()
                          for i in range(CYCLE)])
    src = path + ".gray"
    raw.tofile(src)
    subprocess.run([ffmpeg, "-nostdin", "-hide_banner", "-loglevel", "error", "-stream_loop", "-1",
                    "-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{SW}x{SH}",
                    "-framerate", "30000/1001", "-i", src, "-frames:v", str(n_payloads * 30),
                    "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
                    "-x264-params", "keyint=30:min-keyint=30:scenecut=0",
                    "-video_track_timescale", "30000", "-an", "-n", path],
                   check=True, capture_output=True)


FPS_SRC = 30000 / 1001


def _showing(times):
    """The code of the source frame SHOWING at each media time. Every chapter of the synthetic
    recording starts on a frame of one 29.97 fps grid (chapter 2 at 187.187 s = frame 5610), so it
    is the global floor."""
    return np.floor(np.asarray(times) * FPS_SRC + 1e-6).astype(int) % CYCLE


def _off(got, want):
    off = (np.asarray(got) - np.asarray(want)) % CYCLE
    return np.where(off > CYCLE // 2, off - CYCLE, off)


# ------------------------------------------------------------------ the first frame, every kind
# Where in a source frame a clip starts: on one (0.0), and across the whole period. Not within
# `ev._SHOWING_TOLERANCE_S` (0.3 % of a frame) of the next one, which counts as showing.
START_FRACS = (0.0, 0.05, 0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85, 0.95)
_TW, _TH = 64, 36


def _moved(spec, frac, n):
    """`spec` moved (by less than a frame) to start `frac` of a source frame in, `n` frames long."""
    import dataclasses
    k = np.floor(spec.local_t0 * FPS_SRC)
    d = (k + frac) / FPS_SRC - spec.local_t0
    return dataclasses.replace(spec, t0=spec.t0 + d, t1=spec.t0 + d + n / FPS_SRC)


def _decoded(argv):
    raw = subprocess.run(argv, capture_output=True, check=True, timeout=60).stdout
    frames = np.frombuffer(raw, np.uint8).reshape(-1, _TH, _TW, 3)
    mid = frames[:, _TH // 2, _TW // 2, 1].astype(float)
    return raw, np.round((mid - 24) / 12).astype(int) % CYCLE


def _accurate_seek(argv, fps, scale):
    """The decode as it was before it picked the frame showing: ffmpeg's accurate seek, the `fps`
    filter's own (nearest-slot) rounding, the seek offset by the input's start time."""
    old = [a for a in argv if a != "-noaccurate_seek"]
    if "-seek_timestamp" in old:
        at = old.index("-seek_timestamp")
        del old[at:at + 2]
    old[old.index("-vf") + 1] = f"fps={fps:.6f},{scale}"
    return old


# THE PER-PR CUT of the sweep below (the whole sweep is `…_from_every_start`, a slow registration,
# tests/_slow.py). The seam kind runs every start: the concat input's own start time moves its seek,
# so it is the kind whose every start has failed. Each single-file kind runs ONE, the five chosen
# so that together they hold each place a start can fall: on a source frame (the lap: the start
# whose decode must stay byte for byte the accurate seek's), just in (pane A), under half a frame
# (the corner pass: it opened on a duplicate of the next frame), past half (the sector pass: the
# next frame on every frame) and a hair before the next frame (pane B). The fine and the coarse
# clock files run the same four places.
FRACS_PR = {"lap": (0.0,), "lap across the seam": START_FRACS, "corner pass": (0.45,),
            "sector pass": (0.55,), "pass compare, pane A": (0.05,),
            "pass compare, pane B": (0.95,)}
CLOCK_FRACS_PR = (0.0, 0.45, 0.55, 0.95)


def test_every_export_opens_on_the_frame_showing_at_its_start():
    """The sweep on FRACS_PR and CLOCK_FRACS_PR (each place a start can fall, per kind and per
    clock): see `_first_frames`."""
    _first_frames(FRACS_PR.__getitem__, CLOCK_FRACS_PR)


def test_every_export_opens_on_the_frame_showing_at_its_start_from_every_start():
    """The whole sweep: every kind and both clock files from every one of START_FRACS (~115 decodes,
    ~10 s alone, 2026-12-13): one assertion swept over the start, so a slow registration
    (tests/_slow.py); FRACS_PR keeps each place a start can fall on every pull request."""
    _first_frames(lambda _kind: START_FRACS, START_FRACS)


def _first_frames(fracs_for, clock_fracs):
    """THE SWEEP (cool/export-first-frame). Every export kind decodes its footage through ONE
    command, `build_decode_cmd`: a lap, a lap across the chapter seam, a corner pass, a sector
    pass and both panes of a pass compare, each built by the app's own builder on the synthetic
    two-chapter recording whose picture codes its own source frame, then moved to start at
    `fracs_for(kind)` of a source frame in (`START_FRACS`, the whole sweep). Output frame i must
    be the source frame SHOWING at clip_start + i/fps — the instant its overlay is drawn for — for
    every i from 0, exactly.

    Measured on main before the fix (29.97 fps; software and VideoToolbox decode alike): from a
    single file, a start under half a frame in opened on a duplicate of the NEXT source frame, and
    one past half a frame showed the next source frame on every frame of the clip — the picture a
    whole frame (33 ms) ahead of its telemetry; across the seam the concat input's start time
    (-21.3 ms of AAC priming) moved the seek too, so a start on a source frame showed the frame
    BEFORE from its second frame on. Only a single-file start on a source frame was right, and
    that decode is byte for byte what it was (the pre-fix argv rebuilt and decoded alongside)."""
    if not ev.ffmpeg_available():
        assert os.path.join(".pixi", "envs") not in os.environ.get("CONDA_PREFIX", ""), \
            "ffmpeg is a locked dependency inside the pixi env"
        return
    from studio import export_compare as ec
    from studio import stats
    from studio.compare_controller import PassAnchor
    from studio.dev import synth_gopro as sg
    from studio.session import Session
    tmp = tempfile.TemporaryDirectory(prefix="pass_export_first_frame_")
    # with sound: its AAC priming is what the concat input reports as its start time
    rec = sg.generate(os.path.join(tmp.name, "rec"), laps=6, chapters=2, video=_coded_picture,
                      audio=True)
    s = Session.load(chapters.discover_siblings(rec.paths[0]))
    length = rec.truth.circuit.length
    start, _ = s.timing_lines_latlon()
    assert s.apply_timing_lines_latlon(
        start, [rec.truth.line_at(length * f) for f in (1 / 3, 2 / 3, 0.85)], confirmed=True)
    seam = s.chapters.chapters[1].offset
    laps = s.valid_lap_ids()
    cfg = ev.OverlayConfig(out_height=_TH, encoder="libx264", hwaccel_decode=False)
    kinds = []
    lap = next(x for x in laps if ev.lap_window_for_export(s, x)[1] < seam)
    kinds.append(("lap", ev.build_lap_spec(s, "x.mp4", lap, config=cfg)))
    lap = next(x for x in laps if ev.lap_window_for_export(s, x)[0] < seam - 2.0
               < ev.lap_window_for_export(s, x)[1])
    kinds.append(("lap across the seam", ev.build_lap_spec(s, "x.mp4", lap, config=cfg)))
    corner = next((x, c.cid) for x in laps for c in s.corners.corner_list()
                  if ev.pass_subject(s, x, c.cid) and ev.pass_window_for_export(s, x, c.cid)[3] < seam)
    kinds.append(("corner pass", ev.build_pass_spec(s, "x.mp4", *corner, config=cfg)))
    sector = next((x, stats.sector_key(c)) for x in laps for c in range(4)
                  if ev.pass_subject(s, x, stats.sector_key(c))
                  and ev.pass_window_for_export(s, x, stats.sector_key(c))[3] < seam)
    kinds.append(("sector pass", ev.build_pass_spec(s, "x.mp4", *sector, config=cfg)))
    a, b = laps[0], laps[1]
    cid = next(c.cid for c in s.corners.corner_list()
               if ev.pass_subject(s, a, c.cid) and ev.pass_subject(s, b, c.cid))
    sides = [(*s.stretch_edges(x, cid), *s.stretch_clip(x, cid), ev.pass_subject(s, x, cid).time_s)
             for x in (a, b)]
    anchor = PassAnchor.between(s, a, b, f"C{cid}", "", *sides, key=cid, held_neutral=True)
    compare = ec.build_pass_compare_spec(
        s, "x.mp4", a, b, anchor,
        config=ec.CompareConfig(out_height=_TH, encoder="libx264", hwaccel_decode=False))
    kinds += [("pass compare, pane A", compare), ("pass compare, pane B", compare.spec_b())]
    assert [bool(k[1].source.concat_list_path) for k in kinds] == [False, True] + [False] * 4
    n = 8
    scale = f"scale={_TW}:{_TH}"
    wrong = []
    for name, spec in kinds:
        for frac in fracs_for(name):
            moved = _moved(spec, frac, n)
            argv = ev.build_decode_cmd(moved, _TW, _TH, FPS_SRC, False, scale)
            raw, got = _decoded(argv)
            assert len(got) == n, (name, frac, len(got))
            off = _off(got, _showing(moved.t0 + np.arange(n) / FPS_SRC))
            if np.any(off):
                wrong.append(f"{name} from {frac:.2f} of a frame in: {off.tolist()}")
            if frac == 0.0 and not moved.source.concat_list_path:
                old, _ = _decoded(_accurate_seek(argv, FPS_SRC, scale))
                assert raw == old, f"{name}: a start on a source frame no longer decodes as it did"
    assert all(ev.picks_the_frame_showing(ev.source_tick(k[1].source.probe_path)) for k in kinds)
    for _name, spec in kinds:
        spec.source.cleanup()
    compare.cleanup()
    wrong += _clock_sweep(tmp.name, n, clock_fracs)
    tmp.cleanup()
    assert not wrong, ("output frames that are not the source frame showing at their instant "
                       "(by how many source frames):\n  " + "\n  ".join(wrong))
    starts = sum(len(fracs_for(name)) for name, _spec in kinds)
    print(f"ok the first frame: {len(kinds)} export kinds, {starts} starts, every "
          f"frame the source frame showing at its instant; 30 and 25 fps on a fine clock too, "
          f"and on a frame-coarse one the decode it always had")


def _coded_file(path, rate, timescale, frames=900):
    """One file of `_coded_picture`'s flat coded frames at a whole `rate`, its track on `timescale`
    (`rate` itself is a clock no finer than a frame; ffmpeg's default for mp4 is far finer)."""
    raw = np.concatenate([np.full((SH, SW), _level(i), np.uint8).ravel() for i in range(CYCLE)])
    raw.tofile(path + ".gray")
    subprocess.run([ev.FFMPEG, "-nostdin", "-hide_banner", "-loglevel", "error", "-stream_loop",
                    "-1", "-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{SW}x{SH}",
                    "-framerate", str(rate), "-i", path + ".gray", "-frames:v", str(frames),
                    "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
                    "-x264-params", f"keyint={rate}:min-keyint={rate}:scenecut=0",
                    *(["-video_track_timescale", str(timescale)] if timescale else []),
                    "-an", "-n", path], check=True, capture_output=True, timeout=120)


def _clock_sweep(folder, n, fracs):
    """THE CLOCK DECIDES THE PICK (#647 review, P3-1). A non-accurate seek snaps its offset to the
    stream's tick, which on a 1/25 or 1/30 clock is a whole frame: the pick put such a clip one or
    two frames ahead where the accurate seek had been exact. So a 30 and a 25 fps file on ffmpeg's
    own fine clock must be exact at every start, and the same pictures on a frame-coarse clock
    must decode with the very argv (and bytes) the accurate seek gave."""
    wrong = []
    for rate in (30, 25):
        for timescale in (None, rate):
            path = os.path.join(folder, f"coded_{rate}_{timescale or 'fine'}.mp4")
            _coded_file(path, rate, timescale)
            fine = ev.picks_the_frame_showing(ev.source_tick(path))
            assert fine == (timescale is None), (path, ev.source_tick(path))
            scale = f"scale={_TW}:{_TH}"
            for frac in fracs:
                t0 = (400 + frac) / rate
                spec = ev.ExportSpec(src_path=path, out_path="x.mp4", lap_id=0, t0=t0,
                                     t1=t0 + n / rate)
                argv = ev.build_decode_cmd(spec, _TW, _TH, float(rate), False, scale)
                raw, got = _decoded(argv)
                if fine:
                    off = _off(got, np.floor((t0 + np.arange(n) / rate) * rate + 1e-6))
                    if len(got) != n or np.any(off):
                        wrong.append(f"{rate} fps, fine clock, from {frac:.2f} of a frame in: "
                                     f"{off.tolist()}")
                else:
                    assert argv == _accurate_seek(argv, float(rate), scale), argv
    return wrong


def test_a_pass_that_straddles_the_chapter_seam_stays_in_sync():
    if not ev.ffmpeg_available():
        assert os.path.join(".pixi", "envs") not in os.environ.get("CONDA_PREFIX", ""), \
            "ffmpeg is a locked dependency inside the pixi env"
        return
    from studio.dev import synth_gopro as sg
    from studio.session import Session
    tmp = tempfile.TemporaryDirectory(prefix="pass_export_seam_")
    rec = sg.generate(os.path.join(tmp.name, "rec"), laps=3, chapters=2, video=_coded_picture,
                      audio=True)
    s = Session.load(chapters.discover_siblings(rec.paths[0]))
    seam = s.chapters.chapters[1].offset
    found = [(lap, c.cid) for lap in s.valid_lap_ids() for c in s.corners.corner_list()
             if (w := ev.pass_window_for_export(s, lap, c.cid)) and w[0] < seam < w[3]]
    assert found, "no pass of the synthetic recording straddles its chapter seam"
    lap, cid = found[0]
    _render_through_the_seam(s, lap, cid, tmp.name, seam)
    tmp.cleanup()


def _render_through_the_seam(s, lap, cid, folder, seam):
    """Render lap `lap`'s pass through `cid` (a corner's or a sector's), whose window holds the
    two-chapter recording's `seam`, over `_coded_picture`, and check it frame by frame."""
    out = os.path.join(folder, "pass.mp4")
    cfg = ev.OverlayConfig(out_height=SH, encoder="libx264", hwaccel_decode=False)
    spec = ev.build_pass_spec(s, out, lap, cid, config=cfg)
    assert spec.source.concat_list_path, "the pass's source is not the two-chapter span"
    try:
        res = ev.Renderer(s, spec).run()
    finally:
        spec.source.cleanup()
    times = ev.frame_times(spec.t0, spec.t1, 30000 / 1001)
    probe = json.loads(subprocess.run(
        [ev.FFPROBE, "-v", "error", "-show_entries",
         "stream=codec_type,start_time,duration,nb_frames", "-of", "json", res.out_path],
        capture_output=True, text=True, check=True).stdout)["streams"]
    video = next(x for x in probe if x["codec_type"] == "video")
    audio = next(x for x in probe if x["codec_type"] == "audio")
    assert int(video["nb_frames"]) == len(times), (video, len(times))
    frame = 1001 / 30000
    assert abs(float(video["duration"]) - len(times) * frame) < frame, video
    assert abs(float(audio["start_time"]) - float(video["start_time"])) < frame / 2, probe
    assert abs(float(audio["duration"]) - float(video["duration"])) <= frame, probe
    raw = subprocess.run([ev.FFMPEG, "-nostdin", "-v", "error", "-i", res.out_path, "-f",
                          "rawvideo", "-pix_fmt", "rgb24", "pipe:1"],
                         capture_output=True, check=True).stdout
    frames = np.frombuffer(raw, np.uint8).reshape(-1, SH, SW, 3)
    assert len(frames) == len(times)
    # THE PICTURE: every frame, the first one included, is the source frame SHOWING at its media
    # time (floor) — the instant its overlay is drawn for — and on both sides of the seam the
    # picture advances exactly one source frame per frame: none dropped, none held. No tolerance:
    # until cool/export-first-frame the first frame could be the NEXT source frame (or the whole
    # clip one frame ahead), which this used to allow (`test_every_export_opens_on_the_frame_
    # showing_at_its_start` has the sweep).
    mid = frames[:, SH // 2 - 20:SH // 2 + 20, SW // 2 - 20:SW // 2 + 20, 1].mean(axis=(1, 2))
    got = np.round((mid - 24) / 12).astype(int) % CYCLE
    off = _off(got, _showing(times))
    i_seam = int(np.searchsorted(times, seam))
    assert 0 < i_seam < len(times) - 1
    assert not np.any(off), (
        f"frames showing another source frame (clip start {times[0] * FPS_SRC % 1:.2f} of a "
        f"frame in, seam at frame {i_seam}): {np.flatnonzero(off)[:6]} by "
        f"{off[np.flatnonzero(off)][:6]}")
    steps = np.diff(got) % CYCLE
    assert np.all(steps == 1), f"a source frame dropped or held at {np.flatnonzero(steps != 1) + 1}"
    # THE OVERLAY: the corner time lands on exactly the planned exit frame
    painter = ev.OverlayPainter(s, spec, SW, SH, 30000 / 1001)
    r = painter._strip_rect
    x, y, w, h = (int(round(v)) for v in (r.x(), r.y(), r.width(), r.height()))
    ink = (frames[:, y:y + h, x:x + w].min(axis=3) > 200).sum(axis=(1, 2))
    i_exit = int(np.searchsorted(times, spec.lap_t1 - ev.ON_LINE_S))
    jump = int(np.argmax(np.diff(ink))) + 1
    assert jump == i_exit, (jump, i_exit, ink[i_exit - 3:i_exit + 3].tolist())


# ------------------------------------------------------------------ a SECTOR's pass
# The demo's four mid-straight lines (tests/test_quickest_sectors.py's four-line case): five
# sectors of 6-13 s, S1 opening on the start/finish line and S5 closing on it.
SECTOR_STRAIGHTS = (1, 2, 4, 5)


def _sector_lines(truth, straights):
    return [truth.line_at(sum(truth.circuit.straights[j]) / 2.0) for j in straights]


def _sector_session():
    if "sectors" not in _DEMO:
        from studio.session import Session
        s = Session.load([_demo_path()])
        start, _ = s.timing_lines_latlon()
        assert s.apply_timing_lines_latlon(start, _sector_lines(_DEMO["truth"], SECTOR_STRAIGHTS),
                                           confirmed=True)
        _DEMO["sectors"] = s
    return _DEMO["sectors"]


def test_a_sector_pass_exports_the_clip_its_row_plays():
    from studio import stats
    s = _sector_session()
    qs = s.quickest_sectors()
    assert [qp.cid for qp in qs.passes] == [stats.sector_key(c) for c in range(5)]
    for qp in qs.passes:
        for lap in qp.play_order():
            clip = s.stretch_clip(lap, qp.cid)
            t0, t_in, t_out, t1 = ev.pass_window_for_export(s, lap, qp.cid)
            assert (t0, t1) == (ev._media_time(s, clip[0]), ev._media_time(s, clip[1])), lap
            # the lines: 2 s in from the clip's start, 1 s in from its end, the split between them
            # (on the media clock, whose rate differs from the telemetry's by parts per million)
            assert abs((t_in - t0) - 2.0) < 1e-3 and abs((t1 - t_out) - 1.0) < 1e-3, (t0, t_in)
            assert abs((t_out - t_in) - s.stretch_time(lap, qp.cid)) < 1e-3, (lap, qp.cid)
    qp = qs.passes[1]
    spec = ev.build_pass_spec(s, "s.mp4", qp.lap_id, qp.cid)
    assert spec.pass_subject == ev.PassSubject(qp.cid, "S2", qp.time_s), spec.pass_subject
    assert (spec.lead_in, spec.lead_out) == (spec.lap_t0 - spec.t0, spec.t1 - spec.lap_t1)
    (built,) = ev.build_scope_specs(s, "s.mp4", ev.SCOPE_PASS, lap_id=qp.lap_id, cid=qp.cid,
                                    lead=5.0)
    assert (built.t0, built.t1, built.pass_subject) == (spec.t0, spec.t1, spec.pass_subject)
    assert ev.overlay_output_name("GX019000", qp.lap_id, None, "S2") == \
        f"GX019000_lap{qp.lap_id + 1}_S2_overlay.mp4"
    for x in (spec, built):
        x.source.cleanup()


def test_a_sector_clip_names_the_sector_and_its_split_from_the_last_line_only():
    s = _sector_session()
    qs = s.quickest_sectors()
    for qp, name in ((qs.passes[0], "S1"), (qs.passes[1], "S2")):
        spec = ev.build_pass_spec(s, "s.mp4", qp.lap_id, qp.cid, config=ev.OverlayConfig(
            out_height=720, elements=(corner_cards.CornerCardsElement.name,)))
        head, text = f"LAP {qp.lap_id + 1}   {name}", f"{qp.time_s:.2f} s"
        m = _marks(spec)
        runs = {k: ev._frame_strip_runs(s, ev.overlay_values_at(s, t, spec), spec, None)
                for k, t in m.items()}
        # S1's lead-in is the previous lap's last 2 s: the plate still names the exported lap
        assert runs["before"] == (head, "", "", 0.0), runs["before"]
        assert runs["in"][0] == head and 0.0 < runs["in"][3] < 1.0, runs["in"]
        assert runs["last_in"][0] == head, runs["last_in"]
        assert runs["exit"] == (f"{head} · {text}", "", "", 1.0), runs["exit"]
        for t in ev.frame_times(spec.t0, spec.t1, FPS):
            vals = ev.overlay_values_at(s, float(t), spec)
            label, tail, _c, _f = ev._frame_strip_runs(s, vals, spec, None)
            # no lap clock, Δ or ★, and a tie (every demo sector is one) is never "quickest"
            assert ":" not in label and "Δ" not in label + tail and "★" not in label + tail, label
            assert not {"fastest", "quickest"} & set(label.lower().split()), label
        assert broadcast.tower_texts(runs["exit"][0], "", "Δbest") == (
            f"LAP {qp.lap_id + 1}", f"{name} · {text}", "")
        # a sector clip carries no corner card, though one was asked for
        painter = ev.OverlayPainter(s, spec, 1280, 720, FPS)
        assert corner_cards.CornerCardsElement.name not in [e.name for e in painter.elements]
        spec.source.cleanup()


def test_a_sector_pass_with_no_counted_split_says_why():
    from studio import stats
    s = _sector_session()
    lap, key = s.split_matrix().lap_ids[3], stats.sector_key(1)
    real = s.stretch_time
    s.stretch_time = lambda i, k: None if (i, k) == (lap, key) else real(i, k)
    try:
        assert ev.pass_subject(s, lap, key) is None
        try:
            ev.build_pass_spec(s, "s.mp4", lap, key)
        except ValueError as exc:
            assert str(exc) == f"lap {lap + 1} has no timed pass through S2 to export", exc
        else:
            raise AssertionError("a sector pass with no counted split was exported")
    finally:
        del s.stretch_time
    # a sector that is not there has no window
    assert ev.pass_window_for_export(s, lap, stats.sector_key(9)) is None


def _probe_streams(path):
    return json.loads(subprocess.run(
        [ev.FFPROBE, "-v", "error", "-show_entries",
         "stream=codec_type,start_time,duration,nb_frames,r_frame_rate", "-of", "json", path],
        capture_output=True, text=True, check=True).stdout)["streams"]


def test_a_sector_clip_renders_its_window_frame_for_frame():
    """A real render of the demo's shortest sector pass (S2, a 9 s clip) at 360p: the file holds
    exactly the planned frames, for exactly the window's duration."""
    if not ev.ffmpeg_available():
        assert os.path.join(".pixi", "envs") not in os.environ.get("CONDA_PREFIX", ""), \
            "ffmpeg is a locked dependency inside the pixi env"
        return
    s = _sector_session()
    qp = s.quickest_sectors().passes[1]
    out = os.path.join(_DEMO["dir"].name, "sector.mp4")
    cfg = ev.OverlayConfig(out_height=360, encoder="libx264", hwaccel_decode=False)
    spec = ev.build_pass_spec(s, out, qp.lap_id, qp.cid, config=cfg)
    try:
        res = ev.Renderer(s, spec).run()
    finally:
        spec.source.cleanup()
    video = next(x for x in _probe_streams(res.out_path) if x["codec_type"] == "video")
    num, den = (int(v) for v in video["r_frame_rate"].split("/"))
    times = ev.frame_times(spec.t0, spec.t1, num / den)
    frame = den / num
    assert int(video["nb_frames"]) == len(times) == res.frames, (video, len(times), res.frames)
    assert abs(float(video["duration"]) - (spec.t1 - spec.t0)) < frame, (video, spec.t1 - spec.t0)


def test_a_sector_pass_that_straddles_the_chapter_seam_stays_in_sync():
    """The synthetic two-chapter recording with three sector lines: the shortest sector pass whose
    window holds the seam (the last sector, closing on the finish line) renders in sync."""
    if not ev.ffmpeg_available():
        assert os.path.join(".pixi", "envs") not in os.environ.get("CONDA_PREFIX", ""), \
            "ffmpeg is a locked dependency inside the pixi env"
        return
    from studio import stats
    from studio.dev import synth_gopro as sg
    from studio.session import Session
    tmp = tempfile.TemporaryDirectory(prefix="sector_export_seam_")
    rec = sg.generate(os.path.join(tmp.name, "rec"), laps=6, chapters=2, video=_coded_picture,
                      audio=True)
    s = Session.load(chapters.discover_siblings(rec.paths[0]))
    length = rec.truth.circuit.length
    start, _ = s.timing_lines_latlon()
    assert s.apply_timing_lines_latlon(
        start, [rec.truth.line_at(length * f) for f in (1 / 3, 2 / 3, 0.85)], confirmed=True)
    seam = s.chapters.chapters[1].offset
    m = s.split_matrix()
    assert m is not None, "the synthetic recording has no SPLITS grid"
    found = sorted((w[3] - w[0], lap, stats.sector_key(c))
                   for lap in m.lap_ids for c in range(m.columns)
                   if (w := ev.pass_window_for_export(s, lap, stats.sector_key(c)))
                   and w[0] < seam < w[3])
    assert found, "no sector pass of the synthetic recording straddles its chapter seam"
    _span, lap, key = found[0]
    _render_through_the_seam(s, lap, key, tmp.name, seam)
    tmp.cleanup()


#: Where the whole sweep runs: its own registration, `slow.<name>`, where PACER_SLOW=1.
SLOW_CHECKS = (test_every_export_opens_on_the_frame_showing_at_its_start_from_every_start,)


def _run_all():
    tests = [(n, f) for n, f in sorted(globals().items())
             if n.startswith("test_") and callable(f) and f not in SLOW_CHECKS]
    failed = 0
    for name, fn in tests:
        try:
            fn()
            print(f"PASS {name}")
        except Exception as exc:  # noqa: BLE001
            failed += 1
            print(f"FAIL {name}: {exc!r}")
            import traceback
            traceback.print_exc()
    print(f"\n{len(tests) - failed}/{len(tests)} passed")
    return failed


if __name__ == "__main__":
    import _slow
    if _slow.requested():
        sys.exit(_slow.run(SLOW_CHECKS))
    sys.exit(1 if _run_all() else 0)
