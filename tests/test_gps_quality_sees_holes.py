"""The GPS-quality strip sees the holes the dropout ⚠ flags.

WHY THIS FILE EXISTS. The strip under the scrub bar grades each second by the fixes that LANDED in
it, and it bins them on the naive media clock, which spreads each GPMF payload's fixes evenly over
its second. So a hole the receiver never filled was invisible to it: on a recording with 0.6 s
holes on five of six laps (#814's review), DATA TRUST said "GPS dropout: at 5 of 6 laps", Timing
said the lap times "can't be trusted enough to judge a PB", and two rows below "GPS quality good
over all 6:09 of the footage" — a claim about every second that the app's own ⚠ contradicts. The
scrub bar painted all of it green, and its tooltip said the same sentence.

The ruling (cool/gps-quality-sees-holes): ONE definition of a hole, the ⚠'s own
(`Session.lap_dropout_spans`, no second threshold). The bar paints a GOOD or MODERATE second that
such a span touches as NO_FIX, and a lap with a hole is no longer GOOD. The sentence must not
overstate: a 0.55 s hole straddling two seconds is not "2 s no fix", so "N s no fix" keeps meaning
whole seconds no fix reached, and the holes are their own item, "N dropouts (M s)" — counted as
spans, timed by their summed length. A gap the ⚠ does not flag stays as it was.

What is pinned, each through the real loader on deterministic synthetic recordings:
  1. the holes recording: the class of every second, the sentence, `lap_quality`, and what the
     real scrub-bar strip widget paints (and says on hover over a hole);
  2. a gap UNDER the dropout rule (0.2 s at the line): nothing flagged, nothing changed;
  3. the demo: no hole, so the strip and its sentence are the graded strip's, unchanged;
  4. over every synthetic fixture here: a lap wearing the GPS-dropout ⚠ is never graded GOOD;
  5. the marks band reads the graded strip: a hole is a dropout mark, never ALSO a degraded run.

Run: python tests/test_gps_quality_sees_holes.py   (~40 s; the pixi env's ffmpeg)
"""
import os
import struct
import sys
import tempfile

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")
_HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(_HERE))
sys.path.insert(0, _HERE)

import numpy as np  # noqa: E402
from _qtapp import themed_app  # noqa: E402

_APP = themed_app()

from PySide6.QtCore import Qt  # noqa: E402

from studio import data_quality as dq  # noqa: E402
from studio import theme, video_view  # noqa: E402

_TMP = tempfile.TemporaryDirectory(prefix="gps_holes_")
_SESSIONS: dict = {}


def _write_line_holes(out, half, number, minute, holes=None):
    """Six laps with a GPS hole of 2 × `half` seconds at the line on laps 2-6, the receiver locked
    from the first second (#814 review's recording at half=0.3, rebuilt as in
    tests/test_data_trust_verdicts.py). Its own recording number and start clock. `holes(truth)`,
    when given, returns the (t0, t1) truth-clock holes instead."""
    from studio.dev import synth_gopro as sg
    gps_rows = sg._gps_rows

    def rows_with_holes(truth, rng, gps_noise):
        media, rows = gps_rows(truth, rng, gps_noise)
        fixed = []
        for r in rows:
            v = list(struct.unpack(">7i2H", r))
            v[7], v[8] = 110, 3
            fixed.append(struct.pack(">7i2H", *v))
        line = truth.times_at(1.0)
        centres = list(line[2:7]) if len(line) > 7 else list(line[1:-1])
        spans = holes(truth) if holes else [(c - half, c + half) for c in centres]
        tk = (np.asarray(media) - truth.gps_lag_s) / (1.0 + truth.media_ppm * 1e-6)
        keep = np.ones(len(fixed), bool)
        for a, b in spans:
            keep &= ~((tk >= a) & (tk <= b))
        return np.asarray(media)[keep], [r for r, k in zip(fixed, keep, strict=True) if k]

    saved = (sg._gps_rows, sg.START_UTC, sg.RECORDING_NUMBER, sg.SLOW_LAP)
    try:
        sg._gps_rows = rows_with_holes
        sg.START_UTC = sg.START_UTC.replace(hour=9, minute=minute)
        sg.RECORDING_NUMBER = number
        sg.SLOW_LAP = 99
        return sg.generate(out, seed=3, laps=6, chapters=1, origin=(46.0, -31.0)).paths
    finally:
        sg._gps_rows, sg.START_UTC, sg.RECORDING_NUMBER, sg.SLOW_LAP = saved


def _mixed_holes(truth):
    """A 5 s hole in the out-lap (no valid lap: the ⚠ rule does not look there) and a 5 s hole
    through C5 on flying lap 3."""
    c5 = next(c for c in truth.circuit.corners if c.cid == 5)
    apexes, line = truth.times_at(c5.apex_s), truth.times_at(1.0)
    apex = float(apexes[apexes > line[2]][0])
    out_lap = float(line[0]) - 15.0
    return [(out_lap - 2.5, out_lap + 2.5), (apex - 2.5, apex + 2.5)]


