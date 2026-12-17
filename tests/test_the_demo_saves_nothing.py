"""The synthetic demo's debrief says "nothing is saved" — on the real window, that is now true.

WHY. Every demo open lands on a debrief whose first line is `DEMO_DEBRIEF_LINE` ("This is the
synthetic demo, so nothing is saved: …"). Measured on 0.60.0 through the real window, jailed: a
start/finish drag wrote `pacer-synthetic-demo.pacer.json` into the demo's cache folder (and Undo
rewrote it), so the next open restored the moved line — best lap 0:44.948 where the published demo
says 0:44.950 — with Edit ▸ Revert lit; B wrote the mark to marks.json and the next open listed it;
File ▸ Save as track… was offered, suggested "Synthetic demo circuit" and wrote tracks.json ("future
recordings here auto-detect it"); and the focus line under that debrief promised "Next time you're
here, Pacer will say whether it moved." of a list that dies with the open.

What is pinned, on one generated demo (`make_demo.make`, the published telemetry):
  * after a drag, an Undo, a second drag, a mark and a refused Save as track…, then quit, the
    app-support tree (the demo's cache folder inside it) holds exactly the files it held before,
    byte for byte; the drag and the mark still work in the session, and the status bar says
    nothing alarming about a save;
  * a reopen shows the published best lap and no mark;
  * a sidecar, a mark and a saved circuit an EARLIER version wrote for the demo are not read (the
    published best lap again, no mark) and are left exactly as they were (bytes and mtime);
  * the same recording opened from anywhere else is an ordinary recording and still saves all
    three (the guard against over-reach), and its focus line keeps its "next time".

Jailed (a fresh app-support folder per run, `PACER_APP_SUPPORT_DIR`), fake player (PACER_NO_MEDIA).
Run: QT_QPA_PLATFORM=offscreen python tests/test_the_demo_saves_nothing.py
"""

import contextlib
import json
import os
import shutil
import sys
import tempfile

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ["PACER_NO_MEDIA"] = "1"
_REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, _REPO)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from _qtapp import themed_app  # noqa: E402
from _qtwait import pump_until, settle  # noqa: E402

from studio import app_support, demo, marks, sidecar, track_db  # noqa: E402
from studio._signal import fmt_time  # noqa: E402
from studio.library_controller import DEMO_DEBRIEF_LINE  # noqa: E402
from studio.session import Seg  # noqa: E402

_APP = themed_app()
# The published demo's best lap (`make_demo`'s telemetry at the built-in line, as the app times it).
_PUBLISHED_BEST = "0:44.950"
_GEN: dict = {}


def _generated() -> str:
    """The demo recording, generated once per process (its telemetry is the published one)."""
    if "path" not in _GEN:
        from studio.dev import make_demo as md
        _GEN["dir"] = tempfile.TemporaryDirectory(prefix="demo_saves_gen_")
        _GEN["path"] = os.path.join(_GEN["dir"].name, "demo.mp4")
        md.make(_GEN["path"], render=False)
    return _GEN["path"]


@contextlib.contextmanager
def _app_support():
    """A fresh app-support folder for every store (each resolves `app_support.resolve` per call),
    with the demo in its cache; the env's demo override is cleared so the CACHE is the demo."""
    saved = {k: os.environ.get(k) for k in (app_support.DIR_ENV, "PACER_DEMO_MP4")}
    with tempfile.TemporaryDirectory(prefix="demo_saves_as_") as d:
        os.environ[app_support.DIR_ENV] = d
        os.environ.pop("PACER_DEMO_MP4", None)
        try:
            os.makedirs(os.path.dirname(demo.demo_cache_path()))
            shutil.copyfile(_generated(), demo.demo_cache_path())
            yield d
        finally:
            for k, v in saved.items():
                if v is None:
                    os.environ.pop(k, None)
                else:
                    os.environ[k] = v


def _tree(root: str) -> dict:
    """Every file under `root`: relative path -> (bytes, mtime_ns)."""
    out = {}
    for folder, _dirs, files in os.walk(root):
        for f in files:
            p = os.path.join(folder, f)
            with open(p, "rb") as fh:
                out[os.path.relpath(p, root)] = (fh.read(), os.stat(p).st_mtime_ns)
    return out


@contextlib.contextmanager
def _window(path: str):
    from studio.app import StudioWindow
    win = StudioWindow([])
    win.resize(1440, 900)
    win.show()
    done = {"v": False}
    win.loadFinished.connect(lambda: done.__setitem__("v", True))
    win._open_recordings([path])
    try:
        pump_until(lambda: done["v"], 120, f"{path} to load")
        settle(0.4)
        yield win
    finally:
        win.close()
        win.deleteLater()
        _APP.processEvents()


