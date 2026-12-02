"""Several items handed over at once, through the real window: the one that opens is the one said.

THE DEFECT (wave 42), measured through the real doors: `_open_recordings` opened the first group
blindly. From the welcome screen, a file that is not video dropped beside a real recording failed
the drop and the recording was never tried or mentioned; over an open session the status line said
"Dropped 2 recordings — opened recording 0002. Open the others one at a time." for its 6 s while
0002 had FAILED. A folder on the command line was refused ("That's a folder, not a recording")
while the same folder dropped on the window opened; and File ▸ Open wrote the picked folder to
prefs.json even when the open failed, under a docstring that said "on a successful open".

ONE offscreen window (one per process), synthetic files, a jailed app-support dir:
  * the welcome screen, junk + recording dropped: the recording opens, no dialog, and the notice
    names the junk and why — said only once the load landed;
  * over that session, junk + junk dropped: one dialog naming both, the session left as it was and
    nothing said about opening anything;
  * over the session, junk + recording dropped with the gate asked nothing (`load_refusals`
    patched to refuse nothing), so the junk is TRIED on the load worker first: it fails with no
    dialog, the next is tried, the recording opens and the junk is named "couldn't be opened";
  * a FOLDER holding a recording, two of the app's own exports beside it (its default place for
    them), a sidecar and a stray non-video file opens the recording and NAMES NOTHING — dropped,
    and through the command line's door (`_open_recordings`, whole=False), which used to refuse a
    folder ("That's a folder, not a recording");
  * the same export dropped BY NAME beside the recording is named back, once; dropped alone it
    gets the single-item failure message the base gave it, word for word;
  * File ▸ Open (patched dialog) on junk writes no store; on the recording, prefs.json's folder;
  * NOTHING AN OPEN SAYS EXISTS BEFORE ITS LOAD LANDS (wave 42 review). With a several-item open's
    load held on a `threading.Event`, a second open that FAILS (File ▸ Open on junk; a second drop
    with nothing openable) and a Cancel each leave the session on screen with its OWN notice — the
    held "Opened recording 9422 …" sentence appears nowhere, not even on a later notice update;
  * the sentence names what LOADED: junk + a 3-chapter recording whose chapter 2 is cut says
    "Opened recording 9423 · 2 chapters", as the window title does.

Run: python tests/test_drop_opens_what_opens.py   (~10 s)
"""
import hashlib
import os
import shutil
import sys
import tempfile
import threading
import time

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from PySide6.QtCore import QMimeData, QUrl  # noqa: E402
from PySide6.QtWidgets import QFileDialog, QMessageBox  # noqa: E402

_NOT_VIDEO = "These are my notes from the track day.\n" * 50


def _generate(out: str, rec: int, n: int = 2, laps: int = 4) -> list[str]:
    """A synthetic recording with its OWN number and start clock, so two never read as one."""
    import datetime as dt

    from studio.dev import synth_gopro as sg
    saved = sg.RECORDING_NUMBER, sg.START_UTC
    sg.RECORDING_NUMBER = rec
    sg.START_UTC = saved[1] + dt.timedelta(hours=rec - 9420)
    try:
        sg.generate(out, laps=laps, chapters=n)
    finally:
        sg.RECORDING_NUMBER, sg.START_UTC = saved
    return [os.path.join(out, f"GX{c:02d}{rec:04d}.MP4") for c in range(1, n + 1)]


def _export(path: str) -> str:
    """A complete video with no GoPro telemetry under an export's name — what the app writes beside
    a recording (`<stem>_lap{N}_overlay.mp4`). One second of 64x64 black."""
    import subprocess
    # synth_gopro's own lookup, so the same binary writes it.
    ff = (os.environ.get("PACER_FFMPEG") or shutil.which("ffmpeg")
          or shutil.which("ffmpeg", path=os.path.join(sys.prefix, "bin")))
    subprocess.run([ff, "-nostdin", "-loglevel", "error", "-f", "lavfi", "-i",
                    "color=c=black:s=64x64:r=30", "-t", "1", "-c:v", "libx264", "-pix_fmt",
                    "yuv420p", path], check=True)
    return path


