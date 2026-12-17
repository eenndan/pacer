"""Real-widget regression tests for the cross-recording compare + layout fixes (f7 phase B).

The PR-#80 tests drove a FAKE VideoView (a recorder that only captured the args to set_compare),
so they never exercised the real VideoView -> PlayerPane -> QMediaPlayer playback and missed three
real-GUI bugs:

  1. enter_cross's set_compare flips the compare TOGGLE button checked, which (signal still live)
     re-entered the app's on_toggled -> same-recording enter() -> set_compare with a pane B spec
     whose source is None, REBUILDING pane B on the PRIMARY recording's source. Pane B then played
     the wrong (original) footage. Fixed by syncing the toggle WITHOUT emitting (_sync_compare_btn).
  2. The compare panes came up unequal and the splitter handle wouldn't drag. Fixed with an
     entry-time 50/50 split from the splitter's real width + a draggable handle (width / no-collapse
     / opaque resize / per-cell size policy / a video-surface inset).
  3. The pane-B lap-start seek could be dropped by an async-load race on a freshly-created secondary
     (a leftover chapter-0 load satisfying the pending cross-chapter seek). Fixed by gating the
     deferred-seek apply on the genuinely-loaded source FILE (PlayerPane._source_is_chapter).

These tests use the REAL VideoView / PlayerPane with PACER_NO_MEDIA=1 (the production widget tree,
an inert media triplet) where a real decoder isn't needed, plus a real-media FOOTAGE_CHECK on two
real recordings (`PACER_GOLDEN_MP4` + `PACER_GOLDEN_REF_MP4`) that proves pane B's actual
QMediaPlayer source is the reference file at the reference lap's S/F. That one is its own CTest
registration, reported SKIPPED without its recordings (tests/_footage.py).
Run: python tests/test_video_view_compare.py
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
# ...and this directory, so the D3 mode/tab-chain test can borrow test_central_view_realqt's
# `_real_central_view` builder rather than growing a second copy of it.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

# Build the panes with the inert media triplet (no decoder/audio device) but the FULL production
# widget tree + signal wiring — set BEFORE importing the studio widgets (read once at construction).
os.environ["PACER_NO_MEDIA"] = "1"
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from PySide6.QtWidgets import QApplication  # noqa: E402

_APP = QApplication.instance() or QApplication([])

import _footage  # noqa: E402
from PySide6.QtCore import Qt  # noqa: E402

from studio import chapters, compare_layout, theme  # noqa: E402
from studio.player_pane import PlayerPane  # noqa: E402
from studio.timeline import LAP_END_INSIDE_S  # noqa: E402
from studio.video_view import PaneSpec, VideoView, _MarksBand, _QualityStrip  # noqa: E402

# ------------------------------------------------------------------ every test gives back its views
# A test here builds a parentless VideoView / PlayerPane (or a CentralView, or a window) and used to
# drop it at its end. Nothing deleted it: Python's cycle collector did, whenever a later allocation
# tripped it, and the collector EMPTIES a wrapper's __dict__ before its C++ tree is torn down. The
# teardown then sends its events to the pane's `video` child, the pane's emptied event filter reads
# `self.video`, and "'PlayerPane' object has no attribute 'video'" is printed from whatever test
# happens to be running — in this file, or in the next file of a pytest process (W52 study). The
# app never meets this (Qt deletes its panes with their parent), so the fix is here, not a guard in
# `PlayerPane.eventFilter` that would hide the next real fault. Each test is wrapped: at its end,
# every top-level it built goes the way the app takes its own — disposed, closed, then deleted while
# its Python side is intact — and `teardown_module` fails the file if one is still alive.
# `_ALIVE`, which kept the strip tests' views to the end of the RUN for the same traceback, is now
# `_HELD`, kept to the end of the TEST: a sweep that rebinds `view` drops the last one mid-test,
# and a collection there is the same fault. The end of the run was only a later collection.
_ROOTS = ("VideoView", "PlayerPane", "CentralView", "StudioWindow")
_OVERLAYS = ("GMeterOverlay", "LiveReadout")
_HELD: list = []


def _release_new_top_levels(before) -> None:
    """Dispose, close and delete every top-level widget that is not in `before`; spin the deletes."""
    from shiboken6 import Shiboken
    # The turn the app's loop runs between a gesture and a reload, first: a compare entry or flip
    # queues a 0 ms `_equalize_panes` / `_resplit` on a bound method, which no deletion cancels,
    # and run after the delete below it reads a splitter that is gone (16 tracebacks, measured).
    for _ in range(2):
        _APP.processEvents()
    new = [w for w in QApplication.topLevelWidgets()
           if Shiboken.isValid(w) and all(w is not b for b in before)]
    roots = [w for w in new if type(w).__name__ in _ROOTS]
    # What the app does to a view it drops: CentralView.dispose (stop_all inside) for a view,
    # stop_all for a bare VideoView, dispose for a bare pane. A window's closeEvent does its own.
    release = {"CentralView": "dispose", "VideoView": "stop_all", "PlayerPane": "dispose"}
    for w in roots:
        name = release.get(type(w).__name__)
        if name is not None and Shiboken.isValid(w):
            getattr(w, name)()
    for w in new:
        if Shiboken.isValid(w):
            w.close()
    for w in roots:
        if Shiboken.isValid(w):
            Shiboken.delete(w)          # the C++ tree goes NOW, its Python side still whole
    _flush_deletes()                    # the overlays dispose() handed to deleteLater


def _flush_deletes():
    """Run the posted deletes (`deleteLater`) a loop outside `exec()` never runs — and NO
    `gc.collect()`: a collection would delete a view some test forgot to release, by the very path
    this file stops using, and hide it from `teardown_module`."""
    from PySide6.QtCore import QCoreApplication, QEvent
    for _ in range(3):
        _APP.processEvents()
        QCoreApplication.sendPostedEvents(None, QEvent.DeferredDelete)


def _releases_what_it_builds(test):
    """Run `test`, then release every top-level it left alive (`_release_new_top_levels`)."""
    import functools

    @functools.wraps(test)
    def run():
        before = list(QApplication.topLevelWidgets())
        try:
            return test()
        finally:
            _release_new_top_levels(before)
            _HELD.clear()
    return run


def _built_alive() -> list:
    """The views, panes, windows and pane overlays alive now, and every top-level on screen."""
    from shiboken6 import Shiboken
    kinds = _ROOTS + _OVERLAYS
    built = [o for o in Shiboken.getAllValidWrappers() if type(o).__name__ in kinds]
    shown = [w for w in QApplication.topLevelWidgets()
             if Shiboken.isValid(w) and w.isVisible() and all(w is not o for o in built)]
    return built + shown


_ALIVE_BEFORE: list = []     # what an earlier file left alive (not this file's business)


def setup_module(_module=None):
    _ALIVE_BEFORE[:] = _built_alive()


def teardown_module(_module=None):
    """Nothing this file built or showed is alive at its end: every test gave back what it made
    (`_releases_what_it_builds`). pytest runs it after the file, `_run_all` at its end.

    Two halves, because the runtime one alone can miss: a view a test forgot can be collected by
    a later automatic collection before this runs, which is the fault itself. So every test must
    also BE wrapped — a new one added without the decorator fails here by name."""
    unwrapped = sorted(name for name, fn in globals().items()
                       if name.startswith("test_") and callable(fn)
                       and getattr(fn, "__wrapped__", None) is None)
    assert not unwrapped, f"not wrapped in @_releases_what_it_builds: {unwrapped}"
    _flush_deletes()
    left = [o for o in _built_alive() if all(o is not b for b in _ALIVE_BEFORE)]
    assert not left, f"left alive by this file: {sorted(type(o).__name__ for o in left)}"


def _spec(lap_id, window, caption, choices, *, source=None, choice_labels=None):
    """F8b helper: build a PaneSpec for one compare pane (was a slab of per-side positional args to
    set_compare). source=None reuses the primary recording; an explicit source is a cross-recording
    pane B."""
    return PaneSpec(lap_id, window, caption, source=source,
                    choices=list(choices), choice_labels=choice_labels)


def _cmap(stem: str, n: int = 3, dur: float = 1700.0) -> chapters.ChapterMap:
    """A synthetic n-chapter ChapterMap whose files carry a distinguishing `stem` so a test can tell
    the PRIMARY source from the REFERENCE source by filename."""
    paths = [f"/tmp/{stem}_ch{i}.MP4" for i in range(n)]
    return chapters.ChapterMap(paths, [dur] * n)


# --------------------------------------------------------------- Issue 1 (re-entrancy)
@_releases_what_it_builds
def test_enter_cross_keeps_pane_b_on_reference_source():
    """The Issue-1 bug, reproduced at the VideoView level: with compareToggled wired to a handler
    (as the app wires it to compare.on_toggled), entering cross compare via set_compare(pane_b_source
    = a DIFFERENT recording's ChapterMap) must leave pane B opened on THAT reference source — the
    button-sync must NOT re-enter the handler and rebuild pane B on the primary source."""
    primary = _cmap("PRIMARY")
    reference = _cmap("REFERENCE")
    view = VideoView(primary)

    # Mimic the app: a USER toggle / a same-recording enter rebuilds pane B on the PRIMARY source.
    # If the programmatic button-sync inside set_compare re-emits, THIS fires and clobbers pane B.
    reentries = []

    def on_toggled(on):
        reentries.append(on)
        if on:  # same-recording -> pane B reuses the PRIMARY source (spec source None)
            view.set_compare(_spec(0, (0.0, 10.0), "A", [0]),
                             _spec(0, (0.0, 10.0), "B", [0]))

    view.compareToggled.connect(on_toggled)

    # Enter the CROSS-recording compare: pane B's spec carries the reference ChapterMap source.
    view.set_compare(_spec(0, (0.0, 10.0), "A", [0]),
                     _spec(0, (1000.0, 1010.0), "ref B", [0],
                           source=reference, choice_labels=["ref B"]))

    assert view.secondary is not None
    assert view._secondary_source is reference, (
        f"pane B must be on the REFERENCE source, got {view._secondary_source}")
    assert reentries == [], (
        f"the button-sync must NOT re-enter the toggle handler (got {reentries})")
    # The compare toggle still ends up checked + reads ON (visual sync preserved).
    assert view.compare_btn.isChecked()
    print("test_enter_cross_keeps_pane_b_on_reference_source OK: pane B stayed on reference, "
          "no re-entrant rebuild")


@_releases_what_it_builds
def test_same_recording_compare_still_uses_primary_source():
    """No-regression: a same-recording compare (pane_b_source=None) opens pane B on the PRIMARY
    recording's source, exactly as before. The button-sync change must not disturb this path."""
    primary = _cmap("PRIMARY")
    view = VideoView(primary)
    view.set_compare(_spec(0, (0.0, 10.0), "A", [0, 1]),
                     _spec(1, (20.0, 30.0), "B", [0, 1]))
    assert view.secondary is not None
    assert view._secondary_source is primary, view._secondary_source
    assert view.compare_btn.isChecked()
    print("test_same_recording_compare_still_uses_primary_source OK: pane B on the primary source")


# --------------------------------------------------------------- F8b (PaneSpec round-trip)
@_releases_what_it_builds
def test_panespec_round_trips_onto_each_pane():
    """F8b: each side's PaneSpec lands on the RIGHT pane — lap_window on the pane, caption as the
    cell's tooltip (the strip's role word stays the label), and the picker selecting the spec's
    lap_id with the spec's choices/labels. Proves set_compare(pane_a, pane_b) fans the bundled
    per-side data to the correct cell, and reseed_pane(side, spec) repoints just that side."""
    view = VideoView(_cmap("PRIMARY"))
    view.set_compare(
        _spec(0, (1.0, 9.0), "cap A", [0, 1], choice_labels=["lap 0", "lap 1"]),
        _spec(1, (20.0, 30.0), "cap B", [0, 1], choice_labels=["lap 0", "lap 1"]))
    # Windows: pane A confined the global slider to its window (ms); both panes hold their lap window.
    assert (view.slider.minimum(), view.slider.maximum()) == (1_000, 9_000)
    # Captions surface as the cell-caption TOOLTIP, behind the FULL role word (the label itself
    # drops to "THIS"/"REF" when the strip is too narrow for the long form).
    assert view._cell_a.caption.toolTip() == "THIS LAP — cap A"
    # SAME-RECORDING compare (pane B has no source of its own) says "LAP B", not "REFERENCE" —
    # §5.6: REFERENCE is the word every other surface reserves for ANOTHER RECORDING (the
    # status-bar chip, the Δ guides, the trust card), so wearing it over a second lap of the
    # recording already on screen reads as a load that did not happen.
    assert view._cell_b.caption.toolTip() == "LAP B — cap B", view._cell_b.caption.toolTip()
    assert view._cell_b.caption.text() == "LAP B", view._cell_b.caption.text()
    assert view._cell_a.caption.text() == "THIS LAP"  # role label unchanged by the spec caption
    # Pickers: each cell selected the spec's lap_id from the spec's choices/labels (no repoint emit).
    assert view._cell_a.picker.currentData() == 0 and view._cell_a.picker.count() == 2
    assert view._cell_b.picker.currentData() == 1 and view._cell_b.picker.count() == 2
    assert view._cell_b.picker.currentText() == "lap 1"
    # reseed_pane(side, spec): repoint pane A to lap 1 — its picker + window follow, B untouched.
    view.reseed_pane(0, _spec(1, (3.0, 8.0), "cap A2", [0, 1], choice_labels=["lap 0", "lap 1"]))
    assert view._cell_a.picker.currentData() == 1
    assert view._cell_a.caption.toolTip() == "THIS LAP — cap A2"
    assert (view.slider.minimum(), view.slider.maximum()) == (3_000, 8_000)
    assert view._cell_b.picker.currentData() == 1, "the other pane must be untouched by the repoint"
    print("test_panespec_round_trips_onto_each_pane OK")


# --------------------------------------------------------------- Issue 2 (splitter)
@_releases_what_it_builds
def test_compare_splitter_equal_and_draggable():
    """Issue 2: the two compare panes are EQUAL on entry and the handle is draggable. After
    set_compare the splitter is configured for a real drag (visible handle, no collapse, opaque
    resize), comes up ~50/50, and moveSplitter actually changes sizes() + resizes both cells."""
    view = VideoView(_cmap("PRIMARY"))
    view.resize(800, 400)
    view.show()
    view.set_compare(_spec(0, (0.0, 10.0), "A", [0, 1]),
                     _spec(1, (20.0, 30.0), "B", [0, 1]))
    _APP.processEvents()
    sp = view._splitter
    assert sp is not None
    # Draggable handle: a visible width, panes can't collapse over it, live (opaque) resize.
    assert sp.handleWidth() >= 6, sp.handleWidth()
    assert sp.childrenCollapsible() is False
    assert sp.opaqueResize() is True
    # Equal on entry (within a couple px of half — the handle eats a little width).
    sizes = sp.sizes()
    assert len(sizes) == 2 and abs(sizes[0] - sizes[1]) <= 4, sizes
    # A handle drag changes the split AND resizes both cells.
    total = sum(sizes)
    sp.moveSplitter(int(total * 0.30), 1)
    _APP.processEvents()
    moved = sp.sizes()
    assert moved != sizes, (sizes, moved)
    assert view._cell_a.width() < view._cell_b.width(), (view._cell_a.width(), view._cell_b.width())
    print(f"test_compare_splitter_equal_and_draggable OK: entry {sizes} -> drag {moved}")


@_releases_what_it_builds
def test_sw3_01_no_handle_position_can_empty_a_pane():
    """SW3-01: a real handle drag must never leave a pane at 0 px.

    `setChildrenCollapsible(False)` does not carry that on its own here. It refuses to collapse a
    child below its MINIMUM SIZE, and the cells are `QSizePolicy.Ignored` — deliberately, so the
    native QVideoWidget's aspect hint cannot pin the split — which `qSmartMinSize` reads as "no
    width opinion" and answers 0. Measured through the real window before the fix: one drag took
    [253, 254] to [507, 0], and no resize, maximize, restore or repoint brought it back.

    Swept at 1 px over EVERY handle position (and past both ends), not sampled: the failure was a
    single position, and a one-position test is what let it ship."""
    view = VideoView(_cmap("PRIMARY"))
    view.resize(800, 400)
    view.show()
    view.set_compare(_spec(0, (0.0, 10.0), "A", [0, 1]),
                     _spec(1, (20.0, 30.0), "B", [0, 1]))
    _APP.processEvents()
    sp = view._splitter
    floor = min(view._cell_a.floor_width(), view._cell_b.floor_width())
    assert floor > 0, "a cell with no floor_width has no floor to enforce"

    narrowest, worst_pos = 10 ** 9, None
    for pos in range(-40, sp.width() + 40):
        sp.moveSplitter(pos, 1)
        _APP.processEvents()
        s = sp.sizes()
        assert len(s) == 2, s
        if min(s) < narrowest:
            narrowest, worst_pos = min(s), pos
    assert narrowest > 0, (
        f"a handle position empties a compare pane: sizes hit {narrowest} px at pos {worst_pos}")
    assert narrowest >= floor, (
        f"a pane was dragged to {narrowest} px, under the {floor} px at which its identity bar "
        f"stops naming it (pos {worst_pos})")
    print(f"test_sw3_01_no_handle_position_can_empty_a_pane OK: narrowest pane over "
          f"{sp.width() + 80} handle positions = {narrowest} px (floor {floor})")


@_releases_what_it_builds
def test_sw3_01_the_floor_costs_the_panel_no_minimum_width():
    """...and it is a CLAMP, not a `setMinimumWidth` on the cells, because a minimum propagates:
    pinning the cells at their own hint raised the video panel's minimum width from 312 to 406 and
    the central widget's from 873 to 967. Entering compare must not make the window less
    resizable than it was with one video in the panel."""
    view = VideoView(_cmap("PRIMARY"))
    view.resize(800, 400)
    view.show()
    _APP.processEvents()
    single = view.minimumSizeHint().width()
    view.set_compare(_spec(0, (0.0, 10.0), "A", [0, 1]),
                     _spec(1, (20.0, 30.0), "B", [0, 1]))
    _APP.processEvents()
    view._splitter.moveSplitter(0, 1)      # sit on the clamp
    _APP.processEvents()
    comparing = view.minimumSizeHint().width()
    assert comparing <= single, (
        f"entering compare raised the video panel's minimum width from {single} to {comparing} px")
    for cell in (view._cell_a, view._cell_b):
        assert cell.minimumWidth() == 0, (
            "the pane floor leaked into the cell's minimumWidth, which propagates up the layout")
    print(f"test_sw3_01_the_floor_costs_the_panel_no_minimum_width OK: "
          f"minimum {single} px single, {comparing} px comparing")


@_releases_what_it_builds
def test_sw3_03_an_even_split_stays_even_across_a_resize():
    """SW3-03: two panes that are 50/50 stay 50/50 when the stage resizes.

    `_equalize_panes` ran only on ENTRY, so afterwards Qt redistributed the width delta by its own
    rules: swept at 1 px from 900 to 1500 px of stage width, some widths left the panes 2 px apart
    rather than the 1 px that is unavoidable arithmetic (two integers cannot sum to an odd number
    and be equal). Swept, not sampled, for the reason above.

    The second half of the contract matters as much: a DELIBERATE split must survive. Re-imposing
    50/50 on every resize would throw the user's own drag away, which is worse than the pixel."""
    view = VideoView(_cmap("PRIMARY"))
    view.resize(900, 420)
    view.show()
    view.set_compare(_spec(0, (0.0, 10.0), "A", [0, 1]),
                     _spec(1, (20.0, 30.0), "B", [0, 1]))
    _APP.processEvents()
    sp = view._splitter

    worst, worst_w = 0, None
    for w in range(900, 1501):
        view.resize(w, 420)
        _APP.processEvents()
        s = sp.sizes()
        if len(s) == 2 and abs(s[0] - s[1]) > worst:
            worst, worst_w = abs(s[0] - s[1]), w
    assert worst <= 1, (
        f"an even split drifted to {worst} px apart at stage width {worst_w}; only the odd pixel "
        f"is arithmetic")

    # ...and a deliberate 30/70 drag survives every later resize.
    view.resize(1440, 420)
    _APP.processEvents()
    total = sum(sp.sizes())
    sp.setSizes([int(total * 0.3), total - int(total * 0.3)])
    _APP.processEvents()
    for w in (1000, 1200, 1500, 1440):
        view.resize(w, 420)
        _APP.processEvents()
        a, b = sp.sizes()
        ratio = a / max(a + b, 1)
        assert 0.26 <= ratio <= 0.34, (
            f"a deliberate 30/70 split was reset to {ratio:.3f} by a resize to {w} px")
    print(f"test_sw3_03_an_even_split_stays_even_across_a_resize OK: worst drift {worst} px over "
          f"601 stage widths; a 30/70 drag holds at {ratio:.3f}")


# --------------------------------------------------------------- Issue 3 (deferred-seek gate)
class _GatePlayer:
    """A QMediaPlayer stand-in that records setSource + setPosition and lets a test report a
    `source()` URL, so PlayerPane._source_is_chapter can be exercised: the deferred cross-chapter
    seek must apply ONLY when the genuinely-loaded source is the pending chapter's file."""
    def __init__(self):
        from PySide6.QtCore import QUrl
        from PySide6.QtMultimedia import QMediaPlayer
        self._QUrl = QUrl
        self._status = QMediaPlayer.MediaStatus.LoadedMedia
        self.playing = False
        self.positions = []
        self._source = QUrl()

    def playbackState(self):
        from PySide6.QtMultimedia import QMediaPlayer
        return (QMediaPlayer.PlaybackState.PlayingState if self.playing
                else QMediaPlayer.PlaybackState.PausedState)

    def play(self):
        self.playing = True

    def pause(self):
        self.playing = False

    def setPosition(self, ms):
        self.positions.append(ms)

    # Part of the surface PlayerPane drives: `_apply_pending` re-applies the playback rate on every
    # genuine load, because a source switch does not carry it (feat/playback-rate).
    def setPlaybackRate(self, rate):
        self.rate = float(rate)

    def playbackRate(self):
        return getattr(self, "rate", 1.0)

    def setSource(self, url):
        self._source = url

    def source(self):
        return self._source

    def set_loaded_file(self, path):
        self._source = self._QUrl.fromLocalFile(os.path.abspath(path))

    def mediaStatus(self):
        return self._status

    def hasAudio(self):
        # Read by the pane at every genuine load (`PlayerPane.has_sound`): no sound track.
        return False

    def hasVideo(self):
        # Read by the pane at every genuine load (`PlayerPane._follow_video_track`): a picture.
        return True


@_releases_what_it_builds
def test_deferred_seek_waits_for_the_right_chapter_file():
    """Issue 3 (the async-seek race): a freshly-created secondary's initial chapter-0 load can land
    its LoadedMedia while a cross-chapter seek to a LATER chapter is already pending (and
    _current_chapter is the target). The OLD index-only gate would apply the seek against the
    chapter-0 file (wrong footage / wrong time). The file-matched gate ignores the chapter-0 load
    and applies the seek only once the TARGET chapter's file is genuinely loaded."""
    from PySide6.QtMultimedia import QMediaPlayer
    cmap = _cmap("REFERENCE", n=3, dur=1700.0)
    pane = PlayerPane(cmap)
    player = _GatePlayer()
    pane.player = player
    # A cross-chapter seek to chapter 1 (~local 200 s) is now pending; _current_chapter is 1.
    pane._current_chapter = 1
    pane._pending = (1, 200.0, False)
    pane._switching = False  # gate already opened (a LoadingMedia consumed it)

    # The chapter-0 file is what is actually loaded at this instant (the leftover initial load).
    player.set_loaded_file(cmap.chapters[0].path)
    pane._on_media_status(QMediaPlayer.MediaStatus.LoadedMedia)
    assert pane._pending == (1, 200.0, False), "seek must NOT apply against the chapter-0 file"
    assert player.positions == [], player.positions

    # Now the genuine TARGET (chapter 1) file is loaded — the seek applies exactly once.
    player.set_loaded_file(cmap.chapters[1].path)
    pane._on_media_status(QMediaPlayer.MediaStatus.LoadedMedia)
    assert pane._pending is None, "seek must apply once the target chapter's file is loaded"
    assert player.positions == [200000], player.positions  # 200.0 s -> ms
    print("test_deferred_seek_waits_for_the_right_chapter_file OK: gate matched the loaded file")


@_releases_what_it_builds
def test_source_is_chapter_headless_null_player_is_true():
    """The file-match gate must stay byte-identical on the PACER_NO_MEDIA headless path: the inert
    null player has no source(), so _source_is_chapter reports True (the deferred seek there is
    synchronous + raceless) and the legacy apply path is unchanged."""
    pane = PlayerPane(_cmap("REFERENCE"))  # built with the null player under PACER_NO_MEDIA=1
    assert pane._source_is_chapter(0) is True
    assert pane._source_is_chapter(2) is True
    print("test_source_is_chapter_headless_null_player_is_true OK")


# --------------------------------------------------------------- D6 (slider range vs real video)
@_releases_what_it_builds
def test_d6_slider_range_uses_real_video_when_longer_than_gpmf():
    """D6: the slider RANGE was sized off the GPMF metadata-track total (pane.total_duration) and
    DISCARDED the real QMediaPlayer duration whenever that total was > 0. On GoPro files where the
    telemetry track ends BEFORE the video track, the handle pinned early. Now _on_duration records
    the observed video duration and ranges the slider to the LARGER of the GPMF total and the
    observed video total — so the handle spans the whole playable video."""
    cmap = chapters.ChapterMap(["/tmp/SHORT_GPMF.MP4"], [60.0])  # GPMF says 60 s
    view = VideoView(cmap)
    assert view.pane.total_duration == 60.0
    # The real video track is LONGER (62.5 s) than the telemetry track — QMediaPlayer reports it.
    view._on_duration(62_500)
    assert view.slider.maximum() == 62_500, view.slider.maximum()
    print(f"test_d6_slider_range_uses_real_video_when_longer_than_gpmf OK: max={view.slider.maximum()} ms")


@_releases_what_it_builds
def test_d6_slider_range_keeps_gpmf_when_video_shorter():
    """D6 no-regression: when the telemetry track is LONGER than the video track, the GPMF total
    wins (max of the two), so the readout/range that already matched the telemetry clock is
    unchanged — the fix only ever WIDENS to cover the real video, never shrinks below the GPMF total."""
    cmap = chapters.ChapterMap(["/tmp/LONG_GPMF.MP4"], [90.0])  # GPMF says 90 s
    view = VideoView(cmap)
    view._on_duration(88_000)  # video track only 88 s
    assert view.slider.maximum() == 90_000, view.slider.maximum()
    print(f"test_d6_slider_range_keeps_gpmf_when_video_shorter OK: max={view.slider.maximum()} ms")


@_releases_what_it_builds
def test_d6_chaptered_sums_observed_with_gpmf_fallback():
    """D6 chaptered case: the observed video total sums each chapter's REAL video duration where
    QMediaPlayer has reported it, falling back to the chapter's GPMF duration for any not yet loaded.
    With 3 chapters (GPMF 100 s each = 300 s total) and chapter 0's video observed at 105 s, the
    observed total is 105 + 100 + 100 = 305 s, which exceeds the 300 s GPMF total -> slider 305 s."""
    cmap = chapters.ChapterMap([f"/tmp/CH_{i}.MP4" for i in range(3)], [100.0, 100.0, 100.0])
    view = VideoView(cmap)
    assert view.pane.total_duration == 300.0
    # Chapter 0 is the loaded source (current_chapter() == 0) — its real video is 105 s.
    assert view.pane.current_chapter() == 0
    view._on_duration(105_000)
    assert view.slider.maximum() == 305_000, view.slider.maximum()
    print(f"test_d6_chaptered_sums_observed_with_gpmf_fallback OK: max={view.slider.maximum()} ms")


@_releases_what_it_builds
def test_d6_compare_mode_does_not_widen_lap_window():
    """D6 guard: in compare mode the slider is confined to lap A's window, so a per-chapter duration
    must NOT widen it. _on_duration early-outs while _lap_window is set, leaving the lap-confined
    range intact."""
    view = VideoView(chapters.ChapterMap(["/tmp/CONF.MP4"], [60.0]))
    view.set_compare(_spec(0, (10.0, 20.0), "A", [0]),
                     _spec(0, (10.0, 20.0), "B", [0]))
    lo, hi = view.slider.minimum(), view.slider.maximum()
    assert (lo, hi) == (10_000, 20_000), (lo, hi)  # confined to lap A's window
    view._on_duration(62_500)  # a real video duration arriving mid-compare must not widen it
    assert (view.slider.minimum(), view.slider.maximum()) == (lo, hi), (
        view.slider.minimum(), view.slider.maximum())
    print("test_d6_compare_mode_does_not_widen_lap_window OK: lap window preserved")


# --------------------------------------------------------------- D1 (slider/arrow fan-out)
@_releases_what_it_builds
def test_d1_slider_move_fans_out_to_pane_b_in_compare():
    """D1: in compare mode VideoView._on_slider_moved (the single path the global slider AND the
    ←/→ arrows route through) seeks pane A then calls the injected fan-out hook with the new global
    time, so the app can distance-lock the SAME move to pane B. Before the fix only pane A moved.
    In single-video mode the hook must NOT fire (no pane B)."""
    view = VideoView(_cmap("PRIMARY"))
    fanned = []
    view.set_compare_seek_fanout(lambda t, dragged=False: fanned.append(t))

    # Single mode first: a slider move must NOT fan out (no secondary pane mounted).
    view._on_slider_moved(5_000)
    assert fanned == [], "fan-out must not fire in single-video mode"

    # Enter compare, then move the slider: the hook fires with the clamped global time.
    view.set_compare(_spec(0, (4.0, 9.0), "A", [0, 1]),
                     _spec(1, (20.0, 30.0), "B", [0, 1]))
    fanned.clear()
    view._on_slider_moved(7_000)  # 7 s, inside lap A's [4,9] window
    assert fanned == [7.0], fanned
    # The slider value is clamped to lap A's window before the fan-out (so pane B gets the clamped t).
    fanned.clear()
    view._on_slider_moved(99_000)  # past lap A's end -> clamps a hair inside 9.0 s (#831, wave 44)
    assert fanned == [9.0 - LAP_END_INSIDE_S], fanned
    print(f"test_d1_slider_move_fans_out_to_pane_b_in_compare OK: fanned {fanned}")


@_releases_what_it_builds
def test_d1_step_routes_through_fanout():
    """D1: the ←/→ arrow step (VideoView.step) routes through the SAME _on_slider_moved path, so it
    fans out to pane B too — the arrows distance-lock the pair exactly like the slider."""
    view = VideoView(_cmap("PRIMARY"))
    fanned = []
    view.set_compare_seek_fanout(lambda t, dragged=False: fanned.append(t))
    view.set_compare(_spec(0, (4.0, 9.0), "A", [0, 1]),
                     _spec(1, (20.0, 30.0), "B", [0, 1]))
    # Park the primary near lap A's start, then step +1 s; the fan-out must fire (clamped to window).
    view.pane.seek(5.0)
    fanned.clear()
    view.step(1.0)
    assert len(fanned) == 1 and 4.0 <= fanned[0] <= 9.0, fanned
    print(f"test_d1_step_routes_through_fanout OK: step fanned {fanned}")


# --------------------------------------------------------------- fullscreen-video (⤢) transport button
@_releases_what_it_builds
def test_fullscreen_button_present_and_emits_video_focus_intent():
    """The transport bar carries a checkable ⤢ button whose CLICK emits videoFocusRequested (the
    pure input intent, like compare_btn), and set_video_focus_visual reflects the on/off state back
    WITHOUT re-emitting (the controller→view reflection, mirroring _set_compare_visual). A double-click
    on the primary video content also emits the same intent."""
    from PySide6.QtCore import QEvent, QPointF, Qt
    from PySide6.QtGui import QMouseEvent

    view = VideoView(_cmap("PRIMARY"))
    assert hasattr(view, "fullscreen_btn"), "the transport bar must carry the ⤢ button"
    assert view.fullscreen_btn.isCheckable()

    intents = []
    view.videoFocusRequested.connect(lambda: intents.append(True))

    # A genuine click emits the intent exactly once.
    view.fullscreen_btn.click()
    assert intents == [True], f"the ⤢ click must emit videoFocusRequested once (got {intents})"

    # The visual-reflection setter must NOT re-emit the intent (no feedback loop).
    intents.clear()
    view.set_video_focus_visual(True)
    assert intents == [], "set_video_focus_visual must not re-emit videoFocusRequested"
    assert view.fullscreen_btn.isChecked() is True
    view.set_video_focus_visual(False)
    assert view.fullscreen_btn.isChecked() is False and intents == []

    # A double-click on the PRIMARY video content emits the same intent (the pane's event filter).
    intents.clear()
    _APP.sendEvent(view.pane.video, QMouseEvent(
        QEvent.MouseButtonDblClick, QPointF(4, 4), Qt.LeftButton, Qt.LeftButton, Qt.NoModifier))
    assert intents == [True], f"a video-content double-click must emit the intent (got {intents})"
    print("test_fullscreen_button_present_and_emits_video_focus_intent OK")


# --------------------------------------------------------------- B25 transport chrome (QA sweep)
# These need the REAL theme: every number below (label padding, the picker's content width, the
# slider handle's box) comes out of the app's own QSS, and Qt's default palette/style gives
# different ones. apply_theme is global and idempotent — the tests above are geometry-agnostic.
def _themed():
    from studio import theme
    theme.register_fonts()
    theme.apply_theme(_APP)


def _settle(n=8):
    for _ in range(n):
        _APP.processEvents()


def _settle_strip(view, n=6, cap=80):
    """Pump until the compare strip's geometry STOPS changing, instead of a fixed turn count.

    The two width sweeps below used `_settle(6)`, a number measured once against an already-warm
    tree. A fixed count is a bet on the machine, and in a full-suite run the bet loses: both sweeps
    have failed at their FIRST swept width (301 / 303) reporting overhangs of 6 px and 185 px —
    and 185 px is not a layout one pass behind, it is the 760 px construction geometry, i.e. the
    resize had not been applied at all. Alone, or in a 36-test slice, the same code passes every
    time; only the full 96-test run is slow enough to lose. So the failure was never about the
    strip's budget, which is what these tests exist to check.

    Pumping to a FIXED POINT is strictly stronger than pumping six times: the assertions are
    unchanged and they now run against geometry that has provably stopped moving. `n` is kept as a
    floor so a tree that settles instantly still gets the turns the original comment describes
    (a `setMinimumWidth` inside a `resizeEvent` posts a LayoutRequest handled on a LATER turn), and
    a layout that genuinely never converges fails loudly here rather than as a confusing overhang.
    """
    def snapshot():
        return [tuple(w.geometry().getRect())
                for cell in (view._cell_a, view._cell_b)
                for w in (cell.caption, cell.picker, cell.speed, cell.badge)]

    previous = None
    for turn in range(cap):
        _APP.processEvents()
        current = snapshot()
        if turn + 1 >= n and current == previous:
            return
        previous = current
    raise AssertionError(
        f"the compare strip's geometry never settled: still moving after {cap} event turns at "
        f"view width {view.width()} px")


# THE STRIP TESTS' VIEW HEIGHT. They are about a pane strip's WIDTH budget in two panes side by
# side, down to 240 px of view; since cool/compare-biggest-picture a tall, narrow view stacks its
# panes (compare_layout.choose), and at 420 px tall every view under ~430 px wide did, so those
# widths stopped testing side-by-side cells at all. At 290 px tall stacking would leave each
# picture under compare_layout.MIN_PICTURE_H, so side by side is the measured orientation at every
# width below, as it is in the app's own window, and `_compare_view` asserts it.
_STRIP_H = 290


def _compare_view(width, labels_a=("lap 42  (1:08.201)  ★",), labels_b=("lap 51  (1:08.384)",)):
    """A shown VideoView in compare mode at `width`, side by side, with realistic picker labels +
    Δ badges."""
    _themed()
    view = VideoView(_cmap("PRIMARY"))
    view.resize(width, _STRIP_H)
    view.show()
    view.set_compare(_spec(0, (0.0, 10.0), "lap 42 · 1:08.201 ★", [0], choice_labels=list(labels_a)),
                     _spec(0, (20.0, 30.0), "lap 51 · 1:08.384", [0], choice_labels=list(labels_b)))
    view.set_pane_badge(0, "Δ -0.19 s", None)
    view.set_pane_badge(1, "Δ +0.19 s", None)
    view.set_pane_speed(0, "48 km/h")
    view.set_pane_speed(1, "56 km/h")
    _settle()
    assert view.compare_orientation() == compare_layout.SIDE_BY_SIDE, (
        width, view.compare_orientation())
    _HELD.append(view)      # a sweep rebinds `view`: the one it drops must wait for the release
    return view


def _overlap(cell):
    """The widest intersection between any two of the strip's three children (0 = they never touch).
    Hidden children are skipped — they paint nothing, and a hidden widget keeps its last geometry."""
    rects = [w.geometry() for w in (cell.caption, cell.picker, cell.speed, cell.badge)
             if w.isVisibleTo(cell)]
    worst = 0
    for i in range(len(rects)):
        for j in range(i + 1, len(rects)):
            inter = rects[i].intersected(rects[j])
            if not inter.isEmpty():
                worst = max(worst, inter.width())
    return worst


@_releases_what_it_builds
def test_the_seam_delta_is_mounted_with_the_two_panes_and_only_with_them():
    """cool/compare-live-delta. The live Δ sits on the seam UNDER both panes, centred on the stage
    (and so on the splitter handle while the split is even), in the hero's type — at the narrow
    default width and maximised — and leaves with the second pane. Its colour is painted, so a
    per-tick Δ costs one guarded setText and no QSS re-parse."""
    for width in (520, 1400):
        view = _compare_view(width)
        seam = view.seam
        assert seam.isVisible() and view._stage_lay.indexOf(seam) != -1, width
        view.set_seam_pair("lap 43 vs lap 52", "tip")
        view.set_seam_delta("Δ +0.19 s ▼", theme.behind_colour())
        _settle()
        assert seam.value.text() == "Δ +0.19 s ▼" and seam.value.colour() == theme.behind_colour()
        assert seam.value.font().pointSize() == theme.mono_font(theme.HERO).pointSize()
        assert seam.y() >= view._splitter.geometry().bottom(), (seam.y(), view._splitter.geometry())
        # Centred: the caption + value block sits within a few px of the stage's centre line.
        block = seam.caption.geometry().united(seam.value.geometry())
        assert abs(block.center().x() - seam.width() / 2) <= 4, (width, block, seam.width())
        assert block.left() >= 0 and block.right() <= seam.width(), (width, block)
        assert seam.value.sizeHint().width() <= seam.value.width(), "the Δ is never clipped"
        view.set_seam_shown(False)
        assert not seam.isVisible() and view._stage_lay.indexOf(seam) != -1
        view.set_seam_shown(True)
        assert seam.isVisible()
        view.exit_compare()
        _settle()
        assert not seam.isVisible() and view._stage_lay.indexOf(seam) == -1, width
    print("test_the_seam_delta_is_mounted_with_the_two_panes_and_only_with_them OK")


@_releases_what_it_builds
def test_l8_01_compare_strip_never_overlaps_and_keeps_the_lap_time():
    """L8-01: at the app's own default size the compare strip's three children demanded 316 px in a
    243 px box, and QHBoxLayout resolved the shortfall by painting the Δ badge 67 px ON TOP of the
    lap picker — with no tooltip, so the covered lap time was unrecoverable. The strip budgets its
    width: no two children may overlap at ANY width, and the picker always gets at least the width
    its own content needs, so the lap TIME is never the thing that yields.

    SWEPT AT 1 px, not sampled, because a one-size test is exactly what let a one-pixel elision
    bug through in an earlier wave: the strip changes form somewhere in this range and the pixel it
    changes at is the one worth checking. ONE view, resized — a VideoView per pixel is 460 decode
    stacks and ~10 minutes of CI."""
    view = _compare_view(760)
    for width in range(300, 761, 1):
        view.resize(width, _STRIP_H)
        # Pump to a FIXED POINT, not a fixed count: setMinimumWidth inside a resizeEvent posts a
        # LayoutRequest processed on a LATER turn, so a short settle reads the PREVIOUS width's
        # geometry and reports an overhang that never paints. See _settle_strip.
        _settle_strip(view)
        assert view.compare_orientation() == compare_layout.SIDE_BY_SIDE, width
        for side, cell in ((0, view._cell_a), (1, view._cell_b)):
            assert _overlap(cell) == 0, (
                f"side {side} at view width {width}: the strip's children overlap by "
                f"{_overlap(cell)} px (cell {cell.width()} px)")
            # Nothing may paint outside its own PANE either — the cross-recording defect, where a
            # 260 px constant floor on the picker put 21 px of combo past a 254 px cell.
            for name, w in (("picker", cell.picker), ("badge", cell.badge),
                            ("role", cell.caption), ("speed", cell.speed)):
                if not w.isVisibleTo(cell):
                    continue
                assert w.geometry().right() < cell.width(), (
                    f"side {side} at view width {width}: the {name} paints "
                    f"{w.geometry().right() + 1 - cell.width()} px past its own "
                    f"{cell.width()} px pane")
            if width < 380:
                continue
            # The lap text is the one thing that never yields: the picker got at least its own
            # content width (QComboBox elides the current item below that).
            assert cell.picker.width() >= cell.picker.sizeHint().width(), (
                f"side {side} at view width {width}: picker {cell.picker.width()} px < the "
                f"{cell.picker.sizeHint().width()} px its lap label needs -> the time is elided")
            # ... and neither Δ nor the role word is clipped, nor the speed while it is shown
            # (it yields by HIDING, never by eliding).
            assert cell.badge.width() >= cell.badge.sizeHint().width(), (side, width)
            if cell.speed.isVisibleTo(cell):
                fm_s = cell.speed.fontMetrics()
                assert fm_s.horizontalAdvance(cell.speed.text()) <= cell.speed.width(), (
                    f"side {side} at view width {width}: the speed {cell.speed.text()!r} is "
                    f"clipped")
            fm = cell.caption.fontMetrics()
            assert fm.horizontalAdvance(cell.caption.text()) <= cell.caption.width(), (
                f"side {side} at view width {width}: the role caption is clipped")
    print("test_l8_01_compare_strip_never_overlaps_and_keeps_the_lap_time OK: 0 px overlap and "
          "0 px overhang at every width 300..760, with the lap time intact from 380")


@_releases_what_it_builds
def test_l8_01_narrow_strip_falls_back_to_the_short_role_word():
    """The width budget's last step, made explicit: when the full role word cannot share a row with
    the Δ badge it drops to its short form (never a mid-word clip), and the FULL word stays in the
    tooltip beside the app's rich lap text."""
    # `_compare_view` builds a SAME-RECORDING pair (pane B has no source of its own), so pane B's
    # role is "LAP B" / "B" — see §5.6 and set_role_cross_recording. The fallback under test is the
    # long -> short drop, which is the same behaviour whichever pair of words the role is.
    #
    # THE NARROW CASE CARRIES THE WIDEST Δ THE BADGE CAN SHOW, because since U1 the default one no
    # longer triggers the ladder at any width the view can reach. The badge used to paint in the
    # mono stack (Menlo), where "Δ +0.19 s" is 60 px: the strip needed 175 px and the narrowest
    # cell is 170, so at view width 240 pane B's role word was hidden. In Inter + tnum the same Δ
    # is 52 px, the need is 167, and "LAP B" / "REFERENCE" now survive at every reachable width.
    # A two-digit Δ with its arrow is a real reading and still over-subscribes the cell.
    wide = _compare_view(620)
    assert wide._cell_b.caption.text() == "LAP B", wide._cell_b.caption.text()
    narrow = _compare_view(240)
    narrow.set_pane_badge(1, theme.format_delta_run(88.88), None)
    for width in (241, 240):          # re-run the strip fit with the wider badge in place
        narrow.resize(width, _STRIP_H)
        _settle_strip(narrow)
    assert narrow._cell_b.caption.text() == "B", narrow._cell_b.caption.text()
    assert narrow._cell_b.caption.toolTip().startswith("LAP B — "), (
        narrow._cell_b.caption.toolTip())
    assert _overlap(narrow._cell_b) == 0

    # ...and a REAL cross-recording compare still says REFERENCE, long and short: that word is not
    # retired, it is reserved for the case it was always about.
    cross = VideoView(_cmap("PRIMARY"))
    cross.resize(620, 420)
    cross.show()
    cross.set_compare(_spec(0, (0.0, 10.0), "A", [0], choice_labels=["lap 0"]),
                      _spec(0, (0.0, 10.0), "B", [0], choice_labels=["ref lap"],
                            source=_cmap("REFERENCE")))
    _settle(6)
    assert cross._cell_b.caption.text() == "REFERENCE", cross._cell_b.caption.text()
    assert cross._cell_b.caption.toolTip().startswith("REFERENCE — "), (
        cross._cell_b.caption.toolTip())
    print("test_l8_01_narrow_strip_falls_back_to_the_short_role_word OK")


@_releases_what_it_builds
def test_the_compare_strip_is_a_bar_and_both_panes_wear_the_same_one():
    """D3/V-03 + V-06. The strip was two loose labels and a combo in a bare grid: a `#PaneCaption`
    wearing a surface-coloured square beside a `#PaneBadge` compositing the window CANVAS, three
    children 21/28/21 px tall with no vertical alignment, and a 5 px inset / 6 px spacing that were
    on no scale. And the form was chosen PER CELL from each pane's own role word and picker
    content, so the two panes could disagree — two side-by-side videos starting at different y.

    Asserted here as four facts, at four widths, in the shape they are now true BY CONSTRUCTION:
    one themed bar per pane, both the same height, both the same picker width, everything on the
    scale."""
    from studio.widgets import PanelHeader
    for width in (760, 620, 520, 400):
        view = _compare_view(width)
        a, b = view._cell_a, view._cell_b
        for side, cell in ((0, a), (1, b)):
            strip = cell.strip
            assert strip.property("role") == "PanelHeader", side
            assert strip.testAttribute(Qt.WA_StyledBackground), (
                f"side {side}: the strip is a QWidget SUBCLASS, so Qt paints its QSS box only when "
                f"told to — without this it composites the canvas and says nothing")
            m = strip.layout().contentsMargins()
            assert (m.left(), m.top(), m.right(), m.bottom()) == (
                theme.SPACE_S, theme.SPACE_XXS, theme.SPACE_S, theme.SPACE_XXS), (side, m)
            assert strip.layout().horizontalSpacing() == theme.SPACE_S, side
            assert strip.layout().verticalSpacing() == theme.SPACE_XXS, side
            # the role word no longer wears a fill of its own; the bar behind it provides one
            assert cell.caption.property("role") == "BarLabel", side
            assert cell.caption.objectName() != "PaneCaption", side
        assert a.strip.height() == b.strip.height(), (
            f"at {width} px the two panes' strips are {a.strip.height()} and {b.strip.height()} px "
            f"— their videos start at different y")
        assert a.strip.two_row == b.strip.two_row, (width, a.strip.two_row, b.strip.two_row)
        assert a.strip.height() == a.strip.height_for(bool(a.strip.two_row)), (
            "the strip's height is DECLARED, not accumulated")
        assert a.picker.minimumWidth() == b.picker.minimumWidth(), (
            f"at {width} px the pickers floor at {a.picker.minimumWidth()} and "
            f"{b.picker.minimumWidth()} px — each is still measuring its own widest item")
        # one row is PANEL_HDR_H, the same token the panel header above it takes
        if not a.strip.two_row:
            assert a.strip.height() == theme.PANEL_HDR_H, a.strip.height()
    # ...and PanelHeader is what it is MODELLED on, so the two must not drift apart.
    assert PanelHeader.CONTENT_H == theme.PANEL_HDR_H - 2 * theme.SPACE_XXS
    print("test_the_compare_strip_is_a_bar_and_both_panes_wear_the_same_one OK")


def _view_for_cell(view, cell_w: int) -> int:
    """The view width at which each compare cell is `cell_w` px (the panes split evenly), read off
    the live view rather than assumed: the stage's margins and the handle are the view's own."""
    view.resize(600, 420)
    _settle_strip(view)
    return 600 - 2 * view._cell_a.width() + 2 * cell_w


@_releases_what_it_builds
def test_each_pane_says_its_speed_beside_its_delta_and_yields_by_hiding():
    """cool/each-pane-says-its-speed. Each strip carries its pane's speed beside the Δ, on the Δ's
    row in both forms, in PLAIN text (no colour of its own: nothing about a speed is ahead or
    behind) and at a RESERVED width, so a reading changing from two digits to three never re-fits
    the strip. At the cells the app's own sizes give — 245 px docked at 1280x800, 276 at 1440x900
    (measured on the demo's real window) — a one-digit Δ leaves the speed shown and unclipped.
    Where even the two-row label row is short (a ten-second Δ at 245 px), the speed goes before the
    role word does, by hiding, never by eliding, and the floor a pane is clamped to is unchanged."""
    view = _compare_view(760)
    for cell_w in (245, 276):
        view.resize(_view_for_cell(view, cell_w), 420)
        view.set_pane_badge(0, theme.format_delta_run(0.12), None)
        view.set_pane_badge(1, theme.format_delta_run(-0.14), None)
        _settle_strip(view)
        for side, cell in ((0, view._cell_a), (1, view._cell_b)):
            assert abs(cell.width() - cell_w) <= 1, (cell_w, cell.width())
            assert cell.speed.isVisibleTo(cell), f"{cell_w} px: side {side}'s speed is hidden"
            assert cell.speed.y() == cell.badge.y(), "the speed sits on the Δ's row"
            assert cell.speed.geometry().right() < cell.badge.x(), "...left of the Δ, not over it"
            assert cell.speed.fontMetrics().horizontalAdvance(cell.speed.text()) <= (
                cell.speed.width()), (cell_w, cell.speed.text())
            assert cell.caption.text() == cell._role_full, (cell_w, cell.caption.text())
            assert _overlap(cell) == 0, cell_w
            assert cell.speed.styleSheet() == "", "the speed carries no colour of its own"
    # The reserve: one width for every reading the unit prints, so the strip never re-fits.
    cell = view._cell_a
    reserved = cell.speed.width()
    for reading in ("8 km/h", "48 km/h", "148 km/h"):
        view.set_pane_speed(0, reading)
        _settle_strip(view)
        assert cell.speed.width() == reserved, (reading, cell.speed.width(), reserved)
    # The ladder: a ten-second Δ at 245 px hides the speed (the Δ keeps its width) — never elides.
    view.resize(_view_for_cell(view, 245), 420)
    view.set_pane_badge(0, theme.format_delta_run(-10.23), None)
    view.set_pane_badge(1, theme.format_delta_run(10.23), None)
    _settle_strip(view)
    for cell in (view._cell_a, view._cell_b):
        assert not cell.speed.isVisibleTo(cell), cell.width()
        assert cell.badge.width() >= cell.badge.sizeHint().width()
        assert cell.floor_width() == (cell._caption_w(cell._role_short)
                                      + cell.badge.sizeHint().width() + 5 * theme.SPACE_S)
    # mph: the reserve follows the unit and both strips re-fit.
    view.set_speed_unit("mph")
    assert view._cell_a.speed.text() == "— mph", view._cell_a.speed.text()
    fm = view._cell_a.speed.fontMetrics()
    for d in "0123456789":                       # every three-digit reading fits the reserve
        assert fm.horizontalAdvance(f"{d * 3} mph") <= view._cell_a.speed.width(), d
    assert view._cell_a.speed.width() != reserved, "the reserve did not follow the unit"
    # ...and the single-pane view has no speed in its chrome at all.
    view.exit_compare()
    _settle()
    assert view._cell_a is None and view._cell_b is None
    print(f"test_each_pane_says_its_speed_beside_its_delta_and_yields_by_hiding OK "
          f"(reserve {reserved} px)")


@_releases_what_it_builds
def test_the_picker_is_capped_by_its_pane_not_by_a_constant():
    """D3/V-02 (HIGH). `set_lap_choices` floored the picker at `max(150, min(sizeHint, 260))`, and
    Qt honours an explicit minimumWidth OVER the space the layout has, so a cross-recording pane B
    carrying `GX010099 · Tuesday evening · lap 1 · 0:37.955` stood 260 px wide inside a 254 px
    cell: 21 px of combo past its own pane with the drop-arrow sliced off, and at 1280x800 its
    minimum dragged the whole strip wider than the cell and clipped `REFERENCE` to `REFEREN` and
    the Δ badge to `ame lap`.

    The label here is the exact string that produced those numbers. The cap is the CELL now, so the
    combo elides its own item (gracefully, with the full text in its tooltip) instead of painting
    past the pane and clipping its neighbours mid-word."""
    label = "GX010099 · Tuesday evening · lap 1 · 0:37.955"
    view = _compare_view(760, labels_b=(label,))
    for width in range(300, 761, 1):
        view.resize(width, _STRIP_H)
        # Pump to a FIXED POINT, not a fixed count: setMinimumWidth inside a resizeEvent posts a
        # LayoutRequest processed on a LATER turn, so a short settle reads the PREVIOUS width's
        # geometry and reports an overhang that never paints. See _settle_strip.
        _settle_strip(view)
        assert view.compare_orientation() == compare_layout.SIDE_BY_SIDE, width
        cell = view._cell_b
        assert cell.picker.minimumWidth() <= cell.width(), (
            f"at view width {width} the picker's own floor ({cell.picker.minimumWidth()} px) "
            f"exceeds the {cell.width()} px pane it lives in")
        assert cell.picker.geometry().right() < cell.width(), (
            f"at view width {width} the picker paints "
            f"{cell.picker.geometry().right() + 1 - cell.width()} px past its own pane")
        # the role word and the Δ keep their full width whatever the lap label does
        fm = cell.caption.fontMetrics()
        assert fm.horizontalAdvance(cell.caption.text()) <= cell.caption.width(), width
        assert cell.badge.width() >= cell.badge.sizeHint().width(), width
        # the full label is always recoverable
        assert label in cell.picker.toolTip(), cell.picker.toolTip()
    print("test_the_picker_is_capped_by_its_pane_not_by_a_constant OK: 0 px overhang at every "
          "width 300..760 with a 273 px lap label")


@_releases_what_it_builds
def test_the_transport_is_on_the_bar_system():
    """D3/V-01 + V-11. The video panel's control zone was the only chrome in the window that never
    joined the bar system: three rows at 26 / 28 / 21 px, painted on the window CANVAS, with a 0 px
    gutter (▶'s left edge at x=0 while the `VIDEO` label 300 px above was inset 8), SPACE_XS
    between every control so two playback buttons and three view toggles read as one 4 px run, and
    a full-width readout band whose centre drifted to x=716 of a 1432 px bar when maximized.

    Asserted against the OTHER bars in the app rather than against numbers typed here, because
    "agrees with the system" is the actual claim: whatever a PanelToolbar is, this is one."""
    from studio.widgets import PanelToolbar
    _themed()
    view = VideoView(_cmap("PRIMARY"))
    view.resize(560, 420)
    view.show()
    _settle()

    assert isinstance(view.transport, PanelToolbar), type(view.transport).__name__
    assert view.transport.height() == theme.TOOLBAR_H, view.transport.height()
    # The scrub row is THREE BANDS now: the driver's MARKS above the groove, the system's bar, and
    # the GPS-quality strip below it — each annotation a band's own ink plus the sub-step beside it
    # (SPACE_XXS is the scale's WITHIN-one-element gap, "a bar and its own segments", which is
    # exactly what the groove and its two annotations are). Still a DERIVATION of the tokens and
    # each band's own declared height rather than a number typed here, so the claim stays "it
    # agrees with the system" and a nudge still fails.
    assert view.scrub_row.height() == (
        theme.TOOLBAR_H + 2 * theme.SPACE_XXS + _MarksBand.INK_H
        + _QualityStrip.INK_H), view.scrub_row.height()
    assert view.quality_strip.height() == _QualityStrip.INK_H, view.quality_strip.height()
    assert view.marks_band.height() == _MarksBand.INK_H, view.marks_band.height()
    # …and the ORDER: marks over the groove, quality under it. The two annotate the same axis from
    # opposite directions — what the driver concluded above, what the data says below — so a swap
    # would put a mark's pin under a class it has nothing to do with.
    assert view.marks_band.y() < view.slider.y() < view.quality_strip.y(), (
        view.marks_band.y(), view.slider.y(), view.quality_strip.y())
    for name, bar in (("scrub_row", view.scrub_row), ("transport", view.transport)):
        assert bar.property("role") == "PanelHeader", name
        assert bar.testAttribute(Qt.WA_StyledBackground), (
            f"{name} carries the themed box but was never told to paint it")
        m = bar.layout().contentsMargins()
        assert (m.left(), m.top(), m.right(), m.bottom()) == (
            theme.SPACE_S, theme.SPACE_XXS, theme.SPACE_S, theme.SPACE_XXS), (name, m)
    # THE GUTTER: the first control on each bar starts where the panel's own identity does.
    for name, w in (("play", view.play_btn), ("slider", view.slider),
                    ("marks band", view.marks_band), ("quality strip", view.quality_strip)):
        assert w.mapTo(view, w.rect().topLeft()).x() == theme.SPACE_S, (
            f"{name} starts at x={w.mapTo(view, w.rect().topLeft()).x()}, not SPACE_S")
    # …and both annotations are exactly as wide as the groove they annotate. Each maps its content
    # through the SLIDER's own travel geometry, so a band laid out to a different width would
    # silently draw every second of the recording at an offset from the instant it describes.
    for name, w in (("quality strip", view.quality_strip), ("marks band", view.marks_band)):
        assert w.width() == view.slider.width(), (name, w.width(), view.slider.width())
    # GROUPING: SPACE_XS inside a group, SPACE_S between the groups
    # (▶ 🔇 speed | timecode  ‹ › ⌾ Compare ⤢). The playback group is THREE controls since the
    # speed picker joined it, so the within-group gap is asserted across every adjacent pair and
    # the between-group gap is measured from the group's LAST member, not from 🔇.
    playback = (view.play_btn, view.mute_btn, view.rate_combo)
    for left, right in zip(playback, playback[1:], strict=False):
        gap = right.x() - (left.x() + left.width())
        assert gap == theme.SPACE_XS, (
            f"within the playback group the gap is {gap}, not SPACE_XS")
    last = playback[-1]
    across = view.readout.x() - (last.x() + last.width())
    assert across == theme.SPACE_S, f"between groups the gap is {across}, not SPACE_S"
    # THE TIMECODE IS INLINE, beside the ▶ it describes — not a band of its own under the buttons.
    assert view.readout.parentWidget() is view.transport, view.readout.parentWidget()
    assert view.readout.height() == theme.CTRL_H, view.readout.height()
    # ...and it stays put when the panel gets very wide (V-11: the cluster in the corner).
    view.resize(1432, 420)
    _settle()
    assert view.readout.x() < view.width() // 4, (
        f"maximized, the timecode sits at x={view.readout.x()} of {view.width()} — it has drifted "
        f"away from the transport it belongs to")
    assert (view.fullscreen_btn.x() + view.fullscreen_btn.width()
            == view.width() - theme.SPACE_S), (
        "the view toggles must ride the bar's right edge, not stay in a cluster at x=0")
    print("test_the_transport_is_on_the_bar_system OK")


