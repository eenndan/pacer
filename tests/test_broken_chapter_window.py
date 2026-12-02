"""The real window, through the doors whose code differs, on recordings with a chapter it cannot read.

THE DEFECT (wave 42): a chapter the loader could not chain refused the whole recording, and the
dialog and the welcome line then blamed the intact chapter 1 ("the copy is probably incomplete");
a 0-byte middle chapter, already skipped, wrote a Library row and judged a PB from the laps either
side of the hole. tests/test_broken_chapter.py pins the load and the words Qt-free; this file pins
what a user sees, in ONE window (one per process), on damaged copies of synthetic GoPros:

  * the RECENT door (`_load`, straight from a welcome row): a row whose chapter 2 was deleted since
    opens chapter 1 and says chapter 2 isn't there any more — on main it failed, blaming chapter 1;
  * the OPEN door (`_open_recordings`, the one File ▸ Open, a drop and the command line share): a
    truncated middle chapter opens the rest, and the notice names THAT chapter, its reason, the gap
    and what the PB waits for; with a 0-byte middle chapter and a confirmed start line no Library
    row is written (on main one was, with a best from 2 of 6 laps);
  * THE CONSEQUENCE IS READABLE (wave 42 review): the first version's gap notice was 1901 px and
    lost "your PB and focus list wait…" off its end at 1440 wide. The skip clause comes first now,
    short, what waits on it before what the skip did, and it — and the worst clause
    `skipped_notice` can build — fits the bar at 1280 x 800, measured in the bar's own font;
  * a truncated LAST chapter at a named circuit with a prior PB keeps its verdict (the
    coordinator's ruling), and the debrief's PB line, the notice and the Library row all say it is
    the best among the laps that could be read (`library.unread_qualifier`, the row's `unread`);
  * a recording with NO chapter it can chain fails as before, naming the first chapter refused
    with its own reason, and writes no store (Library, sidecar) for the failed open.

Run: python tests/test_broken_chapter_window.py   (~10 s)
"""
import hashlib
import json
import os
import shutil
import sys
import tempfile
import time

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from PySide6.QtWidgets import QFileDialog, QMessageBox  # noqa: E402

# A confirmed start/finish line for the synthetic circuit (synth_gopro's default origin): the
# sidecar that makes an unnamed circuit's timing VERIFIED, so a first open would decide a verdict.
_CONFIRMED_LINE = {"version": 1, "track": None, "confirmed": True, "sectors": [],
                   "start": [[46.999818323255404, -31.998697569119248],
                             [47.000087796239924, -31.99867659004395]]}


def _generate(out: str, rec: int, laps: int, n: int) -> list[str]:
    from studio.dev import synth_gopro as sg
    saved = sg.RECORDING_NUMBER
    sg.RECORDING_NUMBER = rec
    try:
        sg.generate(out, laps=laps, chapters=n)
    finally:
        sg.RECORDING_NUMBER = saved
    return [os.path.join(out, f"GX{c:02d}{rec:04d}.MP4") for c in range(1, n + 1)]


