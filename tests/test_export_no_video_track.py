"""A video export of a lap whose chapter file has telemetry but NO video track is refused before
anything is asked, replaced or written, by the file's NAME; what has a picture still renders.

WHAT IT DID (measured through the real door on synthetic chapters with the video track left out):
a lap inside such a chapter, burned in, overlay-only
(ProRes or PNG) or as a file of an All-laps batch, failed in the renderer with "The encoder stopped
partway through" and "ffprobe could not read video stream size from <the file's full path>" behind
Details; the batch stopped there. A burned-in lap spanning from a chapter with a picture into one
without failed as "The footage stops partway through … may still be copying from the camera". The
burned-in FULL SESSION "finished", holding one frame under a running overlay across the whole
chapter. Overlay-only over a span whose first file has a picture rendered, and still does.

The chapters here are real files ffprobe reads (two-second clips the test writes with ffmpeg, the
middle one sound only), resolved through the real `resolve_video_source`; the door is the real
`ExportController._overlay_door` on a real window. Only the session's lap windows are given (a
duck-typed session has none) and, where a render would start, the queue is recorded instead of run
— except where the old failure is the point.
Run: python tests/test_export_no_video_track.py
"""
import os
import shutil
import subprocess
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ["PACER_NO_MEDIA"] = "1"

# test_export_gates diverts every store into a temp tree on import, before any window exists.
from PySide6.QtWidgets import QApplication, QFileDialog, QMessageBox  # noqa: E402
from test_export_gates import FakeSession, _window  # noqa: E402

from studio import chapters  # noqa: E402
from studio import export_video as ev  # noqa: E402
from studio.app import APP_NAME  # noqa: E402
from studio.export_controller import ExportChoice, ExportController  # noqa: E402

_APP = QApplication.instance() or QApplication([])
_TMP = tempfile.TemporaryDirectory(prefix="pacer-test-export-no-video-")
_FILES = {"GX010001.MP4": True, "GX020001.MP4": False, "GX030001.MP4": True}
# Lap windows on the three 2 s chapters: inside the first, inside the one with no picture, from
# the first into it, and from it into the third.
_LAPS = {0: (0.2, 1.8), 1: (2.2, 3.8), 2: (1.0, 3.0), 3: (3.0, 5.0)}
_WIN: list = []


def _chapters() -> chapters.ChapterMap:
    folder = os.path.join(_TMP.name, "rec")
    if not os.path.isdir(folder):
        os.makedirs(folder)
        ff = shutil.which("ffmpeg")
        for name, picture in _FILES.items():
            src = (["-f", "lavfi", "-i", "testsrc=size=64x36:rate=30:duration=2"] if picture
                   else ["-f", "lavfi", "-i", "sine=duration=2"])
            subprocess.run([ff, "-v", "error", *src, os.path.join(folder, name)], check=True)
    return chapters.ChapterMap([os.path.join(folder, n) for n in _FILES], [2.0] * 3)


def _specs(cmap, out, scope, lap_id=None, config=None, lap_path=None, **_kw):
    """`build_scope_specs` over `_LAPS`: one spec per lap of the scope, its source resolved by the
    real chapter resolution (a concat list over a seam)."""
    ids = sorted(_LAPS) if scope == ev.SCOPE_ALL_LAPS else [lap_id]
    if scope == ev.SCOPE_SESSION:
        return [ev.ExportSpec(out_path=out, lap_id=-1, t0=0.0, t1=6.0, follow_laps=True,
                              source=ev.resolve_video_source(cmap, 0.0, 6.0), config=config)]
    return [ev.ExportSpec(out_path=lap_path(i) if lap_path else out, lap_id=i, t0=_LAPS[i][0],
                          t1=_LAPS[i][1], source=ev.resolve_video_source(cmap, *_LAPS[i]),
                          config=config) for i in ids]


class _Door:
    """The overlay door on lap `lap` with `config` and `scope`, its questions answered into a
    fresh folder; `rendered` records the queue a render would start with (unless `render`)."""

    def __init__(self, lap: int, config=None, scope=ev.SCOPE_THIS_LAP, render: bool = False):
        self.lap, self.scope, self.render = lap, scope, render
        self.config = config or ev.OverlayConfig()
        self.folder = tempfile.mkdtemp(dir=_TMP.name)
        self.boxes: list[tuple[str, str]] = []
        self.rendered: list = []
        self.specs: list = []

    def open(self):
        if not _WIN:
            _WIN.append(_window(FakeSession(laps=tuple(_LAPS))))
        win = _WIN[0]
        cmap = _chapters()
        win._paths = list(cmap.paths) if hasattr(cmap, "paths") else [c.path for c in cmap.chapters]
        door = self
        saved = (ExportController._export_lap_id, ExportController._ask_export_options,
                 ExportController._run_video_export, ev.lap_window_for_export, ev.build_scope_specs,
                 QFileDialog.getSaveFileName, QFileDialog.getExistingDirectory,
                 QMessageBox.warning, QMessageBox.exec)

        def build(*a, **k):
            door.specs = _specs(cmap, *a[1:], **k)
            return door.specs

        def run(ctl, specs, *a, **k):
            door.rendered.append((list(specs), tuple(k.get("notes", ()))))
            ctl._free_spec_sources(specs)

        ExportController._export_lap_id = lambda _s: door.lap
        ExportController._ask_export_options = (
            lambda _s, *_a, **_k: ExportChoice(config=door.config, lead=0.0, scope=door.scope))
        if not self.render:
            ExportController._run_video_export = run
        ev.lap_window_for_export = lambda _s, lap, *_a: _LAPS.get(lap)
        ev.build_scope_specs = build
        QFileDialog.getSaveFileName = staticmethod(
            lambda _p, _t, path, *_a, **_k: (os.path.join(door.folder, os.path.basename(path)), ""))
        QFileDialog.getExistingDirectory = staticmethod(lambda *_a, **_k: door.folder)
        QMessageBox.warning = staticmethod(
            lambda _p, _title, text, *_a, **_k: door.boxes.append(("warning", text)) or 0)
        QMessageBox.exec = lambda box, *_a, **_k: door.boxes.append(
            ("box", f"{box.text()}\n{box.detailedText()}")) or 0
        try:
            win.exports.export_overlay_video()
        finally:
            (ExportController._export_lap_id, ExportController._ask_export_options,
             ExportController._run_video_export, ev.lap_window_for_export, ev.build_scope_specs,
             QFileDialog.getSaveFileName, QFileDialog.getExistingDirectory,
             QMessageBox.warning, QMessageBox.exec) = saved
        return self

    def left_on_disk(self) -> list[str]:
        """What the export left: in the folder chosen, and any concat list it resolved."""
        lists = [s.source.concat_list_path for s in self.specs if s.source.concat_list_path]
        return sorted(os.listdir(self.folder)) + [p for p in lists if os.path.exists(p)]