@_releases_what_it_builds
def test_the_panel_says_it_changed_mode_and_the_bar_says_what_it_spans():
    """D3/V-04 + V-07, on the REAL CentralView (the chip and the tab chain are the shell's).

    Entering compare replaces one video with two, re-ranges the scrub bar from the whole session to
    a single lap and empties its 22-tick ruler — and the identity row went on reading exactly
    `VIDEO`, while the bar looked pixel-identical. `PanelHeader`'s `status` slot, which exists for
    precisely this, was empty. And the two lap pickers were tab stops 16 and 17 of 17: sixteen
    presses from the ⛶ 40 px above them, because a lazily-created child is appended to the END of
    the top-level focus chain."""
    from test_central_view_realqt import _real_central_view
    view = _real_central_view()[0]
    view.resize(1280, 800)
    view.show()
    _settle(8)
    chip = view._compare_chip
    assert chip in view._video_header.status, "the COMPARING chip is not in the status slot"
    assert not chip.isVisible(), "nothing is being compared yet"
    before_span = view.video.slider.toolTip()
    n_before = len(view.video.slider._lap_ticks)

    view.compare.on_toggled(True)
    _settle(10)
    assert chip.isVisible(), "the panel holds two videos and its identity row does not say so"
    assert chip.text() == "COMPARING", chip.text()
    # THE BAR SAYS WHAT IT SPANS. The ruler is empty here (one lap, no boundaries to mark), which
    # is exactly the state in which the old tooltip lost its only clue and gained nothing.
    tip = view.video.slider.toolTip()
    assert "compared lap" in tip, f"the re-ranged scrub bar says nothing about its span: {tip!r}"
    assert tip != before_span, "the tooltip is identical before and after the range changed"
    assert len(view.video.slider._lap_ticks) == 0, "compare confines the bar to one lap"
    # THE TAB CHAIN. The two pickers follow the video panel's own ⛶ immediately.
    a, b = view.video.compare_pickers()
    assert a is not None and b is not None
    view._video_max_btn.setFocus()
    _settle(2)
    view.focusNextPrevChild(True)
    _settle(2)
    assert _APP.focusWidget() is a, (
        f"one Tab from the video ⛶ must reach pane A's picker, got "
        f"{type(_APP.focusWidget()).__name__}")
    view.focusNextPrevChild(True)
    _settle(2)
    assert _APP.focusWidget() is b, "the second Tab must reach pane B's picker"

    view.compare.on_toggled(False)
    _settle(10)
    assert not chip.isVisible(), "the chip outlived the compare it was about"
    assert "compared lap" not in view.video.slider.toolTip(), view.video.slider.toolTip()
    assert len(view.video.slider._lap_ticks) == n_before, "the whole-session ruler did not come back"
    view.hide()
    print("test_the_panel_says_it_changed_mode_and_the_bar_says_what_it_spans OK")


