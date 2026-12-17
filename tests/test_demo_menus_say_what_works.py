"""On the synthetic demo the File menu offers only what works there, and says why for the rest.

WHY. A stranger's walk through `pixi run studio -- --demo`, measured on the real window, jailed:
  * File ▸ "Back up library…" was ENABLED on the demo, and a click answered "no library to back up
    yet — analyze a recording first" while a recording (the demo) was open and analysed;
  * "Reveal library in Finder" opened a folder with no library in it — the demo is the one
    recording that never starts a library (#945);
  * the Marks page's Delete said "File ▸ Library… can put it back": nothing does (a delete's copy
    goes to its own slot, `marks.delete_backup_path`, and the Library's Restore… reads the slot a
    Clear writes), and on the demo there is no copy at all;
  * File ▸ Open… with no remembered folder started inside the demo's hidden cache folder under
    ~/Library/Application Support, where nobody's GoPro file is.

What is pinned, in ONE window the way a person moves (nothing open → demo → their own recording →
demo again, now with a library on disk):
  * Reveal / Back up are off on the demo only while no library file exists, with the reason in the
    item's own text (a native macOS menu shows no tooltip); with a library on disk both are the
    user's and stay on, demo or not; on nothing-open and on their own recording they never grey;
  * the defensive Back up notice on the demo names the demo, not "analyze a recording first";
  * Delete's tooltip says what a delete costs on each (backed up / gone for good), never Library…;
  * Open… starts where it starts with nothing open ("") on the demo, in the recording's folder
    on their own.

Jailed (a fresh app-support folder, `PACER_APP_SUPPORT_DIR`), fake player (PACER_NO_MEDIA).
Run: QT_QPA_PLATFORM=offscreen python tests/test_demo_menus_say_what_works.py
"""

import contextlib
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

from studio import app_support, demo, library  # noqa: E402

_APP = themed_app()
_DEMO_SAYS = "— the synthetic demo saves nothing"


@contextlib.contextmanager
def _app_support():
    """A fresh app-support folder for every store, with a generated demo in its cache; the env's
    demo override cleared so the CACHE is the demo (`demo.is_demo`)."""
    from studio.dev import make_demo
    saved = {k: os.environ.get(k) for k in (app_support.DIR_ENV, "PACER_DEMO_MP4")}
    with tempfile.TemporaryDirectory(prefix="demo_menus_as_") as d:
        os.environ[app_support.DIR_ENV] = d
        os.environ.pop("PACER_DEMO_MP4", None)
        try:
            os.makedirs(os.path.dirname(demo.demo_cache_path()))
            make_demo.make(demo.demo_cache_path(), render=False)
            yield d
        finally:
            for k, v in saved.items():
                if v is None:
                    os.environ.pop(k, None)
                else:
                    os.environ[k] = v


def _open_in(win, path: str) -> None:
    done = {"v": False}
    conn = win.loadFinished.connect(lambda: done.__setitem__("v", True))
    win._open_recordings([path])
    try:
        pump_until(lambda: done["v"], 120, f"{path} to load")
    finally:
        win.loadFinished.disconnect(conn)
    settle(0.3)


def _portability(win) -> dict:
    """The two library-file items as the File menu shows them: name → (enabled, text)."""
    win.exports.sync_menu()
    return {a.property("featureText") or a.text(): (a.isEnabled(), a.text())
            for a in (win._reveal_library_action, win._backup_library_action)}


def _all_on(win, where: str) -> None:
    for name, (on, text) in _portability(win).items():
        assert on and text == name, f"{where}: {name} is greyed ({text!r})"


def _delete_tip(win) -> str:
    return win.view.marks_panel.delete_btn.toolTip()


def test_the_demo_menus_offer_only_what_works_and_say_why():
    from studio.app import StudioWindow

    with _app_support(), tempfile.TemporaryDirectory(prefix="demo_menus_own_") as own:
        mine = os.path.join(own, "GX019006.MP4")
        shutil.copyfile(demo.demo_cache_path(), mine)
        win = StudioWindow([])
        win.resize(1440, 900)
        win.show()
        try:
            # Nothing open, no library: unchanged — both on, Open… starts nowhere in particular.
            assert not os.path.exists(library.library_path())
            _all_on(win, "nothing open")
            assert win._open_start_dir() == ""

            # The demo, no library on disk: both off, the reason in the item's own text.
            _open_in(win, demo.demo_cache_path())
            for name, (on, text) in _portability(win).items():
                assert not on, f"demo: {name} is offered with no library to act on"
                assert text == f"{name} {_DEMO_SAYS}", text
            assert not os.path.exists(library.library_path()), "the demo started a library"
            win.library_ctl.backup_library()   # the defensive path, should a click get through
            said = win.statusBar().currentMessage()
            assert "analyze a recording first" not in said and "demo" in said, said
            assert win._open_start_dir() == "", win._open_start_dir()
            tip = _delete_tip(win)
            assert "Library" not in tip and "gone for good" in tip, tip

            # Their own recording: everything on, Open… in its folder, Delete backed up.
            _open_in(win, mine)
            _all_on(win, "own recording")
            assert os.path.isfile(library.library_path()), "their recording started no library"
            assert win._open_start_dir() == own, win._open_start_dir()
            tip = _delete_tip(win)
            assert "Library" not in tip and "backed up first" in tip, tip

            # The demo again, now with THEIR library on disk: revealing or backing it up is
            # legitimate whatever is open, so neither greys.
            _open_in(win, demo.demo_cache_path())
            _all_on(win, "demo with a library")
            assert win._open_start_dir() == ""
            assert "gone for good" in _delete_tip(win)
        finally:
            win.close()
            win.deleteLater()
            _APP.processEvents()
    print("ok nothing open → demo → own → demo: each item offered where it works, reason where not")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} DEMO MENU TESTS PASSED")