def _refusal(lap: int, overlay: bool = False) -> str:
    what = (f"an overlay of lap {lap + 1} has no footage to take its size from" if overlay
            else f"lap {lap + 1} can't be exported with its footage")
    return (f"{APP_NAME} can't export this:\nGX020001.MP4 has no video track, so {what}; the data "
            "exports still work.")


def test_the_files_are_asked_whether_they_have_a_picture():
    """`has_video_track`: False only for a file ffprobe read and found no video stream in; a file
    that cannot be asked answers nothing, and so refuses nothing."""
    cmap = _chapters()
    got = [ev.has_video_track(c.path) for c in cmap.chapters]
    assert got == [True, False, True], got
    assert ev.has_video_track(os.path.join(_TMP.name, "gone.MP4")) is None
    print("test_the_files_are_asked_whether_they_have_a_picture OK")


def test_a_lap_with_no_footage_is_refused_by_name_and_nothing_is_written():
    """Burned in, a lap inside the chapter with no picture, one that runs into it and the full
    session are refused at the door with one sentence naming the file, never its path; nothing is
    rendered, nothing is in the folder, and the concat lists resolved for them are freed. Before:
    the render started and failed with the full path behind Details (the real worker runs here)."""
    door = _Door(1, render=True).open()
    assert door.boxes == [("warning", _refusal(1))], (
        f"the lap with no footage was not refused at the door: {door.boxes}")
    assert "/" not in door.boxes[0][1].split(":", 1)[1], door.boxes
    assert door.left_on_disk() == [], door.left_on_disk()
    door = _Door(2).open()                            # from a chapter with a picture into it
    assert door.boxes == [("warning", _refusal(2))] and door.rendered == [], door.boxes
    assert door.left_on_disk() == [], f"left behind: {door.left_on_disk()}"
    door = _Door(0, scope=ev.SCOPE_SESSION).open()
    assert door.boxes == [("warning", f"{APP_NAME} can't export this:\nGX020001.MP4 has no video "
                           "track, so the full session can't be exported with its footage; the "
                           "data exports still work.")], door.boxes
    assert door.rendered == [] and door.left_on_disk() == [], door.left_on_disk()
    print("test_a_lap_with_no_footage_is_refused_by_name_and_nothing_is_written OK")


def test_what_has_a_picture_still_renders():
    """A lap with footage goes on as before. Overlay-only renders over a span whose first file
    has a picture (measured: it decodes nothing and sizes its frame from that file), and is
    refused only when that file has none. An All-laps batch renders the laps with footage and its
    finished box names the laps it left out."""
    door = _Door(0).open()
    assert door.boxes == [] and [[s.lap_id for s in q] for q, _n in door.rendered] == [[0]], (
        f"a lap with footage was refused: {door.boxes}")
    assert door.rendered[0][1] == ()
    prores = ev.OverlayConfig(overlay_only=True)
    door = _Door(2, config=prores).open()
    assert door.boxes == [] and len(door.rendered) == 1, door.boxes
    door = _Door(3, config=prores).open()
    assert door.boxes == [("warning", _refusal(3, overlay=True))], door.boxes
    door = _Door(1, config=ev.OverlayConfig(overlay_only=True, alpha_codec=ev.ALPHA_PNG)).open()
    assert door.boxes == [("warning", _refusal(1, overlay=True))], door.boxes
    door = _Door(0, scope=ev.SCOPE_ALL_LAPS).open()
    (queue, notes), = door.rendered
    assert [s.lap_id for s in queue] == [0], [s.lap_id for s in queue]
    assert notes == ("Laps 2, 3 and 4 were left out: GX020001.MP4 has no video track, so they "
                     "can't be exported with their footage.",), notes
    assert door.left_on_disk() == [], f"the left-out laps' lists were kept: {door.left_on_disk()}"
    door = _Door(0, config=prores, scope=ev.SCOPE_ALL_LAPS).open()
    (queue, notes), = door.rendered
    assert [s.lap_id for s in queue] == [0, 2], [s.lap_id for s in queue]
    assert notes == ("Laps 2 and 4 were left out: GX020001.MP4 has no video track, so their "
                     "overlays have no footage to take a size from.",), notes
    print("test_what_has_a_picture_still_renders OK")


if __name__ == "__main__":
    test_the_files_are_asked_whether_they_have_a_picture()
    test_a_lap_with_no_footage_is_refused_by_name_and_nothing_is_written()
    test_what_has_a_picture_still_renders()
