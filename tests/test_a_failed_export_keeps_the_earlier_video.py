"""A video export that fails or is cancelled leaves what was at the destination exactly as it was;
only a COMPLETE render replaces it (`_jsonstore.stage_render`, `workers.VideoExportWorker`).

WHY THESE TESTS. Measured on 0.48.0 through the real door on the demo: the overlay export handed
ffmpeg the chosen path with `-y` (which truncates a file already there at its first write) and,
on a failure or a cancel, `VideoExportWorker._cleanup_partial` removed what was left. Exporting a
lap over its previous export and failing (RLIMIT_FSIZE 32 KiB) left the folder EMPTY — the earlier
668,349-byte file gone, and the box said only "The encoder stopped partway through."; Cancel did
the same under "video export cancelled". And a read-only (0444) earlier file, which ffmpeg refused
to open ("Permission denied"), was then removed by the same clean-up (measured here with a real
320×180 encode). A PNG sequence lost its earlier frames the same way: taken out at the replace
question, before a frame of the new one existed.

Every render here is a stand-in that does what ffmpeg does to the path it is handed — opens it
with `-y`, writes part of a file — and then fails, is cancelled, or finishes; no encode runs.
The real-encode half (the same bytes and modes as main through the temp) is
tests/test_export_video.py's GUI-worker test and the PR's measurement.

Each test that fails on main says why in its docstring. QtCore only (the worker is a QThread whose
`run` is called on this thread, so its signals are delivered directly); no window.
Run: python tests/test_a_failed_export_keeps_the_earlier_video.py
"""
import contextlib
import errno
import os
import stat
import sys
import tempfile
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ["PACER_NO_MEDIA"] = "1"

from PySide6.QtCore import QCoreApplication  # noqa: E402

_APP = QCoreApplication.instance() or QCoreApplication([])

from studio import _jsonstore  # noqa: E402
from studio import export_video as ev  # noqa: E402
from studio.workers import VideoExportWorker  # noqa: E402

EARLIER = b"the earlier export of this lap" * 100
NEW = b"the complete new render" * 50


def _spec(out: str, png: bool = False) -> ev.ExportSpec:
    cfg = (ev.OverlayConfig(overlay_only=True, alpha_codec=ev.ALPHA_PNG) if png
           else ev.OverlayConfig())
    return ev.ExportSpec(out_path=out, lap_id=0, t0=0.0, t1=1.0, src_path="/nonexistent/x.MP4",
                         config=cfg)


def _renderer(end: str, handed: list, frames: int = 3):
    """A render that does to its path what ffmpeg does, then ends `end`: "fail" (the encoder
    stopped), "cancel", "ok", or "interrupt" (an exception that is not an Exception). `handed`
    collects the path it was given."""

    class _Render:
        def __init__(self, _session, spec):
            self._spec = spec
            handed.append(spec.out_path)

        def run(self, progress=None, cancel=None):
            out = self._spec.out_path
            if self._spec.is_png_sequence:
                os.makedirs(out, exist_ok=True)
                for i in range(1, frames + 1):
                    with open(os.path.join(out, f"overlay_{i:06d}.png"), "wb") as f:
                        f.write(NEW if end == "ok" else b"part")
            else:
                with open(out, "wb") as f:              # ffmpeg's -y: truncated at its open
                    f.write(NEW if end == "ok" else NEW[:40])
            if end == "fail":
                raise RuntimeError("ffmpeg encode failed (libx264, rc=228): File too large")
            if end == "cancel":
                raise ev.CancelledError("export cancelled")
            if end == "interrupt":
                raise KeyboardInterrupt
            # The REAL result type, so a field name the worker gets wrong cannot pass here.
            return ev.RenderResult(out, frames, 32, 18, 30.0, frames / 30.0)

    return _Render


