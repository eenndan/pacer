"""The export's progress bar and its stall watchdog (X1), on the mocked render loop: what the bar
means (it reaches its total before the encoder is finalized; a single lap fills by TIME), and a
watchdog whose limit is a floor that scales with the render's own pace — a slow but healthy
render survives what a constant limit would kill, and a wedge behind a slow start is still
caught at the floor.

Moved unchanged out of tests/test_export_video.py (cool/ci-under-45s-each), whose mocked pipeline
(`_patch_pipeline`, `StubSession`) and restore fixture (`_Restore`) these use, imported. WHY A
FILE OF ITS OWN: test_export_video was the fourth-largest registration in CI (51 s at -j3, ~32 s
alone on the dev Mac, 2026-12-13) and these five are ~14 s of it, nearly all of it the wall clock
the watchdog is ABOUT (a 1.5 s hiccup against a 0.5 s supervisor poll): CI bin-packs
registrations, not tests.

Run: QT_QPA_PLATFORM=offscreen python tests/test_export_watchdog.py
"""
import os
import sys
import threading
import time
import types

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

# The conftest's `monkeypatch_restore` fixture runs a test that names it inside THIS module's
# `_Restore()`: the export-video one, which puts back every `studio.export_video` global the mocks
# below replace.
from test_export_video import (  # noqa: E402
    StubSession,
    _patch_pipeline,
    _Restore,
    monkeypatch_restore,
)

from studio import export_video as ev  # noqa: E402


# ----------------------------------- X1: what the bar means, and a watchdog that scales
def _mini_spec(**cfg_kw):
    """The spec every X1 mocked render below uses: a 1.0 s window which, at the fake probe's 60 fps
    source with `fps_cap` off, plans exactly 60 frames.

    The frame COUNT is deliberately not a parameter. A spec that plans more frames than the fake
    decoder serves raises `TruncatedRenderError` — correctly, because that IS a clip that ends
    early — and that is a different failure from the one each test below is about."""
    s = StubSession(lap_id=2, t0=0.0, dur=1.0, n=200)
    cfg = ev.OverlayConfig(out_height=120, fps_cap=None, encoder="libx264", workers=1, **cfg_kw)
    out_w, out_h = ev.output_size(3840, 2160, cfg)
    spec = ev.ExportSpec(src_path="/in.MP4", out_path="/out.mp4", lap_id=2, t0=0.0, t1=1.0,
                         config=cfg)
    return s, spec, out_w * out_h * 3


def test_the_stall_limit_is_a_floor_that_scales_with_the_renders_own_pace(monkeypatch_restore):
    """The watchdog's limit is `max(floor, multiple x this render's own mean cost per frame)`.

    A CONSTANT IS WRONG AT BOTH ENDS, which is the whole point: large enough never to kill a
    legitimately slow export, it is far too slack to catch a wedge in a fast one. Measured over 11
    real D24 exports (1080p/2160p x VideoToolbox/libx264 x interior/seam laps) the worst gap
    between consecutive frames was 0.783 s and the per-frame median ran 0.018-0.064 s — so the
    shipped 30 s was ~38x the worst real stall, and at every one of those configurations the 10 s
    floor governs while the multiple only takes over past ~0.167 s per frame.

    The cost per frame is read off the WRITE clock: frames the encoder took, timed from the first
    of them, and trusted only once `_WATCHDOG_PACE_FRAMES` intervals are in
    (`test_a_wedge_behind_a_slow_start_is_caught_at_the_floor` is why). Asserted on the pure rule,
    at the boundaries a real render cannot be steered to."""
    s, spec, fb = _mini_spec(watchdog_timeout=10.0, watchdog_frame_multiple=60.0)
    _patch_pipeline(None, fb, nframes=60)
    r = ev.Renderer(s, spec)
    n = ev._WATCHDOG_PACE_FRAMES

    def limit(written, first_write_t, last_write_t):
        r._written, r._first_write_t, r._last_progress_t = written, first_write_t, last_write_t
        return r._stall_limit()

    # Before the first frame there is no rate to measure, so the floor stands — and it is the floor
    # that has to cover the ffmpeg spawn and the seek (worst measured: 0.674 s).
    assert limit(0, 0.0, 100.0) == 10.0

    # A fast render (0.02 s/frame, the 1080p VideoToolbox median): 60 x 0.02 = 1.2 s < the floor.
    assert limit(101, 100.0, 102.0) == 10.0

    # A slow one (0.5 s/frame — 7.8x the slowest configuration measured): the render's own pace
    # raises its own limit, which is what stops a long export being killed for being long.
    assert abs(limit(101, 100.0, 150.0) - 30.0) < 1e-9

    # ...once it IS a pace: `n` intervals at 0.5 s scale the limit, and one fewer does not.
    assert abs(limit(n + 1, 100.0, 100.0 + 0.5 * n) - 30.0) < 1e-9
    assert limit(n, 100.0, 100.0 + 0.5 * (n - 1)) == 10.0

    # Either knob at zero is the documented off switch (cancel still works).
    r._watchdog_multiple = 0.0
    assert limit(101, 100.0, 150.0) == 10.0
    r._watchdog_timeout = 0.0
    assert limit(101, 100.0, 150.0) == 0.0
    print("ok stall limit: a floor that scales with the render's own pace")


