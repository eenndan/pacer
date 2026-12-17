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
from PySide6.QtCore import QThread, Signal  # noqa: E402
from PySide6.QtWidgets import (  # noqa: E402
    QApplication,
    QDialog,
    QFileDialog,
    QMessageBox,
    QProgressDialog,
)
from test_export_gates import FakeSession, _window  # noqa: E402

from studio import chapters, export_compare, export_controller  # noqa: E402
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


def _specs(cmap, out, scope, lap_id=None, config=None, lap_path=None, only=None, **_kw):
    """`build_scope_specs` over `_LAPS` (or the laps `only` names): one spec per lap of the scope,
    its source resolved by the real chapter resolution (a concat list over a seam)."""
    ids = sorted(only or _LAPS) if scope == ev.SCOPE_ALL_LAPS else [lap_id]
    if scope == ev.SCOPE_SESSION:
        return [ev.ExportSpec(out_path=out, lap_id=-1, t0=0.0, t1=6.0, follow_laps=True,
                              source=ev.resolve_video_source(cmap, 0.0, 6.0), config=config)]
    return [ev.ExportSpec(out_path=lap_path(i) if lap_path else out, lap_id=i, t0=_LAPS[i][0],
                          t1=_LAPS[i][1], source=ev.resolve_video_source(cmap, *_LAPS[i]),
                          config=config) for i in ids]


class _InstantWorker(QThread):
    """VideoExportWorker's signal surface, finishing each file the moment the progress modal runs
    (`_Door(finish=True)`): the REAL `_run_video_export` and finished box, with no render."""

    progress = Signal(int, int)
    finished_export = Signal(bool, str)
    made: list = []

    def __init__(self, _session, spec, _make_renderer=None):
        super().__init__()
        self.spec = spec
        _InstantWorker.made.append(self)

    def cancel(self):
        pass

    def start(self):
        pass

    def wait(self, *_a, **_k):
        return True


class _Door:
    """The overlay door on lap `lap` with `config` and `scope`, its questions answered into a
    fresh folder; `rendered` records the queue a render would start with (unless `render`, the
    real renderer, or `finish`, the real queue and finished box over a worker that finishes at
    once). `only` narrows All laps; `existing` is a file put at the export's name first."""

    def __init__(self, lap: int, config=None, scope=ev.SCOPE_THIS_LAP, render: bool = False,
                 only=None, finish: bool = False, existing: bytes | None = None):
        self.lap, self.scope, self.render, self.only = lap, scope, render, only
        self.finish, self.existing = finish, existing
        self.config = config or ev.OverlayConfig()
        self.folder = tempfile.mkdtemp(dir=_TMP.name)
        self.boxes: list[tuple[str, str]] = []
        self.rendered: list = []
        self.specs: list = []
        self.asked: list[str] = []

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
                 QMessageBox.warning, QMessageBox.exec, export_controller.VideoExportWorker,
                 QDialog.exec)

        def build(*a, **k):
            door.specs = _specs(cmap, *a[1:], only=door.only, **k)
            return door.specs

        def run(ctl, specs, *a, **k):
            door.rendered.append((list(specs), tuple(k.get("notes", ()))))
            ctl._free_spec_sources(specs)

        def save_as(_p, _t, path, *_a, **_k):
            out = os.path.join(door.folder, os.path.basename(path))
            door.asked.append(out)
            if door.existing is not None:
                with open(out, "wb") as f:
                    f.write(door.existing)
                os.utime(out, (1_000_000_000, 1_000_000_000))
            return out, ""

        def modal(dlg):
            if not isinstance(dlg, QProgressDialog):
                return saved[-1](dlg)
            seen = 0
            while seen < len(_InstantWorker.made):   # each file hands on to the next worker
                worker = _InstantWorker.made[seen]
                seen += 1
                door.rendered.append(([worker.spec], ()))
                worker.finished_export.emit(True, "")
            return QDialog.Accepted

        ExportController._export_lap_id = lambda _s: door.lap
        ExportController._ask_export_options = (
            lambda _s, *_a, **_k: ExportChoice(config=door.config, lead=0.0, scope=door.scope))
        if self.finish:
            _InstantWorker.made = []
            export_controller.VideoExportWorker = _InstantWorker
            QDialog.exec = modal
        elif not self.render:
            ExportController._run_video_export = run
        ev.lap_window_for_export = lambda _s, lap, *_a: _LAPS.get(lap)
        ev.build_scope_specs = build
        QFileDialog.getSaveFileName = staticmethod(save_as)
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
             QMessageBox.warning, QMessageBox.exec, export_controller.VideoExportWorker,
             QDialog.exec) = saved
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
    assert notes == ("Left out: laps 2, 3 and 4. GX020001.MP4 has no video track, so they can't "
                     "be exported with their footage.",), notes
    assert door.left_on_disk() == [], f"the left-out laps' lists were kept: {door.left_on_disk()}"
    door = _Door(0, config=prores, scope=ev.SCOPE_ALL_LAPS).open()
    (queue, notes), = door.rendered
    assert [s.lap_id for s in queue] == [0, 2], [s.lap_id for s in queue]
    assert notes == ("Left out: laps 2 and 4. GX020001.MP4 has no video track, so their overlays "
                     "have no footage to take a size from.",), notes
    door = _Door(0, scope=ev.SCOPE_ALL_LAPS, only=(0, 1)).open()
    (queue, notes), = door.rendered
    assert notes == ("Left out: lap 2. GX020001.MP4 has no video track, so it can't be exported "
                     "with its footage.",), notes
    print("test_what_has_a_picture_still_renders OK")