def _export(out: str, end: str, png: bool = False, frames: int = 3):
    """One export of `out` through the REAL worker; returns (ended, handed, worker)."""
    handed, ended = [], []
    worker = VideoExportWorker(None, _spec(out, png), make_renderer=_renderer(end, handed, frames))
    worker.finished_export.connect(lambda ok, msg: ended.append((ok, msg)))
    worker.run()
    return ended, handed, worker


def _plant(path: str, mode: int = 0o640) -> tuple:
    with open(path, "wb") as f:
        f.write(EARLIER)
    os.chmod(path, mode)
    os.utime(path, ns=(1_700_000_000_000_000_000, 1_700_000_000_000_000_000))
    return _state(path)


def _state(path: str) -> tuple:
    st = os.stat(path)
    with open(path, "rb") as f:
        return f.read(), stat.S_IMODE(st.st_mode), st.st_mtime_ns


# ------------------------------------------------------------------ a file at the destination
def test_a_failed_or_cancelled_render_leaves_the_earlier_export_exactly_as_it_was():
    """FAILS ON MAIN: ffmpeg truncated the earlier file and the clean-up removed it — the folder
    was left empty after both a failure and a cancel. Now its bytes, mode and mtime are unchanged,
    nothing else is in the folder, and the worker says the earlier file was kept."""
    for end, message in (("fail", "ffmpeg encode failed"), ("cancel", "cancelled")):
        with tempfile.TemporaryDirectory() as td:
            out = os.path.join(td, "GX010067_lap3_overlay.mp4")
            before = _plant(out)
            ended, _handed, worker = _export(out, end)
            assert len(ended) == 1 and ended[0][0] is False and message in ended[0][1], (end, ended)
            assert os.listdir(td) == ["GX010067_lap3_overlay.mp4"], (end, os.listdir(td))
            assert _state(out) == before, f"{end}: the earlier export changed"
            assert worker.keeps_earlier is True, end
    print("ok a failed or cancelled render leaves the earlier export exactly as it was")


def test_an_interrupted_render_leaves_no_temp_and_the_earlier_export():
    """An exception that is not an Exception still drops the temp on its way out. FAILS ON MAIN:
    the interrupt passed the clean-up, and the truncated earlier file stayed a stump."""
    with tempfile.TemporaryDirectory() as td:
        out = os.path.join(td, "lap.mp4")
        before = _plant(out)
        try:
            _export(out, "interrupt")
        except KeyboardInterrupt:
            pass
        else:
            raise AssertionError("the interrupt was swallowed")
        assert os.listdir(td) == ["lap.mp4"] and _state(out) == before, os.listdir(td)
    print("ok an interrupted render leaves no temp and the earlier export")


def test_a_failed_render_with_nothing_there_leaves_nothing():
    """A first export that fails or is cancelled leaves an empty folder, as on main (a guard on
    the temp: it must go too), and nothing claims an earlier file was kept."""
    for end in ("fail", "cancel"):
        with tempfile.TemporaryDirectory() as td:
            out = os.path.join(td, "lap.mov")
            _ended, _handed, worker = _export(out, end)
            assert os.listdir(td) == [], (end, os.listdir(td))
            assert getattr(worker, "keeps_earlier", False) is False, end
    print("ok a failed first render leaves nothing")


def test_the_renderer_writes_a_hidden_sibling_with_the_destinations_extension():
    """ffmpeg picks its container from the output name's extension, so the temp keeps it: the same
    muxer as main, with no `-f`. FAILS ON MAIN: the renderer was handed the destination itself."""
    for name in ("GX010067_lap3_overlay.mp4", "GX010067_lap3_overlay_alpha.mov"):
        with tempfile.TemporaryDirectory() as td:
            out = os.path.join(td, name)
            _plant(out)
            _ended, handed, _worker = _export(out, "ok")
            tmp = handed[0]
            assert os.path.dirname(tmp) == td, tmp
            base = os.path.basename(tmp)
            assert base.startswith(f".{name}.") and base.endswith(
                ".part" + os.path.splitext(name)[1]), base
            assert os.listdir(td) == [name], os.listdir(td)
    print("ok the render goes to a hidden sibling that keeps the extension")