def _truncate(path: str) -> None:
    with open(path, "rb") as f:
        data = f.read()
    with open(path, "wb") as f:
        f.write(data[: len(data) // 2])


def _copy(src: list[str], folder: str) -> list[str]:
    os.makedirs(folder)
    return [shutil.copy(p, folder) for p in src]


def _hashes(folder: str) -> dict[str, str]:
    out = {}
    for name in sorted(os.listdir(folder)):
        p = os.path.join(folder, name)
        if os.path.isfile(p) and not name.endswith((".log", ".lock")):
            with open(p, "rb") as f:
                out[name] = hashlib.sha1(f.read()).hexdigest()
    return out


def _message_room(bar) -> int:
    """The width the status bar leaves its message: the bar less its visible permanent widgets and
    the margins Qt keeps around the message."""
    from PySide6.QtWidgets import QWidget
    perm = sum(c.width() for c in bar.findChildren(QWidget) if c.parent() is bar and c.isVisible())
    return bar.width() - perm - 12


def _visible_through(app, win, marker: str, case: str) -> None:
    """The composed status line, as the window shows it, is visible through the end of `marker` —
    measured in the bar's own font against the room it leaves the message — at 1280 x 800 and at
    the window's minimum size. Prints the measure."""
    line = win.statusBar().currentMessage()
    assert marker in line, (marker, line)
    head = line[:line.index(marker) + len(marker)]
    size = win.size()
    said = []
    least = win.minimumSizeHint().expandedTo(win.minimumSize())
    for w, h in ((1280, 800), (least.width(), least.height())):
        win.resize(w, h)
        for _ in range(20):
            app.processEvents()
        bar = win.statusBar()
        room, used = _message_room(bar), bar.fontMetrics().horizontalAdvance(head)
        said.append(f"{bar.width()} wide: {used} of {room} px "
                    f"(line {bar.fontMetrics().horizontalAdvance(line)} px)")
        assert used <= room, f"{case} at {w}x{h}: {used} px of {room} px: {head}"
    win.resize(size)
    print(f"{case}: " + "; ".join(said))


def test_every_door_opens_the_readable_chapters_and_names_the_one_it_skipped():
    from _qtapp import themed_app
    from test_debrief_landing import _fresh_app_support

    from studio import chapters, library, track_db
    from studio.app import StudioWindow
    from studio.overlays import WelcomeView
    from studio.session import Session

    app = themed_app()
    boxes = []
    saved_exec, saved_pick = QMessageBox.exec, QFileDialog.getOpenFileName
    QMessageBox.exec = lambda self, *a, **k: boxes.append(self.text()) or 0
    win = None

    def wait(gesture) -> None:
        done = {"v": False}
        conn = win.loadFinished.connect(lambda: done.__setitem__("v", True))
        gesture()
        deadline = time.time() + 60
        while not done["v"] and time.time() < deadline:
            app.processEvents()
            time.sleep(0.01)
        win.loadFinished.disconnect(conn)
        assert done["v"], "the load never finished"
        for _ in range(20):
            app.processEvents()

    def open_file(path: str) -> None:
        QFileDialog.getOpenFileName = staticmethod(lambda *a, **k: (path, ""))
        wait(win._open_file)

    with tempfile.TemporaryDirectory(prefix="broken_window_") as root, \
            _fresh_app_support() as store:
        two = _generate(os.path.join(root, "src2"), 9302, 4, 2)
        three = _generate(os.path.join(root, "src3"), 9303, 6, 3)
        # The recent row: the whole recording opened once (its row stored), chapter 2 deleted since.
        rec = _copy(two, os.path.join(root, "rec"))
        library.upsert_and_save(Session.load(rec).library_entry(rec))
        os.remove(rec[1])
        mid_trunc = _copy(three, os.path.join(root, "mid_trunc"))
        _truncate(mid_trunc[1])
        mid_zero = _copy(three, os.path.join(root, "mid_zero"))
        open(mid_zero[1], "wb").close()
        with open(os.path.join(root, "mid_zero", "GX019303.pacer.json"), "w") as f:
            json.dump(_CONFIRMED_LINE, f)
        ends2 = _copy(_generate(os.path.join(root, "src4"), 9304, 6, 3), os.path.join(root, "ends2"))
        for k in (0, 2):
            open(ends2[k], "wb").close()
        last_trunc = _copy(three, os.path.join(root, "last_trunc"))
        _truncate(last_trunc[2])
        all_bad = _copy(two, os.path.join(root, "all_bad"))
        _truncate(all_bad[0])
        os.chmod(all_bad[1], 0o000)
        try:
            win = StudioWindow([])
            win.resize(1440, 900)
            win.show()
            app.processEvents()

            # THE RECENT DOOR. On main: "This is a GoPro file, but its telemetry track couldn't be
            # read — the copy is probably incomplete" about GX019302.MP4, which is intact.
            rows = win.centralWidget().recent_rows
            assert len(rows) == 1, "the seeded row is not on the welcome"
            wait(rows[0].click)
            assert not boxes, boxes
            notice = win.statusBar().currentMessage()
            assert notice.startswith("Skipped GX029302.MP4 (not there any more): the recording "
                                     "ends at chapter 1"), notice
            rows_after = library.load()["entries"]
            assert [os.path.basename(p) for p in rows_after[0]["paths"]] == [
                "GX019302.MP4", "GX029302.MP4"], "the row that read both chapters was displaced"

            # THE OPEN DOOR, a truncated middle chapter: the rest opens, THAT chapter is named.
            open_file(mid_trunc[0])
            assert not boxes, boxes
            assert [os.path.basename(c.path) for c in win.session.chapters.chapters] == [
                "GX019303.MP4", "GX039303.MP4"]
            notice = win.statusBar().currentMessage()
            clause = ("Skipped GX029303.MP4 (incomplete copy): your PB and focus list wait until "
                      "chapter 2 can be read; the recording jumps across it")
            assert notice.startswith(clause), notice
            assert "GX019303" not in notice, notice
            # THE CONSEQUENCE IS READABLE: the clause comes first and fits the bar at 1280 x 800,
            # measured in the bar's own font against the room its permanent widgets leave — as is
            # the worst case `skipped_notice` can say (three files, its longest reason, a wait).
            win.resize(1280, 800)
            for _ in range(20):
                app.processEvents()
            room = _message_room(win.statusBar())
            worst = chapters.skipped_notice(
                [f"/r/GX0{c}9303.MP4" for c in (2, 3, 4)],
                reasons=dict.fromkeys([f"/r/GX0{c}9303.MP4" for c in (2, 3, 4)],
                                      chapters.SKIP_NO_PERMISSION),
                loaded=["/r/GX019303.MP4", "/r/GX059303.MP4"],
                wait="your PB and focus list wait until chapters 2, 3 and 4 can be read")
            for text in (clause, worst):
                used = win.statusBar().fontMetrics().horizontalAdvance(text)
                assert used <= room, f"{used} px of {room} px: {text}"
            print(f"widths at 1280: clause {win.statusBar().fontMetrics().horizontalAdvance(clause)}"
                  f" px, worst {win.statusBar().fontMetrics().horizontalAdvance(worst)} px, "
                  f"room {room} px")
            win.resize(1440, 900)
            # …and on the COMPOSED line, with the unknown-track clause beside it, at 1280 x 800
            # and at the window's minimum: the wait clause is inside the visible width.
            _visible_through(app, win, "chapter 2 can be read", "one skip + unknown track")

            # …a 0-byte one with a confirmed line: a first open, partial, so NO row and no verdict.
            open_file(mid_zero[0])
            assert win.session.timing_verified, "the case has no teeth: the line is not trusted"
            notice = win.statusBar().currentMessage()
            assert notice.startswith("Skipped GX029303.MP4 (not video): your PB and focus list "
                                     "wait until chapter 2 can be read; the recording jumps across "
                                     "it"), notice
            stems = [e["stem"] for e in library.load()["entries"]]
            assert stems == ["GX019302"], f"a row was written from 2 of 6 laps: {stems}"

            # A TRUNCATED LAST CHAPTER at a NAMED circuit with a prior PB: the verdict is kept (the
            # coordinator's ruling), and every PB sentence says what it is the best of.
            with open(os.path.join(store, "tracks.json"), "w") as f:
                json.dump({"version": track_db.VERSION, "tracks": [track_db.make_entry(
                    "Atlantic Test", (47.0, -32.0), _CONFIRMED_LINE["start"], [],
                    bbox=[46.99, -32.01, 47.01, -31.99])]}, f)
            library.upsert_and_save({
                "fingerprint": "GX9999", "stem": "GX019999", "track": "Atlantic Test",
                "date": "2026-05-01", "lap_count": 6, "best": 45.0, "theoretical": None,
                "verified": True, "degraded": False, "dropout": False,
                "paths": ["/nowhere/GX019999.MP4"]})
            open_file(last_trunc[0])
            assert win.session.track_name == "Atlantic Test", win.session.track_name
            tail = ", among the laps that could be read — chapter 3 could not be"
            line = win.library_ctl.debrief_pb_line() or ""
            assert tail in line, line
            notice = win.statusBar().currentMessage()
            # THE PB FIGURE AND ITS QUALIFIER TRAVEL TOGETHER, first (wave 42 review: the long
            # qualifier ended past the bar's edge at 1280 wide, and was gone at the minimum).
            assert notice.startswith(
                "Best lap 0:45.278 at Atlantic Test, 0.28 s off your personal best there "
                "(0:45.000) — chapter 3 not read · Skipped GX039303.MP4 (incomplete copy): the "
                "recording ends at chapter 2"), notice
            _visible_through(app, win, "chapter 3 not read", "one skip, a PB")
            row = next(e for e in library.load()["entries"] if e["stem"] == "GX019303")
            assert row["unread"] == [3] and len(row["paths"]) == 3, row

            # TWO skips — the first and last chapters of another outing — at the same circuit.
            open_file(ends2[1])
            notice = win.statusBar().currentMessage()
            assert notice.startswith("Best lap ") and "— chapters 1 and 3 not read" in notice \
                and "Skipped 2 files" in notice, notice
            _visible_through(app, win, "chapters 1 and 3 not read", "two skips, a PB")
            # THE WORST CASE: that line with a reference whose middle chapter was skipped too.
            win._start_reference_load(mid_trunc)
            deadline = time.time() + 60
            while time.time() < deadline and (win._ref_load_worker is None
                                              or win._ref_load_worker.isRunning()):
                app.processEvents()
                time.sleep(0.01)
            for _ in range(30):
                app.processEvents()
            assert win.session.has_reference(), "the case has no teeth: no reference"
            notice = win.statusBar().currentMessage()
            assert "Skipped GX029303.MP4 from the reference (incomplete copy)" in notice, notice
            _visible_through(app, win, "chapters 1 and 3 not read", "two skips, a PB, a reference")

            # NOTHING CHAINABLE: the failure names the first chapter refused, with its reason, and
            # the failed open writes no store.
            before = _hashes(store)
            open_file(all_bad[0])
            assert len(boxes) == 1, boxes
            assert "the copy is probably incomplete" in boxes[0], boxes[0]
            assert boxes[0].rstrip().endswith("Your loaded session is unchanged."), boxes[0]
            assert all_bad[0] in boxes[0] and all_bad[1] not in boxes[0], boxes[0]
            after = _hashes(store)
            assert {k: v for k, v in after.items() if k != "prefs.json"} == \
                {k: v for k, v in before.items() if k != "prefs.json"}, (before, after)
            assert not [n for n in os.listdir(os.path.dirname(all_bad[0])) if n.endswith(".json")]
            assert not isinstance(win.centralWidget(), WelcomeView), "the good session was lost"
        finally:
            os.chmod(all_bad[1], 0o644)
            QMessageBox.exec, QFileDialog.getOpenFileName = saved_exec, saved_pick
            if win is not None:
                win.close()
                win.deleteLater()
            app.processEvents()
    print("test_every_door_opens_the_readable_chapters_and_names_the_one_it_skipped OK")


if __name__ == "__main__":
    test_every_door_opens_the_readable_chapters_and_names_the_one_it_skipped()