@_releases_what_it_builds
def test_l8_02_lap_ruler_decimates_instead_of_hatching():
    """L8-02: 66 lap boundaries painted one line each collapsed into a 4 px-pitch hatch (26 % ink)
    where no lap was identifiable. The ruler now decimates to the width it has: at most one tick per
    _MIN_PITCH px, every 5th promoted to a major, and the tooltip says the ticks are lap
    boundaries (and at which step) instead of leaving them unexplained."""
    _themed()
    view = VideoView(_cmap("PRIMARY"))
    view.resize(560, 420)
    view.show()
    _settle()
    sl = view.slider
    sl.setRange(0, 5_330_000)                       # ~89 min, the F.B 3-chapter session
    view.set_lap_ticks([i * 80.0 for i in range(66)])   # 66 boundaries, ~80 s apart
    _settle()
    plan = sl.tick_plan()
    drawn = sorted(plan["minor"] + plan["major"])
    assert len(drawn) <= sl.width() // 8, (
        f"{len(drawn)} ticks drawn in {sl.width()} px — over the 1-per-8px budget "
        f"({sl.width() // 8})")
    pitches = [b - a for a, b in zip(drawn, drawn[1:], strict=False)]
    assert min(pitches) >= sl._MIN_PITCH, f"ticks {min(pitches)} px apart: still a hatch"
    assert plan["step"] > 1, "66 boundaries in 560 px must decimate"
    assert plan["major"], "no major ticks — nothing for the eye to count laps by"
    assert "lap" in sl.toolTip().lower(), f"the tooltip never says the ticks are laps: {sl.toolTip()}"
    # A short session keeps EVERY lap and gets the current-lap bracket (which is suppressed above,
    # where a lap is narrower than the handle and the bracket would hide under it).
    view.set_lap_ticks([0.0, 100.0, 200.0, 300.0])
    sl.setRange(0, 400_000)
    sl.setValue(150_000)
    _settle()
    short = sl.tick_plan()
    assert short["step"] == 1, short["step"]
    assert short["bracketable"] and short["current"] is not None, short
    assert short["current"][0] < sl._x_for(150_000) < short["current"][1], short["current"]
    print("test_l8_02_lap_ruler_decimates_instead_of_hatching OK: "
          f"66 boundaries -> {len(drawn)} ticks, min pitch {min(pitches)} px")