def test_a_complete_render_replaces_it_with_the_mode_main_left():
    """Success is unchanged: the new bytes at the destination; a replaced file keeps its own mode
    (ffmpeg's truncate kept it on main — a rename alone would not), a new one has 0o666 less the
    umask as ffmpeg creates it; the result names the destination; no temp is left."""
    umask = os.umask(0o022)
    os.umask(umask)
    with tempfile.TemporaryDirectory() as td:
        out = os.path.join(td, "lap.mp4")
        _plant(out, 0o600)
        ended, _handed, worker = _export(out, "ok")
        assert ended == [(True, "")], ended
        data, mode, _mtime = _state(out)
        assert data == NEW and mode == 0o600, (data[:20], oct(mode))
        assert isinstance(worker.result, ev.RenderResult)
        assert worker.result.out_path == out, worker.result.out_path
        fresh = os.path.join(td, "fresh.mp4")
        _export(fresh, "ok")
        assert _state(fresh)[1] == 0o666 & ~umask, oct(_state(fresh)[1])
        assert sorted(os.listdir(td)) == ["fresh.mp4", "lap.mp4"], os.listdir(td)
    print("ok a complete render replaces the file and keeps main's modes")


def test_a_symlinked_destination_is_written_through_and_kept_on_failure():
    """#837's rule: the link survives and its target is the file replaced — and on a failure the
    target is untouched, with no temp beside the link or the target."""
    with tempfile.TemporaryDirectory() as td:
        real_dir, link_dir = os.path.join(td, "real"), os.path.join(td, "link")
        os.makedirs(real_dir)
        os.makedirs(link_dir)
        target, link = os.path.join(real_dir, "lap.mp4"), os.path.join(link_dir, "lap.mp4")
        before = _plant(target)
        os.symlink(target, link)
        _export(link, "fail")
        assert _state(target) == before and os.path.islink(link)
        assert os.listdir(real_dir) == ["lap.mp4"] and os.listdir(link_dir) == ["lap.mp4"]
        ended, handed, _worker = _export(link, "ok")
        assert ended == [(True, "")] and os.path.dirname(handed[0]) == os.path.realpath(real_dir), \
            handed
        assert os.path.islink(link) and os.readlink(link) == target
        assert _state(target)[0] == NEW
        assert os.listdir(real_dir) == ["lap.mp4"], os.listdir(real_dir)
    print("ok a symlink is written through, and kept on a failure")


def test_a_read_only_earlier_file_is_refused_and_kept():
    """Main's outcome for a 0444 file is kept — the export is refused ("Permission denied", what
    ffmpeg said at its open) — and the file stays. FAILS ON MAIN: the clean-up then removed the
    locked file (measured with a real encode: gone). Nothing is rendered."""
    with tempfile.TemporaryDirectory() as td:
        out = os.path.join(td, "lap.mp4")
        before = _plant(out, 0o444)
        ended, handed, worker = _export(out, "ok")
        assert handed == [], "a render began for a destination that refuses it"
        assert ended[0][0] is False and "Permission denied" in ended[0][1], ended
        assert _state(out) == before and os.listdir(td) == ["lap.mp4"], os.listdir(td)
        assert worker.keeps_earlier is True
    print("ok a read-only earlier file is refused and kept")


