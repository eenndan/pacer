"""A compare at a corner pass: it stays at the corner, paused it shows the same place, L loops it in both panes.

Branches cool/corner-compare-stops-at-the-corner, cool/paused-compare-shows-the-same-place and
cool/loop-a-corner-in-two-panes, in that order.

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

from _qtwait import settle as _settle  # noqa: E402
from _shared_window import SharedWindow  # noqa: E402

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
        self.__dict__.setdefault("seeks", []).append(int(ms))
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


def _new_window():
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


def _close_now(win):
    win.close()
    win.deleteLater()
    _APP.processEvents()


def _players(win):
    """Each pane's player (pane B's once the view has built it): parentless, so not found by
    findChildren."""
    video = win.view.video
    return [p.player for p in (video.pane, video.secondary) if p is not None]


def _prepare(win):
    """What a fresh `_new_window` sets before the build: the dialog stubs."""
    for k in ("critical", "warning", "information"):
        setattr(QMessageBox, k, staticmethod(lambda *a, **_kw: QMessageBox.Ok))


def _player_state(win):
    """Each player's play state and seek record, which `_stateful_null_player` keeps on the
    player itself (a fresh window's is Paused after the one seek of its open)."""
    return [(p, {k: list(v) if isinstance(v, list) else v for k, v in p.__dict__.items()
                 if k in ("_state", "seeks")}) for p in _players(win)]


def _reset(win, pristine):
    """This file's own share of the put-back: every player's play state and seek record, as the
    build left them; the compare itself is ended by the shared put-back (its button), and pane B
    with it."""
    kept = _PRISTINE_PLAYERS.get(id(win), [])
    for p, state in kept:
        for k in ("_state", "seeks"):
            p.__dict__.pop(k, None)
        p.__dict__.update({k: list(v) if isinstance(v, list) else v for k, v in state.items()})


def _extra(win):
    """What the check adds for this file: each pane's clip, clip end and loop, whether pane B
    exists and shows (the view builds it at the first compare), and every player's play state
    and seek count."""
    video = win.view.video
    panes = [p for p in (video.pane, video.secondary) if p is not None]
    return (tuple((p.pass_clip(), p.clip_end(), p.is_looping(), p.is_playing()) for p in panes),
            video.secondary is not None and video.secondary.isVisible(),
            tuple(sorted((p.playbackState().value, len(p.__dict__.get("seeks", ())))
                         for p in _players(win))))


# Every test here opens a corner or whole-lap compare on the demo, plays it frame by frame and
# leaves: what Esc, the compare button and a lap pick put back, plus the players' state (`_reset`).
# So they share one window (tests/_shared_window.py). Each opened a window of its own: 13 builds,
# ~0.45 s of each test's ~0.65 s alone (2026-12-13).
_PRISTINE_PLAYERS: dict = {}


def _new_shared_window():
    win = _new_window()
    _PRISTINE_PLAYERS.clear()        # the pool holds one window: only the newest is put back
    _PRISTINE_PLAYERS[id(win)] = _player_state(win)
    return win


_SHARED = SharedWindow(_new_shared_window, _close_now, lambda s: _settle(s), prepare=_prepare,
                       reset=_reset, extra=_extra)


def _window():
    return _SHARED.acquire()


def _close(win):
    if _SHARED.owns(win):
        _SHARED.release(win)
    else:
        _close_now(win)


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
    """Up to `frames` 30 Hz frames: each PLAYING pane moves one frame on, then the view's tick
    runs; it stops on the tick both panes are seen paused (before the pause's own seek)."""
    panes = panes or (v.video.pane, v.video.secondary)
    for _ in range(frames):
        if not any(p.is_playing() for p in panes):
            return
        for pane in panes:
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
        # Leaving the clip is a scrub (or a lap pick, C, Esc): the whole-lap Δ again.
        out = clips[0][1] + 2.0
        video.seek_pane(0, out)
        compare.fanout_seek_b(out)
        v.tick()
        assert compare.pass_anchor() is None, "scrubbed out of the pass: the whole lap again"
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


# ------------------------------------------------------------------ paused: the same place
# (cool/paused-compare-shows-the-same-place) Playing stays real time — one clock, so the gap you
# see is the time gap, and no seek. Paused, pane B is sought ONCE to pane A's place on track
# (`CompareController.keep_pair_together` → `fanout_seek_b`), so the two still pictures compare
# line and attitude; ▶ plays on from there in real time.

# The playing sentence, one for every compare: the clock is shared from the last moment the two
# pictures were locked to the same place (the entry, a pause, a step, a scrub).
PLAYING = "Playing: same clock since the panes last showed the same place — the gap you see is the time gap."


def _seeks(pane):
    return list(getattr(pane.player, "seeks", []))


def _same_place_b(v, t_a):
    """Pane B's telemetry time at pane A's place on track — the slider's distance lock."""
    s, c = v.session, v.compare
    best_d = s.best_lap_total_distance()
    x = s.plot_x_at_media_time(c.lap_a, t_a, "distance", best_distance=best_d)
    return s.media_time_at_plot_x(c.lap_b, x, "distance", best_distance=best_d)


def _tip_head(v):
    return v.video.seam.toolTip().split("\n")[0]


def test_a_pause_seeks_pane_b_once_to_pane_a_s_place_and_play_never_seeks():
    win = _window()
    try:
        v, _tp, cid = _corner_compare(win)
        video, b = v.video, v.video.secondary
        v.tick()
        assert _tip_head(v) == "Paused: both show the same place on track.", _tip_head(v)
        win.toggle_playback()
        before = len(_seeks(b))
        _play_on(v, 25)                              # into the corner, real time
        assert len(_seeks(b)) == before, "a seek while playing: the live lock is refused"
        assert _tip_head(v) == PLAYING, _tip_head(v)
        t_a = video.pane.current_global_time()
        target = _same_place_b(v, t_a)
        assert abs(b.current_global_time() - target) > 0.02, "already level: nothing to show"
        win.toggle_playback()                        # Space: paused
        v.tick()                                     # the pause seen
        assert len(_seeks(b)) == before, "the seek waits for pane A's position to stand still"
        v.tick()                                     # ...which it did: one seek
        assert len(_seeks(b)) == before + 1, _seeks(b)[before:]
        assert abs(b.current_global_time() - target) < 0.002, (b.current_global_time(), target)
        assert _tip_head(v) == "Paused: both show the same place on track.", _tip_head(v)
        assert v.compare.pass_anchor() == f"C{cid}", "the pause keeps the corner"
        for _ in range(5):
            v.tick()                                 # still paused: no second seek
        assert len(_seeks(b)) == before + 1
        win.toggle_playback()                        # ▶ plays on from there, no seek
        _play_on(v, 10)
        assert len(_seeks(b)) == before + 1
        assert _tip_head(v) == PLAYING, _tip_head(v)
    finally:
        _close(win)
    print("ok: a pause seeks pane B once to pane A's place; playing never seeks")


def test_the_clip_s_own_park_shows_the_same_place_and_keeps_the_corner():
    win = _window()
    try:
        v, _tp, cid = _corner_compare(win)
        video, b = v.video, v.video.secondary
        win.toggle_playback()
        _play_on(v, int(12 / FRAME_S))
        assert not video.pane.is_playing() and not b.is_playing()
        v.tick()
        target = _same_place_b(v, video.pane.current_global_time())
        clip_b = v.compare.pass_clips()[1]
        assert abs(b.current_global_time() - min(max(target, clip_b[0]), clip_b[1])) < 0.002
        assert v.compare.pass_anchor() == f"C{cid}"
    finally:
        _close(win)
    print("ok: parked at the clip ends, pane B is at pane A's place and the corner holds")


def test_a_whole_lap_compare_pause_shows_the_same_place_too():
    win = _window()
    try:
        v, s = win.view, win.session
        # The slowest lap against the best: 10 s in, their pictures are metres apart.
        slow = max(s.valid_lap_ids(), key=s.lap_time)
        assert v.compare.enter_pair(slow, s.best_lap_id())
        v.tick()
        b = v.video.secondary
        win.toggle_playback()
        _play_on(v, 300)
        win.toggle_playback()
        before = len(_seeks(b))
        v.tick()
        v.tick()
        target = _same_place_b(v, v.video.pane.current_global_time())
        assert len(_seeks(b)) == before + 1, (b.current_global_time(), target,
                                              v.video.pane.current_global_time())
        target = _same_place_b(v, v.video.pane.current_global_time())
        assert abs(b.current_global_time() - target) < 0.002
        assert "from the start line" not in _tip_head(v) and _tip_head(v).startswith("Paused")
    finally:
        _close(win)
    print("ok: a whole-lap compare's pause shows the same place too")


# ------------------------------------------------------------------ L: the pair loops
# (cool/loop-a-corner-in-two-panes) In a compare at a pass, L loops BOTH panes: each plays its
# own clip in real time and parks at its own end; once both have parked, both go back to their
# own clip starts and play, in the same tick. The same pair repeats (not a reel, refused §31).

def _start_ms(pane, start):
    """The millisecond the pane's player is sent for a seek to `start`: the first at or after it
    (`media_clock.landing_ms`, through the pane's own `_landing`). It was the start truncated, up to
    1 ms before the clip's first instant; this helper mirrored that, and moved with it."""
    index, local = pane._chapters.to_local(pane._clock().to_media(start))
    chapter = pane._chapters.chapters[index]
    return int(pane._landing(start, chapter.offset, local, chapter.duration) * 1000)


def _restarts(pane, start):
    """How many times the pane has been sought to its clip start (as its player saw the seek)."""
    ms = _start_ms(pane, start)
    return sum(1 for m in _seeks(pane) if m == ms)


def test_l_loops_both_panes_three_times_restarting_together_with_no_drift():
    win = _window()
    try:
        v, _tp, cid = _corner_compare(win)
        video, compare = v.video, v.compare
        a, b = video.pane, video.secondary
        (s_a, e_a), (s_b, e_b) = compare.pass_clips()
        assert video.loop_btn.isVisible() and video.slow_btn.isVisible(), "the pass's toggles"
        win.toggle_pass_loop()                         # L, paused at the entries: plays on
        assert compare.pair_looping() and video.loop_btn.isChecked()
        assert a.is_playing() and b.is_playing()
        before = (_restarts(a, s_a), _restarts(b, s_b))
        seen = []
        for _frame in range(int(30 / FRAME_S)):        # 30 s of play: three laps of the loop
            for pane in (a, b):
                if pane.is_playing():
                    _report(pane, pane.current_global_time() + FRAME_S)
            counts = (_restarts(a, s_a) - before[0], _restarts(b, s_b) - before[1])
            v.tick()
            after = (_restarts(a, s_a) - before[0], _restarts(b, s_b) - before[1])
            if after != counts:
                # both restarted inside this one tick, never one without the other
                assert after[0] == after[1] == counts[0] + 1 == counts[1] + 1, (counts, after)
                # the seek's ms, at or after each clip's first instant: inside the pass
                assert 0.0 <= a.current_global_time() - s_a < 0.002, a.current_global_time() - s_a
                assert 0.0 <= b.current_global_time() - s_b < 0.002, b.current_global_time() - s_b
                assert a.is_playing() and b.is_playing()
                seen.append(after[0])
            assert compare.pass_anchor() == f"C{cid}", "the anchor held throughout"
            if len(seen) == 3:
                break
        assert seen == [1, 2, 3], seen
        # no drift: every restart sought exactly the same two clip starts, nothing in between
        for pane, start in ((a, s_a), (b, s_b)):
            ms = _start_ms(pane, start)
            assert _seeks(pane)[-1] == ms, (_seeks(pane)[-3:], ms)
        win.toggle_pass_loop()                         # L again: off, the pair plays out
        assert not compare.pair_looping() and not video.loop_btn.isChecked()
        _play_on(v, int(12 / FRAME_S))
        v.tick()
        assert not a.is_playing() and not b.is_playing(), "parked, not restarted"
        assert _restarts(a, s_a) - before[0] == 3
    finally:
        _close(win)
    print(f"ok: L loops C{cid} in both panes, three restarts together, no drift")


def test_esc_stops_the_loop_then_leaves_and_a_lap_pick_ends_it():
    win = _window()
    try:
        v, _tp, _cid = _corner_compare(win)
        compare, video = v.compare, v.video
        video.loop_btn.click()                         # the toggle, as L
        assert compare.pair_looping() and video.loop_btn.isChecked()
        assert win._escape_out() and not compare.pair_looping() and v._comparing()
        assert not video.loop_btn.isChecked()
        assert win._escape_out() and not v._comparing(), "the second Esc leaves the compare"
        assert not video.loop_btn.isVisible() and not video.slow_btn.isVisible()
        v, tp, _cid = _corner_compare(win)
        win.toggle_pass_loop()
        assert v.compare.pair_looping()
        other = next(i for i in win.session.valid_lap_ids()
                     if i not in (tp.lap_id, tp.best_lap_id))
        v._on_laps_selected([other])
        assert not v.compare.pair_looping() and not v._comparing()
        assert not video.loop_btn.isVisible()
    finally:
        _close(win)
    print("ok: Esc stops the pair loop, a second Esc leaves; a lap pick ends it")


def test_a_whole_lap_compare_still_refuses_l_and_says_why():
    from studio.app import LOOP_OFF_IN_COMPARE
    win = _window()
    try:
        v = win.view
        win.toggle_compare()
        assert v._comparing() and not v.video.loop_btn.isVisible()
        win.toggle_pass_loop()
        assert not v.compare.pair_looping()
        assert win.statusBar().currentMessage() == LOOP_OFF_IN_COMPARE
    finally:
        _close(win)
    print("ok: a whole-lap compare refuses L, and says why")


# ------------------------------------------------------------------ Space: one transport for the pair
# (review of cool/loop-a-corner-in-two-panes) In a clip-bounded compare Space drives the PAIR: either
# pane playing → both pause; both paused → both resume, but a pane parked at its own clip end stays
# there until the other arrives; both parked → the pair replays from its clip starts (loop or not).
# The loop restarts whenever both are parked, and a user's pause is never mistaken for the park.

def _until(v, cond, frames):
    """Play frame by frame (each playing pane one 30 Hz frame, then a tick) until `cond()`."""
    for _ in range(frames):
        if cond():
            return True
        for pane in (v.video.pane, v.video.secondary):
            if pane.is_playing():
                _report(pane, pane.current_global_time() + FRAME_S)
        v.tick()
    return cond()


def _typical(win):
    v = win.view
    assert v.compare_pass_with_typical(6, 1), "the demo's lap 7 through C1 has a typical pass"
    v.tick()
    return v, v.compare.pass_clips()


def test_space_while_one_pane_is_parked_never_plays_it_past_its_end_and_the_loop_comes_round():
    """The review's repro: L, pane A parks while pane B plays on, Space, five frames, Space."""
    win = _window()
    try:
        v, ((s_a, e_a), (s_b, e_b)) = _typical(win)
        a, b = v.video.pane, v.video.secondary
        win.toggle_pass_loop()
        assert v.compare.pair_looping()
        assert _until(v, lambda: not a.is_playing() and b.is_playing(), int(12 / FRAME_S)), \
            "pane A must park first on this pair"
        win.toggle_playback()                      # B playing: Space pauses BOTH
        v.tick()
        assert not a.is_playing() and not b.is_playing()
        _play_on(v, 5)
        win.toggle_playback()                      # both paused: resume, A stays parked
        v.tick()
        assert not a.is_playing() and b.is_playing(), "A parked at its end is not resumed"
        assert a.current_global_time() <= e_a + FRAME_S + 0.01, (a.current_global_time(), e_a)
        before = _restarts(a, s_a)
        assert _until(v, lambda: _restarts(a, s_a) > before, int(12 / FRAME_S)), \
            "B parked too: the loop must come round"
        assert abs(a.current_global_time() - s_a) < 0.002
        assert abs(b.current_global_time() - s_b) < 0.002
        assert a.is_playing() and b.is_playing() and v.compare.pair_looping()
        assert v.video.loop_btn.isChecked() and v.compare.pass_anchor() is not None
    finally:
        _close(win)
    print("ok: Space is one transport for the pair; the loop comes round")


def test_space_on_a_parked_pair_replays_the_corner_and_never_plays_out_of_it():
    win = _window()
    try:
        v, ((s_a, _e_a), (s_b, _e_b)) = _corner_compare(win)[0], v_clips(win)
        a, b = v.video.pane, v.video.secondary
        win.toggle_playback()
        _play_on(v, int(12 / FRAME_S))
        v.tick()
        v.tick()                                   # parked, and the pause's seek done
        assert not a.is_playing() and not b.is_playing() and not v.compare.pair_looping()
        win.toggle_playback()                      # Space on the parked pair: the corner again
        v.tick()
        assert abs(a.current_global_time() - s_a) < 0.002, (a.current_global_time(), s_a)
        assert abs(b.current_global_time() - s_b) < 0.002, (b.current_global_time(), s_b)
        assert a.is_playing() and b.is_playing() and v.compare.pass_anchor() is not None
        assert "replays" in v.video.play_btn.toolTip(), v.video.play_btn.toolTip()
    finally:
        _close(win)
    print("ok: Space on a parked pair replays the corner")


def v_clips(win):
    return win.view.compare.pass_clips()


def test_a_space_pause_just_before_the_ends_pauses_and_does_not_restart_the_loop():
    win = _window()
    try:
        v, ((s_a, e_a), (s_b, e_b)) = _typical(win)
        a, b = v.video.pane, v.video.secondary
        win.toggle_pass_loop()
        _play_on(v, 10)                            # playing, both clip ends armed
        _report(a, e_a - 0.03)                     # both 30 ms short of their ends
        _report(b, e_b - 0.03)
        v.tick()
        assert a.is_playing() and b.is_playing()
        before = (_restarts(a, s_a), _restarts(b, s_b))
        win.toggle_playback()                      # his pause, 45 ms from the end
        for _ in range(5):
            v.tick()
        assert not a.is_playing() and not b.is_playing(), "Space paused"
        assert (_restarts(a, s_a), _restarts(b, s_b)) == before, "his pause is not the park"
    finally:
        _close(win)
    print("ok: a pause just before the ends pauses, the loop waits")


def test_one_late_pane_a_report_after_the_pause_is_corrected_once():
    win = _window()
    try:
        v, _tp, _cid = _corner_compare(win)
        a, b = v.video.pane, v.video.secondary
        win.toggle_playback()
        _play_on(v, 25)
        win.toggle_playback()
        v.tick()
        v.tick()                                   # the pause's one seek
        n = len(_seeks(b))
        _report(a, a.current_global_time() + FRAME_S)   # a late report from pane A's decoder
        v.tick()
        assert len(_seeks(b)) == n + 1, "one correction"
        target = _same_place_b(v, a.current_global_time())
        assert abs(b.current_global_time() - target) < 0.002, (b.current_global_time(), target)
        _report(a, a.current_global_time() + FRAME_S)   # and another: no second correction
        v.tick()
        v.tick()
        assert len(_seeks(b)) == n + 1, _seeks(b)[n:]
    finally:
        _close(win)
    print("ok: one late pane-A report is corrected once, never twice")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} COMPARE PASS-CLIP TESTS PASSED")