@_releases_what_it_builds
def test_l8_03_fullscreen_button_is_disabled_while_comparing():
    """L8-03: in compare mode CentralView refuses the ⤢ gesture, but the button is checkable, so Qt
    had already latched it ON — a checked tint pixel-identical to a genuinely-on toggle, with an
    unchanged tooltip. The button is now DISABLED while the compare stage is mounted, with a
    tooltip that says why, so its checked state can never disagree with the app's."""
    view = _compare_view(620)
    intents = []
    view.videoFocusRequested.connect(lambda: intents.append(True))
    assert not view.fullscreen_btn.isEnabled(), "the ⤢ must be disabled while comparing"
    assert not view.fullscreen_btn.isChecked()
    assert "comparing" in view.fullscreen_btn.toolTip(), view.fullscreen_btn.toolTip()
    view.fullscreen_btn.click()          # the gesture the user makes anyway
    _settle()
    assert not view.fullscreen_btn.isChecked(), "a refused ⤢ click must not latch the button"
    assert intents == [], "a disabled ⤢ must not emit the intent"
    # ... and the video double-click, the same intent by another route, is gated the same way.
    from PySide6.QtCore import QEvent, QPointF, Qt
    from PySide6.QtGui import QMouseEvent
    _APP.sendEvent(view.pane.video, QMouseEvent(
        QEvent.MouseButtonDblClick, QPointF(4, 4), Qt.LeftButton, Qt.LeftButton, Qt.NoModifier))
    _settle()
    assert intents == [], "the double-click gesture must be refused in compare too"
    # Leaving compare gives the gesture back.
    view.exit_compare()
    _settle()
    assert view.fullscreen_btn.isEnabled()
    assert "comparing" not in view.fullscreen_btn.toolTip(), view.fullscreen_btn.toolTip()
    view.fullscreen_btn.click()
    assert intents == [True] and view.fullscreen_btn.isChecked()
    print("test_l8_03_fullscreen_button_is_disabled_while_comparing OK")


