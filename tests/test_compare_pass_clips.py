"""A compare at a corner pass stays at the corner (cool/corner-compare-stops-at-the-corner).

WHY. A Coaching row's Compare (`CentralView.compare_at_corner`) put the typical pass and the best
lap's side by side at their entries, and Space played them — with no clip end. About a second
after pane B's exit it ran out of its clip, the anchor dropped (`PassAnchor`: a pane outside its
clip is "not this pass any more"), the seam jumped in one tick from the corner's +0.37 s since
C1's entry to +0.49 s since the start line, and the status line naming the row was taken down —
measured on the rendered demo, C1, typical lap 4 vs best lap 13. A typical-pass compare
(`compare_pass_with_typical`) already paused each pane at its OWN clip end; now both compares do,
through `CompareController.keep_pass_clips`, which arms the ends once ▶ is running (▶ drops any
end set before it).

The player is the demo's real window with PACER_NO_MEDIA's inert media player made just stateful
enough to play, pause and report a seek; every position is pushed by the test, one 30 Hz frame at
a time, each followed by the view's own tick — the interleaving is forced, nothing sleeps.

Run: python tests/test_compare_pass_clips.py
"""
import os
import sys
import tempfile
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ["PACER_NO_MEDIA"] = "1"
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from PySide6.QtMultimedia import QMediaPlayer  # noqa: E402
from PySide6.QtWidgets import QApplication, QMessageBox  # noqa: E402

_APP = QApplication.instance() or QApplication([])

from studio import theme  # noqa: E402

theme.apply_theme(_APP)

_PLAYING = QMediaPlayer.PlaybackState.PlayingState
_PAUSED = QMediaPlayer.PlaybackState.PausedState
_STOPPED = QMediaPlayer.PlaybackState.StoppedState
FRAME_S = 1001 / 30000


def _stateful_null_player():
    """PACER_NO_MEDIA's player, made to hold a play state and report each seek as a real
    QMediaPlayer does (positionChanged after setPosition). Every pane of the process gets it,
    pane B included, which the view builds itself."""
    from studio import player_pane
    null = player_pane._NullMediaPlayer

    def set_position(self, ms):
        self.positionChanged.emit(int(ms))
    null.setPosition = set_position
    null.play = lambda self: setattr(self, "_state", _PLAYING)
    null.pause = lambda self: setattr(self, "_state", _PAUSED)
    null.playbackState = lambda self: getattr(self, "_state", _STOPPED)


_stateful_null_player()

# ------------------------------------------------------------------ the demo, real window

_DEMO: dict = {}


def _demo_path() -> str:
    if "path" not in _DEMO:
        from studio.dev import make_demo as md
        _DEMO["dir"] = tempfile.TemporaryDirectory(prefix="compare_clips_demo_")
        _DEMO["path"] = os.path.join(_DEMO["dir"].name, "GX019000.MP4")
        md.make(_DEMO["path"], render=False)
    return _DEMO["path"]


def _window():
    from PySide6.QtCore import Qt
    from PySide6.QtTest import QTest

    from studio.app import StudioWindow
    for k in ("critical", "warning", "information"):
        setattr(QMessageBox, k, staticmethod(lambda *a, **_kw: QMessageBox.Ok))
    win = StudioWindow([_demo_path()])
    loaded = {"v": win.view is not None}
    conn = win.loadFinished.connect(lambda: loaded.__setitem__("v", True))
    deadline = time.time() + 120
    while not loaded["v"] and time.time() < deadline:
        _APP.processEvents()
    win.loadFinished.disconnect(conn)
    assert win.view is not None, "the demo did not load"
    win.resize(1280, 800)
    win.show()
    _APP.processEvents()
    QTest.keyClick(win, Qt.Key_Escape)   # leave the debrief landing
    _APP.processEvents()
    return win


def _close(win):
    win.close()
    win.deleteLater()
    _APP.processEvents()


def _corner_compare(win):
    """A Coaching row's Compare, as its button runs it: the top ranked row whose typical pass is
    not the best lap's. Returns (view, typical pass, cid)."""
    from studio import coaching
    v, s = win.view, win.session
    rows = [o for o in v.opportunities._all_rows if o.evidence.ranked]
    passes = s.typical_passes()
    top = next(o for o in rows if passes[o.cid].lap_id != passes[o.cid].best_lap_id)
    tp = passes[top.cid]
    assert v.compare_at_corner(tp, coaching.lost_text(top))
    v.tick()
    return v, tp, top.cid


def _clips(win, tp, cid):
    """Each pane's clip (lead-in, exit + PASS_TAIL_S) as the session cuts it — what the panes
    must pause at — and the controller's own account of them, which must agree."""
    clips = (win.session.stretch_clip(tp.lap_id, cid), win.session.stretch_clip(tp.best_lap_id, cid))
    got = getattr(win.view.compare, "pass_clips", lambda: clips)()
    assert got == clips, (got, clips)
    return clips