def test_a_read_only_folder_or_a_hard_link_renders_in_place_as_on_main():
    """Where no sibling temp can do it, the render goes in place as on main, so the export still
    succeeds: a writable file in a folder that refuses a new file, and a hard-linked file (every
    name sees the new bytes). There a failure still loses the earlier file, and the worker does not
    claim it was kept; the space guard counts the earlier file as freed only there. (The renders
    themselves behave as on main; this fails there only on the new `renders_in_place`.)"""
    with tempfile.TemporaryDirectory() as td:
        locked = os.path.join(td, "locked")
        os.makedirs(locked)
        out = os.path.join(locked, "lap.mp4")
        _plant(out)
        os.chmod(locked, 0o555)
        try:
            assert _jsonstore.renders_in_place(out)
            assert ev._reclaimable_bytes(_spec(out), 30) == len(EARLIER)
            ended, handed, _worker = _export(out, "ok")
            assert ended == [(True, "")] and handed == [out], (ended, handed)
            assert _state(out)[0] == NEW
            _ended, _handed, worker = _export(out, "fail")
            assert worker.keeps_earlier is False
        finally:
            os.chmod(locked, 0o755)
        a, b = os.path.join(td, "a.mp4"), os.path.join(td, "b.mp4")
        _plant(a)
        os.link(a, b)
        assert _jsonstore.renders_in_place(a)
        ended, handed, _worker = _export(a, "ok")
        assert handed == [a] and _state(b)[0] == NEW, handed
    print("ok a read-only folder and a hard link render in place, as on main")


def test_the_space_guard_no_longer_counts_the_earlier_file_as_freed():
    """The temp and the earlier file share the disk until the render is complete, so the guard
    needs room for both. FAILS ON MAIN: the earlier file (and a sequence's earlier frames) counted
    as freed, which let start a re-export that could not finish."""
    with tempfile.TemporaryDirectory() as td:
        out = os.path.join(td, "lap.mp4")
        _plant(out)
        assert ev._reclaimable_bytes(_spec(out), 30) == 0
        seq = os.path.join(td, "lap_png")
        os.makedirs(seq)
        with open(os.path.join(seq, "overlay_000001.png"), "wb") as f:
            f.write(b"\0" * 1000)
        assert ev._reclaimable_bytes(_spec(seq, png=True), 30) == 0
    print("ok the space guard needs room for the earlier file and the new one")


def test_a_crashed_renders_stale_temp_is_swept_and_never_blocks():
    """A temp a crashed render left (an hour untouched) is removed the next time the same
    destination is staged; a fresh one (a render still writing) is left; neither blocks the export.
    FAILS ON MAIN: there was no staging at all (`stage_render` is new)."""
    with tempfile.TemporaryDirectory() as td:
        out = os.path.join(td, "lap.mp4")
        stale, fresh = (os.path.join(td, f".lap.mp4.{h}.part.mp4")
                        for h in ("0123456789ab", "ba9876543210"))
        for p in (stale, fresh):
            with open(p, "wb") as f:
                f.write(b"crash")
        old = time.time() - 2 * _jsonstore.STALE_RENDER_S
        os.utime(stale, (old, old))
        ended, _handed, _worker = _export(out, "ok")
        assert ended == [(True, "")], ended
        assert sorted(os.listdir(td)) == sorted([".lap.mp4.ba9876543210.part.mp4", "lap.mp4"]), \
            os.listdir(td)
        seq = os.path.join(td, "lap_png")
        os.makedirs(os.path.join(seq, ".lap_png.abcd_123.part"))
        os.utime(os.path.join(seq, ".lap_png.abcd_123.part"), (old, old))
        _export(seq, "ok", png=True, frames=2)
        assert sorted(os.listdir(seq)) == ["overlay_000001.png", "overlay_000002.png"], \
            os.listdir(seq)
    print("ok a crashed render's stale temp is swept, a live one is left")


# ------------------------------------------------------------------ a PNG sequence's folder
def _frames(folder: str, n: int, data: bytes = EARLIER) -> None:
    for i in range(1, n + 1):
        with open(os.path.join(folder, f"overlay_{i:06d}.png"), "wb") as f:
            f.write(data)


def _contents(folder: str) -> dict:
    out = {}
    for name in sorted(os.listdir(folder)):
        with open(os.path.join(folder, name), "rb") as f:
            out[name] = f.read()
    return out