@_releases_what_it_builds
def test_l8_07_scrub_slider_clears_the_hit_target_floor():
    """L8-07: the scrub bar was 325x20 with an 18x18 handle — the only interactive in the video
    panel under the 24 px floor, at 16.4 s per pixel. It now has its own full-width row, a >=24 px
    widget and a >=24x24 handle."""
    from PySide6.QtWidgets import QStyle, QStyleOptionSlider
    _themed()
    view = VideoView(_cmap("PRIMARY"))
    view.resize(560, 420)
    view.show()
    _settle()
    sl = view.slider
    assert sl.height() >= 24, f"the scrub slider is {sl.height()} px tall"
    opt = QStyleOptionSlider()
    sl.initStyleOption(opt)
    handle = sl.style().subControlRect(QStyle.CC_Slider, opt, QStyle.SC_SliderHandle, sl)
    assert handle.width() >= 24 and handle.height() >= 24, (handle.width(), handle.height())
    # Its own row: the slider spans the panel instead of sharing the row with five buttons.
    assert sl.width() > view.width() - 120, (
        f"the slider is only {sl.width()} px in a {view.width()} px panel — it is still sharing "
        f"the button row")
    print("test_l8_07_scrub_slider_clears_the_hit_target_floor OK")


@_releases_what_it_builds
def test_ia_06_compare_button_carries_a_visible_label():
    """IA-06: no visible string anywhere in the app contained the word "compare" — the capability
    lived behind an icon-only button whose only text was a tooltip. The button is labelled."""
    _themed()
    view = VideoView(_cmap("PRIMARY"))
    assert "compare" in view.compare_btn.text().lower(), (
        f"the compare toggle has no visible label (text={view.compare_btn.text()!r})")
    assert "compare" in view.compare_btn.toolTip().lower()
    print("test_ia_06_compare_button_carries_a_visible_label OK")