def test_a_slow_but_healthy_render_survives_a_stall_guard_a_constant_would_trip(monkeypatch_restore):
    """REGRESSION — a render that is merely SLOW must not be aborted, and the INVERSE CONTROL runs
    first so the guard cannot be vacuous.

    The fake decoder hands over a frame every 0.05 s and takes 1.5 s for one of them — a hiccup of
    the shape measured on real media (worst single gap on D24: 0.783 s against a 0.018 s median),
    enlarged so the control is DETERMINISTIC: the supervisor polls every 0.5 s, so a stall only
    reliably trips a limit L when it lasts longer than the poll interval plus L. At 0.6 s and
    L=0.25 s the poll could straddle the hiccup and miss it, which it did.

    With a CONSTANT 0.25 s limit the hiccup is indistinguishable from a wedge and the export dies;
    with the limit scaled to the render's own pace (60 x ~0.05 s = ~3.0 s, twice the hiccup) it is
    plainly just a slow frame. Neither run can false-trip on the ordinary frames, which are only
    0.05 s apart.

    It asserts the failure DIRECTLY in both directions rather than relying on a timeout, so a
    broken subject fails fast and says what broke instead of hanging."""
    slow = dict(nframes=60, frame_delay=0.05, slow_at=40, slow_delay=1.5)

    # --- INVERSE CONTROL: the old fixed-limit behaviour, reproduced by pinning the limit ---
    s, spec, fb = _mini_spec(watchdog_timeout=0.25, watchdog_frame_multiple=60.0)
    _patch_pipeline(None, fb, **slow)
    fixed = ev.Renderer(s, spec)
    fixed._stall_limit = lambda: 0.25         # what a constant watchdog does
    raised = None
    try:
        fixed.run(chunk=1)
    except BaseException as exc:  # noqa: BLE001
        raised = exc
    assert raised is not None, (
        "the inverse control did not trip: a 1.5 s hiccup under a constant 0.25 s limit must be "
        "killed, or this test proves nothing about the scaled limit below")
    assert "stalled" in str(raised).lower(), str(raised)

    # --- the shipped behaviour: the same render, the same hiccup, the same floor ---
    s2, spec2, fb2 = _mini_spec(watchdog_timeout=0.25, watchdog_frame_multiple=60.0)
    _patch_pipeline(None, fb2, **slow)
    res = ev.Renderer(s2, spec2).run(chunk=1)
    assert res.frames == 60, f"a slow but healthy render was cut short at {res.frames} of 60"
    print("ok slow render: survives a hiccup a constant limit would have called a wedge")


class _WedgingEncoder:
    """A stand-in encoder that takes `take` frames and then stops reading, as a hung VideoToolbox
    session does: the next write blocks until the supervisor kills the process, then fails as a
    killed ffmpeg's pipe does. The block is bounded, so a watchdog that never fires fails the test
    instead of hanging it."""

    def __init__(self, take):
        self.taken, self._take = 0, take
        self.returncode = None
        self.killed = threading.Event()
        self.stdin = types.SimpleNamespace(write=self._write, flush=lambda: None,
                                           close=lambda: None)

    def _write(self, _frame):
        if self.taken < self._take:
            self.taken += 1
            return
        self.killed.wait(60.0)
        raise BrokenPipeError(32, "Broken pipe")

    def kill(self):
        self.killed.set()

    def wait(self, *a, **k):
        return 0