def test_a_failed_sequence_keeps_the_earlier_frames_and_a_complete_one_replaces_them():
    """FAILS ON MAIN: the render overwrote the earlier frames one by one and the clean-up then
    removed every frame in the folder, so a failed or cancelled sequence left no earlier frames.
    Now a failure leaves the folder byte for byte as it was; a complete 3-frame sequence over a
    5-frame one leaves exactly the 3 new frames, and the user's other file is never touched."""
    for end in ("fail", "cancel"):
        with tempfile.TemporaryDirectory() as td:
            seq = os.path.join(td, "GX010067_lap3_overlay_png")
            os.makedirs(seq)
            _frames(seq, 5)
            with open(os.path.join(seq, "notes.txt"), "wb") as f:
                f.write(b"mine")
            before = _contents(seq)
            _ended, _handed, worker = _export(seq, end, png=True)
            assert _contents(seq) == before, (end, sorted(os.listdir(seq)))
            assert worker.keeps_earlier is True, end
    with tempfile.TemporaryDirectory() as td:
        seq = os.path.join(td, "GX010067_lap3_overlay_png")
        os.makedirs(seq)
        _frames(seq, 5)
        with open(os.path.join(seq, "notes.txt"), "wb") as f:
            f.write(b"mine")
        ended, handed, _worker = _export(seq, "ok", png=True, frames=3)
        assert ended == [(True, "")] and os.path.dirname(handed[0]) == seq, handed
        got = _contents(seq)
        assert got == {"notes.txt": b"mine", "overlay_000001.png": NEW,
                       "overlay_000002.png": NEW, "overlay_000003.png": NEW}, sorted(got)
    print("ok a failed sequence keeps the earlier frames; a complete one replaces them")


def test_a_cancelled_first_sequence_takes_its_folder_with_it():
    """EXP-5, unchanged: a sequence that created its folder and was cancelled leaves no folder; one
    that found the folder there leaves it, with whatever else it holds."""
    with tempfile.TemporaryDirectory() as td:
        seq = os.path.join(td, "lap_png")
        ended, _handed, worker = _export(seq, "cancel", png=True)
        assert ended == [(False, "cancelled")] and not os.path.exists(seq), os.listdir(td)
        assert getattr(worker, "keeps_earlier", False) is False
        os.makedirs(seq)
        _export(seq, "cancel", png=True)
        assert os.path.isdir(seq) and os.listdir(seq) == [], os.listdir(seq)
    print("ok a cancelled first sequence takes its folder with it")


# ------------------------------------------------------------------ review round (PR #841)
_DENIED = PermissionError(errno.EACCES, "Permission denied")


@contextlib.contextmanager
def _refused(call: str, when, error=_DENIED):
    """`os.<call>` raises `error` for the paths `when(path)` picks — what a folder with an ACL
    denying delete does to a rename and an unlink (measured by the review), with no ACL set."""
    real = getattr(os, call)

    def fake(path, *a, **k):
        if when(os.fspath(path)):
            raise error
        return real(path, *a, **k)

    setattr(os, call, fake)
    try:
        yield
    finally:
        setattr(os, call, real)


def _is_temp(path: str) -> bool:
    return ".part" in os.path.basename(path)


def test_a_finished_render_a_folder_will_not_let_replace_is_written_in_place():
    """FAILS ON PR #841's FIRST HEAD: the rename was refused, the box said "isn't allowed to write
    there", and a full-size hidden temp stayed. Main wrote in place and succeeded, so the finished
    render now goes in the same way: the destination holds the new bytes and keeps its mode; the
    temp goes when it may, and when it may not the finished box says a hidden copy stayed."""
    for unlink_refused in (False, True):
        with tempfile.TemporaryDirectory() as td:
            out = os.path.join(td, "lap.mp4")
            _plant(out, 0o640)
            refuse_unlink = (lambda p: _is_temp(p)) if unlink_refused else (lambda p: False)
            with _refused("replace", _is_temp), _refused("remove", refuse_unlink):
                ended, handed, worker = _export(out, "ok")
            assert ended == [(True, "")], ended
            data, mode, _mtime = _state(out)
            assert data == NEW and mode == 0o640, (data[:20], oct(mode))
            temp = os.path.basename(handed[0])
            if unlink_refused:
                assert sorted(os.listdir(td)) == sorted(["lap.mp4", temp]), os.listdir(td)
                assert any(temp in n and "could not be removed" in n
                           for n in worker.result.notes), worker.result.notes
            else:
                assert os.listdir(td) == ["lap.mp4"], os.listdir(td)
                assert worker.result.notes == (), worker.result.notes
    print("ok a finished render the folder will not let replace is written in place")


