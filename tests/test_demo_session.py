"""`pixi run studio -- --demo` with no footage of your own (board review UX-1, CEO-2, R8).

Until this file, an evaluator who cloned the repo could not see a single lap: the bundled clip has
none and `--demo` downloaded an asset that was never uploaded. The demo is now SYNTHETIC — generated,
not filmed (`studio/dev/make_demo.py`) — and it must open as the product at its best: laps, VERIFIED
timing, a ranked Coaching page. Network-free; everything the app resolves lands in this test's jail.

  1. THE CODE STILL MAKES THE PUBLISHED DEMO: the demo's true lap times are the ones the pinned
     demo-data pre-release (`studio/demo._DEMO_TAG`) was generated with
     (`make_demo.PUBLISHED_LAP_MS`), timed at the built-in line.
  2. THE BUILT-IN TRACK IS THE DEMO'S CIRCUIT: `track_db`'s "Synthetic demo circuit" is exactly
     `make_demo.track_entry()`, and the test recording `synth_gopro` writes at its own ORIGIN stays
     an UNKNOWN track (it exists to exercise that path).
  3. `--demo` OPENS IT VERIFIED: the demo — its telemetry under the flat placeholder picture, since
     nothing here decodes a frame — is cached where `--demo` caches it; `resolve_demo_recording`
     finds it offline and the real `StudioWindow` opens it offscreen: >= 7 valid laps, timing
     verified on the built-in circuit, no provisional banner or "unknown track" notice, a ranked
     Coaching row, and a window title that says the recording is synthetic. And THE DEBRIEF MAKES
     THE PLANTED CALL (`make_demo.DEMO_HABIT`, FOLLOW-6): its corner is ranked first, worth
     >= 0.30 s, matched on >= 3 laps, >= 5x the next row, first of the three on the focus list —
     and the best lap stands >= 0.10 s clear of the next, so the default compare reads a gap (v1:
     four corners inside 0.05 s, the two fastest laps 0.002 s apart).
  4. THE PICTURE: two payloads render to exactly 60 frames at 29.97 fps with no B-frames (the frame
     contract `synth_gopro` builds the video trak on), and the label is on the frame in its amber.

Run: python tests/test_demo_session.py   (~10 s; the pixi env's ffmpeg writes the video traks)
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")
_REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, _REPO)

import numpy as np  # noqa: E402

from studio import app_support, demo, track_db  # noqa: E402
from studio.dev import make_demo as md  # noqa: E402
from studio.dev import synth_gopro as sg  # noqa: E402

MIN_LAPS = 7          # the board's success measure (R8): >= 7 valid laps
SEED_TOL_DEG = 2e-7   # the entry is rounded to 1e-7 deg (~1 cm); allow one ulp of that each way


def _ffmpeg(tool: str = "ffmpeg") -> str:
    """The pixi env's ffmpeg/ffprobe, found the way synth_gopro finds ffmpeg."""
    found = shutil.which(tool) or shutil.which(tool, path=os.path.join(sys.prefix, "bin"))
    assert found, f"{tool} not found (the pixi env provides it)"
    return found


def _seed_entry() -> dict:
    hit = [e for e in track_db.SEED if e["name"] == md.DEMO_TRACK_NAME]
    assert len(hit) == 1, f"{md.DEMO_TRACK_NAME!r} is not ONE built-in track: {hit}"
    return hit[0]


def test_the_code_still_makes_the_published_demo():
    truth = md.simulate()
    got = tuple(int(round(t * 1000)) for t in truth.lap_times(_seed_entry()["start"]))
    assert got == md.PUBLISHED_LAP_MS, (
        f"the generator no longer makes the demo that was published ({demo._DEMO_TAG}): re-publish "
        f"it under a new tag and re-pin studio/demo.py, or keep the change off the demo.\n  now "
        f"{got}\n  published {md.PUBLISHED_LAP_MS}")
    assert len(got) >= MIN_LAPS


def test_the_built_in_track_is_the_demo_circuit():
    seed, want = _seed_entry(), md.track_entry()
    for key in ("centroid", "bbox", "start"):
        a, b = np.ravel(seed[key]), np.ravel(want[key])
        assert a.shape == b.shape and np.abs(a - b).max() <= SEED_TOL_DEG, (key, seed[key], want[key])
    assert seed["sectors"] == [] and track_db.is_builtin(md.DEMO_TRACK_NAME)
    # One name, one source: the track DB owns it, the generator reads it, and the saved-tracks
    # manager lists the circuit only while the demo is open (LEFT-28, tests/test_track_db.py).
    assert md.DEMO_TRACK_NAME == track_db.DEMO_TRACK_NAME
    assert track_db.is_demo_only(md.DEMO_TRACK_NAME)
    with tempfile.TemporaryDirectory() as d:
        db = os.path.join(d, "tracks.json")                       # never written: a first-ever run
        hit = track_db.detect(*seed["centroid"], db)
        assert hit is not None and hit["name"] == md.DEMO_TRACK_NAME, hit
        # The B1a test recording sits at synth_gopro.ORIGIN and must stay an unknown circuit.
        c = sg.build_circuit()
        lat, lon = sg.to_latlon(c.x, c.y, sg.ORIGIN)
        anchor = ((lat.min() + lat.max()) / 2, (lon.min() + lon.max()) / 2)
        assert track_db.detect(*anchor, db) is None, "the demo circuit swallowed synth_gopro.ORIGIN"
        assert not os.path.exists(db)


