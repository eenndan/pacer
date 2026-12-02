"""A recording keeps its timing lines when it is moved or copied (wave 36, "the second launch").

WHY. The timing lines live in a `.pacer.json` beside the MP4, so moving the MP4 alone in Finder
reopened it on the track's line (the dragged start line and a sector line gone), and on an unknown
circuit as provisional again, its Library row re-measured unverified and its best gone from the PB
chart. Under the CTO's ruling (the owner can reverse it) the first open there carries the lines
over from beside the Library row's earlier path, writes them beside the opened file, says so once,
and never touches the old sidecar; a copy leaves the original's sidecar byte-identical, the sidecar
beside the opened file always wins, and an open with nothing to carry still writes nothing.

That the lines go only onto THE SAME recording (never onto another with the same GoPro name) is
pinned in `tests/test_second_launch.py`, whose helpers this file shares; the two files are split
to keep each well under the ctest limit on CI.

Run: python tests/test_second_launch_carry.py   (~17 s)
"""
import os
import shutil
import sys
import tempfile

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from test_debrief_landing import _fresh_app_support, _two_recordings  # noqa: E402
from test_second_launch import _best, _bytes, _launch, _lines, _place, _same  # noqa: E402


def test_a_moved_recording_keeps_its_lines():
    """Defect 1 as the review reproduced it, under the ruling: the lines are carried over (and
    written beside the moved file), and once the driver drags a new line here, nothing more is
    said about the old folder."""
    from studio import app, sidecar

    with tempfile.TemporaryDirectory(prefix="second_launch_") as folder, _fresh_app_support():
        a, _b = _two_recordings(folder)
        with _launch(a) as win:
            placed, best = _place(win, 0.0003), _best(win)
        left = sidecar.sidecar_path(a)
        kept = _bytes(left)
        moved = os.path.join(folder, "sorted", os.path.basename(a))
        os.makedirs(os.path.dirname(moved))
        os.rename(a, moved)                            # the MP4 alone, as a Finder drag moves it
        with _launch(moved) as win:
            assert _same(_lines(win), placed), "the moved recording lost its placed lines"
            carried_best = _best(win)
            assert abs(carried_best - best) < 5e-4, (carried_best, best)
            notice = win._session_notice() or ""
            assert app.lines_carried_notice(left) in notice, notice
            assert "move " not in notice, f"still advises a move: {notice!r}"
            beside = sidecar.sidecar_path(moved)
            assert os.path.isfile(beside), "the carried lines were not written beside the file"
            again = _place(win, 0.0006)
            notice = win._session_notice() or ""
            assert os.path.dirname(left) not in notice, f"still points at the old folder: {notice!r}"
        assert _bytes(left) == kept, "the old sidecar was modified"
        with _launch(moved) as win:                    # its own sidecar now: the latest drag
            assert _same(_lines(win), again), "the drag made after the carry was not kept"
            assert os.path.dirname(left) not in (win._session_notice() or "")
    print(f"ok moved: lines carried (best {best:.4f} s before the move, {carried_best:.4f} s after) "
          "and written beside it; a new drag ends the clause")


def test_a_copied_recording_keeps_the_original_whole():
    """Defect 2 as the review reproduced it: a COPY carries the lines, the original's sidecar stays
    byte-identical and the original reopens on it, silently; where both folders hold different
    lines, the one beside the opened file wins; a recording with no earlier sidecar gets none."""
    from studio import sidecar

    with tempfile.TemporaryDirectory(prefix="second_launch_") as folder, _fresh_app_support():
        a, b = _two_recordings(folder)
        with _launch(a) as win:
            placed = _place(win, 0.0003)
        original = sidecar.sidecar_path(a)
        kept = _bytes(original)
        copy = os.path.join(folder, "copies", os.path.basename(a))
        os.makedirs(os.path.dirname(copy))
        shutil.copyfile(a, copy)
        with _launch(copy) as win:
            assert _same(_lines(win), placed), "the copy did not carry the lines"
            mine = _place(win, -0.0003)                # the copy gets lines of its own
        assert _bytes(original) == kept, "the original's sidecar was modified"
        with _launch(a) as win:
            assert _same(_lines(win), placed), "the original lost its own lines"
            assert "brought" not in (win._session_notice() or ""), win._session_notice()
        with _launch(copy) as win:
            assert _same(_lines(win), mine), "the copy's own sidecar did not win"
            assert "brought" not in (win._session_notice() or ""), win._session_notice()
        # The guard still holds where there is nothing to carry: an untouched open writes nothing.
        b_copy = os.path.join(folder, "copies", os.path.basename(b))
        shutil.copyfile(b, b_copy)
        for path in (b, b_copy):
            with _launch(path) as win:
                pass
        assert not os.path.exists(sidecar.sidecar_path(b)), "an untouched open wrote a sidecar"
        assert not os.path.exists(sidecar.sidecar_path(b_copy)), "an untouched copy wrote one"
    print("ok copied: the copy carries, the original keeps its sidecar byte for byte")


if __name__ == "__main__":
    test_a_moved_recording_keeps_its_lines()
    test_a_copied_recording_keeps_the_original_whole()
    print("all second-launch carry tests passed")