@_releases_what_it_builds
def test_u9_04_f_key_reaches_the_video_focus_gesture():
    """U9-04: ⤢ "make the video fill the screen" had NO keyboard route anywhere in the app — only a
    click or a double-click on the video. F is now bound, routed through the button (like app.py's
    G / C) so the disabled state gates the key too."""
    from PySide6.QtCore import Qt
    from PySide6.QtGui import QKeySequence, QShortcut
    _themed()
    view = VideoView(_cmap("PRIMARY"))
    keys = [sc for sc in view.findChildren(QShortcut) if sc.key() == QKeySequence(Qt.Key_F)]
    assert len(keys) == 1, f"expected exactly one F binding on the video view, got {keys}"
    intents = []
    view.videoFocusRequested.connect(lambda: intents.append(True))
    keys[0].activated.emit()
    assert intents == [True], "F must reach the ⤢ intent"
    assert "(F" in view.fullscreen_btn.toolTip(), view.fullscreen_btn.toolTip()
    # In compare the button is disabled, so the key is a no-op rather than a silent refusal.
    view.set_compare(_spec(0, (0.0, 10.0), "A", [0]), _spec(0, (20.0, 30.0), "B", [0]))
    intents.clear()
    refused = []
    view.videoFocusRefused.connect(refused.append)
    keys[0].activated.emit()
    assert intents == [], "F must be inert while the gesture is unavailable"
    # ...but not silent: it says the disabled button's own reason, for the status line
    assert refused == [view.fullscreen_btn.toolTip()], refused
    assert "not while comparing" in refused[0], refused
    print("test_u9_04_f_key_reaches_the_video_focus_gesture OK")


@_releases_what_it_builds
def test_a_double_click_on_the_video_while_comparing_says_why_as_f_does():
    """A double-click on the video — the third door to ⤢ — did nothing and said nothing while
    comparing (DECISIONS §21); F and ⌘K have said why since #640. It now goes through the same
    `request_video_focus`, so the refusal is the disabled button's tooltip, one sentence for the
    three doors, on either pane. Out of compare it still asks for video focus."""
    from PySide6.QtCore import QEvent, QPointF, Qt
    from PySide6.QtGui import QMouseEvent

    def double_click(pane):
        p = QPointF(10, 10)
        _APP.sendEvent(pane.video, QMouseEvent(QEvent.MouseButtonDblClick, p, pane.video.mapToGlobal(p),
                                               Qt.LeftButton, Qt.LeftButton, Qt.NoModifier))
    _themed()
    view = VideoView(_cmap("PRIMARY"))
    intents, refused = [], []
    view.videoFocusRequested.connect(lambda: intents.append(True))
    view.videoFocusRefused.connect(refused.append)
    double_click(view.pane)
    assert intents == [True] and refused == [], (intents, refused)
    view.set_compare(_spec(0, (0.0, 10.0), "A", [0]), _spec(0, (20.0, 30.0), "B", [0]))
    intents.clear()
    for pane in (view.pane, view.secondary):
        double_click(pane)
    reason = "Make the video fill the screen (F) — not while comparing two laps"
    assert view.fullscreen_btn.toolTip() == reason
    assert intents == [] and refused == [reason, reason], (intents, refused)
    print("test_a_double_click_on_the_video_while_comparing_says_why_as_f_does OK")


@_releases_what_it_builds
def test_l9_02_overlay_target_rect_agrees_with_the_dials_own_minimum():
    """QA L9-02: _position_gmeter's "only move on change" guard NEVER held at the default layout.
    _OVERLAY_ASPECT put the smallest dial at 120x134 while GMeterOverlay floors itself at 120x140,
    so the target rect could never equal the dial's geometry and setGeometry was re-issued on every
    ~30 Hz tick — 600 of 600 in the sweep — for a size Qt clamped straight back.

    This is a latent-trap fix, not a performance one: across those 600 thrashing ticks the overlay
    received 0 Move and 0 Resize events (Qt early-outs above the platform layer), so there is no
    measured rendering cost to claim. What is fixed is a self-defeating guard: it now holds, and a
    REAL geometry change still moves the dial immediately (asserted below)."""
    _themed()
    pane = PlayerPane(None)
    # Small enough that the dial lands on its own minimum (vw * 0.22 < 120), large enough to host it.
    pane.resize(420, 320)
    pane.show()
    _settle()
    pane.set_gmeter_visible(True)
    _settle()
    dial = pane.gmeter
    target = pane._gmeter_target_rect()
    assert target is not None, "the video is big enough to host the dial"
    assert (target.width(), target.height()) == (dial.minimumWidth(), dial.minimumHeight()), (
        f"target {target.width()}x{target.height()} vs the dial's own minimum "
        f"{dial.minimumWidth()}x{dial.minimumHeight()} — the guard can never hold")
    assert target == dial.geometry(), f"{target} vs {dial.geometry()}"

    calls = []
    real = dial.setGeometry
    dial.setGeometry = lambda *a: (calls.append(a), real(*a))[1]
    for _ in range(100):
        pane.set_g((0.4, -0.2, 0.45))   # the per-tick re-pin
    assert calls == [], f"a stationary dial re-issued setGeometry {len(calls)} times in 100 ticks"

    # Positive control: a genuine geometry change must still move it, on the very next tick.
    before = dial.geometry()
    pane.resize(560, 320)
    _settle()
    pane.set_g((0.4, -0.2, 0.45))
    assert calls, "a real video resize must still re-pin the dial"
    assert dial.geometry() != before, (before, dial.geometry())
    dial.setGeometry = real
    pane.set_gmeter_visible(False)
    print("test_l9_02_overlay_target_rect_agrees_with_the_dials_own_minimum OK")