def test_the_finished_box_says_which_laps_were_left_out():
    """The note reaches the box the user reads: the REAL queue and finished box, over a worker
    that finishes each file at once (no render). Lap 1 renders; the box ends on the left-out note."""
    door = _Door(0, scope=ev.SCOPE_ALL_LAPS, only=(0, 1, 2), finish=True).open()
    assert [[s.lap_id for s in q] for q, _n in door.rendered] == [[0]], door.rendered
    (kind, text), = door.boxes
    assert kind == "box" and text.split("\n")[0].startswith(f"{APP_NAME} exported lap 1"), text
    assert ("Left out: laps 2 and 3. GX020001.MP4 has no video track, so they can't be exported "
            "with their footage.") in text, f"the finished box dropped the left-out note:\n{text}"
    print("test_the_finished_box_says_which_laps_were_left_out OK")


def test_all_laps_with_no_footage_says_so_of_all_of_them():
    """An All-laps batch where no lap has footage is refused with a sentence about all of them,
    not one that names the first lap as if it were the only one."""
    door = _Door(1, scope=ev.SCOPE_ALL_LAPS, only=(1, 2, 3)).open()
    assert door.boxes == [("warning", f"{APP_NAME} can't export this:\nGX020001.MP4 has no video "
                           "track, so none of the 3 laps can be exported with its footage; the "
                           "data exports still work.")], door.boxes
    assert door.rendered == [] and door.left_on_disk() == [], door.left_on_disk()
    door = _Door(1, config=ev.OverlayConfig(overlay_only=True), scope=ev.SCOPE_ALL_LAPS,
                 only=(1, 3)).open()
    assert door.boxes == [("warning", f"{APP_NAME} can't export this:\nGX020001.MP4 has no video "
                           "track, so none of the 2 laps has footage for an overlay to take its "
                           "size from; the data exports still work.")], door.boxes
    door = _Door(1, scope=ev.SCOPE_ALL_LAPS, only=(1,)).open()
    assert door.boxes == [("warning", _refusal(1))], door.boxes
    print("test_all_laps_with_no_footage_says_so_of_all_of_them OK")


def test_a_refusal_leaves_a_file_already_at_the_name_as_it_was():
    """Refused before the replace question: an earlier export at the same name keeps its bytes
    and its modification time, and nothing is asked."""
    door = _Door(1, existing=b"an earlier export").open()
    (out,) = door.asked
    assert door.boxes == [("warning", _refusal(1))], door.boxes
    with open(out, "rb") as f:
        assert f.read() == b"an earlier export"
    assert os.stat(out).st_mtime == 1_000_000_000, os.stat(out).st_mtime
    assert door.left_on_disk() == [os.path.basename(out)], door.left_on_disk()
    print("test_a_refusal_leaves_a_file_already_at_the_name_as_it_was OK")