def _best(win) -> str:
    return fmt_time(win.session.lap_time(win.session.best_lap_id()))


def _moved_start(win) -> Seg:
    """The start/finish line moved 6 m along the track: a drag that re-times every lap."""
    st = win.session.start_line
    dx, dy = st.x2 - st.x1, st.y2 - st.y1
    n = (dx * dx + dy * dy) ** 0.5
    px, py = -dy / n * 6.0, dx / n * 6.0
    return Seg(st.x1 + px, st.y1 + py, st.x2 + px, st.y2 + py)


def _drag(win) -> None:
    win.view._on_lines(_moved_start(win), list(win.session.sector_lines))
    settle(0.2)


def _add_mark(win) -> None:
    from PySide6.QtWidgets import QDialog

    from studio import app as app_mod
    keep = app_mod.MarkDialog.exec
    app_mod.MarkDialog.exec = lambda _self: QDialog.Accepted
    try:
        win.add_mark_at_playhead()
    finally:
        app_mod.MarkDialog.exec = keep
    settle(0.1)


def _save_as_track(win) -> None:
    from PySide6.QtWidgets import QInputDialog
    keep = QInputDialog.getText
    QInputDialog.getText = staticmethod(lambda *_a, text="", **_k: (text, True))
    win._confirm_replace_track = lambda *_a, **_k: True
    try:
        win._save_as_track()
    finally:
        QInputDialog.getText = keep
    settle(0.1)


def _manual_marks(win) -> int:
    return sum(1 for m in win._marks if m["kind"] == marks.KIND_MANUAL)


def _focus_lines(win) -> list[str]:
    return list(win.view.opportunities.focus_block._lines)


def test_a_demo_session_writes_nothing_and_reopens_as_published():
    with _app_support() as root:
        before = _tree(root)
        with _window(demo.demo_cache_path()) as win:
            assert win.library_ctl.debrief_pb_line() == DEMO_DEBRIEF_LINE
            assert _best(win) == _PUBLISHED_BEST, _best(win)
            focus = _focus_lines(win)
            assert focus and not any("Next time" in ln for ln in focus), focus
            _drag(win)
            moved = _best(win)
            assert moved != _PUBLISHED_BEST, "the drag did not re-time the demo"
            assert win.view.undo_timing_lines()
            _drag(win)
            said = win.statusBar().currentMessage()
            assert "saved" not in said and "couldn't" not in said, said
            _add_mark(win)
            assert _manual_marks(win) == 1, "a mark works in the demo session"
            win.exports.sync_menu()
            action = win._save_track_action
            assert not action.isEnabled(), "Save as track… is offered on the demo"
            assert action.text() == "Save as track… — the synthetic demo saves nothing", action.text()
            _save_as_track(win)
            assert win.statusBar().currentMessage().startswith("Save as track…: the synthetic demo")
        after = _tree(root)
        assert after == before, ("the demo wrote", sorted(set(after) ^ set(before)),
                                 sorted(k for k in set(after) & set(before)
                                        if after[k] != before[k]))
        with _window(demo.demo_cache_path()) as win:
            assert (_best(win), _manual_marks(win)) == (_PUBLISHED_BEST, 0), (_best(win),
                                                                             _manual_marks(win))
    print(f"ok the demo: dragged to {moved}, a mark, no file written; reopened at {_PUBLISHED_BEST}")


def test_what_an_earlier_version_wrote_for_the_demo_is_ignored_and_kept():
    with _app_support() as root, tempfile.TemporaryDirectory(prefix="demo_saves_own_") as own:
        # An ordinary copy of the same recording makes the three files an earlier version wrote
        # beside the demo: its moved line, a mark under its key, its circuit saved as a track.
        mine = os.path.join(own, "GX019001.MP4")
        shutil.copyfile(_generated(), mine)
        with _window(mine) as win:
            _drag(win)
            start, sectors = win.session.timing_lines_latlon()
            centroid, bbox = win.session.track_location()
            name = win.session.track_name
        side = sidecar.sidecar_path(demo.demo_cache_path())
        sidecar.save(side, name, start, sectors, confirmed=True)
        key = os.path.splitext(os.path.basename(demo.demo_cache_path()))[0]
        from studio import library
        marks.put_and_save(library.fingerprint(key), marks.new_mark(
            os.path.basename(demo.demo_cache_path()), 30.0))
        track_db.save_track(track_db.make_entry(name, centroid, start, sectors, bbox=bbox),
                            replace=True)
        stale = {p: v for p, v in _tree(root).items()
                 if p.endswith((".pacer.json", "marks.json", "tracks.json"))}
        assert len(stale) == 3, sorted(stale)
        with _window(demo.demo_cache_path()) as win:
            got = (_best(win), _manual_marks(win))
        assert got == (_PUBLISHED_BEST, 0), got
        now = _tree(root)
        assert {p: now.get(p) for p in stale} == stale, "a file the demo ignores was changed"
    print(f"ok stale demo files: ignored ({got[0]}, no mark) and left byte-identical")