class _Window:
    """The real StudioWindow on `paths`, offscreen, with any modal failing the test instead of
    blocking it forever (a test that can only fail by hanging is a weak one)."""

    def __init__(self, paths):
        from PySide6.QtWidgets import QApplication, QMessageBox

        from studio.app import StudioWindow

        self.app = QApplication.instance() or QApplication([sys.argv[0]])

        def fail(*args, **kwargs):
            raise AssertionError(f"a modal dialog opened on the demo: {args[1:3]}")

        QMessageBox.critical = QMessageBox.warning = QMessageBox.information = fail
        QMessageBox.exec = lambda box, *a: fail(None, box.windowTitle(), box.text())
        self.win = StudioWindow(paths)
        deadline = time.time() + 60.0
        while self.win.view is None and time.time() < deadline:
            self.app.processEvents()
            time.sleep(0.01)
        assert self.win.view is not None, "the demo did not finish loading within 60 s"
        self.app.processEvents()

    def close(self):
        self.win.close()
        self.app.processEvents()


def _assert_the_planted_call(s, ranked, shortlist):
    """The demo's debrief finds the habit `make_demo.DEMO_HABIT` planted, by the margins FOLLOW-6
    asked for (measured on v2: C1 0.361 s, 6 of 14 laps at the best lap's time, 9.9x the next row,
    best lap 0.215 s clear). v1 had no habit: C7 led at 0.046 s and its best two laps sat 0.002 s
    apart, which is what an evaluator saw — a debrief with nothing to say."""
    habit, top = md.DEMO_HABIT, ranked[0]
    assert top.cid == habit.cid == 1, (
        f"the planted C{habit.cid} habit is not the first ranked row: "
        f"{[(r.cid, round(r.time_lost, 3)) for r in ranked]}")
    assert top.time_lost >= 0.30, f"C{top.cid} is worth only {top.time_lost:.3f} s"
    assert top.evidence.reach_laps >= 3 and top.evidence.reach == "repeat", top.evidence
    # C1 is the ONE ranked corner (cool/coaching-ranks-past-the-step). Before it C2, C7 and C4 ranked
    # behind it at +0.04 / +0.03 / +0.03 s (C1 was 9.9x the next); each is inside the 0.07 s timing
    # step, so each is held back as level now, its reason still naming no cause (never consistency,
    # cool/coaching-level-step).
    assert [r.cid for r in ranked] == [habit.cid], [(r.cid, round(r.time_lost, 3)) for r in ranked]
    rows = s.coaching_opportunities().rows
    # The rows the step ALONE holds back (they ranked before it); since cool/level-is-level C6
    # (+0.03 s, one lap at its target) reads level too, where it read one-off.
    held = [r for r in rows if r.evidence.abstain == "level" and r.evidence.reach_laps >= 2
            and r.time_lost >= 0.5 * r.evidence.iqr]
    assert [r.cid for r in held] == [2, 7, 4], held
    assert [r.cid for r in rows if r.evidence.abstain == "level"] == [2, 7, 4, 6], rows
    assert all(r.reason.kind == "level" and r.time_lost < 0.07 for r in held), held
    # As sharp as the old margin: C1 is at least 9x its best level row (0.361 against 0.036 s), and
    # the one row past the step that is not ranked is C3, held back for having no second lap at
    # its target, at under a quarter of C1. (Since cool/coaching-reach-within-the-step a one-lap
    # target ranks when the typical pass loses the step to the next-quickest pass too: C3's +0.08 s
    # is 0.05 s behind its next-quickest, so it stays held back.)
    assert top.time_lost >= 9 * max(r.time_lost for r in held), (top.time_lost, held)
    past = [r for r in rows if r.cid != top.cid and r.time_lost >= 0.07]
    assert [(r.cid, r.evidence.abstain) for r in past] == [(3, "one_off")], past
    assert past[0].time_lost < top.time_lost / 4, past
    # The debrief pre-promotes its shortlist onto the focus list: C1 alone. README's and FIRST_LAP's
    # alt text for docs/media/debrief.png says "the three corners Pacer put on the focus list" until
    # that still is re-captured.
    assert shortlist == [habit.cid], shortlist
    times = sorted(s.lap_time(i) for i in s.valid_lap_ids())
    # The compare's default pair is the best lap and the next-fastest: both CLEAN laps here, so the
    # compare reads a real gap, but not the habit's — it is not at C1.
    assert times[1] - times[0] >= 0.10, f"the two fastest laps are {times[1] - times[0]:.3f} s apart"