# --------------------------------------------------------------- leaving compare gives back all
#: The classes one compare entry builds and its exit must give back, counted as live PySide
#: wrappers (the inert `_Null*` media stand-ins and the real triplet both, so the same census reads
#: either player).
_COMPARE_MADE = ("PlayerPane", "_PaneCell", "_PaneStrip", "GMeterOverlay", "LiveReadout",
                 "QSplitter", "_NullMediaPlayer", "_NullAudioOutput", "QMediaPlayer",
                 "QAudioOutput", "QVideoSink", "QVideoWidget")


def _spin_deletes():
    """What the running app's event loop does between two clicks, done by hand: a test that only
    calls `processEvents()` outside `exec()` never runs a `deleteLater` (DeferredDelete), so every
    object a compare exit schedules for deletion LOOKS leaked — 8 more top-level widgets per cycle,
    which is what was measured and reported as a leak on main."""
    import gc

    from PySide6.QtCore import QCoreApplication, QEvent
    for _ in range(3):
        _APP.processEvents()
        QCoreApplication.sendPostedEvents(None, QEvent.DeferredDelete)
    gc.collect()


def _census():
    """Top-level widgets and all widgets by class, and the compare-made objects still alive."""
    from collections import Counter

    from shiboken6 import Shiboken
    alive = Counter(type(o).__name__ for o in Shiboken.getAllValidWrappers()
                    if type(o).__name__ in _COMPARE_MADE)
    return (Counter(type(w).__name__ for w in QApplication.topLevelWidgets()),
            len(QApplication.allWidgets()), alive)


@_releases_what_it_builds
def test_leaving_compare_gives_back_everything_it_made():
    """Each compare entry builds pane B (its player, audio output, g-meter and readout overlay
    windows) plus two cells and a splitter, and each exit gives every one of them back. Measured on
    main with the loop spun (`_spin_deletes`): 0 top-level widgets, 0 widgets and 0 media objects
    left after 30 cycles of each door, inert and real player alike. Pinned here for the three doors
    — the C toggle, Coaching's Compare and a quickest-vs-typical pass — on the real window over the
    demo: after a warm-up cycle, CYCLES more leave the census exactly where it was."""
    from test_race_controller import _settle as _wait
    from test_race_controller import _window

    cycles = 3
    with _window() as (win, _path, _open):
        v = win.view
        typical = next((lap, cid) for cid in v.corner_table._cids
                       for lap in v.session.valid_lap_ids()
                       if v.typical_compare_refusal(lap, cid) is None)
        doors = (("C", win.toggle_compare),
                 ("Coaching Compare", v.opportunities._compare_pair),
                 ("typical pass", lambda: v.compare_pass_with_typical(*typical)))

        def cycle(name, enter):
            enter()
            _wait(0.03)
            _spin_deletes()
            assert v.video._panes_mounted(), f"{name}: compare did not open"
            win.toggle_compare()
            _wait(0.03)
            _spin_deletes()
            assert not v.video._panes_mounted(), f"{name}: compare did not close"

        for name, enter in doors:
            cycle(name, enter)                    # one-time lazies (popups, menus) exist after it
            # A BASELINE, not absolute counts: the earlier tests in this file leave their own
            # VideoViews (panes, cells) alive, so only what a cycle adds is this test's business.
            tops, widgets, alive = _census()
            for i in range(cycles):
                cycle(name, enter)
                tops2, widgets2, alive2 = _census()
                assert (tops2, widgets2, alive2) == (tops, widgets, alive), (
                    f"{name}: compare cycle {i + 1} left objects behind — top-level "
                    f"+{dict(tops2 - tops)} -{dict(tops - tops2)}, widgets "
                    f"{widgets2 - widgets:+d}, compare-made +{dict(alive2 - alive)}")
    print("test_leaving_compare_gives_back_everything_it_made OK")


# --------------------------------------------------------------- one story: a pick during compare
# A lap pick while two laps were compared moved the CHARTS alone: the panes and the seam went on
# reading "lap 13 vs lap 12" above charts of lap 6. The rule: a pick LEAVES compare first (as a Lap
# race does), the pair's own laps are not a pick. `assert_one_story` is the invariant every step
# below is held to, on the real window over the shipped demo.
def assert_one_story(win):
    """Panes, seam, charts and map name ONE lap set. In compare: both pickers and the seam name the
    pinned pair, the charts and the Laps table show exactly it, the map's lap is pane A's, the ghost
    is up and the button is checked. Out of it: no pickers, no seam, no ghost, and the charts draw
    the Laps table's selection. (Where the map is out of compare is the playhead's business.)"""
    from studio._signal import lap_label
    v = win.view
    v.tick()
    pa, pb = v.video.compare_pickers()
    charts = sorted(v.plots.selected_lap_ids())
    lap = v.map._current_lap
    if v.compare.active:
        a, b = v.compare.lap_a, v.compare.lap_b
        assert v.video.compare_btn.isChecked(), "comparing behind an unchecked button"
        assert pa is not None and pb is not None, "comparing with no pane pickers"
        assert pa.currentText().startswith(f"lap {lap_label(a)} "), (pa.currentText(), a)
        assert pb.currentText().startswith(f"lap {lap_label(b)} "), (pb.currentText(), b)
        assert v.video.seam.isVisible()
        assert v.video.seam.caption.text() == f"lap {lap_label(a)} vs lap {lap_label(b)}", \
            v.video.seam.caption.text()
        assert charts == sorted([a, b]), f"two stories: panes {a} vs {b}, charts {charts}"
        assert sorted(v.table.selected_lap_ids()) == sorted([a, b]), \
            f"the Laps table shows {v.table.selected_lap_ids()}, the panes {a} vs {b}"
        assert lap == a, f"the map is on lap {lap}, pane A on {a}"
        assert v.map._ghost is not None, "no ghost for pane B"
    else:
        assert not v.video.compare_btn.isChecked(), "out of compare behind a checked button"
        assert pa is None and pb is None and not v.video.seam.isVisible(), "panes left behind"
        assert v.map._ghost is None, "the ghost outlived compare"
        assert charts == sorted(v.table.selected_lap_ids()), (charts, v.table.selected_lap_ids())


@_releases_what_it_builds
def test_a_lap_pick_during_compare_leaves_it_and_the_window_tells_one_story():
    """Every pick path, table-driven: after it the window tells one story, compare is OFF, the
    status bar says so once, and the video went where a pick outside compare sends it (the lap
    start, or for a Jump the corner entry). The pair's own laps are no pick. A Lap race still ends
    compare; the button, C and the R key all work after a pick ended it. Then 200 seeded random
    picks, mark seeks, toggles, pane repoints and races, `assert_one_story` after every one. The
    Laps table shows the compared pair, and mark seeks follow the same rule."""
    import random

    from PySide6.QtCore import QItemSelectionModel
    from PySide6.QtTest import QTest
    from test_race_controller import _settle as _wait
    from test_race_controller import _window

    from studio.central_view import compare_ended_notice
    with _window() as (win, _path, _open):
        v, s, bar = win.view, win.session, win.statusBar()
        valid = s.valid_lap_ids()
        cids = list(v.corner_table._cids)
        nudge = theme.LAP_SEEK_NUDGE_S
        seeks = []
        pane = v.video.pane
        real_seek = pane.seek

        def seek(t):        # the inert player emits no position: land the seek as a real one would
            seeks.append(t)
            real_seek(t)
            v._on_position(t)
        pane.seek = seek

        def row(lap):
            return v.table.table.model().index(v.table._row_for_lap(lap), 0)

        def click(lap):     # a plain click: the row becomes the whole selection, even if it was in it
            v.table.table.selectionModel().setCurrentIndex(
                row(lap), QItemSelectionModel.ClearAndSelect | QItemSelectionModel.Rows)

        def cmd_click(lap):
            v.table.table.selectionModel().select(
                row(lap), QItemSelectionModel.Toggle | QItemSelectionModel.Rows)

        def enter():
            if v.compare.active:
                v.video.compare_btn.click()
            v.table.select([valid[0]])
            v._on_laps_selected([valid[0]], seek=True)   # pane A opens on lap 1, pane B on best
            v.tick()                        # the seek lands before compare reads the playhead
            v.video.compare_btn.click()
            _wait(0.05)
            bar.clearMessage()
            seeks.clear()
            assert v.compare.active
            assert_one_story(win)
            return v.compare.lap_a, v.compare.lap_b

        a, b = enter()
        assert (a, b) == (valid[0], s.best_lap_id()), (a, b)   # every enter() opens on this pair
        pick = next(i for i in valid[5:] if i not in (a, b))
        best, cid = s.best_lap_id(), cids[2]
        start = s.lap_window(pick)[0] + nudge
        entry = s.corners.corner_entry_media_time(pick, cid)
        best_entry = s.corners.corner_entry_media_time(best, cid)
        coach = f"compare ended; jumped to C{cid} — Corners is showing lap {best + 1}, this "
        cases = [  # name, gesture, laps shown after, seek target, status
            ("table click", lambda: click(pick), [pick], start, compare_ended_notice([pick])),
            # The table shows the pair, so a ⌘-click adds to what is visible: pair + pick.
            ("cmd-click", lambda: cmd_click(pick), [a, b, pick],
             s.lap_window(min(a, b, pick))[0] + nudge, compare_ended_notice([a, b, pick])),
            ("MOMENTS Jump", lambda: v.stats_view.moment_jump.emit(pick, cid), [pick], entry,
             compare_ended_notice([pick])),
            ("Coaching Jump", lambda: v.opportunities.jump_requested.emit(cid, 0.0), [best],
             best_entry, coach),
            ("cue click", lambda: (click(pick), v.table.slow_corner_clicked.emit(cid)), [pick],
             start, compare_ended_notice([pick])),
        ]
        for name, gesture, shown, target, status in cases:
            enter()
            gesture()
            _wait(0.05)
            assert not v.compare.active, f"{name}: still comparing after the pick"
            assert_one_story(win)
            assert sorted(v.plots.selected_lap_ids()) == sorted(shown), name
            assert v.map._current_lap == min(shown), (name, v.map._current_lap, shown)
            assert seeks and abs(seeks[-1] - target) < 1e-9, (name, seeks, target)
            msg = bar.currentMessage()
            assert msg == status or (name == "Coaching Jump" and msg.startswith(status)), \
                (name, msg)
        # The arrow key: the next row down, as a click on it would be.
        a, b = enter()
        down = v.table._lap_id(v.table.table.currentIndex().row() + 1)
        v.table.table.setFocus()
        QTest.keyClick(v.table.table, Qt.Key_Down)
        _wait(0.05)
        assert not v.compare.active and v.plots.selected_lap_ids() == [down]
        assert bar.currentMessage() == compare_ended_notice([down]), bar.currentMessage()
        assert_one_story(win)
        # The pair's own laps are no pick: nothing moves, nothing is said, nothing seeks.
        a, b = enter()
        v.table.select([a])
        v.table.table.selectionModel().select(
            row(b), QItemSelectionModel.Select | QItemSelectionModel.Rows)
        _wait(0.05)
        assert v.compare.active and (v.compare.lap_a, v.compare.lap_b) == (a, b)
        assert v.plots.selected_lap_ids() == [a, b] and not seeks and bar.currentMessage() == ""
        assert_one_story(win)
        # The table shows the pair, and follows a pane repoint: a click on one pair row is a pick of
        # that one lap. Entered from lap 6 (6 vs best), pane A repointed to lap 3 → table 3 + best.
        v.video.compare_btn.click()
        click(valid[5])
        _wait(0.05)
        v.video.compare_btn.click()
        _wait(0.05)
        assert (v.compare.lap_a, v.compare.lap_b) == (valid[5], best), (v.compare.lap_a, best)
        assert sorted(v.table.selected_lap_ids()) == sorted([valid[5], best])
        v.video.paneRepointRequested.emit(0, valid[2])
        assert sorted(v.table.selected_lap_ids()) == sorted([valid[2], best])
        assert_one_story(win)
        bar.clearMessage()
        seeks.clear()
        click(valid[2])
        _wait(0.05)
        assert not v.compare.active and v.plots.selected_lap_ids() == [valid[2]]
        assert bar.currentMessage() == compare_ended_notice([valid[2]]), bar.currentMessage()
        assert seeks[-1] == s.lap_window(valid[2])[0] + nudge
        assert_one_story(win)
        # Turning compare off by its button puts back the pick from before it was turned on
        # (`enter()` picks lap 1 first): backing out puts you where you were.
        a, b = enter()
        v.video.compare_btn.click()
        assert v.plots.selected_lap_ids() == [valid[0]], v.plots.selected_lap_ids()
        assert v.table.selected_lap_ids() == [valid[0]], v.table.selected_lap_ids()
        assert_one_story(win)
        # Marks (a Marks row, the , / . keys): a mark in pane A's lap is pane A's own seek and
        # compare stays; anywhere else (pane B's lap included) it is a pick of the mark's lap.
        from studio import marks as marks_model

        def mark_in(lap, frac=0.5):
            w = s.lap_window(lap)
            return dict(id=f"m{lap}", t=w[0] + frac * (w[1] - w[0]), type=marks_model.TYPE_NOTE,
                        placed=True, note="here")
        a, b = enter()
        other = next(i for i in valid if i not in (a, b) and i > a)
        win._marks = [mark_in(other)]
        win._jump_to_mark(+1)               # . (and , : the same _jump_to_mark)
        _wait(0.05)
        assert not v.compare.active and v.plots.selected_lap_ids() == [other]
        assert seeks[-1] == win._marks[0]["t"] and v.map._current_lap == other
        assert bar.currentMessage().startswith("compare ended; "), bar.currentMessage()
        assert_one_story(win)
        a, b = enter()
        win._marks = [mark_in(a, 0.8)]
        win._jump_to_mark(+1)               # .
        _wait(0.05)
        assert v.compare.active and (v.compare.lap_a, v.compare.lap_b) == (a, b)
        assert seeks[-1] == win._marks[0]["t"]
        assert_one_story(win)
        win._marks = [mark_in(b)]
        win._on_mark_activated(f"m{b}")     # a Marks row in pane B's lap
        _wait(0.05)
        assert not v.compare.active and v.plots.selected_lap_ids() == [b]
        assert bar.currentMessage() == compare_ended_notice([b]), bar.currentMessage()
        assert seeks[-1] == win._marks[0]["t"] and v.map._current_lap == b
        assert_one_story(win)
        # After a pick ended it: the button is live and unchecked, C re-enters, R races.
        click(pick)
        _wait(0.05)
        assert v.video.compare_btn.isEnabled() and not v.video.compare_btn.isChecked()
        win.toggle_compare()
        assert v.compare.active
        click(valid[1])
        _wait(0.05)
        win.activateWindow()
        v.video.setFocus()      # an item view with focus takes letter keys for its own search
        _wait(0.05)
        QTest.keyClick(win, Qt.Key_R)
        _wait(0.05)
        assert v.is_racing(), ("R did not race after a pick ended compare", bar.currentMessage())
        v.end_lap_race()
        # A Lap race still ends compare, as before.
        enter()
        assert v.start_lap_race() and not v.compare.active
        v.end_lap_race()
        assert_one_story(win)
        # 200 seeded steps of everything above, mixed with toggles, pane repoints and races.
        rng = random.Random(570)

        def repoint():      # a pane picker: it never offers the lap the other pane holds
            if v.compare.active:
                side = rng.randrange(2)
                other = v.compare.lap_b if side == 0 else v.compare.lap_a
                v.video.paneRepointRequested.emit(side, rng.choice(
                    [i for i in valid if i != other]))
        def mark_row():
            m = mark_in(rng.choice(valid), rng.random())
            win._marks = [m]
            win._on_mark_activated(m["id"])
        steps = [
            mark_row,
            lambda: click(rng.choice(valid)),
            lambda: cmd_click(rng.choice(valid)),
            lambda: v.stats_view.moment_jump.emit(rng.choice(valid), rng.choice(cids + [None])),
            lambda: v.opportunities.jump_requested.emit(rng.choice(cids), 0.0),
            lambda: v.table.slow_corner_clicked.emit(rng.choice(cids)),
            lambda: v.video.compare_btn.click(),
            repoint,
            lambda: (v.compare.active and v.table.select([v.compare.lap_a, v.compare.lap_b]),
                     v.table._on_selection()),
            lambda: (v.start_lap_race(), v.end_lap_race()),
        ]
        for _ in range(200):
            rng.choice(steps)()
            _APP.processEvents()
            assert_one_story(win)
    print("ok compare: every lap pick leaves it and says so; the pair is no pick; one story "
          "over 200 seeded steps")