def _report(pane, t):
    """The pane's player reports TELEMETRY time `t` (through the pane's own clock, as its decoder's
    media position would arrive)."""
    pane._on_position(int(round(pane._clock().to_media(t) * 1000)))


def _play_on(v, frames, panes=None):
    """`frames` 30 Hz frames: each PLAYING pane moves one frame on, then the view's tick runs."""
    for _ in range(frames):
        for pane in panes or (v.video.pane, v.video.secondary):
            if pane.is_playing():
                _report(pane, pane.current_global_time() + FRAME_S)
        v.tick()


def test_the_corner_compare_parks_both_panes_at_their_own_clip_ends():
    from studio._signal import lap_label
    from studio.central_view import _HELD_CORNER
    win = _window()
    try:
        v, tp, cid = _corner_compare(win)
        video, compare = v.video, v.compare
        label = compare.pass_anchor()
        assert label == f"C{cid}", label
        caption = video.seam.caption.text()
        status = v._held_status
        assert status is not None and status[0] == _HELD_CORNER, status
        retracted = []
        v.statusRetracted.connect(retracted.append)
        clips = _clips(win, tp, cid)
        win.toggle_playback()                       # Space
        assert video.pane.is_playing() and video.secondary.is_playing()
        v.tick()
        ends = (video.pane.clip_end(), video.secondary.clip_end())
        assert ends == (clips[0][1], clips[1][1]), f"no clip end armed after ▶: {ends}"
        # Play through the corner and out past both ends: each pane pauses at its OWN end.
        _play_on(v, int(12 / FRAME_S))
        assert not video.pane.is_playing() and not video.secondary.is_playing()
        for side, pane in enumerate((video.pane, video.secondary)):
            end = clips[side][1]
            assert end - 0.01 <= pane.current_global_time() <= end + FRAME_S + 0.01, (
                side, pane.current_global_time(), end)
        held = compare.anchor.sides[0][5]
        assert compare.pass_anchor() == label, "the anchor dropped at the clip's end"
        assert video.seam.caption.text() == caption, video.seam.caption.text()
        assert video.seam._text == theme.format_delta_run(held, arrow=False), (
            video.seam._text, held)
        assert f"since {label} entry" in v.diff_box.text(), v.diff_box.text()
        assert v._held_status == status and retracted == [], (v._held_status, retracted)
        # Leaving behaves as before: ▶ on the parked pair plays on out of the pass.
        win.toggle_playback()
        v.tick()
        assert video.pane.clip_end() is None and video.secondary.clip_end() is None
        _play_on(v, 30)
        assert compare.pass_anchor() is None, "▶ on the parked pair: the whole lap again"
        assert retracted == [status[1]], retracted
        assert compare.pass_clips() is None, "no pass, no clips"
    finally:
        _close(win)
    print(f"ok: C{cid} parks laps {lap_label(tp.lap_id)} and {lap_label(tp.best_lap_id)} at "
          "their own clip ends")


def test_a_pause_and_resume_inside_the_clip_still_parks_at_the_ends():
    """Space twice inside the corner: the pause drops each pane's armed end (`PlayerPane.pause`),
    and the resume arms it again, so the pair still stops at the corner, not at the lap's end."""
    win = _window()
    try:
        v, tp, cid = _corner_compare(win)
        video, compare = v.video, v.compare
        clips = _clips(win, tp, cid)
        win.toggle_playback()
        _play_on(v, 20)
        win.toggle_playback()                       # pause inside the corner
        assert video.pane.clip_end() is None and not video.pane.is_playing()
        v.tick()
        win.toggle_playback()                       # resume
        v.tick()
        assert (video.pane.clip_end(), video.secondary.clip_end()) == (clips[0][1], clips[1][1])
        _play_on(v, int(12 / FRAME_S))
        assert not video.pane.is_playing() and not video.secondary.is_playing()
        assert compare.pass_anchor() is not None
    finally:
        _close(win)
    print("ok: a pause and resume inside the corner still parks at the clip ends")


def test_a_whole_lap_compare_arms_no_clip_end():
    """C's whole-lap compare has no pass: nothing is armed, and its panes run to their lap ends."""
    win = _window()
    try:
        v = win.view
        win.toggle_compare()
        assert v._comparing() and v.compare.pass_clips() is None
        win.toggle_playback()
        _play_on(v, 10)
        assert v.video.pane.clip_end() is None and v.video.secondary.clip_end() is None
    finally:
        _close(win)
    print("ok: a whole-lap compare arms no clip end")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} COMPARE PASS-CLIP TESTS PASSED")