def test_the_same_recording_anywhere_else_still_saves_everything():
    with _app_support() as root, tempfile.TemporaryDirectory(prefix="demo_saves_own_") as own:
        mine = os.path.join(own, "GX019002.MP4")
        shutil.copyfile(_generated(), mine)
        with _window(mine) as win:
            focus = _focus_lines(win)
            assert any("Next time" in ln for ln in focus), focus
            _drag(win)
            _add_mark(win)
            win.exports.sync_menu()
            assert win._save_track_action.isEnabled(), win._save_track_action.text()
            _save_as_track(win)
        assert os.path.isfile(sidecar.sidecar_path(mine)), "the line was not saved"
        with open(marks.marks_path()) as f:
            stored = json.load(f)["recordings"]
        assert sum(len(r["marks"]) for r in stored.values()) == 1, stored
        assert track_db.user_names(), "the track was not saved"
        assert os.path.isdir(root)
    print("ok an ordinary recording: line, mark and track saved")


def _open_in(win, path: str) -> None:
    done = {"v": False}
    conn = win.loadFinished.connect(lambda: done.__setitem__("v", True))
    win._open_recordings([path])
    try:
        pump_until(lambda: done["v"], 120, f"{path} to load")
    finally:
        win.loadFinished.disconnect(conn)
    settle(0.4)


def _stored_marks() -> int:
    if not os.path.isfile(marks.marks_path()):
        return 0
    with open(marks.marks_path()) as f:
        return sum(len(r.get("marks", [])) for r in json.load(f).get("recordings", {}).values())


def test_one_window_keeps_nothing_for_the_demo_and_everything_for_the_rest():
    """ONE window, the way a person moves: a recording of theirs, then the demo, then another of
    theirs — and the demo first, then theirs. The demo decision is per OPEN: a flag that outlived
    the demo would silently stop the next recording keeping its line, its marks and Save as track…,
    and a test that opens a fresh window per recording cannot see that."""
    from studio.app import StudioWindow

    def keeps_everything(win, mine, marks_before):
        focus = _focus_lines(win)
        assert any("Next time" in ln for ln in focus), (mine, focus)
        _drag(win)
        assert os.path.isfile(sidecar.sidecar_path(mine)), f"{mine}: the line was not saved"
        _add_mark(win)
        assert _stored_marks() == marks_before + 1, f"{mine}: the mark was not saved"
        win.exports.sync_menu()
        assert win._save_track_action.isEnabled(), (mine, win._save_track_action.text())

    def keeps_nothing(win, root):
        before = _tree(root)
        assert win.library_ctl.debrief_pb_line() == DEMO_DEBRIEF_LINE
        assert _best(win) == _PUBLISHED_BEST, _best(win)
        _drag(win)
        _add_mark(win)
        assert _manual_marks(win) == 1, "a mark works in the demo session"
        win.exports.sync_menu()
        assert not win._save_track_action.isEnabled(), "Save as track… is offered on the demo"
        after = _tree(root)
        assert after == before, ("the demo wrote", sorted(set(after) ^ set(before)),
                                 sorted(k for k in set(after) & set(before)
                                        if after[k] != before[k]))

    with _app_support() as root, tempfile.TemporaryDirectory(prefix="demo_saves_own_") as own:
        a, b = (os.path.join(own, n, f"GX01{n}.MP4") for n in ("9004", "9005"))
        for p in (a, b):
            os.makedirs(os.path.dirname(p))
            shutil.copyfile(_generated(), p)
        win = StudioWindow([])
        win.resize(1440, 900)
        win.show()
        try:
            _open_in(win, demo.demo_cache_path())       # the demo first …
            keeps_nothing(win, root)
            _open_in(win, a)                            # … then his: normal → demo → normal
            keeps_everything(win, a, 0)
            _save_as_track(win)
            assert track_db.user_names(), "the track was not saved"
            _open_in(win, demo.demo_cache_path())
            keeps_nothing(win, root)
            _open_in(win, b)
            keeps_everything(win, b, 1)
        finally:
            win.close()
            win.deleteLater()
            _APP.processEvents()
    print("ok one window: demo → his → demo → his — nothing kept for the demo, all kept for his")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} DEMO-SAVES-NOTHING TESTS PASSED")