def test_demo_opens_verified_in_the_real_window():
    cache = demo.demo_cache_path()
    assert not os.path.realpath(cache).startswith(os.path.realpath(app_support.real_dir())), \
        f"the demo cache resolved into the owner's app-support: {cache}"
    os.environ.pop("PACER_DEMO_MP4", None)
    assert demo.resolve_demo_recording(allow_download=False) is None, "a demo was already cached"
    truth = md.make(cache, render=False)
    path = demo.resolve_demo_recording(allow_download=False)
    assert path == cache, (path, cache)
    assert demo.demo_available(), "a cached demo must offer the welcome screen's Open demo button"

    w = _Window([path])
    try:
        s = w.win.session
        valid = s.valid_lap_ids()
        print(f"  {len(valid)} valid laps on {s.track_name!r}, verified={s.timing_verified}, "
              f"clock {s.timing_quality.clock}")
        assert s.timing_verified, f"the demo opened with PROVISIONAL timing (track {s.track_name!r})"
        # No missing fix at its lines: no lap ⚠, and so no lap vote making the demo read low.
        assert not s.dropout_lap_ids() and not s.timing_quality.degraded, (
            s.dropout_lap_ids(), s.timing_quality.concerns())
        assert s.track_name == md.DEMO_TRACK_NAME, f"the demo circuit was not detected: {s.track_name}"
        assert len(valid) >= MIN_LAPS, f"{len(valid)} valid laps, the board asked for >= {MIN_LAPS}"
        assert len(valid) == truth.laps, (len(valid), truth.laps)
        assert w.win.view.provisional_banner.isHidden(), "the provisional banner is on screen"
        notice = w.win._session_notice() or ""
        assert "unknown track" not in notice, notice
        ranked = s.coaching_opportunities().ranked_rows()
        print(f"  coaching: {[(r.cid, round(r.time_lost, 3)) for r in ranked]}")
        assert ranked, "the demo's Coaching page ranks nothing"
        _assert_the_planted_call(s, ranked, w.win.view.opportunities.shortlist_cids())
        assert "synthetic" in w.win.windowTitle(), w.win.windowTitle()
        # Tracks… on the open demo lists its circuit (hidden otherwise, LEFT-28): a built-in with
        # nothing to rename or delete, read through the real window's session.
        demo_rows = [r for r in w.win.library_ctl._track_rows() if r["name"] == md.DEMO_TRACK_NAME]
        assert demo_rows == [{"name": md.DEMO_TRACK_NAME, "builtin": True, "editable": False,
                              "sectors": 0}], demo_rows
    finally:
        w.close()


def test_the_picture_keeps_the_frame_contract_and_says_synthetic():
    truth = md.simulate()
    with tempfile.TemporaryDirectory() as d:
        clip = os.path.join(d, "clip.mp4")
        md.render_video(clip, truth, 100, 2, _ffmpeg())
        probe = json.loads(subprocess.run(
            [_ffmpeg("ffprobe"), "-v", "error", "-count_frames", "-select_streams", "v:0",
             "-show_entries", "stream=nb_read_frames,r_frame_rate,has_b_frames,width,height",
             "-of", "json", clip], capture_output=True, text=True, check=True).stdout)["streams"][0]
        assert (int(probe["nb_read_frames"]), probe["r_frame_rate"]) == \
            (2 * sg.FRAMES_PER_PAYLOAD, "30000/1001"), probe
        assert int(probe["has_b_frames"]) == 0, probe
        raw = subprocess.run([_ffmpeg(), "-v", "error", "-i", clip, "-frames:v", "1", "-f", "rawvideo",
                              "-pix_fmt", "rgb24", "-"], capture_output=True, check=True).stdout
    frame = np.frombuffer(raw, np.uint8).reshape(md.H, md.W, 3).astype(int)
    title = frame[40:84, 40:520]                                    # "SYNTHETIC DEMO SESSION"
    amber = (title[..., 0] > 200) & (title[..., 1] > 130) & (title[..., 2] < 90)
    assert amber.sum() > 2000, f"the SYNTHETIC label is not on the frame ({amber.sum()} amber px)"


def _run_all():
    for fn in (test_the_code_still_makes_the_published_demo,
               test_the_built_in_track_is_the_demo_circuit,
               test_demo_opens_verified_in_the_real_window,
               test_the_picture_keeps_the_frame_contract_and_says_synthetic):
        t0 = time.time()
        fn()
        print(f"ok {fn.__name__} ({time.time() - t0:.1f} s)")


if __name__ == "__main__":
    _run_all()
