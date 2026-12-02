"""The reference door (Coaching ▸ Load reference recording…) on a recording with a chapter it cannot
read: its own code path (`_start_reference_load` → `_on_reference_loaded` /
`_on_reference_load_failed`), so its own real window (one per process).

THE DEFECT (wave 42): a reference whose chapter 2 was truncated was refused whole, with the
sentence about an incomplete copy and NO file named ("…Copy it off the SD card again. Keeping the
local best lap."), and every end of a reference load — success, refusal, failure — cleared the
status bar, wiping the notice about the recording still on screen, so even a reference chapter
that WAS skipped (a 0-byte one) was never said. Now:

  * a reference with a truncated middle chapter loads the rest, and the session notice — put back
    after the load — names the skipped chapter, its reason and the gap, scoped to the reference;
  * a reference with nothing loadable is refused naming THAT file, and the notice stays up.

Run: python tests/test_broken_chapter_reference.py   (~8 s)
"""
import os
import shutil
import sys
import tempfile
import time

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from PySide6.QtWidgets import QMessageBox  # noqa: E402
from test_broken_chapter_window import _copy, _generate, _truncate  # noqa: E402


def test_a_reference_skips_the_chapter_it_cannot_read_and_says_so():
    from _qtapp import themed_app
    from test_debrief_landing import _fresh_app_support

    from studio.app import StudioWindow

    app = themed_app()
    boxes = []
    saved = QMessageBox.information
    QMessageBox.information = staticmethod(lambda *a, **k: boxes.append(str(a[2])))
    win = None

    def settle(until, seconds=60.0) -> None:
        deadline = time.time() + seconds
        while not until() and time.time() < deadline:
            app.processEvents()
            time.sleep(0.01)
        assert until(), "timed out"
        for _ in range(20):
            app.processEvents()

    def reference(paths) -> None:
        win._start_reference_load(paths)
        settle(lambda: win._ref_load_worker is None or not win._ref_load_worker.isRunning())

    with tempfile.TemporaryDirectory(prefix="broken_ref_") as root, _fresh_app_support():
        primary = _generate(os.path.join(root, "primary"), 9304, 4, 2)
        three = _generate(os.path.join(root, "src3"), 9305, 6, 3)
        ref = _copy(three, os.path.join(root, "ref"))
        _truncate(ref[1])
        lone = shutil.copy(primary[0], os.path.join(root, "GX019306.MP4"))
        _truncate(lone)
        try:
            win = StudioWindow([])
            done = {"v": False}
            win.loadFinished.connect(lambda: done.__setitem__("v", True))
            win.resize(1440, 900)
            win.show()
            win._open_recordings(primary)
            settle(lambda: done["v"])
            own = win.statusBar().currentMessage()
            assert own, "the case has no teeth: the session says nothing"

            # On main: refused whole, "…the copy is probably incomplete…" about no file at all.
            reference(ref)
            assert not boxes, boxes
            assert win.session.has_reference(), "the reference was not adopted"
            notice = win.statusBar().currentMessage()
            assert notice.startswith(own), (own, notice)
            assert ("Skipped GX029305.MP4 from the reference recording — its telemetry track "
                    "couldn't be read (the copy is probably incomplete), so the reference recording "
                    "jumps across it and a lap timed across the gap is wrong") in notice, notice

            # Nothing loadable: refused naming THAT file, and the session notice is not wiped.
            win.session.clear_reference()
            win._apply_reference_change()
            reference([lone])
            assert len(boxes) == 1, boxes
            assert "the copy is probably incomplete" in boxes[0], boxes[0]
            assert "\n\nGX019306.MP4\n\n" in boxes[0] and root not in boxes[0], boxes[0]
            assert win.statusBar().currentMessage() == win._session_notice(), "the notice was wiped"
        finally:
            QMessageBox.information = saved
            if win is not None:
                win.close()
                win.deleteLater()
            app.processEvents()
    print("test_a_reference_skips_the_chapter_it_cannot_read_and_says_so OK")


if __name__ == "__main__":
    test_a_reference_skips_the_chapter_it_cannot_read_and_says_so()