def test_an_in_place_fallback_that_fails_says_where_the_finished_render_is():
    """When writing in place fails too, the message is the truth: part-way, the destination is
    incomplete, the earlier file is NOT kept, and the finished render is the temp, which stays;
    refused before a byte (and the temp may not be removed), the earlier file IS kept and the
    temp is named. Never "the encoder stopped", which finished."""
    real_copy = _jsonstore.shutil.copyfileobj

    def half(src, dst, *_a):
        dst.write(src.read(100))
        raise OSError(errno.ENOSPC, "No space left on device")

    with tempfile.TemporaryDirectory() as td:
        out = os.path.join(td, "lap.mp4")
        _plant(out)
        _jsonstore.shutil.copyfileobj = half
        try:
            with _refused("replace", _is_temp):
                ended, handed, worker = _export(out, "ok")
        finally:
            _jsonstore.shutil.copyfileobj = real_copy
        temp = os.path.basename(handed[0])
        assert ended[0][0] is False, ended
        msg = ended[0][1]
        assert msg.startswith(_jsonstore.NOT_PLACED_MARKER), msg
        assert ("writing it into lap.mp4 stopped part-way (No space left on device), so lap.mp4 is "
                "incomplete and the earlier one is gone") in msg and temp in msg, msg
        assert worker.keeps_earlier is False
        with open(handed[0], "rb") as f:
            assert f.read() == NEW, "the only complete copy was dropped"
    with tempfile.TemporaryDirectory() as td:
        out = os.path.join(td, "lap.mp4")
        before = _plant(out)
        with _refused("replace", _is_temp), _refused("remove", _is_temp), \
                _refused("open", lambda p: p.endswith("lap.mp4") and not _is_temp(p)):
            ended, handed, worker = _export(out, "ok")
        msg = ended[0][1]
        assert ended[0][0] is False and msg.startswith(_jsonstore.NOT_PLACED_MARKER), ended
        assert "The earlier lap.mp4 was kept as it was." in msg, msg
        assert os.path.basename(handed[0]) in msg, msg
        assert _state(out) == before
        assert worker.keeps_earlier is False, "the sentence already says it; not twice"
    print("ok a failed in-place fallback says where the finished render is")


def test_a_refusal_says_kept_only_when_a_file_was_there():
    """A dangling symlink or a folder sitting at a file destination is not "the earlier file".
    FAILS ON PR #841's FIRST HEAD: both said "The earlier lap.mp4 was kept as it was."."""
    with tempfile.TemporaryDirectory() as td:
        dangling = os.path.join(td, "lap.mp4")
        os.symlink(os.path.join(td, "nowhere", "x.mp4"), dangling)
        ended, _handed, worker = _export(dangling, "ok")
        assert ended[0][0] is False and worker.keeps_earlier is False, ended
        folder = os.path.join(td, "lap2.mp4")
        os.makedirs(folder)
        ended, _handed, worker = _export(folder, "ok")
        assert ended[0][0] is False and worker.keeps_earlier is False, ended
        locked = os.path.join(td, "lap3.mp4")
        _plant(locked, 0o444)
        _ended, _handed, worker = _export(locked, "ok")
        assert worker.keeps_earlier is True
    print("ok a refusal says kept only when a file was there")


