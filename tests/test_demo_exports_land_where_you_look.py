"""Every export of the synthetic demo proposes a folder a stranger can find again, not its cache.

WHY. An export's save panel opens "next to the recording" (`ExportController._export_default`),
and the demo's recording is a cache under the app-support folder
(`<app-support>/demo/demo-data-v2/pacer-synthetic-demo.mp4`, `demo.demo_cache_path`). Measured on
0.60.0 through the real window: all eight save prompts — lap times CSV, channels CSV, report, lap
card, lap-strip card, overlay video, the All-laps videos folder, comparison video — proposed
`<app-support>/demo/demo-data-v2/pacer-synthetic-demo_…`. One click of Save put the file inside
~/Library/Application Support, where nobody looks for it.

Now, on the demo, a video is offered in the Movies folder and everything else in Documents
(`export_controller._demo_export_folder`, through QStandardPaths; Pacer remembers no export folder).
The suggested NAME is the one it always was. The same recording opened from any other folder is an
ordinary recording, and its exports still default to sit beside it.

The standard-path lookup is replaced by two temp folders, so nothing here resolves the real home.
Jailed app support, fake player (PACER_NO_MEDIA); every prompt is answered Cancel.
Run: QT_QPA_PLATFORM=offscreen python tests/test_demo_exports_land_where_you_look.py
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

from studio import app_support, demo, export_compare, export_controller, export_video  # noqa: E402

_APP = themed_app()
_GEN: dict = {}


def _generated() -> str:
    """The demo recording, generated once per process (the published telemetry, flat picture)."""
    if "path" not in _GEN:
        from studio.dev import make_demo as md
        _GEN["dir"] = tempfile.TemporaryDirectory(prefix="demo_exports_gen_")
        _GEN["path"] = os.path.join(_GEN["dir"].name, "demo.mp4")
        md.make(_GEN["path"], render=False)
    return _GEN["path"]


@contextlib.contextmanager
def _world():
    """A fresh app-support folder with the demo in its cache, and the standard Movies / Documents
    folders as two temp folders of this test's own. Yields (app support, movies, documents)."""
    saved = {k: os.environ.get(k) for k in (app_support.DIR_ENV, "PACER_DEMO_MP4")}
    from PySide6.QtCore import QStandardPaths as real
    had = hasattr(export_controller, "QStandardPaths")
    with tempfile.TemporaryDirectory(prefix="demo_exports_") as d:
        root, movies, docs = (os.path.join(d, n) for n in ("as", "Movies", "Documents"))
        for f in (movies, docs):
            os.makedirs(f)
        where = real.StandardLocation
        found = {where.MoviesLocation: movies, where.DocumentsLocation: docs,
                 where.HomeLocation: d}

        class _Paths:
            StandardLocation = where

            @staticmethod
            def writableLocation(kind):
                return found.get(kind, "")

        os.environ[app_support.DIR_ENV] = root
        os.environ.pop("PACER_DEMO_MP4", None)
        export_controller.QStandardPaths = _Paths
        try:
            os.makedirs(os.path.dirname(demo.demo_cache_path()))
            shutil.copyfile(_generated(), demo.demo_cache_path())
            yield root, movies, docs
        finally:
            if had:
                export_controller.QStandardPaths = real
            else:
                del export_controller.QStandardPaths
            for k, v in saved.items():
                if v is None:
                    os.environ.pop(k, None)
                else:
                    os.environ[k] = v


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
        settle(0.3)
        yield win
    finally:
        win.close()
        win.deleteLater()
        _APP.processEvents()


def _proposed(win) -> dict[str, str]:
    """Each export kind -> the path its prompt proposed (every prompt answered Cancel)."""
    from PySide6.QtWidgets import QFileDialog
    ctl = win.exports
    seen: list[str] = []
    keep = (QFileDialog.getSaveFileName, QFileDialog.getExistingDirectory,
            export_video.ffmpeg_available)
    QFileDialog.getSaveFileName = staticmethod(lambda _w, _t, start, *_a: (seen.append(start),
                                                                           ("", ""))[1])
    QFileDialog.getExistingDirectory = staticmethod(lambda _w, _t, start, *_a: (
        seen.append(start + os.sep), "")[1])
    export_video.ffmpeg_available = lambda: True
    out = {}

    def overlay(scope):
        ctl._ask_export_options = lambda *_a, **_k: export_controller.ExportChoice(
            config=export_video.OverlayConfig(), lead=0.0, scope=scope)
        ctl.export_overlay_video()

    best = win.session.best_lap_id()
    other = next(i for i in win.session.valid_lap_ids() if i != best)
    ctl.compare_pair = lambda: (best, other, None, False)
    ctl._ask_compare_options = lambda *_a, **_k: export_compare.CompareConfig()
    try:
        for kind, run in (("laps", ctl.export_laps_csv), ("channels", ctl.export_channels_csv),
                          ("report", ctl.export_report), ("card", ctl.export_share_card),
                          ("lapstrip", ctl.export_lapstrip_card),
                          ("overlay", lambda: overlay(export_video.SCOPE_THIS_LAP)),
                          ("all laps", lambda: overlay(export_video.SCOPE_ALL_LAPS)),
                          ("compare", ctl.export_compare_video)):
            del seen[:]
            run()
            settle(0.05)
            assert len(seen) == 1, (kind, seen, win.statusBar().currentMessage())
            out[kind] = seen[0]
    finally:
        QFileDialog.getSaveFileName, QFileDialog.getExistingDirectory = keep[:2]
        export_video.ffmpeg_available = keep[2]
    return out


_VIDEO = {"overlay", "all laps", "compare"}


def test_every_demo_export_proposes_movies_or_documents_never_the_cache():
    with _world() as (root, movies, docs), _window(demo.demo_cache_path()) as win:
        got = _proposed(win)
    stem = "pacer-synthetic-demo"
    for kind, path in got.items():
        assert not path.startswith(root + os.sep), (kind, path)
        folder = movies if kind in _VIDEO else docs
        assert os.path.dirname(path) == folder, (kind, path, folder)
        assert kind == "all laps" or os.path.basename(path).startswith(stem + "_"), (kind, path)
    print("ok the demo: " + "; ".join(f"{k} -> {os.path.basename(os.path.dirname(p))}/"
                                      f"{os.path.basename(p)}" for k, p in got.items()))


def test_an_ordinary_recording_still_exports_beside_itself():
    with _world(), tempfile.TemporaryDirectory(prefix="demo_exports_own_") as own:
        mine = os.path.join(own, "GX019003.MP4")
        shutil.copyfile(_generated(), mine)
        with _window(mine) as win:
            got = _proposed(win)
    for kind, path in got.items():
        assert os.path.dirname(path) == own, (kind, path)
        assert kind == "all laps" or os.path.basename(path).startswith("GX019003_"), (kind, path)
    print(f"ok an ordinary recording: all {len(got)} prompts open beside it")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} DEMO EXPORT FOLDER TESTS PASSED")