def test_a_wedge_behind_a_slow_start_is_caught_at_the_floor(monkeypatch_restore):
    """REGRESSION — CI, twice on 2026-09-26: "watchdog took too long to fire (70.2s > 30s)" and
    "(68.8s > 30s)", for a wedge the test's 3 s floor should have caught.

    The limit's pace was the PAINTER's frame count over the time since the render STARTED. On the
    pipelined pump the painter gets two more frames out, into the writer's hands, behind an encoder
    that has stopped reading, so a wedge early in a render divided the start-up (ffmpeg's spawn,
    the seek, the first decode) by a handful of frames and called that the render's pace. With two
    frames queued, the ~2.2 s start-up the CI failures imply is a 60 x 2.2 / 2 = 66 s limit. The
    pace is now timed on frames the encoder TOOK, from the first of them, and trusted only after
    `_WATCHDOG_PACE_FRAMES` intervals, so the floor governs a wedge this early.

    Here the decoder's first frame takes 1.0 s, the encoder takes three frames and wedges, and the
    floor is 3 s: the first frame lands 2 s inside the floor, so a loaded runner still reaches the
    wedge. Before the fix the supervisor fired with 60 x (1.23 s over the six frames the painter
    got out) = 12.3 s. Asserted on the limit that fired and the frames counted, not on the wall
    clock of a shared runner."""
    floor, first, take = 3.0, 1.0, 3
    s = StubSession(lap_id=2, t0=0.0, dur=1.0, n=200)
    cfg = ev.OverlayConfig(out_height=120, fps_cap=None, encoder="libx264", hwaccel_decode=False,
                           workers=None, watchdog_timeout=floor, watchdog_frame_multiple=60.0)
    out_w, out_h = ev.output_size(3840, 2160, cfg)
    spec = ev.ExportSpec(src_path="/in.MP4", out_path="/out.mp4", lap_id=2, t0=0.0, t1=1.0,
                         config=cfg)
    _patch_pipeline(None, out_w * out_h * 3, nframes=60, slow_at=0, slow_delay=first)
    r = ev.Renderer(s, spec)
    assert r._pipelined, "the queued frames that hid the wedge are the pipelined pump's"
    enc = _WedgingEncoder(take=take)
    real_start = r._start

    def wedge_start():
        real_start()
        r._enc = enc        # looked up per write, so the writer thread feeds this one
    r._start = wedge_start
    t0 = time.monotonic()
    raised = None
    try:
        r.run(chunk=4)
    except BaseException as exc:  # noqa: BLE001
        raised = exc
    dt = time.monotonic() - t0
    assert isinstance(raised, RuntimeError) and "stalled" in str(raised), repr(raised)
    assert enc.taken == take, f"the encoder took {enc.taken} frames; the wedge comes after {take}"
    assert r._stall_limit_used == floor, (
        f"a wedge after {take} frames behind a {first} s first frame was given "
        f"{r._stall_limit_used:.1f} s on a {floor} s floor (it fired after {dt:.1f} s, with "
        f"{r._i} frames painted): the start-up was counted as the render's pace")
    assert r._written == take, f"the watchdog counted {r._written} frames; the encoder took {take}"
    print(f"ok early wedge: caught at the {floor} s floor after {dt:.1f} s ({r._i} frames "
          f"painted, {take} taken)")