def _session(state):
    """The real Session for one fixture, built once per process."""
    if state in _SESSIONS:
        return _SESSIONS[state]
    from _synthetic import write_dropout_gopro

    from studio.dev import make_demo as md
    from studio.session import Session
    out = os.path.join(_TMP.name, state)
    if state == "holes":
        paths = _write_line_holes(out, 0.3, 9377, 17)
    elif state == "short_gap":
        paths = _write_line_holes(out, 0.1, 9378, 19)
    elif state == "dropout":
        paths, _holes = write_dropout_gopro(out)
    elif state == "mixed":
        paths = _write_line_holes(out, 0.0, 9379, 21, holes=_mixed_holes)
    elif state == "dropout_top_lap":
        paths, _holes = write_dropout_gopro(out, laps=(6,), recording_number=9103, minute=35)
    elif state == "demo":
        md.make(out + ".mp4", render=False)
        paths = [out + ".mp4"]
    _SESSIONS[state] = Session.load(paths)
    return _SESSIONS[state]


def _hole_cells(s):
    """The strip cells each ⚠ span touches, on the strip's own clock — the expected NO_FIX set."""
    tl, to_media = s.quality_timeline, s.media_clock.without_gps_lag().to_media
    cells = set()
    for lap_id in s.valid_lap_ids():
        for a, b in s.lap_dropout_spans(lap_id):
            i0, i1 = tl._bounds(float(to_media(a)), float(to_media(b)))
            cells.update(range(i0, i1))
    return cells


def _strip(timeline, width=520):
    """A real `_QualityStrip` over a real `_LapRulerSlider` (as tests/test_quality_strip.py)."""
    slider = video_view._LapRulerSlider(Qt.Horizontal)
    slider.setRange(0, int(timeline.span_s * 1000))
    slider.resize(width, theme.HIT_MIN + theme.SPACE_XXS)
    strip = video_view._QualityStrip(slider)
    strip.resize(width, video_view._QualityStrip.INK_H)
    strip.set_timeline(timeline)
    return strip


def test_the_holes_recording_grades_its_holes_no_fix():
    """0.6 s holes on five laps: every second a ⚠ span touches is NO_FIX, every other second keeps
    the grade its fixes gave it (all GOOD here), the sentence names them, the five laps are NO_FIX
    and the clean lap is GOOD. Watched failing on the base: counts {3: 369}, the sentence "GPS
    quality good over all 6:09 of the footage", every lap GOOD."""
    s = _session("holes")
    tl = s.quality_timeline
    flagged = s.dropout_lap_ids()
    assert len(flagged) == 5 and len(s.valid_lap_ids()) == 6, (flagged, s.valid_lap_ids())
    holes = _hole_cells(s)
    expected = [dq.NO_FIX if i in holes else dq.GOOD for i in range(len(tl))]
    assert tl.cls.tolist() == expected, (tl.counts(), sorted(holes))
    assert tl.counts() == {dq.NO_FIX: 10, dq.GOOD: 359}, tl.counts()
    # The sentence counts the holes as holes: 5 spans, 3.10 s in all — never "10 s no fix".
    assert len(tl.holes_s) == 5 and abs(sum(tl.holes_s) - 3.1) < 0.1, tl.holes_s
    assert tl.summary() == "GPS quality over 6:09 of footage: 5 dropouts (3 s), the rest good", \
        tl.summary()
    assert {lid: s.lap_quality(lid) for lid in s.valid_lap_ids()} == {
        lid: dq.NO_FIX if lid in flagged else dq.GOOD for lid in s.valid_lap_ids()}
    # The graded strip under it is untouched: the holes are a layer, not a re-grade.
    assert s._graded_timeline().counts() == {dq.GOOD: 369}
    print("test_the_holes_recording_grades_its_holes_no_fix OK")