def _junk(path: str) -> str:
    with open(path, "w") as f:
        f.write(_NOT_VIDEO)
    return path


def _hashes(folder: str) -> dict[str, str]:
    out = {}
    for name in sorted(os.listdir(folder)):
        p = os.path.join(folder, name)
        if os.path.isfile(p) and not name.endswith((".log", ".lock")):
            with open(p, "rb") as f:
                out[name] = hashlib.sha1(f.read()).hexdigest()
    return out


class _Drop:
    """The two calls `dropEvent` makes of a QDropEvent, over real mime data."""

    def __init__(self, paths):
        self._mime = QMimeData()
        self._mime.setUrls([QUrl.fromLocalFile(p) for p in paths])

    def mimeData(self):
        return self._mime

    def acceptProposedAction(self):
        pass


def test_several_items_open_the_first_that_can_and_name_the_rest():
    from _qtapp import themed_app
    from test_debrief_landing import _fresh_app_support

    from studio import ingest
    from studio.app import StudioWindow
    from studio.overlays import WelcomeView

    app = themed_app()
    boxes = []
    # getattr: the gate asked ahead is new, and this file must fail on its base for the defect.
    saved = QMessageBox.exec, QFileDialog.getOpenFileName, getattr(ingest, "load_refusals", None)
    QMessageBox.exec = lambda self, *a, **k: boxes.append(self.text()) or 0
    win = None

    def wait(gesture) -> int:
        """Run `gesture`, wait for the load it starts to END, and return how many loads ended."""
        done = {"n": 0}
        conn = win.loadFinished.connect(lambda: done.__setitem__("n", done["n"] + 1))
        gesture()
        deadline = time.time() + 45
        while not done["n"] and time.time() < deadline:
            app.processEvents()
            time.sleep(0.01)
        for _ in range(30):
            app.processEvents()
        win.loadFinished.disconnect(conn)
        assert done["n"], "the load never finished"
        return done["n"]

    def drop(paths) -> int:
        return wait(lambda: win.dropEvent(_Drop(paths)))

    with tempfile.TemporaryDirectory(prefix="drop_opens_") as root, \
            _fresh_app_support() as store:
        good = _generate(os.path.join(root, "rec"), 9421)
        os.makedirs(os.path.join(root, "junk"))
        junk = _junk(os.path.join(root, "junk", "GX010002.MP4"))
        notes = _junk(os.path.join(root, "junk", "notes.MP4"))
        folder = os.path.join(root, "card")
        os.makedirs(folder)
        shutil.copy(junk, folder)
        for p in good:
            shutil.copy(p, folder)
        exports = [_export(os.path.join(folder, f"GX019421_lap{n}_overlay.mp4")) for n in (2, 3)]
        with open(os.path.join(folder, "GX019421.pacer.json"), "w") as f:
            f.write("{}")
        try:
            win = StudioWindow([])
            win.resize(1440, 900)
            win.show()
            app.processEvents()
            before = _hashes(store)

            # THE WELCOME SCREEN, junk dropped BEFORE the recording. On the base: the junk is
            # loaded, the dialog says it is not video, and the recording is never tried.
            assert drop([junk, good[0]]) == 1
            assert not boxes, boxes
            assert not isinstance(win.centralWidget(), WelcomeView), "nothing opened"
            assert [os.path.basename(p) for p in win._paths] == ["GX019421.MP4", "GX029421.MP4"]
            notice = win.statusBar().currentMessage()
            said = ("Opened recording 9421 · 2 chapters; set aside GX010002.MP4 (not video).")
            assert notice.endswith(said), notice
            session = win.session

            # OVER THAT SESSION, nothing that can open: said ONCE, naming both, and the session is
            # left as it was — no "opened" anywhere.
            assert drop([junk, notes]) == 1
            assert len(boxes) == 1, boxes
            assert boxes[0] == ("Pacer Studio couldn't open a recording.\n\nNone of these could "
                                "be opened: GX010002.MP4, notes.MP4 (not video).\n\nYour loaded "
                                "session is unchanged."), boxes[0]
            assert win.session is session, "the session on screen was replaced"
            assert "Opened" not in win.statusBar().currentMessage().replace(said, ""), \
                win.statusBar().currentMessage()
            assert win.statusBar().currentMessage() == notice, win.statusBar().currentMessage()
            boxes.clear()

            # THE TRY ON THE WORKER: the gate refuses nothing, so the junk is LOADED first. Its
            # failure moves on to the recording with no dialog and no loadFinished in between; on
            # the base the status line said "Dropped 2 recordings — opened recording 0002" and a
            # dialog said 0002 failed.
            ingest.load_refusals = lambda paths: {}
            assert drop([junk, good[0]]) == 1
            ingest.load_refusals = saved[2]
            assert not boxes, boxes
            assert win.session is not session and win.session.lap_count() > 0
            notice = win.statusBar().currentMessage()
            assert notice.endswith("Opened recording 9421 · 2 chapters; set aside GX010002.MP4 "
                                   "(couldn't be opened)."), notice

            # A FOLDER, dropped: the recording opens, and the app's own exports beside it, the
            # sidecar and the stray file are named NOWHERE — the user handed over the folder, not
            # them (the base's silence, QA F3).
            assert drop([folder]) == 1
            assert not boxes, boxes
            assert [os.path.dirname(p) for p in win._paths] == [folder, folder], win._paths
            line = win.statusBar().currentMessage()
            assert "set aside" not in line and "overlay" not in line and "Opened" not in line, line
            # …and the COMMAND LINE'S DOOR, as `__init__` calls it (a folder names no path), the
            # same. On the base: "That's a folder, not a recording".
            wait(lambda: win._open_recordings([folder], whole=False, named=set()))
            assert not boxes, boxes
            assert [os.path.dirname(p) for p in win._paths] == [folder, folder], win._paths
            line = win.statusBar().currentMessage()
            assert "set aside" not in line and "overlay" not in line and "Opened" not in line, line

            # The same export dropped BY NAME beside the recording: handed over, so named — once.
            assert drop([exports[0], good[0]]) == 1
            assert not boxes, boxes
            line = win.statusBar().currentMessage()
            assert line.endswith("Opened recording 9421 · 2 chapters; set aside "
                                 "GX019421_lap2_overlay.mp4 (no GoPro telemetry)."), line
            assert line.count("overlay") == 1, line
            # …and alone: the single-item failure the base gave it, word for word.
            assert drop([exports[0]]) == 1
            assert boxes == [
                "Pacer Studio couldn't open this recording.\n\nThis doesn't look like a GoPro "
                "recording with GPS metadata — open the original .MP4 the camera wrote.\n\n"
                f"{exports[0]}\n\nYour loaded session is unchanged."], boxes
            boxes.clear()
            # No store was written by any of the above: an unknown circuit's first open decides
            # nothing, and nothing that failed wrote anything.
            assert _hashes(store) == before, (before, _hashes(store))

            # FILE ▸ OPEN on junk: the failure, and NO prefs write (the base remembered the folder).
            QFileDialog.getOpenFileName = staticmethod(lambda *a, **k: (notes, ""))
            wait(win._open_file)
            assert len(boxes) == 1 and "notes.MP4" in boxes[0], boxes
            assert _hashes(store) == before, (before, _hashes(store))
            # …and on the recording: now its folder is remembered.
            QFileDialog.getOpenFileName = staticmethod(lambda *a, **k: (good[0], ""))
            wait(win._open_file)
            assert set(_hashes(store)) - set(before) == {"prefs.json"}, _hashes(store)
            from studio import prefs
            assert prefs.last_dir() == os.path.dirname(good[0]), prefs.last_dir()
            boxes.clear()

            # ---- NOTHING AN OPEN SAYS EXISTS BEFORE ITS LOAD LANDS. Recording 9422's load waits
            # on `gate` (an Event, released by the test), so a second gesture lands while it is
            # still loading. On the PR's first head, each case below left "Opened recording 9422 …"
            # over 9421 — the sentence was written into the window AHEAD of the load.
            from studio import workers
            other = _generate(os.path.join(root, "rec2"), 9422)
            real_session = workers.Session

            class _Held:
                gate = threading.Event()

                @staticmethod
                def load(paths, *a, **k):
                    if any("9422" in os.path.basename(p) for p in paths):
                        _Held.gate.wait(20)
                    return real_session.load(paths, *a, **k)

            workers.Session = _Held
            try:
                on_screen = win.session
                own = win._session_notice()
                assert own and "Opened" not in own, own

                def held_then(second):
                    """Drop 9422 + junk (held), then `second` while it loads, then release it."""
                    _Held.gate.clear()
                    win.dropEvent(_Drop([other[0], notes]))
                    second()
                    _Held.gate.set()

                def still_own(case):
                    assert win.session is on_screen, f"{case}: the session was replaced"
                    for said in (win.statusBar().currentMessage(), win._session_notice()):
                        assert "9422" not in (said or "") and "Opened" not in (said or ""), \
                            f"{case}: {said!r}"
                    win._apply_session_notice()     # a later notice update says it again?
                    assert win.statusBar().currentMessage() == own, \
                        f"{case}: {win.statusBar().currentMessage()!r}"

                # (a) File ▸ Open on junk while 9422 loads: that open fails.
                QFileDialog.getOpenFileName = staticmethod(lambda *a, **k: (notes, ""))
                wait(lambda: held_then(win._open_file))
                assert len(boxes) == 1 and boxes[0].endswith("Your loaded session is unchanged."), \
                    boxes
                still_own("a failing File > Open")
                boxes.clear()
                # (b) a second drop with nothing that opens, while 9422 loads.
                wait(lambda: held_then(lambda: win.dropEvent(_Drop([junk, notes]))))
                assert len(boxes) == 1 and "None of these could be opened" in boxes[0], boxes
                still_own("a second drop that opens nothing")
                boxes.clear()
                # (c) CANCEL on the loading card while 9422 loads.
                _Held.gate.clear()
                win.dropEvent(_Drop([other[0], notes]))
                worker = win._load_worker
                win._cancel_load(win._load_token)
                _Held.gate.set()
                deadline = time.time() + 30
                while worker.isRunning() and time.time() < deadline:
                    app.processEvents()
                    time.sleep(0.01)
                for _ in range(30):
                    app.processEvents()
                assert not boxes, boxes
                assert win._open_plan is None, "the cancelled open is still pending"
                still_own("a cancelled open")
            finally:
                workers.Session = real_session
                _Held.gate.set()

            # ---- THE SENTENCE NAMES WHAT LOADED: chapter 2 of 3 is cut, so 2 chapters opened.
            three = _generate(os.path.join(root, "rec3"), 9423, n=3, laps=6)
            with open(three[1], "r+b") as f:
                f.truncate(os.path.getsize(three[1]) // 2)
            assert drop([junk, three[0]]) == 1
            assert not boxes, boxes
            title = win.windowTitle()
            assert title.endswith("recording 9423 · 2 chapters"), title
            line = win.statusBar().currentMessage()
            assert "Opened recording 9423 · 2 chapters; set aside GX010002.MP4 (not video)." \
                in line, line
        finally:
            QMessageBox.exec, QFileDialog.getOpenFileName = saved[:2]
            if saved[2] is not None:
                ingest.load_refusals = saved[2]
            if win is not None:
                win.close()
                win.deleteLater()
            app.processEvents()
    print("test_several_items_open_the_first_that_can_and_name_the_rest OK")


if __name__ == "__main__":
    test_several_items_open_the_first_that_can_and_name_the_rest()