def test_the_bar_reaches_its_total_before_the_encoder_is_finalized(monkeypatch_restore):
    """REGRESSION — every frame is written, and the file is not finished. The renderer must report
    the completed count BEFORE it closes the encoder's stdin and waits for the trailer.

    Measured on D24, that wait is 1.6-5.7 s — 12.1 % of one 2160p export's whole wall clock — and
    nothing was reported across it. Worse, the last report before it was whatever the final CHUNK
    boundary happened to be: 60 frames pumped 48 at a time reports 48 and then goes quiet, so a
    real 2047-frame lap froze at 2016 (98.5 %) for the entire mux while the caption claimed about a
    second was left. The bar must reach its own maximum when the last frame is written."""
    s, spec, fb = _mini_spec()
    _patch_pipeline(None, fb, nframes=60)
    r = ev.Renderer(s, spec)
    assert r.total_frames == 60
    assert 60 % 48, "the point of this test is a total that is NOT a whole number of chunks"

    seen = []
    real_finish = r._finish
    marks = {}

    def spy_finish():
        marks.setdefault("reports_before_finish", len(seen))
        return real_finish()
    r._finish = spy_finish
    r.run(progress=lambda d, t: seen.append((d, t)), chunk=48)

    before = seen[: marks["reports_before_finish"]]
    assert before, "nothing at all was reported before the encoder was finalized"
    assert (60, 60) in before, (
        f"the bar never reached its total before the mux began: reports before finalize were "
        f"{before} — a dialog frozen short of the end for the whole write")
    assert before[-1] == (60, 60), (
        f"the last thing said before the mux was {before[-1]}, not the completed count")
    print(f"ok finalize: bar reaches 60 of 60 before the mux (reports before finalize: {before})")


def test_the_single_lap_progress_fill_is_a_time_fraction(monkeypatch_restore):
    """The burned single-lap fill means ELAPSED TIME, and this pins it so it cannot be swapped.

    It is deliberately NOT the compare export's bar, which is a normalized DISTANCE (see
    `export_compare.ComparePainter._paint_progress`): this fill sits under the lap CLOCK in the
    same pill, so it has to agree with the number printed on top of it, while a compare frame has
    two clocks and only the track position is shared. Over all 103 valid laps of both D24
    recordings the two fractions differ by a median 3.47 % / 3.13 % of the bar and by up to 8.93 %
    (0060 lap 20), and NEITHER ever steps backwards — two honest answers to two questions.

    The lap below is built so the distinction is unmissable: the kart covers a quarter of the lap
    in the first half of the LAP TIME and three quarters in the second, so at half time the time
    fraction is 0.50 and the distance fraction is 0.25."""
    class _Lap:
        """Only what `_strip_runs` reads: the lap's window on the telemetry clock."""

        @staticmethod
        def lap_window(_lap_id):
            return (100.0, 200.0)

    def frac_at(t, started=True):
        vals = ev.OverlayValues(t=t, lap_id=1, speed_kmh=None, delta_s=None, g=None,
                                marker_index=None, lap_started=started, lap_finished=False)
        runs = ev._strip_runs(_Lap(), vals, 100.0, False, "standard")
        assert runs is not None
        return runs[3]

    assert frac_at(100.0) == 0.0
    assert abs(frac_at(150.0) - 0.50) < 1e-9, frac_at(150.0)
    assert abs(frac_at(175.0) - 0.75) < 1e-9, frac_at(175.0)
    assert frac_at(200.0) == 1.0, "the fill must be full at the flag"

    # Clamped at BOTH ends: a lead-in cannot drive it negative and a lead-out cannot overrun it.
    assert frac_at(80.0, started=False) == 0.0, "the fill ran before the start line"
    assert frac_at(260.0) == 1.0, "the fill overran the flag through the lead-out"

    # Monotonic, which is the honesty claim that survives whatever it MEANS.
    steps = [frac_at(t) for t in [100.0 + i * (100.0 / 120.0) for i in range(121)]]
    assert all(b >= a for a, b in zip(steps, steps[1:], strict=False)), "the fill moved backwards"

    # ...and it is emphatically not the distance fraction on this lap: a quarter of the distance is
    # covered in the first half of the time, so the two differ by 25 points of the bar at half time.
    assert abs(frac_at(150.0) - 0.25) > 0.2, (
        "the fill tracks distance, not the clock printed on top of it")
    print("ok single-lap fill: a clamped, monotonic TIME fraction")


# Each is its own CTest registration, `footage.<name>` (tests/_footage.py), so a machine without a
# recording reports them SKIPPED by name — they are not in this file's ordinary run or its count.


if __name__ == "__main__":
    import inspect
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        if "monkeypatch_restore" in inspect.signature(t).parameters:
            with _Restore():
                t(monkeypatch_restore)
        else:
            t()
        print(f"ok  {t.__name__}")
    print(f"\nALL {len(tests)} export-watchdog tests passed")