def test_the_scrub_bar_paints_each_hole_and_its_hover_says_what_it_is():
    """The real strip widget over the session's timeline: one NO_FIX run (an unpainted hole) per
    ⚠ span, and the hover over one says a dropout runs through it and how many fixes landed
    around it — never "no GPS fix arrived here at all", which is false for a second holding fixes.
    Watched failing on the base: no NO_FIX run, the bar one GOOD run."""
    s = _session("holes")
    strip = _strip(s.quality_timeline)
    runs = strip.runs()
    holes = [r for r in runs if r[2] == dq.NO_FIX]
    assert len(holes) == 5, runs
    assert {r[2] for r in runs} == {dq.NO_FIX, dq.GOOD}, runs
    x, w, _cls = holes[0]
    said = strip.describe_at(x + w // 2)
    assert dq.DROPOUT_HOLE_MEANING in said and "around it" in said, said
    assert dq.QUALITY_MEANING[dq.NO_FIX] not in said, said
    assert strip.toolTip().endswith(s.quality_timeline.summary()), strip.toolTip()
    strip.deleteLater()
    print("test_the_scrub_bar_paints_each_hole_and_its_hover_says_what_it_is OK")


def test_a_second_inside_a_dropout_is_reported_once_in_the_dropout_item():
    """The dropout fixture: two 3.2 s holes, 3.35 s and 3.15 s as the ⚠ measures them (6.49 s,
    "6 s"), over the lead-in's 8 poor and 7 moderate seconds. Its 4 whole seconds no fix reached
    (170, 171, 215, 216) all lie inside those holes, so they are said once, in "2 dropouts (6 s)",
    and the "no fix" item is absent: "2 dropouts (6 s), 4 s no fix" read as ~10 s missing where
    6.5 s is. The bar still paints 9 no-fix seconds. Watched failing on 27baeb56, which said
    "2 dropouts (6 s), 4 s no fix, 8 s poor, 7 s moderate"."""
    s = _session("dropout")
    tl = s.quality_timeline
    assert len(tl.holes_s) == 2 and 6.0 < sum(tl.holes_s) < 6.5, tl.holes_s
    assert tl.counts()[dq.NO_FIX] == 9, tl.counts()                 # painted
    assert s._graded_timeline().counts()[dq.NO_FIX] == 4             # all inside the holes
    assert tl.summary() == ("GPS quality over 6:09 of footage: 2 dropouts (6 s), "
                            "8 s poor, 7 s moderate, the rest good"), tl.summary()
    print("test_a_second_inside_a_dropout_is_reported_once_in_the_dropout_item OK")


def test_no_fix_seconds_outside_every_dropout_are_still_named():
    """A 5 s hole in the out-lap (no valid lap, so no ⚠ span: its 4 whole seconds 29-32 are "no
    fix") and a 5 s hole through C5 on lap 3 (one ⚠ span, 4.74 s, "1 dropout (5 s)"; its whole
    seconds 169-171 are said there, not again). The lap count is the one ⚠ lap. Every second only
    partly inside a span holds a fix (the spans run fix to fix), so none is a no-fix second.
    Watched failing on 27baeb56, which said "1 dropout (5 s), 7 s no fix"."""
    s = _session("mixed")
    tl = s.quality_timeline
    assert np.flatnonzero(s._graded_timeline().cls == dq.NO_FIX).tolist() == [
        29, 30, 31, 32, 169, 170, 171]
    assert len(tl.holes) == 1 and 4.5 < tl.holes_s[0] < 5.0, tl.holes
    g = s._graded_timeline()
    for a, b in tl.holes:                                            # the partly-covered edges
        assert g.n[int(a)] > 0 and g.n[int(np.ceil(b)) - 1] > 0
    assert tl.summary() == ("GPS quality over 6:09 of footage: 1 dropout (5 s), 4 s no fix, "
                            "the rest good"), tl.summary()
    print("test_no_fix_seconds_outside_every_dropout_are_still_named OK")


def test_overlapping_spans_count_once_and_a_span_is_clipped_to_the_recording():
    """Two spans that overlap are one hole, summed once; a span running past either end of the
    recording counts only the part inside it."""
    tl = dq.QualityTimeline(cell_s=1.0, cls=np.full(10, dq.GOOD, np.int8),
                            n=np.full(10, 10, np.int32), dropped=np.zeros(10, np.int32),
                            dop=np.ones(10), reports_quality=True)
    both = tl.with_holes([(2.0, 4.0), (3.0, 5.0)])
    assert both.holes == ((2.0, 5.0),) and both.verdict()[1] == "1 dropout (3 s)", both.holes
    edges = tl.with_holes([(-3.0, 1.0), (8.0, 14.0)])
    assert edges.holes == ((0.0, 1.0), (8.0, 10.0)), edges.holes
    assert edges.verdict()[1] == "2 dropouts (3 s)"
    print("test_overlapping_spans_count_once_and_a_span_is_clipped_to_the_recording OK")


def test_the_dropout_item_counts_spans_and_rounds_their_length():
    """One span reads "1 dropout"; a summed length that rounds to 0 reads "under 1 s"; a half
    rounds up (2.5 s → "3 s", never to even)."""
    tl = dq.QualityTimeline(cell_s=1.0, cls=np.full(10, dq.GOOD, np.int8),
                            n=np.full(10, 10, np.int32), dropped=np.zeros(10, np.int32),
                            dop=np.ones(10), reports_quality=True)
    assert tl.with_holes([(2.1, 2.5)]).verdict()[1] == "1 dropout (under 1 s)"
    assert tl.with_holes([(1.0, 2.0), (5.0, 6.5)]).verdict()[1] == "2 dropouts (3 s)"
    assert tl.with_holes([]) is tl and tl.verdict()[1] == "GPS quality good"
    print("test_the_dropout_item_counts_spans_and_rounds_their_length OK")


def test_a_gap_the_dropout_rule_does_not_flag_changes_nothing():
    """0.2 s holes at the same places: under the ⚠'s rule, so no lap is flagged and the strip is
    the graded strip, every second GOOD, as it was."""
    s = _session("short_gap")
    assert not s.dropout_lap_ids(), s.dropout_lap_ids()
    tl = s.quality_timeline
    assert tl.cls.tolist() == s._graded_timeline().cls.tolist()
    assert tl.counts() == {dq.GOOD: len(tl)}, tl.counts()
    assert tl.summary() == "GPS quality good over all 6:09 of the footage", tl.summary()
    print("test_a_gap_the_dropout_rule_does_not_flag_changes_nothing OK")


def test_the_demo_strip_is_unchanged():
    """The demo has no ⚠ lap, so its strip and sentence are the graded strip's, byte for byte."""
    s = _session("demo")
    assert not s.dropout_lap_ids()
    tl = s.quality_timeline
    assert tl.cls.tolist() == s._graded_timeline().cls.tolist()
    assert tl.summary() == ("GPS quality over 12:20 of footage: 8 s poor, 7 s moderate, "
                            "the rest good"), tl.summary()
    print("test_the_demo_strip_is_unchanged OK")


def test_a_lap_flagged_gps_dropout_is_never_graded_good():
    """The consistency the finding broke, over every synthetic fixture in this file (the population
    this is a claim about): a lap wearing the GPS-dropout ⚠ inherits a class below GOOD. Watched
    failing on the base: the holes recording's five ⚠ laps all GOOD."""
    for state in ("holes", "short_gap", "dropout", "dropout_top_lap", "mixed", "demo"):
        s = _session(state)
        good = sorted(lid for lid in s.dropout_lap_ids() if s.lap_quality(lid) == dq.GOOD)
        assert not good, f"{state}: ⚠ laps {good} graded GOOD"
    print("test_a_lap_flagged_gps_dropout_is_never_graded_good OK")


def test_a_hole_is_a_dropout_mark_and_not_also_a_degraded_run():
    """`Session.auto_marks` folds the GRADED strip into degraded runs: each ⚠ hole is already its
    own dropout mark, and folding it again would hold back a 1 s "degraded" run as too short to
    mark, right under the mark that marks it."""
    s = _session("holes")
    marks, suppressed = s.auto_marks()
    kinds = [m["type"] for m in marks]
    assert kinds.count("dropout") == 5 and "degraded" not in kinds, kinds
    assert suppressed == 0, suppressed
    print("test_a_hole_is_a_dropout_mark_and_not_also_a_degraded_run OK")


def test_with_holes_leaves_poor_and_ungraded_seconds_alone():
    """The layer's own rule on a hand-built strip: GOOD and MODERATE seconds a hole touches go
    NO_FIX; POOR (its fixes arrived and were rejected, as its words say) and UNREPORTED (nothing is
    graded) stay; a span off the strip's ends touches nothing."""
    cls = np.array([dq.GOOD, dq.MODERATE, dq.POOR, dq.GOOD, dq.GOOD], np.int8)
    tl = dq.QualityTimeline(cell_s=1.0, cls=cls, n=np.full(5, 10, np.int32),
                            dropped=np.zeros(5, np.int32), dop=np.ones(5), reports_quality=True)
    holed = tl.with_holes([(0.5, 2.5), (-3.0, -1.0), (7.0, 9.0)])
    assert holed.cls.tolist() == [dq.NO_FIX, dq.NO_FIX, dq.POOR, dq.GOOD, dq.GOOD]
    assert tl.cls.tolist() == cls.tolist()                       # frozen: a new timeline
    assert holed.stats_between(0.0, 1.0)["hole"] and not holed.stats_between(3.0, 4.0)["hole"]
    ungraded = dq.QualityTimeline(cell_s=1.0, cls=np.full(5, dq.UNREPORTED, np.int8),
                                  n=np.full(5, 10, np.int32), dropped=np.zeros(5, np.int32),
                                  dop=np.full(5, np.nan), reports_quality=False)
    assert ungraded.with_holes([(0.0, 5.0)]) is ungraded
    print("test_with_holes_leaves_poor_and_ungraded_seconds_alone OK")


def _run_all():
    fns = [v for k, v in sorted(globals().items()) if k.startswith("test_") and callable(v)]
    for fn in fns:
        fn()
    print(f"\n{len(fns)} GPS-quality-sees-holes tests passed")


if __name__ == "__main__":
    _run_all()