def _decoys(seq: str, td: str) -> str:
    """The review's decoys in a sequence's folder; returns the frame-named symlink's target."""
    for n in ("overlay_0001.png", "frame_000001.png", "thumb.png", "IMG_0001.png", ".DS_Store",
              "overlay_000009.jpg"):
        with open(os.path.join(seq, n), "wb") as f:
            f.write(b"USER " + n.encode())
    os.makedirs(os.path.join(seq, "sub"))
    with open(os.path.join(seq, "sub", "overlay_000001.png"), "wb") as f:
        f.write(b"SUB")
    target = os.path.join(td, "elsewhere.png")
    with open(target, "wb") as f:
        f.write(b"ELSEWHERE")
    os.symlink(target, os.path.join(seq, "overlay_000007.png"))
    return target


def test_nothing_but_the_earlier_sequences_frames_is_touched():
    """A 5-frame earlier sequence (and a frame-named symlink, frame 7) under a 3-frame new one:
    success removes frames 4, 5 and the link (its target untouched) and nothing else; a failure
    or a cancel changes nothing at all. A mutant removing every other .png fails this."""
    for end in ("ok", "fail", "cancel"):
        with tempfile.TemporaryDirectory() as td:
            seq = os.path.join(td, "lap_png")
            os.makedirs(seq)
            _frames(seq, 5)
            target = _decoys(seq, td)
            decoys = {n: v for n, v in _contents_deep(seq).items() if not ev.is_png_frame(n)}
            before = _contents_deep(seq)
            _export(seq, end, png=True, frames=3)
            after = _contents_deep(seq)
            with open(target, "rb") as f:
                assert f.read() == b"ELSEWHERE", end
            if end != "ok":
                assert after == before, (end, sorted(after))
                continue
            want = dict(decoys, **{f"overlay_{i:06d}.png": NEW for i in (1, 2, 3)})
            assert after == want, (sorted(after), sorted(want))
    print("ok nothing but the earlier sequence's frames is touched")


def _contents_deep(folder: str) -> dict:
    out = {}
    for name in sorted(os.listdir(folder)):
        p = os.path.join(folder, name)
        if os.path.islink(p):
            out[name] = "link->" + os.readlink(p)
        elif os.path.isdir(p):
            out[name] = "dir:" + ",".join(sorted(os.listdir(p)))
        else:
            with open(p, "rb") as f:
                out[name] = f.read()
    return out


def test_a_sequence_commit_that_fails_part_way_says_what_is_true():
    """A rename failing at frame 3 of 4 (not a permission error) leaves new frames 1-2 over an
    earlier sequence: the box says which frames are new and that neither sequence is complete —
    not "the encoder stopped", not "kept". A rename refused for PERMISSION writes the frame in
    place, as ffmpeg did on main, and the export succeeds. FAILS ON PR #841's FIRST HEAD."""
    with tempfile.TemporaryDirectory() as td:
        seq = os.path.join(td, "lap_png")
        os.makedirs(seq)
        _frames(seq, 5)
        with _refused("replace", lambda p: p.endswith("overlay_000003.png") and _is_temp(
                os.path.dirname(p)), OSError(errno.EIO, "Input/output error")):
            ended, _handed, worker = _export(seq, "ok", png=True, frames=4)
        msg = ended[0][1]
        assert ended[0][0] is False and msg.startswith(_jsonstore.NOT_PLACED_MARKER), ended
        assert ("(Input/output error): the new sequence got into the folder up to "
                "overlay_000002.png, and each frame after it is still the earlier one's, so "
                "neither sequence is complete") in msg, msg
        assert worker.keeps_earlier is False
        got = _contents(seq)
        assert [got[f"overlay_{i:06d}.png"] for i in range(1, 6)] == [NEW, NEW] + [EARLIER] * 3
        assert sorted(got) == [f"overlay_{i:06d}.png" for i in range(1, 6)], "a temp was left"
    with tempfile.TemporaryDirectory() as td:
        seq = os.path.join(td, "lap_png")
        os.makedirs(seq)
        _frames(seq, 5)
        with _refused("replace", lambda p: _is_temp(os.path.dirname(p))):
            ended, _handed, _worker = _export(seq, "ok", png=True, frames=3)
        assert ended == [(True, "")], ended
        assert _contents(seq) == {f"overlay_{i:06d}.png": NEW for i in (1, 2, 3)}
    print("ok a sequence commit failing part-way says what is true")