# --------------------------------------------------------------- Issue 1+3 real media (footage)
@_releases_what_it_builds
def test_real_media_pane_b_is_reference_at_lap_start():
    """REAL widgets on REAL media (the whole point — the fakes hid this): build a StudioWindow on
    the recording `PACER_GOLDEN_MP4` names, load the DIFFERENT recording `PACER_GOLDEN_REF_MP4`
    names as the reference, enter cross compare via the app path, pump the event loop until the
    async load + deferred seek settle, then assert the SECONDARY pane's actual QMediaPlayer source
    is one of the REFERENCE's chapter files (none of the primary's) resolved to the reference
    lap's CHAPTER + a global time ≈ the reference lap-window start. By default the pair is
    SD_19_09_26 against Sandown 3h: two recordings of ONE track, since a reference from another track
    is refused before pane B opens (`tests/_footage.pair`).

    A FOOTAGE_CHECK: its own CTest registration, reported SKIPPED without both recordings. Loading
    two chaptered recordings takes minutes; the headless tests above already cover the three
    fixes' logic, and this is the on-hardware proof. It used to hard-code D24 behind
    `PACER_D24_MEDIA=1`, with the primary on GX010060.MP4 — the chapter a dev tool overwrote."""
    import time

    prim_path, ref_path = _footage.pair()      # two recordings of one track (tests/_footage.py)
    prim = chapters.discover_siblings(prim_path)
    ref = chapters.discover_siblings(ref_path)
    prim_files = {os.path.realpath(p) for p in prim}
    ref_files = {os.path.realpath(p) for p in ref}
    assert not prim_files & ref_files, (
        f"PACER_GOLDEN_MP4 ({prim_path}) and PACER_GOLDEN_REF_MP4 ({ref_path}) are chapters of ONE "
        "recording — a cross-recording proof needs two, or it cannot tell pane B's file from pane A's")
    # The full StudioWindow needs a real decoder for this proof, so DROP the headless flag for it.
    os.environ.pop("PACER_NO_MEDIA", None)
    from studio.app import StudioWindow
    from studio.session import Session  # noqa: F401  (ensures the studio import graph is built)

    def pump(secs):
        end = time.time() + secs
        while time.time() < end:
            _APP.processEvents()
            time.sleep(0.01)

    win = StudioWindow(prim)
    win.resize(1440, 900)
    win.show()
    # C1: Session.load now runs on a worker QThread, so the session isn't ready synchronously after
    # __init__ — pump until it settles (bounded) before touching win.session.
    deadline = time.time() + 60.0
    while win.view is None and time.time() < deadline:
        _APP.processEvents()
        time.sleep(0.01)
    assert win.view is not None, "primary recording load did not complete"
    # Both recordings WHOLE: a footage check never measures what is left after a skipped chapter.
    chapters.whole_or_raise(win.session, "the primary recording")
    reason = win.session.load_reference(ref)
    assert reason is None, f"reference refused: {reason}"
    chapters.whole_or_raise(win.session.reference_session(), "the reference recording")
    win._update_reference_status()
    # The compare controller and the video panes live on the window's CentralView (`win.view`),
    # which F7 extracted on 2026-06-19. This check read them off the window itself until G2 ran it
    # for real three months later: every run in between was skipped, so the AttributeError it had
    # been waiting to raise never surfaced.
    assert win.view.compare.enter_cross() is True

    ref_lap = win.session.reference_lap_id()
    win_b = win.session.reference_session().lap_window(ref_lap)
    sec = win.view.video.secondary
    assert sec is not None
    # Pump until the deferred seek lands (bounded — not an unbounded sleep).
    landed = False
    for _ in range(25):
        pump(1.0)
        if sec._pending is None and sec.current_global_time() > 1.0:
            landed = True
            break
    assert landed, "the reference pane never resolved its lap-start seek"
    src = os.path.realpath(sec.player.source().toLocalFile())
    assert src in ref_files and src not in prim_files, (
        f"pane B is not a reference file: {src} (reference chapters {sorted(ref_files)})")
    src = os.path.basename(src)
    gl = sec.current_global_time()
    assert abs(gl - win_b[0]) < 1.0, (gl, win_b[0])
    # Restore the flag for any subsequent tests in the module.
    os.environ["PACER_NO_MEDIA"] = "1"
    print(f"test_real_media_pane_b_is_reference_at_lap_start OK: pane B={src} "
          f"global={gl:.2f}s vs lap start {win_b[0]:.2f}s")


def _run_all():
    setup_module()
    test_enter_cross_keeps_pane_b_on_reference_source()
    test_same_recording_compare_still_uses_primary_source()
    test_panespec_round_trips_onto_each_pane()
    test_compare_splitter_equal_and_draggable()
    # SW3 (design wave 2): the pane splitter's floor and its even split, both swept at 1 px.
    test_sw3_01_no_handle_position_can_empty_a_pane()
    test_sw3_01_the_floor_costs_the_panel_no_minimum_width()
    test_sw3_03_an_even_split_stays_even_across_a_resize()
    test_deferred_seek_waits_for_the_right_chapter_file()
    test_source_is_chapter_headless_null_player_is_true()
    # D6: slider range reconciles the GPMF metadata total with the real video duration.
    test_d6_slider_range_uses_real_video_when_longer_than_gpmf()
    test_d6_slider_range_keeps_gpmf_when_video_shorter()
    test_d6_chaptered_sums_observed_with_gpmf_fallback()
    test_d6_compare_mode_does_not_widen_lap_window()
    # D1: the global slider + ←/→ arrows fan the seek out to pane B (distance-lock entry point).
    test_d1_slider_move_fans_out_to_pane_b_in_compare()
    test_d1_step_routes_through_fanout()
    test_fullscreen_button_present_and_emits_video_focus_intent()
    # B25 (QA sweep 2026-09-01): the transport chrome's layout, state and keyboard reach. These
    # apply the real theme, so they run after the geometry-agnostic wiring tests above.
    test_l8_01_compare_strip_never_overlaps_and_keeps_the_lap_time()
    test_the_seam_delta_is_mounted_with_the_two_panes_and_only_with_them()
    test_l8_01_narrow_strip_falls_back_to_the_short_role_word()
    # D3 (design wave 2): the pane strip is a themed BAR, one form for both panes, and the picker's
    # width floor is capped by the pane it lives in rather than by a constant.
    test_the_compare_strip_is_a_bar_and_both_panes_wear_the_same_one()
    test_each_pane_says_its_speed_beside_its_delta_and_yields_by_hiding()
    test_the_picker_is_capped_by_its_pane_not_by_a_constant()
    test_the_transport_is_on_the_bar_system()
    test_the_panel_says_it_changed_mode_and_the_bar_says_what_it_spans()
    test_l8_02_lap_ruler_decimates_instead_of_hatching()
    test_l8_03_fullscreen_button_is_disabled_while_comparing()
    test_l8_07_scrub_slider_clears_the_hit_target_floor()
    test_ia_06_compare_button_carries_a_visible_label()
    test_u9_04_f_key_reaches_the_video_focus_gesture()
    test_a_double_click_on_the_video_while_comparing_says_why_as_f_does()
    test_l9_02_overlay_target_rect_agrees_with_the_dials_own_minimum()
    test_a_lap_pick_during_compare_leaves_it_and_the_window_tells_one_story()
    test_leaving_compare_gives_back_everything_it_made()
    teardown_module()   # nothing a test built or showed is still alive
    print("ALL VIDEO-VIEW COMPARE TESTS PASSED")


# Its own CTest registration, `footage.<name>` (tests/_footage.py): reported SKIPPED by name
# without its two recordings, and not part of `_run_all`.
FOOTAGE_CHECKS = (test_real_media_pane_b_is_reference_at_lap_start,)


if __name__ == "__main__":
    if _footage.requested():
        sys.exit(_footage.run(FOOTAGE_CHECKS))
    _run_all()