def _compare(lap_a: int, lap_b: int, cross: bool = False):
    """The comparison door on the pair (lap_a, lap_b), its spec built from `_LAPS` by the real
    chapter resolution; returns (boxes, queued specs, specs built)."""
    win = _WIN[0] if _WIN else _WIN.append(_window(FakeSession(laps=tuple(_LAPS)))) or _WIN[0]
    cmap = _chapters()
    folder = tempfile.mkdtemp(dir=_TMP.name)
    boxes, queued, built = [], [], []
    ctl = ExportController
    saved = (ctl.compare_pair, ctl._ask_compare_options, ctl._export_save_path,
             ctl._run_video_export, export_compare.build_compare_spec, QMessageBox.warning,
             win._share_card_blocked)

    def build(_session, out, a, b, **k):
        spec = export_compare.CompareSpec(
            out_path=out, lap_id=a, t0=_LAPS[a][0], t1=_LAPS[a][1],
            source=ev.resolve_video_source(cmap, *_LAPS[a]), config=export_compare.CompareConfig(),
            lap_b=b, source_b=ev.resolve_video_source(cmap, *_LAPS[b]), t_b0=_LAPS[b][0],
            t_b1=_LAPS[b][1], label_a=k.get("label_a", ""), label_b=k.get("label_b", ""))
        built.append(spec)
        return spec

    ctl.compare_pair = lambda _s: (lap_a, lap_b, None, cross)
    ctl._ask_compare_options = lambda _s, *_a, **_k: export_compare.CompareConfig()
    ctl._export_save_path = lambda _s, _t, suffix, *_a: os.path.join(folder, "pair" + suffix)
    ctl._run_video_export = lambda _s, specs, *_a, **_k: (
        queued.extend(specs), ExportController._free_spec_sources(specs))
    export_compare.build_compare_spec = build
    QMessageBox.warning = staticmethod(
        lambda _p, _title, text, *_a, **_k: boxes.append(text) or 0)
    win._share_card_blocked = lambda: False
    try:
        win.exports.export_compare_video()
    finally:
        (ctl.compare_pair, ctl._ask_compare_options, ctl._export_save_path,
         ctl._run_video_export, export_compare.build_compare_spec, QMessageBox.warning,
         win._share_card_blocked) = saved
    lists = [s.concat_list_path for spec in built for s in (spec.source, spec.source_b)
             if s.concat_list_path and os.path.exists(s.concat_list_path)]
    assert lists == [] and os.listdir(folder) == [], (lists, os.listdir(folder))
    return boxes, queued


def test_a_comparison_with_a_pane_with_no_footage_is_refused_by_name():
    """The comparison video had no check: lap A or B inside the chapter with no picture stopped
    the render with "The encoder stopped" and the file's full path, and lap B running from a
    picture into it "exported" with B's last frame held. Each pane is checked, and the box names
    the file and the pane's lap; a pair with footage on both sides goes on."""
    def said(who: str) -> list[str]:
        return [f"{APP_NAME} can't export this comparison:\nGX020001.MP4 has no video track, so "
                f"{who} can't be exported with its footage; the data exports still work."]

    boxes, queued = _compare(1, 0)                       # A inside
    assert (boxes, queued) == (said("pane A's lap 2"), []), boxes
    boxes, queued = _compare(0, 1)                       # B inside
    assert (boxes, queued) == (said("pane B's lap 2"), []), boxes
    boxes, queued = _compare(0, 2)                       # B from a picture into none
    assert (boxes, queued) == (said("pane B's lap 3"), []), boxes
    boxes, queued = _compare(0, 2, cross=True)
    assert boxes == said("pane B's reference lap 3"), boxes
    boxes, queued = _compare(2, 1)
    assert boxes == [f"{APP_NAME} can't export this comparison:\nGX020001.MP4 has no video track, "
                     "so pane A's lap 3 and pane B's lap 2 can't be exported with their footage; "
                     "the data exports still work."], boxes
    boxes, queued = _compare(0, 0)                       # footage on both sides
    assert boxes == [] and [(s.lap_id, s.lap_b) for s in queued] == [(0, 0)], boxes
    print("test_a_comparison_with_a_pane_with_no_footage_is_refused_by_name OK")


if __name__ == "__main__":
    test_the_files_are_asked_whether_they_have_a_picture()
    test_a_lap_with_no_footage_is_refused_by_name_and_nothing_is_written()
    test_what_has_a_picture_still_renders()
    test_the_finished_box_says_which_laps_were_left_out()
    test_all_laps_with_no_footage_says_so_of_all_of_them()
    test_a_refusal_leaves_a_file_already_at_the_name_as_it_was()
    test_a_comparison_with_a_pane_with_no_footage_is_refused_by_name()