def test_a_long_names_stale_temp_is_swept_and_the_space_refusal_says_why():
    """A destination name near 255 bytes is staged on a short prefix, and the sweep now looks for
    that same prefix (FAILS ON PR #841's FIRST HEAD: such a temp was never swept). And a re-export
    refused for space says why both files must fit."""
    with tempfile.TemporaryDirectory() as td:
        name = "x" * 245 + ".mp4"
        out = os.path.join(td, name)
        stale = os.path.join(td, f".{name[:32]}.0123456789ab.part.mp4")
        with open(stale, "wb") as f:
            f.write(b"crash")
        old = time.time() - 2 * _jsonstore.STALE_RENDER_S
        os.utime(stale, (old, old))
        ended, handed, _worker = _export(out, "ok")
        assert ended == [(True, "")] and os.path.basename(handed[0]).startswith(
            f".{name[:32]}."), handed
        assert os.listdir(td) == [name], os.listdir(td)

        lap = os.path.join(td, "lap.mp4")
        _plant(lap)
        real, h264 = ev.free_bytes, (ev._H264.answer, ev._H264.probes)
        ev._H264.answer, ev._H264.probes = False, 1      # libx264, settled: no encoder probe
        ev.free_bytes = lambda _p, purgeable=True: 1_000
        try:
            ev.guard_free_space([_spec(lap)], probe=lambda _p: (1920, 1080, 30.0))
        except ev.InsufficientSpaceError as exc:
            text = str(exc)
        else:
            raise AssertionError("1 kB held a re-export")
        finally:
            ev.free_bytes = real
            ev._H264.answer, ev._H264.probes = h264
        assert ev.is_refused_for_space(text), text
        assert text.endswith(" The earlier file stays until the new one is complete, so both "
                             "must fit; deleting it yourself frees its room."), text
    print("ok a long name's stale temp is swept; the space refusal says why")


if __name__ == "__main__":
    test_a_failed_or_cancelled_render_leaves_the_earlier_export_exactly_as_it_was()
    test_an_interrupted_render_leaves_no_temp_and_the_earlier_export()
    test_a_failed_render_with_nothing_there_leaves_nothing()
    test_the_renderer_writes_a_hidden_sibling_with_the_destinations_extension()
    test_a_complete_render_replaces_it_with_the_mode_main_left()
    test_a_symlinked_destination_is_written_through_and_kept_on_failure()
    test_a_read_only_earlier_file_is_refused_and_kept()
    test_a_read_only_folder_or_a_hard_link_renders_in_place_as_on_main()
    test_the_space_guard_no_longer_counts_the_earlier_file_as_freed()
    test_a_crashed_renders_stale_temp_is_swept_and_never_blocks()
    test_a_failed_sequence_keeps_the_earlier_frames_and_a_complete_one_replaces_them()
    test_a_cancelled_first_sequence_takes_its_folder_with_it()
    test_a_finished_render_a_folder_will_not_let_replace_is_written_in_place()
    test_an_in_place_fallback_that_fails_says_where_the_finished_render_is()
    test_a_refusal_says_kept_only_when_a_file_was_there()
    test_nothing_but_the_earlier_sequences_frames_is_touched()
    test_a_sequence_commit_that_fails_part_way_says_what_is_true()
    test_a_long_names_stale_temp_is_swept_and_the_space_refusal_says_why()
    print("ALL OK")
